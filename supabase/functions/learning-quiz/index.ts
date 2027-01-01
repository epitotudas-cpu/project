import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const securityHeaders = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

type JsonObject = Record<string, unknown>;

function jsonResponse(status: number, payload: JsonObject): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      ...securityHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 200) {
    throw new Error(`Érvénytelen vagy hiányzó mező: ${field}.`);
  }
  return value.trim();
}

function requiredAnswers(value: unknown): Record<string, unknown> {
  if (!isRecord(value) || Object.keys(value).length > 200) {
    throw new Error('Érvénytelen válaszformátum.');
  }
  return value;
}

function optionalQuestionIds(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length === 0 || value.length > 200) {
    throw new Error('Érvénytelen célzott kérdéslista.');
  }
  const clean: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== 'string' || item.trim().length === 0 || item.length > 200) {
      throw new Error('Érvénytelen kérdésazonosító a célzott gyakorlásban.');
    }
    const trimmed = item.trim();
    if (seen.has(trimmed)) {
      throw new Error('Duplikált kérdésazonosító a célzott gyakorlásban.');
    }
    seen.add(trimmed);
    clean.push(trimmed);
  }
  return clean;
}

function getServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!url || !serviceKey) {
    throw new Error('A vizsgaszolgáltatás szerveroldali konfigurációja hiányos.');
  }

  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getBearerToken(request: Request): string | null {
  const authorization = request.headers.get('authorization') || '';
  const tokenMatch = authorization.match(/^Bearer\s+(.+)$/i);
  return tokenMatch?.[1] || null;
}

async function requireAuthenticatedUser(
  request: Request,
  client: SupabaseClient
): Promise<{ id: string }> {
  const token = getBearerToken(request);
  if (!token) {
    throw new Error('A vizsgarendszer használatához bejelentkezés szükséges.');
  }

  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.id) {
    throw new Error('A bejelentkezési munkamenet érvénytelen vagy lejárt.');
  }

  return { id: data.user.id };
}

async function verifyTurnstile(
  request: Request,
  token: string
): Promise<boolean> {
  const secret = Deno.env.get('TURNSTILE_SECRET_KEY');
  if (!secret) {
    console.error('TURNSTILE_SECRET_KEY is not configured.');
    return false;
  }

  const form = new URLSearchParams({ secret, response: token });
  const remoteIp = request.headers.get('cf-connecting-ip');
  if (remoteIp) form.set('remoteip', remoteIp);

  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });

    if (!response.ok) return false;

    const result = await response.json() as {
      success?: boolean;
      hostname?: string;
      action?: string;
    };

    if (!result.success || result.action !== 'quiz_practice' || !result.hostname) {
      return false;
    }

    const configuredHosts = (Deno.env.get('TURNSTILE_ALLOWED_HOSTNAMES') ||
      'epitotudas.hu,www.epitotudas.hu')
      .split(',')
      .map((host) => host.trim().toLowerCase())
      .filter(Boolean);

    const hostname = result.hostname.toLowerCase();
    const origin = request.headers.get('origin');
    let originHostname: string | null = null;

    if (origin) {
      try {
        originHostname = new URL(origin).hostname.toLowerCase();
      } catch {
        return false;
      }
    }

    return configuredHosts.includes(hostname)
      && (!originHostname || originHostname === hostname);
  } catch (error) {
    console.error('Turnstile verification failed:', error);
    return false;
  }
}

