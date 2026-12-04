import { useState, useEffect } from 'react';
import { readAppConfig, writeAppConfig } from './appConfigService';

export interface VisualEffectsSettings {
  glassOpacity: number;
  glowIntensity: number;
  glassBlur: number;
  shadowIntensity: number;
  motionIntensity: number;
  motionSpeed: number;
}

export const DEFAULT_VISUAL_EFFECTS: VisualEffectsSettings = {
  glassOpacity: 66,
  glowIntensity: 100,
  glassBlur: 16,
  shadowIntensity: 100,
  motionIntensity: 100,
  motionSpeed: 1,
};

export const VISUAL_EFFECT_BOUNDS = {
  glassOpacity: { min: 45, max: 95, step: 1 },
  glowIntensity: { min: 0, max: 150, step: 5 },
  glassBlur: { min: 0, max: 28, step: 1 },
  shadowIntensity: { min: 0, max: 150, step: 5 },
  motionIntensity: { min: 0, max: 150, step: 5 },
  motionSpeed: { min: 0.5, max: 2, step: 0.1 },
} as const;

function clampEffectNumber(value: unknown, min: number, max: number, fallback: number, decimals = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  if (decimals <= 0) return Math.round(clamped);
  const factor = Math.pow(10, decimals);
  return Math.round(clamped * factor) / factor;
}

export function normalizeVisualEffects(input?: unknown): VisualEffectsSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ...DEFAULT_VISUAL_EFFECTS };
  }
  const raw = input as Partial<Record<keyof VisualEffectsSettings, unknown>>;
  return {
    glassOpacity: clampEffectNumber(
      raw.glassOpacity,
      VISUAL_EFFECT_BOUNDS.glassOpacity.min,
      VISUAL_EFFECT_BOUNDS.glassOpacity.max,
      DEFAULT_VISUAL_EFFECTS.glassOpacity
    ),
    glowIntensity: clampEffectNumber(
      raw.glowIntensity,
      VISUAL_EFFECT_BOUNDS.glowIntensity.min,
      VISUAL_EFFECT_BOUNDS.glowIntensity.max,
      DEFAULT_VISUAL_EFFECTS.glowIntensity
    ),
    glassBlur: clampEffectNumber(
      raw.glassBlur,
      VISUAL_EFFECT_BOUNDS.glassBlur.min,
      VISUAL_EFFECT_BOUNDS.glassBlur.max,
      DEFAULT_VISUAL_EFFECTS.glassBlur
    ),
    shadowIntensity: clampEffectNumber(
      raw.shadowIntensity,
      VISUAL_EFFECT_BOUNDS.shadowIntensity.min,
      VISUAL_EFFECT_BOUNDS.shadowIntensity.max,
      DEFAULT_VISUAL_EFFECTS.shadowIntensity
    ),
    motionIntensity: clampEffectNumber(
      raw.motionIntensity,
      VISUAL_EFFECT_BOUNDS.motionIntensity.min,
      VISUAL_EFFECT_BOUNDS.motionIntensity.max,
      DEFAULT_VISUAL_EFFECTS.motionIntensity
    ),
    motionSpeed: clampEffectNumber(
      raw.motionSpeed,
      VISUAL_EFFECT_BOUNDS.motionSpeed.min,
      VISUAL_EFFECT_BOUNDS.motionSpeed.max,
      DEFAULT_VISUAL_EFFECTS.motionSpeed,
      1
    ),
  };
}

export function getVisualEffectsCssVars(input?: Partial<VisualEffectsSettings> | null): Record<string, string> {
  const v = normalizeVisualEffects(input);
  return {
    '--et-glass-bg-opacity': `${v.glassOpacity}%`,
    '--et-glass-hero-opacity': `${Math.min(98, v.glassOpacity + 4)}%`,
    '--et-glow-intensity': (v.glowIntensity / 100).toFixed(2),
    '--et-glass-blur': `${v.glassBlur}px`,
    '--et-glass-blur-hero': `${Math.min(32, v.glassBlur + 4)}px`,
    '--et-shadow-intensity': (v.shadowIntensity / 100).toFixed(2),
    '--et-motion-intensity': (v.motionIntensity / 100).toFixed(2),
    '--et-motion-speed': v.motionSpeed.toString(),
    '--et-motion-fast': `${Math.round(160 / v.motionSpeed)}ms`,
    '--et-motion-base': `${Math.round(260 / v.motionSpeed)}ms`,
  };
}

export interface AdminDesignSettings {
  mutedContrast: number;
  borderIntensity: number;
  cardRadius: number;
  controlRadius: number;
  modalRadius: number;
  cardGap: number;
  cardPadding: number;
  controlHeight: number;
  baseFontSize: number;
  headingFontScale: number;
  mutedFontScale: number;
  headingWeight: number;
  hoverLift: number;
  focusRingWidth: number;
  reducedMotion: boolean;
}

export const DEFAULT_ADMIN_DESIGN: AdminDesignSettings = {
  mutedContrast: 62,
  borderIntensity: 100,
  cardRadius: 16,
  controlRadius: 12,
  modalRadius: 24,
  cardGap: 16,
  cardPadding: 20,
  controlHeight: 38,
  baseFontSize: 14,
  headingFontScale: 100,
  mutedFontScale: 100,
  headingWeight: 800,
  hoverLift: 100,
  focusRingWidth: 2,
  reducedMotion: false,
};

