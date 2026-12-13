import { useEffect, useState } from 'react';
import { ShieldCheck, CheckCircle2, AlertCircle, LogIn, LogOut, Loader2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import {
  previewSafetyTrainingCheckinToken,
  confirmSafetyTrainingCheckinToken,
  type SafetyCheckinPreviewResponse,
  type SafetyCheckinConfirmResponse,
} from '../services/safetyTrainingCheckinService';

interface SafetyTrainingCheckinViewProps {
  initialToken: string;
}

export default function SafetyTrainingCheckinView({
  initialToken,
}: SafetyTrainingCheckinViewProps) {
  const { user, signOut } = useAuth();
  const [token, setToken] = useState<string>(() => initialToken.trim());

  const [previewLoading, setPreviewLoading] = useState<boolean>(() => Boolean(initialToken.trim()));
  const [preview, setPreview] = useState<SafetyCheckinPreviewResponse | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmedData, setConfirmedData] = useState<SafetyCheckinConfirmResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(() =>
    initialToken.trim()
      ? null
      : 'Hiányzó vagy lejárt jelenléti kód. Kérjük, olvassa be újra a QR-kódot.'
  );
  const [accountMismatch, setAccountMismatch] = useState(false);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [showLoginForm, setShowLoginForm] = useState(false);

  useEffect(() => {
    const clean = initialToken.trim();
    if (!clean) return;

    let cancelled = false;
    setPreviewLoading(true);
    setErrorMessage(null);

    void previewSafetyTrainingCheckinToken(clean)
      .then((res) => {
        if (cancelled) return;
        setPreview(res);
        if (!res.valid) {
          setErrorMessage(res.reason || 'A jelenléti kód érvénytelen vagy lejárt.');
        } else if (res.requires_auth && !user) {
          setShowLoginForm(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setErrorMessage('Hálózati hiba történt a jelenléti kód ellenőrzésekor.');
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialToken, user]);

  const executeConfirm = async (explicitAccessToken?: string | null) => {
    if (!token || confirming) return;
    setConfirming(true);
    setErrorMessage(null);
    setAccountMismatch(false);

    try {
      let bearerToken = explicitAccessToken || null;
      if (!bearerToken && preview?.requires_auth) {
        const { data: sessionData } = await supabase.auth.getSession();
        bearerToken = sessionData?.session?.access_token || null;
      }

      if (preview?.requires_auth && !bearerToken) {
        setShowLoginForm(true);
        setErrorMessage('A jelenlét igazolásához bejelentkezés szükséges a saját ÉpítőTudás-fiókjába.');
        return;
      }

      const res = await confirmSafetyTrainingCheckinToken(token, bearerToken);
      if (!res.ok) {
        if (res.auth_error) {
          if (bearerToken) {
            setAccountMismatch(true);
            setErrorMessage(
              `Fiókütközés: a jelenleg bejelentkezett fiók (${
                user?.email || 'aktuális munkamenet'
              }) nem egyezik a QR-kódhoz tartozó regisztrált dolgozóval. Kérjük, jelentkezzen ki, és lépjen be a saját ÉpítőTudás-fiókjával.`
            );
          } else {
            setShowLoginForm(true);
            setErrorMessage(
              res.reason || 'A jelenlét igazolásához bejelentkezés szükséges a saját ÉpítőTudás-fiókjába.'
            );
          }
          return;
        }
        setErrorMessage(res.reason || 'A jelenlét rögzítése sikertelen.');
        return;
      }

      // Sikeres rögzítés után a nyers tokent és a jelszót azonnal töröljük a memóriából
      setToken('');
      setLoginPassword('');
      setShowLoginForm(false);
      setAccountMismatch(false);
      setConfirmedData(res);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Hálózati hiba történt a jelenlét rögzítésekor.'
      );
    } finally {
      setConfirming(false);
    }
  };

  const handleLoginAndConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signingIn || confirming) return;
    const email = loginEmail.trim();
    const password = loginPassword;
    if (!email || !password) return;

    setSigningIn(true);
    setErrorMessage(null);
    setAccountMismatch(false);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      setLoginPassword('');
      if (error || !data.session?.access_token) {
        setErrorMessage('Hibás e-mail-cím vagy jelszó. Kérjük, próbálja újra.');
        return;
      }
      setShowLoginForm(false);
      await executeConfirm(data.session.access_token);
    } catch {
      setLoginPassword('');
      setErrorMessage('Hálózati hiba történt a bejelentkezés során.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSwitchAccount = async () => {
    setErrorMessage(null);
    setAccountMismatch(false);
    setLoginPassword('');
    try {
      await signOut();
    } catch {
      // Ignore signOut errors and present fresh login form
    }
    setShowLoginForm(true);
  };

  const formattedVerifiedAt = confirmedData?.verified_at
    ? new Date(confirmedData.verified_at).toLocaleString('hu-HU', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : null;

  return (
    <div className="min-h-screen bg-[#07090d] text-slate-100 flex items-center justify-center p-4">
      <main className="w-full max-w-md bg-[#12161f] border border-[#222938] rounded-2xl p-6 sm:p-7 shadow-2xl space-y-5">
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[#4165b4]/20 text-[#93c5fd] border border-[#4165b4]/40">
            <ShieldCheck size={13} /> ÉpítőTudás Munkavédelem
          </span>
        </div>

        {previewLoading ? (
          <div className="py-8 flex flex-col items-center justify-center text-center gap-3">
            <Loader2 size={28} className="animate-spin text-[#5ce1e6]" />
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-white">Jelenléti kód ellenőrzése...</h1>
              <p className="text-xs text-slate-400">
                Kérjük, várjon egy pillanatot, amíg ellenőrizzük az oktatási meghívót.
              </p>
            </div>
          </div>
        ) : confirmedData ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 text-emerald-300">
              <CheckCircle2 size={24} className="shrink-0" />
              <div>
                <h1 className="text-xl font-black text-white">Jelenlét rögzítve</h1>
                <p className="text-xs text-slate-400">
                  Az oktatási jelenlétét sikeresen igazoltuk.
                </p>
              </div>
            </div>

            <div className="bg-[#0b0e14] border border-[#222938] rounded-xl p-4 space-y-2.5 text-sm">
              {confirmedData.attendee_full_name && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Dolgozó teljes neve
                  </div>
                  <div className="font-bold text-white">{confirmedData.attendee_full_name}</div>
                </div>
              )}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Partnercég
                </div>
                <div className="font-semibold text-slate-100">
                  {confirmedData.partner_name || '—'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Oktatás megnevezése
                </div>
                <div className="font-semibold text-slate-100">
                  {confirmedData.event_title || '—'}
                </div>
              </div>
              {formattedVerifiedAt && (
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Igazolás időpontja
                  </div>
                  <div className="font-semibold text-slate-100">{formattedVerifiedAt}</div>
                </div>
              )}
              <div>
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Jelenléti státusz
                </div>
                <div className="inline-flex items-center gap-1.5 mt-0.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/35">
                  Jelen volt
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <h1 className="text-xl font-black text-white">
                {preview?.valid
                  ? preview.requires_auth
                    ? 'Személyes jelenlét igazolása'
                    : 'Jelenlét megerősítése'
                  : 'Nem sikerült igazolni a jelenlétet'}
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                {preview?.valid
                  ? preview.requires_auth
                    ? 'Regisztrált dolgozóként a saját ÉpítőTudás-fiókjával erősítse meg jelenlétét.'
                    : 'Erősítse meg részvételét az alábbi munkavédelmi oktatáson.'
                  : 'A jelenléti kód nem használható fel.'}
              </p>
            </div>

            {(preview?.event_title || preview?.partner_name) && (
              <div className="bg-[#0b0e14] border border-[#222938] rounded-xl p-4 space-y-2 text-sm">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Partnercég
                  </div>
                  <div className="font-semibold text-slate-100">{preview.partner_name || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Oktatás megnevezése
                  </div>
                  <div className="font-semibold text-slate-100">{preview.event_title || '—'}</div>
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="bg-red-500/10 border border-red-500/35 rounded-xl p-3.5 text-xs text-red-200 flex items-start gap-2.5">
                <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}

            {preview?.valid && token && (
              <>
                {preview.requires_auth && user && !showLoginForm && (
                  <div className="space-y-2.5">
                    <div className="text-xs text-slate-300 bg-[#0b0e14] border border-[#222938] rounded-xl px-3.5 py-2.5">
                      Bejelentkezett fiók:{' '}
                      <span className="font-bold text-white">{user.email}</span>
                    </div>

                    {!accountMismatch && (
                      <button
                        type="button"
                        disabled={confirming}
                        onClick={() => void executeConfirm()}
                        className="w-full py-3 px-4 rounded-xl bg-[#5ce1e6] hover:bg-[#49cdd2] text-slate-950 font-black text-sm cursor-pointer disabled:opacity-50"
                      >
                        {confirming ? 'Rögzítés folyamatban...' : 'Jelenlét megerősítése'}
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={confirming}
                      onClick={() => void handleSwitchAccount()}
                      className="w-full py-2.5 px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <LogOut size={13} />
                      {accountMismatch
                        ? 'Kijelentkezés és másik fiók használata'
                        : 'Másik fiókkal jelentkezem be'}
                    </button>
                  </div>
                )}

                {preview.requires_auth && (!user || showLoginForm) && (
                  <form onSubmit={(e) => void handleLoginAndConfirm(e)} className="space-y-3">
                    <div className="space-y-1">
                      <label htmlFor="checkin-email" className="text-xs font-bold text-slate-300">
                        E-mail-cím
                      </label>
                      <input
                        id="checkin-email"
                        type="email"
                        required
                        autoComplete="email"
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="nev@ceg.hu"
                        className="w-full px-3 py-2.5 rounded-xl bg-[#0b0e14] border border-[#222938] text-sm text-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor="checkin-password" className="text-xs font-bold text-slate-300">
                        Jelszó
                      </label>
                      <input
                        id="checkin-password"
                        type="password"
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#0b0e14] border border-[#222938] text-sm text-white"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={signingIn || confirming}
                      className="w-full py-3 px-4 rounded-xl bg-[#5ce1e6] hover:bg-[#49cdd2] text-slate-950 font-black text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <LogIn size={15} />
                      {signingIn || confirming
                        ? 'Folyamatban...'
                        : 'Bejelentkezés és jelenlét megerősítése'}
                    </button>
                  </form>
                )}

                {!preview.requires_auth && (
                  <button
                    type="button"
                    disabled={confirming}
                    onClick={() => void executeConfirm()}
                    className="w-full py-3 px-4 rounded-xl bg-[#5ce1e6] hover:bg-[#49cdd2] text-slate-950 font-black text-sm cursor-pointer disabled:opacity-50"
                  >
                    {confirming ? 'Rögzítés folyamatban...' : 'Jelenlét megerősítése'}
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
