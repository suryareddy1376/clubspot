-- ============================================================================
-- ClubSpot Full Schema for AWS Amplify Gen 3 Managed PostgreSQL
-- Ported faithfully from supabase/migrations/0001..0008.
-- Preserves all roles (member, superior, super_admin), hidden super_admin
-- visibility, activity logs, event volunteers & attendance permissions,
-- team-based events (2-6), session-based attendance, multi-round marks,
-- and session/team marks eligibility guards.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions CASCADE;

-- Private schema for SECURITY DEFINER helpers and trigger functions so they are
-- NOT exposed via /rest/rpc.
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

-- ----------------------------------------------------------------------------
-- 1. Core Tables (Auth user IDs are TEXT referencing auth."user"(id))
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.members (
  id text PRIMARY KEY REFERENCES auth."user"(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'superior', 'super_admin')),
  is_active boolean NOT NULL DEFAULT true,
  full_name text NOT NULL DEFAULT '',
  department text NOT NULL DEFAULT '',
  year_of_study text NOT NULL DEFAULT '',
  about text NOT NULL DEFAULT '',
  skills text[] NOT NULL DEFAULT '{}',
  github_url text,
  linkedin_url text,
  photo_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reg_no text NOT NULL UNIQUE CHECK (reg_no = upper(btrim(reg_no)) AND length(reg_no) > 0),
  full_name text NOT NULL CHECK (length(btrim(full_name)) > 0),
  department text NOT NULL CHECK (length(btrim(department)) > 0),
  year_of_study text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(btrim(name)) > 0),
  event_date date NOT NULL,
  venue text NOT NULL CHECK (length(btrim(venue)) > 0),
  description text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'ongoing', 'completed')),
  default_max_marks numeric(7,2) NOT NULL DEFAULT 100 CHECK (default_max_marks > 0),
  event_mode text NOT NULL DEFAULT 'individual' CHECK (event_mode IN ('individual', 'team')),
  team_size_min integer NOT NULL DEFAULT 1,
  team_size_max integer NOT NULL DEFAULT 1,
  archived_at timestamptz,
  created_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_team_size_check CHECK (
    (event_mode = 'individual' AND team_size_min = 1 AND team_size_max = 1)
    OR (
      event_mode = 'team'
      AND team_size_min >= 2
      AND team_size_max <= 6
      AND team_size_min <= team_size_max
    )
  )
);

CREATE TABLE IF NOT EXISTS public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  team_name text NOT NULL DEFAULT '',
  attended boolean NOT NULL DEFAULT false,
  marked_at timestamptz,
  marked_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (participant_id, event_id)
);

CREATE TABLE IF NOT EXISTS public.attendance_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  previous_attended boolean NOT NULL,
  new_attended boolean NOT NULL,
  action_type text NOT NULL CHECK (action_type IN ('mark', 'undo', 'bulk_mark', 'superior_override')),
  changed_by text NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  changed_at timestamptz NOT NULL DEFAULT now(),
  note text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS public.event_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id uuid NOT NULL UNIQUE REFERENCES public.registrations(id) ON DELETE CASCADE,
  marks numeric(7,2) NOT NULL CHECK (marks >= 0),
  max_marks numeric(7,2) NOT NULL CHECK (max_marks > 0),
  CHECK (marks <= max_marks),
  remarks text NOT NULL DEFAULT '',
  entered_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  drive_file_id text NOT NULL UNIQUE,
  drive_web_view_link text NOT NULL DEFAULT '',
  display_name text NOT NULL CHECK (length(btrim(display_name)) > 0),
  original_filename text NOT NULL,
  mime_type text NOT NULL,
  file_size_bytes bigint NOT NULL DEFAULT 0 CHECK (file_size_bytes >= 0),
  file_category text NOT NULL CHECK (file_category IN ('letter_pdf', 'participant_excel', 'marks_excel', 'other')),
  event_id uuid REFERENCES public.events(id) ON DELETE SET NULL,
  uploaded_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id text NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  actor_role text NOT NULL CHECK (actor_role IN ('member', 'superior', 'super_admin')),
  action text NOT NULL,
  target_type text,
  target_id text,
  target_label text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.event_volunteers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  member_id text NOT NULL REFERENCES public.members(id) ON DELETE CASCADE,
  can_mark_attendance boolean NOT NULL DEFAULT true,
  added_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, member_id)
);

