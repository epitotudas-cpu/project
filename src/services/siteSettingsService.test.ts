import { describe, it, expect, vi, beforeEach } from 'vitest';

const { writeAppConfigMock, readAppConfigMock, logAuditActionMock } = vi.hoisted(() => ({
  writeAppConfigMock: vi.fn().mockResolvedValue(undefined),
  readAppConfigMock: vi.fn().mockResolvedValue(null),
  logAuditActionMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('./appConfigService', () => ({
  writeAppConfig: writeAppConfigMock,
  readAppConfig: readAppConfigMock,
}));

vi.mock('./auditLogService', () => ({
  logAuditAction: logAuditActionMock,
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: vi.fn(),
  },
}));

import {
  DEFAULT_VISUAL_EFFECTS,
  adjustColorBrightness,
  getContrastTextColor,
  generateRobotsTxt,
  getSiteSettings,
  getVisualEffectsCssVars,
  normalizeVisualEffects,
  saveSiteSettings,
} from './siteSettingsService';

describe('siteSettingsService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('computes contrast text color accurately for light and dark backgrounds', () => {
    expect(getContrastTextColor('#FFFFFF')).toBe('#000000');
    expect(getContrastTextColor('#000000')).toBe('#FFFFFF');
    expect(getContrastTextColor('#FFC400')).toBe('#000000');
  });

  it('adjusts hex color brightness within bounds', () => {
    expect(adjustColorBrightness('#000000', 10)).toMatch(/^#[0-9a-f]{6}$/i);
    expect(adjustColorBrightness('#FFFFFF', 50)).toBe('#ffffff');
    expect(adjustColorBrightness('#000000', -50)).toBe('#000000');
  });

  it('generates robots.txt honoring Google-Extended opt-out', () => {
    const defaults = getSiteSettings();
    const txt = generateRobotsTxt({
      ...defaults,
      googleExtendedOptOut: true,
      blockAiCrawlers: false,
    });
    expect(txt).toContain('User-agent: Google-Extended');
    expect(txt).toContain('Disallow: /');
  });

  it('awaits writeAppConfig when saving site settings', async () => {
    vi.stubGlobal('window', {
      dispatchEvent: vi.fn(),
      localStorage: { setItem: vi.fn(), getItem: vi.fn() },
      sessionStorage: { setItem: vi.fn(), getItem: vi.fn() },
    });
    const defaults = getSiteSettings();
    await saveSiteSettings({ ...defaults, siteTitle: 'Teszt Portál' });

    expect(writeAppConfigMock).toHaveBeenCalledWith(
      '__SYSTEM_CONFIG_SITE_SETTINGS__',
      expect.objectContaining({ siteTitle: 'Teszt Portál' }),
      expect.objectContaining({ slug: 'system-site-settings-config' })
    );
    vi.unstubAllGlobals();
  });

  it('prefers cloud settings over newer localStorage timestamp without calling writeAppConfig and caches result', async () => {
    vi.resetModules();

    const localSnapshot = JSON.stringify({
      siteTitle: 'Régi Helyi Portál',
      iconsUpdatedAt: 9999999999999,
    });
    const cloudSnapshot = {
      siteTitle: 'Aktuális Felhő Portál',
      iconsUpdatedAt: 1000,
    };

    const setItemMock = vi.fn();
    const getItemMock = vi.fn((key: string) =>
      key === 'epitotudas_site_settings_v1' || key === 'epitotudas_site_settings_backup_v1'
        ? localSnapshot
        : null
    );
    const windowStub: Record<string, unknown> = {
      dispatchEvent: vi.fn(),
      localStorage: { getItem: getItemMock, setItem: setItemMock },
      sessionStorage: { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() },
    };

    vi.stubGlobal('window', windowStub);
    vi.stubGlobal('localStorage', { getItem: getItemMock, setItem: setItemMock });
    readAppConfigMock.mockResolvedValue(cloudSnapshot);

    try {
      const { fetchSiteSettingsFromCloud } = await import('./siteSettingsService');

      const firstResult = await fetchSiteSettingsFromCloud();
      expect(firstResult).not.toBeNull();
      expect(firstResult?.siteTitle).toBe('Aktuális Felhő Portál');
      expect(firstResult?.iconsUpdatedAt).toBe(1000);
      expect(writeAppConfigMock).not.toHaveBeenCalled();

      expect(setItemMock).toHaveBeenCalledWith(
        'epitotudas_site_settings_v1',
        expect.stringContaining('"siteTitle":"Aktuális Felhő Portál"')
      );
      expect(setItemMock).toHaveBeenCalledWith(
        'epitotudas_site_settings_backup_v1',
        expect.stringContaining('"iconsUpdatedAt":1000')
      );
      expect(windowStub.__GLOBAL_SITE_SETTINGS__).toMatchObject({
        siteTitle: 'Aktuális Felhő Portál',
        iconsUpdatedAt: 1000,
      });

      const secondResult = await fetchSiteSettingsFromCloud();
      expect(secondResult).toEqual(firstResult);
      expect(readAppConfigMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  describe('visualEffects normalization and backwards compatibility', () => {
    it('returns DEFAULT_VISUAL_EFFECTS when visualEffects is missing or not an object', () => {
      expect(normalizeVisualEffects(undefined)).toEqual(DEFAULT_VISUAL_EFFECTS);
      expect(normalizeVisualEffects(null)).toEqual(DEFAULT_VISUAL_EFFECTS);
      expect(normalizeVisualEffects([])).toEqual(DEFAULT_VISUAL_EFFECTS);
      expect(normalizeVisualEffects('invalid')).toEqual(DEFAULT_VISUAL_EFFECTS);
    });

    it('fills missing fields in a partially populated visualEffects object', () => {
      expect(normalizeVisualEffects({ glassOpacity: 80, motionSpeed: 1.5 })).toEqual({
        ...DEFAULT_VISUAL_EFFECTS,
        glassOpacity: 80,
        motionSpeed: 1.5,
      });
    });

    it('falls back to defaults for invalid or non-finite values', () => {
      expect(
        normalizeVisualEffects({
          glassOpacity: '75' as unknown as number,
          glowIntensity: Number.NaN,
          glassBlur: Number.POSITIVE_INFINITY,
          shadowIntensity: null as unknown as number,
          motionIntensity: undefined,
          motionSpeed: Number.NEGATIVE_INFINITY,
        })
      ).toEqual(DEFAULT_VISUAL_EFFECTS);
    });

    it('clamps all values to lower and upper bounds and rounds motionSpeed to 1 decimal', () => {
      expect(
        normalizeVisualEffects({
          glassOpacity: 10,
          glowIntensity: -50,
          glassBlur: -5,
          shadowIntensity: -1,
          motionIntensity: -20,
          motionSpeed: 0.1,
        })
      ).toEqual({
        glassOpacity: 45,
        glowIntensity: 0,
        glassBlur: 0,
        shadowIntensity: 0,
        motionIntensity: 0,
        motionSpeed: 0.5,
      });

      expect(
        normalizeVisualEffects({
          glassOpacity: 120,
          glowIntensity: 300,
          glassBlur: 99,
          shadowIntensity: 250,
          motionIntensity: 500,
          motionSpeed: 4.27,
        })
      ).toEqual({
        glassOpacity: 95,
        glowIntensity: 150,
        glassBlur: 28,
        shadowIntensity: 150,
        motionIntensity: 150,
        motionSpeed: 2,
      });

      expect(normalizeVisualEffects({ motionSpeed: 1.34 }).motionSpeed).toBe(1.3);
    });

    it('keeps legacy SiteSettings objects without visualEffects compatible and preserves other fields on save', async () => {
      vi.resetModules();

      const legacyPayload = JSON.stringify({
        siteTitle: 'Régi Oldal',
        primaryColor: '#123456',
        maintenanceMode: true,
      });
      const setItemMock = vi.fn();
      const getItemMock = vi.fn((key: string) =>
        key === 'epitotudas_site_settings_v1' ? legacyPayload : null
      );

      vi.stubGlobal('window', {
        dispatchEvent: vi.fn(),
        localStorage: { getItem: getItemMock, setItem: setItemMock },
        sessionStorage: { getItem: vi.fn().mockReturnValue(null), setItem: vi.fn() },
      });
      vi.stubGlobal('localStorage', { getItem: getItemMock, setItem: setItemMock });
      readAppConfigMock.mockResolvedValue(null);

      try {
        const svc = await import('./siteSettingsService');
        const loaded = svc.getSiteSettings();
        expect(loaded.siteTitle).toBe('Régi Oldal');
        expect(loaded.primaryColor).toBe('#123456');
        expect(loaded.maintenanceMode).toBe(true);
        expect(loaded.visualEffects).toEqual(svc.DEFAULT_VISUAL_EFFECTS);

        await svc.saveSiteSettings({
          ...loaded,
          visualEffects: { ...svc.DEFAULT_VISUAL_EFFECTS, glassBlur: 22 },
        });

        expect(writeAppConfigMock).toHaveBeenCalledWith(
          '__SYSTEM_CONFIG_SITE_SETTINGS__',
          expect.objectContaining({
            siteTitle: 'Régi Oldal',
            primaryColor: '#123456',
            maintenanceMode: true,
            visualEffects: expect.objectContaining({ glassBlur: 22 }),
          }),
          expect.objectContaining({ slug: 'system-site-settings-config' })
        );
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('generates expected CSS variables from normalized visualEffects', () => {
      const vars = getVisualEffectsCssVars({
        glassOpacity: 80,
        glowIntensity: 50,
        glassBlur: 12,
        shadowIntensity: 120,
        motionIntensity: 0,
        motionSpeed: 2,
      });

      expect(vars).toEqual({
        '--et-glass-bg-opacity': '80%',
        '--et-glass-hero-opacity': '84%',
        '--et-glow-intensity': '0.50',
        '--et-glass-blur': '12px',
        '--et-glass-blur-hero': '16px',
        '--et-shadow-intensity': '1.20',
        '--et-motion-intensity': '0.00',
        '--et-motion-speed': '2',
        '--et-motion-fast': '80ms',
        '--et-motion-base': '130ms',
      });
    });
  });
});

