-- =============================================================================
-- Safety Cards RLS Hardening (aligns app_configs with 20261126_005 model)
-- Target project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Depends on: supabase/migrations/20261201_001_safety_cards_access_rls.sql
--
-- Fixes confirmed live production RLS & GRANT gaps on public.app_configs:
--   1. Drops legacy broad FOR ALL policies ("Admins and editors manage
--      app_configs", "Admins manage all app_configs", "Editors manage
--      non-security app_configs") and legacy read policies. No FOR ALL Editor
--      policy and no general Editor DELETE policy are created.
--   2. Establishes per-operation Admin policies (SELECT, INSERT, UPDATE,
--      DELETE) covering all keys (including SMTP & SAFETY_CARD_ACCESS).
--   3. Restricts Editor SELECT ("Editors read non-smtp app_configs") to exclude
--      both '__SYSTEM_CONFIG_SMTP_SETTINGS__' and
--      '__SYSTEM_CONFIG_SAFETY_CARD_ACCESS__'.
--   4. Restricts Editor INSERT and UPDATE strictly to the exact 11 verified
--      content keys from 20261126_005 (neither safety card key is included).
--   5. Idempotently ensures the scoped safety-cards policies from 001
--      (public SELECT; INSERT/UPDATE via can_edit_safety_cards(); Admin-only
--      DELETE).
--   6. Hardens table-level GRANTs: anon gets SELECT only; authenticated gets
--      SELECT, INSERT, UPDATE, DELETE (no TRUNCATE/REFERENCES/TRIGGER);
--      postgres and service_role remain untouched.
-- =============================================================================

BEGIN;

-- 1. Harden table-level and function-level privileges (no anon writes or function execute; no TRUNCATE/REFERENCES/TRIGGER)
REVOKE ALL ON TABLE public.app_configs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.app_configs TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_configs TO authenticated;
REVOKE ALL ON FUNCTION public.can_edit_safety_cards() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_edit_safety_cards() TO authenticated;

-- 2. Drop legacy broad/split policies cleanly
DROP POLICY IF EXISTS "Admins and editors manage app_configs" ON public.app_configs;
DROP POLICY IF EXISTS "Admins manage all app_configs" ON public.app_configs;
DROP POLICY IF EXISTS "Editors manage non-security app_configs" ON public.app_configs;
DROP POLICY IF EXISTS "Admins and editors read all app_configs" ON public.app_configs;
DROP POLICY IF EXISTS "Admins read smtp app_configs" ON public.app_configs;

-- 3. Admin: full per-operation access (including SMTP and __SYSTEM_CONFIG_SAFETY_CARD_ACCESS__)
DROP POLICY IF EXISTS "Admins read all app_configs" ON public.app_configs;
CREATE POLICY "Admins read all app_configs"
  ON public.app_configs
  FOR SELECT
  TO authenticated
  USING (public.is_admin_role());

DROP POLICY IF EXISTS "Admins insert all app_configs" ON public.app_configs;
CREATE POLICY "Admins insert all app_configs"
  ON public.app_configs
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS "Admins update all app_configs" ON public.app_configs;
CREATE POLICY "Admins update all app_configs"
  ON public.app_configs
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_role())
  WITH CHECK (public.is_admin_role());

DROP POLICY IF EXISTS "Admins delete all app_configs" ON public.app_configs;
CREATE POLICY "Admins delete all app_configs"
  ON public.app_configs
  FOR DELETE
  TO authenticated
  USING (public.is_admin_role());

-- 4. Editor: SELECT non-SMTP and non-SAFETY_CARD_ACCESS keys
DROP POLICY IF EXISTS "Editors read non-smtp app_configs" ON public.app_configs;
CREATE POLICY "Editors read non-smtp app_configs"
  ON public.app_configs
  FOR SELECT
  TO authenticated
  USING (
    public.is_editor_role()
    AND key NOT IN (
      '__SYSTEM_CONFIG_SMTP_SETTINGS__',
      '__SYSTEM_CONFIG_SAFETY_CARD_ACCESS__'
    )
  );

