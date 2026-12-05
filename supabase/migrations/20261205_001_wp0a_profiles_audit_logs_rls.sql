-- =============================================================================
-- WP-0A: Security Hardening Migration
-- Target Supabase project: olmavxcmkvvcebgqxohe (EpitoTudas)
--
-- Scope:
--   1. Restrict profiles SELECT to self/admin and UPDATE to self/admin.
--   2. Remove direct client-side profiles INSERT/DELETE.
--   3. Prevent self-modification of role, role_id and email.
--   4. Remove signup role escalation from raw_user_meta_data.
--   5. Restrict audit_logs to admin SELECT and server-side writes.
--
-- IMPORTANT:
--   - This file is a local draft; it has NOT been executed.
--   - The protected-field trigger permits SECURITY DEFINER calls owned by
--     postgres/supabase_admin. Every exposed SECURITY DEFINER function capable
--     of updating public.profiles must therefore be reviewed before production.
--   - Existing audit records are not updated or deleted.
-- =============================================================================

BEGIN;

-- =============================================================================
-- 1. PROFILES: Grants and a deliberately narrow RLS policy set
-- =============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;

-- Remove all pre-existing policies so no older permissive policy can OR-open
-- access beside the new self/admin rules.
DO $$
DECLARE
  policy_record record;
BEGIN
  FOR policy_record IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'profiles'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.profiles', policy_record.policyname);
  END LOOP;
END;
$$;

CREATE POLICY "Users read own profile"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (auth.uid() = id);

CREATE POLICY "Admin read all profiles"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (public.is_admin_role());

CREATE POLICY "Users update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE POLICY "Admins update all profiles"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (public.is_admin_role())
  WITH CHECK (public.is_admin_role());

-- There is no client-side profiles INSERT in the current src/ codebase.
-- New profiles are created by public.handle_new_user() from the auth trigger.
-- No DELETE policy is created; administrative deletion remains RPC-based.

-- =============================================================================
-- 2. PROFILES: Protect privileged / identity fields
-- =============================================================================
-- JSON conversion avoids a static reference to role_id, which may be absent in
-- some schema states. Normal authenticated users can still update ordinary
-- profile fields, but not role, role_id or email.
--
-- Existing validated SECURITY DEFINER RPCs (including partner invitation
-- acceptance) need to update the platform role. In a SECURITY DEFINER call,
-- current_user becomes the function owner while the JWT role remains
-- 'authenticated'. This trigger permits such calls only when the effective
-- owner is postgres/supabase_admin. Consequently, every exposed SECURITY
-- DEFINER function capable of updating profiles must be reviewed separately.

CREATE OR REPLACE FUNCTION public.protect_profiles_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_jwt_role text;
  v_user_id uuid;
  v_role_change boolean;
  v_role_id_change boolean;
  v_email_change boolean;
BEGIN
  v_jwt_role := COALESCE(
    NULLIF(auth.jwt()->>'role', ''),
    NULLIF(auth.role(), '')
  );
  v_user_id := auth.uid();

  v_role_change := (to_jsonb(NEW)->'role' IS DISTINCT FROM to_jsonb(OLD)->'role');
  v_role_id_change := (to_jsonb(NEW)->'role_id' IS DISTINCT FROM to_jsonb(OLD)->'role_id');
  v_email_change := (to_jsonb(NEW)->'email' IS DISTINCT FROM to_jsonb(OLD)->'email');

  IF NOT (v_role_change OR v_role_id_change OR v_email_change) THEN
    RETURN NEW;
  END IF;

  -- Explicit machine credential path.
  IF v_jwt_role = 'service_role' THEN
    RETURN NEW;
  END IF;

  -- A signed-in platform administrator may manage protected fields.
  IF v_user_id IS NOT NULL AND public.is_admin_role() THEN
    RETURN NEW;
  END IF;

  -- Permit only trusted database-owner SECURITY DEFINER execution contexts.
  -- The calling RPC must independently authenticate and authorize its action.
  IF v_user_id IS NOT NULL
     AND v_jwt_role = 'authenticated'
     AND current_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  -- Scoped Auth-to-profile email synchronization from public.handle_user_update()
  -- (never permits role or role_id changes, and never grants broad
  -- supabase_auth_admin bypass).
  IF v_email_change
     AND NOT v_role_change
     AND NOT v_role_id_change
     AND v_jwt_role IS NULL
     AND v_user_id IS NULL
     AND current_user IN ('postgres', 'supabase_admin')
     AND pg_catalog.current_setting('app.auth_user_sync', true) = 'on' THEN
    RETURN NEW;
  END IF;

  -- Trusted direct maintenance sessions without a user JWT.
  IF v_jwt_role IS NULL
     AND v_user_id IS NULL
     AND session_user IN ('postgres', 'supabase_admin') THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION
    'A role, role_id vagy email mező módosítása nem engedélyezett.'
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.protect_profiles_sensitive_fields()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_protect_profiles_sensitive_fields
  ON public.profiles;

CREATE TRIGGER trg_protect_profiles_sensitive_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profiles_sensitive_fields();

-- =============================================================================
-- 2B. HANDLE_USER_UPDATE: Scoped Auth email/status sync compatibility
-- =============================================================================

