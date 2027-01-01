-- ClubSpot Feature Pack Migration:
--   1. Scheduled auto-open / auto-close window for session attendance (opens_at, closes_at)
--   2. Public read-only aggregate event share link (share_token, share_enabled + RPC)
--   3. Marks lock toggle on events (marks_locked)

-- ----------------------------------------------------------------------------
-- 1. Session Attendance Schedule Columns
-- ----------------------------------------------------------------------------

ALTER TABLE public.event_sessions
  ADD COLUMN IF NOT EXISTS opens_at timestamptz,
  ADD COLUMN IF NOT EXISTS closes_at timestamptz;

-- ----------------------------------------------------------------------------
-- 2. Event Share Link & Marks Lock Columns
-- ----------------------------------------------------------------------------

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS marks_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS share_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS share_token text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'events_share_token_key'
      AND conrelid = 'public.events'::regclass
  ) THEN
    ALTER TABLE public.events
      ADD CONSTRAINT events_share_token_key UNIQUE (share_token);
  END IF;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Update set_session_attendance() to enforce opens_at / closes_at for members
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
-- 4. Aggregate-only Public Event Share RPC (ZERO PII exposed)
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