-- 5. Editor: INSERT/UPDATE ONLY the exact 11 verified content keys from 20261126_005
--    (no DELETE policy for Editors; neither safety-card key is included)
DROP POLICY IF EXISTS "Editors insert content app_configs" ON public.app_configs;
CREATE POLICY "Editors insert content app_configs"
  ON public.app_configs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_editor_role()
    AND key IN (
      '__SYSTEM_CONFIG_ARTICLE_ORDER__',
      '__SYSTEM_CONFIG_ARTICLE_SETTINGS__',
      '__SYSTEM_CONFIG_ARTICLE_REDIRECTS__',
      '__SYSTEM_CONFIG_GLOSSARY_CATEGORY_SETTINGS__',
      '__SYSTEM_CONFIG_KNOWLEDGE_HUB_ITEMS__',
      '__SYSTEM_CONFIG_LEARNING_COURSES__',
      '__SYSTEM_CONFIG_LEARNING_QUIZZES__',
      '__SYSTEM_CONFIG_MATERIALS_ITEMS__',
      '__SYSTEM_CONFIG_MATERIAL_CATEGORIES__',
      '__SYSTEM_CONFIG_BOOKS__',
      '__SYSTEM_CONFIG_BOOK_CATEGORIES__'
    )
  );

DROP POLICY IF EXISTS "Editors update content app_configs" ON public.app_configs;
CREATE POLICY "Editors update content app_configs"
  ON public.app_configs
  FOR UPDATE
  TO authenticated
  USING (
    public.is_editor_role()
    AND key IN (
      '__SYSTEM_CONFIG_ARTICLE_ORDER__',
      '__SYSTEM_CONFIG_ARTICLE_SETTINGS__',
      '__SYSTEM_CONFIG_ARTICLE_REDIRECTS__',
      '__SYSTEM_CONFIG_GLOSSARY_CATEGORY_SETTINGS__',
      '__SYSTEM_CONFIG_KNOWLEDGE_HUB_ITEMS__',
      '__SYSTEM_CONFIG_LEARNING_COURSES__',
      '__SYSTEM_CONFIG_LEARNING_QUIZZES__',
      '__SYSTEM_CONFIG_MATERIALS_ITEMS__',
      '__SYSTEM_CONFIG_MATERIAL_CATEGORIES__',
      '__SYSTEM_CONFIG_BOOKS__',
      '__SYSTEM_CONFIG_BOOK_CATEGORIES__'
    )
  )
  WITH CHECK (
    public.is_editor_role()
    AND key IN (
      '__SYSTEM_CONFIG_ARTICLE_ORDER__',
      '__SYSTEM_CONFIG_ARTICLE_SETTINGS__',
      '__SYSTEM_CONFIG_ARTICLE_REDIRECTS__',
      '__SYSTEM_CONFIG_GLOSSARY_CATEGORY_SETTINGS__',
      '__SYSTEM_CONFIG_KNOWLEDGE_HUB_ITEMS__',
      '__SYSTEM_CONFIG_LEARNING_COURSES__',
      '__SYSTEM_CONFIG_LEARNING_QUIZZES__',
      '__SYSTEM_CONFIG_MATERIALS_ITEMS__',
      '__SYSTEM_CONFIG_MATERIAL_CATEGORIES__',
      '__SYSTEM_CONFIG_BOOKS__',
      '__SYSTEM_CONFIG_BOOK_CATEGORIES__'
    )
  );

-- 6. Scoped safety-cards policies (public SELECT; INSERT/UPDATE via can_edit_safety_cards())
DROP POLICY IF EXISTS "Public read safety cards app_configs" ON public.app_configs;
CREATE POLICY "Public read safety cards app_configs"
  ON public.app_configs
  FOR SELECT
  TO anon, authenticated
  USING (key = '__SYSTEM_CONFIG_SAFETY_CARDS__');

DROP POLICY IF EXISTS "Authorized editors insert safety cards app_configs" ON public.app_configs;
CREATE POLICY "Authorized editors insert safety cards app_configs"
  ON public.app_configs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    key = '__SYSTEM_CONFIG_SAFETY_CARDS__'
    AND public.can_edit_safety_cards()
  );

DROP POLICY IF EXISTS "Authorized editors update safety cards app_configs" ON public.app_configs;
CREATE POLICY "Authorized editors update safety cards app_configs"
  ON public.app_configs
  FOR UPDATE
  TO authenticated
  USING (
    key = '__SYSTEM_CONFIG_SAFETY_CARDS__'
    AND public.can_edit_safety_cards()
  )
  WITH CHECK (
    key = '__SYSTEM_CONFIG_SAFETY_CARDS__'
    AND public.can_edit_safety_cards()
  );

COMMIT;
