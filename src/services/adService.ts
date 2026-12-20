import { readAppConfig, writeAppConfig } from './appConfigService';
import {
  supabase,
  type ExtendedAdCampaign,
  type Advertiser,
  type AdPlacement,
  type AdPayment,
  type AdNotification,
} from '../lib/supabase';
import { getStoredCreatives } from './bannerCreativeService';

const STORAGE_KEY_ADVERTISERS = 'epitotudas_advertisers_v1';
const SUPABASE_SYSTEM_ID_ADVERTISERS = '00000000-0000-0000-0000-000000000021';
const STORAGE_KEY_PLACEMENTS = 'epitotudas_ad_placements_v1';
const STORAGE_KEY_PAYMENTS = 'epitotudas_ad_payments_v1';
const STORAGE_KEY_NOTIFICATIONS = 'epitotudas_ad_notifications_v1';

export const DEFAULT_ADVERTISERS: Advertiser[] = [
  {
    id: 'adv-bosch',
    name: 'Bosch Professional Magyarország',
    logoUrl: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=300&q=80',
    contactName: 'Kovács Andrea',
    contactEmail: 'andrea.kovacs@bosch.hu',
    contactPhone: '+36 1 432 5678',
    contactRole: 'Brand Menedzser',
    category: 'gyarto',
    websiteUrl: 'https://www.bosch-professional.com/hu/hu/',
    notes: 'Szerszámgép & lézeres szintező akciók.',
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'adv-milwaukee',
    name: 'Milwaukee Tool Magyarország',
    logoUrl: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=300&q=80',
    contactName: 'Tóth Balázs',
    contactEmail: 'balazs.toth@milwaukeetool.eu',
    contactPhone: '+36 70 999 4321',
    contactRole: 'Értékesítési Igazgató',
    category: 'gyarto',
    websiteUrl: 'https://www.milwaukeetool.eu',
    notes: 'Akkus fúrókalapácsok & Heavy Duty gépek.',
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'adv-knauf',
    name: 'Knauf Gipszkarton Kft.',
    logoUrl: 'https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=300&q=80',
    contactName: 'Szabó Péter',
    contactEmail: 'peter.szabo@knauf.hu',
    contactPhone: '+36 1 234 5678',
    contactRole: 'Termék Menedzser',
    category: 'gyarto',
    websiteUrl: 'https://www.knauf.hu',
    notes: 'Szárazépítészeti & gipszkarton rendszerek.',
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export const DEFAULT_PLACEMENTS: AdPlacement[] = [
  {
    id: 'place-top-banner',
    placementKey: 'top_banner',
    name: 'Főoldali Fejléc (Top Banner)',
    description: 'Exkluzív kiemelt sáv a főoldal, a kategóriák és a cikkek tetején.',
    desktopDimensions: '1200 × 300 px',
    mobileDimensions: '400 × 250 px',
    maxFileSizeKb: 5000,
    allowedFormats: ['PNG', 'WebP', 'SVG', 'GIF', 'MP4'],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'place-tile-ad',
    placementKey: 'tile_ad',
    name: 'Hírek Csempe (In-Grid Tile)',
    description: 'A kategóriaoldali cikk-rácsban megjelenő szponzorált csempekártya.',
    desktopDimensions: '600 × 338 px',
    mobileDimensions: '400 × 225 px',
    maxFileSizeKb: 2500,
    allowedFormats: ['PNG', 'WebP', 'SVG', 'GIF'],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'place-in-feed',
    placementKey: 'in_feed',
    name: 'Cikkek Közötti Banner (In-Feed)',
    description: 'A főoldali, kategória- és cikkoldali tartalmak közötti kiemelt szponzorált sáv.',
    desktopDimensions: '970 × 250 px',
    mobileDimensions: '360 × 200 px',
    maxFileSizeKb: 3000,
    allowedFormats: ['PNG', 'WebP', 'SVG', 'GIF', 'MP4'],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'place-sidebar',
    placementKey: 'sidebar',
    name: 'Oldalsáv Partnerkártya (Sidebar)',
    description: 'Cikkek, kategóriák és tudásbázis oldalsávjában megjelenő kártya.',
    desktopDimensions: '336 × 280 px',
    mobileDimensions: '300 × 250 px',
    maxFileSizeKb: 2500,
    allowedFormats: ['PNG', 'WebP', 'SVG', 'GIF'],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'place-footer-banner',
    placementKey: 'footer_banner',
    name: 'Lábléc Reklámsáv (Footer Banner)',
    description: 'Az oldal alsó lábléce felett megjelenő kiemelt partneri sáv.',
    desktopDimensions: '1200 × 120 px',
    mobileDimensions: '360 × 120 px',
    maxFileSizeKb: 2500,
    allowedFormats: ['PNG', 'WebP', 'SVG', 'GIF'],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export const DEFAULT_PAYMENTS: AdPayment[] = [
  {
    id: 'pay-102',
    paymentNumber: 'ET-INV-2026-002',
    campaignId: 'camp-102',
    campaignTitle: 'Bosch Professional Zöld Lézeres Szintezők',
    advertiserName: 'Bosch Professional Magyarország',
    contractId: 'contract-102',
    amountHuf: 99000,
    currency: 'HUF',
    dueDate: '2026-06-15T00:00:00.000Z',
    paidDate: null,
    status: 'unpaid',
    paymentMethod: 'Banki átutalás',
    notes: 'Díjbekérő kiküldve',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'pay-103',
    paymentNumber: 'ET-INV-2026-003',
    campaignId: 'camp-103',
    campaignTitle: 'Milwaukee Heavy Duty Fúrókalapácsok & Akkus Gépek',
    advertiserName: 'Milwaukee Tool Magyarország',
    contractId: 'contract-103',
    amountHuf: 99000,
    currency: 'HUF',
    dueDate: '2026-07-10T00:00:00.000Z',
    paidDate: null,
    status: 'overdue',
    paymentMethod: 'Banki átutalás',
    notes: 'Fizetési felszólítás kiküldve 2026-08-01',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
];

export const DEFAULT_NOTIFICATIONS: AdNotification[] = [
  {
    id: 'notif-1',
    title: 'Lejáró kampány figyelmeztetés',
    message: 'A Milwaukee Heavy Duty kampány lejárata 7 napon belül esedékes.',
    type: 'expiring_campaign',
    severity: 'warning',
    targetModule: 'campaigns',
    targetId: 'camp-103',
    isRead: false,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'notif-2',
    title: 'Késedelmes fizetési tétel',
    message: 'A Milwaukee Tool ET-INV-2026-003 számlája 15 napja lejárt.',
    type: 'overdue_payment',
    severity: 'error',
    targetModule: 'payments',
    targetId: 'pay-103',
    isRead: false,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'notif-3',
    title: 'Aláírásra váró szerződés',
    message: 'A Bosch Professional szerződése digitális elfogadásra vár.',
    type: 'expiring_contract',
    severity: 'info',
    targetModule: 'contracts',
    targetId: 'contract-102',
    isRead: false,
    createdAt: new Date().toISOString(),
  },
];

// Helper: Advertisers
export function getAdvertisers(): Advertiser[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY_ADVERTISERS);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((a) => a.id !== 'adv-leier' && !a.name?.includes('Leier'));
        }
      }
    }
  } catch (e) {
    console.error('Hiba a hirdetők olvasásakor:', e);
  }
  return DEFAULT_ADVERTISERS.filter((a) => a.id !== 'adv-leier');
}

