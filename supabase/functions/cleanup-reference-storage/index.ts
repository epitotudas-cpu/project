// Supabase Edge Function: cleanup-reference-storage
// Háttérfolyamat az árva és törölt Storage objektumok fizikai eltávolítására.
// A pending_storage_deletions feladatsor alapján hajtja végre a törlést.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.8';

declare const Deno: {
  env: {
    get(key: string): string | undefined;
  };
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
    Vary: 'Origin',
  };
}

Deno.serve(async (req: Request): Promise<Response> => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  // SHA-256 digest of the out-of-band Cloudflare Cron secret (raw value is never stored in source).
  const cronSecretHash = 'a7ee3b0e5f0eb1c907531d5b47c914ead6df3114efee13004d91eb081a6a10b9';

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Konfiguráció hiányos.' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const encoder = new TextEncoder();
  const timingSafeEqual = (a: string, b: string): boolean => {
    const aBytes = encoder.encode(a);
    const bBytes = encoder.encode(b);
    const maxLen = Math.max(aBytes.length, bBytes.length);
    let diff = aBytes.length ^ bBytes.length;
    for (let i = 0; i < maxLen; i++) {
      diff |= (aBytes[i] ?? 0) ^ (bBytes[i] ?? 0);
    }
    return diff === 0;
  };

  const authHeader = req.headers.get('Authorization') || '';
  const requestCronSecret = req.headers.get('x-cron-secret') || '';
  const isAuthorizedService = timingSafeEqual(authHeader, `Bearer ${serviceRoleKey}`);
  const sha256Hex = async (value: string): Promise<string> => {
    const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
  };
  const isAuthorizedCron = Boolean(requestCronSecret)
    && timingSafeEqual(await sha256Hex(requestCronSecret), cronSecretHash);

  if (!isAuthorizedService && !isAuthorizedCron) {
    return new Response(JSON.stringify({ error: 'Jogosulatlan hívás.' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  try {
    // 1. Lejárt intentek megjelölése és bejegyzése a törlési queue-ba
    const { error: cleanupErr } = await adminClient.rpc('cleanup_expired_upload_intents', { p_batch_size: 50 });
    if (cleanupErr) {
      console.error('Lejárt feltöltési intentek takarítása sikertelen:', cleanupErr.message);
      return new Response(JSON.stringify({ error: 'Lejárt feltöltési intentek takarítása sikertelen.' }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // 2. Feladatok foglalása a queue-ból
    const { data: tasks, error: claimErr } = await adminClient.rpc('claim_storage_deletion_tasks', {
      p_batch_size: 20,
    });

    if (claimErr) {
      return new Response(JSON.stringify({ error: claimErr.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const taskList = Array.isArray(tasks) ? tasks : [];
    let deletedCount = 0;
    let failedCount = 0;

    for (const task of taskList) {
      try {
        const originalKeys = [task.object_key, task.thumb_key]
          .filter((key): key is string => typeof key === 'string' && key.length > 0);
        // External image URLs are not objects in either Supabase Storage bucket.
        const keysToRemove = [...new Set(originalKeys.filter((key) => !/^https?:\/\//i.test(key)))];

        if (keysToRemove.length > 0) {
          const isStaging = (task.object_key || '').startsWith('staging/');
          const targetBucket = isStaging ? 'partner-references-staging' : 'partner-references';
          const allowedPrefix = isStaging ? 'staging/uploads/' : 'partners/';

          if (keysToRemove.some((key) => !key.startsWith(allowedPrefix) || key.includes('..'))) {
            throw new Error('Nem engedélyezett Storage objektumkulcs a törlési sorban.');
          }

          const { error: removeError } = await adminClient.storage
            .from(targetBucket)
            .remove(keysToRemove);
          if (removeError) throw removeError;
        }

        // Feladat lezárása csak sikeres (vagy külső URL esetén nem szükséges) törlés után.
        const { data: completed, error: completeError } = await adminClient.rpc(
          'complete_storage_deletion_task',
          { p_task_id: task.task_id, p_lock_token: task.lock_token }
        );
        if (completeError) throw completeError;
        if (completed !== true) throw new Error('A törlési feladat lezárása nem sikerült.');
        deletedCount++;
      } catch (err: unknown) {
        failedCount++;
        const { error: failError } = await adminClient.rpc('fail_storage_deletion_task', {
          p_task_id: task.task_id,
          p_lock_token: task.lock_token,
          p_error_message: err instanceof Error ? err.message : 'Ismeretlen törlési hiba',
        });
        if (failError) console.error('A törlési hiba queue-frissítése sem sikerült:', failError.message);
      }
    }

    return new Response(JSON.stringify({ ok: true, processed: taskList.length, completed: deletedCount, failed: failedCount }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err: unknown) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Hiba a takarítás során' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});