CREATE TABLE IF NOT EXISTS public.event_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  round_order integer NOT NULL DEFAULT 1,
  max_marks numeric(8,2) NOT NULL DEFAULT 100 CHECK (max_marks > 0),
  created_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, name)
);

CREATE TABLE IF NOT EXISTS public.round_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id uuid NOT NULL REFERENCES public.event_rounds(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  marks numeric(8,2) NOT NULL CHECK (marks >= 0),
  max_marks numeric(8,2) NOT NULL CHECK (max_marks > 0),
  remarks text NOT NULL DEFAULT '',
  entered_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (marks <= max_marks),
  UNIQUE (round_id, registration_id)
);

CREATE TABLE IF NOT EXISTS public.event_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  session_order integer NOT NULL DEFAULT 1,
  session_date date,
  created_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, name)
);

CREATE TABLE IF NOT EXISTS public.session_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.event_sessions(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  attended boolean NOT NULL DEFAULT false,
  marked_at timestamptz,
  marked_by text REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, registration_id)
);

-- ----------------------------------------------------------------------------
-- 2. Performance Indexes
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_participants_reg_no_pattern
  ON public.participants (reg_no text_pattern_ops);
CREATE INDEX IF NOT EXISTS idx_participants_full_name_lower
  ON public.participants (lower(full_name));
CREATE INDEX IF NOT EXISTS idx_participants_department
  ON public.participants (department);