export const ADMIN_DESIGN_BOUNDS = {
  mutedContrast: { min: 35, max: 85, step: 1 },
  borderIntensity: { min: 20, max: 180, step: 5 },
  cardRadius: { min: 8, max: 28, step: 1 },
  controlRadius: { min: 6, max: 20, step: 1 },
  modalRadius: { min: 12, max: 32, step: 1 },
  cardGap: { min: 8, max: 32, step: 2 },
  cardPadding: { min: 12, max: 32, step: 2 },
  controlHeight: { min: 32, max: 52, step: 2 },
  baseFontSize: { min: 12, max: 17, step: 1 },
  headingFontScale: { min: 85, max: 135, step: 5 },
  mutedFontScale: { min: 85, max: 120, step: 5 },
  headingWeight: { min: 600, max: 900, step: 100 },
  hoverLift: { min: 0, max: 150, step: 5 },
  focusRingWidth: { min: 1, max: 4, step: 1 },
} as const;

export function normalizeAdminDesign(input?: unknown): AdminDesignSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ...DEFAULT_ADMIN_DESIGN };
  }
  const raw = input as Partial<Record<keyof AdminDesignSettings, unknown>>;
  return {
    mutedContrast: clampEffectNumber(raw.mutedContrast, ADMIN_DESIGN_BOUNDS.mutedContrast.min, ADMIN_DESIGN_BOUNDS.mutedContrast.max, DEFAULT_ADMIN_DESIGN.mutedContrast),
    borderIntensity: clampEffectNumber(raw.borderIntensity, ADMIN_DESIGN_BOUNDS.borderIntensity.min, ADMIN_DESIGN_BOUNDS.borderIntensity.max, DEFAULT_ADMIN_DESIGN.borderIntensity),
    cardRadius: clampEffectNumber(raw.cardRadius, ADMIN_DESIGN_BOUNDS.cardRadius.min, ADMIN_DESIGN_BOUNDS.cardRadius.max, DEFAULT_ADMIN_DESIGN.cardRadius),
    controlRadius: clampEffectNumber(raw.controlRadius, ADMIN_DESIGN_BOUNDS.controlRadius.min, ADMIN_DESIGN_BOUNDS.controlRadius.max, DEFAULT_ADMIN_DESIGN.controlRadius),
    modalRadius: clampEffectNumber(raw.modalRadius, ADMIN_DESIGN_BOUNDS.modalRadius.min, ADMIN_DESIGN_BOUNDS.modalRadius.max, DEFAULT_ADMIN_DESIGN.modalRadius),
    cardGap: clampEffectNumber(raw.cardGap, ADMIN_DESIGN_BOUNDS.cardGap.min, ADMIN_DESIGN_BOUNDS.cardGap.max, DEFAULT_ADMIN_DESIGN.cardGap),
    cardPadding: clampEffectNumber(raw.cardPadding, ADMIN_DESIGN_BOUNDS.cardPadding.min, ADMIN_DESIGN_BOUNDS.cardPadding.max, DEFAULT_ADMIN_DESIGN.cardPadding),
    controlHeight: clampEffectNumber(raw.controlHeight, ADMIN_DESIGN_BOUNDS.controlHeight.min, ADMIN_DESIGN_BOUNDS.controlHeight.max, DEFAULT_ADMIN_DESIGN.controlHeight),
    baseFontSize: clampEffectNumber(raw.baseFontSize, ADMIN_DESIGN_BOUNDS.baseFontSize.min, ADMIN_DESIGN_BOUNDS.baseFontSize.max, DEFAULT_ADMIN_DESIGN.baseFontSize),
    headingFontScale: clampEffectNumber(raw.headingFontScale, ADMIN_DESIGN_BOUNDS.headingFontScale.min, ADMIN_DESIGN_BOUNDS.headingFontScale.max, DEFAULT_ADMIN_DESIGN.headingFontScale),
    mutedFontScale: clampEffectNumber(raw.mutedFontScale, ADMIN_DESIGN_BOUNDS.mutedFontScale.min, ADMIN_DESIGN_BOUNDS.mutedFontScale.max, DEFAULT_ADMIN_DESIGN.mutedFontScale),
    headingWeight: clampEffectNumber(raw.headingWeight, ADMIN_DESIGN_BOUNDS.headingWeight.min, ADMIN_DESIGN_BOUNDS.headingWeight.max, DEFAULT_ADMIN_DESIGN.headingWeight),
    hoverLift: clampEffectNumber(raw.hoverLift, ADMIN_DESIGN_BOUNDS.hoverLift.min, ADMIN_DESIGN_BOUNDS.hoverLift.max, DEFAULT_ADMIN_DESIGN.hoverLift),
    focusRingWidth: clampEffectNumber(raw.focusRingWidth, ADMIN_DESIGN_BOUNDS.focusRingWidth.min, ADMIN_DESIGN_BOUNDS.focusRingWidth.max, DEFAULT_ADMIN_DESIGN.focusRingWidth),
    reducedMotion: typeof raw.reducedMotion === 'boolean' ? raw.reducedMotion : DEFAULT_ADMIN_DESIGN.reducedMotion,
  };
}

