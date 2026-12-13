-- Phase 13: Remove the obsolete staging path from the PUBLIC destination bucket.
-- Current uploads target allocated partners/... object keys. Temporary files,
-- when used, belong in the separate private partner-references-staging bucket.

ALTER POLICY "Partner references authenticated insert"
ON storage.objects
WITH CHECK (
  bucket_id = 'partner-references'
  AND (
    public.is_editor_role()
    OR (
      (storage.foldername(name))[1] = 'partners'
      AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND public.is_partner_admin(((storage.foldername(name))[2])::uuid)
    )
  )
);

ALTER POLICY "Partner references authenticated update"
ON storage.objects
USING (
  bucket_id = 'partner-references'
  AND (
    public.is_editor_role()
    OR (
      (storage.foldername(name))[1] = 'partners'
      AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND public.is_partner_admin(((storage.foldername(name))[2])::uuid)
    )
  )
)
WITH CHECK (
  bucket_id = 'partner-references'
  AND (
    public.is_editor_role()
    OR (
      (storage.foldername(name))[1] = 'partners'
      AND (storage.foldername(name))[2] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      AND public.is_partner_admin(((storage.foldername(name))[2])::uuid)
    )
  )
);
