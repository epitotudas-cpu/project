-- PHASE-1 FIXES (Automatikus R2-dokumentumtörlés 7 nap után):
-- A. PostgreSQL 42702 névütközés javítása a service_begin_r2_purge függvényben (di alias)
-- B. Beragadt 'purging' állapot helyreállítása lejárt vagy megszakadt intentek esetén
-- D. Már 'purged' állapotban lezárt objektumok ismételt sorba állításának megakadályozása
-- E. Párhuzamos scheduler-hívások elleni védelem (55P03 aktív 'pending' intent esetén)

BEGIN;

CREATE OR REPLACE FUNCTION public.service_enqueue_expired_r2_purges(p_retention_days integer DEFAULT 7)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_days integer := GREATEST(COALESCE(p_retention_days, 7), 7);
  v_cutoff timestamptz := clock_timestamp() - pg_catalog.make_interval(days => v_days);
  v_inserted_intents integer := 0;
  v_inserted_deleted integer := 0;
BEGIN
  IF (auth.uid() IS NULL AND COALESCE(auth.jwt()->>'role', '') = 'service_role') IS NOT TRUE THEN
    RAISE EXCEPTION 'Csak service_role háttérfolyamat hívhatja.' USING ERRCODE = '42501';
  END IF;

  -- 1. Lejárt pending feltöltési intentek lezárása 'expired' státusszal
  UPDATE public.safety_training_document_upload_intents
  SET status = 'expired'
  WHERE status = 'pending'
    AND expires_at <= clock_timestamp();

  -- 2. Legalább 7 napos lejárt vagy sikertelen feltöltési intentek sorba állítása,
  --    kizárva minden aktív dokumentumot és minden már 'purged' queue rekordot
  WITH ins_intents AS (
    INSERT INTO public.safety_training_r2_purge_queue (
      document_id, event_id, partner_id, storage_path, source_type, purge_status, eligible_after
    )
    SELECT
      NULL,
      i.event_id,
      i.partner_id,
      i.storage_path,
      CASE
        WHEN i.status = 'failed' THEN 'failed_upload_intent'
        ELSE 'expired_upload_intent'
      END,
      'pending',
      clock_timestamp()
    FROM public.safety_training_document_upload_intents i
    WHERE i.status IN ('expired', 'failed')
      AND i.created_at <= v_cutoff
      AND NOT EXISTS (
        SELECT 1
        FROM public.safety_training_documents d
        WHERE d.storage_path = i.storage_path
          AND d.delete_status = 'active'
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.safety_training_r2_purge_queue q
        WHERE q.storage_path = i.storage_path
          AND q.purge_status = 'purged'
      )
    ON CONFLICT (storage_path) WHERE purge_status IN ('pending', 'purging', 'failed') DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*)::integer INTO v_inserted_intents FROM ins_intents;

  -- 3. Legalább 7 napja logikailag törölt dokumentumok R2-takarításának biztosítása
  --    (aktív dokumentumok SOHA nem érintettek, a már 'purged' tételek nem kerülnek újra sorba)
  WITH ins_deleted AS (
    INSERT INTO public.safety_training_r2_purge_queue (
      document_id, event_id, partner_id, storage_path, source_type, purge_status, eligible_after
    )
    SELECT
      d.id,
      d.event_id,
      d.partner_id,
      d.storage_path,
      'logical_delete',
      'pending',
      clock_timestamp()
    FROM public.safety_training_documents d
    WHERE d.delete_status = 'deleted'
      AND COALESCE(d.deleted_at, d.created_at) <= v_cutoff
      AND NOT EXISTS (
        SELECT 1
        FROM public.safety_training_r2_purge_queue q
        WHERE (q.document_id = d.id OR q.storage_path = d.storage_path)
          AND q.purge_status = 'purged'
      )
    ON CONFLICT (storage_path) WHERE purge_status IN ('pending', 'purging', 'failed') DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*)::integer INTO v_inserted_deleted FROM ins_deleted;

  RETURN v_inserted_intents + v_inserted_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.service_enqueue_expired_r2_purges(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_enqueue_expired_r2_purges(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.service_list_due_r2_purges(p_limit integer DEFAULT 20)
RETURNS TABLE (
  id uuid,
  document_id uuid,
  event_id uuid,
  storage_path text,
  source_type text,
  attempts integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 20), 1), 50);