export function getAdminDesignCssVars(input?: Partial<AdminDesignSettings> | null): Record<string, string> {
  const d = normalizeAdminDesign(input);
  return {
    '--et-muted-contrast': `${d.mutedContrast}%`,
    '--et-border-intensity': (d.borderIntensity / 100).toFixed(2),
    '--et-radius-card': `${d.cardRadius}px`,
    '--et-radius-control': `${d.controlRadius}px`,
    '--et-radius-modal': `${d.modalRadius}px`,
    '--et-gap-card': `${d.cardGap}px`,
    '--et-padding-card': `${d.cardPadding}px`,
    '--et-control-height': `${d.controlHeight}px`,
    '--et-font-size-base': `${d.baseFontSize}px`,
    '--et-heading-scale': (d.headingFontScale / 100).toFixed(2),
    '--et-muted-scale': (d.mutedFontScale / 100).toFixed(2),
    '--et-font-size-heading': `${(d.baseFontSize * 1.35 * (d.headingFontScale / 100)).toFixed(1)}px`,
    '--et-font-size-muted': `${(d.baseFontSize * 0.85 * (d.mutedFontScale / 100)).toFixed(1)}px`,
    '--et-font-weight-heading': String(d.headingWeight),
    '--et-hover-lift': d.reducedMotion ? '0' : (d.hoverLift / 100).toFixed(2),
    '--et-focus-ring-width': `${d.focusRingWidth}px`,
  };
}

export function getAdminScopeCssVars(settings?: Partial<SiteSettings> | null): Record<string, string> {
  const adminAccent = settings?.adminAccentColor || '#FFC400';
  const adminBg = settings?.adminBgColor || '#0A0A0A';
  const adminCardBg = settings?.adminCardBgColor || '#111111';
  const adminCardHighlight = settings?.adminCardHighlightColor || '#FFC400';
  const adminInputBg = settings?.adminInputBgColor || adjustColorBrightness(adminCardBg, -4);
  const adminSurfaceBg = settings?.adminSurfaceBgColor || adjustColorBrightness(adminCardBg, 4);
  const adminBorder = settings?.adminBorderColor || adjustColorBrightness(adminCardBg, 12);
  const design = normalizeAdminDesign(settings?.adminDesign);
  const effectVars = getVisualEffectsCssVars(settings?.visualEffects);
  const designVars = getAdminDesignCssVars(design);

  if (design.reducedMotion) {
    effectVars['--et-motion-intensity'] = '0.00';
    effectVars['--et-motion-fast'] = '0ms';
    effectVars['--et-motion-base'] = '0ms';
  }

  return {
    '--color-admin-accent': adminAccent,
    '--color-admin-accent-hover': adjustColorBrightness(adminAccent, -15),
    '--color-admin-accent-light': adjustColorBrightness(adminAccent, 15),
    '--color-admin-bg': adminBg,
    '--color-admin-card': adjustColorBrightness(adminBg, 4),
    '--color-admin-sidebar': adjustColorBrightness(adminBg, 2),
    '--color-admin-border': adjustColorBrightness(adminBg, 12),
    '--color-admin-card-bg': adminCardBg,
    '--color-admin-card-border': adminBorder,
    '--color-admin-input-bg': adminInputBg,
    '--color-admin-surface-bg': adminSurfaceBg,
    '--color-admin-card-highlight': adminCardHighlight,
    '--color-admin-card-highlight-bg': `${adminCardHighlight}1C`,
    ...effectVars,
    ...designVars,
  };
}

export interface SavedColorSwatch {
  id: string;
  targetKey: string;
  label: string;
  color: string;
}

export interface SiteSettings {
  // Branding & Design
  siteTitle: string;
  tagline: string;
  logoUrl: string;
  primaryColor: string;
  themeMode: 'dark' | 'light';

  // Admin Panel Custom Colors
  adminAccentColor?: string;
  adminBgColor?: string;
  adminCardBgColor?: string;
  adminCardHighlightColor?: string;
  adminInputBgColor?: string;
  adminSurfaceBgColor?: string;
  adminBorderColor?: string;
  savedColorSwatches?: SavedColorSwatch[];

  // Centralized Visual Effects (Dashboard / Glassmorphism & Motion)
  visualEffects?: VisualEffectsSettings;
  // Centralized Admin Design System (Shapes, Spacing, Typography, Interactions)
  adminDesign?: AdminDesignSettings;

  // Customizable Section Texts & Content Styling
  heroMainTitle: string;
  heroSubtitle: string;
  newsletterTitle: string;
  newsletterDescription: string;
  footerDescription: string;

  // Navigation Menu Toggles
  enabledNavItems: {
    home: boolean;
    category: boolean;
    glossary: boolean;
    tool: boolean;
    courses: boolean;
    careers: boolean;
    partners: boolean;
  };

  // Monetization & Ads
  showTopBanners: boolean;
  showSidebarAds: boolean;
  showAffiliateOffers: boolean;

  // Webhely ikonok, gyorshívó és megosztás (Icons, PWA & Social Sharing)
  faviconIcoUrl?: string;
  faviconSvgUrl?: string;
  faviconPngUrl?: string;
  pwaIcon192Url?: string;
  pwaIcon512Url?: string;
  appleTouchIconUrl?: string;

  ogImageUrl?: string;
  ogTitle?: string;
  ogDescription?: string;

