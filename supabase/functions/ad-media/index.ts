// Supabase Edge Function: ad-media
// Biztonságos reklámmédia-feltöltés (kép, GIF, videó) a Cloudflare R2 `media` bucket `ads/` prefixe alá.

// @ts-expect-error: Deno URL import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';

declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB (JPEG, PNG, WebP, GIF)
const MAX_VIDEO_SIZE_BYTES = 20 * 1024 * 1024; // 20 MB (MP4, WebM)
const MAX_MULTIPART_OVERHEAD_BYTES = 1024 * 1024; // 1 MB multipart form-data overhead
const MAX_REQUEST_SIZE_BYTES = MAX_VIDEO_SIZE_BYTES + MAX_MULTIPART_OVERHEAD_BYTES;

const ALLOWED_PLACEMENT_KEYS = new Set([
  'top_banner',
  'in_feed',
  'sidebar',
  'footer_banner',
  'tile_ad',
]);

const MP4_BRANDS = new Set([
  'isom',
  'iso2',
  'iso5',
  'iso6',
  'mp41',
  'mp42',
  'avc1',
  'M4V ',
  'MSNV',
  'dash',
]);

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.epitotudas.hu',
  'https://epitotudas.hu',
  'http://localhost:5173',
  'http://localhost:4173',
];

function getCorsHeaders(req: Request): Record<string, string> {
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || Deno.env.get('SITE_URL') || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowed = new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
  const origin = req.headers.get('origin') || '';
  const allowOrigin = allowed.has(origin) ? origin : DEFAULT_ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(
  corsHeaders: Record<string, string>,
  status: number,
  payload: Record<string, unknown>
): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

type DetectedMedia =
  | { kind: 'image'; mime: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif'; ext: 'jpg' | 'png' | 'webp' | 'gif' }
  | { kind: 'video'; mime: 'video/mp4' | 'video/webm'; ext: 'mp4' | 'webm' };

function readEbmlVint(
  bytes: Uint8Array,
  offset: number,
  maskMarker: boolean,
  maxWidth = 8,
): { value: number; nextOffset: number } | null {
  if (offset < 0 || offset >= bytes.length) return null;
  const first = bytes[offset];
  if (first === 0) return null;

  let width = 1;
  let mask = 0x80;
  while (width <= maxWidth && (first & mask) === 0) {
    width += 1;
    mask >>= 1;
  }
  if (width > maxWidth || offset + width > bytes.length) return null;

  let value = maskMarker ? first & (mask - 1) : first;
  for (let i = 1; i < width; i += 1) {
    value = value * 256 + bytes[offset + i];
  }
  return { value, nextOffset: offset + width };
}

function isWebmEbmlContainer(bytes: Uint8Array): boolean {
  // EBML Header ID: 1A 45 DF A3
  if (bytes.length < 6) return false;
  if (bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) {
    return false;
  }

  const headerSize = readEbmlVint(bytes, 4, true, 8);
  if (!headerSize || headerSize.value <= 0) return false;

  const headerEnd = Math.min(bytes.length, headerSize.nextOffset + headerSize.value);
  let pos = headerSize.nextOffset;

  while (pos < headerEnd) {
    const id = readEbmlVint(bytes, pos, false, 4);
    if (!id) return false;
    const size = readEbmlVint(bytes, id.nextOffset, true, 8);
    if (!size) return false;

    const dataStart = size.nextOffset;
    const dataEnd = dataStart + size.value;
    if (dataEnd > headerEnd) return false;

    // EBML DocType element ID: 0x42 0x82
    if (id.value === 0x4282) {
      const rawDocType = new TextDecoder('ascii').decode(bytes.subarray(dataStart, dataEnd));
      const docType = rawDocType.replace(/\0+$/, '');
      return docType === 'webm';
    }

    pos = dataEnd;
  }

  return false;
}

export function detectAdMediaType(bytes: Uint8Array): DetectedMedia | null {
  if (bytes.length < 12) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { kind: 'image', mime: 'image/png', ext: 'png' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  }

  // GIF: GIF87a or GIF89a
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { kind: 'image', mime: 'image/gif', ext: 'gif' };
  }

  // WebM (EBML header + DocType === "webm")
  if (isWebmEbmlContainer(bytes)) {
    return { kind: 'video', mime: 'video/webm', ext: 'webm' };
  }

  // MP4: ....ftyp<brand>
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (MP4_BRANDS.has(brand)) {
      return { kind: 'video', mime: 'video/mp4', ext: 'mp4' };
    }
  }

  return null;
}

export function isClientMimeCompatible(clientMime: string, detectedMime: DetectedMedia['mime']): boolean {
  const normalized = clientMime.split(';')[0].trim().toLowerCase();
  if (!normalized || normalized === 'application/octet-stream') {
    return true;
  }
  if (detectedMime === 'image/jpeg' && normalized === 'image/jpg') {
    return true;
  }
  return normalized === detectedMime;
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return toHex(hash);
}

async function hmacSha256(key: ArrayBuffer | Uint8Array | string, msg: string): Promise<ArrayBuffer> {
  const rawKey = typeof key === 'string' ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(msg));
}

interface AdR2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
}

function getAdR2Config(): AdR2Config | null {
  const accountId = (Deno.env.get('R2_ACCOUNT_ID') || '').trim();
  const accessKeyId = (Deno.env.get('R2_AD_ACCESS_KEY_ID') || '').trim();
  const secretAccessKey = (Deno.env.get('R2_AD_SECRET_ACCESS_KEY') || '').trim();
  const bucketName = (Deno.env.get('R2_AD_BUCKET_NAME') || '').trim();
  const publicUrl = (Deno.env.get('R2_AD_PUBLIC_URL') || '').trim().replace(/\/+$/, '');

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !publicUrl) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, bucketName, publicUrl };
}

