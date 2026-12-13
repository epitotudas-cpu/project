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
    OR (
      name LIKE 'staging/uploads/%.tmp'
      AND EXISTS (
        SELECT 1
        FROM public.reference_upload_intents rui
        WHERE ('staging/uploads/' || rui.id::text || '.tmp') = objects.name
          AND rui.expires_at > now()
          AND rui.user_id = auth.uid()
      )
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
    OR (
      name LIKE 'staging/uploads/%.tmp'
      AND EXISTS (
        SELECT 1
        FROM public.reference_upload_intents rui
        WHERE ('staging/uploads/' || rui.id::text || '.tmp') = objects.name
          AND rui.expires_at > now()
          AND rui.user_id = auth.uid()
      )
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
    OR (
      name LIKE 'staging/uploads/%.tmp'
      AND EXISTS (
        SELECT 1
        FROM public.reference_upload_intents rui
        WHERE ('staging/uploads/' || rui.id::text || '.tmp') = objects.name
          AND rui.expires_at > now()
          AND rui.user_id = auth.uid()
      )
    )
  )
);
