import { useState, useEffect, useMemo } from 'react';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import {
  Wrench,
  Hammer,
  Drill,
  Construction,
  DraftingCompass,
  BrickWall,
  Scale,
  Search,
  ChevronRight,
  Home,
  CheckCircle2,
  AlertTriangle,
  BookOpen,
  Filter,
  Layers,
  Sparkles,
  ExternalLink,
  Cpu,
  Ruler,
  HardHat,
  ArrowRight,
  RotateCcw,
  X,
  SearchX,
  Library,
  ShieldCheck,
  ShieldAlert,
  Calculator,
} from 'lucide-react';
import { getActiveTools, getToolBySlug } from '../services/toolService';
import {
  getPartnerHighlights,
  listPublicAdCampaigns,
  filterPublishedCampaignsBySlot,
  recordAdImpression,
  recordAdClick,
  type PartnerHighlight,
} from '../services/advertisementService';
import { getArticlesForTool, getPublishedArticles } from '../services/articleService';
import { filterTools } from '../services/toolFilterService';
import type { Tool, RecommendedProduct, Article, ExtendedAdCampaign } from '../lib/supabase';
import SectionSubNav from '../components/SectionSubNav';
import PaginationControls, { usePagination } from '../components/PaginationControls';
import FormattedText from '../components/FormattedText';
import { useAuth } from '../contexts/AuthContext';
import { getUserContentPreferences, rankContentByPreferences, type UserContentPreferences } from '../services/userProfileService';
import AuthPromptModal from '../components/AuthPromptModal';

function getEmbedVideoUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string' || !url.trim()) return null;
  const trimmed = url.trim();
  if (trimmed.includes('youtube.com/embed/')) return trimmed;
  if (trimmed.includes('youtube.com/watch?v=')) {
    const videoId = trimmed.split('v=')[1]?.split('&')[0];
    if (videoId) return `https://www.youtube.com/embed/${videoId}`;
  }
  if (trimmed.includes('youtu.be/')) {
    const videoId = trimmed.split('youtu.be/')[1]?.split('?')[0];
    if (videoId) return `https://www.youtube.com/embed/${videoId}`;
  }
  return trimmed;
}

function parseQueryParam(key: string): string | null {
  const searchParams = new URLSearchParams(window.location.search);
  let val = searchParams.get(key);
  if (val) return val;

  const hash = window.location.hash;
  if (hash.includes('?')) {
    const hashParams = new URLSearchParams(hash.split('?')[1]);
    val = hashParams.get(key);
    if (val) return val;
  }
  return null;
}

interface ToolPageProps {
  onNavigate: (page: string) => void;
  activeSubTab?: string;
}

const CATEGORIES_CONFIG = [
  {
    id: 'Kéziszerszámok',
    name: 'Kéziszerszámok',
    icon: Hammer,
    color: 'from-amber-50 via-amber-50/70 to-orange-100/80 border-amber-200/90 text-amber-950',
    badgeBg: 'bg-amber-100 text-amber-900 border border-amber-200',
    iconBg: 'bg-amber-500 text-white',
    arrowColor: 'text-amber-800',
    description: 'Kalapácsok, vésők, fogók, csavarhúzók, fűrészek, kőműves- és burkolószerszámok.',
    subtypes: [
      'Kalapácsok',
      'Vésők',
      'Fogók',
      'Csavarhúzók',
      'Kulcsok',
      'Mérőszalagok & Vízmértékek',
      'Kézifűrészek',
      'Vakoló & Kőműves szerszámok',
      'Burkoló szerszámok',
      'Ács szerszámok',
      'Festő szerszámok',
    ],
  },
  {
    id: 'Gépek és kisgépek',
    name: 'Gépek és kisgépek',
    icon: Drill,
    color: 'from-blue-50 via-sky-50/70 to-cyan-100/80 border-blue-200/90 text-blue-950',
    badgeBg: 'bg-blue-100 text-blue-900 border border-blue-200',
    iconBg: 'bg-blue-600 text-white',
    arrowColor: 'text-blue-800',
    description: 'Fúrógépek, fúrókalapácsok, sarokcsiszolók, betonkeverők, döngölők, lapvibrátorok.',
    subtypes: [
      'Fúrógépek',
      'Fúrókalapácsok',
      'Bontókalapácsok',
      'Sarokcsiszolók',
      'Betonkeverők',
      'Döngölők',
      'Lapvibrátorok',
      'Fűrészgépek',
      'Kompresszorok',
    ],
  },
  {
    id: 'Mérőeszközök',
    name: 'Mérőeszközök',
    icon: Ruler,
    color: 'from-emerald-50 via-teal-50/70 to-emerald-100/80 border-emerald-200/90 text-emerald-950',
    badgeBg: 'bg-emerald-100 text-emerald-900 border border-emerald-200',
    iconBg: 'bg-emerald-600 text-white',
    arrowColor: 'text-emerald-800',
    description: 'Lézeres szintezők, távolságmérők, vízmértékek, mérőszalagok, mérőállványok.',
    subtypes: ['Mérőszalagok', 'Vízmértékek', 'Lézeres szintezők', 'Távolságmérők', 'Derékszögek', 'Mérőállványok'],
  },
  {
    id: 'Állványok és segédeszközök',
    name: 'Állványok és segédeszközök',
    icon: Construction,
    color: 'from-purple-50 via-indigo-50/70 to-purple-100/80 border-purple-200/90 text-purple-950',
    badgeBg: 'bg-purple-100 text-purple-900 border border-purple-200',
    iconBg: 'bg-purple-600 text-white',
    arrowColor: 'text-purple-800',
    description: 'Homlokzati állványrendszerek, bakok, pallók, támaszok, emelőeszközök.',
    subtypes: ['Állványrendszerek', 'Bakok', 'Pallók', 'Lépcsők', 'Támaszok', 'Emelőeszközök'],
  },
  {
    id: 'Munkavédelmi eszközök',
    name: 'Munkavédelmi eszközök',
    icon: HardHat,
    color: 'from-red-50 via-rose-50/70 to-red-100/80 border-red-200/90 text-red-950',
    badgeBg: 'bg-red-100 text-red-900 border border-red-200',
    iconBg: 'bg-red-600 text-white',
    arrowColor: 'text-red-800',
    description: 'Védősisakok, munkavédelmi cipők, védőszemüvegek, hallás- és légzésvédelem.',
    subtypes: ['Védősisakok', 'Munkavédelmi cipők', 'Védőszemüvegek', 'Hallásvédelem', 'Légzésvédelem', 'Leesés elleni védelem'],
  },
  {
    id: 'Digitális eszközök és szoftverek',
    name: 'Digitális szoftverek',
    icon: DraftingCompass,
    color: 'from-cyan-50 via-blue-50/70 to-sky-100/80 border-cyan-200/90 text-cyan-950',
    badgeBg: 'bg-cyan-100 text-cyan-900 border border-cyan-200',
    iconBg: 'bg-cyan-600 text-white',
    arrowColor: 'text-cyan-800',
    description: 'CAD tervezőprogramok, BIM rendszerek, költségvetés készítők, PlanRadar, AI segédek.',
    subtypes: ['Tervezőprogramok', 'CAD szoftverek', 'BIM rendszerek', 'Költségvetés készítők', 'Munkaszervezők', 'AI tervezési segédek'],
  },
];

