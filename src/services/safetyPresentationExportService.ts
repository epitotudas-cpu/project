import { supabase } from '../lib/supabase';
import {
  detectImageMimeFromBytes,
  formatFileSize,
  MAX_COMPRESSED_IMAGE_BYTES,
} from '../lib/imageCompression';
import {
  getSafetyPresentation,
  listSafetyPresentationSlides,
  SafetyPresentationPermissionError,
  type SafetyPresentation,
  type SafetyPresentationSlide,
  type SafetySlideBlock,
  type SafetySlideLayoutType,
} from './safetyPresentationsService';
import {
  assertOwnedStoragePath,
  downloadPartnerSharedPresentationImageBytes,
  getSafetyPresentationImageUrl,
  SafetyAssetValidationError,
  validateSafePresentationStoragePath,
} from './safetyPresentationAssetsService';

export const MAX_EXPORT_IMAGE_BYTES = MAX_COMPRESSED_IMAGE_BYTES;
export const MAX_EXPORT_IMAGE_CONCURRENCY = 3;

const ALLOWED_EXPORT_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface PreparedExportImage {
  storagePath: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  sizeBytes: number;
  dataUri: string;
}

export interface PreparedSafetyPresentationSlide {
  slide: SafetyPresentationSlide;
  position: number;
  layoutType: SafetySlideLayoutType;
  title: string;
  blocks: SafetySlideBlock[];
  speakerNotes: string;
}

export interface PreparedSafetyPresentationExport {
  presentation: SafetyPresentation;
  version: number;
  slides: PreparedSafetyPresentationSlide[];
  imagesByPath: Record<string, PreparedExportImage>;
}

export class SafetyPresentationExportConflictError extends Error {
  constructor(
    message = 'A prezentáció verziója megváltozott az export előkészítése közben. Kérjük, próbáld meg újra.'
  ) {
    super(message);
    this.name = 'SafetyPresentationExportConflictError';
  }
}

export class SafetyPresentationExportAssetError extends Error {
  constructor(message = 'A prezentációs kép exportálásra való betöltése sikertelen.') {
    super(message);
    this.name = 'SafetyPresentationExportAssetError';
  }
}

