-- Super Admin one-click clear for public.activity_logs
-- Enforced with RLS and a SECURITY INVOKER RPC so regular members and
-- superiors can never delete audit records.

DROP POLICY IF EXISTS activity_logs_delete_super_admin_only ON public.activity_logs;
CREATE POLICY activity_logs_delete_super_admin_only ON public.activity_logs
  FOR DELETE TO authenticated
  USING (
    private.is_active_member()
    AND private.current_member_role() = 'super_admin'
  );

GRANT DELETE ON public.activity_logs TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_activity_logs()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_deleted_count bigint := 0;
BEGIN
  IF NOT private.is_active_member()
     OR private.current_member_role() IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Forbidden: only active super admins can clear activity logs';
  END IF;

  DELETE FROM public.activity_logs;
  GET DIAGNOSTICS v_deleted_count = ROW_COUNT;

  RETURN jsonb_build_object('deleted_count', v_deleted_count);
END;
$$;

REVOKE ALL ON FUNCTION public.clear_activity_logs() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_activity_logs() TO authenticated;
