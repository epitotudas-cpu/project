import type { LucideIcon } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import {
  Megaphone,
  Plus,
  DollarSign,
  CheckCircle2,
  Building2,
  Package,
  FileText,
  BellRing,
  BarChart3,
  Download,
  Phone,
  Mail,
  UserCheck,
  ChevronRight,
  ChevronDown,
  Sparkles,
  ArrowLeft,
  Search,
  X,
  RotateCcw,
  Save,
  Trash2,
  Edit2,
  Layers,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import { useToast } from '../components/ToastProvider';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import ConfirmDialog from '../components/ConfirmDialog';
import {
  listAdCampaigns,
  createAdCampaign,
  updateAdCampaign,
  deleteAdCampaign,
} from '../services/advertisementService';
import { AdminAdPackagesManager } from '../components/AdminAdPackagesManager';
import {
  getContracts,
  saveContracts,
  fetchContractsFromCloud,
  upsertContractInCloud,
  deleteContractInCloud,
  DEFAULT_CONTRACT_TEMPLATES,
  interpolateTemplate,
} from '../services/contractService';
import {
  createAdvertiser,
  updateAdvertiser,
  deleteAdvertiser,
  listAdvertisers,
  savePlacements,
  listPlacements,
  savePayments,
  listPayments,
  saveNotifications,
  listNotifications,
  calculateAdKpiStats,
} from '../services/adService';
import {
  getFallbackVideoSettings,
  saveFallbackVideoSettings,
  listFallbackVideoSettings,
  type FallbackVideoSettings,
  getTileAdSettings,
  saveTileAdSettings,
  listTileAdSettings,
  type TileAdSettings,
} from '../services/bannerCreativeService';
import { BannerCreativeEditor } from '../components/BannerCreativeEditor';
import { useSiteSettings, adjustColorBrightness, getContrastTextColor } from '../services/siteSettingsService';
import type {
  ExtendedAdCampaign,
  PackageTier,
  PaymentStatus,
  AdvertisementContract,
  Advertiser,
  AdPlacement,
  AdPayment,
  AdNotification,
} from '../lib/supabase';

interface AdminAdsPageProps {
  onNavigate?: (page: string) => void;
  onNavigateView?: (view: 'partners') => void;
}

export type AdCategoryKey =
  | 'overview'
  | 'campaigns'
  | 'advertisers'
  | 'creatives'
  | 'placements'
  | 'packages'
  | 'contracts'
  | 'payments'
  | 'reports'
  | 'notifications';

export interface AdModuleCardDef {
  key: AdCategoryKey;
  title: string;
  description: string;
  icon: LucideIcon;
}

const AD_MODULE_CARDS: AdModuleCardDef[] = [
  {
    key: 'campaigns',
    title: 'Kampányok',
    description: 'Kampányok létrehozása, listázása, keretösszeg, időszak és hirdetői kapcsolatok.',
    icon: Megaphone,
  },
  {
    key: 'advertisers',
    title: 'Hirdetők / Partnerek',
    description: 'Több hirdető partner adatlapja, kapcsolattartói és aktív kampányai egy helyen.',
    icon: Building2,
  },
  {
    key: 'creatives',
    title: 'Kreatívok & Banner Szerkesztő',
    description: 'Vizuális hirdetési banner szerkesztő élő asztali és mobil előnézettel.',
    icon: Sparkles,
  },
  {
    key: 'placements',
    title: 'Elhelyezések',
    description: 'Hirdetési felületek méretei, engedélyezett formátumai és helyszínei.',
    icon: Layers,
  },
  {
    key: 'packages',
    title: 'Reklámcsomagok & Árlista',
    description: 'Bronze, Silver, Gold és Enterprise ajánlati csomagok, árazás és funkciók.',
    icon: Package,
  },
  {
    key: 'contracts',
    title: 'Szerződések',
    description: 'Hirdetői megállapodások, sablonok, verziótörténet és digitális aláírás.',
    icon: FileText,
  },
  {
    key: 'payments',
    title: 'Fizetések',
    description: 'Számlák, fizetési határidők, teljesítések és elmaradások nyomon követése.',
    icon: DollarSign,
  },
  {
    key: 'reports',
    title: 'Riportok & Teljesítmény',
    description: 'Megjelenések, kattintások, CTR mutatók, dátumszűrés és táblázat export.',
    icon: BarChart3,
  },
  {
    key: 'notifications',
    title: 'Értesítések',
    description: 'Lejáró kampányok, késedelmes díjak és jóváhagyásra váró kreatívok.',
    icon: BellRing,
  },
];

export default function AdminAdsPage({ onNavigate, onNavigateView }: AdminAdsPageProps) {
  const toast = useToast();
  const [confirmClearNotifsOpen, setConfirmClearNotifsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<AdCategoryKey>('overview');
  const [searchQuery, setSearchQuery] = useState('');
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [modalFeedback, setModalFeedback] = useState<{ type: 'success' | 'error' | 'loading'; message: string } | null>(null);
  const [fallbackSaveStatus, setFallbackSaveStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [tileSaveStatus, setTileSaveStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Core Data States
  const [campaigns, setCampaigns] = useState<ExtendedAdCampaign[]>([]);
  const [campaignsError, setCampaignsError] = useState<string | null>(null);
  const [contracts, setContracts] = useState<AdvertisementContract[]>([]);
  const [advertisers, setAdvertisers] = useState<Advertiser[]>([]);
  const [advertisersError, setAdvertisersError] = useState<string | null>(null);
  const [placements, setPlacements] = useState<AdPlacement[]>([]);
  const [savingPlacementKey, setSavingPlacementKey] = useState<string | null>(null);
  const savingPlacementLockRef = useRef(false);
  const [payments, setPayments] = useState<AdPayment[]>([]);
  const [notifications, setNotifications] = useState<AdNotification[]>([]);

  // Modals & Sub-states
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [showAdvertiserModal, setShowAdvertiserModal] = useState(false);
  const [showContractModal, setShowContractModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<ExtendedAdCampaign | null>(null);
  const [editingAdvertiser, setEditingAdvertiser] = useState<Advertiser | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<{ id: string; type: string } | null>(null);

  // Form States for Campaign
  const [sponsorName, setSponsorName] = useState('');
  const [title, setTitle] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [bannerImageUrl, setBannerImageUrl] = useState('');
  const [placementSlot, setPlacementSlot] = useState<'top_banner' | 'sidebar' | 'in_feed' | 'footer_banner' | 'tile_ad' | 'tool_partner'>('top_banner');
  const [packageTier, setPackageTier] = useState<PackageTier>('gold');
  const [priceHuf, setPriceHuf] = useState(249000);
  const [campaignStatus, setCampaignStatus] = useState<'active' | 'paused'>('active');
  const [campaignPaymentStatus, setCampaignPaymentStatus] = useState<PaymentStatus>('paid');
  const [campaignStartDate, setCampaignStartDate] = useState('');
  const [campaignEndDate, setCampaignEndDate] = useState('');

  // Form States for Advertiser
  const [advName, setAdvName] = useState('');
  const [advLogo, setAdvLogo] = useState('');
  const [advContactName, setAdvContactName] = useState('');
  const [advContactEmail, setAdvContactEmail] = useState('');
  const [advContactPhone, setAdvContactPhone] = useState('');
  const [advWebsite, setAdvWebsite] = useState('');
  const [advNotes, setAdvNotes] = useState('');

  // Form States for New Contract
  const [ctrNumber, setCtrNumber] = useState('');
  const [ctrPartnerName, setCtrPartnerName] = useState('');
  const [ctrCampaignTitle, setCtrCampaignTitle] = useState('');
  const [ctrPlacementSlot, setCtrPlacementSlot] = useState<'top_banner' | 'sidebar' | 'in_feed'>('top_banner');
  const [ctrAmount, setCtrAmount] = useState(249000);
  const [ctrStartDate, setCtrStartDate] = useState('2026-01-01');
  const [ctrEndDate, setCtrEndDate] = useState('2026-12-31');
  const [ctrStatus, setCtrStatus] = useState<'accepted' | 'pending_acceptance' | 'draft'>('accepted');

  // Form States for New Payment
  const [payNumber, setPayNumber] = useState('');
  const [payAdvertiserName, setPayAdvertiserName] = useState('');
  const [payCampaignTitle, setPayCampaignTitle] = useState('');
  const [payAmount, setPayAmount] = useState(99000);
  const [payDueDate, setPayDueDate] = useState('2026-06-15');
  const [payMethod, setPayMethod] = useState('Banki átutalás');
  const [payStatus, setPayStatus] = useState<'paid' | 'unpaid' | 'overdue'>('unpaid');

  const siteSettings = useSiteSettings();
  const cardBg = settingsCardBg(siteSettings);
  const cardHighlight = siteSettings.adminCardHighlightColor || siteSettings.adminAccentColor || '#FFC400';
  const cardBorder = adjustColorBrightness(cardBg, 12);
  const inputBg = adjustColorBrightness(cardBg, -4);
  const textColor = getContrastTextColor(cardBg);
  const inputTextColor = getContrastTextColor(inputBg);

  function settingsCardBg(s: { adminCardBgColor?: string }) {
    return s.adminCardBgColor || '#111111';
  }

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  const [fallbackSettings, setFallbackSettings] = useState<FallbackVideoSettings>(() => getFallbackVideoSettings());
  const [tileAdSettings, setTileAdSettings] = useState<TileAdSettings>(() => getTileAdSettings());

  useEffect(() => {
    loadAllData();
  }, []);

  async function loadAllData() {
    try {
      const [campsResult, advsResult, fallbacks, tiles, cloudContracts, cloudPlacements, cloudPayments, cloudNotifications] = await Promise.all([
        listAdCampaigns()
          .then((data) => ({ data, error: null as string | null }))
          .catch((err: unknown) => ({
            data: [] as ExtendedAdCampaign[],
            error: err instanceof Error ? err.message : 'Nem sikerült betölteni a kampányokat.',
          })),
        listAdvertisers()
          .then((data) => ({ data, error: null as string | null }))
          .catch((err: unknown) => ({
            data: [] as Advertiser[],
            error: err instanceof Error ? err.message : 'Nem sikerült betölteni a hirdetőket.',
          })),
        listFallbackVideoSettings(),
        listTileAdSettings(),
        fetchContractsFromCloud(),
        listPlacements(),
        listPayments(),
        listNotifications(),
      ]);
      setCampaigns(campsResult.data);
      setCampaignsError(campsResult.error);
      setContracts(cloudContracts || getContracts() || []);
      setAdvertisers(advsResult.data);
      setAdvertisersError(advsResult.error);
      setPlacements(cloudPlacements || []);
      setPayments(cloudPayments || []);
      setNotifications(cloudNotifications || []);
      setFallbackSettings(fallbacks);
      setTileAdSettings(tiles);
    } catch (e) {
      console.error('Hiba az adatok betöltésekor:', e);
    }
  }

  const kpiStats = calculateAdKpiStats(campaigns, advertisers);

  // Filtered module cards for search
  const filteredModuleCards = AD_MODULE_CARDS.filter((card) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return card.title.toLowerCase().includes(q) || card.description.toLowerCase().includes(q);
  });

  const currentCardDef = AD_MODULE_CARDS.find((c) => c.key === activeTab);

  const activeAdvertisers = advertisers.filter((a) => a.isActive);

  const toDateInputValue = (iso?: string | null): string => {
    if (!iso || typeof iso !== 'string') return '';
    const trimmed = iso.trim();
    if (!trimmed) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const parsed = Date.parse(trimmed);
    if (Number.isNaN(parsed)) return '';
    return new Date(parsed).toISOString().slice(0, 10);
  };

  const openCreateCampaignModal = () => {
    setEditingCampaign(null);
    setSponsorName(activeAdvertisers[0]?.name || '');
    setTitle('');
    setTargetUrl('');
    setBannerImageUrl('');
    setPlacementSlot('top_banner');
    setPackageTier('gold');
    setPriceHuf(249000);
    setCampaignStatus('active');
    setCampaignPaymentStatus('paid');
    setCampaignStartDate(new Date().toISOString().slice(0, 10));
    setCampaignEndDate('');
    setModalFeedback(null);
    setShowCampaignModal(true);
  };

  const openEditCampaignModal = (camp: ExtendedAdCampaign) => {
    setEditingCampaign(camp);
    setSponsorName(camp.sponsor_name || '');
    setTitle(camp.title || '');
    setTargetUrl(camp.target_url || '');
    setBannerImageUrl(camp.banner_image_url || '');
    setPlacementSlot(
      camp.placement_slot === 'sidebar' ||
        camp.placement_slot === 'in_feed' ||
        camp.placement_slot === 'footer_banner' ||
        camp.placement_slot === 'tile_ad' ||
        camp.placement_slot === 'tool_partner'
        ? camp.placement_slot
        : 'top_banner'
    );
    setPackageTier(camp.package_tier || 'silver');
    setPriceHuf(typeof camp.price_huf === 'number' ? camp.price_huf : 99000);
    setCampaignStatus(camp.status === 'paused' ? 'paused' : 'active');
    setCampaignPaymentStatus(camp.payment_status || 'paid');
    setCampaignStartDate(toDateInputValue(camp.start_date));
    setCampaignEndDate(toDateInputValue(camp.end_date));
    setModalFeedback(null);
    setShowCampaignModal(true);
  };

  // Handlers for Campaign Creation / Editing
  const handleSaveCampaignSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sponsorName.trim()) {
      setModalFeedback({ type: 'error', message: '⚠️ Kérjük, válassz ki egy hirdetőt!' });
      return;
    }
    if (!title.trim()) {
      setModalFeedback({ type: 'error', message: '⚠️ Kérjük, add meg a kampány címét!' });
      return;
    }

    const trimmedStart = campaignStartDate.trim();
    const trimmedEnd = campaignEndDate.trim();
    const resolvedStartDate = trimmedStart
      ? editingCampaign && trimmedStart === toDateInputValue(editingCampaign.start_date) && editingCampaign.start_date
        ? editingCampaign.start_date
        : `${trimmedStart}T00:00:00.000Z`
      : editingCampaign?.start_date || new Date().toISOString();
    const resolvedEndDate = trimmedEnd
      ? editingCampaign && trimmedEnd === toDateInputValue(editingCampaign.end_date) && editingCampaign.end_date
        ? editingCampaign.end_date
        : `${trimmedEnd}T23:59:59.999Z`
      : null;

    if (resolvedEndDate && Date.parse(resolvedStartDate) > Date.parse(resolvedEndDate)) {
      setModalFeedback({ type: 'error', message: '⚠️ A záródátum nem lehet korábbi a kezdődátumnál!' });
      return;
    }

    try {
      setModalFeedback({
        type: 'loading',
        message: editingCampaign ? 'Kampány frissítése folyamatban...' : 'Kampány létrehozása folyamatban...',
      });
      if (editingCampaign) {
        const saved = await updateAdCampaign(editingCampaign.id, {
          sponsor_name: sponsorName.trim(),
          title: title.trim(),
          target_url: targetUrl.trim() || null,
          banner_image_url: bannerImageUrl.trim() || null,
          placement_slot: placementSlot,
          package_tier: packageTier,
          price_huf: priceHuf,
          payment_status: campaignPaymentStatus,
          status: campaignStatus,
          status_v2: campaignStatus === 'active' ? 'active' : 'draft',
          start_date: resolvedStartDate,
          end_date: resolvedEndDate,
        });
        setCampaigns((prev) => prev.map((c) => (c.id === saved.id ? saved : c)));
      } else {
        const created = await createAdCampaign({
          sponsorName: sponsorName.trim(),
          title: title.trim(),
          targetUrl: targetUrl.trim() || undefined,
          bannerImageUrl: bannerImageUrl.trim() || undefined,
          placementSlot,
          packageTier,
          priceHuf,
          paymentStatus: campaignPaymentStatus,
          statusV2: campaignStatus === 'active' ? 'active' : 'draft',
          startDate: resolvedStartDate,
          endDate: resolvedEndDate || undefined,
        });
        setCampaigns((prev) => [created, ...prev]);
      }
      setCampaignsError(null);

      setModalFeedback({
        type: 'success',
        message: editingCampaign ? '✓ Kampány adatai frissítve!' : '✓ Kampány sikeresen létrehozva!',
      });
      setSavedSuccess(true);
      setTimeout(() => {
        setShowCampaignModal(false);
        setEditingCampaign(null);
        setModalFeedback(null);
        setSponsorName('');
        setTitle('');
        setTargetUrl('');
        setBannerImageUrl('');
        setSavedSuccess(false);
      }, 1000);
    } catch (err: unknown) {
      console.error('Hiba a kampány mentésekor:', err);
      setModalFeedback({ type: 'error', message: `⚠️ Hiba a mentés során: ${err instanceof Error ? err.message : 'Ismeretlen hiba'}` });
    }
  };

  // Handlers for Contract Creation
  const handleCreateContractSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ctrPartnerName.trim() || !ctrCampaignTitle.trim()) {
      setModalFeedback({ type: 'error', message: '⚠️ Kérjük, töltsd ki a partner nevét és a kampány címét!' });
      return;
    }

    try {
      setModalFeedback({ type: 'loading', message: 'Szerződés mentése...' });
      const contractNumber = ctrNumber.trim() || `ET-2026-${Math.floor(Math.random() * 900 + 100)}`;
      const startDate = ctrStartDate || new Date().toISOString().split('T')[0];
      const endDate = ctrEndDate || new Date().toISOString().split('T')[0];
      const tmpl = DEFAULT_CONTRACT_TEMPLATES[0];
      const content = interpolateTemplate(tmpl.body, {
        szerzodes_szam: contractNumber,
        partner_nev: ctrPartnerName.trim(),
        kampany_cim: ctrCampaignTitle.trim(),
        reklamhely: ctrPlacementSlot === 'top_banner' ? 'Főoldali Fejléc Banner' : ctrPlacementSlot,
        kezdes: startDate,
        vege: endDate,
        osszeg: ctrAmount,
      });

      const newContract: AdvertisementContract = {
        id: `contract-${Date.now()}`,
        contractNumber,
        campaignId: `camp-${Date.now()}`,
        partnerId: `partner-${Date.now()}`,
        partnerName: ctrPartnerName.trim(),
        campaignTitle: ctrCampaignTitle.trim(),
        placementSlot: ctrPlacementSlot,
        templateId: tmpl.id,
        status: ctrStatus,
        startDate,
        endDate,
        amount: ctrAmount,
        currency: 'HUF',
        content,
        versions: [
          {
            versionNumber: 1,
            createdAt: new Date().toISOString(),
            amount: ctrAmount,
            content,
            changeNote: 'Kezdeti szerződés létrejött',
          },
        ],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const updated = [newContract, ...contracts];
      setContracts(updated);
      await saveContracts(updated);
      await upsertContractInCloud(newContract);
      setModalFeedback({ type: 'success', message: '✓ Szerződés sikeresen elmentve!' });
      setSavedSuccess(true);
      setTimeout(() => {
        setShowContractModal(false);
        setCtrNumber('');
        setCtrPartnerName('');
        setCtrCampaignTitle('');
        setModalFeedback(null);
        setSavedSuccess(false);
      }, 1000);
    } catch (err: unknown) {
      setModalFeedback({ type: 'error', message: `⚠️ Hiba a mentéskor: ${err instanceof Error ? err.message : 'Sikertelen mentés'}` });
    }
  };

  // Handlers for Payment Creation
  const handleCreatePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payAdvertiserName.trim() || !payCampaignTitle.trim()) {
      setModalFeedback({ type: 'error', message: '⚠️ Kérjük, töltsd ki a hirdető nevét és a kampány címét!' });
      return;
    }

    try {
      setModalFeedback({ type: 'loading', message: 'Fizetési tétel mentése...' });
      const newPayment: AdPayment = {
        id: `pay-${Date.now()}`,
        paymentNumber: payNumber.trim() || `ET-INV-2026-${Math.floor(Math.random() * 900 + 100)}`,
        campaignId: `camp-${Date.now()}`,
        campaignTitle: payCampaignTitle.trim(),
        advertiserName: payAdvertiserName.trim(),
        amountHuf: payAmount,
        currency: 'HUF',
        dueDate: payDueDate ? new Date(payDueDate).toISOString() : new Date().toISOString(),
        paidDate: payStatus === 'paid' ? new Date().toISOString() : null,
        status: payStatus,
        paymentMethod: payMethod,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      const updated = [newPayment, ...payments];
      await savePayments(updated);
      setPayments(updated);
      setModalFeedback({ type: 'success', message: '✓ Fizetési tétel sikeresen rögzítve!' });
      setSavedSuccess(true);
      setTimeout(() => {
        setShowPaymentModal(false);
        setPayNumber('');
        setPayAdvertiserName('');
        setPayCampaignTitle('');
        setModalFeedback(null);
        setSavedSuccess(false);
      }, 1000);
    } catch (err: unknown) {
      setModalFeedback({ type: 'error', message: `⚠️ Hiba a mentéskor: ${err instanceof Error ? err.message : 'Sikertelen mentés'}` });
    }
  };

  // Handlers for Clear All Notifications
  const handleClearAllNotifications = () => {
    setConfirmClearNotifsOpen(true);
  };

  const confirmClearAllNotifications = async () => {
    try {
      await saveNotifications([]);
      setNotifications([]);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (err: unknown) {
      toast.error(`Hiba az értesítések törlésekor: ${err instanceof Error ? err.message : 'Sikertelen mentés'}`);
    }
  };

  // Handlers for Advertiser Creation / Edit
  const handleSaveAdvertiserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advName.trim()) {
      setModalFeedback({ type: 'error', message: '⚠️ Kérjük, add meg a cégnevet!' });
      return;
    }
    if (!advContactName.trim()) {
      setModalFeedback({ type: 'error', message: '⚠️ Kérjük, add meg a kapcsolattartó nevét!' });
      return;
    }
    if (!advContactEmail.trim()) {
      setModalFeedback({ type: 'error', message: '⚠️ Kérjük, add meg a kapcsolattartó e-mail címét!' });
      return;
    }

    try {
      setModalFeedback({ type: 'loading', message: 'Hirdető mentése...' });
      if (editingAdvertiser) {
        const saved = await updateAdvertiser(editingAdvertiser.id, {
          name: advName.trim(),
          logoUrl: advLogo.trim() || undefined,
          contactName: advContactName.trim(),
          contactEmail: advContactEmail.trim(),
          contactPhone: advContactPhone.trim() || undefined,
          websiteUrl: advWebsite.trim() || undefined,
          notes: advNotes.trim() || undefined,
        });
        setAdvertisers((prev) => prev.map((a) => (a.id === saved.id ? saved : a)));
      } else {
        const created = await createAdvertiser({
          name: advName.trim(),
          logoUrl: advLogo.trim() || undefined,
          contactName: advContactName.trim(),
          contactEmail: advContactEmail.trim(),
          contactPhone: advContactPhone.trim() || undefined,
          category: 'gyarto',
          websiteUrl: advWebsite.trim() || undefined,
          notes: advNotes.trim() || undefined,
          isActive: true,
        });
        setAdvertisers((prev) => [created, ...prev]);
      }
      setAdvertisersError(null);

      setModalFeedback({ type: 'success', message: editingAdvertiser ? '✓ Hirdető adatai frissítve!' : '✓ Új hirdető sikeresen elmentve!' });
      setSavedSuccess(true);
      setTimeout(() => {
        setShowAdvertiserModal(false);
        setEditingAdvertiser(null);
        resetAdvForm();
        setModalFeedback(null);
        setSavedSuccess(false);
      }, 1000);
    } catch (err: unknown) {
      setModalFeedback({ type: 'error', message: `⚠️ Hiba a mentéskor: ${err instanceof Error ? err.message : 'Sikertelen mentés'}` });
    }
  };

  function resetAdvForm() {
    setAdvName('');
    setAdvLogo('');
    setAdvContactName('');
    setAdvContactEmail('');
    setAdvContactPhone('');
    setAdvWebsite('');
    setAdvNotes('');
  }

  function openEditAdvertiser(adv: Advertiser) {
    setEditingAdvertiser(adv);
    setAdvName(adv.name);
    setAdvLogo(adv.logoUrl || '');
    setAdvContactName(adv.contactName || '');
    setAdvContactEmail(adv.contactEmail || '');
    setAdvContactPhone(adv.contactPhone || '');
    setAdvWebsite(adv.websiteUrl || '');
    setAdvNotes(adv.notes || '');
    setShowAdvertiserModal(true);
  }

  async function handleDeleteItemConfirmed() {
    if (!deleteConfirmId) return;
    const { id, type } = deleteConfirmId;

    try {
      if (type === 'advertiser') {
        await deleteAdvertiser(id);
        setAdvertisers((prev) => prev.filter((a) => a.id !== id));
      } else if (type === 'campaign') {
        await deleteAdCampaign(id);
        setCampaigns((prev) => prev.filter((c) => c.id !== id));
      } else if (type === 'placement') {
        const updated = placements.filter((p) => p.id !== id);
        await savePlacements(updated);
        setPlacements(updated);
      } else if (type === 'payment') {
        const updated = payments.filter((p) => p.id !== id);
        await savePayments(updated);
        setPayments(updated);
      } else if (type === 'contract') {
        await deleteContractInCloud(id);
        const updated = contracts.filter((c) => c.id !== id);
        await saveContracts(updated);
        setContracts(updated);
      } else if (type === 'notification') {
        const updated = notifications.filter((n) => n.id !== id);
        await saveNotifications(updated);
        setNotifications(updated);
      }

      setDeleteConfirmId(null);
      triggerSaveToast();
    } catch (err: unknown) {
      setDeleteConfirmId(null);
      toast.error(`Hiba a törlés során: ${err instanceof Error ? err.message : 'Sikertelen törlés'}`);
    }
  }

  function triggerSaveToast() {
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 3000);
  }

  async function handleTogglePlacementActive(targetKey: AdPlacement['placementKey']) {
    if (savingPlacementLockRef.current || savingPlacementKey !== null) return;
    savingPlacementLockRef.current = true;
    const prev = placements;
    const updated = placements.map((p) =>
      p.placementKey === targetKey
        ? { ...p, isActive: !p.isActive, updatedAt: new Date().toISOString() }
        : p
    );

    try {
      setSavingPlacementKey(targetKey);
      await savePlacements(updated);
      setPlacements(updated);
      triggerSaveToast();
    } catch (err: unknown) {
      setPlacements(prev);
      toast.error(
        `Hiba a reklámhely állapotának mentésekor: ${err instanceof Error ? err.message : 'Sikertelen mentés'}`
      );
    } finally {
      savingPlacementLockRef.current = false;
      setSavingPlacementKey(null);
    }
  }

  return (
    <div style={{ color: textColor }} className="space-y-6 pb-20">
      {savedSuccess && (
        <div className="p-4 bg-green-500/10 border border-green-500/30 text-green-400 rounded-2xl flex items-center gap-3 animate-fade-in text-sm font-bold shadow-lg">
          <CheckCircle2 size={20} />
          A reklámkezelési adatok sikeresen mentve és alkalmazva!
        </div>
      )}

      {/* OVERVIEW VIEW MODE: 9-Tile Ads Hub & Live KPI Bar */}
      {activeTab === 'overview' && (
        <div className="space-y-8 animate-fadeIn w-full min-w-0">
          {/* Admin Page Header Block */}
          <div className="admin-page-header space-y-3 border-b border-white/10 pb-6 w-full min-w-0">
            <div className="flex items-center gap-2 text-xs text-gray-400">
              <span className="font-semibold text-gray-400">Admin panel</span>
              <ChevronRight size={13} />
              <span className="text-gray-200 font-bold">Reklámkezelés</span>
            </div>

            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 w-full">
              <div className="space-y-1 min-w-0">
                <h1 style={{ color: textColor }} className="text-2xl md:text-3xl font-black tracking-tight">
                  Reklámkezelés
                </h1>
                <p className="text-xs md:text-sm text-gray-400 max-w-3xl leading-relaxed">
                  Kampányok, hirdetők, kreatívok, elhelyezések és teljesítmény kezelése egy helyen.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0 self-start md:self-auto">
                <button
                  onClick={() => setShowCampaignModal(true)}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-5 py-2.5 font-extrabold text-xs rounded-xl shadow-lg transition-all flex items-center gap-2 cursor-pointer hover:opacity-90"
                >
                  <Plus size={16} /> Új Kampány Indítása
                </button>
              </div>
            </div>
          </div>

          {/* KPI Summary Cards Grid (7 Real-time Calculated Metrics) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3.5">
            <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 rounded-2xl border space-y-1">
              <span className="text-[11px] font-bold text-gray-400 block truncate">Aktív kampányok</span>
              <span className="text-xl font-black text-emerald-400 block">{kpiStats.activeCampaigns}</span>
            </div>
            <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 rounded-2xl border space-y-1">
              <span className="text-[11px] font-bold text-gray-400 block truncate">Aktív hirdetők</span>
              <span className="text-xl font-black text-blue-400 block">{kpiStats.activeAdvertisers}</span>
            </div>
            <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 rounded-2xl border space-y-1">
              <span className="text-[11px] font-bold text-gray-400 block truncate">Futó kreatívok</span>
              <span className="text-xl font-black text-purple-400 block">{kpiStats.activeCreatives}</span>
            </div>
            <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 rounded-2xl border space-y-1">
              <span className="text-[11px] font-bold text-gray-400 block truncate">Lejáró kampányok</span>
              <span className="text-xl font-black text-amber-400 block">{kpiStats.expiringCampaigns}</span>
            </div>
            <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 rounded-2xl border space-y-1">
              <span className="text-[11px] font-bold text-gray-400 block truncate">Megjelenések</span>
              <span className="text-xl font-black block" style={{ color: textColor }}>{kpiStats.totalImpressions.toLocaleString('hu-HU')}</span>
            </div>
            <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 rounded-2xl border space-y-1">
              <span className="text-[11px] font-bold text-gray-400 block truncate">Kattintások</span>
              <span className="text-xl font-black block" style={{ color: textColor }}>{kpiStats.totalClicks.toLocaleString('hu-HU')}</span>
            </div>
            <div style={{ borderColor: cardBorder }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 rounded-2xl border space-y-1 col-span-2 sm:col-span-1">
              <span className="text-[11px] font-bold text-gray-400 block truncate">Átlagos CTR</span>
              <span className="text-xl font-black" style={{ color: cardHighlight }}>{kpiStats.averageCtr}%</span>
            </div>
          </div>

          {/* Search Bar */}
          <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter p-4 rounded-2xl border space-y-4 w-full min-w-0">
            <div className="relative w-full">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Keresés a reklámos modulok és kampányok között..."
                style={fieldStyle}
                className="et-admin-input w-full pl-11 pr-10 py-3 text-xs md:text-sm font-semibold"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X size={16} />
                </button>
              )}
            </div>
          </div>

          {/* 9-Tile Grid Mode */}
          <section className="admin-page-content w-full min-w-0">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
              {filteredModuleCards.map((card) => {
                const IconComp = card.icon;
                return (
                  <div
                    key={card.key}
                    onClick={() => setActiveTab(card.key)}
                    style={{ borderColor: cardBorder, color: textColor }}
                    className="et-admin-glass et-admin-kpi-card et-dashboard-enter group relative p-6 rounded-3xl border flex flex-col justify-between h-full space-y-5 cursor-pointer overflow-hidden"
                  >
                    <div className="space-y-3.5">
                      <div
                        style={{ backgroundColor: `${cardHighlight}20`, color: cardHighlight }}
                        className="w-12 h-12 rounded-2xl flex items-center justify-center border border-accent/20 group-hover:scale-110 transition-transform duration-200 shrink-0"
                      >
                        <IconComp size={24} />
                      </div>
                      <div>
                        <h2 style={{ color: textColor }} className="text-base font-extrabold leading-snug group-hover:text-accent transition-colors">
                          {card.title}
                        </h2>
                        <p className="text-xs text-gray-400 mt-1.5 line-clamp-2 leading-relaxed">
                          {card.description}
                        </p>
                      </div>
                    </div>
                    <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs font-bold text-gray-400 group-hover:text-white transition-colors">
                      <span>Megnyitás</span>
                      <ChevronRight size={16} style={{ color: cardHighlight }} className="group-hover:translate-x-1 transition-transform" />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Tartalék (Fallback) Hirdetési Beállítások Card */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-6 rounded-3xl border shadow-xl space-y-5 w-full min-w-0 mt-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div style={{ backgroundColor: `${cardHighlight}20`, color: cardHighlight }} className="p-2.5 rounded-2xl border border-amber-500/30">
                  <Sparkles size={20} />
                </div>
                <div>
                  <h2 style={{ color: textColor }} className="text-lg font-black tracking-tight">
                    Tartalék (Fallback) Hirdetés Beállítások
                  </h2>
                  <p className="text-xs text-gray-400">
                    Beállíthatod, hogy mi jelenjen meg a felületeken, ha nincsenek aktív hirdetők vagy kampányok.
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-3 cursor-pointer self-start sm:self-auto bg-white/5 px-4 py-2 rounded-2xl border border-white/10 hover:border-white/20 transition-all">
                <input
                  type="checkbox"
                  checked={fallbackSettings.enabled}
                  onChange={async (e) => {
                    const prev = fallbackSettings;
                    const updated = { ...fallbackSettings, enabled: e.target.checked };
                    setFallbackSettings(updated);
                    try {
                      await saveFallbackVideoSettings(updated);
                      triggerSaveToast();
                    } catch (err: unknown) {
                      setFallbackSettings(prev);
                      const msg = `⚠️ Hiba: ${err instanceof Error ? err.message : 'Sikertelen mentés'}`;
                      setFallbackSaveStatus({ type: 'error', message: msg });
                      toast.error(msg);
                    }
                  }}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
                <span className="text-xs font-extrabold text-white">
                  {fallbackSettings.enabled ? '🟢 Tartalék Banner Aktív' : '🔴 Banner Rejtve (Ha nincs aktív hirdető)'}
                </span>
              </label>
            </div>

            {fallbackSettings.enabled && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-gray-300">Szponzor / Jelvény Felirat</label>
                  <input
                    type="text"
                    value={fallbackSettings.sponsor_name || ''}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, sponsor_name: e.target.value })}
                    placeholder="pl. ÉpítőTudás • Hirdetési Hely"
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-gray-300">Főcím</label>
                  <input
                    type="text"
                    value={fallbackSettings.title || ''}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, title: e.target.value })}
                    placeholder="pl. Szakmai Ajánlatok és Kiemelt Megoldások"
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs font-extrabold text-gray-300">Alcím / Leírás</label>
                  <input
                    type="text"
                    value={fallbackSettings.description || ''}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, description: e.target.value })}
                    placeholder="pl. Jelenítsd meg termékeidet több ezer szakember előtt..."
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-gray-300">Gomb Felirata (CTA)</label>
                  <input
                    type="text"
                    value={fallbackSettings.cta_text || ''}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, cta_text: e.target.value })}
                    placeholder="pl. Partneri Program & Kapcsolat"
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-gray-300">Célhivatkozás URL (Target Link)</label>
                  <input
                    type="text"
                    value={fallbackSettings.target_url || ''}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, target_url: e.target.value })}
                    placeholder="https://..."
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-gray-300">Videó URL (WebM/MP4 - Opcionális)</label>
                  <input
                    type="text"
                    value={fallbackSettings.video_url || ''}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, video_url: e.target.value })}
                    placeholder="https://...video.webm"
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-extrabold text-gray-300">Poszter / Kép Háttér URL (Opcionális)</label>
                  <input
                    type="text"
                    value={fallbackSettings.poster_url || ''}
                    onChange={(e) => setFallbackSettings({ ...fallbackSettings, poster_url: e.target.value })}
                    placeholder="https://...image.jpg"
                    style={fieldStyle}
                    className="w-full border rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="md:col-span-2 pt-2 flex items-center justify-end gap-3">
                  {fallbackSaveStatus && (
                    <span className={`text-xs font-bold ${fallbackSaveStatus.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                      {fallbackSaveStatus.message}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await saveFallbackVideoSettings(fallbackSettings);
                        setFallbackSaveStatus({ type: 'success', message: '✓ Tartalék beállítások sikeresen mentve!' });
                        setTimeout(() => setFallbackSaveStatus(null), 3500);
                      } catch (err: unknown) {
                        setFallbackSaveStatus({ type: 'error', message: `⚠️ Hiba: ${err instanceof Error ? err.message : 'Sikertelen mentés'}` });
                      }
                    }}
                    style={{ backgroundColor: cardHighlight, color: '#000000' }}
                    className="px-5 py-2.5 font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer hover:opacity-90"
                  >
                    <Save size={15} /> Tartalék Beállítások Mentése
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Hírek Csempe Reklám Beállítások Card */}
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-6 rounded-3xl border shadow-xl space-y-5 w-full min-w-0 mt-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div className="flex items-center gap-3">
                <div style={{ backgroundColor: `${cardHighlight}20`, color: cardHighlight }} className="p-2.5 rounded-2xl border border-amber-500/30">
                  <Layers size={20} />
                </div>
                <div>
                  <h2 style={{ color: textColor }} className="text-lg font-black tracking-tight">
                    Hírek Csempe Reklám Beállítások
                  </h2>
                  <p className="text-xs text-gray-400">
                    A Hírek / Kategória oldalak cikkrácsában beszúrt szponzorált kártyák megjelenése és gyakorisága.
                  </p>
                </div>
              </div>

              <label className="inline-flex items-center gap-3 cursor-pointer self-start sm:self-auto bg-white/5 px-4 py-2 rounded-2xl border border-white/10 hover:border-white/20 transition-all">
                <input
                  type="checkbox"
                  checked={tileAdSettings.enabled}
                  onChange={async (e) => {
                    const prev = tileAdSettings;
                    const updated = { ...tileAdSettings, enabled: e.target.checked };
                    setTileAdSettings(updated);
                    try {
                      await saveTileAdSettings(updated);
                      setTileSaveStatus({ type: 'success', message: '✓ Frissítve!' });
                      setTimeout(() => setTileSaveStatus(null), 3000);
                    } catch (err: unknown) {
                      setTileAdSettings(prev);
                      const msg = `⚠️ Hiba: ${err instanceof Error ? err.message : 'Sikertelen mentés'}`;
                      setTileSaveStatus({ type: 'error', message: msg });
                      toast.error(msg);
                    }
                  }}
                  className="w-4 h-4 accent-amber-500 rounded cursor-pointer"
                />
                <span className="text-xs font-extrabold text-white">
                  {tileAdSettings.enabled ? '🟢 Csempe Reklámok Aktívak' : '🔴 Csempe Reklámok Kikapcsolva'}
                </span>
              </label>
            </div>

            {tileAdSettings.enabled && (
              <div className="space-y-4 text-left">
                <div className="space-y-2">
                  <label className="text-xs font-extrabold text-gray-300 flex items-center justify-between">
                    <span>Csempe reklám megjelenítési gyakorisága</span>
                    <span className="text-amber-400 font-black">Minden {tileAdSettings.frequency}. hír után</span>
                  </label>

                  <p className="text-[11px] text-gray-400">
                    Válaszd ki, hány hírkártya után jelenjen meg automatikusan 1 szponzorált reklámcsempe a hírek rácsában:
                  </p>

                  <div className="flex flex-wrap gap-2 pt-1">
                    {[2, 3, 4, 6, 8, 10, 12].map((freq) => (
                      <button
                        key={freq}
                        type="button"
                        onClick={async () => {
                          const prev = tileAdSettings;
                          const updated = { ...tileAdSettings, frequency: freq };
                          setTileAdSettings(updated);
                          try {
                            await saveTileAdSettings(updated);
                            setTileSaveStatus({ type: 'success', message: `✓ Beállítva: Minden ${freq}. hír után!` });
                            setTimeout(() => setTileSaveStatus(null), 3000);
                          } catch (err: unknown) {
                            setTileAdSettings(prev);
                            const msg = `⚠️ Hiba: ${err instanceof Error ? err.message : 'Sikertelen mentés'}`;
                            setTileSaveStatus({ type: 'error', message: msg });
                            toast.error(msg);
                          }
                        }}
                        className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition-all cursor-pointer ${
                          tileAdSettings.frequency === freq
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md scale-105'
                            : 'bg-white/5 text-gray-300 border-white/10 hover:bg-white/10'
                        }`}
                      >
                        Minden {freq}. hír után {freq === 6 ? '(Ajánlott)' : ''}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-white/10 text-xs text-gray-400">
                  <span>A beállítások azonnal szinkronizálódnak a cloud adatbázissal és megőrződnek az oldalon.</span>
                  <div className="flex items-center gap-3">
                    {tileSaveStatus && (
                      <span className={`text-xs font-bold ${tileSaveStatus.type === 'success' ? 'text-emerald-400' : 'text-red-400'}`}>
                        {tileSaveStatus.message}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await saveTileAdSettings(tileAdSettings);
                          setTileSaveStatus({ type: 'success', message: '✓ Csempe beállítások mentve!' });
                          setTimeout(() => setTileSaveStatus(null), 3500);
                        } catch (err: unknown) {
                          setTileSaveStatus({ type: 'error', message: `⚠️ Hiba: ${err instanceof Error ? err.message : 'Sikertelen mentés'}` });
                        }
                      }}
                      style={{ backgroundColor: cardHighlight, color: '#000000' }}
                      className="px-5 py-2.5 font-extrabold text-xs rounded-xl shadow-md transition-all flex items-center gap-2 cursor-pointer hover:opacity-90"
                    >
                      <Save size={15} /> Csempe Beállítások Mentése
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DETAIL VIEW MODE: Section Header & Module Switcher Dropdown */}
      {activeTab !== 'overview' && (
        <div className="space-y-6 animate-fadeIn min-w-0 w-full">
          {/* Section Header Bar */}
          <div style={{ borderColor: cardBorder }} className="et-admin-glass-hero sticky top-0 z-30 p-5 md:p-6 rounded-3xl border space-y-4 min-w-0 w-full">
            {/* LEVEL 1: Back button & Action buttons */}
            <div className="flex items-center justify-between gap-4 w-full">
              <button
                onClick={() => setActiveTab('overview')}
                style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                className="px-4 py-2 border rounded-2xl text-xs font-extrabold hover:border-accent transition-all flex items-center gap-2 cursor-pointer shrink-0 shadow-sm whitespace-nowrap"
              >
                <ArrowLeft size={16} /> Vissza a Reklámkezeléshez
              </button>
            </div>

            {/* LEVEL 2: Module Title */}
            <div className="space-y-1 w-full pt-1 pb-1">
              <div className="flex items-center gap-1.5 text-xs text-gray-400">
                <span>Admin panel</span>
                <ChevronRight size={12} className="text-gray-500 shrink-0" />
                <span>Reklámkezelés</span>
                <ChevronRight size={12} className="text-gray-500 shrink-0" />
                <span style={{ color: cardHighlight }} className="font-extrabold">
                  {currentCardDef?.title}
                </span>
              </div>
              <h1 style={{ color: textColor }} className="text-2xl md:text-3xl font-black tracking-tight leading-snug">
                {currentCardDef?.title}
              </h1>
              {currentCardDef?.description && (
                <p className="text-xs text-gray-400 max-w-3xl leading-relaxed">
                  {currentCardDef.description}
                </p>
              )}
            </div>

            {/* LEVEL 3: Styled Category Switcher Dropdown Select */}
            <div className="border-t border-white/10 pt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <label htmlFor="ads-module-select" className="text-xs font-extrabold text-gray-400 uppercase tracking-wider shrink-0 flex items-center gap-1.5">
                  <Megaphone size={14} style={{ color: cardHighlight }} /> Modul váltása:
                </label>
                <div className="relative flex-1 sm:w-80">
                  <select
                    id="ads-module-select"
                    value={activeTab}
                    onChange={(e) => setActiveTab(e.target.value as AdCategoryKey)}
                    style={{ backgroundColor: inputBg, borderColor: cardHighlight, color: textColor }}
                    className="w-full appearance-none px-4 py-2.5 pr-10 border-2 rounded-xl text-xs font-extrabold cursor-pointer focus:outline-none shadow-md transition-all hover:opacity-90"
                  >
                    {AD_MODULE_CARDS.map((c) => (
                      <option key={c.key} value={c.key} style={{ backgroundColor: cardBg, color: textColor }}>
                        {c.title}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                </div>
              </div>

              <span className="text-[11px] text-gray-400 font-semibold hidden md:inline-block">
                Modul 9/<strong>{AD_MODULE_CARDS.findIndex((c) => c.key === activeTab) + 1}</strong>: <span style={{ color: cardHighlight }} className="font-extrabold">{currentCardDef?.title}</span>
              </span>
            </div>
          </div>

          {/* TAB 1: KAMPÁNYOK */}
          {activeTab === 'campaigns' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <Megaphone size={20} style={{ color: cardHighlight }} /> Kampányok Listája &amp; Kezelése
                </h2>
                <button
                  onClick={openCreateCampaignModal}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-4 py-2 text-xs font-extrabold rounded-xl shadow hover:opacity-90 transition-all cursor-pointer flex items-center gap-2"
                >
                  <Plus size={14} /> Új Kampány
                </button>
              </div>

              {campaignsError && (
                <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl text-xs font-bold text-red-300 flex items-center gap-2">
                  <AlertTriangle size={16} className="shrink-0" />
                  <span>Hiba a kampányok betöltésekor: {campaignsError}</span>
                </div>
              )}

              {!campaignsError && campaigns.length === 0 ? (
                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-8 rounded-2xl border text-center text-xs text-gray-400">
                  Még nincs rögzített kampány az adatbázisban.
                </div>
              ) : (
                <div tabIndex={0} role="region" aria-label="Kampányok táblázata" className="et-admin-table-wrap admin-scroll">
                  <table className="et-admin-table">
                    <thead className="border-b border-white/10 text-gray-400 uppercase text-[10px]">
                      <tr>
                        <th className="p-3">Kampány &amp; Hirdető</th>
                        <th className="p-3">Elhelyezés</th>
                        <th className="p-3">Státusz</th>
                        <th className="p-3">Költségkeret</th>
                        <th className="p-3">Statisztika</th>
                        <th className="p-3 text-right">Műveletek</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {campaigns.map((camp) => (
                        <tr key={camp.id} className="hover:bg-white/5 transition-colors">
                          <td className="p-3">
                            <span className="font-bold text-white block text-sm">{camp.title}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTab('advertisers');
                                setSearchQuery(camp.sponsor_name);
                              }}
                              className="text-amber-400 hover:text-amber-300 font-bold hover:underline inline-flex items-center gap-1.5 cursor-pointer text-xs transition-colors mt-0.5"
                              title="Hirdető megtekintése a Hirdetők fülön"
                            >
                              <Building2 size={13} className="shrink-0" />
                              <span>{camp.sponsor_name}</span>
                            </button>
                          </td>
                          <td className="p-3">
                            <span className="px-2 py-1 rounded bg-white/10 font-mono text-[11px] text-gray-300">
                              {camp.placement_slot}
                            </span>
                          </td>
                          <td className="p-3">
                            <span className="px-2.5 py-1 rounded-full font-extrabold text-[10px] uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                              {camp.status || 'active'}
                            </span>
                          </td>
                          <td className="p-3 font-mono font-bold text-white">
                            {(camp.price_huf || 99000).toLocaleString('hu-HU')} HUF
                          </td>
                          <td className="p-3 font-mono text-gray-300">
                            {camp.impressions_count || 0} megj. / {camp.clicks_count || 0} katt.
                          </td>
                          <td className="p-3 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => openEditCampaignModal(camp)}
                              className="p-1.5 text-amber-400 hover:bg-amber-500/10 rounded-lg transition-colors cursor-pointer"
                              title="Kampány szerkesztése"
                              aria-label={`${camp.title} szerkesztése`}
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteConfirmId({ id: camp.id, type: 'campaign' })}
                              className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                              title="Kampány törlése"
                              aria-label={`${camp.title} törlése`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: HIRDETŐK / PARTNEREK */}
          {activeTab === 'advertisers' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <Building2 size={20} style={{ color: cardHighlight }} /> Hirdető Partnerek Cégjegyzéke
                </h2>
                <div className="flex items-center gap-2.5">
                  {onNavigate && (
                    <button
                      type="button"
                      onClick={() => { if (onNavigateView) { onNavigateView('partners'); } else if (onNavigate) { onNavigate('admin'); } }}
                      className="px-3.5 py-2 text-xs font-extrabold rounded-xl border border-amber-500/30 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
                      title="Partner & Iskola Szervezetek Kezelője"
                    >
                      <Building2 size={14} />
                      <span>Partnerek Kezelője ↗</span>
                    </button>
                  )}
                  <button
                    onClick={() => { setEditingAdvertiser(null); resetAdvForm(); setShowAdvertiserModal(true); }}
                    style={{ backgroundColor: cardHighlight, color: '#000000' }}
                    className="px-4 py-2 text-xs font-extrabold rounded-xl shadow hover:opacity-90 transition-all cursor-pointer flex items-center gap-2"
                  >
                    <Plus size={14} /> Új Hirdető Hozzáadása
                  </button>
                </div>
              </div>

              {advertisersError && (
                <div className="p-4 bg-red-500/10 border border-red-500/30 rounded-2xl text-xs font-bold text-red-300 flex items-center gap-2">
                  <AlertTriangle size={16} className="shrink-0" />
                  <span>Hiba a hirdetők betöltésekor: {advertisersError}</span>
                </div>
              )}

              {!advertisersError && advertisers.length === 0 ? (
                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-8 rounded-2xl border text-center text-xs text-gray-400">
                  Még nincs rögzített hirdető az adatbázisban.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {advertisers.map((adv) => (
                  <div key={adv.id} style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 rounded-2xl border space-y-4 shadow">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-xl bg-white/10 p-1 flex items-center justify-center shrink-0 overflow-hidden">
                        <img src={adv.logoUrl || '/logo.png'} alt={adv.name} className="max-h-10 max-w-full object-contain" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <h3 className="font-bold text-white text-sm truncate">{adv.name}</h3>
                        <span className="text-[11px] text-gray-400 capitalize">{adv.category}</span>
                      </div>
                    </div>
                    <div className="space-y-1.5 text-xs text-gray-300 pt-2 border-t border-white/10">
                      <p className="flex items-center gap-1.5"><UserCheck size={13} className="text-accent shrink-0" /> {adv.contactName} ({adv.contactRole || 'Kapcsolattartó'})</p>
                      <p className="flex items-center gap-1.5"><Mail size={13} className="text-accent shrink-0" /> {adv.contactEmail}</p>
                      {adv.contactPhone && <p className="flex items-center gap-1.5"><Phone size={13} className="text-accent shrink-0" /> {adv.contactPhone}</p>}
                      {(() => {
                        const safeWebsiteUrl = sanitizeExternalUrl(adv.websiteUrl, { allowAutoHttps: true });
                        return safeWebsiteUrl ? (
                          <p className="flex items-center gap-1.5 truncate pt-0.5">
                            <ExternalLink size={13} className="text-amber-400 shrink-0" />
                            <a
                              href={safeWebsiteUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-amber-400 font-semibold hover:underline truncate"
                            >
                              {adv.websiteUrl}
                            </a>
                          </p>
                        ) : null;
                      })()}
                    </div>
                    <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs gap-2">
                      {onNavigate ? (
                        <button
                          type="button"
                          onClick={() => { if (onNavigateView) { onNavigateView('partners'); } else if (onNavigate) { onNavigate('admin'); } }}
                          className="text-amber-400 font-bold hover:underline cursor-pointer flex items-center gap-1"
                          title="Megtekintés a Partner Szervezetek Kezelőjében"
                        >
                          <Building2 size={13} /> Partner Adatlap ↗
                        </button>
                      ) : (
                        <span className="text-gray-400 font-medium text-[11px]">{adv.category || 'Partner'}</span>
                      )}
                      <div className="flex items-center gap-3">
                        <button onClick={() => openEditAdvertiser(adv)} className="text-accent font-bold hover:underline cursor-pointer">
                          Szerkesztés
                        </button>
                        <button onClick={() => setDeleteConfirmId({ id: adv.id, type: 'advertiser' })} className="text-red-400 font-bold hover:underline cursor-pointer">
                          Törlés
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: KREATÍVOK & BANNER SZERKESZTŐ */}
          {activeTab === 'creatives' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <BannerCreativeEditor />
            </div>
          )}

          {/* TAB 4: ELHELYEZÉSEK */}
          {activeTab === 'placements' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <h2 style={{ color: textColor }} className="text-lg font-bold border-b border-white/10 pb-4 flex items-center gap-2">
                <Layers size={20} style={{ color: cardHighlight }} /> Hirdetési Felületek &amp; Pozíciók
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {placements.map((place) => {
                  const isSavingThis = savingPlacementKey === place.placementKey;
                  const isAnySaving = savingPlacementKey !== null;
                  return (
                    <div key={place.id} style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 rounded-2xl border space-y-3 shadow">
                      <div className="flex items-center justify-between gap-3">
                        <span className="px-2.5 py-1 rounded font-mono text-[10px] font-bold uppercase bg-accent/20 text-accent">
                          {place.placementKey}
                        </span>
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`text-xs font-bold ${
                              place.isActive ? 'text-emerald-400' : 'text-red-400'
                            }`}
                          >
                            {isSavingThis ? 'Mentés...' : place.isActive ? 'Aktív' : 'Kikapcsolva'}
                          </span>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={place.isActive}
                            aria-label={`${place.name} reklámhely ${place.isActive ? 'kikapcsolása' : 'bekapcsolása'}`}
                            disabled={isAnySaving}
                            onClick={() => handleTogglePlacementActive(place.placementKey)}
                            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus:outline-none focus:ring-2 focus:ring-amber-400 ${
                              place.isActive
                                ? 'bg-emerald-500 border-emerald-400'
                                : 'bg-slate-700 border-slate-600'
                            } ${isAnySaving ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'}`}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                place.isActive ? 'translate-x-6' : 'translate-x-1'
                              }`}
                            />
                          </button>
                        </div>
                      </div>
                      <h3 className="font-bold text-white text-base">{place.name}</h3>
                      <p className="text-xs text-gray-400">{place.description}</p>
                      <div className="text-xs space-y-1 pt-2 border-t border-white/10 text-gray-300">
                        <p>💻 Asztali méret: <strong className="text-white font-mono">{place.desktopDimensions}</strong></p>
                        <p>📱 Mobil méret: <strong className="text-white font-mono">{place.mobileDimensions}</strong></p>
                        <p>📁 Formátumok: <span className="text-amber-400 font-mono">{place.allowedFormats.join(', ')}</span></p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 5: REKLÁMCSOMAGOK */}
          {activeTab === 'packages' && (
            <AdminAdPackagesManager />
          )}

          {/* TAB 6: SZERZŐDÉSEK */}
          {activeTab === 'contracts' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <FileText size={20} style={{ color: cardHighlight }} /> Szerződések &amp; Megállapodások
                </h2>
                <button
                  onClick={() => setShowContractModal(true)}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-4 py-2 text-xs font-extrabold rounded-xl shadow hover:opacity-90 transition-all cursor-pointer flex items-center gap-2"
                >
                  <Plus size={14} /> Új Szerződés Hozzáadása
                </button>
              </div>
              <div tabIndex={0} role="region" aria-label="Szerződések táblázata" className="et-admin-table-wrap admin-scroll">
                <table className="et-admin-table">
                  <thead className="border-b border-white/10 text-gray-400 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Szerződés Szám</th>
                      <th className="p-3">Partner &amp; Kampány</th>
                      <th className="p-3">Státusz</th>
                      <th className="p-3">Díjösszeg</th>
                      <th className="p-3">Érvényesség</th>
                      <th className="p-3 text-right">Műveletek</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {contracts.map((c) => (
                      <tr key={c.id} className="hover:bg-white/5 transition-colors">
                        <td className="p-3 font-mono font-bold text-amber-400">{c.contractNumber}</td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (onNavigate) {
                                if (onNavigateView) { onNavigateView('partners'); } else if (onNavigate) { onNavigate('admin'); };
                              } else {
                                setActiveTab('advertisers');
                                setSearchQuery(c.partnerName);
                              }
                            }}
                            className="font-bold text-amber-400 hover:text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer text-xs text-left"
                            title="Hirdető partner adatlapjának megtekintése"
                          >
                            <Building2 size={13} className="shrink-0" />
                            <span>{c.partnerName}</span>
                          </button>
                          <span className="text-gray-400 block mt-0.5">{c.campaignTitle}</span>
                        </td>
                        <td className="p-3">
                          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-blue-500/20 text-blue-400 border border-blue-500/30">
                            {c.status}
                          </span>
                          {c.acceptanceLog && (
                            <div className="text-[10px] text-emerald-400 mt-1">
                              Elfogadva: {c.acceptanceLog.acceptedBy} ({c.acceptanceLog.ipAddress})
                            </div>
                          )}
                        </td>
                        <td className="p-3 font-mono font-bold text-white">{c.amount.toLocaleString('hu-HU')} HUF</td>
                        <td className="p-3 text-gray-300">{c.startDate} - {c.endDate}</td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => setDeleteConfirmId({ id: c.id, type: 'contract' })}
                            className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                            title="Szerződés törlése"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7: FIZETÉSEK */}
          {activeTab === 'payments' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <DollarSign size={20} style={{ color: cardHighlight }} /> Fizetések &amp; Számlázás
                </h2>
                <button
                  onClick={() => setShowPaymentModal(true)}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-4 py-2 text-xs font-extrabold rounded-xl shadow hover:opacity-90 transition-all cursor-pointer flex items-center gap-2"
                >
                  <Plus size={14} /> Új Fizetési Tétel / Számla
                </button>
              </div>
              <div tabIndex={0} role="region" aria-label="Fizetések táblázata" className="et-admin-table-wrap admin-scroll">
                <table className="et-admin-table">
                  <thead className="border-b border-white/10 text-gray-400 uppercase text-[10px]">
                    <tr>
                      <th className="p-3">Számlaszám</th>
                      <th className="p-3">Partner &amp; Kampány</th>
                      <th className="p-3">Összeg</th>
                      <th className="p-3">Határidő</th>
                      <th className="p-3">Státusz</th>
                      <th className="p-3 text-right">Műveletek</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-white/5 transition-colors">
                        <td className="p-3 font-mono font-bold text-accent">{p.paymentNumber}</td>
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (onNavigate) {
                                if (onNavigateView) { onNavigateView('partners'); } else if (onNavigate) { onNavigate('admin'); };
                              } else {
                                setActiveTab('advertisers');
                                setSearchQuery(p.advertiserName);
                              }
                            }}
                            className="font-bold text-amber-400 hover:text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer text-xs text-left"
                            title="Hirdető partner adatlapjának megtekintése"
                          >
                            <Building2 size={13} className="shrink-0" />
                            <span>{p.advertiserName}</span>
                          </button>
                          <span className="text-gray-400 block mt-0.5">{p.campaignTitle}</span>
                        </td>
                        <td className="p-3 font-mono font-bold text-emerald-400">{p.amountHuf.toLocaleString('hu-HU')} HUF</td>
                        <td className="p-3 text-gray-300">{new Date(p.dueDate).toLocaleDateString('hu-HU')}</td>
                        <td className="p-3">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase border ${
                            p.status === 'paid' ? 'bg-green-500/20 text-green-400 border-green-500/30' : 'bg-red-500/20 text-red-400 border-red-500/30'
                          }`}>
                            {p.status}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => setDeleteConfirmId({ id: p.id, type: 'payment' })}
                            className="p-1.5 text-red-400 hover:bg-red-500/10 rounded-lg transition-colors cursor-pointer"
                            title="Fizetési tétel törlése"
                          >
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 8: RIPORTOK & TELJESÍTMÉNY */}
          {activeTab === 'reports' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <BarChart3 size={20} style={{ color: cardHighlight }} /> Teljesítmény Riportok &amp; Export
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const escapeCsv = (val: string | number | undefined | null) =>
                        `"${String(val ?? '').replace(/"/g, '""')}"`;
                      const headers = ['Kampany', 'Hirdeto', 'Hely', 'Csomag', 'Statusz', 'Megjelenes', 'Kattintas', 'CTR (%)', 'Ar (HUF)'];
                      const rows = campaigns.map((c) => {
                        const imp = c.impressions_count || 0;
                        const clk = c.clicks_count || 0;
                        const ctr = imp > 0 ? ((clk / imp) * 100).toFixed(2) : '0.00';
                        return [
                          escapeCsv(c.title),
                          escapeCsv(c.sponsor_name),
                          escapeCsv(c.placement_slot),
                          escapeCsv(c.package_tier),
                          escapeCsv(c.status_v2),
                          imp,
                          clk,
                          ctr,
                          c.price_huf || 0,
                        ].join(';');
                      });
                      const summaryRow = [
                        escapeCsv('OSSZESEN'),
                        '',
                        '',
                        '',
                        '',
                        kpiStats.totalImpressions,
                        kpiStats.totalClicks,
                        kpiStats.averageCtr,
                        '',
                      ].join(';');
                      const csvContent = '\uFEFF' + [headers.join(';'), ...rows, summaryRow].join('\n');
                      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `hirdetesi-riport-${new Date().toISOString().slice(0, 10)}.csv`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                      URL.revokeObjectURL(url);
                      toast.success('Riport CSV exportálása sikeres!');
                    }}
                    style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                    className="px-3.5 py-2 border font-bold text-xs rounded-xl hover:opacity-90 transition-all flex items-center gap-2 cursor-pointer shadow-sm"
                  >
                    <Download size={14} /> CSV Export
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 rounded-2xl border space-y-2">
                  <span className="text-xs font-bold text-gray-400">Összes megjelenés</span>
                  <span className="text-3xl font-black text-white block">{kpiStats.totalImpressions.toLocaleString('hu-HU')}</span>
                </div>
                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 rounded-2xl border space-y-2">
                  <span className="text-xs font-bold text-gray-400">Összes kattintás</span>
                  <span className="text-3xl font-black text-emerald-400 block">{kpiStats.totalClicks.toLocaleString('hu-HU')}</span>
                </div>
                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-5 rounded-2xl border space-y-2">
                  <span className="text-xs font-bold text-gray-400">Átlagos CTR</span>
                  <span className="text-3xl font-black text-amber-400 block">{kpiStats.averageCtr}%</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 9: ÉRTESÍTÉSEK */}
          {activeTab === 'notifications' && (
            <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 md:p-8 space-y-6 shadow-xl">
              <div className="flex items-center justify-between border-b border-white/10 pb-4">
                <h2 style={{ color: textColor }} className="text-lg font-bold flex items-center gap-2">
                  <BellRing size={20} style={{ color: cardHighlight }} /> Rendszer Értesítések &amp; Figyelmeztetések
                </h2>
                {notifications.length > 0 && (
                  <button
                    onClick={handleClearAllNotifications}
                    className="px-3.5 py-1.5 text-xs font-bold text-red-400 bg-red-500/10 border border-red-500/30 rounded-xl hover:bg-red-500/20 transition-all cursor-pointer flex items-center gap-1.5"
                  >
                    <Trash2 size={14} /> Összes Törlése
                  </button>
                )}
              </div>
              {notifications.length === 0 ? (
                <div className="p-8 text-center text-gray-400 text-xs font-semibold">
                  Nincsenek aktív értesítések.
                </div>
              ) : (
                <div className="space-y-3">
                  {notifications.map((notif) => (
                    <div key={notif.id} style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-4 rounded-2xl border flex items-center justify-between gap-4 shadow">
                      <div className="space-y-1">
                        <h4 className="font-bold text-white text-sm flex items-center gap-2">
                          <AlertTriangle size={16} className="text-amber-400" /> {notif.title}
                        </h4>
                        <p className="text-xs text-gray-400">{notif.message}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          onClick={() => setActiveTab(notif.targetModule as AdCategoryKey)}
                          style={{ backgroundColor: cardHighlight, color: '#000000' }}
                          className="px-4 py-2 font-extrabold text-xs rounded-xl shadow cursor-pointer hover:opacity-90 shrink-0"
                        >
                          Megnyitás
                        </button>
                        <button
                          onClick={() => setDeleteConfirmId({ id: notif.id, type: 'notification' })}
                          className="p-2 text-red-400 hover:bg-red-500/10 rounded-xl transition-colors cursor-pointer"
                          title="Értesítés törlése"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Campaign Create / Edit Modal */}
      {showCampaignModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-black text-white">
              {editingCampaign ? 'Kampány Szerkesztése' : 'Új Kampány Indítása'}
            </h3>
            <form onSubmit={handleSaveCampaignSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-400 block mb-1">Hirdető Kiválasztása</label>
                <select
                  value={sponsorName}
                  onChange={(e) => setSponsorName(e.target.value)}
                  style={fieldStyle}
                  className="w-full border rounded-xl p-2.5"
                  required
                >
                  <option value="">-- Válassz aktív hirdetőt --</option>
                  {activeAdvertisers.map((adv) => (
                    <option key={adv.id} value={adv.name}>
                      {adv.name}
                    </option>
                  ))}
                  {editingCampaign &&
                    sponsorName &&
                    !activeAdvertisers.some((a) => a.name === sponsorName) && (
                      <option value={sponsorName}>{sponsorName} (meglévő hirdető)</option>
                    )}
                </select>
                {activeAdvertisers.length === 0 && !editingCampaign && (
                  <p className="text-[11px] text-amber-400 mt-1">
                    Nincs aktív hirdető az adatbázisban. Előbb hozz létre vagy aktiválj egyet a Hirdetők fülön.
                  </p>
                )}
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Kampány Címe</label>
                <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="pl. Akkus Szerszámgép Akció 2026" required />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Elhelyezés</label>
                <select value={placementSlot} onChange={(e) => setPlacementSlot(e.target.value as typeof placementSlot)} style={fieldStyle} className="w-full border rounded-xl p-2.5">
                  <option value="top_banner">Főoldali Fejléc (Top Banner)</option>
                  <option value="sidebar">Oldalsáv Banner</option>
                  <option value="in_feed">Eszközök &amp; In-feed Banner</option>
                  <option value="footer_banner">Lábléc Banner (Footer Banner)</option>
                  <option value="tile_ad">Kategóriaoldali Csempe (Tile Ad)</option>
                  <option value="tool_partner">Szerszámoldali kiemelt szakmai partner</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Kampánykép URL (opcionális)</label>
                <input type="url" value={bannerImageUrl} onChange={(e) => setBannerImageUrl(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="https://..." />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Cél URL (opcionális)</label>
                <input type="url" value={targetUrl} onChange={(e) => setTargetUrl(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="https://..." />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Reklámcsomag</label>
                <select value={packageTier} onChange={(e) => setPackageTier(e.target.value as PackageTier)} style={fieldStyle} className="w-full border rounded-xl p-2.5">
                  <option value="bronze">Bronze Csomag</option>
                  <option value="silver">Silver Csomag</option>
                  <option value="gold">Gold Csomag</option>
                  <option value="custom">Egyedi Csomag</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-gray-400 block mb-1">Keretösszeg (HUF)</label>
                  <input type="number" value={priceHuf} onChange={(e) => setPriceHuf(Number(e.target.value))} style={fieldStyle} className="w-full border rounded-xl p-2.5" />
                </div>
                <div>
                  <label className="font-bold text-gray-400 block mb-1">Fizetési státusz</label>
                  <select value={campaignPaymentStatus} onChange={(e) => setCampaignPaymentStatus(e.target.value as PaymentStatus)} style={fieldStyle} className="w-full border rounded-xl p-2.5">
                    <option value="paid">Fizetve</option>
                    <option value="partially_paid">Részben fizetve</option>
                    <option value="unpaid">Fizetésre vár</option>
                    <option value="overdue">Lejárt</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-gray-400 block mb-1">Státusz</label>
                  <select value={campaignStatus} onChange={(e) => setCampaignStatus(e.target.value as 'active' | 'paused')} style={fieldStyle} className="w-full border rounded-xl p-2.5">
                    <option value="active">Aktív</option>
                    <option value="paused">Szüneteltetve</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-gray-400 block mb-1">Kezdő dátum</label>
                  <input type="date" value={campaignStartDate} onChange={(e) => setCampaignStartDate(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" />
                </div>
                <div>
                  <label className="font-bold text-gray-400 block mb-1">Záró dátum</label>
                  <input type="date" value={campaignEndDate} onChange={(e) => setCampaignEndDate(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" />
                </div>
              </div>
              
              {modalFeedback && (
                <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                  modalFeedback.type === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : modalFeedback.type === 'error'
                    ? 'bg-red-500/20 text-red-300 border-red-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}>
                  {modalFeedback.type === 'loading' && <RotateCcw size={14} className="animate-spin" />}
                  <span>{modalFeedback.message}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
                <button type="button" onClick={() => { setShowCampaignModal(false); setEditingCampaign(null); setModalFeedback(null); }} className="px-4 py-2 bg-white/10 text-white font-bold rounded-xl">Mégse</button>
                <button type="submit" style={{ backgroundColor: cardHighlight, color: '#000' }} className="px-5 py-2 font-extrabold rounded-xl hover:opacity-90 transition-all cursor-pointer">
                  {editingCampaign ? 'Mentés' : 'Létrehozás'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Contract Create Modal */}
      {showContractModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <h3 className="text-lg font-black text-white">Új Szerződés Hozzáadása</h3>
            <form onSubmit={handleCreateContractSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-400 block mb-1">Szerződésszám</label>
                <input type="text" value={ctrNumber} onChange={(e) => setCtrNumber(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="ET-2026-00060" />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Partner Neve</label>
                <input type="text" value={ctrPartnerName} onChange={(e) => setCtrPartnerName(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="Bosch Professional Magyarország" required />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Kampány Címe</label>
                <input type="text" value={ctrCampaignTitle} onChange={(e) => setCtrCampaignTitle(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="Bosch Akkus Gépek 2026" required />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Elhelyezés</label>
                <select value={ctrPlacementSlot} onChange={(e) => setCtrPlacementSlot(e.target.value as typeof ctrPlacementSlot)} style={fieldStyle} className="w-full border rounded-xl p-2.5">
                  <option value="top_banner">Főoldali Fejléc (Top Banner)</option>
                  <option value="sidebar">Oldalsáv Banner</option>
                  <option value="in_feed">Eszközök &amp; In-feed Banner</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Díjösszeg (HUF)</label>
                <input type="number" value={ctrAmount} onChange={(e) => setCtrAmount(Number(e.target.value))} style={fieldStyle} className="w-full border rounded-xl p-2.5" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-gray-400 block mb-1">Kezdő dátum</label>
                  <input type="date" value={ctrStartDate} onChange={(e) => setCtrStartDate(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" />
                </div>
                <div>
                  <label className="font-bold text-gray-400 block mb-1">Záró dátum</label>
                  <input type="date" value={ctrEndDate} onChange={(e) => setCtrEndDate(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" />
                </div>
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Státusz</label>
                <select value={ctrStatus} onChange={(e) => setCtrStatus(e.target.value as typeof ctrStatus)} style={fieldStyle} className="w-full border rounded-xl p-2.5">
                  <option value="accepted">Elfogadott (Aktív)</option>
                  <option value="pending_acceptance">Elfogadásra vár</option>
                  <option value="draft">Piszkozat</option>
                </select>
              </div>

              {modalFeedback && (
                <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                  modalFeedback.type === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : modalFeedback.type === 'error'
                    ? 'bg-red-500/20 text-red-300 border-red-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}>
                  {modalFeedback.type === 'loading' && <RotateCcw size={14} className="animate-spin" />}
                  <span>{modalFeedback.message}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
                <button type="button" onClick={() => { setShowContractModal(false); setModalFeedback(null); }} className="px-4 py-2 bg-white/10 text-white font-bold rounded-xl">Mégse</button>
                <button type="submit" style={{ backgroundColor: cardHighlight, color: '#000' }} className="px-5 py-2 font-extrabold rounded-xl hover:opacity-90 transition-all cursor-pointer">Mentés</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Payment Create Modal */}
      {showPaymentModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <h3 className="text-lg font-black text-white">Új Fizetési Tétel / Számla</h3>
            <form onSubmit={handleCreatePaymentSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-400 block mb-1">Számlaszám</label>
                <input type="text" value={payNumber} onChange={(e) => setPayNumber(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="ET-INV-2026-004" />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Hirdető / Partner Neve</label>
                <input type="text" value={payAdvertiserName} onChange={(e) => setPayAdvertiserName(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="Milwaukee Tool Magyarország" required />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Kampány Címe</label>
                <input type="text" value={payCampaignTitle} onChange={(e) => setPayCampaignTitle(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="Fúrókalapács Akció" required />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Összeg (HUF)</label>
                <input type="number" value={payAmount} onChange={(e) => setPayAmount(Number(e.target.value))} style={fieldStyle} className="w-full border rounded-xl p-2.5" />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Fizetési Határidő</label>
                <input type="date" value={payDueDate} onChange={(e) => setPayDueDate(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Fizetési Mód</label>
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5">
                  <option value="Banki átutalás">Banki átutalás</option>
                  <option value="Bankkártya">Bankkártya</option>
                  <option value="Készpénz / Egyéb">Készpénz / Egyéb</option>
                </select>
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Státusz</label>
                <select value={payStatus} onChange={(e) => setPayStatus(e.target.value as typeof payStatus)} style={fieldStyle} className="w-full border rounded-xl p-2.5">
                  <option value="unpaid">Kifizetetlen (Unpaid)</option>
                  <option value="paid">Kifizetve (Paid)</option>
                  <option value="overdue">Késedelmes (Overdue)</option>
                </select>
              </div>

              {modalFeedback && (
                <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                  modalFeedback.type === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : modalFeedback.type === 'error'
                    ? 'bg-red-500/20 text-red-300 border-red-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}>
                  {modalFeedback.type === 'loading' && <RotateCcw size={14} className="animate-spin" />}
                  <span>{modalFeedback.message}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
                <button type="button" onClick={() => { setShowPaymentModal(false); setModalFeedback(null); }} className="px-4 py-2 bg-white/10 text-white font-bold rounded-xl">Mégse</button>
                <button type="submit" style={{ backgroundColor: cardHighlight, color: '#000' }} className="px-5 py-2 font-extrabold rounded-xl hover:opacity-90 transition-all cursor-pointer">Mentés</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Advertiser Modal */}
      {showAdvertiserModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-3xl p-6 max-w-md w-full space-y-4 shadow-2xl">
            <h3 className="text-lg font-black text-white">{editingAdvertiser ? 'Hirdető Szerkesztése' : 'Új Hirdető Hozzáadása'}</h3>
            <form onSubmit={handleSaveAdvertiserSubmit} className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-gray-400 block mb-1">Cégnév</label>
                <input type="text" value={advName} onChange={(e) => setAdvName(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="Bosch Kft." required />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">Kapcsolattartó Neve</label>
                <input type="text" value={advContactName} onChange={(e) => setAdvContactName(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="Kovács Andrea" required />
              </div>
              <div>
                <label className="font-bold text-gray-400 block mb-1">E-mail címe</label>
                <input type="email" value={advContactEmail} onChange={(e) => setAdvContactEmail(e.target.value)} style={fieldStyle} className="w-full border rounded-xl p-2.5" placeholder="andrea@bosch.hu" required />
              </div>

              {modalFeedback && (
                <div className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                  modalFeedback.type === 'success'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : modalFeedback.type === 'error'
                    ? 'bg-red-500/20 text-red-300 border-red-500/40'
                    : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                }`}>
                  {modalFeedback.type === 'loading' && <RotateCcw size={14} className="animate-spin" />}
                  <span>{modalFeedback.message}</span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-3 border-t border-white/10">
                <button type="button" onClick={() => { setShowAdvertiserModal(false); setEditingAdvertiser(null); setModalFeedback(null); }} className="px-4 py-2 bg-white/10 text-white font-bold rounded-xl">Mégse</button>
                <button type="submit" style={{ backgroundColor: cardHighlight, color: '#000' }} className="px-5 py-2 font-extrabold rounded-xl hover:opacity-90 transition-all cursor-pointer">Mentés</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <ConfirmDialog
        open={!!deleteConfirmId}
        title="Elem törlése"
        message="Biztosan törölni szeretnéd a kijelölt elemet? Ez a művelet nem vonható vissza."
        confirmLabel="Igen, törlés"
        destructive
        onCancel={() => setDeleteConfirmId(null)}
        onConfirm={handleDeleteItemConfirmed}
      />
      <ConfirmDialog
        open={confirmClearNotifsOpen}
        title="Értesítések törlése"
        message="Biztosan törölni szeretnéd az összes értesítést?"
        confirmLabel="Törlés"
        destructive
        onConfirm={() => {
          confirmClearAllNotifications();
          setConfirmClearNotifsOpen(false);
        }}
        onCancel={() => setConfirmClearNotifsOpen(false)}
      />
    </div>
  );
}
