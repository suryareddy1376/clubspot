-- ============================================================================
-- ClubSpot Initial Schema, Triggers, RLS Policies, and Atomic RPCs
-- Target: Supabase PostgreSQL 15+
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Core Tables
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.members (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'superior')),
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
  created_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_id uuid NOT NULL REFERENCES public.participants(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  attended boolean NOT NULL DEFAULT false,
  marked_at timestamptz,
  marked_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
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
  changed_by uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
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
  entered_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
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
  uploaded_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ----------------------------------------------------------------------------
-- 2. Performance Indexes (1,000 - 2,000+ participants, instant search)
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_participants_reg_no_pattern
  ON public.participants (reg_no text_pattern_ops);

CREATE INDEX IF NOT EXISTS idx_participants_full_name_lower
  ON public.participants (lower(full_name));

CREATE INDEX IF NOT EXISTS idx_participants_department
  ON public.participants (department);

CREATE INDEX IF NOT EXISTS idx_events_date_desc
  ON public.events (event_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_registrations_event_attended
  ON public.registrations (event_id, attended);

CREATE INDEX IF NOT EXISTS idx_registrations_participant
  ON public.registrations (participant_id);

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

CREATE INDEX IF NOT EXISTS idx_events_created_by
  ON public.events (created_by);

CREATE INDEX IF NOT EXISTS idx_registrations_marked_by
  ON public.registrations (marked_by);

CREATE INDEX IF NOT EXISTS idx_files_display_name_lower
  ON public.files (lower(display_name));

CREATE INDEX IF NOT EXISTS idx_files_event_id
  ON public.files (event_id);

CREATE INDEX IF NOT EXISTS idx_files_uploaded_by
  ON public.files (uploaded_by);

-- ----------------------------------------------------------------------------
-- 3. Role & Active-Status Helper Functions
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_active_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.members
    WHERE id = auth.uid()
      AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_active_superior()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.members
    WHERE id = auth.uid()
      AND is_active = true
      AND role = 'superior'
  );
$$;

-- ----------------------------------------------------------------------------
-- 4. Integrity & Security Triggers
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_members_updated_at ON public.members;
CREATE TRIGGER trg_members_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_participants_updated_at ON public.participants;
CREATE TRIGGER trg_participants_updated_at
  BEFORE UPDATE ON public.participants
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_events_updated_at ON public.events;
CREATE TRIGGER trg_events_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_event_marks_updated_at ON public.event_marks;
CREATE TRIGGER trg_event_marks_updated_at
  BEFORE UPDATE ON public.event_marks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_files_updated_at ON public.files;
CREATE TRIGGER trg_files_updated_at
  BEFORE UPDATE ON public.files
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Prevent members from escalating their own role, toggling is_active, or changing email,
-- and prevent removing the final active superior from the club.
CREATE OR REPLACE FUNCTION public.guard_member_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_other_active_superiors integer;
BEGIN
  IF v_jwt_role <> 'service_role' AND NOT public.is_active_superior() THEN
    IF NEW.id IS DISTINCT FROM OLD.id
       OR NEW.email IS DISTINCT FROM OLD.email
       OR NEW.role IS DISTINCT FROM OLD.role
       OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
      RAISE EXCEPTION 'Only superiors can modify role, active status, or email';
    END IF;
  END IF;

  IF v_jwt_role <> 'service_role' AND OLD.id = (select auth.uid()) AND (NEW.role <> OLD.role OR NEW.is_active = false) THEN
    RAISE EXCEPTION 'Cannot demote or deactivate your own account';
  END IF;

  IF OLD.role = 'superior' AND OLD.is_active = true AND (NEW.role <> 'superior' OR NEW.is_active = false) THEN
    SELECT count(*) INTO v_other_active_superiors
    FROM public.members
    WHERE role = 'superior'
      AND is_active = true
      AND id <> OLD.id;

    IF v_other_active_superiors = 0 THEN
      RAISE EXCEPTION 'Cannot demote or deactivate the last active superior';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_member_update ON public.members;
CREATE TRIGGER trg_guard_member_update
  BEFORE UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.guard_member_update();

-- Enforce that attendance_log rows are never mutated once inserted.
CREATE OR REPLACE FUNCTION public.guard_attendance_log_no_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'attendance_log is immutable and insert-only';
END;
$$;

DROP TRIGGER IF EXISTS trg_attendance_log_no_update ON public.attendance_log;
CREATE TRIGGER trg_attendance_log_no_update
  BEFORE UPDATE ON public.attendance_log
  FOR EACH ROW EXECUTE FUNCTION public.guard_attendance_log_no_update();

-- Enforce US6 invariant: Marks can only exist for registrations marked attended = true.
CREATE OR REPLACE FUNCTION public.guard_event_marks_present()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.registrations r
    WHERE r.id = NEW.registration_id
      AND r.attended = true
  ) THEN
    RAISE EXCEPTION 'Marks can only be entered for participants marked present';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_event_marks_present ON public.event_marks;