CREATE INDEX IF NOT EXISTS idx_events_date_desc
  ON public.events (event_date DESC, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_events_active_date_desc
  ON public.events (event_date DESC, created_at DESC)
  WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_events_created_by
  ON public.events (created_by);

CREATE INDEX IF NOT EXISTS idx_registrations_event_attended
  ON public.registrations (event_id, attended);
CREATE INDEX IF NOT EXISTS idx_registrations_participant
  ON public.registrations (participant_id);
CREATE INDEX IF NOT EXISTS idx_registrations_marked_by
  ON public.registrations (marked_by);
CREATE INDEX IF NOT EXISTS idx_registrations_event_team
  ON public.registrations (event_id, team_name)
  WHERE team_name <> '';

CREATE INDEX IF NOT EXISTS idx_attendance_log_event_changed_at
  ON public.attendance_log (event_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_log_changed_by
  ON public.attendance_log (changed_by);
CREATE INDEX IF NOT EXISTS idx_attendance_log_participant_id
  ON public.attendance_log (participant_id);
CREATE INDEX IF NOT EXISTS idx_attendance_log_registration_id
  ON public.attendance_log (registration_id);

CREATE INDEX IF NOT EXISTS idx_event_marks_entered_by
  ON public.event_marks (entered_by);

CREATE INDEX IF NOT EXISTS idx_files_display_name_lower
  ON public.files (lower(display_name));
CREATE INDEX IF NOT EXISTS idx_files_event_id
  ON public.files (event_id);
CREATE INDEX IF NOT EXISTS idx_files_uploaded_by
  ON public.files (uploaded_by);

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at
  ON public.activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor
  ON public.activity_logs (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_action
  ON public.activity_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_target
  ON public.activity_logs (target_type, target_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_event_volunteers_event
  ON public.event_volunteers (event_id);
CREATE INDEX IF NOT EXISTS idx_event_volunteers_member
  ON public.event_volunteers (member_id);
CREATE INDEX IF NOT EXISTS idx_event_volunteers_added_by
  ON public.event_volunteers (added_by);

CREATE INDEX IF NOT EXISTS idx_event_rounds_event_order
  ON public.event_rounds (event_id, round_order, created_at);
CREATE INDEX IF NOT EXISTS idx_event_rounds_created_by
  ON public.event_rounds (created_by);

CREATE INDEX IF NOT EXISTS idx_round_marks_event_round
  ON public.round_marks (event_id, round_id);
CREATE INDEX IF NOT EXISTS idx_round_marks_registration
  ON public.round_marks (registration_id);
CREATE INDEX IF NOT EXISTS idx_round_marks_entered_by
  ON public.round_marks (entered_by);

CREATE INDEX IF NOT EXISTS idx_event_sessions_event_order
  ON public.event_sessions (event_id, session_order, created_at);
CREATE INDEX IF NOT EXISTS idx_event_sessions_created_by
  ON public.event_sessions (created_by);

CREATE INDEX IF NOT EXISTS idx_session_attendance_event_session
  ON public.session_attendance (event_id, session_id);
CREATE INDEX IF NOT EXISTS idx_session_attendance_registration
  ON public.session_attendance (registration_id);
CREATE INDEX IF NOT EXISTS idx_session_attendance_marked_by
  ON public.session_attendance (marked_by);

-- ----------------------------------------------------------------------------
-- 3. Private SECURITY DEFINER Role & Permission Helper Functions
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.current_member_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT m.role
  FROM public.members m
  WHERE m.id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION private.is_active_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.members m
    WHERE m.id = auth.uid()
      AND m.is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION private.is_superior_or_above()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(private.current_member_role() IN ('superior', 'super_admin'), false);
$$;

CREATE OR REPLACE FUNCTION private.is_active_superior()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.is_active_member() AND private.is_superior_or_above();
$$;

CREATE OR REPLACE FUNCTION private.can_mark_event_attendance(p_event_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    private.is_active_superior()
    OR (
      private.is_active_member()
      AND EXISTS (
        SELECT 1
        FROM public.event_volunteers ev
        WHERE ev.event_id = p_event_id
          AND ev.member_id = auth.uid()
          AND ev.can_mark_attendance = true
      )
    );
$$;

CREATE OR REPLACE FUNCTION private.is_registration_eligible_for_marks(p_registration_id uuid)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_reg public.registrations%ROWTYPE;
  v_event_mode text;
BEGIN
  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_reg.attended = true THEN
    RETURN true;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.session_attendance sa
    WHERE sa.registration_id = p_registration_id
      AND sa.attended = true
  ) THEN
    RETURN true;
  END IF;

  SELECT e.event_mode INTO v_event_mode
  FROM public.events e
  WHERE e.id = v_reg.event_id;

  IF v_event_mode = 'team' AND trim(COALESCE(v_reg.team_name, '')) <> '' THEN
    RETURN EXISTS (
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
    );
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION private.current_member_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_active_member() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_superior_or_above() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_active_superior() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.can_mark_event_attendance(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_registration_eligible_for_marks(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION private.current_member_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_active_member() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_superior_or_above() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_active_superior() TO authenticated;
GRANT EXECUTE ON FUNCTION private.can_mark_event_attendance(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_registration_eligible_for_marks(uuid) TO authenticated;

-- ----------------------------------------------------------------------------
-- 4. Integrity & Security Triggers
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION private.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_members_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_participants_updated_at
  BEFORE UPDATE ON public.participants
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_event_marks_updated_at
  BEFORE UPDATE ON public.event_marks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_files_updated_at
  BEFORE UPDATE ON public.files
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_round_marks_updated_at
  BEFORE UPDATE ON public.round_marks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TRIGGER trg_session_attendance_updated_at
  BEFORE UPDATE ON public.session_attendance
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

-- Prevent members from escalating their own role, toggling is_active, or changing email;
-- prevent super_admin promotion via API; prevent removing the last active superior.
CREATE OR REPLACE FUNCTION private.guard_member_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_role text := COALESCE(auth.role(), '');
  v_is_trusted_admin boolean :=
    v_role = 'service_role'
    OR session_user IN ('amplify_admin', 'postgres');
  v_other_active_superiors integer;
BEGIN
  IF NOT v_is_trusted_admin AND NOT private.is_active_superior() THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Only superiors can modify role, active status, or email';
    END IF;
  END IF;

  IF NOT v_is_trusted_admin
     AND NEW.role = 'super_admin'
     AND OLD.role <> 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin promotion requires a manual SQL operation';
  END IF;

  IF NOT v_is_trusted_admin
     AND OLD.id = (SELECT auth.uid())
     AND (NEW.role <> OLD.role OR NEW.is_active = false) THEN
    RAISE EXCEPTION 'Cannot demote or deactivate your own account';
  END IF;

  IF OLD.role IN ('superior', 'super_admin')
     AND OLD.is_active = true
     AND (NEW.role NOT IN ('superior', 'super_admin') OR NEW.is_active = false) THEN
    SELECT count(*) INTO v_other_active_superiors
    FROM public.members
    WHERE role IN ('superior', 'super_admin')
      AND is_active = true
      AND id <> OLD.id;

    IF v_other_active_superiors = 0 THEN
      RAISE EXCEPTION 'Cannot demote or deactivate the last active superior';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_member_update
  BEFORE UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION private.guard_member_update();

-- Immutable insert-only attendance_log
CREATE OR REPLACE FUNCTION private.guard_attendance_log_no_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'attendance_log is immutable and insert-only';
END;
$$;

CREATE TRIGGER trg_attendance_log_no_update
  BEFORE UPDATE ON public.attendance_log
  FOR EACH ROW EXECUTE FUNCTION private.guard_attendance_log_no_update();

-- Enforce session & team eligibility on event_marks
CREATE OR REPLACE FUNCTION private.guard_event_marks_present()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.registrations r WHERE r.id = NEW.registration_id) THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  IF NOT private.is_registration_eligible_for_marks(NEW.registration_id) THEN
    RAISE EXCEPTION 'Marks can only be entered for participants present overall, in any session, or with a present teammate';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_guard_event_marks_present
  BEFORE INSERT OR UPDATE ON public.event_marks
  FOR EACH ROW EXECUTE FUNCTION private.guard_event_marks_present();

-- Block unmarking attendance when event_marks or round_marks exist and no other session/teammate keeps eligibility.
CREATE OR REPLACE FUNCTION private.guard_registration_unmark_with_marks()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_has_marks boolean := false;
  v_event_mode text;
  v_still_eligible boolean := false;
BEGIN
  IF OLD.attended = true AND NEW.attended = false THEN
    SELECT (
      EXISTS (SELECT 1 FROM public.event_marks em WHERE em.registration_id = OLD.id)
      OR EXISTS (SELECT 1 FROM public.round_marks rm WHERE rm.registration_id = OLD.id)
    ) INTO v_has_marks;

    IF v_has_marks THEN
      IF EXISTS (
        SELECT 1
        FROM public.session_attendance sa
        WHERE sa.registration_id = OLD.id
          AND sa.attended = true
      ) THEN
        v_still_eligible := true;
      ELSE
        SELECT e.event_mode INTO v_event_mode
        FROM public.events e
        WHERE e.id = OLD.event_id;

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

CREATE TRIGGER trg_guard_registration_unmark_with_marks
  BEFORE UPDATE ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION private.guard_registration_unmark_with_marks();

REVOKE ALL ON FUNCTION private.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_member_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_attendance_log_no_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_event_marks_present() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.guard_registration_unmark_with_marks() FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Row-Level Security (RLS) & Explicit Grants
-- ----------------------------------------------------------------------------

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_volunteers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.round_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_attendance ENABLE ROW LEVEL SECURITY;

-- members (super_admin hidden from member & superior)
CREATE POLICY members_select_visible ON public.members
  FOR SELECT TO authenticated
  USING (
    private.is_active_member()
    AND (
      role <> 'super_admin'
      OR private.current_member_role() = 'super_admin'
    )
  );

CREATE POLICY members_insert_superior ON public.members
  FOR INSERT TO authenticated
  WITH CHECK (
    private.is_active_superior()
    AND role <> 'super_admin'
  );

CREATE POLICY members_update_self_or_superior ON public.members
  FOR UPDATE TO authenticated
  USING (
    (private.is_active_member() AND id = (SELECT auth.uid()))
    OR (
      private.is_active_superior()
      AND (private.current_member_role() = 'super_admin' OR role <> 'super_admin')
    )
  )
  WITH CHECK (
    (private.is_active_member() AND id = (SELECT auth.uid()))
    OR (
      private.is_active_superior()
      AND (private.current_member_role() = 'super_admin' OR role <> 'super_admin')
    )
  );

CREATE POLICY members_delete_superior ON public.members
  FOR DELETE TO authenticated
  USING (
    private.is_active_superior()
    AND (private.current_member_role() = 'super_admin' OR role <> 'super_admin')
  );

-- participants
CREATE POLICY participants_select_active ON public.participants
  FOR SELECT TO authenticated
  USING (private.is_active_member());
CREATE POLICY participants_insert_superior ON public.participants
  FOR INSERT TO authenticated
  WITH CHECK (private.is_active_superior());
CREATE POLICY participants_update_superior ON public.participants
  FOR UPDATE TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());
CREATE POLICY participants_delete_superior ON public.participants
  FOR DELETE TO authenticated
  USING (private.is_active_superior());

-- events
CREATE POLICY events_select_active ON public.events
  FOR SELECT TO authenticated
  USING (private.is_active_member());
CREATE POLICY events_insert_superior ON public.events
  FOR INSERT TO authenticated
  WITH CHECK (private.is_active_superior());
CREATE POLICY events_update_superior ON public.events
  FOR UPDATE TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());
CREATE POLICY events_delete_superior ON public.events
  FOR DELETE TO authenticated
  USING (private.is_active_superior());

-- registrations
CREATE POLICY registrations_select_active ON public.registrations
  FOR SELECT TO authenticated
  USING (private.is_active_member());
CREATE POLICY registrations_insert_superior ON public.registrations
  FOR INSERT TO authenticated
  WITH CHECK (private.is_active_superior());
CREATE POLICY registrations_update_superior ON public.registrations
  FOR UPDATE TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());
CREATE POLICY registrations_delete_superior ON public.registrations
  FOR DELETE TO authenticated
  USING (private.is_active_superior());

-- attendance_log (read-only for authenticated; inserts via RPCs)
CREATE POLICY attendance_log_select_active ON public.attendance_log
  FOR SELECT TO authenticated
  USING (private.is_active_member());

-- event_marks (strictly superior / super_admin)
CREATE POLICY event_marks_superior_all ON public.event_marks
  FOR ALL TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());

-- files (strictly superior / super_admin)
CREATE POLICY files_superior_all ON public.files
  FOR ALL TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());

-- activity_logs (SELECT strictly super_admin; INSERT self non-super_admin)
CREATE POLICY activity_logs_select_super_admin_only ON public.activity_logs
  FOR SELECT TO authenticated
  USING (private.current_member_role() = 'super_admin');
CREATE POLICY activity_logs_insert_self ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    actor_id = (SELECT auth.uid())
    AND actor_role = private.current_member_role()
    AND actor_role <> 'super_admin'
  );

