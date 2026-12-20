import { supabase, type AdCreative } from '../lib/supabase';
import { readAppConfig, writeAppConfig } from './appConfigService';

const CREATIVES_STORAGE_KEY = 'epitotudas_ad_creatives_v1';
const SUPABASE_SYSTEM_ID = '00000000-0000-0000-0000-000000000013';

export const DEFAULT_AD_CREATIVES: AdCreative[] = [
  {
    id: 'creative-top-banner-bosch',
    placement_key: 'top_banner',
    partner_name: 'Bosch Professional',
    badge_text: 'Hivatalos partner',
    headline: 'Akkus szerszámgépek professzionális kivitelezéshez',
    description: 'Ismerd meg a Bosch Professional 18V rendszerének építőipari megoldásait.',
    cta_text: 'Ajánlat megtekintése',
    cta_url: 'https://www.bosch-professional.com/hu/hu/',
    image_url: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80',
    mobile_image_url: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=400&q=80',
    media_type: 'image',
    accent_color: '#005691',
    background_style: 'light_neutral',
    overlay_style: 'none',
    button_style: 'petrol_teal',
    text_align: 'left',
    animation_type: 'none',
    transition_effect: 'fade',
    rotation_seconds: 6,
    is_active: true,
    starts_at: '2026-01-01T00:00:00.000Z',
    ends_at: null,
    sort_order: 1,
    created_by: 'Admin',
    updated_at: new Date().toISOString(),
  },
  {
    id: 'creative-top-banner-dewalt',
    placement_key: 'top_banner',
    partner_name: 'DeWalt Ipari Szerszámok',
    badge_text: 'Szponzorált ajánlat',
    headline: 'DeWalt 54V XR FLEXVOLT Akkus Szerszámgépek 2026',
    description: 'Extrém teljesítményű akkus gépek a legkeményebb építőipari feladatokhoz.',
    cta_text: 'További részletek',
    cta_url: 'https://www.dewalt.hu',
    image_url: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=800&q=80',
    mobile_image_url: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=400&q=80',
    media_type: 'image',
    accent_color: '#10B981',
    background_style: 'dark_slate',
    overlay_style: 'none',
    button_style: 'petrol_teal',
    text_align: 'left',
    animation_type: 'none',
    transition_effect: 'fade',
    rotation_seconds: 6,
    is_active: true,
    starts_at: '2026-01-01T00:00:00.000Z',
    ends_at: null,
    sort_order: 2,
    created_by: 'Admin',
    updated_at: new Date().toISOString(),
  },
];

export function getStoredCreatives(): AdCreative[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(CREATIVES_STORAGE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((c) => c.id !== 'creative-top-banner-leier' && !c.partner_name?.includes('Leier'));
        }
      } else {
        localStorage.setItem(CREATIVES_STORAGE_KEY, JSON.stringify(DEFAULT_AD_CREATIVES));
        return DEFAULT_AD_CREATIVES;
      }
    }
  } catch (err) {
    console.error('Hiba a kreatívok olvasásakor:', err);
  }
  return DEFAULT_AD_CREATIVES.filter((c) => c.id !== 'creative-top-banner-leier');
}

export async function saveStoredCreatives(creatives: AdCreative[]): Promise<void> {
  const sanitized = creatives.filter((c) => c.id !== 'creative-top-banner-leier' && !c.partner_name?.includes('Leier'));

  await writeAppConfig('__SYSTEM_CONFIG_AD_CREATIVES__', sanitized, {
    id: SUPABASE_SYSTEM_ID,
    slug: 'system-ad-creatives-config',
  });

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(CREATIVES_STORAGE_KEY, JSON.stringify(sanitized));
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('ad-creative-changed'));
  }
}

export async function listBannerCreatives(): Promise<AdCreative[]> {
  let list = getStoredCreatives();

  try {
    const cloudList = await readAppConfig<AdCreative[]>(
      '__SYSTEM_CONFIG_AD_CREATIVES__',
      SUPABASE_SYSTEM_ID
    );
    if (Array.isArray(cloudList)) {
      list = cloudList.filter((c: AdCreative) => c.id !== 'creative-top-banner-leier' && !c.partner_name?.includes('Leier'));
      try { localStorage.setItem(CREATIVES_STORAGE_KEY, JSON.stringify(list)); } catch { /* ignore */ }
    }
  } catch (err) {
    void err;
  }

  return list;
}

