-- =============================================================================
-- Munkavédelmi Stúdió – WP-5-1: Partneri prezentációmegosztás adatbázis-migrációja
-- Target Supabase project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Depends on:
--   - 20261205_001_wp0a_profiles_audit_logs_rls.sql (WP-0A)
--   - 20261205_002_safety_studio_experts_and_rules.sql (WP-1A)
--   - 20261205_003_safety_studio_roles_and_packages.sql (WP-2-1)
--   - 20261205_004_safety_studio_presentations.sql (WP-3-1)
--   - Existing public.partners and public.partner_users tables
--
-- NOTE: Draft migration only. Do NOT apply to live DB until 003 & 004 are applied.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. TABLE: public.safety_presentation_shares
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_presentation_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  presentation_id uuid REFERENCES public.safety_presentations(id) ON DELETE SET NULL,
  presentation_version integer NOT NULL CHECK (presentation_version >= 1),
  version_snapshot jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(version_snapshot) = 'object'),
  partner_id uuid NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  shared_by_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  audience_mode text NOT NULL DEFAULT 'all_partner_users'
    CHECK (audience_mode IN ('all_partner_users', 'selected_users')),
  allow_online_view boolean NOT NULL DEFAULT true,
  allow_download boolean NOT NULL DEFAULT false,
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_safety_pres_shares_expiry CHECK (expires_at IS NULL OR expires_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_safety_pres_shares_partner_active
  ON public.safety_presentation_shares (partner_id, status, starts_at, expires_at);

CREATE INDEX IF NOT EXISTS idx_safety_pres_shares_shared_by
  ON public.safety_presentation_shares (shared_by_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_safety_pres_shares_pres_ver
  ON public.safety_presentation_shares (presentation_id, presentation_version);

-- =============================================================================
-- 2. TABLE: public.safety_presentation_share_recipients
-- =============================================================================
-- Megjegyzés: public.partner_users elsődleges kulcsa (partner_id, user_id),
-- nincs külön status oszlop; az aktív partneri tagságot a sor megléte jelzi.
-- Az összetett FK garantálja, hogy kizárólag az adott partnercéghez tartozó
-- partner_users tagok szerepelhessenek címzettként.
CREATE TABLE IF NOT EXISTS public.safety_presentation_share_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  share_id uuid NOT NULL REFERENCES public.safety_presentation_shares(id) ON DELETE CASCADE,
  partner_id uuid NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_safety_pres_share_recipients_share_user UNIQUE (share_id, user_id),
  CONSTRAINT fk_safety_pres_share_recipient_membership
    FOREIGN KEY (partner_id, user_id)
    REFERENCES public.partner_users(partner_id, user_id)
    ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_safety_pres_share_recipients_user
  ON public.safety_presentation_share_recipients (user_id, partner_id);

CREATE INDEX IF NOT EXISTS idx_safety_pres_share_recipients_share
  ON public.safety_presentation_share_recipients (share_id);

-- =============================================================================
-- 3. INTEGRITY TRIGGER ON RECIPIENTS (partner_id must match parent share)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.before_write_safety_pres_share_recipient()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_share_partner_id uuid;
BEGIN
  SELECT sh.partner_id
    INTO v_share_partner_id
  FROM public.safety_presentation_shares sh
  WHERE sh.id = NEW.share_id;

  IF v_share_partner_id IS NULL OR v_share_partner_id IS DISTINCT FROM NEW.partner_id THEN
    RAISE EXCEPTION 'A címzett partnerazonosítójának meg kell egyeznie a megosztás partnerazonosítójával.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_write_safety_pres_share_recipient() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_write_safety_pres_share_recipient ON public.safety_presentation_share_recipients;
CREATE TRIGGER trg_before_write_safety_pres_share_recipient
  BEFORE INSERT OR UPDATE ON public.safety_presentation_share_recipients
  FOR EACH ROW
  EXECUTE FUNCTION public.before_write_safety_pres_share_recipient();

-- =============================================================================
-- 4. RLS POLICIES (SELECT ONLY FOR AUTHENTICATED; MUTATIONS EXCLUSIVELY VIA RPC)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.is_own_safety_presentation_share(
  p_share_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT auth.uid() IS NOT NULL
    AND public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_presentation_shares sh
      WHERE sh.id = p_share_id
        AND sh.shared_by_user_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION public.is_own_safety_presentation_share(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_own_safety_presentation_share(uuid) TO authenticated;

ALTER TABLE public.safety_presentation_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.safety_presentation_share_recipients ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_presentation_shares FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.safety_presentation_shares TO authenticated;

REVOKE ALL ON TABLE public.safety_presentation_share_recipients FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.safety_presentation_share_recipients TO authenticated;

DROP POLICY IF EXISTS "Safety experts select own created shares" ON public.safety_presentation_shares;
CREATE POLICY "Safety experts select own created shares"
  ON public.safety_presentation_shares
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND shared_by_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Partner users select active assigned presentation shares" ON public.safety_presentation_shares;
CREATE POLICY "Partner users select active assigned presentation shares"
  ON public.safety_presentation_shares
  FOR SELECT
  TO authenticated
  USING (
    allow_online_view = true
    AND status = 'active'
    AND starts_at <= now()
    AND (expires_at IS NULL OR expires_at > now())
    AND EXISTS (
      SELECT 1
      FROM public.partner_users pu
      WHERE pu.partner_id = safety_presentation_shares.partner_id
        AND pu.user_id = auth.uid()
    )
    AND (
      audience_mode = 'all_partner_users'
      OR EXISTS (
        SELECT 1
        FROM public.safety_presentation_share_recipients sr
        WHERE sr.share_id = safety_presentation_shares.id
          AND sr.partner_id = safety_presentation_shares.partner_id
          AND sr.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "Safety experts select recipients of own shares" ON public.safety_presentation_share_recipients;
CREATE POLICY "Safety experts select recipients of own shares"
  ON public.safety_presentation_share_recipients
  FOR SELECT
  TO authenticated
  USING (
    public.is_own_safety_presentation_share(share_id)
  );

DROP POLICY IF EXISTS "Partner users select own recipient records" ON public.safety_presentation_share_recipients;
CREATE POLICY "Partner users select own recipient records"
  ON public.safety_presentation_share_recipients
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.partner_users pu
      WHERE pu.partner_id = safety_presentation_share_recipients.partner_id
        AND pu.user_id = auth.uid()
    )
  );

-- =============================================================================
-- 5. RPC: CREATE PARTNER SHARE WITH IMMUTABLE VERSION SNAPSHOT
-- =============================================================================
CREATE OR REPLACE FUNCTION public.create_safety_presentation_share(
  p_presentation_id uuid,
  p_presentation_version integer,
  p_partner_id uuid,
  p_audience_mode text DEFAULT 'all_partner_users',
  p_recipient_user_ids uuid[] DEFAULT ARRAY[]::uuid[],
  p_allow_online_view boolean DEFAULT true,
  p_allow_download boolean DEFAULT false,
  p_starts_at timestamptz DEFAULT now(),
  p_expires_at timestamptz DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS public.safety_presentation_shares
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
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
$$;

REVOKE ALL ON FUNCTION public.create_safety_presentation_share(
  uuid, integer, uuid, text, uuid[], boolean, boolean, timestamptz, timestamptz, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_safety_presentation_share(
  uuid, integer, uuid, text, uuid[], boolean, boolean, timestamptz, timestamptz, text
) TO authenticated;

-- =============================================================================
-- 6. RPC: REVOKE SINGLE PARTNER SHARE
-- =============================================================================
CREATE OR REPLACE FUNCTION public.revoke_safety_presentation_share(
  p_share_id uuid,
  p_notes text DEFAULT NULL
)
RETURNS public.safety_presentation_shares
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_share public.safety_presentation_shares;
  v_updated public.safety_presentation_shares;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_safety_expert() THEN
    RAISE EXCEPTION 'Csak aktív munkavédelmi szakértő vonhat vissza megosztást.'
      USING ERRCODE = '42501';
  END IF;

  IF p_share_id IS NULL THEN
    RAISE EXCEPTION 'A megosztás azonosítója kötelező.';
  END IF;

  SELECT *
    INTO v_share
  FROM public.safety_presentation_shares sh
  WHERE sh.id = p_share_id
  FOR UPDATE;

  IF NOT FOUND OR v_share.shared_by_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'A megosztás nem található vagy nincs jogosultság a visszavonásához.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.safety_presentation_shares sh
  SET
    status = 'revoked',
    revoked_at = COALESCE(sh.revoked_at, now()),
    revoked_by = COALESCE(sh.revoked_by, v_uid),
    notes = COALESCE(NULLIF(pg_catalog.btrim(COALESCE(p_notes, '')), ''), sh.notes),
    updated_at = now()
  WHERE sh.id = p_share_id
  RETURNING * INTO v_updated;

  INSERT INTO public.audit_logs (actor_id, actor_email, action, target_module, details)
  VALUES (
    v_uid,
    'server-enforced',
    'SAFETY_PRESENTATION_SHARE_REVOKE',
    'safety_studio',
    'Prezentációmegosztás visszavonva: share=' || v_updated.id::text ||
      ', partner=' || v_updated.partner_id::text || ', v' || v_updated.presentation_version::text
  );

  RETURN v_updated;
END;
$$;

REVOKE ALL ON FUNCTION public.revoke_safety_presentation_share(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revoke_safety_presentation_share(uuid, text) TO authenticated;

-- =============================================================================
-- 7. RPC: SERVER-SIDE DOWNLOAD GATE & AUDIT FOR PARTNER USERS
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_partner_shared_presentation_download(
  p_share_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_share public.safety_presentation_shares;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Hitelesített felhasználói munkamenet szükséges.'
      USING ERRCODE = '42501';
  END IF;

  IF p_share_id IS NULL THEN
    RAISE EXCEPTION 'A megosztás azonosítója kötelező.';
  END IF;

  SELECT *
    INTO v_share
  FROM public.safety_presentation_shares sh
  WHERE sh.id = p_share_id
    AND sh.status = 'active'
    AND sh.starts_at <= now()
    AND (sh.expires_at IS NULL OR sh.expires_at > now())
    AND EXISTS (
      SELECT 1
      FROM public.partner_users pu
      WHERE pu.partner_id = sh.partner_id
        AND pu.user_id = v_uid
    )
    AND (
      sh.audience_mode = 'all_partner_users'
      OR EXISTS (
        SELECT 1
        FROM public.safety_presentation_share_recipients sr
        WHERE sr.share_id = sh.id
          AND sr.partner_id = sh.partner_id
          AND sr.user_id = v_uid
      )
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A megosztott prezentáció nem érhető el vagy lejárt/visszavont.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT v_share.allow_download THEN
    RAISE EXCEPTION 'Ehhez a megosztott prezentációhoz a letöltés nincs engedélyezve.'
      USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_email, action, target_module, details)
  VALUES (
    v_uid,
    'server-enforced',
    'SAFETY_PRESENTATION_SHARE_DOWNLOAD',
    'safety_studio',
    'Megosztott prezentáció letöltése engedélyezve: share=' || v_share.id::text ||
      ', partner=' || v_share.partner_id::text || ', user=' || v_uid::text ||
      ', v' || v_share.presentation_version::text
  );

  RETURN pg_catalog.jsonb_build_object(
    'share_id', v_share.id,
    'presentation_id', v_share.presentation_id,
    'presentation_version', v_share.presentation_version,
    'partner_id', v_share.partner_id,
    'version_snapshot', v_share.version_snapshot
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_partner_shared_presentation_download(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_partner_shared_presentation_download(uuid) TO authenticated;

-- =============================================================================
-- 8. HELPER: SCOPED PARTNER ASSET CHECK FOR FUTURE STORAGE POLICY (WP-5-2)
-- =============================================================================
-- Elkülönített partneri képhozzáférés-ellenőrzés a későbbi privát Storage
-- policy-hoz: kizárólag az aktív megosztott snapshotban szereplő storage_path
-- engedélyezett, az owner-only tárhelystruktúra megnyitása nélkül.
CREATE OR REPLACE FUNCTION public.can_partner_access_presentation_asset(
  p_storage_path text
)
RETURNS boolean
LANGUAGE sql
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
      AND (sh.allow_online_view OR sh.allow_download)
      AND EXISTS (
        SELECT 1
        FROM public.partner_users pu
        WHERE pu.partner_id = sh.partner_id
          AND pu.user_id = auth.uid()
      )
      AND (
        sh.audience_mode = 'all_partner_users'
        OR EXISTS (
          SELECT 1
          FROM public.safety_presentation_share_recipients sr
          WHERE sr.share_id = sh.id
            AND sr.partner_id = sh.partner_id
            AND sr.user_id = auth.uid()
        )
      )
      AND blk.block->>'type' = 'image'
      AND blk.block->>'storage_path' = p_storage_path
  );
$$;

REVOKE ALL ON FUNCTION public.can_partner_access_presentation_asset(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_partner_access_presentation_asset(text) TO authenticated;

-- =============================================================================
-- 9. RPC: SAFE PARTNER SHARED PRESENTATIONS LISTING (WITHOUT SNAPSHOT)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.list_partner_shared_presentations()
RETURNS TABLE (
  share_id uuid,
  partner_id uuid,
  presentation_version integer,
  presentation_title text,
  allow_online_view boolean,
  allow_download boolean,
  starts_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Hitelesített felhasználói munkamenet szükséges.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    sh.id AS share_id,
    sh.partner_id,
    sh.presentation_version,
    COALESCE(
      NULLIF(pg_catalog.btrim(sh.version_snapshot->'presentation'->>'title'), ''),
      'Munkavédelmi prezentáció'
    ) AS presentation_title,
    sh.allow_online_view,
    sh.allow_download,
    sh.starts_at,
    sh.expires_at,
    sh.created_at
  FROM public.safety_presentation_shares sh
  WHERE sh.status = 'active'
    AND sh.starts_at <= now()
    AND (sh.expires_at IS NULL OR sh.expires_at > now())
    AND (sh.allow_online_view = true OR sh.allow_download = true)
    AND EXISTS (
      SELECT 1
      FROM public.partner_users pu
      WHERE pu.partner_id = sh.partner_id
        AND pu.user_id = v_uid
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
            AND sr.user_id = v_uid
        )
      )
    )
  ORDER BY sh.created_at DESC, sh.id DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_partner_shared_presentations() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_partner_shared_presentations() TO authenticated;

-- =============================================================================
-- 10. RPC: SERVER-SIDE ONLINE VIEW SNAPSHOT FOR PARTNER USERS
-- =============================================================================
CREATE OR REPLACE FUNCTION public.get_partner_shared_presentation_view(
  p_share_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_share public.safety_presentation_shares;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Hitelesített felhasználói munkamenet szükséges.'
      USING ERRCODE = '42501';
  END IF;

  IF p_share_id IS NULL THEN
    RAISE EXCEPTION 'A megosztás azonosítója kötelező.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_share
  FROM public.safety_presentation_shares sh
  WHERE sh.id = p_share_id
    AND sh.status = 'active'
    AND sh.starts_at <= now()
    AND (sh.expires_at IS NULL OR sh.expires_at > now())
    AND EXISTS (
      SELECT 1
      FROM public.partner_users pu
      WHERE pu.partner_id = sh.partner_id
        AND pu.user_id = v_uid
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
            AND sr.user_id = v_uid
        )
      )
    );

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A megosztott prezentáció nem érhető el vagy lejárt/visszavont.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT v_share.allow_online_view THEN
    RAISE EXCEPTION 'Ehhez a megosztott prezentációhoz az online megtekintés nincs engedélyezve.'
      USING ERRCODE = '42501';
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'share_id', v_share.id,
    'partner_id', v_share.partner_id,
    'presentation_version', v_share.presentation_version,
    'allow_online_view', v_share.allow_online_view,
    'allow_download', v_share.allow_download,
    'starts_at', v_share.starts_at,
    'expires_at', v_share.expires_at,
    'version_snapshot', v_share.version_snapshot
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_partner_shared_presentation_view(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_partner_shared_presentation_view(uuid) TO authenticated;

COMMIT;
