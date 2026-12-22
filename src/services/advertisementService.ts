import { supabase } from '../lib/supabase';
import type {
  ExtendedAdCampaign,
  ContactPerson,
  CampaignStatusV2,
  PaymentStatus,
  ContractType,
  PackageTier,
} from '../lib/supabase';
import { logAuditAction } from './auditLogService';
import { listPartners } from './partnerService';
import { INITIAL_MANAGED_PACKAGES } from './adPackageService';

export interface AdPackageConfig {
  id: PackageTier;
  name: string;
  monthlyPriceHuf: number;
  features: string[];
  recommendedPlacement: 'top_banner' | 'sidebar' | 'in_feed';
}

const PACKAGE_RECOMMENDED_PLACEMENT: Record<PackageTier, 'top_banner' | 'sidebar' | 'in_feed'> = {
  bronze: 'sidebar',
  silver: 'in_feed',
  gold: 'top_banner',
  custom: 'sidebar',
};

export const AD_PACKAGES: AdPackageConfig[] = (['bronze', 'silver', 'gold'] as PackageTier[]).map((tier) => {
  const pkg = INITIAL_MANAGED_PACKAGES.find((p) => p.id === `pkg-${tier}`);
  return {
    id: tier,
    name: pkg?.name || `${tier.charAt(0).toUpperCase()}${tier.slice(1)} Reklámcsomag`,
    monthlyPriceHuf: pkg?.price_huf ?? (tier === 'bronze' ? 49000 : tier === 'silver' ? 99000 : 249000),
    features: pkg?.features || [],
    recommendedPlacement: PACKAGE_RECOMMENDED_PLACEMENT[tier],
  };
});

export interface AdvertisementSlot {
  id: string;
  location: 'top_banner' | 'sidebar' | 'in_feed' | 'footer_banner';
  title: string;
  imageUrl?: string;
  targetUrl?: string;
  sponsorName: string;
  isPlaceholder?: boolean;
}

export interface PartnerHighlight {
  id: string;
  name: string;
  slug?: string;
  logoUrl?: string;
  description: string;
  category: string;
  websiteUrl?: string;
  isVerified?: boolean;
  isFeatured?: boolean;
}

export interface CreateAdCampaignPayload {
  sponsorName: string;
  placementSlot: string;
  title: string;
  targetUrl?: string;
  bannerImageUrl?: string;
  packageTier?: PackageTier;
  contractType?: ContractType;
  priceHuf?: number;
  paymentStatus?: PaymentStatus;
  statusV2?: CampaignStatusV2;
  contactPerson?: ContactPerson;
  startDate?: string;
  endDate?: string;
}

function normalizeCampaignStatus(raw: unknown): string {
  return typeof raw === 'string' && raw.trim() ? raw.trim() : 'active';
}

function normalizeCampaignStatusV2(raw: unknown): CampaignStatusV2 {
  const valid: CampaignStatusV2[] = [
    'draft',
    'contracting',
    'pending_payment',
    'active',
    'renewing',
    'expired',
    'cancelled',
  ];
  if (typeof raw === 'string' && valid.includes(raw.trim() as CampaignStatusV2)) {
    return raw.trim() as CampaignStatusV2;
  }
  return 'active';
}

function normalizePackageTier(raw: unknown): PackageTier {
  const valid: PackageTier[] = ['bronze', 'silver', 'gold', 'custom'];
  if (typeof raw === 'string' && valid.includes(raw.trim() as PackageTier)) {
    return raw.trim() as PackageTier;
  }
  return 'silver';
}

function normalizeContractType(raw: unknown): ContractType {
  const valid: ContractType[] = ['once', 'monthly', 'annual'];
  if (typeof raw === 'string' && valid.includes(raw.trim() as ContractType)) {
    return raw.trim() as ContractType;
  }
  return 'monthly';
}

