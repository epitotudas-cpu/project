-- =============================================================================
-- Partner Follows: schema, strict RLS, grants, and privacy-safe count RPC
-- Target project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Notes:
--   - Does NOT modify public.user_follows or its policies.
--   - Relies on existing public.is_partner_contact(uuid) helper
--     (SECURITY DEFINER, GRANT EXECUTE TO anon, authenticated).
--   - Does NOT enable FORCE ROW LEVEL SECURITY so the postgres-owned
--     SECURITY DEFINER counter RPC can aggregate counts without exposing rows.
-- =============================================================================

BEGIN;

-- 1. Table: public.partner_follows (fail-safe: aborts if unexpected table exists)
CREATE TABLE public.partner_follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  partner_id  uuid NOT NULL REFERENCES public.partners(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, partner_id)
);

-- Index for follower count lookups and partner cascade deletes
CREATE INDEX idx_partner_follows_partner_id
  ON public.partner_follows (partner_id);

-- 2. Enable Row Level Security (no FORCE RLS so postgres-owned SECURITY DEFINER RPC works)
ALTER TABLE public.partner_follows ENABLE ROW LEVEL SECURITY;

-- 3. Least-privilege table grants (no PUBLIC, no anon, no UPDATE)
REVOKE ALL ON TABLE public.partner_follows FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.partner_follows TO authenticated;

-- 4. RLS Policies (no public SELECT, no UPDATE; fail-safe without DROP POLICY IF EXISTS)
CREATE POLICY "Users read own partner follows"
  ON public.partner_follows
  FOR SELECT
  TO authenticated
  USING (auth.uid() IS NOT NULL AND auth.uid() = follower_id);

CREATE POLICY "Users insert own partner follows"
  ON public.partner_follows
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND auth.uid() = follower_id
    AND NOT COALESCE(public.is_partner_contact(partner_id), false)
    AND EXISTS (
      SELECT 1
      FROM public.partners p
      WHERE p.id = partner_id
        AND COALESCE(p.status, 'published') = 'published'
    )
  );

CREATE POLICY "Users delete own partner follows"
  ON public.partner_follows
  FOR DELETE
  TO authenticated
  USING (auth.uid() IS NOT NULL AND auth.uid() = follower_id);

-- 5. Privacy-safe aggregated follower count RPC (fail-safe: aborts if already exists)
CREATE FUNCTION public.get_partner_follower_count(p_partner_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_partner_id IS NULL THEN 0
    WHEN EXISTS (
      SELECT 1
      FROM public.partners p
      WHERE p.id = p_partner_id
        AND COALESCE(p.status, 'published') = 'published'
    )
    THEN (
      SELECT pg_catalog.count(*)::integer
      FROM public.partner_follows pf
      WHERE pf.partner_id = p_partner_id
    )
    ELSE 0
  END;
$$;

ALTER FUNCTION public.get_partner_follower_count(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_partner_follower_count(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_partner_follower_count(uuid) TO anon, authenticated;

COMMIT;
