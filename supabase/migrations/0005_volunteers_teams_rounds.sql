-- ============================================================================
-- 0005: Event volunteers & attendance permissions, team-based events,
--       and multi-round marks.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Team-based vs Individual events
-- ----------------------------------------------------------------------------
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS event_mode text NOT NULL DEFAULT 'individual',
  ADD COLUMN IF NOT EXISTS team_size_min integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS team_size_max integer NOT NULL DEFAULT 1;

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_event_mode_check;
ALTER TABLE public.events
  ADD CONSTRAINT events_event_mode_check
  CHECK (event_mode IN ('individual', 'team'));

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_team_size_check;
ALTER TABLE public.events
  ADD CONSTRAINT events_team_size_check
  CHECK (
    (event_mode = 'individual' AND team_size_min = 1 AND team_size_max = 1)
    OR (
      event_mode = 'team'
      AND team_size_min >= 2
      AND team_size_max <= 6
      AND team_size_min <= team_size_max
    )
  );

ALTER TABLE public.registrations
  ADD COLUMN IF NOT EXISTS team_name text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_registrations_event_team
  ON public.registrations (event_id, team_name)
  WHERE team_name <> '';

-- ----------------------------------------------------------------------------
-- 2. Event-specific volunteers & attendance permissions
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_volunteers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  can_mark_attendance boolean NOT NULL DEFAULT true,
  added_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, member_id)
);

CREATE INDEX IF NOT EXISTS idx_event_volunteers_event
  ON public.event_volunteers (event_id);
CREATE INDEX IF NOT EXISTS idx_event_volunteers_member
  ON public.event_volunteers (member_id);

ALTER TABLE public.event_volunteers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_volunteers_select_active ON public.event_volunteers;
CREATE POLICY event_volunteers_select_active ON public.event_volunteers
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS event_volunteers_insert_superior ON public.event_volunteers;
CREATE POLICY event_volunteers_insert_superior ON public.event_volunteers
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS event_volunteers_update_superior ON public.event_volunteers;
CREATE POLICY event_volunteers_update_superior ON public.event_volunteers
  FOR UPDATE TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS event_volunteers_delete_superior ON public.event_volunteers;
CREATE POLICY event_volunteers_delete_superior ON public.event_volunteers
  FOR DELETE TO authenticated
  USING (public.is_active_superior());

REVOKE ALL ON public.event_volunteers FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_volunteers TO authenticated;