function normalizePaymentStatus(raw: unknown): PaymentStatus {
  const valid: PaymentStatus[] = ['paid', 'partially_paid', 'unpaid', 'overdue'];
  if (typeof raw === 'string' && valid.includes(raw.trim() as PaymentStatus)) {
    return raw.trim() as PaymentStatus;
  }
  return 'paid';
}

function mapCampaignRow(row: Record<string, unknown>): ExtendedAdCampaign {
  const nowIso = new Date().toISOString();
  const parsedPrice = Number(row.price_huf);
  const parsedImpressions = Number(row.impressions_count);
  const parsedClicks = Number(row.clicks_count);

  return {
    id: String(row.id ?? ''),
    sponsor_name: String(row.sponsor_name ?? ''),
    placement_slot: String(row.placement_slot ?? 'top_banner'),
    title: String(row.title ?? ''),
    target_url: typeof row.target_url === 'string' && row.target_url.trim() ? row.target_url : null,
    banner_image_url: typeof row.banner_image_url === 'string' && row.banner_image_url.trim() ? row.banner_image_url : null,
    status: normalizeCampaignStatus(row.status),
    status_v2: normalizeCampaignStatusV2(row.status_v2),
    package_tier: normalizePackageTier(row.package_tier),
    contract_type: normalizeContractType(row.contract_type),
    price_huf: Number.isFinite(parsedPrice) ? parsedPrice : 99000,
    payment_status: normalizePaymentStatus(row.payment_status),
    start_date: typeof row.start_date === 'string' ? row.start_date : nowIso,
    end_date: typeof row.end_date === 'string' && row.end_date.trim() ? row.end_date : null,
    impressions_count: Number.isFinite(parsedImpressions) ? parsedImpressions : 0,
    clicks_count: Number.isFinite(parsedClicks) ? parsedClicks : 0,
    created_at: typeof row.created_at === 'string' ? row.created_at : nowIso,
  };
}

function dispatchCampaignsChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('ad-campaigns-changed'));
  }
}

function sanitizeCampaignList(campaigns: ExtendedAdCampaign[]): ExtendedAdCampaign[] {
  return campaigns.filter((c) => c.id !== 'camp-101' && !c.sponsor_name?.includes('Leier'));
}

async function isPrivilegedAdAdmin(): Promise<boolean> {
  try {
    if (typeof supabase?.auth?.getUser !== 'function') return false;
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData?.user?.id;
    if (!uid) return false;
    const { data: prof } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', uid)
      .maybeSingle();
    return prof?.role === 'admin' || prof?.role === 'editor';
  } catch {
    return false;
  }
}

export function isCampaignActiveWithinSchedule(
  campaign: Partial<ExtendedAdCampaign>,
  now: Date = new Date()
): boolean {
  const status = typeof campaign.status === 'string' ? campaign.status.trim() : '';
  if (status !== 'active') {
    return false;
  }
  const statusV2 = typeof campaign.status_v2 === 'string' ? campaign.status_v2.trim() : '';
  if (statusV2 !== '' && statusV2 !== 'active') {
    return false;
  }

  const nowMs = now.getTime();
  let startMs: number | null = null;
  let endMs: number | null = null;

  if (campaign.start_date !== undefined && campaign.start_date !== null) {
    if (typeof campaign.start_date !== 'string') {
      return false;
    }
    const trimmedStart = campaign.start_date.trim();
    if (trimmedStart !== '') {
      const parsedStart = Date.parse(trimmedStart);
      if (Number.isNaN(parsedStart)) {
        return false;
      }
      startMs = parsedStart;
    }
  }

  if (campaign.end_date !== undefined && campaign.end_date !== null) {
    if (typeof campaign.end_date !== 'string') {
      return false;
    }
    const trimmedEnd = campaign.end_date.trim();
    if (trimmedEnd !== '') {
      const parsedEnd = Date.parse(trimmedEnd);
      if (Number.isNaN(parsedEnd)) {
        return false;
      }
      endMs = parsedEnd;
    }
  }

  if (startMs !== null && endMs !== null && startMs > endMs) {
    return false;
  }
  if (startMs !== null && startMs > nowMs) {
    return false;
  }
  if (endMs !== null && endMs < nowMs) {
    return false;
  }

  return true;
}

