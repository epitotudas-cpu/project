import { useMemo, useState, type CSSProperties } from 'react';
import {
  BrickWall,
  Calculator,
  Construction,
  ExternalLink,
  Flame,
  Home,
  Info,
  Layers,
  PaintRoller,
  Search,
  Shovel,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import { useAdminTheme } from '../components/admin/adminTheme';

interface AdminCalculatorsPageProps {
  initialSearchQuery?: string;
  onNavigate?: (page: string) => void;
}

interface CalculatorOverviewDef {
  id: string;
  name: string;
  category: string;
  icon: typeof Calculator;
  formulaNote: string;
  userPriceInputs: string[];
}

const CALCULATOR_DEFINITIONS: CalculatorOverviewDef[] = [
  {
    id: 'concrete',
    name: 'Beton',
    category: 'Szerkezet',
    icon: Truck,
    formulaNote: 'Térfogat (Lemez / Sávalap / Gerenda / Pillér) + veszteség %, cementzsák, zsaluzat és betonacél becslés',
    userPriceInputs: ['Beton egységár (Ft / m³)'],
  },
  {
    id: 'masonry',
    name: 'Falazat',
    category: 'Szerkezet',
    icon: BrickWall,
    formulaNote: 'Nettó falfelület (nyílászáró-levonással) + veszteség %, tégladarab és habarcszsák becslés',
    userPriceInputs: ['Tégla / falazóelem darabár (Ft / db)', 'Falazóhabarcs / ragasztó ár (Ft / m²)'],
  },
  {
    id: 'insulation',
    name: 'Hőszigetelés',
    category: 'Épületburok',
    icon: Layers,
    formulaNote: 'Nettó homlokzat (nyílászáró-levonással), U-érték és KNE TNM megfelelőség, tábla/dűbel/háló becslés',
    userPriceInputs: ['Hőszigetelő rendszer ár (Ft / m²)'],
  },
  {
    id: 'tiling',
    name: 'Burkolás',
    category: 'Belsőépítészet',
    icon: Layers,
    formulaNote: 'Felület + vágási veszteség %, csemperagasztó (kg / 25 kg zsák) és fugázóanyag becslés',
    userPriceInputs: ['Burkolólap ár (Ft / m²)', 'Csemperagasztó ár (Ft / kg)'],
  },
  {
    id: 'drywall',
    name: 'Gipszkarton',
    category: 'Belsőépítészet',
    icon: Layers,
    formulaNote: '1 vagy 2 rétegű válaszfal / álmennyezet gipszkarton tábla, UW/CW vagy CD/UD profil, csavar és hézagoló becslés',
    userPriceInputs: ['Gipszkarton rendszerár (Ft / m²)'],
  },
  {
    id: 'roofing',
    name: 'Tetőfedés',
    category: 'Tető',
    icon: Home,
    formulaNote: 'Dőlésszög-korrigált tetőfelület, cserép / lemez szükséglet, tetőléc fm és páraáteresztő fólia becslés',
    userPriceInputs: ['Tetőfedő anyag ár (Ft / m²)'],
  },
  {
    id: 'rafter',
    name: 'Szarufa / faanyag',
    category: 'Tető',
    icon: Home,
    formulaNote: 'Szarufa hossz + eresznyúlás, darabszám és keresztmetszet alapú (7.5×15 / 10×15 / 10×20 cm) fűrészáru m³ becslés',
    userPriceInputs: ['Fűrészáru ár (Ft / m³)'],
  },
  {
    id: 'cable',
    name: 'Kábelméretezés',
    category: 'Gépészet & Villany',
    icon: Zap,
    formulaNote: '1 vagy 3 fázisú feszültségesés és ajánlott réz/alumínium vezető-keresztmetszet (mm²)',
    userPriceInputs: ['Kábel alapár (Ft / m)', 'Keresztmetszet felár (Ft / mm²)'],
  },
  {
    id: 'paint',
    name: 'Festés / glettelés',
    category: 'Belsőépítészet',
    icon: PaintRoller,
    formulaNote: 'Festendő falfelület rétegszámmal, festék (liter / 14L, 5L, 2.5L kiszerelés) és glettanyag (25 kg zsák)',
    userPriceInputs: ['Festék egységár (Ft / liter)', 'Glettanyag zsákár (Ft / zsák)'],
  },
  {
    id: 'paving',
    name: 'Térkövezés',
    category: 'Kert & Alapozás',
    icon: Construction,
    formulaNote: 'Normál vagy átlós lerakás (+5% / +10%), raklap, szegélykő, szegélybeton, ágyazati zúzottkő és fugázó homok',
    userPriceInputs: ['Térkő ár (Ft / m²)', 'Szegélykő ár (Ft / db)', 'Ágyazati zúzottkő ár (Ft / m³)'],
  },
  {
    id: 'earthwork',
    name: 'Földmunka',
    category: 'Kert & Alapozás',
    icon: Shovel,
    formulaNote: 'Tömör és laza földtömeg (talajlazulással), billencs fuvar és zúzottkő ágyazat (tonna / m³)',
    userPriceInputs: ['Gépi földkiemelés ár (Ft / m³)', 'Kavics / zúzalék ár (Ft / tonna)'],
  },
  {
    id: 'underfloor',
    name: 'Padlófűtés',
    category: 'Gépészet & Villany',
    icon: Flame,
    formulaNote: 'Fektetési osztástávolság alapú csőhossz, osztó-gyűjtő körök száma, hőigény (kW) és esztrich beton m³',
    userPriceInputs: ['Padlófűtéscső ár (Ft / m)', 'Esztrich beton ár (Ft / m³)', 'Osztó-gyűjtő kör ár (Ft / kör)'],
  },
];

const CATEGORIES = ['Összes', ...Array.from(new Set(CALCULATOR_DEFINITIONS.map((c) => c.category)))];

export default function AdminCalculatorsPage({ initialSearchQuery = '', onNavigate }: AdminCalculatorsPageProps) {
  const { cardBg, cardBorder, textColor, mutedTextColor, inputBg, inputTextColor, cardHighlight } = useAdminTheme();
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery);
  const [selectedCategory, setSelectedCategory] = useState('Összes');

  const filteredCalculators = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return CALCULATOR_DEFINITIONS.filter((calc) => {
      if (selectedCategory !== 'Összes' && calc.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        calc.name.toLowerCase().includes(q) ||
        calc.category.toLowerCase().includes(q) ||
        calc.formulaNote.toLowerCase().includes(q) ||
        calc.userPriceInputs.some((f) => f.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, selectedCategory]);

  const inputStyle: CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Kalkulátorok (Áttekintés)"
        description="A 12 nyilvános építőipari kalkulátor szakmai áttekintése. Központi árbeállítás nincs — az árakat a felhasználók közvetlenül az aktuális számításnál adják meg."
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate('calculations')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors hover:opacity-90"
              style={{ borderColor: cardBorder, color: textColor, backgroundColor: cardBg }}
            >
              <ExternalLink size={14} />
              <span>Nyilvános kalkulátorok</span>
            </button>
          )
        }
      />

      <div
        className="rounded-2xl border p-4 flex items-start gap-3 text-xs"
        style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
      >
        <Info size={18} className="shrink-0 mt-0.5 text-amber-400" />
        <div className="space-y-1">
          <div className="font-bold">Központi árkezelés kikapcsolva</div>
          <p style={{ color: mutedTextColor }}>
            A rendszer nem tárol központi anyagárakat vagy munkadíjakat sem böngészőben, sem adatbázisban. Minden kalkulációnál a felhasználó adja meg az aktuális egységárakat és munkadíj-paramétereket, amelyek csak az adott számítás ideje alatt maradnak memóriában.
          </p>
        </div>
      </div>

      {/* Szűrő és kereső */}
      <div
        className="rounded-2xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
        style={{ backgroundColor: cardBg, borderColor: cardBorder }}
      >
        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors border"
                style={{
                  backgroundColor: active ? cardHighlight : 'transparent',
                  borderColor: active ? cardHighlight : cardBorder,
                  color: active ? '#111827' : textColor,
                }}
              >
                {cat}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: mutedTextColor }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Keresés kalkulátorra vagy ármezőre..."
            style={inputStyle}
            className="w-full border rounded-xl pl-9 pr-8 py-2 text-xs focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2"
              style={{ color: mutedTextColor }}
              aria-label="Keresés törlése"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {filteredCalculators.length === 0 ? (
        <AdminEmptyState
          icon={<Calculator size={36} />}
          title="Nincs találat a kalkulátorok között"
          description="Módosítsd a keresőszót vagy válassz másik kategóriát."
          cardBorder={cardBorder}
          cardHighlight={cardHighlight}
          textColor={textColor}
          action={
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('Összes');
              }}
              className="px-4 py-2 rounded-xl text-xs font-bold"
              style={{ backgroundColor: cardHighlight, color: '#111827' }}
            >
              Szűrők törlése
            </button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {filteredCalculators.map((calc) => {
            const Icon = calc.icon;
            return (
              <div
                key={calc.id}
                className="rounded-2xl border p-5 space-y-4 shadow-sm"
                style={{ backgroundColor: cardBg, borderColor: cardBorder }}
              >
                <div className="flex items-start justify-between gap-3 border-b pb-3" style={{ borderColor: cardBorder }}>
                  <div className="flex items-center gap-3">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: inputBg, color: cardHighlight }}
                    >
                      <Icon size={20} />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold" style={{ color: textColor }}>
                        {calc.name}
                      </h3>
                      <p className="text-[11px]" style={{ color: mutedTextColor }}>
                        {calc.category}
                      </p>
                    </div>
                  </div>
                  <span
                    className="text-[10px] font-mono px-2.5 py-1 rounded-full border shrink-0"
                    style={{ borderColor: cardBorder, color: mutedTextColor }}
                  >
                    Felhasználói árbevitel
                  </span>
                </div>

                <p className="text-xs leading-relaxed" style={{ color: mutedTextColor }}>
                  {calc.formulaNote}
                </p>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: textColor }}>
                    Felhasználó által megadható ármezők:
                  </div>
                  <ul className="space-y-1">
                    {calc.userPriceInputs.map((item) => (
                      <li key={item} className="text-xs flex items-center gap-2" style={{ color: mutedTextColor }}>
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: cardHighlight }} />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
