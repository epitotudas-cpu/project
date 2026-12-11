// Supabase Edge Function: safety-presentation-images
// Privát Cloudflare R2 (epitotudas-media) prezentációs képműveletek:
// kizárólag szerveroldali jogosultság-ellenőrzés és rövid élettartamú S3 Presigned URL kiadás.
// Fájlbájtok NEM haladhatnak át ezen a függvényen a böngésző és az R2 között.

// @ts-expect-error: Deno URL import
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';

declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

const MAX_COMPRESSED_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
const UPLOAD_URL_EXPIRES_SECONDS = 120;
const EXPERT_READ_URL_EXPIRES_SECONDS = 300;
const PARTNER_READ_URL_EXPIRES_SECONDS = 60;
const VERSION_HISTORY_PAGE_SIZE = 500;

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_FILENAME_REGEX = /^[a-z0-9_-]+\.(webp|png|jpe?g)$/i;

const MIME_TO_EXT: Record<string, 'webp' | 'png' | 'jpg'> = {
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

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
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

function detectImageType(
  bytes: Uint8Array
): { mime: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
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
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const hash = await crypto.subtle.digest('SHA-256', bytes as BufferSource);
  return toHex(hash);
}

async function hmacSha256(
  key: ArrayBuffer | Uint8Array | string,
  msg: string
): Promise<ArrayBuffer> {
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

interface PrivateR2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
}

function getPrivateR2Config(): PrivateR2Config | null {
  const accountId = (Deno.env.get('R2_ACCOUNT_ID') || '').trim();
  const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') || '').trim();
  const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') || '').trim();
  const bucketName = (Deno.env.get('R2_PRIVATE_BUCKET_NAME') || 'epitotudas-media').trim();

  if (!accountId || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }
  return { accountId, accessKeyId, secretAccessKey, bucketName };
}

function encodeR2ObjectUri(bucketName: string, objectKey: string): string {
  const encodedKey = objectKey
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  return `/${encodeURIComponent(bucketName)}/${encodedKey}`;
}

async function deriveSigningKey(
  secretAccessKey: string,
  dateStamp: string,
  region = 'auto',
  service = 's3'
): Promise<ArrayBuffer> {
  const kDate = await hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = await hmacSha256(kDate, region);
  const kService = await hmacSha256(kRegion, service);
  return await hmacSha256(kService, 'aws4_request');
}

async function createPresignedR2Url(
  cfg: PrivateR2Config,
  method: 'PUT' | 'GET',
  objectKey: string,
  expiresInSeconds: number
): Promise<string> {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = encodeR2ObjectUri(cfg.bucketName, objectKey);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;

  const queryParams: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${cfg.accessKeyId}/${credentialScope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expiresInSeconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ];
  queryParams.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  const canonicalQuery = queryParams
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const canonicalRequest = [
    method,
    canonicalUri,
    canonicalQuery,
    `host:${host}\n`,
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    await sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = await deriveSigningKey(cfg.secretAccessKey, dateStamp, region, service);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  return `https://${host}${canonicalUri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

async function signedR2Request(
  cfg: PrivateR2Config,
  method: 'HEAD' | 'GET' | 'DELETE',
  objectKey: string,
  extraHeaders?: Record<string, string>
): Promise<Response> {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = encodeR2ObjectUri(cfg.bucketName, objectKey);
  const url = `https://${host}${canonicalUri}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const region = 'auto';
  const service = 's3';
  const payloadHash = await sha256Hex('');

  const headersToSign: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      headersToSign[k.toLowerCase()] = v;
    }
  }

  const sortedHeaderKeys = Object.keys(headersToSign).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headersToSign[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    method,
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

  const signingKey = await deriveSigningKey(cfg.secretAccessKey, dateStamp, region, service);
  const signature = toHex(await hmacSha256(signingKey, stringToSign));

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return await fetch(url, {
    method,
    headers: {
      ...headersToSign,
      Authorization: authorization,
    },
  });
}

function validatePresentationObjectKey(
  rawKey: string
): { cleanKey: string; ownerId: string; presentationId: string; fileName: string } | null {
  const cleanKey = (rawKey || '').trim();
  if (
    !cleanKey ||
    cleanKey.startsWith('/') ||
    cleanKey.endsWith('/') ||
    cleanKey.includes('..') ||
    cleanKey.includes('\\') ||
    cleanKey.includes('//') ||
    cleanKey.includes('?') ||
    cleanKey.includes('#') ||
    /^(https?:)?\/\//i.test(cleanKey) ||
    /^data:/i.test(cleanKey)
  ) {
    return null;
  }

  const parts = cleanKey.split('/');
  if (parts.length !== 3) return null;

  const [ownerId, presentationId, fileName] = parts;
  if (!UUID_REGEX.test(ownerId) || !UUID_REGEX.test(presentationId)) return null;
  if (!SAFE_FILENAME_REGEX.test(fileName)) return null;

  return { cleanKey, ownerId, presentationId, fileName };
}

function snapshotReferencesObjectKey(snapshot: unknown, objectKey: string): boolean {
  if (!snapshot || typeof snapshot !== 'object') return false;
  const slides = (snapshot as { slides?: unknown }).slides;
  if (!Array.isArray(slides)) return false;

  for (const slide of slides) {
    if (!slide || typeof slide !== 'object') return false;
    const blocks = (slide as { blocks?: unknown }).blocks;
    if (!Array.isArray(blocks)) return false;

    for (const block of blocks) {
      if (
        block &&
        typeof block === 'object' &&
        (block as { type?: unknown }).type === 'image' &&
        String((block as { storage_path?: unknown }).storage_path || '').trim() === objectKey
      ) {
        return true;
      }
    }
  }

  return false;
}

function isSnapshotStructureValid(snapshot: unknown): boolean {
  if (!snapshot || typeof snapshot !== 'object') return false;
  const slides = (snapshot as { slides?: unknown }).slides;
  if (!Array.isArray(slides)) return false;
  for (const slide of slides) {
    if (!slide || typeof slide !== 'object') return false;
    const blocks = (slide as { blocks?: unknown }).blocks;
    if (!Array.isArray(blocks)) return false;
  }
  return true;
}

Deno.serve(async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse(corsHeaders, 405, {
      success: false,
      error: 'Kizárólag POST JSON kérés engedélyezett.',
    });
  }

  const contentType = (req.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/json')) {
    return jsonResponse(corsHeaders, 400, {
      success: false,
      error: 'Fájlbájtok nem küldhetők a függvényen keresztül; kizárólag application/json engedélyezett.',
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';
  if (!supabaseUrl || !serviceRoleKey || !anonKey) {
    return jsonResponse(corsHeaders, 500, {
      success: false,
      error: 'Szerveroldali Supabase konfiguráció hiányos.',
    });
  }

  const r2Config = getPrivateR2Config();
  if (!r2Config) {
    return jsonResponse(corsHeaders, 503, {
      success: false,
      error: 'A privát Cloudflare R2 tárhely konfigurációja hiányos a szerveren.',
    });
  }

  try {
    const authHeader = req.headers.get('Authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    if (!token) {
      return jsonResponse(corsHeaders, 401, {
        success: false,
        error: 'Hiányzó hitelesítési token.',
      });
    }

    const authClient = createClient(supabaseUrl, anonKey);
    const { data: userData, error: userError } = await authClient.auth.getUser(token);
    const callingUserId = userData?.user?.id;
    if (userError || !callingUserId) {
      return jsonResponse(corsHeaders, 401, {
        success: false,
        error: 'Érvénytelen vagy lejárt munkamenet.',
      });
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey);

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return jsonResponse(corsHeaders, 400, {
        success: false,
        error: 'Érvénytelen JSON kérés.',
      });
    }

    const action = String((body as { action?: unknown }).action || '').trim();

    if (action === 'create-upload-url') {
      const presentationId = String(
        (body as { presentation_id?: unknown }).presentation_id || ''
      ).trim();
      const mimeType = String((body as { mime_type?: unknown }).mime_type || '')
        .trim()
        .toLowerCase();
      const sizeBytes = Number((body as { size_bytes?: unknown }).size_bytes || 0);

      if (!UUID_REGEX.test(presentationId)) {
        return jsonResponse(corsHeaders, 400, {
          success: false,
          error: 'Érvénytelen prezentáció-azonosító.',
        });
      }

      const ext = MIME_TO_EXT[mimeType];
      if (!ext) {
        return jsonResponse(corsHeaders, 400, {
          success: false,
          error: 'Csak JPEG, PNG vagy WebP képformátum engedélyezett.',
        });
      }

      if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_COMPRESSED_IMAGE_BYTES) {
        return jsonResponse(corsHeaders, 400, {
          success: false,
          error: 'A képfájl mérete 1 bájt és 5 MB között lehet.',
        });
      }

      const { data: isExpert, error: expertErr } = await userClient.rpc('is_active_safety_expert');
      if (expertErr || !isExpert) {
        return jsonResponse(corsHeaders, 403, {
          success: false,
          error: 'Csak aktív munkavédelmi szakértő tölthet fel prezentációs képet.',
        });
      }

      const { data: pres, error: presErr } = await userClient
        .from('safety_presentations')
        .select('id, owner_user_id')
        .eq('id', presentationId)
        .maybeSingle();

      if (presErr || !pres || pres.owner_user_id !== callingUserId) {
        return jsonResponse(corsHeaders, 403, {
          success: false,
          error: 'Csak saját tulajdonú prezentációhoz igényelhető feltöltési URL.',
        });
      }

      const objectKey = `${callingUserId}/${presentationId}/${crypto.randomUUID()}.${ext}`;
      const uploadUrl = await createPresignedR2Url(
        r2Config,
        'PUT',
        objectKey,
        UPLOAD_URL_EXPIRES_SECONDS
      );

      return jsonResponse(corsHeaders, 200, {
        success: true,
        upload_url: uploadUrl,
        object_key: objectKey,
        expires_in: UPLOAD_URL_EXPIRES_SECONDS,
        max_size_bytes: MAX_COMPRESSED_IMAGE_BYTES,
      });
    }

    if (action === 'verify-upload') {
      const parsed = validatePresentationObjectKey(
        String((body as { object_key?: unknown }).object_key || '')
      );
      if (!parsed || parsed.ownerId !== callingUserId) {
        return jsonResponse(corsHeaders, 403, {
          success: false,
          error: 'Érvénytelen vagy nem saját tulajdonú objektumkulcs.',
        });
      }

      const { data: isExpert, error: expertErr } = await userClient.rpc('is_active_safety_expert');
      if (expertErr || !isExpert) {
        return jsonResponse(corsHeaders, 403, {
          success: false,
          error: 'Csak aktív munkavédelmi szakértő ellenőrizheti a feltöltést.',
        });
      }

      const { data: pres, error: presErr } = await userClient
        .from('safety_presentations')
        .select('id, owner_user_id')
        .eq('id', parsed.presentationId)
        .maybeSingle();

      if (presErr || !pres || pres.owner_user_id !== callingUserId) {
        return jsonResponse(corsHeaders, 403, {
          success: false,
          error: 'A prezentáció tulajdonjoga nem igazolható.',
        });
      }

      const headResp = await signedR2Request(r2Config, 'HEAD', parsed.cleanKey);
      if (!headResp.ok) {
        return jsonResponse(corsHeaders, 404, {
          success: false,
          error: 'A feltöltött objektum nem található a privát R2 tárhelyen.',
        });
      }

      const contentLength = Number(headResp.headers.get('content-length') || '0');
      if (
        !Number.isFinite(contentLength) ||
        contentLength <= 0 ||
        contentLength > MAX_COMPRESSED_IMAGE_BYTES
      ) {
        await signedR2Request(r2Config, 'DELETE', parsed.cleanKey).catch(() => {});
        return jsonResponse(corsHeaders, 400, {
          success: false,
          error: 'A feltöltött objektum mérete érvénytelen vagy meghaladja az 5 MB-os korlátot.',
        });
      }

      const rangeResp = await signedR2Request(r2Config, 'GET', parsed.cleanKey, {
        Range: 'bytes=0-15',
      });
      if (!rangeResp.ok) {
        await signedR2Request(r2Config, 'DELETE', parsed.cleanKey).catch(() => {});
        return jsonResponse(corsHeaders, 400, {
          success: false,
          error: 'A feltöltött képfájl fejléce nem ellenőrizhető.',
        });
      }

      const headerBytes = new Uint8Array(await rangeResp.arrayBuffer());
      const detected = detectImageType(headerBytes);
      if (!detected) {
        await signedR2Request(r2Config, 'DELETE', parsed.cleanKey).catch(() => {});
        return jsonResponse(corsHeaders, 400, {
          success: false,
          error: 'A feltöltött fájl nem érvényes JPEG, PNG vagy WebP kép.',
        });
      }

      const rawExt = parsed.fileName.split('.').pop()?.toLowerCase() || '';
      const normalizedFileExt = rawExt === 'jpeg' ? 'jpg' : rawExt;
      if (normalizedFileExt !== detected.ext) {
        await signedR2Request(r2Config, 'DELETE', parsed.cleanKey).catch(() => {});
        return jsonResponse(corsHeaders, 400, {
          success: false,
          error: 'A feltöltött fájl tényleges formátuma nem egyezik a fájlkiterjesztéssel.',
        });
      }

      return jsonResponse(corsHeaders, 200, {
        success: true,
        verified: true,
        object_key: parsed.cleanKey,
        mime_type: detected.mime,
        size_bytes: contentLength,
      });
    }

    if (action === 'create-read-url') {
      const parsed = validatePresentationObjectKey(
        String((body as { object_key?: unknown }).object_key || '')
      );
      if (!parsed) {
        return jsonResponse(corsHeaders, 400, {
          success: false,
          error: 'Érvénytelen privát képútvonal.',
        });
      }

      const mode = String((body as { mode?: unknown }).mode || 'expert').trim();

      if (mode === 'expert') {
        if (parsed.ownerId !== callingUserId) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'Más szakértő képfájljához nincs hozzáférésed.',
          });
        }

        const { data: isExpert, error: expertErr } = await userClient.rpc('is_active_safety_expert');
        if (expertErr || !isExpert) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'Csak aktív munkavédelmi szakértő kérhet megjelenítési URL-t.',
          });
        }

        const { data: pres, error: presErr } = await userClient
          .from('safety_presentations')
          .select('id, owner_user_id')
          .eq('id', parsed.presentationId)
          .maybeSingle();

        if (presErr || !pres || pres.owner_user_id !== callingUserId) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'A prezentáció nem található vagy nem a saját tulajdonod.',
          });
        }

        const signedUrl = await createPresignedR2Url(
          r2Config,
          'GET',
          parsed.cleanKey,
          EXPERT_READ_URL_EXPIRES_SECONDS
        );
        return jsonResponse(corsHeaders, 200, {
          success: true,
          signed_url: signedUrl,
          expires_in: EXPERT_READ_URL_EXPIRES_SECONDS,
        });
      }

      if (mode === 'partner') {
        const shareId = String((body as { share_id?: unknown }).share_id || '').trim();
        const rawPurpose = (body as { purpose?: unknown }).purpose;
        const purpose = typeof rawPurpose === 'string' ? rawPurpose.trim() : '';

        if (purpose !== 'view' && purpose !== 'download') {
          return jsonResponse(corsHeaders, 400, {
            success: false,
            error: 'Partneri hozzáféréshez a purpose mező értéke kötelezően "view" vagy "download".',
          });
        }

        if (!UUID_REGEX.test(shareId)) {
          return jsonResponse(corsHeaders, 400, {
            success: false,
            error: 'Partneri hozzáféréshez érvényes share_id szükséges.',
          });
        }

        const { data: share, error: shareErr } = await adminClient
          .from('safety_presentation_shares')
          .select(
            'id, partner_id, status, starts_at, expires_at, audience_mode, allow_online_view, allow_download, version_snapshot'
          )
          .eq('id', shareId)
          .maybeSingle();

        if (shareErr || !share || share.status !== 'active') {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'A megosztás nem aktív vagy nem érhető el.',
          });
        }

        const nowMs = Date.now();
        if (share.starts_at && Date.parse(share.starts_at) > nowMs) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'A megosztás időszaka még nem kezdődött el.',
          });
        }
        if (share.expires_at && Date.parse(share.expires_at) <= nowMs) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'A megosztás lejárt.',
          });
        }

        const permOk =
          purpose === 'download' ? Boolean(share.allow_download) : Boolean(share.allow_online_view);
        if (!permOk) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'A megosztás nem engedélyezi ezt a hozzáférési módot.',
          });
        }

        const { data: partnerMember, error: memberErr } = await adminClient
          .from('partner_users')
          .select('user_id')
          .eq('partner_id', share.partner_id)
          .eq('user_id', callingUserId)
          .maybeSingle();

        if (memberErr || !partnerMember) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'Nincs aktív partneri tagság ehhez a megosztáshoz.',
          });
        }

        if (share.audience_mode === 'selected_users') {
          const { data: recipient, error: recErr } = await adminClient
            .from('safety_presentation_share_recipients')
            .select('id')
            .eq('share_id', share.id)
            .eq('partner_id', share.partner_id)
            .eq('user_id', callingUserId)
            .maybeSingle();

          if (recErr || !recipient) {
            return jsonResponse(corsHeaders, 403, {
              success: false,
              error: 'A felhasználó nem szerepel a megosztás címzettjei között.',
            });
          }
        }

        if (!snapshotReferencesObjectKey(share.version_snapshot, parsed.cleanKey)) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'A kért kép nem szerepel a megosztott verzió snapshotjában.',
          });
        }

        const signedUrl = await createPresignedR2Url(
          r2Config,
          'GET',
          parsed.cleanKey,
          PARTNER_READ_URL_EXPIRES_SECONDS
        );
        return jsonResponse(corsHeaders, 200, {
          success: true,
          signed_url: signedUrl,
          expires_in: PARTNER_READ_URL_EXPIRES_SECONDS,
        });
      }

      if (mode === 'training_event') {
        const eventId = String((body as { event_id?: unknown }).event_id || '').trim();
        if (!UUID_REGEX.test(eventId)) {
          return jsonResponse(corsHeaders, 400, {
            success: false,
            error: 'Oktatási eseményhez érvényes event_id szükséges.',
          });
        }

        const { data: eventRows, error: eventErr } = await userClient.rpc(
          'get_partner_training_event_presentation',
          { p_event_id: eventId }
        );

        const eventRow = Array.isArray(eventRows) ? eventRows[0] : eventRows;
        if (eventErr || !eventRow) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'Az oktatási esemény prezentációja nem érhető el vagy nincs jogosultsága.',
          });
        }

        if (!snapshotReferencesObjectKey(eventRow.presentation_snapshot, parsed.cleanKey)) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'A kért kép nem szerepel az oktatási esemény prezentációs pillanatképében.',
          });
        }

        const signedUrl = await createPresignedR2Url(
          r2Config,
          'GET',
          parsed.cleanKey,
          PARTNER_READ_URL_EXPIRES_SECONDS
        );
        return jsonResponse(corsHeaders, 200, {
          success: true,
          signed_url: signedUrl,
          expires_in: PARTNER_READ_URL_EXPIRES_SECONDS,
        });
      }

      return jsonResponse(corsHeaders, 400, {
        success: false,
        error: 'Érvénytelen olvasási mód (expert, partner vagy training_event).',
      });
    }

    if (action === 'delete-object') {
      const parsed = validatePresentationObjectKey(
        String((body as { object_key?: unknown }).object_key || '')
      );
      if (!parsed || parsed.ownerId !== callingUserId) {
        return jsonResponse(corsHeaders, 403, {
          success: false,
          error: 'Más szakértő képfájlja nem törölhető.',
        });
      }

      const { data: isExpert, error: expertErr } = await userClient.rpc('is_active_safety_expert');
      if (expertErr || !isExpert) {
        return jsonResponse(corsHeaders, 403, {
          success: false,
          error: 'Csak aktív munkavédelmi szakértő törölhet prezentációs képet.',
        });
      }

      const { data: pres, error: presErr } = await userClient
        .from('safety_presentations')
        .select('id, owner_user_id')
        .eq('id', parsed.presentationId)
        .maybeSingle();

      if (presErr || !pres || pres.owner_user_id !== callingUserId) {
        return jsonResponse(corsHeaders, 403, {
          success: false,
          error: 'Csak saját prezentáció képe törölhető.',
        });
      }

      // 1. Fail-closed: aktív, nem lejárt megosztások snapshotjának ellenőrzése
      const { data: activeShares, error: sharesErr } = await adminClient
        .from('safety_presentation_shares')
        .select('id, expires_at, allow_online_view, allow_download, version_snapshot')
        .eq('presentation_id', parsed.presentationId)
        .eq('status', 'active');

      if (sharesErr) {
        return jsonResponse(corsHeaders, 409, {
          success: false,
          error: 'A megosztások állapota nem ellenőrizhető; a törlés biztonsági okból megtagadva.',
        });
      }

      const nowMs = Date.now();
      for (const sh of activeShares ?? []) {
        const notExpired = !sh.expires_at || Date.parse(sh.expires_at) > nowMs;
        if (
          notExpired &&
          (sh.allow_online_view || sh.allow_download) &&
          snapshotReferencesObjectKey(sh.version_snapshot, parsed.cleanKey)
        ) {
          return jsonResponse(corsHeaders, 403, {
            success: false,
            error: 'A kép egy aktív partneri megosztás snapshotjában szerepel, ezért nem törölhető.',
          });
        }
      }

      // 2. Fail-closed: aktuális diák ellenőrzése
      const { data: currentSlides, error: slidesErr } = await userClient
        .from('safety_presentation_slides')
        .select('id, blocks')
        .eq('presentation_id', parsed.presentationId);

      if (slidesErr) {
        return jsonResponse(corsHeaders, 409, {
          success: false,
          error: 'Az aktuális diák nem ellenőrizhetők; a törlés biztonsági okból megtagadva.',
        });
      }

      if (snapshotReferencesObjectKey({ slides: currentSlides ?? [] }, parsed.cleanKey)) {
        return jsonResponse(corsHeaders, 409, {
          success: false,
          error: 'A kép még szerepel a prezentáció egyik aktuális diáján.',
        });
      }

      // 3. Fail-closed: teljes verziótörténet lapozott ellenőrzése
      let from = 0;
      let totalCount: number | null = null;
      let fetchedCount = 0;

      while (true) {
        const { data: verRows, error: verErr, count } = await userClient
          .from('safety_presentation_versions')
          .select('version, snapshot', { count: 'exact' })
          .eq('presentation_id', parsed.presentationId)
          .order('version', { ascending: true })
          .range(from, from + VERSION_HISTORY_PAGE_SIZE - 1);

        if (verErr) {
          return jsonResponse(corsHeaders, 409, {
            success: false,
            error: 'A verziótörténet nem ellenőrizhető; a törlés biztonsági okból megtagadva.',
          });
        }

        if (typeof count === 'number') {
          totalCount = count;
        }

        const rows = verRows ?? [];
        for (const row of rows) {
          if (!isSnapshotStructureValid(row?.snapshot)) {
            return jsonResponse(corsHeaders, 409, {
              success: false,
              error: 'Hiányos verzió-snapshot miatt a törlés biztonsági okból megtagadva.',
            });
          }
          if (snapshotReferencesObjectKey(row.snapshot, parsed.cleanKey)) {
            return jsonResponse(corsHeaders, 403, {
              success: false,
              error: 'A kép egy megőrzött prezentációverzió snapshotjában szerepel, ezért nem törölhető.',
            });
          }
        }

        fetchedCount += rows.length;
        if (rows.length < VERSION_HISTORY_PAGE_SIZE) break;
        if (totalCount !== null && fetchedCount >= totalCount) break;
        from += VERSION_HISTORY_PAGE_SIZE;
      }

      if (totalCount !== null && fetchedCount !== totalCount) {
        return jsonResponse(corsHeaders, 409, {
          success: false,
          error: 'A verziótörténet ellenőrzése hiányos; a törlés biztonsági okból megtagadva.',
        });
      }

      const delResp = await signedR2Request(r2Config, 'DELETE', parsed.cleanKey);
      if (!delResp.ok && delResp.status !== 404) {
        return jsonResponse(corsHeaders, 502, {
          success: false,
          error: `Cloudflare R2 törlési hiba (HTTP ${delResp.status}).`,
        });
      }

      return jsonResponse(corsHeaders, 200, {
        success: true,
        deleted: true,
        object_key: parsed.cleanKey,
      });
    }

    return jsonResponse(corsHeaders, 400, {
      success: false,
      error: 'Ismeretlen művelet.',
    });
  } catch (err: unknown) {
    return jsonResponse(corsHeaders, 500, {
      success: false,
      error: err instanceof Error ? err.message : 'Váratlan szerverhiba.',
    });
  }
});
