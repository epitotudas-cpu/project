import { supabase } from '../lib/supabase';
import {
  compressImageToWebP,
  formatFileSize,
  MAX_COMPRESSED_IMAGE_BYTES,
  resolveCompressedOutputFormat,
} from '../lib/imageCompression';
import { checkIsActiveSafetyExpert } from './safetyStudioService';
import {
  getSafetyPresentation,
  SafetyPresentationNotFoundError,
  SafetyPresentationPermissionError,
} from './safetyPresentationsService';

export const SAFETY_PRESENTATION_ASSETS_BUCKET = 'epitotudas-media';
export const SAFETY_PRESENTATION_IMAGES_FUNCTION = 'safety-presentation-images';
export const SIGNED_URL_EXPIRES_IN_SECONDS = 300;
export const PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS = 60;
export const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB

export type PartnerImageReadPurpose = 'view' | 'download';

const ALLOWED_INPUT_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9_-]+$/;
const UUID_SEGMENT_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(webp|png|jpe?g)$/i;

export interface UploadedPresentationImage {
  bucket: typeof SAFETY_PRESENTATION_ASSETS_BUCKET;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  width: number;
  height: number;
}

export interface SignedPresentationImageUrl {
  signedUrl: string;
  expiresIn: number;
}

export interface PartnerSignedPresentationImageUrl {
  signedUrl: string;
  expiresIn: number;
  expiresAt: number;
}

export class SafetyAssetPermissionError extends Error {
  constructor(
    message = 'Nincs aktív munkavédelmi szakértői vagy tulajdonosi jogosultság ehhez a képhez.'
  ) {
    super(message);
    this.name = 'SafetyAssetPermissionError';
  }
}

export class SafetyAssetValidationError extends Error {
  constructor(message = 'Érvénytelen képfájl vagy tárolási útvonal.') {
    super(message);
    this.name = 'SafetyAssetValidationError';
  }
}

export class SafetyAssetBucketNotConfiguredError extends Error {
  constructor(
    message = `A privát "${SAFETY_PRESENTATION_ASSETS_BUCKET}" R2 tárhely-bucket még nincs konfigurálva.`
  ) {
    super(message);
    this.name = 'SafetyAssetBucketNotConfiguredError';
  }
}

export class SafetyAssetStorageError extends Error {
  constructor(message = 'A tárhelyművelet végrehajtása sikertelen.') {
    super(message);
    this.name = 'SafetyAssetStorageError';
  }
}

function toStorageError(err: unknown, fallbackMessage: string, statusHint?: number): Error {
  if (
    err instanceof SafetyAssetPermissionError ||
    err instanceof SafetyAssetValidationError ||
    err instanceof SafetyAssetBucketNotConfiguredError ||
    err instanceof SafetyAssetStorageError
  ) {
    return err;
  }

  if (err instanceof SafetyPresentationPermissionError) {
    return new SafetyAssetPermissionError(err.message);
  }
  if (err instanceof SafetyPresentationNotFoundError) {
    return new SafetyAssetPermissionError(
      'A prezentáció nem található vagy nem a saját tulajdonod.'
    );
  }

  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : typeof err === 'string'
      ? err
      : '';

  const status =
    statusHint ??
    (typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : undefined);

  if (status === 503 || /konfigurációja hiányos|bucket not found|no such bucket/i.test(msg)) {
    return new SafetyAssetBucketNotConfiguredError(msg || undefined);
  }

  if (
    status === 401 ||
    status === 403 ||
    /jogosultság|nem aktív|lejárt|nem érhető el|nincs engedélyezve|nem engedélyezi|munkamenet|unauthorized|forbidden|permission/i.test(
      msg
    )
  ) {
    return new SafetyAssetPermissionError(msg || 'Nincs jogosultság a privát képfájl eléréséhez.');
  }

  if (status === 400 || /érvénytelen|kötelező|méret|formátum|nem egyezik/i.test(msg)) {
    return new SafetyAssetValidationError(msg || fallbackMessage);
  }

  return new SafetyAssetStorageError(msg || fallbackMessage);
}

