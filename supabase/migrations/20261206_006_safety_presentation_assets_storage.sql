-- =============================================================================
-- Munkavédelmi Stúdió – WP-5-2A: Privát prezentációs Storage bucket és RLS
-- Target Supabase project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Depends on:
--   - 20261205_001_wp0a_profiles_audit_logs_rls.sql (WP-0A)
--   - 20261205_002_safety_studio_experts_and_rules.sql (WP-1A)
--   - 20261205_003_safety_studio_roles_and_packages.sql (WP-2-1)
--   - 20261205_004_safety_studio_presentations.sql (WP-3-1)
--   - 20261205_005_safety_presentation_shares.sql (WP-5-1 / WP-5-1A)
--
-- NOTE: Draft migration only. Do NOT apply to live DB until 003, 004 & 005
--       are applied.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. PRIVATE STORAGE BUCKET: safety-presentation-assets (idempotent)
-- =============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'safety-presentation-assets',
  'safety-presentation-assets',
  false,
  5242880, -- 5 MB (MAX_COMPRESSED_IMAGE_BYTES)
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  public = false,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- =============================================================================
-- 2. RESTRICTED SECURITY DEFINER HELPERS FOR PATH & SHARE PROTECTION
-- =============================================================================

-- 2A. Validates strict 3-segment path `owner_user_id/presentation_id/filename`,
--     verifies active safety expert + owner_user_id = auth.uid(), and verifies
--     that the presentation in segment 2 exists and belongs to auth.uid().
CREATE OR REPLACE FUNCTION public.is_own_safety_presentation_asset_path(
  p_object_name text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_parts text[];
  v_owner_text text;
  v_pres_text text;
  v_pres_id uuid;
  v_filename text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_safety_expert() THEN
    RETURN false;
  END IF;

  IF p_object_name IS NULL
     OR p_object_name = ''
     OR p_object_name LIKE '/%'
     OR p_object_name LIKE '%/'
     OR p_object_name LIKE '%..%'
     OR p_object_name LIKE '%\\%'
     OR p_object_name LIKE '%//%'
     OR p_object_name LIKE '%?%'
     OR p_object_name LIKE '%#%' THEN
    RETURN false;
  END IF;

  v_parts := pg_catalog.string_to_array(p_object_name, '/');
  IF pg_catalog.cardinality(v_parts) <> 3 THEN
    RETURN false;
  END IF;

  v_owner_text := v_parts[1];
  v_pres_text := v_parts[2];
  v_filename := v_parts[3];

  IF v_owner_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;

  IF v_owner_text::uuid IS DISTINCT FROM v_uid THEN
    RETURN false;
  END IF;

  IF v_pres_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
    RETURN false;
  END IF;

  IF v_filename !~* '^[a-z0-9_-]+\.(webp|png|jpe?g)$' THEN
    RETURN false;
  END IF;

  v_pres_id := v_pres_text::uuid;

  RETURN EXISTS (
    SELECT 1
    FROM public.safety_presentations pr
    WHERE pr.id = v_pres_id
      AND pr.owner_user_id = v_uid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_own_safety_presentation_asset_path(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_safety_presentation_asset_path(text) TO authenticated;

-- 2B. Server-side INSERT gate: verifies 3-segment owner path + filename AND
--     verifies that presentation_id in segment 2 belongs to auth.uid().
CREATE OR REPLACE FUNCTION public.can_expert_insert_presentation_asset(
  p_object_name text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_parts text[];
  v_pres_id uuid;
BEGIN
  IF NOT public.is_own_safety_presentation_asset_path(p_object_name) THEN
    RETURN false;
  END IF;

  v_uid := auth.uid();
  v_parts := pg_catalog.string_to_array(p_object_name, '/');
  v_pres_id := v_parts[2]::uuid;

  RETURN EXISTS (
    SELECT 1
    FROM public.safety_presentations pr
    WHERE pr.id = v_pres_id
      AND pr.owner_user_id = v_uid
  );
END;
$$;

REVOKE ALL ON FUNCTION public.can_expert_insert_presentation_asset(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_expert_insert_presentation_asset(text) TO authenticated;

-- 2C. Server-side DELETE gate: verifies owner path AND blocks deletion while
--     any active, non-revoked, non-expired partner share snapshot references
--     this storage_path (scheduled future shares are also protected; revoked
--     or expired shares no longer block deletion).
CREATE OR REPLACE FUNCTION public.can_expert_delete_presentation_asset(
  p_object_name text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    public.is_own_safety_presentation_asset_path(p_object_name)
    AND NOT EXISTS (
      SELECT 1
      FROM public.safety_presentation_shares sh
      CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
        COALESCE(sh.version_snapshot->'slides', '[]'::jsonb)
      ) AS sl(slide)
      CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
        COALESCE(sl.slide->'blocks', '[]'::jsonb)
      ) AS blk(block)
      WHERE sh.status = 'active'
        AND (sh.expires_at IS NULL OR sh.expires_at > now())
        AND (sh.allow_online_view OR sh.allow_download)
        AND blk.block->>'type' = 'image'
        AND blk.block->>'storage_path' = p_object_name
    );
$$;

REVOKE ALL ON FUNCTION public.can_expert_delete_presentation_asset(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_expert_delete_presentation_asset(text) TO authenticated;

-- 2D. Partner online view asset check (`allow_online_view = true` only)
CREATE OR REPLACE FUNCTION public.can_partner_view_presentation_asset(
  p_storage_path text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.safety_presentation_shares sh
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
      COALESCE(sh.version_snapshot->'slides', '[]'::jsonb)
    ) AS sl(slide)
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
      COALESCE(sl.slide->'blocks', '[]'::jsonb)
    ) AS blk(block)
    WHERE auth.uid() IS NOT NULL
      AND sh.status = 'active'
      AND sh.starts_at <= now()
      AND (sh.expires_at IS NULL OR sh.expires_at > now())
      AND sh.allow_online_view = true
      AND EXISTS (
        SELECT 1
        FROM public.partner_users pu
        WHERE pu.partner_id = sh.partner_id
          AND pu.user_id = auth.uid()
      )
      AND (
        sh.audience_mode = 'all_partner_users'
        OR (
          sh.audience_mode = 'selected_users'
          AND EXISTS (
            SELECT 1
            FROM public.safety_presentation_share_recipients sr
            WHERE sr.share_id = sh.id
              AND sr.partner_id = sh.partner_id
              AND sr.user_id = auth.uid()
          )
        )
      )
      AND blk.block->>'type' = 'image'
      AND blk.block->>'storage_path' = p_storage_path
  );
$$;

REVOKE ALL ON FUNCTION public.can_partner_view_presentation_asset(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_partner_view_presentation_asset(text) TO authenticated;

-- 2E. Partner export download asset check (`allow_download = true` only)
CREATE OR REPLACE FUNCTION public.can_partner_download_presentation_asset(
  p_storage_path text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.safety_presentation_shares sh
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
      COALESCE(sh.version_snapshot->'slides', '[]'::jsonb)
    ) AS sl(slide)
    CROSS JOIN LATERAL pg_catalog.jsonb_array_elements(
      COALESCE(sl.slide->'blocks', '[]'::jsonb)
    ) AS blk(block)
    WHERE auth.uid() IS NOT NULL
      AND sh.status = 'active'
      AND sh.starts_at <= now()
      AND (sh.expires_at IS NULL OR sh.expires_at > now())
      AND sh.allow_download = true
      AND EXISTS (
        SELECT 1
        FROM public.partner_users pu
        WHERE pu.partner_id = sh.partner_id
          AND pu.user_id = auth.uid()
      )
      AND (
        sh.audience_mode = 'all_partner_users'
        OR (
          sh.audience_mode = 'selected_users'
          AND EXISTS (
            SELECT 1
            FROM public.safety_presentation_share_recipients sr
            WHERE sr.share_id = sh.id
              AND sr.partner_id = sh.partner_id
              AND sr.user_id = auth.uid()
          )
        )
      )
      AND blk.block->>'type' = 'image'
      AND blk.block->>'storage_path' = p_storage_path
  );
$$;

REVOKE ALL ON FUNCTION public.can_partner_download_presentation_asset(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_partner_download_presentation_asset(text) TO authenticated;

-- =============================================================================
-- 3. STORAGE RLS POLICIES ON storage.objects (SCOPED TO THIS BUCKET ONLY)
-- =============================================================================

-- 3A. SELECT: Operation-aware access for owner expert vs partner view/download
DROP POLICY IF EXISTS "Safety presentation assets select" ON storage.objects;
CREATE POLICY "Safety presentation assets select"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'safety-presentation-assets'
    AND (
      (
        public.is_own_safety_presentation_asset_path(name)
        AND storage.allow_any_operation(
          ARRAY['storage.object.sign', 'storage.object.get_authenticated']
        )
      )
      OR (
        storage.allow_only_operation('storage.object.sign')
        AND public.can_partner_view_presentation_asset(name)
      )
      OR (
        storage.allow_only_operation('storage.object.get_authenticated')
        AND public.can_partner_download_presentation_asset(name)
      )
    )
  );

-- 3B. INSERT: Owner active safety expert only, with presentation ownership check
DROP POLICY IF EXISTS "Safety presentation assets owner expert insert" ON storage.objects;
CREATE POLICY "Safety presentation assets owner expert insert"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'safety-presentation-assets'
    AND public.can_expert_insert_presentation_asset(name)
  );

-- 3C. DELETE: Owner active safety expert only, blocked while referenced by active share
DROP POLICY IF EXISTS "Safety presentation assets owner expert delete" ON storage.objects;
CREATE POLICY "Safety presentation assets owner expert delete"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'safety-presentation-assets'
    AND public.can_expert_delete_presentation_asset(name)
  );

COMMIT;
