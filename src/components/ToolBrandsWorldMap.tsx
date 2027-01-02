import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.Default.css';
import {
  Building2,
  Calendar,
  ExternalLink,
  Filter,
  Globe,
  Layers,
  MapPin,
  Maximize2,
  Minimize2,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import {
  TOOL_BRANDS,
  TOOL_BRAND_CATEGORY_COLORS,
  TOOL_BRAND_CATEGORY_LABELS,
  TOOL_BRAND_REGION_LABELS,
  type ToolBrand,
  type ToolBrandCategory,
  type ToolBrandRegion,
} from '../data/toolBrandsData';
import { sanitizeExternalUrl } from '../lib/urlUtils';

export interface ToolBrandsWorldMapProps {
  title?: string;
  description?: string;
  defaultRegion?: ToolBrandRegion | 'all';
  defaultCategory?: ToolBrandCategory | 'all';
  heightPx?: number;
}

type MapTileStyle = 'osm' | 'topo' | 'voyager';

const TILE_CONFIGS: Record<
  MapTileStyle,
  { label: string; url: string; attribution: string; maxZoom: number }
> = {
  osm: {
    label: 'Utcai (OSM)',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 18,
  },
  topo: {
    label: 'Domborzati',
    url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap, SRTM | &copy; <a href="https://opentopomap.org">OpenTopoMap</a>',
    maxZoom: 17,
  },
  voyager: {
    label: 'Letisztult',
    url: 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    maxZoom: 19,
  },
};

const WORLD_CENTER: [number, number] = [30, 12];
const WORLD_ZOOM = 2;

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createBrandPinIcon(brand: ToolBrand, isSelected: boolean): L.DivIcon {
  const primaryCat = brand.categories[0] ?? 'power_tools';
  const color = TOOL_BRAND_CATEGORY_COLORS[primaryCat] || '#2563eb';
  const size = isSelected ? 34 : 26;
  const ring = isSelected ? 'box-shadow: 0 0 0 4px rgba(45, 212, 191, 0.55), 0 4px 12px rgba(0,0,0,0.45);' : 'box-shadow: 0 2px 8px rgba(0,0,0,0.4);';
  const initials = brand.name
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 2)
    .toUpperCase() || 'T';

  return L.divIcon({
    className: 'et-tool-brand-pin-wrapper',
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:2.5px solid #ffffff;color:#ffffff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${isSelected ? 11 : 9}px;letter-spacing:0.02em;${ring}transition:transform 0.15s ease;">${escapeHtml(initials)}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2 - 4],
  });
}

function buildPopupHtml(brand: ToolBrand): string {
  const safeUrl = sanitizeExternalUrl(brand.website, { allowAutoHttps: true });
  const catBadges = brand.categories
    .map((cat) => {
      const color = TOOL_BRAND_CATEGORY_COLORS[cat];
      const label = TOOL_BRAND_CATEGORY_LABELS[cat];
      return `<span style="display:inline-block;padding:2px 7px;border-radius:9999px;font-size:10px;font-weight:700;background:${color}1f;color:${color};border:1px solid ${color}40;margin:2px 4px 2px 0;">${escapeHtml(label)}</span>`;
    })
    .join('');

  return `
    <div style="min-width:230px;max-width:290px;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
        <strong style="font-size:14px;font-weight:800;color:#0b2a4a;">${escapeHtml(brand.name)}</strong>
        <span style="font-size:10px;font-weight:800;padding:2px 6px;border-radius:6px;background:#e2e8f0;color:#334155;">${escapeHtml(brand.countryCode)}</span>
      </div>
      <div style="font-size:11px;color:#475569;margin-bottom:6px;">
        📍 ${escapeHtml(brand.city)}, ${escapeHtml(brand.country)} &bull; Alapítva: <strong>${brand.founded}</strong>
      </div>
      ${
        brand.parentGroup
          ? `<div style="font-size:11px;color:#475569;margin-bottom:6px;">🏢 Csoport: <strong>${escapeHtml(brand.parentGroup)}</strong></div>`
          : ''
      }
      <div style="margin-bottom:6px;">${catBadges}</div>
      <p style="font-size:12px;line-height:1.45;color:#334155;margin:0 0 8px 0;">${escapeHtml(brand.description)}</p>
      ${
        safeUrl
          ? `<a href="${escapeHtml(safeUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;color:#0d9488;text-decoration:none;">Hivatalos weboldal &rarr;</a>`
          : ''
      }
    </div>
  `;
}

