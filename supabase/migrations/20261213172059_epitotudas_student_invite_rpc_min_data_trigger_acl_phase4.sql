BEGIN;

-- Public validation is required by RegisterPage. Return only the fields
-- consumed by registration/profile UI; do not expose internal row identifiers
-- or database expiry metadata. Keep legacy active codes valid until expiry.
CREATE OR REPLACE FUNCTION public.get_student_code_info(input_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  inv_code RECORD;
BEGIN
  IF input_code IS NULL OR pg_catalog.btrim(input_code) = '' THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'error', 'Kérjük, adja meg a meghívókódot.'
    );
  END IF;

  SELECT
    sic.code,
    p.name AS school_name,
    pr.full_name AS instructor_name,
    sic.trade_id,
    sc.name AS class_name,
    sc.grade AS class_grade
  INTO inv_code
  FROM public.student_invitation_codes AS sic
  JOIN public.partners AS p
    ON p.id = sic.school_id
  JOIN public.profiles AS pr
    ON pr.id = sic.instructor_id
  LEFT JOIN public.school_classes AS sc
    ON sc.id = sic.class_id
  WHERE pg_catalog.upper(pg_catalog.btrim(sic.code))
      = pg_catalog.upper(pg_catalog.btrim(input_code))
    AND sic.status = 'active'
    AND sic.expires_at > pg_catalog.now();

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'error', 'Érvénytelen, lejárt vagy nem létező osztálytermi kód.'
    );
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.student_invitation_codes AS sic
    WHERE pg_catalog.upper(pg_catalog.btrim(sic.code))
        = pg_catalog.upper(pg_catalog.btrim(input_code))
      AND sic.status = 'active'
      AND sic.expires_at > pg_catalog.now()
      AND sic.max_uses IS NOT NULL
      AND sic.usage_count >= sic.max_uses
  ) THEN
    RETURN pg_catalog.jsonb_build_object(
      'valid', false,
      'error', 'A megadott meghívókód beváltási kerete betelt.'
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'valid', true,
    'code', inv_code.code,
    'school_name', inv_code.school_name,
    'instructor_name', COALESCE(inv_code.instructor_name, 'Oktató'),
    'trade_id', inv_code.trade_id,
    'class_name', inv_code.class_name,
    'class_grade', inv_code.class_grade
  );
END;
$function$;

REVOKE EXECUTE
  ON FUNCTION public.get_student_code_info(text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE
  ON FUNCTION public.get_student_code_info(text)
  TO anon, authenticated, service_role;

REVOKE EXECUTE ON FUNCTION public.check_job_posting_moderation_guard()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_reference_images_limits()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.enforce_reference_publication_security()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_reference_image_changes()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_support_message_insert()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_article_owner_on_admin_action()
  FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prevent_last_partner_owner_removal()
  FROM PUBLIC, anon, authenticated;

COMMIT;
