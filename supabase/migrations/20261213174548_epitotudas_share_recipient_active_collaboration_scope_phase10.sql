-- Phase 10: Limit individual recipient PII and selected-user sharing to active
-- expert-partner collaboration. Whole-partner sharing remains unchanged.

CREATE OR REPLACE FUNCTION public.list_partner_share_candidate_users(p_partner_id uuid)
 RETURNS TABLE(user_id uuid, full_name text, email text, member_role text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_partner_valid boolean;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_safety_expert() THEN
    RAISE EXCEPTION 'Csak aktív munkavédelmi szakértő kérdezheti le a partneri címzetteket.'
      USING ERRCODE = '42501';
  END IF;

  IF p_partner_id IS NULL THEN
    RAISE EXCEPTION 'A partnercég azonosítója kötelező.';
  END IF;

  IF public.can_current_expert_access_partner(p_partner_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'A partneri címzettek lekérdezéséhez aktív szakértő–partner együttműködés szükséges.'
      USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.partners pa
    WHERE pa.id = p_partner_id
      AND pa.status = 'published'
  ) INTO v_partner_valid;

  IF NOT v_partner_valid THEN
    RAISE EXCEPTION 'A megadott partnercég nem található vagy nem publikált.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    pu.user_id,
    COALESCE(NULLIF(pg_catalog.btrim(pr.full_name), ''), pr.email, pu.user_id::text) AS full_name,
    pr.email,
    pu.member_role
  FROM public.partner_users pu
  JOIN public.profiles pr ON pr.id = pu.user_id
  WHERE pu.partner_id = p_partner_id
  ORDER BY
    pg_catalog.lower(COALESCE(NULLIF(pg_catalog.btrim(pr.full_name), ''), pr.email, pu.user_id::text)) ASC,
    pu.user_id ASC;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_safety_presentation_share(p_presentation_id uuid, p_presentation_version integer, p_partner_id uuid, p_audience_mode text DEFAULT 'all_partner_users'::text, p_recipient_user_ids uuid[] DEFAULT ARRAY[]::uuid[], p_allow_online_view boolean DEFAULT true, p_allow_download boolean DEFAULT false, p_starts_at timestamp with time zone DEFAULT now(), p_expires_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_notes text DEFAULT NULL::text)
 RETURNS safety_presentation_shares
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_pres_owner uuid;
  v_snapshot jsonb;
  v_partner_exists boolean;
  v_starts_at timestamptz;
  v_share public.safety_presentation_shares;
  v_distinct_recipients uuid[];
  v_valid_member_count integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_safety_expert() THEN
    RAISE EXCEPTION 'Csak aktív munkavédelmi szakértő oszthat meg prezentációt.'
      USING ERRCODE = '42501';
  END IF;

  -- Server-side guard: a share must grant at least one usable permission.
  -- Keep the same effective defaults as the INSERT below.
  IF NOT COALESCE(p_allow_online_view, true)
     AND NOT COALESCE(p_allow_download, false) THEN
    RAISE EXCEPTION 'Legalább egy megosztási jogosultságot engedélyezni kell.';
  END IF;

  IF p_presentation_id IS NULL OR p_presentation_version IS NULL OR p_presentation_version < 1 THEN
    RAISE EXCEPTION 'Érvénytelen prezentáció vagy verziószám.';
  END IF;

  IF p_partner_id IS NULL THEN
    RAISE EXCEPTION 'A partnercég azonosítója kötelező.';
  END IF;

  IF p_audience_mode NOT IN ('all_partner_users', 'selected_users') THEN
    RAISE EXCEPTION 'Érvénytelen közönségmód (%).', p_audience_mode;
  END IF;

  v_starts_at := COALESCE(p_starts_at, now());
  IF p_expires_at IS NOT NULL AND p_expires_at <= v_starts_at THEN
    RAISE EXCEPTION 'A lejárati időnek a megosztás kezdete után kell lennie.';
  END IF;

  SELECT pr.owner_user_id
    INTO v_pres_owner
  FROM public.safety_presentations pr
  WHERE pr.id = p_presentation_id;

  IF v_pres_owner IS NULL OR v_pres_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Csak saját tulajdonú prezentáció osztható meg.'
      USING ERRCODE = '42501';
  END IF;

  SELECT pv.snapshot
    INTO v_snapshot
  FROM public.safety_presentation_versions pv
  WHERE pv.presentation_id = p_presentation_id
    AND pv.version = p_presentation_version
    AND pv.owner_user_id = v_uid;

  IF v_snapshot IS NULL THEN
    RAISE EXCEPTION 'A kért prezentációverzió (v%) snapshotja nem található.', p_presentation_version;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.partners pa
    WHERE pa.id = p_partner_id
      AND pa.status = 'published'
  ) INTO v_partner_exists;

  IF NOT v_partner_exists THEN
    RAISE EXCEPTION 'A megadott partnercég nem található vagy nem publikált.'
      USING ERRCODE = '42501';
  END IF;

  IF p_audience_mode = 'selected_users' THEN
    IF public.can_current_expert_access_partner(p_partner_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'Egyéni címzettek kiválasztásához aktív szakértő–partner együttműködés szükséges.'
        USING ERRCODE = '42501';
    END IF;

    IF p_recipient_user_ids IS NULL OR pg_catalog.cardinality(p_recipient_user_ids) = 0 THEN
      RAISE EXCEPTION 'Kijelölt címzettek módnál legalább egy partnerfelhasználót meg kell adni.';
    END IF;

    IF EXISTS (
      SELECT 1 FROM pg_catalog.unnest(p_recipient_user_ids) AS u(uid) WHERE u.uid IS NULL
    ) THEN
      RAISE EXCEPTION 'A címzettek listája nem tartalmazhat NULL értéket.';
    END IF;

    SELECT pg_catalog.array_agg(DISTINCT u.uid)
      INTO v_distinct_recipients
    FROM pg_catalog.unnest(p_recipient_user_ids) AS u(uid);

    SELECT count(*)::integer
      INTO v_valid_member_count
    FROM public.partner_users pu
    WHERE pu.partner_id = p_partner_id
      AND pu.user_id = ANY(v_distinct_recipients);

    IF v_valid_member_count <> pg_catalog.cardinality(v_distinct_recipients) THEN
      RAISE EXCEPTION 'Kizárólag az adott partnercéghez tartozó aktív partnerfelhasználók jelölhetők ki.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.safety_presentation_shares (
    presentation_id,
    presentation_version,
    version_snapshot,
    partner_id,
    shared_by_user_id,
    audience_mode,
    allow_online_view,
    allow_download,
    starts_at,
    expires_at,
    status,
    notes
  )
  VALUES (
    p_presentation_id,
    p_presentation_version,
    v_snapshot,
    p_partner_id,
    v_uid,
    p_audience_mode,
    COALESCE(p_allow_online_view, true),
    COALESCE(p_allow_download, false),
    v_starts_at,
    p_expires_at,
    'active',
    NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), '')
  )
  RETURNING * INTO v_share;

  IF p_audience_mode = 'selected_users' THEN
    INSERT INTO public.safety_presentation_share_recipients (share_id, partner_id, user_id)
    SELECT v_share.id, p_partner_id, uid
    FROM pg_catalog.unnest(v_distinct_recipients) AS uid;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_email, action, target_module, details)
  VALUES (
    v_uid,
    'server-enforced',
    'SAFETY_PRESENTATION_SHARE_CREATE',
    'safety_studio',
    'Prezentáció megosztva partnercéggel: share=' || v_share.id::text ||
      ', pres=' || p_presentation_id::text || ' v' || p_presentation_version::text ||
      ', partner=' || p_partner_id::text || ', mód=' || p_audience_mode ||
      ', online=' || v_share.allow_online_view::text || ', letöltés=' || v_share.allow_download::text
  );

  RETURN v_share;
END;
$function$;
