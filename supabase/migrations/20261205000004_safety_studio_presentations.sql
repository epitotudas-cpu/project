-- =============================================================================
-- Munkavédelmi Stúdió – WP-3-1: Prezentációk és diák adatmodellje
-- Target Supabase project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Depends on:
--   - 20261205_001_wp0a_profiles_audit_logs_rls.sql (WP-0A)
--   - 20261205_002_safety_studio_experts_and_rules.sql (WP-1A)
--   - 20261205_003_safety_studio_roles_and_packages.sql (WP-2-1)
--
-- Scope:
--   1. Create public.safety_presentations, public.safety_presentation_slides,
--      and public.safety_presentation_versions (immutable server snapshots).
--   2. Enforce strict active-expert + owner_user_id = auth.uid() RLS on all tables.
--   3. Validate structured slide blocks and private storage-only image references.
--   4. Create public.safety_presentation_internal_ops (server-only tx marker, no GUCs).
--   5. Create server-side protection, versioning, snapshot & audit triggers.
--   6. Create create_presentation_from_package(uuid) and
--      reorder_safety_presentation_slides(uuid, uuid[], integer) RPCs.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. TABLE: public.safety_presentations
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_presentations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_package_id uuid REFERENCES public.safety_studio_packages(id) ON DELETE SET NULL,
  source_package_version integer CHECK (source_package_version IS NULL OR source_package_version >= 1),
  title text NOT NULL CHECK (pg_catalog.btrim(title) <> ''),
  description text NOT NULL DEFAULT '',
  target_role_label text,
  checklist jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (pg_catalog.jsonb_typeof(checklist) = 'array'),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_safety_presentations_owner_status
  ON public.safety_presentations (owner_user_id, status);

CREATE INDEX IF NOT EXISTS idx_safety_presentations_owner_updated
  ON public.safety_presentations (owner_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_safety_presentations_source_pkg
  ON public.safety_presentations (source_package_id);

ALTER TABLE public.safety_presentations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_presentations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_presentations TO authenticated;

DROP POLICY IF EXISTS "Active safety experts select own presentations" ON public.safety_presentations;
CREATE POLICY "Active safety experts select own presentations"
  ON public.safety_presentations
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Active safety experts insert own presentations" ON public.safety_presentations;
CREATE POLICY "Active safety experts insert own presentations"
  ON public.safety_presentations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Active safety experts update own presentations" ON public.safety_presentations;
CREATE POLICY "Active safety experts update own presentations"
  ON public.safety_presentations
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  )
  WITH CHECK (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Active safety experts delete own presentations" ON public.safety_presentations;
CREATE POLICY "Active safety experts delete own presentations"
  ON public.safety_presentations
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

-- =============================================================================
-- 2. TABLE: public.safety_presentation_slides
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_presentation_slides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  presentation_id uuid NOT NULL REFERENCES public.safety_presentations(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 1),
  layout_type text NOT NULL CHECK (
    layout_type IN (
      'title',
      'text_image',
      'hazard_prevention',
      'workflow_steps',
      'ppe_requirements',
      'legal_reference',
      'quiz_check',
      'summary'
    )
  ),
  title text NOT NULL CHECK (pg_catalog.btrim(title) <> ''),
  blocks jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (pg_catalog.jsonb_typeof(blocks) = 'array'),
  speaker_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_safety_presentation_slides_pres_pos UNIQUE (presentation_id, position)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX IF NOT EXISTS idx_safety_presentation_slides_pres_pos
  ON public.safety_presentation_slides (presentation_id, position);

ALTER TABLE public.safety_presentation_slides ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_presentation_slides FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_presentation_slides TO authenticated;

DROP POLICY IF EXISTS "Active safety experts select own presentation slides" ON public.safety_presentation_slides;
CREATE POLICY "Active safety experts select own presentation slides"
  ON public.safety_presentation_slides
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_presentations pr
      WHERE pr.id = presentation_id
        AND pr.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts insert own presentation slides" ON public.safety_presentation_slides;
CREATE POLICY "Active safety experts insert own presentation slides"
  ON public.safety_presentation_slides
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_presentations pr
      WHERE pr.id = presentation_id
        AND pr.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts update own presentation slides" ON public.safety_presentation_slides;
CREATE POLICY "Active safety experts update own presentation slides"
  ON public.safety_presentation_slides
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_presentations pr
      WHERE pr.id = presentation_id
        AND pr.owner_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_presentations pr
      WHERE pr.id = presentation_id
        AND pr.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts delete own presentation slides" ON public.safety_presentation_slides;
CREATE POLICY "Active safety experts delete own presentation slides"
  ON public.safety_presentation_slides
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_presentations pr
      WHERE pr.id = presentation_id
        AND pr.owner_user_id = auth.uid()
    )
  );

