-- =============================================================================
-- Munkavédelmi Stúdió – Szakértő és partner kölcsönös kiválasztása
-- Target Supabase project: olmavxcmkvvcebgqxohe (EpitoTudas)
-- Megőrzi a meglévő public.safety_expert_partner_assignments táblát,
-- az összetett PK-t (partner_id, expert_user_id) és a régi aktív/visszavont
-- kapcsolatokat. Eltávolítja az adminisztrátori kapcsolatkezelő írásjogot,
-- és kétoldalú SECURITY DEFINER RPC-kkel biztosítja az együttműködést.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. TÁBLA BŐVÍTÉSE (meglévő rekordok és PK megőrzésével)
-- -----------------------------------------------------------------------------
ALTER TABLE public.safety_expert_partner_assignments
  DROP CONSTRAINT IF EXISTS safety_expert_partner_assignments_status_check;

ALTER TABLE public.safety_expert_partner_assignments
  ADD CONSTRAINT safety_expert_partner_assignments_status_check
  CHECK (status IN ('pending', 'active', 'rejected', 'revoked'));

ALTER TABLE public.safety_expert_partner_assignments
  ADD COLUMN IF NOT EXISTS initiated_by_side text NULL
    CHECK (initiated_by_side IN ('expert', 'partner')),
  ADD COLUMN IF NOT EXISTS initiated_by_user_id uuid NULL
    REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS responded_by_user_id uuid NULL
    REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS responded_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS terminated_by_user_id uuid NULL
    REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS terminated_at timestamptz NULL;

CREATE INDEX IF NOT EXISTS idx_sepa_partner_status
  ON public.safety_expert_partner_assignments (partner_id, status);

-- -----------------------------------------------------------------------------
-- 2. BELSŐ TRANZAKCIÓS MŰVELETTÍPUS ÉS ÍRÁSVÉDELMI TRIGGER
-- -----------------------------------------------------------------------------
ALTER TABLE public.safety_training_internal_ops
  DROP CONSTRAINT IF EXISTS safety_training_internal_ops_op_type_check;

ALTER TABLE public.safety_training_internal_ops
  ADD CONSTRAINT safety_training_internal_ops_op_type_check
  CHECK (op_type IN ('close', 'correct', 'upload', 'doc_delete', 'assignment_write'));

CREATE OR REPLACE FUNCTION public.guard_safety_expert_partner_assignment_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_is_rpc boolean := false;
BEGIN
  SELECT
    current_user IN ('postgres', 'supabase_admin')
    AND EXISTS (
      SELECT 1
      FROM public.safety_training_internal_ops op
      WHERE op.txid = v_txid
        AND op.event_id = NEW.partner_id
        AND op.op_type = 'assignment_write'
    )
  INTO v_is_rpc;

  IF v_is_rpc IS NOT TRUE THEN
    RAISE EXCEPTION 'Szakértő–partner együttműködés kizárólag a jóváhagyott RPC-ken keresztül módosítható.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.created_at := clock_timestamp();
  ELSE
    NEW.assigned_by := OLD.assigned_by;
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := clock_timestamp();
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.audit_safety_training_assignment_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_details jsonb;
  v_action text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_details := pg_catalog.jsonb_build_object(
      'partner_id', OLD.partner_id,
      'expert_user_id', OLD.expert_user_id,
      'old_status', OLD.status
    );
  ELSIF TG_OP = 'INSERT' THEN
    v_details := pg_catalog.jsonb_build_object(
      'partner_id', NEW.partner_id,
      'expert_user_id', NEW.expert_user_id,
      'new_status', NEW.status,
      'initiated_by_side', NEW.initiated_by_side,
      'initiated_by_user_id', NEW.initiated_by_user_id
    );
  ELSE
    v_details := pg_catalog.jsonb_build_object(
      'partner_id', NEW.partner_id,
      'expert_user_id', NEW.expert_user_id,
      'old_status', OLD.status,
      'new_status', NEW.status,
      'initiated_by_side', NEW.initiated_by_side,
      'initiated_by_user_id', NEW.initiated_by_user_id,
      'responded_by_user_id', NEW.responded_by_user_id,
      'terminated_by_user_id', NEW.terminated_by_user_id
    );
  END IF;
  v_action := 'SAFETY_TRAINING_EXPERT_ASSIGNMENT_' || TG_OP;
  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', v_action, 'safety_studio', v_details::text);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. RLS ÉS TÁBLAJOGOSULTSÁGOK (közvetlen kliens/admin írás teljes tiltása)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS sepa_admin_write ON public.safety_expert_partner_assignments;
