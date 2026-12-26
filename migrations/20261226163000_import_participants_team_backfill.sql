-- Backfill blank team_name on already-registered rows during Excel/CSV re-import
-- without overwriting manual team assignments made on the Teams tab.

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

  WITH upserted_regs AS (
    INSERT INTO public.registrations (participant_id, event_id, team_name)
    SELECT participant_id, p_event_id, team_name
    FROM tmp_upserted_participants
    ON CONFLICT (participant_id, event_id) DO UPDATE SET
      team_name = CASE
        WHEN btrim(COALESCE(public.registrations.team_name, '')) = ''
          AND btrim(EXCLUDED.team_name) <> ''
        THEN EXCLUDED.team_name
        ELSE public.registrations.team_name
      END
    RETURNING (xmax = 0) AS is_inserted
  )
  SELECT count(*) FILTER (WHERE is_inserted) INTO v_new_registrations FROM upserted_regs;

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