-- =============================================================================
-- 3. TABLE: public.safety_presentation_versions (immutable server snapshots)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_presentation_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  presentation_id uuid REFERENCES public.safety_presentations(id) ON DELETE SET NULL,
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version >= 1),
  snapshot jsonb NOT NULL,
  change_type text NOT NULL CHECK (
    change_type IN (
      'create',
      'create_from_package',
      'update',
      'status_change',
      'archive',
      'slide_create',
      'slide_update',
      'slide_delete',
      'slide_reorder'
    )
  ),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_safety_presentation_versions_pres_ver UNIQUE (presentation_id, version)
);

CREATE INDEX IF NOT EXISTS idx_safety_presentation_versions_pres_ver
  ON public.safety_presentation_versions (presentation_id, version DESC);

CREATE INDEX IF NOT EXISTS idx_safety_presentation_versions_owner
  ON public.safety_presentation_versions (owner_user_id, created_at DESC);

ALTER TABLE public.safety_presentation_versions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_presentation_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.safety_presentation_versions TO authenticated;

DROP POLICY IF EXISTS "Active safety experts select own presentation versions" ON public.safety_presentation_versions;
CREATE POLICY "Active safety experts select own presentation versions"
  ON public.safety_presentation_versions
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

-- =============================================================================
-- 4. INTERNAL SERVER-ONLY TRANSACTION MARKER (no client access, no GUCs)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_presentation_internal_ops (
  txid bigint NOT NULL,
  presentation_id uuid NOT NULL,
  op_type text NOT NULL CHECK (op_type IN ('package_create', 'slide_reorder', 'slide_bump')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (txid, presentation_id, op_type)
);

ALTER TABLE public.safety_presentation_internal_ops ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_presentation_internal_ops FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 5. HELPERS: BLOCK VALIDATION & SNAPSHOT BUILDER
-- =============================================================================
CREATE OR REPLACE FUNCTION public.validate_safety_slide_blocks(
  p_blocks jsonb,
  p_owner_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_block jsonb;
  v_block_type text;
  v_storage_path text;
  v_asset_id text;
  v_rule_id_text text;
  v_rule_id uuid;
  v_rule_owner uuid;
BEGIN
  IF p_blocks IS NULL OR pg_catalog.jsonb_typeof(p_blocks) <> 'array' THEN
    RAISE EXCEPTION 'A dia blocks mezője csak strukturált JSON tömb lehet.'
      USING ERRCODE = '22023';
  END IF;

  FOR v_block IN
    SELECT elem FROM pg_catalog.jsonb_array_elements(p_blocks) AS elem
  LOOP
    IF pg_catalog.jsonb_typeof(v_block) <> 'object' THEN
      RAISE EXCEPTION 'Minden diaelemnek strukturált JSON objektumnak kell lennie.'
        USING ERRCODE = '22023';
    END IF;

    v_block_type := COALESCE(v_block->>'type', '');
    IF v_block_type NOT IN ('text', 'warning', 'image', 'rule_ref', 'legal_ref', 'checklist', 'quiz') THEN
      RAISE EXCEPTION 'Érvénytelen diaelem típus: %.', v_block_type
        USING ERRCODE = '22023';
    END IF;

    IF v_block ? 'image_url'
       OR v_block ? 'public_url'
       OR v_block ? 'signed_url'
       OR v_block ? 'cdn_url'
       OR v_block ? 'url'
       OR v_block ? 'src' THEN
      RAISE EXCEPTION 'Képhivatkozásként nem tárolható publikus vagy külső URL; használj privát storage_path vagy asset_id azonosítót.'
        USING ERRCODE = '42501';
    END IF;

    v_storage_path := NULLIF(pg_catalog.btrim(COALESCE(v_block->>'storage_path', '')), '');
    v_asset_id := NULLIF(pg_catalog.btrim(COALESCE(v_block->>'asset_id', '')), '');

    IF v_storage_path IS NOT NULL THEN
      IF v_storage_path ~* '^(https?:)?//'
         OR v_storage_path ~* '^data:'
         OR v_storage_path ~* 'media\.epitotudas\.hu'
         OR v_storage_path LIKE '%..%'
         OR v_storage_path LIKE '%?%'
         OR v_storage_path !~ '^[a-zA-Z0-9][a-zA-Z0-9/_\.\-]+$' THEN
        RAISE EXCEPTION 'Érvénytelen privát storage_path hivatkozás a diaelemben.'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF v_asset_id IS NOT NULL THEN
      IF v_asset_id ~* '^(https?:)?//'
         OR v_asset_id ~* 'media\.epitotudas\.hu'
         OR v_asset_id LIKE '%?%' THEN
        RAISE EXCEPTION 'Érvénytelen belső asset_id hivatkozás a diaelemben.'
          USING ERRCODE = '42501';
      END IF;
    END IF;

    IF v_block_type = 'image' AND v_storage_path IS NULL AND v_asset_id IS NULL THEN
      RAISE EXCEPTION 'Kép típusú diaelemhez kötelező privát storage_path vagy asset_id megadása.'
        USING ERRCODE = '22023';
    END IF;

    v_rule_id_text := NULLIF(pg_catalog.btrim(COALESCE(v_block->>'rule_id', '')), '');
    IF v_rule_id_text IS NOT NULL THEN
      BEGIN
        v_rule_id := v_rule_id_text::uuid;
      EXCEPTION
        WHEN invalid_text_representation THEN
          RAISE EXCEPTION 'Érvénytelen rule_id formátum a diaelemben.'
            USING ERRCODE = '22023';
      END;

      SELECT ru.owner_user_id INTO v_rule_owner
      FROM public.safety_studio_rules ru
      WHERE ru.id = v_rule_id;

      IF v_rule_owner IS NULL OR v_rule_owner IS DISTINCT FROM p_owner_user_id THEN
        RAISE EXCEPTION 'Más szakértő szabályára történő hivatkozás nem engedélyezett.'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_safety_slide_blocks(jsonb, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.build_safety_presentation_snapshot(
  p_presentation public.safety_presentations
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'presentation', pg_catalog.to_jsonb(p_presentation),
    'slides', COALESCE(
      (
        SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(sl) ORDER BY sl.position ASC)
        FROM public.safety_presentation_slides sl
        WHERE sl.presentation_id = p_presentation.id
      ),
      '[]'::jsonb
    )
  );
$$;

REVOKE ALL ON FUNCTION public.build_safety_presentation_snapshot(public.safety_presentations) FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 6. SERVER-SIDE PROTECTION, VERSIONING & AUDIT TRIGGERS
-- =============================================================================

-- 6A. safety_presentations BEFORE triggers
CREATE OR REPLACE FUNCTION public.before_insert_safety_presentation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_pkg_owner uuid;
  v_pkg_version integer;
BEGIN
  IF NEW.source_package_id IS NOT NULL THEN
    SELECT pk.owner_user_id, pk.version
      INTO v_pkg_owner, v_pkg_version
    FROM public.safety_studio_packages pk
    WHERE pk.id = NEW.source_package_id;

    IF v_pkg_owner IS NULL OR v_pkg_owner IS DISTINCT FROM NEW.owner_user_id THEN
      RAISE EXCEPTION 'Csak saját tulajdonú oktatási csomagra lehet hivatkozni.'
        USING ERRCODE = '42501';
    END IF;

    NEW.source_package_version := v_pkg_version;
  ELSE
    NEW.source_package_version := NULL;
  END IF;

  NEW.version := 1;
  NEW.created_at := now();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_insert_safety_presentation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_insert_safety_presentation ON public.safety_presentations;
CREATE TRIGGER trg_before_insert_safety_presentation
  BEFORE INSERT ON public.safety_presentations
  FOR EACH ROW
  EXECUTE FUNCTION public.before_insert_safety_presentation();

CREATE OR REPLACE FUNCTION public.before_update_safety_presentation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_is_trusted_op boolean;
  v_content_or_status_changed boolean;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'A prezentáció azonosítója nem módosítható.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    RAISE EXCEPTION 'A prezentáció tulajdonosa nem módosítható.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.source_package_id IS DISTINCT FROM OLD.source_package_id THEN
    -- Engedélyezzük kizárólag akkor, ha az ON DELETE SET NULL FK-művelet törölt forráscsomag miatt állítja NULL-ra.
    IF NOT (
      NEW.source_package_id IS NULL
      AND OLD.source_package_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.safety_studio_packages pk
        WHERE pk.id = OLD.source_package_id
      )
    ) THEN
      RAISE EXCEPTION 'A forráscsomag hivatkozása nem módosítható.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.source_package_version IS DISTINCT FROM OLD.source_package_version THEN
    RAISE EXCEPTION 'A forráscsomag rögzített verziója nem módosítható.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'A létrehozási időbélyeg nem módosítható.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN
    RAISE EXCEPTION 'A módosítási időbélyeg közvetlen módosítása nem engedélyezett.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.version IS DISTINCT FROM OLD.version THEN
    RAISE EXCEPTION 'A prezentáció verziószámának közvetlen módosítása nem engedélyezett.'
      USING ERRCODE = '42501';
  END IF;

  v_is_trusted_op :=
    current_user IN ('postgres', 'supabase_admin')
    AND EXISTS (
      SELECT 1
      FROM public.safety_presentation_internal_ops op
      WHERE op.txid = pg_catalog.txid_current()
        AND op.presentation_id = NEW.id
        AND op.op_type IN ('slide_reorder', 'slide_bump')
    );

  v_content_or_status_changed :=
       (NEW.title IS DISTINCT FROM OLD.title)
    OR (NEW.description IS DISTINCT FROM OLD.description)
    OR (NEW.target_role_label IS DISTINCT FROM OLD.target_role_label)
    OR (NEW.checklist IS DISTINCT FROM OLD.checklist)
    OR (NEW.status IS DISTINCT FROM OLD.status);

  IF v_content_or_status_changed OR v_is_trusted_op THEN
    NEW.version := OLD.version + 1;
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_update_safety_presentation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_update_safety_presentation ON public.safety_presentations;
CREATE TRIGGER trg_before_update_safety_presentation
  BEFORE UPDATE ON public.safety_presentations
  FOR EACH ROW
  EXECUTE FUNCTION public.before_update_safety_presentation();

-- 6B. safety_presentations AFTER trigger (snapshots + audit)
CREATE OR REPLACE FUNCTION public.after_write_safety_presentation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_change_type text;
  v_audit_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (
      SELECT 1
      FROM public.safety_presentation_internal_ops op
      WHERE op.txid = pg_catalog.txid_current()
        AND op.presentation_id = NEW.id
        AND op.op_type = 'package_create'
    ) THEN
      RETURN NEW;
    END IF;

    INSERT INTO public.safety_presentation_versions (
      presentation_id,
      owner_user_id,
      version,
      snapshot,
      change_type,
      created_by
    )
    VALUES (
      NEW.id,
      NEW.owner_user_id,
      NEW.version,
      public.build_safety_presentation_snapshot(NEW),
      'create',
      auth.uid()
    )
    ON CONFLICT (presentation_id, version) DO NOTHING;

    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_PRESENTATION_CREATE',
      'safety_studio',
      'Prezentáció létrehozva: ' || NEW.title || ' (' || NEW.id::text || ', v' || NEW.version::text || ')'
    );

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF EXISTS (
      SELECT 1
      FROM public.safety_presentation_internal_ops op
      WHERE op.txid = pg_catalog.txid_current()
        AND op.presentation_id = NEW.id
        AND op.op_type IN ('slide_reorder', 'slide_bump')
    ) THEN
      RETURN NEW;
    END IF;

    IF NEW.version IS DISTINCT FROM OLD.version THEN
      IF NEW.status IS DISTINCT FROM OLD.status THEN
        IF NEW.status = 'archived' THEN
          v_change_type := 'archive';
          v_audit_action := 'SAFETY_PRESENTATION_ARCHIVE';
        ELSE
          v_change_type := 'status_change';
          v_audit_action := 'SAFETY_PRESENTATION_STATUS_CHANGE';
        END IF;
      ELSE
        v_change_type := 'update';
        v_audit_action := 'SAFETY_PRESENTATION_UPDATE';
      END IF;

      INSERT INTO public.safety_presentation_versions (
        presentation_id,
        owner_user_id,
        version,
        snapshot,
        change_type,
        created_by
      )
      VALUES (
        NEW.id,
        NEW.owner_user_id,
        NEW.version,
        public.build_safety_presentation_snapshot(NEW),
        v_change_type,
        auth.uid()
      );

      INSERT INTO public.audit_logs (actor_email, action, target_module, details)
      VALUES (
        'server-enforced',
        v_audit_action,
        'safety_studio',
        'Prezentáció módosítva (' || v_change_type || '): ' || NEW.title ||
          ' (' || NEW.id::text || ', v' || OLD.version::text || ' -> v' || NEW.version::text ||
          ', státusz: ' || NEW.status || ')'
      );
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_PRESENTATION_DELETE',
      'safety_studio',
      'Prezentáció törölve: ' || OLD.title || ' (' || OLD.id::text || ', v' || OLD.version::text || ')'
    );

    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.after_write_safety_presentation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_after_write_safety_presentation ON public.safety_presentations;