export class SafetyPresentationExportSnapshotError extends Error {
  constructor(message = 'A megosztott prezentáció verzió-snapshot struktúrája érvénytelen.') {
    super(message);
    this.name = 'SafetyPresentationExportSnapshotError';
  }
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function validateAndEncodeImageBytes(
  storagePath: string,
  bytes: Uint8Array,
  declaredContentType?: string
): PreparedExportImage {
  const rawContentType = (declaredContentType || '').split(';')[0].trim().toLowerCase();
  if (rawContentType && !ALLOWED_EXPORT_MIMES.has(rawContentType)) {
    throw new SafetyPresentationExportAssetError(
      `Nem támogatott kép MIME-típus (${rawContentType}): ${storagePath}`
    );
  }

  if (bytes.byteLength <= 0) {
    throw new SafetyPresentationExportAssetError(`Üres képfájl érkezett: ${storagePath}`);
  }
  if (bytes.byteLength > MAX_EXPORT_IMAGE_BYTES) {
    throw new SafetyPresentationExportAssetError(
      `A képfájl mérete (${formatFileSize(bytes.byteLength)}) meghaladja az exportálható ${formatFileSize(
        MAX_EXPORT_IMAGE_BYTES
      )} korlátot: ${storagePath}`
    );
  }

  const detectedMime = detectImageMimeFromBytes(bytes);
  if (!detectedMime || !ALLOWED_EXPORT_MIMES.has(detectedMime)) {
    throw new SafetyPresentationExportAssetError(
      `A letöltött fájl nem érvényes JPEG, PNG vagy WebP kép: ${storagePath}`
    );
  }

  const base64 = uint8ArrayToBase64(bytes);
  return {
    storagePath,
    mimeType: detectedMime,
    sizeBytes: bytes.byteLength,
    dataUri: `data:${detectedMime};base64,${base64}`,
  };
}

async function fetchAndEncodePrivateImage(storagePath: string): Promise<PreparedExportImage> {
  const { signedUrl } = await getSafetyPresentationImageUrl(storagePath);

  let response: Response;
  try {
    response = await fetch(signedUrl);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Hálózati hiba a kép letöltésekor.';
    throw new SafetyPresentationExportAssetError(`Képletöltési hiba (${storagePath}): ${msg}`);
  }

  if (!response.ok) {
    throw new SafetyPresentationExportAssetError(
      `A privát kép letöltése sikertelen (${response.status}): ${storagePath}`
    );
  }

  const buffer = await response.arrayBuffer();
  return validateAndEncodeImageBytes(
    storagePath,
    new Uint8Array(buffer),
    response.headers.get('content-type') || undefined
  );
}

async function downloadAndEncodePartnerImage(
  storagePath: string,
  shareId: string
): Promise<PreparedExportImage> {
  const blob = await downloadPartnerSharedPresentationImageBytes(storagePath, shareId);
  const buffer = await blob.arrayBuffer();
  return validateAndEncodeImageBytes(storagePath, new Uint8Array(buffer), blob.type || undefined);
}

async function resolveImagesWithBoundedConcurrency(
  uniquePaths: string[],
  loader: (storagePath: string) => Promise<PreparedExportImage>
): Promise<Record<string, PreparedExportImage>> {
  const result: Record<string, PreparedExportImage> = {};
  if (uniquePaths.length === 0) return result;

  let cursor = 0;
  const workerCount = Math.min(MAX_EXPORT_IMAGE_CONCURRENCY, uniquePaths.length);

  const workers = Array.from({ length: workerCount }, async () => {
    while (cursor < uniquePaths.length) {
      const idx = cursor;
      cursor += 1;
      const path = uniquePaths[idx];
      result[path] = await loader(path);
    }
  });

  await Promise.all(workers);
  return result;
}

/**
 * Loads and validates an export-ready presentation snapshot for PPTX/PDF exporters:
 * 1. Loads own presentation & slides via existing RLS-enforced services.
 * 2. Re-queries presentation to detect concurrent version changes.
 * 3. Sorts slides ascending by `position`.
 * 4. Deduplicates and resolves private `storage_path` images into memory-only Data URIs.
 */
export async function prepareSafetyPresentationExport(
  presentationId: string
): Promise<PreparedSafetyPresentationExport> {
  const cleanPresentationId = (presentationId || '').trim();
  if (!cleanPresentationId) {
    throw new SafetyAssetValidationError('Érvénytelen prezentáció-azonosító az exporthoz.');
  }

  const initialPresentation = await getSafetyPresentation(cleanPresentationId);
  const rawSlides = await listSafetyPresentationSlides(cleanPresentationId);
  const verifiedPresentation = await getSafetyPresentation(cleanPresentationId);

  if (initialPresentation.version !== verifiedPresentation.version) {
    throw new SafetyPresentationExportConflictError(
      `A prezentáció verziója megváltozott betöltés közben (v${initialPresentation.version} -> v${verifiedPresentation.version}).`
    );
  }

  const sortedSlides = [...rawSlides].sort((a, b) => a.position - b.position);

  const uniquePathSet = new Set<string>();
  const uniquePaths: string[] = [];

  for (const slide of sortedSlides) {
    const blocks = Array.isArray(slide.blocks) ? slide.blocks : [];
    for (const block of blocks) {
      if (block.type !== 'image') continue;
      const storagePath = typeof block.storage_path === 'string' ? block.storage_path.trim() : '';
      const assetId = typeof block.asset_id === 'string' ? block.asset_id.trim() : '';

      if (!storagePath && assetId) {
        throw new SafetyPresentationExportAssetError(
          `A(z) "${slide.title}" dia csak asset_id (${assetId}) hivatkozást tartalmaz, amely nem oldható fel az export során.`
        );
      }
      if (!storagePath) {
        throw new SafetyAssetValidationError(
          `A(z) "${slide.title}" dia képblokkjából hiányzik a privát storage_path.`
        );
      }

      const { cleanPath } = assertOwnedStoragePath(
        storagePath,
        verifiedPresentation.owner_user_id
      );

      if (!uniquePathSet.has(cleanPath)) {
        uniquePathSet.add(cleanPath);
        uniquePaths.push(cleanPath);
      }
    }
  }

  const imagesByPath = await resolveImagesWithBoundedConcurrency(
    uniquePaths,
    fetchAndEncodePrivateImage
  );

  const preparedSlides: PreparedSafetyPresentationSlide[] = sortedSlides.map((slide) => ({
    slide,
    position: slide.position,
    layoutType: slide.layout_type,
    title: slide.title,
    blocks: Array.isArray(slide.blocks) ? slide.blocks : [],
    speakerNotes: slide.speaker_notes || '',
  }));

  return {
    presentation: verifiedPresentation,
    version: verifiedPresentation.version,
    slides: preparedSlides,
    imagesByPath,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSharedVersionSnapshot(
  rpcPayload: unknown
): { presentation: SafetyPresentation; slides: SafetyPresentationSlide[]; version: number } {
  if (!isPlainObject(rpcPayload)) {
    throw new SafetyPresentationExportSnapshotError();
  }

  const rawSnapshot = rpcPayload.version_snapshot;
  if (!isPlainObject(rawSnapshot)) {
    throw new SafetyPresentationExportSnapshotError(
      'A megosztási válaszból hiányzik a verzió-snapshot.'
    );
  }

  const rawPres = rawSnapshot.presentation;
  if (
    !isPlainObject(rawPres) ||
    typeof rawPres.id !== 'string' ||
    !rawPres.id.trim() ||
    typeof rawPres.title !== 'string' ||
    !rawPres.title.trim()
  ) {
    throw new SafetyPresentationExportSnapshotError(
      'A megosztott prezentáció metaadatai hiányosak vagy érvénytelenek.'
    );
  }

  const rawSlides = rawSnapshot.slides;
  if (!Array.isArray(rawSlides)) {
    throw new SafetyPresentationExportSnapshotError(
      'A megosztott prezentáció diái érvénytelen formátumúak.'
    );
  }

  for (const slide of rawSlides) {
    if (
      !isPlainObject(slide) ||
      typeof slide.title !== 'string' ||
      typeof slide.layout_type !== 'string' ||
      typeof slide.position !== 'number' ||
      !Array.isArray(slide.blocks)
    ) {
      throw new SafetyPresentationExportSnapshotError(
        'A megosztott prezentáció egyik diájának szerkezete érvénytelen.'
      );
    }
  }

  const rpcVersion = rpcPayload.presentation_version;
  const presVersion =
    typeof rpcVersion === 'number' && Number.isInteger(rpcVersion) && rpcVersion >= 1
      ? rpcVersion
      : typeof rawPres.version === 'number' && Number.isInteger(rawPres.version) && rawPres.version >= 1
      ? rawPres.version
      : 1;

  const presentation = {
    ...(rawPres as unknown as SafetyPresentation),
    version: presVersion,
  };

  return {
    presentation,
    slides: rawSlides as unknown as SafetyPresentationSlide[],
    version: presVersion,
  };
}

/**
 * Loads and validates an export-ready presentation snapshot for an authorized
 * partner user via the server-side `get_partner_shared_presentation_download` RPC.
 * Resolves private images using authenticated Storage `download()` into Data URIs.
 */
export async function preparePartnerSharedPresentationExport(
  shareId: string
): Promise<PreparedSafetyPresentationExport> {
  const cleanShareId = (shareId || '').trim();
  if (!cleanShareId) {
    throw new SafetyAssetValidationError('Érvénytelen megosztás-azonosító az exporthoz.');
  }

  const { data, error } = await supabase.rpc('get_partner_shared_presentation_download', {
    p_share_id: cleanShareId,
  });

  if (error) {
    const msg = error.message || '';
    if (
      error.code === '42501' ||
      /nem érhető el|lejárt|visszavont|nincs engedélyezve|munkamenet szükséges|permission|not authorized/i.test(
        msg
      )
    ) {
      throw new SafetyPresentationPermissionError(
        msg || 'Nincs jogosultság a megosztott prezentáció letöltéséhez.'
      );
    }
    throw new Error(msg || 'A megosztott prezentáció letöltési előkészítése sikertelen.');
  }

  const { presentation, slides: rawSlides, version } = parseSharedVersionSnapshot(data);
  const sortedSlides = [...rawSlides].sort((a, b) => a.position - b.position);

  const uniquePathSet = new Set<string>();
  const uniquePaths: string[] = [];

  for (const slide of sortedSlides) {
    for (const block of slide.blocks) {
      if (!block || typeof block !== 'object' || block.type !== 'image') continue;
      const storagePath = typeof block.storage_path === 'string' ? block.storage_path.trim() : '';
      const assetId = typeof block.asset_id === 'string' ? block.asset_id.trim() : '';

      if (!storagePath && assetId) {
        throw new SafetyPresentationExportAssetError(
          `A(z) "${slide.title}" dia csak asset_id (${assetId}) hivatkozást tartalmaz, amely nem oldható fel az export során.`
        );
      }
      if (!storagePath) {
        throw new SafetyAssetValidationError(
          `A(z) "${slide.title}" dia képblokkjából hiányzik a privát storage_path.`
        );
      }

      const { cleanPath } = validateSafePresentationStoragePath(storagePath);

      if (!uniquePathSet.has(cleanPath)) {
        uniquePathSet.add(cleanPath);
        uniquePaths.push(cleanPath);
      }
    }
  }

  const imagesByPath = await resolveImagesWithBoundedConcurrency(uniquePaths, (path) =>
    downloadAndEncodePartnerImage(path, cleanShareId)
  );

  const preparedSlides: PreparedSafetyPresentationSlide[] = sortedSlides.map((slide) => ({
    slide,
    position: slide.position,
    layoutType: slide.layout_type,
    title: slide.title,
    blocks: Array.isArray(slide.blocks) ? slide.blocks : [],
    speakerNotes: slide.speaker_notes || '',
  }));

  return {
    presentation,
    version,
    slides: preparedSlides,
    imagesByPath,
  };
}
