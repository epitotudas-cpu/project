// Supabase Edge Function: safety-training-documents
// PHASE-6 private R2 document lifecycle.
// File bytes travel directly between browser and private R2; this function handles JSON only.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

const FUNCTION_NAME = 'safety-training-documents';
const BUCKET_DEFAULT = 'epitotudas-media';
const MAX_FILE_BYTES = 15 * 1024 * 1024;
const UPLOAD_EXPIRES_SECONDS = 120;
const READ_EXPIRES_SECONDS = 60;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MIME_EXT: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/webp': 'webp',
  'image/png': 'png',
  'image/jpeg': 'jpg',
};

const ALLOWED_ORIGINS = new Set([
  'https://epitotudas.hu',
  'https://www.epitotudas.hu',
  'http://localhost:5173',
  'http://localhost:4173',
]);

type JsonObject = Record<string, unknown>;
type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
};

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin') || '';
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',').map((x) => x.trim()).filter(Boolean);
  const allowed = new Set([...ALLOWED_ORIGINS, ...configured]);
  return {
    'Access-Control-Allow-Origin': allowed.has(origin) ? origin : 'https://www.epitotudas.hu',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function reply(cors: Record<string, string>, status: number, body: JsonObject): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

function requiredEnv(name: string): string {
  const value = (Deno.env.get(name) || '').trim();
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

function getR2Config(): R2Config {
  return {
    accountId: requiredEnv('R2_ACCOUNT_ID'),
    accessKeyId: requiredEnv('R2_ACCESS_KEY_ID'),
    secretAccessKey: requiredEnv('R2_SECRET_ACCESS_KEY'),
    bucketName: (Deno.env.get('R2_PRIVATE_BUCKET_NAME') || BUCKET_DEFAULT).trim(),
  };
}

function awsEncode(value: string): string {
  return encodeURIComponent(value).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

function objectUri(bucket: string, key: string): string {
  return `/${awsEncode(bucket)}/${key.split('/').map(awsEncode).join('/')}`;
}

function toHex(input: ArrayBuffer | Uint8Array): string {
  return Array.from(input instanceof Uint8Array ? input : new Uint8Array(input))
    .map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  return toHex(await crypto.subtle.digest('SHA-256', bytes as BufferSource));
}

async function hmac(key: string | ArrayBuffer | Uint8Array, value: string): Promise<ArrayBuffer> {
  const bytes = typeof key === 'string' ? new TextEncoder().encode(key) : key;
  const cryptoKey = await crypto.subtle.importKey(
    'raw', bytes as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  return crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(value));
}

async function signingKey(secret: string, date: string): Promise<ArrayBuffer> {
  const dateKey = await hmac(`AWS4${secret}`, date);
  const regionKey = await hmac(dateKey, 'auto');
  const serviceKey = await hmac(regionKey, 's3');
  return hmac(serviceKey, 'aws4_request');
}

function amzTimestamp(epochSeconds = Math.floor(Date.now() / 1000)): {
  amzDate: string;
  dateStamp: string;
} {
  const amzDate = new Date(epochSeconds * 1000).toISOString().replace(/[:-]|\.\d{3}/g, '');
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

async function presign(
  cfg: R2Config,
  method: 'PUT' | 'GET',
  key: string,
  expires: number,
  contentType?: string,
  signedEpochSeconds?: number
): Promise<string> {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const uri = objectUri(cfg.bucketName, key);
  const { amzDate, dateStamp } = amzTimestamp(signedEpochSeconds);
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  // If-None-Match:* makes every presigned PUT create-only; a second PUT
  // with the same URL cannot overwrite an already committed object.
  const signedHeaders = contentType ? 'content-type;host;if-none-match' : 'host';
  const canonicalHeaders = contentType
    ? `content-type:${contentType}\nhost:${host}\nif-none-match:*\n`
    : `host:${host}\n`;
  const query: Array<[string, string]> = [
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${cfg.accessKeyId}/${scope}`],
    ['X-Amz-Date', amzDate],
    ['X-Amz-Expires', String(expires)],
    ['X-Amz-SignedHeaders', signedHeaders],
  ];
  query.sort((a, b) => a[0].localeCompare(b[0]));
  const canonicalQuery = query.map(([k, v]) => `${awsEncode(k)}=${awsEncode(v)}`).join('&');
  const canonicalRequest = [
    method, uri, canonicalQuery, canonicalHeaders, signedHeaders, 'UNSIGNED-PAYLOAD',
  ].join('\n');
  const stringToSign = [
    'AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest),
  ].join('\n');
  const signature = toHex(await hmac(await signingKey(cfg.secretAccessKey, dateStamp), stringToSign));
  return `https://${host}${uri}?${canonicalQuery}&X-Amz-Signature=${signature}`;
}

async function signedR2Request(
  cfg: R2Config,
  method: 'HEAD' | 'GET' | 'DELETE',
  key: string,
  extraHeaders: Record<string, string> = {}
): Promise<Response> {
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const uri = objectUri(cfg.bucketName, key);
  const url = `https://${host}${uri}`;
  const { amzDate, dateStamp } = amzTimestamp();
  const payloadHash = await sha256Hex('');
  const headers: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  for (const [name, value] of Object.entries(extraHeaders)) headers[name.toLowerCase()] = value;
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((name) => `${name}:${headers[name].trim()}\n`).join('');
  const signedHeaders = names.join(';');
  const canonicalRequest = [
    method, uri, '', canonicalHeaders, signedHeaders, payloadHash,
  ].join('\n');
  const scope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256', amzDate, scope, await sha256Hex(canonicalRequest),
  ].join('\n');
  const signature = toHex(await hmac(await signingKey(cfg.secretAccessKey, dateStamp), stringToSign));
  const authorization =
    `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;
  const requestHeaders = new Headers();
  for (const [name, value] of Object.entries(headers)) {
    if (name !== 'host') requestHeaders.set(name, value);
  }
  requestHeaders.set('Authorization', authorization);
  return fetch(url, { method, headers: requestHeaders });
}

function safeFilename(value: unknown): string {
  const raw = typeof value === 'string' ? value : '';
  const base = raw.split(/[\\/]/).pop() || 'dokumentum';
  const clean = Array.from(base)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim()
    .slice(0, 255);
  return clean || 'dokumentum';
}

function getMagicMime(bytes: Uint8Array): string | null {
  if (bytes.length >= 5 && new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-') {
    return 'application/pdf';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
    bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a &&
    bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return 'image/png';
  if (
    bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF' &&
    new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP'
  ) return 'image/webp';
  return null;
}

function validUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function requireUser(req: Request, supabaseUrl: string, anonKey: string) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) throw Object.assign(new Error('Hitelesített munkamenet szükséges.'), { status: 401 });
  const authClient = createClient(supabaseUrl, anonKey);
  const { data, error } = await authClient.auth.getUser(token);
  if (error || !data.user?.id) {
    throw Object.assign(new Error('Érvénytelen vagy lejárt munkamenet.'), { status: 401 });
  }
  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  return { userId: data.user.id, userClient };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const cors = corsHeaders(req);
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply(cors, 405, { success: false, error: 'Csak POST kérés engedélyezett.' });
  if (!(req.headers.get('content-type') || '').toLowerCase().includes('application/json')) {
    return reply(cors, 400, { success: false, error: 'Csak JSON kérés engedélyezett; fájlbájt nem küldhető ide.' });
  }

  try {
    const supabaseUrl = requiredEnv('SUPABASE_URL');
    const anonKey = requiredEnv('SUPABASE_ANON_KEY');
    const serviceKey = requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
    const r2 = getR2Config();
    const adminClient = createClient(supabaseUrl, serviceKey);
    const body = await req.json().catch(() => null) as JsonObject | null;
    if (!body || typeof body !== 'object') return reply(cors, 400, { success: false, error: 'Érvénytelen JSON.' });

    const action = asString(body.action);

    if (action === 'run-scheduled-r2-purge') {
      const cronSecret = (Deno.env.get('R2_PURGE_CRON_SECRET') || '').trim();
      const providedSecret = (req.headers.get('x-purge-cron-secret') || '').trim();
      const bearerToken = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
      if (
        !cronSecret ||
        !constantTimeEqual(providedSecret, cronSecret) ||
        !constantTimeEqual(bearerToken, serviceKey)
      ) {
        return reply(cors, 401, {
          success: false,
          error: 'Jogosulatlan ütemezett R2-takarítási hívás.',
        });
      }

      const rawLimit = Number(body.limit);
      const batchLimit = Number.isSafeInteger(rawLimit)
        ? Math.min(Math.max(rawLimit, 1), 50)
        : 20;

      const { data: enqueuedCount, error: enqueueErr } = await adminClient.rpc(
        'service_enqueue_expired_r2_purges',
        { p_retention_days: 7 }
      );
      if (enqueueErr) {
        throw new Error(enqueueErr.message || 'Az ütemezett purge sorba állítása sikertelen.');
      }

      const { data: dueItems, error: dueErr } = await adminClient.rpc(
        'service_list_due_r2_purges',
        { p_limit: batchLimit }
      );
      if (dueErr) {
        throw new Error(dueErr.message || 'Az esedékes purge tételek lekérdezése sikertelen.');
      }

      const items = (Array.isArray(dueItems) ? dueItems : []) as Array<{
        id: string;
        storage_path: string;
      }>;

      let purged = 0;
      let skipped = 0;
      let failed = 0;
      const errors: Array<{ queue_id: string; error: string }> = [];

      for (const item of items) {
        try {
          const { data: started, error: beginError } = await adminClient.rpc(
            'service_begin_r2_purge',
            { p_queue_id: item.id }
          );
          if (
            beginError &&
            (beginError.code === '55P03' ||
              beginError.message?.includes('már folyamatban van'))
          ) {
            skipped += 1;
            continue;
          }
          const intentRow = Array.isArray(started) ? started[0] : started;
          if (beginError || !intentRow?.delete_intent_id || !intentRow?.storage_path) {
            throw new Error(beginError?.message || 'A purge nem indítható.');
          }

          const deleteResp = await signedR2Request(r2, 'DELETE', intentRow.storage_path);
          const wasDeleted = deleteResp.ok || deleteResp.status === 404;
          const updatePayload = wasDeleted
            ? { status: 'r2_deleted', r2_http_status: deleteResp.status || 204, error_detail: null }
            : {
                status: 'r2_failed',
                r2_http_status: deleteResp.status,
                error_detail: `R2 DELETE HTTP ${deleteResp.status}`,
              };

          const { error: updateError } = await adminClient
            .from('safety_training_document_delete_intents')
            .update(updatePayload)
            .eq('id', intentRow.delete_intent_id)
            .in('status', ['pending', 'r2_failed']);
          if (updateError) {
            throw new Error('Az R2 törlés eredményét nem sikerült rögzíteni.');
          }

          const { error: completeError } = await adminClient.rpc('service_complete_r2_purge', {
            p_delete_intent_id: intentRow.delete_intent_id,
          });
          if (completeError) {
            throw new Error(completeError.message);
          }

          if (wasDeleted) {
            purged += 1;
          } else {
            failed += 1;
            errors.push({ queue_id: item.id, error: `R2 DELETE HTTP ${deleteResp.status}` });
          }
        } catch (itemErr) {
          failed += 1;
          errors.push({
            queue_id: item.id,
            error: itemErr instanceof Error ? itemErr.message : 'Ismeretlen R2 takarítási hiba.',
          });
        }
      }

      return reply(cors, 200, {
        success: true,
        enqueued: Number(enqueuedCount ?? 0),
        processed: items.length,
        purged,
        skipped,
        failed,
        errors,
      });
    }

    const { userId, userClient } = await requireUser(req, supabaseUrl, anonKey);

    if (action === 'create-upload-url') {
      const eventId = body.event_id;
      const documentType = asString(body.document_type);
      const mimeType = asString(body.mime_type).toLowerCase();
      const sizeBytes = Number(body.size_bytes);
      const filename = safeFilename(body.original_filename);
      const correctionReason = asString(body.correction_reason);
      const isClosedCorrection = body.is_closed_correction === true;

      if (!validUuid(eventId)) return reply(cors, 400, { success: false, error: 'Érvénytelen eseményazonosító.' });
      if (!['attendance_sheet_pdf', 'signed_attendance_scan', 'supporting_doc'].includes(documentType)) {
        return reply(cors, 400, { success: false, error: 'Érvénytelen dokumentumtípus.' });
      }
      const ext = MIME_EXT[mimeType];
      if (!ext) return reply(cors, 400, { success: false, error: 'Csak PDF, JPEG, PNG és WebP fájl engedélyezett.' });
      if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1 || sizeBytes > MAX_FILE_BYTES) {
        return reply(cors, 400, { success: false, error: 'A fájl mérete legfeljebb 15 MB lehet.' });
      }
      if (isClosedCorrection && correctionReason.length < 5) {
        return reply(cors, 400, { success: false, error: 'Lezárt esemény helyesbítéséhez legalább 5 karakteres indoklás szükséges.' });
      }

      const { data: event, error: eventError } = await adminClient
        .from('safety_training_events')
        .select('id, partner_id, owner_user_id, status')
        .eq('id', eventId)
        .maybeSingle();
      if (eventError || !event) return reply(cors, 404, { success: false, error: 'Az esemény nem található vagy nincs hozzáférésed.' });
      if (event.status === 'cancelled') return reply(cors, 409, { success: false, error: 'Lemondott eseményhez nem tölthető fel dokumentum.' });
      if (event.status === 'closed' && !isClosedCorrection) {
        return reply(cors, 409, { success: false, error: 'Lezárt eseményhez csak indokolt helyesbítéssel tölthető fel dokumentum.' });
      }
      if (event.status !== 'closed' && isClosedCorrection) {
        return reply(cors, 400, { success: false, error: 'Helyesbítés csak lezárt eseménynél használható.' });
      }

      const { data: callerProfile } = await adminClient
        .from('profiles')
        .select('role')
        .eq('id', userId)
        .maybeSingle();
      const isAdmin = callerProfile?.role === 'admin';
      if (!isAdmin) {
        const isOwnerExpert = event.owner_user_id === userId;
        if (isOwnerExpert) {
          const { data: hasPartnerAccess, error: accessError } = await userClient
            .rpc('can_current_expert_access_partner', { p_partner_id: event.partner_id });
          if (accessError || hasPartnerAccess !== true) {
            return reply(cors, 403, { success: false, error: 'Nincs aktív szakértő–partner jogosultság a feltöltéshez.' });
          }
        } else {
          const canPartnerAdminUpload =
            ['scheduled', 'in_progress', 'completed'].includes(event.status) &&
            ['attendance_sheet_pdf', 'signed_attendance_scan'].includes(documentType);
          if (!canPartnerAdminUpload) {
            return reply(cors, 403, {
              success: false,
              error: 'Partneradminisztrátor csak nyitott eseményhez tölthet fel jelenléti ívet vagy aláírt szkennt.',
            });
          }
          const { data: isPartnerAdminForEvent, error: paErr } = await userClient.rpc(
            'can_partner_admin_view_training_event',
            { target_event_id: event.id, target_partner_id: event.partner_id }
          );
          if (paErr || isPartnerAdminForEvent !== true) {
            return reply(cors, 403, {
              success: false,
              error: 'Csak az esemény tulajdonos szakértője, a partneradminisztrátor vagy adminisztrátor tölthet fel dokumentumot.',
            });
          }
        }
      }

      if (
        !isClosedCorrection &&
        ['attendance_sheet_pdf', 'signed_attendance_scan'].includes(documentType)
      ) {
        const { data: existingActiveDoc, error: existingErr } = await adminClient
          .from('safety_training_documents')
          .select('id')
          .eq('event_id', event.id)
          .eq('document_type', documentType)
          .eq('delete_status', 'active')
          .limit(1)
          .maybeSingle();
        if (existingErr) {
          return reply(cors, 500, { success: false, error: 'Nem sikerült ellenőrizni a meglévő dokumentumokat.' });
        }
        if (existingActiveDoc) {
          return reply(cors, 409, {
            success: false,
            error: 'Ehhez az eseményhez már létezik aktív jelenléti dokumentum ebben a típusban; észrevétlen felülírás nem engedélyezett.',
          });
        }
      }

      const documentId = crypto.randomUUID();
      const storagePath = `training-docs/${event.partner_id}/${event.id}/${documentId}.${ext}`;
      const signedEpochSec = Math.floor(Date.now() / 1000);
      const expiresAt = new Date((signedEpochSec + UPLOAD_EXPIRES_SECONDS) * 1000).toISOString();
      const { data: intent, error: insertError } = await adminClient
        .from('safety_training_document_upload_intents')
        .insert({
          event_id: event.id,
          partner_id: event.partner_id,
          requested_by: userId,
          document_type: documentType,
          storage_path: storagePath,
          original_filename: filename,
          expected_mime_type: mimeType,
          max_size_bytes: MAX_FILE_BYTES,
          is_closed_correction: isClosedCorrection,
          correction_reason: isClosedCorrection ? correctionReason : null,
          status: 'pending',
          expires_at: expiresAt,
        })
        .select('id, expires_at')
        .single();
      if (insertError || !intent) throw new Error(insertError?.message || 'Nem sikerült feltöltési intentet létrehozni.');

      const uploadUrl = await presign(r2, 'PUT', storagePath, UPLOAD_EXPIRES_SECONDS, mimeType, signedEpochSec);
      return reply(cors, 200, {
        success: true,
        intent_id: intent.id,
        upload_url: uploadUrl,
        storage_path: storagePath,
        expires_in: UPLOAD_EXPIRES_SECONDS,
        max_size_bytes: MAX_FILE_BYTES,
        required_headers: { 'Content-Type': mimeType, 'If-None-Match': '*' },
      });
    }

    if (action === 'verify-upload') {
      const intentId = body.intent_id;
      if (!validUuid(intentId)) return reply(cors, 400, { success: false, error: 'Érvénytelen feltöltési intent azonosító.' });

      const { data: intent, error: intentError } = await adminClient
        .from('safety_training_document_upload_intents')
        .select('id, event_id, partner_id, requested_by, storage_path, expected_mime_type, max_size_bytes, status, expires_at, verified_mime_type, verified_size_bytes')
        .eq('id', intentId)
        .maybeSingle();
      if (intentError || !intent || intent.requested_by !== userId) {
        return reply(cors, 403, { success: false, error: 'A feltöltési intent nem található vagy nem hozzád tartozik.' });
      }

      if (intent.status === 'completed') {
        const { data: existingDoc } = await adminClient
          .from('safety_training_documents')
          .select('id, event_id, partner_id, document_type, storage_path, original_filename, mime_type, size_bytes, delete_status, created_at')
          .eq('storage_path', intent.storage_path)
          .maybeSingle();
        if (existingDoc) return reply(cors, 200, { success: true, verified: true, document: existingDoc });
        return reply(cors, 409, { success: false, error: 'A lezárt intent dokumentumrekordja nem található.' });
      }

      if (intent.status !== 'r2_verified') {
        if (intent.status !== 'pending') {
          return reply(cors, 410, { success: false, error: 'A feltöltési intent már nem használható.' });
        }
        if (new Date(intent.expires_at).getTime() <= Date.now()) {
          await adminClient
            .from('safety_training_document_upload_intents')
            .update({ status: 'expired' })
            .eq('id', intent.id)
            .eq('status', 'pending');
          return reply(cors, 410, { success: false, error: 'A feltöltési intent lejárt.' });
        }

        const head = await signedR2Request(r2, 'HEAD', intent.storage_path);
        if (!head.ok) return reply(cors, 404, { success: false, error: 'A feltöltött fájl nem található az R2 tárhelyen.' });
        const actualSize = Number(head.headers.get('content-length') || '0');
        const headMime = (head.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!Number.isSafeInteger(actualSize) || actualSize < 1 || actualSize > Number(intent.max_size_bytes)) {
          await signedR2Request(r2, 'DELETE', intent.storage_path).catch(() => undefined);
          await adminClient.from('safety_training_document_upload_intents').update({ status: 'failed' }).eq('id', intent.id);
          return reply(cors, 400, { success: false, error: 'A feltöltött fájl mérete érvénytelen vagy meghaladja a 15 MB-os korlátot.' });
        }
        if (headMime !== intent.expected_mime_type) {
          await signedR2Request(r2, 'DELETE', intent.storage_path).catch(() => undefined);
          await adminClient.from('safety_training_document_upload_intents').update({ status: 'failed' }).eq('id', intent.id);
          return reply(cors, 400, { success: false, error: 'A fájl MIME-típusa nem egyezik az előzetesen megadott típussal.' });
        }

        const sample = await signedR2Request(r2, 'GET', intent.storage_path, { range: 'bytes=0-31' });
        if (!sample.ok) return reply(cors, 502, { success: false, error: 'A feltöltött fájl tartalma nem ellenőrizhető.' });
        const detectedMime = getMagicMime(new Uint8Array(await sample.arrayBuffer()));
        if (detectedMime !== intent.expected_mime_type) {
          await signedR2Request(r2, 'DELETE', intent.storage_path).catch(() => undefined);
          await adminClient.from('safety_training_document_upload_intents').update({ status: 'failed' }).eq('id', intent.id);
          return reply(cors, 400, { success: false, error: 'A fájl tényleges tartalma nem egyezik a megadott fájltípussal.' });
        }

        const { error: verifiedError } = await adminClient
          .from('safety_training_document_upload_intents')
          .update({
            status: 'r2_verified',
            verified_mime_type: detectedMime,
            verified_size_bytes: actualSize,
          })
          .eq('id', intent.id)
          .eq('status', 'pending');
        if (verifiedError) throw new Error('Nem sikerült rögzíteni az R2 ellenőrzés eredményét.');
      }

      const { data: document, error: finalizeError } = await userClient
        .rpc('finalize_verified_training_document_upload', { p_intent_id: intent.id });
      if (finalizeError || !document) {
        return reply(cors, 409, {
          success: false,
          verified: true,
          error: finalizeError?.message || 'A feltöltés ellenőrzése sikerült, de az adatbázisbeli véglegesítés nem.',
          intent_id: intent.id,
        });
      }
      return reply(cors, 200, { success: true, verified: true, document });
    }

    if (action === 'create-read-url') {
      const documentId = body.document_id;
      if (!validUuid(documentId)) return reply(cors, 400, { success: false, error: 'Érvénytelen dokumentumazonosító.' });
      const { data: document, error } = await userClient
        .from('safety_training_documents')
        .select('id, event_id, partner_id, storage_path, mime_type, original_filename, size_bytes, delete_status')
        .eq('id', documentId)
        .eq('delete_status', 'active')
        .maybeSingle();
      if (error || !document) return reply(cors, 404, { success: false, error: 'A dokumentum nem található vagy nincs hozzáférésed.' });
      const { data: eventData, error: eventError } = await userClient.rpc(
        'get_partner_training_event_basic',
        { p_event_id: document.event_id }
      );
      const event = (Array.isArray(eventData) ? eventData[0] : eventData) as
        | { event_id?: string; partner_id?: string; status?: string }
        | null
        | undefined;
      if (eventError || !event?.status || !event.partner_id) {
        return reply(cors, 403, { success: false, error: 'Az esemény adatai nem érhetők el.' });
      }
      if (event.partner_id !== document.partner_id) {
        return reply(cors, 403, { success: false, error: 'Partnerazonosító-eltérés miatt a letöltés megtagadva.' });
      }
      if (event.status === 'cancelled') {
        return reply(cors, 403, { success: false, error: 'Lemondott esemény dokumentuma nem olvasható.' });
      }
      const signedUrl = await presign(r2, 'GET', document.storage_path, READ_EXPIRES_SECONDS);
      return reply(cors, 200, {
        success: true,
        signed_url: signedUrl,
        expires_in: READ_EXPIRES_SECONDS,
        mime_type: document.mime_type,
        original_filename: document.original_filename,
      });
    }

    if (action === 'delete-document') {
      const documentId = body.document_id;
      if (!validUuid(documentId)) return reply(cors, 400, { success: false, error: 'Érvénytelen dokumentumazonosító.' });
      const { data, error } = await userClient.rpc('soft_delete_training_document', { p_document_id: documentId });
      if (error || !data) return reply(cors, 403, { success: false, error: error?.message || 'A dokumentum logikai törlése sikertelen.' });
      return reply(cors, 200, { success: true, deleted: true, document: data, physical_purge: 'queued' });
    }

    if (action === 'purge-queue-item') {
      const queueId = body.queue_id;
      if (!validUuid(queueId)) return reply(cors, 400, { success: false, error: 'Érvénytelen purge queue azonosító.' });
      const { data: started, error: beginError } = await userClient.rpc('begin_r2_purge', { p_queue_id: queueId });
      const intentRow = Array.isArray(started) ? started[0] : started;
      if (beginError || !intentRow?.delete_intent_id || !intentRow?.storage_path) {
        return reply(cors, 403, { success: false, error: beginError?.message || 'A purge nem indítható.' });
      }

      const deleteResp = await signedR2Request(r2, 'DELETE', intentRow.storage_path);
      const wasDeleted = deleteResp.ok || deleteResp.status === 404;
      const updatePayload = wasDeleted
        ? { status: 'r2_deleted', r2_http_status: deleteResp.status || 204, error_detail: null }
        : { status: 'r2_failed', r2_http_status: deleteResp.status, error_detail: `R2 DELETE HTTP ${deleteResp.status}` };
      const { error: updateError } = await adminClient
        .from('safety_training_document_delete_intents')
        .update(updatePayload)
        .eq('id', intentRow.delete_intent_id)
        .eq('status', 'pending');
      if (updateError) throw new Error('Az R2 törlés eredményét nem sikerült rögzíteni.');

      const { data: completed, error: completeError } = await userClient
        .rpc('complete_r2_purge', { p_delete_intent_id: intentRow.delete_intent_id });
      if (completeError) throw new Error(completeError.message);
      return reply(cors, wasDeleted ? 200 : 502, {
        success: wasDeleted,
        queue: completed,
        r2_http_status: deleteResp.status,
        error: wasDeleted ? undefined : `R2 DELETE HTTP ${deleteResp.status}`,
      });
    }

    return reply(cors, 400, { success: false, error: `Ismeretlen művelet a ${FUNCTION_NAME} függvényben.` });
  } catch (error) {
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status) : 500;
    const message = error instanceof Error ? error.message : 'Váratlan szerverhiba.';
    return reply(cors, Number.isInteger(status) && status >= 400 && status < 600 ? status : 500, {
      success: false,
      error: status === 500 ? 'A dokumentumművelet szerveroldali hibával leállt.' : message,
    });
  }
});