CREATE OR REPLACE FUNCTION public.handle_user_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_prev_sync text;
BEGIN
  v_prev_sync := pg_catalog.current_setting('app.auth_user_sync', true);

  BEGIN
    PERFORM pg_catalog.set_config('app.auth_user_sync', 'on', true);

    UPDATE public.profiles
    SET
      email_confirmed_at = NEW.email_confirmed_at,
      last_sign_in_at = NEW.last_sign_in_at,
      email = NEW.email
    WHERE id = NEW.id;
  EXCEPTION
    WHEN OTHERS THEN
      PERFORM pg_catalog.set_config('app.auth_user_sync', COALESCE(v_prev_sync, ''), true);
      RAISE;
  END;

  PERFORM pg_catalog.set_config('app.auth_user_sync', COALESCE(v_prev_sync, ''), true);
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_user_update()
  FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 3. HANDLE_NEW_USER: Ignore client-controlled role metadata
-- =============================================================================

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  assigned_role text := 'user';
BEGIN
  -- Never trust client-supplied raw_user_meta_data.role or user_type for
  -- platform permissions. Elevated roles are granted only through validated
  -- server-side invitation RPCs or authenticated admin operations.
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
    assigned_role
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_new_user()
  FROM PUBLIC, anon, authenticated;

-- =============================================================================
-- 4. AUDIT_LOGS: Preserve history, add nullable actor_id
-- =============================================================================

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS actor_id uuid;

ALTER TABLE public.audit_logs
  ALTER COLUMN actor_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.audit_logs'::regclass
      AND conname = 'audit_logs_actor_id_fkey'
  ) THEN
    ALTER TABLE public.audit_logs
      ADD CONSTRAINT audit_logs_actor_id_fkey
      FOREIGN KEY (actor_id)
      REFERENCES auth.users(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_id
  ON public.audit_logs (actor_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at_desc
  ON public.audit_logs (created_at DESC);

REVOKE ALL ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.audit_logs TO authenticated;

-- Remove every previous policy to prevent permissive policies from retaining
-- client INSERT/UPDATE/DELETE access through PostgreSQL's permissive OR logic.
DO $$
DECLARE
  policy_record record;
BEGIN
  FOR policy_record IN
    SELECT policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'audit_logs'
  LOOP
    EXECUTE format('DROP POLICY %I ON public.audit_logs', policy_record.policyname);
  END LOOP;
END;
$$;

CREATE POLICY "Admins can view audit logs"
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_admin_role());

-- =============================================================================
-- 5. AUDIT_LOGS: Enforce server-derived identity and timestamp
-- =============================================================================

CREATE OR REPLACE FUNCTION public.enforce_audit_log_server_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_session_uid uuid;
  v_jwt_role text;
  v_resolved_email text;
BEGIN
  v_session_uid := auth.uid();
  v_jwt_role := COALESCE(
    NULLIF(auth.jwt()->>'role', ''),
    NULLIF(auth.role(), '')
  );

  -- Anonymous requests must never create audit records.
  IF v_jwt_role = 'anon' THEN
    RAISE EXCEPTION
      'Hitelesített munkamenet szükséges az auditnapló írásához.'
      USING ERRCODE = '42501';
  END IF;

  IF v_jwt_role = 'authenticated' AND v_session_uid IS NOT NULL THEN
    NEW.actor_id := v_session_uid;

    SELECT u.email
      INTO v_resolved_email
    FROM auth.users AS u
    WHERE u.id = v_session_uid;

    NEW.actor_email := COALESCE(
      NULLIF(BTRIM(v_resolved_email), ''),
      NULLIF(BTRIM(auth.jwt()->>'email'), ''),
      v_session_uid::text
    );

  ELSIF v_jwt_role = 'service_role' THEN
    NEW.actor_id := v_session_uid;

    IF v_session_uid IS NOT NULL THEN
      SELECT u.email
        INTO v_resolved_email
      FROM auth.users AS u
      WHERE u.id = v_session_uid;
    END IF;

    NEW.actor_email := COALESCE(
      NULLIF(BTRIM(v_resolved_email), ''),
      NULLIF(BTRIM(auth.jwt()->>'email'), ''),
      'system@internal'
    );

  ELSIF v_jwt_role IS NULL
        AND v_session_uid IS NULL
        AND session_user IN ('postgres', 'supabase_admin') THEN
    -- Trusted database maintenance / internal execution without an end-user
    -- JWT. Do not preserve caller-supplied identity values.
    NEW.actor_id := NULL;
    NEW.actor_email := 'system@internal';

  ELSE
    RAISE EXCEPTION
      'Érvénytelen auditnapló-munkamenet.'
      USING ERRCODE = '42501';
  END IF;

  NEW.created_at := now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_audit_log_server_fields()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_enforce_audit_log_server_fields
  ON public.audit_logs;

CREATE TRIGGER trg_enforce_audit_log_server_fields
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_audit_log_server_fields();

COMMIT;

-- =============================================================================
-- Post-migration verification checklist (run separately, read-only):
--   1. Confirm profiles has only own/admin SELECT and own/admin UPDATE policies.
--   2. Confirm authenticated has no profiles INSERT or DELETE privilege.
--   3. Confirm role, role_id and email direct changes fail for non-admin users.
--   4. Confirm accept_partner_invitation works for a valid invitation.
--   5. Confirm update_user_platform_role works only for an authenticated admin.
--   6. Confirm audit_logs is admin-readable and not client-writable.
--   7. Confirm approved server-side audit writes get actor_id/email/created_at
--      from the server.
--   8. Inventory all exposed SECURITY DEFINER functions that can update
--      public.profiles; each must enforce its own authorization.
-- =============================================================================