function rpcErrorResponse(message: string): Response {
  const normalized = message.toLowerCase();
  const status = normalized.includes('hitelesítés')
    || normalized.includes('bejelentkezés')
    || normalized.includes('nem található')
    ? 403
    : normalized.includes('maximális próbálkozásszám')
      ? 409
      : normalized.includes('lejárt') || normalized.includes('nem módosítható')
        ? 409
        : 400;

  return jsonResponse(status, { ok: false, error: message });
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return jsonResponse(405, { ok: false, error: 'Nem támogatott HTTP metódus.' });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!isRecord(parsed)) throw new Error('Érvénytelen kérés.');
    body = parsed;
  } catch {
    return jsonResponse(400, { ok: false, error: 'Érvénytelen kérésformátum.' });
  }

  const action = typeof body.action === 'string' ? body.action : '';

  try {
    const client = getServiceClient();

    if (action === 'practice-evaluate') {
      const quizId = requiredString(body.quizId, 'quizId');
      const userAnswers = requiredAnswers(body.userAnswers);
      const questionIds = optionalQuestionIds(body.questionIds);
      const token = getBearerToken(request);
      const anonymousApiKey = Deno.env.get('SUPABASE_ANON_KEY');
      const requestApiKey = request.headers.get('apikey');

      // supabase-js sends the anon key as Authorization for guest calls. That
      // is not a user session and must follow the Turnstile path.
      const isAnonymousRequest = Boolean(token && (
        token === anonymousApiKey || token === requestApiKey
      ));
      if (token && !isAnonymousRequest) {
        const user = await requireAuthenticatedUser(request, client);
        const { data, error } = await client.rpc('evaluate_and_record_learning_quiz_practice', {
          p_user_id: user.id,
          p_quiz_id: quizId,
          p_user_answers: userAnswers,
          ...(questionIds ? { p_question_ids: questionIds } : {}),
        });

        if (error) return rpcErrorResponse(error.message);
        if (!isRecord(data)) {
          return jsonResponse(502, {
            ok: false,
            error: 'Érvénytelen kiértékelési válasz érkezett a szervertől.',
          });
        }

        return jsonResponse(200, { ok: true, ...data });
      }

      const turnstileToken = requiredString(body.turnstileToken, 'turnstileToken');
      const verified = await verifyTurnstile(request, turnstileToken);
      if (!verified) {
        return jsonResponse(403, {
          ok: false,
          error: 'A botvédelmi ellenőrzés sikertelen vagy lejárt. Kérjük, próbáld újra.',
        });
      }

      const { data, error } = await client.rpc('evaluate_learning_quiz_attempt', {
        p_quiz_id: quizId,
        p_user_answers: userAnswers,
        ...(questionIds ? { p_question_ids: questionIds } : {}),
      });

      if (error) return rpcErrorResponse(error.message);
      if (!isRecord(data)) {
        return jsonResponse(502, {
          ok: false,
          error: 'Érvénytelen kiértékelési válasz érkezett a szervertől.',
        });
      }

      return jsonResponse(200, { ok: true, ...data });
    }

    if (
      action === 'exam-start'
      || action === 'exam-save'
      || action === 'exam-resume'
      || action === 'exam-submit'
      || action === 'exam-result'
    ) {
      const user = await requireAuthenticatedUser(request, client);

      if (action === 'exam-start') {
        const quizId = requiredString(body.quizId, 'quizId');
        const { data, error } = await client.rpc('learning_quiz_exam_start', {
          p_user_id: user.id,
          p_quiz_id: quizId,
        });
        if (error) return rpcErrorResponse(error.message);
        return jsonResponse(200, { ok: true, ...((data as JsonObject) || {}) });
      }

      const attemptId = requiredString(body.attemptId, 'attemptId');

      if (action === 'exam-save') {
        const answers = requiredAnswers(body.answers);
        const { data, error } = await client.rpc('learning_quiz_exam_save', {
          p_user_id: user.id,
          p_attempt_id: attemptId,
          p_answers: answers,
        });
        if (error) return rpcErrorResponse(error.message);
        return jsonResponse(200, { ok: true, ...((data as JsonObject) || {}) });
      }

      if (action === 'exam-resume') {
        const { data, error } = await client.rpc('learning_quiz_exam_resume', {
          p_user_id: user.id,
          p_attempt_id: attemptId,
        });
        if (error) return rpcErrorResponse(error.message);
        return jsonResponse(200, { ok: true, ...((data as JsonObject) || {}) });
      }

      if (action === 'exam-submit') {
        const answers = requiredAnswers(body.answers);
        const { data, error } = await client.rpc('learning_quiz_exam_submit', {
          p_user_id: user.id,
          p_attempt_id: attemptId,
          p_answers: answers,
        });
        if (error) return rpcErrorResponse(error.message);
        return jsonResponse(200, { ok: true, ...((data as JsonObject) || {}) });
      }

      const { data, error } = await client.rpc('learning_quiz_exam_result', {
        p_user_id: user.id,
        p_attempt_id: attemptId,
      });
      if (error) return rpcErrorResponse(error.message);
      return jsonResponse(200, { ok: true, ...((data as JsonObject) || {}) });
    }

    return jsonResponse(400, { ok: false, error: 'Ismeretlen művelet.' });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Ismeretlen szerverhiba.';
    return jsonResponse(400, { ok: false, error: message });
  }
});