BEGIN
  IF (auth.uid() IS NULL AND COALESCE(auth.jwt()->>'role', '') = 'service_role') IS NOT TRUE THEN
    RAISE EXCEPTION 'Csak service_role háttérfolyamat hívhatja.' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    q.id,
    q.document_id,
    q.event_id,
    q.storage_path,
    q.source_type,
    q.attempts
  FROM public.safety_training_r2_purge_queue q
  WHERE q.eligible_after <= clock_timestamp()
    AND (
      q.purge_status IN ('pending', 'failed')
      OR (
        q.purge_status = 'purging'
        AND NOT EXISTS (
          SELECT 1
          FROM public.safety_training_document_delete_intents di
          WHERE di.purge_queue_id = q.id
            AND di.status = 'pending'
            AND di.expires_at > clock_timestamp()
        )
      )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.safety_training_documents d
      WHERE (d.id = q.document_id OR d.storage_path = q.storage_path)
        AND d.delete_status = 'active'
    )
  ORDER BY q.eligible_after ASC, q.created_at ASC
  LIMIT v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.service_list_due_r2_purges(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_list_due_r2_purges(integer) TO service_role;

CREATE OR REPLACE FUNCTION public.service_begin_r2_purge(p_queue_id uuid)
RETURNS TABLE (delete_intent_id uuid, purge_queue_id uuid, storage_path text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_q public.safety_training_r2_purge_queue;
  v_existing public.safety_training_document_delete_intents;
  v_intent_id uuid;
BEGIN
  IF (auth.uid() IS NULL AND COALESCE(auth.jwt()->>'role', '') = 'service_role') IS NOT TRUE
     OR p_queue_id IS NULL THEN
    RAISE EXCEPTION 'Csak service_role háttérfolyamat indíthatja.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_q FROM public.safety_training_r2_purge_queue WHERE id = p_queue_id FOR UPDATE;
  IF NOT FOUND OR v_q.purge_status = 'purged' THEN
    RAISE EXCEPTION 'A takarítási sor nem található vagy már lezárult.' USING ERRCODE = '42501';
  END IF;

  -- Szerveroldali védelem: aktív dokumentum soha nem törölhető fizikailag
  IF EXISTS (
    SELECT 1
    FROM public.safety_training_documents d
    WHERE (d.id = v_q.document_id OR d.storage_path = v_q.storage_path)
      AND d.delete_status = 'active'
  ) THEN
    RAISE EXCEPTION 'Aktív dokumentum fizikailag nem törölhető az R2 tárhelyről.' USING ERRCODE = '42501';
  END IF;

  -- Lejárt pending intentek lezárása (táblaalias di a 42702 kétértelműség elkerülésére)
  UPDATE public.safety_training_document_delete_intents AS di
  SET status = 'expired'
  WHERE di.purge_queue_id = p_queue_id
    AND di.status = 'pending'
    AND di.expires_at <= clock_timestamp();

  SELECT di.*
  INTO v_existing
  FROM public.safety_training_document_delete_intents AS di
  WHERE di.purge_queue_id = p_queue_id
    AND (
      di.status IN ('r2_deleted', 'r2_failed')
      OR (di.status = 'pending' AND di.expires_at > clock_timestamp())
    )
  ORDER BY di.created_at DESC
  LIMIT 1
  FOR UPDATE OF di;

  IF FOUND THEN
    IF v_existing.status = 'pending' THEN
      RAISE EXCEPTION 'A takarítási tétel feldolgozása már folyamatban van.' USING ERRCODE = '55P03';
    END IF;
    RETURN QUERY SELECT v_existing.id, v_q.id, v_q.storage_path;
    RETURN;
  END IF;

  IF v_q.eligible_after > clock_timestamp() THEN
    RAISE EXCEPTION 'A fizikai takarítás még nem esedékes.' USING ERRCODE = '42501';
  END IF;

  UPDATE public.safety_training_r2_purge_queue
  SET purge_status = 'purging', last_attempted_at = clock_timestamp(), attempts = attempts + 1
  WHERE id = p_queue_id;

  INSERT INTO public.safety_training_document_delete_intents (
    purge_queue_id, document_id, event_id, requested_by, requested_by_role,
    storage_path, status, expires_at
  ) VALUES (
    v_q.id, v_q.document_id, v_q.event_id, NULL, 'service_role',
    v_q.storage_path, 'pending', clock_timestamp() + interval '120 seconds'
  ) RETURNING id INTO v_intent_id;

  RETURN QUERY SELECT v_intent_id, v_q.id, v_q.storage_path;
END;
$$;

REVOKE ALL ON FUNCTION public.service_begin_r2_purge(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_begin_r2_purge(uuid) TO service_role;

COMMIT;
