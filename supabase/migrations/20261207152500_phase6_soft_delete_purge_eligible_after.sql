-- PHASE-6-7B-1: R2 dokumentumtörlési időzítés biztonsági javítása
-- A public.soft_delete_training_document(uuid) függvényben az eligible_after mező
-- figyelembe veszi a safety_training_documents.upload_url_expires_at értékét + 60 mp tartalékkal.
-- Minden egyéb függvénylogika, tábla, trigger és jogosultság változatlan.

BEGIN;

CREATE OR REPLACE FUNCTION public.soft_delete_training_document(p_document_id uuid)
 RETURNS safety_training_documents
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_doc public.safety_training_documents;
  v_ev public.safety_training_events;
BEGIN
  IF v_uid IS NULL OR p_document_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet és dokumentumazonosító szükséges.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_doc FROM public.safety_training_documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND OR v_doc.delete_status = 'deleted' THEN
    RAISE EXCEPTION 'A dokumentum nem található vagy már törölve lett.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = v_doc.event_id FOR UPDATE;
  IF NOT FOUND OR v_ev.status IN ('closed', 'cancelled') THEN
    RAISE EXCEPTION 'Lezárt vagy lemondott esemény dokumentuma nem törölhető.' USING ERRCODE = '42501';
  END IF;

  IF public.is_admin_role() IS NOT TRUE THEN
    IF v_ev.owner_user_id IS DISTINCT FROM v_uid OR (public.can_current_expert_access_partner(v_ev.partner_id) IS NOT TRUE) THEN
      RAISE EXCEPTION 'Nincs aktív jogosultság a dokumentum törléséhez.' USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type) VALUES (v_txid, v_ev.id, 'doc_delete');
  UPDATE public.safety_training_documents
  SET delete_status = 'deleted', deleted_at = clock_timestamp(), deleted_by = v_uid
  WHERE id = p_document_id RETURNING * INTO v_doc;
  DELETE FROM public.safety_training_internal_ops WHERE txid = v_txid AND event_id = v_ev.id AND op_type = 'doc_delete';

  INSERT INTO public.safety_training_r2_purge_queue (
    document_id, event_id, partner_id, storage_path, source_type, purge_status, eligible_after
  )
  VALUES (
    v_doc.id,
    v_ev.id,
    v_ev.partner_id,
    v_doc.storage_path,
    'logical_delete',
    'pending',
    GREATEST(
      clock_timestamp(),
      COALESCE(v_doc.upload_url_expires_at, clock_timestamp()) + interval '60 seconds'
    )
  )
  ON CONFLICT (storage_path) WHERE purge_status IN ('pending', 'purging', 'failed') DO NOTHING;

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced', 'SAFETY_TRAINING_DOCUMENT_DELETE', 'safety_studio',
    'event=' || v_ev.id::text || ', doc=' || v_doc.id::text || ', path=' || v_doc.storage_path || ', actor=' || v_uid::text || ', mode=logical');

  RETURN v_doc;
END;
$function$;

REVOKE ALL ON FUNCTION public.soft_delete_training_document(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.soft_delete_training_document(uuid) TO authenticated;

COMMIT;
