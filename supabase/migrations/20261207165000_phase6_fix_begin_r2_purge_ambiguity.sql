-- PHASE-6-7D-A: begin_r2_purge SQL névütközés javítása
-- A public.begin_r2_purge(p_queue_id uuid) függvényben a RETURNS TABLE kimeneti
-- purge_queue_id változó és a safety_training_document_delete_intents.purge_queue_id
-- oszlop közötti kétértelműség megszüntetése táblaalias (di) használatával.
-- Minden egyéb üzleti logika, jogosultság és attribútum változatlan.

BEGIN;

CREATE OR REPLACE FUNCTION public.begin_r2_purge(p_queue_id uuid)
 RETURNS TABLE(delete_intent_id uuid, purge_queue_id uuid, storage_path text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_q public.safety_training_r2_purge_queue;
  v_existing public.safety_training_document_delete_intents;
  v_intent_id uuid;
BEGIN
  IF v_uid IS NULL OR public.is_admin_role() IS NOT TRUE OR p_queue_id IS NULL THEN
    RAISE EXCEPTION 'Fizikai R2 takarítást csak adminisztrátor indíthat.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_q FROM public.safety_training_r2_purge_queue WHERE id = p_queue_id FOR UPDATE;
  IF NOT FOUND OR v_q.purge_status = 'purged' THEN
    RAISE EXCEPTION 'A takarítási sor nem található vagy már lezárult.' USING ERRCODE = '42501';
  END IF;

  -- A már R2 által visszaigazolt eredmény nem járhat le: DB-véglegesítéshez visszaadjuk.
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
      OR (
        di.status = 'pending'
        AND di.expires_at > clock_timestamp()
      )
    )
  ORDER BY di.created_at DESC
  LIMIT 1
  FOR UPDATE OF di;
  IF FOUND THEN
    RETURN QUERY SELECT v_existing.id, v_q.id, v_q.storage_path;
    RETURN;
  END IF;

  IF v_q.eligible_after > clock_timestamp() THEN
    RAISE EXCEPTION 'A fizikai takarítás még nem esedékes (%).', v_q.eligible_after USING ERRCODE = '42501';
  END IF;

  UPDATE public.safety_training_r2_purge_queue
  SET purge_status = 'purging', last_attempted_at = clock_timestamp(), attempts = attempts + 1
  WHERE id = p_queue_id;

  INSERT INTO public.safety_training_document_delete_intents (
    purge_queue_id, document_id, event_id, requested_by, requested_by_role,
    storage_path, status, expires_at
  ) VALUES (
    v_q.id, v_q.document_id, v_q.event_id, v_uid, 'authenticated',
    v_q.storage_path, 'pending', clock_timestamp() + interval '120 seconds'
  ) RETURNING id INTO v_intent_id;

  RETURN QUERY SELECT v_intent_id, v_q.id, v_q.storage_path;
END;
$function$;

REVOKE ALL ON FUNCTION public.begin_r2_purge(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.begin_r2_purge(uuid) TO authenticated;

COMMIT;