export default function ToolBrandsWorldMap({
  title = 'A világ szerszámgyártóinak interaktív térképe',
  description = 'Fedezd fel a legfontosabb kézi- és elektromos szerszámgyártó márkákat székhelyük szerint! Nagyíts rá az ipari központokra (pl. Wuppertal/Remscheid, USA, Japán) a márkák szétválasztásához.',
  defaultRegion = 'all',
  defaultCategory = 'all',
  heightPx = 540,
}: ToolBrandsWorldMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const clusterGroupRef = useRef<MarkerClusterGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRegion, setSelectedRegion] = useState<ToolBrandRegion | 'all'>(defaultRegion);
  const [selectedCategory, setSelectedCategory] = useState<ToolBrandCategory | 'all'>(defaultCategory);
  const [tileStyle, setTileStyle] = useState<MapTileStyle>('osm');
  const [selectedBrand, setSelectedBrand] = useState<ToolBrand | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const filteredBrands = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return TOOL_BRANDS.filter((b) => {
      if (selectedRegion !== 'all' && b.region !== selectedRegion) return false;
      if (selectedCategory !== 'all' && !b.categories.includes(selectedCategory)) return false;
      if (q) {
        const haystack = `${b.name} ${b.city} ${b.country} ${b.parentGroup || ''} ${b.description}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [searchQuery, selectedRegion, selectedCategory]);

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: WORLD_CENTER,
      zoom: WORLD_ZOOM,
      minZoom: 2,
      maxZoom: 18,
      worldCopyJump: true,
      scrollWheelZoom: true,
    });

    const initialCfg = TILE_CONFIGS[tileStyle];
    const tileLayer = L.tileLayer(initialCfg.url, {
      attribution: initialCfg.attribution,
      maxZoom: initialCfg.maxZoom,
    }).addTo(map);

    const clusterGroup = new MarkerClusterGroup({
      showCoverageOnHover: true,
      zoomToBoundsOnClick: true,
      spiderfyOnMaxZoom: true,
      maxClusterRadius: 48,
      iconCreateFunction: (cluster) => {
        const count = cluster.getChildCount();
        let bg = '#0d9488';
        let size = 36;
        if (count >= 15) {
          bg = '#1d4ed8';
          size = 46;
        } else if (count >= 6) {
          bg = '#0284c7';
          size = 40;
        }
        return L.divIcon({
          html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${bg};color:#ffffff;border:3px solid rgba(255,255,255,0.92);box-shadow:0 4px 12px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:${count >= 15 ? 14 : 12}px;">${count}</div>`,
          className: 'et-tool-cluster-wrapper',
          iconSize: L.point(size, size),
        });
      },
    });

    map.addLayer(clusterGroup);

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    clusterGroupRef.current = clusterGroup;
    const markersMap = markersByIdRef.current;

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      clusterGroupRef.current = null;
      markersMap.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update tile layer when tileStyle changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }
    const cfg = TILE_CONFIGS[tileStyle];
    const nextLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    tileLayerRef.current = nextLayer;
  }, [tileStyle]);

  // Update markers whenever filteredBrands or selectedBrand changes
  useEffect(() => {
    const clusterGroup = clusterGroupRef.current;
    if (!clusterGroup) return;

    clusterGroup.clearLayers();
    markersByIdRef.current.clear();

    const markers: L.Marker[] = filteredBrands.map((brand) => {
      const isSelected = selectedBrand?.id === brand.id;
      const marker = L.marker([brand.lat, brand.lng], {
        icon: createBrandPinIcon(brand, isSelected),
        title: `${brand.name} (${brand.city}, ${brand.country})`,
      });
      marker.bindPopup(buildPopupHtml(brand), { maxWidth: 310 });
      marker.on('click', () => {
        setSelectedBrand(brand);
      });
      markersByIdRef.current.set(brand.id, marker);
      return marker;
    });

    clusterGroup.addLayers(markers);
  }, [filteredBrands, selectedBrand]);

  // Invalidate map size when fullscreen changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [isFullscreen]);

  const handleResetView = () => {
    setSelectedBrand(null);
    mapRef.current?.setView(WORLD_CENTER, WORLD_ZOOM, { animate: true });
  };

  const handleFocusBrand = (brand: ToolBrand) => {
    setSelectedBrand(brand);
    const map = mapRef.current;
    if (!map) return;
    map.setView([brand.lat, brand.lng], 11, { animate: true });
    const marker = markersByIdRef.current.get(brand.id);
    if (marker) {
      window.setTimeout(() => {
        marker.openPopup();
      }, 280);
    }
  };

  const safeSelectedWebsite = selectedBrand
    ? sanitizeExternalUrl(selectedBrand.website, { allowAutoHttps: true })
    : null;

  return (
    <section
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 flex flex-col bg-[#06182c] text-[#f8fafc] p-3 sm:p-5 overflow-y-auto'
          : 'my-6 rounded-2xl border border-[#14b8a6]/30 bg-[#081e36] text-[#f8fafc] overflow-hidden shadow-xl'
      }
    >
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#0b2a4a] border-b border-[#14b8a6]/25 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-[#2dd4bf] shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold tracking-tight text-white">
              {title}
            </h3>
          </div>
          {description && (
            <p className="text-xs text-[#cbd5e1] mt-1 leading-relaxed max-w-3xl">
              {description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#14b8a6]/20 text-[#5eead4] border border-[#14b8a6]/35">
            {filteredBrands.length} / {TOOL_BRANDS.length} márka
          </span>
          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0f345b] hover:bg-[#164475] text-xs font-semibold text-slate-200 border border-white/10 transition-colors"
            title="Teljes világtérkép nézet"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Alaphelyzet</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0f345b] hover:bg-[#164475] text-xs font-semibold text-slate-200 border border-white/10 transition-colors"
            title={isFullscreen ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Filters & Controls */}
      <div className="p-3 sm:p-4 bg-[#07192e] border-b border-white/10 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          {/* Search */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Keresés márka, város, ország vagy konszern szerint..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#0c2642] border border-white/15 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#2dd4bf]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                aria-label="Keresés törlése"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Tile Layer Switcher */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 mr-1">
              <Layers className="w-3.5 h-3.5 text-[#2dd4bf]" />
              Térkép:
            </span>
            {(Object.keys(TILE_CONFIGS) as MapTileStyle[]).map((styleKey) => (
              <button
                key={styleKey}
                type="button"
                onClick={() => setTileStyle(styleKey)}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors border ${
                  tileStyle === styleKey
                    ? 'bg-[#14b8a6] text-[#042f2e] border-[#2dd4bf]'
                    : 'bg-[#0c2642] text-slate-300 border-white/10 hover:bg-[#133459]'
                }`}
              >
                {TILE_CONFIGS[styleKey].label}
              </button>
            ))}
          </div>
        </div>

        {/* Region + Category Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 mr-1">
            <Filter className="w-3.5 h-3.5 text-[#2dd4bf]" />
            Régió:
          </span>
          <button
            type="button"
            onClick={() => setSelectedRegion('all')}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
              selectedRegion === 'all'
                ? 'bg-[#2dd4bf] text-[#042f2e]'
                : 'bg-[#0c2642] text-slate-300 hover:bg-[#133459]'
            }`}
          >
            Összes
          </button>
          {(Object.keys(TOOL_BRAND_REGION_LABELS) as ToolBrandRegion[]).map((reg) => (
            <button
              key={reg}
              type="button"
              onClick={() => setSelectedRegion(reg)}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
                selectedRegion === reg
                  ? 'bg-[#2dd4bf] text-[#042f2e]'
                  : 'bg-[#0c2642] text-slate-300 hover:bg-[#133459]'
              }`}
            >
              {TOOL_BRAND_REGION_LABELS[reg]}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-semibold text-slate-400 mr-1">Kategória:</span>
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors ${
              selectedCategory === 'all'
                ? 'bg-white text-[#081e36]'
                : 'bg-[#0c2642] text-slate-300 hover:bg-[#133459]'
            }`}
          >
            Mindegyik
          </button>
          {(Object.keys(TOOL_BRAND_CATEGORY_LABELS) as ToolBrandCategory[]).map((cat) => {
            const active = selectedCategory === cat;
            const color = TOOL_BRAND_CATEGORY_COLORS[cat];
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors border"
                style={{
                  backgroundColor: active ? color : '#0c2642',
                  color: active ? '#ffffff' : '#cbd5e1',
                  borderColor: active ? color : 'rgba(255,255,255,0.1)',
                }}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: active ? '#ffffff' : color }}
                />
                {TOOL_BRAND_CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Map Container */}
      <div
        className="relative w-full"
        style={{ height: isFullscreen ? 'calc(100vh - 290px)' : `${heightPx}px`, minHeight: '380px' }}
      >
        <div ref={containerRef} className="w-full h-full z-0" />
      </div>

      {/* Selected Brand Detail Bar */}
      {selectedBrand && (
        <div className="p-4 bg-[#0b2a4a] border-t border-[#14b8a6]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-extrabold text-white">{selectedBrand.name}</span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-white/10 text-[#5eead4]">
                {selectedBrand.countryCode}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                <MapPin className="w-3.5 h-3.5 text-[#2dd4bf]" />
                {selectedBrand.city}, {selectedBrand.country}
              </span>
              <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                <Calendar className="w-3.5 h-3.5 text-[#2dd4bf]" />
                Alapítva: {selectedBrand.founded}
              </span>
              {selectedBrand.parentGroup && (
                <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                  <Building2 className="w-3.5 h-3.5 text-[#2dd4bf]" />
                  {selectedBrand.parentGroup}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">{selectedBrand.description}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {safeSelectedWebsite && (
              <a
                href={safeSelectedWebsite}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#14b8a6] hover:bg-[#0d9488] text-[#042f2e] text-xs font-extrabold transition-colors"
              >
                Weboldal <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={() => setSelectedBrand(null)}
              className="p-2 rounded-xl bg-[#0c2642] hover:bg-[#133459] text-slate-300 hover:text-white transition-colors"
              aria-label="Részletek bezárása"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Quick Brand Chips */}
      <div className="px-4 py-3 bg-[#061526] border-t border-white/10">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
          Gyors ugrás márkára ({filteredBrands.length} találat):
        </div>
        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
          {filteredBrands.map((brand) => (
            <button
              key={brand.id}
              type="button"
              onClick={() => handleFocusBrand(brand)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border ${
                selectedBrand?.id === brand.id
                  ? 'bg-[#14b8a6] text-[#042f2e] border-[#2dd4bf]'
                  : 'bg-[#0b233d] text-slate-300 border-white/10 hover:bg-[#133459] hover:text-white'
              }`}
            >
              {brand.name} <span className="opacity-65">({brand.countryCode})</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
