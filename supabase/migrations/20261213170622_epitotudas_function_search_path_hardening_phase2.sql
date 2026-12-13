-- ============================================================================
-- Security hardening: pin search_path on remaining mutable functions.
-- Applied to production Supabase project on 2026-12-13.
--
-- No table/column/schema changes. No function logic or execute grants are
-- intentionally changed. increment_article_views remains callable by anon
-- and authenticated so the public article view counter keeps working.
-- ============================================================================

BEGIN;

-- SECURITY DEFINER: use an empty search_path and schema-qualify the relation.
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
  RETURNING views INTO new_views;

  RETURN COALESCE(new_views, 0);
END;
$function$;

-- Trigger helper: body reads/writes only NEW fields, no relation references.
ALTER FUNCTION public.sync_partner_users_role()
  SET search_path = '';

COMMIT;
