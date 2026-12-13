-- Phase 11: Strengthen partner invitation code entropy for newly generated codes.
-- Existing ET-INV-XXXXXX codes remain valid; lookup/redemption format is unchanged.
CREATE OR REPLACE FUNCTION public.create_partner_invitation(p_partner_id uuid DEFAULT NULL::uuid, p_email text DEFAULT NULL::text, p_organization_name text DEFAULT NULL::text, p_organization_category text DEFAULT NULL::text, p_expires_in_days integer DEFAULT 14)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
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
  v_random_bytes BYTEA;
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

  v_random_bytes := extensions.gen_random_bytes(10);
  FOR i IN 0..9 LOOP
    v_rand_str := v_rand_str
      || pg_catalog.substr(
        v_chars,
        (pg_catalog.get_byte(v_random_bytes, i) % pg_catalog.length(v_chars)) + 1,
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
