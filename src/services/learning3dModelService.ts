import { supabase } from '../lib/supabase';

export const MAX_LEARNING_3D_MODEL_BYTES = 20 * 1024 * 1024; // 20 MB
const MIN_GLB_BYTES = 12;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_CLIENT_MIMES = new Set(['', 'model/gltf-binary', 'application/octet-stream']);

export interface UploadLearning3dModelOptions {
  partnerId?: string | null;
}

export interface UploadedLearning3dModel {
  url: string;
  key: string;
  mime: string;
  size: number;
  scope: 'admin' | 'partner';
}

async function invokeLearning3dModelsFunction(
  payload: Record<string, unknown>,
  networkErrorMessage: string,
): Promise<Record<string, unknown>> {
  let result: { data: unknown; error: unknown };
  try {
    result = await supabase.functions.invoke('learning-3d-models', {
      body: payload,
    });
  } catch {
    throw new Error(networkErrorMessage);
  }
  const { data, error } = result;
  if (error) {
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.status === 'number') {
      const errBody = (await ctx.json().catch(() => ({}))) as Record<string, unknown>;
      const serverError = typeof errBody?.error === 'string' ? errBody.error : undefined;
      throw new Error(mapHttpError(ctx.status, serverError));
    }
    const msg = error instanceof Error ? error.message : '';
    throw new Error(msg || networkErrorMessage);
  }
  return (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
}

export function validateGlbHeaderClient(bytes: Uint8Array, expectedSize: number): string | null {
  if (bytes.length < MIN_GLB_BYTES) {
    return 'A fájl túl rövid vagy sérült GLB fájl.';
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    return 'Érvénytelen GLB fájl: hibás magic bytes fejléc (csak bináris .glb engedélyezett).';
  }
  const version = view.getUint32(4, true);
  if (version !== 2) {
    return 'Csak GLB v2 formátum támogatott.';
  }
  const declaredLength = view.getUint32(8, true);
  if (declaredLength !== expectedSize) {
    return 'A GLB fejlécben megadott fájlméret nem egyezik a fájl tényleges méretével.';
  }
  return null;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function mapHttpError(status: number, serverError?: string): string {
  if (status === 401) {
    return serverError || 'A 3D modell feltöltéséhez érvényes bejelentkezés szükséges.';
  }
  if (status === 403) {
    return serverError || 'Nincs jogosultság 3D modell feltöltéséhez.';
  }
  if (status === 413) {
    return serverError || 'A GLB fájl mérete meghaladja a 20 MB-os korlátot.';
  }
  return serverError || `A 3D modell feltöltése sikertelen (HTTP ${status}).`;
}

export async function uploadLearning3dModel(
  file: File,
  options?: UploadLearning3dModelOptions,
): Promise<UploadedLearning3dModel> {
  if (!(file instanceof File) || file.size <= 0) {
    throw new Error('Üres vagy érvénytelen 3D modellfájl.');
  }

  if (!file.name.toLowerCase().endsWith('.glb')) {
    throw new Error('Csak .glb kiterjesztésű bináris 3D modell tölthető fel.');
  }

  const normalizedMime = (file.type || '').trim().toLowerCase();
  if (!ALLOWED_CLIENT_MIMES.has(normalizedMime)) {
    throw new Error('Érvénytelen MIME-típus: csak model/gltf-binary (.glb) engedélyezett.');
  }

  if (file.size > MAX_LEARNING_3D_MODEL_BYTES) {
    throw new Error('A GLB fájl mérete nem haladhatja meg a 20 MB-os korlátot.');
  }

  const partnerId = typeof options?.partnerId === 'string' ? options.partnerId.trim() : '';
  if (partnerId && !UUID_REGEX.test(partnerId)) {
    throw new Error('Érvénytelen partnerazonosító.');
  }

  const headerBytes = new Uint8Array(await file.slice(0, MIN_GLB_BYTES).arrayBuffer());
  const headerError = validateGlbHeaderClient(headerBytes, file.size);
  if (headerError) {
    throw new Error(headerError);
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;
  if (sessionError || !accessToken) {
    throw new Error('A 3D modell feltöltéséhez aktív bejelentkezés szükséges.');
  }

  const presignBody = await invokeLearning3dModelsFunction(
    {
      action: 'presign',
      fileName: file.name,
      mimeType: normalizedMime || 'model/gltf-binary',
      fileSize: file.size,
      headerBase64: bytesToBase64(headerBytes),
      ...(partnerId ? { partnerId } : {}),
    },
    'Hálózati hiba történt a feltöltési kérelem előkészítésekor.',
  );
  if (
    presignBody?.success !== true ||
    typeof presignBody?.uploadUrl !== 'string' ||
    typeof presignBody?.objectKey !== 'string'
  ) {
    const serverError = typeof presignBody?.error === 'string' ? presignBody.error : undefined;
    throw new Error(serverError || 'A 3D modell feltöltése sikertelen.');
  }

  let r2Response: Response;
  try {
    r2Response = await fetch(presignBody.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': typeof presignBody.contentType === 'string' ? presignBody.contentType : 'model/gltf-binary',
        'Cache-Control':
          typeof presignBody.cacheControl === 'string'
            ? presignBody.cacheControl
            : 'public, max-age=31536000, immutable',
        'If-None-Match': '*',
      },
      body: file,
    });
  } catch {
    throw new Error('Hálózati hiba történt a GLB fájl tárhelyre történő feltöltése közben.');
  }

  if (!r2Response.ok) {
    throw new Error(`A 3D modell tárhelyre történő feltöltése sikertelen (HTTP ${r2Response.status}).`);
  }

  const confirmBody = await invokeLearning3dModelsFunction(
    {
      action: 'confirm',
      objectKey: presignBody.objectKey,
      ...(partnerId ? { partnerId } : {}),
    },
    'Hálózati hiba történt a feltöltött GLB fájl ellenőrzésekor.',
  );
  if (
    confirmBody?.success !== true ||
    typeof confirmBody?.url !== 'string' ||
    typeof confirmBody?.key !== 'string'
  ) {
    const serverError = typeof confirmBody?.error === 'string' ? confirmBody.error : undefined;
    throw new Error(serverError || 'A 3D modell feltöltése sikertelen.');
  }

  return {
    url: confirmBody.url,
    key: confirmBody.key,
    mime: typeof confirmBody.mime === 'string' ? confirmBody.mime : 'model/gltf-binary',
    size: typeof confirmBody.size === 'number' ? confirmBody.size : file.size,
    scope: confirmBody.scope === 'partner' ? 'partner' : 'admin',
  };
}
