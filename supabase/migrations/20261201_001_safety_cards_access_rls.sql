-- =============================================================================
-- Official Safety Cards: DB-enforced granular editing RLS & public read policy
-- Target project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Notes:
--   - Does NOT modify existing app_configs policies, table schemas, or other keys.
--   - __SYSTEM_CONFIG_SAFETY_CARD_ACCESS__ can ONLY be written by Admins
--     (via existing "Admins insert/update/delete all app_configs" policies).
--   - __SYSTEM_CONFIG_SAFETY_CARDS__ can be read publicly and written ONLY by
--     Admins, explicitly listed Editors, or school admins/instructors of
--     explicitly listed published schools.
--   - Plain school members ('member') and other roles cannot write.
-- =============================================================================

BEGIN;

-- 1. SECURITY DEFINER helper evaluating DB-enforced safety card edit rights
CREATE FUNCTION public.can_edit_safety_cards()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND (
      public.is_admin_role()
      OR EXISTS (
        SELECT 1
        FROM public.app_configs ac
        WHERE ac.key = '__SYSTEM_CONFIG_SAFETY_CARD_ACCESS__'
          AND (
            (
              pg_catalog.jsonb_typeof(ac.value -> 'editor_user_ids') = 'array'
              AND EXISTS (
                SELECT 1
                FROM public.profiles p
                WHERE p.id = auth.uid()
                  AND p.role = 'editor'
              )
              AND COALESCE(
                (ac.value -> 'editor_user_ids') @> pg_catalog.jsonb_build_array((auth.uid())::text),
                false
              )
            )
            OR (
              pg_catalog.jsonb_typeof(ac.value -> 'school_partner_ids') = 'array'
              AND EXISTS (
                SELECT 1
                FROM public.partner_users pu
                JOIN public.partners pt ON pt.id = pu.partner_id
                WHERE pu.user_id = auth.uid()
                  AND pt.category = 'iskola'
                  AND pt.status = 'published'
                  AND pu.member_role IN (
                    'owner',
                    'admin',
                    'school_admin',
                    'partner_admin',
                    'instructor'
                  )
                  AND COALESCE(
                    (ac.value -> 'school_partner_ids') @> pg_catalog.jsonb_build_array((pu.partner_id)::text),
                    false
                  )
              )
            )
          )
      )
    );
$$;

ALTER FUNCTION public.can_edit_safety_cards() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.can_edit_safety_cards() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_edit_safety_cards() TO authenticated;

-- 2. Public read access for __SYSTEM_CONFIG_SAFETY_CARDS__ (required for SafetyPage & CAS .select())
CREATE POLICY "Public read safety cards app_configs"
  ON public.app_configs
  FOR SELECT
  TO anon, authenticated
  USING (key = '__SYSTEM_CONFIG_SAFETY_CARDS__');

-- 3. Scoped INSERT/UPDATE policies strictly for __SYSTEM_CONFIG_SAFETY_CARDS__
--    (DELETE and __SYSTEM_CONFIG_SAFETY_CARD_ACCESS__ writes remain Admin-only)
CREATE POLICY "Authorized editors insert safety cards app_configs"
  ON public.app_configs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    key = '__SYSTEM_CONFIG_SAFETY_CARDS__'
    AND public.can_edit_safety_cards()
  );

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
