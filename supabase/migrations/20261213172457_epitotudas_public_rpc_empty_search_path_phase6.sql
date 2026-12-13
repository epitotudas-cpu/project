BEGIN;

ALTER FUNCTION public.evaluate_learning_quiz_attempt(text, jsonb)
  SET search_path = '';
ALTER FUNCTION public.get_published_ad_campaigns()
  SET search_path = '';
ALTER FUNCTION public.get_published_learning_courses()
  SET search_path = '';
ALTER FUNCTION public.get_published_learning_quizzes()
  SET search_path = '';
ALTER FUNCTION public.get_published_materials()
  SET search_path = '';
ALTER FUNCTION public.increment_offer_views(uuid)
  SET search_path = '';

CREATE OR REPLACE FUNCTION public.get_partner_invitation_info(invite_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  inv RECORD;
  p_name TEXT;
  p_cat TEXT;
BEGIN
  SELECT
    pi.code,
    pi.expires_at,
    pi.partner_id,
    pi.organization_name,
    pi.organization_category,
    p.name AS partner_name,
    p.category AS partner_category
  INTO inv
  FROM public.partner_invitations AS pi
  LEFT JOIN public.partners AS p
    ON p.id = pi.partner_id
  WHERE pi.code = invite_code
    AND pi.status = 'active'
    AND pi.used_at IS NULL
    AND pi.expires_at > pg_catalog.now();

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'error', 'Érvénytelen, lejárt vagy már felhasznált meghívókód.'
    );
  END IF;

  p_name := COALESCE(inv.partner_name, inv.organization_name, 'Szervezet');
  p_cat := COALESCE(inv.partner_category, inv.organization_category, 'ceg');

  RETURN pg_catalog.jsonb_build_object(
    'valid', true,
    'code', inv.code,
    'partner_name', p_name,
    'partner_category', p_cat,
    'requires_organization_details', (inv.partner_id IS NULL),
    'expires_at', inv.expires_at
  );
END;
$function$;

COMMIT;
