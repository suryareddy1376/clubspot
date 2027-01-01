-- ClubSpot Audit Security & Integrity Fixes (Phase 1 + Phase 2)
-- Fixes: C1 (marks_locked triggers), C2 (member delete FKs + last-superior trigger),
-- C3 (p_timezone NULL bypass + deadlock ordering), C4 (hide share_token from view),
-- C5 (round_marks composite FKs + eligibility trigger), H5/M1 (share archived filter + window CHECK),
-- H7 (dashboard RPC superior guard), M4 (activity_logs active check), L11 (missing index).

-- ----------------------------------------------------------------------------
-- C1. Enforce events.marks_locked at DB trigger level
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.guard_marks_not_locked()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_event_id uuid;
  v_locked boolean;
BEGIN
  IF TG_TABLE_NAME = 'event_marks' THEN
    SELECT r.event_id INTO v_event_id
    FROM public.registrations r
    WHERE r.id = COALESCE(NEW.registration_id, OLD.registration_id);
  ELSE
    v_event_id := COALESCE(NEW.event_id, OLD.event_id);
  END IF;

  IF v_event_id IS NOT NULL THEN
    SELECT e.marks_locked INTO v_locked
    FROM public.events e
    WHERE e.id = v_event_id;

    IF COALESCE(v_locked, false) THEN
      RAISE EXCEPTION 'Marks are locked for this event. Unlock marks to make changes.';
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_marks_not_locked() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_event_marks_locked ON public.event_marks;
CREATE TRIGGER trg_guard_event_marks_locked
  BEFORE INSERT OR UPDATE OR DELETE ON public.event_marks
  FOR EACH ROW EXECUTE FUNCTION private.guard_marks_not_locked();

DROP TRIGGER IF EXISTS trg_guard_round_marks_locked ON public.round_marks;
CREATE TRIGGER trg_guard_round_marks_locked
  BEFORE INSERT OR UPDATE OR DELETE ON public.round_marks
  FOR EACH ROW EXECUTE FUNCTION private.guard_marks_not_locked();

DROP TRIGGER IF EXISTS trg_guard_event_rounds_locked ON public.event_rounds;
CREATE TRIGGER trg_guard_event_rounds_locked
  BEFORE INSERT OR UPDATE OR DELETE ON public.event_rounds
  FOR EACH ROW EXECUTE FUNCTION private.guard_marks_not_locked();

-- ----------------------------------------------------------------------------
-- C2. Allow member hard-delete while preserving audit history + last-superior guard
-- ----------------------------------------------------------------------------

ALTER TABLE public.attendance_log
  ALTER COLUMN changed_by DROP NOT NULL;

ALTER TABLE public.attendance_log
  DROP CONSTRAINT IF EXISTS attendance_log_changed_by_fkey;

ALTER TABLE public.attendance_log
  ADD CONSTRAINT attendance_log_changed_by_fkey
  FOREIGN KEY (changed_by) REFERENCES public.members(id) ON DELETE SET NULL;

ALTER TABLE public.activity_logs
  ALTER COLUMN actor_id DROP NOT NULL;

ALTER TABLE public.activity_logs
  DROP CONSTRAINT IF EXISTS activity_logs_actor_id_fkey;

