import { supabase } from '../lib/supabase';

export const SAFETY_TRAINING_DOCUMENTS_FUNCTION = 'safety-training-documents';
export const SAFETY_TRAINING_DOCUMENTS_BUCKET = 'epitotudas-media';
export const MAX_SAFETY_TRAINING_DOCUMENT_BYTES = 15 * 1024 * 1024;

export type SafetyTrainingDocumentType =
  | 'attendance_sheet_pdf'
  | 'signed_attendance_scan'
  | 'supporting_doc';

export interface SafetyTrainingDocument {
  id: string;
  event_id: string;
  partner_id: string;
  document_type: SafetyTrainingDocumentType;
  storage_path: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  delete_status: 'active' | 'deleted';
  created_at: string;
}

export class SafetyTrainingDocumentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SafetyTrainingDocumentError';
  }
}

async function invokeTrainingDocuments<T>(
  payload: Record<string, unknown>,
  fallback: string
): Promise<T> {
  const { data, error } = await supabase.functions.invoke(
    SAFETY_TRAINING_DOCUMENTS_FUNCTION,
    { body: payload }
  );

  if (error) {
    let message = error.message || fallback;
    const context = (error as { context?: unknown }).context;
    if (context && typeof (context as Response).clone === 'function') {
      try {
        const responseBody = await (context as Response).clone().json();
        if (typeof responseBody?.error === 'string') message = responseBody.error;
      } catch {
        // Keep the SDK error when the response is not JSON.
      }
    }
    throw new SafetyTrainingDocumentError(message);
  }

  const result = data as ({ success?: boolean; error?: string } & Record<string, unknown>) | null;
  if (!result || result.success === false) {
    throw new SafetyTrainingDocumentError(result?.error || fallback);
  }
  return result as T;
}

function validateFile(file: File): string {
  if (!file || file.size < 1 || file.size > MAX_SAFETY_TRAINING_DOCUMENT_BYTES) {
    throw new SafetyTrainingDocumentError('A fájl mérete 1 bájt és 15 MB között lehet.');
  }
  const allowed = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
  if (!allowed.has(file.type.toLowerCase())) {
    throw new SafetyTrainingDocumentError('Csak PDF, JPEG, PNG vagy WebP fájl tölthető fel.');
  }
  return file.type.toLowerCase();
}

/**
 * Creates an upload intent, uploads bytes directly to private R2, then asks
 * the Edge Function to verify the object and finalize its database record.
 */
export async function uploadSafetyTrainingDocument(input: {
  eventId: string;
  documentType: SafetyTrainingDocumentType;
  file: File;
  isClosedCorrection?: boolean;
  correctionReason?: string;
}): Promise<SafetyTrainingDocument> {
  const mimeType = validateFile(input.file);
  const presign = await invokeTrainingDocuments<{
    intent_id: string;
    upload_url: string;
    storage_path: string;
    required_headers?: Record<string, string>;
  }>({
    action: 'create-upload-url',
    event_id: input.eventId,
    document_type: input.documentType,
    original_filename: input.file.name,
    mime_type: mimeType,
    size_bytes: input.file.size,
    is_closed_correction: input.isClosedCorrection === true,
    correction_reason: input.correctionReason || '',
  }, 'Nem sikerült feltöltési URL-t igényelni.');

  if (!presign.intent_id || !presign.upload_url) {
    throw new SafetyTrainingDocumentError('Hiányos feltöltési válasz érkezett a szervertől.');
  }

  let uploadResponse: Response;
  try {
    uploadResponse = await fetch(presign.upload_url, {
      method: 'PUT',
      headers: presign.required_headers || { 'Content-Type': mimeType },
      body: input.file,
    });
  } catch (error) {
    throw new SafetyTrainingDocumentError(
      error instanceof Error ? `R2 feltöltési hálózati hiba: ${error.message}` : 'R2 feltöltési hálózati hiba.'
    );
  }
  if (!uploadResponse.ok) {
    throw new SafetyTrainingDocumentError(`Az R2 feltöltés sikertelen (HTTP ${uploadResponse.status}).`);
  }

  const verified = await invokeTrainingDocuments<{ document: SafetyTrainingDocument }>({
    action: 'verify-upload',
    intent_id: presign.intent_id,
  }, 'A feltöltött dokumentum ellenőrzése vagy véglegesítése sikertelen.');

  if (!verified.document?.id) {
    throw new SafetyTrainingDocumentError('A szerver nem adott vissza véglegesített dokumentumrekordot.');
  }
  return verified.document;
}

/** Requests a short-lived URL; the browser downloads directly from private R2. */
export async function getSafetyTrainingDocumentUrl(documentId: string): Promise<{
  signedUrl: string;
  expiresIn: number;
  mimeType: string;
  originalFilename: string;
}> {
  const result = await invokeTrainingDocuments<{
    signed_url: string;
    expires_in: number;
    mime_type: string;
    original_filename: string;
  }>({
    action: 'create-read-url',
    document_id: documentId,
  }, 'Nem sikerült ideiglenes dokumentumletöltési URL-t kérni.');

  if (!result.signed_url) throw new SafetyTrainingDocumentError('Hiányzó letöltési URL.');
  return {
    signedUrl: result.signed_url,
    expiresIn: result.expires_in,
    mimeType: result.mime_type,
    originalFilename: result.original_filename,
  };
}

/** Marks the document deleted and queues physical R2 deletion for an admin purge. */
export async function deleteSafetyTrainingDocument(documentId: string): Promise<void> {
  await invokeTrainingDocuments({
    action: 'delete-document',
    document_id: documentId,
  }, 'A dokumentum törlése sikertelen.');
}

/** Admin-only operation; queue authorization is enforced again by the database RPC. */
export async function purgeSafetyTrainingDocumentQueueItem(queueId: string): Promise<void> {
  await invokeTrainingDocuments({
    action: 'purge-queue-item',
    queue_id: queueId,
  }, 'A dokumentum fizikai R2 törlése sikertelen.');
}