DROP POLICY IF EXISTS sepa_select ON public.safety_expert_partner_assignments;

CREATE POLICY sepa_select ON public.safety_expert_partner_assignments
  FOR SELECT TO authenticated
  USING (
    public.is_admin_role() IS TRUE
    OR expert_user_id = auth.uid()
    OR public.is_partner_admin(partner_id) IS TRUE
  );

REVOKE INSERT, UPDATE, DELETE ON TABLE public.safety_expert_partner_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.safety_expert_partner_assignments TO authenticated;

-- -----------------------------------------------------------------------------
-- 4. RPC A) list_active_safety_experts_for_partner
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_active_safety_experts_for_partner(
  p_partner_id uuid
)
RETURNS TABLE (
  user_id uuid,
  full_name text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR p_partner_id IS NULL OR public.is_partner_admin(p_partner_id) IS NOT TRUE THEN
    RAISE EXCEPTION 'Csak a partner jogosult adminisztrátora kérdezheti le az aktív munkavédelmi szakértőket.'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.partners pa
    WHERE pa.id = p_partner_id
      AND pa.status = 'published'
  ) THEN
    RAISE EXCEPTION 'A partnercég nem található vagy nem publikált.'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    se.user_id,
    COALESCE(NULLIF(pg_catalog.btrim(pr.full_name), ''), 'Munkavédelmi szakértő') AS full_name
  FROM public.safety_experts se
  LEFT JOIN public.profiles pr ON pr.id = se.user_id
  WHERE se.status = 'active'
    AND se.user_id <> v_uid
  ORDER BY full_name ASC, se.user_id ASC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_active_safety_experts_for_partner(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.list_active_safety_experts_for_partner(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 5. RPC B) request_expert_partner_collaboration
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.request_expert_partner_collaboration(
  p_partner_id uuid,
  p_expert_user_id uuid,
  p_requester_side text
)
RETURNS public.safety_expert_partner_assignments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_existing public.safety_expert_partner_assignments;
  v_has_existing boolean := false;
  v_result public.safety_expert_partner_assignments;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Hitelesített felhasználói munkamenet szükséges.'
      USING ERRCODE = '42501';
  END IF;

  IF p_partner_id IS NULL OR p_expert_user_id IS NULL THEN
    RAISE EXCEPTION 'A partner és a szakértő azonosítója kötelező.'
      USING ERRCODE = '22023';
  END IF;

  IF p_requester_side IS NULL OR p_requester_side NOT IN ('expert', 'partner') THEN
    RAISE EXCEPTION 'Érvénytelen kezdeményező oldal.'
      USING ERRCODE = '22023';
  END IF;

  IF p_requester_side = 'expert' THEN
    IF p_expert_user_id IS DISTINCT FROM v_uid OR public.is_active_safety_expert() IS NOT TRUE THEN
      RAISE EXCEPTION 'Szakértői kezdeményezéshez saját aktív munkavédelmi szakértői jogosultság szükséges.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    IF public.is_partner_admin(p_partner_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'Partneri kezdeményezéshez az adott partner adminisztrátori jogosultsága szükséges.'
        USING ERRCODE = '42501';
    END IF;
    IF p_expert_user_id IS NOT DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'A partneradminisztrátor nem választhatja ki saját magát szakértőként.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.partners pa
    WHERE pa.id = p_partner_id
      AND pa.status = 'published'
  ) THEN
    RAISE EXCEPTION 'A kiválasztott partnercég nem található vagy nem publikált.'
      USING ERRCODE = '22023';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.safety_experts se
    WHERE se.user_id = p_expert_user_id
      AND se.status = 'active'
  ) THEN
    RAISE EXCEPTION 'A kiválasztott munkavédelmi szakértő nem aktív.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_existing
  FROM public.safety_expert_partner_assignments a
  WHERE a.partner_id = p_partner_id
    AND a.expert_user_id = p_expert_user_id
  FOR UPDATE;
  v_has_existing := FOUND;

  IF v_has_existing THEN
    IF v_existing.status = 'active' THEN
      RAISE EXCEPTION 'A partner és a szakértő között már aktív együttműködés áll fenn.'
        USING ERRCODE = '22023';
    END IF;
    IF v_existing.status = 'pending' AND v_existing.initiated_by_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'A partner és a szakértő között már van függőben lévő felkérés.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, p_partner_id, 'assignment_write')
  ON CONFLICT (txid, event_id, op_type) DO NOTHING;

  BEGIN
    IF v_has_existing THEN
      UPDATE public.safety_expert_partner_assignments a
      SET
        status = 'pending',
        initiated_by_side = p_requester_side,
        initiated_by_user_id = v_uid,
        responded_by_user_id = NULL,
        responded_at = NULL,
        terminated_by_user_id = NULL,
        terminated_at = NULL
      WHERE a.partner_id = p_partner_id
        AND a.expert_user_id = p_expert_user_id
      RETURNING * INTO v_result;
    ELSE
      BEGIN
        INSERT INTO public.safety_expert_partner_assignments (
          partner_id,
          expert_user_id,
          status,
          assigned_by,
          initiated_by_side,
          initiated_by_user_id
        )
        VALUES (
          p_partner_id,
          p_expert_user_id,
          'pending',
          NULL,
          p_requester_side,
          v_uid
        )
        RETURNING * INTO v_result;
      EXCEPTION
        WHEN unique_violation THEN
          RAISE EXCEPTION 'A partner és a szakértő között már létezik függőben lévő vagy aktív felkérés.'
            USING ERRCODE = '23505';
      END;
    END IF;

    DELETE FROM public.safety_training_internal_ops op
    WHERE op.txid = v_txid
      AND op.event_id = p_partner_id
      AND op.op_type = 'assignment_write';
  EXCEPTION
    WHEN OTHERS THEN
      DELETE FROM public.safety_training_internal_ops op
      WHERE op.txid = v_txid
        AND op.event_id = p_partner_id
        AND op.op_type = 'assignment_write';
      RAISE;
  END;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.request_expert_partner_collaboration(uuid, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_expert_partner_collaboration(uuid, uuid, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. RPC C) respond_expert_partner_collaboration
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.respond_expert_partner_collaboration(
  p_partner_id uuid,
  p_expert_user_id uuid,
  p_responder_side text,
  p_accept boolean
)
RETURNS public.safety_expert_partner_assignments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_row public.safety_expert_partner_assignments;
  v_result public.safety_expert_partner_assignments;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Hitelesített felhasználói munkamenet szükséges.'
      USING ERRCODE = '42501';
  END IF;

  IF p_partner_id IS NULL OR p_expert_user_id IS NULL OR p_accept IS NULL THEN
    RAISE EXCEPTION 'A partner, a szakértő és a döntés megadása kötelező.'
      USING ERRCODE = '22023';
  END IF;

  IF p_responder_side IS NULL OR p_responder_side NOT IN ('expert', 'partner') THEN
    RAISE EXCEPTION 'Érvénytelen válaszadó oldal.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_row
  FROM public.safety_expert_partner_assignments a
  WHERE a.partner_id = p_partner_id
    AND a.expert_user_id = p_expert_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az együttműködési felkérés nem található.'
      USING ERRCODE = '22023';
  END IF;

  IF v_row.status IS DISTINCT FROM 'pending' THEN
    RAISE EXCEPTION 'Ez a felkérés már feldolgozásra került, csak függőben lévő felkérés bírálható el.'
      USING ERRCODE = '22023';
  END IF;

  IF v_row.initiated_by_side = 'expert' THEN
    IF p_responder_side IS DISTINCT FROM 'partner' OR public.is_partner_admin(p_partner_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'A szakértői felkérést kizárólag a célpartner jogosult adminisztrátora bírálhatja el.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF v_row.initiated_by_side = 'partner' THEN
    IF p_responder_side IS DISTINCT FROM 'expert'
       OR p_expert_user_id IS DISTINCT FROM v_uid
       OR public.is_active_safety_expert() IS NOT TRUE THEN
      RAISE EXCEPTION 'A partneri felkérést kizárólag a felkért aktív munkavédelmi szakértő bírálhatja el.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'A felkérés kezdeményezője nem azonosítható.'
      USING ERRCODE = '42501';
  END IF;

  IF v_row.initiated_by_user_id IS NULL OR v_row.initiated_by_user_id = v_uid THEN
    RAISE EXCEPTION 'A saját kezdeményezésű felkérés nem fogadható el és nem utasítható el.'
      USING ERRCODE = '42501';
  END IF;

  IF p_accept IS TRUE THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.partners pa
      WHERE pa.id = p_partner_id
        AND pa.status = 'published'
    ) THEN
      RAISE EXCEPTION 'A partnercég már nem publikált, a felkérés nem fogadható el.'
        USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.safety_experts se
      WHERE se.user_id = p_expert_user_id
        AND se.status = 'active'
    ) THEN
      RAISE EXCEPTION 'A szakértő alapjogosultsága nem aktív, a felkérés nem fogadható el.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, p_partner_id, 'assignment_write')
  ON CONFLICT (txid, event_id, op_type) DO NOTHING;

  BEGIN
    UPDATE public.safety_expert_partner_assignments a
    SET
      status = CASE WHEN p_accept THEN 'active' ELSE 'rejected' END,
      responded_by_user_id = v_uid,
      responded_at = clock_timestamp()
    WHERE a.partner_id = p_partner_id
      AND a.expert_user_id = p_expert_user_id
    RETURNING * INTO v_result;

    DELETE FROM public.safety_training_internal_ops op
    WHERE op.txid = v_txid
      AND op.event_id = p_partner_id
      AND op.op_type = 'assignment_write';
  EXCEPTION
    WHEN OTHERS THEN
      DELETE FROM public.safety_training_internal_ops op
      WHERE op.txid = v_txid
        AND op.event_id = p_partner_id
        AND op.op_type = 'assignment_write';
      RAISE;
  END;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_expert_partner_collaboration(uuid, uuid, text, boolean) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.respond_expert_partner_collaboration(uuid, uuid, text, boolean) TO authenticated;

