import { supabase } from '../lib/supabase';
import {
  compressImageToWebP,
  detectImageMimeFromBytes,
  MAX_COMPRESSED_IMAGE_BYTES,
} from '../lib/imageCompression';

export const MAX_LEARNING_IMAGE_BYTES = MAX_COMPRESSED_IMAGE_BYTES;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface UploadLearningImageOptions {
  partnerId?: string | null;
  compress?: boolean;
}

export interface UploadedLearningImage {
  url: string;
  key: string;
  mime: string;
  size: number;
  scope: 'admin' | 'partner';
  originalSize: number;
  compressedSize: number;
}

function getLearningMediaFunctionConfig(): { url: string; anonKey: string } {
  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();
  if (!supabaseUrl || !anonKey) {
    throw new Error('Hiányzó Supabase klienskonfiguráció a médiafeltöltéshez.');
  }
  return {
    url: `${supabaseUrl}/functions/v1/learning-media`,
    anonKey,
  };
}

function mapUploadHttpError(status: number, serverError?: string): string {
  if (status === 401) {
    return serverError || 'A képfeltöltéshez érvényes bejelentkezés szükséges.';
  }
  if (status === 403) {
    return serverError || 'Nincs jogosultság a tananyag-kép feltöltéséhez.';
  }
  if (status === 413) {
    return serverError || 'A képfájl mérete meghaladja az 5 MB-os korlátot.';
  }
  return serverError || `A képfeltöltés sikertelen (HTTP ${status}).`;
}

export async function uploadLearningImage(
  file: File,
  options?: UploadLearningImageOptions,
): Promise<UploadedLearningImage> {
  if (!(file instanceof File) || file.size <= 0) {
    throw new Error('Üres vagy érvénytelen képfájl.');
  }

  if (file.type && !ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Csak JPEG, PNG vagy WebP képformátum engedélyezett.');
  }

  const headerBytes = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  const detectedMime = detectImageMimeFromBytes(headerBytes);
  if (!detectedMime) {
    throw new Error('Csak érvényes JPEG, PNG vagy WebP képfájl tölthető fel.');
  }

  const partnerId = typeof options?.partnerId === 'string' ? options.partnerId.trim() : '';
  if (partnerId && !UUID_REGEX.test(partnerId)) {
    throw new Error('Érvénytelen partnerazonosító.');
  }

  const shouldCompress = options?.compress !== false;
  let uploadFile: File = file;

  if (shouldCompress) {
    const compressed = await compressImageToWebP(file, {
      maxBytes: MAX_LEARNING_IMAGE_BYTES,
    });
    uploadFile = compressed.file;
  } else if (file.size > MAX_LEARNING_IMAGE_BYTES) {
    throw new Error('A képfájl mérete 1 bájt és 5 MB között lehet.');
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (sessionError || !accessToken) {
    throw new Error('A képfeltöltéshez aktív bejelentkezés szükséges.');
  }

  const { url, anonKey } = getLearningMediaFunctionConfig();
  const formData = new FormData();
  if (partnerId) {
    formData.append('partner_id', partnerId);
  }
  formData.append('file', uploadFile);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        apikey: anonKey,
      },
      body: formData,
    });
  } catch {
    throw new Error('Hálózati hiba történt a képfeltöltés közben.');
  }

  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  const serverError = typeof body?.error === 'string' ? body.error : undefined;

  if (!response.ok || body?.success !== true || typeof body?.url !== 'string' || typeof body?.key !== 'string') {
    throw new Error(mapUploadHttpError(response.status, serverError));
  }

  return {
    url: body.url,
    key: body.key,
    mime: typeof body.mime === 'string' ? body.mime : uploadFile.type || detectedMime,
    size: typeof body.size === 'number' ? body.size : uploadFile.size,
    scope: body.scope === 'partner' ? 'partner' : 'admin',
    originalSize: file.size,
    compressedSize: uploadFile.size,
  };
}