  pwaAppName?: string;
  pwaShortName?: string;
  pwaThemeColor?: string;
  pwaBackgroundColor?: string;

  iconsUpdatedAt?: number;

  // System & Security
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowRegistration: boolean;
  requireAuthForDetailedGlossary: boolean;

  // SEO & Robots.txt (AI Crawlers / Google-Extended Opt-out)
  googleExtendedOptOut?: boolean;
  blockAiCrawlers?: boolean;
  customRobotsTxtRules?: string;

  // E-mail & SMTP Configuration
  smtpSettings?: SmtpSettings;
}

export interface SmtpSettings {
  provider: string;
  server: string;
  authEnabled: boolean;
  username: string; // Consumer Key
  password: string; // Consumer Secret
  ports: {
    ssl: string[];
    nonSsl: string[];
  };
  senderEmail: string;
  senderName: string;
  dnsRecords: {
    spf: {
      domain: string;
      value: string;
      existingInstruction: string;
    };
    dkim: {
      domain: string;
      value: string;
    };
    dmarc: {
      domain: string;
      value: string;
    };
  };
}

export const DEFAULT_SMTP_SETTINGS: SmtpSettings = {
  provider: 'Resend',
  server: 'smtp.resend.com',
  authEnabled: true,
  username: 'resend',
  password: 'RESEND_API_KEY (re_...)',
  ports: {
    ssl: ['465'],
    nonSsl: ['587', '25'],
  },
  senderEmail: 'info@epitotudas.hu',
  senderName: 'ÉpítőTudás',
  dnsRecords: {
    spf: {
      domain: '@ (vagy feladó domén)',
      value: 'v=spf1 include:amazonses.com ~all',
      existingInstruction: 'Ha már létezik SPF rekord, szúrja be az include:amazonses.com elemet közvetlenül a v=spf1 szegmens után.',
    },
    dkim: {
      domain: 'resend._domainkey',
      value: 'A Resend Dashboard-on (https://resend.com/domains) generált egyedi DKIM / MX rekordok',
    },
    dmarc: {
      domain: '_dmarc',
      value: 'v=DMARC1; p=none;',
    },
  },
};

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  siteTitle: 'ÉpítőTudás',
  tagline: 'Építőipari Tudásbázis & Szakmai Enciklopédia',
  logoUrl: '/logo.png',
  primaryColor: '#4165b4',
  themeMode: 'dark',

  adminAccentColor: '#3B82F6',
  adminBgColor: '#423f3e',
  adminCardBgColor: '#2b2e36',
  adminCardHighlightColor: '#EC4899',
  visualEffects: { ...DEFAULT_VISUAL_EFFECTS },
  adminDesign: { ...DEFAULT_ADMIN_DESIGN },

  heroMainTitle: 'Magyarország építőipari tudásbázisa',
  heroSubtitle: 'Szakmai enciklopédia, megbízható útmutatók, kalkulátorok és szerszámkatalógus szakembereknek, tanulóknak és kivitelezőknek egyaránt.',
  newsletterTitle: 'Szakmai hírlevél',
  newsletterDescription: 'Heti frissítések, új cikkek, szakmai tippek és iparági újdonságok közvetlenül az e-mail fiókodba.',
  footerDescription: 'Magyarország legátfogóbb online építőipari tudásbázisa. Szakembereknek és tanulóknak egyaránt.',

  enabledNavItems: {
    home: true,
    category: true,
    glossary: true,
    tool: true,
    courses: true,
    careers: true,
    partners: true,
  },

  showTopBanners: true,
  showSidebarAds: true,
  showAffiliateOffers: true,

  faviconIcoUrl: '/favicon.ico',
  faviconSvgUrl: '',
  faviconPngUrl: '/favicon-32x32.png',
  pwaIcon192Url: '/android-chrome-192x192.png',
  pwaIcon512Url: '/android-chrome-512x512.png',
  appleTouchIconUrl: '/apple-touch-icon.png',

  ogImageUrl: '/site-tile.png',
  ogTitle: 'ÉpítőTudás',
  ogDescription: 'Építőipari tudásbázis szakembereknek, tanulóknak és kivitelezőknek.',

  pwaAppName: 'ÉpítőTudás',
  pwaShortName: 'ÉpítőTudás',
  pwaThemeColor: '#484b6a',
  pwaBackgroundColor: '#2b2e36',

  iconsUpdatedAt: 1787313602476,

  maintenanceMode: false,
  maintenanceMessage: 'Az oldal jelenleg karbantartás alatt áll. Kérjük, látogass vissza később!',
  allowRegistration: true,
  requireAuthForDetailedGlossary: true,

  googleExtendedOptOut: false,
  blockAiCrawlers: false,
  customRobotsTxtRules: '',

  smtpSettings: DEFAULT_SMTP_SETTINGS,
};

