import { useState } from 'react';
import { Mail, Lock, LogIn, AlertCircle, Eye, EyeOff, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useSiteSettings, getDynamicImageUrl } from '../services/siteSettingsService';

interface LoginPageProps {
  onNavigate: (page: string) => void;
}

export default function LoginPage({ onNavigate }: LoginPageProps) {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [confirmedNotice] = useState<boolean>(() => {
    try {
      const isConfirmedSuccess = sessionStorage.getItem('email_confirmed_success') === 'true';
      if (isConfirmedSuccess) {
        sessionStorage.removeItem('email_confirmed_success');
        return true;
      }
    } catch {
      void 0;
    }
    return false;
  });

  const siteSettings = useSiteSettings();
  const logoUrl = getDynamicImageUrl(siteSettings.logoUrl, '/logo.png', siteSettings.iconsUpdatedAt);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim()) { setError('Az email-cím megadása kötelező.'); return; }
    if (!password) { setError('A jelszó megadása kötelező.'); return; }

    setLoading(true);
    try {
      const result = await signIn(email, password);

      if (result.error) {
        setError(result.error);
        return;
      }

      try {
        const returnPage = sessionStorage.getItem('auth_return_page');
        if (returnPage) {
          sessionStorage.removeItem('auth_return_page');
          const returnHash = sessionStorage.getItem('auth_return_hash');
          if (returnHash) {
            sessionStorage.removeItem('auth_return_hash');
            window.location.hash = returnHash;
          }
          onNavigate(returnPage);
          return;
        }
      } catch {
        // Storage unavailable fallback
      }
      onNavigate('home');
    } catch {
      setError('Váratlan hiba történt a bejelentkezés során. Kérjük, próbálja újra.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#081B35] flex flex-col justify-between items-center px-4 py-10 text-white selection:bg-[#4165b4] selection:text-white overflow-x-hidden">
      <style>{`
        @keyframes etAuthCardEnter {
          from {
            opacity: 0;
            transform: translate3d(0, 10px, 0);
          }
          to {
            opacity: 1;
            transform: translate3d(0, 0, 0);
          }
        }
        @keyframes etAuthAmbientDrift {
          0% {
            transform: translate3d(0, 0, 0) scale(1);
          }
          100% {
            transform: translate3d(18px, -14px, 0) scale(1.06);
          }
        }
        .et-auth-card-enter {
          animation: etAuthCardEnter 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .et-auth-ambient-drift {
          animation: etAuthAmbientDrift 18s ease-in-out infinite alternate;
        }
        @media (prefers-reduced-motion: reduce) {
          .et-auth-card-enter,
          .et-auth-ambient-drift {
            animation: none !important;
            opacity: 1 !important;
            transform: none !important;
          }
        }
      `}</style>

      {/* Subtle ambient background depth */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse 80% 50% at 50% 0%, rgba(65, 101, 180, 0.16), transparent 70%)',
          }}
        />
        <div className="et-auth-ambient-drift absolute -top-28 -left-24 w-80 h-80 sm:w-[420px] sm:h-[420px] rounded-full bg-[#4165b4]/15 blur-[110px]" />
        <div className="et-auth-ambient-drift absolute -bottom-32 -right-24 w-80 h-80 sm:w-[440px] sm:h-[440px] rounded-full bg-[#1E3A64]/35 blur-[120px]" style={{ animationDelay: '-9s' }} />
      </div>

      {/* Top Bar / Back button */}
      <div className="relative z-10 w-full max-w-md flex items-center justify-between">
        <button
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-2 text-xs font-semibold text-gray-400 hover:text-white transition-colors cursor-pointer rounded-md px-1.5 py-1 -ml-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4165b4]/60"
        >
          <ArrowLeft size={14} />
          Vissza a főoldalra
        </button>
      </div>

      {/* Centered Auth Card */}
      <div className="relative z-10 w-full max-w-md my-auto py-6">
        <div className="et-auth-card-enter relative overflow-hidden bg-[#0C213E]/85 backdrop-blur-xl border border-[#264778]/85 rounded-3xl p-8 md:p-10 shadow-[0_24px_64px_-16px_rgba(2,8,20,0.78),0_8px_24px_-8px_rgba(8,27,53,0.65),0_0_0_1px_rgba(65,101,180,0.12),inset_0_1px_0_0_rgba(255,255,255,0.08)] space-y-6">
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#4165b4]/60 to-transparent" />
          {/* Brand Logo & Header */}
          <div className="text-center space-y-3">
            <button
              onClick={() => onNavigate('home')}
              className="inline-flex items-center gap-3 group rounded-xl px-2 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4165b4]/60 cursor-pointer"
            >
              <img
                src={logoUrl}
                alt={`${siteSettings.siteTitle || 'ÉpítőTudás'} logó`}
                className="h-10 max-h-12 max-w-[220px] w-auto object-contain transition-transform duration-200 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100 shrink-0"
                onError={(e) => {
                  (e.target as HTMLImageElement).src = '/logo.png';
                }}
              />
              <span className="text-2xl font-black tracking-tight">
                <span className="text-white">Építő</span>
                <span className="text-[#4165b4]">Tudás</span>
              </span>
            </button>
            <div>
              <h1 className="text-2xl font-black text-white tracking-tight">Bejelentkezés</h1>
              <p className="text-gray-400 text-xs md:text-sm mt-1">
                Üdvözöljük! Kérjük, adja meg fiókadatait a belépéshez.
              </p>
            </div>
          </div>

          {/* Email Confirmation Success Notice */}
          {confirmedNotice && (
            <div role="alert" className="flex items-start gap-3 p-4 bg-emerald-950/60 border border-emerald-500/30 rounded-2xl text-emerald-300 shadow-md">
              <CheckCircle2 size={20} className="shrink-0 mt-0.5 text-emerald-400" />
              <div className="text-xs font-medium leading-relaxed">
                <strong className="font-bold text-white block text-sm mb-0.5">Sikeres e-mail cím megerősítés! 🎉</strong>
                Fiókja sikeresen aktiválásra került. Kérjük, jelentkezzen be alább.
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Email Field */}
            <div>
              <label htmlFor="login-email" className="block text-xs font-bold text-gray-300 uppercase tracking-wider mb-1.5">
                Email-cím
              </label>
              <div className="relative group">
                <Mail size={16} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within:text-[#6b8fd9] transition-colors pointer-events-none" />
                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="pelda@email.hu"
                  className="w-full bg-[#081528]/90 border border-[#1E3A64] hover:border-[#2d538a] rounded-xl pl-10 pr-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:bg-[#09182e] focus:border-[#4165b4] focus:ring-2 focus:ring-[#4165b4]/35 focus:shadow-[0_0_0_3px_rgba(65,101,180,0.12)] transition-all duration-200 motion-reduce:transition-none"
                  autoComplete="email"
                />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-bold text-gray-300 uppercase tracking-wider">
                  Jelszó
                </label>
                <button
                  type="button"
                  onClick={() => onNavigate('forgot-password')}
                  className="text-xs font-semibold text-[#4165b4] hover:text-blue-300 transition-colors cursor-pointer rounded px-1 -mr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4165b4]/60"
                >
                  Elfelejtett jelszó?
                </button>
              </div>
              <div className="relative group">
                <Lock size={16} aria-hidden="true" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500 group-focus-within:text-[#6b8fd9] transition-colors pointer-events-none" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full bg-[#081528]/90 border border-[#1E3A64] hover:border-[#2d538a] rounded-xl pl-10 pr-10 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:bg-[#09182e] focus:border-[#4165b4] focus:ring-2 focus:ring-[#4165b4]/35 focus:shadow-[0_0_0_3px_rgba(65,101,180,0.12)] transition-all duration-200 motion-reduce:transition-none"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-pressed={showPassword}
                  aria-label={showPassword ? 'Jelszó elrejtése' : 'Jelszó megjelenítése'}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-300 transition-colors cursor-pointer rounded p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4165b4]/60"
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>

            {/* Error message */}
            {error && (
              <div role="alert" className="flex items-start gap-2.5 p-3.5 bg-red-950/60 border border-red-500/30 rounded-xl text-red-300 shadow-sm">
                <AlertCircle size={16} aria-hidden="true" className="flex-shrink-0 mt-0.5 text-red-400" />
                <p className="text-xs font-medium leading-relaxed">{error}</p>
              </div>
            )}

            {/* Primary Submit CTA */}
            <button
              type="submit"
              disabled={loading}
              className="w-full flex items-center justify-center gap-2 px-5 py-3.5 bg-[#4165b4] hover:bg-[#3658a1] active:bg-[#2d4a8a] text-white font-bold text-sm rounded-xl disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200 shadow-[0_10px_24px_-8px_rgba(65,101,180,0.55),inset_0_1px_0_0_rgba(255,255,255,0.18)] hover:shadow-[0_14px_28px_-8px_rgba(65,101,180,0.65),inset_0_1px_0_0_rgba(255,255,255,0.22)] hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4165b4] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0C213E] motion-reduce:transition-none motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100 cursor-pointer"
            >
              {loading ? (
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-solid border-white border-r-transparent" />
              ) : (
                <LogIn size={16} />
              )}
              {loading ? 'Bejelentkezés...' : 'Bejelentkezés'}
            </button>
          </form>

          {/* Register Prompt */}
          <div className="pt-4 border-t border-[#1E3A64]/60 text-center text-xs text-gray-400">
            Nincs még fiókja?{' '}
            <button
              onClick={() => onNavigate('register')}
              className="text-[#4165b4] hover:text-blue-300 font-bold transition-colors cursor-pointer ml-1 rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4165b4]/60"
            >
              Regisztráljon most
            </button>
          </div>
        </div>
      </div>

      {/* Footer copyright note */}
      <div className="relative z-10 text-center text-xs text-gray-500">
        © 2026 ÉpítőTudás. Minden jog fenntartva.
      </div>
    </div>
  );
}
