-- =============================================================================
-- Munkavédelmi Stúdió – WP-5-4B1: Szakértői partneri címzettválasztó SQL RPC
-- Target Supabase project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Depends on:
--   - 20261205_001_wp0a_profiles_audit_logs_rls.sql (WP-0A)
--   - 20261205_002_safety_studio_experts_and_rules.sql (WP-1A)
--   - 20261205_005_safety_presentation_shares.sql (WP-5-1)
--   - Existing public.partners, public.partner_users, public.profiles tables
--
-- NOTE: Draft migration only. Do NOT apply to live DB until dependencies are applied.
-- =============================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.list_partner_share_candidate_users(
  p_partner_id uuid
)
RETURNS TABLE (
  user_id uuid,
  full_name text,
  email text,
  member_role text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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
$$;

REVOKE ALL ON FUNCTION public.list_partner_share_candidate_users(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_partner_share_candidate_users(uuid) TO authenticated;

COMMIT;