export function generateRobotsTxt(settings: SiteSettings): string {
  const lines: string[] = ['User-agent: *', 'Allow: /', ''];

  if (settings?.googleExtendedOptOut) {
    lines.push('# Google-Extended AI Crawler Opt-out (AKTÍV - Disallow / Tiltva)');
    lines.push('User-agent: Google-Extended');
    lines.push('Disallow: /');
    lines.push('');
  } else {
    lines.push('# Google-Extended AI Crawler Opt-out (INAKTÍV - Allow / Feloldva / Engedélyezve)');
    lines.push('User-agent: Google-Extended');
    lines.push('Allow: /');
    lines.push('');
  }

  if (settings?.blockAiCrawlers) {
    lines.push('# Egyéb AI Robotok (GPTBot, CCBot, Claude-Web, Anthropic, PerplexityBot) (AKTÍV - Tiltva)');
    const aiBots = ['GPTBot', 'CCBot', 'Claude-Web', 'Anthropic-ai', 'PerplexityBot'];
    for (const bot of aiBots) {
      lines.push(`User-agent: ${bot}`);
      lines.push('Disallow: /');
    }
    lines.push('');
  }

  if (settings?.customRobotsTxtRules?.trim()) {
    lines.push('# Egyedi Beállított Szabályok');
    lines.push(settings.customRobotsTxtRules.trim());
    lines.push('');
  }

  lines.push('Sitemap: https://epitotudas.hu/sitemap.xml');
  return lines.join('\n');
}

const STORAGE_KEY = 'epitotudas_site_settings_v1';
const BACKUP_STORAGE_KEY = 'epitotudas_site_settings_backup_v1';
const SUPABASE_SYSTEM_ID = '00000000-0000-0000-0000-000000000001';

declare global {
  interface Window {
    __GLOBAL_SITE_SETTINGS__?: SiteSettings;
  }
}

export function adjustColorBrightness(hex: string, percent: number): string {
  try {
    const num = parseInt((hex || '#FFC400').replace('#', ''), 16);
    if (isNaN(num)) return hex || '#FFC400';

    let r = (num >> 16) + Math.round(2.55 * percent);
    let g = ((num >> 8) & 0x00ff) + Math.round(2.55 * percent);
    let b = (num & 0x0000ff) + Math.round(2.55 * percent);

    r = Math.min(255, Math.max(0, r));
    g = Math.min(255, Math.max(0, g));
    b = Math.min(255, Math.max(0, b));

    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  } catch {
    return hex || '#FFC400';
  }
}

export function getContrastTextColor(hexColor?: string): string {
  if (!hexColor) return '#FFFFFF';
  try {
    let hex = hexColor.replace('#', '').trim();
    if (hex.length === 3) {
      hex = hex.split('').map((c) => c + c).join('');
    }
    if (hex.length !== 6) return '#FFFFFF';
    const r = parseInt(hex.substring(0, 2), 16) || 0;
    const g = parseInt(hex.substring(2, 4), 16) || 0;
    const b = parseInt(hex.substring(4, 6), 16) || 0;
    const yiq = (r * 299 + g * 587 + b * 114) / 1000;
    return yiq >= 128 ? '#000000' : '#FFFFFF';
  } catch {
    return '#FFFFFF';
  }
}

function sanitizeLogoUrl(url: string | undefined): string {
  if (!url || !url.trim()) {
    return '/logo.png';
  }
  return url.trim();
}

export function generateManifestJson(settings: SiteSettings) {
  const v = settings?.iconsUpdatedAt || Date.now();
  const appendV = (url?: string) => {
    if (!url) return '';
    if (url.startsWith('data:')) return url;
    return url.includes('?') ? `${url}&v=${v}` : `${url}?v=${v}`;
  };

  const effectivePwa192 = (settings?.pwaIcon192Url && settings.pwaIcon192Url !== '/logo.png') ? settings.pwaIcon192Url : '/android-chrome-192x192.png';
  const effectivePwa512 = (settings?.pwaIcon512Url && settings.pwaIcon512Url !== '/logo.png') ? settings.pwaIcon512Url : '/android-chrome-512x512.png';

  return {
    name: settings?.pwaAppName || settings?.siteTitle || 'ÉpítőTudás',
    short_name: settings?.pwaShortName || 'ÉpítőTudás',
    start_url: '/',
    display: 'standalone',
    background_color: settings?.pwaBackgroundColor || '#ffffff',
    theme_color: settings?.pwaThemeColor || '#f59e0b',
    icons: [
      {
        src: appendV(effectivePwa192),
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any maskable',
      },
      {
        src: appendV(effectivePwa512),
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any maskable',
      },
    ],
  };
}

