-- Partner team member directory: expose only names and email addresses
-- for members of the partner organization administered by the caller.

BEGIN;

CREATE OR REPLACE FUNCTION public.list_partner_team_members(
  p_partner_id uuid
)
RETURNS TABLE (
  partner_id uuid,
  user_id uuid,
  member_role text,
  created_at timestamptz,
  full_name text,
  email text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
     OR p_partner_id IS NULL
     OR NOT public.is_partner_admin(p_partner_id) THEN
    RAISE EXCEPTION 'A csapattagok adatainak megtekintéséhez partner-adminisztrátori jogosultság szükséges.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    pu.partner_id,
    pu.user_id,
    pu.member_role::text,
    pu.created_at,
    NULLIF(pg_catalog.btrim(pr.full_name), ''),
    pr.email
  FROM public.partner_users AS pu
  JOIN public.profiles AS pr ON pr.id = pu.user_id
  WHERE pu.partner_id = p_partner_id
  ORDER BY pu.created_at ASC, pu.user_id ASC;
END;
$$;

ALTER FUNCTION public.list_partner_team_members(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.list_partner_team_members(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_partner_team_members(uuid) TO authenticated;

COMMIT;