CREATE TRIGGER trg_after_write_safety_presentation
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_presentations
  FOR EACH ROW
  EXECUTE FUNCTION public.after_write_safety_presentation();

-- 6C. safety_presentation_slides BEFORE & AFTER triggers
CREATE OR REPLACE FUNCTION public.before_write_safety_presentation_slide()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pres_owner uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'A dia azonosítója nem módosítható.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.presentation_id IS DISTINCT FROM OLD.presentation_id THEN
      RAISE EXCEPTION 'A dia prezentációja nem módosítható.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'A létrehozási időbélyeg nem módosítható.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN
      RAISE EXCEPTION 'A módosítási időbélyeg közvetlen módosítása nem engedélyezett.'
        USING ERRCODE = '42501';
    END IF;

    NEW.updated_at := now();
  ELSE
    NEW.created_at := now();
    NEW.updated_at := now();
  END IF;

  SELECT pr.owner_user_id INTO v_pres_owner
  FROM public.safety_presentations pr
  WHERE pr.id = NEW.presentation_id;

  IF v_pres_owner IS NULL
     OR (auth.uid() IS NOT NULL AND v_pres_owner IS DISTINCT FROM auth.uid()) THEN
    RAISE EXCEPTION 'A hivatkozott prezentáció nem található vagy nincs jogosultság a módosításához.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM public.validate_safety_slide_blocks(NEW.blocks, v_pres_owner);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_write_safety_presentation_slide() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_write_safety_presentation_slide ON public.safety_presentation_slides;
