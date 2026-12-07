-- Preserve event data while allowing superiors to archive events from the active list.
ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_events_active_date_desc
  ON public.events (event_date DESC, created_at DESC)
  WHERE archived_at IS NULL;
