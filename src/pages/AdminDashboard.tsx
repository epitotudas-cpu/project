import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import {
  FileText,
  FolderTree,
  BookOpen,
  Drill,
  Users,
  ArrowRight,
  AlertCircle,
  RefreshCw,
  Clock,
  CheckCircle2,
  BookMarked,
  ShieldCheck,
  Building2,
  Megaphone,
  ScrollText,
  LayoutGrid,
  Sparkles,
  SlidersHorizontal,
  ChevronDown,
  RotateCcw,
  Save,
} from 'lucide-react';
import * as articleService from '../services/articleService';
import * as categoryService from '../services/categoryService';
import * as glossaryService from '../services/glossaryService';
import * as toolService from '../services/toolService';
import * as userService from '../services/userService';
import { getPendingModerationItems, type ModerationItem } from '../services/adminService';
import {
  useSiteSettings,
  adjustColorBrightness,
  getContrastTextColor,
  DEFAULT_VISUAL_EFFECTS,
  VISUAL_EFFECT_BOUNDS,
  getSiteSettings,
  getVisualEffectsCssVars,
  normalizeVisualEffects,
  saveSiteSettings,
  type VisualEffectsSettings,
} from '../services/siteSettingsService';
import type { AdminView } from '../components/AdminSidebar';

interface AdminDashboardProps {
  userEmail: string | null;
  onNavigateView: (view: AdminView) => void;
}

type StatKey = 'articles' | 'categories' | 'glossary' | 'tools' | 'users';

const STAT_CARDS: {
  key: StatKey;
  label: string;
  caption: string;
  icon: typeof FileText;
  view: AdminView;
}[] = [
  { key: 'articles', label: 'Cikkek', caption: 'Publikált és piszkozat', icon: FileText, view: 'articles' },
  { key: 'categories', label: 'Kategóriák', caption: 'Témakörök struktúrája', icon: FolderTree, view: 'categories' },
  { key: 'glossary', label: 'Fogalmak', caption: 'Szakmai kislexikon', icon: BookOpen, view: 'glossary' },
  { key: 'tools', label: 'Eszközök', caption: 'Kalkulátorok és gépek', icon: Drill, view: 'tools' },
  { key: 'users', label: 'Felhasználók', caption: 'Regisztrált fiókok', icon: Users, view: 'users' },
];

const QUICK_ACTIONS: {
  view: AdminView;
  badge: string;
  title: string;
  subtitle: string;
  icon: typeof BookMarked;
  wide?: boolean;
}[] = [
  {
    view: 'utmutatok',
    badge: 'Útmutatók',
    title: 'Kivitelezési Útmutatók',
    subtitle: 'Szakmai anyagok és lépések kezelése',
    icon: BookMarked,
  },
  {
    view: 'roles',
    badge: 'RBAC',
    title: 'Jogosultságok',
    subtitle: 'Szerepkörök és hozzáférési mátrix',
    icon: ShieldCheck,
  },
  {
    view: 'partners',
    badge: 'Partnerek',
    title: 'Partner Kezelés',
    subtitle: 'Cégek, iskolák és jelentkezések',
    icon: Building2,
  },
  {
    view: 'ads',
    badge: 'Hirdetés',
    title: 'Reklámhelyek',
    subtitle: 'Bannerek, pozíciók és csomagok',
    icon: Megaphone,
  },
  {
    view: 'audit',
    badge: 'Biztonság',
    title: 'Audit Napló',
    subtitle: 'Rendszeresemények és adminisztratív naplóbejegyzések áttekintése',
    icon: ScrollText,
    wide: true,
  },
];

function normalizeHex6(color: string | undefined, fallback: string): string {
  const raw = (color || '').trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw}`;
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw
      .split('')
      .map((c) => c + c)
      .join('')}`;
  }
  return fallback;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function AnimatedStatNumber({
  value,
  motionSpeed = 1,
  motionIntensity = 100,
}: {
  value: number;
  motionSpeed?: number;
  motionIntensity?: number;
}) {
  const disableAnim = prefersReducedMotion() || motionIntensity <= 0;
  const [displayValue, setDisplayValue] = useState(() => (disableAnim ? value : 0));
  const previousRef = useRef<number>(0);

  useEffect(() => {
    if (disableAnim) {
      previousRef.current = value;
      setDisplayValue(value);
      return;
    }

    const startValue = previousRef.current;
    if (startValue === value) {
      setDisplayValue(value);
      return;
    }

    const duration = Math.max(120, Math.round(360 / Math.max(0.5, motionSpeed)));
    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - elapsed, 3);
      const current = Math.round(startValue + (value - startValue) * eased);
      setDisplayValue(current);

      if (elapsed < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        previousRef.current = value;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, disableAnim, motionSpeed]);

  return <>{displayValue.toLocaleString('hu-HU')}</>;
}

export default function AdminDashboard({ userEmail, onNavigateView }: AdminDashboardProps) {
  const [counts, setCounts] = useState<Record<StatKey, number | null>>({
    articles: null,
    categories: null,
    glossary: null,
    tools: null,
    users: null,
  });
  const [pendingItems, setPendingItems] = useState<ModerationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  const siteSettings = useSiteSettings();
  const savedEffects = useMemo(
    () => normalizeVisualEffects(siteSettings.visualEffects),
    [siteSettings.visualEffects]
  );
  const [effectsOpen, setEffectsOpen] = useState(false);
  const [draftEffects, setDraftEffects] = useState<VisualEffectsSettings>(() => savedEffects);
  const [isDirtyEffects, setIsDirtyEffects] = useState(false);
  const [savingEffects, setSavingEffects] = useState(false);
  const [effectsSaveStatus, setEffectsSaveStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [effectsSaveError, setEffectsSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!isDirtyEffects) {
      setDraftEffects(savedEffects);
    }
  }, [savedEffects, isDirtyEffects]);

  const localEffectCssVars = useMemo(
    () => getVisualEffectsCssVars(draftEffects) as CSSProperties,
    [draftEffects]
  );

  const hasUnsavedEffects =
    draftEffects.glassOpacity !== savedEffects.glassOpacity ||
    draftEffects.glowIntensity !== savedEffects.glowIntensity ||
    draftEffects.glassBlur !== savedEffects.glassBlur ||
    draftEffects.shadowIntensity !== savedEffects.shadowIntensity ||
    draftEffects.motionIntensity !== savedEffects.motionIntensity ||
    draftEffects.motionSpeed !== savedEffects.motionSpeed;

  function updateDraftEffect<K extends keyof VisualEffectsSettings>(key: K, value: number) {
    setIsDirtyEffects(true);
    setEffectsSaveStatus('idle');
    setEffectsSaveError(null);
    setDraftEffects((prev) => normalizeVisualEffects({ ...prev, [key]: value }));
  }

  function handleResetEffects() {
    setIsDirtyEffects(true);
    setEffectsSaveStatus('idle');
    setEffectsSaveError(null);
    setDraftEffects({ ...DEFAULT_VISUAL_EFFECTS });
  }

  async function handleSaveEffects() {
    if (savingEffects) return;
    setSavingEffects(true);
    setEffectsSaveStatus('idle');
    setEffectsSaveError(null);
    try {
      const latestSettings = getSiteSettings();
      const normalized = normalizeVisualEffects(draftEffects);
      await saveSiteSettings({
        ...latestSettings,
        visualEffects: normalized,
      });
      setDraftEffects(normalized);
      setIsDirtyEffects(false);
      setEffectsSaveStatus('saved');
    } catch (err) {
      setEffectsSaveStatus('error');
      setEffectsSaveError(
        err instanceof Error ? err.message : 'A vizuális effektbeállítások mentése sikertelen.'
      );
    } finally {
      setSavingEffects(false);
    }
  }
  const cardBg = normalizeHex6(siteSettings.adminCardBgColor, '#111111');
  const cardHighlight = normalizeHex6(siteSettings.adminCardHighlightColor, '#FFC400');
  const textColor = getContrastTextColor(cardBg);
  const isLightCard = textColor === '#000000';
  const mutedTextColor = isLightCard ? '#475569' : '#94A3B8';
  const cardBorder = isLightCard
    ? 'rgba(15, 23, 42, 0.14)'
    : adjustColorBrightness(cardBg, 16);
  const innerCardBg = isLightCard
    ? 'rgba(15, 23, 42, 0.045)'
    : 'rgba(255, 255, 255, 0.045)';
  const skeletonBg = isLightCard
    ? 'rgba(15, 23, 42, 0.11)'
    : 'rgba(255, 255, 255, 0.11)';
  const badgeTextColor = isLightCard ? '#111827' : cardHighlight;
  const badgeBgColor = isLightCard ? `${cardHighlight}4D` : `${cardHighlight}1F`;

  async function loadCounts() {
    setLoading(true);
    setError(null);
    try {
      const COUNT_FOR: Record<StatKey, () => Promise<number>> = {
        articles: articleService.countArticles,
        categories: categoryService.countCategories,
        glossary: glossaryService.countGlossaryTerms,
        tools: toolService.countTools,
        users: userService.countUsers,
      };
      const keys: StatKey[] = ['articles', 'categories', 'glossary', 'tools', 'users'];
      const [results, pending] = await Promise.all([
        Promise.all(
          keys.map(async (key): Promise<readonly [StatKey, number]> => {
            const count = await COUNT_FOR[key]();
            return [key, count] as const;
          })
        ),
        getPendingModerationItems().catch(() => []),
      ]);
      const next = { ...counts };
      for (const [key, count] of results) {
        next[key] = count;
      }
      setCounts(next);
      setPendingItems(pending);
      setLastUpdated(
        new Date().toLocaleTimeString('hu-HU', {
          hour: '2-digit',
          minute: '2-digit',
        })
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba történt a statisztikák betöltésekor.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCounts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={localEffectCssVars} className="relative isolate space-y-6">
      {/* Ambient atmospheric backdrop so frosted glass cards blur real depth using existing theme tokens */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
      >
        <div
          className="absolute -top-24 right-[-6%] h-96 w-96 rounded-full blur-3xl"
          style={{
            opacity: 'calc(0.20 * var(--et-glow-intensity, 1))',
            background: `radial-gradient(circle, ${cardHighlight} 0%, transparent 70%)`,
          }}
        />
        <div
          className="absolute top-1/3 left-[12%] h-80 w-80 rounded-full blur-3xl"
          style={{
            opacity: 'calc(0.10 * var(--et-glow-intensity, 1))',
            background: `radial-gradient(circle, ${cardHighlight} 0%, transparent 72%)`,
          }}
        />
      </div>

      {/* Hero / Command Header */}
      <section
        style={{ borderColor: cardBorder, color: textColor }}
        className="et-admin-glass-hero et-dashboard-enter relative overflow-hidden border rounded-3xl p-5 sm:p-7"
      >
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px]"
          style={{
            background: `linear-gradient(90deg, ${cardHighlight}, ${cardHighlight}55 45%, transparent 90%)`,
          }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full blur-2xl"
          style={{
            opacity: 'calc(0.20 * var(--et-glow-intensity, 1))',
            background: `radial-gradient(circle, ${cardHighlight} 0%, transparent 70%)`,
          }}
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span
                style={{
                  backgroundColor: innerCardBg,
                  borderColor: cardBorder,
                  color: mutedTextColor,
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold tracking-wide uppercase"
              >
                <Sparkles size={12} style={{ color: badgeTextColor }} />
                <span>Vezérlőpult</span>
              </span>

              {!loading && !error && (
                <span
                  style={{
                    color: badgeTextColor,
                    backgroundColor: badgeBgColor,
                    borderColor: `${cardHighlight}50`,
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-bold"
                >
                  {pendingItems.length > 0 ? (
                    <>
                      <Clock size={12} />
                      <span>{pendingItems.length} várólistás elem</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={12} />
                      <span>Várólista tiszta</span>
                    </>
                  )}
                </span>
              )}
            </div>

            <div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight" style={{ color: textColor }}>
                Áttekintés
              </h1>
              <p className="text-sm mt-1" style={{ color: mutedTextColor }}>
                Üdvözöljük{userEmail ? `, ${userEmail}` : ''}! A platform legfontosabb mutatói és gyorsműveletei egy helyen.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start lg:self-center shrink-0">
            {lastUpdated && !loading && (
              <span
                style={{
                  backgroundColor: innerCardBg,
                  borderColor: cardBorder,
                  color: mutedTextColor,
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium"
              >
                <Clock size={13} style={{ color: badgeTextColor }} />
                <span>Frissítve: {lastUpdated}</span>
              </span>
            )}

            <button
              type="button"
              onClick={loadCounts}
              disabled={loading}
              aria-label="Statisztikák frissítése"
              style={{
                backgroundColor: badgeBgColor,
                borderColor: `${cardHighlight}55`,
                color: badgeTextColor,
              }}
              className="et-focus-ring inline-flex items-center justify-center gap-2 px-4 py-2.5 border text-sm font-bold rounded-xl hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
              <span>{loading ? 'Frissítés...' : 'Frissítés'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Collapsible Visual Effects Control Panel (Strictly Local Live Preview Until Saved) */}
      <section
        aria-label="Vizuális effektek vezérlése"
        style={{ borderColor: cardBorder, color: textColor }}
        className="et-admin-glass et-dashboard-enter border rounded-2xl overflow-hidden"
      >
        <button
          type="button"
          onClick={() => setEffectsOpen((prev) => !prev)}
          aria-expanded={effectsOpen}
          className="et-focus-ring w-full px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-left cursor-pointer hover:opacity-95 transition-opacity"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              style={{
                backgroundColor: badgeBgColor,
                color: badgeTextColor,
                borderColor: `${cardHighlight}40`,
              }}
              className="p-2 rounded-xl border shrink-0"
            >
              <SlidersHorizontal size={16} />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold" style={{ color: textColor }}>
                  Vizuális effektek
                </span>
                <span
                  style={{
                    color: badgeTextColor,
                    backgroundColor: badgeBgColor,
                    borderColor: `${cardHighlight}45`,
                  }}
                  className="px-2 py-0.5 rounded-full border text-[11px] font-bold"
                >
                  Élő előnézet
                </span>
                {hasUnsavedEffects && (
                  <span
                    style={{
                      color: badgeTextColor,
                      backgroundColor: innerCardBg,
                      borderColor: `${cardHighlight}55`,
                    }}
                    className="px-2 py-0.5 rounded-full border text-[11px] font-semibold"
                  >
                    Mentetlen módosítás
                  </span>
                )}
              </div>
              <p className="text-xs mt-0.5" style={{ color: mutedTextColor }}>
                Üvegfelület, ragyogás, elmosás, árnyék és animáció finomhangolása
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold hidden sm:inline" style={{ color: mutedTextColor }}>
              {effectsOpen ? 'Bezárás' : 'Testreszabás'}
            </span>
            <ChevronDown
              size={16}
              style={{ color: badgeTextColor }}
              className={`transition-transform duration-200 ${effectsOpen ? 'rotate-180' : ''}`}
            />
          </div>
        </button>

        {effectsOpen && (
          <div
            style={{ borderColor: cardBorder }}
            className="px-5 pb-5 pt-4 border-t space-y-5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(
                [
                  {
                    key: 'glassOpacity',
                    label: 'Üvegfelületek áttetszősége',
                    unit: '%',
                    bounds: VISUAL_EFFECT_BOUNDS.glassOpacity,
                  },
                  {
                    key: 'glowIntensity',
                    label: 'Ragyogás intenzitása',
                    unit: '%',
                    bounds: VISUAL_EFFECT_BOUNDS.glowIntensity,
                  },
                  {
                    key: 'glassBlur',
                    label: 'Háttérelmosás (blur)',
                    unit: ' px',
                    bounds: VISUAL_EFFECT_BOUNDS.glassBlur,
                  },
                  {
                    key: 'shadowIntensity',
                    label: 'Árnyék intenzitása',
                    unit: '%',
                    bounds: VISUAL_EFFECT_BOUNDS.shadowIntensity,
                  },
                  {
                    key: 'motionIntensity',
                    label: 'Animáció intenzitása',
                    unit: '%',
                    bounds: VISUAL_EFFECT_BOUNDS.motionIntensity,
                  },
                  {
                    key: 'motionSpeed',
                    label: 'Animáció sebessége',
                    unit: '×',
                    bounds: VISUAL_EFFECT_BOUNDS.motionSpeed,
                  },
                ] as const
              ).map(({ key, label, unit, bounds }) => {
                const currentValue = draftEffects[key];
                const formatted =
                  key === 'motionSpeed' ? currentValue.toFixed(1) : String(currentValue);
                return (
                  <label
                    key={key}
                    style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                    className="p-3.5 rounded-2xl border space-y-2 block"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold" style={{ color: textColor }}>
                        {label}
                      </span>
                      <span
                        className="text-xs font-bold tabular-nums shrink-0"
                        style={{ color: badgeTextColor }}
                      >
                        {formatted}
                        {unit}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={bounds.min}
                      max={bounds.max}
                      step={bounds.step}
                      value={currentValue}
                      aria-label={label}
                      onChange={(e) => updateDraftEffect(key, Number(e.target.value))}
                      style={{ accentColor: cardHighlight }}
                      className="et-focus-ring w-full cursor-pointer"
                    />
                  </label>
                );
              })}
            </div>

            {effectsSaveStatus === 'error' && effectsSaveError && (
              <div
                role="alert"
                className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl flex items-center gap-2.5"
              >
                <AlertCircle
                  size={16}
                  className={`${isLightCard ? 'text-red-700' : 'text-red-400'} shrink-0`}
                />
                <span className={`${isLightCard ? 'text-red-700' : 'text-red-400'} text-xs font-medium`}>
                  {effectsSaveError}
                </span>
              </div>
            )}

            {effectsSaveStatus === 'saved' && (
              <div
                role="status"
                style={{
                  backgroundColor: badgeBgColor,
                  borderColor: `${cardHighlight}45`,
                  color: badgeTextColor,
                }}
                className="p-3 rounded-xl border flex items-center gap-2 text-xs font-bold"
              >
                <CheckCircle2 size={15} />
                <span>A vizuális effektbeállítások sikeresen elmentve.</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <p className="text-[11px]" style={{ color: mutedTextColor }}>
                A csúszkák módosítása mentés előtt csak ezen az oldalon látható.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleResetEffects}
                  disabled={savingEffects}
                  style={{
                    backgroundColor: innerCardBg,
                    borderColor: cardBorder,
                    color: textColor,
                  }}
                  className="et-focus-ring inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-bold hover:opacity-90 cursor-pointer disabled:opacity-50 transition-all"
                >
                  <RotateCcw size={14} />
                  <span>Alaphelyzet</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveEffects}
                  disabled={savingEffects}
                  style={{
                    backgroundColor: badgeBgColor,
                    borderColor: `${cardHighlight}55`,
                    color: badgeTextColor,
                  }}
                  className="et-focus-ring inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-bold hover:opacity-90 cursor-pointer disabled:opacity-60 disabled:cursor-wait transition-all"
                >
                  <Save size={14} />
                  <span>{savingEffects ? 'Mentés...' : 'Mentés'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          className="et-dashboard-enter p-4 bg-red-500/10 border border-red-500/30 rounded-2xl flex items-center gap-3"
        >
          <AlertCircle size={18} className={`${isLightCard ? 'text-red-700' : 'text-red-400'} flex-shrink-0`} />
          <p className={`${isLightCard ? 'text-red-700' : 'text-red-400'} text-sm flex-1`}>{error}</p>
          <button
            type="button"
            onClick={loadCounts}
            className={`et-focus-ring px-3 py-1.5 rounded-lg bg-red-500/15 ${
              isLightCard ? 'text-red-800' : 'text-red-300'
            } text-xs font-bold hover:bg-red-500/25 transition-colors cursor-pointer shrink-0`}
          >
            Újrapróbálás
          </button>
        </div>
      )}

      {/* 5 Interactive Layered KPI Cards */}
      <section aria-label="Platform statisztikák" className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5 sm:gap-4">
        {STAT_CARDS.map(({ key, label, caption, icon: Icon, view }, index) => {
          const value = counts[key];
          const isInitialLoading = value === null;
          return (
            <button
              key={key}
              type="button"
              disabled={isInitialLoading}
              onClick={() => onNavigateView(view)}
              style={{
                borderColor: cardBorder,
                color: textColor,
                animationDelay: `${index * 45}ms`,
              }}
              className={`et-admin-glass et-admin-kpi-card et-dashboard-enter et-focus-ring relative overflow-hidden border rounded-2xl p-4 sm:p-5 text-left flex flex-col justify-between group cursor-pointer disabled:opacity-75 disabled:cursor-wait ${
                key === 'users' ? 'col-span-2 lg:col-span-1' : ''
              }`}
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full blur-xl opacity-20 group-hover:opacity-35 transition-opacity"
                style={{
                  background: `radial-gradient(circle, ${cardHighlight} 0%, transparent 70%)`,
                }}
              />

              <div className="relative flex items-start justify-between gap-2 w-full">
                <div className="min-w-0">
                  <div className="text-xs sm:text-sm font-bold truncate" style={{ color: textColor }}>
                    {label}
                  </div>
                  <div className="text-[11px] truncate mt-0.5" style={{ color: mutedTextColor }}>
                    {caption}
                  </div>
                </div>
                <span
                  style={{
                    backgroundColor: badgeBgColor,
                    color: badgeTextColor,
                    borderColor: `${cardHighlight}40`,
                  }}
                  className="p-2.5 rounded-xl border shrink-0 group-hover:scale-105 transition-transform"
                >
                  <Icon size={17} />
                </span>
              </div>

              <div className="relative mt-4 h-10 flex items-end">
                {isInitialLoading ? (
                  <div
                    style={{ backgroundColor: skeletonBg }}
                    className="h-8 w-20 rounded-lg animate-pulse"
                  />
                ) : (
                  <p className="text-3xl sm:text-4xl font-black tracking-tight tabular-nums" style={{ color: textColor }}>
                    <AnimatedStatNumber
                      value={value}
                      motionSpeed={draftEffects.motionSpeed}
                      motionIntensity={draftEffects.motionIntensity}
                    />
                  </p>
                )}
              </div>

              <div
                style={{ borderColor: cardBorder }}
                className="relative mt-4 pt-3 border-t w-full flex items-center justify-between text-xs font-bold"
              >
                <span style={{ color: badgeTextColor }}>Megnyitás</span>
                <ArrowRight
                  size={14}
                  style={{ color: badgeTextColor }}
                  className="opacity-75 group-hover:opacity-100 group-hover:translate-x-1 transition-all"
                />
              </div>
            </button>
          );
        })}
      </section>

      {/* Asymmetric Lower Composition: Moderation (5 cols) + Quick Platform Actions (7 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-stretch">
        {/* Moderation Queue Panel */}
        <div
          style={{ borderColor: cardBorder, color: textColor, animationDelay: '180ms' }}
          className="lg:col-span-5 et-admin-glass et-dashboard-enter border rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4"
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3 border-b pb-4" style={{ borderColor: cardBorder }}>
              <div className="flex items-center gap-3 min-w-0">
                <span
                  style={{
                    backgroundColor: badgeBgColor,
                    color: badgeTextColor,
                    borderColor: `${cardHighlight}40`,
                  }}
                  className="p-2.5 rounded-xl border shrink-0"
                >
                  <Clock size={18} />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-base sm:text-lg font-bold truncate" style={{ color: textColor }}>
                      Moderációs Várólista
                    </h2>
                    {!loading && (
                      <span
                        style={{
                          color: badgeTextColor,
                          backgroundColor: badgeBgColor,
                          borderColor: `${cardHighlight}45`,
                        }}
                        className="px-2 py-0.5 rounded-full border text-[11px] font-bold tabular-nums"
                      >
                        {pendingItems.length}
                      </span>
                    )}
                  </div>
                  <p className="text-xs truncate" style={{ color: mutedTextColor }}>
                    Jóváhagyásra váró tartalmak
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onNavigateView('moderation')}
                style={{
                  color: badgeTextColor,
                  backgroundColor: innerCardBg,
                  borderColor: cardBorder,
                }}
                className="et-focus-ring px-3 py-1.5 rounded-xl border text-xs font-bold hover:opacity-90 flex items-center gap-1 cursor-pointer group shrink-0 transition-all"
              >
                <span>Megnyitás</span>
                <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
              </button>
            </div>

            <div className="space-y-2.5">
              {loading ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                    className="h-[62px] p-3.5 rounded-2xl border flex items-center justify-between gap-3"
                  >
                    <div className="space-y-2 flex-1 min-w-0">
                      <div style={{ backgroundColor: skeletonBg }} className="h-3.5 w-2/3 rounded animate-pulse" />
                      <div style={{ backgroundColor: skeletonBg }} className="h-2.5 w-1/3 rounded animate-pulse" />
                    </div>
                    <div style={{ backgroundColor: skeletonBg }} className="h-6 w-16 rounded-lg animate-pulse shrink-0" />
                  </div>
                ))
              ) : pendingItems.length === 0 ? (
                <div
                  style={{ backgroundColor: innerCardBg, borderColor: cardBorder }}
                  className="p-6 rounded-2xl border text-center flex flex-col items-center justify-center gap-3 min-h-[210px]"
                >
                  <span
                    style={{
                      backgroundColor: badgeBgColor,
                      color: badgeTextColor,
                      borderColor: `${cardHighlight}45`,
                    }}
                    className="p-3 rounded-2xl border"
                  >
                    <CheckCircle2 size={22} />
                  </span>
                  <div className="space-y-1">
                    <div className="text-sm font-bold" style={{ color: textColor }}>
                      Minden tartalom ellenőrzött
                    </div>
                    <p className="text-xs max-w-[260px]" style={{ color: mutedTextColor }}>
                      Jelenleg nincs jóváhagyásra váró tartalom a moderációs sorban.
                    </p>
                  </div>
                </div>
              ) : (
                pendingItems.slice(0, 4).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigateView('moderation')}
                    style={{ borderColor: cardBorder }}
                    className="et-admin-glass-tile et-focus-ring w-full p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-left cursor-pointer group"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate" style={{ color: textColor }}>
                        {item.title}
                      </div>
                      <div className="text-xs truncate mt-0.5" style={{ color: mutedTextColor }}>
                        {item.type} • {item.author}
                      </div>
                    </div>
                    <span
                      style={{
                        color: badgeTextColor,
                        backgroundColor: badgeBgColor,
                        borderColor: `${cardHighlight}45`,
                      }}
                      className="text-[11px] font-bold px-2.5 py-1 rounded-lg border shrink-0"
                    >
                      Várakozik
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {!loading && pendingItems.length > 4 && (
            <button
              type="button"
              onClick={() => onNavigateView('moderation')}
              style={{ color: badgeTextColor }}
              className="et-focus-ring text-xs font-bold hover:underline inline-flex items-center gap-1 self-start cursor-pointer"
            >
              <span>További {pendingItems.length - 4} elem megtekintése</span>
              <ArrowRight size={13} />
            </button>
          )}
        </div>

        {/* Quick Platform Actions Panel */}
        <div
          style={{ borderColor: cardBorder, color: textColor, animationDelay: '220ms' }}
          className="lg:col-span-7 et-admin-glass et-dashboard-enter border rounded-3xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start justify-between gap-3 border-b pb-4" style={{ borderColor: cardBorder }}>
            <div className="flex items-center gap-3">
              <span
                style={{
                  backgroundColor: badgeBgColor,
                  color: badgeTextColor,
                  borderColor: `${cardHighlight}40`,
                }}
                className="p-2.5 rounded-xl border shrink-0"
              >
                <LayoutGrid size={18} />
              </span>
              <div>
                <h2 className="text-base sm:text-lg font-bold" style={{ color: textColor }}>
                  Gyors Platform Műveletek
                </h2>
                <p className="text-xs" style={{ color: mutedTextColor }}>
                  Kiemelt adminisztratív modulok közvetlen elérése
                </p>
              </div>
            </div>

            <span
              style={{
                backgroundColor: innerCardBg,
                borderColor: cardBorder,
                color: mutedTextColor,
              }}
              className="px-2.5 py-1 rounded-full border text-[11px] font-semibold shrink-0"
            >
              {QUICK_ACTIONS.length} modul
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {QUICK_ACTIONS.map((action) => {
              const ActionIcon = action.icon;
              return (
                <button
                  key={action.view}
                  type="button"
                  onClick={() => onNavigateView(action.view)}
                  style={{ borderColor: cardBorder }}
                  className={`et-admin-glass-tile et-focus-ring p-4 border rounded-2xl text-left cursor-pointer group flex items-start gap-3.5 ${
                    action.wide ? 'sm:col-span-2' : ''
                  }`}
                >
                  <span
                    style={{
                      backgroundColor: badgeBgColor,
                      color: badgeTextColor,
                      borderColor: `${cardHighlight}40`,
                    }}
                    className="p-2.5 rounded-xl border shrink-0 group-hover:scale-105 transition-transform"
                  >
                    <ActionIcon size={18} />
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[11px] font-bold uppercase tracking-wider"
                        style={{ color: badgeTextColor }}
                      >
                        {action.badge}
                      </span>
                      <ArrowRight
                        size={14}
                        style={{ color: badgeTextColor }}
                        className="opacity-60 group-hover:opacity-100 group-hover:translate-x-1 transition-all shrink-0"
                      />
                    </div>
                    <div className="text-sm font-bold leading-snug mt-0.5" style={{ color: textColor }}>
                      {action.title}
                    </div>
                    <div className="text-xs mt-1 leading-relaxed" style={{ color: mutedTextColor }}>
                      {action.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