CREATE TRIGGER trg_before_write_safety_presentation_slide
  BEFORE INSERT OR UPDATE ON public.safety_presentation_slides
  FOR EACH ROW
  EXECUTE FUNCTION public.before_write_safety_presentation_slide();

CREATE OR REPLACE FUNCTION public.after_write_safety_presentation_slide()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_pres_id uuid;
  v_slide_id uuid;
  v_slide_title text;
  v_change_type text;
  v_audit_action text;
  v_slide_changed boolean;
  v_updated_pres public.safety_presentations;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_pres_id := OLD.presentation_id;
    v_slide_id := OLD.id;
    v_slide_title := OLD.title;
    v_change_type := 'slide_delete';
    v_audit_action := 'SAFETY_PRESENTATION_SLIDE_DELETE';
  ELSIF TG_OP = 'INSERT' THEN
    v_pres_id := NEW.presentation_id;
    v_slide_id := NEW.id;
    v_slide_title := NEW.title;
    v_change_type := 'slide_create';
    v_audit_action := 'SAFETY_PRESENTATION_SLIDE_CREATE';
  ELSE
    v_pres_id := NEW.presentation_id;
    v_slide_id := NEW.id;
    v_slide_title := NEW.title;
    v_change_type := 'slide_update';
    v_audit_action := 'SAFETY_PRESENTATION_SLIDE_UPDATE';

    v_slide_changed :=
         (NEW.position IS DISTINCT FROM OLD.position)
      OR (NEW.layout_type IS DISTINCT FROM OLD.layout_type)
      OR (NEW.title IS DISTINCT FROM OLD.title)
      OR (NEW.blocks IS DISTINCT FROM OLD.blocks)
      OR (NEW.speaker_notes IS DISTINCT FROM OLD.speaker_notes);

    IF NOT v_slide_changed THEN
      RETURN NEW;
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.safety_presentation_internal_ops op
    WHERE op.txid = pg_catalog.txid_current()
      AND op.presentation_id = v_pres_id
      AND op.op_type IN ('package_create', 'slide_reorder')
  ) THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  INSERT INTO public.safety_presentation_internal_ops (txid, presentation_id, op_type)
  VALUES (pg_catalog.txid_current(), v_pres_id, 'slide_bump')
  ON CONFLICT (txid, presentation_id, op_type) DO NOTHING;

  BEGIN
    UPDATE public.safety_presentations AS pr
    SET title = pr.title
    WHERE pr.id = v_pres_id
    RETURNING * INTO v_updated_pres;

    DELETE FROM public.safety_presentation_internal_ops op
    WHERE op.txid = pg_catalog.txid_current()
      AND op.presentation_id = v_pres_id
      AND op.op_type = 'slide_bump';
  EXCEPTION
    WHEN OTHERS THEN
      DELETE FROM public.safety_presentation_internal_ops op
      WHERE op.txid = pg_catalog.txid_current()
        AND op.presentation_id = v_pres_id
        AND op.op_type = 'slide_bump';
      RAISE;
  END;

  IF v_updated_pres.id IS NOT NULL THEN
    INSERT INTO public.safety_presentation_versions (
      presentation_id,
      owner_user_id,
      version,
      snapshot,
      change_type,
      created_by
    )
    VALUES (
      v_updated_pres.id,
      v_updated_pres.owner_user_id,
      v_updated_pres.version,
      public.build_safety_presentation_snapshot(v_updated_pres),
      v_change_type,
      auth.uid()
    );

    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      v_audit_action,
      'safety_studio',
      'Prezentáció dia művelet (' || v_change_type || '): ' || v_slide_title ||
        ' (dia=' || v_slide_id::text || ', prezentáció=' || v_updated_pres.id::text ||
        ', v' || v_updated_pres.version::text || ')'
    );
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

