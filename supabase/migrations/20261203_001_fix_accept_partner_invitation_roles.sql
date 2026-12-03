-- Fix accept_partner_invitation() platform role mapping and profile role preservation
--
-- Changes:
-- 1. Map partner membership to platform role:
--    - school ('iskola') + owner -> 'school'
--    - school ('iskola') + instructor -> 'teacher'
--    - company + owner -> 'partner'
--    - company + member -> 'contact'
-- 2. Include 'user' alongside NULL, 'student', 'pro' when upgrading profiles.role.
-- 3. Upgrade 'contact' to 'partner', 'school', or 'teacher' when accepting a higher-capability
--    partner/school invitation, while keeping 'contact' unchanged for 'member' invitations.
-- 4. Preserve existing elevated platform roles ('partner', 'school', 'teacher', 'editor',
--    'moderator', 'admin') unchanged to support multi-organization / multi-platform memberships.

BEGIN;

CREATE OR REPLACE FUNCTION public.accept_partner_invitation(invite_code TEXT, org_payload JSONB DEFAULT NULL)
RETURNS jsonb AS $$
DECLARE
  current_user_id UUID;
  current_user_email TEXT;
  inv RECORD;
  target_partner_id UUID;
  target_partner_cat TEXT;
  existing_count INT;
  assigned_role TEXT;
  target_profile_role TEXT;
  new_partner_name TEXT;
  new_partner_slug TEXT;
  new_partner_cat TEXT;
BEGIN
  current_user_id := auth.uid();
  IF current_user_id IS NULL THEN
    RAISE EXCEPTION 'Hozzáférés megtagadva: Nincs bejelentkezett munkamenet.';
  END IF;

  SELECT email INTO current_user_email FROM profiles WHERE id = current_user_id;
  IF current_user_email IS NULL THEN
    RAISE EXCEPTION 'Felhasználói profil nem található.';
  END IF;

  SELECT pi.* INTO inv FROM partner_invitations pi
  WHERE pi.code = invite_code
    AND pi.status = 'active'
    AND pi.used_at IS NULL
    AND pi.expires_at > now()
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'A megadott meghívókód érvénytelen, lejárt vagy már felhasználták.';
  END IF;

  IF LOWER(TRIM(inv.email)) <> LOWER(TRIM(current_user_email)) THEN
    RAISE EXCEPTION 'A meghívó a(z) % e-mail címre szól. Kérjük, azzal a fiókkal jelentkezzen be!', inv.email;
  END IF;

  target_partner_id := inv.partner_id;

  IF target_partner_id IS NULL THEN
    new_partner_name := COALESCE(org_payload->>'name', inv.organization_name, 'Új Szervezet');
    new_partner_cat := COALESCE(org_payload->>'category', inv.organization_category, 'ceg');
    new_partner_slug := LOWER(REGEXP_REPLACE(new_partner_name, '[^a-zA-Z0-9]+', '-', 'g')) || '-' || SUBSTRING(gen_random_uuid()::text, 1, 6);

    INSERT INTO partners (name, slug, category, description, website_url, is_verified)
    VALUES (
      new_partner_name,
      new_partner_slug,
      new_partner_cat,
      org_payload->>'description',
      org_payload->>'website_url',
      true
    )
    RETURNING id INTO target_partner_id;
  END IF;

  PERFORM 1 FROM partners WHERE id = target_partner_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM partner_users WHERE partner_id = target_partner_id AND user_id = current_user_id) THEN
    UPDATE partner_invitations
    SET status = 'used', used_at = now(), used_by_user_id = current_user_id, partner_id = target_partner_id
    WHERE id = inv.id;

    RETURN jsonb_build_object('success', true, 'partner_id', target_partner_id, 'message', 'Már tagja ennek a szervezetnek.');
  END IF;

  SELECT COUNT(*) INTO existing_count FROM partner_users WHERE partner_id = target_partner_id;
  SELECT category INTO target_partner_cat FROM partners WHERE id = target_partner_id;

  IF existing_count = 0 THEN
    assigned_role := 'owner';
  ELSE
    IF COALESCE(target_partner_cat, inv.organization_category) = 'iskola' THEN
      assigned_role := 'instructor';
    ELSE
      assigned_role := 'member';
    END IF;
  END IF;

  UPDATE partner_invitations
  SET status = 'used',
      used_at = now(),
      used_by_user_id = current_user_id,
      partner_id = target_partner_id
  WHERE id = inv.id;

  INSERT INTO partner_users (partner_id, user_id, member_role, created_at)
  VALUES (target_partner_id, current_user_id, assigned_role, now())
  ON CONFLICT (partner_id, user_id) DO NOTHING;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', true, 'partner_id', target_partner_id, 'message', 'Már tagja ennek a szervezetnek.');
  END IF;

  IF assigned_role = 'instructor' THEN
    target_profile_role := 'teacher';
  ELSIF assigned_role = 'owner' AND COALESCE(target_partner_cat, inv.organization_category) = 'iskola' THEN
    target_profile_role := 'school';
  ELSIF assigned_role = 'owner' THEN
    target_profile_role := 'partner';
  ELSE
    target_profile_role := 'contact';
  END IF;

  UPDATE public.profiles
  SET role = target_profile_role,
      updated_at = now()
  WHERE id = current_user_id
    AND (
      role IS NULL
      OR role IN ('user', 'student', 'pro')
      OR (role = 'contact' AND target_profile_role IN ('partner', 'school', 'teacher'))
    );

  RETURN jsonb_build_object(
    'success', true,
    'partner_id', target_partner_id,
    'assigned_role', assigned_role,
    'message', 'Sikeres csatlakozás a szervezetükhöz!'
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

COMMIT;
