-- =============================================================================
-- Munkavédelmi Stúdió – WP-5: Megosztott prezentáció frissítése (új verzió kiadása)
-- Target Supabase project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Atomikus RPC: public.refresh_safety_presentation_share(p_share_id uuid)
-- Megőrzi a korábbi pillanatképeket, visszavonja a régi aktív megosztást,
-- és egyetlen tranzakcióban új aktív megosztást hoz létre a legújabb verzióból.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.refresh_safety_presentation_share(
  p_share_id uuid
)
RETURNS public.safety_presentation_shares
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_old_share public.safety_presentation_shares;
  v_pres_owner uuid;
  v_partner_exists boolean;
  v_latest_version integer;
  v_latest_snapshot jsonb;
  v_new_share public.safety_presentation_shares;
  v_copied_recipients integer := 0;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_safety_expert() THEN
    RAISE EXCEPTION 'Csak aktív munkavédelmi szakértő frissíthet prezentációmegosztást.'
      USING ERRCODE = '42501';
  END IF;

  IF p_share_id IS NULL THEN
    RAISE EXCEPTION 'A megosztás azonosítója kötelező.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_old_share
  FROM public.safety_presentation_shares sh
  WHERE sh.id = p_share_id
  FOR UPDATE;

  IF NOT FOUND OR v_old_share.shared_by_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'A megosztás nem található vagy nincs jogosultság a frissítéséhez.'
      USING ERRCODE = '42501';
  END IF;

  IF v_old_share.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Csak aktív megosztás frissíthető.'
      USING ERRCODE = '22023';
  END IF;

  IF v_old_share.expires_at IS NOT NULL AND v_old_share.expires_at <= now() THEN
    RAISE EXCEPTION 'Lejárt megosztás nem frissíthető.'
      USING ERRCODE = '22023';
  END IF;

  IF v_old_share.presentation_id IS NULL THEN
    RAISE EXCEPTION 'A megosztáshoz tartozó prezentáció már nem érhető el.'
      USING ERRCODE = '42501';
  END IF;

  SELECT pr.owner_user_id
    INTO v_pres_owner
  FROM public.safety_presentations pr
  WHERE pr.id = v_old_share.presentation_id;

  IF v_pres_owner IS NULL OR v_pres_owner IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Csak saját tulajdonú prezentáció megosztása frissíthető.'
      USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.partners pa
    WHERE pa.id = v_old_share.partner_id
      AND pa.status = 'published'
  ) INTO v_partner_exists;

  IF NOT v_partner_exists THEN
    RAISE EXCEPTION 'A megadott partnercég nem található vagy nem publikált.'
      USING ERRCODE = '42501';
  END IF;

  SELECT pv.version, pv.snapshot
    INTO v_latest_version, v_latest_snapshot
  FROM public.safety_presentation_versions pv
  WHERE pv.presentation_id = v_old_share.presentation_id
    AND pv.owner_user_id = v_uid
  ORDER BY pv.version DESC
  LIMIT 1;

  IF v_latest_version IS NULL OR v_latest_snapshot IS NULL THEN
    RAISE EXCEPTION 'A prezentáció legújabb verziója nem található.';
  END IF;

  IF v_latest_version <= v_old_share.presentation_version THEN
    RAISE EXCEPTION 'A megosztás már a legújabb mentett verziót (v%) használja.', v_old_share.presentation_version
      USING ERRCODE = '22023';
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
    v_old_share.presentation_id,
    v_latest_version,
    v_latest_snapshot,
    v_old_share.partner_id,
    v_uid,
    v_old_share.audience_mode,
    v_old_share.allow_online_view,
    v_old_share.allow_download,
    v_old_share.starts_at,
    v_old_share.expires_at,
    'active',
    v_old_share.notes
  )
  RETURNING * INTO v_new_share;

  IF v_old_share.audience_mode = 'selected_users' THEN
    INSERT INTO public.safety_presentation_share_recipients (
      share_id,
      partner_id,
      user_id
    )
    SELECT
      v_new_share.id,
      v_old_share.partner_id,
      r.user_id
    FROM public.safety_presentation_share_recipients r
    INNER JOIN public.partner_users pu
      ON pu.partner_id = v_old_share.partner_id
     AND pu.user_id = r.user_id
    WHERE r.share_id = v_old_share.id;

    GET DIAGNOSTICS v_copied_recipients = ROW_COUNT;
    IF v_copied_recipients = 0 THEN
      RAISE EXCEPTION 'Kijelölt címzettek módnál nem maradt egyetlen érvényes partnerfelhasználó sem.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.safety_presentation_shares sh
  SET
    status = 'revoked',
    revoked_at = COALESCE(sh.revoked_at, now()),
    revoked_by = COALESCE(sh.revoked_by, v_uid),
    updated_at = now()
  WHERE sh.id = v_old_share.id;

  INSERT INTO public.audit_logs (actor_id, actor_email, action, target_module, details)
  VALUES (
    v_uid,
    'server-enforced',
    'SAFETY_PRESENTATION_SHARE_REFRESH',
    'safety_studio',
    'Prezentációmegosztás frissítve: old_share=' || v_old_share.id::text ||
      ', new_share=' || v_new_share.id::text ||
      ', partner=' || v_old_share.partner_id::text ||
      ', old_version=v' || v_old_share.presentation_version::text ||
      ', new_version=v' || v_new_share.presentation_version::text
  );

  RETURN v_new_share;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_safety_presentation_share(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_safety_presentation_share(uuid) TO authenticated;

COMMIT;
