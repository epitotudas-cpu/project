import { useState, useMemo, useEffect } from 'react';
import {
  Calculator,
  ChevronRight,
  BookOpen,
  Layers,
  Home,
  Zap,
  CheckCircle2,
  AlertCircle,
  Copy,
  Printer,
  Info,
  Check,
  Building,
  Maximize2,
  Search,
  ArrowLeft,
  Ruler,
  Compass,
  DraftingCompass,
  Scale,
  BrickWall,
  PaintRoller,
  Shovel,
  Construction,
  Drill,
  TrendingUp,
  HardHat,
  Thermometer,
  HelpCircle,
  CheckSquare,
  FileSpreadsheet,
  Paintbrush,
  Truck,
  Flame,
  ChevronDown,
  ChevronUp,
  Package,
} from 'lucide-react';
import SectionSubNav from '../components/SectionSubNav';
import PaginationControls, { usePagination } from '../components/PaginationControls';
import { CalculatorInput } from '../components/CalculatorInput';
import { safeNum, parseNumberValue } from '../lib/calculatorUtils';
import { buildCalculatorReport, buildFormworkReport, buildPlasterReport, buildRebarReport, calculateConcreteSiteMixCosts, calculateFormworkAdvancedCosts, calculatePaving, calculateTilingScreedCost, calculateUnderfloor, type CablePricingMode, type ConcreteProcurementMode, type DrywallGeometryMode, type FormworkAccessoryMode, type FormworkAdvancedCostInput, type FormworkCostMode, type FormworkPurchaseUnit, type FormworkRentalUnit, type PaintSurfaceMode, type PavingPalletMode } from '../lib/calculatorBreakdown';
import {
  calculatePlaster,
  calculatePlasterCosts,
  PLASTER_WORK_TYPE_LABELS,
  type PlasterInput,
  type PlasterPricingInput,
  type PlasterWorkType,
} from '../lib/plasterCalculator';
import {
  calculateRebar,
  calculateRebarCosts,
  REBAR_DIAMETERS_MM,
  REBAR_STRUCTURE_LABELS,
  REBAR_WORK_TYPE_LABELS,
  type RebarAdditionalItem,
  type RebarInput,
  type RebarPricingInput,
  type RebarStructureType,
  type RebarWorkType,
} from '../lib/rebarCalculator';
import {
  calculateFormwork,
  calculateFormworkCosts,
  FORMWORK_SHEATHING_LABELS,
  FORMWORK_TIE_LABELS,
  FORMWORK_WORK_TYPE_LABELS,
  type FormworkInput,
  type FormworkLumberSection,
  type FormworkPricingInput,
  type FormworkSheathingType,
  type FormworkTieType,
  type FormworkWorkType,
} from '../lib/formworkCalculator';
import { useToast } from '../components/ToastProvider';
import { copyTextToClipboard } from '../lib/clipboard';
import { useSafeTimeouts } from '../hooks/useSafeTimeouts';
import { DEFAULT_CALCULATOR_CONFIG, type CalculatorConfig } from '../services/calculatorConfigService';
import { useAuth } from '../contexts/AuthContext';
import AuthPromptModal from '../components/AuthPromptModal';

interface CalculationsPageProps {
  onNavigate: (page: string) => void;
}

type CalculatorTab =
  | 'concrete'
  | 'masonry'
  | 'insulation'
  | 'tiling'
  | 'drywall'
  | 'roofing'
  | 'rafter'
  | 'cable'
  | 'paint'
  | 'paving'
  | 'earthwork'
  | 'underfloor'
  | 'formwork'
  | 'rebar'
  | 'plaster';

const TAB_PRICE_FIELDS: Record<
  CalculatorTab,
  Array<{ key: keyof CalculatorConfig; label: string; unit: string; placeholder: string }>
> = {
  concrete: [
    { key: 'concretePricePerM3', label: 'Beton egységár', unit: 'Ft/m³', placeholder: 'pl. 32000' },
  ],
  masonry: [
    { key: 'masonryBrickPricePerPiece', label: 'Tégla / falazóelem ár', unit: 'Ft/db', placeholder: 'pl. 950' },
    { key: 'masonryMortarPricePerM2', label: 'Habarcs / ragasztó ár', unit: 'Ft/m²', placeholder: 'pl. 4500' },
  ],
  insulation: [
    { key: 'insulationPricePerM2', label: 'Hőszigetelő táblák ára', unit: 'Ft/m²', placeholder: 'pl. 6800' },
  ],
  tiling: [
    { key: 'tilingTilePricePerM2', label: 'Burkolólap ár', unit: 'Ft/m²', placeholder: 'pl. 3800' },
    { key: 'tilingAdhesivePricePerKg', label: 'Csemperagasztó ár', unit: 'Ft/kg', placeholder: 'pl. 350' },
  ],
  drywall: [
    { key: 'drywallBoardPricePerM2', label: 'Gipszkarton rendszerár', unit: 'Ft/m²', placeholder: 'pl. 2200' },
  ],
  roofing: [
    { key: 'roofingTilePricePerM2', label: 'Tetőfedő anyag ár', unit: 'Ft/m²', placeholder: 'pl. 5400' },
  ],
  rafter: [
    { key: 'rafterLumberPricePerM3', label: 'Fűrészáru ár', unit: 'Ft/m³', placeholder: 'pl. 185000' },
  ],
  cable: [
    { key: 'cableBasePricePerM', label: 'Kábel alapár', unit: 'Ft/m', placeholder: 'pl. 450' },
    { key: 'cableGaugePricePerMm2', label: 'Keresztmetszet felár', unit: 'Ft/mm²', placeholder: 'pl. 300' },
  ],
  paint: [
    { key: 'paintPricePerLiter', label: 'Festék egységár', unit: 'Ft/liter', placeholder: 'pl. 2200' },
    { key: 'puttyBagPrice', label: 'Glettanyag zsákár', unit: 'Ft/zsák', placeholder: 'pl. 4500' },
  ],
  paving: [
    { key: 'pavingStonePricePerM2', label: 'Térkő ár', unit: 'Ft/m²', placeholder: 'pl. 4500' },
    { key: 'pavingBorderPricePerPiece', label: 'Szegélykő ár', unit: 'Ft/db', placeholder: 'pl. 1800' },
    { key: 'pavingBeddingPricePerM3', label: 'Ágyazó réteg ár', unit: 'Ft/m³', placeholder: 'pl. 8500' },
  ],
  earthwork: [
    { key: 'earthworkPricePerM3', label: 'Gépi földkiemelés ár', unit: 'Ft/m³', placeholder: 'pl. 3500' },
    { key: 'gravelPricePerTonne', label: 'Kavics / zúzalék ár', unit: 'Ft/tonna', placeholder: 'pl. 7500' },
  ],
  underfloor: [
    { key: 'underfloorPipePricePerM', label: 'Padlófűtéscső ár', unit: 'Ft/m', placeholder: 'pl. 480' },
    { key: 'underfloorScreedPricePerM3', label: 'Esztrich beton ár', unit: 'Ft/m³', placeholder: 'pl. 35000' },
    { key: 'underfloorCircuitPrice', label: 'Osztó-gyűjtő kör ár', unit: 'Ft/kör', placeholder: 'pl. 25000' },
  ],
  formwork: [],
  rebar: [],
  plaster: [],
};

type CalculatorIconType =
  | 'concrete' | 'masonry' | 'insulation' | 'tiling' | 'drywall'
  | 'roofing' | 'rafter' | 'cable' | 'paint' | 'paving'
  | 'earthwork' | 'underfloor' | 'formwork' | 'rebar' | 'plaster';

function CalculatorCategoryIcon({ type }: { type: CalculatorIconType }) {
  const common = {
    viewBox: '0 0 64 64',
    width: 26,
    height: 26,
    fill: 'none',
    stroke: '#1D3042',
    strokeWidth: 3.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
    focusable: false as const,
  };
  const teal = '#16C6B8';
  const filled = { fill: teal, stroke: '#1D3042', strokeWidth: 3.5 };

  switch (type) {
    case 'concrete':
      return <svg {...common}>
        <path d="M17 16 42 9l13 8-5 29-19 8-17-10z" />
        <path d="m17 16 18 8 20-7M35 24l-4 30" />
        <path d="M19 19 8 17v18h9M52 19l7-2v18h-7" />
        <path d="M21 25 17 42q14 15 29 1l-4-18" fill={teal} stroke="#1D3042" />
        <path d="M24 53v5m23-5v5M14 58h39" />
        <circle cx="19" cy="58" r="4" fill="#fff" /><circle cx="49" cy="58" r="4" fill="#fff" />
      </svg>;
    case 'masonry':
      return <svg {...common}>
        <path d="M6 9h22v11H6zM31 9h27v11H31zM3 25h27v11H3zM34 25h26v11H34zM7 41h22v11H7zM32 41h25v11H32z" />
        <path d="M8 11h18v7H8zM33 11h23v7H33zM5 27h23v7H5zM36 27h22v7H36zM9 43h18v7H9zM34 43h21v7H34z" fill="#fff" />
        <path d="m39 38 7-15 8 5-9 13-9 8z" fill="#fff" />
        <path d="m45 23 8-7q4-3 7 1 3 4-1 7l-7 6z" {...filled} />
      </svg>;
    case 'insulation':
      return <svg {...common}>
        <path d="m8 18 24-13 24 13-24 13z" fill="#fff" />
        <path d="m8 18 24 13 24-13v8L32 40 8 26z" fill={teal} />
        <path d="m8 26 24 14 24-14v8L32 48 8 34z" fill="#fff" />
        <path d="m8 34 24 14 24-14" />
        <path d="M14 29v4m9 1v4m9 1v4m9-9v4m8-9v4" stroke="#1D3042" strokeWidth="2.4" />
      </svg>;
    case 'tiling':
      return <svg {...common}>
        <path d="M7 8h43v43H7zM28.5 8v43M7 29.5h43" />
        <path d="M7 8h21.5v21.5H7zM28.5 29.5H50V51H28.5z" fill="#fff" />
        <path d="m37 16 17-8 7 8-17 9-7-5z" {...filled} />
        <path d="m38 20-8 10 5 5 9-10" fill="#fff" />
        <path d="m34 35 9 8" />
        <path d="m40 15 8-4 5 6-8 4z" fill={teal} stroke="#1D3042" />
      </svg>;
    case 'drywall':
      return <svg {...common}>
        <path d="M9 6h31v49H9zM40 11h8v39h-8M48 15h8v31h-8" fill="#fff" />
        <path d="M15 15h19M15 29h19M15 43h19" strokeWidth="2.6" />
        <circle cx="15" cy="13" r="1.7" fill="#1D3042" /><circle cx="34" cy="13" r="1.7" fill="#1D3042" />
        <circle cx="15" cy="48" r="1.7" fill="#1D3042" /><circle cx="34" cy="48" r="1.7" fill="#1D3042" />
        <path d="M42 14h4v33h-4" stroke={teal} />
      </svg>;
    case 'roofing':
      return <svg {...common}>
        <path d="m5 34 14-22h25l15 22-12 21H8z" />
        <path d="m5 34 14-22M17 37l14-25M30 37l14-25M43 37l14-3" />
        <path d="M8 30h43M15 19h35M11 42h40M17 52h31" />
        <path d="M19 12h25l-2 8H14zM13 29l8-8 8 8-8 8zM30 29l8-8 8 8-8 8zM18 42l8-8 8 8-8 8zM36 42l8-8 8 8-8 8z" fill={teal} stroke="#1D3042" strokeWidth="2.8" />
      </svg>;
    case 'rafter':
      return <svg {...common}>
        <path d="M5 42 32 8l27 34H5z" />
        <path d="M12 42 32 17l20 25M32 8v34M18 34h28M24 26h16" />
        <path d="M8 42v12h8V42M48 42v12h8V42" fill={teal} />
        <path d="M11 47h42" stroke={teal} />
      </svg>;
    case 'cable':
      return <svg {...common}>
        <path d="M7 50 31 28" />
        <path d="m29 29 9-18q2-4 5-2 3 2 1 6l-7 15M35 32l15-19q3-4 6-1 3 3 0 6L43 34M39 36l17-12q4-3 6 1 2 4-2 6L45 42" />
        <path d="m28 30 9-17q2-4 5-2 3 2 1 6l-7 15" fill={teal} />
        <path d="m35 32 15-19q3-4 6-1 3 3 0 6L43 34" fill={teal} />
        <path d="m39 36 17-12q4-3 6 1 2 4-2 6L45 42" fill={teal} />
      </svg>;
    case 'paint':
      return <svg {...common}>
        <rect x="9" y="8" width="40" height="13" rx="4" fill={teal} />
        <path d="M49 12h7v10H49M29 21v9q0 4 5 4h7v21" />
        <path d="M41 54v4H31" />
        <path d="M13 11h32" stroke="#fff" strokeWidth="2" />
      </svg>;
    case 'paving':
      return <svg {...common}>
        <path d="m7 31 14-10 15 6-14 11zM24 38l14-11 16 6-15 12zM4 45l14-10 15 7-14 11zM23 53l14-10 16 6-15 11z" fill="#fff" />
        <path d="m21 21 15 6-14 11-15-7zM38 27l15 6-15 12-14-7z" fill={teal} />
        <path d="m7 31 14-10 15 6-14 11zM24 38l14-11 16 6-15 12zM4 45l14-10 15 7-14 11zM23 53l14-10 16 6-15 11z" />
      </svg>;
    case 'earthwork':
      return <svg {...common}>
        <path d="M6 45h23v9H6zM9 38h16l8 7H9z" fill="#fff" />
        <path d="M23 39 34 25l9-7 6 4-8 12-8 11" />
        <path d="m34 25 9-12q4-5 8-2l3 4-11 13" />
        <path d="m49 29 8 8-6 10-10-6z" fill={teal} />
        <path d="M4 55h55M10 58h38" />
        <circle cx="14" cy="54" r="5" fill="#fff" /><circle cx="27" cy="54" r="5" fill="#fff" />
        <path d="M13 38V28h13v10" />
      </svg>;
    case 'underfloor':
      return <svg {...common}>
        <path d="M8 20h48l7 34H2z" fill="#fff" />
        <path d="M12 25h40" />
        <path d="M15 29h30q7 0 7 5t-7 5H18q-7 0-7 5t7 5h28" stroke={teal} strokeWidth="5" />
        <path d="M18 12V4m14 8V4m14 8V4" stroke={teal} strokeWidth="4" />
        <path d="m13 8 5-5 5 5m9 0 5-5 5 5m4 0 5-5 5 5" stroke={teal} strokeWidth="3" />
      </svg>;
    case 'formwork':
      return <svg {...common}>
        <path d="M12 8h39v46H12zM8 13 2 19v28l10 7M51 13l8 6v28l-8 7" />
        <path d="M17 16h29v8H17zM17 30h29v8H17zM17 44h29v8H17z" fill={teal} />
        <path d="M17 16h29M17 30h29M17 44h29" />
        <path d="M8 18v28m48-28v28" />
      </svg>;
    case 'rebar':
      return <svg {...common}>
        <path d="m8 48 16-34m-5 38 17-37m-4 38 17-34M4 25h53M4 39h53" />
        <path d="m8 48 16-34m-5 38 17-37m-4 38 17-34" stroke={teal} strokeWidth="5" />
        <path d="m4 25 53 0M4 39h53" stroke="#1D3042" strokeWidth="3" />
        <path d="m17 20 6 3-6 3m16-3 6-3m-6 17 6 3" />
      </svg>;
    case 'plaster':
      return <svg {...common}>
        <path d="M5 14q10-8 19-4t16-2q8-5 14 1v39H5z" fill="#fff" stroke="#9AA9B5" />
        <path d="m24 37 19-22q3-4 7-1l6 5q3 3 0 6L37 48q-3 3-7 0l-6-5q-3-3 0-6z" fill="#fff" />
        <path d="m44 15 7-8q3-3 6 0 3 3 0 6l-7 8" fill={teal} />
        <path d="m24 37 19-22q3-4 7-1l6 5q3 3 0 6L37 48q-3 3-7 0l-6-5q-3-3 0-6z" />
        <path d="m28 39 9 7" />
      </svg>;
  }
}
interface MainCategory {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  icon: React.ElementType;
  badgeColor: string;
  bgColor: string;
  borderColor: string;
}

const MAIN_CATEGORIES: MainCategory[] = [
  {
    id: 'alapok',
    title: '1. ALAPOK & MÉRTÉKEGYSÉGEK',
    subtitle: 'ALAPOK',
    description: 'Mértékegységek, átváltások, százalékok, arányok, sűrűség.',
    icon: Ruler,
    badgeColor: 'text-gray-700 bg-gray-100 border-gray-300',
    bgColor: 'bg-gray-50 hover:bg-gray-50',
    borderColor: 'border-gray-200 hover:border-gray-300',
  },
  {
    id: 'geometria',
    title: '2. GEOMETRIA & TRIGONOMETRIA',
    subtitle: 'GEOMETRIA',
    description: 'Terület, kerület, térfogat, Pitagorasz, lejtés, szögek.',
    icon: DraftingCompass,
    badgeColor: 'text-blue-700 bg-blue-100 border-blue-300',
    bgColor: 'bg-blue-50/60 hover:bg-blue-50',
    borderColor: 'border-blue-200 hover:border-blue-400',
  },
  {
    id: 'mennyiseg',
    title: '3. MENNYISÉGSZÁMÍTÁS',
    subtitle: 'MENNYISÉG',
    description: 'Ráruházás, veszteség, kerekítés, rendelési mennyiség, szállítás.',
    icon: Scale,
    badgeColor: 'text-emerald-700 bg-emerald-100 border-emerald-300',
    bgColor: 'bg-emerald-50/60 hover:bg-emerald-50',
    borderColor: 'border-emerald-200 hover:border-emerald-400',
  },
  {
    id: 'anyag',
    title: '4. ANYAGSZÜKSÉGLET',
    subtitle: 'ANYAGOK',
    description: 'Beton, falazás, habarcs, vakolat, burkolás, festés, szigetelés, gipszkarton, tető, faanyag, acél.',
    icon: BrickWall,
    badgeColor: 'text-orange-700 bg-orange-100 border-orange-300',
    bgColor: 'bg-orange-50/60 hover:bg-orange-50',
    borderColor: 'border-orange-200 hover:border-orange-400',
  },
  {
    id: 'szerkezet',
    title: '5. SZERKEZETI & KIVITELEZÉSI SZÁMÍTÁSOK',
    subtitle: 'SZERKEZET',
    description: 'Zsaluzás, betonacél, lépcsők, földmunka és egyéb kivitelezési számítások.',
    icon: HardHat,
    badgeColor: 'text-purple-700 bg-purple-100 border-purple-300',
    bgColor: 'bg-purple-50/60 hover:bg-purple-50',
    borderColor: 'border-purple-200 hover:border-purple-400',
  },
  {
    id: 'halado',
    title: '6. HALADÓ MŰSZAKI SZÁMÍTÁSOK',
    subtitle: 'MŰSZAKI',
    description: 'Hőtechnika, U-érték, páradiffúzió és statikai alapok.',
    icon: Thermometer,
    badgeColor: 'text-red-700 bg-red-100 border-red-300',
    bgColor: 'bg-red-50/60 hover:bg-red-50',
    borderColor: 'border-red-200 hover:border-red-400',
  },
  {
    id: 'villamossag',
    title: '7. VILLAMOSSÁG & ENERGETIKA',
    subtitle: 'VILLANYSZERELÉS',
    description: 'Kábel keresztmetszet, feszültségesés, áramfelvétel és biztosítékok.',
    icon: Zap,
    badgeColor: 'text-gray-800 bg-gray-100 border-gray-300',
    bgColor: 'bg-gray-50 hover:bg-gray-50',
    borderColor: 'border-gray-200 hover:border-gray-300',
  },
  {
    id: 'festes',
    title: '8. FESTÉS & GLETTELÉS',
    subtitle: 'FINOMBURKOLATOK',
    description: 'Beltéri és kültéri festék, mélyalapozó és glettanyag zsákszükséglet.',
    icon: PaintRoller,
    badgeColor: 'text-sky-800 bg-sky-100 border-sky-300',
    bgColor: 'bg-sky-50/60 hover:bg-sky-50',
    borderColor: 'border-sky-200 hover:border-sky-400',
  },
  {
    id: 'terko',
    title: '9. KERTÉPÍTÉS & TÉRKŐ',
    subtitle: 'KÜLTÉR',
    description: 'Térkő felület, szegélykő, ágyazati zúzottkő és besöprőhomok.',
    icon: Layers,
    badgeColor: 'text-teal-800 bg-teal-100 border-teal-300',
    bgColor: 'bg-teal-50/60 hover:bg-teal-50',
    borderColor: 'border-teal-200 hover:border-teal-400',
  },
  {
    id: 'foldmunka',
    title: '10. FÖLDMUNKA & TÖMÖRÍTÉS',
    subtitle: 'ALAPOZÁS',
    description: 'Kitermelt földtömeg, lazultság, billencs fuvarszám és kavicságyazat.',
    icon: Shovel,
    badgeColor: 'text-orange-800 bg-orange-100 border-orange-300',
    bgColor: 'bg-orange-50/60 hover:bg-orange-50',
    borderColor: 'border-orange-200 hover:border-orange-400',
  },
  {
    id: 'gepeszet',
    title: '11. ÉPÜLETGÉPÉSZET & PADLÓFŰTÉS',
    subtitle: 'GÉPÉSZET',
    description: 'Padlófűtés csőhossz, körelosztás, osztó-gyűjtő és fűtési hőigény.',
    icon: Flame,
    badgeColor: 'text-rose-800 bg-rose-100 border-rose-300',
    bgColor: 'bg-rose-50/60 hover:bg-rose-50',
    borderColor: 'border-rose-200 hover:border-rose-400',
  },
];

interface CalculationItem {
  id: string;
  categoryId: string;
  title: string;
  shortDesc: string;
  level: 'Alap' | 'Középhaladó' | 'Haladó';
  miEz: string;
  mireHasznaljuk: string;
  szuksegesAdatok: string[];
  keplet: string;
  jelolesek: Array<{ symbol: string; name: string }>;
  lepesek: string[];
  gyakorlatiPelda: { title: string; steps: string[]; result: string };
  ellenorzes: string;
  gyakoriHibak: string[];
  gyakorlatiMegjegyzes: string;
  kapcsolodoSzamitasok: string[];
  calculatorTab?: CalculatorTab;
}

const CALCULATION_ITEMS: CalculationItem[] = [
  {
    id: 'savalap-beton',
    categoryId: 'anyag',
    title: 'Sávalap betonszükségletének számítása',
    shortDesc: 'Sávalapok bruttó és nettó betonmennyiségének, zsákos cement és sóderigényének pontos kiszámítása.',
    level: 'Középhaladó',
    miEz: 'A sávalap az épület falai alatt húzódó folyamatos alaptest. Betonszükséglete a sáv hosszának, szélességének és mélységének szorzata, kiegészítve a kivitelezési tömörödési és vágási veszteséggel.',
    mireHasznaljuk: 'Új családi házak, kerítések, melléképületek alapozási anyagszükségletének és szállítási kapacitásának (mixerkocsi vagy kézi keverés) megrendeléséhez.',
    szuksegesAdatok: ['Sávalap hossza (L, méterben)', 'Sávalap szélessége (b, méterben)', 'Sávalap mélysége / magassága (h, méterben)', 'Kivitelezési veszteség és tömörödés (v%, jellemzően 5-10%)'],
    keplet: 'V_bruttó = (L × b × h) × (1 + v / 100)',
    jelolesek: [
      { symbol: 'V_bruttó', name: 'Beton rendelési térfogat (m³)' },
      { symbol: 'L', name: 'Sávalap hossza (m)' },
      { symbol: 'b', name: 'Alap szélessége (m)' },
      { symbol: 'h', name: 'Alap mélysége (m)' },
      { symbol: 'v', name: 'Veszteségi ráhagyás (%)' },
    ],
    lepesek: [
      'Számítsd ki a nettó térfogatot a hossz, szélesség és mélység megszorzásával.',
      'Add hozzá a kivitelezési veszteséget (5-10%).',
      'Határozd meg a szükséges cement (zsák) és sóder (tonna) mennyiségét.',
    ],
    gyakorlatiPelda: {
      title: '36 méter hosszú, 50 cm széles és 80 cm mély sávalap kiöntése (8% ráhagyással)',
      steps: [
        'Nettó térfogat: V = 36m × 0.5m × 0.8m = 14.4 m³',
        'Bruttó betonigény (8% ráhagyással): 14.4 m³ × 1.08 = 15.55 m³',
        'Helyszíni keverésnél: kb. 200 zsák 25kg cement és 28.7 tonna sóder.',
      ],
      result: 'Rendelendő betonmennyiség: 15.6 m³ (kb. 2 mixerszerelvény)',
    },
    ellenorzes: 'Hasonlítsd össze az alapterülettel: egy átlagos sávalap térfogata m³-ben általában az épület alapterületének 15-25%-a körül mozog.',
    gyakoriHibak: [
      'Az egyenetlen kiásás miatti plusz betonszükséglet figyelmen kívül hagyása.',
      'A földtömörödési veszteség kihagyása a rendelésnél.',
      'A sarkok kétszeres beleszámítása a sávhosszba.',
    ],
    gyakorlatiMegjegyzes: 'Gödörásás után célszerű azonnal kiönteni a betont, megelőzve a szél beomlását és a meder átázását.',
    kapcsolodoSzamitasok: ['Lemezalap betonszükségletének számítása', 'Geometriai testek térfogatának kiszámítása', 'Anyagok sűrűsége és halmazsűrűsége'],
    calculatorTab: 'concrete',
  },
  {
    id: 'pitagorasz',
    categoryId: 'geometria',
    title: 'Pitagorasz-tétel és derékszög kitűzése (3-4-5)',
    shortDesc: 'Derékszögű háromszögek oldalainak számítása és építési derékszögek ellenőrzése.',
    level: 'Alap',
    miEz: 'A Pitagorasz-tétel kimondja, hogy derékszögű háromszögben a két befogó négyzeteinek összege egyenlő az átfogó négyzetével (a² + b² = c²).',
    mireHasznaljuk: 'Alaprajzok kitűzésénél, falak csatlakozási derékszögének ellenőrzésénél és tetőszarufák átlójának kiszámításánál.',
    szuksegesAdatok: ['a befogó hossza (m)', 'b befogó hossza (m)'],
    keplet: 'c = √(a² + b²)',
    jelolesek: [
      { symbol: 'a', name: 'Első befogó' },
      { symbol: 'b', name: 'Második befogó' },
      { symbol: 'c', name: 'Átfogó (átló)' },
    ],
    lepesek: [
      'Mérj ki az egyik fal mentén 3 métert (vagy 30 cm-t).',
      'Mérj ki a rá merőleges fal mentén 4 métert (vagy 40 cm-t).',
      'Ha a két végpont közötti átló pontosan 5 méter (vagy 50 cm), a sarok tökéletesen derékszögű.',
    ],
    gyakorlatiPelda: {
      title: '4m x 3m helyiség derékszögű átlójának ellenőrzése',
      steps: ['a² + b² = 3² + 4² = 9 + 16 = 25', 'c = √25 = 5 méter'],
      result: 'Az átlónak pontosan 5.00 méternek kell lennie.',
    },
    ellenorzes: 'Kisebb helyiségekben 3-4-5 helyett a 60cm-80cm-100cm arány is használható.',
    gyakoriHibak: ['Nem feszes mérőszalag használata.', 'Ferde kitűzés pontatlan sarokpontról.'],
    gyakorlatiMegjegyzes: 'Minden alapszedésnél kétszer ellenőrizd az átlókat: téglalap alaprajznál a két átlónak milliméterre egyenlőnek kell lennie!',
    kapcsolodoSzamitasok: ['Síkidomok területe és kerülete', 'Szarufahossz számítása dőlésszögből és fesztávból', 'Lépcsőfok méretezése (2m + sz = 60..64 cm)'],
  },
  {
    id: 'u-ertek',
    categoryId: 'halado',
    title: 'Rétegrendi U-érték és Hőellenállás számítása',
    shortDesc: 'Szerkezetek hőátbocsátási tényezőjének (U) kiszámítása és energetikai jogszabályi megfelelősége.',
    level: 'Haladó',
    miEz: 'Az U-érték (W/m²K) megmutatja, hogy mekkora hőteljesítmény áramlik át 1 m² felületű szerkezeten 1 Kelvin hőmérséklet-különbség hatására. Minél alacsonyabb az U-érték, annál jobb a szerkezet hőszigetelése.',
    mireHasznaljuk: 'Homlokzati falak, födémek és tetők energetikai méretezésénél a TNM 7/2006 (V. 24.) (U <= 0.24 W/m²K) jogszabályi előírások teljesítéséhez.',
    szuksegesAdatok: ['Egyes rétegek vastagsága (d, méterben)', 'Egyes rétegek hővezetési tényezője (λ, W/mK)'],
    keplet: 'R = d / λ,   U = 1 / (R_si + ΣR + R_se)',
    jelolesek: [
      { symbol: 'R', name: 'Hőellenállás (m²K/W)' },
      { symbol: 'd', name: 'Rétegvastagság (m)' },
      { symbol: 'λ', name: 'Hővezetési tényező (W/mK)' },
      { symbol: 'U', name: 'Hőátbocsátási tényező (W/m²K)' },
    ],
    lepesek: [
      'Számítsd ki minden réteg R értékét (R = d / λ).',
      'Add össze a rétegek R értékeit a felületi hőátadási ellenállásokkal (Rsi + ΣR + Rse).',
      'Az U-érték az eredő R érték reciproka (1 / R).',
    ],
    gyakorlatiPelda: {
      title: '30 cm B30 téglafal + 15 cm Grafitos polisztirol hőszigetelés',
      steps: [
        'Tégla R: 0.30m / 0.50 W/mK = 0.60 m²K/W',
        'Grafitos EPS R: 0.15m / 0.031 W/mK = 4.84 m²K/W',
        'Eredő R: 0.13 + 0.60 + 4.84 + 0.04 = 5.61 m²K/W',
        'U-érték: U = 1 / 5.61 = 0.178 W/m²K',
      ],
      result: 'U = 0.18 W/m²K (MEGFELELT a TNM 7/2006 (V. 24.) 0.24 előírásnak!)',
    },
    ellenorzes: 'Ha a hőszigetelés vastagságát duplázod, az R érték nő, az U-érték pedig csökken.',
    gyakoriHibak: ['Rétegvastagság centiméterben hagyása méter helyett a képletben.', 'A vakolati rétegek kihagyása.'],
    gyakorlatiMegjegyzes: 'A hőszigetelésnél a dübelezésnél és a hőhidaknál mindig 10-15%-os U-érték romlással érdemes számolni a valóságban.',
    kapcsolodoSzamitasok: ['Homlokzati hőszigetelő táblák és dübelek száma', 'Falazóanyag és tégla darabszám számítása'],
    calculatorTab: 'insulation',
  },
  {
    id: 'szazalek',
    categoryId: 'alapok',
    title: 'Százalékszámítás és vágási ráhagyás',
    shortDesc: 'Alapvető százalékszámítási műveletek az építőipari vágási és tömörödési veszteségek kezelésére.',
    level: 'Alap',
    miEz: 'A százalékszámítás az építőiparban a nettó szükséglet bruttó rendelési mennyiséggé alakításának legfontosabb eszköze.',
    mireHasznaljuk: 'Burkolólapok, téglák, gipszkarton táblák és beton vágási veszteségének kísérésére.',
    szuksegesAdatok: ['Nettó mennyiség (A)', 'Százalékos ráhagyás (p%)'],
    keplet: 'B = A × (1 + p / 100)',
    jelolesek: [
      { symbol: 'A', name: 'Nettó mennyiség' },
      { symbol: 'p', name: 'Ráhagyási százalék (%)' },
      { symbol: 'B', name: 'Bruttó rendelési mennyiség' },
    ],
    lepesek: [
      'Határozd meg a nettó burkolandó vagy beépítendő felületet.',
      'Válaszd ki a szakmailag indokolt ráhagyási százalékot (átlós burkolásnál pl. 10-15%).',
      'Szorozd meg a nettó értéket az (1 + p/100) tényezővel.',
    ],
    gyakorlatiPelda: {
      title: '40 m² nettó felületű csempézés 10% vágási veszteséggel',
      steps: ['B = 40 × (1 + 10/100) = 40 × 1.10 = 44 m²'],
      result: 'Rendelendő csempe: 44 m²',
    },
    ellenorzes: 'A bruttó értéknek mindig nagyobbnak kell lennie a nettó értéknél.',
    gyakoriHibak: ['Bruttó értékből való hibás visszaszámolás.', 'Átlós rakási minta esetén a túl kicsi ráhagyás.'],
    gyakorlatiMegjegyzes: 'Tartalékolj mindig 1-2 doboz csempét a későbbi javításokhoz a gyártási sorozat egyezősége miatt!',
    kapcsolodoSzamitasok: ['Hidegburkolat és csemperagasztó igénye', 'Rendelési mennyiség és kerekítési szabályok'],
  },
  {
    id: 'terulet',
    categoryId: 'geometria',
    title: 'Síkidomok területe és kerülete',
    shortDesc: 'Téglalap, háromszög, trapéz és kör alaprajzok területszámítása.',
    level: 'Alap',
    miEz: 'A felületszámítás az építészet alapja, amely megadja az alapterületet, falkéreg felületét vagy burkolandó zónákat.',
    mireHasznaljuk: 'Festék, vakolat, burkolat, szigetelés és aljzatbeton mennyiségi kiírásához.',
    szuksegesAdatok: ['Hosszúsági méretek (m)'],
    keplet: 'A_téglalap = a × b,   A_kör = π × r²',
    jelolesek: [
      { symbol: 'a', name: 'Hosszúság' },
      { symbol: 'b', name: 'Szélesség' },
      { symbol: 'r', name: 'Sugár' },
    ],
    lepesek: [
      'Bontsd fel az összetett alaprajzot egyszerű téglalapokra és háromszögekre.',
      'Számítsd ki az egyes idomok területeit.',
      'Add össze a területeket a teljes felülethez.',
    ],
    gyakorlatiPelda: {
      title: 'L-alakú szoba területe (5m x 4m szekció + 3m x 2m beugró)',
      steps: ['A1 = 5 × 4 = 20 m²', 'A2 = 3 × 2 = 6 m²', 'A_összes = 20 + 6 = 26 m²'],
      result: 'Alapterület: 26 m²',
    },
    ellenorzes: 'Ellenőrizd a befoglaló téglalap területével: a kapott eredmény nem lehet nagyobb annál.',
    gyakoriHibak: ['Méretek keverése (mm és cm m-re való átváltása nélkül).'],
    gyakorlatiMegjegyzes: 'Méréskor használj lézeres távolságmérőt a falak párhuzamossági hibáinak azonnali feltárására.',
    kapcsolodoSzamitasok: ['Pitagorasz-tétel', 'Testek térfogatának kiszámítása'],
  },
  {
    id: 'falazat-tegla',
    categoryId: 'anyag',
    title: 'Falazóanyag és tégla darabszám számítása',
    shortDesc: 'Falfelületek nettó téglaszükségletének és raklapszámának meghatározása nyíláslevonással.',
    level: 'Középhaladó',
    miEz: 'A falazás anyagszükséglet-számítása a bruttó falfelületből levonja az ajtók és ablakok területét, majd a m²-enkénti téglaszámmal megadja a rendelendő darabszámot.',
    mireHasznaljuk: 'Porotherm, Ytong vagy B30 téglafalak anyagkiírásához és raklaprendeléshez.',
    szuksegesAdatok: ['Fal hossza (L, m)', 'Fal magassága (H, m)', 'Nyílászárók felülete (A_nyílás, m²)', 'Tégla igény (db/m²)'],
    keplet: 'N_tégla = (L × H - A_nyílás) × n_db/m2 × 1.05',
    jelolesek: [
      { symbol: 'L', name: 'Fal hossza' },
      { symbol: 'H', name: 'Fal magassága' },
      { symbol: 'n', name: 'Téglaigény (db/m²)' },
    ],
    lepesek: [
      'Kiszámítjuk a bruttó falfelületet.',
      'Levonjuk az ablakok és ajtók felületét.',
      'Megszorozzuk az 1 m²-re jutó téglaszámmal (pl. Porotherm 30 N+F esetén 16 db/m²).',
      'Hozzáadunk 5% törési és vágási veszteséget.',
    ],
    gyakorlatiPelda: {
      title: '12m x 2.8m Porotherm 30 N+F fal (két 1.5m x 1.5m ablakkal)',
      steps: [
        'Bruttó felület: 12 × 2.8 = 33.6 m²',
        'Nyílás levonás: 2 × (1.5 × 1.5) = 4.5 m²',
        'Nettó felület: 33.6 - 4.5 = 29.1 m²',
        'Téglaszám (16 db/m² + 5%): 29.1 × 16 × 1.05 = 489 db',
        'Raklapszám (80 db/raklap): 489 / 80 = 6.11 -> 7 raklap',
      ],
      result: 'Rendelendő: 7 raklap (560 db tégla)',
    },
    ellenorzes: 'Csekkold a raklap kerekítést: fél raklapot ritkán szállítanak ki a gyárak.',
    gyakoriHibak: ['A nyílások feletti áthidalók helyének kétszeres levonása.', 'A törési veszteség elhagyása.'],
    gyakorlatiMegjegyzes: 'A szárazon fektetett vékonyrétegű ragasztóhabarcsos tégláknál lényegesen kisebb a habarcsigény!',
    kapcsolodoSzamitasok: ['Falazóhabarcs és vakolat zsákigényének számítása', 'Sávalap betonszükségletének számítása'],
    calculatorTab: 'masonry',
  },
  {
    id: 'burkolat-lap',
    categoryId: 'anyag',
    title: 'Hidegburkolat és csemperagasztó igénye',
    shortDesc: 'Padló- és fali csempék, csemperagasztó és fugázóanyag pontos kiszámítása.',
    level: 'Középhaladó',
    miEz: 'A burkolási anyagszükséglet megadja a felület nettó mérete alapján szükséges burkolólap dobozszámot és ragasztómennyiséget.',
    mireHasznaljuk: 'Fürdőszobák, konyhák és teraszok burkolási anyagrendeléséhez.',
    szuksegesAdatok: ['Burkolandó felület (A, m²)', 'Lapméret (cm)', 'Vágási mintázat (hálós vagy átlós)'],
    keplet: 'A_bruttó = A_nettó × (1 + v%),   m_ragasztó = A_nettó × k_kg/m2',
    jelolesek: [
      { symbol: 'A', name: 'Felület (m²)' },
      { symbol: 'v', name: 'Vágási veszteség (10-15%)' },
      { symbol: 'k', name: 'Ragasztó anyagszükséglet (kg/m²)' },
    ],
    lepesek: [
      'Számítsd ki a nettó burkolandó aljzat- és falfelületet.',
      'Számolj hálós rakásnál 10%, átlós vagy kötésben rakásnál 15% veszteséggel.',
      'Határozd meg a ragasztóigényt (60x60 cm lapoknál kb. 4.8 kg/m², azaz 25kg zsák / 5m²).',
    ],
    gyakorlatiPelda: {
      title: '25 m² alapterület 60x60 cm-es greslapokkal',
      steps: [
        'Bruttó lapigény (10% veszteséggel): 25 × 1.10 = 27.5 m²',
        'Csemperagasztó (4.8 kg/m²): 25 × 4.8 = 120 kg',
        '25 kg-os zsákok száma: 120 / 25 = 4.8 -> 5 zsák',
        'Fugázó (0.4 kg/m²): 25 × 0.4 = 10 kg (2 vödör)',
      ],
      result: 'Rendelendő: 28 m² lap, 5 zsák C2TE ragasztó, 10 kg fugázó',
    },
    ellenorzes: 'Nagy lapoknál (60x60 felett) kétoldali ragasztást kell alkalmazni, ami 20-30%-kal növeli a ragasztóigényt!',
    gyakoriHibak: ['Az aljzatkiegyenlítés elhagyása miatti túlzott ragasztófelhasználás.', 'Kevés tartalék lap vásárlása.'],
    gyakorlatiMegjegyzes: 'Mindig ellenőrizd a dobozokon a gyártási kód azonosítót (Tone / Caliber)!',
    kapcsolodoSzamitasok: ['Százalékszámítás és vágási ráhagyás', 'Síkidomok területe és kerülete'],
    calculatorTab: 'tiling',
  },
  {
    id: 'gipszkarton-tabla',
    categoryId: 'anyag',
    title: 'Gipszkarton tábla és profil szükséglet',
    shortDesc: 'Gipszkarton válaszfalak és álmennyezetek táblaszámának, CW/UW profiljainak és csavarjainak kiszámítása.',
    level: 'Középhaladó',
    miEz: 'A gipszkartonozási anyagszámítás megadja a borítási felületből a táblák, a vázprofilok, a függesztők és a rögzítőelemek mennyiségét.',
    mireHasznaljuk: 'Szárazépítészeti válaszfalak, tetőtér-beépítések és álmennyezetek kiírásához.',
    szuksegesAdatok: ['Szerkezet felülete (A, m²)', 'Borítási rétegszám (1 vagy 2 réteg)', 'Karton típus (RB normál, RBI vízálló, RF tűzgátló)'],
    keplet: 'N_tábla = ⌈(A × n_réteg × 1.05) / 2.4⌉',
    jelolesek: [
      { symbol: 'A', name: 'Felület (m²)' },
      { symbol: 'n', name: 'Rétegszám' },
    ],
    lepesek: [
      'Kiszámítjuk a szerkezet nettó felületét.',
      'Kétrétegű borításnál megszorozzuk 2-vel.',
      'Kiszámítjuk a keretprofilokat (UW/UD = kerület × 1.2) és vázprofilokat (CW/CD = felület × 2.8 fm/m²).',
      'Kiszámítjuk a csavarigényt (18 db/m²).',
    ],
    gyakorlatiPelda: {
      title: '15 m² kétrétegű RB gipszkarton válaszfal (L=5m, H=3m)',
      steps: [
        'Karton felület (2 réteg): 15m² × 2 × 1.05 = 31.5 m²',
        'Táblaszám (120x200cm = 2.4m²): 31.5 / 2.4 = 13.1 -> 14 tábla',
        'UW keretprofil: 2 × (5 + 3) × 1.2 = 19.2 fm (7 szál 3m-es)',
        'CW vázprofil: 15 × 2.8 = 42 fm (14 szál 3m-es)',
        'TN 25 csavar: 15 × 18 = 270 db',
      ],
      result: 'Rendelendő: 14 tábla RB12.5 gipszkarton, 7 szál UW75, 14 szál CW75, 1 doboz csavar',
    },
    ellenorzes: 'Fürdőszobába és vizes helyiségbe kizárólag zöld impregnált (RBI) gipszkarton táblát építs be!',
    gyakoriHibak: ['A profilok 60 cm-es tengelytávolságának megszegése.', 'Hézagolószalag elhagyása a illesztéseknél.'],
    gyakorlatiMegjegyzes: 'Válaszfalaknál a hangszigetelés érdekében a profilok alá mindig ragassz szivacscsíkot!',
    kapcsolodoSzamitasok: ['Síkidomok területe és kerülete', 'Homlokzati hőszigetelő táblák és dübelek száma'],
    calculatorTab: 'drywall',
  },
  {
    id: 'teto-felulet',
    categoryId: 'anyag',
    title: 'Tetőszerkezet felülete és cserépigény',
    shortDesc: 'Tető felületének kiszámítása a hajlásszögből, cserép-, léc- és fóliaigény meghatározásával.',
    level: 'Középhaladó',
    miEz: 'A tetőszámítás a vízszintes alapterületből a dőlésszög korrekciós tényezőjével határozza meg a valós tetősík felületét és az anyagszükségletet.',
    mireHasznaljuk: 'Magastetők cserépezésének, lécezésének és páraáteresztő fóliázásának méretezéséhez.',
    szuksegesAdatok: ['Alapterület vetülete (A_vetület, m²)', 'Tető hajlásszöge (α, fok)', 'Cserépigény (db/m²)'],
    keplet: 'A_tető = (A_vetület / cos(α)) × 1.1',
    jelolesek: [
      { symbol: 'α', name: 'Tető dőlésszöge' },
      { symbol: 'cos(α)', name: 'Dőlésszög korrekciós tényező' },
    ],
    lepesek: [
      'Határozd meg a tető vízszintes vetületi alapterületét.',
      'Oszd el a dőlésszög koszinuszával (pl. 35°-nál cos(35°) = 0.819).',
      'Számítsd ki a cserepek számát (átlagos cserépnél kb. 10.5 db/m²).',
      'Számítsd ki a tetőlécet (3.2 fm/m²) és a fóliát (1.15-szörös szorzó).',
    ],
    gyakorlatiPelda: {
      title: '100 m² vetületű nyeregtető 35°-os dőlésszöggel',
      steps: [
        'Valós tetőfelület: 100 / 0.819 × 1.10 = 134.3 m²',
        'Cserépigény (10.5 db/m² + 6%): 134.3 × 10.5 × 1.06 = 1495 db',
        'Tetőléc (3.2 fm/m²): 134.3 × 3.2 = 430 fm',
        'Páraáteresztő fólia (1.15): 134.3 × 1.15 = 154.4 m² (2 tekercs 75m²)',
      ],
      result: 'Rendelendő: 1495 db cserép, 430 fm 3x5-ös léc, 2 tekercs fólia',
    },
    ellenorzes: 'Minél meredekebb a tető, annál nagyobb a korrekciós szorzó és a szükséges cserépszámozás.',
    gyakoriHibak: ['A vápák és élgerincek miatti plusz cserépvágási veszteség kihagyása.', 'Ellenléc kihagyása a átszellőztetett légrésből.'],
    gyakorlatiMegjegyzes: 'Alacsony hajlásszögnél (20° alatt) különösen figyelj a vízhatlan alátéthéjazat és a csatorna lejtésére!',
    kapcsolodoSzamitasok: ['Pitagorasz-tétel', 'Lejtés és szintkülönbség'],
    calculatorTab: 'roofing',
  },
  {
    id: 'lepco-geometria',
    categoryId: 'szerkezet',
    title: 'Lépcsőfok méretezése (2m + sz = 60..64 cm)',
    shortDesc: 'Kényelmes és biztonságos lépcsőfok-magasság és fellépési szélesség kiszámítása.',
    level: 'Haladó',
    miEz: 'A lépcsőméretezés a megmászandó szintkülönbség alapján határozza meg a lépcsőfokok számát, magasságát (m) és belépési szélességét (sz) az ergonómiai alapképlet (2m + sz = 62 cm) segítségével.',
    mireHasznaljuk: 'Belső és külső lépcsők, monolit beton és szerkezeti lépcsők tervezéséhez.',
    szuksegesAdatok: ['Szintkülönbség (H, cm)', 'Lépcsőkar rendelkezésre álló hossza (L, cm)'],
    keplet: '2m + sz = 60..64 cm,   N_fok = H / m',
    jelolesek: [
      { symbol: 'm', name: 'Lépcsőfok magassága (cm)' },
      { symbol: 'sz', name: 'Lépcsőfok szélessége / belépője (cm)' },
      { symbol: 'H', name: 'Szintkülönbség (cm)' },
    ],
    lepesek: [
      'Oszd el a teljes H szintkülönbséget a kívánt lépcsőfok-magassággal (pl. ideálisan m = 17 cm).',
      'Kerekítsd az eredményt a legközelebbi egész fokszámra (N).',
      'Számítsd ki a pontos magasságot: m = H / N.',
      'Alkalmazd a 2m + sz = 62 cm képletet a belépőszélesség kiszámításához: sz = 62 - 2m.',
    ],
    gyakorlatiPelda: {
      title: '280 cm szintkülönbségű emeleti lépcső méretezése',
      steps: [
        'Fokszám: 280 / 17 = 16.47 -> 16 fok',
        'Pontos fokmagasság: m = 280 / 16 = 17.5 cm',
        'Belépőszélesség: sz = 62 - (2 × 17.5) = 62 - 35 = 27 cm',
        'Lépcsőkar hossza: 15 belépő × 27 cm = 405 cm',
      ],
      result: 'Lépcső paraméterei: 16 fok, 17.5 cm magasság, 27 cm belépő',
    },
    ellenorzes: 'Csekkold az ergonómiát: 2m + sz értékének szigorúan 60 és 64 cm közé kell esnie!',
    gyakoriHibak: ['Az utolsó fellépőnél a kész padlóburkolat vastagságának elfelejtése.', 'Különböző magasságú lépcsőfokok kivitelezése.'],
    gyakorlatiMegjegyzes: 'Családi házban a legkényelmesebb lépcsőfok magasság 16.5-17.5 cm között van. 18 cm felett a lépcső meredekké és fárasztóvá válik!',
    kapcsolodoSzamitasok: ['Sávalap betonszükséglete', 'Pitagorasz-tétel'],
  },
  {
    id: 'mertkegysegek',
    categoryId: 'alapok',
    title: 'Építőipari mértékegységek és átváltások',
    shortDesc: 'Hosszúság, felület, térfogat és tömeg mértékegységeinek pontos átváltása (m³, liter, tonna, kg, fm).',
    level: 'Alap',
    miEz: 'Az építőipari mértékegységek a tervezési és kivitelezési anyagkiírások közös nyelve.',
    mireHasznaljuk: 'Sóder, beton, vízigény és folyóméteres anyagok pontos megrendeléséhez és helyszíni átvételéhez.',
    szuksegesAdatok: ['Mérési érték (A)', 'Kiindulási mértékegység', 'Cél mértékegység'],
    keplet: '1 m³ = 1000 liter,   1 tonna = 1000 kg,   1 m² = 100 dm² = 10000 cm²',
    jelolesek: [
      { symbol: 'm³', name: 'Köbméter (térfogat)' },
      { symbol: 'l', name: 'Liter (folyadék/térfogat)' },
      { symbol: 't', name: 'Tonna (tömeg)' },
      { symbol: 'kg', name: 'Kilogramm (tömeg)' },
      { symbol: 'fm', name: 'Folyóméter (hosszúság)' },
    ],
    lepesek: [
      'Azonosítsd a mértékegység szorzóit (1 m = 10 dm = 100 cm = 1000 mm).',
      'Térfogat esetén köbre emeld a szorzót (1 m³ = 10³ dm³ = 1000 liter).',
      'Átváltáskor oszd vagy szorozd meg az értéket a megfelelő nagyságrendi szorzóval.',
    ],
    gyakorlatiPelda: {
      title: '2.5 m³ beton helyszíni keverése - hány liter víz és hány tonna sóder szükséges?',
      steps: [
        'Térfogat literben: 2.5 m³ × 1000 = 2500 liter',
        'Sóder tömege (1.85 t/m³): 2.5 × 1.85 = 4.625 tonna (4625 kg)',
      ],
      result: 'Szükséges: 4.63 tonna sóder és 2500 liter vízi kapacitás',
    },
    ellenorzes: 'Ne keverd össze a folyómétert (fm) a négyzetméterrel (m²) a profilok és a szegőlécek megrendelésénél!',
    gyakoriHibak: ['Centiméterben mért adatok köbre emelésének elfelejtése.', 'Liter és m³ keverése a folyékony adalékszereknél.'],
    gyakorlatiMegjegyzes: 'A sóder és a homok nedves állapotban nehezebb, mint szárazon: 1 m³ nedves sóder akár 1.95 tonna is lehet!',
    kapcsolodoSzamitasok: ['Anyagok sűrűsége és halmazsűrűsége', 'Százalékszámítás és vágási ráhagyás'],
  },
  {
    id: 'suruseg',
    categoryId: 'alapok',
    title: 'Anyagok sűrűsége és halmazsűrűsége',
    shortDesc: 'A legfontosabb építőanyagok (beton, sóder, acél, tégla, fa) fajsúlya és szállítási tömegének számítása.',
    level: 'Alap',
    miEz: 'A sűrűség (ρ) az anyag egységnyi térfogatára jutó tömege (kg/m³ vagy t/m³).',
    mireHasznaljuk: 'Födémterhelés, tehergépkocsi szállítási teherbírás és daruzási kapacitás méretezésénél.',
    szuksegesAdatok: ['Térfogat (V, m³)', 'Anyagsűrűség (ρ, kg/m³)'],
    keplet: 'm = V × ρ',
    jelolesek: [
      { symbol: 'm', name: 'Tömeg (kg vagy tonna)' },
      { symbol: 'V', name: 'Térfogat (m³)' },
      { symbol: 'ρ', name: 'Sűrűség (kg/m³)' },
    ],
    lepesek: [
      'Keresd ki az építőanyag sűrűségét (Vasbeton: 2500 kg/m³, Kavics: 1850 kg/m³, Acél: 7850 kg/m³).',
      'Szorozd meg a térfogatot a sűrűséggel.',
      'Konvertáld át tonnára (osztás 1000-rel).',
    ],
    gyakorlatiPelda: {
      title: '6 m³ friss frissbeton szállítása egy mixer autóval',
      steps: [
        'C20/25 frissbeton sűrűsége: 2400 kg/m³',
        'Tömeg: 6 m³ × 2400 kg/m³ = 14400 kg = 14.4 tonna',
      ],
      result: 'A beton rakomány tömege 14.4 tonna (az autó önsúlyával együtt kb. 26 tonna összsúly).',
    },
    ellenorzes: 'A laza halmazsűrűség (pl. ömlesztett sóder) mindig kisebb, mint a tömörített sűrűség.',
    gyakoriHibak: ['Teherautók túlterhelése a nedves sóder és föld súlyának alulbecslése miatt.'],
    gyakorlatiMegjegyzes: 'Tengelyterheléskor mindig számolj a gépjármű önsúlyával is a behajtási engedélyek megszerzésekor!',
    kapcsolodoSzamitasok: ['Építőipari mértékegységek és átváltások', 'Földmunka és munkagödör kiemelési térfogat'],
  },
  {
    id: 'terfogat',
    categoryId: 'geometria',
    title: 'Geometriai testek térfogatának kiszámítása',
    shortDesc: 'Hasáb, henger, gúla és csonkagúla térfogatának kiszámítása építési szerkezeteknél.',
    level: 'Alap',
    miEz: 'A térfogatszámítás megadja a háromdimenziós szerkezetek belső kapacitását vagy az anyagkitöltés mértékét.',
    mireHasznaljuk: 'Pillérek, henger alakú kútalapok, földtöltések és tartályok méretezéséhez.',
    szuksegesAdatok: ['Alapterület (A, m²)', 'Magasság (h, m)'],
    keplet: 'V_hasáb = A × h,   V_henger = π × r² × h',
    jelolesek: [
      { symbol: 'V', name: 'Térfogat (m³)' },
      { symbol: 'A', name: 'Alapterület (m²)' },
      { symbol: 'h', name: 'Magasság (m)' },
      { symbol: 'r', name: 'Henger sugara (m)' },
    ],
    lepesek: [
      'Számítsd ki a test keresztmetszeti alapterületét (A).',
      'Szorozd meg a test magasságával (h).',
      'Kúp vagy gúla esetén oszd el 3-mal.',
    ],
    gyakorlatiPelda: {
      title: '40 cm átmérőjű, 3 méter mély fúrt betonpillér térfogata',
      steps: [
        'Sugár r = 0.20 m',
        'Alapterület A = π × (0.20)² = 3.1416 × 0.04 = 0.1257 m²',
        'Térfogat V = 0.1257 m² × 3 m = 0.377 m³',
      ],
      result: 'Egy pillér betonszükséglete: 0.38 m³ (10 pillérnél 3.8 m³)',
    },
    ellenorzes: 'Henger alakú szerkezetnél az átmérő felével (sugár) kell számolni, nem az átmérővel!',
    gyakoriHibak: ['Sugár és átmérő összekeverése a képletben.'],
    gyakorlatiMegjegyzes: 'Fúrt cölöpöknél a furat falának beomlása miatt 15-20% plusz betonfogyasztásra kell felkészülni.',
    kapcsolodoSzamitasok: ['Síkidomok területe és kerülete', 'Sávalap betonszükséglete'],
  },
  {
    id: 'lejtes',
    categoryId: 'geometria',
    title: 'Lejtés és szintkülönbség számítása (% és fok)',
    shortDesc: 'Csatornák, teraszok, kocsibeállók és tetők lejtésének kiszámítása (% és fok átszámítással).',
    level: 'Középhaladó',
    miEz: 'A lejtés a függőleges szintkülönbség (H) és a vízszintes hossz (L) hányadosa százalékban kifejezve (i% = H / L × 100).',
    mireHasznaljuk: 'Vízelvezetéshez (terasz lejtés 2%, csatornázás 1-2%), gépkocsi behajtókhoz (max 15%) és tetőhajlásszögekhez.',
    szuksegesAdatok: ['Szintkülönbség (H, cm)', 'Vízszintes hossz (L, m)'],
    keplet: 'i% = (H / (L × 100)) × 100,   H_cm = L_m × i%',
    jelolesek: [
      { symbol: 'i%', name: 'Lejtés százalékban (%)' },
      { symbol: 'H', name: 'Szintkülönbség (cm)' },
      { symbol: 'L', name: 'Vízszintes távolság (m)' },
    ],
    lepesek: [
      'Mérd ki a vízszintes távolságot méterben.',
      'Szorozd meg a kívánt lejtési százalékkal.',
      'Megkapod a szükséges szintkülönbséget centiméterben.',
    ],
    gyakorlatiPelda: {
      title: '6 méter hosszú terasz lejtésének kialakítása 2%-os vízelvezetéssel',
      steps: [
        'Vízszintes hossz: 6 méter',
        'Szükséges lejtés: 2%',
        'Szintkülönbség: 6 m × 2 cm/m = 12 cm',
      ],
      result: 'A terasz külső szélének 12 cm-rel alacsonyabban kell lennie a fal tövénél.',
    },
    ellenorzes: 'A túl kis lejtés (1% alatt terasznál) megállítja a vizet, a túl nagy lejtés (3% felett) kényelmetlen bútorozást okoz.',
    gyakoriHibak: ['Százalék és fok összekeverése (a 100%-os lejtés 45°-os dőlésszögnek felel meg!).'],
    gyakorlatiMegjegyzes: 'Csatornacsöveknél a túlzott lejtés (3% felett) lerontja a tisztítóhatást, mert a víz gyorsabban lefolyik, mint a szilárd anyag!',
    kapcsolodoSzamitasok: ['Tetőszerkezet felülete és cserépigény', 'Pitagorasz-tétel'],
  },
  {
    id: 'foldmunka-godor',
    categoryId: 'szerkezet',
    title: 'Földmunka és munkagödör kiemelési térfogat',
    shortDesc: 'Tereprendezési földtömeg, munkagödör rézsűs kiemelésének és laza föld duzzadásának számítása.',
    level: 'Középhaladó',
    miEz: 'A földmunkaszámítás a tömör termett talaj kiemelési térfogatát és annak lazulási szorzóját (1.2-1.3) határozza meg elszállításhoz.',
    mireHasznaljuk: 'Pincegödrök, alapszedés, medencék kiásási földtömegének és konténerigényének kiszámításához.',
    szuksegesAdatok: ['Gödör hossza (L, m)', 'Gödör szélessége (b, m)', 'Mélység (h, m)', 'Talaj lazulási tényező (k, pl. 1.25)'],
    keplet: 'V_termett = L × b × h,   V_laza = V_termett × k_lazulás',
    jelolesek: [
      { symbol: 'V_termett', name: 'Termett földtömeg (m³)' },
      { symbol: 'V_laza', name: 'Elszállítandó laza földtömeg (m³)' },
      { symbol: 'k', name: 'Lazulási tényező (1.25)' },
    ],
    lepesek: [
      'Kiszámítjuk a kiásandó gödör geometriai térfogatát.',
      'Megszorozzuk a talaj lazulási tényezőjével (közepes kötött talajnál 1.25).',
      'Meghatározzuk a szükséges 5 m³-es vagy 8 m³-es konténerek számát.',
    ],
    gyakorlatiPelda: {
      title: '10m x 8m alapterületű, 1.5m mély pincegödör kiásása',
      steps: [
        'Termett földtérfogat: 10m × 8m × 1.5m = 120 m³',
        'Laza földtömeg (25% lazulás): 120 m³ × 1.25 = 150 m³',
        'Konténerek száma (8 m³ konténer): 150 / 8 = 18.75 -> 19 konténer',
      ],
      result: 'Elszállítandó föld: 150 m³ laza föld (19 db 8m³-es konténer)',
    },
    ellenorzes: 'Rézsűs kiemelésnél a gödör felső szélessége nagyobb, mint az alja, ezért trapéz keresztmetszettel kell számolni.',
    gyakoriHibak: ['A talaj lazulási szorzójának elfelejtése, ami miatt kevés konténert rendelnek.'],
    gyakorlatiMegjegyzes: 'A humuszréteget (felső 20-30 cm) mindig külön depóniába gyűjtsd a későbbi kertépítéshez!',
    kapcsolodoSzamitasok: ['Sávalap betonszükségletének számítása', 'Anyagok sűrűsége és halmazsűrűsége'],
  },
  {
    id: 'rendelesi-mennyiseg',
    categoryId: 'mennyiseg',
    title: 'Rendelési mennyiség és kerekítési szabályok',
    shortDesc: 'Nettó anyagszükséglet átváltása rendelési egységekre (raklap, doboz, zsák, köbméter, szál) kerekítési és biztonsági szabályokkal.',
    level: 'Alap',
    miEz: 'A rendelési mennyiség kiszámítása a teoretikus nettó anyagszükséglet átváltása a kereskedelemben kapható legkisebb csomagolási vagy szállítási egységekre (pl. egész raklap, doboz, zsák, tábla, szál), felfelé kerekítéssel és biztonsági ráhagyással.',
    mireHasznaljuk: 'Építőanyagok megrendelésénél, logisztikai kiírásoknál és költségvetés-készítésnél, hogy elkerüljük az anyaghiány miatti leállást vagy a bontott csomagolási egységek miatti túlárazást.',
    szuksegesAdatok: ['Nettó anyagszükséglet (N, mértékegységben)', 'Csomagolási egység mérete (C, mértékegység/csomag)', 'Vágási és biztonsági ráhagyás (v%, pl. 5-15%)'],
    keplet: 'Bruttó csomagszám = ⌈ (N × (1 + v / 100)) / C ⌉',
    jelolesek: [
      { symbol: 'N', name: 'Nettó anyagszükséglet' },
      { symbol: 'v', name: 'Biztonsági és vágási ráhagyás (%)' },
      { symbol: 'C', name: 'Csomagolási egység kiszerelése (db/m²/m³/zsák/raklap)' },
      { symbol: '⌈ ⌉', name: 'Felfelé kerekítés a legközelebbi egész számra' },
    ],
    lepesek: [
      'Kiszámítjuk a nettó anyagszükségletet a műszaki méretek alapján.',
      'Hozzáadjuk a technológiai és vágási ráhagyási százalékot.',
      'Elosztjuk a kereskedelmi kiszerelés egységméretével.',
      'Az eredményt mindig felfelé kerekítjük a legközelebbi egész csomagolási egységre.',
    ],
    gyakorlatiPelda: {
      title: '42.5 m² csempézés rendelési dobozszámának meghatározása (1.44 m²/doboz, 10% vágási ráhagyás)',
      steps: [
        'Bruttó felület: 42.5 m² × 1.10 = 46.75 m²',
        'Csomagok száma: 46.75 / 1.44 = 32.46 doboz',
        'Felfelé kerekítés: ⌈32.46⌉ = 33 doboz',
        'Valós rendelendő felület: 33 × 1.44 = 47.52 m²',
      ],
      result: 'Rendelendő: 33 doboz csempe (47.52 m²)',
    },
    ellenorzes: 'A megrendelt mennyiség soha nem lehet kisebb a kiszámított bruttó szükségletnél; tört csomagolási egységet a tüzépek ritkán bontanak meg.',
    gyakoriHibak: [
      'Lefelé kerekítés vagy matematikai kerekítés (pl. 32.2 doboznál 32-t rendelnek, ami anyaghiányhoz vezet).',
      'A gyári csomagolási bontatlansági szabályok figyelmen kívül hagyása.',
    ],
    gyakorlatiMegjegyzes: 'Raklapos árunál (tégla, zsalukő, térkő) a gyárak raklap-betétdíjat és használati díjat is felszámítanak, amit a költségvetésbe be kell építeni.',
    kapcsolodoSzamitasok: ['Százalékszámítás és vágási ráhagyás', 'Hidegburkolat és csemperagasztó igénye', 'Falazóanyag és tégla darabszám számítása'],
  },
  {
    id: 'lemezalap-beton',
    categoryId: 'anyag',
    title: 'Lemezalap betonszükségletének számítása',
    shortDesc: 'Teljes felületű lemezalapok (vasbeton lemez) beton- és betonacél-szükségletének kiszámítása peremszegélyekkel és veszteséggel.',
    level: 'Középhaladó',
    miEz: 'A lemezalap az épület teljes alapterülete alatt húzódó, egyenletes teherelosztást biztosító monolit vasbeton szerkezet. Betonszükséglete a lemez alapterületének, vastagságának, a peremvastagításoknak és a tömörödési veszteségnek az összege.',
    mireHasznaljuk: 'Talajvíz- vagy gyenge teherbírású talaj esetén épülő családi házak, csarnokok és társasházak aljzat-alapozási betonigényének kiszámításához.',
    szuksegesAdatok: ['Lemez alapterülete (A, m²)', 'Lemezvastagság (h, méterben)', 'Perem- és belső sávvastagítások plusz térfogata (V_perem, m³)', 'Tömörödési és szállítási veszteség (v%, pl. 5-8%)'],
    keplet: 'V_bruttó = (A × h + V_perem) × (1 + v / 100)',
    jelolesek: [
      { symbol: 'V_bruttó', name: 'Beton rendelési térfogat (m³)' },
      { symbol: 'A', name: 'Lemez alapterülete (m²)' },
      { symbol: 'h', name: 'Lemez vastagsága (m)' },
      { symbol: 'V_perem', name: 'Perem- és gerendavastagítások térfogata (m³)' },
      { symbol: 'v', name: 'Veszteségi ráhagyás (%)' },
    ],
    lepesek: [
      'Kiszámítjuk a fő lemeztest nettó térfogatát (Alapterület × Vastagság).',
      'Hozzáadjuk a lemezperemeknél és teherhordó falak alatt futó vastagítások (sávok) plusz térfogatát.',
      'Alkalmazzuk az 5-8%-os tömörödési és pumpában maradó veszteségi tényezőt.',
      'Kiszámítjuk a szükséges mixerautók számát (7-8 m³/autó).',
    ],
    gyakorlatiPelda: {
      title: '120 m² alapterületű, 25 cm vastag lemezalap kiöntése 40m lemezperem vastagítással (0.3m x 0.3m) 6% ráhagyással',
      steps: [
        'Lemez alaptérfogat: 120 m² × 0.25 m = 30.0 m³',
        'Peremvastagítás: 40 m × (0.3 m × 0.3 m) = 3.6 m³',
        'Nettó térfogat összesen: 30.0 + 3.6 = 33.6 m³',
        'Bruttó betonigény (6% ráhagyással): 33.6 m³ × 1.06 = 35.62 m³',
      ],
      result: 'Rendelendő betonmennyiség: 36.0 m³ (kb. 5 mixerautó rakomány)',
    },
    ellenorzes: 'A lemezalap térfogata m³-ben 0.25-0.35-szöröse az alapterületnek; 100 m²-re átlagosan 25-35 m³ beton kell.',
    gyakoriHibak: [
      'A peremvastagítások és teherhordó falalapozási sávok kihagyása a területszorzatból.',
      'A szivattyúzás során a betonpumpa csővezetékében maradó 0.3-0.5 m³ beton figyelmen kívül hagyása.',
    ],
    gyakorlatiMegjegyzes: 'Lemezalapnál a betonozást egyenletes rétegben, vibrátoros tömörítéssel kell végezni, és meleg időben 7 napig nedvesen kell tartani a zsugorodási repedések elkerülésére.',
    kapcsolodoSzamitasok: ['Sávalap betonszükségletének számítása', 'Geometriai testek térfogatának kiszámítása', 'Anyagok sűrűsége és halmazsűrűsége'],
    calculatorTab: 'concrete',
  },
  {
    id: 'falazohabarcs-vakolat',
    categoryId: 'anyag',
    title: 'Falazóhabarcs és vakolat zsákigényének számítása',
    shortDesc: 'Falazási téglakötő habarcsok és beltéri/kültéri vakolatok szárazhabarcs zsákigényének kiszámítása rétegvastagság alapján.',
    level: 'Középhaladó',
    miEz: 'A falazóhabarcs és vakolatszükséglet a falazási felület és téglatípus habarcsigényének, vagy a vakolandó felület és rétegvastagság szárazhabarcs-fogyasztásának (kg/m²/mm) kiszámítása 25kg/40kg-os zsákokra vetítve.',
    mireHasznaljuk: 'Téglafalak építésénél, beltéri gépi vagy kézi mész-cement vakolásnál és kültéri homlokzati alapvakolatok megrendelésénél.',
    szuksegesAdatok: ['Falfelület (A, m²)', 'Vakolat vastagsága (d, mm) vagy falazóhabarcs normatíva (kg/m²)', 'Veszteség (v%, 5-10%)', 'Zsák kiszerelés (25 kg vagy 40 kg)'],
    keplet: 'M_összes = A × d × k_száraz × (1 + v / 100),   N_zsák = ⌈ M_összes / m_zsák ⌉',
    jelolesek: [
      { symbol: 'A', name: 'Felület (m²)' },
      { symbol: 'd', name: 'Vakolat vastagsága (mm)' },
      { symbol: 'k_száraz', name: 'Fajlagos szárazhabarcs igény (kb. 1.4 kg/m²/mm)' },
      { symbol: 'm_zsák', name: 'Zsák tömege (25 kg vagy 40 kg)' },
    ],
    lepesek: [
      'Kiszámítjuk a nettó vakolandó vagy falazandó felületet.',
      'Vakolásnál a rétegvastagság (mm) és a fajlagos anyagszükséglet (kb. 1.4-1.5 kg/m²/mm) szorzatát vesszük.',
      'Hozzáadjuk az 5-10%-os szóródási és keverési veszteséget.',
      'Elosztjuk a zsák tömegével és felfelé kerekítünk.',
    ],
    gyakorlatiPelda: {
      title: '85 m² beltéri téglafalfelület 15 mm vastag mész-cement vakolása 25kg-os zsákos vakolattal (8% veszteséggel)',
      steps: [
        'Nettó szárazvakolat igény (1.4 kg/m²/mm): 85 m² × 15 mm × 1.4 kg/m²/mm = 1785 kg',
        'Bruttó tömeg (8% ráhagyással): 1785 kg × 1.08 = 1927.8 kg',
        '25 kg-os zsákok száma: 1927.8 / 25 = 77.11 -> 78 zsák',
        'Raklapszám (40 zsák/raklap): 78 / 40 = 1.95 -> 2 raklap (80 zsák)',
      ],
      result: 'Rendelendő: 2 raklap (80 zsák 25kg-os vakolat)',
    },
    ellenorzes: 'Egy átlagos 15 mm vastag beltéri vakolat m²-enként kb. 21 kg szárazhabarcsot (közel 1 zsák 25kg-os anyagszükséglet) igényel.',
    gyakoriHibak: [
      'Az egyenetlen téglafelület és a mély fuga-beugrások miatti többlet-vakolatvastagság figyelmen kívül hagyása.',
      'Hagyományos mész-cement falazóhabarcs és a vékonyrétegű ragasztóhabarcs normáinak összekeverése.',
    ],
    gyakorlatiMegjegyzes: 'Nagyobb (200 m² feletti) vakolási munkáknál gazdaságosabb a gépi vakológéphez való silós vakolóanyag megrendelése a zsákolási hulladék elkerülésére.',
    kapcsolodoSzamitasok: ['Falazóanyag és tégla darabszám számítása', 'Hidegburkolat és csemperagasztó igénye', 'Rendelési mennyiség és kerekítési szabályok'],
    calculatorTab: 'masonry',
  },
  {
    id: 'homlokzati-hoszigetelo-tabla',
    categoryId: 'anyag',
    title: 'Homlokzati hőszigetelő táblák és dübelek száma',
    shortDesc: 'EPS/XPS/Kőzetgyapot hőszigetelő lapok, indítósínek, dübelek és ragasztóhabarcs szükségletének kiszámítása.',
    level: 'Középhaladó',
    miEz: 'A homlokzati hőszigetelő rendszer kiszámítása a homlokzat nettó felülete alapján határozza meg a hőszigetelő táblák (0.5 m²/tábla), a rendszerragasztó, az üvegszövet háló, az indítóprofilok és a rögzítő dübelek darabszámát.',
    mireHasznaljuk: 'Családi házak és társasházak utólagos vagy új építésű homlokzati hőszigetelési (ETICS/THR) anyagrendeléséhez.',
    szuksegesAdatok: ['Homlokzat felülete nyíláslevonással (A, m²)', 'Tábla mérete (0.5m x 1.0m = 0.5 m²)', 'Szigetelés vastagsága (cm)', 'Dübel sűrűség (db/m², pl. 6-8 db/m²)'],
    keplet: 'N_tábla = ⌈ (A × 1.08) / 0.5 ⌉,   N_dübel = ⌈ A × n_dübel × 1.05 ⌉',
    jelolesek: [
      { symbol: 'A', name: 'Nettó homlokzati felület (m²)' },
      { symbol: 'N_tábla', name: 'Hőszigetelő lapok száma (db)' },
      { symbol: 'N_dübel', name: 'Tányéros dübelek száma (db)' },
      { symbol: 'n_dübel', name: 'Dübelezési normatíva (6-8 db/m²)' },
    ],
    lepesek: [
      'Kiszámítjuk a homlokzat felületét és levonjuk a nyílászárókat.',
      'Hozzáadunk 8-10% vágási veszteséget (a sarkoknál lévő L-alakú beszabások miatt).',
      'Kiszámítjuk a 0.5 m²-es EPS táblák számát (vagy csomagok számát).',
      'Kiszámítjuk a ragasztóigényt (ragasztás + ágyazás: kb. 8-10 kg/m²), az üvegszövet hálót (1.15x szorzó) és a dübeleket.',
    ],
    gyakorlatiPelda: {
      title: '140 m² homlokzat szigetelése 15 cm-es Grafitos EPS lapokkal és 6 db/m² dübelezéssel',
      steps: [
        'Bruttó felület (8% vágási ráhagyás): 140 m² × 1.08 = 151.2 m²',
        'EPS táblaszám (0.5 m²/tábla): 151.2 / 0.5 = 302.4 -> 303 tábla',
        'EPS csomagszám (15 cm vastag lapból 2 tábla/csomag = 1 m²): 151.2 m² / 1 m² = 152 csomag',
        'Dübeligény (6 db/m² + 5%): 140 × 6 × 1.05 = 882 db (9 doboz 100 db-os)',
        'Ragasztóhabarcs (9 kg/m²): 140 × 9 = 1260 kg (51 zsák 25kg)',
      ],
      result: 'Rendelendő: 152 csomag EPS lap, 9 doboz dübel, 51 zsák ragasztó, 161 m² üvegszövet háló',
    },
    ellenorzes: 'Az ablakok és ajtók sarkainál szigorúan pisztoly alakú (L-szabású) táblákat kell beépíteni, egyenes illesztés a saroknál tilos, mert elreped a szigetelés!',
    gyakoriHibak: [
      'A nyílászárók kávaburkoló (pl. 2-3 cm-es) szigetelőcsíkjainak elfelejtése a rendelésnél.',
      'Rövid dübel választása (a dübel szárának legalább 5-6 cm-re kell rögzülnie a teherhordó falazatba).',
    ],
    gyakorlatiMegjegyzes: 'A lábazati zónában az alsó 30-50 cm-es sávban zártcellás XPS lapokat kell használni a csapóvíz és a fagyállóság biztosítására.',
    kapcsolodoSzamitasok: ['Rétegrendi U-érték és Hőellenállás számítása', 'Gipszkarton tábla és profil szükséglet', 'Falazóhabarcs és vakolat zsákigényének számítása'],
    calculatorTab: 'insulation',
  },
  {
    id: 'szarufahossz-szamitas',
    categoryId: 'geometria',
    title: 'Szarufahossz számítása dőlésszögből és fesztávból',
    shortDesc: 'Nyeregtetők és félnyeregtetők szarufahosszának, eresznyúlásának és fűrészáru igényének kiszámítása trigonometriával.',
    level: 'Középhaladó',
    miEz: 'A szarufahossz kiszámítása a épület fesztávjának feléből (vízszintes vetület) és a tető dőlésszögéből (α) a derékszögű háromszög trigonometriájával (L_szarufa = L_vetület / cos(α)) határozza meg a szarufák ferde hosszát, beleértve az eresznyúlást is.',
    mireHasznaljuk: 'Ács munkáknál a tetőszerkezet fűrészárujának (szarufák mérete, hossza, szál száma) pontos kiírásához és megrendeléséhez.',
    szuksegesAdatok: ['Épület fesztávolsága / vízszintes vetület (L_v, m)', 'Tető dőlésszöge (α, fok)', 'Eresztúlnyúlás vízszintesen (L_eresz, m)'],
    keplet: 'L_szarufa = (L_v + L_eresz) / cos(α)',
    jelolesek: [
      { symbol: 'L_szarufa', name: 'Szarufa teljes ferde hossza (m)' },
      { symbol: 'L_v', name: 'Épület fél-fesztávolsága a szelemenig (m)' },
      { symbol: 'L_eresz', name: 'Eresz túlnyúlás vízszintesen (m)' },
      { symbol: 'α', name: 'Tető dőlésszöge (fok)' },
    ],
    lepesek: [
      'Kiszámítjuk a szarufa vízszintes vetületét (fél-fesztáv + eresznyúlás).',
      'Keresd ki vagy számítsd ki a dőlésszög koszinuszát (pl. 30°-nál cos(30°) = 0.866).',
      'Elosztjuk a vízszintes távolságot cos(α)-val.',
      'Kiszámítjuk a rendelendő szabványos gerendahosszat (pl. 4m, 5m, 6m kerekítéssel).',
    ],
    gyakorlatiPelda: {
      title: '8 méter széles épület nyeregtetőjének szarufahossza 35°-os dőlésszöggel és 60 cm eresznyúlással',
      steps: [
        'Fél-fesztáv: 8m / 2 = 4.0 m',
        'Teljes vízszintes vetület: 4.0m + 0.6m = 4.6 m',
        'dőlésszög tényező: cos(35°) = 0.8192',
        'Ferde szarufahossz: 4.6 m / 0.8192 = 5.615 m',
        'Szabvány fűrészáru kerekítés: 6.0 méteres gerendák rendelése',
      ],
      result: 'Szükséges szarufa hosszúság: 5.62 m (Rendelendő: 6.0 m-es szálfák)',
    },
    ellenorzes: 'Pitagorasz-tétellel is ellenőrizhető: L_szarufa² = L_vetület² + H_taréj².',
    gyakoriHibak: [
      'Az eresz túlnyúlásának elfelejtése a szarufahossz megállapításakor.',
      'Nem szabványos gerendahosszal való kalkulálás (a tüzépeken a gerendák általában 1 méteres lépcsőkben, pl. 4m, 5m, 6m kaphatók).',
    ],
    gyakorlatiMegjegyzes: 'A szarufák szokásos tengelytávolsága 80-90 cm. Számold ki a darabszámot: (Tetőhossz / Tengelytáv) + 1, mindkét tetősíkra!',
    kapcsolodoSzamitasok: ['Pitagorasz-tétel és derékszög kitűzése', 'Tetőszerkezet felülete és cserépigény', 'Síkidomok területe és kerülete'],
    calculatorTab: 'rafter',
  },
  {
    id: 'kabel-keresztmetszet',
    categoryId: 'villamossag',
    title: 'Kábel Keresztmetszet és Feszültségesés Számítása',
    shortDesc: 'Elektromos vezetékek keresztmetszetének, feszültségesésének (ΔU%) és maximális terhelhetőségének kiszámítása.',
    level: 'Középhaladó',
    miEz: 'A kábelméretezés a terhelési teljesítmény (kW), a hálózati feszültség (230V/400V) és a kábeltávolság alapján határozza meg a vezeték szükséges keresztmetszetét (mm²), elkerülve a vezeték túlmelegedését és a feszültségesést (max 2.5%).',
    mireHasznaljuk: 'Családi házak villamos hálózatának méretezéséhez, hőszivattyúk, szaunák, töltők és kerti tápvezetékek kiépítéséhez.',
    szuksegesAdatok: ['Terhelési teljesítmény (P, kW)', 'Kábelhossz (L, méter)', 'Hálózat (1-fázis 230V vagy 3-fázis 400V)', 'Vezető anyaga (Réz Cu vagy Alumínium Al)'],
    keplet: 'ΔU = (2 × L × I) / (σ × A) [1-fázis],   ΔU% = (ΔU / U_n) × 100',
    jelolesek: [
      { symbol: 'I', name: 'Áramfelvétel (Amper)' },
      { symbol: 'L', name: 'Kábelhossz egy irányban (m)' },
      { symbol: 'A', name: 'Keresztmetszet (mm²)' },
      { symbol: 'σ', name: 'Vezetőképesség (Cu: 56, Al: 35)' },
    ],
    lepesek: [
      'Számítsd ki a névleges áramerősséget: I = P / (U × cos φ).',
      'Válassz egy kiinduló keresztmetszetet (pl. 2.5 mm²).',
      'Számítsd ki a feszültségesést (ΔU Volt) és a százalékos értéket (ΔU%).',
      'Ha ΔU% > 2.5%, válassz egy fokozattal nagyobb keresztmetszetet.',
    ],
    gyakorlatiPelda: {
      title: '3.5 kW-os hőszivattyú táplálása 25 méter távolságra 1-fázisú rézkábellel',
      steps: [
        'Áramfelvétel: I = 3500W / (230V × 0.95) = 16.0 A',
        '2.5 mm² rezénél a feszültségesés: ΔU = (2 × 25m × 16A) / (56 × 2.5) = 5.71 V',
        'Százalékos feszültségesés: (5.71 / 230) × 100 = 2.48% (MEGFELELT ≤ 2.5%)',
      ],
      result: 'Ajánlott vezeték keresztmetszet: 3x2.5 mm² Cu (16A megszakítóval)',
    },
    ellenorzes: 'Hosszú kábelszakaszoknál (30 méter felett) mindig ellenőrizd a feszültségesést, mert hiába bírja el a kábel az áramot, az eszköz feszültségingadozást tapasztalhat!',
    gyakoriHibak: [
      '1.5 mm²-es vezeték használata 16A-es kismegszakítóhoz (1.5 mm² max 13A-re biztosítható!).',
      'A cos φ teljesítménytényező elhagyása a motoros/kompresszoros berendezéseknél.',
    ],
    gyakorlatiMegjegyzes: 'Gerincvezetékeknél és főelosztóknál célszerű legfeljebb 1% feszültségesésre méretezni.',
    kapcsolodoSzamitasok: ['Mértékegységek és átváltások', 'Épületgépészet és padlófűtés'],
    calculatorTab: 'cable',
  },
  {
    id: 'festek-glett-igeny',
    categoryId: 'festes',
    title: 'Festék és Glettanyag Szükséglet Számítása',
    shortDesc: 'Szobák és falfelületek festendő m²-ének, festék literigényének és glettanyag zsákszükségletének pontos meghatározása.',
    level: 'Alap',
    miEz: 'A festési anyagszükséglet-számítás a szoba méreteiből (hossz, szélesség, magasság) kiszámítja a nettó falfelületet és a plafont, majd megadja a glettanyag (kg/zsák) és a beltéri falfesték (liter/vödör) mennyiségét.',
    mireHasznaljuk: 'Lakásfelújítások, tisztasági festések és új építésű falak festési és glettelési anyagrendeléséhez.',
    szuksegesAdatok: ['Szoba hossza, szélessége, belmagassága (m)', 'Ablakok és ajtók felülete (m²)', 'Festék rétegszám (2 vagy 3 réteg)', 'Glettvastagság (mm)'],
    keplet: 'A_fal = 2 × (L + W) × H - A_nyílás,   V_festék = (A_összes × n_réteg) / k_kiadó',
    jelolesek: [
      { symbol: 'A_fal', name: 'Nettó falfelület (m²)' },
      { symbol: 'k_kiadó', name: 'Festék kiadóssága (kb. 8-10 m²/liter/réteg)' },
    ],
    lepesek: [
      'Kiszámítjuk a négy fal felületét és levonjuk az ablakokat/ajtókat.',
      'Hozzáadjuk a plafon területét (L × W).',
      'Megszorozzuk a rétegszámmal és elosztjuk a festék kiadósságával.',
      'Glettelésnél 1 mm vastagsághoz kb. 1.4 kg/m² szárazanyagot számolunk.',
    ],
    gyakorlatiPelda: {
      title: '5m x 4m-es, 2.7m magas szoba festése (4.5 m² ablak/ajtó levonással, 2 rétegben)',
      steps: [
        'Falfelület: 2 × (5 + 4) × 2.7 - 4.5 = 44.1 m²',
        'Plafon felület: 5 × 4 = 20 m² | Összfelület: 64.1 m²',
        'Festékigény (8 m²/L kiadósság, 2 réteg + 10% veszteség): (64.1 × 2 / 8) × 1.1 = 17.6 liter',
        'Glettigény (1.5 mm vastagságban): 64.1 × 1.5 × 1.4 × 1.08 = 145 kg',
      ],
      result: 'Rendelendő: 1 db 14L + 1 db 5L vödör falfesték és 6 zsák 25kg-os glettgipsz',
    },
    ellenorzes: 'Egy átlagos 20 m² alapterületű szobához kb. 15-18 liter festékre van szükség 2 rétegben.',
    gyakoriHibak: [
      'Az alapozó (mélyalapozó) kihagyása új gipszkarton vagy vakolt felületnél (a bevonat foltosodhat és sokat szív fel!).',
    ],
    gyakorlatiMegjegyzes: 'Erős színekről fehérre váltásnál 3 réteg falfestékkel érdemes kalkulálni.',
    kapcsolodoSzamitasok: ['Síkidomok területe és kerülete', 'Gipszkarton tábla és profil szükséglet'],
    calculatorTab: 'paint',
  },
  {
    id: 'terko-szegelyko',
    categoryId: 'terko',
    title: 'Térkő, Szegélykő és Besöprőhomok Számítása',
    shortDesc: 'Térkő felületek, raklapszámok, kerti szegélykövek, támasztóbeton és fugázó besöprőhomok kiszámítása.',
    level: 'Középhaladó',
    miEz: 'A térkő kalkulátor a nettó felület és kerület alapján meghatározza a térkő m²-t (vágási veszteséggel), a szegélykövek darabszámát, az alaptámasztó beton m³-t és a homokágyazat/besöprőhomok tömegét.',
    mireHasznaljuk: 'Kocsibeállók, teraszok, kerti járdák és udvarok térkövezési anyagkiírásához.',
    szuksegesAdatok: ['Térkő felület (m²)', 'Kerület / szegélyhossz (m)', 'Térkő vastagság (6 cm gyalogos / 8 cm autós)', 'Fektetési minta (egyenes vagy átlós)'],
    keplet: 'A_bruttó = A_nettó × (1 + v%),   N_szegély = ⌈ L_kerület / 1.0 ⌉',
    jelolesek: [
      { symbol: 'A', name: 'Térkő felület (m²)' },
      { symbol: 'v%', name: 'Vágási veszteség (egyenes: 5%, átlós: 10%)' },
    ],
    lepesek: [
      'Számítsd ki a nettó térkövezendő felületet.',
      'Adj hozzá 5% (egyenes) vagy 10% (átlós) vágási veszteséget.',
      'Számítsd ki a szegélyköveket (1m/db) és a megtámasztó C12/15 betonalapot (kb. 0.05 m³/fm).',
      'Számítsd ki a 3.5 kg/m² besöprőhomok szükségletet.',
    ],
    gyakorlatiPelda: {
      title: '45 m² udvari kocsibeálló térkövezése 28 méter szegélykővel',
      steps: [
        'Bruttó térkő felület (5% veszteséggel): 45 × 1.05 = 47.25 m²',
        'Térkő raklapszám (kb. 10 m²/raklap): 5 raklap (50 m²)',
        'Kerti szegélykő (100x20x5 cm): 28 m × 1.05 = 30 db',
        'Szegélyágyazati C12/15 beton: 28m × 0.05 m³/m × 1.1 = 1.54 m³',
        'Fugázó besöprőhomok: 45 m² × 3.5 kg/m² = 158 kg',
      ],
      result: 'Rendelendő: 50 m² térkő (5 raklap), 30 db szegélykő, 1.55 m³ beton és 160 kg besöprőhomok',
    },
    ellenorzes: 'Személyautó beállóhoz legalább 6 cm (teherautóhoz 8 cm) vastag térkövet és 15-20 cm zúzottkő alapot kell használni!',
    gyakoriHibak: [
      'A fugázóhomok kihagyása (ha nincs besöpörve a fuga, a térkövek elmozdulnak és letörik a szélük!).',
    ],
    gyakorlatiMegjegyzes: 'Térkő besöpréshez kizárólag osztályozott mészmentes kvarchomokot használj a virágzás elkerülésére.',
    kapcsolodoSzamitasok: ['Földkitermelés és kavicságyazat', 'Sávalap betonszükségletének számítása'],
    calculatorTab: 'paving',
  },
  {
    id: 'foldkitermeles-kavics',
    categoryId: 'foldmunka',
    title: 'Földkitermelés és Kavicságyazat Tömörödés',
    shortDesc: 'Aknák, árkok munkagödör térfogatának, a kiemelt föld lazultsági szorzójának és a zúzottkő tömörödésnek a számítása.',
    level: 'Középhaladó',
    miEz: 'A földmunkakalkulátor a tömör (helyszíni) gödörméretből a lazultsági tényezővel (1.15-1.30x) kiszámítja a szállítandó laza föld köbméterét és a billencs teherautó fuvarszámot, valamint a kavicságyazat tömörödési tömegét (tonna).',
    mireHasznaljuk: 'Munkagödrök, sávalap árkok, pincék kiásásához és teherhordó zúzottkő ágyazatok méretezéséhez.',
    szuksegesAdatok: ['Gödör hossza, szélessége, mélysége (m)', 'Talaj típusa (Agyag, Homok, Kavics)', 'Teherautó kapacitása (10 m³/fuvar)', 'Kavicságyazat vastagsága (cm)'],
    keplet: 'V_laza = V_tömör × f_lazultság,   m_kavics = V_ágyazat × 1.25 × 1.8 tonna/m³',
    jelolesek: [
      { symbol: 'V_tömör', name: 'Beásott gödör nettó térfogata (m³)' },
      { symbol: 'f_lazultság', name: 'Talaj lazultsági szorzó (Agyag: 1.30, Homok: 1.15)' },
    ],
    lepesek: [
      'Kiszámítjuk a munkagödör mért térfogatát (L × W × D).',
      'Megszorozzuk a talajtípus lazultsági szorzójával.',
      'Kiszámítjuk a 10 m³-es billencs teherautók fordulószámát.',
      'Zúzottkő ágyazatnál 1.25-ös tömörödési tényezővel és 1.8 t/m³ sűrűséggel számolunk.',
    ],
    gyakorlatiPelda: {
      title: '10m x 8m-es, 1.2m mély munkagödör kiásása agyagtalajban, 20 cm zúzottkő ágyazattal',
      steps: [
        'Tömör munkagödör térfogat: 10 × 8 × 1.2 = 96 m³',
        'Kiemelt laza földtömeg (1.30 szorzóval): 96 × 1.30 = 124.8 m³',
        'Billencs fuvarszám (10 m³/fuvar): 124.8 / 10 = 12.48 -> 13 fuvar',
        '20 cm Zúzottkő tömörített térfogata: 10 × 8 × 0.20 = 16 m³',
        'Szükséges laza zúzottkő tömeg (1.25 tömörödés × 1.8 t/m³): 16 × 1.25 × 1.8 = 36.0 tonna',
      ],
      result: 'Kiemelt föld: 125 m³ laza föld (13 teherautó fuvar). Zúzottkőigény: 36 tonna',
    },
    ellenorzes: 'Kiemeléskor a föld mindig jelentősen megnő térfogatra (duzzad), ezért a teherautó megrendelésnél mindig a laza köbméterrel számolj!',
    gyakoriHibak: [
      'A rézsűzés (dőlt gödörfal) figyelmen kívül hagyása 1.5m-nél mélyebb kiemelésnél.',
    ],
    gyakorlatiMegjegyzes: 'A zúzottkő ágyazatot 10-15 cm-es rétegekben, lapvibrátorral kell tömöríteni.',
    kapcsolodoSzamitasok: ['Sávalap betonszükségletének számítása', 'Térkő és szegélykő'],
    calculatorTab: 'earthwork',
  },
  {
    id: 'padlofutes-hoigeny',
    categoryId: 'gepeszet',
    title: 'Padlófűtés Csőigény és Hőigény Számítás',
    shortDesc: 'Padlófűtési csőhossz (m), körelosztás, osztó-gyűjtő csonkszám és becsült fűtési hőigény (kW) méretezése.',
    level: 'Haladó',
    miEz: 'A padlófűtés-kalkulátor a fűtött alapterület, az épület hőszigeteltségi szintje és a csőtávolság (10/15/20 cm) alapján megadja a PE-RT/Alu-PEX csőigényt, a körök számát és a szükséges fűtési kW teljesítményt.',
    mireHasznaljuk: 'Új és felújított családi házak padlófűtési rendszereinek gyors méretezéséhez és gépészeti kiírásához.',
    szuksegesAdatok: ['Fűtött alapterület (m²)', 'Épület szigeteltsége (Korszerű / Átlagos / Régi)', 'Csőtávolság (10 cm vizes helyiség / 15 cm szoba)', 'Max körhossz (90-100 m)'],
    keplet: 'L_cső = A × k_sűrűség × 1.08,   N_kör = ⌈ L_cső / L_maxkör ⌉',
    jelolesek: [
      { symbol: 'k_sűrűség', name: 'Csősűrűség (10 cm: 10 m/m², 15 cm: 6.7 m/m², 20 cm: 5 m/m²)' },
      { symbol: 'L_maxkör', name: 'Maximális javasolt körhossz (kb. 90-100m)' },
    ],
    lepesek: [
      'Kiszámítjuk a helyiség / lakás fűtési hőigényét (W/m² × m²).',
      'A megadott csőtávolságból meghatározzuk a csőhosszat 8% gerincvezeték ráhagyással.',
      'Elosztjuk a maximális körhosszal (90m) a körök számának meghatározásához.',
      'Kiszámítjuk az esztrich beton szűkségletet (kb. 6.5 cm vastagságban).',
    ],
    gyakorlatiPelda: {
      title: '35 m²-es nappali padlófűtése 15 cm-es csőtávolsággal korszerű épületben',
      steps: [
        'Becsült hőigény (55 W/m² korszerű szigeteléssel): 35 × 55 = 1925 W (1.93 kW)',
        'Összes csőigény (15 cm táv = 6.7 m/m² + 8% gerinc): 35 × 6.7 × 1.08 = 253 méter',
        'Padlófűtési körök száma (max 90m/kör): 253 / 90 = 2.81 -> 3 kör',
        'Átlagos körhossz: 253 / 3 = 84.3 méter/kör',
        'Esztrich betonigény (6.5 cm vastagságban): 35 × 0.065 = 2.28 m³',
      ],
      result: 'Rendelendő: 255 m PE-RT 16x2 mm cső, 3-as osztó-gyűjtő, 2.3 m³ esztrich beton',
    },
    ellenorzes: 'Soha ne engedj 100 méternél hosszabb fűtési kört, mert a szivattyú ellenállása túlságosan megnő és nem fog átáramlani benne a melegvíz!',
    gyakoriHibak: [
      'A peremszigetelő sáv elhagyása a falak mentén (a beton hőtágulása miatt elrepedhet a burkolat!).',
    ],
    gyakorlatiMegjegyzes: 'Fürdőszobában és hideg külső falak mentén mindig sűrűbb (10 cm-es) csőfektetést alkalmazz.',
    kapcsolodoSzamitasok: ['Rétegrendi U-érték', 'Hidegburkolat és csemperagasztó'],
    calculatorTab: 'underfloor',
  },
];

export default function CalculationsPage({ onNavigate }: CalculationsPageProps) {
  const toast = useToast();
  const scheduleTimeout = useSafeTimeouts();
  const { user } = useAuth();
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingCalcTitle, setPendingCalcTitle] = useState<string | undefined>(undefined);

  const [viewMode, setViewMode] = useState<'categories' | 'category-list' | 'detail' | 'interactive-calculators'>('categories');
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedCalcId, setSelectedCalcId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeTab, setActiveTab] = useState<CalculatorTab>('concrete');
  const [copied, setCopied] = useState(false);
  const [projectName, setProjectName] = useState<string>('');
  const [showBreakdown, setShowBreakdown] = useState<boolean>(false);
  const [showExplanation, setShowExplanation] = useState<boolean>(false);
  const [userPrices, setUserPrices] = useState<Record<string, string>>({ vatRatePercent: '27' });

  const calcConfig = useMemo<CalculatorConfig>(() => {
    const numPrice = (key: keyof CalculatorConfig) => {
      const parsed = parseNumberValue(userPrices[key] ?? '');
      return parsed !== null && parsed > 0 ? parsed : 0;
    };
    const mult = parseNumberValue(userPrices.laborCostMultiplier ?? '');
    const vat = parseNumberValue(userPrices.vatRatePercent ?? '');

    return {
      concretePricePerM3: numPrice('concretePricePerM3'),
      masonryMortarPricePerM2: numPrice('masonryMortarPricePerM2'),
      insulationPricePerM2: numPrice('insulationPricePerM2'),
      tilingAdhesivePricePerKg: numPrice('tilingAdhesivePricePerKg'),
      drywallBoardPricePerM2: numPrice('drywallBoardPricePerM2'),
      roofingTilePricePerM2: numPrice('roofingTilePricePerM2'),
      laborCostMultiplier: mult !== null && mult >= 1 ? mult : 1,
      vatRatePercent: vat !== null && vat >= 0 && vat <= 50 ? vat : 27,

      concreteDefaultWastePercent: DEFAULT_CALCULATOR_CONFIG.concreteDefaultWastePercent,
      masonryBrickPricePerPiece: numPrice('masonryBrickPricePerPiece'),
      masonryDefaultWastePercent: DEFAULT_CALCULATOR_CONFIG.masonryDefaultWastePercent,
      tilingTilePricePerM2: numPrice('tilingTilePricePerM2'),
      tilingDefaultWastePercent: DEFAULT_CALCULATOR_CONFIG.tilingDefaultWastePercent,
      rafterLumberPricePerM3: numPrice('rafterLumberPricePerM3'),
      cableBasePricePerM: numPrice('cableBasePricePerM'),
      cableGaugePricePerMm2: numPrice('cableGaugePricePerMm2'),
      paintPricePerLiter: numPrice('paintPricePerLiter'),
      puttyBagPrice: numPrice('puttyBagPrice'),
      pavingStonePricePerM2: numPrice('pavingStonePricePerM2'),
      pavingBorderPricePerPiece: numPrice('pavingBorderPricePerPiece'),
      pavingBeddingPricePerM3: numPrice('pavingBeddingPricePerM3'),
      pavingStandardWastePercent: DEFAULT_CALCULATOR_CONFIG.pavingStandardWastePercent,
      pavingDiagonalWastePercent: DEFAULT_CALCULATOR_CONFIG.pavingDiagonalWastePercent,
      earthworkPricePerM3: numPrice('earthworkPricePerM3'),
      gravelPricePerTonne: numPrice('gravelPricePerTonne'),
      underfloorPipePricePerM: numPrice('underfloorPipePricePerM'),
      underfloorScreedPricePerM3: numPrice('underfloorScreedPricePerM3'),
      underfloorCircuitPrice: numPrice('underfloorCircuitPrice'),
    };
  }, [userPrices]);

  const [cablePricingMode, setCablePricingMode] = useState<CablePricingMode>('one_time_gauge');

  const customCablePricePerM = useMemo(() => {
    const parsed = parseNumberValue(userPrices.customCablePricePerM ?? '');
    return parsed !== null && parsed > 0 ? parsed : null;
  }, [userPrices.customCablePricePerM]);

  const [concreteProcurementMode, setConcreteProcurementMode] = useState<ConcreteProcurementMode>('ready_mix');
  const [cementPricePerBag, setCementPricePerBag] = useState<string>('');
  const [soderPricePerTonne, setSoderPricePerTonne] = useState<string>('');
  const [brickType, setBrickType] = useState<'pth30' | 'pth44' | 'ytong30' | 'b30' | 'zsaluko30'>('pth30');
  const [tilingType, setTilingType] = useState<'tile' | 'screed' | 'plaster'>('tile');
  const [tScreedBagPrice, setTScreedBagPrice] = useState<string>('');

  const activePriceFields = useMemo<Array<{ key: string; label: string; unit: string; placeholder: string }>>(() => {
    if (activeTab === 'concrete' && concreteProcurementMode === 'site_mix') {
      return [];
    }
    if (activeTab === 'masonry' && brickType === 'zsaluko30') {
      return [
        { key: 'masonryBrickPricePerPiece', label: 'Tégla / falazóelem ár', unit: 'Ft/db', placeholder: 'pl. 950' },
        { key: 'concretePricePerM3', label: 'Beton egységár', unit: 'Ft/m³', placeholder: 'pl. 32000' },
      ];
    }
    if (activeTab === 'cable') {
      if (cablePricingMode === 'custom_per_meter') {
        return [
          { key: 'customCablePricePerM', label: 'Egyedi kábelár', unit: 'Ft/m', placeholder: 'pl. 1350' },
        ];
      }
      if (cablePricingMode === 'per_meter_gauge') {
        return [
          { key: 'cableBasePricePerM', label: 'Kábel alapár', unit: 'Ft/m', placeholder: 'pl. 450' },
          { key: 'cableGaugePricePerMm2', label: 'Keresztmetszet felár', unit: 'Ft/m/mm²', placeholder: 'pl. 300' },
        ];
      }
      return [
        { key: 'cableBasePricePerM', label: 'Kábel alapár', unit: 'Ft/m', placeholder: 'pl. 450' },
        { key: 'cableGaugePricePerMm2', label: 'Keresztmetszet felár', unit: 'Ft/mm²', placeholder: 'pl. 300' },
      ];
    }
    if (activeTab === 'tiling' && tilingType !== 'tile') {
      return [];
    }
    return TAB_PRICE_FIELDS[activeTab] || [];
  }, [activeTab, brickType, tilingType, cablePricingMode, concreteProcurementMode]);

  const missingPriceLabels = useMemo(() => {
    if (activeTab === 'concrete' && concreteProcurementMode === 'site_mix') {
      const missing: string[] = [];
      const cementParsed = parseNumberValue(cementPricePerBag);
      if (cementParsed === null || !Number.isFinite(cementParsed) || cementParsed <= 0) {
        missing.push('Cement egységár (Ft / 25 kg zsák)');
      }
      const soderParsed = parseNumberValue(soderPricePerTonne);
      if (soderParsed === null || !Number.isFinite(soderParsed) || soderParsed <= 0) {
        missing.push('Mosott sóder egységár (Ft / tonna)');
      }
      return missing;
    }
    if (activeTab === 'tiling' && tilingType === 'screed') {
      const screedParsed = parseNumberValue(tScreedBagPrice);
      if (screedParsed === null || !Number.isFinite(screedParsed) || screedParsed <= 0) {
        return ['Szárazesztrich zsákár (Ft / 25 kg-os zsák)'];
      }
      return [];
    }
    if (activeTab === 'tiling' && tilingType === 'plaster') {
      return ['Vakolat zsákos egységár (részletes árkalkuláció a dedikált Vakolás kalkulátorban érhető el)'];
    }
    return activePriceFields
      .filter((f) => {
        const parsed = parseNumberValue(userPrices[f.key] ?? '');
        return parsed === null || parsed <= 0;
      })
      .map((f) => `${f.label} (${f.unit})`);
  }, [activeTab, concreteProcurementMode, cementPricePerBag, soderPricePerTonne, tilingType, tScreedBagPrice, activePriceFields, userPrices]);

  const hasRequiredPrices = missingPriceLabels.length === 0;

  // 13. Zsaluzási kalkulátor állapotok (1. ütem — nincs ármentés)
  const [fwWorkType, setFwWorkType] = useState<FormworkWorkType>('wall');
  const [fwLength, setFwLength] = useState<string>('10');
  const [fwWidth, setFwWidth] = useState<string>('0.3');
  const [fwHeight, setFwHeight] = useState<string>('3');
  const [fwCount, setFwCount] = useState<string>('1');
  const [fwSides, setFwSides] = useState<string>('2');
  const [fwOpenings, setFwOpenings] = useState<string>('0');
  const [fwPanelLength, setFwPanelLength] = useState<string>('2.5');
  const [fwPanelWidth, setFwPanelWidth] = useState<string>('0.5');
  const [fwSheathingType, setFwSheathingType] = useState<FormworkSheathingType>('plywood');
  const [fwSheathingThickness, setFwSheathingThickness] = useState<string>('21');
  const [fwLumberSection, setFwLumberSection] = useState<FormworkLumberSection>('8x8');
  const [fwBracingSpacing, setFwBracingSpacing] = useState<string>('0.6');
  const [fwPropSpacing, setFwPropSpacing] = useState<string>('1.2');
  const [fwTieType, setFwTieType] = useState<FormworkTieType>('threaded_rod');
  const [fwTiesPerM2, setFwTiesPerM2] = useState<string>('2.5');
  const [fwWaste, setFwWaste] = useState<string>('5');
  const [fwReuseCycles, setFwReuseCycles] = useState<string>('1');
  const [fwCostMode, setFwCostMode] = useState<FormworkCostMode>('purchase');
  const [fwPurchaseUnit, setFwPurchaseUnit] = useState<FormworkPurchaseUnit>('per_m2');
  const [fwPanelPurchasePrice, setFwPanelPurchasePrice] = useState<string>('');
  const [fwRentalUnit, setFwRentalUnit] = useState<FormworkRentalUnit>('per_panel_per_day');
  const [fwRentalPrice, setFwRentalPrice] = useState<string>('');
  const [fwRentalDays, setFwRentalDays] = useState<string>('14');
  const [fwMinRentalDays, setFwMinRentalDays] = useState<string>('');
  const [fwPropsMode, setFwPropsMode] = useState<FormworkAccessoryMode>('purchase');
  const [fwLumberMode, setFwLumberMode] = useState<FormworkAccessoryMode>('purchase');
  const [fwTiesMode, setFwTiesMode] = useState<FormworkAccessoryMode>('purchase');
  const [fwPropRentalPrice, setFwPropRentalPrice] = useState<string>('');
  const [fwLumberRentalPrice, setFwLumberRentalPrice] = useState<string>('');
  const [fwTieRentalPrice, setFwTieRentalPrice] = useState<string>('');
  const [fwReturnShippingNet, setFwReturnShippingNet] = useState<string>('');
  const [fwCleaningNet, setFwCleaningNet] = useState<string>('');
  const [fwDepositNet, setFwDepositNet] = useState<string>('');
  const [fwPrices, setFwPrices] = useState<{
    sheathingPricePerM2: string;
    lumberPricePerM3: string;
    propPricePerPiece: string;
    tiePricePerPiece: string;
    laborNet: string;
    shippingNet: string;
    otherNet: string;
    vatRatePercent: string;
  }>({
    sheathingPricePerM2: '',
    lumberPricePerM3: '',
    propPricePerPiece: '',
    tiePricePerPiece: '',
    laborNet: '',
    shippingNet: '',
    otherNet: '',
    vatRatePercent: '27',
  });

  // 14. Betonacél- és vasaláskalkulátor állapotok (2. ütem — nincs ármentés)
  const [rbWorkType, setRbWorkType] = useState<RebarWorkType>('straight');
  const [rbStructureType, setRbStructureType] = useState<RebarStructureType>('beam');
  const [rbLength, setRbLength] = useState<string>('6');
  const [rbWidth, setRbWidth] = useState<string>('4');
  const [rbDiameter, setRbDiameter] = useState<number>(12);
  const [rbSecDiameter, setRbSecDiameter] = useState<number>(10);
  const [rbBarCount, setRbBarCount] = useState<string>('10');
  const [rbSpacing, setRbSpacing] = useState<string>('15');
  const [rbSecSpacing, setRbSecSpacing] = useState<string>('15');
  const [rbSingleLen, setRbSingleLen] = useState<string>('6');
  const [rbCover, setRbCover] = useState<string>('30');
  const [rbLapLen, setRbLapLen] = useState<string>('0.6');
  const [rbLapsPerBar, setRbLapsPerBar] = useState<string>('0');
  const [rbHookCm, setRbHookCm] = useState<string>('0');
  const [rbStirrupW, setRbStirrupW] = useState<string>('30');
  const [rbStirrupH, setRbStirrupH] = useState<string>('50');
  const [rbMeshLen, setRbMeshLen] = useState<string>('5');
  const [rbMeshWid, setRbMeshWid] = useState<string>('2.15');
  const [rbMeshOverlap, setRbMeshOverlap] = useState<string>('15');
  const [rbLayers, setRbLayers] = useState<string>('1');
  const [rbWaste, setRbWaste] = useState<string>('5');
  const [rbStockLen, setRbStockLen] = useState<string>('12');
  const [rbAdditionalItems, setRbAdditionalItems] = useState<RebarAdditionalItem[]>([
    { id: '1', label: 'Sarokvasalás / pótvas', diameterMm: 12, count: 8, lengthM: 1.5, extraHookOrLapM: 0.3 },
  ]);
  const [rbPrices, setRbPrices] = useState<{
    steelPricePerKg: string;
    laborNet: string;
    shippingNet: string;
    otherNet: string;
    vatRatePercent: string;
  }>({
    steelPricePerKg: '',
    laborNet: '',
    shippingNet: '',
    otherNet: '',
    vatRatePercent: '27',
  });

  // 15. Vakolási kalkulátor állapotok (3. ütem — nincs ármentés és nincs kitalált termékfogyasztás)
  const [plWorkType, setPlWorkType] = useState<PlasterWorkType>('lime_cement');
  const [plWallLength, setPlWallLength] = useState<string>('12');
  const [plWallHeight, setPlWallHeight] = useState<string>('3');
  const [plOpeningsCount, setPlOpeningsCount] = useState<string>('2');
  const [plOpeningWidth, setPlOpeningWidth] = useState<string>('1.5');
  const [plOpeningHeight, setPlOpeningHeight] = useState<string>('2');
  const [plThickness, setPlThickness] = useState<string>('15');
  const [plLayers, setPlLayers] = useState<string>('1');
  const [plConsumption, setPlConsumption] = useState<string>('');
  const [plPackSize, setPlPackSize] = useState<string>('25');
  const [plPackUnit, setPlPackUnit] = useState<'zsák' | 'vödör'>('zsák');
  const [plWaste, setPlWaste] = useState<string>('5');
  const [plPrimer, setPlPrimer] = useState<string>('0');
  const [plBonding, setPlBonding] = useState<string>('0');
  const [plUseMesh, setPlUseMesh] = useState<boolean>(false);
  const [plMeshOverlap, setPlMeshOverlap] = useState<string>('10');
  const [plCornerBead, setPlCornerBead] = useState<string>('0');
  const [plGuideRail, setPlGuideRail] = useState<string>('0');
  const [plPrices, setPlPrices] = useState<{
    plasterPackPrice: string;
    primerPricePerUnit: string;
    bondingBridgePricePerKg: string;
    meshPricePerM2: string;
    cornerBeadPricePerFm: string;
    guideRailPricePerFm: string;
    laborNet: string;
    shippingNet: string;
    otherNet: string;
    vatRatePercent: string;
  }>({
    plasterPackPrice: '',
    primerPricePerUnit: '',
    bondingBridgePricePerKg: '',
    meshPricePerM2: '',
    cornerBeadPricePerFm: '',
    guideRailPricePerFm: '',
    laborNet: '',
    shippingNet: '',
    otherNet: '',
    vatRatePercent: '27',
  });

  const activeCategoryObj = useMemo(() => {
    return MAIN_CATEGORIES.find((c) => c.id === selectedCategory) || null;
  }, [selectedCategory]);

  const activeCalculationObj = useMemo(() => {
    return CALCULATION_ITEMS.find((c) => c.id === selectedCalcId) || null;
  }, [selectedCalcId]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return CALCULATION_ITEMS.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.shortDesc.toLowerCase().includes(q) ||
          item.miEz.toLowerCase().includes(q)
      );
    }
    if (selectedCategory) {
      return CALCULATION_ITEMS.filter((item) => item.categoryId === selectedCategory);
    }
    return CALCULATION_ITEMS;
  }, [searchQuery, selectedCategory]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    paginatedItems,
  } = usePagination(filteredItems, 24, `${searchQuery}|${selectedCategory ?? ''}`);

  // --------------------------------------------------------------------------
  // SPA ROUTER HASH & HISTORY STACK SYNCHRONIZATION
  // --------------------------------------------------------------------------
  const syncFromHash = () => {
    try {
      const hashString = window.location.hash || '';
      const queryPart = hashString.includes('?') ? hashString.split('?')[1] : '';
      const params = new URLSearchParams(queryPart);

      const calcParam = params.get('calc');
      const modeParam = params.get('mode');
      const tabParam = params.get('tab');
      const catParam = params.get('cat');

      if (calcParam) {
        const item = CALCULATION_ITEMS.find((c) => c.id === calcParam);
        if (item) {
          setSelectedCalcId(item.id);
          setSelectedCategory(item.categoryId);
          setViewMode('detail');
          return;
        }
      }

      if (modeParam === 'interactive') {
        setViewMode('interactive-calculators');
        if (
          tabParam &&
          ['concrete', 'masonry', 'insulation', 'tiling', 'drywall', 'roofing', 'rafter', 'cable', 'paint', 'paving', 'earthwork', 'underfloor', 'formwork', 'rebar', 'plaster'].includes(tabParam)
        ) {
          setActiveTab(tabParam as CalculatorTab);
        }
        return;
      }

      if (catParam) {
        const cat = MAIN_CATEGORIES.find((c) => c.id === catParam);
        if (cat) {
          setSelectedCategory(cat.id);
          setSelectedCalcId(null);
          setViewMode('category-list');
          return;
        }
      }

      // Root calculations view
      setViewMode('categories');
      setSelectedCategory(null);
      setSelectedCalcId(null);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    syncFromHash();

    const handlePopState = () => {
      syncFromHash();
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  // Safety fallback if detail mode is active with no valid item
  useEffect(() => {
    if (viewMode === 'detail' && !activeCalculationObj) {
      setViewMode('categories');
      setSelectedCalcId(null);
    }
  }, [viewMode, activeCalculationObj]);

  const navigateToCategory = (catId: string) => {
    setSelectedCategory(catId);
    setSelectedCalcId(null);
    setViewMode('category-list');
    const newHash = `#calculations?cat=${catId}`;
    if (window.location.hash !== newHash) {
      window.history.pushState(null, '', newHash);
    }
    window.dispatchEvent(new Event('popstate'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToDetail = (calcId: string) => {
    const item = CALCULATION_ITEMS.find((c) => c.id === calcId);
    if (item) {
      if (!user) {
        setPendingCalcTitle(item.title);
        setAuthModalOpen(true);
        return;
      }
      setSelectedCalcId(item.id);
      setSelectedCategory(item.categoryId);
      setViewMode('detail');
      const newHash = `#calculations?calc=${calcId}`;
      if (window.location.hash !== newHash) {
        window.history.pushState(null, '', newHash);
      }
      window.dispatchEvent(new Event('popstate'));
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const navigateToInteractive = (tab: CalculatorTab) => {
    setActiveTab(tab);
    setViewMode('interactive-calculators');
    const newHash = `#calculations?mode=interactive&tab=${tab}`;
    if (window.location.hash !== newHash) {
      window.history.pushState(null, '', newHash);
    }
    window.dispatchEvent(new Event('popstate'));
    if (!window.matchMedia('(max-width: 767px)').matches) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    if (viewMode !== 'interactive-calculators' || !window.matchMedia('(max-width: 767px)').matches) {
      return;
    }

    window.requestAnimationFrame(() => {
      const panel = document.getElementById('interactive-calculator-panel');
      if (!panel) return;

      const panelTop = panel.getBoundingClientRect().top + window.scrollY;
      const mobileHeaderOffset = 310;
      window.scrollTo({
        top: Math.max(0, panelTop - mobileHeaderOffset),
        behavior: 'smooth',
      });
    });
  }, [viewMode, activeTab]);

  const navigateToCategoriesRoot = () => {
    setSelectedCategory(null);
    setSelectedCalcId(null);
    setSearchQuery('');
    setViewMode('categories');
    const newHash = '#calculations';
    if (window.location.hash !== newHash) {
      window.history.pushState(null, '', newHash);
    }
    window.dispatchEvent(new Event('popstate'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // --------------------------------------------------------------------------
  // 1. BETON & ZSALUZAT STATE
  // --------------------------------------------------------------------------
  const [concreteShape, setConcreteShape] = useState<'slab' | 'strip' | 'column' | 'beam'>('slab');
  const [cLength, setCLength] = useState<number | ''>('');
  const [cWidth, setCWidth] = useState<number | ''>('');
  const [cHeight, setCHeight] = useState<number | ''>(''); // meters
  const [cCount, setCCount] = useState<number | ''>(''); // for columns
  const [cGrade, setCGrade] = useState<'C12' | 'C16' | 'C20' | 'C25' | 'C30'>('C20');
  const [cWaste, setCWaste] = useState<number | ''>(''); // %

  const concreteCalc = useMemo(() => {
    const numL = parseNumberValue(cLength);
    const numW = parseNumberValue(cWidth);
    const numH = parseNumberValue(cHeight);
    const numCnt = parseNumberValue(cCount) ?? 1;
    const numWaste = parseNumberValue(cWaste) ?? calcConfig.concreteDefaultWastePercent;

    const isReady = numL !== null && numW !== null && numH !== null;
    const isMultiElement = concreteShape === 'beam' || concreteShape === 'column';
    if (!isReady || numL <= 0 || numW <= 0 || numH <= 0 || (isMultiElement && numCnt < 1) || numWaste < 0) {
      return { isReady: false, netVol: 0, grossVol: 0, formArea: 0, cementBags25kg: 0, totalCementKg: 0, soderTons: 0, soderM3: 0, waterLiters: 0, rebarKg: 0 };
    }

    let netVol = 0;
    let formArea = 0;

    if (concreteShape === 'slab') {
      netVol = numL * numW * numH;
      formArea = 2 * (numL + numW) * numH;
    } else if (concreteShape === 'strip') {
      netVol = numL * numW * numH;
      formArea = 2 * numL * numH;
    } else if (concreteShape === 'beam') {
      netVol = numL * numW * numH * (numCnt || 1);
      formArea = (2 * numH + numW) * numL * (numCnt || 1);
    } else {
      netVol = numL * numW * numH * (numCnt || 1);
      formArea = 2 * (numL + numW) * numH * (numCnt || 1);
    }

    const grossVol = netVol * (1 + numWaste / 100);

    const cementRatioMap = { C12: 230, C16: 270, C20: 320, C25: 360, C30: 400 };
    const cementKgPerM3 = cementRatioMap[cGrade];
    const totalCementKg = grossVol > 0 ? Math.ceil(grossVol * cementKgPerM3) : 0;
    const cementBags25kg = Math.ceil(totalCementKg / 25);

    const soderTons = grossVol > 0 ? Number((grossVol * 1.85).toFixed(2)) : 0;
    const soderM3 = grossVol > 0 ? Number((grossVol * 1.15).toFixed(2)) : 0;
    const waterLiters = totalCementKg > 0 ? Math.ceil(totalCementKg * 0.55) : 0;

    const rebarRatio = concreteShape === 'column' ? 110 : concreteShape === 'beam' ? 95 : concreteShape === 'strip' ? 80 : 65;
    const rebarKg = grossVol > 0 ? Math.ceil(grossVol * rebarRatio) : 0;

    return {
      isReady: true,
      netVol: Number(netVol.toFixed(2)),
      grossVol: Number(grossVol.toFixed(2)),
      formArea: Number(formArea.toFixed(2)),
      cementBags25kg,
      totalCementKg,
      soderTons,
      soderM3,
      waterLiters,
      rebarKg,
    };
  }, [concreteShape, cLength, cWidth, cHeight, cCount, cGrade, cWaste, calcConfig.concreteDefaultWastePercent]);

  const concreteSiteMixCosts = useMemo(() => calculateConcreteSiteMixCosts({
    isReady: concreteCalc.isReady,
    cementBags25kg: concreteCalc.cementBags25kg,
    soderTons: concreteCalc.soderTons,
    cementPricePerBag,
    soderPricePerTonne,
  }), [concreteCalc.isReady, concreteCalc.cementBags25kg, concreteCalc.soderTons, cementPricePerBag, soderPricePerTonne]);

  // --------------------------------------------------------------------------
  // 2. FALAZÓANYAG & HABARCS STATE
  // --------------------------------------------------------------------------
  const [wLength, setWLength] = useState<number | ''>('');
  const [wHeight, setWHeight] = useState<number | ''>('');
  const [wDeduction, setWDeduction] = useState<number | ''>(''); // m2 windows/doors
  const [wWaste, setWWaste] = useState<number | ''>('');

  const masonryCalc = useMemo(() => {
    const numL = parseNumberValue(wLength);
    const numH = parseNumberValue(wHeight);
    const numDed = parseNumberValue(wDeduction) ?? 0;
    const numWaste = parseNumberValue(wWaste) ?? calcConfig.masonryDefaultWastePercent;

    const isReady = numL !== null && numH !== null;
    const specs = {
      pth30: { name: 'Porotherm 30 N+F', pcsM2: 16, palletPcs: 80, mortarL: 24, isZsaluko: false, mortarName: 'Falazóhabarcs (25kg)' },
      pth44: { name: 'Porotherm 44 Thermo Profi', pcsM2: 16, palletPcs: 60, mortarL: 35, isZsaluko: false, mortarName: 'Falazóhabarcs (25kg)' },
      ytong30: { name: 'Ytong A+ 30 cm', pcsM2: 6.67, palletPcs: 40, mortarL: 5, isZsaluko: false, mortarName: 'Ytong vékonyágyazó ragasztó (25kg)' },
      b30: { name: 'Hagyományos B30 tégla', pcsM2: 36, palletPcs: 240, mortarL: 45, isZsaluko: false, mortarName: 'Falazóhabarcs (25kg)' },
      zsaluko30: { name: 'Zsalukő 30 cm (50x30x23 cm)', pcsM2: 8.7, palletPcs: 40, mortarL: 0, isZsaluko: true, mortarName: 'Kiöntőbeton' },
    }[brickType];

    if (!isReady || numL <= 0 || numH <= 0 || numDed < 0 || numWaste < 0) {
      return { isReady: false, netArea: 0, grossPcs: 0, pallets: 0, mortarBags: 0, zsalukoConcreteM3: 0, brickName: specs.name, isZsaluko: specs.isZsaluko, mortarName: specs.mortarName };
    }

    const grossArea = numL * numH;
    const netArea = Math.max(0, grossArea - numDed);

    const netPcs = netArea * specs.pcsM2;
    const grossPcs = netPcs > 0 ? Math.ceil(netPcs * (1 + numWaste / 100)) : 0;
    const pallets = grossPcs > 0 ? Math.ceil(grossPcs / specs.palletPcs) : 0;

    let mortarBags = 0;
    let zsalukoConcreteM3 = 0;

    if (netArea > 0) {
      if (specs.isZsaluko) {
        zsalukoConcreteM3 = Number((netArea * 0.19).toFixed(2));
      } else {
        const totalMortarLiters = netArea * specs.mortarL;
        mortarBags = Math.ceil(totalMortarLiters / 16);
      }
    }

    return {
      isReady: true,
      netArea: Number(netArea.toFixed(2)),
      grossPcs,
      pallets,
      mortarBags,
      zsalukoConcreteM3,
      brickName: specs.name,
      isZsaluko: specs.isZsaluko,
      mortarName: specs.mortarName,
    };
  }, [brickType, wLength, wHeight, wDeduction, wWaste, calcConfig.masonryDefaultWastePercent]);

  // --------------------------------------------------------------------------
  // 3. HŐSZIGETELÉS & U-ÉRTÉK STATE
  // --------------------------------------------------------------------------
  const [wallBase, setWallBase] = useState<'b30' | 'pth30' | 'concrete'>('pth30');
  const [insulationMat, setInsulationMat] = useState<'eps' | 'grafit' | 'kozetgyapot' | 'xps' | 'pir'>('grafit');
  const [insulationCm, setInsulationCm] = useState<number | ''>('');
  const [insArea, setInsArea] = useState<number | ''>(''); // m2
  const [insDeduction, setInsDeduction] = useState<number | ''>(''); // m2 openings

  const insulationCalc = useMemo(() => {
    const numCm = parseNumberValue(insulationCm);
    const numArea = parseNumberValue(insArea);
    const numDed = parseNumberValue(insDeduction) ?? 0;

    const baseWallSpecs = {
      b30: { name: 'B30 Téglafal (30 cm)', R: 0.60 },
      pth30: { name: 'Porotherm 30 N+F (30 cm)', R: 1.12 },
      concrete: { name: 'Vasbeton fal (20 cm)', R: 0.12 },
    }[wallBase];

    const matSpecs = {
      eps: { name: 'EPS 80 Fehér polisztirol', lambda: 0.039 },
      grafit: { name: 'Grafitos EPS 80 polisztirol', lambda: 0.031 },
      kozetgyapot: { name: 'Kőzetgyapot homlokzati tábla', lambda: 0.035 },
      xps: { name: 'XPS lábazati zártcellás hab', lambda: 0.034 },
      pir: { name: 'PIR keményhab tábla', lambda: 0.022 },
    }[insulationMat];

    const isReady = numCm !== null && numArea !== null;
    if (!isReady || numCm <= 0 || numArea <= 0 || numDed < 0) {
      return { isReady: false, baseName: baseWallSpecs.name, matName: matSpecs.name, netArea: 0, uValue: 0, passesKNE: false, adhesiveBags: 0, meshM2: 0, boardPcs: 0, dowelPcs: 0, primerLiters: 0 };
    }

    const netArea = Math.max(0, numArea - numDed);
    const R_insulation = numCm > 0 ? (numCm / 100) / matSpecs.lambda : 0;
    const R_total = baseWallSpecs.R + R_insulation + 0.17;
    const uValue = Number((1 / R_total).toFixed(3));

    const passesKNE = uValue <= 0.24;

    const adhesiveBags = netArea > 0 ? Math.ceil((netArea * 9) / 25) : 0;
    const meshM2 = netArea > 0 ? Math.ceil(netArea * 1.1) : 0;
    const boardPcs = netArea > 0 ? Math.ceil(netArea * 2) : 0;
    const dowelPcs = netArea > 0 ? Math.ceil(netArea * 6) : 0;
    const primerLiters = netArea > 0 ? Math.ceil(netArea * 0.2) : 0;

    return {
      isReady: true,
      baseName: baseWallSpecs.name,
      matName: matSpecs.name,
      netArea: Number(netArea.toFixed(2)),
      uValue,
      passesKNE,
      adhesiveBags,
      meshM2,
      boardPcs,
      dowelPcs,
      primerLiters,
    };
  }, [wallBase, insulationMat, insulationCm, insArea, insDeduction]);

  // --------------------------------------------------------------------------
  // 4. VAKOLAT, ESZTRICH & BURKOLAT STATE
  // --------------------------------------------------------------------------
  const [tArea, setTArea] = useState<number | ''>(''); // m2
  const [tTileSize, setTTileSize] = useState<'30x30' | '60x60' | '30x60'>('60x60');
  const [tThicknessMm, setTThicknessMm] = useState<number | ''>(''); // for screed/plaster mm
  const [tWaste, setTWaste] = useState<number | ''>('');

  const tilingCalc = useMemo(() => {
    const numArea = parseNumberValue(tArea);
    const numWaste = parseNumberValue(tWaste) ?? calcConfig.tilingDefaultWastePercent;
    const numThick = parseNumberValue(tThicknessMm) ?? 0;

    const isReady = numArea !== null && (tilingType === 'tile' || numThick > 0);
    if (!isReady || numArea <= 0 || numWaste < 0) {
      return { isReady: false, tilesM2: 0, adhesiveBags: 0, groutKg: 0, screedBags: 0, primerLiters: 0, waterproofingKg: 0 };
    }

    let tilesM2 = 0;
    let adhesiveBags = 0;
    let groutKg = 0;
    let screedBags = 0;
    let primerLiters = 0;
    let waterproofingKg = 0;

    if (tilingType === 'tile') {
      tilesM2 = Math.ceil(numArea * (1 + numWaste / 100));
      const kgPerM2 = tTileSize === '60x60' ? 4.8 : 3.8;
      adhesiveBags = Math.ceil((numArea * kgPerM2) / 25);
      groutKg = Math.ceil(numArea * 0.4);
      waterproofingKg = Math.ceil(numArea * 1.5);
    } else {
      const totalDryKg = numArea * (numThick / 10) * 19 * (1 + numWaste / 100);
      screedBags = Math.ceil(totalDryKg / 25);
    }

    primerLiters = Math.ceil(numArea * 0.15);

    return {
      isReady: true,
      tilesM2,
      adhesiveBags,
      groutKg,
      screedBags,
      primerLiters,
      waterproofingKg,
    };
  }, [tilingType, tArea, tTileSize, tThicknessMm, tWaste, calcConfig.tilingDefaultWastePercent]);

  const tilingScreedCost = useMemo(
    () => calculateTilingScreedCost(tilingCalc.isReady && tilingType === 'screed', tilingCalc.screedBags, tScreedBagPrice),
    [tilingCalc.isReady, tilingType, tilingCalc.screedBags, tScreedBagPrice]
  );

  // --------------------------------------------------------------------------
  // 5. GIPSZKARTON & SZÁRAZÉPÍTÉSZET STATE
  // --------------------------------------------------------------------------
  const [dwType, setDwType] = useState<'wall1' | 'wall2' | 'ceiling'>('wall1');
  const [drywallGeometryMode, setDrywallGeometryMode] = useState<DrywallGeometryMode>('area_estimate');
  const [dwArea, setDwArea] = useState<number | ''>(''); // m2
  const [dwLength, setDwLength] = useState<number | ''>(''); // m
  const [dwHeight, setDwHeight] = useState<number | ''>(''); // m
  const [dwBoardType, setDwBoardType] = useState<'rb' | 'rbi' | 'rf'>('rb');

  const drywallCalc = useMemo(() => {
    const boardNames = {
      rb: 'Normál RB Gipszkarton (12.5mm)',
      rbi: 'Impregnált RBI Vízálló (12.5mm)',
      rf: 'Tűzgátló RF Rózsaszín (12.5mm)',
    }[dwBoardType];

    const empty = {
      isReady: false,
      computedArea: 0,
      boardCount: 0,
      boardNames,
      mainProfileFm: 0,
      perimeterProfileFm: 0,
      jointFillerKg: 0,
      screwsPcs: 0,
      tapeM: 0,
      insulationM2: 0,
    };

    let effectiveArea = 0;
    let perimeterProfileFm = 0;

    if (drywallGeometryMode === 'dimensions') {
      const numLen = parseNumberValue(dwLength);
      const numHeight = parseNumberValue(dwHeight);
      if (numLen === null || numLen <= 0 || numHeight === null || numHeight <= 0) {
        return empty;
      }
      effectiveArea = numLen * numHeight;
      perimeterProfileFm = Math.ceil(2 * (numLen + numHeight) * 1.2);
    } else {
      const numArea = parseNumberValue(dwArea);
      if (numArea === null || numArea <= 0) {
        return empty;
      }
      effectiveArea = numArea;
      perimeterProfileFm = Math.ceil(Math.sqrt(effectiveArea) * 4 * 1.2);
    }

    const boardSizeM2 = 2.4;
    const layers = dwType === 'wall2' ? 2 : 1;
    const boardCount = Math.ceil((effectiveArea * layers * 1.05) / boardSizeM2);

    const mainProfileFm = Math.ceil(effectiveArea * 2.8);

    const jointFillerKg = Math.ceil(effectiveArea * layers * 0.5);
    const screwsPcs = Math.ceil(effectiveArea * layers * 18);
    const tapeM = Math.ceil(effectiveArea * 1.5);
    const insulationM2 = Math.ceil(effectiveArea * 1.05);

    return {
      isReady: true,
      computedArea: Math.round(effectiveArea * 100) / 100,
      boardCount,
      boardNames,
      mainProfileFm,
      perimeterProfileFm,
      jointFillerKg,
      screwsPcs,
      tapeM,
      insulationM2,
    };
  }, [dwType, drywallGeometryMode, dwArea, dwLength, dwHeight, dwBoardType]);

  // --------------------------------------------------------------------------
  // 6. TETŐFEDÉS & CSERÉP STATE
  // --------------------------------------------------------------------------
  const [roofFootprint, setRoofFootprint] = useState<number | ''>(''); // m2 ground footprint
  const [roofAngle, setRoofAngle] = useState<number | ''>(''); // degrees
  const [tileType, setTileType] = useState<'ceramic' | 'concrete' | 'sheet'>('ceramic');

  const roofingCalc = useMemo(() => {
    const numFootprint = parseNumberValue(roofFootprint);
    const numAngle = parseNumberValue(roofAngle);

    const isReady = numFootprint !== null && numAngle !== null;
    if (!isReady || numFootprint <= 0 || numAngle < 0 || numAngle >= 90) {
      return { isReady: false, actualRoofArea: 0, totalTiles: 0, battenFm: 0, counterBattenFm: 0, membraneM2: 0, ridgeTiles: 0 };
    }

    const rad = (numAngle * Math.PI) / 180;
    const pitchMultiplier = 1 / Math.cos(rad);
    const actualRoofArea = Number((numFootprint * pitchMultiplier * 1.1).toFixed(1));

    const tilePcsPerM2 = tileType === 'ceramic' ? 10.5 : tileType === 'concrete' ? 9.8 : 1;
    const totalTiles = Math.ceil(actualRoofArea * tilePcsPerM2 * 1.06);

    const battenFm = Math.ceil(actualRoofArea * 3.2);
    const counterBattenFm = Math.ceil(actualRoofArea * 2.5);
    const membraneM2 = Math.ceil(actualRoofArea * 1.15);
    const ridgeTiles = Math.ceil(Math.sqrt(numFootprint) * 1.4 * 3);

    return {
      isReady: true,
      actualRoofArea,
      totalTiles,
      battenFm,
      counterBattenFm,
      membraneM2,
      ridgeTiles,
    };
  }, [roofFootprint, roofAngle, tileType]);

  // --------------------------------------------------------------------------
  // 7. SZARUFAHOSSZ KALKULÁTOR STATE
  // --------------------------------------------------------------------------
  const [rSpan, setRSpan] = useState<number | ''>(''); // fél-fesztávolság L_v (m)
  const [rAngle, setRAngle] = useState<number | ''>(''); // tető dőlésszög α (fok)
  const [rOverhang, setROverhang] = useState<number | ''>(''); // eresz túlnyúlás L_eresz (m)
  const [rSpacing, setRSpacing] = useState<number | ''>(85); // szarufa tengelytáv (cm)
  const [rRoofLength, setRRoofLength] = useState<number | ''>(''); // tető hossza L_tető (m)
  const [rafterSection, setRafterSection] = useState<'7.5x15' | '10x15' | '10x20'>('7.5x15');

  const rafterCalc = useMemo(() => {
    const numSpan = parseNumberValue(rSpan);
    const numAngle = parseNumberValue(rAngle);
    const numOverhang = parseNumberValue(rOverhang) ?? 0;
    const numSpacing = parseNumberValue(rSpacing) ?? 85;
    const numRoofLength = parseNumberValue(rRoofLength);

    const isReady = numSpan !== null && numAngle !== null;
    if (
      !isReady ||
      numSpan <= 0 ||
      numAngle < 0 ||
      numAngle >= 90 ||
      numOverhang < 0 ||
      numSpacing <= 0 ||
      (numRoofLength !== null && numRoofLength < 0)
    ) {
      return { isReady: false, totalHoriz: 0, cosAlpha: 0, rafterLength: 0, stdStockLength: 0, raftersPerSide: 0, totalRaftersBothSides: 0, totalLumberMeters: 0, totalLumberVolumeM3: 0 };
    }

    const totalHoriz = numSpan + numOverhang;
    const rad = (numAngle * Math.PI) / 180;
    const cosAlpha = Math.cos(rad);
    const rafterLength = cosAlpha > 0 ? totalHoriz / cosAlpha : 0;

    let stdStockLength = 0;
    if (rafterLength > 0) {
      if (rafterLength <= 4) stdStockLength = 4;
      else if (rafterLength <= 5) stdStockLength = 5;
      else if (rafterLength <= 6) stdStockLength = 6;
      else if (rafterLength <= 7) stdStockLength = 7;
      else if (rafterLength <= 8) stdStockLength = 8;
      else if (rafterLength <= 9) stdStockLength = 9;
      else stdStockLength = Math.ceil(rafterLength);
    }

    let raftersPerSide = 0;
    let totalRaftersBothSides = 0;
    let totalLumberMeters = 0;
    let totalLumberVolumeM3 = 0;

    if (numRoofLength !== null && numRoofLength > 0) {
      const spacingM = numSpacing / 100;
      const sectionAreaM2 = rafterSection === '10x20' ? 0.10 * 0.20 : rafterSection === '10x15' ? 0.10 * 0.15 : 0.075 * 0.15;
      raftersPerSide = Math.ceil(numRoofLength / spacingM) + 1; // Szarufaállások / párok száma
      totalRaftersBothSides = raftersPerSide * 2; // Szükséges szarufák száma (2 tetősík)
      totalLumberMeters = totalRaftersBothSides * stdStockLength; // Összes rendelendő szarufaanyag (fm)
      totalLumberVolumeM3 = Number((totalLumberMeters * sectionAreaM2).toFixed(2)); // Becsült faanyag (m³)
    }

    return {
      isReady: true,
      totalHoriz: Number(totalHoriz.toFixed(2)),
      cosAlpha: Number(cosAlpha.toFixed(4)),
      rafterLength: Number(rafterLength.toFixed(2)),
      stdStockLength,
      raftersPerSide,
      totalRaftersBothSides,
      totalLumberMeters,
      totalLumberVolumeM3,
    };
  }, [rSpan, rAngle, rOverhang, rSpacing, rRoofLength, rafterSection]);

  // 8. KÁBEL KERESZTMETSZET STATE & MEMO
  const [cablePhase, setCablePhase] = useState<'1phase' | '3phase'>('1phase');
  const [cablePower, setCablePower] = useState<string>('3.5');
  const [cableLength, setCableLength] = useState<string>('25');
  const [cableMaterial, setCableMaterial] = useState<'cu' | 'al'>('cu');
  const [cableCosPhi, setCableCosPhi] = useState<string>('0.95');

  const cableCalc = useMemo(() => {
    const pKw = parseNumberValue(cablePower);
    const lenM = parseNumberValue(cableLength);
    const cosP = cableCosPhi.trim() === '' ? 0.95 : parseNumberValue(cableCosPhi);
    if (
      pKw === null || pKw <= 0 ||
      lenM === null || lenM <= 0 ||
      cosP === null || cosP <= 0 || cosP > 1
    ) return { isReady: false, currentA: 0, recommendedGauge: 1.5, deltaV: 0, deltaPercent: 0, isOk: false, gaugeList: [] };

    const powerW = pKw * 1000;
    const sigma = cableMaterial === 'cu' ? 56 : 35;
    const vNom = cablePhase === '1phase' ? 230 : 400;

    const currentA = cablePhase === '1phase'
      ? (powerW / (230 * cosP))
      : (powerW / (Math.sqrt(3) * 400 * cosP));

    const gauges = [1.5, 2.5, 4, 6, 10, 16, 25, 35];
    const maxCurrentCu: Record<number, number> = { 1.5: 16, 2.5: 21, 4: 29, 6: 37, 10: 51, 16: 68, 25: 89, 35: 110 };
    const maxCurrentAl: Record<number, number> = { 1.5: 12, 2.5: 16, 4: 22, 6: 29, 10: 39, 16: 52, 25: 68, 35: 85 };

    const gaugeList = gauges.map((g) => {
      const dV = cablePhase === '1phase'
        ? (2 * lenM * currentA) / (sigma * g)
        : (Math.sqrt(3) * lenM * currentA * cosP) / (sigma * g);
      const dPct = (dV / vNom) * 100;
      const maxI = cableMaterial === 'cu' ? maxCurrentCu[g] : maxCurrentAl[g];
      const isOk = dPct <= 2.5 && currentA <= maxI;
      return { gauge: g, deltaV: dV, deltaPercent: dPct, maxI, isOk };
    });

    const recommended = gaugeList.find((gr) => gr.isOk) || gaugeList[gaugeList.length - 1];

    return {
      isReady: true,
      currentA: Math.round(currentA * 10) / 10,
      recommendedGauge: recommended.gauge,
      deltaV: Math.round(recommended.deltaV * 100) / 100,
      deltaPercent: Math.round(recommended.deltaPercent * 100) / 100,
      isOk: recommended.isOk,
      gaugeList,
    };
  }, [cablePhase, cablePower, cableLength, cableMaterial, cableCosPhi]);

  // 9. FESTÉK & GLETT STATE & MEMO
  const [roomLength, setRoomLength] = useState<string>('5.0');
  const [roomWidth, setRoomWidth] = useState<string>('4.0');
  const [roomHeight, setRoomHeight] = useState<string>('2.7');
  const [openingArea, setOpeningArea] = useState<string>('4.5');
  const [paintSurfaceMode, setPaintSurfaceMode] = useState<PaintSurfaceMode>('walls_and_ceiling');
  const [paintCoats, setPaintCoats] = useState<number>(2);
  const [paintCoverage, setPaintCoverage] = useState<string>('8.0');
  const [glettThickness, setGlettThickness] = useState<string>('1.5');

  const paintCalc = useMemo(() => {
    const l = parseNumberValue(roomLength);
    const w = parseNumberValue(roomWidth);
    const h = parseNumberValue(roomHeight);
    const op = openingArea.trim() === '' ? 0 : parseNumberValue(openingArea);
    const cov = paintCoverage.trim() === '' ? 8 : parseNumberValue(paintCoverage);
    const gTh = glettThickness.trim() === '' ? 1.5 : parseNumberValue(glettThickness);

    if (
      l === null || l <= 0 ||
      w === null || w <= 0 ||
      h === null || h <= 0 ||
      op === null || op < 0 ||
      cov === null || cov <= 0 ||
      gTh === null || gTh < 0
    ) return { isReady: false, wallArea: 0, totalArea: 0, paintLiters: 0, cans14L: 0, cans5L: 0, cans25L: 0, glettKg: 0, glettBags: 0 };

    const wallArea = Math.max(0, 2 * (l + w) * h - op);
    const ceilingArea = paintSurfaceMode === 'walls_only' ? 0 : l * w;
    const totalArea = wallArea + ceilingArea;

    const paintLitersGross = ((totalArea * paintCoats) / cov) * 1.10;
    const cans14L = Math.floor(paintLitersGross / 14);
    const rem14 = paintLitersGross % 14;
    const cans5L = Math.floor(rem14 / 5);
    const rem5 = rem14 % 5;
    const cans25L = Math.ceil(rem5 / 2.5);

    const glettKgGross = totalArea * gTh * 1.4 * 1.08;
    const glettBags = Math.ceil(glettKgGross / 25);

    return {
      isReady: true,
      wallArea: Math.round(wallArea * 10) / 10,
      totalArea: Math.round(totalArea * 10) / 10,
      paintLiters: Math.round(paintLitersGross * 10) / 10,
      cans14L,
      cans5L,
      cans25L,
      glettKg: Math.round(glettKgGross),
      glettBags,
    };
  }, [roomLength, roomWidth, roomHeight, openingArea, paintSurfaceMode, paintCoats, paintCoverage, glettThickness]);

  // 10. TÉRKŐ & SZEGÉLYKŐ STATE & MEMO
  const [pavingArea, setPavingArea] = useState<string>('45');
  const [pavingPerimeter, setPavingPerimeter] = useState<string>('28');
  const [pavingThickness, setPavingThickness] = useState<'6cm' | '8cm'>('6cm');
  const [pavingPattern, setPavingPattern] = useState<'straight' | 'diagonal'>('straight');
  const [beddingThickness, setBeddingThickness] = useState<string>('4');
  const [pavingPalletMode, setPavingPalletMode] = useState<PavingPalletMode>('full_pallet');
  const [pavingPalletSizeM2, setPavingPalletSizeM2] = useState<string>('10');

  const pavingCalc = useMemo(() => {
    return calculatePaving({
      area: pavingArea,
      perimeter: pavingPerimeter,
      beddingThickness,
      pattern: pavingPattern,
      diagonalWastePercent: calcConfig.pavingDiagonalWastePercent,
      standardWastePercent: calcConfig.pavingStandardWastePercent,
      palletMode: pavingPalletMode,
      palletSizeM2: pavingPalletSizeM2,
    });
  }, [pavingArea, pavingPerimeter, pavingPattern, beddingThickness, pavingPalletMode, pavingPalletSizeM2, calcConfig.pavingDiagonalWastePercent, calcConfig.pavingStandardWastePercent]);

  // 11. FÖLDMUNKA & TÖMÖRÍTÉS STATE & MEMO
  const [earthType, setEarthType] = useState<'pit' | 'trench'>('pit');
  const [earthLength, setEarthLength] = useState<string>('10.0');
  const [earthWidth, setEarthWidth] = useState<string>('8.0');
  const [earthDepth, setEarthDepth] = useState<string>('1.2');
  const [soilType, setSoilType] = useState<'clay' | 'sand' | 'gravel'>('clay');
  const [gravelBedThickness, setGravelBedThickness] = useState<string>('20');

  const earthCalc = useMemo(() => {
    const eL = parseNumberValue(earthLength);
    const eW = parseNumberValue(earthWidth);
    const eD = parseNumberValue(earthDepth);
    const gTh = gravelBedThickness.trim() === '' ? 20 : parseNumberValue(gravelBedThickness);

    if (
      eL === null || eL <= 0 ||
      eW === null || eW <= 0 ||
      eD === null || eD <= 0 ||
      gTh === null || gTh < 0
    ) return { isReady: false, bankM3: 0, looseM3: 0, truckLoads: 0, gravelM3: 0, gravelTonnes: 0 };

    const bankM3 = eL * eW * eD;
    const swell = soilType === 'clay' ? 1.30 : soilType === 'sand' ? 1.15 : 1.20;
    const looseM3 = bankM3 * swell;
    const truckLoads = Math.ceil(looseM3 / 10);

    const gravelCompactedM3 = (eL * eW) * (gTh / 100);
    const gravelLooseM3 = gravelCompactedM3 * 1.25;
    const gravelTonnes = gravelLooseM3 * 1.8;

    return {
      isReady: true,
      bankM3: Math.round(bankM3 * 10) / 10,
      looseM3: Math.round(looseM3 * 10) / 10,
      truckLoads,
      gravelM3: Math.round(gravelLooseM3 * 10) / 10,
      gravelTonnes: Math.round(gravelTonnes * 10) / 10,
    };
  }, [earthLength, earthWidth, earthDepth, soilType, gravelBedThickness]);

  // 12. PADLÓFŰTÉS STATE & MEMO
  const [ufArea, setUfArea] = useState<string>('35');
  const [ufInsulation, setUfInsulation] = useState<'passive' | 'modern' | 'average' | 'old'>('modern');
  const [ufSpacing, setUfSpacing] = useState<'10cm' | '15cm' | '20cm'>('15cm');
  const [ufMaxCircuit, setUfMaxCircuit] = useState<string>('90');
  const [ufScreedThicknessCm, setUfScreedThicknessCm] = useState<string>('6.5');

  const underfloorCalc = useMemo(() => {
    return calculateUnderfloor({
      area: ufArea,
      insulation: ufInsulation,
      spacing: ufSpacing,
      maxCircuit: ufMaxCircuit,
      screedThicknessCm: ufScreedThicknessCm,
    });
  }, [ufArea, ufInsulation, ufSpacing, ufMaxCircuit, ufScreedThicknessCm]);

  const formworkInput = useMemo<FormworkInput>(() => ({
    workType: fwWorkType,
    lengthM: parseNumberValue(fwLength) ?? NaN,
    widthM: parseNumberValue(fwWidth) ?? NaN,
    heightM: parseNumberValue(fwHeight) ?? NaN,
    count: parseNumberValue(fwCount) ?? NaN,
    sides: parseNumberValue(fwSides) ?? 2,
    openingsAreaM2: parseNumberValue(fwOpenings) ?? 0,
    panelLengthM: parseNumberValue(fwPanelLength) ?? NaN,
    panelWidthM: parseNumberValue(fwPanelWidth) ?? NaN,
    sheathingType: fwSheathingType,
    sheathingThicknessMm: parseNumberValue(fwSheathingThickness) ?? NaN,
    lumberSection: fwLumberSection,
    bracingSpacingM: parseNumberValue(fwBracingSpacing) ?? NaN,
    propSpacingM: parseNumberValue(fwPropSpacing) ?? NaN,
    tieType: fwTieType,
    tiesPerM2: parseNumberValue(fwTiesPerM2) ?? NaN,
    wastePercent: parseNumberValue(fwWaste) ?? NaN,
    reuseCycles: parseNumberValue(fwReuseCycles) ?? NaN,
  }), [fwWorkType, fwLength, fwWidth, fwHeight, fwCount, fwSides, fwOpenings, fwPanelLength, fwPanelWidth, fwSheathingType, fwSheathingThickness, fwLumberSection, fwBracingSpacing, fwPropSpacing, fwTieType, fwTiesPerM2, fwWaste, fwReuseCycles]);

  const formworkCalc = useMemo(() => calculateFormwork(formworkInput), [formworkInput]);

  const formworkPricing = useMemo<FormworkPricingInput>(() => ({
    sheathingPricePerM2: parseNumberValue(fwPrices.sheathingPricePerM2),
    lumberPricePerM3: parseNumberValue(fwPrices.lumberPricePerM3),
    propPricePerPiece: parseNumberValue(fwPrices.propPricePerPiece),
    tiePricePerPiece: parseNumberValue(fwPrices.tiePricePerPiece),
    laborNet: parseNumberValue(fwPrices.laborNet),
    shippingNet: parseNumberValue(fwPrices.shippingNet),
    otherNet: parseNumberValue(fwPrices.otherNet),
    vatRatePercent: parseNumberValue(fwPrices.vatRatePercent) ?? 27,
  }), [fwPrices]);

  const formworkCosts = useMemo(
    () => calculateFormworkCosts(formworkCalc, formworkPricing),
    [formworkCalc, formworkPricing]
  );

  const formworkAdvancedInput = useMemo<FormworkAdvancedCostInput>(() => ({
    costMode: fwCostMode,
    purchaseUnit: fwPurchaseUnit,
    sheathingPricePerM2: fwPrices.sheathingPricePerM2,
    panelPurchasePricePerPiece: fwPanelPurchasePrice,
    rentalUnit: fwRentalUnit,
    rentalPrice: fwRentalPrice,
    rentalDays: fwRentalDays,
    minRentalDays: fwMinRentalDays,
    propsMode: fwPropsMode,
    lumberMode: fwLumberMode,
    tiesMode: fwTiesMode,
    propPurchasePricePerPiece: fwPrices.propPricePerPiece,
    propRentalPricePerDay: fwPropRentalPrice,
    lumberPurchasePricePerM3: fwPrices.lumberPricePerM3,
    lumberRentalPricePerM3PerDay: fwLumberRentalPrice,
    tiePurchasePricePerPiece: fwPrices.tiePricePerPiece,
    tieRentalPricePerPiecePerDay: fwTieRentalPrice,
    laborNet: fwPrices.laborNet,
    shippingNet: fwPrices.shippingNet,
    returnShippingNet: fwReturnShippingNet,
    cleaningNet: fwCleaningNet,
    damageOrOtherNet: fwPrices.otherNet,
    depositNet: fwDepositNet,
    vatRatePercent: fwPrices.vatRatePercent,
  }), [
    fwCostMode, fwPurchaseUnit, fwPrices, fwPanelPurchasePrice,
    fwRentalUnit, fwRentalPrice, fwRentalDays, fwMinRentalDays,
    fwPropsMode, fwLumberMode, fwTiesMode,
    fwPropRentalPrice, fwLumberRentalPrice, fwTieRentalPrice,
    fwReturnShippingNet, fwCleaningNet, fwDepositNet,
  ]);

  const formworkAdvancedCosts = useMemo(
    () => calculateFormworkAdvancedCosts(formworkCalc, formworkAdvancedInput),
    [formworkCalc, formworkAdvancedInput]
  );

  const rebarInput = useMemo<RebarInput>(() => ({
    workType: rbWorkType,
    structureType: rbStructureType,
    lengthM: parseNumberValue(rbLength) ?? NaN,
    widthM: parseNumberValue(rbWidth) ?? NaN,
    heightM: 0,
    diameterMm: rbDiameter,
    secondaryDiameterMm: rbSecDiameter,
    barCount: parseNumberValue(rbBarCount) ?? NaN,
    spacingCm: parseNumberValue(rbSpacing) ?? NaN,
    secondarySpacingCm: parseNumberValue(rbSecSpacing) ?? NaN,
    singleBarLengthM: parseNumberValue(rbSingleLen) ?? NaN,
    concreteCoverMm: parseNumberValue(rbCover) ?? NaN,
    lapLengthM: parseNumberValue(rbLapLen) ?? 0,
    lapsPerBar: parseNumberValue(rbLapsPerBar) ?? 0,
    hookLengthCm: parseNumberValue(rbHookCm) ?? 0,
    stirrupWidthCm: parseNumberValue(rbStirrupW) ?? NaN,
    stirrupHeightCm: parseNumberValue(rbStirrupH) ?? NaN,
    meshSheetLengthM: parseNumberValue(rbMeshLen) ?? NaN,
    meshSheetWidthM: parseNumberValue(rbMeshWid) ?? NaN,
    meshOverlapCm: parseNumberValue(rbMeshOverlap) ?? 0,
    layers: parseNumberValue(rbLayers) ?? NaN,
    wastePercent: parseNumberValue(rbWaste) ?? NaN,
    stockBarLengthM: parseNumberValue(rbStockLen) ?? NaN,
    additionalItems: rbAdditionalItems,
  }), [rbWorkType, rbStructureType, rbLength, rbWidth, rbDiameter, rbSecDiameter, rbBarCount, rbSpacing, rbSecSpacing, rbSingleLen, rbCover, rbLapLen, rbLapsPerBar, rbHookCm, rbStirrupW, rbStirrupH, rbMeshLen, rbMeshWid, rbMeshOverlap, rbLayers, rbWaste, rbStockLen, rbAdditionalItems]);

  const rebarCalc = useMemo(() => calculateRebar(rebarInput), [rebarInput]);

  const rebarPricing = useMemo<RebarPricingInput>(() => ({
    steelPricePerKg: parseNumberValue(rbPrices.steelPricePerKg),
    laborNet: parseNumberValue(rbPrices.laborNet),
    shippingNet: parseNumberValue(rbPrices.shippingNet),
    otherNet: parseNumberValue(rbPrices.otherNet),
    vatRatePercent: parseNumberValue(rbPrices.vatRatePercent) ?? 27,
  }), [rbPrices]);

  const rebarCosts = useMemo(
    () => calculateRebarCosts(rebarCalc, rebarPricing),
    [rebarCalc, rebarPricing]
  );

  const plasterInput = useMemo<PlasterInput>(() => ({
    workType: plWorkType,
    wallLengthM: parseNumberValue(plWallLength) ?? NaN,
    wallHeightM: parseNumberValue(plWallHeight) ?? NaN,
    openingsCount: parseNumberValue(plOpeningsCount) ?? 0,
    openingWidthM: parseNumberValue(plOpeningWidth) ?? 0,
    openingHeightM: parseNumberValue(plOpeningHeight) ?? 0,
    thicknessMm: parseNumberValue(plThickness) ?? NaN,
    layers: parseNumberValue(plLayers) ?? NaN,
    consumptionKgPerM2PerMm: parseNumberValue(plConsumption),
    packSizeKg: parseNumberValue(plPackSize) ?? NaN,
    packUnit: plPackUnit,
    wastePercent: parseNumberValue(plWaste) ?? NaN,
    primerConsumptionLPerM2: parseNumberValue(plPrimer) ?? 0,
    bondingBridgeKgPerM2: parseNumberValue(plBonding) ?? 0,
    useMesh: plUseMesh,
    meshOverlapPercent: parseNumberValue(plMeshOverlap) ?? 0,
    cornerBeadFm: parseNumberValue(plCornerBead) ?? 0,
    guideRailFm: parseNumberValue(plGuideRail) ?? 0,
  }), [plWorkType, plWallLength, plWallHeight, plOpeningsCount, plOpeningWidth, plOpeningHeight, plThickness, plLayers, plConsumption, plPackSize, plPackUnit, plWaste, plPrimer, plBonding, plUseMesh, plMeshOverlap, plCornerBead, plGuideRail]);

  const plasterCalc = useMemo(() => calculatePlaster(plasterInput), [plasterInput]);

  const plasterPricing = useMemo<PlasterPricingInput>(() => ({
    plasterPackPrice: parseNumberValue(plPrices.plasterPackPrice),
    primerPricePerUnit: parseNumberValue(plPrices.primerPricePerUnit),
    bondingBridgePricePerKg: parseNumberValue(plPrices.bondingBridgePricePerKg),
    meshPricePerM2: parseNumberValue(plPrices.meshPricePerM2),
    cornerBeadPricePerFm: parseNumberValue(plPrices.cornerBeadPricePerFm),
    guideRailPricePerFm: parseNumberValue(plPrices.guideRailPricePerFm),
    laborNet: parseNumberValue(plPrices.laborNet),
    shippingNet: parseNumberValue(plPrices.shippingNet),
    otherNet: parseNumberValue(plPrices.otherNet),
    vatRatePercent: parseNumberValue(plPrices.vatRatePercent) ?? 27,
  }), [plPrices]);

  const plasterCosts = useMemo(
    () => calculatePlasterCosts(plasterCalc, plasterPricing),
    [plasterCalc, plasterPricing]
  );

  const isCurrentCalcReady = useMemo(() => {
    switch (activeTab) {
      case 'concrete': return concreteCalc.isReady;
      case 'masonry': return masonryCalc.isReady;
      case 'insulation': return insulationCalc.isReady;
      case 'tiling': return tilingCalc.isReady;
      case 'drywall': return drywallCalc.isReady;
      case 'roofing': return roofingCalc.isReady;
      case 'rafter': return rafterCalc.isReady;
      case 'cable': return cableCalc.isReady;
      case 'paint': return paintCalc.isReady;
      case 'paving': return pavingCalc.isReady;
      case 'earthwork': return earthCalc.isReady;
      case 'underfloor': return underfloorCalc.isReady;
      case 'formwork': return formworkCalc.isReady;
      case 'rebar': return rebarCalc.isReady;
      case 'plaster': return plasterCalc.isReady;
      default: return false;
    }
  }, [activeTab, concreteCalc.isReady, masonryCalc.isReady, insulationCalc.isReady, tilingCalc.isReady, drywallCalc.isReady, roofingCalc.isReady, rafterCalc.isReady, cableCalc.isReady, paintCalc.isReady, pavingCalc.isReady, earthCalc.isReady, underfloorCalc.isReady, formworkCalc.isReady, rebarCalc.isReady, plasterCalc.isReady]);

  const costEstimate = useMemo(() => {
    let materialNet = 0;
    let machineryNet = 0;
    if (activeTab === 'concrete' && concreteCalc.isReady) {
      materialNet =
        concreteProcurementMode === 'site_mix'
          ? (concreteSiteMixCosts.hasValidPrices && concreteSiteMixCosts.siteMixMaterialCost !== null
            ? concreteSiteMixCosts.siteMixMaterialCost
            : 0)
          : concreteCalc.grossVol * calcConfig.concretePricePerM3;
    } else if (activeTab === 'masonry' && masonryCalc.isReady) {
      materialNet = masonryCalc.isZsaluko
        ? masonryCalc.zsalukoConcreteM3 * calcConfig.concretePricePerM3 +
          masonryCalc.grossPcs * calcConfig.masonryBrickPricePerPiece
        : masonryCalc.netArea * calcConfig.masonryMortarPricePerM2 +
          masonryCalc.grossPcs * calcConfig.masonryBrickPricePerPiece;
    } else if (activeTab === 'insulation' && insulationCalc.isReady) {
      materialNet = (insulationCalc.boardPcs * 0.5) * calcConfig.insulationPricePerM2;
    } else if (activeTab === 'tiling' && tilingCalc.isReady) {
      if (tilingType === 'tile') {
        materialNet =
          tilingCalc.tilesM2 * calcConfig.tilingTilePricePerM2 +
          tilingCalc.adhesiveBags * 25 * calcConfig.tilingAdhesivePricePerKg;
      } else if (tilingType === 'screed' && tilingScreedCost.hasValidPrice && tilingScreedCost.screedCostNet !== null) {
        materialNet = tilingScreedCost.screedCostNet;
      }
    } else if (activeTab === 'drywall' && drywallCalc.isReady) {
      materialNet = (drywallCalc.boardCount * 2.4) * calcConfig.drywallBoardPricePerM2;
    } else if (activeTab === 'roofing' && roofingCalc.isReady) {
      materialNet = roofingCalc.actualRoofArea * calcConfig.roofingTilePricePerM2;
    } else if (activeTab === 'rafter' && rafterCalc.isReady) {
      materialNet = rafterCalc.totalLumberVolumeM3 * calcConfig.rafterLumberPricePerM3;
    } else if (activeTab === 'cable' && cableCalc.isReady) {
      const len = parseNumberValue(cableLength) ?? 0;
      if (cablePricingMode === 'custom_per_meter') {
        materialNet = customCablePricePerM !== null ? len * customCablePricePerM : 0;
      } else if (cablePricingMode === 'per_meter_gauge') {
        materialNet =
          len * (calcConfig.cableBasePricePerM + cableCalc.recommendedGauge * calcConfig.cableGaugePricePerMm2);
      } else {
        materialNet =
          len * calcConfig.cableBasePricePerM +
          cableCalc.recommendedGauge * calcConfig.cableGaugePricePerMm2;
      }
    } else if (activeTab === 'paint' && paintCalc.isReady) {
      materialNet =
        paintCalc.paintLiters * calcConfig.paintPricePerLiter +
        paintCalc.glettBags * calcConfig.puttyBagPrice;
    } else if (activeTab === 'paving' && pavingCalc.isReady) {
      materialNet =
        pavingCalc.procuredAreaM2 * calcConfig.pavingStonePricePerM2 +
        pavingCalc.borderStones * calcConfig.pavingBorderPricePerPiece +
        pavingCalc.beddingM3 * calcConfig.pavingBeddingPricePerM3;
    } else if (activeTab === 'earthwork' && earthCalc.isReady) {
      machineryNet = earthCalc.bankM3 * calcConfig.earthworkPricePerM3;
      materialNet = earthCalc.gravelTonnes * calcConfig.gravelPricePerTonne;
    } else if (activeTab === 'underfloor' && underfloorCalc.isReady) {
      materialNet =
        underfloorCalc.totalPipeM * calcConfig.underfloorPipePricePerM +
        underfloorCalc.screedM3 * calcConfig.underfloorScreedPricePerM3 +
        underfloorCalc.circuits * calcConfig.underfloorCircuitPrice;
    }

    const baseForLabor = materialNet + machineryNet;
    const laborNet = baseForLabor * (calcConfig.laborCostMultiplier - 1);
    const subtotalNet = materialNet + machineryNet + laborNet;
    const vatAmount = subtotalNet * (calcConfig.vatRatePercent / 100);
    const totalGross = subtotalNet + vatAmount;

    return {
      materialNet: Math.round(materialNet),
      machineryNet: Math.round(machineryNet),
      laborNet: Math.round(laborNet),
      subtotalNet: Math.round(subtotalNet),
      vatAmount: Math.round(vatAmount),
      totalGross: Math.round(totalGross),
    };
  }, [activeTab, concreteCalc, concreteProcurementMode, concreteSiteMixCosts, masonryCalc, insulationCalc, tilingCalc, tilingType, tilingScreedCost, drywallCalc, roofingCalc, rafterCalc, cableCalc, paintCalc, pavingCalc, earthCalc, underfloorCalc, cableLength, cablePricingMode, customCablePricePerM, calcConfig]);

  const activeReport = useMemo(() => {
    if (!isCurrentCalcReady) return null;
    if (activeTab === 'formwork') {
      return buildFormworkReport(formworkInput, formworkCalc, formworkPricing, formworkCosts, {
        advancedInput: formworkAdvancedInput,
        advancedCosts: formworkAdvancedCosts,
      });
    }
    if (activeTab === 'rebar') {
      return buildRebarReport(rebarInput, rebarCalc, rebarPricing, rebarCosts);
    }
    if (activeTab === 'plaster') {
      return buildPlasterReport(plasterInput, plasterCalc, plasterPricing, plasterCosts);
    }
    const concreteShapeLabel =
      concreteShape === 'slab' ? 'Lemezalap / Födém' : concreteShape === 'strip' ? 'Sávalap / Koszorú' : concreteShape === 'beam' ? 'Gerenda' : 'Pillér / Oszlop';
    const drywallTypeLabel =
      dwType === 'wall1' ? '1 rétegű válaszfal' : dwType === 'wall2' ? '2 rétegű válaszfal' : 'Álmennyezet';
    const tileTypeLabel =
      tileType === 'ceramic' ? 'Kerámia tetőcserép' : tileType === 'concrete' ? 'Betoncserép' : 'Trapézlemez / Cserepeslemez';
    const rafterSectionLabel =
      rafterSection === '10x20' ? '10×20 cm' : rafterSection === '10x15' ? '10×15 cm' : '7,5×15 cm';
    const ufInsLabel =
      ufInsulation === 'passive' ? 'Passzív / Alacsony energia' : ufInsulation === 'modern' ? 'Modern' : ufInsulation === 'average' ? 'Átlagos' : 'Régi szigeteletlen';

    return buildCalculatorReport({
      activeTab,
      hasPricing: hasRequiredPrices,
      calcConfig,
      costEstimate,
      concrete: {
        shape: concreteShapeLabel,
        length: String(cLength || 0),
        width: String(cWidth || 0),
        height: String(cHeight || 0),
        count: concreteShape === 'column' || concreteShape === 'beam' ? String(cCount || 1) : '',
        grade: cGrade,
        wastePercent: parseNumberValue(cWaste) ?? calcConfig.concreteDefaultWastePercent,
        ...concreteCalc,
        procurementMode: concreteProcurementMode,
        cementPricePerBag: concreteSiteMixCosts.cementPricePerBag,
        soderPricePerTonne: concreteSiteMixCosts.soderPricePerTonne,
      },
      masonry: {
        length: String(wLength || 0),
        height: String(wHeight || 0),
        deduction: String(wDeduction || 0),
        wastePercent: parseNumberValue(wWaste) ?? calcConfig.masonryDefaultWastePercent,
        ...masonryCalc,
      },
      insulation: {
        thicknessCm: String(insulationCm || 0),
        grossArea: String(insArea || 0),
        deduction: String(insDeduction || 0),
        ...insulationCalc,
      },
      tiling: {
        type: tilingType,
        area: String(tArea || 0),
        tileSize: tTileSize,
        thicknessMm: String(tThicknessMm || 0),
        wastePercent: parseNumberValue(tWaste) ?? calcConfig.tilingDefaultWastePercent,
        ...tilingCalc,
        screedBagPrice: tilingScreedCost.bagPrice,
      },
      drywall: {
        typeLabel: drywallTypeLabel,
        area: drywallGeometryMode === 'dimensions' ? String(drywallCalc.computedArea || 0) : String(dwArea || 0),
        geometryMode: drywallGeometryMode,
        lengthM: drywallGeometryMode === 'dimensions' ? String(dwLength || 0) : undefined,
        heightM: drywallGeometryMode === 'dimensions' ? String(dwHeight || 0) : undefined,
        ...drywallCalc,
      },
      roofing: {
        footprint: String(roofFootprint || 0),
        angle: String(roofAngle || 0),
        tileTypeLabel,
        ...roofingCalc,
      },
      rafter: {
        span: String(rSpan || 0),
        angle: String(rAngle || 0),
        overhang: String(rOverhang || 0),
        spacing: String(rSpacing || 85),
        roofLength: String(rRoofLength || ''),
        sectionLabel: rafterSectionLabel,
        ...rafterCalc,
      },
      cable: {
        phase: cablePhase,
        powerKw: cablePower,
        lengthM: cableLength,
        material: cableMaterial,
        cosPhi: cableCosPhi,
        ...cableCalc,
        pricingMode: cablePricingMode,
        customPricePerM: customCablePricePerM,
      },
      paint: {
        roomLength,
        roomWidth,
        roomHeight,
        openingArea,
        surfaceMode: paintSurfaceMode,
        coats: paintCoats,
        coverage: paintCoverage,
        glettThickness: glettThickness,
        ...paintCalc,
      },
      paving: {
        area: pavingArea,
        perimeter: pavingPerimeter,
        thickness: pavingThickness,
        pattern: pavingPattern,
        beddingThickness,
        wastePercent: pavingPattern === 'diagonal' ? calcConfig.pavingDiagonalWastePercent : calcConfig.pavingStandardWastePercent,
        ...pavingCalc,
        palletMode: pavingPalletMode,
        palletSizeM2: pavingCalc.palletSizeM2,
        procuredAreaM2: pavingCalc.procuredAreaM2,
        informativePallets: pavingCalc.informativePallets,
      },
      earthwork: {
        type: earthType,
        length: earthLength,
        width: earthWidth,
        depth: earthDepth,
        soilType,
        gravelBedThickness,
        ...earthCalc,
      },
      underfloor: {
        area: ufArea,
        insulationLabel: ufInsLabel,
        spacing: ufSpacing,
    maxCircuit: ufMaxCircuit,
    ...underfloorCalc,
  },
});
}, [
  isCurrentCalcReady, activeTab, hasRequiredPrices, calcConfig, costEstimate,
  formworkInput, formworkCalc, formworkPricing, formworkCosts, formworkAdvancedInput, formworkAdvancedCosts,
  rebarInput, rebarCalc, rebarPricing, rebarCosts,
  plasterInput, plasterCalc, plasterPricing, plasterCosts,
    concreteShape, cLength, cWidth, cHeight, cCount, cGrade, cWaste, concreteCalc, concreteProcurementMode, concreteSiteMixCosts,
    wLength, wHeight, wDeduction, wWaste, masonryCalc,
    insulationCm, insArea, insDeduction, insulationCalc,
    tilingType, tArea, tTileSize, tThicknessMm, tWaste, tilingCalc, tilingScreedCost, tScreedBagPrice,
    dwType, drywallGeometryMode, dwArea, dwLength, dwHeight, drywallCalc,
    roofFootprint, roofAngle, tileType, roofingCalc,
    rSpan, rAngle, rOverhang, rSpacing, rRoofLength, rafterSection, rafterCalc,
    cablePhase, cablePower, cableLength, cableMaterial, cableCosPhi, cableCalc, cablePricingMode, customCablePricePerM,
    roomLength, roomWidth, roomHeight, openingArea, paintSurfaceMode, paintCoats, paintCoverage, glettThickness, paintCalc,
    pavingArea, pavingPerimeter, pavingThickness, pavingPattern, beddingThickness, pavingPalletMode, pavingCalc,
    earthType, earthLength, earthWidth, earthDepth, soilType, gravelBedThickness, earthCalc,
    ufArea, ufInsulation, ufSpacing, ufMaxCircuit, underfloorCalc,
  ]);

  // --------------------------------------------------------------------------
  // SUMMARY TEXT GENERATOR & COPY ACTION
  // --------------------------------------------------------------------------
  const getActiveSummaryText = () => {
    let text = `=== ÉPÍTŐTUDÁS SZÁMÍTÁSI ÖSSZEGZŐ ===\nModul: `;
    if (activeTab === 'concrete') {
      text += `Beton & Zsaluzat Kalkulátor\n`;
      text += `- Beszerzési mód: ${concreteProcurementMode === 'site_mix' ? 'Helyszíni betonkeverés' : 'Transzportbeton'}\n`;
      text += `- Típus / Alak: ${concreteShape}\n`;
      text += `- Nettó térfogat: ${concreteCalc.netVol} m³\n`;
      text += `- Bruttó betonigény (${parseNumberValue(cWaste) ?? calcConfig.concreteDefaultWastePercent}% ráhagyással): ${concreteCalc.grossVol} m³\n`;
      if (concreteProcurementMode === 'site_mix') {
        text += `- Irányadó kategória: ${cGrade} (nem garantált szilárdsági osztály)\n`;
        text += `- Cement szükséglet: ${concreteCalc.cementBags25kg} zsák (25 kg/zsák - össz: ${concreteCalc.totalCementKg} kg)\n`;
        text += `- Mosott sóder (0-24) szükséglet: ${concreteCalc.soderTons} tonna (~${concreteCalc.soderM3} m³)\n`;
        text += `- Keverővíz szükséglet: ${concreteCalc.waterLiters} liter\n`;
        if (concreteSiteMixCosts.hasValidPrices && concreteSiteMixCosts.siteMixMaterialCost !== null) {
          text += `- Cementköltség: ${(concreteSiteMixCosts.cementCost ?? 0).toLocaleString('hu-HU')} Ft | Sóderköltség: ${(concreteSiteMixCosts.soderCost ?? 0).toLocaleString('hu-HU')} Ft | Helyszíni anyagköltség: ${concreteSiteMixCosts.siteMixMaterialCost.toLocaleString('hu-HU')} Ft\n`;
        } else {
          text += `- Helyszíni anyagköltség: ármegadás szükséges (cement Ft/zsák és sóder Ft/tonna)\n`;
        }
        text += `- Megjegyzés: A feltüntetett anyagmennyiségek tájékoztató jellegű becslések. Nem minősülnek szabványos betonreceptúrának, és nem igazolják a megadott betonminőség vagy szerkezeti megfelelőség elérését.\n`;
      } else {
        text += `- Beton minőség: ${cGrade}\n`;
        text += `- Transzportbeton egységár: ${calcConfig.concretePricePerM3.toLocaleString('hu-HU')} Ft/m³ | Betonanyagköltség: ${Math.round(concreteCalc.grossVol * calcConfig.concretePricePerM3).toLocaleString('hu-HU')} Ft\n`;
      }
      text += `- Becsült betonacél: ${concreteCalc.rebarKg} kg\n`;
      text += `- Zsaluzási felület: ${concreteCalc.formArea} m²\n`;
    } else if (activeTab === 'masonry') {
      text += `Falazóanyag & Habarcs Kalkulátor\n`;
      text += `- Téglatípus: ${masonryCalc.brickName}\n`;
      text += `- Nettó falfelület: ${masonryCalc.netArea} m²\n`;
      text += `- Szükséges téglaszám (${parseNumberValue(wWaste) ?? calcConfig.masonryDefaultWastePercent}% vágási veszteséggel): ${masonryCalc.grossPcs} db\n`;
      text += `- Kerekített raklapszám: ${masonryCalc.pallets} raklap\n`;
      if (masonryCalc.isZsaluko) {
        text += `- Kiöntőbeton szükséglet: ${masonryCalc.zsalukoConcreteM3} m³\n`;
      } else {
        text += `- Habarcs / Ragasztó: ${masonryCalc.mortarBags} zsák (${masonryCalc.mortarName})\n`;
      }
    } else if (activeTab === 'insulation') {
      text += `Hőszigetelés & U-érték Energetikai Kalkulátor\n`;
      text += `- Meglévő szerkezet: ${insulationCalc.baseName}\n`;
      text += `- Hőszigetelés: ${insulationCalc.matName} (${insulationCm} cm)\n`;
      text += `- Eredő hőátbocsátási tényező (U-érték): ${insulationCalc.uValue} W/m²K\n`;
      text += `- KNE 7/2006 (TNM) Energetikai Minősítés: ${insulationCalc.passesKNE ? 'MEGFELELT (U <= 0.24 W/m²K)' : 'NEM FELELT MEG (Vastagabb szigetelés javasolt!)'}\n`;
      text += `- Hőszigetelő táblák száma: ${insulationCalc.boardPcs} db (${insulationCalc.boardPcs * 0.5} m²)\n`;
      text += `- Ragasztó- és beágyazó habarcs: ${insulationCalc.adhesiveBags} zsák (25 kg/zsák)\n`;
      text += `- Rögzítő dűbelek száma: ${insulationCalc.dowelPcs} db (6 db/m²)\n`;
      text += `- Üvegszövet háló: ${insulationCalc.meshM2} m²\n`;
      text += `- Színező alapozó: ${insulationCalc.primerLiters} liter\n`;
      text += `- Megjegyzés: A megadott Ft/m² ár kizárólag a hőszigetelő táblák költségét tartalmazza; a ragasztó, dűbel, üvegszövet háló és alapozó ára nincs benne.\n`;
    } else if (activeTab === 'tiling') {
      text += `Vakolat, Esztrich & Burkolat Kalkulátor\n`;
      if (tilingType === 'tile') {
        text += `- Burkolólap igény (${parseNumberValue(tWaste) ?? calcConfig.tilingDefaultWastePercent}% vágási veszteséggel): ${tilingCalc.tilesM2} m²\n`;
        text += `- Csemperagasztó: ${tilingCalc.adhesiveBags} zsák (25 kg/zsák)\n`;
        text += `- Kenhető vízszigetelés / Folyékony fólia: ${tilingCalc.waterproofingKg} kg\n`;
        text += `- Fugázó anyag: ${tilingCalc.groutKg} kg\n`;
        text += `- Megjegyzés: Részleges költségbecslés — a végösszeg csak a burkolólap és a csemperagasztó árát tartalmazza; a fugázó, a kenhető vízszigetelés és a mélyalapozó költsége nincs benne.\n`;
      } else if (tilingType === 'screed') {
        text += `- Szárazesztrich (anyagveszteség / ráhagyás: ${parseNumberValue(tWaste) ?? calcConfig.tilingDefaultWastePercent}%): ${tilingCalc.screedBags} zsák (25 kg/zsák)\n`;
        if (tilingScreedCost.hasValidPrice && tilingScreedCost.bagPrice !== null && tilingScreedCost.screedCostNet !== null) {
          text += `- Zsák egységár: ${tilingScreedCost.bagPrice.toLocaleString('hu-HU')} Ft/zsák | Esztrich anyagköltség: ${tilingScreedCost.screedCostNet.toLocaleString('hu-HU')} Ft\n`;
        } else {
          text += `- Esztrich anyagköltség: árbevitel szükséges (opcionális Ft / 25 kg-os zsák)\n`;
        }
      } else {
        text += `- Vakolat habarcs (általános 19 kg/m²/cm becslés, anyagveszteség / ráhagyás: ${parseNumberValue(tWaste) ?? calcConfig.tilingDefaultWastePercent}%): ${tilingCalc.screedBags} zsák (25 kg/zsák)\n`;
        text += `- Tájékoztatás: A részletes, gyártói anyagnormákon alapuló vakolási számítás a dedikált Vakolás kalkulátorban érhető el.\n`;
      }
      text += `- Mélyalapozó: ${tilingCalc.primerLiters} liter\n`;
    } else if (activeTab === 'drywall') {
      text += `Gipszkarton Kalkulátor\n`;
      text += `- Karton típus: ${drywallCalc.boardNames}\n`;
      text += `- Számítási mód: ${drywallGeometryMode === 'dimensions' ? `Pontos méretek (${dwLength} × ${dwHeight} m = ${drywallCalc.computedArea} m²)` : `Terület alapú becslés (${dwArea} m²)`}\n`;
      text += `- Táblaszám (120x200cm): ${drywallCalc.boardCount} db\n`;
      text += `- Főprofilok (CW/CD): ${drywallCalc.mainProfileFm} fm\n`;
      text += `- Keretprofilok (UW/UD): ${drywallCalc.perimeterProfileFm} fm\n`;
      text += `- Hézagoló gipsz: ${drywallCalc.jointFillerKg} kg\n`;
      text += `- Hézagerősítő szalag: ${drywallCalc.tapeM} m\n`;
      text += `- Rögzítőcsavarok: ${drywallCalc.screwsPcs} db\n`;
      text += `- Belső kőzetgyapot szigetelés: ${drywallCalc.insulationM2} m²\n`;
    } else if (activeTab === 'roofing') {
      text += `Tetőfedés & Cserép Kalkulátor\n`;
      text += `- Valós tetőfelület (${roofAngle}° dőlésszöggel): ${roofingCalc.actualRoofArea} m²\n`;
      text += `- Szükséges cserepek / lemez: ${roofingCalc.totalTiles} db\n`;
      text += `- Kúpcserép: ${roofingCalc.ridgeTiles} db\n`;
      text += `- Tetőléc szükséglet: ${roofingCalc.battenFm} fm\n`;
      text += `- Ellenléc (kontraléc): ${roofingCalc.counterBattenFm} fm\n`;
      text += `- Páraáteresztő tetőfólia: ${roofingCalc.membraneM2} m²\n`;
    } else if (activeTab === 'rafter') {
      text += `Szarufahossz & Tetőszerkezet Kalkulátor\n`;
      text += `- Épület fél-fesztávolsága (L_v): ${rSpan} m\n`;
      text += `- Tető dőlésszöge (α): ${rAngle}° (cos(α) = ${rafterCalc.cosAlpha})\n`;
      text += `- Eresz túlnyúlás (L_eresz): ${rOverhang} m\n`;
      text += `- Teljes vízszintes vetület: ${rafterCalc.totalHoriz} m\n`;
      text += `- Szarufa ferde hossza (L_szarufa): ${rafterCalc.rafterLength} m\n`;
      text += `- Ajánlott szabványos fűrészáru hossz: ${rafterCalc.stdStockLength}.0 m-es szálak\n`;
      if (rafterCalc.totalRaftersBothSides > 0) {
        text += `- Szarufaállások (párok) száma: ${rafterCalc.raftersPerSide} állás\n`;
        text += `- Szükséges szarufák száma (${rRoofLength}m tetőhossznál): ${rafterCalc.totalRaftersBothSides} db (mindkét oldal)\n`;
        text += `- Összes rendelendő szarufaanyag: ${rafterCalc.totalLumberMeters} fm (~${rafterCalc.totalLumberVolumeM3} m³ fűrészáru)\n`;
      }
    } else if (activeTab === 'cable') {
      text += `Kábel Keresztmetszet & Feszültségesés Kalkulátor\n`;
      text += `- Rendszer: ${cablePhase === '1phase' ? '1-fázis (230V)' : '3-fázis (400V)'}\n`;
      text += `- Teljesítmény: ${cablePower} kW | Kábelhossz: ${cableLength} m\n`;
      text += `- Kiszámított Áramfelvétel: ${cableCalc.currentA} Amper\n`;
      text += `- Ajánlott Vezeték Keresztmetszet: ${cableCalc.recommendedGauge} mm² (${cableMaterial === 'cu' ? 'Réz Cu' : 'Alumínium Al'})\n`;
      text += `- Feszültségesés: ${cableCalc.deltaV} V (${cableCalc.deltaPercent}% - ${cableCalc.isOk ? 'MEGFELELT ≤ 2.5%' : 'FIGYELEM: Nagy feszültségesés!'})\n`;
      const cableModeText =
        cablePricingMode === 'per_meter_gauge'
          ? 'Méterenkénti keresztmetszeti felár (Ft/m/mm²)'
          : cablePricingMode === 'custom_per_meter'
            ? 'Egyedi folyóméterár (Ft/m)'
            : 'Egyszeri keresztmetszeti felár (Ft/mm²)';
      text += `- Árazási mód: ${cableModeText}\n`;
      if (hasRequiredPrices) {
        text += `- Nettó anyagköltség: ${costEstimate.materialNet.toLocaleString('hu-HU')} Ft | Bruttó összesen (${calcConfig.vatRatePercent}% ÁFA): ${costEstimate.totalGross.toLocaleString('hu-HU')} Ft\n`;
      }
    } else if (activeTab === 'paint') {
      text += `Festék & Glettanyag Kalkulátor\n`;
      text += `- Szoba méretek: ${roomLength}m x ${roomWidth}m x ${roomHeight}m\n`;
      text += `- Felület típusa: ${paintSurfaceMode === 'walls_only' ? 'Csak oldalfalak' : 'Falak és mennyezet'}\n`;
      text += `- Számított Nettó Falfelület: ${paintCalc.wallArea} m² | Teljes felület (${paintSurfaceMode === 'walls_only' ? 'csak oldalfalak' : 'plafonnal'}): ${paintCalc.totalArea} m²\n`;
      text += `- Festékigény (${paintCoats} rétegben): ${paintCalc.paintLiters} liter (${paintCalc.cans14L}x 14L + ${paintCalc.cans5L}x 5L + ${paintCalc.cans25L}x 2.5L vödör)\n`;
      text += `- Glettanyag igénylés (${glettThickness} mm vastagságban): ${paintCalc.glettKg} kg (${paintCalc.glettBags} zsák 25kg)\n`;
    } else if (activeTab === 'paving') {
      text += `Térkő, Szegélykő & Besöprőhomok Kalkulátor\n`;
      text += `- Nettó szükséglet: ${pavingCalc.netArea} m² | Veszteséggel növelt: ${pavingCalc.grossArea} m²\n`;
      text += `- Beszerzési mód: ${pavingPalletMode === 'full_pallet' ? 'Teljes raklapos beszerzés' : 'Egyedi mennyiségi beszerzés'} (${pavingCalc.palletSizeM2} m²/raklap)\n`;
      text += `- Raklapszám: ${pavingPalletMode === 'full_pallet' ? `${pavingCalc.pallets} teljes raklap` : `~${pavingCalc.informativePallets} raklap (tájékoztató)`} | Tényleges beszerzendő: ${pavingCalc.procuredAreaM2} m²\n`;
      text += `- Szegélykő igénylés: ${pavingCalc.borderStones} db (${pavingPerimeter} m hosszon)\n`;
      text += `- Szegélyágyazati C12/15 Beton: ${pavingCalc.borderConcreteM3} m³\n`;
      text += `- Ágyazati Zúzottkő: ${pavingCalc.beddingM3} m³ | Besöprő Quartzhomok: ${pavingCalc.jointSandKg} kg\n`;
    } else if (activeTab === 'earthwork') {
      text += `Földkitermelés & Kavicságyazat Tömörödési Kalkulátor\n`;
      text += `- Gödör Térfogat (Tömör helyszíni): ${earthCalc.bankM3} m³\n`;
      text += `- Kiemelt Laza Földtömeg: ${earthCalc.looseM3} m³ (~${earthCalc.truckLoads} teherautó fuvar)\n`;
      text += `- Tömörített Zúzottkő Ágyazat: ${earthCalc.gravelTonnes} tonna (~${earthCalc.gravelM3} m³ laza kavics)\n`;
    } else if (activeTab === 'underfloor') {
      text += `Padlófűtés Csőigény & Hőigény Kalkulátor\n`;
      text += `- Fűtött Alapterület: ${ufArea} m² | Becsült Hőveszteség: ${underfloorCalc.heatLossKw} kW\n`;
      text += `- Szükséges PE-RT csőhossz: ${underfloorCalc.totalPipeM} m (${ufSpacing} csőtávolsággal)\n`;
      text += `- Körök száma (max ${ufMaxCircuit}m/kör): ${underfloorCalc.circuits} kör (átlag ${underfloorCalc.avgCircuitM}m/kör)\n`;
      text += `- Teljes esztrichréteg vastagsága: ${underfloorCalc.screedThicknessCm} cm\n`;
      text += `- Szükséges Esztrich Beton: ${underfloorCalc.screedM3} m³\n`;
    } else if (activeTab === 'formwork' && formworkCalc.isReady) {
      text += `Zsaluzási Kalkulátor — ${FORMWORK_WORK_TYPE_LABELS[fwWorkType]}\n`;
      text += `- Költségmód: ${fwCostMode === 'rental' ? 'Bérlés' : fwCostMode === 'compare' ? 'Vásárlás és bérlés összehasonlítása' : 'Vásárlás'}\n`;
      text += `- Nettó zsaluzandó felület: ${formworkCalc.netAreaM2} m² | Bruttó zsaluhéj (+${formworkCalc.wastePercent}%): ${formworkCalc.grossSheathingAreaM2} m²\n`;
      text += `- Teljes projekt táblaigénye: ${formworkCalc.panelsPerCycle} db | Beszerzendő zsalutáblák (${formworkCalc.reuseCycles} ciklus): ${formworkCalc.panelsToProcure} db (${fwPanelLength} × ${fwPanelWidth} m)\n`;
      text += `- Faanyag (${fwLumberSection} cm): ${formworkCalc.lumberGrossFm} fm (${formworkCalc.lumberVolumeM3} m³)\n`;
      text += `- Merevítők: ${formworkCalc.bracingCount} db (${formworkCalc.bracingLengthFm} fm) | Támaszok: ${formworkCalc.propCount} db | Kötőelemek: ${formworkCalc.tieCount} db\n`;
      if (formworkAdvancedCosts.active.excludedItems.length > 0) {
        text += `- Kizárt költségelemek: ${formworkAdvancedCosts.active.excludedItems.join(', ')}\n`;
      }
      if (fwCostMode === 'compare') {
        if (formworkAdvancedCosts.isComparisonReady) {
          text += `- Vásárlás bruttó: ${formworkAdvancedCosts.purchase.totalGross.toLocaleString('hu-HU')} Ft | Bérlés bruttó: ${formworkAdvancedCosts.rental.totalGross.toLocaleString('hu-HU')} Ft\n`;
          text += `- Különbség (megadott adatok alapján): ${formworkAdvancedCosts.differenceGross.toLocaleString('hu-HU')} Ft (${formworkAdvancedCosts.lowerGrossOption === 'purchase' ? 'Vásárlás alacsonyabb' : formworkAdvancedCosts.lowerGrossOption === 'rental' ? 'Bérlés alacsonyabb' : 'Megegyező'})\n`;
          if (formworkAdvancedCosts.rental.depositNet > 0) {
            text += `- Visszatérítendő kaució (külön kezelve): ${formworkAdvancedCosts.rental.depositNet.toLocaleString('hu-HU')} Ft\n`;
          }
        } else {
          text += `- Összehasonlítás: hiányzó árak vagy bérleti időtartam\n`;
        }
      } else if (formworkAdvancedCosts.active.hasRequiredPrices) {
        const s = formworkAdvancedCosts.active;
        text += `- Anyag / Bérleti díj (nettó): ${s.materialNet.toLocaleString('hu-HU')} Ft | Munkadíj: ${s.laborNet.toLocaleString('hu-HU')} Ft | Szállítás, tisztítás & egyéb: ${s.otherTotalNet.toLocaleString('hu-HU')} Ft\n`;
        text += `- Várható bruttó végösszeg (${s.vatRatePercent}% ÁFA): ${s.totalGross.toLocaleString('hu-HU')} Ft\n`;
        if (fwCostMode === 'rental' && s.depositNet > 0) {
          text += `- Visszatérítendő kaució – lekötött pénzügyi összeg: ${s.depositNet.toLocaleString('hu-HU')} Ft\n`;
        }
      }
    } else if (activeTab === 'rebar' && rebarCalc.isReady) {
      text += `Betonacél- és Vasaláskalkulátor — ${REBAR_WORK_TYPE_LABELS[rbWorkType]}\n`;
      text += `- Összes elem: ${rebarCalc.totalPieces} db | Összes acélhossz (ráhagyással): ${rebarCalc.grossLengthFm} fm\n`;
      text += `- Összes tömeg: ${rebarCalc.totalWeightKg} kg (${rebarCalc.totalWeightTons} tonna)\n`;
      text += `- Beszerzés: ${rebarCalc.totalProcurementText}\n`;
      for (const row of rebarCalc.diameterBreakdown) {
        text += `  • Ø${row.diameterMm} mm: ${row.pieces} db, ${row.grossFm} fm, ${row.totalKg} kg\n`;
      }
      if (rebarCosts.hasRequiredPrices) {
        text += `- Anyagköltség: ${rebarCosts.materialNet.toLocaleString('hu-HU')} Ft | Munkadíj: ${rebarCosts.laborNet.toLocaleString('hu-HU')} Ft | Szállítás & Egyéb: ${rebarCosts.otherTotalNet.toLocaleString('hu-HU')} Ft\n`;
        text += `- Várható bruttó végösszeg (${rebarCosts.vatRatePercent}% ÁFA): ${rebarCosts.totalGross.toLocaleString('hu-HU')} Ft\n`;
      }
    } else if (activeTab === 'plaster' && plasterCalc.isReady) {
      text += `Vakolási Kalkulátor — ${PLASTER_WORK_TYPE_LABELS[plWorkType]}\n`;
      text += `- Bruttó / Nettó felület: ${plasterCalc.grossAreaM2} m² / ${plasterCalc.netAreaM2} m² (nyílások: ${plasterCalc.openingsAreaM2} m²)\n`;
      text += `- Vakolat térfogat: ${plasterCalc.plasterVolumeM3} m³ | Tömeg (+${plWaste}%): ${plasterCalc.grossPlasterKg} kg (${plasterCalc.packsCount} ${plasterCalc.packUnit})\n`;
      if (plasterCalc.primerLiters > 0) text += `- Mélyalapozó: ${plasterCalc.primerLiters} liter\n`;
      if (plasterCalc.bondingBridgeKg > 0) text += `- Tapadóhíd: ${plasterCalc.bondingBridgeKg} kg\n`;
      if (plasterCalc.meshAreaM2 > 0) text += `- Üvegszövet háló: ${plasterCalc.meshAreaM2} m²\n`;
      if (plasterCalc.cornerBeadFm > 0 || plasterCalc.guideRailFm > 0) {
        text += `- Profilok: Élvédő ${plasterCalc.cornerBeadFm} fm | Vezetősín ${plasterCalc.guideRailFm} fm\n`;
      }
      if (plasterCosts.hasRequiredPrices) {
        text += `- Anyagköltség: ${plasterCosts.materialNet.toLocaleString('hu-HU')} Ft | Munkadíj: ${plasterCosts.laborNet.toLocaleString('hu-HU')} Ft | Szállítás & Egyéb: ${plasterCosts.otherTotalNet.toLocaleString('hu-HU')} Ft\n`;
        text += `- Várható bruttó végösszeg (${plasterCosts.vatRatePercent}% ÁFA): ${plasterCosts.totalGross.toLocaleString('hu-HU')} Ft\n`;
      }
    }

    text += `\nGenerálva az ÉpítőTudás Építőipari Számítási Moduljával (${new Date().toLocaleDateString('hu-HU')})`;
    return text;
  };

  const handleCopySummary = async () => {
    const ok = await copyTextToClipboard(getActiveSummaryText());
    if (ok) {
      setCopied(true);
      scheduleTimeout(() => setCopied(false), 3500);
    } else {
      toast.error('Az összegzés másolása nem sikerült. Kérjük, másold ki manuálisan.');
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="bg-[#f8fafc] text-[#1e293b] min-h-screen pb-20">
      <div className="print:hidden">
      {/* Hero Header */}
      <div className="bg-primary text-white border-b border-primary-700 py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto space-y-4">
          {/* Breadcrumb Navigation */}
          <div className="flex items-center gap-2 text-xs text-gray-400 flex-wrap">
            <button
              onClick={() => onNavigate('home')}
              className="hover:text-white transition-colors flex items-center gap-1"
            >
              Főoldal
            </button>
            <ChevronRight size={13} />
            <button
              onClick={() => onNavigate('tudastar')}
              className="hover:text-white transition-colors"
            >
              Tudástár
            </button>
            <ChevronRight size={13} />
            <button
              onClick={() => navigateToCategoriesRoot()}
              className="hover:text-white transition-colors"
            >
              Kalkulátorok
            </button>
            {activeCategoryObj && (
              <>
                <ChevronRight size={13} />
                <button
                  onClick={() => navigateToCategory(activeCategoryObj.id)}
                  className="hover:text-white transition-colors"
                >
                  {activeCategoryObj.subtitle}
                </button>
              </>
            )}
            {activeCalculationObj && (
              <>
                <ChevronRight size={13} />
                <span className="text-gray-200 font-medium truncate max-w-[200px]">
                  {activeCalculationObj.title}
                </span>
              </>
            )}
          </div>

          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-2">
              <h1 className="text-3xl md:text-4xl font-extrabold text-white tracking-tight uppercase">
                SZÁMÍTÁSOK
              </h1>
              <p className="text-gray-300 text-sm md:text-base max-w-3xl leading-relaxed">
                Építőipari számítások, képletek és gyakorlati példák egy helyen.
              </p>
            </div>

            {/* Quick Action Navigation */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                onClick={() => navigateToCategoriesRoot()}
                className={`inline-flex items-center gap-2 px-4 py-2.5 font-bold text-xs rounded-xl shadow-md transition-all ${
                  viewMode !== 'interactive-calculators'
                    ? 'bg-accent text-black'
                    : 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
                }`}
              >
                <BookOpen size={15} /> Számítási Tudásbázis
              </button>
              <button
                onClick={() => navigateToInteractive(activeTab)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 font-bold text-xs rounded-xl shadow-md transition-all ${
                  viewMode === 'interactive-calculators'
                    ? 'bg-accent text-black'
                    : 'bg-white/10 text-white hover:bg-white/20 border border-white/20'
                }`}
              >
                <Calculator size={15} /> Interaktív Kalkulátorok
              </button>
              <button
                onClick={handlePrint}
                className="inline-flex items-center justify-center p-2.5 bg-white/10 hover:bg-white/20 text-white font-medium text-xs rounded-xl border border-white/20 transition-all"
                title="Nyomtatás vagy PDF mentése"
              >
                <Printer size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-navigation */}
      <SectionSubNav
        ariaLabel="Tudástár navigáció"
        onNavigate={onNavigate}
        items={[
          {
            label: 'Gépek',
            page: 'tool?view=gepek',
            icon: <Drill size={14} className="text-accent" />,
            active: false,
          },
          {
            label: 'Kivitelezési útmutatók',
            page: 'category?type=utmutatok',
            icon: <Construction size={14} className="text-accent" />,
            active: false,
          },
          {
            label: 'Fogalomtár',
            page: 'glossary',
            icon: <BookOpen size={14} className="text-accent" />,
            active: false,
          },
          {
            label: 'Kalkulátorok',
            page: 'calculations',
            icon: <Calculator size={14} className="text-accent" />,
            active: true,
          },
          {
            label: 'Munkavédelem',
            page: 'safety',
            icon: <HardHat size={14} className="text-accent" />,
            active: false,
          },
          {
            label: 'Szabályok és szabványok',
            page: 'standards',
            icon: <Scale size={14} className="text-accent" />,
            active: false,
          },
        ]}
      />

      {/* VIEWMODE 1 & 2: CATEGORIES / CATEGORY LIST / SEARCH */}
      {viewMode !== 'interactive-calculators' && viewMode !== 'detail' && (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          
          {/* Search bar */}
          <div className="bg-white rounded-2xl p-4 border border-gray-200 shadow-sm">
            <div className="relative">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                placeholder="Keress számításra, képletre vagy kifejezésre (pl. beton, terület, pitagorasz, U-érték)..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (e.target.value.trim() && viewMode !== 'category-list') {
                    setViewMode('category-list');
                  }
                }}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 pl-11 pr-4 text-sm text-gray-800 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-accent focus:bg-white transition-all"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-xs font-bold text-gray-400 hover:text-gray-600"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* 1. CATEGORIES TILES VIEW */}
          {!searchQuery && !selectedCategory && (
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-extrabold text-gray-900">Számítási Kategóriák</h2>
                  <p className="text-xs text-gray-500 mt-1">Válassz szakterületet a kapcsolódó képletek és számítások megtekintéséhez</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {MAIN_CATEGORIES.map((cat) => {
                  const IconComp = cat.icon;
                  const itemCount = CALCULATION_ITEMS.filter((item) => item.categoryId === cat.id).length;

                  return (
                    <button
                      key={cat.id}
                      onClick={() => navigateToCategory(cat.id)}
                      className={`group text-left p-6 rounded-2xl border ${cat.borderColor} ${cat.bgColor} shadow-sm transition-all hover:shadow-xl flex flex-col justify-between space-y-4`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-12 h-12 rounded-xl bg-white border border-gray-200 flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform">
                          <IconComp size={24} className="text-primary" />
                        </div>
                        <span className={`text-[11px] font-bold px-2.5 py-1 rounded-md border ${cat.badgeColor}`}>
                          {itemCount} számítás
                        </span>
                      </div>

                      <div>
                        <h3 className="text-base font-extrabold text-gray-900 group-hover:text-primary transition-colors">
                          {cat.title}
                        </h3>
                        <p className="text-xs text-gray-600 mt-2 leading-relaxed">
                          {cat.description}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-gray-200/60 flex items-center justify-between text-xs font-bold text-primary group-hover:translate-x-1 transition-transform">
                        <span>Böngészés témakör szerint</span>
                        <ChevronRight size={16} />
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 2. CATEGORY ITEM TILES GRID (Search results or Category List) */}
          {(selectedCategory || searchQuery) && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => navigateToCategoriesRoot()}
                    className="p-2 bg-white border border-gray-200 rounded-xl hover:bg-gray-50 text-gray-700 transition-colors"
                    title="Vissza a kategóriákhoz"
                  >
                    <ArrowLeft size={18} />
                  </button>
                  <div>
                    <h2 className="text-xl font-extrabold text-gray-900">
                      {searchQuery
                        ? `Keresési eredmények: "${searchQuery}"`
                        : activeCategoryObj?.title || 'Számítások Listája'}
                    </h2>
                    <p className="text-xs text-gray-500 mt-0.5">
                      {filteredItems.length} számítási modul található ebben a nézetben
                    </p>
                  </div>
                </div>
              </div>

              {filteredItems.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-200 p-12 text-center">
                  <HelpCircle size={40} className="mx-auto text-gray-400 mb-3" />
                  <p className="text-gray-600 font-bold text-sm">Nem található számítás a megadott keresési feltételekkel.</p>
                  <button
                    onClick={() => setSearchQuery('')}
                    className="mt-3 px-4 py-2 bg-primary text-white font-bold text-xs rounded-xl"
                  >
                    Keresés törlése
                  </button>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {paginatedItems.map((item) => (
                    <button
                      key={item.id}
                      onClick={() => navigateToDetail(item.id)}
                      className="group bg-white rounded-2xl p-6 border border-gray-200 hover:border-primary text-left shadow-sm hover:shadow-lg transition-all flex flex-col justify-between space-y-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded bg-primary/10 text-primary border border-primary/20">
                            {item.level}
                          </span>
                          {item.calculatorTab && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-800 border border-gray-300 flex items-center gap-1">
                              <Calculator size={11} /> Kalkulátor elérhető
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-bold text-gray-900 group-hover:text-primary transition-colors leading-snug">
                          {item.title}
                        </h3>
                        <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                          {item.shortDesc}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs font-bold text-accent group-hover:translate-x-1 transition-transform">
                        <span>Adatlap megnyitása</span>
                        <ChevronRight size={16} />
                      </div>
                    </button>
                  ))}
                  </div>
                  <PaginationControls
                    currentPage={currentPage}
                    totalPages={totalPages}
                    totalItems={filteredItems.length}
                    itemLabel="számítás"
                    onPageChange={setCurrentPage}
                  />
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* VIEWMODE 3: DETAILED CALCULATION SHEET VIEW */}
      {viewMode === 'detail' && activeCalculationObj && (
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
          
          {/* Back button */}
          <button
            onClick={() => {
              if (selectedCategory) {
                navigateToCategory(selectedCategory);
              } else {
                navigateToCategoriesRoot();
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50 transition-colors shadow-sm"
          >
            <ArrowLeft size={16} /> Vissza a számításokhoz
          </button>

          {/* Main Calculation Document Sheet */}
          <div className="bg-white rounded-3xl border border-gray-200 shadow-xl overflow-hidden">
            
            {/* Document Header */}
            <div className="bg-primary text-white p-6 md:p-8 space-y-3">
              <h1 className="text-2xl md:text-3xl font-extrabold leading-tight">
                {activeCalculationObj.title}
              </h1>
              <p className="text-gray-300 text-sm leading-relaxed">
                {activeCalculationObj.shortDesc}
              </p>
            </div>

            {/* Document Body Sections */}
            <div className="p-6 md:p-8 space-y-8 text-gray-800 text-sm">

              {/* 1. Mi ez? */}
              <div className="space-y-2 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Info size={18} className="text-primary" /> Mi ez?
                </h2>
                <p className="text-gray-700 leading-relaxed text-sm">{activeCalculationObj.miEz}</p>
              </div>

              {/* 2. Mire használjuk? */}
              <div className="space-y-2 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <HardHat size={18} className="text-primary" /> Mire használjuk?
                </h2>
                <p className="text-gray-700 leading-relaxed text-sm">{activeCalculationObj.mireHasznaljuk}</p>
              </div>

              {/* 3. Szükséges adatok */}
              <div className="space-y-3 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <CheckSquare size={18} className="text-primary" /> Szükséges adatok
                </h2>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeCalculationObj.szuksegesAdatok.map((ad, idx) => (
                    <li key={idx} className="flex items-center gap-2 bg-gray-50 p-2.5 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700">
                      <CheckCircle2 size={15} className="text-accent shrink-0" />
                      <span>{ad}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* 4. Képlet */}
              <div className="space-y-3 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Calculator size={18} className="text-primary" /> Képlet
                </h2>
                <div className="bg-primary/5 border border-primary/20 rounded-2xl p-4 text-center">
                  <div className="font-mono text-base md:text-xl font-bold text-primary tracking-wide">
                    {activeCalculationObj.keplet}
                  </div>
                </div>
              </div>

              {/* 5. Jelölések */}
              <div className="space-y-3 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <FileSpreadsheet size={18} className="text-primary" /> Jelölések
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activeCalculationObj.jelolesek.map((j, idx) => (
                    <div key={idx} className="flex items-center gap-3 bg-gray-50 p-2.5 rounded-xl border border-gray-200 text-xs">
                      <span className="font-mono font-bold text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">{j.symbol}</span>
                      <span className="text-gray-700 font-medium">{j.name}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 6. Számítás lépésről lépésre */}
              <div className="space-y-3 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <TrendingUp size={18} className="text-primary" /> Számítás lépésről lépésre
                </h2>
                <ol className="space-y-2">
                  {activeCalculationObj.lepesek.map((l, idx) => (
                    <li key={idx} className="flex items-start gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200 text-xs text-gray-700">
                      <span className="w-5 h-5 rounded-full bg-primary text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <span className="leading-relaxed">{l}</span>
                    </li>
                  ))}
                </ol>
              </div>

              {/* 7. Gyakorlati példa */}
              <div className="space-y-3 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  Gyakorlati példa
                </h2>
                <div className="bg-gray-50 border border-gray-200 rounded-2xl p-5 space-y-3">
                  <h3 className="font-bold text-gray-900 text-sm">{activeCalculationObj.gyakorlatiPelda.title}</h3>
                  <div className="space-y-1.5 font-mono text-xs text-gray-900">
                    {activeCalculationObj.gyakorlatiPelda.steps.map((st, idx) => (
                      <div key={idx}>• {st}</div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-gray-200 font-bold text-xs text-gray-900 flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-gray-700 shrink-0" />
                    <span>{activeCalculationObj.gyakorlatiPelda.result}</span>
                  </div>
                </div>
              </div>

              {/* 8. Ellenőrzés */}
              <div className="space-y-2 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <CheckCircle2 size={18} className="text-emerald-600" /> Ellenőrzés
                </h2>
                <p className="text-gray-700 text-xs leading-relaxed bg-emerald-50/50 border border-emerald-200 p-3.5 rounded-xl">
                  {activeCalculationObj.ellenorzes}
                </p>
              </div>

              {/* 9. Gyakori hibák */}
              <div className="space-y-3 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <AlertCircle size={18} className="text-red-500" /> Gyakori hibák
                </h2>
                <div className="space-y-2">
                  {activeCalculationObj.gyakoriHibak.map((h, idx) => (
                    <div key={idx} className="flex items-start gap-2 bg-red-50/60 border border-red-200/60 p-3 rounded-xl text-xs text-red-900">
                      <AlertCircle size={15} className="text-red-500 shrink-0 mt-0.5" />
                      <span>{h}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 10. Gyakorlati megjegyzés */}
              <div className="space-y-2 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Info size={18} className="text-primary" /> Gyakorlati megjegyzés
                </h2>
                <p className="text-gray-700 text-xs leading-relaxed bg-gray-50 border border-gray-200 p-3.5 rounded-xl">
                  {activeCalculationObj.gyakorlatiMegjegyzes}
                </p>
              </div>

              {/* 11. Kapcsolódó számítások */}
              <div className="space-y-3 border-b border-gray-100 pb-6">
                <h2 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                  <Layers size={18} className="text-primary" /> Kapcsolódó számítások
                </h2>
                <div className="flex flex-wrap gap-2">
                  {activeCalculationObj.kapcsolodoSzamitasok.map((ksz, idx) => {
                    const matchedItem = CALCULATION_ITEMS.find(
                      (item) =>
                        item.title.toLowerCase() === ksz.toLowerCase() ||
                        item.title.toLowerCase().includes(ksz.toLowerCase()) ||
                        ksz.toLowerCase().includes(item.title.toLowerCase())
                    );

                    if (matchedItem) {
                      return (
                        <button
                          key={idx}
                          onClick={() => navigateToDetail(matchedItem.id)}
                          className="text-xs font-bold bg-primary/5 hover:bg-primary/10 text-primary hover:text-primary-700 px-3.5 py-1.5 rounded-xl border border-primary/20 hover:border-primary/40 transition-all flex items-center gap-1.5 group cursor-pointer shadow-xs"
                        >
                          <span>{ksz}</span>
                          <ChevronRight size={13} className="text-accent group-hover:translate-x-0.5 transition-transform" />
                        </button>
                      );
                    }

                    return (
                      <span key={idx} className="text-xs font-semibold bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg border border-gray-200">
                        {ksz}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* 12. Kalkulátor megnyitása gomb */}
              {activeCalculationObj.calculatorTab && (
                <div className="pt-4 bg-primary/5 border border-primary/20 rounded-2xl p-6 text-center space-y-3">
                  <h3 className="font-extrabold text-gray-900 text-base">Szeretnéd azonnal kiszámolni a saját adataiddal?</h3>
                  <p className="text-xs text-gray-600">Nyisd meg a kapcsolódó interaktív kalkulátort és írd be a pontos méreteket!</p>
                  <button
                    onClick={() => navigateToInteractive(activeCalculationObj.calculatorTab!)}
                    className="inline-flex items-center gap-2 px-6 py-3.5 bg-accent hover:bg-accent-hover text-black font-extrabold text-sm rounded-xl shadow-lg transition-all transform active:scale-95"
                  >
                    <Calculator size={18} /> KALKULÁTOR MEGNYITÁSA
                  </button>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {/* VIEWMODE 4: INTERACTIVE CALCULATORS TAB VIEW */}
      {viewMode === 'interactive-calculators' && (
        <div className="space-y-8">
          {/* Calculator Tab Selector */}
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
            <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
              <button
                onClick={() => navigateToCategoriesRoot()}
                className="inline-flex items-center gap-2 text-xs font-bold text-gray-600 hover:text-primary transition-colors"
              >
                <ArrowLeft size={16} /> Vissza a Számítási Tudásbázishoz
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-6 gap-2.5 bg-slate-50/70 p-2.5 rounded-2xl border border-gray-200 shadow-sm">
              {[
                { id: 'concrete', label: 'Beton & Zsaluzat', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/concrete.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'masonry', label: 'Falazás & Tégla', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/masonry.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'insulation', label: 'Hőszigetelés (U)', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/insulation.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'tiling', label: 'Burkolat & Vakolat', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/tiling.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'drywall', label: 'Gipszkarton', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/drywall.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'roofing', label: 'Tető & Cserép', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/roofing.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'rafter', label: 'Szarufahossz', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/rafter.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'cable', label: 'Kábel & Keresztmetszet', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/cable.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'paint', label: 'Festék & Glett', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/paint.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'paving', label: 'Térkő & Szegély', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/paving.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'earthwork', label: 'Földmunka & Kavics', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/earthwork.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'underfloor', label: 'Padlófűtés & Hőigény', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/underfloor.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'formwork', label: 'Zsaluzás (Részletes)', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/formwork.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'rebar', label: 'Betonacél & Vasalás', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/rebar.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
                { id: 'plaster', label: 'Vakolás (Részletes)', icon: <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/plaster.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[26px] h-[26px] shrink-0 object-contain" /> },
              ].map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => navigateToInteractive(tab.id as CalculatorTab)}
                    className={`group flex min-h-[72px] items-center gap-2.5 rounded-xl border px-2.5 py-3 text-xs font-bold transition-all duration-200 active:scale-[0.98] ${
                      isActive
                        ? 'border-[#cbd8e8] bg-[#eaf0f7] text-primary shadow-sm'
                        : 'border-gray-200 bg-gray-50/90 text-gray-700 shadow-[inset_0_1px_2px_rgba(15,23,42,0.06),0_1px_2px_rgba(15,23,42,0.04)] hover:border-gray-300 hover:bg-white hover:shadow-sm'
                    }`}
                  >
                    <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border transition-all duration-200 ${
                      isActive
                        ? ({
                            concrete: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            masonry: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            insulation: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            tiling: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            drywall: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            roofing: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            rafter: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            cable: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            paint: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            paving: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            earthwork: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            underfloor: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            formwork: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            rebar: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]',
                            plaster: 'border-gray-200 bg-gray-100 shadow-[inset_3px_3px_7px_rgba(15,23,42,0.10),inset_-3px_-3px_7px_rgba(255,255,255,0.9)]'
                          }[tab.id] || 'border-teal-500 bg-gradient-to-br from-teal-400 to-cyan-600 shadow-[0_3px_10px_rgba(45,212,191,0.30)]')
                        : 'border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)]'
                    }`}>
                      <span className="h-[26px] w-[26px] [&>img]:h-full [&>img]:w-full [&>img]:object-contain">{tab.icon}</span>
                    </span>
                    <span className="min-w-0 flex-1 text-center leading-tight">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Main Interactive Calculation Panel */}
          <div id="interactive-calculator-panel" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              
              {/* LEFT COLUMN: INPUT CONTROLS (7 Cols) */}
              <div className="lg:col-span-7 bg-white rounded-3xl border border-gray-200 p-6 md:p-8 shadow-sm space-y-6">
                
                {/* ---------------------------------------------------------------- */}
                {/* 1. BETON & ZSALUZAT TAB */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'concrete' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/concrete.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Beton &amp; Zsaluzat Számítás</h2>
                          <p className="text-xs text-gray-500">Sávalap, lemezalap és pillérek betonszükséglete</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">Szerkezet Típusa</label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {[
                          { id: 'slab', label: 'Lemezalap / Födém' },
                          { id: 'strip', label: 'Sávalap / Koszorú' },
                          { id: 'column', label: 'Pillér / Oszlop' },
                          { id: 'beam', label: 'Gerenda / Áthidaló' },
                        ].map((s) => (
                          <button
                            key={s.id}
                            onClick={() => setConcreteShape(s.id as typeof concreteShape)}
                            className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all border ${
                              concreteShape === s.id
                                ? 'bg-primary text-white border-primary shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <CalculatorInput
                        label="Hosszúság (m)"
                        step="0.1"
                        value={cLength}
                        onChange={setCLength}
                        placeholder="pl. 5.0"
                      />
                      <CalculatorInput
                        label="Szélesség (m)"
                        step="0.1"
                        value={cWidth}
                        onChange={setCWidth}
                        placeholder="pl. 4.0"
                      />
                      <CalculatorInput
                        label="Magasság / Mélység (m)"
                        step="0.05"
                        value={cHeight}
                        onChange={setCHeight}
                        placeholder="pl. 0.15"
                      />
                    </div>

                    {(concreteShape === 'column' || concreteShape === 'beam') && (
                      <CalculatorInput
                        label={concreteShape === 'beam' ? 'Gerendák Száma (db)' : 'Pillérek Száma (db)'}
                        step="1"
                        value={cCount}
                        onChange={setCCount}
                        placeholder="pl. 4"
                      />
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Beton Minőség (C-osztály)</label>
                        <select
                          value={cGrade}
                          onChange={(e) => setCGrade(e.target.value as typeof cGrade)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="C12">C12/15 - Szerelőbeton</option>
                          <option value="C16">C16/20 - Sávalapok</option>
                          <option value="C20">C20/25 - Standard lakossági</option>
                          <option value="C25">C25/30 - Szilárd födém/pillér</option>
                          <option value="C30">C30/37 - Kiemelt vasbeton</option>
                        </select>
                      </div>

                      <CalculatorInput
                        label="Kivitelezési Veszteség (%)"
                        step="1"
                        value={cWaste}
                        onChange={setCWaste}
                        placeholder={`Alapértelmezett: ${calcConfig.concreteDefaultWastePercent}%`}
                      />
                    </div>

                    <div className="space-y-3 pt-2 border-t border-gray-100">
                      <label className="block text-xs font-bold text-gray-700">Betonbeszerzési mód</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setConcreteProcurementMode('ready_mix')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            concreteProcurementMode === 'ready_mix'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Transzportbeton
                        </button>
                        <button
                          type="button"
                          onClick={() => setConcreteProcurementMode('site_mix')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            concreteProcurementMode === 'site_mix'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Helyszíni betonkeverés
                        </button>
                      </div>

                      {concreteProcurementMode === 'site_mix' && (
                        <div className="space-y-3 bg-gray-50 border border-gray-200 rounded-xl p-3">
                          <p className="text-[11px] text-gray-900 leading-relaxed font-medium">
                            A feltüntetett anyagmennyiségek tájékoztató jellegű becslések. Nem minősülnek szabványos betonreceptúrának, és nem igazolják a megadott betonminőség vagy szerkezeti megfelelőség elérését.
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <CalculatorInput
                              label="Cement egységár (Ft / 25 kg zsák)"
                              step="50"
                              value={cementPricePerBag}
                              onChange={(v) => setCementPricePerBag(v.toString())}
                              placeholder="pl. 2400"
                              helpText="25 kg-os zsákos cement ára"
                            />
                            <CalculatorInput
                              label="Mosott sóder egységár (Ft / tonna)"
                              step="100"
                              value={soderPricePerTonne}
                              onChange={(v) => setSoderPricePerTonne(v.toString())}
                              placeholder="pl. 8500"
                              helpText="0–24 mm mosott sóder tonnaára"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 2. FALAZÓANYAG TAB */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'masonry' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/masonry.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Falazóanyag &amp; Habarcs Számítás</h2>
                          <p className="text-xs text-gray-500">Téglaszám, habarcsigény és zsalukő betoningény</p>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Falazóelem Típusa</label>
                      <select
                        value={brickType}
                        onChange={(e) => setBrickType(e.target.value as typeof brickType)}
                        className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                      >
                        <option value="pth30">Porotherm 30 N+F (16 db/m²)</option>
                        <option value="pth44">Porotherm 44 Thermo Profi (16 db/m²)</option>
                        <option value="ytong30">Ytong A+ 30 cm (6.67 db/m²)</option>
                        <option value="b30">Hagyományos B30 tégla (36 db/m²)</option>
                        <option value="zsaluko30">Zsalukő 30 cm (8.7 db/m²)</option>
                      </select>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Fal Hosszúsága (m)"
                        step="0.1"
                        value={wLength}
                        onChange={setWLength}
                        placeholder="pl. 10.0"
                      />
                      <CalculatorInput
                        label="Fal Magassága (m)"
                        step="0.1"
                        value={wHeight}
                        onChange={setWHeight}
                        placeholder="pl. 2.8"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Nyílászáró Levonások (m²)"
                        step="0.1"
                        value={wDeduction}
                        onChange={setWDeduction}
                        placeholder="pl. 4.5"
                      />
                      <CalculatorInput
                        label="Vágási Veszteség (%)"
                        step="1"
                        value={wWaste}
                        onChange={setWWaste}
                        placeholder={`Alapértelmezett: ${calcConfig.masonryDefaultWastePercent}%`}
                      />
                    </div>
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 3. HŐSZIGETELÉS TAB */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'insulation' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/insulation.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Hőszigetelés &amp; U-érték Energetikai Kalkulátor</h2>
                          <p className="text-xs text-gray-500">Hőátbocsátási tényező (U) és KNE jogszabályi megfelelőség</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Meglévő Falazat Típusa</label>
                        <select
                          value={wallBase}
                          onChange={(e) => setWallBase(e.target.value as typeof wallBase)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="b30">B30 Téglafal (30 cm)</option>
                          <option value="pth30">Porotherm 30 N+F (30 cm)</option>
                          <option value="concrete">Vasbeton fal (20 cm)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Hőszigetelő Anyag</label>
                        <select
                          value={insulationMat}
                          onChange={(e) => setInsulationMat(e.target.value as typeof insulationMat)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="eps">EPS 80 Fehér polisztirol (λ = 0.039)</option>
                          <option value="grafit">Grafitos EPS 80 polisztirol (λ = 0.031)</option>
                          <option value="kozetgyapot">Kőzetgyapot homlokzati tábla (λ = 0.035)</option>
                          <option value="xps">XPS lábazati zártcellás hab (λ = 0.034)</option>
                          <option value="pir">PIR keményhab tábla (λ = 0.022)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <CalculatorInput
                        label="Szigetelés Vastagsága (cm)"
                        step="1"
                        value={insulationCm}
                        onChange={setInsulationCm}
                        placeholder="pl. 15"
                      />
                      <CalculatorInput
                        label="Homlokzati Felület (m²)"
                        step="1"
                        value={insArea}
                        onChange={setInsArea}
                        placeholder="pl. 120"
                      />
                      <CalculatorInput
                        label="Nyílászáró Levonás (m²)"
                        step="0.5"
                        value={insDeduction}
                        onChange={setInsDeduction}
                        placeholder="pl. 12"
                      />
                    </div>
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 4. BURKOLAT & VAKOLAT TAB */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'tiling' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/tiling.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Vakolat, Esztrich &amp; Burkolat Kalkulátor</h2>
                          <p className="text-xs text-gray-500">Csempézés, ragasztó, aljzatbeton és vakolat habarcsigény</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Munkálat Típusa</label>
                        <select
                          value={tilingType}
                          onChange={(e) => setTilingType(e.target.value as typeof tilingType)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="tile">Hidegburkolás (Csempézés / Járólap)</option>
                          <option value="screed">Aljzatbeton / Esztrich terítés</option>
                          <option value="plaster">Belső / Külső Vakolás</option>
                        </select>
                      </div>

                      <CalculatorInput
                        label="Nettó Felület (m²)"
                        step="1"
                        value={tArea}
                        onChange={setTArea}
                        placeholder="pl. 35"
                      />
                    </div>

                    {tilingType === 'tile' ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1">Lapméret (cm)</label>
                          <select
                            value={tTileSize}
                            onChange={(e) => setTTileSize(e.target.value as typeof tTileSize)}
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                          >
                            <option value="30x30">30x30 cm</option>
                            <option value="60x60">60x60 cm (Nagy méret)</option>
                            <option value="30x60">30x60 cm</option>
                          </select>
                        </div>
                        <CalculatorInput
                          label="Vágási Veszteség (%)"
                          step="1"
                          value={tWaste}
                          onChange={setTWaste}
                          placeholder={`Alapértelmezett: ${calcConfig.tilingDefaultWastePercent}%`}
                        />
                      </div>
                    ) : (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <CalculatorInput
                            label="Rétegvastagság (mm)"
                            step="1"
                            value={tThicknessMm}
                            onChange={setTThicknessMm}
                            placeholder="pl. 50"
                          />
                          <CalculatorInput
                            label="Anyagveszteség / Rátartás (%)"
                            step="1"
                            value={tWaste}
                            onChange={setTWaste}
                            placeholder={`Alapértelmezett: ${calcConfig.tilingDefaultWastePercent}%`}
                            helpText="Az esztrich/habarcs anyagveszteségi és rátartási százaléka"
                          />
                        </div>

                        {tilingType === 'screed' && (
                          <CalculatorInput
                            label="Szárazesztrich zsákár (Ft / 25 kg-os zsák, opcionális)"
                            step="50"
                            min="0"
                            value={tScreedBagPrice}
                            onChange={(v) => setTScreedBagPrice(v.toString())}
                            placeholder="pl. 2200"
                            helpText="Opcionális: megadása esetén kiszámolja az esztrich anyagköltségét."
                          />
                        )}

                        {tilingType === 'plaster' && (
                          <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs text-gray-900 leading-relaxed">
                            <strong>Tájékoztatás:</strong> Ez a nézet csak általános mennyiségi becslést ad (19 kg/m²/cm). A részletes, gyártói anyagnormákon (kg/m²/mm) alapuló vakolási számítás és teljes árkalkuláció a fenti kalkulátorválasztó sáv <strong>Vakolás</strong> fülében található dedikált Vakolás kalkulátorban érhető el.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 5. GIPSZKARTON TAB */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'drywall' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/drywall.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Gipszkarton Kalkulátor</h2>
                          <p className="text-xs text-gray-500">Táblaszám, profilok, csavarok és hézagoló gipsz</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Szerkezet Típusa</label>
                        <select
                          value={dwType}
                          onChange={(e) => setDwType(e.target.value as typeof dwType)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="wall1">Válaszfal (1 réteg karton / oldal)</option>
                          <option value="wall2">Válaszfal (2 réteg karton / oldal)</option>
                          <option value="ceiling">Álmennyezet / Tetőtér beépítés</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Gipszkarton Típusa</label>
                        <select
                          value={dwBoardType}
                          onChange={(e) => setDwBoardType(e.target.value as typeof dwBoardType)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="rb">RB Normál Fehér (12.5 mm)</option>
                          <option value="rbi">RBI Vízálló Zöld (12.5 mm)</option>
                          <option value="rf">RF Tűzgátló Rózsaszín (12.5 mm)</option>
                        </select>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-gray-700">Geometriai számítási mód</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDrywallGeometryMode('area_estimate')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            drywallGeometryMode === 'area_estimate'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Terület alapú becslés
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrywallGeometryMode('dimensions')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            drywallGeometryMode === 'dimensions'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          {dwType === 'ceiling' ? 'Pontos mennyezetméretek' : 'Pontos falméretek'}
                        </button>
                      </div>
                      <p className="text-[11px] text-gray-500">
                        {drywallGeometryMode === 'area_estimate'
                          ? 'A keretprofilt négyzetes közelítéssel (√A × 4 × 1,2) becsüli a megadott m² alapján.'
                          : dwType === 'ceiling'
                            ? 'A keretprofilt a megadott pontos téglalap kerületből [2 × (hossz + szélesség) × 1,2] számolja.'
                            : 'A keretprofilt a megadott pontos téglalap kerületből [2 × (hossz + magasság) × 1,2] számolja.'}
                      </p>
                    </div>

                    {drywallGeometryMode === 'area_estimate' ? (
                      <CalculatorInput
                        label="Szerkezet Felülete (m²)"
                        step="1"
                        value={dwArea}
                        onChange={setDwArea}
                        placeholder="pl. 45"
                      />
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <CalculatorInput
                          label="Hossz (m)"
                          step="0.1"
                          value={dwLength}
                          onChange={setDwLength}
                          placeholder="pl. 6.0"
                        />
                        <CalculatorInput
                          label={dwType === 'ceiling' ? 'Szélesség (m)' : 'Magasság (m)'}
                          step="0.1"
                          value={dwHeight}
                          onChange={setDwHeight}
                          placeholder="pl. 2.7"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 6. TETŐFEDÉS TAB */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'roofing' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/roofing.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Tetőfedés &amp; Cserép Kalkulátor</h2>
                          <p className="text-xs text-gray-500">Valós tetőfelület, cserépszám és lécezés dőlésszögből</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Vízszintes Vetületi Alapterület (m²)"
                        step="1"
                        value={roofFootprint}
                        onChange={setRoofFootprint}
                        placeholder="pl. 100"
                      />
                      <CalculatorInput
                        label="Tető Dőlésszöge (fok °)"
                        step="1"
                        value={roofAngle}
                        onChange={setRoofAngle}
                        placeholder="pl. 35"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">Héjazat Típusa</label>
                      <select
                        value={tileType}
                        onChange={(e) => setTileType(e.target.value as typeof tileType)}
                        className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                      >
                        <option value="ceramic">Kerámia cserép (~10.5 db/m²)</option>
                        <option value="concrete">Betoncserép (~9.8 db/m²)</option>
                        <option value="sheet">Trapézlemez / Cserepeslemez (m²)</option>
                      </select>
                    </div>
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 7. SZARUFAHOSSZ TAB */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'rafter' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/rafter.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Szarufahossz &amp; Tetőszerkezet Kalkulátor</h2>
                          <p className="text-xs text-gray-500">Szarufák ferde hossza, eresznyúlás és szabványos gerendahossz kiszámítása</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Épület Fél-fesztávolsága (L_v, m)"
                        step="0.1"
                        value={rSpan}
                        onChange={setRSpan}
                        placeholder="pl. 4.0"
                        helpText="A gerinc és az oldalfal (szelemen) közötti vízszintes távolság"
                      />
                      <CalculatorInput
                        label="Tető Dőlésszöge (α, fok °)"
                        step="1"
                        value={rAngle}
                        onChange={setRAngle}
                        placeholder="pl. 35"
                        helpText="Jellemző magastető dőlésszög: 25° - 45°"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Eresz Vízszintes Túlnyúlása (L_eresz, m)"
                        step="0.05"
                        value={rOverhang}
                        onChange={setROverhang}
                        placeholder="pl. 0.6"
                        helpText="A homlokzati fal síkján kívül eső eresznyúlás"
                      />

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Szarufa Tengelytáv (cm)</label>
                        <select
                          value={rSpacing}
                          onChange={(e) => setRSpacing(parseFloat(e.target.value) || 85)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value={75}>75 cm</option>
                          <option value={80}>80 cm</option>
                          <option value={85}>85 cm (Szabványos)</option>
                          <option value={90}>90 cm</option>
                          <option value={100}>100 cm</option>
                        </select>
                        <span className="text-[11px] text-gray-500 mt-1 block">Ácsszerkezeti tengelytáv</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Tető Hossza (L_tető, m) [Opcionális]"
                        step="0.5"
                        value={rRoofLength}
                        onChange={setRRoofLength}
                        placeholder="pl. 10.0"
                        helpText="A szarufák összdarabszámának kiszámításához"
                      />
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Szarufa Keresztmetszete</label>
                        <select
                          value={rafterSection}
                          onChange={(e) => setRafterSection(e.target.value as typeof rafterSection)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="7.5x15">7,5 × 15 cm (Szabványos)</option>
                          <option value="10x15">10 × 15 cm (Erősített)</option>
                          <option value="10x20">10 × 20 cm (Nagy fesztáv)</option>
                        </select>
                        <span className="text-[11px] text-gray-500 mt-1 block">Faanyag m³ számításához</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* 8. KÁBEL KERESZTMETSZET & FESZÜLTSÉGESÉS TAB */}
                {activeTab === 'cable' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/cable.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Kábel Keresztmetszet &amp; Feszültségesés</h2>
                          <p className="text-xs text-gray-500">Méretezés teljesítmény, feszültség és távolság alapján</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Hálózati Rendszer</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => setCablePhase('1phase')}
                            className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all border ${
                              cablePhase === '1phase'
                                ? 'bg-primary text-white border-primary shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            1-Fázis (230V)
                          </button>
                          <button
                            onClick={() => setCablePhase('3phase')}
                            className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all border ${
                              cablePhase === '3phase'
                                ? 'bg-primary text-white border-primary shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            3-Fázis (400V)
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Vezető Anyaga</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            onClick={() => setCableMaterial('cu')}
                            className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all border ${
                              cableMaterial === 'cu'
                                ? 'bg-gray-700 text-white border-gray-700 shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            Réz (Cu)
                          </button>
                          <button
                            onClick={() => setCableMaterial('al')}
                            className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-all border ${
                              cableMaterial === 'al'
                                ? 'bg-gray-700 text-white border-gray-700 shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            Alumínium (Al)
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <CalculatorInput
                        label="Teljesítmény (kW)"
                        step="0.5"
                        value={cablePower}
                        onChange={(v) => setCablePower(v.toString())}
                        placeholder="pl. 3.5"
                        helpText="A csatlakoztatni kívánt eszközök összteljesítménye"
                      />
                      <CalculatorInput
                        label="Kábelhossz (m)"
                        step="1"
                        value={cableLength}
                        onChange={(v) => setCableLength(v.toString())}
                        placeholder="pl. 25"
                        helpText="Az elosztó és a fogyasztó közötti távolság"
                      />
                      <CalculatorInput
                        label="Teljesítménytényező (cos φ)"
                        step="0.01"
                        value={cableCosPhi}
                        onChange={(v) => setCableCosPhi(v.toString())}
                        placeholder="0.95"
                        helpText="Motoroknál 0.85-0.95, rezisztívnél 1.0"
                      />
                    </div>
                  </div>
                )}

                {/* 9. FESTÉK & GLETT TAB */}
                {activeTab === 'paint' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/paint.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Festék &amp; Glettanyag Számítás</h2>
                          <p className="text-xs text-gray-500">Falfelület, festékliter és glettszükséglet</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-gray-700">Festendő felület típusa</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPaintSurfaceMode('walls_and_ceiling')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            paintSurfaceMode === 'walls_and_ceiling'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Falak és mennyezet
                        </button>
                        <button
                          type="button"
                          onClick={() => setPaintSurfaceMode('walls_only')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            paintSurfaceMode === 'walls_only'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Csak oldalfalak
                        </button>
                      </div>
                      <p className="text-[11px] text-gray-500">
                        {paintSurfaceMode === 'walls_and_ceiling'
                          ? 'A festendő és glettelendő felület tartalmazza az oldalfalakat (nyílásokkal csökkentve) és a mennyezetet is.'
                          : 'Csak az oldalfalak (nyílásokkal csökkentve) kerülnek be a számításba; a mennyezet felülete kimarad.'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <CalculatorInput
                        label="Szoba Hossza (m)"
                        step="0.1"
                        value={roomLength}
                        onChange={(v) => setRoomLength(v.toString())}
                        placeholder="pl. 5.0"
                      />
                      <CalculatorInput
                        label="Szoba Szélessége (m)"
                        step="0.1"
                        value={roomWidth}
                        onChange={(v) => setRoomWidth(v.toString())}
                        placeholder="pl. 4.0"
                      />
                      <CalculatorInput
                        label="Belmagasság (m)"
                        step="0.1"
                        value={roomHeight}
                        onChange={(v) => setRoomHeight(v.toString())}
                        placeholder="pl. 2.7"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                      <CalculatorInput
                        label="Nyílászárók Területe (m²)"
                        step="0.5"
                        value={openingArea}
                        onChange={(v) => setOpeningArea(v.toString())}
                        placeholder="pl. 4.5"
                        helpText="Ablakok és ajtók felülete"
                      />
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Festék Rétegszám</label>
                        <select
                          value={paintCoats}
                          onChange={(e) => setPaintCoats(parseInt(e.target.value) || 2)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value={1}>1 Réteg (Frissítő festés)</option>
                          <option value={2}>2 Réteg (Szokásos fedés)</option>
                          <option value={3}>3 Réteg (Erős színváltás)</option>
                        </select>
                      </div>
                      <CalculatorInput
                        label="Festék Kiadósság (m²/L)"
                        step="0.5"
                        value={paintCoverage}
                        onChange={(v) => setPaintCoverage(v.toString())}
                        placeholder="pl. 8.0"
                        helpText="Gyári fedőképesség m²/liter"
                      />
                      <CalculatorInput
                        label="Glettvastagság (mm)"
                        step="0.5"
                        value={glettThickness}
                        onChange={(v) => setGlettThickness(v.toString())}
                        placeholder="pl. 1.5"
                        helpText="1.0 - 2.0 mm glettelésnél"
                      />
                    </div>
                  </div>
                )}

                {/* 10. TÉRKŐ & SZEGÉLYKŐ TAB */}
                {activeTab === 'paving' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/paving.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Térkő, Szegélykő &amp; Besöprőhomok</h2>
                          <p className="text-xs text-gray-500">Térkő felület, szegély és ágyazat kiszámítása</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Térkövezendő Felület (m²)"
                        step="1"
                        value={pavingArea}
                        onChange={(v) => setPavingArea(v.toString())}
                        placeholder="pl. 45"
                        helpText="Kocsibeálló, terasz vagy járda területe"
                      />
                      <CalculatorInput
                        label="Szegélykő Hosszúság / Kerület (m)"
                        step="1"
                        value={pavingPerimeter}
                        onChange={(v) => setPavingPerimeter(v.toString())}
                        placeholder="pl. 28"
                        helpText="Kerti szegélykövek összhossza"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Térkő Vastagság</label>
                        <select
                          value={pavingThickness}
                          onChange={(e) => setPavingThickness(e.target.value as typeof pavingThickness)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="6cm">6 cm (Gyalogos / Személyautó)</option>
                          <option value="8cm">8 cm (Nehéz jármű / Teherautó)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Fektetési Mintázat</label>
                        <select
                          value={pavingPattern}
                          onChange={(e) => setPavingPattern(e.target.value as typeof pavingPattern)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="straight">Egyenes / Hálós (5% vágás)</option>
                          <option value="diagonal">Átlós / Diagonál (10% vágás)</option>
                        </select>
                      </div>

                      <CalculatorInput
                        label="Homokágyazat Vastagság (cm)"
                        step="1"
                        value={beddingThickness}
                        onChange={(v) => setBeddingThickness(v.toString())}
                        placeholder="pl. 4"
                        helpText="Fektető zúzottkő/homok ágyazat (3-5 cm)"
                      />
                    </div>

                    <div className="space-y-3 pt-2 border-t border-gray-100">
                      <label className="block text-xs font-bold text-gray-700">Beszerzési mód &amp; Raklapkapacitás</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setPavingPalletMode('full_pallet')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            pavingPalletMode === 'full_pallet'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Teljes raklapos beszerzés
                        </button>
                        <button
                          type="button"
                          onClick={() => setPavingPalletMode('individual')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            pavingPalletMode === 'individual'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Egyedi mennyiségi beszerzés
                        </button>
                      </div>
                      <CalculatorInput
                        label="Raklapkapacitás (m²/raklap)"
                        step="0.5"
                        value={pavingPalletSizeM2}
                        onChange={(v) => setPavingPalletSizeM2(v.toString())}
                        placeholder="pl. 10"
                        helpText={
                          pavingPalletMode === 'full_pallet'
                            ? 'Teljes raklapra felfelé kerekítve számolja a beszerzendő m²-t és árat.'
                            : 'A beszerzendő mennyiség a veszteséggel növelt m²; a raklapszám csak tájékoztató.'
                        }
                      />
                    </div>
                  </div>
                )}

                {/* 11. FÖLDMUNKA & TÖMÖRÍTÉS TAB */}
                {activeTab === 'earthwork' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/earthwork.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Földkitermelés &amp; Tömörítés</h2>
                          <p className="text-xs text-gray-500">Munkagödör, lazultság és kavicságyazat</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">Kiemelés Típusa</label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          onClick={() => setEarthType('pit')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border ${
                            earthType === 'pit'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Pincetömb / Medence Munkagödör
                        </button>
                        <button
                          onClick={() => setEarthType('trench')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border ${
                            earthType === 'trench'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                          }`}
                        >
                          Sávalap Árok / Közműárok
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <CalculatorInput
                        label="Gödör / Árok Hossza (m)"
                        step="0.5"
                        value={earthLength}
                        onChange={(v) => setEarthLength(v.toString())}
                        placeholder="pl. 10.0"
                      />
                      <CalculatorInput
                        label="Gödör Szélessége (m)"
                        step="0.5"
                        value={earthWidth}
                        onChange={(v) => setEarthWidth(v.toString())}
                        placeholder="pl. 8.0"
                      />
                      <CalculatorInput
                        label="Mélység (m)"
                        step="0.1"
                        value={earthDepth}
                        onChange={(v) => setEarthDepth(v.toString())}
                        placeholder="pl. 1.2"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Talaj Típusa (Lazultság)</label>
                        <select
                          value={soilType}
                          onChange={(e) => setSoilType(e.target.value as typeof soilType)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="clay">Agyag / Kötött talaj (1.30x lazultság)</option>
                          <option value="sand">Homok / Szavanna (1.15x lazultság)</option>
                          <option value="gravel">Kavicsos / Sóderes (1.20x lazultság)</option>
                        </select>
                      </div>

                      <CalculatorInput
                        label="Zúzottkő Ágyazat Vastagság (cm)"
                        step="5"
                        value={gravelBedThickness}
                        onChange={(v) => setGravelBedThickness(v.toString())}
                        placeholder="pl. 20"
                        helpText="Teherhordó zúzottkő réteg a gödör aljára"
                      />
                    </div>
                  </div>
                )}

                {/* 12. PADLÓFŰTÉS TAB */}
                {activeTab === 'underfloor' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/underfloor.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Padlófűtés Csőigény &amp; Hőigény</h2>
                          <p className="text-xs text-gray-500">PE-RT csőhossz, körelosztás és fűtési kW</p>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Fűtött Alapterület (m²)"
                        step="1"
                        value={ufArea}
                        onChange={(v) => setUfArea(v.toString())}
                        placeholder="pl. 35"
                        helpText="A padlófűtéssel ellátandó helyiség mérete"
                      />

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Épület Hőszigeteltsége</label>
                        <select
                          value={ufInsulation}
                          onChange={(e) => setUfInsulation(e.target.value as typeof ufInsulation)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="passive">Passzívház / Újszerű (35 W/m²)</option>
                          <option value="modern">Korszerű Hőszigetelt (55 W/m²)</option>
                          <option value="average">Átlagos / Részben szigetelt (85 W/m²)</option>
                          <option value="old">Szigetelés nélküli régi (120 W/m²)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Csőtávolság (Fektetés)</label>
                        <select
                          value={ufSpacing}
                          onChange={(e) => setUfSpacing(e.target.value as typeof ufSpacing)}
                          className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                        >
                          <option value="10cm">10 cm (Fürdőszoba / Hideg falak)</option>
                          <option value="15cm">15 cm (Standard Szoba / Nappali)</option>
                          <option value="20cm">20 cm (Ritkított / Kiegészítő)</option>
                        </select>
                      </div>

                      <CalculatorInput
                        label="Max Körhossz (m)"
                        step="5"
                        value={ufMaxCircuit}
                        onChange={(v) => setUfMaxCircuit(v.toString())}
                        placeholder="pl. 90"
                        helpText="Ajánlott maximum: 90 - 100 m/kör"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <CalculatorInput
                        label="Teljes esztrichréteg vastagsága (cm)"
                        step="0.5"
                        value={ufScreedThicknessCm}
                        onChange={(v) => setUfScreedThicknessCm(v.toString())}
                        placeholder="pl. 6.5"
                        helpText="A teljes esztrichréteg vastagságát add meg, nem a fűtőcső feletti fedőrétegét. A szükséges műszaki vastagságot a fűtési rendszer, az esztrich típusa és a terhelési követelmények határozzák meg."
                      />
                    </div>
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 13. ZSALUZÁSI KALKULÁTOR TAB (1. ÜTEM) */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'formwork' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/formwork.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Zsaluzási Kalkulátor</h2>
                          <p className="text-xs text-gray-500">Zsaluhéj, zsalutábla, faanyag, támasz és kötőelem mennyiségbecslés</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">Zsaluzási Munkatípus</label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(Object.keys(FORMWORK_WORK_TYPE_LABELS) as FormworkWorkType[]).map((wt) => (
                          <button
                            key={wt}
                            type="button"
                            onClick={() => setFwWorkType(wt)}
                            className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all border text-left ${
                              fwWorkType === wt
                                ? 'bg-primary text-white border-primary shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            {FORMWORK_WORK_TYPE_LABELS[wt]}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Geometriai bemenetek */}
                    <div className="space-y-3 pt-2 border-t border-gray-100">
                      <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Geometriai adatok</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <CalculatorInput
                          label={fwWorkType === 'slab_edge' ? 'Kerület / Szélhossz (m)' : 'Zsaluzandó hossz (m)'}
                          step="0.1"
                          value={fwLength}
                          onChange={(v) => setFwLength(v.toString())}
                          placeholder="pl. 10"
                        />
                        {(fwWorkType === 'foundation_block' || fwWorkType === 'column' || fwWorkType === 'beam' || fwWorkType === 'slab') && (
                          <CalculatorInput
                            label="Szélesség (m)"
                            step="0.05"
                            value={fwWidth}
                            onChange={(v) => setFwWidth(v.toString())}
                            placeholder="pl. 0.4"
                          />
                        )}
                        <CalculatorInput
                          label={fwWorkType === 'slab_edge' ? 'Lemezvastagság (m)' : fwWorkType === 'slab' ? 'Belmagasság / Alátámasztási mag. (m)' : 'Magasság (m)'}
                          step="0.05"
                          value={fwHeight}
                          onChange={(v) => setFwHeight(v.toString())}
                          placeholder="pl. 3.0"
                        />
                        <CalculatorInput
                          label="Darabszám (db)"
                          step="1"
                          min="1"
                          value={fwCount}
                          onChange={(v) => setFwCount(v.toString())}
                          placeholder="1"
                        />
                        {(fwWorkType === 'foundation_block' || fwWorkType === 'strip_footing' || fwWorkType === 'wall' || fwWorkType === 'beam') && (
                          <div>
                            <label className="block text-xs font-bold text-gray-700 mb-1">Zsaluzandó oldalak száma</label>
                            <select
                              value={fwSides}
                              onChange={(e) => setFwSides(e.target.value)}
                              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                            >
                              {fwWorkType === 'foundation_block' && <option value="4">4 oldal (körbezsaluzás)</option>}
                              {fwWorkType === 'foundation_block' && <option value="2">2 oldal</option>}
                              {(fwWorkType === 'strip_footing' || fwWorkType === 'wall') && <option value="2">2 oldal (kétoldali zsaluzás)</option>}
                              {(fwWorkType === 'strip_footing' || fwWorkType === 'wall') && <option value="1">1 oldal (egyoldali zsaluzás)</option>}
                              {fwWorkType === 'beam' && <option value="3">3 oldal (2 oldal + alja)</option>}
                              {fwWorkType === 'beam' && <option value="2">2 oldal (csak oldalfalak)</option>}
                            </select>
                          </div>
                        )}
                        {(fwWorkType === 'wall' || fwWorkType === 'slab') && (
                          <CalculatorInput
                            label="Nyílások / kihagyások (m²)"
                            step="0.5"
                            min="0"
                            value={fwOpenings}
                            onChange={(v) => setFwOpenings(v.toString())}
                            placeholder="pl. 0"
                          />
                        )}
                      </div>
                    </div>

                    {/* Zsalurendszer és faanyag adatok */}
                    <div className="space-y-3 pt-2 border-t border-gray-100">
                      <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Zsalurendszer &amp; Kiosztási adatok</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1">Zsaluhéj típusa</label>
                          <select
                            value={fwSheathingType}
                            onChange={(e) => setFwSheathingType(e.target.value as FormworkSheathingType)}
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                          >
                            {(Object.keys(FORMWORK_SHEATHING_LABELS) as FormworkSheathingType[]).map((st) => (
                              <option key={st} value={st}>{FORMWORK_SHEATHING_LABELS[st]}</option>
                            ))}
                          </select>
                        </div>
                        <CalculatorInput
                          label="Zsaluhéj vastagsága (mm)"
                          step="1"
                          value={fwSheathingThickness}
                          onChange={(v) => setFwSheathingThickness(v.toString())}
                          placeholder="pl. 21"
                        />
                        <CalculatorInput
                          label="Zsalutábla hossza (m)"
                          step="0.1"
                          value={fwPanelLength}
                          onChange={(v) => setFwPanelLength(v.toString())}
                          placeholder="pl. 2.5"
                        />
                        <CalculatorInput
                          label="Zsalutábla szélessége (m)"
                          step="0.05"
                          value={fwPanelWidth}
                          onChange={(v) => setFwPanelWidth(v.toString())}
                          placeholder="pl. 0.5"
                        />
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1">Faanyag keresztmetszete</label>
                          <select
                            value={fwLumberSection}
                            onChange={(e) => setFwLumberSection(e.target.value as FormworkLumberSection)}
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                          >
                            <option value="5x10">5 × 10 cm (palló / heveder)</option>
                            <option value="8x8">8 × 8 cm (zárfák / merevítő)</option>
                            <option value="10x10">10 × 10 cm (gerenda)</option>
                            <option value="10x12">10 × 12 cm (erősített gerenda)</option>
                          </select>
                        </div>
                        <CalculatorInput
                          label="Merevítések kiosztása (m)"
                          step="0.1"
                          value={fwBracingSpacing}
                          onChange={(v) => setFwBracingSpacing(v.toString())}
                          placeholder="pl. 0.6"
                          helpText="Gyártói / műszaki terv szerinti tengelytáv"
                        />
                        <CalculatorInput
                          label="Támaszok kiosztása (m)"
                          step="0.1"
                          value={fwPropSpacing}
                          onChange={(v) => setFwPropSpacing(v.toString())}
                          placeholder="pl. 1.2"
                          helpText="Gyártói / műszaki terv szerinti támaszköz"
                        />
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1">Kötőelem típusa</label>
                          <select
                            value={fwTieType}
                            onChange={(e) => setFwTieType(e.target.value as FormworkTieType)}
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                          >
                            {(Object.keys(FORMWORK_TIE_LABELS) as FormworkTieType[]).map((tt) => (
                              <option key={tt} value={tt}>{FORMWORK_TIE_LABELS[tt]}</option>
                            ))}
                          </select>
                        </div>
                        <CalculatorInput
                          label="Kötőelem igény (db / m²)"
                          step="0.5"
                          min="0"
                          value={fwTiesPerM2}
                          onChange={(v) => setFwTiesPerM2(v.toString())}
                          placeholder="pl. 2.5"
                        />
                        <CalculatorInput
                          label="Vágási veszteség / ráhagyás (%)"
                          step="1"
                          min="0"
                          max="50"
                          value={fwWaste}
                          onChange={(v) => setFwWaste(v.toString())}
                          placeholder="pl. 5"
                        />
                        <CalculatorInput
                          label="Újrafelhasználási ütemek (db)"
                          step="1"
                          min="1"
                          value={fwReuseCycles}
                          onChange={(v) => setFwReuseCycles(v.toString())}
                          placeholder="1"
                          helpText="Több ütem esetén az újrafelhasználható zsaluelemek szétoszthatók"
                        />
                      </div>
                    </div>

                    {/* Felhasználói árbevitel a zsaluzáshoz */}
                    <div className="pt-4 border-t border-gray-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-gray-900">Költségmód &amp; Árbevitel (Aktuális kalkulációhoz)</h4>
                          <p className="text-[11px] text-gray-500">
                            Válassz vásárlási, bérlési vagy összehasonlító módot. Az árak nem kerülnek mentésre.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setFwPrices({
                              sheathingPricePerM2: '',
                              lumberPricePerM3: '',
                              propPricePerPiece: '',
                              tiePricePerPiece: '',
                              laborNet: '',
                              shippingNet: '',
                              otherNet: '',
                              vatRatePercent: '27',
                            });
                            setFwPanelPurchasePrice('');
                            setFwRentalPrice('');
                            setFwRentalDays('14');
                            setFwMinRentalDays('');
                            setFwPropRentalPrice('');
                            setFwLumberRentalPrice('');
                            setFwTieRentalPrice('');
                            setFwReturnShippingNet('');
                            setFwCleaningNet('');
                            setFwDepositNet('');
                          }}
                          className="text-xs font-semibold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          Árak törlése
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {([
                          { id: 'purchase', label: 'Vásárlás' },
                          { id: 'rental', label: 'Bérlés' },
                          { id: 'compare', label: 'Összehasonlítás' },
                        ] as const).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setFwCostMode(m.id)}
                            className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                              fwCostMode === m.id
                                ? 'bg-primary text-white border-primary shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>

                      {fwCostMode !== 'rental' && (
                        <div className="space-y-3 bg-gray-50 border border-gray-200 rounded-xl p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-gray-800">Zsalutábla vásárlási árazás</span>
                            <div className="flex gap-1.5">
                              {([
                                { id: 'per_m2', label: 'Ft/m²' },
                                { id: 'per_panel', label: 'Ft/tábla' },
                              ] as const).map((u) => (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => setFwPurchaseUnit(u.id)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                    fwPurchaseUnit === u.id
                                      ? 'bg-primary text-white border-primary'
                                      : 'bg-white text-gray-700 border-gray-200'
                                  }`}
                                >
                                  {u.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          {fwPurchaseUnit === 'per_m2' ? (
                            <CalculatorInput
                              label="Zsaluhéj / zsalutábla ár (Ft/m²)"
                              step="1"
                              min="0"
                              value={fwPrices.sheathingPricePerM2}
                              onChange={(val) => setFwPrices((p) => ({ ...p, sheathingPricePerM2: val.toString() }))}
                              placeholder="pl. 4500"
                            />
                          ) : (
                            <CalculatorInput
                              label="Zsalutábla beszerzési ár (Ft/tábla)"
                              step="100"
                              min="0"
                              value={fwPanelPurchasePrice}
                              onChange={(val) => setFwPanelPurchasePrice(val.toString())}
                              placeholder="pl. 18000"
                              helpText={`Beszerzendő készlet: ${formworkCalc.panelsToProcure} db tábla (${fwReuseCycles} ciklus alapján)`}
                            />
                          )}
                        </div>
                      )}

                      {fwCostMode !== 'purchase' && (
                        <div className="space-y-3 bg-gray-50 border border-gray-200 rounded-xl p-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-gray-800">Zsalutábla bérlési beállítások</span>
                            <div className="flex flex-wrap gap-1.5">
                              {([
                                { id: 'per_panel_per_day', label: 'Ft/tábla/nap' },
                                { id: 'per_panel_per_week', label: 'Ft/tábla/hét' },
                                { id: 'per_m2_per_day', label: 'Ft/m²/nap' },
                              ] as const).map((u) => (
                                <button
                                  key={u.id}
                                  type="button"
                                  onClick={() => setFwRentalUnit(u.id)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                                    fwRentalUnit === u.id
                                      ? 'bg-primary text-white border-primary'
                                      : 'bg-white text-gray-700 border-gray-200'
                                  }`}
                                >
                                  {u.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <CalculatorInput
                              label={`Bérleti díj (${fwRentalUnit === 'per_panel_per_week' ? 'Ft/tábla/hét' : fwRentalUnit === 'per_m2_per_day' ? 'Ft/m²/nap' : 'Ft/tábla/nap'})`}
                              step="10"
                              min="0"
                              value={fwRentalPrice}
                              onChange={(val) => setFwRentalPrice(val.toString())}
                              placeholder="pl. 250"
                            />
                            <CalculatorInput
                              label="Bérleti időtartam (nap)"
                              step="1"
                              min="1"
                              value={fwRentalDays}
                              onChange={(val) => setFwRentalDays(val.toString())}
                              placeholder="pl. 14"
                            />
                            <CalculatorInput
                              label="Min. bérleti idő (nap, opcionális)"
                              step="1"
                              min="1"
                              value={fwMinRentalDays}
                              onChange={(val) => setFwMinRentalDays(val.toString())}
                              placeholder="pl. 7"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <CalculatorInput
                              label="Visszaszállítás (Ft, nettó, opc.)"
                              step="100"
                              min="0"
                              value={fwReturnShippingNet}
                              onChange={(val) => setFwReturnShippingNet(val.toString())}
                              placeholder="pl. 20000"
                            />
                            <CalculatorInput
                              label="Tisztítási díj (Ft, nettó, opc.)"
                              step="100"
                              min="0"
                              value={fwCleaningNet}
                              onChange={(val) => setFwCleaningNet(val.toString())}
                              placeholder="pl. 15000"
                            />
                            <CalculatorInput
                              label="Kaució (Ft, visszatérítendő, opc.)"
                              step="1000"
                              min="0"
                              value={fwDepositNet}
                              onChange={(val) => setFwDepositNet(val.toString())}
                              placeholder="pl. 100000"
                              helpText="Nem része a nettó/bruttó költségnek"
                            />
                          </div>
                        </div>
                      )}

                      <div className="space-y-3 bg-gray-50 border border-gray-200 rounded-xl p-3">
                        <span className="block text-xs font-bold text-gray-800">Kiegészítő elemek kezelése</span>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          {([
                            { title: 'Támaszok / dúcok', mode: fwPropsMode, setMode: setFwPropsMode },
                            { title: 'Zsaluzó faanyag', mode: fwLumberMode, setMode: setFwLumberMode },
                            { title: 'Kötőelemek', mode: fwTiesMode, setMode: setFwTiesMode },
                          ]).map((acc) => (
                            <div key={acc.title} className="bg-white border border-gray-200 rounded-xl p-2.5 space-y-2">
                              <span className="block text-[11px] font-bold text-gray-700">{acc.title}</span>
                              <div className="grid grid-cols-3 gap-1">
                                {([
                                  { id: 'purchase', label: 'Vásárlás' },
                                  { id: 'rental', label: 'Bérlés' },
                                  { id: 'excluded', label: 'Kizárva' },
                                ] as const).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => acc.setMode(opt.id)}
                                    className={`py-1 px-1 rounded text-[10px] font-bold border cursor-pointer ${
                                      acc.mode === opt.id
                                        ? 'bg-primary text-white border-primary'
                                        : 'bg-gray-50 text-gray-600 border-gray-200'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                          {fwPropsMode === 'purchase' && (
                            <CalculatorInput
                              label="Támasz / dúc beszerzési ár (Ft/db)"
                              step="1"
                              min="0"
                              value={fwPrices.propPricePerPiece}
                              onChange={(val) => setFwPrices((p) => ({ ...p, propPricePerPiece: val.toString() }))}
                              placeholder="pl. 1200"
                            />
                          )}
                          {fwPropsMode === 'rental' && (
                            <CalculatorInput
                              label="Támasz / dúc bérleti díj (Ft/db/nap)"
                              step="1"
                              min="0"
                              value={fwPropRentalPrice}
                              onChange={(val) => setFwPropRentalPrice(val.toString())}
                              placeholder="pl. 45"
                            />
                          )}

                          {fwLumberMode === 'purchase' && (
                            <CalculatorInput
                              label="Zsaluzó faanyag ár (Ft/m³)"
                              step="1"
                              min="0"
                              value={fwPrices.lumberPricePerM3}
                              onChange={(val) => setFwPrices((p) => ({ ...p, lumberPricePerM3: val.toString() }))}
                              placeholder="pl. 185000"
                            />
                          )}
                          {fwLumberMode === 'rental' && (
                            <CalculatorInput
                              label="Zsaluzó faanyag bérleti díj (Ft/m³/nap)"
                              step="10"
                              min="0"
                              value={fwLumberRentalPrice}
                              onChange={(val) => setFwLumberRentalPrice(val.toString())}
                              placeholder="pl. 1200"
                            />
                          )}

                          {fwTiesMode === 'purchase' && (
                            <CalculatorInput
                              label="Kötőelem ár (Ft/db)"
                              step="1"
                              min="0"
                              value={fwPrices.tiePricePerPiece}
                              onChange={(val) => setFwPrices((p) => ({ ...p, tiePricePerPiece: val.toString() }))}
                              placeholder="pl. 350"
                            />
                          )}
                          {fwTiesMode === 'rental' && (
                            <CalculatorInput
                              label="Kötőelem bérleti díj (Ft/db/nap)"
                              step="1"
                              min="0"
                              value={fwTieRentalPrice}
                              onChange={(val) => setFwTieRentalPrice(val.toString())}
                              placeholder="pl. 20"
                            />
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <CalculatorInput
                          label="Munkadíj (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={fwPrices.laborNet}
                          onChange={(val) => setFwPrices((p) => ({ ...p, laborNet: val.toString() }))}
                          placeholder="pl. 80000"
                        />
                        <CalculatorInput
                          label="Szállítási költség (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={fwPrices.shippingNet}
                          onChange={(val) => setFwPrices((p) => ({ ...p, shippingNet: val.toString() }))}
                          placeholder="pl. 25000"
                        />
                        <CalculatorInput
                          label="Egyéb / sérülési díj (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={fwPrices.otherNet}
                          onChange={(val) => setFwPrices((p) => ({ ...p, otherNet: val.toString() }))}
                          placeholder="pl. 10000"
                        />
                        <CalculatorInput
                          label="ÁFA kulcs (%)"
                          step="1"
                          min="0"
                          max="50"
                          value={fwPrices.vatRatePercent}
                          onChange={(val) => setFwPrices((p) => ({ ...p, vatRatePercent: val.toString() }))}
                          placeholder="27"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 14. BETONACÉL- ÉS VASALÁSKALKULÁTOR TAB (2. ÜTEM) */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'rebar' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/rebar.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Betonacél- és Vasaláskalkulátor</h2>
                          <p className="text-xs text-gray-500">EN 10080 alapú mennyiségkimutatás, átlapolás, hajlítás és tömegbecslés</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">Vasalási Munkatípus</label>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {(Object.keys(REBAR_WORK_TYPE_LABELS) as RebarWorkType[]).map((wt) => (
                          <button
                            key={wt}
                            type="button"
                            onClick={() => setRbWorkType(wt)}
                            className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all border text-left ${
                              rbWorkType === wt
                                ? 'bg-primary text-white border-primary shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            {REBAR_WORK_TYPE_LABELS[wt]}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Dinamikus geometriai és vasalási bemenetek */}
                    {rbWorkType === 'additional' ? (
                      <div className="space-y-3 pt-2 border-t border-gray-100">
                        <div className="flex items-center justify-between">
                          <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Kiegészítő vasalási tételek</h3>
                          <button
                            type="button"
                            onClick={() =>
                              setRbAdditionalItems((prev) => [
                                ...prev,
                                { id: String(Date.now()), label: `Tétel ${prev.length + 1}`, diameterMm: 10, count: 4, lengthM: 1.5, extraHookOrLapM: 0 },
                              ])
                            }
                            className="text-xs font-bold bg-primary text-white px-3 py-1.5 rounded-lg hover:opacity-90 cursor-pointer"
                          >
                            + Új sor hozzáadása
                          </button>
                        </div>
                        <div className="space-y-3">
                          {rbAdditionalItems.map((item, idx) => (
                            <div key={item.id} className="p-3 bg-gray-50 border border-gray-200 rounded-xl space-y-3">
                              <div className="flex items-center justify-between gap-2">
                                <input
                                  type="text"
                                  value={item.label}
                                  onChange={(e) =>
                                    setRbAdditionalItems((prev) =>
                                      prev.map((row) => (row.id === item.id ? { ...row, label: e.target.value } : row))
                                    )
                                  }
                                  placeholder={`Tétel #${idx + 1} megnevezése`}
                                  className="flex-1 bg-white border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs font-bold text-gray-900"
                                />
                                {rbAdditionalItems.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => setRbAdditionalItems((prev) => prev.filter((row) => row.id !== item.id))}
                                    className="text-xs text-red-600 font-bold px-2 py-1 hover:bg-red-50 rounded"
                                  >
                                    Törlés
                                  </button>
                                )}
                              </div>
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                <div>
                                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Átmérő (mm)</label>
                                  <select
                                    value={item.diameterMm}
                                    onChange={(e) =>
                                      setRbAdditionalItems((prev) =>
                                        prev.map((row) => (row.id === item.id ? { ...row, diameterMm: Number(e.target.value) } : row))
                                      )
                                    }
                                    className="w-full bg-white border border-gray-200 rounded-lg p-2 text-xs font-bold"
                                  >
                                    {REBAR_DIAMETERS_MM.map((d) => (
                                      <option key={d} value={d}>Ø{d} mm</option>
                                    ))}
                                  </select>
                                </div>
                                <CalculatorInput
                                  label="Darabszám (db)"
                                  step="1"
                                  min="1"
                                  value={item.count}
                                  onChange={(v) =>
                                    setRbAdditionalItems((prev) =>
                                      prev.map((row) => (row.id === item.id ? { ...row, count: Number(v) || 0 } : row))
                                    )
                                  }
                                />
                                <CalculatorInput
                                  label="Szálhossz (m)"
                                  step="0.1"
                                  min="0.1"
                                  value={item.lengthM}
                                  onChange={(v) =>
                                    setRbAdditionalItems((prev) =>
                                      prev.map((row) => (row.id === item.id ? { ...row, lengthM: Number(v) || 0 } : row))
                                    )
                                  }
                                />
                                <CalculatorInput
                                  label="Kampó / toldás (m/db)"
                                  step="0.05"
                                  min="0"
                                  value={item.extraHookOrLapM}
                                  onChange={(v) =>
                                    setRbAdditionalItems((prev) =>
                                      prev.map((row) => (row.id === item.id ? { ...row, extraHookOrLapM: Number(v) || 0 } : row))
                                    )
                                  }
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-4 pt-2 border-t border-gray-100">
                        <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Geometriai &amp; Vasalási adatok</h3>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          {(rbWorkType === 'longitudinal' || rbWorkType === 'stirrup' || rbWorkType === 'two_way_slab') && (
                            <div>
                              <label className="block text-xs font-bold text-gray-700 mb-1">Szerkezet típusa</label>
                              <select
                                value={rbStructureType}
                                onChange={(e) => setRbStructureType(e.target.value as RebarStructureType)}
                                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                              >
                                {(Object.keys(REBAR_STRUCTURE_LABELS) as RebarStructureType[]).map((st) => (
                                  <option key={st} value={st}>{REBAR_STRUCTURE_LABELS[st]}</option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div>
                            <label className="block text-xs font-bold text-gray-700 mb-1">
                              {rbWorkType === 'mesh' ? 'Huzalátmérő (mm)' : rbWorkType === 'two_way_slab' ? 'X-irányú átmérő (mm)' : 'Betonacél átmérője (mm)'}
                            </label>
                            <select
                              value={rbDiameter}
                              onChange={(e) => setRbDiameter(Number(e.target.value))}
                              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                            >
                              {REBAR_DIAMETERS_MM.map((d) => (
                                <option key={d} value={d}>Ø{d} mm</option>
                              ))}
                            </select>
                          </div>

                          {rbWorkType === 'straight' && (
                            <>
                              <CalculatorInput label="Szálak száma (db)" step="1" min="1" value={rbBarCount} onChange={(v) => setRbBarCount(v.toString())} />
                              <CalculatorInput label="Egy szál hossza (m)" step="0.1" min="0.1" value={rbSingleLen} onChange={(v) => setRbSingleLen(v.toString())} />
                            </>
                          )}

                          {rbWorkType === 'longitudinal' && (
                            <>
                              <CalculatorInput label="Szerkezeti hossz (m)" step="0.1" min="0.1" value={rbLength} onChange={(v) => setRbLength(v.toString())} />
                              <CalculatorInput label="Szálak száma (db)" step="1" min="1" value={rbBarCount} onChange={(v) => setRbBarCount(v.toString())} />
                              <CalculatorInput label="Betonfedés (mm)" step="5" min="0" value={rbCover} onChange={(v) => setRbCover(v.toString())} helpText="Mindkét végen levonva" />
                            </>
                          )}

                          {rbWorkType === 'stirrup' && (
                            <>
                              <CalculatorInput label="Szerkezeti hossz (m)" step="0.1" min="0.1" value={rbLength} onChange={(v) => setRbLength(v.toString())} />
                              <CalculatorInput label="Kengyelkiosztás (cm)" step="1" min="1" value={rbSpacing} onChange={(v) => setRbSpacing(v.toString())} />
                              <CalculatorInput label="Keresztmetszet szélessége (cm)" step="1" min="1" value={rbStirrupW} onChange={(v) => setRbStirrupW(v.toString())} />
                              <CalculatorInput label="Keresztmetszet magassága (cm)" step="1" min="1" value={rbStirrupH} onChange={(v) => setRbStirrupH(v.toString())} />
                              <CalculatorInput label="Betonfedés (mm)" step="5" min="0" value={rbCover} onChange={(v) => setRbCover(v.toString())} />
                              <CalculatorInput label="Kampóhossz (cm / kampó, 2 db)" step="1" min="0" value={rbHookCm} onChange={(v) => setRbHookCm(v.toString())} helpText="Kengyelenként 2 db kampó adódik hozzá" />
                            </>
                          )}

                          {rbWorkType === 'mesh' && (
                            <>
                              <CalculatorInput label="Terület hossza (m)" step="0.1" min="0.1" value={rbLength} onChange={(v) => setRbLength(v.toString())} />
                              <CalculatorInput label="Terület szélessége (m)" step="0.1" min="0.1" value={rbWidth} onChange={(v) => setRbWidth(v.toString())} />
                              <CalculatorInput label="Hálótábla hossza (m)" step="0.05" min="0.5" value={rbMeshLen} onChange={(v) => setRbMeshLen(v.toString())} />
                              <CalculatorInput label="Hálótábla szélessége (m)" step="0.05" min="0.5" value={rbMeshWid} onChange={(v) => setRbMeshWid(v.toString())} />
                              <CalculatorInput label="Hosszirányú kiosztás (cm)" step="5" min="5" value={rbSpacing} onChange={(v) => setRbSpacing(v.toString())} />
                              <CalculatorInput label="Keresztirányú kiosztás (cm)" step="5" min="5" value={rbSecSpacing} onChange={(v) => setRbSecSpacing(v.toString())} />
                              <CalculatorInput label="Háló átlapolás (cm)" step="5" min="0" value={rbMeshOverlap} onChange={(v) => setRbMeshOverlap(v.toString())} />
                              <CalculatorInput label="Rétegek száma (db)" step="1" min="1" value={rbLayers} onChange={(v) => setRbLayers(v.toString())} />
                            </>
                          )}

                          {rbWorkType === 'two_way_slab' && (
                            <>
                              <CalculatorInput label="Lemez hossza (m)" step="0.1" min="0.1" value={rbLength} onChange={(v) => setRbLength(v.toString())} />
                              <CalculatorInput label="Lemez szélessége (m)" step="0.1" min="0.1" value={rbWidth} onChange={(v) => setRbWidth(v.toString())} />
                              <div>
                                <label className="block text-xs font-bold text-gray-700 mb-1">Y-irányú átmérő (mm)</label>
                                <select
                                  value={rbSecDiameter}
                                  onChange={(e) => setRbSecDiameter(Number(e.target.value))}
                                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-accent"
                                >
                                  {REBAR_DIAMETERS_MM.map((d) => (
                                    <option key={d} value={d}>Ø{d} mm</option>
                                  ))}
                                </select>
                              </div>
                              <CalculatorInput label="X-irányú kiosztás (cm)" step="1" min="1" value={rbSpacing} onChange={(v) => setRbSpacing(v.toString())} />
                              <CalculatorInput label="Y-irányú kiosztás (cm)" step="1" min="1" value={rbSecSpacing} onChange={(v) => setRbSecSpacing(v.toString())} />
                              <CalculatorInput label="Rétegek száma (1=alsó, 2=alsó+felső)" step="1" min="1" max="2" value={rbLayers} onChange={(v) => setRbLayers(v.toString())} />
                              <CalculatorInput label="Betonfedés (mm)" step="5" min="0" value={rbCover} onChange={(v) => setRbCover(v.toString())} />
                            </>
                          )}

                          {(rbWorkType === 'straight' || rbWorkType === 'longitudinal' || rbWorkType === 'two_way_slab') && (
                            <>
                              <CalculatorInput label="Átlapolási hossz (m / toldás)" step="0.05" min="0" value={rbLapLen} onChange={(v) => setRbLapLen(v.toString())} />
                              <CalculatorInput label="Toldások száma (db / szál)" step="1" min="0" value={rbLapsPerBar} onChange={(v) => setRbLapsPerBar(v.toString())} />
                              <CalculatorInput label="Hajlítás / kampó többlet (cm / szál)" step="1" min="0" value={rbHookCm} onChange={(v) => setRbHookCm(v.toString())} />
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Közös veszteség és beszerzési szálhossz */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-100">
                      <CalculatorInput label="Vágási veszteség (%)" step="1" min="0" max="50" value={rbWaste} onChange={(v) => setRbWaste(v.toString())} />
                      {rbWorkType !== 'mesh' && (
                        <CalculatorInput label="Beszerzési szálhossz (m)" step="1" min="1" value={rbStockLen} onChange={(v) => setRbStockLen(v.toString())} placeholder="pl. 6 vagy 12" />
                      )}
                    </div>

                    {/* Felhasználói árbevitel (memóriában) */}
                    <div className="pt-4 border-t border-gray-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-gray-900">Költség- és Árbevitel (Aktuális kalkulációhoz)</h4>
                          <p className="text-[11px] text-gray-500">
                            Add meg a betonacél / háló egységárát és a kapcsolódó költségeket. Az árak nem kerülnek mentésre.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setRbPrices({
                              steelPricePerKg: '',
                              laborNet: '',
                              shippingNet: '',
                              otherNet: '',
                              vatRatePercent: '27',
                            })
                          }
                          className="text-xs font-semibold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          Árak törlése
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <CalculatorInput
                          label="Betonacél / háló egységár (Ft/kg)"
                          step="1"
                          min="0"
                          value={rbPrices.steelPricePerKg}
                          onChange={(val) => setRbPrices((p) => ({ ...p, steelPricePerKg: val.toString() }))}
                          placeholder="pl. 480"
                        />
                        <CalculatorInput
                          label="Munkadíj (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={rbPrices.laborNet}
                          onChange={(val) => setRbPrices((p) => ({ ...p, laborNet: val.toString() }))}
                          placeholder="pl. 60000"
                        />
                        <CalculatorInput
                          label="Szállítási költség (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={rbPrices.shippingNet}
                          onChange={(val) => setRbPrices((p) => ({ ...p, shippingNet: val.toString() }))}
                          placeholder="pl. 20000"
                        />
                        <CalculatorInput
                          label="Egyéb költségek (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={rbPrices.otherNet}
                          onChange={(val) => setRbPrices((p) => ({ ...p, otherNet: val.toString() }))}
                          placeholder="pl. 8000"
                        />
                        <CalculatorInput
                          label="ÁFA kulcs (%)"
                          step="1"
                          min="0"
                          max="50"
                          value={rbPrices.vatRatePercent}
                          onChange={(val) => setRbPrices((p) => ({ ...p, vatRatePercent: val.toString() }))}
                          placeholder="27"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ---------------------------------------------------------------- */}
                {/* 15. VAKOLÁSI KALKULÁTOR TAB (3. ÜTEM) */}
                {/* ---------------------------------------------------------------- */}
                {activeTab === 'plaster' && (
                  <div className="space-y-6">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl border border-gray-200 bg-white shadow-[inset_3px_3px_7px_rgba(15,23,42,0.12),inset_-3px_-3px_7px_rgba(255,255,255,0.95),0_1px_2px_rgba(15,23,42,0.06)] flex items-center justify-center shrink-0">
                          <img src="https://pub-77180ecae5fa4824aa9ef44ab92aaf5a.r2.dev/calculators/plaster.webp" alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-[28px] h-[28px] object-contain" />
                        </div>
                        <div>
                          <h2 className="text-lg font-bold text-gray-900">Vakolási Kalkulátor</h2>
                          <p className="text-xs text-gray-500">Gyártói fogyasztás alapú vakolat-, alapozó-, háló- és profilszükséglet</p>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">Vakolási Munkatípus</label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {(Object.keys(PLASTER_WORK_TYPE_LABELS) as PlasterWorkType[]).map((wt) => (
                          <button
                            key={wt}
                            type="button"
                            onClick={() => {
                              setPlWorkType(wt);
                              if (wt === 'thin_coat') setPlPackUnit('vödör');
                              else setPlPackUnit('zsák');
                            }}
                            className={`py-2 px-2.5 rounded-xl text-xs font-bold transition-all border text-left ${
                              plWorkType === wt
                                ? 'bg-primary text-white border-primary shadow-sm'
                                : 'bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            {PLASTER_WORK_TYPE_LABELS[wt]}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Falgeometria és nyílások */}
                    <div className="space-y-3 pt-2 border-t border-gray-100">
                      <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Falfelület &amp; Nyílások</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <CalculatorInput label="Falhossz (m)" step="0.1" min="0.1" value={plWallLength} onChange={(v) => setPlWallLength(v.toString())} />
                        <CalculatorInput label="Fal magassága (m)" step="0.1" min="0.1" value={plWallHeight} onChange={(v) => setPlWallHeight(v.toString())} />
                        <CalculatorInput label="Nyílások száma (db)" step="1" min="0" value={plOpeningsCount} onChange={(v) => setPlOpeningsCount(v.toString())} />
                        {(parseNumberValue(plOpeningsCount) ?? 0) > 0 && (
                          <>
                            <CalculatorInput label="Nyílás szélessége (m)" step="0.1" min="0" value={plOpeningWidth} onChange={(v) => setPlOpeningWidth(v.toString())} />
                            <CalculatorInput label="Nyílás magassága (m)" step="0.1" min="0" value={plOpeningHeight} onChange={(v) => setPlOpeningHeight(v.toString())} />
                          </>
                        )}
                      </div>
                    </div>

                    {/* Vakolat rétegrend és gyártói adatlap */}
                    <div className="space-y-3 pt-2 border-t border-gray-100">
                      <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Termékadatok (Gyártói adatlap szerint)</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <CalculatorInput label="Vakolat vastagsága (mm)" step="1" min="1" value={plThickness} onChange={(v) => setPlThickness(v.toString())} />
                        <CalculatorInput label="Rétegek száma (db)" step="1" min="1" value={plLayers} onChange={(v) => setPlLayers(v.toString())} />
                        <CalculatorInput
                          label="Fajlagos fogyasztás (kg/m²/mm)"
                          step="0.05"
                          min="0"
                          value={plConsumption}
                          onChange={(v) => setPlConsumption(v.toString())}
                          placeholder="pl. 1.4 (gyártói adatlap)"
                          helpText="Kötelező gyártói adat — nincs előre beégetett érték"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <CalculatorInput label="Kiszerelés (kg)" step="1" min="1" value={plPackSize} onChange={(v) => setPlPackSize(v.toString())} />
                          <div>
                            <label className="block text-xs font-bold text-gray-700 mb-1">Egység</label>
                            <select
                              value={plPackUnit}
                              onChange={(e) => setPlPackUnit(e.target.value as 'zsák' | 'vödör')}
                              className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-sm font-bold text-gray-900"
                            >
                              <option value="zsák">zsák</option>
                              <option value="vödör">vödör</option>
                            </select>
                          </div>
                        </div>
                        <CalculatorInput label="Anyagveszteség (%)" step="1" min="0" max="50" value={plWaste} onChange={(v) => setPlWaste(v.toString())} />
                      </div>
                    </div>

                    {/* Kiegészítő rétegek és profilok */}
                    <div className="space-y-3 pt-2 border-t border-gray-100">
                      <h3 className="text-xs font-bold text-gray-700 uppercase tracking-wider">Alapozó, Háló &amp; Profilok (opcionális)</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <CalculatorInput label="Alapozó fogyasztása (liter/m²)" step="0.05" min="0" value={plPrimer} onChange={(v) => setPlPrimer(v.toString())} placeholder="0 = nem kell" />
                        <CalculatorInput label="Tapadóhíd fogyasztása (kg/m²)" step="0.05" min="0" value={plBonding} onChange={(v) => setPlBonding(v.toString())} placeholder="0 = nem kell" />
                        <CalculatorInput label="Él- és sarokvédő (fm)" step="0.5" min="0" value={plCornerBead} onChange={(v) => setPlCornerBead(v.toString())} />
                        <CalculatorInput label="Vezetősínek (fm)" step="0.5" min="0" value={plGuideRail} onChange={(v) => setPlGuideRail(v.toString())} />
                      </div>
                      <div className="flex flex-wrap items-center gap-4 pt-1">
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-gray-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={plUseMesh}
                            onChange={(e) => setPlUseMesh(e.target.checked)}
                            className="rounded border-gray-300 text-primary focus:ring-accent"
                          />
                          <span>Üvegszövet háló szükséges</span>
                        </label>
                        {plUseMesh && (
                          <div className="w-44">
                            <CalculatorInput label="Háló átlapolás (%)" step="1" min="0" value={plMeshOverlap} onChange={(v) => setPlMeshOverlap(v.toString())} />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Felhasználói árbevitel */}
                    <div className="pt-4 border-t border-gray-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-sm font-bold text-gray-900">Költség- és Árbevitel (Aktuális kalkulációhoz)</h4>
                          <p className="text-[11px] text-gray-500">
                            Add meg az anyagárakat és munkadíjat. Az árak nem kerülnek mentésre.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setPlPrices({
                              plasterPackPrice: '',
                              primerPricePerUnit: '',
                              bondingBridgePricePerKg: '',
                              meshPricePerM2: '',
                              cornerBeadPricePerFm: '',
                              guideRailPricePerFm: '',
                              laborNet: '',
                              shippingNet: '',
                              otherNet: '',
                              vatRatePercent: '27',
                            })
                          }
                          className="text-xs font-semibold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                        >
                          Árak törlése
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <CalculatorInput
                          label={`Vakolat egységár (Ft/${plPackUnit})`}
                          step="1"
                          min="0"
                          value={plPrices.plasterPackPrice}
                          onChange={(val) => setPlPrices((p) => ({ ...p, plasterPackPrice: val.toString() }))}
                          placeholder="pl. 2400"
                        />
                        {(parseNumberValue(plPrimer) ?? 0) > 0 && (
                          <CalculatorInput
                            label="Alapozó egységár (Ft/liter)"
                            step="1"
                            min="0"
                            value={plPrices.primerPricePerUnit}
                            onChange={(val) => setPlPrices((p) => ({ ...p, primerPricePerUnit: val.toString() }))}
                            placeholder="pl. 1800"
                          />
                        )}
                        {(parseNumberValue(plBonding) ?? 0) > 0 && (
                          <CalculatorInput
                            label="Tapadóhíd egységár (Ft/kg)"
                            step="1"
                            min="0"
                            value={plPrices.bondingBridgePricePerKg}
                            onChange={(val) => setPlPrices((p) => ({ ...p, bondingBridgePricePerKg: val.toString() }))}
                            placeholder="pl. 900"
                          />
                        )}
                        {plUseMesh && (
                          <CalculatorInput
                            label="Üvegszövet háló ár (Ft/m²)"
                            step="1"
                            min="0"
                            value={plPrices.meshPricePerM2}
                            onChange={(val) => setPlPrices((p) => ({ ...p, meshPricePerM2: val.toString() }))}
                            placeholder="pl. 450"
                          />
                        )}
                        {(parseNumberValue(plCornerBead) ?? 0) > 0 && (
                          <CalculatorInput
                            label="Él- és sarokvédő ár (Ft/fm)"
                            step="1"
                            min="0"
                            value={plPrices.cornerBeadPricePerFm}
                            onChange={(val) => setPlPrices((p) => ({ ...p, cornerBeadPricePerFm: val.toString() }))}
                            placeholder="pl. 300"
                          />
                        )}
                        {(parseNumberValue(plGuideRail) ?? 0) > 0 && (
                          <CalculatorInput
                            label="Vezetősín ár (Ft/fm)"
                            step="1"
                            min="0"
                            value={plPrices.guideRailPricePerFm}
                            onChange={(val) => setPlPrices((p) => ({ ...p, guideRailPricePerFm: val.toString() }))}
                            placeholder="pl. 350"
                          />
                        )}
                        <CalculatorInput
                          label="Munkadíj (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={plPrices.laborNet}
                          onChange={(val) => setPlPrices((p) => ({ ...p, laborNet: val.toString() }))}
                          placeholder="pl. 90000"
                        />
                        <CalculatorInput
                          label="Szállítási költség (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={plPrices.shippingNet}
                          onChange={(val) => setPlPrices((p) => ({ ...p, shippingNet: val.toString() }))}
                          placeholder="pl. 15000"
                        />
                        <CalculatorInput
                          label="Egyéb költségek (Ft, nettó, opcionális)"
                          step="100"
                          min="0"
                          value={plPrices.otherNet}
                          onChange={(val) => setPlPrices((p) => ({ ...p, otherNet: val.toString() }))}
                          placeholder="pl. 5000"
                        />
                        <CalculatorInput
                          label="ÁFA kulcs (%)"
                          step="1"
                          min="0"
                          max="50"
                          value={plPrices.vatRatePercent}
                          onChange={(val) => setPlPrices((p) => ({ ...p, vatRatePercent: val.toString() }))}
                          placeholder="27"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* USER IN-MEMORY PRICE INPUTS (CURRENT CALCULATION ONLY) */}
                {activeTab !== 'formwork' && activeTab !== 'rebar' && activeTab !== 'plaster' && !(activeTab === 'tiling' && tilingType !== 'tile') && (
                <div className="mt-6 pt-6 border-t border-gray-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-sm font-bold text-gray-900">Költség- és Árbevitel (Aktuális kalkulációhoz)</h4>
                      <p className="text-[11px] text-gray-500">
                        Add meg az aktuális anyagárakat és költségeket. Az árak nem kerülnek mentésre.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setUserPrices({ vatRatePercent: '27' })}
                      className="text-xs font-semibold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      Árak törlése
                    </button>
                  </div>

                  {activeTab === 'cable' && (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-gray-700">Kábel árazási mód</label>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => setCablePricingMode('one_time_gauge')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            cablePricingMode === 'one_time_gauge'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                          }`}
                        >
                          Egyszeri keresztmetszeti felár
                        </button>
                        <button
                          type="button"
                          onClick={() => setCablePricingMode('per_meter_gauge')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            cablePricingMode === 'per_meter_gauge'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                          }`}
                        >
                          Méterenkénti keresztmetszeti felár
                        </button>
                        <button
                          type="button"
                          onClick={() => setCablePricingMode('custom_per_meter')}
                          className={`py-2 px-3 rounded-xl text-xs font-bold transition-all border text-left cursor-pointer ${
                            cablePricingMode === 'custom_per_meter'
                              ? 'bg-primary text-white border-primary shadow-sm'
                              : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                          }`}
                        >
                          Egyedi folyóméterár
                        </button>
                      </div>
                      <p className="text-[11px] text-gray-500">
                        {cablePricingMode === 'one_time_gauge'
                          ? 'Képlet: hossz (m) × alapár (Ft/m) + keresztmetszet (mm²) × egyszeri felár (Ft/mm²).'
                          : cablePricingMode === 'per_meter_gauge'
                            ? 'Képlet: hossz (m) × [alapár (Ft/m) + keresztmetszet (mm²) × felár (Ft/m/mm²)].'
                            : 'Képlet: hossz (m) × közvetlen egyedi kábelár (Ft/m).'}
                      </p>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {activePriceFields.map((pf) => (
                      <CalculatorInput
                        key={pf.key}
                        label={`${pf.label} (${pf.unit})`}
                        step="1"
                        min="0"
                        value={userPrices[pf.key] ?? ''}
                        onChange={(val) =>
                          setUserPrices((prev) => ({ ...prev, [pf.key]: val.toString() }))
                        }
                        placeholder={pf.placeholder}
                      />
                    ))}

                    <CalculatorInput
                      label="Munkadíj szorzó (opcionális)"
                      step="0.05"
                      min="1"
                      value={userPrices.laborCostMultiplier ?? ''}
                      onChange={(val) =>
                        setUserPrices((prev) => ({ ...prev, laborCostMultiplier: val.toString() }))
                      }
                      placeholder="1.00 = csak anyag, pl. 1.25"
                      helpText="Üresen hagyva 0 Ft munkadíjjal számol"
                    />

                    <CalculatorInput
                      label="ÁFA kulcs (%)"
                      step="1"
                      min="0"
                      max="50"
                      value={userPrices.vatRatePercent ?? '27'}
                      onChange={(val) =>
                        setUserPrices((prev) => ({ ...prev, vatRatePercent: val.toString() }))
                      }
                      placeholder="27"
                    />
                  </div>
                </div>
                )}

              </div>

              {/* RIGHT COLUMN: REAL-TIME CALCULATION RESULTS (5 Cols) */}
              <div className="lg:col-span-5 bg-primary text-white rounded-3xl p-6 md:p-8 shadow-xl space-y-6">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-white">Eredmények &amp; Anyagkiírás</h3>
                  </div>
                  <span className="text-[10px] font-mono bg-white/10 px-2 py-1 rounded text-gray-300">
                    MSZ Szabvány
                  </span>
                </div>

                {/* 1. BETON RESULTS */}
                {activeTab === 'concrete' && (!concreteCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Töltsd ki a hosszúság, szélesség és magasság mezőket a pontos beton- és zsaluzatigény kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 p-4 rounded-2xl border border-white/10 space-y-1">
                      <span className="text-gray-400 font-medium">
                        Bruttó Betonigény ({concreteProcurementMode === 'site_mix' ? 'Helyszíni keverés' : 'Transzportbeton'}):
                      </span>
                      <div className="text-2xl font-black text-accent">{concreteCalc.grossVol} m³</div>
                      <p className="text-[11px] text-gray-400">Nettó térfogat: {concreteCalc.netVol} m³</p>
                    </div>

                    {concreteProcurementMode === 'ready_mix' ? (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Transzportbeton egységár</span>
                          <div className="text-base font-bold text-white">{calcConfig.concretePricePerM3.toLocaleString('hu-HU')} Ft/m³</div>
                        </div>
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Betonanyagköltség</span>
                          <div className="text-base font-bold text-accent">{Math.round(concreteCalc.grossVol * calcConfig.concretePricePerM3).toLocaleString('hu-HU')} Ft</div>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="bg-white/5 border border-white/20 rounded-xl p-3 space-y-1">
                          <p className="text-[11px] text-gray-200 leading-relaxed">
                            A feltüntetett anyagmennyiségek tájékoztató jellegű becslések. Nem minősülnek szabványos betonreceptúrának, és nem igazolják a megadott betonminőség vagy szerkezeti megfelelőség elérését.
                          </p>
                          <p className="text-[10px] text-gray-100/90">
                            Kiválasztott kategória: {cGrade} (helyszíni keverésnél nem jelent garantált szilárdsági osztályt).
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Cement (25 kg zsák)</span>
                            <div className="text-base font-bold text-white">{concreteCalc.cementBags25kg} zsák</div>
                            <span className="text-[10px] text-gray-400">({concreteCalc.totalCementKg} kg)</span>
                            {concreteSiteMixCosts.cementCost !== null && (
                              <div className="text-[11px] font-bold text-accent pt-1">
                                {concreteSiteMixCosts.cementCost.toLocaleString('hu-HU')} Ft
                              </div>
                            )}
                          </div>
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Mosott sóder (0-24)</span>
                            <div className="text-base font-bold text-white">{concreteCalc.soderTons} tonna</div>
                            <span className="text-[10px] text-gray-400">(~{concreteCalc.soderM3} m³)</span>
                            {concreteSiteMixCosts.soderCost !== null && (
                              <div className="text-[11px] font-bold text-accent pt-1">
                                {concreteSiteMixCosts.soderCost.toLocaleString('hu-HU')} Ft
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="bg-white/5 p-3 rounded-xl border border-white/10">
                          {concreteSiteMixCosts.hasValidPrices && concreteSiteMixCosts.siteMixMaterialCost !== null ? (
                            <div className="flex items-center justify-between">
                              <span className="text-gray-300 font-medium">Teljes helyszíni anyagköltség (cement + sóder)</span>
                              <span className="text-base font-black text-accent">
                                {concreteSiteMixCosts.siteMixMaterialCost.toLocaleString('hu-HU')} Ft
                              </span>
                            </div>
                          ) : (
                            <p className="text-[11px] text-gray-100">
                              A teljes helyszíni anyagköltség megjelenítéséhez add meg mindkét helyszíni egységárat (cement Ft/zsák és sóder Ft/tonna).
                            </p>
                          )}
                        </div>
                      </>
                    )}

                    <div className="grid grid-cols-3 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Zsaluzási Felület</span>
                        <div className="text-base font-bold text-accent">{concreteCalc.formArea} m²</div>
                      </div>
                      {concreteProcurementMode === 'site_mix' && (
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Keverővíz</span>
                          <div className="text-base font-bold text-white">{concreteCalc.waterLiters} liter</div>
                        </div>
                      )}
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Betonacél</span>
                        <div className="text-base font-bold text-accent">{concreteCalc.rebarKg} kg</div>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 2. MASONRY RESULTS */}
                {activeTab === 'masonry' && (!masonryCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Töltsd ki a fal hosszúságát és magasságát a téglaszám és habarcsigény kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Tégla / Blokkelem Igény</span>
                      <div className="text-3xl font-black text-accent">{masonryCalc.grossPcs} db</div>
                      <p className="text-[11px] text-gray-300">Nettó falfelület: {masonryCalc.netArea} m²</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Raklapszám</span>
                        <div className="text-base font-bold text-white">{masonryCalc.pallets} raklap</div>
                      </div>
                      {masonryCalc.isZsaluko ? (
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Kiöntőbeton</span>
                          <div className="text-base font-bold text-accent">{masonryCalc.zsalukoConcreteM3} m³</div>
                        </div>
                      ) : (
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Ragasztó / Habarcs</span>
                          <div className="text-base font-bold text-accent">{masonryCalc.mortarBags} zsák</div>
                          <span className="text-[10px] text-gray-400">({masonryCalc.mortarName})</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                {/* 3. INSULATION RESULTS */}
                {activeTab === 'insulation' && (!insulationCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Adja meg a szigetelés vastagságát és a homlokzati felületet az eredő U-érték kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-400 font-medium">Eredő U-érték</span>
                        {insulationCalc.passesKNE ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/40">
                            <CheckCircle2 size={12} /> MEGFELELT (KNE TNM)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-red-500/20 text-red-300 px-2 py-0.5 rounded-full border border-red-500/40">
                            <AlertCircle size={12} /> NEM FELEL MEG
                          </span>
                        )}
                      </div>
                      <div className="text-3xl font-black text-accent">{insulationCalc.uValue} W/m²K</div>
                      <p className="text-[11px] text-gray-300">Magyar KNE energetikai küszöbérték: ≤ 0.24 W/m²K</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Hőszigetelő Táblák</span>
                        <div className="text-base font-bold text-white">{insulationCalc.boardPcs} db</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Ragasztó (25kg)</span>
                        <div className="text-base font-bold text-accent">{insulationCalc.adhesiveBags} zsák</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Rögzítő Dűbelek</span>
                        <div className="text-base font-bold text-white">{insulationCalc.dowelPcs} db</div>
                        <span className="text-[10px] text-gray-400">(6 db/m² tanácsolt)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Színező Alapozó</span>
                        <div className="text-base font-bold text-accent">{insulationCalc.primerLiters} liter</div>
                      </div>
                      <div className="bg-white/5 col-span-2 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Üvegszövet Háló</span>
                        <div className="text-base font-bold text-white">{insulationCalc.meshM2} m² (10% átlapolással)</div>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 4. TILING RESULTS */}
                {activeTab === 'tiling' && (!tilingCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Adja meg a nettó felületet a burkolat, csemperagasztó és vakolatigény kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Burkoló / Habarcs Anyagmennyiség</span>
                      {tilingType === 'tile' ? (
                        <div className="text-3xl font-black text-accent">{tilingCalc.tilesM2} m²</div>
                      ) : (
                        <div className="text-3xl font-black text-accent">{tilingCalc.screedBags} zsák</div>
                      )}
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      {tilingType === 'tile' ? (
                        <>
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Csemperagasztó (25kg)</span>
                            <div className="text-base font-bold text-white">{tilingCalc.adhesiveBags} zsák</div>
                          </div>
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Fugázó Por</span>
                            <div className="text-base font-bold text-accent">{tilingCalc.groutKg} kg</div>
                          </div>
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Kenhető Vízszigetelés</span>
                            <div className="text-base font-bold text-accent">{tilingCalc.waterproofingKg} kg</div>
                            <span className="text-[10px] text-gray-400">(Folyékony fólia)</span>
                          </div>
                        </>
                      ) : (
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Szárazesztrich / Vakolat</span>
                          <div className="text-base font-bold text-white">{tilingCalc.screedBags} zsák</div>
                        </div>
                      )}
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Mélyalapozó</span>
                        <div className="text-base font-bold text-white">{tilingCalc.primerLiters} liter</div>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 5. DRYWALL RESULTS */}
                {activeTab === 'drywall' && (!drywallCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Adja meg a gipszkarton szerkezet felületét a táblaszám és profilmennyiség kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Gipszkarton Táblák (120x200 cm)</span>
                      <div className="text-3xl font-black text-accent">{drywallCalc.boardCount} db</div>
                      <p className="text-[11px] text-gray-300">{drywallCalc.boardNames}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">CW / CD Főprofilok</span>
                        <div className="text-base font-bold text-white">{drywallCalc.mainProfileFm} fm</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">UW / UD Profilok</span>
                        <div className="text-base font-bold text-white">{drywallCalc.perimeterProfileFm} fm</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Hézagoló Gipsz</span>
                        <div className="text-base font-bold text-accent">{drywallCalc.jointFillerKg} kg</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Hézagerősítő Szalag</span>
                        <div className="text-base font-bold text-white">{drywallCalc.tapeM} m</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Gipszkarton Csavar</span>
                        <div className="text-base font-bold text-white">{drywallCalc.screwsPcs} db</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Belső Kőzetgyapot</span>
                        <div className="text-base font-bold text-accent">{drywallCalc.insulationM2} m²</div>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 6. ROOFING RESULTS */}
                {activeTab === 'roofing' && (!roofingCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Adja meg az alapterületet és a dőlésszöget a valós tetőfelület és cserépszükséglet kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Valós Ferde Tetőfelület</span>
                      <div className="text-3xl font-black text-accent">{roofingCalc.actualRoofArea} m²</div>
                      <p className="text-[11px] text-gray-300">Dőlésszög: {roofAngle}° | Alapterület: {roofFootprint} m²</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Cserép Szükséglet</span>
                        <div className="text-base font-bold text-white">{roofingCalc.totalTiles} db</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Kúpcserép</span>
                        <div className="text-base font-bold text-white">{roofingCalc.ridgeTiles} db</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Tetőléc</span>
                        <div className="text-base font-bold text-accent">{roofingCalc.battenFm} fm</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Ellenléc (Kontraléc)</span>
                        <div className="text-base font-bold text-accent">{roofingCalc.counterBattenFm} fm</div>
                      </div>
                      <div className="bg-white/5 col-span-2 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Páraáteresztő Fólia</span>
                        <div className="text-base font-bold text-white">{roofingCalc.membraneM2} m²</div>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 7. RAFTER RESULTS */}
                {activeTab === 'rafter' && (!rafterCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Adja meg a fél-fesztávolságot és a dőlésszöget a szarufahossz kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Szarufa Szükséges Ferde Hossza (L_szarufa)</span>
                      <div className="text-3xl font-black text-accent">
                        {rafterCalc.rafterLength > 0 ? `${rafterCalc.rafterLength} m` : '0 m'}
                      </div>
                      <p className="text-[11px] text-gray-300">
                        {safeNum(rSpan) > 0 && safeNum(rAngle) > 0
                          ? `Teljes vízszintes vetület: ${rafterCalc.totalHoriz} m | cos(${rAngle}°) = ${rafterCalc.cosAlpha}`
                          : 'Adja meg a fesztávolságot és a dőlésszöget'}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Szabvány Gerendahossz</span>
                        <div className="text-base font-bold text-white">
                          {rafterCalc.stdStockLength > 0 ? `${rafterCalc.stdStockLength}.0 m` : '-'}
                        </div>
                        <span className="text-[10px] text-gray-400">(Tüzépi rendelési szálhossz)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Ferde Hossz Eresz Nélkül</span>
                        <div className="text-base font-bold text-white">
                          {safeNum(rSpan) > 0 && safeNum(rAngle) > 0 && rafterCalc.cosAlpha > 0
                            ? `${(safeNum(rSpan) / rafterCalc.cosAlpha).toFixed(2)} m`
                            : '-'}
                        </div>
                        <span className="text-[10px] text-gray-400">(Szelemenek közötti táv)</span>
                      </div>
                    </div>

                    {rafterCalc.totalRaftersBothSides > 0 && (
                      <div className="space-y-3 pt-2 border-t border-white/10">
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Szarufaállások / Párok</span>
                            <div className="text-base font-bold text-white">{rafterCalc.raftersPerSide} állás (pár)</div>
                            <span className="text-[10px] text-gray-400">({rRoofLength} m tetőhossznál)</span>
                          </div>
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Összes Szarufa (Nyeregtető)</span>
                            <div className="text-base font-bold text-accent">{rafterCalc.totalRaftersBothSides} db</div>
                            <span className="text-[10px] text-gray-400">(Mindkét tetősíkon)</span>
                          </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3 text-xs">
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Rendelendő Faanyag (Fm)</span>
                            <div className="text-base font-bold text-accent">{rafterCalc.totalLumberMeters} fm</div>
                            <span className="text-[10px] text-gray-400">({rafterCalc.stdStockLength}m szálhosszal)</span>
                          </div>
                          <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                            <span className="text-gray-400">Becsült Faterfogat ({rafterSection})</span>
                            <div className="text-base font-bold text-white">~{rafterCalc.totalLumberVolumeM3} m³</div>
                            <span className="text-[10px] text-gray-400">(Fűrészáru térfogat)</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}

                {/* 8. CABLE RESULTS */}
                {activeTab === 'cable' && (!cableCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Töltsd ki a teljesítmény és kábelhossz mezőket a vezeték méretezéséhez.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-400 font-medium">Ajánlott Keresztmetszet ({cableMaterial === 'cu' ? 'Réz Cu' : 'Alu Al'})</span>
                        {cableCalc.isOk ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/40">
                            <CheckCircle2 size={12} /> MEGFELELT (≤ 2.5%)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-red-500/20 text-red-300 px-2 py-0.5 rounded-full border border-red-500/40">
                            <AlertCircle size={12} /> NAGY FESZÜLTSÉGESÉS
                          </span>
                        )}
                      </div>
                      <div className="text-3xl font-black text-accent">{cableCalc.recommendedGauge} mm²</div>
                      <p className="text-[11px] text-gray-300">Számított áramfelvétel: {cableCalc.currentA} Amper</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Feszültségesés (ΔU)</span>
                        <div className="text-base font-bold text-white">{cableCalc.deltaV} V</div>
                        <span className="text-[10px] text-gray-400">({cableCalc.deltaPercent}%)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Hálózati Feszültség</span>
                        <div className="text-base font-bold text-accent">{cablePhase === '1phase' ? '230 V (1F)' : '400 V (3F)'}</div>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 9. PAINT RESULTS */}
                {activeTab === 'paint' && (!paintCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Töltsd ki a szoba méreteit a festék- és glettszükséglet kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Szükséges Festékmennyiség (10% Veszteséggel)</span>
                      <div className="text-3xl font-black text-accent">{paintCalc.paintLiters} liter</div>
                      <p className="text-[11px] text-gray-300">Összes festendő felület (plafonnal): {paintCalc.totalArea} m²</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Ajánlott Vödrök</span>
                        <div className="text-sm font-bold text-white">
                          {paintCalc.cans14L > 0 && `${paintCalc.cans14L}x 14L `}
                          {paintCalc.cans5L > 0 && `${paintCalc.cans5L}x 5L `}
                          {paintCalc.cans25L > 0 && `${paintCalc.cans25L}x 2.5L`}
                        </div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Glettanyag (25kg zsák)</span>
                        <div className="text-base font-bold text-accent">{paintCalc.glettBags} zsák</div>
                        <span className="text-[10px] text-gray-400">({paintCalc.glettKg} kg glett)</span>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 10. PAVING RESULTS */}
                {activeTab === 'paving' && (!pavingCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Töltsd ki a területet és kerületet a térkő- és szegélyigény kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Tényleges Beszerzendő Térkő ({pavingPalletMode === 'full_pallet' ? 'Teljes raklapos' : 'Egyedi'})</span>
                      <div className="text-3xl font-black text-accent">{pavingCalc.procuredAreaM2} m²</div>
                      <p className="text-[11px] text-gray-300">
                        Nettó: {pavingCalc.netArea} m² | Veszteséggel (+{pavingPattern === 'diagonal' ? calcConfig.pavingDiagonalWastePercent : calcConfig.pavingStandardWastePercent}%): {pavingCalc.grossArea} m²
                      </p>
                      <p className="text-[11px] text-gray-400">
                        {pavingPalletMode === 'full_pallet'
                          ? `Szükséges raklapszám: ${pavingCalc.pallets} raklap (${pavingCalc.palletSizeM2} m²/raklap)`
                          : `Tájékoztató raklapszám: ~${pavingCalc.informativePallets} raklap (${pavingCalc.palletSizeM2} m²/raklap)`}
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Kerti Szegélykő</span>
                        <div className="text-base font-bold text-white">{pavingCalc.borderStones} db</div>
                        <span className="text-[10px] text-gray-400">(100 cm elemek)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Szegély C12/15 Beton</span>
                        <div className="text-base font-bold text-accent">{pavingCalc.borderConcreteM3} m³</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Ágyazati Zúzottkő</span>
                        <div className="text-base font-bold text-white">{pavingCalc.beddingM3} m³</div>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Fugázó Homok</span>
                        <div className="text-base font-bold text-accent">{pavingCalc.jointSandKg} kg</div>
                        <span className="text-[10px] text-gray-400">(Kvarchomok)</span>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 11. EARTHWORK RESULTS */}
                {activeTab === 'earthwork' && (!earthCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Töltsd ki a gödör méreteit a földkitermelési és kavicsigény kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Kiemelt Laza Földtömeg (Lazultsággal)</span>
                      <div className="text-3xl font-black text-accent">{earthCalc.looseM3} m³</div>
                      <p className="text-[11px] text-gray-300">Tömör gödör térfogat: {earthCalc.bankM3} m³ | Lazultság: {soilType === 'clay' ? '1.30x' : '1.15x'}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Billencs Teherautó</span>
                        <div className="text-base font-bold text-white">{earthCalc.truckLoads} fuvar</div>
                        <span className="text-[10px] text-gray-400">(10 m³/fuvar)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Zúzottkő Ágyazat</span>
                        <div className="text-base font-bold text-accent">{earthCalc.gravelTonnes} tonna</div>
                        <span className="text-[10px] text-gray-400">(~{earthCalc.gravelM3} m³)</span>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 12. UNDERFLOOR RESULTS */}
                {activeTab === 'underfloor' && (!underfloorCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg az adatokat a számításhoz</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      Töltsd ki az alapterületet a padlófűtés csőhossz és fűtési hőigény kiszámításához.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Szükséges PE-RT / Alu-PEX Csőhossz</span>
                      <div className="text-3xl font-black text-accent">{underfloorCalc.totalPipeM} méter</div>
                      <p className="text-[11px] text-gray-300">Becsült hőveszteség: {underfloorCalc.heatLossKw} kW | Fűtött terület: {ufArea} m²</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Körök Száma (Osztó)</span>
                        <div className="text-base font-bold text-white">{underfloorCalc.circuits} kör</div>
                        <span className="text-[10px] text-gray-400">(átlag {underfloorCalc.avgCircuitM}m/kör)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Esztrich Betonigény</span>
                        <div className="text-base font-bold text-accent">{underfloorCalc.screedM3} m³</div>
                        <span className="text-[10px] text-gray-400">({underfloorCalc.screedThicknessCm} cm vastagságban)</span>
                      </div>
                    </div>
                  </div>
                ))}

                {/* 13. FORMWORK RESULTS */}
                {activeTab === 'formwork' && (!formworkCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg a zsaluzási adatokat</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      {formworkCalc.validationError || 'Töltsd ki a geometriai és kiosztási mezőket a zsaluzási anyagkimutatáshoz.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Nettó Zsaluzandó Felület ({FORMWORK_WORK_TYPE_LABELS[fwWorkType]})</span>
                      <div className="text-3xl font-black text-accent">{formworkCalc.netAreaM2} m²</div>
                      <p className="text-[11px] text-gray-300">
                        Zsaluhéj vágási veszteséggel (+{formworkCalc.wastePercent}%): {formworkCalc.grossSheathingAreaM2} m² | Teljes projekt táblaigénye: {formworkCalc.panelsPerCycle} db | Beszerzendő zsalutáblák: {formworkCalc.panelsToProcure} db
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Faanyag ({fwLumberSection} cm)</span>
                        <div className="text-base font-bold text-white">{formworkCalc.lumberVolumeM3} m³</div>
                        <span className="text-[10px] text-gray-400">({formworkCalc.lumberGrossFm} fm, +{formworkCalc.lumberWasteFm} fm ráhagyás)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Merevítők</span>
                        <div className="text-base font-bold text-accent">{formworkCalc.bracingCount} db</div>
                        <span className="text-[10px] text-gray-400">({formworkCalc.bracingLengthFm} fm)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Támaszok / Dúcok</span>
                        <div className="text-base font-bold text-white">{formworkCalc.propCount} db</div>
                        <span className="text-[10px] text-gray-400">({fwPropSpacing} m kiosztás)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Kötőelemek</span>
                        <div className="text-base font-bold text-accent">{formworkCalc.tieCount} db</div>
                        <span className="text-[10px] text-gray-400">({fwTiesPerM2} db/m²)</span>
                      </div>
                    </div>

                    <div className="bg-white/5 border border-white/20 rounded-xl p-3 text-[11px] text-gray-200 leading-relaxed">
                      <strong>Szakmai megjegyzés:</strong> Mennyiségi becslés a megadott adatok alapján. Nem helyettesíti a statikai, betonnyomási vagy munkavédelmi méretezési tervet.
                    </div>
                  </div>
                ))}

                {/* DYNAMIC COST ESTIMATION BOX */}
                {isCurrentCalcReady && activeTab === 'formwork' && (
                  <div className="bg-[#141414] border border-white/20 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        Becsült Zsaluzási Költségösszesítő ({fwCostMode === 'rental' ? 'Bérlés' : fwCostMode === 'compare' ? 'Összehasonlítás' : 'Vásárlás'})
                      </span>
                      <span className="text-[10px] bg-white/5 text-gray-100 border border-white/20 px-2 py-0.5 rounded-full font-mono">
                        {(fwCostMode === 'compare' ? formworkAdvancedCosts.isComparisonReady : formworkAdvancedCosts.active.hasRequiredPrices)
                          ? 'Megadott árak alapján'
                          : 'Árbevitel szükséges'}
                      </span>
                    </div>

                    {formworkAdvancedCosts.active.excludedItems.length > 0 && (
                      <div className="text-[11px] text-gray-300 bg-white/5 border border-white/10 rounded-xl px-3 py-2">
                        Kizárt költségelemek: <strong className="text-white">{formworkAdvancedCosts.active.excludedItems.join(', ')}</strong>
                      </div>
                    )}

                    {fwCostMode === 'compare' ? (
                      !formworkAdvancedCosts.isComparisonReady ? (
                        <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1.5 text-xs">
                          <div className="font-bold text-gray-100">
                            Az összehasonlítás megjelenítéséhez add meg mindkét mód hiányzó adatait:
                          </div>
                          <ul className="list-disc list-inside text-gray-300 space-y-0.5 text-[11px]">
                            {[...formworkAdvancedCosts.purchase.missingPriceLabels, ...formworkAdvancedCosts.rental.missingPriceLabels].map((lbl, idx) => (
                              <li key={`${lbl}-${idx}`}>{lbl}</li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[11px]">
                            <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1">
                              <div className="font-bold text-white">Vásárlás</div>
                              <div className="text-gray-400">Nettó: {formworkAdvancedCosts.purchase.subtotalNet.toLocaleString('hu-HU')} Ft | ÁFA: {formworkAdvancedCosts.purchase.vatAmount.toLocaleString('hu-HU')} Ft</div>
                              <div className="text-base font-black text-accent">{formworkAdvancedCosts.purchase.totalGross.toLocaleString('hu-HU')} Ft bruttó</div>
                            </div>
                            <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1">
                              <div className="font-bold text-white">Bérlés ({formworkAdvancedCosts.rental.billableDays} nap / {formworkAdvancedCosts.rental.billableWeeks} hét)</div>
                              <div className="text-gray-400">Nettó: {formworkAdvancedCosts.rental.subtotalNet.toLocaleString('hu-HU')} Ft | ÁFA: {formworkAdvancedCosts.rental.vatAmount.toLocaleString('hu-HU')} Ft</div>
                              <div className="text-base font-black text-accent">{formworkAdvancedCosts.rental.totalGross.toLocaleString('hu-HU')} Ft bruttó</div>
                            </div>
                          </div>
                          <div className="bg-gradient-to-r from-white/10 to-white/5 border border-white/20 p-3 rounded-xl flex items-center justify-between text-xs">
                            <span className="text-gray-200 font-bold">
                              {formworkAdvancedCosts.lowerGrossOption === 'purchase'
                                ? 'A megadott adatok alapján a vásárlás alacsonyabb'
                                : formworkAdvancedCosts.lowerGrossOption === 'rental'
                                  ? 'A megadott adatok alapján a bérlés alacsonyabb'
                                  : 'A két opció bruttó összege megegyezik'}
                            </span>
                            <span className="text-base font-black text-gray-100">
                              Δ {formworkAdvancedCosts.differenceGross.toLocaleString('hu-HU')} Ft
                            </span>
                          </div>
                          {formworkAdvancedCosts.rental.depositNet > 0 && (
                            <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between text-[11px]">
                              <span className="text-gray-300">Visszatérítendő kaució – lekötött pénzügyi összeg</span>
                              <span className="font-bold text-white">{formworkAdvancedCosts.rental.depositNet.toLocaleString('hu-HU')} Ft</span>
                            </div>
                          )}
                        </div>
                      )
                    ) : !formworkAdvancedCosts.active.hasRequiredPrices ? (
                      <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1.5 text-xs">
                        <div className="font-bold text-gray-100">
                          A végösszeg számításához add meg a szükséges adatokat:
                        </div>
                        <ul className="list-disc list-inside text-gray-300 space-y-0.5 text-[11px]">
                          {formworkAdvancedCosts.active.missingPriceLabels.map((lbl) => (
                            <li key={lbl}>{lbl}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">{fwCostMode === 'rental' ? 'Bérlet & anyag:' : 'Anyagköltség:'}</div>
                            <div className="text-sm font-extrabold text-white">{formworkAdvancedCosts.active.materialNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Munkadíj:</div>
                            <div className="text-sm font-extrabold text-gray-200">{formworkAdvancedCosts.active.laborNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Szállítás &amp; Egyéb:</div>
                            <div className="text-sm font-extrabold text-gray-100">{formworkAdvancedCosts.active.otherTotalNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                        </div>

                        <div className="bg-gradient-to-r from-white/10 to-white/5 border border-white/20 p-3 rounded-xl flex items-center justify-between">
                          <div>
                            <div className="text-[10px] text-gray-300 uppercase tracking-wider font-bold">Várható Bruttó Összesen</div>
                            <div className="text-xs text-gray-400 font-mono">({formworkAdvancedCosts.active.vatRatePercent}% ÁFA-val)</div>
                          </div>
                          <div className="text-xl font-black text-gray-100">
                            {formworkAdvancedCosts.active.totalGross.toLocaleString('hu-HU')} Ft
                          </div>
                        </div>

                        {fwCostMode === 'rental' && formworkAdvancedCosts.active.depositNet > 0 && (
                          <div className="bg-white/5 border border-white/10 rounded-xl px-3 py-2 flex items-center justify-between text-[11px]">
                            <span className="text-gray-300">Visszatérítendő kaució – lekötött pénzügyi összeg</span>
                            <span className="font-bold text-white">{formworkAdvancedCosts.active.depositNet.toLocaleString('hu-HU')} Ft</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* 14. REBAR RESULTS */}
                {activeTab === 'rebar' && (!rebarCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Add meg a vasalási adatokat</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      {rebarCalc.validationError || 'Töltsd ki a geometriai és vasalási mezőket a betonacél-mennyiséghez.'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Összes Betonacél Tömeg ({REBAR_WORK_TYPE_LABELS[rbWorkType]})</span>
                      <div className="text-3xl font-black text-accent">{rebarCalc.totalWeightKg} kg</div>
                      <p className="text-[11px] text-gray-300">
                        {rebarCalc.totalWeightTons} tonna | Összes hossz: {rebarCalc.grossLengthFm} fm ({rebarCalc.totalPieces} db)
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Nettó hossz</span>
                        <div className="text-base font-bold text-white">{rebarCalc.netLengthFm} fm</div>
                        <span className="text-[10px] text-gray-400">({rebarCalc.netWeightKg} kg)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Átlapolás + Kampó</span>
                        <div className="text-base font-bold text-accent">+{Math.round((rebarCalc.overlapSurplusFm + rebarCalc.bendSurplusFm) * 100) / 100} fm</div>
                        <span className="text-[10px] text-gray-400">(+{rebarCalc.overlapWeightKg} kg)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Vágási veszteség ({rbWaste}%)</span>
                        <div className="text-base font-bold text-white">+{rebarCalc.wasteLengthFm} fm</div>
                        <span className="text-[10px] text-gray-400">(+{rebarCalc.wasteWeightKg} kg)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Beszerzés</span>
                        <div className="text-sm font-bold text-accent">{rebarCalc.stockBarsToOrder} db</div>
                        <span className="text-[10px] text-gray-400">{rbWorkType === 'mesh' ? 'hálótábla' : `${rbStockLen} m szál`}</span>
                      </div>
                    </div>

                    {rebarCalc.diameterBreakdown.length > 0 && (
                      <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1.5">
                        <div className="text-[11px] font-bold text-gray-300 uppercase tracking-wider">Átmérőnkénti kimutatás (EN 10080)</div>
                        {rebarCalc.diameterBreakdown.map((row) => (
                          <div key={row.diameterMm} className="flex justify-between text-[11px] text-gray-200 border-t border-white/5 pt-1">
                            <span>Ø{row.diameterMm} mm ({row.pieces} db)</span>
                            <span className="font-mono">{row.grossFm} fm — <strong>{row.totalKg} kg</strong></span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="bg-white/5 border border-white/20 rounded-xl p-3 text-[11px] text-gray-200 leading-relaxed">
                      <strong>Szakmai megjegyzés:</strong> A kalkuláció mennyiségi becslés. Nem helyettesíti a statikai tervet, a vasalási tervet vagy a felelős tervező által meghatározott szerkezeti kialakítást.
                    </div>
                  </div>
                ))}

                {/* DYNAMIC COST ESTIMATION BOX — REBAR */}
                {isCurrentCalcReady && activeTab === 'rebar' && (
                  <div className="bg-[#141414] border border-white/20 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        Becsült Vasalási Költségösszesítő
                      </span>
                      <span className="text-[10px] bg-white/5 text-gray-100 border border-white/20 px-2 py-0.5 rounded-full font-mono">
                        {rebarCosts.hasRequiredPrices ? 'Megadott árak alapján' : 'Árbevitel szükséges'}
                      </span>
                    </div>

                    {!rebarCosts.hasRequiredPrices ? (
                      <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1.5 text-xs">
                        <div className="font-bold text-gray-100">
                          A végösszeg számításához add meg a szükséges egységárat:
                        </div>
                        <ul className="list-disc list-inside text-gray-300 space-y-0.5 text-[11px]">
                          {rebarCosts.missingPriceLabels.map((lbl) => (
                            <li key={lbl}>{lbl}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Anyagköltség:</div>
                            <div className="text-sm font-extrabold text-white">{rebarCosts.materialNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Munkadíj:</div>
                            <div className="text-sm font-extrabold text-gray-200">{rebarCosts.laborNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Szállítás &amp; Egyéb:</div>
                            <div className="text-sm font-extrabold text-gray-100">{rebarCosts.otherTotalNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                        </div>

                        <div className="bg-gradient-to-r from-white/10 to-white/5 border border-white/20 p-3 rounded-xl flex items-center justify-between">
                          <div>
                            <div className="text-[10px] text-gray-300 uppercase tracking-wider font-bold">Várható Bruttó Összesen</div>
                            <div className="text-xs text-gray-400 font-mono">({rebarCosts.vatRatePercent}% ÁFA-val)</div>
                          </div>
                          <div className="text-xl font-black text-gray-100">
                            {rebarCosts.totalGross.toLocaleString('hu-HU')} Ft
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* 15. PLASTER RESULTS */}
                {activeTab === 'plaster' && (!plasterCalc.isReady ? (
                  <div className="flex flex-col items-center justify-center text-center py-10 px-4 space-y-3 bg-white/5 border border-white/10 rounded-2xl">
                    <Info size={32} className="text-accent opacity-80" />
                    <h4 className="text-sm font-bold text-white">Gyártói termékadat vagy bemenet szükséges</h4>
                    <p className="text-xs text-gray-300 max-w-xs">
                      {plasterCalc.validationError || 'Add meg a falgeometriát és a termék fajlagos fogyasztását (kg/m²/mm).'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4 text-xs">
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-1">
                      <span className="text-xs text-gray-400 font-medium">Szükséges Vakolóanyag ({PLASTER_WORK_TYPE_LABELS[plWorkType]})</span>
                      <div className="text-3xl font-black text-accent">{plasterCalc.packsCount} {plasterCalc.packUnit}</div>
                      <p className="text-[11px] text-gray-300">
                        Összes tömeg (+{plWaste}%): {plasterCalc.grossPlasterKg} kg | Nettó felület: {plasterCalc.netAreaM2} m² (bruttó {plasterCalc.grossAreaM2} m²)
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Vakolat térfogata</span>
                        <div className="text-base font-bold text-white">{plasterCalc.plasterVolumeM3} m³</div>
                        <span className="text-[10px] text-gray-400">(nettó {plasterCalc.netPlasterKg} kg + {plasterCalc.wastePlasterKg} kg veszteség)</span>
                      </div>
                      <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                        <span className="text-gray-400">Nyílások levonása</span>
                        <div className="text-base font-bold text-accent">-{plasterCalc.openingsAreaM2} m²</div>
                        <span className="text-[10px] text-gray-400">({plOpeningsCount} db nyílás)</span>
                      </div>
                      {plasterCalc.primerLiters > 0 && (
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Mélyalapozó</span>
                          <div className="text-base font-bold text-white">{plasterCalc.primerLiters} liter</div>
                        </div>
                      )}
                      {plasterCalc.bondingBridgeKg > 0 && (
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Tapadóhíd</span>
                          <div className="text-base font-bold text-white">{plasterCalc.bondingBridgeKg} kg</div>
                        </div>
                      )}
                      {plasterCalc.meshAreaM2 > 0 && (
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Üvegszövet háló</span>
                          <div className="text-base font-bold text-accent">{plasterCalc.meshAreaM2} m²</div>
                        </div>
                      )}
                      {(plasterCalc.cornerBeadFm > 0 || plasterCalc.guideRailFm > 0) && (
                        <div className="bg-white/5 p-3 rounded-xl space-y-0.5 border border-white/5">
                          <span className="text-gray-400">Profilok</span>
                          <div className="text-sm font-bold text-white">Élvédő: {plasterCalc.cornerBeadFm} fm | Sín: {plasterCalc.guideRailFm} fm</div>
                        </div>
                      )}
                    </div>

                    <div className="bg-white/5 border border-white/20 rounded-xl p-3 text-[11px] text-gray-200 leading-relaxed">
                      <strong>Szakmai megjegyzés:</strong> A kalkulátor mennyiségi és költségbecslést ad. Nem helyettesíti a gyártói technológiai előírásokat, a műszaki specifikációt vagy a szakember által meghatározott rétegrendet.
                    </div>
                  </div>
                ))}

                {/* DYNAMIC COST ESTIMATION BOX — PLASTER */}
                {isCurrentCalcReady && activeTab === 'plaster' && (
                  <div className="bg-[#141414] border border-white/20 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        Becsült Vakolási Költségösszesítő
                      </span>
                      <span className="text-[10px] bg-white/5 text-gray-100 border border-white/20 px-2 py-0.5 rounded-full font-mono">
                        {plasterCosts.hasRequiredPrices ? 'Megadott árak alapján' : 'Árbevitel szükséges'}
                      </span>
                    </div>

                    {!plasterCosts.hasRequiredPrices ? (
                      <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1.5 text-xs">
                        <div className="font-bold text-gray-100">
                          A végösszeg számításához add meg a szükséges egységárakat:
                        </div>
                        <ul className="list-disc list-inside text-gray-300 space-y-0.5 text-[11px]">
                          {plasterCosts.missingPriceLabels.map((lbl) => (
                            <li key={lbl}>{lbl}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Anyagköltség:</div>
                            <div className="text-sm font-extrabold text-white">{plasterCosts.materialNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Munkadíj:</div>
                            <div className="text-sm font-extrabold text-gray-200">{plasterCosts.laborNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Szállítás &amp; Egyéb:</div>
                            <div className="text-sm font-extrabold text-gray-100">{plasterCosts.otherTotalNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                        </div>

                        <div className="bg-gradient-to-r from-white/10 to-white/5 border border-white/20 p-3 rounded-xl flex items-center justify-between">
                          <div>
                            <div className="text-[10px] text-gray-300 uppercase tracking-wider font-bold">Várható Bruttó Összesen</div>
                            <div className="text-xs text-gray-400 font-mono">({plasterCosts.vatRatePercent}% ÁFA-val)</div>
                          </div>
                          <div className="text-xl font-black text-gray-100">
                            {plasterCosts.totalGross.toLocaleString('hu-HU')} Ft
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* DYNAMIC COST ESTIMATION BOX */}
                {isCurrentCalcReady && activeTab !== 'formwork' && activeTab !== 'rebar' && activeTab !== 'plaster' && !(activeTab === 'tiling' && tilingType === 'plaster') && (
                  <div className="bg-[#141414] border border-white/20 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2">
                      <span className="text-xs font-bold text-white flex items-center gap-1.5">
                        Becsült Anyag- és Munkadíj Összesítő
                      </span>
                      <span className="text-[10px] bg-white/5 text-gray-100 border border-white/20 px-2 py-0.5 rounded-full font-mono">
                        {hasRequiredPrices ? (activeTab === 'tiling' && tilingType === 'tile' ? 'Részleges árkalkuláció' : 'Megadott árak alapján') : 'Árbevitel szükséges'}
                      </span>
                    </div>

                    {activeTab === 'tiling' && tilingType === 'tile' && hasRequiredPrices && (
                      <div className="bg-white/5 border border-white/20 rounded-xl px-3 py-2 text-[11px] text-gray-200 leading-relaxed">
                        <strong>Részleges költségbecslés:</strong> A végösszeg csak a burkolólap és a csemperagasztó árát tartalmazza; a fugázó, a kenhető vízszigetelés és a mélyalapozó költsége nincs benne.
                      </div>
                    )}

                    {!hasRequiredPrices ? (
                      <div className="bg-white/5 border border-white/10 rounded-xl p-3 space-y-1.5 text-xs">
                        <div className="font-bold text-gray-100">
                          A végösszeg számításához add meg a szükséges egységárakat:
                        </div>
                        <ul className="list-disc list-inside text-gray-300 space-y-0.5 text-[11px]">
                          {missingPriceLabels.map((lbl) => (
                            <li key={lbl}>{lbl}</li>
                          ))}
                        </ul>
                        <p className="text-[11px] text-gray-400">
                          A mennyiségi számítás és az anyagkiírás árak nélkül is használható.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className={`grid gap-2 text-[11px] ${costEstimate.machineryNet > 0 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Nettó Anyagköltség:</div>
                            <div className="text-sm font-extrabold text-white">{costEstimate.materialNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                          {costEstimate.machineryNet > 0 && (
                            <div className="bg-white/5 p-2.5 rounded-xl">
                              <div className="text-gray-400">Gépi földmunka:</div>
                              <div className="text-sm font-extrabold text-gray-100">{costEstimate.machineryNet.toLocaleString('hu-HU')} Ft</div>
                            </div>
                          )}
                          <div className="bg-white/5 p-2.5 rounded-xl">
                            <div className="text-gray-400">Nettó Munkadíj:</div>
                            <div className="text-sm font-extrabold text-gray-200">{costEstimate.laborNet.toLocaleString('hu-HU')} Ft</div>
                          </div>
                        </div>

                        <div className="bg-gradient-to-r from-white/10 to-white/5 border border-white/20 p-3 rounded-xl flex items-center justify-between">
                          <div>
                            <div className="text-[10px] text-gray-300 uppercase tracking-wider font-bold">Várható Bruttó Összesen</div>
                            <div className="text-xs text-gray-400 font-mono">({calcConfig.vatRatePercent}% ÁFA-val)</div>
                          </div>
                          <div className="text-xl font-black text-gray-100">
                            {costEstimate.totalGross.toLocaleString('hu-HU')} Ft
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {/* II., III., V. ÜTEM: Anyagkimutatás, Beszerzési lista, Magyarázat & PDF */}
                {isCurrentCalcReady && activeReport && (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={projectName}
                      onChange={(e) => setProjectName(e.target.value)}
                      placeholder="Projekt megnevezése (opcionális, PDF-hez)..."
                      aria-label="Projekt megnevezése"
                      className="w-full bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-400 focus:outline-none focus:border-accent"
                    />

                    {/* Collapsible Material Breakdown & Procurement List */}
                    <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowBreakdown((prev) => !prev)}
                        aria-expanded={showBreakdown}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-white hover:bg-white/5 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Package size={14} className="text-accent" />
                          <span>Részletes anyagkimutatás &amp; Beszerzési lista</span>
                        </span>
                        {showBreakdown ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>

                      {showBreakdown && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-white/10 space-y-3 text-[11px]">
                          {activeReport.wasteSummary && (
                            <div className="bg-white/5 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-2 border border-white/5">
                              <span className="text-gray-300">
                                Nettó: <strong className="text-white">{activeReport.wasteSummary.netQuantity} {activeReport.wasteSummary.unit}</strong>
                              </span>
                              <span className="text-gray-100 font-bold">
                                Ráhagyás: +{activeReport.wasteSummary.wastePercent}%
                              </span>
                              <span className="text-gray-300">
                                Bruttó: <strong className="text-accent">{activeReport.wasteSummary.grossQuantity} {activeReport.wasteSummary.unit}</strong>
                              </span>
                            </div>
                          )}

                          <div className="space-y-1">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Anyagkimutatás</div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left border-collapse">
                                <thead>
                                  <tr className="border-b border-white/10 text-[10px] text-gray-400">
                                    <th className="py-1 pr-2">Anyag</th>
                                    <th className="py-1 px-1 text-right">Menny.</th>
                                    <th className="py-1 pl-2 text-right">Részösszeg</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {activeReport.materialItems.map((row, idx) => (
                                    <tr key={idx} className="border-b border-white/5">
                                      <td className="py-1.5 pr-2 text-gray-200">
                                        <div>{row.name}</div>
                                        {row.note && <div className="text-[10px] text-gray-400">{row.note}</div>}
                                      </td>
                                      <td className="py-1.5 px-1 text-right font-mono text-white whitespace-nowrap">
                                        {row.quantity} {row.unit}
                                      </td>
                                      <td className="py-1.5 pl-2 text-right font-mono text-accent whitespace-nowrap">
                                        {row.subtotal !== undefined ? `${row.subtotal.toLocaleString('hu-HU')} Ft` : '—'}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Beszerzési lista</div>
                            <div className="space-y-1">
                              {activeReport.procurementItems.map((item, idx) => (
                                <div key={idx} className="bg-white/5 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-semibold text-white truncate">{item.name}</div>
                                    <div className="text-[10px] text-gray-400">{item.packSizeText}</div>
                                  </div>
                                  <div className="text-right font-mono shrink-0">
                                    <div className="text-accent font-bold">{item.orderCountText}</div>
                                    {item.subtotal !== undefined && (
                                      <div className="text-[10px] text-gray-300">{item.subtotal.toLocaleString('hu-HU')} Ft</div>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Collapsible Calculation Explanation */}
                    <div className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowExplanation((prev) => !prev)}
                        aria-expanded={showExplanation}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-white hover:bg-white/5 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <Info size={14} className="text-accent" />
                          <span>Számítás menete &amp; Képletmagyarázat</span>
                        </span>
                        {showExplanation ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>

                      {showExplanation && (
                        <div className="px-3.5 pb-3.5 pt-2 border-t border-white/10 space-y-2 text-[11px] text-gray-300">
                          <div className="font-mono text-[11px] bg-black/30 border border-white/10 rounded-lg px-2.5 py-1.5 text-accent">
                            {activeReport.explanation.formula}
                          </div>
                          <ul className="list-disc pl-4 space-y-1">
                            {activeReport.explanation.steps.map((step, idx) => (
                              <li key={idx}>{step}</li>
                            ))}
                          </ul>
                          {activeReport.explanation.note && (
                            <p className="text-[10px] text-gray-100 bg-white/5 border border-white/15 rounded-lg p-2">
                              {activeReport.explanation.note}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Action Buttons */}
                <div className="pt-2 grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
                  <button
                    disabled={!isCurrentCalcReady}
                    onClick={handleCopySummary}
                    className={`w-full py-3 font-bold text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 ${
                      isCurrentCalcReady
                        ? 'bg-accent hover:bg-accent-hover text-primary active:scale-95 cursor-pointer'
                        : 'bg-white/10 text-gray-400 cursor-not-allowed opacity-60'
                    }`}
                  >
                    {copied ? <Check size={16} /> : <Copy size={16} />}
                    {copied
                      ? 'Teljes Számítás Másolva!'
                      : isCurrentCalcReady
                      ? 'Anyaglista Másolása'
                      : 'Add meg az adatokat'}
                  </button>
                  <button
                    type="button"
                    disabled={!isCurrentCalcReady}
                    onClick={handlePrint}
                    className={`px-4 py-3 font-bold text-xs rounded-xl border transition-all flex items-center justify-center gap-2 ${
                      isCurrentCalcReady
                        ? 'bg-white/10 hover:bg-white/15 text-white border-white/20 cursor-pointer'
                        : 'bg-white/5 text-gray-500 border-white/10 cursor-not-allowed opacity-60'
                    }`}
                  >
                    <Printer size={16} />
                    <span>PDF / Nyomtatás</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      </div>

      {/* III. ÜTEM: Dedicated Print / Save-as-PDF A4 Sheet */}
      {isCurrentCalcReady && activeReport && (
        <div className="hidden print:block p-8 bg-white text-black space-y-6 text-xs">
          <div className="flex items-start justify-between border-b-2 border-gray-800 pb-4">
            <div>
              <div className="text-lg font-black tracking-tight">ÉpítőTudás — Kalkulációs Kimutatás</div>
              <div className="text-sm font-bold text-gray-700 mt-0.5">{activeReport.title}</div>
              {projectName.trim() && (
                <div className="text-xs text-gray-600 mt-1">Projekt: <strong>{projectName.trim()}</strong></div>
              )}
            </div>
            <div className="text-right text-gray-600">
              <div>Dátum: {new Date().toLocaleDateString('hu-HU')}</div>
            </div>
          </div>

          <div>
            <h2 className="font-bold uppercase tracking-wider text-[11px] text-gray-700 mb-2">Bemeneti adatok</h2>
            <div className="grid grid-cols-2 gap-2 border border-gray-300 rounded-lg p-3">
              {activeReport.inputsSummary.map((inp, idx) => (
                <div key={idx}>
                  <span className="text-gray-600">{inp.label}:</span> <strong>{inp.value}</strong>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h2 className="font-bold uppercase tracking-wider text-[11px] text-gray-700 mb-2">Részletes anyagkimutatás</h2>
            <table className="w-full border-collapse border border-gray-300">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-gray-300 px-2.5 py-1.5 text-left">Anyag / Tétel</th>
                  <th className="border border-gray-300 px-2.5 py-1.5 text-right">Mennyiség</th>
                  <th className="border border-gray-300 px-2.5 py-1.5 text-right">Egységár</th>
                  <th className="border border-gray-300 px-2.5 py-1.5 text-right">Részösszeg</th>
                </tr>
              </thead>
              <tbody>
                {activeReport.materialItems.map((row, idx) => (
                  <tr key={idx}>
                    <td className="border border-gray-300 px-2.5 py-1.5">
                      {row.name} {row.note ? `(${row.note})` : ''}
                    </td>
                    <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono">
                      {row.quantity} {row.unit}
                    </td>
                    <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono">
                      {row.unitPrice !== undefined ? `${row.unitPrice.toLocaleString('hu-HU')} Ft` : '—'}
                    </td>
                    <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono font-bold">
                      {row.subtotal !== undefined ? `${row.subtotal.toLocaleString('hu-HU')} Ft` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h2 className="font-bold uppercase tracking-wider text-[11px] text-gray-700 mb-2">Beszerzési lista</h2>
            <table className="w-full border-collapse border border-gray-300">
              <thead>
                <tr className="bg-gray-100">
                  <th className="border border-gray-300 px-2.5 py-1.5 text-left">Anyag</th>
                  <th className="border border-gray-300 px-2.5 py-1.5 text-right">Szükséglet</th>
                  <th className="border border-gray-300 px-2.5 py-1.5 text-left">Kiszerelés</th>
                  <th className="border border-gray-300 px-2.5 py-1.5 text-right">Beszerzendő</th>
                  <th className="border border-gray-300 px-2.5 py-1.5 text-right">Részösszeg</th>
                </tr>
              </thead>
              <tbody>
                {activeReport.procurementItems.map((item, idx) => (
                  <tr key={idx}>
                    <td className="border border-gray-300 px-2.5 py-1.5">{item.name}</td>
                    <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono">{item.neededText}</td>
                    <td className="border border-gray-300 px-2.5 py-1.5">{item.packSizeText}</td>
                    <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono font-bold">{item.orderCountText}</td>
                    <td className="border border-gray-300 px-2.5 py-1.5 text-right font-mono">
                      {item.subtotal !== undefined ? `${item.subtotal.toLocaleString('hu-HU')} Ft` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {activeReport.costBreakdown.hasPricing === false ? (
            <div className="border border-gray-400 rounded-lg p-3 text-gray-700">
              Egységárak nem lettek megadva ehhez a kalkulációhoz — a kimutatás csak a mennyiségi és beszerzési adatokat tartalmazza.
            </div>
          ) : (
            <div className="border border-gray-800 rounded-lg p-4 space-y-1.5">
              <div className="flex justify-between"><span>Nettó anyagköltség:</span><strong>{activeReport.costBreakdown.materialNet.toLocaleString('hu-HU')} Ft</strong></div>
              {activeReport.costBreakdown.machineryNet > 0 && (
                <div className="flex justify-between">
                  <span>{activeTab === 'formwork' || activeTab === 'rebar' || activeTab === 'plaster' ? 'Szállítás & Egyéb költségek (nettó):' : 'Gépi földmunka (nettó):'}</span>
                  <strong>{activeReport.costBreakdown.machineryNet.toLocaleString('hu-HU')} Ft</strong>
                </div>
              )}
              <div className="flex justify-between"><span>Nettó munkadíj:</span><strong>{activeReport.costBreakdown.laborNet.toLocaleString('hu-HU')} Ft</strong></div>
              <div className="flex justify-between"><span>ÁFA ({activeReport.costBreakdown.vatRatePercent}%):</span><strong>{activeReport.costBreakdown.vatAmount.toLocaleString('hu-HU')} Ft</strong></div>
              <div className="flex justify-between border-t border-gray-400 pt-2 text-sm font-black">
                <span>VÁRHATÓ BRUTTÓ VÉGÖSSZEG:</span>
                <span>{activeReport.costBreakdown.totalGross.toLocaleString('hu-HU')} Ft</span>
              </div>
            </div>
          )}

          {activeReport.explanation.note && (
            <div className="border-t border-gray-300 pt-2 text-[10px] text-gray-600">
              <strong>Szakmai megjegyzés:</strong> {activeReport.explanation.note}
            </div>
          )}
        </div>
      )}

      <AuthPromptModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onNavigate={onNavigate}
        contentType="calculator"
        contentTitle={pendingCalcTitle}
        returnPage="calculations"
      />

    </div>
  );
}