CREATE TRIGGER trg_guard_event_marks_present
  BEFORE INSERT OR UPDATE ON public.event_marks
  FOR EACH ROW EXECUTE FUNCTION public.guard_event_marks_present();

-- Prevent unmarking attendance while marks exist for the registration.
CREATE OR REPLACE FUNCTION public.guard_registration_unmark_with_marks()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.attended = true AND NEW.attended = false THEN
    IF EXISTS (
      SELECT 1 FROM public.event_marks em WHERE em.registration_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'Cannot mark participant absent while marks are recorded. Remove marks first.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_registration_unmark_with_marks ON public.registrations;
CREATE TRIGGER trg_guard_registration_unmark_with_marks
  BEFORE UPDATE ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION public.guard_registration_unmark_with_marks();

-- ----------------------------------------------------------------------------
-- 5. Row-Level Security (RLS)
-- ----------------------------------------------------------------------------

ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;

-- members: every active member can view all member profiles, edit only their own;
-- superiors can insert, update, and delete any member.
DROP POLICY IF EXISTS members_select_active ON public.members;
CREATE POLICY members_select_active ON public.members
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS members_insert_superior ON public.members;
CREATE POLICY members_insert_superior ON public.members
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS members_update_self_or_superior ON public.members;
CREATE POLICY members_update_self_or_superior ON public.members
  FOR UPDATE TO authenticated
  USING (public.is_active_superior() OR (public.is_active_member() AND id = (select auth.uid())))
  WITH CHECK (public.is_active_superior() OR (public.is_active_member() AND id = (select auth.uid())));

DROP POLICY IF EXISTS members_delete_superior ON public.members;
CREATE POLICY members_delete_superior ON public.members
  FOR DELETE TO authenticated
  USING (public.is_active_superior());

-- participants: active members read; superiors write.
DROP POLICY IF EXISTS participants_select_active ON public.participants;
CREATE POLICY participants_select_active ON public.participants
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS participants_insert_superior ON public.participants;
CREATE POLICY participants_insert_superior ON public.participants
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS participants_update_superior ON public.participants;
CREATE POLICY participants_update_superior ON public.participants
  FOR UPDATE TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS participants_delete_superior ON public.participants;
CREATE POLICY participants_delete_superior ON public.participants
  FOR DELETE TO authenticated
  USING (public.is_active_superior());

-- events: active members read; superiors write.
DROP POLICY IF EXISTS events_select_active ON public.events;
CREATE POLICY events_select_active ON public.events
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS events_insert_superior ON public.events;
CREATE POLICY events_insert_superior ON public.events
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS events_update_superior ON public.events;
CREATE POLICY events_update_superior ON public.events
  FOR UPDATE TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS events_delete_superior ON public.events;
CREATE POLICY events_delete_superior ON public.events
  FOR DELETE TO authenticated
  USING (public.is_active_superior());

-- registrations: active members read; direct writes restricted to superiors
-- (members mutate attendance via set_registration_attendance & bulk_mark_event_attendance RPCs).
DROP POLICY IF EXISTS registrations_select_active ON public.registrations;
CREATE POLICY registrations_select_active ON public.registrations
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS registrations_insert_superior ON public.registrations;
CREATE POLICY registrations_insert_superior ON public.registrations
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS registrations_update_superior ON public.registrations;
CREATE POLICY registrations_update_superior ON public.registrations
  FOR UPDATE TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS registrations_delete_superior ON public.registrations;
CREATE POLICY registrations_delete_superior ON public.registrations
  FOR DELETE TO authenticated
  USING (public.is_active_superior());

-- attendance_log: active members read; inserts happen exclusively via atomic RPCs.
DROP POLICY IF EXISTS attendance_log_select_active ON public.attendance_log;
CREATE POLICY attendance_log_select_active ON public.attendance_log
  FOR SELECT TO authenticated
  USING (public.is_active_member());

REVOKE UPDATE, DELETE ON public.attendance_log FROM anon, authenticated;

-- event_marks: STRICTLY superior only (read & write).
DROP POLICY IF EXISTS event_marks_superior_all ON public.event_marks;
CREATE POLICY event_marks_superior_all ON public.event_marks
  FOR ALL TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

-- files: STRICTLY superior only (read & write).
DROP POLICY IF EXISTS files_superior_all ON public.files;
CREATE POLICY files_superior_all ON public.files
  FOR ALL TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

-- ----------------------------------------------------------------------------
-- 6. Transactional RPC Functions
-- ----------------------------------------------------------------------------

-- Atomic Excel participant import: upserts participants by normalized reg_no
-- and registers each participant once for the event in one transaction.
CREATE OR REPLACE FUNCTION public.import_event_participants(
  p_event_id uuid,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
  IF NOT public.is_active_superior() THEN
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
    phone text NOT NULL
  ) ON COMMIT DROP;

  INSERT INTO tmp_import_rows (reg_no, full_name, department, year_of_study, email, phone)
  SELECT DISTINCT ON (upper(btrim(r->>'reg_no')))
    upper(btrim(r->>'reg_no')) AS reg_no,
    btrim(r->>'full_name') AS full_name,
    btrim(r->>'department') AS department,
    COALESCE(btrim(r->>'year_of_study'), '') AS year_of_study,
    COALESCE(btrim(r->>'email'), '') AS email,
    COALESCE(btrim(r->>'phone'), '') AS phone
  FROM jsonb_array_elements(p_rows) AS r
  WHERE COALESCE(btrim(r->>'reg_no'), '') <> ''
  ORDER BY upper(btrim(r->>'reg_no'));

  SELECT count(*) INTO v_deduped_count FROM tmp_import_rows;
  v_duplicate_in_sheet := GREATEST(v_total_input - v_deduped_count, 0);

  CREATE TEMP TABLE tmp_upserted_participants (
    participant_id uuid NOT NULL,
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
    RETURNING id, (xmax = 0) AS is_new
  )
  INSERT INTO tmp_upserted_participants (participant_id, is_new)
  SELECT id, is_new FROM upserted;

  SELECT
    count(*) FILTER (WHERE is_new),
    count(*) FILTER (WHERE NOT is_new)
  INTO v_new_participants, v_existing_participants
  FROM tmp_upserted_participants;

  WITH inserted_regs AS (
    INSERT INTO public.registrations (participant_id, event_id)
    SELECT participant_id, p_event_id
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

-- Atomic single attendance toggle with same-day undo rule and immutable audit log.
CREATE OR REPLACE FUNCTION public.set_registration_attendance(
  p_registration_id uuid,
  p_attended boolean,
  p_timezone text DEFAULT 'Asia/Kolkata',
  p_note text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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

-- Atomic bulk mark-all-present for an event (optionally scoped to a subset of registration IDs).
CREATE OR REPLACE FUNCTION public.bulk_mark_event_attendance(
  p_event_id uuid,
  p_registration_ids uuid[] DEFAULT NULL,
  p_note text DEFAULT 'Bulk mark present'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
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

-- Atomic Excel marks import for present participants of an event.
CREATE OR REPLACE FUNCTION public.import_event_marks(
  p_event_id uuid,
  p_rows jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_inserted integer := 0;
  v_updated integer := 0;
BEGIN
  IF v_actor IS NULL OR NOT public.is_active_superior() THEN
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
    WHERE reg.attended = true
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

REVOKE ALL ON FUNCTION public.is_active_member() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.is_active_superior() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.import_event_participants(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_registration_attendance(uuid, boolean, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.bulk_mark_event_attendance(uuid, uuid[], text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.import_event_marks(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_member_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_attendance_log_no_update() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_event_marks_present() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_registration_unmark_with_marks() FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.is_active_member() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_superior() TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_event_participants(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_registration_attendance(uuid, boolean, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bulk_mark_event_attendance(uuid, uuid[], text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.import_event_marks(uuid, jsonb) TO authenticated;
