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
  adjustColorBrightness,
  getContrastTextColor,
  generateRobotsTxt,
  getSiteSettings,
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
});