export async function saveAdvertisers(advertisers: Advertiser[]): Promise<void> {
  try {
    const sanitized = advertisers.filter((a) => a.id !== 'adv-leier' && !a.name?.includes('Leier'));
    await writeAppConfig('__SYSTEM_CONFIG_ADVERTISERS__', sanitized, {
      id: SUPABASE_SYSTEM_ID_ADVERTISERS,
      slug: 'system-advertisers-config',
    });
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_ADVERTISERS, JSON.stringify(sanitized));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('advertisers-changed'));
    }
  } catch (e) {
    console.error('Hiba a hirdetők mentésekor:', e);
    throw e;
  }
}

export async function listAdvertisers(): Promise<Advertiser[]> {
  let list = getAdvertisers();

  try {
    const cloudList = await readAppConfig<Advertiser[]>(
      '__SYSTEM_CONFIG_ADVERTISERS__',
      SUPABASE_SYSTEM_ID_ADVERTISERS
    );
    if (Array.isArray(cloudList)) {
      list = cloudList.filter((a: Advertiser) => a.id !== 'adv-leier' && !a.name?.includes('Leier'));
      try { localStorage.setItem(STORAGE_KEY_ADVERTISERS, JSON.stringify(list)); } catch { /* ignore */ }
    }
  } catch (err) {
    void err;
  }

  return list;
}