-- -----------------------------------------------------------------------------
-- 7. RPC D) terminate_expert_partner_collaboration
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.terminate_expert_partner_collaboration(
  p_partner_id uuid,
  p_expert_user_id uuid,
  p_actor_side text
)
RETURNS public.safety_expert_partner_assignments
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid;
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_row public.safety_expert_partner_assignments;
  v_result public.safety_expert_partner_assignments;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Hitelesített felhasználói munkamenet szükséges.'
      USING ERRCODE = '42501';
  END IF;

  IF p_partner_id IS NULL OR p_expert_user_id IS NULL THEN
    RAISE EXCEPTION 'A partner és a szakértő azonosítója kötelező.'
      USING ERRCODE = '22023';
  END IF;

  IF p_actor_side IS NULL OR p_actor_side NOT IN ('expert', 'partner') THEN
    RAISE EXCEPTION 'Érvénytelen szereplői oldal.'
      USING ERRCODE = '22023';
  END IF;

  IF p_actor_side = 'expert' THEN
    IF p_expert_user_id IS DISTINCT FROM v_uid OR public.is_active_safety_expert() IS NOT TRUE THEN
      RAISE EXCEPTION 'Szakértőként kizárólag a saját aktív együttműködésedet szüntetheted meg.'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    IF public.is_partner_admin(p_partner_id) IS NOT TRUE THEN
      RAISE EXCEPTION 'Partnerként kizárólag a saját partnered aktív együttműködését szüntetheted meg.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT *
    INTO v_row
  FROM public.safety_expert_partner_assignments a
  WHERE a.partner_id = p_partner_id
    AND a.expert_user_id = p_expert_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Az együttműködési kapcsolat nem található.'
      USING ERRCODE = '22023';
  END IF;

  IF v_row.status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Csak aktív együttműködés szüntethető meg.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type)
  VALUES (v_txid, p_partner_id, 'assignment_write')
  ON CONFLICT (txid, event_id, op_type) DO NOTHING;

  BEGIN
    UPDATE public.safety_expert_partner_assignments a
    SET
      status = 'revoked',
      terminated_by_user_id = v_uid,
      terminated_at = clock_timestamp()
    WHERE a.partner_id = p_partner_id
      AND a.expert_user_id = p_expert_user_id
    RETURNING * INTO v_result;

    DELETE FROM public.safety_training_internal_ops op
    WHERE op.txid = v_txid
      AND op.event_id = p_partner_id
      AND op.op_type = 'assignment_write';
  EXCEPTION
    WHEN OTHERS THEN
      DELETE FROM public.safety_training_internal_ops op
      WHERE op.txid = v_txid
        AND op.event_id = p_partner_id
        AND op.op_type = 'assignment_write';
      RAISE;
  END;

  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.terminate_expert_partner_collaboration(uuid, uuid, text) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.terminate_expert_partner_collaboration(uuid, uuid, text) TO authenticated;

COMMIT;
