-- ============================================================================
-- 0007: Idempotent normalization of existing department names on members
--       and participants tables.
-- ============================================================================

CREATE OR REPLACE FUNCTION pg_temp.norm_dept(raw_dept text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE lower(regexp_replace(trim(COALESCE(raw_dept, '')), '\.', '', 'g'))
    WHEN 'cse' THEN 'Computer Science and Engineering'
    WHEN 'cs' THEN 'Computer Science and Engineering'
    WHEN 'computer science' THEN 'Computer Science and Engineering'
    WHEN 'computer science engineering' THEN 'Computer Science and Engineering'
    WHEN 'computer science & engineering' THEN 'Computer Science and Engineering'
    WHEN 'it' THEN 'Information Technology'
    WHEN 'info tech' THEN 'Information Technology'
    WHEN 'aids' THEN 'Artificial Intelligence and Data Science'
    WHEN 'ai&ds' THEN 'Artificial Intelligence and Data Science'
    WHEN 'ai & ds' THEN 'Artificial Intelligence and Data Science'
    WHEN 'ai and ds' THEN 'Artificial Intelligence and Data Science'
    WHEN 'ai-ds' THEN 'Artificial Intelligence and Data Science'
    WHEN 'aiml' THEN 'Artificial Intelligence and Data Science'
    WHEN 'ai&ml' THEN 'Artificial Intelligence and Data Science'
    WHEN 'ai & ml' THEN 'Artificial Intelligence and Data Science'
    WHEN 'data science' THEN 'Artificial Intelligence and Data Science'
    WHEN 'ece' THEN 'Electronics and Communication Engineering'
    WHEN 'electronics & communication' THEN 'Electronics and Communication Engineering'
    WHEN 'electronics & communication engineering' THEN 'Electronics and Communication Engineering'
    WHEN 'eee' THEN 'Electrical and Electronics Engineering'
    WHEN 'electrical & electronics' THEN 'Electrical and Electronics Engineering'
    WHEN 'electrical & electronics engineering' THEN 'Electrical and Electronics Engineering'
    WHEN 'mech' THEN 'Mechanical Engineering'
    WHEN 'mechanical' THEN 'Mechanical Engineering'
    WHEN 'civil' THEN 'Civil Engineering'
    WHEN 'biotech' THEN 'Biotechnology'
    WHEN 'bio tech' THEN 'Biotechnology'
    WHEN 'bio-tech' THEN 'Biotechnology'
    WHEN 'chem' THEN 'Chemical Engineering'
    WHEN 'chemical' THEN 'Chemical Engineering'
    WHEN 'auto' THEN 'Automobile Engineering'
    WHEN 'automobile' THEN 'Automobile Engineering'
    WHEN 'bca' THEN 'Computer Applications'
    WHEN 'mca' THEN 'Computer Applications'
    WHEN 'mba' THEN 'Management Studies'
    WHEN 'bba' THEN 'Management Studies'
    ELSE trim(COALESCE(raw_dept, ''))
  END;
$$;

UPDATE public.members
SET department = pg_temp.norm_dept(department)
WHERE department IS DISTINCT FROM pg_temp.norm_dept(department);

UPDATE public.participants
SET department = pg_temp.norm_dept(department)
WHERE department IS DISTINCT FROM pg_temp.norm_dept(department);