export function applySiteSettings(settings: SiteSettings): void {
  try {
    if (typeof document === 'undefined') return;

    const accentColor = settings?.primaryColor || '#4165b4';
    const accentContrastText = getContrastTextColor(accentColor);
    document.documentElement.style.setProperty('--color-accent', accentColor);
    document.documentElement.style.setProperty('--color-accent-text', accentContrastText);
    document.documentElement.style.setProperty('--color-accent-hover', adjustColorBrightness(accentColor, -15));
    document.documentElement.style.setProperty('--color-accent-light', adjustColorBrightness(accentColor, 15));

    // Admin CSS variables (--color-admin-*, --et-*) are scoped to AdminLayout ([data-et-admin-scope="true"])
    // so they never leak into Editor, Partner, Teacher, School, or Student portals.

    const activeHash = typeof window !== 'undefined' ? window.location.hash.replace(/^#\/?/, '') : '';
    if (settings?.siteTitle && (!activeHash || activeHash === 'home')) {
      document.title = `${settings.siteTitle} - ${settings.tagline || 'Építőipari Tudásbázis & Szakmai Enciklopédia'}`;
    }

    // Dynamic Versioning Parameter for Cache-Busting
    const v = settings?.iconsUpdatedAt || '20260912_v5';
    const withVersion = (url: string | undefined, defaultFallback: string) => {
      const target = (url && url.trim()) ? url.trim() : defaultFallback;
      if (!target) return '';
      if (target.startsWith('data:')) return target;
      return target.includes('?') ? `${target}&v=${v}` : `${target}?v=${v}`;
    };

    // Helper: update or inject <link> tags with DOM replacement for instant browser favicon refresh
    const setLink = (id: string, rel: string, href: string, type?: string, sizes?: string) => {
      if (!href) return;
      const existing = document.getElementById(id);
      if (existing) {
        existing.remove();
      }
      const link = document.createElement('link');
      link.id = id;
      link.rel = rel;
      link.href = href;
      if (type) link.type = type;
      if (sizes) link.setAttribute('sizes', sizes);
      document.head.appendChild(link);
    };

    // Helper: update or inject <meta> tags in <head>
    const setMeta = (attr: { property?: string; name?: string }, content: string) => {
      const key = attr.property ? 'property' : 'name';
      const val = attr.property || attr.name;
      let meta = document.querySelector(`meta[${key}="${val}"]`) as HTMLMetaElement | null;
      if (!meta) {
        meta = document.createElement('meta');
        meta.setAttribute(key, val!);
        document.head.appendChild(meta);
      }
      meta.content = content;
    };

    // Compute effective icon URLs (prioritize custom icon, fallback to custom logo, fallback to default)
    const effectiveLogo = (settings?.logoUrl && settings.logoUrl !== '/logo.png') ? settings.logoUrl : '/site-tile.png';
    const effectiveIco = (settings?.faviconIcoUrl && settings.faviconIcoUrl !== '/favicon.ico') ? settings.faviconIcoUrl : '/favicon.ico';
    const effectivePng16 = (settings?.faviconPngUrl && settings.faviconPngUrl !== '/logo.png' && settings.faviconPngUrl !== '/favicon-32x32.png') ? settings.faviconPngUrl : '/favicon-16x16.png';
    const effectivePng32 = (settings?.faviconPngUrl && settings.faviconPngUrl !== '/logo.png') ? settings.faviconPngUrl : '/favicon-32x32.png';
    const effectiveApple = (settings?.appleTouchIconUrl && settings.appleTouchIconUrl !== '/logo.png') ? settings.appleTouchIconUrl : '/apple-touch-icon.png';
    const effectivePwa192 = (settings?.pwaIcon192Url && settings.pwaIcon192Url !== '/logo.png') ? settings.pwaIcon192Url : '/android-chrome-192x192.png';
    const effectivePwa512 = (settings?.pwaIcon512Url && settings.pwaIcon512Url !== '/logo.png') ? settings.pwaIcon512Url : '/android-chrome-512x512.png';

    // 1. Browser, Opera Speed Dial, Firefox Top Sites & Shortcut Favicons
    setLink('app-favicon-ico', 'icon', withVersion(effectiveIco, '/favicon.ico'), 'image/x-icon', 'any');
    setLink('app-favicon-16', 'icon', withVersion(effectivePng16, '/favicon-16x16.png'), 'image/png', '16x16');
    setLink('app-favicon-png', 'icon', withVersion(effectivePng32, '/favicon-32x32.png'), 'image/png', '32x32');
    setLink('app-favicon-48', 'icon', withVersion(effectivePng32, '/favicon-48x48.png'), 'image/png', '48x48');
    setLink('app-favicon-shortcut', 'shortcut icon', withVersion(effectivePng32, '/favicon-32x32.png'));
    setLink('app-image-src', 'image_src', withVersion(effectiveLogo, '/site-tile.png'));
    setLink('app-pwa-192', 'icon', withVersion(effectivePwa192, '/android-chrome-192x192.png'), 'image/png', '192x192');
    setLink('app-pwa-512', 'icon', withVersion(effectivePwa512, '/android-chrome-512x512.png'), 'image/png', '512x512');
    setLink('app-apple-touch-icon', 'apple-touch-icon', withVersion(effectiveApple, '/apple-touch-icon.png'), undefined, '180x180');
    setLink('app-apple-touch-precomposed', 'apple-touch-icon-precomposed', withVersion(effectiveApple, '/apple-touch-icon-precomposed.png'));

    if (settings?.faviconSvgUrl) {
      const isSvgUrl = settings.faviconSvgUrl.includes('.svg') || settings.faviconSvgUrl.startsWith('data:image/svg+xml');
      const mimeType = isSvgUrl ? 'image/svg+xml' : 'image/png';
      setLink('app-favicon-svg', 'icon', withVersion(settings.faviconSvgUrl, ''), mimeType);
    }

    // 2. Web App Manifest
    setLink('app-webmanifest-link', 'manifest', `/site.webmanifest?v=${v}`);
    if (typeof window !== 'undefined') {
      (window as Window & { __EPITOTUDAS_MANIFEST__?: unknown }).__EPITOTUDAS_MANIFEST__ = generateManifestJson(settings);
    }

    // 3. PWA Theme Color
    setMeta({ name: 'theme-color' }, settings?.pwaThemeColor || '#4165b4');

    // 4. Open Graph, Twitter & Speed Dial Meta Tags
    const canonicalUrl = typeof window !== 'undefined' ? window.location.href : 'https://epitotudas.hu';
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://epitotudas.hu';
    const ogTitleText = settings?.ogTitle || settings?.siteTitle || 'ÉpítőTudás';
    const ogDescText = settings?.ogDescription || settings?.tagline || 'Építőipari tudásbázis szakembereknek, tanulóknak és kivitelezőknek.';
    const ogImgUrl = withVersion(settings?.ogImageUrl || effectiveLogo, '/logo.png');
    const absoluteOgImage = (ogImgUrl.startsWith('http') || ogImgUrl.startsWith('data:')) ? ogImgUrl : `${origin}${ogImgUrl.startsWith('/') ? '' : '/'}${ogImgUrl}`;

    setMeta({ property: 'og:title' }, ogTitleText);
    setMeta({ property: 'og:description' }, ogDescText);
    setMeta({ property: 'og:image' }, absoluteOgImage);
    setMeta({ property: 'og:image:secure_url' }, absoluteOgImage);
    setMeta({ property: 'og:url' }, canonicalUrl);
    setMeta({ property: 'og:type' }, 'website');

    setMeta({ name: 'twitter:title' }, ogTitleText);
    setMeta({ name: 'twitter:description' }, ogDescText);
    setMeta({ name: 'twitter:image' }, absoluteOgImage);
    setMeta({ name: 'thumbnail' }, absoluteOgImage);
    setMeta({ name: 'msapplication-TileImage' }, absoluteOgImage);
    setMeta({ name: 'msapplication-TileColor' }, settings?.pwaThemeColor || '#4165b4');
  } catch (err) {
    console.error('Hiba a beállítások érvényesítésekor:', err);
  }
}

export function getDynamicImageUrl(url?: string, defaultFallback = '/logo.png', versionTimestamp?: number): string {
  const target = (url && url.trim()) ? url.trim() : defaultFallback;
  if (!target) return defaultFallback;
  if (target.startsWith('data:')) return target;

  const v = versionTimestamp || (typeof window !== 'undefined' && window.__GLOBAL_SITE_SETTINGS__?.iconsUpdatedAt) || Date.now();
  return target.includes('?') ? `${target}&v=${v}` : `${target}?v=${v}`;
}

export function getSiteSettings(): SiteSettings {
  try {
    // 1. Check in-memory global window cache first
    if (typeof window !== 'undefined' && window.__GLOBAL_SITE_SETTINGS__) {
      window.__GLOBAL_SITE_SETTINGS__.logoUrl = sanitizeLogoUrl(window.__GLOBAL_SITE_SETTINGS__.logoUrl);
      window.__GLOBAL_SITE_SETTINGS__.visualEffects = normalizeVisualEffects(window.__GLOBAL_SITE_SETTINGS__.visualEffects);
      window.__GLOBAL_SITE_SETTINGS__.adminDesign = normalizeAdminDesign(window.__GLOBAL_SITE_SETTINGS__.adminDesign);
      return window.__GLOBAL_SITE_SETTINGS__;
    }

    // 2. Check initial settings loaded synchronously in <head>
    const winWithInit = typeof window !== 'undefined' ? (window as Window & { __INITIAL_SITE_SETTINGS__?: Partial<SiteSettings> }) : undefined;
    if (winWithInit?.__INITIAL_SITE_SETTINGS__) {
      const init = winWithInit.__INITIAL_SITE_SETTINGS__;
      const settings: SiteSettings = {
        ...DEFAULT_SITE_SETTINGS,
        ...init,
        logoUrl: sanitizeLogoUrl(init.logoUrl),
        enabledNavItems: {
          ...DEFAULT_SITE_SETTINGS.enabledNavItems,
          ...(init.enabledNavItems || {}),
        },
        visualEffects: normalizeVisualEffects(init.visualEffects),
        adminDesign: normalizeAdminDesign(init.adminDesign),
      };
      window.__GLOBAL_SITE_SETTINGS__ = settings;
      applySiteSettings(settings);
      return settings;
    }

    // 3. Check primary, backup & session storage
    const raw = (typeof window !== 'undefined')
      ? (localStorage.getItem(STORAGE_KEY) || localStorage.getItem(BACKUP_STORAGE_KEY) || sessionStorage.getItem(STORAGE_KEY))
      : null;
    if (raw) {
      const parsed = JSON.parse(raw);
      const settings: SiteSettings = {
        ...DEFAULT_SITE_SETTINGS,
        ...parsed,
        logoUrl: sanitizeLogoUrl(parsed.logoUrl),
        enabledNavItems: {
          ...DEFAULT_SITE_SETTINGS.enabledNavItems,
          ...(parsed.enabledNavItems || {}),
        },
        visualEffects: normalizeVisualEffects(parsed.visualEffects),
        adminDesign: normalizeAdminDesign(parsed.adminDesign),
      };
      if (typeof window !== 'undefined') {
        window.__GLOBAL_SITE_SETTINGS__ = settings;
      }
      applySiteSettings(settings);
      return settings;
    }
  } catch (err) {
    console.error('Hiba a beállítások olvasásakor:', err);
  }

  // 4. Fallback
  if (typeof window !== 'undefined') {
    window.__GLOBAL_SITE_SETTINGS__ = DEFAULT_SITE_SETTINGS;
  }
  applySiteSettings(DEFAULT_SITE_SETTINGS);
  return DEFAULT_SITE_SETTINGS;
}

import { logAuditAction } from './auditLogService';

export async function saveSiteSettings(settings: SiteSettings): Promise<void> {
  try {
    const updatedSettings: SiteSettings = {
      ...settings,
      visualEffects: normalizeVisualEffects(settings.visualEffects),
      adminDesign: normalizeAdminDesign(settings.adminDesign),
      iconsUpdatedAt: Date.now(),
    };
    if (typeof window !== 'undefined') {
      window.__GLOBAL_SITE_SETTINGS__ = updatedSettings;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedSettings));
        localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(updatedSettings));
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(updatedSettings));
      } catch (e) {
        console.warn('Storage write info:', e);
      }
    }
    applySiteSettings(updatedSettings);
    cachedCloudSettings = updatedSettings;
    lastCloudFetchTime = Date.now();
    window.dispatchEvent(new Event('site-settings-changed'));

    // Log to Audit System
    void logAuditAction(
      'SETTINGS_UPDATE',
      'settings',
      `Weboldal beállítások frissítve (Cím: "${updatedSettings.siteTitle || 'ÉpítőTudás'}")`
    );

    // Cloud sync to Supabase app_configs (with legacy categories fallback)
    // Security: never store smtpSettings inside the publicly readable __SYSTEM_CONFIG_SITE_SETTINGS__ key,
    // and never overwrite __SYSTEM_CONFIG_SMTP_SETTINGS__ with client-side defaults/placeholders on normal saves.
    const { smtpSettings, ...publicSiteSettings } = updatedSettings;
    void smtpSettings;
    await writeAppConfig('__SYSTEM_CONFIG_SITE_SETTINGS__', publicSiteSettings, {
      id: SUPABASE_SYSTEM_ID,
      slug: 'system-site-settings-config',
    });
  } catch (err) {
    console.error('Hiba a beállítások mentésekor:', err);
    throw err;
  }
}

