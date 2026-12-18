-- ============================================================================
-- 0006: Session-based attendance (1 or multiple sessions per event)
--       Supports individual and bulk team attendance marking.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.event_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  name text NOT NULL,
  session_order integer NOT NULL DEFAULT 1,
  session_date date,
  created_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (event_id, name)
);

CREATE INDEX IF NOT EXISTS idx_event_sessions_event_order
  ON public.event_sessions (event_id, session_order, created_at);

ALTER TABLE public.event_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS event_sessions_select_active ON public.event_sessions;
CREATE POLICY event_sessions_select_active ON public.event_sessions
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS event_sessions_insert_superior ON public.event_sessions;
CREATE POLICY event_sessions_insert_superior ON public.event_sessions
  FOR INSERT TO authenticated
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS event_sessions_update_superior ON public.event_sessions;
CREATE POLICY event_sessions_update_superior ON public.event_sessions
  FOR UPDATE TO authenticated
  USING (public.is_active_superior())
  WITH CHECK (public.is_active_superior());

DROP POLICY IF EXISTS event_sessions_delete_superior ON public.event_sessions;
CREATE POLICY event_sessions_delete_superior ON public.event_sessions
  FOR DELETE TO authenticated
  USING (public.is_active_superior());

REVOKE ALL ON public.event_sessions FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_sessions TO authenticated;

CREATE TABLE IF NOT EXISTS public.session_attendance (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.event_sessions(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  registration_id uuid NOT NULL REFERENCES public.registrations(id) ON DELETE CASCADE,
  attended boolean NOT NULL DEFAULT false,
  marked_at timestamptz,
  marked_by uuid REFERENCES public.members(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (session_id, registration_id)
);

CREATE INDEX IF NOT EXISTS idx_session_attendance_event_session
  ON public.session_attendance (event_id, session_id);
CREATE INDEX IF NOT EXISTS idx_session_attendance_registration
  ON public.session_attendance (registration_id);

DROP TRIGGER IF EXISTS trg_session_attendance_updated_at ON public.session_attendance;
CREATE TRIGGER trg_session_attendance_updated_at
  BEFORE UPDATE ON public.session_attendance
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.session_attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS session_attendance_select_active ON public.session_attendance;
CREATE POLICY session_attendance_select_active ON public.session_attendance
  FOR SELECT TO authenticated
  USING (public.is_active_member());

DROP POLICY IF EXISTS session_attendance_insert_allowed ON public.session_attendance;
CREATE POLICY session_attendance_insert_allowed ON public.session_attendance
  FOR INSERT TO authenticated
  WITH CHECK (public.can_mark_event_attendance(event_id));

DROP POLICY IF EXISTS session_attendance_update_allowed ON public.session_attendance;
CREATE POLICY session_attendance_update_allowed ON public.session_attendance
  FOR UPDATE TO authenticated
  USING (public.can_mark_event_attendance(event_id))
  WITH CHECK (public.can_mark_event_attendance(event_id));

DROP POLICY IF EXISTS session_attendance_delete_superior ON public.session_attendance;
CREATE POLICY session_attendance_delete_superior ON public.session_attendance
  FOR DELETE TO authenticated
  USING (public.is_active_superior());

REVOKE ALL ON public.session_attendance FROM anon, public;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.session_attendance TO authenticated;
