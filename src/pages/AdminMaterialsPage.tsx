import { useState, useEffect } from 'react';
import {
  Layers,
  Search,
  Edit2,
  Trash2,
  Eye,
  CheckCircle2,
  Clock,
  FileText,
  X,
  Building2,
  Award,
  AlertTriangle,
  Plus,
  Wrench,
  Check,
  Ban,
} from 'lucide-react';
import {
  getMaterialsLocal,
  saveMaterialsLocal,
  getMaterialCategoriesLocal,
  fetchMaterialsFromCloud,
  setMaterialStatusAsAdmin,
  deletePartnerMaterialImages,
  getR2CleanupFailures,
  saveR2CleanupFailures,
  R2DeletePartialError,
  type R2CleanupFailureRecord,
  type MaterialItem,
  type MaterialCategory,
  type MaterialSpec,
  type MaterialDocument,
} from '../services/materialsService';
import { listPartners } from '../services/partnerService';
import type { Partner } from '../lib/supabase';
import { useSiteSettings, adjustColorBrightness, getContrastTextColor } from '../services/siteSettingsService';
import { useToast } from '../components/ToastProvider';
import ConfirmDialog from '../components/ConfirmDialog';
import RichTextEditor from '../components/RichTextEditor';
import FormattedText from '../components/FormattedText';

interface AdminMaterialsPageProps {
  initialSearchQuery?: string;
}

const DEMO_FALLBACK_IMAGE_ID = 'photo-1589939705384-5185137a7f0f';

const DOC_TYPE_LABELS: Record<MaterialDocument['doc_type'], string> = {
  muszaki_adatlap: 'Műszaki adatlap',
  teljesitmenynyilatkozat: 'Teljesítménynyilatkozat',
  biztonsagi_adatlap: 'Biztonsági adatlap',
  utmutato: 'Alkalmazástechnikai útmutató',
  katalogus: 'Termékkatalógus',
  tanusitvany: 'Tanúsítvány / ÉME',
  egyeb: 'Egyéb dokumentum',
};

function getValidTechnicalSpecs(
  specs: MaterialItem['technical_specs'] | null | undefined
): MaterialSpec[] {
  if (!Array.isArray(specs)) return [];
  return specs.filter((spec): spec is MaterialSpec => {
    if (!spec || typeof spec !== 'object') return false;
    const hasLabel = typeof spec.label === 'string' && spec.label.trim().length > 0;
    const hasValue =
      (typeof spec.value === 'string' || typeof spec.value === 'number') &&
      String(spec.value).trim().length > 0;
    return hasLabel && hasValue;
  });
}

function getMaterialQualityWarnings(item: MaterialItem): {
  warnings: string[];
  optionalMissing: string[];
  validSpecs: MaterialSpec[];
} {
  const warnings: string[] = [];
  const optionalMissing: string[] = [];
  const validSpecs = getValidTechnicalSpecs(item.technical_specs);

  const img = typeof item.main_image_url === 'string' ? item.main_image_url.trim() : '';
  if (!img) {
    warnings.push('Hiányzó termékkép');
  } else if (img.includes(DEMO_FALLBACK_IMAGE_ID)) {
    warnings.push('Alapértelmezett demo Unsplash kép');
  }

  if (validSpecs.length === 0) {
    warnings.push('Hiányzó érvényes műszaki paraméter');
  }

  if (typeof item.full_description !== 'string' || !item.full_description.trim()) {
    warnings.push('Hiányzó részletes leírás');
  }

  if (typeof item.application_area !== 'string' || !item.application_area.trim()) {
    warnings.push('Hiányzó alkalmazási terület');
  }

  if (!Array.isArray(item.documents) || item.documents.length === 0) {
    warnings.push('Hiányzó dokumentum');
  }

  if (typeof item.subcategory_name !== 'string' || !item.subcategory_name.trim()) {
    optionalMissing.push('Alkategória');
  }
  if (typeof item.sku !== 'string' || !item.sku.trim()) {
    optionalMissing.push('SKU');
  }
  if (typeof item.barcode !== 'string' || !item.barcode.trim()) {
    optionalMissing.push('Vonalkód');
  }

  return { warnings, optionalMissing, validSpecs };
}

