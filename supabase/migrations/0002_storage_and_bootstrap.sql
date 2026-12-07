-- ============================================================================
-- ClubSpot Storage Bucket & Policies for Member Profile Photos (2 MB max)
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'member-photos',
  'member-photos',
  false,
  2097152,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Active members can view any member's profile photo inside the authenticated portal.
DROP POLICY IF EXISTS member_photos_select_active ON storage.objects;
CREATE POLICY member_photos_select_active ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND public.is_active_member()
  );

-- Members can upload/update/delete ONLY inside their own folder: <auth.uid()>/<filename>
DROP POLICY IF EXISTS member_photos_insert_own ON storage.objects;
CREATE POLICY member_photos_insert_own ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'member-photos'
    AND public.is_active_member()
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

DROP POLICY IF EXISTS member_photos_update_own ON storage.objects;
CREATE POLICY member_photos_update_own ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND public.is_active_member()
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'member-photos'
    AND public.is_active_member()
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

DROP POLICY IF EXISTS member_photos_delete_own ON storage.objects;
CREATE POLICY member_photos_delete_own ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND public.is_active_member()
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );
