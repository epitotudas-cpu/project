-- =============================================================================
-- Munkavédelmi Stúdió – WP-2-1: Feladatkörök és oktatási csomagok adatbázisa
-- Target Supabase project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Depends on:
--   - 20261205_001_wp0a_profiles_audit_logs_rls.sql (WP-0A)
--   - 20261205_002_safety_studio_experts_and_rules.sql (WP-1A)
--
-- Scope:
--   1. Create public.safety_studio_roles (expert-owned safety job roles).
--   2. Create public.safety_studio_role_rules (N:N role <-> rule links).
--   3. Create public.safety_studio_packages (expert-owned training packages).
--   4. Create public.safety_studio_package_rules (N:N ordered package <-> rule links).
--   5. Enforce strict active-expert + owner_user_id = auth.uid() RLS on all 4 tables.
--   6. Enforce server-side timestamps, owner protection, package version increments,
--      cross-owner reference checks, and transactional audit_logs writes.
--   7. Create public.reorder_safety_package_rules(uuid, uuid[], integer) RPC.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. TABLE: public.safety_studio_roles
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_studio_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (pg_catalog.btrim(name) <> ''),
  description text NOT NULL DEFAULT '',
  workflows jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (pg_catalog.jsonb_typeof(workflows) = 'array'),
  typical_hazards jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (pg_catalog.jsonb_typeof(typical_hazards) = 'array'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_safety_studio_roles_owner_status
  ON public.safety_studio_roles (owner_user_id, status);

CREATE INDEX IF NOT EXISTS idx_safety_studio_roles_owner_updated
  ON public.safety_studio_roles (owner_user_id, updated_at DESC);

ALTER TABLE public.safety_studio_roles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_studio_roles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_studio_roles TO authenticated;

DROP POLICY IF EXISTS "Active safety experts select own roles" ON public.safety_studio_roles;
CREATE POLICY "Active safety experts select own roles"
  ON public.safety_studio_roles
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Active safety experts insert own roles" ON public.safety_studio_roles;
CREATE POLICY "Active safety experts insert own roles"
  ON public.safety_studio_roles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Active safety experts update own roles" ON public.safety_studio_roles;
CREATE POLICY "Active safety experts update own roles"
  ON public.safety_studio_roles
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

DROP POLICY IF EXISTS "Active safety experts delete own roles" ON public.safety_studio_roles;
CREATE POLICY "Active safety experts delete own roles"
  ON public.safety_studio_roles
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

-- =============================================================================
-- 2. TABLE: public.safety_studio_role_rules
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_studio_role_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id uuid NOT NULL REFERENCES public.safety_studio_roles(id) ON DELETE CASCADE,
  rule_id uuid NOT NULL REFERENCES public.safety_studio_rules(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_safety_studio_role_rules_role_rule UNIQUE (role_id, rule_id)
);

CREATE INDEX IF NOT EXISTS idx_safety_studio_role_rules_role_id
  ON public.safety_studio_role_rules (role_id);

CREATE INDEX IF NOT EXISTS idx_safety_studio_role_rules_rule_id
  ON public.safety_studio_role_rules (rule_id);

ALTER TABLE public.safety_studio_role_rules ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_studio_role_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_studio_role_rules TO authenticated;

DROP POLICY IF EXISTS "Active safety experts select own role rules" ON public.safety_studio_role_rules;
CREATE POLICY "Active safety experts select own role rules"
  ON public.safety_studio_role_rules
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_roles ro
      WHERE ro.id = role_id
        AND ro.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts insert own role rules" ON public.safety_studio_role_rules;
CREATE POLICY "Active safety experts insert own role rules"
  ON public.safety_studio_role_rules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_roles ro
      WHERE ro.id = role_id
        AND ro.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts update own role rules" ON public.safety_studio_role_rules;
CREATE POLICY "Active safety experts update own role rules"
  ON public.safety_studio_role_rules
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_roles ro
      WHERE ro.id = role_id
        AND ro.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_roles ro
      WHERE ro.id = role_id
        AND ro.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts delete own role rules" ON public.safety_studio_role_rules;
CREATE POLICY "Active safety experts delete own role rules"
  ON public.safety_studio_role_rules
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_roles ro
      WHERE ro.id = role_id
        AND ro.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  );

-- =============================================================================
-- 3. TABLE: public.safety_studio_packages
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_studio_packages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (pg_catalog.btrim(title) <> ''),
  description text NOT NULL DEFAULT '',
  target_role_id uuid REFERENCES public.safety_studio_roles(id) ON DELETE SET NULL,
  target_role_label text,
  target_audience jsonb NOT NULL DEFAULT '["munkavállaló", "szakember"]'::jsonb
    CHECK (pg_catalog.jsonb_typeof(target_audience) = 'array'),
  estimated_minutes integer NOT NULL DEFAULT 15
    CHECK (estimated_minutes >= 1 AND estimated_minutes <= 1440),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  version integer NOT NULL DEFAULT 1 CHECK (version >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_safety_studio_packages_owner_status
  ON public.safety_studio_packages (owner_user_id, status);

CREATE INDEX IF NOT EXISTS idx_safety_studio_packages_owner_updated
  ON public.safety_studio_packages (owner_user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_safety_studio_packages_target_role_id
  ON public.safety_studio_packages (target_role_id);

ALTER TABLE public.safety_studio_packages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_studio_packages FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_studio_packages TO authenticated;

DROP POLICY IF EXISTS "Active safety experts select own packages" ON public.safety_studio_packages;
CREATE POLICY "Active safety experts select own packages"
  ON public.safety_studio_packages
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Active safety experts insert own packages" ON public.safety_studio_packages;
CREATE POLICY "Active safety experts insert own packages"
  ON public.safety_studio_packages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

DROP POLICY IF EXISTS "Active safety experts update own packages" ON public.safety_studio_packages;
CREATE POLICY "Active safety experts update own packages"
  ON public.safety_studio_packages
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

DROP POLICY IF EXISTS "Active safety experts delete own packages" ON public.safety_studio_packages;
CREATE POLICY "Active safety experts delete own packages"
  ON public.safety_studio_packages
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND owner_user_id = auth.uid()
  );

-- =============================================================================
-- 4. TABLE: public.safety_studio_package_rules
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_studio_package_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id uuid NOT NULL REFERENCES public.safety_studio_packages(id) ON DELETE CASCADE,
  rule_id uuid NOT NULL REFERENCES public.safety_studio_rules(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_safety_studio_package_rules_package_rule UNIQUE (package_id, rule_id),
  CONSTRAINT uq_safety_studio_package_rules_package_position UNIQUE (package_id, position)
    DEFERRABLE INITIALLY DEFERRED
);

CREATE INDEX IF NOT EXISTS idx_safety_studio_package_rules_package_pos
  ON public.safety_studio_package_rules (package_id, position);

CREATE INDEX IF NOT EXISTS idx_safety_studio_package_rules_rule_id
  ON public.safety_studio_package_rules (rule_id);

ALTER TABLE public.safety_studio_package_rules ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_studio_package_rules FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.safety_studio_package_rules TO authenticated;

DROP POLICY IF EXISTS "Active safety experts select own package rules" ON public.safety_studio_package_rules;
CREATE POLICY "Active safety experts select own package rules"
  ON public.safety_studio_package_rules
  FOR SELECT
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_packages pk
      WHERE pk.id = package_id
        AND pk.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts insert own package rules" ON public.safety_studio_package_rules;
CREATE POLICY "Active safety experts insert own package rules"
  ON public.safety_studio_package_rules
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_packages pk
      WHERE pk.id = package_id
        AND pk.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts update own package rules" ON public.safety_studio_package_rules;
CREATE POLICY "Active safety experts update own package rules"
  ON public.safety_studio_package_rules
  FOR UPDATE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_packages pk
      WHERE pk.id = package_id
        AND pk.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_packages pk
      WHERE pk.id = package_id
        AND pk.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "Active safety experts delete own package rules" ON public.safety_studio_package_rules;
CREATE POLICY "Active safety experts delete own package rules"
  ON public.safety_studio_package_rules
  FOR DELETE
  TO authenticated
  USING (
    public.is_active_safety_expert()
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_packages pk
      WHERE pk.id = package_id
        AND pk.owner_user_id = auth.uid()
    )
    AND EXISTS (
      SELECT 1
      FROM public.safety_studio_rules ru
      WHERE ru.id = rule_id
        AND ru.owner_user_id = auth.uid()
    )
  );

-- =============================================================================
-- 4B. INTERNAL SERVER-ONLY REORDER SESSION MARKER (no client access)
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.safety_studio_reorder_sessions (
  txid bigint PRIMARY KEY,
  package_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.safety_studio_reorder_sessions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.safety_studio_reorder_sessions FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 5. SERVER-SIDE PROTECTION, VERSIONING & AUDIT TRIGGERS
-- =============================================================================

-- 5A. safety_studio_roles triggers
CREATE OR REPLACE FUNCTION public.before_insert_safety_studio_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  NEW.created_at := now();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_insert_safety_studio_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_insert_safety_studio_role ON public.safety_studio_roles;
CREATE TRIGGER trg_before_insert_safety_studio_role
  BEFORE INSERT ON public.safety_studio_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.before_insert_safety_studio_role();

CREATE OR REPLACE FUNCTION public.before_update_safety_studio_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'A feladatkör azonosítója nem módosítható.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    RAISE EXCEPTION 'A feladatkör tulajdonosa nem módosítható.'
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
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_update_safety_studio_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_update_safety_studio_role ON public.safety_studio_roles;
CREATE TRIGGER trg_before_update_safety_studio_role
  BEFORE UPDATE ON public.safety_studio_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.before_update_safety_studio_role();

CREATE OR REPLACE FUNCTION public.after_write_safety_studio_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_ROLE_CREATE',
      'safety_studio',
      'Feladatkör létrehozva: ' || NEW.name || ' (' || NEW.id::text || ')'
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_ROLE_UPDATE',
      'safety_studio',
      'Feladatkör módosítva: ' || NEW.name || ' (' || NEW.id::text || ', státusz: ' || NEW.status || ')'
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_ROLE_DELETE',
      'safety_studio',
      'Feladatkör törölve: ' || OLD.name || ' (' || OLD.id::text || ')'
    );
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.after_write_safety_studio_role() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_after_write_safety_studio_role ON public.safety_studio_roles;
CREATE TRIGGER trg_after_write_safety_studio_role
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_studio_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.after_write_safety_studio_role();

-- 5B. safety_studio_role_rules triggers (ownership match + audit)
CREATE OR REPLACE FUNCTION public.before_write_safety_studio_role_rule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_role_owner uuid;
  v_rule_owner uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'A kapcsolatsor azonosítója nem módosítható.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'A létrehozási időbélyeg nem módosítható.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    NEW.created_at := now();
  END IF;

  SELECT ro.owner_user_id INTO v_role_owner
  FROM public.safety_studio_roles ro
  WHERE ro.id = NEW.role_id;

  SELECT ru.owner_user_id INTO v_rule_owner
  FROM public.safety_studio_rules ru
  WHERE ru.id = NEW.rule_id;

  IF v_role_owner IS NULL OR v_rule_owner IS NULL OR v_role_owner IS DISTINCT FROM v_rule_owner THEN
    RAISE EXCEPTION 'A feladatkör és a hozzárendelt szabály tulajdonosának meg kell egyeznie.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_write_safety_studio_role_rule() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_write_safety_studio_role_rule ON public.safety_studio_role_rules;
CREATE TRIGGER trg_before_write_safety_studio_role_rule
  BEFORE INSERT OR UPDATE ON public.safety_studio_role_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.before_write_safety_studio_role_rule();

CREATE OR REPLACE FUNCTION public.after_write_safety_studio_role_rule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_ROLE_RULE_LINK',
      'safety_studio',
      'Szabály feladatkörhöz rendelve: role=' || NEW.role_id::text || ', rule=' || NEW.rule_id::text
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_ROLE_RULE_UPDATE',
      'safety_studio',
      'Feladatkör-szabály kapcsolat módosítva: role=' || NEW.role_id::text || ', rule=' || NEW.rule_id::text
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_ROLE_RULE_UNLINK',
      'safety_studio',
      'Szabály leválasztva feladatkörből: role=' || OLD.role_id::text || ', rule=' || OLD.rule_id::text
    );
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.after_write_safety_studio_role_rule() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_after_write_safety_studio_role_rule ON public.safety_studio_role_rules;
CREATE TRIGGER trg_after_write_safety_studio_role_rule
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_studio_role_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.after_write_safety_studio_role_rule();

-- 5C. safety_studio_packages triggers (versioning + target_role ownership + audit)
CREATE OR REPLACE FUNCTION public.before_insert_safety_studio_package()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_role_owner uuid;
BEGIN
  IF NEW.target_role_id IS NOT NULL THEN
    SELECT ro.owner_user_id INTO v_role_owner
    FROM public.safety_studio_roles ro
    WHERE ro.id = NEW.target_role_id;

    IF v_role_owner IS NULL OR v_role_owner IS DISTINCT FROM NEW.owner_user_id THEN
      RAISE EXCEPTION 'A célfeladatkör tulajdonosának meg kell egyeznie a csomag tulajdonosával.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.version := 1;
  NEW.created_at := now();
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_insert_safety_studio_package() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_insert_safety_studio_package ON public.safety_studio_packages;
CREATE TRIGGER trg_before_insert_safety_studio_package
  BEFORE INSERT ON public.safety_studio_packages
  FOR EACH ROW
  EXECUTE FUNCTION public.before_insert_safety_studio_package();

CREATE OR REPLACE FUNCTION public.before_update_safety_studio_package()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_is_trusted_bump boolean;
  v_content_or_status_changed boolean;
  v_role_owner uuid;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'A csomag azonosítója nem módosítható.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id THEN
    RAISE EXCEPTION 'A csomag tulajdonosa nem módosítható.'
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
    RAISE EXCEPTION 'A csomag verziószámának közvetlen módosítása nem engedélyezett.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.target_role_id IS NOT NULL AND NEW.target_role_id IS DISTINCT FROM OLD.target_role_id THEN
    SELECT ro.owner_user_id INTO v_role_owner
    FROM public.safety_studio_roles ro
    WHERE ro.id = NEW.target_role_id;

    IF v_role_owner IS NULL OR v_role_owner IS DISTINCT FROM NEW.owner_user_id THEN
      RAISE EXCEPTION 'A célfeladatkör tulajdonosának meg kell egyeznie a csomag tulajdonosával.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  v_is_trusted_bump :=
    current_user IN ('postgres', 'supabase_admin')
    AND (
      pg_catalog.current_setting('app.safety_package_reorder', true) = 'on'
      OR pg_catalog.current_setting('app.safety_package_rule_bump', true) = 'on'
    );

  v_content_or_status_changed :=
       (NEW.title IS DISTINCT FROM OLD.title)
    OR (NEW.description IS DISTINCT FROM OLD.description)
    OR (NEW.target_role_id IS DISTINCT FROM OLD.target_role_id)
    OR (NEW.target_role_label IS DISTINCT FROM OLD.target_role_label)
    OR (NEW.target_audience IS DISTINCT FROM OLD.target_audience)
    OR (NEW.estimated_minutes IS DISTINCT FROM OLD.estimated_minutes)
    OR (NEW.status IS DISTINCT FROM OLD.status);

  IF v_content_or_status_changed OR v_is_trusted_bump THEN
    NEW.version := OLD.version + 1;
    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_update_safety_studio_package() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_update_safety_studio_package ON public.safety_studio_packages;
CREATE TRIGGER trg_before_update_safety_studio_package
  BEFORE UPDATE ON public.safety_studio_packages
  FOR EACH ROW
  EXECUTE FUNCTION public.before_update_safety_studio_package();

CREATE OR REPLACE FUNCTION public.after_write_safety_studio_package()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_audit_action text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_PACKAGE_CREATE',
      'safety_studio',
      'Oktatási csomag létrehozva: ' || NEW.title || ' (' || NEW.id::text || ', v' || NEW.version::text || ')'
    );
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF EXISTS (
      SELECT 1
      FROM public.safety_studio_reorder_sessions s
      WHERE s.txid = pg_catalog.txid_current()
        AND s.package_id = NEW.id
    ) THEN
      RETURN NEW;
    END IF;

    IF NEW.version IS DISTINCT FROM OLD.version THEN
      IF NEW.status IS DISTINCT FROM OLD.status THEN
        v_audit_action := CASE
          WHEN NEW.status = 'archived' THEN 'SAFETY_PACKAGE_ARCHIVE'
          ELSE 'SAFETY_PACKAGE_STATUS_CHANGE'
        END;
      ELSE
        v_audit_action := 'SAFETY_PACKAGE_UPDATE';
      END IF;

      INSERT INTO public.audit_logs (actor_email, action, target_module, details)
      VALUES (
        'server-enforced',
        v_audit_action,
        'safety_studio',
        'Oktatási csomag módosítva: ' || NEW.title ||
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
      'SAFETY_PACKAGE_DELETE',
      'safety_studio',
      'Oktatási csomag törölve: ' || OLD.title || ' (' || OLD.id::text || ', v' || OLD.version::text || ')'
    );
    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.after_write_safety_studio_package() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_after_write_safety_studio_package ON public.safety_studio_packages;
CREATE TRIGGER trg_after_write_safety_studio_package
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_studio_packages
  FOR EACH ROW
  EXECUTE FUNCTION public.after_write_safety_studio_package();

-- 5D. safety_studio_package_rules triggers (ownership match + audit)
CREATE OR REPLACE FUNCTION public.before_write_safety_studio_package_rule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_pkg_owner uuid;
  v_rule_owner uuid;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'A csomagelem azonosítója nem módosítható.'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
      RAISE EXCEPTION 'A létrehozási időbélyeg nem módosítható.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    NEW.created_at := now();
  END IF;

  SELECT pk.owner_user_id INTO v_pkg_owner
  FROM public.safety_studio_packages pk
  WHERE pk.id = NEW.package_id;

  SELECT ru.owner_user_id INTO v_rule_owner
  FROM public.safety_studio_rules ru
  WHERE ru.id = NEW.rule_id;

  IF v_pkg_owner IS NULL OR v_rule_owner IS NULL OR v_pkg_owner IS DISTINCT FROM v_rule_owner THEN
    RAISE EXCEPTION 'Az oktatási csomag és a hozzárendelt szabály tulajdonosának meg kell egyeznie.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.before_write_safety_studio_package_rule() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_before_write_safety_studio_package_rule ON public.safety_studio_package_rules;
CREATE TRIGGER trg_before_write_safety_studio_package_rule
  BEFORE INSERT OR UPDATE ON public.safety_studio_package_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.before_write_safety_studio_package_rule();

CREATE OR REPLACE FUNCTION public.after_write_safety_studio_package_rule()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prev_bump text;
  v_link_changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_PACKAGE_RULE_ADD',
      'safety_studio',
      'Szabály hozzáadva oktatási csomaghoz: package=' || NEW.package_id::text ||
        ', rule=' || NEW.rule_id::text || ', position=' || NEW.position::text
    );

    v_prev_bump := pg_catalog.current_setting('app.safety_package_rule_bump', true);
    BEGIN
      PERFORM pg_catalog.set_config('app.safety_package_rule_bump', 'on', true);
      UPDATE public.safety_studio_packages AS pk
      SET title = pk.title
      WHERE pk.id = NEW.package_id;
    EXCEPTION
      WHEN OTHERS THEN
        PERFORM pg_catalog.set_config('app.safety_package_rule_bump', COALESCE(v_prev_bump, ''), true);
        RAISE;
    END;
    PERFORM pg_catalog.set_config('app.safety_package_rule_bump', COALESCE(v_prev_bump, ''), true);

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF EXISTS (
      SELECT 1
      FROM public.safety_studio_reorder_sessions s
      WHERE s.txid = pg_catalog.txid_current()
        AND s.package_id = NEW.package_id
    ) THEN
      RETURN NEW;
    END IF;

    v_link_changed :=
         (NEW.package_id IS DISTINCT FROM OLD.package_id)
      OR (NEW.rule_id IS DISTINCT FROM OLD.rule_id)
      OR (NEW.position IS DISTINCT FROM OLD.position);

    IF v_link_changed THEN
      INSERT INTO public.audit_logs (actor_email, action, target_module, details)
      VALUES (
        'server-enforced',
        'SAFETY_PACKAGE_RULE_UPDATE',
        'safety_studio',
        'Csomagelem módosítva: package=' || NEW.package_id::text ||
          ', rule=' || NEW.rule_id::text || ', position=' || NEW.position::text
      );

      v_prev_bump := pg_catalog.current_setting('app.safety_package_rule_bump', true);
      BEGIN
        PERFORM pg_catalog.set_config('app.safety_package_rule_bump', 'on', true);
        UPDATE public.safety_studio_packages AS pk
        SET title = pk.title
        WHERE pk.id = NEW.package_id
           OR (OLD.package_id IS DISTINCT FROM NEW.package_id AND pk.id = OLD.package_id);
      EXCEPTION
        WHEN OTHERS THEN
          PERFORM pg_catalog.set_config('app.safety_package_rule_bump', COALESCE(v_prev_bump, ''), true);
          RAISE;
      END;
      PERFORM pg_catalog.set_config('app.safety_package_rule_bump', COALESCE(v_prev_bump, ''), true);
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.audit_logs (actor_email, action, target_module, details)
    VALUES (
      'server-enforced',
      'SAFETY_PACKAGE_RULE_REMOVE',
      'safety_studio',
      'Szabály eltávolítva oktatási csomagból: package=' || OLD.package_id::text ||
        ', rule=' || OLD.rule_id::text || ', position=' || OLD.position::text
    );

    -- Csomagtörlés miatti ON DELETE CASCADE esetén a szülő csomag már törölt, így a WHERE 0 sort érint.
    -- Szabálytörlés miatti kaszkád vagy közvetlen leválasztás esetén a szülő csomag verziója +1-gyel nő.
    v_prev_bump := pg_catalog.current_setting('app.safety_package_rule_bump', true);
    BEGIN
      PERFORM pg_catalog.set_config('app.safety_package_rule_bump', 'on', true);
      UPDATE public.safety_studio_packages AS pk
      SET title = pk.title
      WHERE pk.id = OLD.package_id;
    EXCEPTION
      WHEN OTHERS THEN
        PERFORM pg_catalog.set_config('app.safety_package_rule_bump', COALESCE(v_prev_bump, ''), true);
        RAISE;
    END;
    PERFORM pg_catalog.set_config('app.safety_package_rule_bump', COALESCE(v_prev_bump, ''), true);

    RETURN OLD;
  END IF;

  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.after_write_safety_studio_package_rule() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_after_write_safety_studio_package_rule ON public.safety_studio_package_rules;
CREATE TRIGGER trg_after_write_safety_studio_package_rule
  AFTER INSERT OR UPDATE OR DELETE ON public.safety_studio_package_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.after_write_safety_studio_package_rule();

-- =============================================================================
-- 6. ATOMIC PACKAGE REORDER RPC
-- =============================================================================
-- SECURITY DEFINER indoklása:
--   1. Szükséges a megbízható app.safety_package_reorder GUC beállításához, hogy a
--      safety_studio_packages.version pontosan 1-gyel növekedjen átrendezéskor, miközben
--      a közvetlen kliensoldali verziómódosítás továbbra is tiltott marad.
--   2. A public.audit_logs közvetlen kliensoldali írása tiltott, ezért az auditbejegyzés
--      tranzakcionális rögzítéséhez SECURITY DEFINER szükséges.
--   3. Szigorú auth.uid(), is_active_safety_expert(), owner_user_id, kötelező
--      p_expected_version és teljes tulajdonosi egyezés ellenőrzése mellett fut,
--      üres search_path-tal és minősített objektumnevekkel.
CREATE OR REPLACE FUNCTION public.reorder_safety_package_rules(
  p_package_id uuid,
  p_rule_ids uuid[],
  p_expected_version integer
)
RETURNS public.safety_studio_packages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_pkg public.safety_studio_packages;
  v_updated_pkg public.safety_studio_packages;
  v_input_count integer;
  v_distinct_count integer;
  v_owned_count integer;
  v_current_count integer;
  v_prev_reorder text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.is_active_safety_expert() THEN
    RAISE EXCEPTION 'Csak aktív munkavédelmi szakértő rendezheti át az oktatási csomagot.'
      USING ERRCODE = '42501';
  END IF;

  IF p_package_id IS NULL THEN
    RAISE EXCEPTION 'Az oktatási csomag azonosítója kötelező.';
  END IF;

  IF p_expected_version IS NULL OR p_expected_version < 1 THEN
    RAISE EXCEPTION 'Az elvárt csomagverzió megadása kötelező.';
  END IF;

  IF p_rule_ids IS NULL THEN
    RAISE EXCEPTION 'A szabályazonosítók listája kötelező.';
  END IF;

  SELECT *
    INTO v_pkg
  FROM public.safety_studio_packages pk
  WHERE pk.id = p_package_id
  FOR UPDATE;

  IF NOT FOUND OR v_pkg.owner_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Az oktatási csomag nem található vagy nincs jogosultság a módosításához.'
      USING ERRCODE = '42501';
  END IF;

  IF v_pkg.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'A csomagot időközben módosították (elvárt verzió: v%, aktuális: v%).',
      p_expected_version, v_pkg.version
      USING ERRCODE = '40001';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.unnest(p_rule_ids) AS u(rid)
    WHERE u.rid IS NULL
  ) THEN
    RAISE EXCEPTION 'A szabályazonosítók listája nem tartalmazhat NULL értéket.';
  END IF;

  SELECT count(*)::integer, count(DISTINCT u.rid)::integer
    INTO v_input_count, v_distinct_count
  FROM pg_catalog.unnest(p_rule_ids) AS u(rid);

  IF v_input_count <> v_distinct_count THEN
    RAISE EXCEPTION 'A szabályazonosítók listája nem tartalmazhat ismétlődő elemet.';
  END IF;

  IF v_distinct_count > 0 THEN
    SELECT count(*)::integer
      INTO v_owned_count
    FROM public.safety_studio_rules ru
    WHERE ru.id = ANY(p_rule_ids)
      AND ru.owner_user_id = v_uid;

    IF v_owned_count <> v_distinct_count THEN
      RAISE EXCEPTION 'Csak saját tulajdonú munkavédelmi szabályok rendezhetők át.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT count(*)::integer
    INTO v_current_count
  FROM public.safety_studio_package_rules pr
  WHERE pr.package_id = p_package_id;

  IF v_current_count <> v_distinct_count THEN
    RAISE EXCEPTION 'A megadott lista nem egyezik a csomag aktuális szabálykészletével (elvárt: %, kapott: %).',
      v_current_count, v_distinct_count;
  END IF;

  IF v_current_count > 0 AND EXISTS (
    SELECT 1
    FROM public.safety_studio_package_rules pr
    WHERE pr.package_id = p_package_id
      AND NOT (pr.rule_id = ANY(p_rule_ids))
  ) THEN
    RAISE EXCEPTION 'A megadott lista nem tartalmazza a csomag minden aktuális szabályát.';
  END IF;

  v_prev_reorder := pg_catalog.current_setting('app.safety_package_reorder', true);

  BEGIN
    INSERT INTO public.safety_studio_reorder_sessions (txid, package_id)
    VALUES (pg_catalog.txid_current(), p_package_id)
    ON CONFLICT (txid) DO UPDATE SET package_id = EXCLUDED.package_id;

    PERFORM pg_catalog.set_config('app.safety_package_reorder', 'on', true);

    IF v_current_count > 0 THEN
      UPDATE public.safety_studio_package_rules AS pr
      SET position = ord.pos::integer
      FROM pg_catalog.unnest(p_rule_ids) WITH ORDINALITY AS ord(rid, pos)
      WHERE pr.package_id = p_package_id
        AND pr.rule_id = ord.rid;
    END IF;

    UPDATE public.safety_studio_packages AS pk
    SET title = pk.title
    WHERE pk.id = p_package_id
    RETURNING * INTO v_updated_pkg;

    DELETE FROM public.safety_studio_reorder_sessions s
    WHERE s.txid = pg_catalog.txid_current();
  EXCEPTION
    WHEN OTHERS THEN
      DELETE FROM public.safety_studio_reorder_sessions s
      WHERE s.txid = pg_catalog.txid_current();
      PERFORM pg_catalog.set_config('app.safety_package_reorder', COALESCE(v_prev_reorder, ''), true);
      RAISE;
  END;

  PERFORM pg_catalog.set_config('app.safety_package_reorder', COALESCE(v_prev_reorder, ''), true);

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES (
    'server-enforced',
    'SAFETY_PACKAGE_REORDER',
    'safety_studio',
    'Oktatási csomag szabálysorrendje frissítve: ' || v_updated_pkg.title ||
      ' (' || v_updated_pkg.id::text || ', v' || v_pkg.version::text || ' -> v' || v_updated_pkg.version::text ||
      ', elemek: ' || v_current_count::text || ')'
  );

  RETURN v_updated_pkg;
END;
$$;

REVOKE ALL ON FUNCTION public.reorder_safety_package_rules(uuid, uuid[], integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reorder_safety_package_rules(uuid, uuid[], integer) TO authenticated;

COMMIT;
