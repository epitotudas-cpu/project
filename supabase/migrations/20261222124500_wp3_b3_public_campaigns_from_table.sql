-- WP3-B.4: Route public.get_published_ad_campaigns() to public.ad_campaigns
-- Preserves jsonb return type, SECURITY DEFINER, empty search_path, and scoped public fields.

BEGIN;

CREATE OR REPLACE FUNCTION public.get_published_ad_campaigns()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', c.id,
        'sponsor_name', c.sponsor_name,
        'placement_slot', c.placement_slot,
        'title', c.title,
        'target_url', c.target_url,
        'banner_image_url', c.banner_image_url,
        'status', 'active',
        'start_date', c.start_date,
        'end_date', c.end_date
      )
      ORDER BY c.created_at DESC
    ),
    '[]'::jsonb
  )
  FROM public.ad_campaigns AS c
  WHERE COALESCE(c.status, '') = 'active'
    AND (
      nullif(c.status_v2, '') IS NULL
      OR c.status_v2 = 'active'
    )
    AND (c.start_date IS NULL OR c.start_date <= pg_catalog.now())
    AND (c.end_date IS NULL OR c.end_date >= pg_catalog.now());
$$;

ALTER FUNCTION public.get_published_ad_campaigns() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_published_ad_campaigns() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_published_ad_campaigns() TO anon, authenticated, service_role;

COMMIT;
