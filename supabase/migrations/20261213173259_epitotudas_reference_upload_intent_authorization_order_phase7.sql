CREATE OR REPLACE FUNCTION public.create_reference_upload_intent(
  p_partner_id uuid,
  p_reference_id uuid,
  p_expected_size_bytes bigint,
  p_expected_mime_type text,
  p_user_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(intent_id uuid, staging_key text, allocated_object_key text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_effective_user_id uuid;
  v_new_intent_id uuid := gen_random_uuid();
  v_new_image_id uuid := gen_random_uuid();
  v_staging text;
  v_allocated_obj text;
  v_allocated_th text;
  v_count integer;
  v_intent_count integer;
  v_ext text;
BEGIN
  IF current_user = 'service_role' OR auth.role() = 'service_role' THEN
    v_effective_user_id := p_user_id;
    IF v_effective_user_id IS NULL THEN
      RAISE EXCEPTION 'Backend service_role hívás esetén a p_user_id megadása kötelező!' USING ERRCODE = '22023';
    END IF;

    IF NOT (
      EXISTS (
        SELECT 1 FROM public.partner_users
        WHERE partner_id = p_partner_id AND user_id = v_effective_user_id
          AND (member_role IN ('owner', 'admin', 'school_admin', 'partner_admin') OR role IN ('owner', 'admin', 'school_admin', 'partner_admin'))
      )
      OR EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_effective_user_id AND u.raw_app_meta_data->>'role' IN ('admin', 'editor'))
      OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_effective_user_id AND p.role IN ('admin', 'editor'))
    ) THEN
      RAISE EXCEPTION 'A megadott felhasználó nem rendelkezik adminisztrátori jogosultsággal ennél a partnernél!' USING ERRCODE = '42501';
    END IF;
  ELSE
    v_effective_user_id := auth.uid();
    IF v_effective_user_id IS NULL THEN
      RAISE EXCEPTION 'Nem azonosított felhasználó!' USING ERRCODE = '42501';
    END IF;

    IF NOT (public.is_partner_admin(p_partner_id) OR public.is_editor_role()) THEN
      RAISE EXCEPTION 'Nincs jogosultsága feltöltés indításához!' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF p_expected_size_bytes <= 0 OR p_expected_size_bytes > 15728640 THEN
    RAISE EXCEPTION 'Érvénytelen fájlméret (max. 15 MB engedélyezett)!' USING ERRCODE = '22023';
  END IF;

  IF p_expected_mime_type NOT IN ('image/jpeg', 'image/png', 'image/webp') THEN
    RAISE EXCEPTION 'Nem támogatott képformátum (kizárólag JPEG, PNG, WebP)!' USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.partner_references
    WHERE id = p_reference_id AND partner_id = p_partner_id
  ) THEN
    RAISE EXCEPTION 'A referencia nem található ennél a partnernél!' USING ERRCODE = 'P0008';
  END IF;

  PERFORM 1
  FROM public.partner_references
  WHERE id = p_reference_id
  FOR UPDATE;

  -- Cleanup is deliberately after authentication, partner authorization and ownership validation.
  DELETE FROM public.reference_upload_intents
  WHERE reference_id = p_reference_id
    AND expires_at <= now()
    AND status IN ('created', 'validating');

  SELECT count(*) INTO v_count
  FROM public.partner_reference_images
  WHERE reference_id = p_reference_id;

  SELECT count(*) INTO v_intent_count
  FROM public.reference_upload_intents
  WHERE reference_id = p_reference_id
    AND status IN ('created', 'validating')
    AND expires_at > now();

  IF (v_count + v_intent_count) >= 10 THEN
    RAISE EXCEPTION 'A referencia elérte a maximális 10 képet (függő feltöltésekkel együtt)!' USING ERRCODE = 'P0002';
  END IF;

  v_ext := CASE p_expected_mime_type
    WHEN 'image/png' THEN 'png'
    WHEN 'image/webp' THEN 'webp'
    ELSE 'jpg'
  END;
  v_staging := 'staging/uploads/' || v_new_intent_id::text || '.tmp';
  v_allocated_obj := 'partners/' || p_partner_id::text || '/references/' || p_reference_id::text || '/' || v_new_image_id::text || '.' || v_ext;
  v_allocated_th := 'partners/' || p_partner_id::text || '/references/' || p_reference_id::text || '/thumbs/' || v_new_image_id::text || '.' || v_ext;

  INSERT INTO public.reference_upload_intents (
    id, partner_id, reference_id, user_id, staging_key, allocated_image_id,
    allocated_object_key, allocated_thumb_key, expected_size_bytes,
    expected_mime_type, status, expires_at
  ) VALUES (
    v_new_intent_id, p_partner_id, p_reference_id, v_effective_user_id,
    v_staging, v_new_image_id, v_allocated_obj, v_allocated_th,
    p_expected_size_bytes, p_expected_mime_type, 'created', now() + interval '10 minutes'
  );

  RETURN QUERY SELECT v_new_intent_id, v_staging, v_allocated_obj;
END;
$function$;
