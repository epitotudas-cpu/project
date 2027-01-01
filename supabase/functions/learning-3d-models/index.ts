// Supabase Edge Function: learning-3d-models
// Tananyagszerkesztő Stúdió 3D (GLB) modellfeltöltése az ÉpítőTudás dedikált R2 bucketjébe
// (presigned PUT URL + szerveroldali GLB fejléc- és méretellenőrzéssel).

// @ts-expect-error: Deno URL import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

const MAX_MODEL_BYTES = 20 * 1024 * 1024; // 20 MB
const MIN_GLB_BYTES = 12;
const PRESIGN_EXPIRES_SECONDS = 120;
const GLB_CONTENT_TYPE = 'model/gltf-binary';
const GLB_CACHE_CONTROL = 'public, max-age=31536000, immutable';
const ALLOWED_BUCKET_NAME = 'epitotudas-3d-models';
const ALLOWED_PUBLIC_URLS = new Set([
  'https://models.epitotudas.hu',
]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OBJECT_KEY_REGEX = /^models\/(?:admin|partners)\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.glb$/i;

const DEFAULT_ALLOWED_ORIGINS = [
  'https://www.epitotudas.hu',
  'https://epitotudas.hu',
  'http://localhost:5173',
  'http://localhost:4173',
];

const ALLOWED_CLIENT_MIMES = new Set([
  '',
  'model/gltf-binary',
  'application/octet-stream',
]);

type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  publicUrl: string;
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

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function objectUri(bucketName: string, key: string): string {
  const encodedKey = key.split('/').map(awsEncode).join('/');
  return `/${awsEncode(bucketName)}/${encodedKey}`;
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

async function signingKey(secret: string, date: string): Promise<ArrayBuffer> {
  const dateKey = await hmacSha256(`AWS4${secret}`, date);
  const regionKey = await hmacSha256(dateKey, 'auto');
  const serviceKey = await hmacSha256(regionKey, 's3');
  return hmacSha256(serviceKey, 'aws4_request');
}

function amzTimestamp(epochSeconds = Math.floor(Date.now() / 1000)): {
  amzDate: string;
  dateStamp: string;
} {
  const amzDate = new Date(epochSeconds * 1000).toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

async function presignPutUrl(
  cfg: R2Config,
  key: string,
  expiresSeconds: number,
): Promise<string> {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const uri = objectUri(cfg.bucketName, key);
  const { amzDate, dateStamp } = amzTimestamp();
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const signedHeaders = 'cache-control;content-type;host;if-none-match';
  const canonicalHeaders =
    `cache-control:${GLB_CACHE_CONTROL}\n` +
    `content-type:${GLB_CONTENT_TYPE}\n` +
    `host:${host}\n` +
    `if-none-match:*\n`;

  const query: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${cfg.accessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresSeconds)],
    ['X-Amz-SignedHeaders', signedHeaders],
  ];
  query.sort((a, b) => a[0].localeCompare(b[0]));
  const canonicalQuery = query.map(([k, v]) => `${awsEncode(k)}=${awsEncode(v)}`).join('&');
  const canonicalRequest = [
    'PUT',
    uri,
    canonicalQuery,
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const signature = toHex(
    await hmacSha256(await signingKey(cfg.secretAccessKey, dateStamp), stringToSign),
  );
  return `https://${host}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

async function signedR2Request(
  cfg: R2Config,
  method: 'HEAD' | 'GET' | 'DELETE',
  key: string,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const uri = objectUri(cfg.bucketName, key);
  const url = `https://${host}${uri}`;
  const { amzDate, dateStamp } = amzTimestamp();
  const payloadHash = await sha256Hex('');
  const headersToSign: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  for (const [name, value] of Object.entries(extraHeaders)) {
    headersToSign[name.toLowerCase()] = value;
  }
  const signedHeadersList = Object.keys(headersToSign).sort();
  const canonicalHeaders = signedHeadersList
    .map((name) => `${name}:${headersToSign[name].trim()}\n`)
    .join('');
  const signedHeaders = signedHeadersList.join(';');
  const canonicalRequest = [
    method,
    uri,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    await sha256Hex(canonicalRequest),
  ].join('\n');
  const signature = toHex(
    await hmacSha256(await signingKey(cfg.secretAccessKey, dateStamp), stringToSign),
  );
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const reqHeaders = new Headers();
  for (const [name, value] of Object.entries(headersToSign)) {
    if (name !== 'host') reqHeaders.set(name, value);
  }
  reqHeaders.set('Authorization', authorization);
  return fetch(url, { method, headers: reqHeaders });
}

function decodeBase64Bytes(base64: string): Uint8Array | null {
  try {
    const clean = base64.trim();
    if (!clean || clean.length > 128) return null;
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function validateGlbHeader(
  bytes: Uint8Array,
  expectedFileSize: number,
): { ok: true } | { ok: false; error: string } {
  if (bytes.length < MIN_GLB_BYTES) {
    return { ok: false, error: 'A GLB fejléc hiányos vagy sérült.' };
  }
  // Magic bytes: 0x67 0x6C 0x54 0x46 ("glTF") -> uint32 LE = 0x46546C67
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = view.getUint32(0, true);
  if (magic !== 0x46546c67) {
    return { ok: false, error: 'Érvénytelen GLB fájl: hibás magic bytes fejléc.' };
  }
  const version = view.getUint32(4, true);
  if (version !== 2) {
    return { ok: false, error: 'Csak GLB v2 formátum támogatott.' };
  }
  const declaredLength = view.getUint32(8, true);
  if (declaredLength !== expectedFileSize) {
    return {
      ok: false,
      error: 'A GLB fejlécben megadott fájlméret nem egyezik a tényleges fájlmérettel.',
    };
  }
  return { ok: true };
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
    const bucketName = (Deno.env.get('R2_3D_BUCKET_NAME') || '').trim();
    const publicUrl = (Deno.env.get('R2_3D_PUBLIC_URL') || '').trim().replace(/\/+$/, '');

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
        error: 'A 3D modell-tárhely szerveroldali konfigurációja hiányos vagy eltérő.',
      });
    }

    const cfg: R2Config = {
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
      publicUrl,
    };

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

    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return jsonResponse(headers, 400, {
        success: false,
        error: 'Érvénytelen JSON kérés.',
      });
    }

    const partnerId = typeof body.partnerId === 'string' ? body.partnerId.trim() : '';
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
      objectPrefix = `models/partners/${partnerId}`;
    } else {
      const { data: isEditor, error: roleError } = await userClient.rpc('is_editor_role');
      if (roleError || isEditor !== true) {
        return jsonResponse(headers, 403, {
          success: false,
          error: '3D modellt csak platform szerkesztő, admin vagy jogosult partner tölthet fel.',
        });
      }
      scope = 'admin';
      objectPrefix = `models/admin/${userId}`;
    }

    const action = typeof body.action === 'string' ? body.action.trim() : 'presign';

    if (action === 'presign') {
      const fileName = typeof body.fileName === 'string' ? body.fileName.trim() : '';
      const mimeType = typeof body.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
      const fileSize = typeof body.fileSize === 'number' ? body.fileSize : Number(body.fileSize);
      const headerBase64 = typeof body.headerBase64 === 'string' ? body.headerBase64 : '';

      if (!fileName.toLowerCase().endsWith('.glb')) {
        return jsonResponse(headers, 400, {
          success: false,
          error: 'Csak .glb kiterjesztésű fájl tölthető fel.',
        });
      }

      if (!ALLOWED_CLIENT_MIMES.has(mimeType)) {
        return jsonResponse(headers, 400, {
          success: false,
          error: 'Érvénytelen MIME-típus: csak model/gltf-binary (.glb) engedélyezett.',
        });
      }

      if (!Number.isInteger(fileSize) || fileSize < MIN_GLB_BYTES) {
        return jsonResponse(headers, 400, {
          success: false,
          error: 'A GLB fájl üres vagy érvénytelen méretű.',
        });
      }

      if (fileSize > MAX_MODEL_BYTES) {
        return jsonResponse(headers, 413, {
          success: false,
          error: 'A GLB fájl mérete meghaladja a 20 MB-os korlátot.',
        });
      }

      const headerBytes = decodeBase64Bytes(headerBase64);
      if (!headerBytes) {
        return jsonResponse(headers, 400, {
          success: false,
          error: 'Hiányzó vagy érvénytelen GLB fejlécadat.',
        });
      }

      const headerCheck = validateGlbHeader(headerBytes, fileSize);
      if (!headerCheck.ok) {
        return jsonResponse(headers, 400, {
          success: false,
          error: headerCheck.error,
        });
      }

      const objectKey = `${objectPrefix}/${crypto.randomUUID()}.glb`;
      const uploadUrl = await presignPutUrl(cfg, objectKey, PRESIGN_EXPIRES_SECONDS);
      const finalUrl = `${cfg.publicUrl}/${objectKey.split('/').map(encodeURIComponent).join('/')}`;

      return jsonResponse(headers, 200, {
        success: true,
        uploadUrl,
        objectKey,
        publicUrl: finalUrl,
        contentType: GLB_CONTENT_TYPE,
        cacheControl: GLB_CACHE_CONTROL,
        expiresIn: PRESIGN_EXPIRES_SECONDS,
        scope,
      });
    }

    if (action === 'confirm') {
      const objectKey = typeof body.objectKey === 'string' ? body.objectKey.trim() : '';
      if (!OBJECT_KEY_REGEX.test(objectKey) || !objectKey.startsWith(`${objectPrefix}/`)) {
        return jsonResponse(headers, 403, {
          success: false,
          error: 'Érvénytelen vagy nem jogosult objektumazonosító.',
        });
      }

      const headRes = await signedR2Request(cfg, 'HEAD', objectKey);
      if (!headRes.ok) {
        return jsonResponse(headers, 404, {
          success: false,
          error: 'A feltöltött GLB fájl nem található a tárhelyen.',
        });
      }

      const contentLength = Number(headRes.headers.get('content-length') || '0');
      if (!Number.isInteger(contentLength) || contentLength < MIN_GLB_BYTES || contentLength > MAX_MODEL_BYTES) {
        await signedR2Request(cfg, 'DELETE', objectKey).catch(() => null);
        return jsonResponse(headers, contentLength > MAX_MODEL_BYTES ? 413 : 400, {
          success: false,
          error: 'A feltöltött fájl mérete érvénytelen (12 bájt – 20 MB között engedélyezett).',
        });
      }

      const rangeRes = await signedR2Request(cfg, 'GET', objectKey, { Range: 'bytes=0-11' });
      if (!rangeRes.ok) {
        await signedR2Request(cfg, 'DELETE', objectKey).catch(() => null);
        return jsonResponse(headers, 400, {
          success: false,
          error: 'A feltöltött GLB fájl fejléce nem ellenőrizhető.',
        });
      }

      const storedHeader = new Uint8Array(await rangeRes.arrayBuffer());
      const check = validateGlbHeader(storedHeader, contentLength);
      if (!check.ok) {
        await signedR2Request(cfg, 'DELETE', objectKey).catch(() => null);
        return jsonResponse(headers, 400, {
          success: false,
          error: check.error,
        });
      }

      const finalUrl = `${cfg.publicUrl}/${objectKey.split('/').map(encodeURIComponent).join('/')}`;
      return jsonResponse(headers, 200, {
        success: true,
        url: finalUrl,
        key: objectKey,
        mime: GLB_CONTENT_TYPE,
        size: contentLength,
        scope,
      });
    }

    return jsonResponse(headers, 400, {
      success: false,
      error: 'Ismeretlen művelet.',
    });
  } catch {
    return jsonResponse(headers, 500, {
      success: false,
      error: 'Váratlan szerverhiba történt a 3D modellfeltöltés során.',
    });
  }
});