async function readCloudCreativesStrict(): Promise<AdCreative[] | null> {
  let primaryErrorMessage: string | null = null;

  try {
    const { data, error } = await supabase
      .from('app_configs')
      .select('value')
      .eq('key', '__SYSTEM_CONFIG_AD_CREATIVES__')
      .maybeSingle();

    if (error) {
      primaryErrorMessage = error.message;
    } else if (data?.value !== undefined && data?.value !== null) {
      if (!Array.isArray(data.value)) {
        throw new Error('Érvénytelen felhőbeli kreatív konfiguráció.');
      }
      return (data.value as AdCreative[]).filter(
        (c) => c.id !== 'creative-top-banner-leier' && !c.partner_name?.includes('Leier')
      );
    }
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'Érvénytelen felhőbeli kreatív konfiguráció.') {
      throw err;
    }
    primaryErrorMessage = err instanceof Error ? err.message : 'Ismeretlen felhőolvasási hiba.';
  }

  let legacyData: { description?: string | null } | null = null;
  let legacyErrorMessage: string | null = null;

  try {
    const { data, error } = await supabase
      .from('categories')
      .select('description')
      .eq('id', SUPABASE_SYSTEM_ID)
      .maybeSingle();

    if (error) {
      legacyErrorMessage = error.message;
    } else {
      legacyData = data;
    }
  } catch (err: unknown) {
    legacyErrorMessage = err instanceof Error ? err.message : 'Ismeretlen örökölt olvasási hiba.';
  }

  if (legacyErrorMessage) {
    throw new Error(
      `Felhőolvasási hiba a kreatívok betöltésekor: ${primaryErrorMessage || legacyErrorMessage}`
    );
  }

  if (legacyData?.description) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(legacyData.description);
    } catch {
      throw new Error('Érvénytelen örökölt felhőbeli kreatív JSON.');
    }
    if (!Array.isArray(parsed)) {
      throw new Error('Érvénytelen örökölt felhőbeli kreatív konfiguráció.');
    }
    return (parsed as AdCreative[]).filter(
      (c) => c.id !== 'creative-top-banner-leier' && !c.partner_name?.includes('Leier')
    );
  }

  if (primaryErrorMessage) {
    throw new Error(`Felhőolvasási hiba a kreatívok betöltésekor: ${primaryErrorMessage}`);
  }

  return null;
}

function buildNewCreative(payload: Partial<AdCreative>, sortOrderFallback: number): AdCreative {
  const customId = typeof payload.id === 'string' ? payload.id.trim() : '';
  return {
    ...payload,
    id: customId || `creative-${Date.now()}`,
    placement_key: payload.placement_key || 'top_banner',
    partner_name: payload.partner_name || 'Új Partner',
    badge_text: payload.badge_text || 'Ajánlat',
    headline: payload.headline || 'Új Banner Cím',
    description: payload.description || '',
    cta_text: payload.cta_text || 'Megtekintem',
    cta_url: payload.cta_url || '#',
    image_url: payload.image_url ?? null,
    mobile_image_url: payload.mobile_image_url ?? null,
    background_style: payload.background_style || 'light_neutral',
    overlay_style: payload.overlay_style || 'none',
    button_style: payload.button_style || 'petrol_teal',
    text_align: payload.text_align || 'left',
    animation_type: payload.animation_type || 'none',
    transition_effect: payload.transition_effect || 'fade',
    rotation_seconds: payload.rotation_seconds || 5,
    is_active: payload.is_active !== undefined ? payload.is_active : true,
    starts_at: payload.starts_at !== undefined ? payload.starts_at : new Date().toISOString(),
    ends_at: payload.ends_at !== undefined ? payload.ends_at : null,
    sort_order: payload.sort_order || sortOrderFallback,
    created_by: payload.created_by || 'Admin',
    updated_at: new Date().toISOString(),
  };
}