CREATE OR REPLACE FUNCTION public.can_mark_event_attendance(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    public.is_active_superior()
    OR (
      public.is_active_member()
      AND EXISTS (
        SELECT 1
        FROM public.event_volunteers ev
        WHERE ev.event_id = p_event_id
          AND ev.member_id = auth.uid()
          AND ev.can_mark_attendance = true
      )
    );
$$;

REVOKE ALL ON FUNCTION public.can_mark_event_attendance(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_mark_event_attendance(uuid) TO authenticated;

-- Enforce per-event volunteer attendance permission inside attendance RPCs
CREATE OR REPLACE FUNCTION public.set_registration_attendance(
  p_registration_id uuid,
  p_attended boolean,
  p_timezone text DEFAULT 'Asia/Kolkata'::text,
  p_note text DEFAULT ''::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_is_superior boolean := public.is_active_superior();
  v_reg public.registrations%ROWTYPE;
  v_action_type text;
  v_marked_local_date date;
  v_today_local_date date;
BEGIN
  IF v_actor IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'Forbidden: active member account required';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  IF NOT public.can_mark_event_attendance(v_reg.event_id) THEN
    RAISE EXCEPTION 'Forbidden: you do not have attendance permission for this event';
  END IF;

  IF v_reg.attended = p_attended THEN
    RETURN jsonb_build_object(
      'changed', false,
      'id', v_reg.id,
      'attended', v_reg.attended,
      'marked_at', v_reg.marked_at,
      'marked_by', v_reg.marked_by
    );
  END IF;

  IF p_attended = false THEN
    IF NOT v_is_superior THEN
      IF v_reg.marked_by IS DISTINCT FROM v_actor THEN
        RAISE EXCEPTION 'You can only undo attendance markings that you recorded';
      END IF;

      v_today_local_date := (now() AT TIME ZONE p_timezone)::date;
      v_marked_local_date := (v_reg.marked_at AT TIME ZONE p_timezone)::date;

      IF v_reg.marked_at IS NULL OR v_marked_local_date IS DISTINCT FROM v_today_local_date THEN
        RAISE EXCEPTION 'Members can only undo their own marking on the same day';
      END IF;

      v_action_type := 'undo';
    ELSE
      v_action_type := 'superior_override';
    END IF;

    UPDATE public.registrations
    SET attended = false,
        marked_at = NULL,
        marked_by = NULL
    WHERE id = v_reg.id
    RETURNING * INTO v_reg;
  ELSE
    v_action_type := CASE
      WHEN v_is_superior AND v_reg.marked_at IS NOT NULL THEN 'superior_override'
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
$function$;

CREATE OR REPLACE FUNCTION public.bulk_mark_event_attendance(
  p_event_id uuid,
  p_registration_ids uuid[] DEFAULT NULL::uuid[],
  p_note text DEFAULT 'Bulk mark present'::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_updated_count integer := 0;
BEGIN
  IF v_actor IS NULL OR NOT public.is_active_member() THEN
    RAISE EXCEPTION 'Forbidden: active member account required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF NOT public.can_mark_event_attendance(p_event_id) THEN
    RAISE EXCEPTION 'Forbidden: you do not have attendance permission for this event';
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
$function$;

-- ----------------------------------------------------------------------------
-- 3. Multiple rounds & round marks
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  round_order integer NOT NULL DEFAULT 1,
  max_marks numeric(8,2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  created_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, name)
);

CREATE INDEX IF NOT EXISTS idx_event_rounds_event_order
  ON public.event_rounds (event_id, round_order, created_at);

ALTER TABLE public.event_rounds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_rounds_select_active ON public.event_rounds;
CREATE POLICY event_rounds_select_active ON public.event_rounds
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS event_rounds_superior_insert ON public.event_rounds;
CREATE POLICY event_rounds_superior_insert ON public.event_rounds
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS event_rounds_superior_update ON public.event_rounds;
CREATE POLICY event_rounds_superior_update ON public.event_rounds
  FOR UPDATE TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS event_rounds_superior_delete ON public.event_rounds;
CREATE POLICY event_rounds_superior_delete ON public.event_rounds
  FOR DELETE TO authenticated
  USING (public.is_active_superior());

REVOKE ALL ON public.event_rounds FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_rounds TO authenticated;

CREATE TABLE IF NOT EXISTS public.round_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.event_rounds(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  marks numeric(8,2) NOT NULL CHECK (marks >= 0),
  max_marks numeric(8,2) NOT NULL CHECK (max_marks > 0),
  remarks text NOT NULL DEFAULT '',
  entered_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (marks <= max_marks),
  UNIQUE (round_id, registration_id)
);

CREATE INDEX IF NOT EXISTS idx_round_marks_event_round
  ON public.round_marks (event_id, round_id);
CREATE INDEX IF NOT EXISTS idx_round_marks_registration
  ON public.round_marks (registration_id);

DROP TRIGGER IF EXISTS trg_round_marks_updated_at ON public.round_marks;
CREATE TRIGGER trg_round_marks_updated_at
  BEFORE UPDATE ON public.round_marks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.round_marks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS round_marks_superior_all ON public.round_marks;
CREATE POLICY round_marks_superior_all ON public.round_marks
  FOR ALL TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

REVOKE ALL ON public.round_marks FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.round_marks TO authenticated;
