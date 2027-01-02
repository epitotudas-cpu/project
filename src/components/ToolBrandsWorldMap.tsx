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
  Trash2,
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

export type MapTileStyle = 'osm' | 'topo' | 'voyager';
export type CustomMapMarkerType = 'location' | 'event';

export interface CustomMapMarker {
  id: string;
  markerType?: CustomMapMarkerType;
  name: string;
  locationName?: string;
  lat: number;
  lng: number;
  shortDescription?: string;
  description?: string;
  imageUrl?: string;
  website?: string;
  registrationUrl?: string;
  eventDate?: string;
  startTime?: string;
  endTime?: string;
  category?: ToolBrandCategory;
  categories?: ToolBrandCategory[];
  region?: ToolBrandRegion;
  countryCode?: string;
  city?: string;
  country?: string;
  founded?: number;
  parentGroup?: string;
}

export function formatHungarianEventDate(isoDate?: string): string {
  if (!isoDate || typeof isoDate !== 'string') return '';
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return isoDate.trim();
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const dt = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return isoDate.trim();
  return new Intl.DateTimeFormat('hu-HU', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Europe/Budapest',
  }).format(dt);
}

function formatEventTimeRange(startTime?: string, endTime?: string): string {
  const s = (startTime || '').trim();
  const e = (endTime || '').trim();
  if (s && e) return `${s} – ${e}`;
  if (s) return s;
  if (e) return e;
  return '';
}

export function toolBrandsToCustomMarkers(brands: readonly ToolBrand[] = TOOL_BRANDS): CustomMapMarker[] {
  return brands.map((b) => ({
    id: b.id,
    name: b.name,
    lat: b.lat,
    lng: b.lng,
    description: b.description,
    website: b.website,
    category: b.categories[0],
    categories: [...b.categories],
    region: b.region,
    countryCode: b.countryCode,
    city: b.city,
    country: b.country,
    founded: b.founded,
    ...(b.parentGroup ? { parentGroup: b.parentGroup } : {}),
  }));
}

export interface ToolBrandsWorldMapProps {
  title?: string;
  description?: string;
  mapMode?: 'custom' | 'tool_brands';
  markers?: CustomMapMarker[];
  defaultTileStyle?: MapTileStyle;
  defaultZoom?: number;
  defaultRegion?: ToolBrandRegion | 'all';
  defaultCategory?: ToolBrandCategory | 'all';
  heightPx?: number;
  editable?: boolean;
  onChangeMarkers?: (markers: CustomMapMarker[]) => void;
  selectedMarkerId?: string | null;
  onSelectMarker?: (markerId: string | null) => void;
}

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
const DEFAULT_WORLD_ZOOM = 2;