async function extractInvokeErrorDetails(
  error: unknown
): Promise<{ message: string; status?: number }> {
  let message =
    error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
      ? String((error as { message?: unknown }).message ?? '')
      : '';
  let status: number | undefined;

  if (typeof error === 'object' && error !== null && 'context' in error) {
    const ctx = (error as { context?: unknown }).context;
    if (ctx && typeof ctx === 'object' && 'status' in ctx) {
      const ctxStatus = Number((ctx as { status?: unknown }).status);
      if (Number.isFinite(ctxStatus)) status = ctxStatus;
    }
    if (ctx && typeof (ctx as Response).json === 'function') {
      try {
        const body = (await (ctx as Response).clone().json()) as { error?: unknown };
        if (typeof body?.error === 'string' && body.error.trim()) {
          message = body.error.trim();
        }
      } catch {
        // Ignore non-JSON error responses
      }
    }
  }

  return { message, status };
}

async function invokePresentationImagesFunction<T extends Record<string, unknown>>(
  payload: Record<string, unknown>,
  fallbackError: string
): Promise<T> {
  const { data, error } = await supabase.functions.invoke(SAFETY_PRESENTATION_IMAGES_FUNCTION, {
    body: payload,
  });

  if (error) {
    const details = await extractInvokeErrorDetails(error);
    throw toStorageError(details.message || error, fallbackError, details.status);
  }

  const parsed = data as (T & { success?: boolean; error?: string }) | null;
  if (!parsed || parsed.success === false) {
    throw toStorageError(parsed?.error || fallbackError, fallbackError);
  }

  return parsed;
}

async function requireAuthenticatedUserId(): Promise<string> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    throw new SafetyAssetPermissionError('Hitelesített felhasználói munkamenet szükséges.');
  }
  return userId;
}

async function requireActiveExpertUserId(): Promise<string> {
  const userId = await requireAuthenticatedUserId();

  let isExpert = false;
  try {
    isExpert = await checkIsActiveSafetyExpert();
  } catch (err) {
    throw toStorageError(err, 'Nem sikerült ellenőrizni a szakértői jogosultságot.');
  }

  if (!isExpert) {
    throw new SafetyAssetPermissionError(
      'Csak aktív munkavédelmi szakértő kezelhet prezentációs képeket.'
    );
  }

  return userId;
}

/**
 * Validates the strict 3-segment presentation storage path format
 * (`owner_user_id/presentation_id/filename`) with UUID validation on both
 * directory segments, without requiring the caller to be the owner.
 */
export function validateSafePresentationStoragePath(
  storagePath: string
): { cleanPath: string; ownerId: string; presentationId: string; fileName: string } {
  const cleanPath = (storagePath || '').trim();
  if (!cleanPath) {
    throw new SafetyAssetValidationError('A képfájl tárolási útvonala kötelező.');
  }

  if (
    cleanPath.startsWith('/') ||
    cleanPath.endsWith('/') ||
    cleanPath.includes('..') ||
    cleanPath.includes('\\') ||
    cleanPath.includes('//') ||
    cleanPath.includes('?') ||
    cleanPath.includes('#') ||
    /^(https?:)?\/\//i.test(cleanPath) ||
    /^data:/i.test(cleanPath) ||
    /media\.epitotudas\.hu/i.test(cleanPath)
  ) {
    throw new SafetyAssetValidationError('Érvénytelen vagy nem biztonságos tárolási útvonal.');
  }

  const parts = cleanPath.split('/');
  if (parts.length !== 3) {
    throw new SafetyAssetValidationError(
      'A tárolási útvonal formátuma kötelezően: owner_user_id/presentation_id/fajlnev.'
    );
  }

  const [pathOwnerId, pathPresentationId, fileName] = parts;
  if (!UUID_SEGMENT_RE.test(pathOwnerId) || !UUID_SEGMENT_RE.test(pathPresentationId)) {
    throw new SafetyAssetValidationError(
      'Érvénytelen UUID formátumú tulajdonos- vagy prezentáció-szegmens.'
    );
  }
  if (!SAFE_FILENAME_RE.test(fileName)) {
    throw new SafetyAssetValidationError('Érvénytelen képfájlnév az útvonalban.');
  }

  return {
    cleanPath,
    ownerId: pathOwnerId,
    presentationId: pathPresentationId,
    fileName,
  };
}