export async function createBannerCreative(payload: Partial<AdCreative>): Promise<AdCreative> {
  const creatives = getStoredCreatives();
  const newCreative = buildNewCreative(payload, creatives.length + 1);

  creatives.push(newCreative);
  await saveStoredCreatives(creatives);
  return newCreative;
}

export async function updateBannerCreative(id: string, updates: Partial<AdCreative>): Promise<AdCreative> {
  const creatives = getStoredCreatives();
  const index = creatives.findIndex((c) => c.id === id);

  if (index !== -1) {
    creatives[index] = {
      ...creatives[index],
      ...updates,
      updated_at: new Date().toISOString(),
    };
    await saveStoredCreatives(creatives);
    return creatives[index];
  }

  throw new Error('Kreatív nem található');
}

export async function saveBannerCreative(creative: Partial<AdCreative>): Promise<AdCreative> {
  const cloudCreatives = await readCloudCreativesStrict();
  const baseList = cloudCreatives !== null ? [...cloudCreatives] : getStoredCreatives();

  if (creative.id) {
    const existingIndex = baseList.findIndex((c) => c.id === creative.id);
    if (existingIndex !== -1) {
      const updatedCreative: AdCreative = {
        ...baseList[existingIndex],
        ...creative,
        updated_at: new Date().toISOString(),
      };
      baseList[existingIndex] = updatedCreative;
      await saveStoredCreatives(baseList);
      return updatedCreative;
    }
  }

  const newCreative = buildNewCreative(creative, baseList.length + 1);
  baseList.push(newCreative);
  await saveStoredCreatives(baseList);
  return newCreative;
}

export async function resetCreativeToDefaults(placementKey?: string): Promise<AdCreative> {
  await saveStoredCreatives(DEFAULT_AD_CREATIVES);
  if (placementKey) {
    return DEFAULT_AD_CREATIVES.find((c) => c.placement_key === placementKey) || DEFAULT_AD_CREATIVES[0];
  }
  return DEFAULT_AD_CREATIVES[0];
}

export function isCreativeWithinSchedule(creative: AdCreative, now: Date = new Date()): boolean {
  let startMs: number | null = null;
  let endMs: number | null = null;

  if (creative.starts_at !== undefined && creative.starts_at !== null) {
    if (typeof creative.starts_at !== 'string' || creative.starts_at.trim() === '') return false;
    const parsed = Date.parse(creative.starts_at);
    if (Number.isNaN(parsed)) return false;
    startMs = parsed;
  }

  if (creative.ends_at !== undefined && creative.ends_at !== null) {
    if (typeof creative.ends_at !== 'string' || creative.ends_at.trim() === '') return false;
    const parsed = Date.parse(creative.ends_at);
    if (Number.isNaN(parsed)) return false;
    endMs = parsed;
  }

  if (startMs !== null && endMs !== null && startMs > endMs) {
    return false;
  }

  const nowMs = now.getTime();
  if (Number.isNaN(nowMs)) return false;
  if (startMs !== null && nowMs < startMs) return false;
  if (endMs !== null && nowMs > endMs) return false;

  return true;
}

export function sortAdCreativesByOrder(creatives: AdCreative[]): AdCreative[] {
  return [...creatives].sort((a, b) => (a.sort_order ?? 999) - (b.sort_order ?? 999));
}

export function getCreativesByPlacementSync(placementKey: string): AdCreative[] {
  const creatives = getStoredCreatives();
  return sortAdCreativesByOrder(
    creatives.filter(
      (c) => c.placement_key === placementKey && c.is_active && isCreativeWithinSchedule(c)
    )
  );
}

export interface FallbackVideoSettings {
  enabled: boolean;
  video_url: string;
  poster_url?: string;
  sponsor_name: string;
  title: string;
  description?: string;
  cta_text?: string;
  target_url: string;
}

const FALLBACK_VIDEO_STORAGE_KEY = 'epitotudas_ad_fallback_video_v1';
const SUPABASE_FALLBACK_SYSTEM_ID = '00000000-0000-0000-0000-000000000019';