function ToolPartnerCampaignSpotlight({ campaigns }: { campaigns: ExtendedAdCampaign[] }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [failedImageId, setFailedImageId] = useState<string | null>(null);

  const safeIndex = campaigns.length > 0 ? currentIndex % campaigns.length : 0;
  const activeCampaign = campaigns[safeIndex];

  useEffect(() => {
    if (campaigns.length <= 1) return;
    const timer = setTimeout(() => {
      setCurrentIndex((prev) => (prev + 1) % campaigns.length);
    }, 6000);
    return () => clearTimeout(timer);
  }, [safeIndex, campaigns.length]);

  useEffect(() => {
    if (activeCampaign?.id) {
      recordAdImpression(activeCampaign.id);
    }
  }, [activeCampaign?.id]);

  if (!activeCampaign) return null;

  const campaignUrl = getValidPartnerUrl(activeCampaign.target_url);
  const rawImageUrl =
    typeof activeCampaign.banner_image_url === 'string' && activeCampaign.banner_image_url.trim()
      ? activeCampaign.banner_image_url.trim()
      : null;
  const showImage = Boolean(rawImageUrl && failedImageId !== activeCampaign.id);

  const cardBody = (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
      <div className="md:col-span-8 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/15 text-emerald-950 border border-emerald-500/35 text-xs font-black rounded-xl uppercase tracking-wider">
            <Sparkles size={13} className="text-emerald-700 shrink-0" />
            {activeCampaign.sponsor_name}
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold rounded-lg bg-emerald-950 text-emerald-300 border border-emerald-700/40">
            Szponzorált szakmai partner
          </span>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-slate-100 text-slate-600 border border-slate-200">
            Hirdetés
          </span>
        </div>

        <h3 className="text-lg sm:text-xl font-black text-gray-900 group-hover:text-primary transition-colors motion-reduce:transition-none line-clamp-2 leading-snug">
          {activeCampaign.title}
        </h3>

        {campaignUrl && (
          <div className="pt-1">
            <span className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-700 text-white font-extrabold text-xs rounded-xl group-hover:bg-emerald-800 transition-colors motion-reduce:transition-none shadow-xs">
              Partner megtekintése <ExternalLink size={14} className="opacity-90 shrink-0" />
            </span>
          </div>
        )}
      </div>

      <div className="md:col-span-4 flex justify-center md:justify-end">
        {showImage && rawImageUrl ? (
          <div className="w-full max-w-[240px] h-36 sm:h-40 rounded-2xl overflow-hidden border border-emerald-200/80 bg-white shadow-xs group-hover:scale-[1.02] transition-transform duration-200 motion-reduce:transition-none">
            <img
              key={activeCampaign.id}
              src={rawImageUrl}
              alt={`${activeCampaign.sponsor_name} - ${activeCampaign.title}`}
              onError={() => setFailedImageId(activeCampaign.id)}
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          <div className="w-full max-w-[240px] h-36 sm:h-40 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-900 p-5 flex flex-col justify-between text-white border border-emerald-800/60 shadow-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-emerald-300 font-mono uppercase tracking-wider">
                {activeCampaign.sponsor_name}
              </span>
              <Sparkles size={16} className="text-emerald-300" />
            </div>
            <div className="text-xs font-extrabold text-white/95 line-clamp-2 leading-snug">
              {activeCampaign.title}
            </div>
            <div className="text-[10px] text-emerald-200 font-bold flex items-center gap-1">
              <span>Szponzorált szakmai partner</span>
              {campaignUrl && <ExternalLink size={11} className="text-emerald-300" />}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <section aria-label="Szponzorált szakmai partner" className="space-y-4">
      {campaignUrl ? (
        <a
          href={campaignUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => recordAdClick(activeCampaign.id)}
          className="group block bg-gradient-to-br from-emerald-50/50 via-white to-slate-50/60 border border-emerald-200/90 hover:border-emerald-400 rounded-3xl p-6 sm:p-8 shadow-xs hover:shadow-md transition-all duration-200 motion-reduce:transition-none focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:ring-offset-2"
        >
          {cardBody}
        </a>
      ) : (
        <div className="group block bg-gradient-to-br from-emerald-50/50 via-white to-slate-50/60 border border-emerald-200/90 rounded-3xl p-6 sm:p-8 shadow-xs">
          {cardBody}
        </div>
      )}
    </section>
  );
}

interface FeaturedPartnerOffersProps {
  partnerAds: PartnerHighlight[];
}

function getValidPartnerUrl(url?: string | null): string | null {
  if (!url || !url.trim() || url.trim() === '#') {
    return null;
  }
  return sanitizeExternalUrl(url.trim(), { allowAutoHttps: true, allowRelative: true }) || null;
}

function FeaturedPartnerOffers({ partnerAds }: FeaturedPartnerOffersProps) {
  if (!partnerAds || partnerAds.length === 0) return null;

  const featuredAd = partnerAds[0];
  const secondaryAds = partnerAds.slice(1);
  const featuredUrl = getValidPartnerUrl(featuredAd.websiteUrl);

  const getShortDesc = (ad: PartnerHighlight) => {
    const rawDesc = ad.description;
    if (rawDesc && typeof rawDesc === 'string') {
      if (rawDesc.length <= 120) return rawDesc;
      return rawDesc.slice(0, 117).trim() + '...';
    }
    return 'Minősített építőipari szakmai partner szervezet.';
  };

  const featuredCardBody = (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
      {/* Left Content Column */}
      <div className="md:col-span-8 space-y-3.5">
        {/* Brand logo/name & Partner Badges */}
        <div className="flex items-center gap-2 flex-wrap">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-400/20 text-amber-950 border border-amber-400/40 text-xs font-black rounded-xl uppercase tracking-wider">
            <Sparkles size={13} className="text-amber-600 shrink-0" />
            {featuredAd.name}
          </span>
          {featuredAd.isVerified && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold rounded-lg bg-gray-100 text-gray-600 border border-gray-200">
              Hivatalos partner
            </span>
          )}
          {featuredAd.category && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-medium rounded-lg bg-slate-100 text-slate-600">
              {featuredAd.category}
            </span>
          )}
        </div>

        {/* Offer Title */}
        <h3 className="text-lg sm:text-xl font-black text-gray-900 group-hover:text-primary transition-colors line-clamp-2 leading-snug">
          {featuredAd.name}
        </h3>

        {/* Offer Description (Max 2 lines, <= 120 chars) */}
        <p className="text-xs sm:text-sm text-gray-600 leading-relaxed line-clamp-2">
          {getShortDesc(featuredAd)}
        </p>

        {/* CTA Action Button */}
        {featuredUrl && (
          <div className="pt-1">
            <span className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-white font-extrabold text-xs rounded-xl group-hover:bg-primary-800 transition-colors shadow-xs">
              Partner megtekintése <ExternalLink size={14} className="opacity-90 shrink-0" />
            </span>
          </div>
        )}
      </div>

      {/* Right Column: Image or Fallback */}
      <div className="md:col-span-4 flex justify-center md:justify-end">
        {featuredAd.logoUrl ? (
          <div className="w-full max-w-[240px] h-36 sm:h-40 rounded-2xl overflow-hidden border border-gray-200/80 bg-white shadow-xs group-hover:scale-[1.02] transition-transform duration-200 motion-reduce:transition-none">
            <img
              src={featuredAd.logoUrl}
              alt={featuredAd.name}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
              className="w-full h-full object-cover"
            />
          </div>
        ) : (
          /* Elegant Graphic Fallback */
          <div className="w-full max-w-[240px] h-36 sm:h-40 rounded-2xl bg-gradient-to-br from-slate-900 via-slate-800 to-primary p-5 flex flex-col justify-between text-white border border-gray-800 shadow-xs group-hover:scale-[1.02] transition-transform duration-200 motion-reduce:transition-none">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black text-accent font-mono uppercase tracking-wider">
                {featuredAd.name}
              </span>
              <Sparkles size={16} className="text-accent" />
            </div>
            <div className="text-xs font-extrabold text-white/90 line-clamp-2 leading-snug">
              {getShortDesc(featuredAd)}
            </div>
            <div className="text-[10px] text-gray-300 font-bold flex items-center gap-1">
              <span>Kiemelt szakmai partner</span>
              {featuredUrl && <ExternalLink size={11} className="text-accent" />}
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <section aria-label="Kiemelt szakmai partnereink" className="space-y-6">
      {/* Section Header */}
      <div className="flex items-center justify-between flex-wrap gap-2 pb-1 border-b border-gray-200/60">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg sm:text-xl font-black text-gray-900 tracking-tight">
              Kiemelt szakmai partnereink
            </h2>
            <span className="text-[11px] font-bold text-slate-600 bg-slate-100 border border-slate-200 px-2.5 py-0.5 rounded-full">
              Szakmai partner
            </span>
          </div>
          <p className="text-xs text-gray-500 font-medium mt-0.5">
            Válogatott eszközök, gépek és anyagok megbízható építőipari partnerektől.
          </p>
        </div>
      </div>

      {/* 1. FEATURED CARD (Highest Priority) */}
      {featuredUrl ? (
        <a
          href={featuredUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="group block bg-gradient-to-br from-amber-50/40 via-white to-slate-50/40 border border-amber-200/80 hover:border-amber-400 rounded-3xl p-6 sm:p-8 shadow-xs hover:shadow-md transition-all duration-200 motion-reduce:transition-none focus:outline-none focus:ring-2 focus:ring-amber-500 focus:ring-offset-2"
        >
          {featuredCardBody}
        </a>
      ) : (
        <div className="group block bg-gradient-to-br from-amber-50/40 via-white to-slate-50/40 border border-amber-200/80 rounded-3xl p-6 sm:p-8 shadow-xs">
          {featuredCardBody}
        </div>
      )}

      {/* 2. SECONDARY COMPACT CARDS */}
      {secondaryAds.length > 0 && (
        <div className="space-y-3 pt-2">
          <h4 className="text-xs font-extrabold text-gray-500 uppercase tracking-wider">
            További partnereink
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {secondaryAds.map((ad) => {
              const adUrl = getValidPartnerUrl(ad.websiteUrl);
              const cardInner = (
                <>
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-black text-primary uppercase tracking-wider">
                        {ad.name}
                      </span>
                      <span className="text-[9px] font-bold text-gray-500 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-md">
                        Szakmai partner
                      </span>
                    </div>

                    <h5 className="text-xs sm:text-sm font-bold text-gray-900 group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                      {getShortDesc(ad)}
                    </h5>

                    {adUrl && (
                      <div className="pt-0.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-gray-600 group-hover:text-primary transition-colors">
                          Megnézem <ArrowRight size={12} className="group-hover:translate-x-0.5 transition-transform motion-reduce:transition-none" />
                        </span>
                      </div>
                    )}
                  </div>

                  {ad.logoUrl ? (
                    <img
                      src={ad.logoUrl}
                      alt={ad.name}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="w-14 h-14 sm:w-16 sm:h-16 object-cover rounded-xl border border-gray-200/80 shrink-0 group-hover:scale-105 transition-transform duration-200 motion-reduce:transition-none"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-gray-100 border border-gray-200 flex items-center justify-center text-gray-400 shrink-0 group-hover:bg-primary/10 group-hover:text-primary transition-colors">
                      <ExternalLink size={16} />
                    </div>
                  )}
                </>
              );

              if (adUrl) {
                return (
                  <a
                    key={ad.id}
                    href={adUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group bg-white border border-gray-200/90 hover:border-primary/50 hover:bg-gray-50/60 rounded-2xl p-4 sm:p-5 transition-all duration-200 flex items-center justify-between gap-4 shadow-2xs hover:shadow-xs focus:outline-none focus:ring-2 focus:ring-amber-500 motion-reduce:transition-none"
                  >
                    {cardInner}
                  </a>
                );
              }

              return (
                <div
                  key={ad.id}
                  className="group bg-white border border-gray-200/90 rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-4 shadow-2xs"
                >
                  {cardInner}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

interface SafetyGearItem {
  name: string;
  standard?: string;
  description: string;
  toolSlug?: string;
  isMandatory: boolean;
}

interface MaterialRelation {
  name: string;
  description: string;
  calcTab?: string;
  calcName?: string;
}

interface ToolSafetyMaterialConfig {
  regulations: string[];
  safetyGear: SafetyGearItem[];
  materials: MaterialRelation[];
}

function getToolSafetyAndMaterialInfo(tool: Tool): ToolSafetyMaterialConfig {
  const name = tool.name.toLowerCase();
  const slug = tool.slug.toLowerCase();

  if (slug === 'sarokcsiszolo' || name.includes('sarokcsiszoló') || name.includes('flex')) {
    return {
      regulations: [
        'Védőburkolat nélkül a sarokcsiszolót beindítani szigorúan TILOS!',
        'A vágótárcsa megengedett kerületi sebessége (80 m/s) nem lehet kisebb a gép fordulatszámánál.',
        'Sérült, repedt, csorbult vagy nedves tárcsát a gépre felhelyezni életveszélyes.',
        'A vágás irányát úgy kell megválasztani, hogy a szikrák a testtől elfelé és éghető anyagoktól mentes térbe távozzanak.',
      ],
      safetyGear: [
        {
          name: 'Védőszemüveg / Arcmaszk',
          standard: 'MSZ EN 166',
          description: 'A 11 000 ford/perc mellett kirepülő forró szikrák, fém- és kőszilánkok ellen kötelező.',
          toolSlug: 'munkavedelmi-sisak',
          isMandatory: true,
        },
        {
          name: 'Zajvédő fültok / füldugó',
          standard: 'MSZ EN 352',
          description: 'A sarokcsiszoló zajszintje üresjáratban is meghaladja a 95 dB-t, vágáskor a 105 dB-t.',
          isMandatory: true,
        },
        {
          name: 'Rezgéscsillapított védőkesztyű',
          standard: 'MSZ EN 388',
          description: 'Mechanikai védelem sorjás fémélek ellen és a kéz-kar rezgésterhelés mérséklésére.',
          isMandatory: true,
        },
        {
          name: 'Pormaszk (FFP2/FFP3)',
          standard: 'MSZ EN 149',
          description: 'Beton, csempe és kő vágásakor a finom szilikátpor (szilikózis) belélegzése ellen.',
          isMandatory: true,
        },
      ],
      materials: [
        {
          name: 'Betonacél és zsaluzati vasalás',
          description: 'Fémvágó koronggal (1,0 - 1,6 mm vastag) sorjamentesen méretre vágható.',
          calcTab: 'concrete',
          calcName: 'Beton és Vasalás Kalkulátor',
        },
        {
          name: 'Greslap és csempe',
          description: 'Finom szemcsés, vékony gyémánt vágótárcsával kagylósodás nélkül vágható.',
          calcTab: 'tiling',
          calcName: 'Hidegburkolat Kalkulátor',
        },
        {
          name: 'Zsalukő és falazóelem',
          description: 'Szegmentált gyémánttárcsával méretre szabható falazás és zsaluzás közben.',
          calcTab: 'masonry',
          calcName: 'Falazat & Zsalukő Kalkulátor',
        },
      ],
    };
  }

  if (slug === 'acskalapacs' || name.includes('ácskalapács')) {
    return {
      regulations: [
        'Kilazult fejjel vagy repedt nyéllel dolgozni szigorúan tilos.',
        'Magasban végzett ácsmunkáknál a kalapácsot szerszámtartó hevederhez kell rögzíteni a leejtés megelőzésére.',
        'Mágneses szegtartó használatakor ügyelj arra, hogy a szegfej stabilan üljön a fészekben.',
      ],
      safetyGear: [
        {
          name: 'Munkavédelmi sisak állszíjjal',
          standard: 'MSZ EN 397',
          description: 'Leeső tárgyak és deszkák elleni védelem tetőszerkezet építésekor és magasban végzett munkáknál.',
          toolSlug: 'munkavedelmi-sisak',
          isMandatory: true,
        },
        {
          name: 'Átszúrásbiztos talpú munkavédelmi bakancs',
          standard: 'MSZ EN ISO 20345 S3',
          description: 'Kiemelt védelem a zsaluzatban és tetőn lévő kiálló szegek átszúrása ellen.',
          isMandatory: true,
        },
        {
          name: 'Védőszemüveg',
          standard: 'MSZ EN 166',
          description: 'Félreütött szeg vagy lepattanó faszilánk szembe csapódása ellen.',
          toolSlug: 'munkavedelmi-sisak',
          isMandatory: true,
        },
      ],
      materials: [
        {
          name: 'Fenyő fűrészáru & Zsaludeszka',
          description: 'Szarufák, szelemenek, lécezések és zsaluzatok összeállítása és rögzítése.',
          calcTab: 'roofing',
          calcName: 'Tetőfedés & Lécezés Kalkulátor',
        },
        {
          name: 'Bordás és sima építőipari szegek',
          description: 'Huzalszegek (70-200 mm) és torziós ácskapcsok beverése faszerkezetekbe.',
        },
      ],
    };
  }

  if (slug === 'komuves-kalapacs' || name.includes('kőműves kalapács')) {
    return {
      regulations: [
        'A kőműves kalapács vágóélével csak téglát és műkövet szabad pattintani; acél vésőt ütni vele tilos!',
        'Téglafaragáskor a szilánkok kirepülési vonalában más munkavállaló nem tartózkodhat.',
      ],
      safetyGear: [
        {
          name: 'Oldalvédős védőszemüveg',
          standard: 'MSZ EN 166',
          description: 'A téglafaragáskor nagy energiával lepattanó kerámiaszilánkok ellen kötelező.',
          toolSlug: 'munkavedelmi-sisak',
          isMandatory: true,
        },
        {
          name: 'Munkavédelmi védőkesztyű',
          standard: 'MSZ EN 388',
          description: 'Az éles téglaszélek és a habarcs lúgos kémhatásának bőrkárosító hatása ellen.',
          isMandatory: true,
        },
      ],
      materials: [
        {
          name: 'Falazóelemek és Téglák',
          description: 'Kisméretű tömör tégla, mészhomok tégla és vázkerámia elemek méretre faragása.',
          calcTab: 'masonry',
          calcName: 'Falazat & Téglamennyiség Kalkulátor',
        },
      ],
    };
  }

  // Általános / egyéb szerszámok
  return {
    regulations: [
      'A munkaterületet tartsd tisztán, szárazon és megfelelően megvilágítva.',
      'Csak kifogástalan műszaki állapotú, gyári védőberendezésekkel ellátott szerszámot használj.',
      'Ismerd meg az adott eszköz használati útmutatóját és a vonatkozó munkavédelmi előírásokat.',
    ],
    safetyGear: [
      {
        name: 'Védőszemüveg',
        standard: 'MSZ EN 166',
        description: 'Szemvédelem mechanikai sérülések, szilánkok és por ellen.',
        toolSlug: 'munkavedelmi-sisak',
        isMandatory: true,
      },
      {
        name: 'Munkavédelmi lábbeli (S3)',
        standard: 'MSZ EN ISO 20345',
        description: 'Lábujjvédő orrmerevítő és átszúrás elleni talplemez minden építési területen.',
        isMandatory: true,
      },
      {
        name: 'Munkavédelmi védőkesztyű',
        standard: 'MSZ EN 388',
        description: 'Kézvédelem vágás, dörzsölés és szilánkok ellen.',
        isMandatory: false,
      },
    ],
    materials: [
      {
        name: 'Kapcsolódó építőipari szakmai anyagok',
        description: 'Az építőipari munkákhoz szükséges alapanyagok és rétegrendek pontos ismerete elengedhetetlen a minőségi kivitelezéshez.',
        calcTab: 'interactive',
        calcName: 'Szakmai Anyagszükséglet Kalkulátorok',
      },
    ],
  };
}

export default function ToolPage({ onNavigate }: ToolPageProps) {
  const { user } = useAuth();
  const [contentPreferences, setContentPreferences] = useState<UserContentPreferences>({ specialization: '', experienceLevel: '', interests: [] });

  useEffect(() => {
    let active = true;
    void getUserContentPreferences(user).then((preferences) => {
      if (active) setContentPreferences(preferences);
    });
    return () => { active = false; };
  }, [user]);
  const [tools, setTools] = useState<Tool[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [selectedSubtype, setSelectedSubtype] = useState<string | null>(null);
  const [selectedProfession, setSelectedProfession] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTool, setSelectedTool] = useState<Tool | null>(null);
  const [viewMode, setViewMode] = useState<'catalog' | 'gepek'>(() =>
    parseQueryParam('view') === 'gepek' ? 'gepek' : 'catalog'
  );
  const [activeViewTab, setActiveViewTab] = useState<'catalog' | 'wizard' | 'brands'>('catalog');
  const isMachinesKnowledgeView = viewMode === 'gepek';
  const [partnerAds, setPartnerAds] = useState<PartnerHighlight[]>([]);
  const [toolPartnerCampaigns, setToolPartnerCampaigns] = useState<ExtendedAdCampaign[]>([]);
  const [relatedArticles, setRelatedArticles] = useState<Article[]>([]);
  const [allPublishedArticles, setAllPublishedArticles] = useState<Article[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingToolName, setPendingToolName] = useState<string | undefined>(undefined);

  // Wizard state
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardTask, setWizardTask] = useState<'beton_furas' | 'fem_vagas' | 'burkolas' | 'szintezes' | 'zsaluzas' | null>(null);
  const [wizardFrequency, setWizardFrequency] = useState<'hobby' | 'pro' | 'heavy' | null>(null);

  const handleToolSelect = (tool: Tool) => {
    if (!user) {
      setPendingToolName(tool.name);
      setAuthModalOpen(true);
      return;
    }
    setSelectedTool(tool);
  };

  useEffect(() => {
    async function loadTools() {
      try {
        setLoading(true);
        const data = await getActiveTools();
        setTools(data);
      } catch (err) {
        console.error('Hiba az eszközök betöltésekor:', err);
      } finally {
        setLoading(false);
      }
    }
    loadTools();
  }, []);

  // Dynamic SEO Injection
  useEffect(() => {
    if (selectedTool) {
      const title = selectedTool.seo_title || `${selectedTool.name} – Építőipari Eszköz Enciklopédia | ÉpítőTudás`;
      const desc = selectedTool.seo_description || selectedTool.description || `${selectedTool.name} részletes szakmai bemutatója.`;
      document.title = title;

      let metaDesc = document.querySelector('meta[name="description"]');
      if (!metaDesc) {
        metaDesc = document.createElement('meta');
        metaDesc.setAttribute('name', 'description');
        document.head.appendChild(metaDesc);
      }
      metaDesc.setAttribute('content', desc);

      if (selectedTool.keywords && selectedTool.keywords.length > 0) {
        let metaKw = document.querySelector('meta[name="keywords"]');
        if (!metaKw) {
          metaKw = document.createElement('meta');
          metaKw.setAttribute('name', 'keywords');
          document.head.appendChild(metaKw);
        }
        metaKw.setAttribute('content', selectedTool.keywords.join(', '));
      }
    } else {
      document.title = isMachinesKnowledgeView
        ? 'Építőipari Gépek & Gépismeret – Tudástár | ÉpítőTudás'
        : 'Építőipari Eszköz- és Gépismereti Enciklopédia | ÉpítőTudás';
    }
  }, [selectedTool, isMachinesKnowledgeView]);

  // Load Targeted Partner Offers, Sponsored Tool Partner Campaigns & Related Articles
  useEffect(() => {
    let isMounted = true;

    async function syncToolPartnerCampaigns() {
      try {
        const allPublic = await listPublicAdCampaigns();
        if (!isMounted) return;
        setToolPartnerCampaigns(filterPublishedCampaignsBySlot(allPublic, 'tool_partner'));
      } catch {
        if (isMounted) setToolPartnerCampaigns([]);
      }
    }

    getPartnerHighlights()
      .then((items) => {
        if (isMounted) setPartnerAds(items);
      })
      .catch(() => {
        if (isMounted) setPartnerAds([]);
      });
    void syncToolPartnerCampaigns();

    function handleCampaignsChange() {
      void syncToolPartnerCampaigns();
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('ad-campaigns-changed', handleCampaignsChange);
    }

    if (selectedTool) {
      getArticlesForTool(selectedTool.id, selectedTool.slug, selectedTool.keywords).then(setRelatedArticles);
      getPublishedArticles().then((arts) => {
        if (arts) setAllPublishedArticles(arts);
      }).catch(() => {});
    } else {
      setRelatedArticles([]);
      setAllPublishedArticles([]);
    }
    return () => {
      isMounted = false;
      if (typeof window !== 'undefined') {
        window.removeEventListener('ad-campaigns-changed', handleCampaignsChange);
      }
    };
  }, [selectedTool, selectedCategory]);

  // 1. Initial State from URL search params & hash
  useEffect(() => {
    const view = parseQueryParam('view');
    const q = parseQueryParam('search');
    const cat = parseQueryParam('category');
    const sub = parseQueryParam('type');
    const prof = parseQueryParam('profession');
    const slug = parseQueryParam('slug');

    setViewMode(view === 'gepek' ? 'gepek' : 'catalog');
    if (view === 'gepek') setActiveViewTab('catalog');
    if (q !== null) setSearchQuery(q);
    if (cat !== null) setSelectedCategory(cat);
    if (sub !== null) setSelectedSubtype(sub);
    if (prof !== null) setSelectedProfession(prof);

    if (slug) {
      getToolBySlug(slug)
        .then((tool) => {
          if (tool && (view !== 'gepek' || tool.type === 'Gépek és kisgépek')) {
            setSelectedTool(tool);
          } else {
            setSelectedTool(null);
          }
        })
        .catch(() => {});
    }
  }, []);

  // 2. Sync state to URL with debounce for search query
  useEffect(() => {
    const timer = setTimeout(() => {
      const params = new URLSearchParams(window.location.search);

      if (viewMode === 'gepek') {
        params.set('view', 'gepek');
      } else {
        params.delete('view');
      }

      if (searchQuery.trim()) {
        params.set('search', searchQuery.trim());
      } else {
        params.delete('search');
      }

      if (selectedCategory) {
        params.set('category', selectedCategory);
      } else {
        params.delete('category');
      }

      if (selectedSubtype) {
        params.set('type', selectedSubtype);
      } else {
        params.delete('type');
      }

      if (selectedProfession) {
        params.set('profession', selectedProfession);
      } else {
        params.delete('profession');
      }

      if (selectedTool?.slug) {
        params.set('slug', selectedTool.slug);
      } else {
        params.delete('slug');
      }

      const newRelativePathQuery =
        window.location.pathname + '#tool' + (params.toString() ? '?' + params.toString() : '');

      window.history.replaceState(null, '', newRelativePathQuery);
    }, 250);

    return () => clearTimeout(timer);
  }, [searchQuery, selectedCategory, selectedSubtype, selectedProfession, selectedTool, viewMode]);

  // 3. Popstate & Hashchange event listener for browser Back/Forward navigation
  useEffect(() => {
    const handlePopState = () => {
      const nextView = parseQueryParam('view') === 'gepek' ? 'gepek' : 'catalog';
      setViewMode(nextView);
      if (nextView === 'gepek') setActiveViewTab('catalog');
      setSearchQuery(parseQueryParam('search') || '');
      setSelectedCategory(parseQueryParam('category') || null);
      setSelectedSubtype(parseQueryParam('type') || null);
      setSelectedProfession(parseQueryParam('profession') || null);

      const slug = parseQueryParam('slug');
      if (slug) {
        getToolBySlug(slug)
          .then((tool) => {
            if (tool && (nextView !== 'gepek' || tool.type === 'Gépek és kisgépek')) {
              setSelectedTool(tool);
            } else {
              setSelectedTool(null);
            }
          })
          .catch(() => {});
      } else {
        setSelectedTool(null);
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  // Filter tools with accent-insensitive multi-field search
  const filteredTools = useMemo(() => {
    const sourceTools = isMachinesKnowledgeView
      ? tools.filter((t) => t.type === 'Gépek és kisgépek')
      : tools;
    const filtered = filterTools(sourceTools, {
      category: selectedCategory,
      subtype: selectedSubtype,
      profession: selectedProfession,
      search: searchQuery,
    });
    return rankContentByPreferences(filtered, contentPreferences);
  }, [tools, isMachinesKnowledgeView, selectedCategory, selectedSubtype, selectedProfession, searchQuery, contentPreferences]);

  const {
    currentPage,
    setCurrentPage,
    totalPages,
    paginatedItems: paginatedTools,
  } = usePagination(filteredTools, 24, `${viewMode}|${selectedCategory ?? ''}|${selectedSubtype ?? ''}|${selectedProfession ?? ''}|${searchQuery}`);

  const hasActiveFilters = Boolean(
    searchQuery.trim() || selectedCategory || selectedSubtype || selectedProfession
  );

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedCategory(null);
    setSelectedSubtype(null);
    setSelectedProfession(null);
  };

  const handleCategoryCardClick = (catId: string) => {
    setSelectedCategory(catId);
    setSelectedSubtype(null);
    const catalogElement = document.getElementById('eszkozkatalogus');
    if (catalogElement) {
      catalogElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const activeCategoryConfig = useMemo(() => {
    if (!selectedCategory) return null;
    return CATEGORIES_CONFIG.find((c) => c.id === selectedCategory) || null;
  }, [selectedCategory]);

  // Wizard result recommendation
  const wizardResultTool = useMemo(() => {
    if (!wizardTask) return null;
    if (wizardTask === 'beton_furas') return tools.find((t) => t.slug === 'sds-plus-furokalapacs') || tools[2];
    if (wizardTask === 'fem_vagas') return tools.find((t) => t.slug === 'sarokcsiszolo') || tools[3];
    if (wizardTask === 'burkolas') return tools.find((t) => t.slug === 'lezeres-szintezo') || tools[4];
    if (wizardTask === 'szintezes') return tools.find((t) => t.slug === 'lezeres-szintezo') || tools[4];
    if (wizardTask === 'zsaluzas') return tools.find((t) => t.slug === 'acskalapacs') || tools[0];
    return tools[0];
  }, [wizardTask, tools]);

  if (loading) {
    return (
      <div className="bg-background min-h-screen flex items-center justify-center text-gray-900">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-primary border-r-transparent mb-3" />
          <p className="text-gray-600 text-sm font-medium">Építőipari Eszköz Enciklopédia betöltése...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-background text-gray-900 min-h-screen pb-20">
      {/* Hero Header */}
      <div className="relative bg-primary text-white border-b border-primary-700 py-10 px-4 sm:px-6 lg:px-8">
        <div className="max-w-[1440px] mx-auto space-y-4">
          <div className="flex items-center gap-2 text-xs text-gray-300 flex-wrap">
            <button onClick={() => onNavigate('home')} className="flex items-center gap-1 hover:text-white transition-colors">
              <Home size={13} /> Főoldal
            </button>
            <ChevronRight size={13} />
            <button
              onClick={() => onNavigate(isMachinesKnowledgeView ? 'tudastar' : 'tool')}
              className="hover:text-white transition-colors"
            >
              {isMachinesKnowledgeView ? 'Tudástár' : 'Eszközök'}
            </button>
            <ChevronRight size={13} />
            {selectedTool ? (
              <>
                <button
                  onClick={() => setSelectedTool(null)}
                  className="hover:text-white transition-colors"
                >
                  {isMachinesKnowledgeView ? 'Gépek' : 'Gép- és szerszámkatalógus'}
                </button>
                <ChevronRight size={13} />
                <span className="text-accent font-bold">{selectedTool.name}</span>
              </>
            ) : (
              <span className="text-accent font-bold">
                {isMachinesKnowledgeView ? 'Gépek' : 'Gép- és szerszámkatalógus'}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="space-y-1">
              <h1 className="text-2xl sm:text-3xl font-black text-white">
                {isMachinesKnowledgeView
                  ? 'Építőipari Gépek & Gépismeret'
                  : 'Építőipari Eszköz- és Gépismeret'}
              </h1>
              <p className="text-gray-300 text-xs sm:text-sm max-w-3xl leading-relaxed">
                {isMachinesKnowledgeView
                  ? 'Szakmai gépismereti tudástár: működési elvek, felépítés, használati útmutatók, munkavédelem és gyakori kivitelezési hibák.'
                  : 'Szakmai leírások, működési elvek, felépítés, használati útmutatók, gyakori kivitelezési hibák és megbízható gyártók – az építőipari eszközök és gépek tudása egy helyen.'}
              </p>
            </div>

            {/* Sub-view switcher tabs (Catalog mode only) */}
            {!isMachinesKnowledgeView && (
              <div className="flex items-center gap-2 bg-primary-900/60 p-1.5 rounded-2xl border border-primary-700/50 backdrop-blur-sm">
                <button
                  onClick={() => {
                    setActiveViewTab('catalog');
                    setSelectedTool(null);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeViewTab === 'catalog' && !selectedTool
                      ? 'bg-accent text-primary-950 shadow-md'
                      : 'text-gray-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <BookOpen size={14} /> Katalógus
                </button>
                <button
                  onClick={() => {
                    setActiveViewTab('wizard');
                    setSelectedTool(null);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                    activeViewTab === 'wizard'
                      ? 'bg-accent text-primary-950 shadow-md'
                      : 'text-gray-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Sparkles size={14} /> Eszközválasztó Segéd
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Standardized Secondary Sub-navigation Bar */}
      {isMachinesKnowledgeView ? (
        <SectionSubNav
          ariaLabel="Tudástár navigáció"
          onNavigate={onNavigate}
          items={[
            {
              label: 'Gépek',
              page: 'tool?view=gepek',
              icon: <Drill size={14} className="text-accent" />,
              active: true,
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
              active: false,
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
      ) : (
        <SectionSubNav
          ariaLabel="Eszközök navigáció"
          onNavigate={onNavigate}
          items={[
            {
              label: 'Gép- és szerszámkatalógus',
              page: 'tool',
              icon: <Wrench size={14} className="text-accent" />,
              active: activeViewTab !== 'wizard',
            },
            {
              label: 'Anyagok',
              page: 'materials',
              icon: <BrickWall size={14} className="text-accent" />,
              active: false,
            },
            {
              label: 'Szoftverek',
              page: 'software',
              icon: <DraftingCompass size={14} className="text-accent" />,
              active: false,
            },
            {
              label: 'Eszközválasztó',
              page: 'valaszto',
              icon: <Scale size={14} className="text-accent" />,
              active: activeViewTab === 'wizard',
            },
            {
              label: 'Szakmai könyvek',
              page: 'books',
              icon: <Library size={14} className="text-accent" />,
              active: false,
            },
          ]}
        />
      )}

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* VIEW 1: DETAILED TOOL ENCYCLOPEDIA VIEW */}
        {selectedTool ? (
          <div className="space-y-8">
            <button
              onClick={() => setSelectedTool(null)}
              className="px-4 py-2 bg-white hover:bg-gray-100 border border-gray-200 text-gray-700 text-xs font-bold rounded-xl transition-all flex items-center gap-2 shadow-xs"
            >
              {isMachinesKnowledgeView
                ? '← Vissza a Gépek tudástárhoz'
                : '← Vissza a Gép- és szerszámkatalógushoz'}
            </button>

            <div className="bg-white border border-gray-200 rounded-3xl p-6 sm:p-10 space-y-8 shadow-sm">
              {/* Header Info */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 border-b border-gray-200 pb-8">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    {selectedTool.type && (
                      <span className="text-xs font-bold bg-primary/10 text-primary border border-primary/20 px-3 py-1 rounded-full">
                        {selectedTool.type}
                      </span>
                    )}
                    {selectedTool.subtype && (
                      <span className="text-xs font-semibold bg-gray-100 text-gray-700 border border-gray-200 px-3 py-1 rounded-full">
                        {selectedTool.subtype}
                      </span>
                    )}
                    {selectedTool.brand && (
                      <span className="text-xs font-bold bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full">
                        Gyártók: {selectedTool.brand}
                      </span>
                    )}
                  </div>
                  <h2 className="text-3xl font-black text-gray-900">{selectedTool.name}</h2>
                  <FormattedText
                    content={selectedTool.description}
                    className="max-w-3xl"
                    paragraphClassName="text-gray-600 text-sm sm:text-base leading-relaxed mb-3"
                  />
                </div>

                {selectedTool.image_url && (
                  <div className="w-full md:w-64 h-48 rounded-2xl overflow-hidden border border-gray-200 bg-gray-50 shrink-0 shadow-xs">
                    <img
                      src={selectedTool.image_url}
                      alt={selectedTool.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* Professions & Practical Uses Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-gray-50 border border-gray-200/80 rounded-2xl p-6 space-y-3">
                  <h3 className="text-sm font-extrabold text-gray-900 flex items-center gap-2">
                    <CheckCircle2 size={18} className="text-emerald-600" /> Ki használja ezt az eszközt? (Szakmák)
                  </h3>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(selectedTool.professions || ['Ács', 'Kőműves', 'Burkoló']).map((prof) => (
                      <span
                        key={prof}
                        className="px-3 py-1 bg-primary/10 border border-primary/20 text-primary-900 font-bold text-xs rounded-xl"
                      >
                        👤 {prof}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="bg-gray-50 border border-gray-200/80 rounded-2xl p-6 space-y-3">
                  <h3 className="text-sm font-extrabold text-gray-900 flex items-center gap-2">
                    <Wrench size={18} className="text-blue-600" /> Mire használják? (Felhasználási területek)
                  </h3>
                  <ul className="space-y-1.5 text-xs text-gray-700">
                    {(selectedTool.uses || ['Szerkezetépítés', 'Zsaluzás']).map((use, idx) => (
                      <li key={idx} className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 bg-blue-500 rounded-full shrink-0" />
                        <span>{use}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Parts & Anatomy Section */}
              {selectedTool.parts && selectedTool.parts.length > 0 && (
                <div className="space-y-4">
                  <h3 className="text-lg font-extrabold text-gray-900 flex items-center gap-2">
                    <Layers size={20} className="text-primary" /> Az eszköz részei és felépítése (Anatómia)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {selectedTool.parts.map((part, idx) => (
                      <div key={idx} className="bg-gray-50 border border-gray-200 rounded-2xl p-4 space-y-1">
                        <h4 className="text-xs font-bold text-primary">{part.name}</h4>
                        <p className="text-xs text-gray-600 leading-relaxed">{part.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Buying Guide Section */}
              {selectedTool.buying_guide && selectedTool.buying_guide.length > 0 && (
                <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-6 space-y-3">
                  <h3 className="text-sm font-extrabold text-amber-900 flex items-center gap-2">
                    <Sparkles size={18} className="text-amber-600" /> Mire figyelj vásárláskor? (Szakmai Tanácsok)
                  </h3>
                  <ul className="space-y-2 text-xs text-amber-950">
                    {selectedTool.buying_guide.map((item, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-amber-600 font-bold shrink-0">✔</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Common Mistakes Section */}
              {selectedTool.common_mistakes && selectedTool.common_mistakes.length > 0 && (
                <div className="bg-red-50 border border-red-200 rounded-2xl p-6 space-y-3">
                  <h3 className="text-sm font-extrabold text-red-900 flex items-center gap-2">
                    <AlertTriangle size={18} className="text-red-600" /> Gyakori kivitelezési és használati hibák
                  </h3>
                  <ul className="space-y-2 text-xs text-red-950">
                    {selectedTool.common_mistakes.map((mistake, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="text-red-500 font-bold shrink-0">•</span>
                        <span>{mistake}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Technical Specifications Sheet */}
              {selectedTool.technical_specs && Object.keys(selectedTool.technical_specs).length > 0 && (
                <div className="space-y-3">
                  <h3 className="text-lg font-extrabold text-gray-900">Műszaki Specifikációk</h3>
                  <div className="bg-gray-50 border border-gray-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <tbody>
                        {Object.entries(selectedTool.technical_specs).map(([key, val], idx) => (
                          <tr key={key} className={idx % 2 === 0 ? 'bg-white' : 'bg-gray-50'}>
                            <td className="px-5 py-3 font-bold text-gray-600 w-1/3 border-r border-gray-200">
                              {key}
                            </td>
                            <td className="px-5 py-3 text-gray-900 font-medium">{val}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Munkavédelmi előírások & Kötelező védőeszközök (TSK-P2-03) */}
              {(() => {
                const info = getToolSafetyAndMaterialInfo(selectedTool);
                return (
                  <div className="pt-8 border-t border-gray-200 space-y-6">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                          <ShieldCheck className="text-emerald-600 shrink-0" size={22} />
                          <span>Munkavédelmi Előírások &amp; Kötelező Védőeszközök</span>
                        </h3>
                        <p className="text-xs text-gray-500 mt-0.5">
                          A balesetmentes kivitelezéshez előírt egyéni védőeszközök (EVE) és technológiai szabályok
                        </p>
                      </div>
                      <button
                        onClick={() => onNavigate('safety')}
                        className="text-xs font-bold text-emerald-800 hover:text-emerald-950 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 px-3.5 py-1.5 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        <ShieldAlert size={14} />
                        <span>Munkavédelmi Szabályzat &amp; Útmutatók</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>

                    {/* Előírások lista */}
                    {info.regulations.length > 0 && (
                      <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-5 space-y-2.5">
                        <h4 className="text-xs font-extrabold text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                          <CheckCircle2 size={14} className="text-emerald-700" />
                          <span>Kiemelt Biztonsági Szabályok Használat Közben:</span>
                        </h4>
                        <ul className="space-y-1.5 text-xs text-emerald-950">
                          {info.regulations.map((reg, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <span className="text-emerald-600 font-bold shrink-0">•</span>
                              <span className="font-medium leading-relaxed">{reg}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Védőeszköz kártyák */}
                    <div className="space-y-3">
                      <h4 className="text-xs font-extrabold text-gray-800 uppercase tracking-wider">
                        Előírt Egyéni Védőfelszerelések (EVE):
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        {info.safetyGear.map((gear, idx) => (
                          <div
                            key={idx}
                            className={`rounded-2xl p-4 border flex flex-col justify-between space-y-3 transition-all ${
                              gear.toolSlug
                                ? 'bg-amber-50/40 border-amber-200/80 hover:border-accent hover:shadow-sm'
                                : 'bg-gray-50 border-gray-200'
                            }`}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-1">
                                {gear.standard && (
                                  <span className="text-[10px] font-black text-gray-500 bg-white border border-gray-200 px-2 py-0.5 rounded-md">
                                    {gear.standard}
                                  </span>
                                )}
                                {gear.isMandatory && (
                                  <span className="text-[10px] font-black text-red-700 bg-red-100 border border-red-200 px-2 py-0.5 rounded-md">
                                    Kötelező
                                  </span>
                                )}
                              </div>
                              <h5 className="text-xs font-black text-gray-900 leading-snug">
                                {gear.name}
                              </h5>
                              <p className="text-[11px] text-gray-600 leading-relaxed font-medium">
                                {gear.description}
                              </p>
                            </div>

                            {gear.toolSlug && (
                              <button
                                onClick={() => {
                                  const safetyTool = tools.find((t) => t.slug === gear.toolSlug);
                                  if (safetyTool && (!isMachinesKnowledgeView || safetyTool.type === 'Gépek és kisgépek')) {
                                    setSelectedTool(safetyTool);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  } else {
                                    onNavigate(`tool?slug=${gear.toolSlug}`);
                                  }
                                }}
                                className="w-full py-2 bg-accent hover:bg-yellow-400 text-primary-950 font-extrabold text-[11px] rounded-xl transition-all shadow-2xs flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <span>Védőeszköz adatlap</span>
                                <ArrowRight size={12} />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Kapcsolódó Megmunkált Építőanyagok */}
                    <div className="space-y-3 pt-2">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-extrabold text-gray-800 uppercase tracking-wider flex items-center gap-1.5">
                          <Layers size={14} className="text-primary" />
                          <span>Kapcsolódó Megmunkált Anyagok &amp; Anyagismeret:</span>
                        </h4>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {info.materials.map((mat, idx) => (
                          <div
                            key={idx}
                            className="bg-white border border-gray-200 hover:border-primary/40 rounded-2xl p-4 flex flex-col justify-between space-y-3 shadow-2xs hover:shadow-xs transition-all"
                          >
                            <div className="space-y-1">
                              <h5 className="text-xs font-black text-gray-900 leading-snug">
                                {mat.name}
                              </h5>
                              <p className="text-[11px] text-gray-600 leading-relaxed font-medium">
                                {mat.description}
                              </p>
                            </div>
                            {mat.calcTab && (
                              <button
                                onClick={() => onNavigate(`calculations?mode=interactive&tab=${mat.calcTab}`)}
                                className="w-full py-2 bg-primary/10 hover:bg-primary/20 text-primary-950 font-bold text-[11px] rounded-xl transition-colors flex items-center justify-center gap-1 cursor-pointer"
                              >
                                <Calculator size={12} className="text-primary" />
                                <span>{mat.calcName || 'Anyagszükséglet kalkulátor'}</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Main Tool Video Demonstration */}
              {selectedTool.video_url && getEmbedVideoUrl(selectedTool.video_url) && (
                <div className="pt-8 border-t border-gray-200 space-y-3">
                  <h3 className="text-lg font-black text-gray-900 flex items-center gap-2">
                    <Sparkles className="text-red-500 shrink-0" size={18} /> Szakmai Bemutató Videó
                  </h3>
                  <div className="aspect-video w-full max-w-4xl rounded-3xl overflow-hidden border border-gray-200 bg-black shadow-sm">
                    <iframe
                      src={getEmbedVideoUrl(selectedTool.video_url)!}
                      title={`${selectedTool.name} szakmai videó`}
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                </div>
              )}

              {/* Recommended Manufacturer Products & Dynamic Affiliate Campaigns */}
              {((selectedTool.recommended_products && selectedTool.recommended_products.length > 0) || partnerAds.length > 0 || toolPartnerCampaigns.length > 0) && (
                <div className="pt-8 border-t border-gray-200 space-y-6">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-gray-900">Konkrét Gyártói Termékek & Partneri Ajánlatok</h3>
                      <p className="text-xs text-gray-500 mt-0.5">Gyártói modellek, ÉpítőTudás szakmai teszt adatok és megbízható partneri forgalmazók</p>
                    </div>
                    <span className="text-[11px] font-bold text-primary bg-primary/10 border border-primary/20 px-3 py-1 rounded-full uppercase tracking-wider">
                      Gyártói Termékbemutató
                    </span>
                  </div>

                  <ToolPartnerCampaignSpotlight campaigns={toolPartnerCampaigns} />

                  <FeaturedPartnerOffers partnerAds={partnerAds} />

                  {selectedTool.recommended_products && selectedTool.recommended_products.length > 0 && (
                    <div className="grid grid-cols-1 gap-6">
                      {(selectedTool.recommended_products as RecommendedProduct[]).map((prod, idx) => {
                        const hasTest = Boolean(
                          prod.is_tested === true &&
                            (prod.test_date ||
                              prod.test_period ||
                              prod.test_environment ||
                              prod.test_experience ||
                              (prod.test_pros && prod.test_pros.length > 0) ||
                              (prod.test_cons && prod.test_cons.length > 0))
                        );
                        const prodVideoEmbed = getEmbedVideoUrl(prod.video_url);
                        const prodArticles = (prod.related_article_ids && prod.related_article_ids.length > 0)
                          ? allPublishedArticles.filter((art) => prod.related_article_ids!.includes(art.id))
                          : [];

                        return (
                          <div
                            key={idx}
                            className={`rounded-3xl border p-6 sm:p-8 space-y-6 transition-all duration-200 ${
                              prod.is_featured
                                ? 'bg-gradient-to-br from-amber-50/40 via-white to-orange-50/20 border-amber-300 shadow-sm ring-1 ring-amber-400/30'
                                : 'bg-white border-gray-200 shadow-xs hover:border-gray-300'
                            }`}
                          >
                            {/* Badges & Title */}
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                              <div className="space-y-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                  {prod.brand && (
                                    <span className="px-3 py-0.5 bg-gray-900 text-white text-xs font-black rounded-lg uppercase tracking-wider">
                                      {prod.brand}
                                    </span>
                                  )}

                                  {prod.is_featured && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-400/20 text-amber-900 border border-amber-400/40 text-[11px] font-extrabold rounded-lg">
                                      <Sparkles size={12} className="text-amber-600" /> Kiemelt termék
                                    </span>
                                  )}

                                  {prod.is_tested === true && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-100 text-emerald-900 border border-emerald-300 text-[11px] font-extrabold rounded-lg">
                                      <CheckCircle2 size={12} className="text-emerald-600" /> ÉpítőTudás által tesztelve
                                    </span>
                                  )}

                                  {prod.test_provided_by_manufacturer === true && (
                                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-blue-100 text-blue-900 border border-blue-200 text-[11px] font-bold rounded-lg">
                                      Gyártó által biztosított teszttermék
                                    </span>
                                  )}
                                </div>

                                <h4 className="text-xl font-black text-gray-900 tracking-tight leading-snug">
                                  {prod.name}
                                </h4>

                                {prod.description && (
                                  <FormattedText
                                    content={prod.description}
                                    className="max-w-3xl"
                                    paragraphClassName="text-xs sm:text-sm text-gray-600 leading-relaxed mb-2"
                                  />
                                )}
                              </div>

                              {prod.price != null && (
                                <div className="shrink-0 text-left sm:text-right bg-slate-50 border border-slate-200 px-4 py-2.5 rounded-2xl">
                                  <span className="block text-[10px] font-bold text-gray-400 uppercase tracking-wider">Tájékoztató ár</span>
                                  <span className="text-lg font-black text-gray-900">
                                    {typeof prod.price === 'number' ? prod.price.toLocaleString('hu-HU') : prod.price} {prod.currency || 'HUF'}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Product Details Grid */}
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
                              {prod.image_url ? (
                                <div className="md:col-span-4 h-48 sm:h-52 bg-white rounded-2xl border border-gray-200 overflow-hidden flex items-center justify-center p-3 shadow-xs">
                                  <img
                                    src={prod.image_url}
                                    alt={prod.name}
                                    className="max-h-full max-w-full object-contain"
                                  />
                                </div>
                              ) : (
                                <div className="md:col-span-4 h-40 bg-gray-50 rounded-2xl border border-dashed border-gray-300 flex flex-col items-center justify-center text-gray-400 p-4">
                                  <Wrench size={32} className="opacity-40 mb-1" />
                                  <span className="text-xs font-semibold">Kép nem áll rendelkezésre</span>
                                </div>
                              )}

                              <div className="md:col-span-8 space-y-4 flex flex-col justify-between h-full">
                                {prod.features && prod.features.length > 0 && (
                                  <div className="space-y-2">
                                    <span className="text-xs font-bold text-gray-700 uppercase tracking-wider block">Főbb jellemzők:</span>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      {prod.features.map((feat, fIdx) => (
                                        <div key={fIdx} className="flex items-start gap-2 text-xs text-gray-700 bg-gray-50/80 border border-gray-200/60 px-3 py-2 rounded-xl">
                                          <CheckCircle2 size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                                          <span className="font-medium">{feat}</span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center gap-3 pt-2">
                                  {sanitizeExternalUrl(prod.partner_url, { allowAutoHttps: true }) && (
                                    <a
                                      href={sanitizeExternalUrl(prod.partner_url, { allowAutoHttps: true })}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary text-white font-extrabold text-xs rounded-xl hover:bg-primary-800 transition-colors shadow-xs"
                                    >
                                      Megtekintés / Vásárlás <ExternalLink size={13} />
                                    </a>
                                  )}

                                  {sanitizeExternalUrl(prod.product_url, { allowAutoHttps: true }) && (
                                    <a
                                      href={sanitizeExternalUrl(prod.product_url, { allowAutoHttps: true })}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-white border border-gray-300 text-gray-700 font-bold text-xs rounded-xl hover:bg-gray-50 transition-colors"
                                    >
                                      Hivatalos gyártói oldal <ExternalLink size={13} />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* ÉPÍTŐTUDÁS TESZT BLOKK - ONLY if hasTest === true */}
                            {hasTest && (
                              <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-5 sm:p-6 space-y-4">
                                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-emerald-200/60 pb-3">
                                  <div className="flex items-center gap-2">
                                    <div className="p-1.5 bg-emerald-600 text-white rounded-lg">
                                      <CheckCircle2 size={16} />
                                    </div>
                                    <div>
                                      <h5 className="text-sm font-black text-emerald-950">ÉpítőTudás Teszt & Saját Tapasztalat</h5>
                                      <p className="text-[11px] text-emerald-800 font-medium">Szakmai független tesztelési értékelés</p>
                                    </div>
                                  </div>
                                  {prod.test_provided_by_manufacturer && (
                                    <span className="text-[10px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 px-2.5 py-1 rounded-md">
                                      Teszttermék – a terméket a gyártó az ÉpítőTudás részére tesztelés céljából biztosította.
                                    </span>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                                  {prod.test_date && (
                                    <div className="bg-white/80 border border-emerald-200/60 p-3 rounded-xl">
                                      <span className="font-bold text-emerald-900 block uppercase tracking-wider text-[10px]">Tesztelés dátuma:</span>
                                      <span className="text-gray-800 font-medium">{prod.test_date}</span>
                                    </div>
                                  )}

                                  {prod.test_period && (
                                    <div className="bg-white/80 border border-emerald-200/60 p-3 rounded-xl">
                                      <span className="font-bold text-emerald-900 block uppercase tracking-wider text-[10px]">Tesztelés időszaka:</span>
                                      <span className="text-gray-800 font-medium">{prod.test_period}</span>
                                    </div>
                                  )}

                                  {prod.test_environment && (
                                    <div className="bg-white/80 border border-emerald-200/60 p-3 rounded-xl">
                                      <span className="font-bold text-emerald-900 block uppercase tracking-wider text-[10px]">Felhasználási környezet:</span>
                                      <span className="text-gray-800 font-medium">{prod.test_environment}</span>
                                    </div>
                                  )}
                                </div>

                                {prod.test_experience && (
                                  <div className="space-y-1">
                                    <span className="text-xs font-bold text-emerald-950 uppercase tracking-wider block">Saját tapasztalat:</span>
                                    <FormattedText
                                      content={prod.test_experience}
                                      className="bg-white/70 border border-emerald-200/50 p-3.5 rounded-xl font-medium"
                                      paragraphClassName="text-xs text-gray-700 leading-relaxed mb-2"
                                    />
                                  </div>
                                )}

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                                  {prod.test_pros && prod.test_pros.length > 0 && (
                                    <div className="space-y-2">
                                      <span className="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1">
                                        <CheckCircle2 size={13} className="text-emerald-600" /> Előnyök
                                      </span>
                                      <ul className="space-y-1.5">
                                        {prod.test_pros.map((pro, pIdx) => (
                                          <li key={pIdx} className="text-xs text-emerald-950 bg-white/80 border border-emerald-200/60 px-3 py-1.5 rounded-lg flex items-start gap-2">
                                            <span className="text-emerald-600 font-bold shrink-0">+</span>
                                            <span>{pro}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}

                                  {prod.test_cons && prod.test_cons.length > 0 && (
                                    <div className="space-y-2">
                                      <span className="text-xs font-bold text-amber-900 uppercase tracking-wider flex items-center gap-1">
                                        <AlertTriangle size={13} className="text-amber-600" /> Észrevételek / Korlátok
                                      </span>
                                      <ul className="space-y-1.5">
                                        {prod.test_cons.map((con, cIdx) => (
                                          <li key={cIdx} className="text-xs text-amber-950 bg-white/80 border border-amber-200/60 px-3 py-1.5 rounded-lg flex items-start gap-2">
                                            <span className="text-amber-600 font-bold shrink-0">-</span>
                                            <span>{con}</span>
                                          </li>
                                        ))}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Product Specific Video Embed */}
                            {prodVideoEmbed && (
                              <div className="space-y-2.5 pt-2">
                                <span className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
                                  <Sparkles size={14} className="text-red-500" /> Termék bemutató &amp; teszt videó
                                </span>
                                <div className="aspect-video w-full rounded-2xl overflow-hidden border border-gray-200 bg-black shadow-xs">
                                  <iframe
                                    src={prodVideoEmbed}
                                    title={`${prod.name} - Videó`}
                                    className="w-full h-full border-0"
                                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                    allowFullScreen
                                  />
                                </div>
                              </div>
                            )}

                            {/* Product Specific Articles Section */}
                            {prodArticles.length > 0 && (
                              <div className="bg-blue-50/60 border border-blue-200/80 rounded-2xl p-5 space-y-3">
                                <div className="flex items-center justify-between flex-wrap gap-2 border-b border-blue-200/60 pb-2">
                                  <div className="flex items-center gap-2">
                                    <div className="p-1.5 bg-blue-600 text-white rounded-lg">
                                      <BookOpen size={16} />
                                    </div>
                                    <div>
                                      <h5 className="text-sm font-black text-blue-950">
                                        Kapcsolódó ÉpítőTudás Cikkek &amp; Tesztek ({prodArticles.length})
                                      </h5>
                                      <p className="text-[11px] text-blue-800 font-medium">
                                        Kifejezetten erről a {prod.brand ? `${prod.brand} ` : ''}{prod.name} termékről szóló szakmai cikkek
                                      </p>
                                    </div>
                                  </div>
                                  <span className="text-[10px] font-bold bg-blue-100 text-blue-900 border border-blue-200 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
                                    Gyártói Termék Cikk
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                                  {prodArticles.map((art) => (
                                    <div
                                      key={art.id}
                                      className="bg-white border border-blue-200/70 hover:border-blue-400 rounded-xl p-3.5 space-y-2 flex flex-col justify-between transition-all shadow-2xs hover:shadow-xs"
                                    >
                                      <div className="space-y-1">
                                        <div className="flex items-center gap-1.5 text-[10px] font-bold text-blue-700">
                                          <span>📄 {art.subcategory_name || 'Szakmai cikk'}</span>
                                          {art.read_time && <span className="text-gray-400">• {art.read_time} perc</span>}
                                        </div>
                                        <h6 className="text-xs font-bold text-gray-900 line-clamp-2 leading-snug">
                                          {art.title}
                                        </h6>
                                        {art.excerpt && (
                                          <p className="text-[11px] text-gray-600 line-clamp-2 leading-relaxed">
                                            {art.excerpt}
                                          </p>
                                        )}
                                      </div>
                                      <div className="pt-2 border-t border-gray-100 flex items-center justify-between">
                                        <span className="text-[10px] text-gray-400">
                                          {art.author || 'ÉpítőTudás'}
                                        </span>
                                        <button
                                          onClick={() => onNavigate(`article?slug=${art.slug}`)}
                                          className="text-xs font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                                        >
                                          Elolvasom <ArrowRight size={12} />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Related ÉpítőTudás Articles */}
              {relatedArticles && relatedArticles.length > 0 && (
                <div className="pt-8 border-t border-gray-200 space-y-6">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
                        <BookOpen className="text-primary shrink-0" size={18} /> Kapcsolódó ÉpítőTudás Cikkek ({relatedArticles.length})
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">Szakmai útmutatók, cikkek és kapcsolódó olvasnivalók az eszköz használatához</p>
                    </div>
                    <span className="text-[11px] font-bold text-primary bg-primary/10 border border-primary/20 px-3 py-1 rounded-full uppercase tracking-wider">
                      Szakmai Cikkek
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {relatedArticles.map((art) => (
                      <div
                        key={art.id}
                        className="bg-white border border-gray-200 hover:border-primary/50 rounded-2xl p-5 space-y-3 flex flex-col justify-between transition-all shadow-xs hover:shadow-sm"
                      >
                        <div className="space-y-2.5">
                          {art.featured_image && (
                            <div className="h-36 w-full rounded-xl overflow-hidden bg-gray-100 border border-gray-200/80 mb-3">
                              <img
                                src={art.featured_image}
                                alt={art.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="flex items-center gap-2 flex-wrap text-[11px]">
                            {art.subcategory_name && (
                              <span className="px-2.5 py-0.5 bg-primary/10 text-primary-900 font-bold rounded-md border border-primary/20">
                                {art.subcategory_name}
                              </span>
                            )}
                            {art.read_time && (
                              <span className="text-gray-500 font-medium">
                                {art.read_time} perc olvasás
                              </span>
                            )}
                          </div>

                          <h4 className="text-sm font-bold text-gray-900 leading-snug line-clamp-2">
                            {art.title}
                          </h4>

                          {art.excerpt && (
                            <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                              {art.excerpt}
                            </p>
                          )}
                        </div>

                        <div className="pt-3 border-t border-gray-100 flex items-center justify-between">
                          <span className="text-[11px] text-gray-400 font-medium">
                            {art.author || 'ÉpítőTudás Szerkesztőség'}
                          </span>
                          <button
                            onClick={() => onNavigate(`article?slug=${art.slug}`)}
                            className="text-xs font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            Cikk megnyitása <ArrowRight size={13} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : activeViewTab === 'wizard' ? (
          /* VIEW 2: INTERACTIVE TOOL SELECTOR WIZARD */
          <div className="max-w-3xl mx-auto bg-white border border-gray-200 rounded-3xl p-8 sm:p-10 space-y-8 shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-200 pb-4">
              <div className="space-y-1">
                <span className="text-xs font-bold text-primary uppercase tracking-wider">
                  Interaktív Segéd
                </span>
                <h2 className="text-2xl font-black text-gray-900">Milyen gépre / szerszámra van szükséged?</h2>
              </div>
              <button
                onClick={() => {
                  setWizardStep(1);
                  setWizardTask(null);
                  setWizardFrequency(null);
                }}
                className="p-2 text-gray-400 hover:text-gray-700 transition-colors"
                title="Újrakezdés"
              >
                <RotateCcw size={18} />
              </button>
            </div>

            {wizardStep === 1 && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-gray-700">1. Lépés: Mit szeretnél csinálni / felújítani?</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {[
                    { id: 'beton_furas', label: 'Beton vagy tégla fúrása / vésése', icon: Cpu },
                    { id: 'fem_vagas', label: 'Betonacél, fém vagy csempe vágása', icon: Wrench },
                    { id: 'szintezes', label: 'Pontos szintezés beltérben / burkolásnál', icon: Ruler },
                    { id: 'zsaluzas', label: 'Faszerkezetek építése és zsaluzás', icon: Layers },
                  ].map((item) => (
                    <button
                      key={item.id}
                      onClick={() => {
                        setWizardTask(item.id as 'beton_furas' | 'fem_vagas' | 'burkolas' | 'szintezes' | 'zsaluzas');
                        setWizardStep(2);
                      }}
                      className="p-4 bg-gray-50 border border-gray-200 hover:border-primary hover:bg-primary/5 rounded-2xl text-left font-bold text-xs text-gray-900 hover:text-primary transition-all flex items-center gap-3 shadow-xs"
                    >
                      <item.icon size={20} className="text-primary" />
                      <span>{item.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {wizardStep === 2 && (
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-gray-700">2. Lépés: Milyen gyakran fogod használni az eszközt?</h3>
                <div className="space-y-2">
                  {[
                    { id: 'hobby', label: 'Alkalmi otthoni felújítás (Hobbi)', desc: 'Évente néhányszor végzett feladatok' },
                    { id: 'pro', label: 'Rendszeres szakmai kivitelezés (Profi)', desc: 'Heti rendszerességű munkavégzés' },
                    { id: 'heavy', label: 'Napi ipari / nehéz igénybevétel (Ipari)', desc: 'Egész napos nehéz terhelés' },
                  ].map((freq) => (
                    <button
                      key={freq.id}
                      onClick={() => {
                        setWizardFrequency(freq.id as 'hobby' | 'pro' | 'heavy');
                        setWizardStep(3);
                      }}
                      className="w-full p-4 bg-gray-50 border border-gray-200 hover:border-primary hover:bg-primary/5 rounded-2xl text-left transition-all shadow-xs"
                    >
                      <h4 className="text-xs font-bold text-gray-900">{freq.label}</h4>
                      <p className="text-[11px] text-gray-500 mt-0.5">{freq.desc}</p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {wizardStep === 3 && wizardResultTool && (
              <div className="bg-amber-50/80 border border-amber-200 rounded-3xl p-6 space-y-6 text-center text-gray-900">
                <div className="p-4 bg-amber-100 border border-amber-200 rounded-2xl inline-block text-amber-800">
                  <Sparkles size={32} className="mx-auto" />
                </div>
                <div className="space-y-2">
                  <span className="text-xs font-bold text-amber-800 uppercase tracking-wider">
                    Ajánlott Eszköz ({wizardFrequency === 'heavy' ? 'Ipari kategória' : wizardFrequency === 'pro' ? 'Profi szakmai kategória' : 'Alkalmi hobbi kategória'}):
                  </span>
                  <h3 className="text-2xl font-black text-gray-900">{wizardResultTool.name}</h3>
                  <p className="text-xs text-gray-600 max-w-md mx-auto">{wizardResultTool.description}</p>
                </div>

                <div className="pt-4 border-t border-amber-200 flex justify-center gap-3">
                  <button
                    onClick={() => handleToolSelect(wizardResultTool)}
                    className="px-6 py-3 bg-primary text-white font-extrabold text-xs rounded-xl hover:bg-primary-800 transition-colors flex items-center gap-2 shadow-sm"
                  >
                    Szakmai Enciklopédia Adatlap Megnyitása <ArrowRight size={14} />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* VIEW 3: CATALOG & SEARCH VIEW */
          <div className="space-y-8">
            {/* Active Partner Banners (Catalog view only) */}
            {!isMachinesKnowledgeView && <ToolPartnerCampaignSpotlight campaigns={toolPartnerCampaigns} />}
            {!isMachinesKnowledgeView && <FeaturedPartnerOffers partnerAds={partnerAds} />}

            {/* Dedicated Search & Filter Hub Card Block */}
            <div id="eszkoz-kereso-block" className="bg-white border border-gray-200/90 rounded-3xl p-6 sm:p-8 space-y-4 shadow-sm hover:shadow-md transition-all">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-3.5">
                <div className="space-y-1">
                  <span className="text-xs font-black bg-primary/10 text-primary border border-primary/20 px-3 py-1 rounded-full uppercase tracking-wider inline-flex items-center gap-1.5">
                    <Search size={13} /> Okos Kereső &amp; Szűrők
                  </span>
                  <h3 className="text-lg font-black text-gray-900">
                    {isMachinesKnowledgeView
                      ? 'Keresés a Gépismereti Tudástárban'
                      : 'Keresés az Eszköz & Gép Enciklopédiában'}
                  </h3>
                  <p className="text-xs text-gray-500">
                    Ékezetfüggetlen gépelés, szerszámnevek, márkák, szakmák és szinonimák valós idejű szűrése.
                  </p>
                </div>

                <div className="text-xs font-bold text-gray-600 bg-gray-50 border border-gray-200 px-3.5 py-1.5 rounded-2xl shrink-0 self-start sm:self-auto">
                  {isMachinesKnowledgeView ? 'Elérhető gépek:' : 'Elérhető eszközök:'}{' '}
                  <strong className="text-primary font-black">
                    {isMachinesKnowledgeView
                      ? tools.filter((t) => t.type === 'Gépek és kisgépek').length
                      : tools.length}{' '}
                    db
                  </strong>
                </div>
              </div>

              {/* Search Input Box & Dropdown Select Filters */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="relative md:col-span-6 lg:col-span-7">
                  <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-primary pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Keress szerszámot, gépet, típust, szakmát vagy márkát…"
                    placeholder="Keress szerszámot, gépet, típust, szakmát vagy márkát…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                      }
                      if (e.key === 'Escape') {
                        setSearchQuery('');
                        (e.target as HTMLInputElement).blur();
                      }
                    }}
                    className="w-full bg-gray-50/80 border-2 border-gray-200 focus:border-primary focus:bg-white focus:ring-4 focus:ring-primary/10 rounded-2xl pl-12 pr-12 py-3.5 text-gray-900 placeholder-gray-400 focus:outline-none text-sm sm:text-base font-semibold shadow-inner transition-all"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-4 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-gray-900 hover:bg-gray-200/80 rounded-full transition-colors cursor-pointer"
                      title="Keresés törlése"
                      aria-label="Keresés törlése"
                    >
                      <X size={18} />
                    </button>
                  )}
                </div>

                {/* Category / Subtype Dropdown Menu */}
                <div className="md:col-span-6 lg:col-span-5 flex items-center gap-2">
                  {isMachinesKnowledgeView ? (
                    <select
                      value={selectedSubtype || 'all'}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedSubtype(val === 'all' ? null : val);
                      }}
                      className="w-full bg-gray-50 border-2 border-gray-200 focus:border-primary focus:bg-white text-gray-800 text-xs font-bold px-3.5 py-3.5 rounded-2xl focus:outline-none cursor-pointer transition-all"
                      aria-label="Géptípus kiválasztása"
                    >
                      <option value="all">Minden géptípus (Összes)</option>
                      {(CATEGORIES_CONFIG.find((c) => c.id === 'Gépek és kisgépek')?.subtypes || []).map((sub) => (
                        <option key={sub} value={sub}>
                          {sub}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <>
                      <select
                        value={selectedCategory || 'all'}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSelectedCategory(val === 'all' ? null : val);
                          setSelectedSubtype(null);
                        }}
                        className="w-full bg-gray-50 border-2 border-gray-200 focus:border-primary focus:bg-white text-gray-800 text-xs font-bold px-3.5 py-3.5 rounded-2xl focus:outline-none cursor-pointer transition-all"
                        aria-label="Kategória kiválasztása"
                      >
                        <option value="all">Minden kategória (Összes)</option>
                        {CATEGORIES_CONFIG.map((cat) => (
                          <option key={cat.id} value={cat.id}>
                            {cat.name}
                          </option>
                        ))}
                      </select>

                      {/* Subtype Dropdown Menu when category selected */}
                      {activeCategoryConfig && activeCategoryConfig.subtypes.length > 0 && (
                        <select
                          value={selectedSubtype || 'all'}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSelectedSubtype(val === 'all' ? null : val);
                          }}
                          className="w-full bg-gray-50 border-2 border-gray-200 focus:border-primary focus:bg-white text-gray-800 text-xs font-bold px-3.5 py-3.5 rounded-2xl focus:outline-none cursor-pointer transition-all"
                          aria-label="Típus kiválasztása"
                        >
                          <option value="all">Minden al-típus</option>
                          {activeCategoryConfig.subtypes.map((sub) => (
                            <option key={sub} value={sub}>
                              {sub}
                            </option>
                          ))}
                        </select>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Quick Search Tag Chips */}
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="font-bold text-gray-400 text-[11px] uppercase tracking-wider mr-1">Gyakori keresések:</span>
                {(isMachinesKnowledgeView
                  ? ['Fúrókalapács', 'Sarokcsiszoló', 'Betonkeverő', 'Bosch', 'Kompresszor']
                  : ['Kalapács', 'Fúrókalapács', 'Bosch', 'Kőműves', 'Lézeres szintező', 'Sarokcsiszoló']
                ).map((tag) => (
                  <button
                    key={tag}
                    onClick={() => setSearchQuery(tag)}
                    className="px-3 py-1 bg-gray-100 hover:bg-primary/10 hover:text-primary border border-gray-200 text-gray-700 rounded-xl font-medium transition-all text-xs cursor-pointer shadow-2xs"
                  >
                    🔍 {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* 6 Category Overview Cards Grid (Catalog mode, when no specific category selected) */}
            {!isMachinesKnowledgeView && !selectedCategory && !searchQuery && (
              <div className="space-y-4">
                <h2 className="text-lg font-extrabold text-gray-900">Építőipari Eszköz Főkategóriák</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {CATEGORIES_CONFIG.map((cat) => {
                    const IconComp = cat.icon;
                    const catToolsCount = tools.filter((t) => t.type === cat.id).length;
                    const isSelected = selectedCategory === cat.id;

                    return (
                      <div
                        key={cat.id}
                        onClick={() => handleCategoryCardClick(cat.id)}
                        className={`group bg-gradient-to-br ${cat.color} border rounded-3xl p-6 transition-all cursor-pointer flex flex-col justify-between space-y-4 hover:scale-[1.02] shadow-sm hover:shadow-md ${
                          isSelected ? 'ring-2 ring-accent border-accent scale-[1.02]' : ''
                        }`}
                      >
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <div className={`p-3 ${cat.iconBg} rounded-2xl shadow-sm`}>
                              <IconComp size={24} />
                            </div>
                            <span className={`text-xs font-bold ${cat.badgeBg} px-3 py-1 rounded-full`}>
                              {catToolsCount} eszköz
                            </span>
                          </div>

                          <h3 className="text-lg font-extrabold text-gray-900">{cat.name}</h3>
                          <p className="text-xs text-gray-600 leading-relaxed line-clamp-2">
                            {cat.description}
                          </p>
                        </div>

                        <div className={`pt-3 border-t border-gray-200/80 text-xs font-bold ${cat.arrowColor} flex items-center justify-between`}>
                          <span>Böngészés &amp; Típusok</span>
                          <ChevronRight size={14} className="group-hover:translate-x-1 transition-transform" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Active Filters Summary Badges */}
            {hasActiveFilters && (
              <div className="bg-amber-50/70 border border-amber-200/80 rounded-2xl p-4 space-y-2.5 animate-fadeIn">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-extrabold text-amber-950 uppercase tracking-wider flex items-center gap-1.5">
                    <Filter size={14} className="text-amber-600" /> Aktív szűrés ({filteredTools.length} találat):
                  </span>
                  <button
                    onClick={resetAllFilters}
                    className="text-xs text-amber-900 font-extrabold hover:text-amber-950 hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw size={12} /> Összes szűrő törlése
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selectedCategory && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-amber-300 text-amber-950 text-xs font-bold rounded-xl shadow-2xs">
                      <span>Kategória: <strong>{selectedCategory}</strong></span>
                      <button
                        onClick={() => setSelectedCategory(null)}
                        className="hover:text-red-600 transition-colors cursor-pointer"
                        title="Eltávolítás"
                      >
                        <X size={13} />
                      </button>
                    </span>
                  )}

                  {selectedSubtype && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-amber-300 text-amber-950 text-xs font-bold rounded-xl shadow-2xs">
                      <span>Típus: <strong>{selectedSubtype}</strong></span>
                      <button
                        onClick={() => setSelectedSubtype(null)}
                        className="hover:text-red-600 transition-colors cursor-pointer"
                        title="Eltávolítás"
                      >
                        <X size={13} />
                      </button>
                    </span>
                  )}

                  {selectedProfession && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-amber-300 text-amber-950 text-xs font-bold rounded-xl shadow-2xs">
                      <span>Szakma: <strong>{selectedProfession}</strong></span>
                      <button
                        onClick={() => setSelectedProfession(null)}
                        className="hover:text-red-600 transition-colors cursor-pointer"
                        title="Eltávolítás"
                      >
                        <X size={13} />
                      </button>
                    </span>
                  )}

                  {searchQuery.trim() && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white border border-amber-300 text-amber-950 text-xs font-bold rounded-xl shadow-2xs">
                      <span>Keresés: <strong>„{searchQuery.trim()}”</strong></span>
                      <button
                        onClick={() => setSearchQuery('')}
                        className="hover:text-red-600 transition-colors cursor-pointer"
                        title="Eltávolítás"
                      >
                        <X size={13} />
                      </button>
                    </span>
                  )}
                </div>
              </div>
            )}



            {/* Tools Grid Catalog Header */}
            <div id="eszkozkatalogus" className="space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-gray-900 flex items-center gap-2">
                  {searchQuery.trim()
                    ? `Találatok erre: „${searchQuery.trim()}”`
                    : hasActiveFilters
                    ? 'Szűrt eszközök'
                    : activeCategoryConfig
                    ? activeCategoryConfig.name
                    : 'Szakmai Eszközök & Gépek'}
                  <span className="text-xs font-bold text-gray-500 bg-gray-100 border border-gray-200 px-3 py-1 rounded-full">
                    {filteredTools.length} db
                  </span>
                </h2>
              </div>

              {filteredTools.length === 0 ? (
                <div className="bg-white border border-gray-200 rounded-3xl p-10 sm:p-14 text-center max-w-lg mx-auto space-y-5 shadow-xs">
                  <div className="w-16 h-16 bg-amber-100 border border-amber-200 rounded-2xl flex items-center justify-center mx-auto text-amber-800 shadow-sm">
                    <SearchX size={32} />
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-lg font-black text-gray-900">Nincs találat</h3>
                    <p className="text-xs text-gray-600 leading-relaxed">
                      Nem találtunk eszközt a megadott keresési és szűrési feltételekkel.
                    </p>
                    <p className="text-[11px] text-gray-400">
                      Próbálj más kulcsszót, kategóriát vagy szakmát.
                    </p>
                  </div>
                  <button
                    onClick={resetAllFilters}
                    className="px-6 py-2.5 bg-primary text-white font-extrabold text-xs rounded-xl hover:bg-primary-800 transition-all flex items-center gap-2 mx-auto cursor-pointer shadow-sm"
                  >
                    <RotateCcw size={14} /> Szűrők törlése
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {paginatedTools.map((tool) => (
                    <div
                      key={tool.id}
                      onClick={() => handleToolSelect(tool)}
                      className="group bg-white border border-gray-200/80 hover:border-primary/50 hover:shadow-lg rounded-3xl p-6 transition-all cursor-pointer flex flex-col justify-between space-y-4 shadow-sm"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between flex-wrap gap-2">
                          <span className="text-[11px] font-bold bg-primary/10 border border-primary/20 text-primary-900 px-2.5 py-0.5 rounded-full">
                            {tool.subtype || tool.type}
                          </span>
                          {tool.brand && (
                            <span className="text-[10px] font-bold text-gray-600 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded">
                              {tool.brand}
                            </span>
                          )}
                        </div>

                        <h3 className="text-lg font-bold text-gray-900 group-hover:text-primary transition-colors">
                          {tool.name}
                        </h3>
                        <p className="text-xs text-gray-600 leading-relaxed line-clamp-2">
                          {tool.description}
                        </p>
                      </div>

                      <div className="pt-3 border-t border-gray-100 flex items-center justify-between text-xs text-primary font-bold">
                        <span>Szakmai Adatlap &amp; Részei ➔</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <PaginationControls
                currentPage={currentPage}
                totalPages={totalPages}
                totalItems={filteredTools.length}
                itemLabel="eszköz"
                onPageChange={setCurrentPage}
              />
            </div>
          </div>
        )}
      </div>

      {/* Auth Prompt Modal */}
      <AuthPromptModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onNavigate={onNavigate}
        contentType="tool"
        contentTitle={pendingToolName}
        returnPage="tool"
      />

    </div>
  );
}
