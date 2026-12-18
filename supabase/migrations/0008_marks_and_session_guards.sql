-- ============================================================================
-- 0008: Trigger-level session & team eligibility for event_marks and
--       round_marks-aware unmark guard on registrations.
-- ============================================================================

-- 1. Allow inserting/updating event_marks when the registration is:
--    (a) marked attended = true on registrations, OR
--    (b) marked attended = true in any session_attendance row, OR
--    (c) in a team-based event with non-empty team_name where any teammate
--        is attended overall or in any session.
CREATE OR REPLACE FUNCTION public.guard_event_marks_present()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reg public.registrations%ROWTYPE;
  v_event_mode text;
  v_eligible boolean := false;
BEGIN
  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = NEW.registration_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  IF v_reg.attended = true THEN
    v_eligible := true;
  ELSIF EXISTS (
    SELECT 1
    FROM public.session_attendance sa
    WHERE sa.registration_id = NEW.registration_id
      AND sa.attended = true
  ) THEN
    v_eligible := true;
  ELSE
    SELECT event_mode INTO v_event_mode
    FROM public.events
    WHERE id = v_reg.event_id;

    IF v_event_mode = 'team' AND trim(COALESCE(v_reg.team_name, '')) <> '' THEN
      SELECT EXISTS (
        SELECT 1
        FROM public.registrations mate
        WHERE mate.event_id = v_reg.event_id
          AND mate.id <> v_reg.id
          AND lower(trim(COALESCE(mate.team_name, ''))) = lower(trim(v_reg.team_name))
          AND (
            mate.attended = true
            OR EXISTS (
              SELECT 1
              FROM public.session_attendance sa2
              WHERE sa2.registration_id = mate.id
                AND sa2.attended = true
            )
          )
      ) INTO v_eligible;
    END IF;
  END IF;

  IF NOT v_eligible THEN
    RAISE EXCEPTION 'Marks can only be entered for participants present overall, in any session, or with a present teammate';
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Block unmarking registrations.attended from true -> false when the
--    registration has recorded event_marks OR round_marks AND would no longer
--    be eligible via another attended session or a present teammate.
CREATE OR REPLACE FUNCTION public.guard_registration_unmark_with_marks()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_has_marks boolean := false;
  v_event_mode text;
  v_still_eligible boolean := false;
BEGIN
  IF OLD.attended = true AND NEW.attended = false THEN
    SELECT (
      EXISTS (
        SELECT 1 FROM public.event_marks em
        WHERE em.registration_id = OLD.id
      )
      OR EXISTS (
        SELECT 1 FROM public.round_marks rm
        WHERE rm.registration_id = OLD.id
      )
    ) INTO v_has_marks;

    IF v_has_marks THEN
      -- Check if still eligible via any attended session
      IF EXISTS (
        SELECT 1
        FROM public.session_attendance sa
        WHERE sa.registration_id = OLD.id
          AND sa.attended = true
      ) THEN
        v_still_eligible := true;
      ELSE
        SELECT event_mode INTO v_event_mode
        FROM public.events
        WHERE id = OLD.event_id;

        IF v_event_mode = 'team' AND trim(COALESCE(OLD.team_name, '')) <> '' THEN
          SELECT EXISTS (
            SELECT 1
            FROM public.registrations mate
            WHERE mate.event_id = OLD.event_id
              AND mate.id <> OLD.id
              AND lower(trim(COALESCE(mate.team_name, ''))) = lower(trim(OLD.team_name))
              AND (
                mate.attended = true
                OR EXISTS (
                  SELECT 1
                  FROM public.session_attendance sa2
                  WHERE sa2.registration_id = mate.id
                    AND sa2.attended = true
                )
              )
          ) INTO v_still_eligible;
        END IF;
      END IF;

      IF NOT v_still_eligible THEN
        RAISE EXCEPTION 'Cannot mark participant absent because marks are already recorded and they have no other attended session or present teammate';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;