export const DEFAULT_FALLBACK_VIDEO_SETTINGS: FallbackVideoSettings = {
  enabled: true,
  video_url: 'https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/logó.webm',
  poster_url: '',
  sponsor_name: 'ÉpítőTudás • Hirdetési Hely',
  title: 'Szakmai Ajánlatok és Kiemelt Építőipari Partneri Megoldások',
  description: 'Jelenítsd meg termékeidet és szakmai ajánlataidat az ÉpítőTudás több ezer szakembere és tanulója előtt.',
  cta_text: 'Partneri Program & Kapcsolat',
  target_url: '#partner-application',
};

export function getFallbackVideoSettings(): FallbackVideoSettings {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FALLBACK_VIDEO_STORAGE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_FALLBACK_VIDEO_SETTINGS,
            ...parsed,
          };
        }
      }
    }
  } catch (err) {
    console.error('Hiba a videó fallback beállítások olvasásakor:', err);
  }
  return DEFAULT_FALLBACK_VIDEO_SETTINGS;
}

export async function saveFallbackVideoSettings(settings: FallbackVideoSettings): Promise<void> {
  await writeAppConfig('__SYSTEM_CONFIG_AD_FALLBACK_VIDEO__', settings, {
    id: SUPABASE_FALLBACK_SYSTEM_ID,
    slug: 'system-ad-fallback-video-config',
  });

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(FALLBACK_VIDEO_STORAGE_KEY, JSON.stringify(settings));
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('ad-fallback-video-changed'));
  }
}

export async function listFallbackVideoSettings(): Promise<FallbackVideoSettings> {
  let settings = getFallbackVideoSettings();

  try {
    const cloudSettings = await readAppConfig<Partial<FallbackVideoSettings>>(
      '__SYSTEM_CONFIG_AD_FALLBACK_VIDEO__',
      SUPABASE_FALLBACK_SYSTEM_ID
    );
    if (cloudSettings && typeof cloudSettings === 'object') {
      settings = { ...DEFAULT_FALLBACK_VIDEO_SETTINGS, ...cloudSettings };
      try { localStorage.setItem(FALLBACK_VIDEO_STORAGE_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
    }
  } catch (err) {
    void err;
  }

  return settings;
}

export interface TileAdSettings {
  enabled: boolean;
  frequency: number;
}

const TILE_AD_STORAGE_KEY = 'epitotudas_ad_tile_settings_v1';
const SUPABASE_TILE_AD_SYSTEM_ID = '00000000-0000-0000-0000-000000000020';

export const DEFAULT_TILE_AD_SETTINGS: TileAdSettings = {
  enabled: true,
  frequency: 6,
};

export function getTileAdSettings(): TileAdSettings {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(TILE_AD_STORAGE_KEY);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            ...DEFAULT_TILE_AD_SETTINGS,
            ...parsed,
          };
        }
      }
    }
  } catch (err) {
    console.error('Hiba a csempe reklám beállítások olvasásakor:', err);
  }
  return DEFAULT_TILE_AD_SETTINGS;
}

export async function saveTileAdSettings(settings: TileAdSettings): Promise<void> {
  await writeAppConfig('__SYSTEM_CONFIG_AD_TILE_SETTINGS__', settings, {
    id: SUPABASE_TILE_AD_SYSTEM_ID,
    slug: 'system-ad-tile-settings-config',
  });

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(TILE_AD_STORAGE_KEY, JSON.stringify(settings));
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('ad-tile-settings-changed'));
  }
}

export async function listTileAdSettings(): Promise<TileAdSettings> {
  let settings = getTileAdSettings();

  try {
    const cloudSettings = await readAppConfig<Partial<TileAdSettings>>(
      '__SYSTEM_CONFIG_AD_TILE_SETTINGS__',
      SUPABASE_TILE_AD_SYSTEM_ID
    );
    if (cloudSettings && typeof cloudSettings === 'object') {
      settings = { ...DEFAULT_TILE_AD_SETTINGS, ...cloudSettings };
      try { localStorage.setItem(TILE_AD_STORAGE_KEY, JSON.stringify(settings)); } catch { /* ignore */ }
    }
  } catch (err) {
    void err;
  }

  return settings;
}

