-- Phase 12: Validate finalized Storage object metadata against its upload intent.
-- Does not change schema or RPC signature. This checks object existence, size
-- and declared MIME metadata; it does not inspect image magic bytes.
CREATE OR REPLACE FUNCTION public.finalize_reference_image(p_intent_id uuid, p_caption text DEFAULT NULL::text, p_width integer DEFAULT 1600, p_height integer DEFAULT 1067, p_size_bytes bigint DEFAULT 0, p_is_cover boolean DEFAULT false)
 RETURNS TABLE(success boolean, error_code text, image_id uuid, permanent_object_key text, permanent_thumb_key text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_ref_id uuid;
  v_partner_id uuid;
  v_intent record;
  v_order integer;
  v_cover boolean := COALESCE(p_is_cover, false);
  v_existing_covers integer;
  v_storage_size bigint;
  v_storage_mime text;
BEGIN
  SELECT reference_id, partner_id INTO v_ref_id, v_partner_id
  FROM public.reference_upload_intents WHERE id = p_intent_id;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 'INTENT_NOT_FOUND', NULL::uuid, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF current_user <> 'service_role' AND auth.role() <> 'service_role' THEN
    IF auth.uid() IS NULL THEN
      RETURN QUERY SELECT false, 'UNAUTHORIZED', NULL::uuid, NULL::text, NULL::text;
      RETURN;
    END IF;
    IF NOT (public.is_partner_admin(v_partner_id) OR public.is_editor_role()) THEN
      RETURN QUERY SELECT false, 'FORBIDDEN', NULL::uuid, NULL::text, NULL::text;
      RETURN;
    END IF;
  END IF;

  PERFORM 1 FROM public.partner_references WHERE id = v_ref_id FOR UPDATE;

  SELECT id, partner_id, reference_id, status, expires_at, allocated_image_id, allocated_object_key, allocated_thumb_key, expected_size_bytes, expected_mime_type
  INTO v_intent FROM public.reference_upload_intents WHERE id = p_intent_id FOR UPDATE;

  IF v_intent.status NOT IN ('created', 'validating') THEN
    RETURN QUERY SELECT false, 'INVALID_STATUS_' || v_intent.status, NULL::uuid, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_intent.expires_at < now() THEN
    UPDATE public.reference_upload_intents SET status = 'expired' WHERE id = p_intent_id;
    RETURN QUERY SELECT false, 'EXPIRED', NULL::uuid, NULL::text, NULL::text;
    RETURN;
  END IF;

  -- Verify the exact final object exists and its Storage metadata matches
  -- the immutable upload intent. Client-provided size is never trusted alone.
  SELECT NULLIF(o.metadata->>'size', '')::bigint, o.metadata->>'mimetype'
  INTO v_storage_size, v_storage_mime
  FROM storage.objects AS o
  WHERE o.bucket_id = 'partner-references'
    AND o.name = v_intent.allocated_object_key;

  IF NOT FOUND OR v_storage_size IS NULL THEN
    RETURN QUERY SELECT false, 'STORAGE_OBJECT_NOT_FOUND_OR_INVALID', NULL::uuid, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_storage_size IS DISTINCT FROM v_intent.expected_size_bytes
     OR v_storage_size IS DISTINCT FROM p_size_bytes THEN
    RETURN QUERY SELECT false, 'STORAGE_SIZE_MISMATCH', NULL::uuid, NULL::text, NULL::text;
    RETURN;
  END IF;

  IF v_intent.expected_mime_type NOT IN ('image/jpeg', 'image/png', 'image/webp')
     OR v_storage_mime IS DISTINCT FROM v_intent.expected_mime_type THEN
    RETURN QUERY SELECT false, 'STORAGE_MIME_MISMATCH', NULL::uuid, NULL::text, NULL::text;
    RETURN;
  END IF;

  SELECT COALESCE(max(display_order), 0) + 1, count(*) FILTER (WHERE is_cover = true)
  INTO v_order, v_existing_covers
  FROM public.partner_reference_images WHERE reference_id = v_intent.reference_id;

  PERFORM set_config('app.allow_cover_change', 'true', true);

  IF v_existing_covers = 0 OR v_order = 1 THEN
    v_cover := true;
  ELSIF v_cover = true THEN
    UPDATE public.partner_reference_images SET is_cover = false WHERE reference_id = v_intent.reference_id AND is_cover = true;
  END IF;

  INSERT INTO public.partner_reference_images (
    id, reference_id, partner_id, object_key, thumbnail_key, caption, display_order, is_cover, width, height, size_bytes
  ) VALUES (
    v_intent.allocated_image_id, v_intent.reference_id, v_intent.partner_id, v_intent.allocated_object_key, v_intent.allocated_thumb_key,
    p_caption, v_order, v_cover, COALESCE(p_width, 1600), COALESCE(p_height, 1067), COALESCE(p_size_bytes, 0)
  );

  UPDATE public.reference_upload_intents SET status = 'consumed', consumed_at = now() WHERE id = p_intent_id;

  RETURN QUERY SELECT true, 'SUCCESS', v_intent.allocated_image_id, v_intent.allocated_object_key, v_intent.allocated_thumb_key;
END;
$function$
;
