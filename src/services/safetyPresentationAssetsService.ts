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

export const SAFETY_PRESENTATION_ASSETS_BUCKET = 'safety-presentation-assets';
export const SIGNED_URL_EXPIRES_IN_SECONDS = 300;
export const PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS = 60;
export const MAX_RAW_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB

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
    message = `A privát "${SAFETY_PRESENTATION_ASSETS_BUCKET}" tárhely-bucket még nincs létrehozva vagy konfigurálva.`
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

function isBucketMissingError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';
  const status =
    typeof err === 'object' && err !== null && 'statusCode' in err
      ? String((err as { statusCode?: unknown }).statusCode ?? '')
      : typeof err === 'object' && err !== null && 'status' in err
      ? String((err as { status?: unknown }).status ?? '')
      : '';

  return (
    status === '404' ||
    /bucket not found|not found.*bucket|bucket.*does not exist|no such bucket/i.test(msg)
  );
}

function isStoragePermissionError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';
  const status =
    typeof err === 'object' && err !== null && 'statusCode' in err
      ? String((err as { statusCode?: unknown }).statusCode ?? '')
      : typeof err === 'object' && err !== null && 'status' in err
      ? String((err as { status?: unknown }).status ?? '')
      : '';

  return (
    status === '401' ||
    status === '403' ||
    /row-level security|permission|not authorized|unauthorized|forbidden|access denied/i.test(msg)
  );
}

function isObjectMissingError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';
  return /object not found|file not found|no such object/i.test(msg) && !/bucket/i.test(msg);
}

function toStorageError(err: unknown, fallbackMessage: string): Error {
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

  if (isObjectMissingError(err)) {
    return new SafetyAssetStorageError('A kért képfájl nem található a privát tárhelyen.');
  }

  if (isBucketMissingError(err)) {
    return new SafetyAssetBucketNotConfiguredError();
  }

  if (isStoragePermissionError(err)) {
    return new SafetyAssetPermissionError('Nincs jogosultság a privát képfájl eléréséhez.');
  }

  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';

  return new SafetyAssetStorageError(msg || fallbackMessage);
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

function generateUniqueFileBase(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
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
 * Compresses and uploads a presentation image to the private
 * `safety-presentation-assets` bucket under `owner_user_id/presentation_id/unique.webp`.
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

  const outputFormat = resolveCompressedOutputFormat(compressed.file.type);
  const storagePath = `${userId}/${cleanPresentationId}/${generateUniqueFileBase()}.${outputFormat.ext}`;

  const { error: uploadError } = await supabase.storage
    .from(SAFETY_PRESENTATION_ASSETS_BUCKET)
    .upload(storagePath, compressed.file, {
      contentType: outputFormat.mime,
      upsert: false,
    });

  if (uploadError) {
    throw toStorageError(uploadError, 'A képfájl feltöltése a privát tárhelyre sikertelen.');
  }

  return {
    bucket: SAFETY_PRESENTATION_ASSETS_BUCKET,
    storage_path: storagePath,
    mime_type: outputFormat.mime,
    size_bytes: compressed.compressedSize,
    width: compressed.width,
    height: compressed.height,
  };
}

/**
 * Generates a short-lived signed URL (<= 300s) for displaying a private
 * presentation image owned by the authenticated active safety expert.
 */
export async function getSafetyPresentationImageUrl(
  storagePath: string
): Promise<SignedPresentationImageUrl> {
  const userId = await requireActiveExpertUserId();
  const { cleanPath } = assertOwnedStoragePath(storagePath, userId);

  const { data, error } = await supabase.storage
    .from(SAFETY_PRESENTATION_ASSETS_BUCKET)
    .createSignedUrl(cleanPath, SIGNED_URL_EXPIRES_IN_SECONDS);

  if (error) {
    throw toStorageError(error, 'Nem sikerült ideiglenes megjelenítési URL-t generálni.');
  }
  if (!data?.signedUrl) {
    throw new SafetyAssetStorageError('A tárhely nem adott vissza aláírt URL-t.');
  }

  return {
    signedUrl: data.signedUrl,
    expiresIn: SIGNED_URL_EXPIRES_IN_SECONDS,
  };
}

/**
 * Deletes a presentation image from the private `safety-presentation-assets`
 * bucket after verifying active expert status, path ownership, and presentation ownership.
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

  const { error } = await supabase.storage
    .from(SAFETY_PRESENTATION_ASSETS_BUCKET)
    .remove([cleanPath]);

  if (error) {
    throw toStorageError(error, 'A képfájl törlése a privát tárhelyről sikertelen.');
  }
}

/**
 * Generates a short-lived (60s) signed URL for an authenticated partner user.
 * Access authorization is enforced by Storage RLS (`can_partner_access_presentation_asset`).
 * Note: Once issued, a signed URL remains valid until `expiresAt` even if the share is revoked.
 */
export async function getPartnerSharedPresentationImageUrl(
  storagePath: string
): Promise<PartnerSignedPresentationImageUrl> {
  await requireAuthenticatedUserId();
  const { cleanPath } = validateSafePresentationStoragePath(storagePath);

  const { data, error } = await supabase.storage
    .from(SAFETY_PRESENTATION_ASSETS_BUCKET)
    .createSignedUrl(cleanPath, PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS);

  if (error) {
    throw toStorageError(error, 'Nem sikerült partneri ideiglenes megjelenítési URL-t generálni.');
  }
  if (!data?.signedUrl) {
    throw new SafetyAssetStorageError('A tárhely nem adott vissza aláírt URL-t.');
  }

  return {
    signedUrl: data.signedUrl,
    expiresIn: PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS,
    expiresAt: Date.now() + PARTNER_SIGNED_URL_EXPIRES_IN_SECONDS * 1000,
  };
}

/**
 * Downloads private presentation image bytes as a Blob via authenticated
 * Storage `download()`, enforcing Storage RLS on every request.
 */
export async function downloadPartnerSharedPresentationImageBytes(
  storagePath: string
): Promise<Blob> {
  await requireAuthenticatedUserId();
  const { cleanPath } = validateSafePresentationStoragePath(storagePath);

  const { data, error } = await supabase.storage
    .from(SAFETY_PRESENTATION_ASSETS_BUCKET)
    .download(cleanPath);

  if (error) {
    throw toStorageError(error, 'A privát képfájl letöltése sikertelen.');
  }
  if (!data || data.size <= 0) {
    throw new SafetyAssetStorageError('A letöltött képfájl üres vagy hiányzik.');
  }

  return data;
}
