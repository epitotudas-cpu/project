-- ============================================================================
-- Restrict SECURITY DEFINER RPCs that require an authenticated caller.
-- Applied to production Supabase project on 2026-12-13.
--
-- Remove inherited PUBLIC/anon execution while preserving authenticated
-- application calls and service_role compatibility. No schema or data changes.
-- ============================================================================

BEGIN;

REVOKE EXECUTE ON FUNCTION public.accept_partner_contract(text, text, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_partner_contract(text, text, text, text)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.accept_partner_invitation(text, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_partner_invitation(text, jsonb)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.accept_partner_invitation(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_partner_invitation(text)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.delete_partner_article(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_partner_article(uuid)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.delete_partner_learning_item(text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_partner_learning_item(text, text)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.delete_user_by_admin(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_user_by_admin(uuid)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.get_my_learning_items(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_learning_items(text)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.redeem_student_invitation_code(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.redeem_student_invitation_code(text)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.upsert_partner_article(uuid, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_partner_article(uuid, jsonb)
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.upsert_partner_learning_item(text, jsonb)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_partner_learning_item(text, jsonb)
  TO authenticated, service_role;

COMMIT;
