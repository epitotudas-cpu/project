BEGIN;

CREATE OR REPLACE FUNCTION public.increment_article_views(article_id_input uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  new_views integer;
BEGIN
  UPDATE public.articles
  SET views = COALESCE(views, 0) + 1
  WHERE id = article_id_input
    AND status = 'published'
  RETURNING views INTO new_views;

  RETURN COALESCE(new_views, 0);
END;
$function$;

CREATE OR REPLACE FUNCTION public.increment_partner_views(p_partner_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_new_views integer;
BEGIN
  UPDATE public.partners
  SET profile_views = COALESCE(profile_views, 0) + 1
  WHERE id = p_partner_id
    AND COALESCE(status, 'published') = 'published'
  RETURNING profile_views INTO v_new_views;

  RETURN COALESCE(v_new_views, 0);
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.is_admin_role()
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin_role()
  TO authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.is_partner_contact(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_partner_contact(uuid)
  TO authenticated, service_role;

COMMIT;
