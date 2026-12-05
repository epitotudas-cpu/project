import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import {
  BrickWall,
  Calculator,
  CheckCircle2,
  ExternalLink,
  Flame,
  Home,
  Layers,
  Lock,
  PaintRoller,
  RotateCcw,
  Save,
  Search,
  Shovel,
  Truck,
  X,
  Zap,
  Construction,
} from 'lucide-react';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import { useAdminTheme } from '../components/admin/adminTheme';
import ConfirmDialog from '../components/ConfirmDialog';
import { useToast } from '../components/ToastProvider';
import { useAuth } from '../contexts/AuthContext';
import { hasModuleActionPermission } from '../services/permissionService';
import {
  DEFAULT_CALCULATOR_CONFIG,
  fetchCalculatorConfigFromCloud,
  getCalculatorConfig,
  normalizeCalculatorConfig,
  saveCalculatorConfig,
  validateCalculatorConfig,
  type CalculatorConfig,
} from '../services/calculatorConfigService';

interface AdminCalculatorsPageProps {
  initialSearchQuery?: string;
  onNavigate?: (page: string) => void;
}

interface CalcFieldDef {
  key: keyof CalculatorConfig;
  label: string;
  unit: string;
  step?: string;
  min?: number;
  max?: number;
  hint?: string;
}

interface CalculatorAdminCardDef {
  id: string;
  name: string;
  category: string;
  icon: typeof Calculator;
  formulaNote: string;
  sampleLabel: string;
  computeSampleMaterialNet: (cfg: CalculatorConfig) => number;
  fields: CalcFieldDef[];
}