export default function AdminMaterialsPage({ initialSearchQuery = '' }: AdminMaterialsPageProps) {
  const toast = useToast();
  const [deleteMaterialId, setDeleteMaterialId] = useState<string | null>(null);
  const siteSettings = useSiteSettings();
  const cardBg = siteSettings.adminCardBgColor || '#111111';
  const cardHighlight = siteSettings.adminCardHighlightColor || siteSettings.adminAccentColor || '#FFC400';
  const cardBorder = adjustColorBrightness(cardBg, 12);
  const inputBg = adjustColorBrightness(cardBg, -4);
  const textColor = getContrastTextColor(cardBg);
  const inputTextColor = getContrastTextColor(inputBg);

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  const [items, setItems] = useState<MaterialItem[]>(() => getMaterialsLocal());
  const [categories, setCategories] = useState<MaterialCategory[]>(() => getMaterialCategoriesLocal());
  const [partners, setPartners] = useState<Partner[]>([]);

  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [partnerFilter, setPartnerFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Modal States
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MaterialItem | null>(null);
  const [activeTab, setActiveTab] = useState<'basic' | 'content' | 'specs' | 'media' | 'seo'>('basic');
  const [previewItem, setPreviewItem] = useState<MaterialItem | null>(null);
  const [publishConfirmItem, setPublishConfirmItem] = useState<MaterialItem | null>(null);
  const [unpublishConfirmItem, setUnpublishConfirmItem] = useState<MaterialItem | null>(null);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [r2CleanupFailures, setR2CleanupFailures] = useState<R2CleanupFailureRecord[]>([]);
  const [retryingR2Id, setRetryingR2Id] = useState<string | null>(null);

  // Form State
  const [formData, setFormData] = useState<Partial<MaterialItem>>({
    name: '',
    slug: '',
    category_id: '',
    category_name: '',
    subcategory_name: '',
    brand: '',
    partner_id: '',
    partner_name: '',
    sku: '',
    barcode: '',
    short_description: '',
    full_description: '',
    application_area: '',
    technical_specs: [],
    main_image_url: '',
    gallery_image_urls: [],
    documents: [],
    related_material_ids: [],
    status: 'published',
    rejection_note: '',
    featured: false,
    sort_order: 1,
    views: 0,
    seo_title: '',
    seo_description: '',
    keywords: [],
  });

  // Spec Input State
  const [specLabelInput, setSpecLabelInput] = useState('');
  const [specValueInput, setSpecValueInput] = useState('');
  const [specUnitInput, setSpecUnitInput] = useState('');

  // Document Input State
  const [docTitleInput, setDocTitleInput] = useState('');
  const [docUrlInput, setDocUrlInput] = useState('');
  const [docTypeInput, setDocTypeInput] = useState<MaterialDocument['doc_type']>('muszaki_adatlap');

  // Keyword Input
  const [keywordInput, setKeywordInput] = useState('');

  useEffect(() => {
    let cancelled = false;
    function reload() {
      setItems(getMaterialsLocal());
      setCategories(getMaterialCategoriesLocal());
    }
    reload();

    void fetchMaterialsFromCloud({ isAdmin: true })
      .then(({ items: cloudItems, categories: cloudCats }) => {
        if (cancelled) return;
        if (cloudItems) setItems(cloudItems);
        if (cloudCats) setCategories(cloudCats);
      })
      .catch((err) => console.warn('Hiba a felhő anyagok betöltésekor:', err));

    void listPartners()
      .then((p) => {
        if (!cancelled) setPartners(p);
      })
      .catch((err) => console.warn('Hiba a partnerek betöltésekor:', err));

    void getR2CleanupFailures()
      .then((failures) => {
        if (!cancelled) setR2CleanupFailures(failures);
      })
      .catch((err) => console.warn('Hiba az R2 törlési hibalista betöltésekor:', err));

    window.addEventListener('materials-updated', reload);
    return () => {
      cancelled = true;
      window.removeEventListener('materials-updated', reload);
    };
  }, []);

  const handleOpenCreateModal = () => {
    const defaultPartner = partners[0];
    const defaultCat = categories[0];

    setEditingItem(null);
    setFormData({
      name: '',
      slug: '',
      category_id: defaultCat?.id || '',
      category_name: defaultCat?.name || '',
      subcategory_name: '',
      brand: 'Leier',
      partner_id: defaultPartner?.id || 'p-1',
      partner_name: defaultPartner?.name || 'Leier Hungária Kft.',
      sku: '',
      barcode: '',
      short_description: '',
      full_description: '',
      application_area: '',
      technical_specs: [
        { label: 'Méret', value: '250 x 300 x 249', unit: 'mm' },
        { label: 'Nyomószilárdság', value: '11', unit: 'N/mm²' },
      ],
      main_image_url: 'https://images.unsplash.com/photo-1589939705384-5185137a7f0f?q=80&w=800&auto=format&fit=crop',
      gallery_image_urls: [],
      documents: [],
      related_material_ids: [],
      status: 'published',
      rejection_note: '',
      featured: false,
      sort_order: items.length + 1,
      views: 0,
      seo_title: '',
      seo_description: '',
      keywords: ['építőanyag'],
    });
    setActiveTab('basic');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (item: MaterialItem) => {
    setEditingItem(item);
    setFormData({ ...item });
    setActiveTab('basic');
    setIsModalOpen(true);
  };

  const handleDeleteItem = (id: string) => {
    setDeleteMaterialId(id);
  };

  const executePublish = async (item: MaterialItem) => {
    if (publishingId) return;
    setPublishingId(item.id);
    try {
      const savedList = await setMaterialStatusAsAdmin(item.id, 'published', null);
      setItems(savedList);
      setPublishConfirmItem(null);
      toast.success(`"${item.name}" közzétéve.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a publikálás során.');
    } finally {
      setPublishingId(null);
    }
  };

  const handleApprovePublish = async (item: MaterialItem) => {
    const { warnings } = getMaterialQualityWarnings(item);
    if (warnings.length > 0) {
      setPublishConfirmItem(item);
      return;
    }
    await executePublish(item);
  };

  const executeUnpublish = async (item: MaterialItem) => {
    if (publishingId) return;
    setPublishingId(item.id);
    try {
      const savedList = await setMaterialStatusAsAdmin(item.id, 'draft', null);
      setItems(savedList);
      setUnpublishConfirmItem(null);
      toast.success(`"${item.name}" elrejtve a nyilvános felületről.`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a termék elrejtése során.');
    } finally {
      setPublishingId(null);
    }
  };

  const persistR2Failure = async (record: R2CleanupFailureRecord) => {
    try {
      const saved = await saveR2CleanupFailures((curr) => [
        ...curr.filter((f) => f.itemId !== record.itemId),
        record,
      ]);
      setR2CleanupFailures(saved);
    } catch {
      setR2CleanupFailures((prev) => [...prev.filter((f) => f.itemId !== record.itemId), record]);
    }
  };

  const removePersistedR2Failure = async (itemId: string) => {
    try {
      const saved = await saveR2CleanupFailures((curr) => curr.filter((f) => f.itemId !== itemId));
      setR2CleanupFailures(saved);
    } catch {
      setR2CleanupFailures((prev) => prev.filter((f) => f.itemId !== itemId));
    }
  };

  const handleRetryR2Cleanup = async (failure: R2CleanupFailureRecord) => {
    if (retryingR2Id) return;
    setRetryingR2Id(failure.itemId);
    try {
      const res = await deletePartnerMaterialImages(
        failure.partnerId,
        failure.imageUrls,
        undefined,
        failure.itemId
      );
      if (res.skipped > 0 || res.remainingUrls.length > 0) {
        const remaining = res.remainingUrls.length > 0 ? res.remainingUrls : failure.imageUrls;
        const msg = `${res.skipped} R2 objektum kihagyva (nem igazolható termék-hozzárendelés, pl. régi draft/ vagy hivatkozott kép).`;
        await persistR2Failure({
          ...failure,
          imageUrls: remaining,
          error: msg,
          updatedAt: new Date().toISOString(),
        });
        toast.error(msg);
      } else {
        await removePersistedR2Failure(failure.itemId);
        toast.success(`"${failure.itemName}" R2 képei sikeresen törölve.`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Az R2 képtörlés újrapróbálása sikertelen.';
      const remaining =
        err instanceof R2DeletePartialError && err.result.remainingUrls.length > 0
          ? err.result.remainingUrls
          : failure.imageUrls;
      await persistR2Failure({
        ...failure,
        imageUrls: remaining,
        error: msg,
        updatedAt: new Date().toISOString(),
      });
      toast.error(msg);
    } finally {
      setRetryingR2Id(null);
    }
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name || !formData.short_description?.trim()) {
      toast.error('Kérjük, adja meg az anyag nevét és a rövid leírást!');
      return;
    }
    if ((formData.short_description || '').length > 1000) {
      toast.error('A rövid leírás Markdown tartalma legfeljebb 1000 karakter lehet!');
      return;
    }

    const selectedCat = categories.find((c) => c.id === formData.category_id);
    const selectedPart = partners.find((p) => p.id === formData.partner_id);

    const generatedSlug =
      formData.slug ||
      formData.name
        .toLowerCase()
        .replace(/[^a-z0-9áéíóöőúüű]/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '');

    const now = new Date().toISOString();
    let updatedList: MaterialItem[];

    if (editingItem) {
      updatedList = items.map((i) =>
        i.id === editingItem.id
          ? ({
              ...i,
              ...formData,
              barcode: formData.barcode?.trim() || null,
              category_name: selectedCat?.name || formData.category_name || '',
              partner_name: selectedPart?.name || formData.partner_name || '',
              slug: generatedSlug,
              updated_at: now,
            } as MaterialItem)
          : i
      );
    } else {
      const newItem: MaterialItem = {
        id: `mat-custom-${Date.now()}`,
        name: formData.name || '',
        slug: generatedSlug,
        category_id: formData.category_id || categories[0]?.id || 'mat-cat-1',
        category_name: selectedCat?.name || 'Általános Anyagok',
        subcategory_name: formData.subcategory_name || null,
        brand: formData.brand || 'Általános Gyártó',
        partner_id: formData.partner_id || partners[0]?.id || 'p-1',
        partner_name: selectedPart?.name || 'Leier Hungária Kft.',
        sku: formData.sku || null,
        barcode: formData.barcode?.trim() || null,
        short_description: formData.short_description || '',
        full_description: formData.full_description || '',
        application_area: formData.application_area || null,
        technical_specs: formData.technical_specs || [],
        main_image_url:
          formData.main_image_url ||
          'https://images.unsplash.com/photo-1589939705384-5185137a7f0f?q=80&w=800&auto=format&fit=crop',
        gallery_image_urls: formData.gallery_image_urls || [],
        documents: formData.documents || [],
        related_material_ids: formData.related_material_ids || [],
        status: formData.status || 'published',
        rejection_note: formData.rejection_note || null,
        featured: formData.featured || false,
        sort_order: formData.sort_order || 1,
        views: 0,
        seo_title: formData.seo_title || null,
        seo_description: formData.seo_description || null,
        keywords: formData.keywords || [],
        created_at: now,
        updated_at: now,
      };
      updatedList = [newItem, ...items];
    }

    try {
      const savedList = await saveMaterialsLocal(updatedList);
      setItems(savedList);
      setIsModalOpen(false);
      toast.success('Termékadatok elmentve.');
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a mentés során.');
    }
  };

  const handleAddSpec = () => {
    if (!specLabelInput.trim() || !specValueInput.trim()) return;
    const newSpec: MaterialSpec = {
      label: specLabelInput.trim(),
      value: specValueInput.trim(),
      unit: specUnitInput.trim() || undefined,
    };
    setFormData({
      ...formData,
      technical_specs: [...(formData.technical_specs || []), newSpec],
    });
    setSpecLabelInput('');
    setSpecValueInput('');
    setSpecUnitInput('');
  };

  const handleRemoveSpec = (idx: number) => {
    setFormData({
      ...formData,
      technical_specs: formData.technical_specs?.filter((_, i) => i !== idx),
    });
  };

  const handleAddDocument = () => {
    if (!docTitleInput.trim() || !docUrlInput.trim()) return;
    const newDoc: MaterialDocument = {
      id: `doc-${Date.now()}`,
      title: docTitleInput.trim(),
      file_url: docUrlInput.trim(),
      doc_type: docTypeInput,
      file_size: docUrlInput.endsWith('.pdf') ? '1.5 MB' : 'DOC',
    };
    setFormData({
      ...formData,
      documents: [...(formData.documents || []), newDoc],
    });
    setDocTitleInput('');
    setDocUrlInput('');
  };

  const handleRemoveDocument = (docId: string) => {
    setFormData({
      ...formData,
      documents: formData.documents?.filter((d) => d.id !== docId),
    });
  };

  // Filtered list
  const filteredItems = items.filter((item) => {
    const matchStatus = statusFilter === 'all' || item.status === statusFilter;
    const matchPartner = partnerFilter === 'all' || item.partner_id === partnerFilter;
    const matchCategory = categoryFilter === 'all' || item.category_id === categoryFilter;

    const q = searchQuery.toLowerCase().trim();
    const matchQuery =
      !q ||
      item.name.toLowerCase().includes(q) ||
      item.brand.toLowerCase().includes(q) ||
      item.partner_name.toLowerCase().includes(q) ||
      (item.sku && item.sku.toLowerCase().includes(q));

    return matchStatus && matchPartner && matchCategory && matchQuery;
  });

  return (
    <div style={{ color: textColor }} className="space-y-6">
      {/* Top Banner */}
      <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 rounded-3xl border shadow-xl">
        <div>
          <h1 style={{ color: textColor }} className="text-2xl font-black">
            Partneri termékek kezelése
          </h1>
          <p className="text-xs text-gray-400 mt-1">
            Publikált és partneri termékek utólagos felügyelete, moderációja, kategóriák és műszaki adatok adminisztrációja.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleOpenCreateModal}
            style={{ backgroundColor: cardHighlight, color: '#000000' }}
            className="px-5 py-2.5 font-extrabold text-xs rounded-xl shadow-lg hover:opacity-90 flex items-center gap-1.5 transition-all cursor-pointer"
          >
            <Plus size={15} /> Új Építőanyag Felvitele
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="p-4 rounded-2xl border shadow-lg flex flex-col md:flex-row items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 w-full">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            placeholder="Keresés anyagnév, márka, partner vagy cikkszám alapján..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={fieldStyle}
            className="w-full border rounded-xl pl-9 pr-4 py-2 text-xs font-medium focus:outline-none focus:border-accent"
          />
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {/* Status Tabs */}
          <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="flex items-center p-1 rounded-xl text-xs font-bold border">
            <button
              onClick={() => setStatusFilter('all')}
              style={{
                backgroundColor: statusFilter === 'all' ? cardHighlight : 'transparent',
                color: statusFilter === 'all' ? '#000000' : textColor,
              }}
              className="px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              Összes
            </button>
            <button
              onClick={() => setStatusFilter('published')}
              className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                statusFilter === 'published' ? 'bg-emerald-500/30 text-emerald-300 font-extrabold' : 'text-emerald-400'
              }`}
            >
              Publikált
            </button>
            <button
              onClick={() => setStatusFilter('draft')}
              className={`px-2.5 py-1.5 rounded-lg transition-colors cursor-pointer ${
                statusFilter === 'draft' ? 'bg-gray-500/30 text-gray-200 font-extrabold' : 'text-gray-400'
              }`}
            >
              Rejtett / Piszkozat
            </button>
          </div>

          {/* Partner Select */}
          {partners.length > 0 && (
            <select
              value={partnerFilter}
              onChange={(e) => setPartnerFilter(e.target.value)}
              style={fieldStyle}
              className="border text-xs font-bold px-3 py-2 rounded-xl focus:outline-none cursor-pointer"
            >
              <option value="all">Összes partner</option>
              {partners.map((p) => (
                <option key={p.id} value={p.id} style={{ backgroundColor: cardBg, color: textColor }}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          {/* Category Select */}
          {categories.length > 0 && (
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              style={fieldStyle}
              className="border text-xs font-bold px-3 py-2 rounded-xl focus:outline-none cursor-pointer"
            >
              <option value="all">Összes kategória</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id} style={{ backgroundColor: cardBg, color: textColor }}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* R2 Partial Cleanup Warning & Retry */}
      {r2CleanupFailures.length > 0 && (
        <div className="p-4 rounded-2xl border border-amber-500/40 bg-amber-500/10 space-y-2">
          <div className="flex items-center gap-2 text-amber-300 font-extrabold text-xs">
            <AlertTriangle size={16} /> Részleges törlési hiba: a termék törölve lett az adatbázisból, de az R2 képek törlése sikertelen volt (árva objektumok maradhattak):
          </div>
          <div className="space-y-1.5">
            {r2CleanupFailures.map((failure) => (
              <div key={failure.itemId} className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-200 bg-black/20 px-3 py-2 rounded-xl">
                <div>
                  <span className="font-bold">{failure.itemName}</span>
                  <span className="text-amber-300 ml-2">({failure.error})</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleRetryR2Cleanup(failure)}
                    disabled={retryingR2Id === failure.itemId}
                    className="px-3 py-1 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-black font-bold rounded-lg cursor-pointer"
                  >
                    {retryingR2Id === failure.itemId ? 'Újrapróbálás...' : 'Képtörlés újrapróbálása'}
                  </button>
                  <button
                    onClick={() => void removePersistedR2Failure(failure.itemId)}
                    className="px-2 py-1 text-gray-400 hover:text-white cursor-pointer"
                    title="Figyelmeztetés bezárása"
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Content Table */}
      <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="rounded-3xl border shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 text-gray-400 font-bold uppercase tracking-wider">
                <th className="py-3.5 px-4">Anyag Neve &amp; Márka</th>
                <th className="py-3.5 px-4">Kategória</th>
                <th className="py-3.5 px-4">Partner (Forgalmazó)</th>
                <th className="py-3.5 px-4">Dokumentumok</th>
                <th className="py-3.5 px-4">Státusz</th>
                <th className="py-3.5 px-4 text-right">Műveletek</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredItems.map((item) => (
                <tr key={item.id} className="hover:bg-white/5 transition-colors">
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3 max-w-sm">
                      <img
                        src={item.main_image_url}
                        alt={item.name}
                        className="w-10 h-10 rounded-xl object-cover border border-white/10 shrink-0"
                      />
                      <div className="space-y-0.5 truncate">
                        <span style={{ color: textColor }} className="font-bold block truncate">{item.name}</span>
                        <div className="flex items-center gap-2 text-[11px] text-gray-400">
                          <span className="font-extrabold text-amber-400 flex items-center gap-0.5">
                            <Award size={11} /> {item.brand}
                          </span>
                          {item.sku && <span className="font-mono text-gray-400">SKU: {item.sku}</span>}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-3.5 px-4">
                    <span style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }} className="px-2.5 py-1 border font-bold rounded-md text-[11px] inline-block shadow-sm">
                      {item.category_name}
                    </span>
                  </td>
                  <td className="py-3.5 px-4">
                    <span style={{ color: textColor }} className="inline-flex items-center gap-1 font-bold text-[11px]">
                      <Building2 size={12} style={{ color: cardHighlight }} /> {item.partner_name}
                    </span>
                  </td>
                  <td className="py-3.5 px-4">
                    {item.documents && item.documents.length > 0 ? (
                      <span className="inline-flex items-center gap-1 font-bold text-primary text-[11px]">
                        <FileText size={13} /> {item.documents.length} db PDF
                      </span>
                    ) : (
                      <span className="text-gray-400 text-[11px]">Nincs</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4">
                    <div className="space-y-1">
                      <div>
                        {item.status === 'published' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-bold text-[11px]">
                            <CheckCircle2 size={13} /> Publikált
                          </span>
                        ) : item.status === 'pending_approval' ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-bold text-[11px] bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            <Clock size={13} /> Jóváhagyásra vár
                          </span>
                        ) : item.status === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 text-red-700 font-bold text-[11px]">
                            <Ban size={13} /> Elutasítva
                          </span>
                        ) : (
                          <span className="text-gray-400 text-[11px]">Piszkozat</span>
                        )}
                      </div>
                      {(() => {
                        const { warnings, optionalMissing } = getMaterialQualityWarnings(item);
                        return (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {warnings.length > 0 ? (
                              <span
                                title={warnings.join(', ')}
                                className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30"
                              >
                                <AlertTriangle size={10} /> {warnings.length} hiányosság
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                <Check size={10} /> Teljes
                              </span>
                            )}
                            {optionalMissing.length > 0 && (
                              <span
                                title={`Opcionális, de ajánlott mezők hiányoznak: ${optionalMissing.join(', ')}`}
                                className="text-[10px] text-gray-400"
                              >
                                Opc.: -{optionalMissing.length}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      {/* Approve / Publish Button */}
                      {item.status !== 'published' && (
                        <button
                          onClick={() => handleApprovePublish(item)}
                          disabled={publishingId === item.id}
                          className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                          title="Publikálás a nyilvános felületre"
                        >
                          <Check size={12} /> Publikálás
                        </button>
                      )}

                      {/* Unpublish / Hide Button (Post-moderation) */}
                      {item.status === 'published' && (
                        <button
                          onClick={() => setUnpublishConfirmItem(item)}
                          disabled={publishingId === item.id}
                          className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-50 text-amber-300 border border-amber-500/40 text-[11px] font-bold rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                          title="Termék elrejtése a nyilvános felületről"
                        >
                          <Ban size={12} /> Elrejtés
                        </button>
                      )}

                      <button
                        onClick={() => setPreviewItem(item)}
                        className="p-1.5 text-gray-500 hover:text-primary hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                        title="Előnézet"
                      >
                        <Eye size={15} />
                      </button>
                      <button
                        onClick={() => handleOpenEditModal(item)}
                        className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                        title="Szerkesztés"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1.5 text-gray-500 hover:text-red-600 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                        title="Törlés"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── CREATE / EDIT MODAL ── */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }} className="rounded-3xl border max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl relative flex flex-col">
            {/* Header */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-6 rounded-t-3xl sticky top-0 z-10 flex items-center justify-between border-b">
              <h2 style={{ color: textColor }} className="text-lg font-black flex items-center gap-2">
                <Layers size={18} style={{ color: cardHighlight }} />
                {editingItem ? 'Építőanyag Szerkesztése' : 'Új Építőanyag Felvitele'}
              </h2>
              <button
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 text-gray-400 hover:text-white rounded-full transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            {/* Subnav Tabs */}
            <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="flex border-b px-6 pt-3 gap-2 overflow-x-auto">
              {[
                { id: 'basic', label: 'Alapadatok' },
                { id: 'content', label: 'Leírás & Alkalmazás' },
                { id: 'specs', label: 'Műszaki Adatok' },
                { id: 'media', label: 'Képek & PDF-ek' },
                { id: 'seo', label: 'SEO' },
              ].map((t) => (
                <button
                  key={t.id}
                  onClick={() => setActiveTab(t.id as typeof activeTab)}
                  style={{
                    backgroundColor: activeTab === t.id ? cardBg : 'transparent',
                    color: activeTab === t.id ? cardHighlight : textColor,
                    borderColor: activeTab === t.id ? cardHighlight : 'transparent',
                  }}
                  className="px-4 py-2 text-xs font-bold border-b-2 transition-colors cursor-pointer shrink-0 rounded-t-lg"
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Form */}
            <form onSubmit={handleSaveForm} className="p-6 space-y-5 text-xs">
              {/* TAB 1: BASIC INFO */}
              {activeTab === 'basic' && (
                <div className="space-y-4">
                  <div>
                    <label className="font-bold text-gray-300 block mb-1">Anyag Neve *</label>
                    <input
                      type="text"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      placeholder="pl. LeierPLAN 30 Csiszolt Kerámia Falazóelem"
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-bold"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold text-gray-300 block mb-1">Gyártó / Márka *</label>
                      <input
                        type="text"
                        value={formData.brand}
                        onChange={(e) => setFormData({ ...formData, brand: e.target.value })}
                        placeholder="pl. Leier, Austrotherm, Cemex"
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                        required
                      />
                    </div>

                    <div>
                      <label className="font-bold text-gray-300 block mb-1">Forgalmazó Partner</label>
                      <select
                        value={formData.partner_id}
                        onChange={(e) => {
                          const p = partners.find((part) => part.id === e.target.value);
                          setFormData({ ...formData, partner_id: e.target.value, partner_name: p?.name || '' });
                        }}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        {partners.map((p) => (
                          <option key={p.id} value={p.id} style={{ backgroundColor: cardBg, color: textColor }}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold text-gray-300 block mb-1">Kategória *</label>
                      <select
                        value={formData.category_id}
                        onChange={(e) => {
                          const cat = categories.find((c) => c.id === e.target.value);
                          setFormData({ ...formData, category_id: e.target.value, category_name: cat?.name || '' });
                        }}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id} style={{ backgroundColor: cardBg, color: textColor }}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="font-bold text-gray-300 block mb-1">Alkategória</label>
                      <input
                        type="text"
                        value={formData.subcategory_name || ''}
                        onChange={(e) => setFormData({ ...formData, subcategory_name: e.target.value })}
                        placeholder="pl. Kerámia Falazóelemek"
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold text-gray-300 block mb-1">Cikkszám / SKU</label>
                      <input
                        type="text"
                        value={formData.sku || ''}
                        onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                        placeholder="LEIER-PL30-001"
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-mono"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-gray-300 block mb-1">Vonalkód (EAN / GTIN)</label>
                      <input
                        type="text"
                        value={formData.barcode || ''}
                        onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                        placeholder="pl. 5998123456789"
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="font-bold text-gray-300 block mb-1">Státusz</label>
                      <select
                        value={formData.status}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value as typeof formData.status })}
                        style={fieldStyle}
                        className="w-full border rounded-xl px-3 py-2 text-xs font-medium cursor-pointer"
                      >
                        <option value="published" style={{ backgroundColor: cardBg, color: textColor }}>Publikált</option>
                        <option value="pending_approval" style={{ backgroundColor: cardBg, color: textColor }}>Jóváhagyásra vár</option>
                        <option value="draft" style={{ backgroundColor: cardBg, color: textColor }}>Piszkozat</option>
                        <option value="rejected" style={{ backgroundColor: cardBg, color: textColor }}>Elutasított</option>
                        <option value="archived" style={{ backgroundColor: cardBg, color: textColor }}>Archivált</option>
                      </select>
                    </div>

                    <div className="flex items-center pt-5">
                      <label className="flex items-center gap-2 font-bold text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.featured || false}
                          onChange={(e) => setFormData({ ...formData, featured: e.target.checked })}
                          className="rounded text-accent focus:ring-accent"
                        />
                        Kiemelt anyag a főoldalon
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: CONTENT & APPLICATION */}
              {activeTab === 'content' && (
                <div className="space-y-4">
                  <div>
                    <label className="font-bold text-gray-300 block mb-1">Rövid Leírás *</label>
                    <RichTextEditor
                      value={formData.short_description || ''}
                      onChange={(md) => setFormData((prev) => ({ ...prev, short_description: md }))}
                      placeholder="Néhány mondatos összefoglaló a kártyás megjelenítéshez..."
                      minHeightClass="min-h-[84px]"
                      maxLength={1000}
                      backgroundColor={inputBg}
                      borderColor={cardBorder}
                      textColor={inputTextColor}
                      ariaLabel="Rövid Leírás"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-gray-300 block mb-1">Részletes Termékleírás</label>
                    <RichTextEditor
                      value={formData.full_description || ''}
                      onChange={(md) => setFormData((prev) => ({ ...prev, full_description: md }))}
                      placeholder="A termék teljes bemutatása, előnyei, kivitelezési tanácsok..."
                      minHeightClass="min-h-[180px]"
                      backgroundColor={inputBg}
                      borderColor={cardBorder}
                      textColor={inputTextColor}
                      ariaLabel="Részletes Termékleírás"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-gray-300 block mb-1">Alkalmazási Terület</label>
                    <textarea
                      rows={2}
                      value={formData.application_area || ''}
                      onChange={(e) => setFormData({ ...formData, application_area: e.target.value })}
                      placeholder="pl. Külső teherhordó falak és pillérek építésére..."
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                    />
                  </div>
                </div>
              )}

              {/* TAB 3: TECHNICAL SPECS */}
              {activeTab === 'specs' && (
                <div className="space-y-4">
                  <h4 className="font-extrabold text-white flex items-center gap-1.5">
                    <Wrench size={15} style={{ color: cardHighlight }} /> Műszaki Paraméterek Megadása
                  </h4>

                  {formData.technical_specs && formData.technical_specs.length > 0 && (
                    <div className="space-y-2">
                      {formData.technical_specs.map((spec, idx) => (
                        <div key={idx} style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="border rounded-xl p-3 flex items-center justify-between shadow-xs">
                          <div>
                            <span className="font-bold text-gray-300">{spec.label}:</span>{' '}
                            <span className="font-extrabold text-white">{spec.value} {spec.unit || ''}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveSpec(idx)}
                            className="text-red-400 hover:text-red-300 p-1 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3.5 rounded-2xl border space-y-2">
                    <span className="font-bold text-gray-300 block text-[11px]">Új Műszaki Paraméter Hozzáadása</span>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="text"
                        placeholder="Megnevezés (pl. Hővezetési tényező λ)"
                        value={specLabelInput}
                        onChange={(e) => setSpecLabelInput(e.target.value)}
                        style={fieldStyle}
                        className="border rounded-xl px-3 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        placeholder="Érték (pl. 0.031)"
                        value={specValueInput}
                        onChange={(e) => setSpecValueInput(e.target.value)}
                        style={fieldStyle}
                        className="border rounded-xl px-3 py-1.5 text-xs font-bold"
                      />
                      <input
                        type="text"
                        placeholder="Mértékegység (pl. W/mK)"
                        value={specUnitInput}
                        onChange={(e) => setSpecUnitInput(e.target.value)}
                        style={fieldStyle}
                        className="border rounded-xl px-3 py-1.5 text-xs"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddSpec}
                      style={{ backgroundColor: cardHighlight, color: '#000000' }}
                      className="px-3.5 py-1.5 font-extrabold text-xs rounded-xl hover:opacity-90 cursor-pointer shadow-sm"
                    >
                      + Specifikáció Hozzáadása
                    </button>
                  </div>
                </div>
              )}

              {/* TAB 4: MEDIA & DOCUMENTS */}
              {activeTab === 'media' && (
                <div className="space-y-4">
                  <div>
                    <label className="font-bold text-gray-300 block mb-1">Fő Kép URL *</label>
                    <input
                      type="text"
                      value={formData.main_image_url}
                      onChange={(e) => setFormData({ ...formData, main_image_url: e.target.value })}
                      placeholder="https://..."
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs"
                      required
                    />
                  </div>

                  {/* Attached Documents Section */}
                  <div className="border-t border-white/10 pt-4 space-y-3">
                    <h4 className="font-extrabold text-white flex items-center gap-1.5">
                      <FileText size={15} style={{ color: cardHighlight }} /> Csatolt PDF Dokumentumok
                    </h4>

                    {formData.documents && formData.documents.length > 0 && (
                      <div className="space-y-2">
                        {formData.documents.map((d) => (
                          <div key={d.id} style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="border rounded-xl p-3 flex items-center justify-between">
                            <div>
                              <span className="font-bold text-white block">{d.title}</span>
                              <span className="text-[11px] font-mono text-gray-400">{d.file_url}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveDocument(d.id)}
                              className="text-red-400 hover:text-red-300 p-1 cursor-pointer"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3.5 rounded-2xl border space-y-2">
                      <span className="font-bold text-gray-300 block text-[11px]">Új PDF Dokumentum Csatolása</span>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="text"
                          placeholder="Dokumentum címe (pl. Műszaki_Adatlap.pdf)"
                          value={docTitleInput}
                          onChange={(e) => setDocTitleInput(e.target.value)}
                          style={fieldStyle}
                          className="border rounded-xl px-3 py-1.5 text-xs"
                        />
                        <input
                          type="text"
                          placeholder="Fájl URL (pl. /docs/leierplan.pdf)"
                          value={docUrlInput}
                          onChange={(e) => setDocUrlInput(e.target.value)}
                          style={fieldStyle}
                          className="border rounded-xl px-3 py-1.5 text-xs font-mono"
                        />
                        <select
                          value={docTypeInput}
                          onChange={(e) => setDocTypeInput(e.target.value as typeof docTypeInput)}
                          style={fieldStyle}
                          className="border rounded-xl px-3 py-1.5 text-xs font-medium cursor-pointer"
                        >
                          <option value="muszaki_adatlap" style={{ backgroundColor: cardBg, color: textColor }}>Műszaki Adatlap</option>
                          <option value="teljesitmenynyilatkozat" style={{ backgroundColor: cardBg, color: textColor }}>Teljesítménynyilatkozat</option>
                          <option value="biztonsagi_adatlap" style={{ backgroundColor: cardBg, color: textColor }}>Biztonsági Adatlap</option>
                          <option value="utmutato" style={{ backgroundColor: cardBg, color: textColor }}>Alkalmazástechnikai Útmutató</option>
                        </select>
                      </div>
                      <button
                        type="button"
                        onClick={handleAddDocument}
                        style={{ backgroundColor: cardHighlight, color: '#000000' }}
                        className="px-3.5 py-1.5 font-extrabold text-xs rounded-xl hover:opacity-90 cursor-pointer shadow-sm"
                      >
                        Dokumentum Csatolása
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 5: SEO */}
              {activeTab === 'seo' && (
                <div className="space-y-4">
                  <div>
                    <label className="font-bold text-gray-300 block mb-1">SEO Title</label>
                    <input
                      type="text"
                      value={formData.seo_title || ''}
                      onChange={(e) => setFormData({ ...formData, seo_title: e.target.value })}
                      placeholder="Keresőoptimalizált cím..."
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-gray-300 block mb-1">SEO Meta Description</label>
                    <textarea
                      rows={3}
                      value={formData.seo_description || ''}
                      onChange={(e) => setFormData({ ...formData, seo_description: e.target.value })}
                      placeholder="Google keresési találatokban megjelenő leírás..."
                      style={fieldStyle}
                      className="w-full border rounded-xl px-3 py-2 text-xs font-medium"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-gray-300 block mb-1">Kulcsszavak</label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {formData.keywords?.map((kw) => (
                        <span key={kw} style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="px-2.5 py-1 border font-bold text-accent rounded-lg text-[11px] flex items-center gap-1.5">
                          {kw}
                          <button
                            type="button"
                            onClick={() =>
                              setFormData({
                                ...formData,
                                keywords: formData.keywords?.filter((k) => k !== kw),
                              })
                            }
                            className="hover:text-red-400"
                          >
                            <X size={12} />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Új kulcsszó hozzáadása..."
                        value={keywordInput}
                        onChange={(e) => setKeywordInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                            e.preventDefault();
                            if (keywordInput.trim() && !formData.keywords?.includes(keywordInput.trim())) {
                              setFormData({
                                ...formData,
                                keywords: [...(formData.keywords || []), keywordInput.trim()],
                              });
                              setKeywordInput('');
                            }
                          }
                        }}
                        style={fieldStyle}
                        className="border rounded-xl px-3 py-1.5 text-xs flex-1 font-medium"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (keywordInput.trim() && !formData.keywords?.includes(keywordInput.trim())) {
                            setFormData({
                              ...formData,
                              keywords: [...(formData.keywords || []), keywordInput.trim()],
                            });
                            setKeywordInput('');
                          }
                        }}
                        style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                        className="px-3 py-1.5 border font-bold text-xs rounded-xl cursor-pointer hover:border-accent"
                      >
                        Hozzáadás
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Submit Buttons */}
              <div className="pt-4 border-t border-white/10 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="px-4 py-2 border font-bold text-xs rounded-xl cursor-pointer hover:opacity-90"
                >
                  Mégse
                </button>
                <button
                  type="submit"
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="px-5 py-2.5 font-extrabold text-xs rounded-xl shadow-lg cursor-pointer hover:opacity-90"
                >
                  Mentés &amp; Publikálás
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── PUBLISH QUALITY CONFIRMATION MODAL ── */}
      {publishConfirmItem && (() => {
        const { warnings, optionalMissing } = getMaterialQualityWarnings(publishConfirmItem);
        const isBusy = publishingId === publishConfirmItem.id;
        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl border border-gray-200 max-w-lg w-full p-6 space-y-4 shadow-2xl">
              <div className="flex items-center gap-2 text-amber-600 font-extrabold text-sm">
                <AlertTriangle size={18} /> Adatminőségi figyelmeztetés publikálás előtt
              </div>
              <p className="text-xs text-gray-700 font-medium">
                A(z) <strong>{publishConfirmItem.name || 'Névtelen termék'}</strong> termék az alábbi hiányosságokkal rendelkezik. A termék ezekkel a hiányosságokkal is publikálható, de érdemes ellenőrizni őket:
              </p>

              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3.5 space-y-1.5">
                <span className="text-[11px] font-extrabold text-amber-900 uppercase tracking-wider block">
                  Hiányosságok ({warnings.length})
                </span>
                <ul className="list-disc list-inside text-xs text-amber-950 space-y-1">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>

              {optionalMissing.length > 0 && (
                <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3 space-y-1">
                  <span className="text-[11px] font-extrabold text-gray-700 uppercase tracking-wider block">
                    Opcionális, de ajánlott mezők hiányoznak
                  </span>
                  <p className="text-xs text-gray-600">{optionalMissing.join(', ')}</p>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => setPublishConfirmItem(null)}
                  className="px-4 py-2 bg-gray-200 hover:bg-gray-300 disabled:opacity-50 text-gray-800 font-bold text-xs rounded-xl cursor-pointer"
                >
                  Vissza / Mégsem
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => void executePublish(publishConfirmItem)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl cursor-pointer flex items-center gap-1.5"
                >
                  <Check size={13} /> {isBusy ? 'Publikálás...' : 'Publikálás így is'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── LIVE PREVIEW MODAL ── */}
      {previewItem && (() => {
        const { warnings, optionalMissing, validSpecs } = getMaterialQualityWarnings(previewItem);
        const imgUrl = typeof previewItem.main_image_url === 'string' ? previewItem.main_image_url.trim() : '';
        const isDemoImg = Boolean(imgUrl && imgUrl.includes(DEMO_FALLBACK_IMAGE_ID));
        const docs = Array.isArray(previewItem.documents) ? previewItem.documents : [];
        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white rounded-3xl border border-gray-200 max-w-3xl w-full max-h-[88vh] overflow-y-auto shadow-2xl relative p-6 space-y-4">
              <div className="flex items-center justify-between border-b border-gray-200 pb-3">
                <span className="font-extrabold text-xs text-primary flex items-center gap-1.5">
                  <Eye size={15} /> Élő Előnézet (Admin Preview)
                </span>
                <button onClick={() => setPreviewItem(null)} className="p-1 text-gray-400 hover:text-gray-600 rounded-full cursor-pointer">
                  <X size={18} />
                </button>
              </div>

              {/* Quality Summary */}
              <div className={`rounded-2xl border p-3.5 text-xs space-y-1.5 ${warnings.length > 0 ? 'bg-amber-50 border-amber-200 text-amber-950' : 'bg-emerald-50 border-emerald-200 text-emerald-950'}`}>
                <div className="font-extrabold flex items-center gap-1.5">
                  {warnings.length > 0 ? (
                    <>
                      <AlertTriangle size={14} className="text-amber-600" /> Adatminőségi összegzés: {warnings.length} hiányosság
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} className="text-emerald-600" /> Adatminőségi összegzés: Teljes
                    </>
                  )}
                </div>
                {warnings.length > 0 && (
                  <p className="text-[11px]">Hiányosságok: {warnings.join(', ')}</p>
                )}
                {optionalMissing.length > 0 && (
                  <p className="text-[11px] text-gray-700">Opcionális, de ajánlott mezők hiányoznak: {optionalMissing.join(', ')}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="sm:col-span-1">
                  {imgUrl ? (
                    <div className="space-y-1">
                      <img
                        src={imgUrl}
                        alt={previewItem.name || 'Termékkép'}
                        className="w-full h-40 object-cover rounded-2xl border border-gray-200"
                      />
                      {isDemoImg && (
                        <span className="inline-block text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                          Demo fallback kép
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="w-full h-40 rounded-2xl border border-dashed border-gray-300 bg-gray-50 flex items-center justify-center text-gray-400 font-medium">
                      Nincs megadva
                    </div>
                  )}
                </div>

                <div className="sm:col-span-2 space-y-2">
                  <h2 className="text-xl font-bold text-gray-900">{previewItem.name?.trim() || 'Nincs megadva'}</h2>
                  <div className="grid grid-cols-2 gap-2 bg-gray-50 p-3 rounded-2xl border border-gray-200 text-[11px]">
                    <div><span className="text-gray-500">Márka:</span> <strong className="text-gray-900">{previewItem.brand?.trim() || 'Nincs megadva'}</strong></div>
                    <div><span className="text-gray-500">Partner:</span> <strong className="text-gray-900">{previewItem.partner_name?.trim() || 'Nincs megadva'}</strong></div>
                    <div><span className="text-gray-500">Kategória:</span> <strong className="text-gray-900">{previewItem.category_name?.trim() || 'Nincs megadva'}</strong></div>
                    <div><span className="text-gray-500">Alkategória:</span> <strong className="text-gray-900">{previewItem.subcategory_name?.trim() || 'Nincs megadva'}</strong></div>
                    <div><span className="text-gray-500">SKU:</span> <strong className="font-mono text-gray-900">{previewItem.sku?.trim() || 'Nincs megadva'}</strong></div>
                    <div><span className="text-gray-500">Vonalkód:</span> <strong className="font-mono text-gray-900">{previewItem.barcode?.trim() || 'Nincs megadva'}</strong></div>
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <span className="font-bold text-gray-700 block mb-1">Rövid leírás</span>
                  <div className="text-gray-700 font-medium bg-amber-50 p-3 rounded-xl border border-amber-200">
                    {previewItem.short_description?.trim() ? (
                      <FormattedText
                        content={previewItem.short_description}
                        paragraphClassName="text-xs text-gray-800 leading-relaxed mb-1"
                      />
                    ) : (
                      'Nincs megadva'
                    )}
                  </div>
                </div>

                <div>
                  <span className="font-bold text-gray-700 block mb-1">Részletes leírás</span>
                  <div className="bg-gray-50 p-3 rounded-xl border border-gray-200">
                    {previewItem.full_description?.trim() ? (
                      <FormattedText
                        content={previewItem.full_description}
                        paragraphClassName="text-xs text-gray-800 leading-relaxed mb-2"
                      />
                    ) : (
                      <span className="text-xs text-gray-500">Nincs megadva</span>
                    )}
                  </div>
                </div>

                <div>
                  <span className="font-bold text-gray-700 block mb-1">Alkalmazási terület</span>
                  <p className="text-gray-800 bg-gray-50 p-3 rounded-xl border border-gray-200">
                    {previewItem.application_area?.trim() || 'Nincs megadva'}
                  </p>
                </div>

                <div>
                  <span className="font-bold text-gray-700 block mb-1">Műszaki paraméterek ({validSpecs.length})</span>
                  {validSpecs.length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {validSpecs.map((spec, idx) => (
                        <div key={idx} className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                          <span className="text-gray-600 font-semibold">{spec.label.trim()}</span>
                          <span className="font-bold text-gray-900">
                            {String(spec.value).trim()}{typeof spec.unit === 'string' && spec.unit.trim() ? ` ${spec.unit.trim()}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-gray-500 bg-gray-50 p-3 rounded-xl border border-gray-200">Nincs megadva</p>
                  )}
                </div>

                <div>
                  <span className="font-bold text-gray-700 block mb-1">Dokumentumok ({docs.length})</span>
                  {docs.length > 0 ? (
                    <div className="space-y-1.5">
                      {docs.map((doc, idx) => (
                        <div key={doc.id || idx} className="bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText size={13} className="text-primary shrink-0" />
                            <span className="font-bold text-gray-900 truncate">{doc.title || 'Nincs megadva'}</span>
                          </div>
                          <span className="text-[10px] font-semibold bg-white border border-gray-200 text-gray-600 px-2 py-0.5 rounded-md shrink-0">
                            {DOC_TYPE_LABELS[doc.doc_type] || doc.doc_type || 'Nincs megadva'}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-gray-500 bg-gray-50 p-3 rounded-xl border border-gray-200">Nincs megadva</p>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-gray-200 flex justify-end">
                <button onClick={() => setPreviewItem(null)} className="px-4 py-2 bg-primary text-white font-bold text-xs rounded-xl cursor-pointer">
                  Bezárás
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      <ConfirmDialog
        open={Boolean(unpublishConfirmItem)}
        title="Termék elrejtése (publikálás visszavonása)"
        message={`Biztosan elrejti a(z) „${unpublishConfirmItem?.name || ''}” terméket?\n\nA termék a nyilvános felületen többé nem lesz látható, státusza piszkozatra (draft) módosul. Később bármikor újra publikálható.`}
        confirmLabel="Elrejtés"
        destructive
        onConfirm={() => {
          if (unpublishConfirmItem) {
            return executeUnpublish(unpublishConfirmItem);
          }
        }}
        onCancel={() => {
          if (!publishingId) {
            setUnpublishConfirmItem(null);
          }
        }}
      />
      <ConfirmDialog
        open={Boolean(deleteMaterialId)}
        title="Építőanyag törlése"
        message="Biztosan törölni szeretné ezt az építőanyagot?"
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          if (deleteMaterialId) {
            const targetItem = items.find((i) => i.id === deleteMaterialId);
            let dbDeleted = false;
            try {
              const updated = items.filter((i) => i.id !== deleteMaterialId);
              const savedList = await saveMaterialsLocal(updated);
              setItems(savedList);
              dbDeleted = true;
            } catch (err: unknown) {
              toast.error(err instanceof Error ? err.message : 'Hiba történt az adatbázis-törlés során.');
            }

            if (dbDeleted && targetItem) {
              const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
              const candidateImages = [
                targetItem.main_image_url,
                ...(Array.isArray(targetItem.gallery_image_urls) ? targetItem.gallery_image_urls : []),
              ].filter(
                (u): u is string =>
                  typeof u === 'string' &&
                  u.trim().length > 0 &&
                  !u.startsWith('https://images.unsplash.com/')
              );

              if (candidateImages.length > 0 && uuidPattern.test(targetItem.partner_id || '')) {
                try {
                  const res = await deletePartnerMaterialImages(
                    targetItem.partner_id,
                    candidateImages,
                    undefined,
                    targetItem.id
                  );
                  if (res.skipped > 0 || res.remainingUrls.length > 0) {
                    const remaining = res.remainingUrls.length > 0 ? res.remainingUrls : candidateImages;
                    const skipMsg = `${res.skipped} R2 objektum kihagyva (nem igazolható termék-hozzárendelés, pl. régi draft/ vagy hivatkozott kép).`;
                    await persistR2Failure({
                      itemId: targetItem.id,
                      itemName: targetItem.name,
                      partnerId: targetItem.partner_id,
                      imageUrls: remaining,
                      error: skipMsg,
                      updatedAt: new Date().toISOString(),
                    });
                    toast.error(`A termék törölve az adatbázisból, de: ${skipMsg}`);
                  } else {
                    toast.success('Termék és minden hozzá tartozó kép törölve.');
                  }
                } catch (r2Err: unknown) {
                  const errMsg =
                    r2Err instanceof Error ? r2Err.message : 'R2 képtörlés sikertelen.';
                  const remaining =
                    r2Err instanceof R2DeletePartialError && r2Err.result.remainingUrls.length > 0
                      ? r2Err.result.remainingUrls
                      : candidateImages;
                  await persistR2Failure({
                    itemId: targetItem.id,
                    itemName: targetItem.name,
                    partnerId: targetItem.partner_id,
                    imageUrls: remaining,
                    error: errMsg,
                    updatedAt: new Date().toISOString(),
                  });
                  toast.error(
                    `A termék törölve az adatbázisból, de az R2 képek törlése sikertelen: ${errMsg}`
                  );
                }
              } else {
                toast.success('Termék törölve.');
              }
            } else if (dbDeleted) {
              toast.success('Termék törölve.');
            }
          }
          setDeleteMaterialId(null);
        }}
        onCancel={() => setDeleteMaterialId(null)}
      />
    </div>
  );
}
