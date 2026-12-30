// Supabase Edge Function: learning-media
// Tananyagszerkesztő Stúdió képfeltöltése az ÉpítőTudás publikus R2 média-bucketjébe
// (platform admin/szerkesztő és jogosult partner számára).

// @ts-expect-error: Deno URL import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_BUCKET_NAME = 'epitotudas-materials';
const ALLOWED_PUBLIC_URLS = new Set([
  'https://media.epitotudas.hu',
  'https://cdn.epitotudas.hu',
]);

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.epitotudas.hu',
  'https://epitotudas.hu',
  'http://localhost:5173',
  'http://localhost:4173',
];

type ImageType = {
  mime: 'image/jpeg' | 'image/png' | 'image/webp';
  ext: 'jpg' | 'png' | 'webp';
};

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || Deno.env.get('SITE_URL') || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const allowed = new Set([...DEFAULT_ALLOWED_ORIGINS, ...configured]);
  return {
    'Access-Control-Allow-Origin': allowed.has(origin) ? origin : DEFAULT_ALLOWED_ORIGINS[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(
  headers: Record<string, string>,
  status: number,
  body: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function detectImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length < 12) return null;

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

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
    return { mime: 'image/png', ext: 'png' };
  }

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
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

function toHex(buffer: ArrayBuffer | Uint8Array): string {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return toHex(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
}

async function hmacSha256(
  key: ArrayBuffer | Uint8Array | string,
  message: string,
): Promise<ArrayBuffer> {
  const rawKey = typeof key === 'string' ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    rawKey as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(message));
}

async function uploadToR2(
  accountId: string,
  accessKeyId: string,
  secretAccessKey: string,
  bucketName: string,
  objectKey: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<Response> {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const encodedKey = objectKey
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  const canonicalUri = `/${encodeURIComponent(bucketName)}/${encodedKey}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = await sha256Hex(bytes);

  const headersToSign: Record<string, string> = {
    host,
    'content-type': contentType,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  const signedHeaders = Object.keys(headersToSign).sort();
  const canonicalHeaders = signedHeaders.map((key) => `${key}:${headersToSign[key]}\n`).join('');
  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;

  const canonicalRequest = [
    'PUT',
    canonicalUri,
    '',
    canonicalHeaders,
    signedHeaders.join(';'),
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = await hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, 'auto');
  const kService = await hmacSha256(kRegion, 's3');
  const kSigning = await hmacSha256(kService, 'aws4_request');
  const signature = toHex(await hmacSha256(kSigning, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders.join(';')}, Signature=${signature}`;

  return fetch(`https://${host}${canonicalUri}`, {
    method: 'PUT',
    headers: {
      ...headersToSign,
      Authorization: authorization,
    },
    body: bytes as BodyInit,
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  const headers = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers });
  }

  if (req.method !== 'POST') {
    return jsonResponse(headers, 405, {
      success: false,
      error: 'Nem támogatott HTTP metódus.',
    });
  }

  try {
    const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').trim();
    const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') || '').trim();
    const accountId = (Deno.env.get('R2_ACCOUNT_ID') || '').trim();
    const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') || '').trim();
    const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') || '').trim();
    const bucketName = (Deno.env.get('R2_BUCKET_NAME') || '').trim();
    const publicUrl = (Deno.env.get('R2_PUBLIC_URL') || '').trim().replace(/\/+$/, '');

    if (
      !supabaseUrl ||
      !anonKey ||
      !accountId ||
      !accessKeyId ||
      !secretAccessKey ||
      bucketName !== ALLOWED_BUCKET_NAME ||
      !ALLOWED_PUBLIC_URLS.has(publicUrl)
    ) {
      return jsonResponse(headers, 503, {
        success: false,
        error: 'A tananyag-média R2 tárhelyének szerveroldali konfigurációja hiányos vagy eltérő.',
      });
    }

    const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse(headers, 401, {
        success: false,
        error: 'Hiányzó hitelesítési token.',
      });
    }

    const authClient = createClient(supabaseUrl, anonKey);
    const { data: userData, error: authError } = await authClient.auth.getUser(token);
    const userId = userData?.user?.id;
    if (authError || !userId) {
      return jsonResponse(headers, 401, {
        success: false,
        error: 'Érvénytelen vagy lejárt munkamenet.',
      });
    }

    const form = await req.formData().catch(() => null);
    if (!form) {
      return jsonResponse(headers, 400, {
        success: false,
        error: 'Érvénytelen feltöltési kérelem.',
      });
    }

    const rawPartnerId = form.get('partner_id');
    const partnerId = typeof rawPartnerId === 'string' ? rawPartnerId.trim() : '';

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    let scope: 'admin' | 'partner';
    let objectPrefix: string;

    if (partnerId) {
      if (!UUID_REGEX.test(partnerId)) {
        return jsonResponse(headers, 400, {
          success: false,
          error: 'Érvénytelen partnerazonosító.',
        });
      }

      const { data: isContact, error: contactError } = await userClient.rpc('is_partner_contact', {
        target_partner_id: partnerId,
      });

      if (contactError || isContact !== true) {
        return jsonResponse(headers, 403, {
          success: false,
          error: 'Nincs jogosultsága ehhez a partnerfiókhoz.',
        });
      }

      scope = 'partner';
      objectPrefix = `learning/partners/${partnerId}`;
    } else {
      const { data: isEditor, error: roleError } = await userClient.rpc('is_editor_role');

      if (roleError || isEditor !== true) {
        return jsonResponse(headers, 403, {
          success: false,
          error: 'Tananyag-képet csak platform szerkesztő, admin vagy jogosult partner tölthet fel.',
        });
      }

      scope = 'admin';
      objectPrefix = `learning/admin/${userId}`;
    }

    const fileEntry = form.get('file');
    if (!(fileEntry instanceof File)) {
      return jsonResponse(headers, 400, {
        success: false,
        error: 'Hiányzó képfájl.',
      });
    }

    if (fileEntry.size <= 0) {
      return jsonResponse(headers, 400, {
        success: false,
        error: 'A képfájl üres.',
      });
    }

    if (fileEntry.size > MAX_FILE_SIZE_BYTES) {
      return jsonResponse(headers, 413, {
        success: false,
        error: 'A képfájl mérete meghaladja az 5 MB-os korlátot.',
      });
    }

    const bytes = new Uint8Array(await fileEntry.arrayBuffer());
    const detected = detectImageType(bytes);
    if (!detected) {
      return jsonResponse(headers, 400, {
        success: false,
        error: 'Csak érvényes JPEG, PNG vagy WebP képfájl tölthető fel.',
      });
    }

    const objectKey = `${objectPrefix}/${crypto.randomUUID()}.${detected.ext}`;
    const uploadResponse = await uploadToR2(
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
      objectKey,
      bytes,
      detected.mime,
    );

    if (!uploadResponse.ok) {
      return jsonResponse(headers, 502, {
        success: false,
        error: `Cloudflare R2 feltöltési hiba (HTTP ${uploadResponse.status}).`,
      });
    }

    const url = `${publicUrl}/${objectKey.split('/').map(encodeURIComponent).join('/')}`;
    return jsonResponse(headers, 200, {
      success: true,
      url,
      key: objectKey,
      mime: detected.mime,
      size: bytes.length,
      scope,
    });
  } catch {
    return jsonResponse(headers, 500, {
      success: false,
      error: 'Váratlan szerverhiba történt a képfeltöltés során.',
    });
  }
});
