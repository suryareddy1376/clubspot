-- ============================================================================
-- Hidden Super Admin role, inherited elevated permissions, and audit history
-- ============================================================================

ALTER TABLE public.members
  DROP CONSTRAINT IF EXISTS members_role_check;

ALTER TABLE public.members
  ADD CONSTRAINT members_role_check
  CHECK (role IN ('member', 'superior', 'super_admin'));

CREATE OR REPLACE FUNCTION public.current_member_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.members
  WHERE id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_superior_or_above()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_member_role() IN ('superior', 'super_admin'), false);
$$;

CREATE OR REPLACE FUNCTION public.is_active_superior()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_active_member() AND public.is_superior_or_above();
$$;

DROP POLICY IF EXISTS members_select_active ON public.members;
DROP POLICY IF EXISTS members_select_authenticated ON public.members;
DROP POLICY IF EXISTS members_select_visible ON public.members;
CREATE POLICY members_select_visible ON public.members
  FOR SELECT TO authenticated
  USING (
    public.is_active_member()
    AND (
      role <> 'super_admin'
      OR public.current_member_role() = 'super_admin'
    )
  );

DROP POLICY IF EXISTS members_insert_superior ON public.members;
CREATE POLICY members_insert_superior ON public.members
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_superior()
    AND role <> 'super_admin'
  );

DROP POLICY IF EXISTS members_update_self_or_superior ON public.members;
CREATE POLICY members_update_self_or_superior ON public.members
  FOR UPDATE TO authenticated
  USING (
    (
      public.is_active_member()
      AND id = (SELECT auth.uid())
    )
    OR (
      public.is_active_superior()
      AND (
        public.current_member_role() = 'super_admin'
        OR role <> 'super_admin'
      )
    )
  )
  WITH CHECK (
    (
      public.is_active_member()
      AND id = (SELECT auth.uid())
    )
    OR (
      public.is_active_superior()
      AND (
        public.current_member_role() = 'super_admin'
        OR role <> 'super_admin'
      )
    )
  );

DROP POLICY IF EXISTS members_delete_superior ON public.members;
CREATE POLICY members_delete_superior ON public.members
  FOR DELETE TO authenticated
  USING (
    public.is_active_superior()
    AND (
      public.current_member_role() = 'super_admin'
      OR role <> 'super_admin'
    )
  );

CREATE OR REPLACE FUNCTION public.guard_member_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_jwt_role text := COALESCE(current_setting('request.jwt.claim.role', true), '');
  v_is_trusted_admin boolean :=
    COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role'
    OR session_user IN ('postgres', 'supabase_admin');
  v_other_active_superiors integer;
BEGIN
  IF NOT v_is_trusted_admin AND NOT public.is_active_superior() THEN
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

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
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

CREATE INDEX IF NOT EXISTS idx_activity_logs_created_at
  ON public.activity_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor
  ON public.activity_logs (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_action
  ON public.activity_logs (action, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_logs_target
  ON public.activity_logs (target_type, target_id, created_at DESC);

ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS activity_logs_select_super_admin_only ON public.activity_logs;
CREATE POLICY activity_logs_select_super_admin_only ON public.activity_logs
  FOR SELECT TO authenticated
  USING (public.current_member_role() = 'super_admin');

DROP POLICY IF EXISTS activity_logs_insert_self ON public.activity_logs;
CREATE POLICY activity_logs_insert_self ON public.activity_logs
  FOR INSERT TO authenticated
  WITH CHECK (
    actor_id = auth.uid()
    AND actor_role = public.current_member_role()
    AND actor_role <> 'super_admin'
  );

REVOKE ALL ON public.activity_logs FROM anon, public;
GRANT SELECT, INSERT ON public.activity_logs TO authenticated;
REVOKE UPDATE, DELETE ON public.activity_logs FROM anon, authenticated, public;

CREATE OR REPLACE FUNCTION public.get_activity_log_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_metrics jsonb;
BEGIN
  IF public.current_member_role() IS DISTINCT FROM 'super_admin' THEN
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

REVOKE ALL ON FUNCTION public.get_activity_log_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_activity_log_metrics() TO authenticated;