let inFlightFetchPromise: Promise<SiteSettings | null> | null = null;
let lastCloudFetchTime = 0;
let cachedCloudSettings: SiteSettings | null = null;
const CLOUD_CACHE_TTL_MS = 300000; // 5 minutes cache

export async function fetchSiteSettingsFromCloud(): Promise<SiteSettings | null> {
  const now = Date.now();
  if (cachedCloudSettings && now - lastCloudFetchTime < CLOUD_CACHE_TTL_MS) {
    return cachedCloudSettings;
  }

  if (inFlightFetchPromise) {
    return inFlightFetchPromise;
  }

  inFlightFetchPromise = (async () => {
    try {
      // 1.5 second timeout to prevent blocking UI if network or CORS is slow
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500));

      const fetchPromise = (async () => {
        const parsed = await readAppConfig<Partial<SiteSettings>>(
          '__SYSTEM_CONFIG_SITE_SETTINGS__',
          SUPABASE_SYSTEM_ID
        );

        if (parsed && typeof parsed === 'object') {
          const cloudSettings: SiteSettings = {
            ...DEFAULT_SITE_SETTINGS,
            ...parsed,
            enabledNavItems: {
              ...DEFAULT_SITE_SETTINGS.enabledNavItems,
              ...(parsed.enabledNavItems || {}),
            },
            visualEffects: normalizeVisualEffects(parsed.visualEffects),
            adminDesign: normalizeAdminDesign(parsed.adminDesign),
          };

          if (typeof window !== 'undefined') {
            window.__GLOBAL_SITE_SETTINGS__ = cloudSettings;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(cloudSettings));
            localStorage.setItem(BACKUP_STORAGE_KEY, JSON.stringify(cloudSettings));
            window.dispatchEvent(new Event('site-settings-changed'));
          }
          applySiteSettings(cloudSettings);
          cachedCloudSettings = cloudSettings;
          lastCloudFetchTime = Date.now();
          return cloudSettings;
        }
        return null;
      })();

      const result = await Promise.race([fetchPromise, timeoutPromise]);
      return result;
    } catch (err) {
      console.warn('Cloud site settings fetch info:', err);
      return null;
    } finally {
      inFlightFetchPromise = null;
    }
  })();

  return inFlightFetchPromise;
}

export function useSiteSettings(): SiteSettings {
  const [settings, setSettings] = useState<SiteSettings>(() => getSiteSettings());

  useEffect(() => {
    function handleChange() {
      const current = getSiteSettings();
      setSettings(current);
      applySiteSettings(current);
    }

    handleChange();

    void fetchSiteSettingsFromCloud().then((cloudSettings) => {
      if (cloudSettings) {
        const local = getSiteSettings();
        if ((cloudSettings.iconsUpdatedAt || 0) >= (local.iconsUpdatedAt || 0)) {
          setSettings(cloudSettings);
          applySiteSettings(cloudSettings);
        }
      }
    });

    window.addEventListener('site-settings-changed', handleChange);
    return () => window.removeEventListener('site-settings-changed', handleChange);
  }, []);

  return settings;
}

// Auto-trigger cloud fetch on startup
if (typeof window !== 'undefined') {
  void fetchSiteSettingsFromCloud();
}