export function filterPublishedCampaignsBySlot(
  campaigns: ExtendedAdCampaign[],
  slot: string,
  now: Date = new Date()
): ExtendedAdCampaign[] {
  return campaigns.filter(
    (c) => c.placement_slot === slot && isCampaignActiveWithinSchedule(c, now)
  );
}

function sanitizePublicCampaignRow(raw: Partial<ExtendedAdCampaign>): ExtendedAdCampaign {
  return {
    id: String(raw.id || ''),
    sponsor_name: String(raw.sponsor_name || ''),
    placement_slot: String(raw.placement_slot || ''),
    title: String(raw.title || ''),
    target_url: typeof raw.target_url === 'string' && raw.target_url.trim() ? raw.target_url.trim() : null,
    banner_image_url:
      typeof raw.banner_image_url === 'string' && raw.banner_image_url.trim()
        ? raw.banner_image_url.trim()
        : null,
    status: typeof raw.status === 'string' && raw.status.trim() ? raw.status.trim() : 'active',
    status_v2: raw.status_v2,
    start_date: raw.start_date || '',
    end_date: raw.end_date ?? null,
    impressions_count: 0,
    clicks_count: 0,
    created_at: raw.start_date || '',
  };
}

export async function listPublicAdCampaigns(): Promise<ExtendedAdCampaign[]> {
  try {
    const { data, error } = await supabase.rpc('get_published_ad_campaigns');
    if (error || !Array.isArray(data)) {
      return [];
    }
    return sanitizeCampaignList(data as ExtendedAdCampaign[])
      .map(sanitizePublicCampaignRow)
      .filter((c) => isCampaignActiveWithinSchedule(c));
  } catch {
    return [];
  }
}

export async function listAdCampaigns(): Promise<ExtendedAdCampaign[]> {
  if (!(await isPrivilegedAdAdmin())) {
    return listPublicAdCampaigns();
  }

  const { data, error } = await supabase
    .from('ad_campaigns')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('Hiba a kampányok betöltésekor:', error);
    throw new Error(error.message || 'Nem sikerült betölteni a kampányokat.');
  }

  return (data || []).map((row) => mapCampaignRow(row as Record<string, unknown>));
}

export async function createAdCampaign(payload: CreateAdCampaignPayload): Promise<ExtendedAdCampaign> {
  const sponsorName = typeof payload.sponsorName === 'string' ? payload.sponsorName.trim() : '';
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  const placementSlot = typeof payload.placementSlot === 'string' ? payload.placementSlot.trim() : '';

  if (!sponsorName) {
    throw new Error('A hirdető nevének megadása kötelező.');
  }
  if (!title) {
    throw new Error('A kampány címének megadása kötelező.');
  }
  if (!placementSlot) {
    throw new Error('Az elhelyezés megadása kötelező.');
  }

  const statusV2 = payload.statusV2 || 'active';
  const dbPayload = {
    sponsor_name: sponsorName,
    placement_slot: placementSlot,
    title,
    target_url: payload.targetUrl?.trim() || null,
    banner_image_url: payload.bannerImageUrl?.trim() || null,
    status: statusV2 === 'active' ? 'active' : 'paused',
    status_v2: statusV2,
    package_tier: payload.packageTier || 'silver',
    contract_type: payload.contractType || 'monthly',
    price_huf: typeof payload.priceHuf === 'number' && Number.isFinite(payload.priceHuf) ? payload.priceHuf : 99000,
    payment_status: payload.paymentStatus || 'paid',
    start_date: payload.startDate || new Date().toISOString(),
    end_date: payload.endDate || null,
  };

  const { data, error } = await supabase
    .from('ad_campaigns')
    .insert(dbPayload as never)
    .select('*')
    .single();

  if (error || !data) {
    console.error('Hiba a kampány létrehozásakor:', error);
    throw new Error(error?.message || 'Nem sikerült létrehozni a kampányt.');
  }

  const created = mapCampaignRow(data as Record<string, unknown>);
  dispatchCampaignsChanged();

  void logAuditAction(
    'AD_CAMPAIGN_CREATE',
    'ads',
    `Új hirdetési kampány hozva létre: "${created.title}" (Szponzor: ${created.sponsor_name})`
  );

  return created;
}