ALTER TABLE public.activity_logs
  ADD CONSTRAINT activity_logs_actor_id_fkey
  FOREIGN KEY (actor_id) REFERENCES public.members(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION private.guard_member_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_remaining_superiors integer;
BEGIN
  IF OLD.role = 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden: Super Admin accounts cannot be deleted';
  END IF;

  IF OLD.role = 'superior' AND OLD.is_active THEN
    SELECT count(*) INTO v_remaining_superiors
    FROM public.members m
    WHERE m.id <> OLD.id
      AND m.role IN ('superior', 'super_admin')
      AND m.is_active = true;

    IF v_remaining_superiors = 0 THEN
      RAISE EXCEPTION 'Cannot delete the last active superior account';
    END IF;
  END IF;

  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_member_delete() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_member_delete ON public.members;
CREATE TRIGGER trg_guard_member_delete
  BEFORE DELETE ON public.members
  FOR EACH ROW EXECUTE FUNCTION private.guard_member_delete();

-- ----------------------------------------------------------------------------
-- C3 + M7. Fix set_session_attendance() timezone bypass & deadlock ordering
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_session_attendance(
  p_event_id uuid,
  p_session_id uuid,
  p_registration_ids uuid[],
  p_attended boolean,
  p_timezone text DEFAULT 'Asia/Kolkata',
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor text := auth.uid();
  v_is_superior boolean := private.is_active_superior();
  v_effective_tz constant text := 'Asia/Kolkata';
  v_today_local date;
  v_marked_local date;
  v_event_mode text;
  v_attendance_open boolean;
  v_opens_at timestamptz;
  v_closes_at timestamptz;
  v_unique_ids uuid[];
  v_valid_count integer := 0;
  v_reg_id uuid;
  v_reg public.registrations%ROWTYPE;
  v_existing public.session_attendance%ROWTYPE;
  v_has_existing boolean;
  v_marked_by_name text;
  v_action_type text;
  v_is_bulk boolean;
  v_has_marks boolean;
  v_still_eligible boolean;
  v_updated_count integer := 0;
  v_already_marked jsonb := '[]'::jsonb;
  v_records jsonb := '[]'::jsonb;
  v_saved public.session_attendance%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT private.is_active_member() THEN
    RAISE EXCEPTION 'Forbidden: active member account required';
  END IF;

  IF NOT private.can_mark_event_attendance(p_event_id) THEN
    RAISE EXCEPTION 'Forbidden: you do not have attendance permission for this event';
  END IF;

  SELECT e.event_mode INTO v_event_mode
  FROM public.events e
  WHERE e.id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  SELECT s.attendance_open, s.opens_at, s.closes_at
    INTO v_attendance_open, v_opens_at, v_closes_at
  FROM public.event_sessions s
  WHERE s.id = p_session_id
    AND s.event_id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Session does not belong to this event';
  END IF;

  IF NOT v_is_superior THEN
    IF NOT COALESCE(v_attendance_open, true) THEN
      RAISE EXCEPTION 'Forbidden: attendance is currently turned off for this session';
    END IF;
    IF v_opens_at IS NOT NULL AND now() < v_opens_at THEN
      RAISE EXCEPTION 'Forbidden: attendance for this session has not opened yet';
    END IF;
    IF v_closes_at IS NOT NULL AND now() > v_closes_at THEN
      RAISE EXCEPTION 'Forbidden: scheduled attendance window for this session has closed';
    END IF;
  END IF;

  SELECT array_agg(DISTINCT x ORDER BY x) INTO v_unique_ids
  FROM unnest(COALESCE(p_registration_ids, ARRAY[]::uuid[])) AS x
  WHERE x IS NOT NULL;

  IF v_unique_ids IS NULL OR array_length(v_unique_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'At least one registration ID is required';
  END IF;

  SELECT count(*) INTO v_valid_count
  FROM public.registrations r
  WHERE r.event_id = p_event_id
    AND r.id = ANY(v_unique_ids);

  IF v_valid_count <> array_length(v_unique_ids, 1) THEN
    RAISE EXCEPTION 'One or more registrations do not belong to this event';
  END IF;

  v_is_bulk := array_length(v_unique_ids, 1) > 1;
  v_today_local := (now() AT TIME ZONE v_effective_tz)::date;

  FOREACH v_reg_id IN ARRAY v_unique_ids LOOP
    SELECT * INTO v_reg
    FROM public.registrations r
    WHERE r.id = v_reg_id
      AND r.event_id = p_event_id
    FOR UPDATE;

    SELECT * INTO v_existing
    FROM public.session_attendance sa
    WHERE sa.session_id = p_session_id
      AND sa.registration_id = v_reg_id
    FOR UPDATE;

    v_has_existing := FOUND;

    IF p_attended THEN
      IF v_has_existing AND v_existing.attended = true THEN
        SELECT COALESCE(NULLIF(btrim(m.full_name), ''), m.email, 'Member')
          INTO v_marked_by_name
        FROM public.members m
        WHERE m.id = v_existing.marked_by;

        v_already_marked := v_already_marked || jsonb_build_array(
          jsonb_build_object(
            'registration_id', v_reg_id,
            'reg_no', (SELECT pt.reg_no FROM public.participants pt WHERE pt.id = v_reg.participant_id),
            'full_name', (SELECT pt.full_name FROM public.participants pt WHERE pt.id = v_reg.participant_id),
            'marked_by', v_existing.marked_by,
            'marked_by_name', COALESCE(v_marked_by_name, 'Member'),
            'marked_at', v_existing.marked_at
          )
        );

        v_records := v_records || jsonb_build_array(
          jsonb_build_object(
            'id', v_existing.id,
            'session_id', v_existing.session_id,
            'event_id', v_existing.event_id,
            'registration_id', v_existing.registration_id,
            'attended', v_existing.attended,
            'marked_at', v_existing.marked_at,
            'marked_by', v_existing.marked_by,
            'marked_by_name', COALESCE(v_marked_by_name, 'Member'),
            'created_at', v_existing.created_at,
            'updated_at', v_existing.updated_at
          )
        );
        CONTINUE;
      END IF;

      v_action_type := CASE
        WHEN v_is_bulk THEN 'bulk_mark'
        WHEN v_is_superior AND v_has_existing AND v_existing.marked_at IS NOT NULL THEN 'superior_override'
        ELSE 'mark'
      END;

      INSERT INTO public.session_attendance (
        session_id,
        event_id,
        registration_id,
        attended,
        marked_at,
        marked_by
      ) VALUES (
        p_session_id,
        p_event_id,
        v_reg_id,
        true,
        now(),
        v_actor
      )
      ON CONFLICT (session_id, registration_id) DO UPDATE SET
        attended = true,
        marked_at = now(),
        marked_by = v_actor,
        updated_at = now()
      RETURNING * INTO v_saved;

      INSERT INTO public.session_attendance_log (
        session_id,
        event_id,
        registration_id,
        participant_id,
        previous_attended,
        new_attended,
        action_type,
        changed_by,
        note
      ) VALUES (
        p_session_id,
        p_event_id,
        v_reg_id,
        v_reg.participant_id,
        COALESCE(v_existing.attended, false),
        true,
        v_action_type,
        v_actor,
        COALESCE(p_note, '')
      );

      v_updated_count := v_updated_count + 1;

      SELECT COALESCE(NULLIF(btrim(m.full_name), ''), m.email, 'Member')
        INTO v_marked_by_name
      FROM public.members m
      WHERE m.id = v_actor;

      v_records := v_records || jsonb_build_array(
        jsonb_build_object(
          'id', v_saved.id,
          'session_id', v_saved.session_id,
          'event_id', v_saved.event_id,
          'registration_id', v_saved.registration_id,
          'attended', v_saved.attended,
          'marked_at', v_saved.marked_at,
          'marked_by', v_saved.marked_by,
          'marked_by_name', COALESCE(v_marked_by_name, 'Member'),
          'created_at', v_saved.created_at,
          'updated_at', v_saved.updated_at
        )
      );
    ELSE
      IF NOT v_has_existing OR v_existing.attended = false THEN
        CONTINUE;
      END IF;

      IF NOT v_is_superior THEN
        IF v_existing.marked_by IS DISTINCT FROM v_actor THEN
          RAISE EXCEPTION 'You can only undo attendance markings that you recorded';
        END IF;

        v_marked_local := (v_existing.marked_at AT TIME ZONE v_effective_tz)::date;
        IF v_existing.marked_at IS NULL OR v_marked_local IS DISTINCT FROM v_today_local THEN
          RAISE EXCEPTION 'Members can only undo their own marking on the same day';
        END IF;

        v_action_type := 'undo';
      ELSE
        v_action_type := 'superior_override';
      END IF;

      SELECT (
        EXISTS (SELECT 1 FROM public.event_marks em WHERE em.registration_id = v_reg_id)
        OR EXISTS (SELECT 1 FROM public.round_marks rm WHERE rm.registration_id = v_reg_id)
      ) INTO v_has_marks;

      IF v_has_marks THEN
        v_still_eligible := v_reg.attended = true
          OR EXISTS (
            SELECT 1
            FROM public.session_attendance sa2
            WHERE sa2.registration_id = v_reg_id
              AND sa2.session_id <> p_session_id
              AND sa2.attended = true
          );

        IF NOT v_still_eligible AND v_event_mode = 'team' AND trim(COALESCE(v_reg.team_name, '')) <> '' THEN
          SELECT EXISTS (
            SELECT 1
            FROM public.registrations mate
            WHERE mate.event_id = p_event_id
              AND mate.id <> v_reg_id
              AND lower(trim(COALESCE(mate.team_name, ''))) = lower(trim(v_reg.team_name))
              AND (
                mate.attended = true
                OR EXISTS (
                  SELECT 1
                  FROM public.session_attendance sa3
                  WHERE sa3.registration_id = mate.id
                    AND sa3.attended = true
                )
              )
          ) INTO v_still_eligible;
        END IF;

        IF NOT v_still_eligible THEN
          RAISE EXCEPTION 'Cannot unmark participant because marks are already recorded and they have no other attended session or present teammate';
        END IF;
      END IF;

      UPDATE public.session_attendance
      SET attended = false,
          marked_at = NULL,
          marked_by = NULL,
          updated_at = now()
      WHERE id = v_existing.id
      RETURNING * INTO v_saved;

      INSERT INTO public.session_attendance_log (
        session_id,
        event_id,
        registration_id,
        participant_id,
        previous_attended,
        new_attended,
        action_type,
        changed_by,
        note
      ) VALUES (
        p_session_id,
        p_event_id,
        v_reg_id,
        v_reg.participant_id,
        true,
        false,
        v_action_type,
        v_actor,
        COALESCE(p_note, '')
      );

      v_updated_count := v_updated_count + 1;

      v_records := v_records || jsonb_build_array(
        jsonb_build_object(
          'id', v_saved.id,
          'session_id', v_saved.session_id,
          'event_id', v_saved.event_id,
          'registration_id', v_saved.registration_id,
          'attended', v_saved.attended,
          'marked_at', v_saved.marked_at,
          'marked_by', v_saved.marked_by,
          'marked_by_name', NULL,
          'created_at', v_saved.created_at,
          'updated_at', v_saved.updated_at
        )
      );
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'updated_count', v_updated_count,
    'records', v_records,
    'already_marked', v_already_marked
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_session_attendance(uuid, uuid, uuid[], boolean, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_session_attendance(uuid, uuid, uuid[], boolean, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- C4. Remove share_token from v_events_with_counts
-- ----------------------------------------------------------------------------

DROP VIEW IF EXISTS public.v_events_with_counts;
CREATE VIEW public.v_events_with_counts
WITH (security_invoker = true) AS
SELECT
  e.id,
  e.name,
  e.event_date,
  e.venue,
  e.description,
  e.status,
  e.archived_at,
  e.default_max_marks,
  e.marks_locked,
  e.share_enabled,
  e.event_mode,
  e.team_size_min,
  e.team_size_max,
  e.created_by,
  e.created_at,
  e.updated_at,
  count(r.id)::integer AS registered_count,
  count(r.id) FILTER (WHERE r.attended = true)::integer AS present_count
FROM public.events e
LEFT JOIN public.registrations r ON r.event_id = e.id
GROUP BY e.id;

GRANT SELECT ON public.v_events_with_counts TO authenticated;

-- ----------------------------------------------------------------------------
-- C5. Same-event composite FKs & eligibility trigger on round_marks
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'event_rounds_id_event_id_key'
      AND conrelid = 'public.event_rounds'::regclass
  ) THEN
    ALTER TABLE public.event_rounds
      ADD CONSTRAINT event_rounds_id_event_id_key UNIQUE (id, event_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'round_marks_round_event_fk'
      AND conrelid = 'public.round_marks'::regclass
  ) THEN
    ALTER TABLE public.round_marks
      ADD CONSTRAINT round_marks_round_event_fk
      FOREIGN KEY (round_id, event_id)
      REFERENCES public.event_rounds(id, event_id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'round_marks_registration_event_fk'
      AND conrelid = 'public.round_marks'::regclass
  ) THEN
    ALTER TABLE public.round_marks
      ADD CONSTRAINT round_marks_registration_event_fk
      FOREIGN KEY (registration_id, event_id)
      REFERENCES public.registrations(id, event_id)
      ON DELETE CASCADE;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.guard_round_marks_eligible()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_registration_eligible_for_marks(NEW.registration_id) THEN
    RAISE EXCEPTION 'Marks can only be entered for participants present overall, in any session, or with a present teammate';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_round_marks_eligible() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_round_marks_present ON public.round_marks;
CREATE TRIGGER trg_guard_round_marks_present
  BEFORE INSERT OR UPDATE ON public.round_marks
  FOR EACH ROW EXECUTE FUNCTION private.guard_round_marks_eligible();

-- ----------------------------------------------------------------------------
-- H5. Filter archived events & include session id in get_public_event_share()
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_public_event_share(p_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_total_registered integer := 0;
  v_total_present integer := 0;
  v_sessions jsonb := '[]'::jsonb;
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 16 THEN
    RETURN NULL;
  END IF;

  SELECT * INTO v_event
  FROM public.events e
  WHERE e.share_token = trim(p_token)
    AND e.share_enabled = true
    AND e.archived_at IS NULL
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE r.attended = true)::integer
  INTO v_total_registered, v_total_present
  FROM public.registrations r
  WHERE r.event_id = v_event.id;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', s.id,
        'name', s.name,
        'session_date', s.session_date,
        'attendance_open', s.attendance_open,
        'present_count', (
          SELECT count(*)::integer
          FROM public.session_attendance sa
          WHERE sa.session_id = s.id
            AND sa.attended = true
        )
      )
      ORDER BY s.session_order ASC, s.created_at ASC
    ),
    '[]'::jsonb
  ) INTO v_sessions
  FROM public.event_sessions s
  WHERE s.event_id = v_event.id;

  RETURN jsonb_build_object(
    'name', v_event.name,
    'event_date', v_event.event_date,
    'status', v_event.status,
    'event_mode', v_event.event_mode,
    'total_registered', v_total_registered,
    'total_present', v_total_present,
    'sessions', v_sessions,
    'updated_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_event_share(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_event_share(text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- H7. Guard get_overall_dashboard_summary() to superiors only
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'get_overall_dashboard_summary'
  ) THEN
    ALTER FUNCTION public.get_overall_dashboard_summary() RENAME TO _get_overall_dashboard_summary_inner;
    REVOKE ALL ON FUNCTION public._get_overall_dashboard_summary_inner() FROM PUBLIC, anon, authenticated;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_overall_dashboard_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_active_superior() THEN
    RAISE EXCEPTION 'Forbidden: only superiors can view club dashboard summary';
  END IF;
  RETURN public._get_overall_dashboard_summary_inner();
END;
$$;

REVOKE ALL ON FUNCTION public.get_overall_dashboard_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_overall_dashboard_summary() TO authenticated;

-- ----------------------------------------------------------------------------
-- M1. Check constraint preventing inverted schedule windows
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'event_sessions_window_check'
      AND conrelid = 'public.event_sessions'::regclass
  ) THEN
    ALTER TABLE public.event_sessions
      ADD CONSTRAINT event_sessions_window_check
      CHECK (opens_at IS NULL OR closes_at IS NULL OR closes_at > opens_at);
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- M4. Harden activity_logs SELECT RLS to require active member
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS activity_logs_select_super_admin_only ON public.activity_logs;
CREATE POLICY activity_logs_select_super_admin_only ON public.activity_logs
  FOR SELECT TO authenticated
  USING (private.is_active_member() AND private.current_member_role() = 'super_admin');

DROP POLICY IF EXISTS activity_logs_insert_self ON public.activity_logs;
REVOKE INSERT ON public.activity_logs FROM authenticated;

-- ----------------------------------------------------------------------------
-- L11. Missing FK index on session_attendance_log.participant_id
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_session_attendance_log_participant
  ON public.session_attendance_log (participant_id);