async function signedR2Put(
  cfg: AdR2Config,
  objectKey: string,
  body: Uint8Array,
  contentType: string
): Promise<Response> {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const encodedKey = objectKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const canonicalUri = `/${encodeURIComponent(cfg.bucketName)}/${encodedKey}`;
  const url = `https://${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';

  const payloadHash = await sha256Hex(body);
  const headersToSign: Record<string, string> = {
    'content-type': contentType,
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headersToSign[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = await hmacSha256(`AWS4${cfg.secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return await fetch(url, {
    method: 'PUT',
    headers: {
      ...headersToSign,
      Authorization: authorization,
    },
    body: body as BodyInit,
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(corsHeaders, 405, { success: false, error: 'Nem támogatott HTTP metódus.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

  if (!supabaseUrl || !anonKey) {
    return jsonResponse(corsHeaders, 500, {
      success: false,
      error: 'Szerveroldali Supabase konfiguráció hiányos.',
    });
  }

  const r2Config = getAdR2Config();
  if (!r2Config) {
    return jsonResponse(corsHeaders, 503, {
      success: false,
      error: 'A reklámmédia Cloudflare R2 konfigurációja hiányos a szerveren.',
    });
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse(corsHeaders, 401, { success: false, error: 'Hiányzó hitelesítési token.' });
    }

    const authClient = createClient(supabaseUrl, anonKey);
    const { data: userData, error: userError } = await authClient.auth.getUser(token);
    if (userError || !userData?.user) {
      return jsonResponse(corsHeaders, 401, {
        success: false,
        error: 'Érvénytelen vagy lejárt munkamenet.',
      });
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const { data: isAdmin, error: roleError } = await userClient.rpc('is_admin_role');
    if (roleError || !isAdmin) {
      return jsonResponse(corsHeaders, 403, {
        success: false,
        error: 'Nincs adminisztrátori jogosultság reklámmédia feltöltéséhez.',
      });
    }

    const rawContentLength = req.headers.get('content-length');
    if (rawContentLength !== null) {
      const trimmedContentLength = rawContentLength.trim();
      if (/^\d+$/.test(trimmedContentLength)) {
        const contentLength = Number(trimmedContentLength);
        if (contentLength > 0 && contentLength > MAX_REQUEST_SIZE_BYTES) {
          return jsonResponse(corsHeaders, 400, {
            success: false,
            error: 'A feltöltött kérés mérete meghaladja a megengedett határt (max. 20 MB).',
          });
        }
      }
    }

    const form = await req.formData().catch(() => null);
    if (!form) {
      return jsonResponse(corsHeaders, 400, {
        success: false,
        error: 'Érvénytelen feltöltési kérelem (multipart/form-data szükséges).',
      });
    }

    const placementKey = String(form.get('placementKey') || '').trim();
    if (!ALLOWED_PLACEMENT_KEYS.has(placementKey)) {
      return jsonResponse(corsHeaders, 400, {
        success: false,
        error: 'Érvénytelen vagy nem támogatott placementKey.',
      });
    }

    const fileEntry = form.get('file');
    if (!(fileEntry instanceof File)) {
      return jsonResponse(corsHeaders, 400, { success: false, error: 'Hiányzó médiafájl.' });
    }

    if (fileEntry.size <= 0) {
      return jsonResponse(corsHeaders, 400, { success: false, error: 'Üres fájl nem tölthető fel.' });
    }

    if (fileEntry.size > MAX_VIDEO_SIZE_BYTES) {
      return jsonResponse(corsHeaders, 400, {
        success: false,
        error: 'A feltöltött fájl meghaladja a maximális 20 MB-os méretkorlátot.',
      });
    }

    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    if (bytes.length <= 0) {
      return jsonResponse(corsHeaders, 400, { success: false, error: 'Üres fájl nem tölthető fel.' });
    }

    const detected = detectAdMediaType(bytes);
    if (!detected) {
      return jsonResponse(corsHeaders, 400, {
        success: false,
        error: 'Csak érvényes JPEG, PNG, WebP, GIF, MP4 vagy WebM fájl tölthető fel.',
      });
    }

    if (!isClientMimeCompatible(fileEntry.type || '', detected.mime)) {
      return jsonResponse(corsHeaders, 400, {
        success: false,
        error: 'A fájl MIME-típusa nem egyezik a tényleges fájltartalommal.',
      });
    }

    const maxAllowedBytes =
      detected.kind === 'video' ? MAX_VIDEO_SIZE_BYTES : MAX_IMAGE_SIZE_BYTES;
    if (bytes.length > maxAllowedBytes) {
      return jsonResponse(corsHeaders, 400, {
        success: false,
        error:
          detected.kind === 'video'
            ? 'A videófájl mérete legfeljebb 20 MB lehet.'
            : 'A kép vagy GIF mérete legfeljebb 5 MB lehet.',
      });
    }

    const objectKey = `ads/${placementKey}/${crypto.randomUUID()}.${detected.ext}`;
    const r2Resp = await signedR2Put(r2Config, objectKey, bytes, detected.mime);

    if (!r2Resp.ok) {
      return jsonResponse(corsHeaders, 502, {
        success: false,
        error: `Cloudflare R2 feltöltési hiba (HTTP ${r2Resp.status}).`,
      });
    }

    return jsonResponse(corsHeaders, 200, {
      success: true,
      url: `${r2Config.publicUrl}/${objectKey}`,
      key: objectKey,
      mime: detected.mime,
      size: bytes.length,
    });
  } catch (err: unknown) {
    console.error('ad-media error:', err);
    return jsonResponse(corsHeaders, 500, {
      success: false,
      error: 'Váratlan szerverhiba a reklámmédia feltöltése során.',
    });
  }
});