export function assertOwnedStoragePath(
  storagePath: string,
  ownerUserId: string
): { cleanPath: string; ownerId: string; presentationId: string; fileName: string } {
  const cleanPath = (storagePath || '').trim();
  if (!cleanPath) {
    throw new SafetyAssetValidationError('A képfájl tárolási útvonala kötelező.');
  }

  if (
    cleanPath.startsWith('/') ||
    cleanPath.endsWith('/') ||
    cleanPath.includes('..') ||
    cleanPath.includes('\\') ||
    cleanPath.includes('//') ||
    cleanPath.includes('?') ||
    cleanPath.includes('#') ||
    /^(https?:)?\/\//i.test(cleanPath) ||
    /^data:/i.test(cleanPath) ||
    /media\.epitotudas\.hu/i.test(cleanPath)
  ) {
    throw new SafetyAssetValidationError('Érvénytelen vagy nem biztonságos tárolási útvonal.');
  }

  const parts = cleanPath.split('/');
  if (parts.length !== 3) {
    throw new SafetyAssetValidationError(
      'A tárolási útvonal formátuma kötelezően: owner_user_id/presentation_id/fajlnev.'
    );
  }

  const [pathOwnerId, pathPresentationId, fileName] = parts;
  if (!SAFE_SEGMENT_RE.test(pathOwnerId) || !SAFE_SEGMENT_RE.test(pathPresentationId)) {
    throw new SafetyAssetValidationError('Érvénytelen tulajdonos- vagy prezentáció-szegmens.');
  }
  if (!SAFE_FILENAME_RE.test(fileName)) {
    throw new SafetyAssetValidationError('Érvénytelen képfájlnév az útvonalban.');
  }
  if (pathOwnerId !== ownerUserId) {
    throw new SafetyAssetPermissionError('Más szakértő képfájljához nincs hozzáférésed.');
  }

  return {
    cleanPath,
    ownerId: pathOwnerId,
    presentationId: pathPresentationId,
    fileName,
  };
}

/**
 * Compresses a presentation image via central `compressImageToWebP`, requests a
 * short-lived R2 presigned PUT URL from `safety-presentation-images`, uploads
 * directly from browser to private R2 (`epitotudas-media`), and verifies the
 * uploaded object server-side before returning metadata.
 */