-- event_volunteers
CREATE POLICY event_volunteers_select_active ON public.event_volunteers
  FOR SELECT TO authenticated
  USING (private.is_active_member());
CREATE POLICY event_volunteers_insert_superior ON public.event_volunteers
  FOR INSERT TO authenticated
  WITH CHECK (private.is_active_superior());
CREATE POLICY event_volunteers_update_superior ON public.event_volunteers
  FOR UPDATE TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());
CREATE POLICY event_volunteers_delete_superior ON public.event_volunteers
  FOR DELETE TO authenticated
  USING (private.is_active_superior());

-- event_rounds
CREATE POLICY event_rounds_select_active ON public.event_rounds
  FOR SELECT TO authenticated
  USING (private.is_active_member());
CREATE POLICY event_rounds_superior_insert ON public.event_rounds
  FOR INSERT TO authenticated
  WITH CHECK (private.is_active_superior());
CREATE POLICY event_rounds_superior_update ON public.event_rounds
  FOR UPDATE TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());
CREATE POLICY event_rounds_superior_delete ON public.event_rounds
  FOR DELETE TO authenticated
  USING (private.is_active_superior());

-- round_marks (strictly superior / super_admin)
CREATE POLICY round_marks_superior_all ON public.round_marks
  FOR ALL TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());