// Helper: Placements
export function normalizePlacements(rawPlacements?: AdPlacement[] | null): AdPlacement[] {
  const safeInput = Array.isArray(rawPlacements) ? rawPlacements : [];

  return DEFAULT_PLACEMENTS.map((base) => {
    const exactMatch = safeInput.find((p) => p && p.placementKey === base.placementKey);
    const legacyMatch =
      !exactMatch && base.placementKey === 'in_feed'
        ? safeInput.find((p) => p && p.placementKey === 'home_in_feed')
        : undefined;

    if (exactMatch) {
      return {
        ...base,
        id: typeof exactMatch.id === 'string' && exactMatch.id ? exactMatch.id : base.id,
        name: typeof exactMatch.name === 'string' && exactMatch.name.trim() ? exactMatch.name : base.name,
        description:
          typeof exactMatch.description === 'string' ? exactMatch.description : base.description,
        desktopDimensions:
          typeof exactMatch.desktopDimensions === 'string' && exactMatch.desktopDimensions
            ? exactMatch.desktopDimensions
            : base.desktopDimensions,
        mobileDimensions:
          typeof exactMatch.mobileDimensions === 'string' && exactMatch.mobileDimensions
            ? exactMatch.mobileDimensions
            : base.mobileDimensions,
        maxFileSizeKb:
          typeof exactMatch.maxFileSizeKb === 'number' &&
          Number.isFinite(exactMatch.maxFileSizeKb) &&
          exactMatch.maxFileSizeKb > 0
            ? exactMatch.maxFileSizeKb
            : base.maxFileSizeKb,
        allowedFormats:
          Array.isArray(exactMatch.allowedFormats) &&
          exactMatch.allowedFormats.every((fmt) => typeof fmt === 'string')
            ? [...exactMatch.allowedFormats]
            : [...base.allowedFormats],
        isActive: typeof exactMatch.isActive === 'boolean' ? exactMatch.isActive : base.isActive,
        createdAt:
          typeof exactMatch.createdAt === 'string' && exactMatch.createdAt
            ? exactMatch.createdAt
            : base.createdAt,
        updatedAt:
          typeof exactMatch.updatedAt === 'string' && exactMatch.updatedAt
            ? exactMatch.updatedAt
            : base.updatedAt,
      };
    }

    if (legacyMatch) {
      return {
        ...base,
        allowedFormats: [...base.allowedFormats],
        isActive: typeof legacyMatch.isActive === 'boolean' ? legacyMatch.isActive : base.isActive,
        createdAt:
          typeof legacyMatch.createdAt === 'string' && legacyMatch.createdAt
            ? legacyMatch.createdAt
            : base.createdAt,
        updatedAt:
          typeof legacyMatch.updatedAt === 'string' && legacyMatch.updatedAt
            ? legacyMatch.updatedAt
            : base.updatedAt,
      };
    }

    return {
      ...base,
      allowedFormats: [...base.allowedFormats],
    };
  });
}

export function getPlacements(): AdPlacement[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY_PLACEMENTS);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return normalizePlacements(parsed);
        }
      }
    }
  } catch (e) {
    console.error('Hiba az elhelyezések olvasásakor:', e);
  }
  return normalizePlacements(DEFAULT_PLACEMENTS);
}

export async function savePlacements(placements: AdPlacement[]): Promise<void> {
  try {
    const { data: cloudRow, error: readError } = await supabase
      .from('app_configs')
      .select('value')
      .eq('key', '__SYSTEM_CONFIG_AD_PLACEMENTS__')
      .maybeSingle();

    if (readError) {
      throw new Error(readError.message || 'A felhőbeli reklámhelyek beolvasása sikertelen.');
    }

    const cloud = cloudRow?.value;
    if (cloud !== undefined && cloud !== null && !Array.isArray(cloud)) {
      throw new Error('Érvénytelen felhőbeli reklámhely-konfiguráció.');
    }

    const mergedByKey = new Map<string, AdPlacement>();

    for (const item of placements) {
      if (item && item.placementKey && !mergedByKey.has(item.placementKey)) {
        mergedByKey.set(item.placementKey, item);
      }
    }

    if (Array.isArray(cloud)) {
      for (const existing of cloud) {
        if (existing && existing.placementKey && !mergedByKey.has(existing.placementKey)) {
          mergedByKey.set(existing.placementKey, existing);
        }
      }
    }

    const merged = Array.from(mergedByKey.values());
    await writeAppConfig('__SYSTEM_CONFIG_AD_PLACEMENTS__', merged);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_PLACEMENTS, JSON.stringify(merged));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('ad-placements-changed'));
    }
  } catch (e) {
    console.error('Hiba az elhelyezések mentésekor:', e);
    throw e;
  }
}

export async function listPlacements(): Promise<AdPlacement[]> {
  try {
    const cloud = await readAppConfig<AdPlacement[]>('__SYSTEM_CONFIG_AD_PLACEMENTS__');
    if (Array.isArray(cloud)) {
      try { localStorage.setItem(STORAGE_KEY_PLACEMENTS, JSON.stringify(cloud)); } catch { /* ignore */ }
      return normalizePlacements(cloud);
    }
  } catch { /* ignore */ }
  return getPlacements();
}