export async function uploadSafetyPresentationImage(
  presentationId: string,
  file: File
): Promise<UploadedPresentationImage> {
  const cleanPresentationId = (presentationId || '').trim();
  if (!cleanPresentationId || !SAFE_SEGMENT_RE.test(cleanPresentationId)) {
    throw new SafetyAssetValidationError('Érvénytelen prezentáció-azonosító.');
  }

  const userId = await requireActiveExpertUserId();
  if (!SAFE_SEGMENT_RE.test(userId)) {
    throw new SafetyAssetValidationError('Érvénytelen felhasználói azonosító az útvonalhoz.');
  }

  if (!file || file.size <= 0) {
    throw new SafetyAssetValidationError('Üres vagy hiányzó képfájl.');
  }
  if (file.size > MAX_RAW_IMAGE_BYTES) {
    throw new SafetyAssetValidationError(
      `A képfájl mérete (${formatFileSize(file.size)}) meghaladja a megengedett ${formatFileSize(
        MAX_RAW_IMAGE_BYTES
      )} korlátot.`
    );
  }
  if (file.type && !ALLOWED_INPUT_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new SafetyAssetValidationError(
      'Csak JPEG, PNG vagy WebP formátumú képfájl tölthető fel.'
    );
  }

  try {
    const presentation = await getSafetyPresentation(cleanPresentationId);
    if (presentation.owner_user_id !== userId) {
      throw new SafetyAssetPermissionError(
        'Csak saját tulajdonú prezentációhoz tölthető fel kép.'
      );
    }
  } catch (err) {
    throw toStorageError(err, 'Nem sikerült ellenőrizni a prezentáció tulajdonjogát.');
  }

  let compressed;
  try {
    compressed = await compressImageToWebP(file, {
      maxBytes: MAX_COMPRESSED_IMAGE_BYTES,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'A kép tömörítése sikertelen.';
    throw new SafetyAssetValidationError(msg);
  }

  if (
    !compressed?.file ||
    compressed.compressedSize <= 0 ||
    compressed.compressedSize > MAX_COMPRESSED_IMAGE_BYTES
  ) {
    throw new SafetyAssetValidationError(
      `A tömörített képfájl mérete meghaladja az engedélyezett ${formatFileSize(
        MAX_COMPRESSED_IMAGE_BYTES
      )} korlátot.`
    );
  }

  const outputFormat = resolveCompressedOutputFormat(compressed.file.type);

  const presign = await invokePresentationImagesFunction<{
    upload_url?: string;
    object_key?: string;
  }>(
    {
      action: 'create-upload-url',
      presentation_id: cleanPresentationId,
      mime_type: outputFormat.mime,
      size_bytes: compressed.compressedSize,
    },
    'Nem sikerült feltöltési URL-t igényelni a privát R2 tárhelyhez.'
  );

  const uploadUrl = typeof presign.upload_url === 'string' ? presign.upload_url.trim() : '';
  const objectKey = typeof presign.object_key === 'string' ? presign.object_key.trim() : '';
  if (!uploadUrl || !objectKey) {
    throw new SafetyAssetStorageError('Hiányos R2 feltöltési válasz érkezett a szervertől.');
  }

  let putResponse: Response;
  try {
    putResponse = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': outputFormat.mime,
      },
      body: compressed.file,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Hálózati hiba az R2 feltöltés során.';
    throw new SafetyAssetStorageError(`Közvetlen R2 feltöltési hiba: ${msg}`);
  }

  if (!putResponse.ok) {
    throw new SafetyAssetStorageError(
      `A közvetlen R2 képfeltöltés sikertelen (HTTP ${putResponse.status}).`
    );
  }

  const verification = await invokePresentationImagesFunction<{
    verified?: boolean;
    object_key?: string;
    mime_type?: string;
    size_bytes?: number;
  }>(
    {
      action: 'verify-upload',
      object_key: objectKey,
    },
    'A feltöltött képfájl szerveroldali ellenőrzése sikertelen.'
  );

  if (!verification.verified) {
    throw new SafetyAssetValidationError('A feltöltött képfájl szerveroldali ellenőrzése elutasítva.');
  }

  return {
    bucket: SAFETY_PRESENTATION_ASSETS_BUCKET,
    storage_path:
      typeof verification.object_key === 'string' && verification.object_key.trim()
        ? verification.object_key.trim()
        : objectKey,
    mime_type:
      typeof verification.mime_type === 'string' && verification.mime_type.trim()
        ? verification.mime_type.trim()
        : outputFormat.mime,
    size_bytes:
      typeof verification.size_bytes === 'number' && verification.size_bytes > 0
        ? verification.size_bytes
        : compressed.compressedSize,
    width: compressed.width,
    height: compressed.height,
  };
}

/**
 * Generates a short-lived R2 presigned GET URL (<= 300s) for displaying a private
 * presentation image owned by the authenticated active safety expert.
 */
export async function getSafetyPresentationImageUrl(
  storagePath: string
): Promise<SignedPresentationImageUrl> {
  const userId = await requireActiveExpertUserId();
  const { cleanPath } = assertOwnedStoragePath(storagePath, userId);

  const res = await invokePresentationImagesFunction<{
    signed_url?: string;
    expires_in?: number;
  }>(
    {
      action: 'create-read-url',
      mode: 'expert',
      object_key: cleanPath,
    },
    'Nem sikerült ideiglenes R2 megjelenítési URL-t generálni.'
  );

  const signedUrl = typeof res.signed_url === 'string' ? res.signed_url.trim() : '';
  if (!signedUrl) {
    throw new SafetyAssetStorageError('A szerver nem adott vissza aláírt R2 URL-t.');
  }

  const expiresIn =
    typeof res.expires_in === 'number' && res.expires_in > 0
      ? res.expires_in
      : SIGNED_URL_EXPIRES_IN_SECONDS;

  return {
    signedUrl,
    expiresIn,
  };
}

/**
 * Deletes a presentation image from private R2 (`epitotudas-media`) via the
 * `safety-presentation-images` Edge Function, which enforces ownership, active
 * share protection, and fail-closed version history protection.
 */
export async function deleteSafetyPresentationImage(storagePath: string): Promise<void> {
  const userId = await requireActiveExpertUserId();
  const { cleanPath, presentationId } = assertOwnedStoragePath(storagePath, userId);

  try {
    const presentation = await getSafetyPresentation(presentationId);
    if (presentation.owner_user_id !== userId) {
      throw new SafetyAssetPermissionError('Csak saját prezentáció képe törölhető.');
    }
  } catch (err) {
    throw toStorageError(err, 'Nem sikerült ellenőrizni a prezentáció tulajdonjogát törlés előtt.');
  }

  await invokePresentationImagesFunction<{ deleted?: boolean }>(
    {
      action: 'delete-object',
      object_key: cleanPath,
    },
    'A képfájl törlése a privát R2 tárhelyről sikertelen.'
  );
}

/**
 * Generates a short-lived (<= 60s) R2 presigned GET URL for an authenticated partner user.
 * Requires valid `shareId` and `purpose` ('view' | 'download') at runtime.
 */
export async function getPartnerSharedPresentationImageUrl(
  storagePath: string,
  shareId?: string,
  purpose?: PartnerImageReadPurpose
): Promise<PartnerSignedPresentationImageUrl> {
  await requireAuthenticatedUserId();
  const { cleanPath } = validateSafePresentationStoragePath(storagePath);

  const cleanShareId = typeof shareId === 'string' ? shareId.trim() : '';
  if (!cleanShareId || !UUID_SEGMENT_RE.test(cleanShareId)) {
    throw new SafetyAssetValidationError(
      'Partneri képeléréshez érvényes megosztás-azonosító (share_id) kötelező.'
    );
  }

  if (purpose !== 'view' && purpose !== 'download') {
    throw new SafetyAssetValidationError(
      'Partneri képeléréshez a hozzáférési cél (purpose: "view" vagy "download") kötelező.'
    );
  }

  const res = await invokePresentationImagesFunction<{
    signed_url?: string;
    expires_in?: number;
  }>(
    {
      action: 'create-read-url',
      mode: 'partner',
      object_key: cleanPath,
      share_id: cleanShareId,
      purpose,
    },
    'Nem sikerült partneri ideiglenes R2 megjelenítési URL-t generálni.'
  );

  const signedUrl = typeof res.signed_url === 'string' ? res.signed_url.trim() : '';
  if (!signedUrl) {
    throw new SafetyAssetStorageError('A szerver nem adott vissza aláírt R2 URL-t.');
  }

  const expiresIn =
    typeof res.expires_in === 'number' && res.expires_in > 0
      ? res.expires_in
      : PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS;

  return {
    signedUrl,
    expiresIn,
    expiresAt: Date.now() + expiresIn * 1000,
  };
}

/**
 * Downloads private presentation image bytes directly from R2 as a Blob
 * using a short-lived presigned GET URL (`purpose: "download"`).
 */
export async function downloadPartnerSharedPresentationImageBytes(
  storagePath: string,
  shareId?: string
): Promise<Blob> {
  const { signedUrl } = await getPartnerSharedPresentationImageUrl(
    storagePath,
    shareId,
    'download'
  );

  let resp: Response;
  try {
    resp = await fetch(signedUrl, { method: 'GET' });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Hálózati hiba az R2 képletöltés során.';
    throw new SafetyAssetStorageError(`Közvetlen R2 képletöltési hiba: ${msg}`);
  }

  if (!resp.ok) {
    throw new SafetyAssetStorageError(
      `A privát R2 képfájl letöltése sikertelen (HTTP ${resp.status}).`
    );
  }

  const blob = await resp.blob();
  if (!blob || blob.size <= 0) {
    throw new SafetyAssetStorageError('A letöltött képfájl üres vagy hiányzik.');
  }

  return blob;
}

/**
 * Generates a short-lived (<= 60s) R2 presigned GET URL for a training event's
 * frozen presentation snapshot (`mode: 'training_event'`).
 */
export async function getTrainingEventPresentationImageUrl(
  storagePath: string,
  eventId?: string
): Promise<PartnerSignedPresentationImageUrl> {
  await requireAuthenticatedUserId();
  const { cleanPath } = validateSafePresentationStoragePath(storagePath);

  const cleanEventId = typeof eventId === 'string' ? eventId.trim() : '';
  if (!cleanEventId || !UUID_SEGMENT_RE.test(cleanEventId)) {
    throw new SafetyAssetValidationError(
      'Oktatási esemény képeléréshez érvényes eseményazonosító (event_id) kötelező.'
    );
  }

  const res = await invokePresentationImagesFunction<{
    signed_url?: string;
    expires_in?: number;
  }>(
    {
      action: 'create-read-url',
      mode: 'training_event',
      object_key: cleanPath,
      event_id: cleanEventId,
    },
    'Nem sikerült az oktatási esemény prezentációs képének R2 URL-jét előállítani.'
  );

  const signedUrl = typeof res.signed_url === 'string' ? res.signed_url.trim() : '';
  if (!signedUrl) {
    throw new SafetyAssetStorageError('A szerver nem adott vissza aláírt R2 URL-t.');
  }

  const expiresIn =
    typeof res.expires_in === 'number' && res.expires_in > 0
      ? res.expires_in
      : PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS;

  return {
    signedUrl,
    expiresIn,
    expiresAt: Date.now() + expiresIn * 1000,
  };
}