export async function updateAdCampaign(id: string, updates: Partial<ExtendedAdCampaign>): Promise<ExtendedAdCampaign> {
  const targetId = typeof id === 'string' ? id.trim() : '';
  if (!targetId) {
    throw new Error('Hiányzó kampányazonosító.');
  }

  const dbPayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (updates.sponsor_name !== undefined) {
    const sponsorName = updates.sponsor_name.trim();
    if (!sponsorName) {
      throw new Error('A hirdető nevének megadása kötelező.');
    }
    dbPayload.sponsor_name = sponsorName;
  }
  if (updates.title !== undefined) {
    const title = updates.title.trim();
    if (!title) {
      throw new Error('A kampány címének megadása kötelező.');
    }
    dbPayload.title = title;
  }
  if (updates.placement_slot !== undefined) {
    const placementSlot = updates.placement_slot.trim();
    if (!placementSlot) {
      throw new Error('Az elhelyezés megadása kötelező.');
    }
    dbPayload.placement_slot = placementSlot;
  }
  if (updates.target_url !== undefined) {
    dbPayload.target_url = typeof updates.target_url === 'string' && updates.target_url.trim() ? updates.target_url.trim() : null;
  }
  if (updates.banner_image_url !== undefined) {
    dbPayload.banner_image_url = typeof updates.banner_image_url === 'string' && updates.banner_image_url.trim() ? updates.banner_image_url.trim() : null;
  }
  if (updates.status !== undefined) {
    dbPayload.status = updates.status;
  }
  if (updates.status_v2 !== undefined) {
    dbPayload.status_v2 = updates.status_v2;
  }
  if (updates.package_tier !== undefined) {
    dbPayload.package_tier = updates.package_tier;
  }
  if (updates.contract_type !== undefined) {
    dbPayload.contract_type = updates.contract_type;
  }
  if (updates.price_huf !== undefined) {
    dbPayload.price_huf = updates.price_huf;
  }
  if (updates.payment_status !== undefined) {
    dbPayload.payment_status = updates.payment_status;
  }
  if (updates.start_date !== undefined) {
    dbPayload.start_date = updates.start_date;
  }
  if (updates.end_date !== undefined) {
    dbPayload.end_date = updates.end_date;
  }

  const { data, error } = await supabase
    .from('ad_campaigns')
    .update(dbPayload as never)
    .eq('id', targetId)
    .select('*')
    .single();

  if (error || !data) {
    console.error('Hiba a kampány frissítésekor:', error);
    throw new Error(error?.message || 'Nem sikerült frissíteni a kampányt.');
  }

  const updated = mapCampaignRow(data as Record<string, unknown>);
  dispatchCampaignsChanged();

  void logAuditAction(
    'AD_CAMPAIGN_UPDATE',
    'ads',
    `Hirdetési kampány frissítve: "${updated.title}" (ID: ${targetId})`
  );

  return updated;
}

export async function updateCampaignStatusV2(id: string, statusV2: CampaignStatusV2): Promise<ExtendedAdCampaign> {
  return updateAdCampaign(id, { status_v2: statusV2, status: statusV2 === 'active' ? 'active' : 'paused' });
}

export async function updatePaymentStatus(id: string, paymentStatus: PaymentStatus): Promise<ExtendedAdCampaign> {
  return updateAdCampaign(id, { payment_status: paymentStatus });
}

