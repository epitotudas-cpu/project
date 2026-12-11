import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const securityHeaders = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, private',
  Pragma: 'no-cache',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
};

function jsonResponse(status: number, payload: Record<string, unknown>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...corsHeaders,
      ...securityHeaders,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function buildCheckinHtml(): string {
  return `<!DOCTYPE html>
<html lang="hu">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="referrer" content="no-referrer" />
  <meta name="robots" content="noindex, nofollow" />
  <title>ÉpítőTudás – Jelenlét igazolása</title>
  <style>
    :root {
      color-scheme: light;
      font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      background: #f8fafc;
      color: #0f172a;
    }
    .card {
      width: 100%;
      max-width: 440px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 28px 24px;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.08);
    }
    .badge {
      display: inline-block;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      padding: 4px 10px;
      border-radius: 999px;
      background: #eff6ff;
      color: #1d4ed8;
      margin-bottom: 14px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 22px;
      line-height: 1.3;
    }
    p {
      margin: 0 0 16px;
      font-size: 14px;
      line-height: 1.55;
      color: #475569;
    }
    .meta {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 14px 16px;
      margin-bottom: 18px;
    }
    .meta-row {
      margin-bottom: 8px;
    }
    .meta-row:last-child {
      margin-bottom: 0;
    }
    .meta-label {
      display: block;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: #64748b;
      margin-bottom: 2px;
    }
    .meta-value {
      font-size: 15px;
      font-weight: 600;
      color: #0f172a;
      word-break: break-word;
    }
    .btn {
      width: 100%;
      border: none;
      border-radius: 10px;
      padding: 14px 18px;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
      background: #0f766e;
      color: #ffffff;
      transition: background 0.15s ease, opacity 0.15s ease;
    }
    .btn:hover:not(:disabled) {
      background: #0d625b;
    }
    .btn:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .status {
      border-radius: 12px;
      padding: 14px 16px;
      font-size: 14px;
      line-height: 1.5;
      margin-top: 8px;
    }
    .status.error {
      background: #fef2f2;
      border: 1px solid #fecaca;
      color: #991b1b;
    }
    .status.success {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
    }
    .hidden { display: none; }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">ÉpítőTudás Munkavédelem</span>
    <h1 id="heading">Jelenléti kód ellenőrzése...</h1>
    <p id="subtitle">Kérjük, várjon egy pillanatot, amíg ellenőrizzük a meghívót.</p>

    <div id="event-meta" class="meta hidden">
      <div class="meta-row">
        <span class="meta-label">Oktatási esemény</span>
        <span class="meta-value" id="event-title">-</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Partnercég</span>
        <span class="meta-value" id="partner-name">-</span>
      </div>
    </div>

    <button id="confirm-btn" type="button" class="btn hidden">
      Jelenlét megerősítése
    </button>

    <div id="status-box" class="status hidden"></div>
  </main>

  <script>
    (function () {
      const heading = document.getElementById('heading');
      const subtitle = document.getElementById('subtitle');
      const metaBox = document.getElementById('event-meta');
      const eventTitleEl = document.getElementById('event-title');
      const partnerNameEl = document.getElementById('partner-name');
      const confirmBtn = document.getElementById('confirm-btn');
      const statusBox = document.getElementById('status-box');

      function showError(message) {
        heading.textContent = 'Nem sikerült igazolni a jelenlétet';
        subtitle.textContent = 'A jelenléti kód nem használható fel.';
        confirmBtn.classList.add('hidden');
        statusBox.className = 'status error';
        statusBox.textContent = message;
        statusBox.classList.remove('hidden');
      }

      function showSuccess(eventTitle, partnerName) {
        heading.textContent = 'Jelenlét rögzítve';
        subtitle.textContent = 'Köszönjük, az oktatási jelenlétét sikeresen igazoltuk.';
        if (eventTitle) eventTitleEl.textContent = eventTitle;
        if (partnerName) partnerNameEl.textContent = partnerName;
        if (eventTitle || partnerName) metaBox.classList.remove('hidden');
        confirmBtn.classList.add('hidden');
        statusBox.className = 'status success';
        statusBox.textContent = 'A jelenléti státusz sikeresen „Jelen volt” állapotra került.';
        statusBox.classList.remove('hidden');
      }

      const rawHash = window.location.hash || '';
      const hashParams = new URLSearchParams(rawHash.startsWith('#') ? rawHash.slice(1) : rawHash);
      const token = (hashParams.get('token') || '').trim();

      if (rawHash) {
        try {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        } catch (_err) {
          // Ignore history errors in restricted browsers
        }
      }

      if (!token) {
        showError('Hiányzó vagy érvénytelen jelenléti kód a hivatkozásban.');
        return;
      }

      async function callApi(action) {
        const res = await fetch(window.location.pathname, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, token }),
        });
        return await res.json();
      }

      callApi('preview')
        .then(function (data) {
          if (!data || !data.valid) {
            if (data && data.event_title) {
              eventTitleEl.textContent = data.event_title;
              partnerNameEl.textContent = data.partner_name || '-';
              metaBox.classList.remove('hidden');
            }
            showError((data && data.reason) || 'A jelenléti kód érvénytelen vagy lejárt.');
            return;
          }

          heading.textContent = 'Jelenlét megerősítése';
          subtitle.textContent = 'Erősítse meg részvételét az alábbi munkavédelmi oktatáson.';
          eventTitleEl.textContent = data.event_title || '-';
          partnerNameEl.textContent = data.partner_name || '-';
          metaBox.classList.remove('hidden');
          confirmBtn.classList.remove('hidden');
        })
        .catch(function () {
          showError('Hálózati hiba történt az ellenőrzés közben. Kérjük, próbálja újra.');
        });

      confirmBtn.addEventListener('click', function () {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Rögzítés folyamatban...';
        callApi('confirm')
          .then(function (data) {
            if (!data || !data.ok) {
              showError((data && data.reason) || 'A jelenlét rögzítése sikertelen.');
              return;
            }
            showSuccess(data.event_title, data.partner_name);
          })
          .catch(function () {
            confirmBtn.disabled = false;
            confirmBtn.textContent = 'Jelenlét megerősítése';
            showError('Hálózati hiba történt a megerősítés közben.');
          });
      });
    })();
  </script>
</body>
</html>`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method === 'GET') {
    return new Response(buildCheckinHtml(), {
      status: 200,
      headers: {
        ...securityHeaders,
        'Content-Type': 'text/html; charset=utf-8',
      },
    });
  }

  if (req.method !== 'POST') {
    return jsonResponse(405, { ok: false, reason: 'Nem támogatott HTTP-metódus.' });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse(500, { ok: false, reason: 'Szerveroldali konfigurációs hiba.' });
  }

  let body: { action?: unknown; token?: unknown };
  try {
    body = (await req.json()) as { action?: unknown; token?: unknown };
  } catch {
    return jsonResponse(400, { ok: false, reason: 'Érvénytelen JSON-kérés.' });
  }

  const action = typeof body.action === 'string' ? body.action.trim() : '';
  const token = typeof body.token === 'string' ? body.token.trim() : '';

  if (!token || token.length < 16 || token.length > 256) {
    return jsonResponse(400, {
      ok: false,
      valid: false,
      reason: 'Érvénytelen jelenléti kód formátum.',
    });
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  if (action === 'preview') {
    const { data, error } = await adminClient.rpc('preview_training_attendee_checkin_token', {
      p_token: token,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) {
      return jsonResponse(400, {
        valid: false,
        reason: 'A jelenléti kód ellenőrzése sikertelen.',
      });
    }
    return jsonResponse(row.valid ? 200 : 400, {
      valid: Boolean(row.valid),
      event_id: row.event_id ?? null,
      event_title: row.event_title ?? null,
      partner_name: row.partner_name ?? null,
      reason: row.reason ?? null,
    });
  }

  if (action === 'confirm') {
    const { data, error } = await adminClient.rpc('verify_training_attendee_checkin_token', {
      p_token: token,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) {
      return jsonResponse(400, {
        ok: false,
        reason: 'A jelenlét rögzítése sikertelen.',
      });
    }
    return jsonResponse(row.ok ? 200 : 400, {
      ok: Boolean(row.ok),
      event_id: row.event_id ?? null,
      event_title: row.event_title ?? null,
      partner_name: row.partner_name ?? null,
      verified_at: row.verified_at ?? null,
      reason: row.reason ?? null,
    });
  }

  return jsonResponse(400, { ok: false, reason: 'Ismeretlen művelet.' });
});