function clampZoom(zoom: number | undefined): number {
  if (typeof zoom !== 'number' || !Number.isFinite(zoom)) return DEFAULT_WORLD_ZOOM;
  return Math.max(2, Math.min(18, Math.round(zoom)));
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getMarkerCategories(marker: CustomMapMarker): ToolBrandCategory[] {
  if (Array.isArray(marker.categories) && marker.categories.length > 0) {
    return marker.categories;
  }
  if (marker.category) {
    return [marker.category];
  }
  return [];
}

function createMarkerPinIcon(marker: CustomMapMarker, isSelected: boolean): L.DivIcon {
  const isEvent = marker.markerType === 'event';
  const primaryCat = getMarkerCategories(marker)[0];
  const color =
    (primaryCat && TOOL_BRAND_CATEGORY_COLORS[primaryCat]) ||
    (isEvent ? '#7c3aed' : '#0d9488');
  const size = isSelected ? 34 : 26;
  const initials = isEvent
    ? '📅'
    : (marker.name || '?')
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((p) => p[0] || '')
        .join('')
        .toUpperCase();

  return L.divIcon({
    className: 'et-tool-marker-wrapper',
    html: `<div style="width:${size}px;height:${size}px;border-radius:${isEvent ? '8px' : '9999px'};background:${color};border:${isSelected ? '3px solid #ffffff' : '2px solid rgba(255,255,255,0.9)'};box-shadow:0 3px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;color:#ffffff;font-weight:800;font-size:${isEvent ? (isSelected ? 14 : 12) : (isSelected ? 11 : 9)}px;letter-spacing:-0.02em;transition:transform 0.15s ease;">${escapeHtml(initials || '•')}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -(size / 2) - 4],
  });
}

function buildPopupHtml(marker: CustomMapMarker): string {
  const isEvent = marker.markerType === 'event';
  const safeWebsite = marker.website
    ? sanitizeExternalUrl(marker.website, { allowAutoHttps: true })
    : null;
  const safeRegistration =
    isEvent && marker.registrationUrl
      ? sanitizeExternalUrl(marker.registrationUrl, { allowAutoHttps: true })
      : null;
  const safeImage = marker.imageUrl
    ? sanitizeExternalUrl(marker.imageUrl, { allowAutoHttps: true, allowRelative: true })
    : null;
  const cats = getMarkerCategories(marker);
  const catBadges = cats
    .map((c) => {
      const col = TOOL_BRAND_CATEGORY_COLORS[c] || '#0d9488';
      const label = TOOL_BRAND_CATEGORY_LABELS[c] || c;
      return `<span style="display:inline-block;padding:2px 6px;border-radius:9999px;background:${col}1f;color:${col};font-size:10px;font-weight:700;margin:0 3px 3px 0;">${escapeHtml(label)}</span>`;
    })
    .join('');

  const legacyLocation = [marker.city, marker.country].filter(Boolean).join(', ');
  const locationText = marker.locationName?.trim() || legacyLocation;
  const huDate = isEvent ? formatHungarianEventDate(marker.eventDate) : '';
  const timeRange = isEvent ? formatEventTimeRange(marker.startTime, marker.endTime) : '';
  const metaBits: string[] = [];
  if (locationText) metaBits.push(`<div>📍 ${escapeHtml(locationText)}</div>`);
  if (huDate || timeRange) {
    const dtParts = [huDate, timeRange].filter(Boolean).join(' · ');
    metaBits.push(`<div style="color:#6d28d9;font-weight:700;">🗓 ${escapeHtml(dtParts)}</div>`);
  }
  if (marker.founded) metaBits.push(`<div>Alapítva: ${escapeHtml(String(marker.founded))}</div>`);
  if (marker.parentGroup) metaBits.push(`<div>🏢 ${escapeHtml(marker.parentGroup)}</div>`);

  const linkButtons: string[] = [];
  if (safeRegistration) {
    linkButtons.push(
      `<a href="${escapeHtml(safeRegistration)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px;padding:4px 8px;border-radius:6px;background:#7c3aed;color:#ffffff;font-size:11px;font-weight:700;text-decoration:none;">Regisztráció &rarr;</a>`,
    );
  }
  if (safeWebsite) {
    linkButtons.push(
      `<a href="${escapeHtml(safeWebsite)}" target="_blank" rel="noopener noreferrer" style="display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:700;color:#0d9488;text-decoration:none;">Weboldal megnyitása &rarr;</a>`,
    );
  }

  return `
    <div style="min-width:220px;max-width:290px;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;">
      ${
        safeImage
          ? `<img src="${escapeHtml(safeImage)}" alt="${escapeHtml(marker.name)}" style="width:100%;max-height:135px;object-fit:cover;border-radius:8px;margin-bottom:8px;display:block;" />`
          : ''
      }
      ${
        isEvent
          ? `<div style="display:inline-block;padding:2px 7px;border-radius:9999px;background:#ede9fe;color:#6d28d9;font-size:10px;font-weight:800;margin-bottom:4px;">ESEMÉNY</div>`
          : ''
      }
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px;">
        <strong style="font-size:14px;color:#081e36;">${escapeHtml(marker.name)}</strong>
        ${
          marker.countryCode
            ? `<span style="font-size:10px;font-weight:700;padding:1px 5px;border-radius:4px;background:#e2e8f0;color:#334155;">${escapeHtml(marker.countryCode)}</span>`
            : ''
        }
      </div>
      ${metaBits.length > 0 ? `<div style="font-size:11px;color:#475569;margin-bottom:6px;line-height:1.45;">${metaBits.join('')}</div>` : ''}
      ${catBadges ? `<div style="margin-bottom:6px;">${catBadges}</div>` : ''}
      ${
        marker.shortDescription?.trim()
          ? `<p style="font-size:12px;font-weight:600;line-height:1.4;color:#1e293b;margin:0 0 6px 0;">${escapeHtml(marker.shortDescription.trim())}</p>`
          : ''
      }
      ${
        marker.description?.trim()
          ? `<p style="font-size:12px;line-height:1.45;color:#334155;margin:0 0 8px 0;">${escapeHtml(marker.description.trim())}</p>`
          : ''
      }
      ${
        linkButtons.length > 0
          ? `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">${linkButtons.join('')}</div>`
          : ''
      }
    </div>
  `;
}

export default function ToolBrandsWorldMap({
  title,
  description,
  mapMode,
  markers,
  defaultTileStyle = 'osm',
  defaultZoom = DEFAULT_WORLD_ZOOM,
  defaultRegion = 'all',
  defaultCategory = 'all',
  heightPx = 540,
  editable = false,
  onChangeMarkers,
  selectedMarkerId,
  onSelectMarker,
}: ToolBrandsWorldMapProps) {
  const effectiveMode: 'custom' | 'tool_brands' =
    mapMode ?? (Array.isArray(markers) ? 'custom' : 'tool_brands');

  const resolvedTitle =
    title?.trim() ||
    (effectiveMode === 'tool_brands'
      ? 'A világ szerszámgyártóinak interaktív térképe'
      : 'Interaktív térkép');

  const resolvedDescription =
    description !== undefined
      ? description
      : effectiveMode === 'tool_brands'
        ? 'Fedezd fel a legfontosabb kézi- és elektromos szerszámgyártó márkákat székhelyük szerint! Nagyíts rá az ipari központokra (pl. Wuppertal/Remscheid, USA, Japán) a márkák szétválasztásához.'
        : '';

  const allMarkers: CustomMapMarker[] = useMemo(() => {
    if (effectiveMode === 'tool_brands') {
      return toolBrandsToCustomMarkers(TOOL_BRANDS);
    }
    return Array.isArray(markers) ? markers : [];
  }, [effectiveMode, markers]);

  const hasRegions = useMemo(() => allMarkers.some((m) => Boolean(m.region)), [allMarkers]);
  const hasCategories = useMemo(
    () => allMarkers.some((m) => getMarkerCategories(m).length > 0),
    [allMarkers],
  );
  const showSearchAndFilters = effectiveMode === 'tool_brands' || hasRegions || hasCategories;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const clusterGroupRef = useRef<MarkerClusterGroup | null>(null);
  const markersByIdRef = useRef<Map<string, L.Marker>>(new Map());

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRegion, setSelectedRegion] = useState<ToolBrandRegion | 'all'>(defaultRegion);
  const [selectedCategory, setSelectedCategory] = useState<ToolBrandCategory | 'all'>(defaultCategory);
  const [tileStyle, setTileStyle] = useState<MapTileStyle>(defaultTileStyle);
  const [internalSelectedId, setInternalSelectedId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const effectiveSelectedId = selectedMarkerId !== undefined ? selectedMarkerId : internalSelectedId;
  const setSelectedId = (nextId: string | null) => {
    if (onSelectMarker) {
      onSelectMarker(nextId);
    }
    setInternalSelectedId(nextId);
  };

  const editableRef = useRef(editable);
  editableRef.current = editable;
  const allMarkersRef = useRef(allMarkers);
  allMarkersRef.current = allMarkers;
  const onChangeMarkersRef = useRef(onChangeMarkers);
  onChangeMarkersRef.current = onChangeMarkers;
  const onSelectMarkerRef = useRef(onSelectMarker);
  onSelectMarkerRef.current = onSelectMarker;

  useEffect(() => {
    setTileStyle(defaultTileStyle);
  }, [defaultTileStyle]);

  useEffect(() => {
    setSelectedRegion(defaultRegion);
  }, [defaultRegion]);

  useEffect(() => {
    setSelectedCategory(defaultCategory);
  }, [defaultCategory]);

  const initialZoom = clampZoom(defaultZoom);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setZoom(initialZoom, { animate: true });
  }, [initialZoom]);

  const lastDraggedIdRef = useRef<string | null>(null);
  const prevSelectedPropRef = useRef<string | null | undefined>(selectedMarkerId);
  useEffect(() => {
    if (!editable || !selectedMarkerId) {
      prevSelectedPropRef.current = selectedMarkerId;
      return;
    }
    if (prevSelectedPropRef.current === selectedMarkerId) return;
    prevSelectedPropRef.current = selectedMarkerId;
    if (lastDraggedIdRef.current === selectedMarkerId) {
      lastDraggedIdRef.current = null;
      return;
    }
    const target = allMarkersRef.current.find((m) => m.id === selectedMarkerId);
    const map = mapRef.current;
    if (target && map) {
      map.setView([target.lat, target.lng], Math.max(map.getZoom(), 9), { animate: true });
    }
  }, [editable, selectedMarkerId]);

  const filteredMarkers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allMarkers.filter((m) => {
      if (hasRegions && selectedRegion !== 'all' && m.region !== selectedRegion) return false;
      if (hasCategories && selectedCategory !== 'all' && !getMarkerCategories(m).includes(selectedCategory)) {
        return false;
      }
      if (q && showSearchAndFilters) {
        const haystack = `${m.name} ${m.locationName || ''} ${m.city || ''} ${m.country || ''} ${m.parentGroup || ''} ${m.shortDescription || ''} ${m.description || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allMarkers, hasRegions, hasCategories, showSearchAndFilters, searchQuery, selectedRegion, selectedCategory]);

  const selectedMarker = useMemo(
    () => allMarkers.find((m) => m.id === effectiveSelectedId) ?? null,
    [allMarkers, effectiveSelectedId],
  );

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: WORLD_CENTER,
      zoom: initialZoom,
      minZoom: 2,
      maxZoom: 18,
      worldCopyJump: true,
      scrollWheelZoom: true,
    });

    const initialCfg = TILE_CONFIGS[tileStyle] || TILE_CONFIGS.osm;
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

    const handleMapClick = (e: L.LeafletMouseEvent) => {
      if (!editableRef.current || !onChangeMarkersRef.current) return;
      const lat = Math.round(e.latlng.lat * 1_000_000) / 1_000_000;
      const lng = Math.round(e.latlng.lng * 1_000_000) / 1_000_000;
      const current = allMarkersRef.current;
      const nextMarker: CustomMapMarker = {
        id: `pin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        markerType: 'location',
        name: `Jelölő #${current.length + 1}`,
        lat,
        lng,
        description: '',
      };
      onChangeMarkersRef.current([...current, nextMarker]);
      setInternalSelectedId(nextMarker.id);
      onSelectMarkerRef.current?.(nextMarker.id);
    };
    map.on('click', handleMapClick);

    mapRef.current = map;
    tileLayerRef.current = tileLayer;
    clusterGroupRef.current = clusterGroup;
    const markersMap = markersByIdRef.current;

    return () => {
      map.off('click', handleMapClick);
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
    const cfg = TILE_CONFIGS[tileStyle] || TILE_CONFIGS.osm;
    const nextLayer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: cfg.maxZoom,
    }).addTo(map);
    tileLayerRef.current = nextLayer;
  }, [tileStyle]);

  // Update markers whenever filteredMarkers, selectedMarker, or editable changes
  useEffect(() => {
    const clusterGroup = clusterGroupRef.current;
    if (!clusterGroup) return;

    clusterGroup.clearLayers();
    markersByIdRef.current.clear();

    const leafletMarkers: L.Marker[] = filteredMarkers.map((item) => {
      const isSelected = effectiveSelectedId === item.id;
      const leafletMarker = L.marker([item.lat, item.lng], {
        icon: createMarkerPinIcon(item, isSelected),
        title: item.city && item.country ? `${item.name} (${item.city}, ${item.country})` : item.name,
        draggable: Boolean(editable && onChangeMarkers),
      });
      leafletMarker.bindPopup(buildPopupHtml(item), { maxWidth: 310 });
      leafletMarker.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        setInternalSelectedId(item.id);
        onSelectMarkerRef.current?.(item.id);
      });
      if (editable && onChangeMarkers) {
        leafletMarker.on('dragend', () => {
          const pos = leafletMarker.getLatLng();
          const lat = Math.round(pos.lat * 1_000_000) / 1_000_000;
          const lng = Math.round(pos.lng * 1_000_000) / 1_000_000;
          lastDraggedIdRef.current = item.id;
          const updated = allMarkersRef.current.map((m) =>
            m.id === item.id ? { ...m, lat, lng } : m,
          );
          onChangeMarkersRef.current?.(updated);
          setInternalSelectedId(item.id);
          onSelectMarkerRef.current?.(item.id);
        });
      }
      markersByIdRef.current.set(item.id, leafletMarker);
      return leafletMarker;
    });

    if (leafletMarkers.length > 0) {
      clusterGroup.addLayers(leafletMarkers);
    }
  }, [filteredMarkers, effectiveSelectedId, editable, onChangeMarkers]);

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
    setSelectedId(null);
    mapRef.current?.setView(WORLD_CENTER, initialZoom, { animate: true });
  };

  const handleFocusMarker = (item: CustomMapMarker) => {
    setSelectedId(item.id);
    const map = mapRef.current;
    if (!map) return;
    map.setView([item.lat, item.lng], Math.max(map.getZoom(), 11), { animate: true });
    const marker = markersByIdRef.current.get(item.id);
    if (marker) {
      window.setTimeout(() => {
        marker.openPopup();
      }, 280);
    }
  };

  const safeSelectedWebsite = selectedMarker?.website
    ? sanitizeExternalUrl(selectedMarker.website, { allowAutoHttps: true })
    : null;
  const safeSelectedRegistration =
    selectedMarker?.markerType === 'event' && selectedMarker.registrationUrl
      ? sanitizeExternalUrl(selectedMarker.registrationUrl, { allowAutoHttps: true })
      : null;
  const safeSelectedImage = selectedMarker?.imageUrl
    ? sanitizeExternalUrl(selectedMarker.imageUrl, { allowAutoHttps: true, allowRelative: true })
    : null;
  const selectedLocationLabel =
    selectedMarker?.locationName?.trim() ||
    [selectedMarker?.city, selectedMarker?.country].filter(Boolean).join(', ');
  const selectedEventDateLabel =
    selectedMarker?.markerType === 'event'
      ? formatHungarianEventDate(selectedMarker.eventDate)
      : '';
  const selectedEventTimeLabel =
    selectedMarker?.markerType === 'event'
      ? formatEventTimeRange(selectedMarker.startTime, selectedMarker.endTime)
      : '';

  return (
    <section
      className={
        isFullscreen
          ? 'fixed inset-0 z-[1200] flex flex-col bg-[#06182c] text-[#f8fafc] p-3 sm:p-5 overflow-y-auto'
          : 'my-6 rounded-2xl border border-[#14b8a6]/30 bg-[#081e36] text-[#f8fafc] overflow-hidden shadow-xl'
      }
    >
      {/* Header */}
      <div className="px-4 py-3.5 bg-[#0b2a4a] border-b border-[#14b8a6]/25 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-[#2dd4bf] shrink-0" />
            <h3 className="text-sm sm:text-base font-extrabold tracking-tight text-white">
              {resolvedTitle}
            </h3>
          </div>
          {resolvedDescription && (
            <p className="text-xs text-[#cbd5e1] mt-1 leading-relaxed max-w-3xl">
              {resolvedDescription}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-[#14b8a6]/20 text-[#5eead4] border border-[#14b8a6]/35">
            {effectiveMode === 'tool_brands'
              ? `${filteredMarkers.length} / ${allMarkers.length} márka`
              : `${filteredMarkers.length} jelölő`}
          </span>
          <button
            type="button"
            onClick={handleResetView}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0f345b] hover:bg-[#164475] text-xs font-semibold text-slate-200 border border-white/10 transition-colors cursor-pointer"
            title="Alapértelmezett térképnézet"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Alaphelyzet</span>
          </button>
          <button
            type="button"
            onClick={() => setIsFullscreen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0f345b] hover:bg-[#164475] text-xs font-semibold text-slate-200 border border-white/10 transition-colors cursor-pointer"
            title={isFullscreen ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő'}
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Filters & Controls */}
      <div className="p-3 sm:p-4 bg-[#07192e] border-b border-white/10 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          {/* Search (only shown on brand/filterable maps) */}
          {showSearchAndFilters ? (
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  effectiveMode === 'tool_brands'
                    ? 'Keresés márka, város, ország vagy konszern szerint...'
                    : 'Keresés jelölő, város, ország vagy leírás szerint...'
                }
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-[#0c2642] border border-white/15 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:border-[#2dd4bf]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  aria-label="Keresés törlése"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="text-[11px] text-slate-400">
              {editable
                ? 'Kattints a térképre új helyszín vagy esemény felvételéhez.'
                : 'A jelölőkre kattintva jelennek meg a részletek.'}
            </div>
          )}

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
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors border cursor-pointer ${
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

        {/* Region Filters */}
        {hasRegions && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400 mr-1">
              <Filter className="w-3.5 h-3.5 text-[#2dd4bf]" />
              Régió:
            </span>
            <button
              type="button"
              onClick={() => setSelectedRegion('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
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
                className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  selectedRegion === reg
                    ? 'bg-[#2dd4bf] text-[#042f2e]'
                    : 'bg-[#0c2642] text-slate-300 hover:bg-[#133459]'
                }`}
              >
                {TOOL_BRAND_REGION_LABELS[reg]}
              </button>
            ))}
          </div>
        )}

        {/* Category Filters */}
        {hasCategories && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-400 mr-1">Kategória:</span>
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-2.5 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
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
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold transition-colors border cursor-pointer"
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
        )}
      </div>

      {/* Map Container */}
      <div
        className="relative w-full"
        style={{ height: isFullscreen ? 'calc(100vh - 290px)' : `${heightPx}px`, minHeight: '360px' }}
      >
        <div
          ref={containerRef}
          className={`w-full h-full z-0 ${editable ? 'cursor-crosshair' : ''}`}
        />
        {allMarkers.length === 0 && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-[400] px-3 py-1.5 rounded-full bg-[#081e36]/90 border border-[#14b8a6]/40 text-[11px] font-semibold text-[#e2e8f0] shadow-lg text-center max-w-[90%]">
            {editable
              ? 'Üres térkép – kattints a térképre új jelölő hozzáadásához, vagy tölts be egy mintatérképet.'
              : 'A térképen jelenleg még nincs megadott helyszín.'}
          </div>
        )}
      </div>

      {/* Selected Marker Detail Bar */}
      {selectedMarker && (
        <div className="p-4 bg-[#0b2a4a] border-t border-[#14b8a6]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            {safeSelectedImage && (
              <img
                src={safeSelectedImage}
                alt={selectedMarker.name}
                className="w-20 h-16 rounded-lg object-cover border border-white/15 shrink-0"
              />
            )}
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {selectedMarker.markerType === 'event' && (
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#7c3aed]/25 text-[#ddd6fe] border border-[#7c3aed]/40">
                    Esemény
                  </span>
                )}
                <span className="text-base font-extrabold text-white">{selectedMarker.name}</span>
                {selectedMarker.countryCode && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-white/10 text-[#5eead4]">
                    {selectedMarker.countryCode}
                  </span>
                )}
                {selectedLocationLabel && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                    <MapPin className="w-3.5 h-3.5 text-[#2dd4bf]" />
                    {selectedLocationLabel}
                  </span>
                )}
                {(selectedEventDateLabel || selectedEventTimeLabel) && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#ddd6fe]">
                    <Calendar className="w-3.5 h-3.5 text-[#a78bfa]" />
                    {[selectedEventDateLabel, selectedEventTimeLabel].filter(Boolean).join(' · ')}
                  </span>
                )}
                {selectedMarker.founded && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                    <Calendar className="w-3.5 h-3.5 text-[#2dd4bf]" />
                    Alapítva: {selectedMarker.founded}
                  </span>
                )}
                {selectedMarker.parentGroup && (
                  <span className="inline-flex items-center gap-1 text-xs text-slate-300">
                    <Building2 className="w-3.5 h-3.5 text-[#2dd4bf]" />
                    {selectedMarker.parentGroup}
                  </span>
                )}
              </div>
              {selectedMarker.shortDescription && (
                <p className="text-xs font-semibold text-[#e2e8f0] leading-relaxed">
                  {selectedMarker.shortDescription}
                </p>
              )}
              {selectedMarker.description && (
                <p className="text-xs text-slate-200 leading-relaxed">{selectedMarker.description}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {safeSelectedRegistration && (
              <a
                href={safeSelectedRegistration}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#7c3aed] hover:bg-[#6d28d9] text-white text-xs font-extrabold transition-colors"
              >
                Regisztráció <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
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
            {editable && onChangeMarkers && (
              <button
                type="button"
                onClick={() => {
                  onChangeMarkers(allMarkers.filter((m) => m.id !== selectedMarker.id));
                  setSelectedId(null);
                }}
                className="p-2 rounded-xl bg-red-500/20 hover:bg-red-500/35 text-red-300 transition-colors cursor-pointer"
                aria-label="Jelölő törlése"
                title="Jelölő törlése"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedId(null)}
              className="p-2 rounded-xl bg-[#0c2642] hover:bg-[#133459] text-slate-300 hover:text-white transition-colors cursor-pointer"
              aria-label="Részletek bezárása"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Quick Jump Chips */}
      {filteredMarkers.length > 0 && (
        <div className="px-4 py-3 bg-[#061526] border-t border-white/10">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-2">
            {effectiveMode === 'tool_brands'
              ? `Gyors ugrás márkára (${filteredMarkers.length} találat):`
              : `Gyors ugrás helyszínre (${filteredMarkers.length} jelölő):`}
          </div>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pr-1">
            {filteredMarkers.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleFocusMarker(item)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-colors border cursor-pointer ${
                  effectiveSelectedId === item.id
                    ? 'bg-[#14b8a6] text-[#042f2e] border-[#2dd4bf]'
                    : 'bg-[#0b233d] text-slate-300 border-white/10 hover:bg-[#133459] hover:text-white'
                }`}
              >
                {item.name}
                {item.countryCode && <span className="opacity-65"> ({item.countryCode})</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
