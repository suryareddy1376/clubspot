-- ClubSpot Strict Session Attendance & Overall Superior-Only Enforcement
-- Rules enforced at Postgres RLS, constraints, triggers, and transactional RPC layers:
--   1. Attendance is marked inside a session via one transactional RPC function.
--   2. Direct INSERT and UPDATE on public.session_attendance are revoked from authenticated.
--   3. Session and registration MUST belong to the same event (composite FKs + RPC check).
--   4. Members with event volunteer permission mark sessions only; undo own marks same day only.
--   5. Overall attendance (public.registrations.attended) is superior-only (single and bulk).
--   6. Session attendance NEVER automatically marks overall attendance present.
--   7. Re-marking an already-present participant changes nothing and returns marked_by_name.
--   8. All session attendance changes are recorded in immutable public.session_attendance_log.
--   9. Existing attendance rows are NOT deleted or reset.

-- ----------------------------------------------------------------------------
-- 1. Same-Event Integrity Constraints on session_attendance
-- ----------------------------------------------------------------------------

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'event_sessions_id_event_id_key'
      AND conrelid = 'public.event_sessions'::regclass
  ) THEN
    ALTER TABLE public.event_sessions
      ADD CONSTRAINT event_sessions_id_event_id_key UNIQUE (id, event_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'registrations_id_event_id_key'
      AND conrelid = 'public.registrations'::regclass
  ) THEN
    ALTER TABLE public.registrations
      ADD CONSTRAINT registrations_id_event_id_key UNIQUE (id, event_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'session_attendance_session_event_fk'
      AND conrelid = 'public.session_attendance'::regclass
  ) THEN
    ALTER TABLE public.session_attendance
      ADD CONSTRAINT session_attendance_session_event_fk
      FOREIGN KEY (session_id, event_id)
      REFERENCES public.event_sessions(id, event_id)
      ON DELETE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'session_attendance_registration_event_fk'
      AND conrelid = 'public.session_attendance'::regclass
  ) THEN
    ALTER TABLE public.session_attendance
      ADD CONSTRAINT session_attendance_registration_event_fk
      FOREIGN KEY (registration_id, event_id)
      REFERENCES public.registrations(id, event_id)
      ON DELETE CASCADE;
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Immutable Audit Log for Session Attendance
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.session_attendance_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.event_sessions(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  previous_attended boolean NOT NULL,
  new_attended boolean NOT NULL,
  action_type text NOT NULL CHECK (action_type IN ('mark', 'undo', 'bulk_mark', 'superior_override')),
  changed_by text REFERENCES public.members(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_session_attendance_log_event_changed_at
  ON public.session_attendance_log (event_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_session_attendance_log_session
  ON public.session_attendance_log (session_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_session_attendance_log_registration
  ON public.session_attendance_log (registration_id);
CREATE INDEX IF NOT EXISTS idx_session_attendance_log_changed_by
  ON public.session_attendance_log (changed_by);

CREATE OR REPLACE FUNCTION private.guard_session_attendance_log_no_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'session_attendance_log is immutable and insert-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_session_attendance_log_no_update ON public.session_attendance_log;
CREATE TRIGGER trg_session_attendance_log_no_update
  BEFORE UPDATE ON public.session_attendance_log
  FOR EACH ROW EXECUTE FUNCTION private.guard_session_attendance_log_no_update();

REVOKE ALL ON FUNCTION private.guard_session_attendance_log_no_update() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.session_attendance_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS session_attendance_log_select_active ON public.session_attendance_log;
CREATE POLICY session_attendance_log_select_active ON public.session_attendance_log
  FOR SELECT TO authenticated
  USING (private.is_active_member());

REVOKE ALL ON public.session_attendance_log FROM PUBLIC, anon;
GRANT SELECT ON public.session_attendance_log TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Remove Direct INSERT/UPDATE on session_attendance for Authenticated Users
-- ----------------------------------------------------------------------------

DROP POLICY IF EXISTS session_attendance_insert_allowed ON public.session_attendance;
DROP POLICY IF EXISTS session_attendance_update_allowed ON public.session_attendance;

REVOKE INSERT, UPDATE ON public.session_attendance FROM authenticated;

-- ----------------------------------------------------------------------------
-- 4. Single Transactional RPC for Session Attendance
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
  v_today_local date;
  v_marked_local date;
  v_event_mode text;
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

  IF NOT EXISTS (
    SELECT 1
    FROM public.event_sessions s
    WHERE s.id = p_session_id
      AND s.event_id = p_event_id
  ) THEN
    RAISE EXCEPTION 'Session does not belong to this event';
  END IF;

  SELECT array_agg(DISTINCT x) INTO v_unique_ids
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
  v_today_local := (now() AT TIME ZONE p_timezone)::date;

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
      -- Unmark flow: no-op if already absent or unrecorded
      IF NOT v_has_existing OR v_existing.attended = false THEN
        CONTINUE;
      END IF;

      IF NOT v_is_superior THEN
        IF v_existing.marked_by IS DISTINCT FROM v_actor THEN
          RAISE EXCEPTION 'You can only undo attendance markings that you recorded';
        END IF;

        v_marked_local := (v_existing.marked_at AT TIME ZONE p_timezone)::date;
        IF v_existing.marked_at IS NULL OR v_marked_local IS DISTINCT FROM v_today_local THEN
          RAISE EXCEPTION 'Members can only undo their own marking on the same day';
        END IF;

        v_action_type := 'undo';
      ELSE
        v_action_type := 'superior_override';
      END IF;

      -- Guard marks eligibility so recorded marks are never orphaned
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

-- ----------------------------------------------------------------------------
-- 5. Restrict Overall Attendance RPCs Strictly to Active Superiors
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_registration_attendance(
  p_registration_id uuid,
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
  v_reg public.registrations%ROWTYPE;
  v_action_type text;
  v_marked_by_name text;
BEGIN
  IF v_actor IS NULL OR NOT private.is_active_superior() THEN
    RAISE EXCEPTION 'Forbidden: only superiors can mark or undo overall event attendance';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  IF v_reg.attended = p_attended THEN
    IF p_attended THEN
      SELECT COALESCE(NULLIF(btrim(m.full_name), ''), m.email, 'Member')
        INTO v_marked_by_name
      FROM public.members m
      WHERE m.id = v_reg.marked_by;
    END IF;

    RETURN jsonb_build_object(
      'changed', false,
      'id', v_reg.id,
      'attended', v_reg.attended,
      'marked_at', v_reg.marked_at,
      'marked_by', v_reg.marked_by,
      'marked_by_name', v_marked_by_name
    );
  END IF;

  IF p_attended = false THEN
    v_action_type := 'superior_override';
    UPDATE public.registrations
    SET attended = false,
        marked_at = NULL,
        marked_by = NULL
    WHERE id = v_reg.id
    RETURNING * INTO v_reg;
  ELSE
    v_action_type := CASE
      WHEN v_reg.marked_at IS NOT NULL THEN 'superior_override'
      ELSE 'mark'
    END;
    UPDATE public.registrations
    SET attended = true,
        marked_at = now(),
        marked_by = v_actor
    WHERE id = v_reg.id
    RETURNING * INTO v_reg;
  END IF;

  INSERT INTO public.attendance_log (
    registration_id,
    event_id,
    participant_id,
    previous_attended,
    new_attended,
    action_type,
    changed_by,
    note
  ) VALUES (
    v_reg.id,
    v_reg.event_id,
    v_reg.participant_id,
    NOT p_attended,
    p_attended,
    v_action_type,
    v_actor,
    COALESCE(p_note, '')
  );

  RETURN jsonb_build_object(
    'changed', true,
    'id', v_reg.id,
    'attended', v_reg.attended,
    'marked_at', v_reg.marked_at,
    'marked_by', v_reg.marked_by,
    'action_type', v_action_type
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.bulk_mark_event_attendance(
  p_event_id uuid,
  p_registration_ids uuid[] DEFAULT NULL,
  p_note text DEFAULT 'Bulk mark present'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor text := auth.uid();
  v_updated_count integer := 0;
BEGIN
  IF v_actor IS NULL OR NOT private.is_active_superior() THEN
    RAISE EXCEPTION 'Forbidden: only superiors can bulk mark overall event attendance';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  WITH target_rows AS (
    SELECT id, participant_id
    FROM public.registrations
    WHERE event_id = p_event_id
      AND attended = false
      AND (p_registration_ids IS NULL OR id = ANY(p_registration_ids))
    FOR UPDATE
  ),
  updated_rows AS (
    UPDATE public.registrations r
    SET attended = true,
        marked_at = now(),
        marked_by = v_actor
    FROM target_rows t
    WHERE r.id = t.id
    RETURNING r.id, r.event_id, r.participant_id
  ),
  inserted_logs AS (
    INSERT INTO public.attendance_log (
      registration_id,
      event_id,
      participant_id,
      previous_attended,
      new_attended,
      action_type,
      changed_by,
      note
    )
    SELECT
      u.id,
      u.event_id,
      u.participant_id,
      false,
      true,
      'bulk_mark',
      v_actor,
      COALESCE(p_note, 'Bulk mark present')
    FROM updated_rows u
    RETURNING id
  )
  SELECT count(*) INTO v_updated_count FROM updated_rows;

  RETURN jsonb_build_object('updated_count', v_updated_count);
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Function Execute Grants
-- ----------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.set_session_attendance(uuid, uuid, uuid[], boolean, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_registration_attendance(uuid, boolean, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bulk_mark_event_attendance(uuid, uuid[], text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.set_session_attendance(uuid, uuid, uuid[], boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_registration_attendance(uuid, boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bulk_mark_event_attendance(uuid, uuid[], text) TO authenticated;
