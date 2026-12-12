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

function buildCheckinHtml(supabaseUrl: string, supabaseAnonKey: string): string {
  const safeConfig = JSON.stringify({
    supabaseUrl: supabaseUrl.replace(/\/+$/, ''),
    supabaseAnonKey,
  });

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
      margin-bottom: 10px;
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
    .field {
      margin-bottom: 12px;
    }
    .field label {
      display: block;
      font-size: 12px;
      font-weight: 700;
      color: #334155;
      margin-bottom: 4px;
    }
    .field input {
      width: 100%;
      padding: 10px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      font-size: 14px;
      color: #0f172a;
      background: #ffffff;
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
    .btn-secondary {
      width: 100%;
      margin-top: 8px;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 10px 14px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      background: #ffffff;
      color: #334155;
    }
    .status {
      border-radius: 12px;
      padding: 14px 16px;
      font-size: 14px;
      line-height: 1.5;
      margin-top: 12px;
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
      <div class="meta-row hidden" id="attendee-row">
        <span class="meta-label">Dolgozó teljes neve</span>
        <span class="meta-value" id="attendee-name">-</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Partnercég</span>
        <span class="meta-value" id="partner-name">-</span>
      </div>
      <div class="meta-row">
        <span class="meta-label">Oktatás megnevezése</span>
        <span class="meta-value" id="event-title">-</span>
      </div>
      <div class="meta-row hidden" id="verified-at-row">
        <span class="meta-label">Igazolás időpontja</span>
        <span class="meta-value" id="verified-at">-</span>
      </div>
      <div class="meta-row hidden" id="attendance-status-row">
        <span class="meta-label">Jelenléti státusz</span>
        <span class="meta-value">Jelen volt</span>
      </div>
    </div>

    <form id="login-form" class="hidden">
      <div class="field">
        <label for="login-email">E-mail-cím</label>
        <input id="login-email" type="email" required autocomplete="email" placeholder="nev@ceg.hu" />
      </div>
      <div class="field">
        <label for="login-password">Jelszó</label>
        <input id="login-password" type="password" required autocomplete="current-password" />
      </div>
      <button id="login-submit-btn" type="submit" class="btn">
        Bejelentkezés és jelenlét megerősítése
      </button>
    </form>

    <button id="confirm-btn" type="button" class="btn hidden">
      Jelenlét megerősítése
    </button>

    <button id="switch-account-btn" type="button" class="btn-secondary hidden">
      Másik fiókkal jelentkezem be
    </button>

    <div id="status-box" class="status hidden"></div>
  </main>

  <script>
    (function () {
      const cfg = ${safeConfig};
      const heading = document.getElementById('heading');
      const subtitle = document.getElementById('subtitle');
      const metaBox = document.getElementById('event-meta');
      const attendeeRow = document.getElementById('attendee-row');
      const attendeeNameEl = document.getElementById('attendee-name');
      const eventTitleEl = document.getElementById('event-title');
      const partnerNameEl = document.getElementById('partner-name');
      const verifiedAtRow = document.getElementById('verified-at-row');
      const verifiedAtEl = document.getElementById('verified-at');
      const attendanceStatusRow = document.getElementById('attendance-status-row');
      const loginForm = document.getElementById('login-form');
      const loginEmailInput = document.getElementById('login-email');
      const loginPasswordInput = document.getElementById('login-password');
      const loginSubmitBtn = document.getElementById('login-submit-btn');
      const confirmBtn = document.getElementById('confirm-btn');
      const switchAccountBtn = document.getElementById('switch-account-btn');
      const statusBox = document.getElementById('status-box');

      let accessToken = '';

      function showError(message, allowRelogin) {
        heading.textContent = allowRelogin ? 'Bejelentkezés szükséges' : 'Nem sikerült igazolni a jelenlétet';
        subtitle.textContent = allowRelogin
          ? 'Ez a QR-kód regisztrált dolgozóhoz tartozik. Kérjük, saját ÉpítőTudás-fiókjával lépjen be.'
          : 'A jelenléti kód nem használható fel.';
        if (!allowRelogin) {
          accessToken = '';
          loginPasswordInput.value = '';
          confirmBtn.classList.add('hidden');
          loginForm.classList.add('hidden');
          switchAccountBtn.classList.add('hidden');
        } else {
          accessToken = '';
          loginPasswordInput.value = '';
          confirmBtn.classList.add('hidden');
          loginForm.classList.remove('hidden');
          switchAccountBtn.classList.remove('hidden');
        }
        statusBox.className = 'status error';
        statusBox.textContent = message;
        statusBox.classList.remove('hidden');
      }

      function showSuccess(data) {
        accessToken = '';
        loginEmailInput.value = '';
        loginPasswordInput.value = '';
        heading.textContent = 'Jelenlét rögzítve';
        subtitle.textContent = 'Köszönjük, az oktatási jelenlétét sikeresen igazoltuk.';
        if (data.attendee_full_name) {
          attendeeNameEl.textContent = data.attendee_full_name;
          attendeeRow.classList.remove('hidden');
        }
        if (data.event_title) eventTitleEl.textContent = data.event_title;
        if (data.partner_name) partnerNameEl.textContent = data.partner_name;
        if (data.verified_at) {
          try {
            verifiedAtEl.textContent = new Date(data.verified_at).toLocaleString('hu-HU', {
              year: 'numeric',
              month: '2-digit',
              day: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            });
          } catch (_err) {
            verifiedAtEl.textContent = data.verified_at;
          }
          verifiedAtRow.classList.remove('hidden');
        }
        attendanceStatusRow.classList.remove('hidden');
        metaBox.classList.remove('hidden');
        confirmBtn.classList.add('hidden');
        loginForm.classList.add('hidden');
        switchAccountBtn.classList.add('hidden');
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
        showError('Hiányzó vagy érvénytelen jelenléti kód a hivatkozásban.', false);
        return;
      }

      async function callApi(action) {
        const headers = { 'Content-Type': 'application/json' };
        if (action === 'confirm' && accessToken) {
          headers['Authorization'] = 'Bearer ' + accessToken;
        }
        const res = await fetch(window.location.pathname, {
          method: 'POST',
          headers,
          body: JSON.stringify({ action, token }),
        });
        return await res.json();
      }

      async function runConfirm() {
        const data = await callApi('confirm');
        if (!data || !data.ok) {
          if (data && data.auth_error) {
            accessToken = '';
            showError((data && data.reason) || 'A jelenlét igazolásához saját fiókos bejelentkezés szükséges.', true);
            return;
          }
          showError((data && data.reason) || 'A jelenlét rögzítése sikertelen.', false);
          return;
        }
        showSuccess(data);
      }

      callApi('preview')
        .then(function (data) {
          if (!data || !data.valid) {
            if (data && data.event_title) {
              eventTitleEl.textContent = data.event_title;
              partnerNameEl.textContent = data.partner_name || '-';
              metaBox.classList.remove('hidden');
            }
            showError((data && data.reason) || 'A jelenléti kód érvénytelen vagy lejárt.', false);
            return;
          }

          eventTitleEl.textContent = data.event_title || '-';
          partnerNameEl.textContent = data.partner_name || '-';
          metaBox.classList.remove('hidden');

          if (data.requires_auth) {
            heading.textContent = 'Bejelentkezés és jelenlét igazolása';
            subtitle.textContent = 'Regisztrált dolgozóként jelentkezzen be saját ÉpítőTudás-fiókjával a jelenlét rögzítéséhez.';
            loginForm.classList.remove('hidden');
          } else {
            heading.textContent = 'Jelenlét megerősítése';
            subtitle.textContent = 'Erősítse meg részvételét az alábbi munkavédelmi oktatáson.';
            confirmBtn.classList.remove('hidden');
          }
        })
        .catch(function () {
          showError('Hálózati hiba történt az ellenőrzés közben. Kérjük, próbálja újra.', false);
        });

      loginForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
          showError('Szerveroldali hitelesítési konfiguráció hiányzik.', false);
          return;
        }
        const email = (loginEmailInput.value || '').trim();
        const password = loginPasswordInput.value || '';
        if (!email || !password) return;

        statusBox.classList.add('hidden');
        loginSubmitBtn.disabled = true;
        loginSubmitBtn.textContent = 'Bejelentkezés folyamatban...';

        fetch(cfg.supabaseUrl + '/auth/v1/token?grant_type=password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': cfg.supabaseAnonKey,
          },
          body: JSON.stringify({ email: email, password: password }),
        })
          .then(function (res) {
            return res.json().then(function (json) {
              return { ok: res.ok, body: json };
            });
          })
          .then(function (authRes) {
            if (!authRes.ok || !authRes.body || !authRes.body.access_token) {
              loginSubmitBtn.disabled = false;
              loginSubmitBtn.textContent = 'Bejelentkezés és jelenlét megerősítése';
              showError('Hibás e-mail-cím vagy jelszó. Kérjük, próbálja újra.', true);
              return;
            }
            accessToken = authRes.body.access_token;
            loginPasswordInput.value = '';
            loginSubmitBtn.textContent = 'Jelenlét rögzítése...';
            return runConfirm().finally(function () {
              loginSubmitBtn.disabled = false;
              loginSubmitBtn.textContent = 'Bejelentkezés és jelenlét megerősítése';
            });
          })
          .catch(function () {
            loginSubmitBtn.disabled = false;
            loginSubmitBtn.textContent = 'Bejelentkezés és jelenlét megerősítése';
            showError('Hálózati hiba történt a bejelentkezés során.', true);
          });
      });

      confirmBtn.addEventListener('click', function () {
        confirmBtn.disabled = true;
        confirmBtn.textContent = 'Rögzítés folyamatban...';
        runConfirm().catch(function () {
          confirmBtn.disabled = false;
          confirmBtn.textContent = 'Jelenlét megerősítése';
          showError('Hálózati hiba történt a megerősítés közben.', false);
        });
      });

      switchAccountBtn.addEventListener('click', function () {
        accessToken = '';
        loginEmailInput.value = '';
        loginPasswordInput.value = '';
        statusBox.classList.add('hidden');
        loginForm.classList.remove('hidden');
        switchAccountBtn.classList.add('hidden');
        loginEmailInput.focus();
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

  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || '';

  if (req.method === 'GET') {
    return new Response(buildCheckinHtml(supabaseUrl, anonKey), {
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
        requires_auth: false,
        reason: 'A jelenléti kód ellenőrzése sikertelen.',
      });
    }
    return jsonResponse(row.valid ? 200 : 400, {
      valid: Boolean(row.valid),
      requires_auth: Boolean(row.requires_auth),
      event_id: row.event_id ?? null,
      event_title: row.event_title ?? null,
      partner_name: row.partner_name ?? null,
      reason: row.reason ?? null,
    });
  }

  if (action === 'confirm') {
    // A hitelesített felhasználói azonosítót kizárólag szerveroldali JWT-ellenőrzéssel állapítjuk meg;
    // a kliens által küldött esetleges user_id mezőt teljes mértékben figyelmen kívül hagyjuk.
    let verifiedCallerUserId: string | null = null;
    const authHeader = req.headers.get('authorization') || '';
    if (authHeader.toLowerCase().startsWith('bearer ') && anonKey) {
      const userClient = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { Authorization: authHeader } },
      });
      const { data: userData, error: userErr } = await userClient.auth.getUser();
      if (!userErr && userData?.user?.id) {
        verifiedCallerUserId = userData.user.id;
      }
    }

    const { data, error } = await adminClient.rpc('verify_training_attendee_checkin_token', {
      p_token: token,
      p_caller_user_id: verifiedCallerUserId,
    });
    const row = Array.isArray(data) ? data[0] : data;
    if (error || !row) {
      return jsonResponse(400, {
        ok: false,
        reason: 'A jelenlét rögzítése sikertelen.',
      });
    }

    const status = row.ok
      ? 200
      : row.auth_error
      ? verifiedCallerUserId
        ? 403
        : 401
      : 400;

    return jsonResponse(status, {
      ok: Boolean(row.ok),
      requires_auth: Boolean(row.requires_auth),
      auth_error: Boolean(row.auth_error),
      event_id: row.event_id ?? null,
      event_title: row.event_title ?? null,
      partner_name: row.partner_name ?? null,
      attendee_full_name: row.ok ? (row.attendee_full_name ?? null) : null,
      verified_at: row.verified_at ?? null,
      reason: row.reason ?? null,
    });
  }

  return jsonResponse(400, { ok: false, reason: 'Ismeretlen művelet.' });
});
