-- PHASE-6 (2. fazis): Partneradmin dokumentumfeltoltesi jogosultsag (attendance_sheet_pdf, signed_attendance_scan)
-- es aktiv jelenleti dokumentumok eszrevetlen felulirasanak tiltasa.

BEGIN;

CREATE OR REPLACE FUNCTION public.finalize_verified_training_document_upload(p_intent_id uuid)
 RETURNS safety_training_documents
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_txid text := pg_catalog.pg_current_xact_id()::text;
  v_intent public.safety_training_document_upload_intents;
  v_ev public.safety_training_events;
  v_doc public.safety_training_documents;
  v_ext text;
  v_op text;
  v_is_admin boolean := false;
  v_is_owner_expert boolean := false;
  v_is_partner_admin boolean := false;
BEGIN
  IF v_uid IS NULL OR p_intent_id IS NULL THEN
    RAISE EXCEPTION 'Hitelesített munkamenet és intent azonosító szükséges.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_intent FROM public.safety_training_document_upload_intents WHERE id = p_intent_id FOR UPDATE;
  IF NOT FOUND OR v_intent.requested_by IS DISTINCT FROM v_uid OR v_intent.status IS DISTINCT FROM 'r2_verified' THEN
    RAISE EXCEPTION 'Érvénytelen vagy nem ellenőrzött feltöltési intent.' USING ERRCODE = '42501';
  END IF;
  -- The signed PUT expiry only limits new uploads. Once the server has verified
  -- the object and marked the intent r2_verified, finalization remains valid.
  IF v_intent.verified_size_bytes IS NULL OR v_intent.verified_size_bytes < 1 OR v_intent.verified_size_bytes > v_intent.max_size_bytes THEN
    RAISE EXCEPTION 'Hiányzó vagy érvényetlen ellenőrzött fájlméret.' USING ERRCODE = '42501';
  END IF;
  IF v_intent.verified_mime_type IS NULL OR v_intent.verified_mime_type IS DISTINCT FROM v_intent.expected_mime_type THEN
    RAISE EXCEPTION 'A tényleges fájltípus nem egyezik az elvárt MIME-típussal.' USING ERRCODE = '42501';
  END IF;

  v_ext := pg_catalog.lower(pg_catalog.substring(v_intent.storage_path, '\.([a-z0-9]+)$'));
  IF NOT (
    (v_intent.expected_mime_type = 'application/pdf' AND v_ext = 'pdf') OR
    (v_intent.expected_mime_type = 'image/webp' AND v_ext = 'webp') OR
    (v_intent.expected_mime_type = 'image/png' AND v_ext = 'png') OR
    (v_intent.expected_mime_type = 'image/jpeg' AND v_ext IN ('jpg', 'jpeg'))
  ) THEN
    RAISE EXCEPTION 'A fájlkiterjesztés és a MIME-típus nem egyezik.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_ev FROM public.safety_training_events WHERE id = v_intent.event_id FOR UPDATE;
  IF NOT FOUND OR v_ev.status = 'cancelled' THEN
    RAISE EXCEPTION 'Az esemény nem található vagy lemondott.' USING ERRCODE = '42501';
  END IF;
  IF v_intent.partner_id IS DISTINCT FROM v_ev.partner_id
     OR v_intent.storage_path NOT LIKE ('training-docs/' || v_ev.partner_id::text || '/' || v_ev.id::text || '/%') THEN
    RAISE EXCEPTION 'Partner- vagy objektumkulcs-eltérés.' USING ERRCODE = '42501';
  END IF;

  v_is_admin := public.is_admin_role() IS TRUE;
  v_is_owner_expert := (v_ev.owner_user_id = v_uid AND public.can_current_expert_access_partner(v_ev.partner_id) IS TRUE);
  v_is_partner_admin := (
    v_ev.status IN ('scheduled', 'in_progress', 'completed')
    AND v_intent.document_type IN ('attendance_sheet_pdf', 'signed_attendance_scan')
    AND public.can_partner_admin_view_training_event(v_ev.id, v_ev.partner_id) IS TRUE
  );

  IF NOT (v_is_admin OR v_is_owner_expert OR v_is_partner_admin) THEN
    RAISE EXCEPTION 'Nincs aktív jogosultság a dokumentum feltöltéséhez ehhez az eseményhez.' USING ERRCODE = '42501';
  END IF;

  IF v_ev.status = 'closed' THEN
    IF NOT (v_is_admin OR v_is_owner_expert) THEN
      RAISE EXCEPTION 'Lezárt eseményhez csak az esemény szakértője vagy adminisztrátor tölthet fel helyesbítő dokumentumot.' USING ERRCODE = '42501';
    END IF;
    IF v_intent.is_closed_correction IS NOT TRUE OR pg_catalog.char_length(pg_catalog.btrim(COALESCE(v_intent.correction_reason, ''))) < 5 THEN
      RAISE EXCEPTION 'Lezárt eseményhez érvényes helyesbítési intent és indoklás kötelező.' USING ERRCODE = '42501';
    END IF;
    v_op := 'correct';
  ELSE
    -- Aktiv jelenleti dokumentumok nem irhatok felul eszrevetlenul duplikalt feltoltessel
    IF v_intent.document_type IN ('attendance_sheet_pdf', 'signed_attendance_scan')
       AND EXISTS (
         SELECT 1
         FROM public.safety_training_documents d
         WHERE d.event_id = v_ev.id
           AND d.document_type = v_intent.document_type
           AND d.delete_status = 'active'
       ) THEN
      RAISE EXCEPTION 'Ehhez az eseményhez már létezik aktív jelenléti dokumentum ebben a típusban; észrevétlen felülírás nem engedélyezett.'
        USING ERRCODE = '42501';
    END IF;
    v_op := 'upload';
  END IF;

  INSERT INTO public.safety_training_internal_ops (txid, event_id, op_type) VALUES (v_txid, v_ev.id, v_op);

  INSERT INTO public.safety_training_documents (
    event_id, partner_id, document_type, storage_path, original_filename,
    mime_type, size_bytes, upload_url_expires_at, uploaded_by
  )
  VALUES (
    v_ev.id, v_ev.partner_id, v_intent.document_type, v_intent.storage_path, v_intent.original_filename,
    v_intent.verified_mime_type, v_intent.verified_size_bytes, v_intent.expires_at, v_uid
  )
  RETURNING * INTO v_doc;

  UPDATE public.safety_training_document_upload_intents SET status = 'completed', completed_at = clock_timestamp() WHERE id = p_intent_id;
  DELETE FROM public.safety_training_internal_ops WHERE txid = v_txid AND event_id = v_ev.id AND op_type = v_op;

  INSERT INTO public.audit_logs (actor_email, action, target_module, details)
  VALUES ('server-enforced',
    CASE WHEN v_ev.status = 'closed' THEN 'SAFETY_TRAINING_CLOSED_DOCUMENT_ADD' ELSE 'SAFETY_TRAINING_DOCUMENT_UPLOAD' END,
    'safety_studio',
    pg_catalog.jsonb_build_object('event_id', v_ev.id, 'document_id', v_doc.id,
      'document_type', v_doc.document_type,
      'size_bytes', v_doc.size_bytes, 'storage_path', v_doc.storage_path,
      'actor_id', v_uid,
      'closed_correction_reason', CASE WHEN v_ev.status = 'closed' THEN v_intent.correction_reason ELSE NULL END)::text);

  RETURN v_doc;
END;
$function$;

COMMIT;
