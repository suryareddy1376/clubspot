-- Phase 2 Performance Optimization: pg_trgm search indexes, event counts view,
-- and SQL dashboard aggregation RPC (all security_invoker / SECURITY INVOKER
-- so Postgres RLS policies remain strictly enforced).

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Trigram GIN indexes to accelerate case-insensitive participant name and reg_no searches.
CREATE INDEX IF NOT EXISTS idx_participants_full_name_trgm
  ON public.participants USING gin (lower(full_name) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_participants_reg_no_trgm
  ON public.participants USING gin (reg_no gin_trgm_ops);

-- Non-archived events enriched with registration and attendance counts in SQL.
CREATE OR REPLACE VIEW public.v_events_with_counts
WITH (security_invoker = true) AS
SELECT
  e.*,
  COUNT(r.id)::integer AS registered_count,
  COUNT(r.id) FILTER (WHERE r.attended = true)::integer AS attended_count
FROM public.events e
LEFT JOIN public.registrations r ON r.event_id = e.id
WHERE e.archived_at IS NULL
GROUP BY e.id;

REVOKE ALL ON public.v_events_with_counts FROM PUBLIC, anon;
GRANT SELECT ON public.v_events_with_counts TO authenticated;

-- Club-wide dashboard summary aggregated in SQL (avoids downloading full tables
-- into Node.js and avoids PostgREST's 1,000-row cap).
CREATE OR REPLACE FUNCTION public.get_overall_dashboard_summary()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  WITH active_events AS (
    SELECT e.id, e.name, e.event_date, e.status, e.created_at
    FROM public.events e
    WHERE e.archived_at IS NULL
  ),
  active_regs AS (
    SELECT r.participant_id, r.event_id, r.attended
    FROM public.registrations r
    INNER JOIN active_events e ON e.id = r.event_id
  ),
  totals AS (
    SELECT
      (SELECT count(*)::integer FROM public.participants) AS total_participants,
      (SELECT count(*)::integer FROM active_events) AS total_events,
      (SELECT count(*)::integer FROM active_events WHERE status = 'completed') AS completed_events,
      (SELECT count(*)::integer FROM active_events WHERE status = 'ongoing') AS ongoing_events,
      (SELECT count(*)::integer FROM active_events WHERE status = 'upcoming') AS upcoming_events,
      (SELECT count(*)::integer FROM active_regs) AS total_registrations,
      (SELECT count(*)::integer FROM active_regs WHERE attended = true) AS total_attended
  ),
  participant_rollups AS (
    SELECT
      ar.participant_id,
      count(DISTINCT ar.event_id) AS reg_event_count,
      count(DISTINCT ar.event_id) FILTER (WHERE ar.attended = true) AS att_event_count
    FROM active_regs ar
    GROUP BY ar.participant_id
  ),
  repeats AS (
    SELECT
      count(*) FILTER (WHERE reg_event_count >= 2)::integer AS repeat_registered,
      count(*) FILTER (WHERE att_event_count >= 2)::integer AS repeat_attended
    FROM participant_rollups
  ),
  event_counts AS (
    SELECT
      e.id,
      e.name,
      e.event_date,
      e.status,
      count(r.event_id)::integer AS registered_count,
      count(r.event_id) FILTER (WHERE r.attended = true)::integer AS attended_count
    FROM active_events e
    LEFT JOIN active_regs r ON r.event_id = e.id
    GROUP BY e.id, e.name, e.event_date, e.status
  ),
  dept_counts AS (
    SELECT
      COALESCE(NULLIF(btrim(p.department), ''), 'Unspecified') AS department,
      count(*)::integer AS registered,
      count(*) FILTER (WHERE ar.attended = true)::integer AS attended
    FROM active_regs ar
    LEFT JOIN public.participants p ON p.id = ar.participant_id
    GROUP BY 1
  )
  SELECT jsonb_build_object(
    'total_participants', t.total_participants,
    'total_events', t.total_events,
    'completed_events', t.completed_events,
    'ongoing_events', t.ongoing_events,
    'upcoming_events', t.upcoming_events,
    'repeat_registered_participants', rp.repeat_registered,
    'repeat_registered_rate',
      CASE
        WHEN t.total_participants > 0
          THEN round((rp.repeat_registered::numeric / t.total_participants::numeric) * 100, 1)
        ELSE 0
      END,
    'repeat_attended_participants', rp.repeat_attended,
    'repeat_attended_rate',
      CASE
        WHEN t.total_participants > 0
          THEN round((rp.repeat_attended::numeric / t.total_participants::numeric) * 100, 1)
        ELSE 0
      END,
    'total_registrations', t.total_registrations,
    'total_attended', t.total_attended,
    'overall_attendance_rate',
      CASE
        WHEN t.total_registrations > 0
          THEN round((t.total_attended::numeric / t.total_registrations::numeric) * 100, 1)
        ELSE 0
      END,
    'event_trend',
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'eventId', ec.id,
              'eventName', ec.name,
              'eventDate', ec.event_date,
              'status', ec.status,
              'registeredCount', ec.registered_count,
              'attendedCount', ec.attended_count,
              'attendanceRate',
                CASE
                  WHEN ec.registered_count > 0
                    THEN round((ec.attended_count::numeric / ec.registered_count::numeric) * 100, 1)
                  ELSE 0
                END
            )
            ORDER BY ec.event_date ASC, ec.name ASC
          )
          FROM event_counts ec
        ),
        '[]'::jsonb
      ),
    'department_split',
      COALESCE(
        (
          SELECT jsonb_agg(
            jsonb_build_object(
              'department', dc.department,
              'registered', dc.registered,
              'attended', dc.attended
            )
            ORDER BY dc.registered DESC, dc.department ASC
          )
          FROM dept_counts dc
        ),
        '[]'::jsonb
      )
  )
  FROM totals t
  CROSS JOIN repeats rp;
$$;

REVOKE ALL ON FUNCTION public.get_overall_dashboard_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_overall_dashboard_summary() TO authenticated;