REVOKE ALL ON FUNCTION public.after_write_safety_presentation_slide() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_after_write_safety_presentation_slide ON public.safety_presentation_slides;
CREATE TRIGGER trg_after_write_safety_presentation_slide
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_presentation_slides
  FOR EACH ROW
  EXECUTE FUNCTION public.after_write_safety_presentation_slide();

-- =============================================================================
-- 7. RPC: CREATE PRESENTATION FROM TRAINING PACKAGE
-- =============================================================================
CREATE OR REPLACE FUNCTION public.create_presentation_from_package(
  p_package_id uuid
)
RETURNS public.safety_presentations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_pkg public.safety_studio_packages;
  v_role_name text;
  v_pres_id uuid;
  v_created_pres public.safety_presentations;
  v_pos integer := 1;
  v_rule record;
  v_slide_blocks jsonb;
  v_checklist jsonb := '[]'::jsonb;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_safety_expert() THEN
    RAISE EXCEPTION 'Csak aktív munkavédelmi szakértő hozhat létre prezentációt oktatási csomagból.'
      USING ERRCODE = '42501';
  END IF;

  IF p_package_id IS NULL THEN
    RAISE EXCEPTION 'Az oktatási csomag azonosítója kötelező.';
  END IF;

  SELECT *
    INTO v_pkg
  FROM public.safety_studio_packages pk
  WHERE pk.id = p_package_id;

  IF NOT FOUND OR v_pkg.owner_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Az oktatási csomag nem található vagy nincs jogosultság a felhasználásához.'
      USING ERRCODE = '42501';
  END IF;

  IF v_pkg.target_role_id IS NOT NULL THEN
    SELECT ro.name INTO v_role_name
    FROM public.safety_studio_roles ro
    WHERE ro.id = v_pkg.target_role_id
      AND ro.owner_user_id = v_uid;
  END IF;
  v_role_name := COALESCE(NULLIF(pg_catalog.btrim(COALESCE(v_role_name, '')), ''), v_pkg.target_role_label);

  v_pres_id := gen_random_uuid();

  INSERT INTO public.safety_presentation_internal_ops (txid, presentation_id, op_type)
  VALUES (pg_catalog.txid_current(), v_pres_id, 'package_create')
  ON CONFLICT (txid, presentation_id, op_type) DO NOTHING;

  BEGIN
    INSERT INTO public.safety_presentations (
      id,
      owner_user_id,
      source_package_id,
      source_package_version,
      title,
      description,
      target_role_label,
      checklist,
      status
    )
    VALUES (
      v_pres_id,
      v_uid,
      v_pkg.id,
      v_pkg.version,
      v_pkg.title,
      v_pkg.description,
      v_role_name,
      v_checklist,
      'draft'
    )
    RETURNING * INTO v_created_pres;

    -- 1. Nyitó dia
    INSERT INTO public.safety_presentation_slides (
      presentation_id,
      position,
      layout_type,
      title,
      blocks,
      speaker_notes
    )
    VALUES (
      v_pres_id,
      v_pos,
      'title',
      v_pkg.title,
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'type', 'text',
          'label', 'Oktatási cél és leírás',
          'text', COALESCE(NULLIF(pg_catalog.btrim(v_pkg.description), ''), 'Munkavédelmi oktatási prezentáció.')
        )
      ),
      COALESCE('Célfeladatkör: ' || v_role_name, 'Általános munkavédelmi oktatás')
    );
    v_pos := v_pos + 1;

    -- 2. Szabályok diái a csomag tárolt sorrendje alapján
    FOR v_rule IN
      SELECT ru.*
      FROM public.safety_studio_package_rules pr
      JOIN public.safety_studio_rules ru ON ru.id = pr.rule_id
      WHERE pr.package_id = v_pkg.id
        AND ru.owner_user_id = v_uid
      ORDER BY pr.position ASC
    LOOP
      v_slide_blocks := pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'type', 'rule_ref',
          'rule_id', v_rule.id::text,
          'rule_title', v_rule.title,
          'rule_version', v_rule.version
        ),
        pg_catalog.jsonb_build_object(
          'type', 'warning',
          'label', 'Veszélyforrás',
          'text', COALESCE(NULLIF(v_rule.danger, ''), COALESCE(v_rule.summary, ''))
        ),
        pg_catalog.jsonb_build_object(
          'type', 'text',
          'label', 'Kötelező intézkedés',
          'text', COALESCE(NULLIF(v_rule.required_action, ''), COALESCE(v_rule.content, ''))
        )
      );

      IF pg_catalog.jsonb_typeof(v_rule.legal_sources) = 'array'
         AND pg_catalog.jsonb_array_length(v_rule.legal_sources) > 0 THEN
        v_slide_blocks := v_slide_blocks || pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object(
            'type', 'legal_ref',
            'sources', v_rule.legal_sources
          )
        );
      END IF;

      INSERT INTO public.safety_presentation_slides (
        presentation_id,
        position,
        layout_type,
        title,
        blocks,
        speaker_notes
      )
      VALUES (
        v_pres_id,
        v_pos,
        'hazard_prevention',
        v_rule.title,
        v_slide_blocks,
        COALESCE(NULLIF(v_rule.why_it_matters, ''), COALESCE(v_rule.practical_example, ''))
      );
      v_pos := v_pos + 1;
    END LOOP;

    -- 3. Összefoglaló / záró dia
    INSERT INTO public.safety_presentation_slides (
      presentation_id,
      position,
      layout_type,
      title,
      blocks,
      speaker_notes
    )
    VALUES (
      v_pres_id,
      v_pos,
      'summary',
      'Összefoglalás és ellenőrzés',
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object(
          'type', 'text',
          'label', 'Záró összefoglaló',
          'text', 'A legfontosabb munkavédelmi szabályok áttekintése és a gyakorlati tudnivalók megerősítése.'
        )
      ),
      'Ellenőrizd a résztvevők megértését és rögzítsd az esetleges kérdéseket.'
    );

    DELETE FROM public.safety_presentation_internal_ops op
    WHERE op.txid = pg_catalog.txid_current()
      AND op.presentation_id = v_pres_id
      AND op.op_type = 'package_create';
  EXCEPTION
    WHEN OTHERS THEN
      DELETE FROM public.safety_presentation_internal_ops op
      WHERE op.txid = pg_catalog.txid_current()
        AND op.presentation_id = v_pres_id
        AND op.op_type = 'package_create';
      RAISE;
  END;

  INSERT INTO public.safety_presentation_versions (
    presentation_id,
    owner_user_id,
    version,
    snapshot,
    change_type,
    created_by
  )
  VALUES (
    v_created_pres.id,
    v_created_pres.owner_user_id,
    v_created_pres.version,
    public.build_safety_presentation_snapshot(v_created_pres),
    'create_from_package',
    v_uid
  );

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES (
    'server-enforced',
    'SAFETY_PRESENTATION_CREATE_FROM_PACKAGE',
    'safety_studio',
    'Prezentáció létrehozva oktatási csomagból: ' || v_created_pres.title ||
      ' (pres=' || v_created_pres.id::text || ', pkg=' || v_pkg.id::text ||
      ' v' || v_pkg.version::text || ', diák=' || v_pos::text || ')'
  );

  RETURN v_created_pres;
