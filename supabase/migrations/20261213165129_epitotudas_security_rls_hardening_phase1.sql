-- ============================================================================
-- Production security hardening: RLS and table/function privileges
-- Migration version: 20261213165129
--
-- This file records the migration already applied to the Epitotudas production
-- Supabase project. The statements below reproduce the verified production
-- policy/grant/function state. No tables, columns, or data rows are changed.
--
-- Note: partner_applications keeps its existing table grants; anonymous access
-- is constrained by its INSERT-only RLS policy (there is no public SELECT
-- policy). The frontend INSERT...SELECT return path is tracked separately.
-- ============================================================================

BEGIN;

-- --------------------------------------------------------------------------
-- 1. Rebuild policies on the affected tables so no legacy permissive policy
--    can remain alongside the hardened rules.
-- --------------------------------------------------------------------------
DO $$
DECLARE
  target_table text;
  existing_policy record;
BEGIN
  FOREACH target_table IN ARRAY ARRAY[
    'partner_invitations',
    'ad_campaigns',
    'ad_creatives',
    'ad_notifications',
    'ad_payments',
    'ad_placements',
    'advertisers',
    'ad_packages',
    'user_favorites',
    'user_follows',
    'user_certificates',
    'comments',
    'partner_applications'
  ]
  LOOP
    FOR existing_policy IN
      SELECT policyname
      FROM pg_policies
      WHERE schemaname = 'public'
        AND tablename = target_table
    LOOP
      EXECUTE format(
        'DROP POLICY IF EXISTS %I ON public.%I',
        existing_policy.policyname,
        target_table
      );
    END LOOP;
  END LOOP;
END
$$;

-- --------------------------------------------------------------------------
-- 2. Partner invitations: partner/admin-scoped access only.
-- --------------------------------------------------------------------------
ALTER TABLE public.partner_invitations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.partner_invitations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.partner_invitations TO authenticated;

CREATE POLICY "Partner contacts read invitations"
ON public.partner_invitations
FOR SELECT
TO authenticated
USING (
  public.is_editor_role()
  OR (
    partner_id IS NOT NULL
    AND public.is_partner_contact(partner_id)
  )
  OR (
    status = 'active'
    AND expires_at > now()
    AND lower(trim(email)) = lower(trim(COALESCE(auth.jwt()->>'email', '')))
  )
);

CREATE POLICY "Partner contacts insert invitations"
ON public.partner_invitations
FOR INSERT
TO authenticated
WITH CHECK (
  public.is_editor_role()
  OR (
    partner_id IS NOT NULL
    AND public.is_partner_admin(partner_id)
  )
);

CREATE POLICY "Partner contacts update invitations"
ON public.partner_invitations
FOR UPDATE
TO authenticated
USING (
  public.is_editor_role()
  OR (
    partner_id IS NOT NULL
    AND public.is_partner_admin(partner_id)
  )
)
WITH CHECK (
  public.is_editor_role()
  OR (
    partner_id IS NOT NULL
    AND public.is_partner_admin(partner_id)
  )
);

CREATE POLICY "Partner contacts delete invitations"
ON public.partner_invitations
FOR DELETE
TO authenticated
USING (
  public.is_editor_role()
  OR (
    partner_id IS NOT NULL
    AND public.is_partner_admin(partner_id)
  )
);