const CALCULATOR_DEFINITIONS: CalculatorAdminCardDef[] = [
  {
    id: 'concrete',
    name: 'Beton',
    category: 'Szerkezet',
    icon: Truck,
    formulaNote: 'Bruttó m³ × Beton egységár (alapértelmezett veszteséggel)',
    sampleLabel: 'Minta: 10 m³ nettó beton',
    computeSampleMaterialNet: (cfg) =>
      10 * (1 + cfg.concreteDefaultWastePercent / 100) * cfg.concretePricePerM3,
    fields: [
      { key: 'concretePricePerM3', label: 'C20/25 Transzportbeton egységár', unit: 'Ft / m³' },
      { key: 'concreteDefaultWastePercent', label: 'Alapértelmezett veszteségi ráhagyás', unit: '%', max: 50 },
    ],
  },
  {
    id: 'masonry',
    name: 'Falazat',
    category: 'Szerkezet',
    icon: Home,
    formulaNote: 'Nettó m² × Habarcs ár + Bruttó téglaszám × Tégla darabár',
    sampleLabel: 'Minta: 10 m² fal (160 db tégla + ráhagyás)',
    computeSampleMaterialNet: (cfg) =>
      10 * cfg.masonryMortarPricePerM2 +
      Math.ceil(160 * (1 + cfg.masonryDefaultWastePercent / 100)) * cfg.masonryBrickPricePerPiece,
    fields: [
      { key: 'masonryMortarPricePerM2', label: 'Falazóhabarcs egységár', unit: 'Ft / m²' },
      { key: 'masonryBrickPricePerPiece', label: 'Falazóelem / tégla egységár', unit: 'Ft / db' },
      { key: 'masonryDefaultWastePercent', label: 'Alapértelmezett vágási veszteség', unit: '%', max: 50 },
    ],
  },
  {
    id: 'insulation',
    name: 'Hőszigetelés',
    category: 'Homlokzat',
    icon: Layers,
    formulaNote: 'Üvegszövet / szigetelt felület (m²) × Hőszigetelés egységár',
    sampleLabel: 'Minta: 100 m² homlokzat',
    computeSampleMaterialNet: (cfg) => 100 * cfg.insulationPricePerM2,
    fields: [
      { key: 'insulationPricePerM2', label: 'Homlokzati hőszigetelő rendszer egységár', unit: 'Ft / m²' },
    ],
  },
  {
    id: 'tiling',
    name: 'Burkolás',
    category: 'Belsőépítészet',
    icon: BrickWall,
    formulaNote: 'Burkolat m² × Lap egységár + Ragasztó (kg) × Ragasztó egységár',
    sampleLabel: 'Minta: 20 m² burkolat + 4 zsák (100 kg) ragasztó',
    computeSampleMaterialNet: (cfg) =>
      Math.ceil(20 * (1 + cfg.tilingDefaultWastePercent / 100)) * cfg.tilingTilePricePerM2 +
      100 * cfg.tilingAdhesivePricePerKg,
    fields: [
      { key: 'tilingTilePricePerM2', label: 'Burkolólap egységár', unit: 'Ft / m²' },
      { key: 'tilingAdhesivePricePerKg', label: 'Csemperagasztó egységár', unit: 'Ft / kg' },
      { key: 'tilingDefaultWastePercent', label: 'Alapértelmezett vágási veszteség', unit: '%', max: 50 },
    ],
  },
  {
    id: 'drywall',
    name: 'Gipszkarton',
    category: 'Szárazépítés',
    icon: Layers,
    formulaNote: 'Táblaszám × 2,4 m² × Gipszkarton egységár',
    sampleLabel: 'Minta: 20 db tábla (48 m²)',
    computeSampleMaterialNet: (cfg) => 20 * 2.4 * cfg.drywallBoardPricePerM2,
    fields: [
      { key: 'drywallBoardPricePerM2', label: 'Gipszkarton tábla egységár', unit: 'Ft / m²' },
    ],
  },
  {
    id: 'roofing',
    name: 'Tetőfedés',
    category: 'Tetőszerkezet',
    icon: Home,
    formulaNote: 'Tényleges tetőfelület (m²) × Tetőcserép egységár',
    sampleLabel: 'Minta: 120 m² tetőfelület',
    computeSampleMaterialNet: (cfg) => 120 * cfg.roofingTilePricePerM2,
    fields: [
      { key: 'roofingTilePricePerM2', label: 'Tetőcserép egységár', unit: 'Ft / m²' },
    ],
  },
  {
    id: 'rafter',
    name: 'Szarufa / faanyag',
    category: 'Tetőszerkezet',
    icon: Construction,
    formulaNote: 'Összes faanyag (m³) × Faanyag egységár',
    sampleLabel: 'Minta: 3,5 m³ fűrészáru',
    computeSampleMaterialNet: (cfg) => 3.5 * cfg.rafterLumberPricePerM3,
    fields: [
      { key: 'rafterLumberPricePerM3', label: 'Épületfa / szarufa egységár', unit: 'Ft / m³' },
    ],
  },
  {
    id: 'cable',
    name: 'Kábelméretezés',
    category: 'Villanyszerelés',
    icon: Zap,
    formulaNote: 'Kábelhossz (m) × Alapár + Ajánlott keresztmetszet (mm²) × Szorzó',
    sampleLabel: 'Minta: 35 m kábel, 2,5 mm²',
    computeSampleMaterialNet: (cfg) => 35 * cfg.cableBasePricePerM + 2.5 * cfg.cableGaugePricePerMm2,
    fields: [
      { key: 'cableBasePricePerM', label: 'Kábel alap egységár', unit: 'Ft / m' },
      { key: 'cableGaugePricePerMm2', label: 'Keresztmetszet felár', unit: 'Ft / mm²' },
    ],
  },
  {
    id: 'paint',
    name: 'Festés / glettelés',
    category: 'Belsőépítészet',
    icon: PaintRoller,
    formulaNote: 'Festék (liter) × Festék ár + Glett (zsák) × Glett zsákár',
    sampleLabel: 'Minta: 15 l festék + 4 zsák glett',
    computeSampleMaterialNet: (cfg) => 15 * cfg.paintPricePerLiter + 4 * cfg.puttyBagPrice,
    fields: [
      { key: 'paintPricePerLiter', label: 'Beltéri falfesték egységár', unit: 'Ft / liter' },
      { key: 'puttyBagPrice', label: 'Glettelő anyag egységár', unit: 'Ft / zsák' },
    ],
  },
  {
    id: 'paving',
    name: 'Térkövezés',
    category: 'Kert & Burkolat',
    icon: BrickWall,
    formulaNote: 'Bruttó m² × Térkő ár + Szegély (db) × Szegélyár + Ágyazat (m³) × Ágyazatár',
    sampleLabel: 'Minta: 50 m² normál térkő, 30 db szegély, 2,5 m³ ágyazat',
    computeSampleMaterialNet: (cfg) =>
      50 * (1 + cfg.pavingStandardWastePercent / 100) * cfg.pavingStonePricePerM2 +
      30 * cfg.pavingBorderPricePerPiece +
      2.5 * cfg.pavingBeddingPricePerM3,
    fields: [
      { key: 'pavingStonePricePerM2', label: 'Térkő egységár', unit: 'Ft / m²' },
      { key: 'pavingBorderPricePerPiece', label: 'Szegélykő egységár', unit: 'Ft / db' },
      { key: 'pavingBeddingPricePerM3', label: 'Ágyazóréteg (0/4 murva) egységár', unit: 'Ft / m³' },
      { key: 'pavingStandardWastePercent', label: 'Normál kötés ráhagyás', unit: '%', max: 50 },
      { key: 'pavingDiagonalWastePercent', label: 'Átlós kötés ráhagyás', unit: '%', max: 50 },
    ],
  },
  {
    id: 'earthwork',
    name: 'Földmunka',
    category: 'Alapozás',
    icon: Shovel,
    formulaNote: 'Kitermelt föld (m³) × Földmunka ár + Kavicságy (t) × Kavics ár',
    sampleLabel: 'Minta: 40 m³ kiemelés + 12 t kavicságy',
    computeSampleMaterialNet: (cfg) => 40 * cfg.earthworkPricePerM3 + 12 * cfg.gravelPricePerTonne,
    fields: [
      { key: 'earthworkPricePerM3', label: 'Gépi földkiemelés egységár', unit: 'Ft / m³' },
      { key: 'gravelPricePerTonne', label: 'Tömörített kavicságy egységár', unit: 'Ft / tonna' },
    ],
  },
  {
    id: 'underfloor',
    name: 'Padlófűtés',
    category: 'Gépészet',
    icon: Flame,
    formulaNote: 'Csőhossz (m) × Csőár + Esztrich (m³) × Esztrich ár + Körök × Osztóár',
    sampleLabel: 'Minta: 320 m cső + 4,5 m³ esztrich + 5 fűtési kör',
    computeSampleMaterialNet: (cfg) =>
      320 * cfg.underfloorPipePricePerM +
      4.5 * cfg.underfloorScreedPricePerM3 +
      5 * cfg.underfloorCircuitPrice,
    fields: [
      { key: 'underfloorPipePricePerM', label: 'Padlófűtéscső egységár', unit: 'Ft / m' },
      { key: 'underfloorScreedPricePerM3', label: 'Esztrich beton egységár', unit: 'Ft / m³' },
      { key: 'underfloorCircuitPrice', label: 'Osztó-gyűjtő kör egységár', unit: 'Ft / kör' },
    ],
  },
];