END;
$$;

REVOKE ALL ON FUNCTION public.create_presentation_from_package(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_presentation_from_package(uuid) TO authenticated;

-- =============================================================================
-- 8. RPC: ATOMIC SLIDE REORDER
-- =============================================================================
CREATE OR REPLACE FUNCTION public.reorder_safety_presentation_slides(
  p_presentation_id uuid,
  p_slide_ids uuid[],
  p_expected_version integer
)
RETURNS public.safety_presentations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_pres public.safety_presentations;
  v_updated_pres public.safety_presentations;
  v_input_count integer;
  v_distinct_count integer;
  v_current_count integer;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_safety_expert() THEN
    RAISE EXCEPTION 'Csak aktív munkavédelmi szakértő rendezheti át a prezentáció diáit.'
      USING ERRCODE = '42501';
  END IF;

  IF p_presentation_id IS NULL THEN
    RAISE EXCEPTION 'A prezentáció azonosítója kötelező.';
  END IF;

  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Az elvárt prezentációverzió megadása kötelező.';
  END IF;

  IF p_slide_ids IS NULL THEN
    RAISE EXCEPTION 'A diaazonosítók listája kötelező.';
  END IF;

  SELECT *
    INTO v_pres
  FROM public.safety_presentations pr
  WHERE pr.id = p_presentation_id
  FOR UPDATE;

  IF NOT FOUND OR v_pres.owner_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'A prezentáció nem található vagy nincs jogosultság a módosításához.'
      USING ERRCODE = '42501';
  END IF;

  IF v_pres.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'A prezentációt időközben módosították (elvárt verzió: v%, aktuális: v%).',
      p_expected_version, v_pres.version
      USING ERRCODE = '40001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(p_slide_ids) AS u(sid)
    WHERE u.sid IS NULL
  ) THEN
    RAISE EXCEPTION 'A diaazonosítók listája nem tartalmazhat NULL értéket.';
  END IF;

  SELECT count(*)::integer, count(DISTINCT u.sid)::integer
    INTO v_input_count, v_distinct_count
  FROM pg_catalog.unnest(p_slide_ids) AS u(sid);

  IF v_input_count <> v_distinct_count THEN
    RAISE EXCEPTION 'A diaazonosítók listája nem tartalmazhat ismétlődő elemet.';
  END IF;

  SELECT count(*)::integer
    INTO v_current_count
  FROM public.safety_presentation_slides sl
  WHERE sl.presentation_id = p_presentation_id;

  IF v_current_count <> v_distinct_count THEN
    RAISE EXCEPTION 'A megadott lista nem egyezik a prezentáció aktuális diakészletével (elvárt: %, kapott: %).',
      v_current_count, v_distinct_count;
  END IF;

  IF v_current_count > 0 AND EXISTS (
    SELECT 1
    FROM public.safety_presentation_slides sl
    WHERE sl.presentation_id = p_presentation_id
      AND NOT (sl.id = ANY(p_slide_ids))
  ) THEN
    RAISE EXCEPTION 'A megadott lista nem tartalmazza a prezentáció minden aktuális diáját.';
  END IF;

  INSERT INTO public.safety_presentation_internal_ops (txid, presentation_id, op_type)
  VALUES (pg_catalog.txid_current(), p_presentation_id, 'slide_reorder')
  ON CONFLICT (txid, presentation_id, op_type) DO NOTHING;

  BEGIN
    IF v_current_count > 0 THEN
      UPDATE public.safety_presentation_slides AS sl
      SET position = ord.pos::integer
      FROM pg_catalog.unnest(p_slide_ids) WITH ORDINALITY AS ord(sid, pos)
      WHERE sl.presentation_id = p_presentation_id
        AND sl.id = ord.sid;
    END IF;

    UPDATE public.safety_presentations AS pr
    SET title = pr.title
    WHERE pr.id = p_presentation_id
    RETURNING * INTO v_updated_pres;

    DELETE FROM public.safety_presentation_internal_ops op
    WHERE op.txid = pg_catalog.txid_current()
      AND op.presentation_id = p_presentation_id
      AND op.op_type = 'slide_reorder';
  EXCEPTION
    WHEN OTHERS THEN
      DELETE FROM public.safety_presentation_internal_ops op
      WHERE op.txid = pg_catalog.txid_current()
        AND op.presentation_id = p_presentation_id
        AND op.op_type = 'slide_reorder';
      RAISE;
  END;

  INSERT INTO public.safety_presentation_versions (
    presentation_id,
    owner_user_id,
    version,
    snapshot,
    change_type,
    created_by
  )
  VALUES (
    v_updated_pres.id,
    v_updated_pres.owner_user_id,
    v_updated_pres.version,
    public.build_safety_presentation_snapshot(v_updated_pres),
    'slide_reorder',
    v_uid
  );

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES (
    'server-enforced',
    'SAFETY_PRESENTATION_SLIDE_REORDER',
    'safety_studio',
    'Prezentáció diasorrendje frissítve: ' || v_updated_pres.title ||
      ' (' || v_updated_pres.id::text || ', v' || v_pres.version::text || ' -> v' || v_updated_pres.version::text ||
      ', diák: ' || v_current_count::text || ')'
  );

  RETURN v_updated_pres;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_safety_presentation_slides(uuid, uuid[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_safety_presentation_slides(uuid, uuid[], integer) TO authenticated;

COMMIT;