export async function deleteAdCampaign(id: string): Promise<void> {
  const targetId = typeof id === 'string' ? id.trim() : '';
  if (!targetId) {
    throw new Error('Hiányzó kampányazonosító.');
  }

  const { error } = await supabase
    .from('ad_campaigns')
    .delete()
    .eq('id', targetId);

  if (error) {
    console.error('Hiba a kampány törlésekor:', error);
    throw new Error(error.message || 'Nem sikerült törölni a kampányt.');
  }

  dispatchCampaignsChanged();

  void logAuditAction(
    'AD_CAMPAIGN_DELETE',
    'ads',
    `Hirdetési kampány törölve (ID: ${targetId})`
  );
}

export async function getAdvertisementSlots(): Promise<AdvertisementSlot[]> {
  const campaigns = await listPublicAdCampaigns();
  return campaigns.map((c) => ({
    id: c.id,
    location: (c.placement_slot as AdvertisementSlot['location']) || 'top_banner',
    title: c.title,
    imageUrl: c.banner_image_url || undefined,
    targetUrl: c.target_url || undefined,
    sponsorName: c.sponsor_name,
  }));
}

export async function getAdsForTool(_toolId?: string, _category?: string): Promise<Awaited<ReturnType<typeof listAdCampaigns>>> {
  void _toolId;
  void _category;
  return listPublicAdCampaigns();
}

export async function getActiveAdForSlot(slot: 'top_banner' | 'sidebar' | 'in_feed' | 'footer_banner'): Promise<AdvertisementSlot | null> {
  const campaigns = await listPublicAdCampaigns();
  const active = campaigns.filter((c) => c.placement_slot === slot && (c.status === 'active' || c.status_v2 === 'active'));

  if (active.length > 0) {
    const selected = active[Math.floor(Math.random() * active.length)];
    return {
      id: selected.id,
      location: slot,
      title: selected.title,
      imageUrl: selected.banner_image_url || undefined,
      targetUrl: selected.target_url || undefined,
      sponsorName: selected.sponsor_name,
    };
  }

  return null;
}

export async function recordAdImpression(campaignId: string): Promise<void> {
  void campaignId;
}

export async function recordAdClick(campaignId: string): Promise<void> {
  void campaignId;
}

const EXCLUDED_TEST_PARTNER_IDS = new Set([
  'c45a9ebd-8afb-43ab-8761-b1e7bc69aee6',
  'd876ac79-13a7-4c14-852d-3b5adb282047',
]);

function isExcludedTestPartner(partner: { id?: string | null; slug?: string | null; name?: string | null }): boolean {
  const id = (partner.id || '').toLowerCase();
  if (EXCLUDED_TEST_PARTNER_IDS.has(id)) return true;
  const slug = (partner.slug || '').toLowerCase();
  if (slug.startsWith('teszt-iskola') || slug === '78-as-epitok') return true;
  const name = (partner.name || '').trim().toLowerCase();
  return name.includes('[e2e-') || name === 'teszt iskola' || name === '78-as építők kft.';
}

export async function getPartnerHighlights(options?: {
  includeTestPartners?: boolean;
}): Promise<PartnerHighlight[]> {
  try {
    const allPartners = await listPartners();
    const includeTestPartners = options?.includeTestPartners === true;
    const active = allPartners.filter(
      (p) =>
        p.status !== 'inactive' &&
        p.status !== 'draft' &&
        (includeTestPartners || !isExcludedTestPartner(p))
    );

    // Sort: Featured partners first, then verified, then newest
    const sorted = [...active].sort((a, b) => {
      if (a.is_featured && !b.is_featured) return -1;
      if (!a.is_featured && b.is_featured) return 1;
      if (a.is_verified && !b.is_verified) return -1;
      if (!a.is_verified && b.is_verified) return 1;
      return 0;
    });

    const selected = sorted.slice(0, 6);

    return selected.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      logoUrl: p.logo_url || undefined,
      description: p.description || p.detailed_description || 'Minősített szakmai partner szervezet.',
      category: p.category,
      websiteUrl: p.website_url || undefined,
      isVerified: p.is_verified,
      isFeatured: p.is_featured,
    }));
  } catch (err) {
    console.error('Hiba a kiemelt partnerek betöltésekor:', err);
    return [];
  }
}