export default function AdminCalculatorsPage({ initialSearchQuery = '', onNavigate }: AdminCalculatorsPageProps) {
  const toast = useToast();
  const { profile } = useAuth();
  const canViewCalculators = hasModuleActionPermission(profile?.role, 'calculators', 'view');
  const canEditCalculators = hasModuleActionPermission(profile?.role, 'calculators', 'edit');

  const {
    cardBorder,
    cardHighlight,
    headerBg,
    inputBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeBgColor,
    badgeTextColor,
  } = useAdminTheme();

  const fieldStyle: CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  const [config, setConfig] = useState<CalculatorConfig>(() => getCalculatorConfig());
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => {
    setSearchQuery(initialSearchQuery);
  }, [initialSearchQuery]);

  useEffect(() => {
    let active = true;
    void fetchCalculatorConfigFromCloud().then((cloud) => {
      if (active && cloud) {
        setConfig(cloud);
      }
    });
    const handleSync = () => {
      setConfig(getCalculatorConfig());
    };
    window.addEventListener('calc-config-changed', handleSync);
    return () => {
      active = false;
      window.removeEventListener('calc-config-changed', handleSync);
    };
  }, []);

  const categories = useMemo(
    () => ['all', ...Array.from(new Set(CALCULATOR_DEFINITIONS.map((c) => c.category)))],
    []
  );

  const filteredCalculators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CALCULATOR_DEFINITIONS.filter((calc) => {
      if (selectedCategory !== 'all' && calc.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        calc.name.toLowerCase().includes(q) ||
        calc.category.toLowerCase().includes(q) ||
        calc.formulaNote.toLowerCase().includes(q) ||
        calc.fields.some((f) => f.label.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, selectedCategory]);

  const validationIssues = useMemo(() => validateCalculatorConfig(config), [config]);
  const validationErrors = useMemo(
    () => validationIssues.filter((i) => i.severity === 'error'),
    [validationIssues]
  );
  const validationWarnings = useMemo(
    () => validationIssues.filter((i) => i.severity === 'warning'),
    [validationIssues]
  );

  const updateField = (key: keyof CalculatorConfig, rawValue: string) => {
    const parsed = rawValue.trim() === '' ? Number.NaN : Number(rawValue);
    setConfig((prev) => ({
      ...prev,
      [key]: parsed,
    }));
    setSavedNotice(false);
  };

  const updatePriceMeta = (key: keyof CalculatorConfig, patch: { source?: string; updatedAt?: string }) => {
    setConfig((prev) => ({
      ...prev,
      priceMeta: {
        ...(prev.priceMeta || {}),
        [key]: {
          ...(prev.priceMeta?.[String(key)] || {}),
          ...patch,
        },
      },
    }));
    setSavedNotice(false);
  };

  const handleSave = async () => {
    if (!canEditCalculators || saving) return;
    if (validationErrors.length > 0) {
      toast.error(validationErrors[0].message);
      return;
    }
    setSaving(true);
    try {
      const normalized = normalizeCalculatorConfig(config);
      setConfig(normalized);
      await saveCalculatorConfig(normalized);
      setSavedNotice(true);
      toast.success('A 12 kalkulátor árai és beállításai sikeresen mentve!');
      setTimeout(() => setSavedNotice(false), 3500);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A mentés nem sikerült.');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = async () => {
    if (!canEditCalculators) return;
    setConfirmResetOpen(false);
    const resetVal = { ...DEFAULT_CALCULATOR_CONFIG };
    setConfig(resetVal);
    try {
      await saveCalculatorConfig(resetVal);
      toast.success('Kalkulátor árak visszaállítva az alapértelmezett értékekre.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A visszaállítás mentése nem sikerült.');
    }
  };

  if (!canViewCalculators) {
    return (
      <div className="space-y-6">
        <AdminPageHeader
          title="Kalkulátorok"
          description="A 12 nyilvános építőipari kalkulátor központi árazási és ráhagyási beállításai."
          cardBorder={cardBorder}
          cardHighlight={cardHighlight}
          textColor={textColor}
          mutedTextColor={mutedTextColor}
        />
        <AdminEmptyState
          icon={<Lock size={24} />}
          title="Hozzáférés megtagadva"
          description="A jelenlegi szerepköröd nem rendelkezik megtekintési jogosultsággal a Kalkulátorok modulhoz."
          cardBorder={cardBorder}
          cardHighlight={cardHighlight}
          textColor={textColor}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <AdminPageHeader
        title="Kalkulátorok"
        description="Mind a 12 nyilvános építőipari kalkulátor anyagárai, munkadíj-szorzója, ÁFA kulcsa és alapértelmezett ráhagyási százalékai egy helyen."
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <div className="flex flex-wrap items-center gap-2.5">
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('calculations')}
                style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-3.5 py-2 text-xs"
              >
                <ExternalLink size={14} />
                <span>Nyilvános kalkulátorok</span>
              </button>
            )}
            {canEditCalculators && (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  disabled={saving}
                  style={{ backgroundColor: inputBg, borderColor: cardBorder, color: textColor }}
                  className="et-admin-btn-secondary et-focus-ring border px-3.5 py-2 text-xs disabled:opacity-50"
                >
                  <RotateCcw size={14} />
                  <span>Alapértelmezés</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  style={{ backgroundColor: cardHighlight, color: '#000000' }}
                  className="et-admin-btn-primary et-focus-ring px-4 py-2 text-xs shadow-lg disabled:opacity-50"
                >
                  <Save size={14} />
                  <span>{saving ? 'Mentés...' : 'Beállítások mentése'}</span>
                </button>
              </>
            )}
          </div>
        }
      />

      {!canEditCalculators && (
        <div
          style={{ borderColor: cardBorder, backgroundColor: headerBg, color: textColor }}
          className="rounded-2xl border p-4 flex items-center gap-3 text-xs"
        >
          <Lock size={16} style={{ color: cardHighlight }} className="shrink-0" />
          <span>
            <strong>Csak olvasási jogosultság:</strong> a jelenlegi szerepköröddel megtekintheted a kalkulátorok
            beállításait, de a módosításhoz adminisztrátori vagy szerkesztési jogosultság szükséges.
          </span>
        </div>
      )}

      {savedNotice && (
        <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-2xl flex items-center gap-2.5 text-xs font-bold">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>A kalkulátor beállítások mentve és szinkronizálva lettek a nyilvános felülettel.</span>
        </div>
      )}

      {validationErrors.length > 0 && (
        <div className="p-3.5 bg-red-500/10 border border-red-500/30 text-red-300 rounded-2xl space-y-1 text-xs">
          <div className="font-bold">Javítsd a hibás mezőket a mentéshez ({validationErrors.length}):</div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
            {validationErrors.slice(0, 4).map((err, idx) => (
              <li key={`${err.field}-${idx}`}>{err.message}</li>
            ))}
          </ul>
        </div>
      )}

      {validationErrors.length === 0 && validationWarnings.length > 0 && (
        <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-2xl space-y-1 text-xs">
          <div className="font-bold">Ár-ellenőrzési figyelmeztetés ({validationWarnings.length}):</div>
          <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
            {validationWarnings.slice(0, 3).map((warn, idx) => (
              <li key={`${warn.field}-${idx}`}>{warn.message}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Global Multipliers + Search & Category Filter */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div
          style={{ borderColor: cardBorder }}
          className="lg:col-span-5 et-admin-glass border rounded-2xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2 border-b pb-3" style={{ borderColor: cardBorder }}>
            <h2 className="text-sm font-bold flex items-center gap-2" style={{ color: textColor }}>
              <Calculator size={16} style={{ color: cardHighlight }} />
              <span>Globális költségszámítási paraméterek</span>
            </h2>
            <span
              className="text-[10px] font-bold px-2 py-0.5 rounded-full"
              style={{ backgroundColor: badgeBgColor, color: badgeTextColor }}
            >
              Mind a 12 kalkulátorra érvényes
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-bold block" style={{ color: mutedTextColor }}>
                Munkadíj becslési szorzó
              </span>
              <input
                type="number"
                step="0.05"
                min="1"
                disabled={!canEditCalculators}
                value={config.laborCostMultiplier}
                onChange={(e) => updateField('laborCostMultiplier', e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full border rounded-xl px-3.5 py-2 text-xs font-mono disabled:opacity-60"
              />
              <span className="text-[10px] block" style={{ color: mutedTextColor }}>
                Alap: 1.25 (+{Math.round((config.laborCostMultiplier - 1) * 100)}% munkadíj)
              </span>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-bold block" style={{ color: mutedTextColor }}>
                ÁFA kulcs (%)
              </span>
              <input
                type="number"
                step="1"
                min="0"
                max="50"
                disabled={!canEditCalculators}
                value={config.vatRatePercent}
                onChange={(e) => updateField('vatRatePercent', e.target.value)}
                style={fieldStyle}
                className="et-admin-input w-full border rounded-xl px-3.5 py-2 text-xs font-mono disabled:opacity-60"
              />
              <span className="text-[10px] block" style={{ color: mutedTextColor }}>
                Alapértelmezett: 27%
              </span>
            </label>
          </div>
        </div>

        <div
          style={{ borderColor: cardBorder }}
          className="lg:col-span-7 et-admin-glass border rounded-2xl p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-bold" style={{ color: textColor }}>
              Kalkulátorok szűrése ({filteredCalculators.length} / {CALCULATOR_DEFINITIONS.length})
            </span>
          </div>

          <div className="relative">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Keresés név, kategória vagy anyagár alapján (pl. beton, cserép, kábel)..."
              style={fieldStyle}
              className="et-admin-input w-full border rounded-xl pl-9 pr-9 py-2.5 text-xs"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Keresés törlése"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {categories.map((cat) => {
              const isSelected = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  style={
                    isSelected
                      ? { backgroundColor: `${cardHighlight}20`, borderColor: cardHighlight, color: textColor }
                      : { backgroundColor: inputBg, borderColor: cardBorder, color: mutedTextColor }
                  }
                  className="px-3 py-1 rounded-xl border text-[11px] font-bold cursor-pointer transition-colors"
                >
                  {cat === 'all' ? 'Összes (12)' : cat}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 12 Calculators Grid */}
      {filteredCalculators.length === 0 ? (
        <AdminEmptyState
          icon={<Calculator size={24} />}
          title="Nincs találat a szűrésre"
          description="Próbálj meg másik keresőszót vagy válassz az összes kategória közül."
          cardBorder={cardBorder}
          cardHighlight={cardHighlight}
          textColor={textColor}
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {filteredCalculators.map((calc) => {
            const Icon = calc.icon;
            const sampleMaterial = Math.round(calc.computeSampleMaterialNet(config));
            const sampleLabor = Math.round(sampleMaterial * (config.laborCostMultiplier - 1));
            const sampleGross = Math.round((sampleMaterial + sampleLabor) * (1 + config.vatRatePercent / 100));

            return (
              <section
                key={calc.id}
                style={{ borderColor: cardBorder }}
                className="et-admin-glass border rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3 border-b pb-3" style={{ borderColor: cardBorder }}>
                    <div className="flex items-start gap-3 min-w-0">
                      <div
                        style={{ backgroundColor: badgeBgColor, color: badgeTextColor }}
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      >
                        <Icon size={18} />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-bold" style={{ color: textColor }}>
                            {calc.name}
                          </h3>
                          <span
                            className="text-[10px] font-bold px-2 py-0.5 rounded-full border"
                            style={{ borderColor: cardBorder, color: mutedTextColor }}
                          >
                            {calc.category}
                          </span>
                        </div>
                        <p className="text-[11px] mt-0.5" style={{ color: mutedTextColor }}>
                          {calc.formulaNote}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Editable Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {calc.fields.map((field) => {
                      const defVal = DEFAULT_CALCULATOR_CONFIG[field.key];
                      const val = config[field.key];
                      const issue = validationIssues.find((i) => i.field === field.key);
                      const meta = config.priceMeta?.[String(field.key)];
                      const borderStyle =
                        issue?.severity === 'error'
                          ? '#EF4444'
                          : issue?.severity === 'warning'
                            ? '#F59E0B'
                            : cardBorder;

                      return (
                        <div
                          key={field.key}
                          style={{ backgroundColor: headerBg, borderColor: borderStyle }}
                          className="p-3 rounded-xl border space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold" style={{ color: textColor }}>
                              {field.label}
                            </span>
                            <span className="text-[10px] font-mono shrink-0" style={{ color: cardHighlight }}>
                              {field.unit}
                            </span>
                          </div>
                          <input
                            type="number"
                            step={field.step || '1'}
                            min={field.min}
                            max={field.max}
                            disabled={!canEditCalculators}
                            value={typeof val === 'number' && Number.isFinite(val) ? val : ''}
                            onChange={(e) => updateField(field.key, e.target.value)}
                            style={fieldStyle}
                            className="et-admin-input w-full border rounded-lg px-3 py-1.5 text-xs font-mono disabled:opacity-60"
                          />
                          {issue ? (
                            <span
                              className={`text-[10px] font-semibold block ${
                                issue.severity === 'error' ? 'text-red-400' : 'text-amber-300'
                              }`}
                            >
                              {issue.message}
                            </span>
                          ) : (
                            <span className="text-[10px] block" style={{ color: mutedTextColor }}>
                              Alapértelmezett: {typeof defVal === 'number' ? defVal.toLocaleString('hu-HU') : ''} {field.unit}
                            </span>
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-1.5 pt-1 border-t" style={{ borderColor: cardBorder }}>
                            <input
                              type="text"
                              disabled={!canEditCalculators}
                              value={meta?.source ?? ''}
                              placeholder="Árforrás (opcionális)"
                              aria-label={`${field.label} árforrás`}
                              onChange={(e) => updatePriceMeta(field.key, { source: e.target.value })}
                              style={fieldStyle}
                              className="w-full border rounded-lg px-2 py-1 text-[10px] disabled:opacity-60"
                            />
                            <input
                              type="date"
                              disabled={!canEditCalculators}
                              value={meta?.updatedAt ?? ''}
                              aria-label={`${field.label} frissítési dátuma`}
                              onChange={(e) => updatePriceMeta(field.key, { updatedAt: e.target.value })}
                              style={fieldStyle}
                              className="border rounded-lg px-2 py-1 text-[10px] disabled:opacity-60"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Live Sample Verification Strip */}
                <div
                  style={{ backgroundColor: inputBg, borderColor: cardBorder }}
                  className="rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                >
                  <span style={{ color: mutedTextColor }}>{calc.sampleLabel}</span>
                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                    <span style={{ color: textColor }}>
                      Anyag: <strong>{sampleMaterial.toLocaleString('hu-HU')} Ft</strong>
                    </span>
                    <span style={{ color: cardHighlight }}>
                      Bruttó (+ÁFA): <strong>{sampleGross.toLocaleString('hu-HU')} Ft</strong>
                    </span>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmResetOpen}
        title="Kalkulátor árak visszaállítása"
        message="Biztosan visszaállítod mind a 12 kalkulátor árait és alapértelmezett ráhagyásait a gyári értékekre?"
        confirmLabel="Visszaállítás"
        cancelLabel="Mégse"
        destructive
        onConfirm={() => void handleResetDefaults()}
        onCancel={() => setConfirmResetOpen(false)}
      />
    </div>
  );
}