-- event_sessions
CREATE POLICY event_sessions_select_active ON public.event_sessions
  FOR SELECT TO authenticated
  USING (private.is_active_member());
CREATE POLICY event_sessions_insert_superior ON public.event_sessions
  FOR INSERT TO authenticated
  WITH CHECK (private.is_active_superior());
CREATE POLICY event_sessions_update_superior ON public.event_sessions
  FOR UPDATE TO authenticated
  USING (private.is_active_superior())
  WITH CHECK (private.is_active_superior());
CREATE POLICY event_sessions_delete_superior ON public.event_sessions
  FOR DELETE TO authenticated
  USING (private.is_active_superior());

-- session_attendance (members may insert/update only when allowed for the event)
CREATE POLICY session_attendance_select_active ON public.session_attendance
  FOR SELECT TO authenticated
  USING (private.is_active_member());
CREATE POLICY session_attendance_insert_allowed ON public.session_attendance
  FOR INSERT TO authenticated
  WITH CHECK (private.can_mark_event_attendance(event_id));
CREATE POLICY session_attendance_update_allowed ON public.session_attendance
  FOR UPDATE TO authenticated
  USING (private.can_mark_event_attendance(event_id))
  WITH CHECK (private.can_mark_event_attendance(event_id));
CREATE POLICY session_attendance_delete_superior ON public.session_attendance
  FOR DELETE TO authenticated
  USING (private.is_active_superior());