export function isPlacementActiveInList(
  placements: AdPlacement[],
  placementKey: AdPlacement['placementKey']
): boolean {
  const matched = placements.find((p) => p && p.placementKey === placementKey);
  return matched ? matched.isActive !== false : true;
}

export function isPlacementActiveSync(placementKey: AdPlacement['placementKey']): boolean {
  return isPlacementActiveInList(getPlacements(), placementKey);
}

// Helper: Payments
export function getPayments(): AdPayment[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY_PAYMENTS);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((p) => p.id !== 'pay-101' && !p.advertiserName?.includes('Leier'));
        }
      }
    }
  } catch (e) {
    console.error('Hiba a fizetések olvasásakor:', e);
  }
  return DEFAULT_PAYMENTS.filter((p) => p.id !== 'pay-101');
}

export async function savePayments(payments: AdPayment[]): Promise<void> {
  try {
    const sanitized = payments.filter((p) => p.id !== 'pay-101' && !p.advertiserName?.includes('Leier'));
    await writeAppConfig('__SYSTEM_CONFIG_AD_PAYMENTS__', sanitized);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_PAYMENTS, JSON.stringify(sanitized));
    }
  } catch (e) {
    console.error('Hiba a fizetések mentésekor:', e);
    throw e;
  }
}

export async function listPayments(): Promise<AdPayment[]> {
  try {
    const cloud = await readAppConfig<AdPayment[]>('__SYSTEM_CONFIG_AD_PAYMENTS__');
    if (Array.isArray(cloud)) {
      const sanitized = cloud.filter((p) => p.id !== 'pay-101' && !p.advertiserName?.includes('Leier'));
      try { localStorage.setItem(STORAGE_KEY_PAYMENTS, JSON.stringify(sanitized)); } catch { /* ignore */ }
      return sanitized;
    }
  } catch { /* ignore */ }
  return getPayments();
}

// Helper: Notifications
export function getNotifications(): AdNotification[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_KEY_NOTIFICATIONS);
      if (raw !== null) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed.filter((n) => n.id !== 'notif-4' && !n.message?.includes('Leier'));
        }
      }
    }
  } catch (e) {
    console.error('Hiba az értesítések olvasásakor:', e);
  }
  return DEFAULT_NOTIFICATIONS.filter((n) => n.id !== 'notif-4');
}

export async function saveNotifications(notifications: AdNotification[]): Promise<void> {
  try {
    const sanitized = notifications.filter((n) => n.id !== 'notif-4' && !n.message?.includes('Leier'));
    await writeAppConfig('__SYSTEM_CONFIG_AD_NOTIFICATIONS__', sanitized);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY_NOTIFICATIONS, JSON.stringify(sanitized));
    }
  } catch (e) {
    console.error('Hiba az értesítések mentésekor:', e);
    throw e;
  }
}

export async function listNotifications(): Promise<AdNotification[]> {
  try {
    const cloud = await readAppConfig<AdNotification[]>('__SYSTEM_CONFIG_AD_NOTIFICATIONS__');
    if (Array.isArray(cloud)) {
      const sanitized = cloud.filter((n) => n.id !== 'notif-4' && !n.message?.includes('Leier'));
      try { localStorage.setItem(STORAGE_KEY_NOTIFICATIONS, JSON.stringify(sanitized)); } catch { /* ignore */ }
      return sanitized;
    }
  } catch { /* ignore */ }
  return getNotifications();
}

// Aggregate KPI calculation helper
export function calculateAdKpiStats(campaigns: ExtendedAdCampaign[]) {
  const advertisers = getAdvertisers();
  const creatives = getStoredCreatives();

  const activeCampaigns = campaigns.filter(
    (c) => c.status === 'active' || c.status_v2 === 'active'
  ).length;

  const activeAdvertisers = advertisers.filter((a) => a.isActive).length;

  const activeCreatives = creatives.filter((cr) => cr.is_active).length;

  const now = new Date();
  const thirtyDaysLater = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const expiringCampaigns = campaigns.filter((c) => {
    if (!c.end_date) return false;
    const endDate = new Date(c.end_date);
    return endDate >= now && endDate <= thirtyDaysLater;
  }).length;

  const totalImpressions = campaigns.reduce((acc, c) => acc + (c.impressions_count || 0), 0);
  const totalClicks = campaigns.reduce((acc, c) => acc + (c.clicks_count || 0), 0);

  const averageCtr = totalImpressions > 0 ? (totalClicks / totalImpressions) * 100 : 0;

  return {
    activeCampaigns,
    activeAdvertisers,
    activeCreatives,
    expiringCampaigns,
    totalImpressions,
    totalClicks,
    averageCtr: averageCtr.toFixed(2),
  };
}
