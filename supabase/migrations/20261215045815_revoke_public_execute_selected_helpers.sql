-- Remove redundant EXECUTE inherited through PUBLIC on selected
-- SECURITY DEFINER functions.
-- Explicit grants for anon, authenticated and service_role are intentionally
-- preserved so existing public registration, view-count and RLS flows remain
-- available.

BEGIN;

REVOKE EXECUTE
  ON FUNCTION public.get_partner_invitation_info(text)
  FROM PUBLIC;

REVOKE EXECUTE
  ON FUNCTION public.increment_article_views(uuid)
  FROM PUBLIC;

REVOKE EXECUTE
  ON FUNCTION public.is_partner_admin(uuid)
  FROM PUBLIC;

COMMIT;