-- Explicit table grants (Amplify Gen 3 defaults to NO grants)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.members TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.participants TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.registrations TO authenticated;
GRANT SELECT ON public.attendance_log TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_marks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.files TO authenticated;
GRANT SELECT, INSERT ON public.activity_logs TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_volunteers TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_rounds TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.round_marks TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_attendance TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Public Transactional RPC Functions (exposed via /rest/rpc)
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.import_event_participants(
  p_event_id uuid,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_new_participants integer := 0;
  v_existing_participants integer := 0;
  v_new_registrations integer := 0;
  v_already_registered integer := 0;
  v_total_input integer := 0;
  v_deduped_count integer := 0;
  v_duplicate_in_sheet integer := 0;
BEGIN
  IF NOT private.is_active_superior() THEN
    RAISE EXCEPTION 'Forbidden: superior role required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array';
  END IF;

  v_total_input := jsonb_array_length(p_rows);

  CREATE TEMP TABLE tmp_import_rows (
    reg_no text NOT NULL,
    full_name text NOT NULL,
    department text NOT NULL,
    year_of_study text NOT NULL,
    email text NOT NULL,
    phone text NOT NULL,
    team_name text NOT NULL
  ) ON COMMIT DROP;

  INSERT INTO tmp_import_rows (reg_no, full_name, department, year_of_study, email, phone, team_name)
  SELECT DISTINCT ON (upper(btrim(r->>'reg_no')))
    upper(btrim(r->>'reg_no')) AS reg_no,
    btrim(r->>'full_name') AS full_name,
    btrim(r->>'department') AS department,
    COALESCE(btrim(r->>'year_of_study'), '') AS year_of_study,
    COALESCE(btrim(r->>'email'), '') AS email,
    COALESCE(btrim(r->>'phone'), '') AS phone,
    COALESCE(btrim(r->>'team_name'), '') AS team_name
  FROM jsonb_array_elements(p_rows) AS r
  WHERE COALESCE(btrim(r->>'reg_no'), '') <> ''
  ORDER BY upper(btrim(r->>'reg_no'));

  SELECT count(*) INTO v_deduped_count FROM tmp_import_rows;
  v_duplicate_in_sheet := GREATEST(v_total_input - v_deduped_count, 0);

  CREATE TEMP TABLE tmp_upserted_participants (
    participant_id uuid NOT NULL,
    team_name text NOT NULL,
    is_new boolean NOT NULL
  ) ON COMMIT DROP;

  WITH upserted AS (
    INSERT INTO public.participants (reg_no, full_name, department, year_of_study, email, phone)
    SELECT reg_no, full_name, department, year_of_study, email, phone
    FROM tmp_import_rows
    ON CONFLICT (reg_no) DO UPDATE SET
      full_name = EXCLUDED.full_name,
      department = EXCLUDED.department,
      year_of_study = CASE
        WHEN EXCLUDED.year_of_study <> '' THEN EXCLUDED.year_of_study
        ELSE public.participants.year_of_study
      END,
      email = CASE
        WHEN EXCLUDED.email <> '' THEN EXCLUDED.email
        ELSE public.participants.email
      END,
      phone = CASE
        WHEN EXCLUDED.phone <> '' THEN EXCLUDED.phone
        ELSE public.participants.phone
      END,
      updated_at = now()
    RETURNING id, reg_no, (xmax = 0) AS is_new
  )
  INSERT INTO tmp_upserted_participants (participant_id, team_name, is_new)
  SELECT u.id, t.team_name, u.is_new
  FROM upserted u
  JOIN tmp_import_rows t ON t.reg_no = u.reg_no;

  SELECT
    count(*) FILTER (WHERE is_new),
    count(*) FILTER (WHERE NOT is_new)
  INTO v_new_participants, v_existing_participants
  FROM tmp_upserted_participants;

  WITH inserted_regs AS (
    INSERT INTO public.registrations (participant_id, event_id, team_name)
    SELECT participant_id, p_event_id, team_name
    FROM tmp_upserted_participants
    ON CONFLICT (participant_id, event_id) DO NOTHING
    RETURNING id
  )
  SELECT count(*) INTO v_new_registrations FROM inserted_regs;

  v_already_registered := GREATEST(v_deduped_count - v_new_registrations, 0);

  RETURN jsonb_build_object(
    'new_participants', v_new_participants,
    'existing_participants', v_existing_participants,
    'new_registrations', v_new_registrations,
    'already_registered_skipped', v_already_registered,
    'duplicate_in_sheet_skipped', v_duplicate_in_sheet
  );
END;
$$;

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
  v_is_superior boolean := private.is_active_superior();
  v_reg public.registrations%ROWTYPE;
  v_action_type text;
  v_marked_local_date date;
  v_today_local_date date;
BEGIN
  IF v_actor IS NULL OR NOT private.is_active_member() THEN
    RAISE EXCEPTION 'Forbidden: active member account required';
  END IF;

  SELECT * INTO v_reg
  FROM public.registrations
  WHERE id = p_registration_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Registration not found';
  END IF;

  IF NOT private.can_mark_event_attendance(v_reg.event_id) THEN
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
  IF v_actor IS NULL OR NOT private.is_active_member() THEN
    RAISE EXCEPTION 'Forbidden: active member account required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF NOT private.can_mark_event_attendance(p_event_id) THEN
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
$$;

CREATE OR REPLACE FUNCTION public.import_event_marks(
  p_event_id uuid,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor text := auth.uid();
  v_inserted integer := 0;
  v_updated integer := 0;
BEGIN
  IF v_actor IS NULL OR NOT private.is_active_superior() THEN
    RAISE EXCEPTION 'Forbidden: superior role required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.events WHERE id = p_event_id) THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  IF p_rows IS NULL OR jsonb_typeof(p_rows) <> 'array' THEN
    RAISE EXCEPTION 'p_rows must be a JSON array';
  END IF;

  WITH parsed AS (
    SELECT DISTINCT ON (upper(btrim(r->>'reg_no')))
      upper(btrim(r->>'reg_no')) AS reg_no,
      (r->>'marks')::numeric(7,2) AS marks,
      (r->>'max_marks')::numeric(7,2) AS max_marks,
      COALESCE(btrim(r->>'remarks'), '') AS remarks
    FROM jsonb_array_elements(p_rows) AS r
    WHERE COALESCE(btrim(r->>'reg_no'), '') <> ''
    ORDER BY upper(btrim(r->>'reg_no'))
  ),
  matched AS (
    SELECT
      reg.id AS registration_id,
      p.marks,
      p.max_marks,
      p.remarks
    FROM parsed p
    JOIN public.participants pt ON pt.reg_no = p.reg_no
    JOIN public.registrations reg ON reg.participant_id = pt.id AND reg.event_id = p_event_id
    WHERE private.is_registration_eligible_for_marks(reg.id)
  ),
  upserted AS (
    INSERT INTO public.event_marks (registration_id, marks, max_marks, remarks, entered_by)
    SELECT registration_id, marks, max_marks, remarks, v_actor
    FROM matched
    ON CONFLICT (registration_id) DO UPDATE SET
      marks = EXCLUDED.marks,
      max_marks = EXCLUDED.max_marks,
      remarks = EXCLUDED.remarks,
      entered_by = v_actor,
      updated_at = now()
    RETURNING (xmax = 0) AS is_new
  )
  SELECT
    count(*) FILTER (WHERE is_new),
    count(*) FILTER (WHERE NOT is_new)
  INTO v_inserted, v_updated
  FROM upserted;

  RETURN jsonb_build_object(
    'inserted_count', v_inserted,
    'updated_count', v_updated
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.get_activity_log_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_metrics jsonb;
BEGIN
  IF private.current_member_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT jsonb_build_object(
    'total_actions',
      (SELECT count(*) FROM public.activity_logs
       WHERE created_at >= now() - interval '24 hours'),
    'profile_views',
      (SELECT count(*) FROM public.activity_logs
       WHERE action = 'profile.viewed'
         AND created_at >= now() - interval '24 hours'),
    'active_members',
      (SELECT count(DISTINCT actor_id) FROM public.activity_logs
       WHERE created_at >= now() - interval '24 hours'),
    'most_viewed_profile',
      (SELECT jsonb_build_object(
          'target_id', target_id,
          'target_label', target_label,
          'views', count(*)
        )
       FROM public.activity_logs
       WHERE action = 'profile.viewed'
         AND created_at >= now() - interval '24 hours'
       GROUP BY target_id, target_label
       ORDER BY count(*) DESC, max(created_at) DESC
       LIMIT 1)
  )
  INTO v_metrics;

  RETURN v_metrics;
END;
$$;

REVOKE ALL ON FUNCTION public.import_event_participants(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_registration_attendance(uuid, boolean, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bulk_mark_event_attendance(uuid, uuid[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.import_event_marks(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_activity_log_metrics() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.import_event_participants(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_registration_attendance(uuid, boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bulk_mark_event_attendance(uuid, uuid[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_event_marks(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_activity_log_metrics() TO authenticated;