CREATE OR REPLACE FUNCTION public.create_partner_invitation(
  p_partner_id uuid DEFAULT NULL::uuid,
  p_email text DEFAULT NULL::text,
  p_organization_name text DEFAULT NULL::text,
  p_organization_category text DEFAULT NULL::text,
  p_expires_in_days integer DEFAULT 14
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_current_user_id UUID;
  v_clean_email TEXT;
  v_code TEXT;
  v_expires_at TIMESTAMPTZ;
  v_new_inv RECORD;
  v_rand_str TEXT := '';
  v_chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i INT;
BEGIN
  v_current_user_id := auth.uid();

  IF v_current_user_id IS NULL THEN
    RAISE EXCEPTION 'Hozzáférés megtagadva: Nincs bejelentkezett munkamenet.';
  END IF;

  IF NOT (
    public.is_editor_role()
    OR (
      p_partner_id IS NOT NULL
      AND public.is_partner_admin(p_partner_id)
    )
  ) THEN
    RAISE EXCEPTION 'Hozzáférés megtagadva: Nincs jogosultsága meghívó létrehozásához.';
  END IF;

  v_clean_email := pg_catalog.lower(pg_catalog.btrim(p_email));
  IF v_clean_email IS NULL
     OR v_clean_email = ''
     OR pg_catalog.char_length(v_clean_email) > 254
     OR v_clean_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN
    RAISE EXCEPTION 'Kérjük, adjon meg érvényes e-mail címet.';
  END IF;

  FOR i IN 1..6 LOOP
    v_rand_str := v_rand_str
      || pg_catalog.substr(
        v_chars,
        pg_catalog.floor(pg_catalog.random() * pg_catalog.length(v_chars) + 1)::int,
        1
      );
  END LOOP;

  v_code := 'ET-INV-' || v_rand_str;
  v_expires_at := pg_catalog.now()
    + (GREATEST(1, LEAST(COALESCE(p_expires_in_days, 14), 90)) || ' days')::INTERVAL;

  INSERT INTO public.partner_invitations (
    partner_id,
    organization_name,
    organization_category,
    email,
    code,
    created_by,
    expires_at,
    status
  ) VALUES (
    p_partner_id,
    p_organization_name,
    p_organization_category,
    v_clean_email,
    v_code,
    v_current_user_id,
    v_expires_at,
    'active'
  )
  RETURNING * INTO v_new_inv;

  RETURN pg_catalog.to_jsonb(v_new_inv);
END;
$function$;

REVOKE EXECUTE
  ON FUNCTION public.create_partner_invitation(uuid, text, text, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE
  ON FUNCTION public.create_partner_invitation(uuid, text, text, text, integer)
  TO authenticated;

-- --------------------------------------------------------------------------
-- 3. Legacy advertising tables: editor-only CRUD.
-- --------------------------------------------------------------------------
ALTER TABLE public.ad_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_creatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ad_placements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.advertisers ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.ad_campaigns,
  public.ad_creatives,
  public.ad_notifications,
  public.ad_payments,
  public.ad_placements,
  public.advertisers
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE
  public.ad_campaigns,
  public.ad_creatives,
  public.ad_notifications,
  public.ad_payments,
  public.ad_placements,
  public.advertisers
TO authenticated;

CREATE POLICY "Editors manage ad_campaigns"
ON public.ad_campaigns
FOR ALL TO authenticated
USING (public.is_editor_role())
WITH CHECK (public.is_editor_role());

CREATE POLICY "Editors manage ad_creatives"
ON public.ad_creatives
FOR ALL TO authenticated
USING (public.is_editor_role())
WITH CHECK (public.is_editor_role());

CREATE POLICY "Editors manage ad_notifications"
ON public.ad_notifications
FOR ALL TO authenticated
USING (public.is_editor_role())
WITH CHECK (public.is_editor_role());

CREATE POLICY "Editors manage ad_payments"
ON public.ad_payments
FOR ALL TO authenticated
USING (public.is_editor_role())
WITH CHECK (public.is_editor_role());

CREATE POLICY "Editors manage ad_placements"
ON public.ad_placements
FOR ALL TO authenticated
USING (public.is_editor_role())
WITH CHECK (public.is_editor_role());

CREATE POLICY "Editors manage advertisers"
ON public.advertisers
FOR ALL TO authenticated
USING (public.is_editor_role())
WITH CHECK (public.is_editor_role());

-- The public campaign read RPC remains available and is not changed here.

-- --------------------------------------------------------------------------
-- 4. Advertisement packages: public read of active/public packages; admins
--    manage all rows.
-- --------------------------------------------------------------------------
ALTER TABLE public.ad_packages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.ad_packages FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.ad_packages TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.ad_packages TO authenticated;

CREATE POLICY "Public read active ad_packages"
ON public.ad_packages
FOR SELECT
TO anon, authenticated
USING (
  visibility = 'public'
  AND status = 'active'
);

CREATE POLICY "Admins manage ad_packages"
ON public.ad_packages
FOR ALL
TO authenticated
USING (public.is_admin_role())
WITH CHECK (public.is_admin_role());

-- --------------------------------------------------------------------------
-- 5. Personal data tables: each authenticated user can access own rows only.
-- --------------------------------------------------------------------------
ALTER TABLE public.user_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_certificates ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.user_favorites,
  public.user_follows,
  public.user_certificates
FROM PUBLIC, anon, authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE public.user_favorites, public.user_follows
  TO authenticated;
GRANT SELECT
  ON TABLE public.user_certificates
  TO authenticated;

CREATE POLICY "Users read own favorites"
ON public.user_favorites
FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users insert own favorites"
ON public.user_favorites
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users update own favorites"
ON public.user_favorites
FOR UPDATE TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users delete own favorites"
ON public.user_favorites
FOR DELETE TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Users read own follows"
ON public.user_follows
FOR SELECT TO authenticated
USING (auth.uid() = follower_id);

CREATE POLICY "Users insert own follows"
ON public.user_follows
FOR INSERT TO authenticated
WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "Users update own follows"
ON public.user_follows
FOR UPDATE TO authenticated
USING (auth.uid() = follower_id)
WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "Users delete own follows"
ON public.user_follows
FOR DELETE TO authenticated
USING (auth.uid() = follower_id);

CREATE POLICY "Users read own certificates"
ON public.user_certificates
FOR SELECT TO authenticated
USING (auth.uid() = user_id);

CREATE POLICY "Admins read all certificates"
ON public.user_certificates
FOR SELECT TO authenticated
USING (public.is_admin_role());

-- --------------------------------------------------------------------------
-- 6. Comments: public read and validated guest/authenticated insert; only
--    owners or editors can update/delete.
-- --------------------------------------------------------------------------
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.comments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.comments TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.comments TO authenticated;

CREATE POLICY "Public read comments"
ON public.comments
FOR SELECT
TO anon, authenticated
USING (true);

CREATE POLICY "Public insert comments"
ON public.comments
FOR INSERT
TO anon, authenticated
WITH CHECK (
  char_length(btrim(user_name)) BETWEEN 1 AND 100
  AND content_type IN ('article', 'glossary', 'tool', 'course')
  AND char_length(btrim(content_id)) BETWEEN 1 AND 200
  AND char_length(btrim(comment_text)) BETWEEN 1 AND 5000
  AND (rating IS NULL OR rating BETWEEN 1 AND 5)
  AND (
    (auth.uid() IS NULL AND user_id IS NULL)
    OR (auth.uid() IS NOT NULL AND user_id = auth.uid())
  )
);

CREATE POLICY "Users update own comments"
ON public.comments
FOR UPDATE
TO authenticated
USING (
  auth.uid() = user_id
  OR public.is_editor_role()
)
WITH CHECK (
  (auth.uid() = user_id OR public.is_editor_role())
  AND char_length(btrim(user_name)) BETWEEN 1 AND 100
  AND content_type IN ('article', 'glossary', 'tool', 'course')
  AND char_length(btrim(content_id)) BETWEEN 1 AND 200
  AND char_length(btrim(comment_text)) BETWEEN 1 AND 5000
  AND (rating IS NULL OR rating BETWEEN 1 AND 5)
);

CREATE POLICY "Users delete own comments"
ON public.comments
FOR DELETE
TO authenticated
USING (
  auth.uid() = user_id
  OR public.is_editor_role()
);

-- --------------------------------------------------------------------------
-- 7. Partner applications: validated public INSERT; admin/editor management.
--    Existing table grants are intentionally retained. RLS denies anonymous
--    SELECT/UPDATE/DELETE because no such public policies exist.
-- --------------------------------------------------------------------------
ALTER TABLE public.partner_applications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Public insert partner_applications"
ON public.partner_applications
FOR INSERT
TO anon, authenticated
WITH CHECK (
  status = 'pending'
  AND char_length(btrim(company_name)) BETWEEN 2 AND 200
  AND char_length(btrim(contact_name)) BETWEEN 2 AND 150
  AND char_length(btrim(email)) BETWEEN 6 AND 254
  AND email = lower(btrim(email))
  AND email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$'
  AND (phone IS NULL OR char_length(btrim(phone)) <= 40)
  AND (
    website_url IS NULL
    OR btrim(website_url) = ''
    OR (
      char_length(btrim(website_url)) <= 500
      AND website_url ~* '^https?://'
    )
  )
  AND (description IS NULL OR char_length(description) <= 2000)
  AND category IN ('gyarto', 'kereskedo', 'ceg', 'iskola', 'oktato', 'tamogato')
);

CREATE POLICY "Admin manage partner_applications"
ON public.partner_applications
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE profiles.id = auth.uid()
      AND profiles.role IN ('admin', 'editor')
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE profiles.id = auth.uid()
      AND profiles.role IN ('admin', 'editor')
  )
);

COMMIT;
