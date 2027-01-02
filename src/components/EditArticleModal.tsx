import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useEditor, EditorContent, Mark, mergeAttributes, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from 'tiptap-markdown';
import {
  X, Save, AlertCircle, Calculator, Sparkles, Plus, Trash2,
  ChevronUp, ChevronDown, Eye, Image as ImageIcon,
  Wrench, ShieldAlert, ShieldCheck, FileText, Table as TableIcon, CheckSquare,
  Tag, ListOrdered, BookMarked, CheckCircle2, Copy, Heading, Type, Minus,
  List, Video, Lock, ArrowLeft, Bold, Italic, Underline, Strikethrough, Link2, Quote,
  Heading2, Heading3, Indent, Outdent, RemoveFormatting, Undo2, Redo2,
  AlignLeft, AlignCenter, AlignRight, AlignJustify, MapPin, Upload, FolderOpen, MoveRight, Hash, Globe
} from 'lucide-react';
import { slugify } from '../lib/slugify';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import type { Article, Category } from '../lib/supabase';
import { createArticle, updateArticle } from '../services/articleService';
import { adjustColorBrightness, getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from './admin/adminTheme';
import { addArticleRedirect } from '../services/articleRedirectsService';
import { useAuth } from '../contexts/AuthContext';
import { hasModuleActionPermission } from '../services/permissionService';
import ConfirmDialog from './ConfirmDialog';
import { ArticleContentRenderer } from './ArticleContentRenderer';
import { MAX_ARTICLE_IMAGE_BYTES, uploadArticleImage } from '../services/articleImageService';
import {
  deserializeSceneProject,
  serializeSceneProject,
  type Model3DSceneProject,
} from '../lib/model3dScene';
import { TOOL_BRANDS } from '../data/toolBrandsData';
import type { CustomMapMarker, MapTileStyle } from './ToolBrandsWorldMap';

const LazyUniversalMap = React.lazy(() => import('./ToolBrandsWorldMap'));

function buildToolBrandsSampleMarkers(): CustomMapMarker[] {
  return TOOL_BRANDS.map((b) => ({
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

export interface EditArticleModalProps {
  article: Article | null; // null = create mode
  categories: Category[];
  lockedArticleType?: 'hirek' | 'ujdonsagok' | 'utmutatok';
  onClose: () => void;
  onSaved: (saved: Article) => void;
}

const STATUS_OPTIONS: { value: Article['status'] | 'archived'; label: string }[] = [
  { value: 'draft', label: 'Piszkozat' },
  { value: 'pending', label: 'Jóváhagyásra vár' },
  { value: 'review', label: 'Felülvizsgálat alatt' },
  { value: 'published', label: 'Közzétéve (Published)' },
  { value: 'rejected', label: 'Elutasítva (Rejected)' },
  { value: 'archived', label: 'Archivált' },
];

// Block Types Definition
export type BlockType =
  | 'text'
  | 'heading'
  | 'image'
  | 'image_hotspot'
  | 'tool_brands_map'
  | 'model_3d'
  | 'gallery'
  | 'video'
  | 'list'
  | 'numbered_list'
  | 'table'
  | 'highlight'
  | 'warning'
  | 'checklist'
  | 'calculation'
  | 'divider';

export type ImageHotspotKind = 'point' | 'numbered' | 'arrow' | 'line';

export interface ImageHotspot {
  id: string;
  x: number;
  y: number;
  title: string;
  description: string;
  kind?: ImageHotspotKind;
  x2?: number;
  y2?: number;
  color?: string;
  strokeWidth?: number;
}

const HOTSPOT_COLOR_PRESETS = ['#2dd4bf', '#397FE0', '#FFC400', '#EF4444', '#FFFFFF'] as const;

export function getHotspotKind(hs: Pick<ImageHotspot, 'kind'>): ImageHotspotKind {
  if (hs.kind === 'numbered' || hs.kind === 'arrow' || hs.kind === 'line') {
    return hs.kind;
  }
  return 'point';
}

export function getHotspotColor(hs: Pick<ImageHotspot, 'color'>): string {
  if (typeof hs.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(hs.color.trim())) {
    return hs.color.trim();
  }
  return '#2dd4bf';
}

export function getHotspotStrokeWidth(hs: Pick<ImageHotspot, 'strokeWidth'>): number {
  const num = typeof hs.strokeWidth === 'number' ? hs.strokeWidth : Number(hs.strokeWidth);
  if (!Number.isFinite(num)) return 3;
  return Math.round(Math.max(1, Math.min(12, num)));
}

export function getHotspotDisplayNumber(hotspots: ImageHotspot[], hotspotId: string): number | null {
  const target = hotspots.find((h) => h.id === hotspotId);
  if (!target) return null;
  const kind = getHotspotKind(target);
  if (kind === 'arrow' || kind === 'line') return null;
  let count = 0;
  for (const hs of hotspots) {
    if (getHotspotKind(hs) === kind) {
      count += 1;
      if (hs.id === hotspotId) return count;
    }
  }
  return null;
}

export function clampHotspotCoord(value: unknown): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return 50;
  return Math.round(Math.max(0, Math.min(100, num)) * 10) / 10;
}

export function normalizeHotspots(raw: unknown): ImageHotspot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
    .map((item, idx) => {
      const x = clampHotspotCoord(item.x);
      const y = clampHotspotCoord(item.y);
      const kind =
        item.kind === 'numbered' || item.kind === 'arrow' || item.kind === 'line'
          ? item.kind
          : item.kind === 'point'
          ? 'point'
          : undefined;
      const base: ImageHotspot = {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `hs-${idx + 1}`,
        x,
        y,
        title: typeof item.title === 'string' ? item.title : '',
        description: typeof item.description === 'string' ? item.description : '',
      };
      if (kind && kind !== 'point') {
        base.kind = kind;
      }
      if (kind === 'arrow' || kind === 'line') {
        base.x2 = item.x2 !== undefined ? clampHotspotCoord(item.x2) : clampHotspotCoord(x + 14);
        base.y2 = item.y2 !== undefined ? clampHotspotCoord(item.y2) : clampHotspotCoord(y + 10);
      }
      if (typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color.trim())) {
        base.color = item.color.trim();
      }
      if (item.strokeWidth !== undefined) {
        const sw = getHotspotStrokeWidth({ strokeWidth: Number(item.strokeWidth) });
        if (sw !== 3) base.strokeWidth = sw;
      }
      return base;
    });
}

export interface ImageHotspotEditorProps {
  imageUrl: string;
  imageAlt: string;
  imageCaption: string;
  hotspots: ImageHotspot[];
  onChange: (
    updates: Partial<Pick<ContentBlock, 'imageUrl' | 'imageAlt' | 'imageCaption' | 'hotspots'>>
  ) => void;
  onUploadFile?: (file: File) => void;
  isUploading?: boolean;
  uploadError?: string | null;
  onPickFromMedia?: () => void;
  reusableImagesCount?: number;
}

type HotspotDragMode =
  | { type: 'create-vector'; id: string; startX: number; startY: number }
  | { type: 'move-point'; id: string }
  | { type: 'move-start'; id: string }
  | { type: 'move-end'; id: string }
  | { type: 'move-vector'; id: string; origX: number; origY: number; origX2: number; origY2: number; downX: number; downY: number };

export function ImageHotspotEditor({
  imageUrl,
  imageAlt,
  imageCaption,
  hotspots,
  onChange,
  onUploadFile,
  isUploading = false,
  uploadError = null,
  onPickFromMedia,
  reusableImagesCount = 0,
}: ImageHotspotEditorProps) {
  const [selectedHotspotId, setSelectedHotspotId] = useState<string | null>(
    () => hotspots[0]?.id ?? null
  );
  const [activeTool, setActiveTool] = useState<ImageHotspotKind>('point');
  const [dragState, setDragState] = useState<HotspotDragMode | null>(null);
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  const safeImageUrl = sanitizeExternalUrl(imageUrl, {
    allowAutoHttps: true,
    allowRelative: true,
  });

  const selectedHotspot =
    hotspots.find((h) => h.id === selectedHotspotId) || hotspots[0] || null;

  const getPercentCoords = (clientX: number, clientY: number): { x: number; y: number } | null => {
    const el = surfaceRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: clampHotspotCoord(((clientX - rect.left) / rect.width) * 100),
      y: clampHotspotCoord(((clientY - rect.top) / rect.height) * 100),
    };
  };

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!safeImageUrl || e.button !== 0) return;
    const coords = getPercentCoords(e.clientX, e.clientY);
    if (!coords) return;
    e.currentTarget.setPointerCapture(e.pointerId);

    const nextId = `hs-${Date.now()}-${hotspots.length + 1}`;
    if (activeTool === 'arrow' || activeTool === 'line') {
      const label = activeTool === 'arrow' ? 'Nyíl' : 'Vonal';
      const newVector: ImageHotspot = {
        id: nextId,
        kind: activeTool,
        x: coords.x,
        y: coords.y,
        x2: clampHotspotCoord(coords.x + 14),
        y2: clampHotspotCoord(coords.y + 10),
        color: '#2dd4bf',
        strokeWidth: 3,
        title: `${label} ${hotspots.filter((h) => getHotspotKind(h) === activeTool).length + 1}`,
        description: '',
      };
      onChange({ hotspots: [...hotspots, newVector] });
      setSelectedHotspotId(nextId);
      setDragState({ type: 'create-vector', id: nextId, startX: coords.x, startY: coords.y });
      return;
    }

    const sameKindCount = hotspots.filter((h) => getHotspotKind(h) === activeTool).length;
    const newHotspot: ImageHotspot = {
      id: nextId,
      ...(activeTool === 'numbered' ? { kind: 'numbered' as const } : {}),
      x: coords.x,
      y: coords.y,
      title:
        activeTool === 'numbered'
          ? `Jelölő ${sameKindCount + 1}`
          : `Pont ${sameKindCount + 1}`,
      description: '',
    };
    onChange({ hotspots: [...hotspots, newHotspot] });
    setSelectedHotspotId(nextId);
    setDragState({ type: 'move-point', id: nextId });
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    const coords = getPercentCoords(e.clientX, e.clientY);
    if (!coords) return;

    onChange({
      hotspots: hotspots.map((h) => {
        if (h.id !== dragState.id) return h;
        if (dragState.type === 'move-point' || dragState.type === 'move-start') {
          return { ...h, x: coords.x, y: coords.y };
        }
        if (dragState.type === 'move-end' || dragState.type === 'create-vector') {
          return { ...h, x2: coords.x, y2: coords.y };
        }
        if (dragState.type === 'move-vector') {
          const dx = coords.x - dragState.downX;
          const dy = coords.y - dragState.downY;
          return {
            ...h,
            x: clampHotspotCoord(dragState.origX + dx),
            y: clampHotspotCoord(dragState.origY + dy),
            x2: clampHotspotCoord(dragState.origX2 + dx),
            y2: clampHotspotCoord(dragState.origY2 + dy),
          };
        }
        return h;
      }),
    });
  };

  const handleSurfacePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragState) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragState(null);
  };

  const handleUpdateSelected = (updates: Partial<ImageHotspot>) => {
    if (!selectedHotspot) return;
    onChange({
      hotspots: hotspots.map((h) => (h.id === selectedHotspot.id ? { ...h, ...updates } : h)),
    });
  };

  const handleDeleteHotspot = (hotspotId: string) => {
    const next = hotspots.filter((h) => h.id !== hotspotId);
    onChange({ hotspots: next });
    if (selectedHotspotId === hotspotId) {
      setSelectedHotspotId(next[0]?.id ?? null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {onUploadFile && (
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#14b8a6]/15 text-[#0f766e] dark:text-[#2dd4bf] border border-[#14b8a6]/30 hover:bg-[#14b8a6]/25 transition-colors cursor-pointer">
            <Upload size={13} />
            <span>{isUploading ? 'Feltöltés...' : imageUrl ? 'Kép cseréje' : 'Kép feltöltése'}</span>
            <input
              type="file"
              accept="image/*"
              disabled={isUploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) onUploadFile(file);
              }}
              className="hidden"
            />
          </label>
        )}
        {onPickFromMedia && (
          <button
            type="button"
            onClick={onPickFromMedia}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <FolderOpen size={13} />
            <span>Korábbi kép ({reusableImagesCount})</span>
          </button>
        )}
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          {hotspots.length} jelölés
        </span>
      </div>

      {uploadError && (
        <p className="text-xs text-red-500 font-medium">{uploadError}</p>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <input
          type="text"
          value={imageUrl}
          onChange={(e) => onChange({ imageUrl: e.target.value })}
          placeholder="Kép URL (pl. https://...)"
          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
        <input
          type="text"
          value={imageCaption}
          onChange={(e) => onChange({ imageCaption: e.target.value })}
          placeholder="Képaláírás / ábra címe (opcionális)"
          className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
      </div>

      <input
        type="text"
        value={imageAlt}
        onChange={(e) => onChange({ imageAlt: e.target.value })}
        placeholder="Alt szöveg akadálymentességhez (opcionális)"
        className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
      />

      {safeImageUrl ? (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Rajzeszközök">
              {(
                [
                  { id: 'point', label: 'Pont', Icon: MapPin },
                  { id: 'numbered', label: 'Számozott', Icon: Hash },
                  { id: 'arrow', label: 'Nyíl', Icon: MoveRight },
                  { id: 'line', label: 'Vonal', Icon: Minus },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = activeTool === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTool(id)}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#397FE0] text-white border-[#397FE0] shadow-sm'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-[#397FE0]/60'
                    }`}
                  >
                    <Icon size={12} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {activeTool === 'arrow' || activeTool === 'line'
                ? 'Húzz a képen nyíl/vonal rajzolásához, vagy húzd a végpontokat!'
                : 'Kattints a képre új jelöléshez, vagy húzd a meglévőt!'}
            </span>
          </div>

          <div className="flex justify-center w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-950/30 overflow-hidden p-1">
            <div
              ref={surfaceRef}
              onPointerDown={handleSurfacePointerDown}
              onPointerMove={handleSurfacePointerMove}
              onPointerUp={handleSurfacePointerUp}
              onPointerCancel={handleSurfacePointerUp}
              style={{ touchAction: 'none' }}
              className="relative inline-block max-w-full cursor-crosshair select-none"
            >
              <img
                src={safeImageUrl}
                alt={imageAlt || imageCaption || 'Interaktív képmagyarázó'}
                className="block max-w-full h-auto max-h-[380px] pointer-events-none"
              />

              {/* SVG layer for arrows and lines */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 w-full h-full pointer-events-none z-10"
              >
                <defs>
                  {hotspots
                    .filter((h) => getHotspotKind(h) === 'arrow')
                    .map((h) => {
                      const col = getHotspotColor(h);
                      return (
                        <marker
                          key={`arrow-marker-${h.id}`}
                          id={`editor-arrow-${h.id}`}
                          markerWidth="6"
                          markerHeight="6"
                          refX="5"
                          refY="3"
                          orient="auto"
                          markerUnits="strokeWidth"
                        >
                          <path d="M0,0.5 L6,3 L0,5.5 Z" fill={col} />
                        </marker>
                      );
                    })}
                </defs>
                {hotspots.map((hotspot) => {
                  const kind = getHotspotKind(hotspot);
                  if (kind !== 'arrow' && kind !== 'line') return null;
                  const x2 = clampHotspotCoord(hotspot.x2 ?? hotspot.x + 14);
                  const y2 = clampHotspotCoord(hotspot.y2 ?? hotspot.y + 10);
                  const color = getHotspotColor(hotspot);
                  const sw = getHotspotStrokeWidth(hotspot);
                  const isSelected = selectedHotspot?.id === hotspot.id;
                  return (
                    <g key={`vec-${hotspot.id}`} className="pointer-events-auto cursor-move">
                      <line
                        x1={hotspot.x}
                        y1={hotspot.y}
                        x2={x2}
                        y2={y2}
                        stroke="transparent"
                        strokeWidth={Math.max(14, sw + 10)}
                        vectorEffect="non-scaling-stroke"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const coords = getPercentCoords(e.clientX, e.clientY);
                          setSelectedHotspotId(hotspot.id);
                          if (coords && surfaceRef.current) {
                            surfaceRef.current.setPointerCapture(e.pointerId);
                            setDragState({
                              type: 'move-vector',
                              id: hotspot.id,
                              origX: hotspot.x,
                              origY: hotspot.y,
                              origX2: x2,
                              origY2: y2,
                              downX: coords.x,
                              downY: coords.y,
                            });
                          }
                        }}
                      />
                      {isSelected && (
                        <line
                          x1={hotspot.x}
                          y1={hotspot.y}
                          x2={x2}
                          y2={y2}
                          stroke="#ffffff"
                          strokeWidth={sw + 3}
                          strokeOpacity={0.55}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      <line
                        x1={hotspot.x}
                        y1={hotspot.y}
                        x2={x2}
                        y2={y2}
                        stroke={color}
                        strokeWidth={sw}
                        strokeLinecap="round"
                        vectorEffect="non-scaling-stroke"
                        markerEnd={kind === 'arrow' ? `url(#editor-arrow-${hotspot.id})` : undefined}
                      />
                    </g>
                  );
                })}
              </svg>

              {/* Draggable endpoint handles for selected arrow/line */}
              {selectedHotspot &&
                (getHotspotKind(selectedHotspot) === 'arrow' ||
                  getHotspotKind(selectedHotspot) === 'line') && (() => {
                  const x2 = clampHotspotCoord(selectedHotspot.x2 ?? selectedHotspot.x + 14);
                  const y2 = clampHotspotCoord(selectedHotspot.y2 ?? selectedHotspot.y + 10);
                  return (
                    <>
                      <button
                        type="button"
                        aria-label="Kezdőpont mozgatása"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          surfaceRef.current?.setPointerCapture(e.pointerId);
                          setDragState({ type: 'move-start', id: selectedHotspot.id });
                        }}
                        style={{ left: `${selectedHotspot.x}%`, top: `${selectedHotspot.y}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-white border-2 border-[#397FE0] shadow-md z-30 cursor-grab active:cursor-grabbing"
                      />
                      <button
                        type="button"
                        aria-label="Végpont mozgatása"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          surfaceRef.current?.setPointerCapture(e.pointerId);
                          setDragState({ type: 'move-end', id: selectedHotspot.id });
                        }}
                        style={{ left: `${x2}%`, top: `${y2}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-[#35C6A0] border-2 border-white shadow-md z-30 cursor-grab active:cursor-grabbing"
                      />
                    </>
                  );
                })()}

              {/* Point & numbered markers */}
              {hotspots.map((hotspot) => {
                const kind = getHotspotKind(hotspot);
                if (kind === 'arrow' || kind === 'line') return null;
                const isSelected = selectedHotspot?.id === hotspot.id;
                const displayNum = getHotspotDisplayNumber(hotspots, hotspot.id) ?? 1;
                const isNumbered = kind === 'numbered';
                return (
                  <button
                    key={hotspot.id}
                    type="button"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedHotspotId(hotspot.id);
                      surfaceRef.current?.setPointerCapture(e.pointerId);
                      setDragState({ type: 'move-point', id: hotspot.id });
                    }}
                    aria-label={`${isNumbered ? 'Számozott jelölő' : 'Magyarázó pont'} ${displayNum}: ${hotspot.title || 'Névtelen'}`}
                    aria-pressed={isSelected}
                    style={{ left: `${hotspot.x}%`, top: `${hotspot.y}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 ${
                      isNumbered ? 'rounded-lg' : 'rounded-full'
                    } text-xs font-extrabold flex items-center justify-center border-2 transition-transform cursor-grab active:cursor-grabbing focus:outline-none focus:ring-2 focus:ring-teal-300 ${
                      isSelected
                        ? isNumbered
                          ? 'bg-[#397FE0] text-white border-white scale-110 shadow-lg z-20'
                          : 'bg-[#14b8a6] text-[#051a2e] border-white scale-110 shadow-lg z-20'
                        : isNumbered
                        ? 'bg-[#1e3a5f]/95 text-white border-[#60a5fa] hover:scale-105 shadow-md z-10'
                        : 'bg-[#0b2a4a]/95 text-[#f8fafc] border-[#2dd4bf] hover:scale-105 shadow-md z-10'
                    }`}
                  >
                    {displayNum}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-xs text-slate-500 dark:text-slate-400">
          Tölts fel egy képet vagy adj meg egy érvényes kép URL-t a jelölések elhelyezéséhez.
        </div>
      )}

      {hotspots.length > 0 && (
        <div className="space-y-2.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/60 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {hotspots.map((hotspot) => {
              const isSelected = selectedHotspot?.id === hotspot.id;
              const kind = getHotspotKind(hotspot);
              const num = getHotspotDisplayNumber(hotspots, hotspot.id);
              const badge =
                kind === 'arrow'
                  ? 'Nyíl'
                  : kind === 'line'
                  ? 'Vonal'
                  : kind === 'numbered'
                  ? `Sz.${num}`
                  : `#${num}`;
              return (
                <button
                  key={hotspot.id}
                  type="button"
                  onClick={() => setSelectedHotspotId(hotspot.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0b2a4a] text-white border-[#14b8a6]'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:border-[#14b8a6]/60'
                  }`}
                >
                  <span>{badge}</span>
                  <span className="max-w-[140px] truncate">{hotspot.title || 'Névtelen'}</span>
                </button>
              );
            })}
          </div>

          {selectedHotspot && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {getHotspotKind(selectedHotspot) === 'arrow' ||
                  getHotspotKind(selectedHotspot) === 'line'
                    ? `Kezdő: X ${selectedHotspot.x}% · Y ${selectedHotspot.y}% → Vég: X ${clampHotspotCoord(selectedHotspot.x2 ?? selectedHotspot.x + 14)}% · Y ${clampHotspotCoord(selectedHotspot.y2 ?? selectedHotspot.y + 10)}%`
                    : `Pozíció: X ${selectedHotspot.x}% · Y ${selectedHotspot.y}%`}
                </span>
                <button
                  type="button"
                  onClick={() => handleDeleteHotspot(selectedHotspot.id)}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-bold text-red-600 dark:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 size={12} />
                  <span>Elem törlése</span>
                </button>
              </div>

              {(getHotspotKind(selectedHotspot) === 'arrow' ||
                getHotspotKind(selectedHotspot) === 'line') && (
                <div className="flex flex-wrap items-center gap-3 p-2 rounded-lg bg-white/70 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Szín:</span>
                    {HOTSPOT_COLOR_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        aria-label={`Szín ${preset}`}
                        onClick={() => handleUpdateSelected({ color: preset })}
                        style={{ backgroundColor: preset }}
                        className={`w-5 h-5 rounded-full border-2 cursor-pointer ${
                          getHotspotColor(selectedHotspot).toLowerCase() === preset.toLowerCase()
                            ? 'border-[#397FE0] scale-110'
                            : 'border-slate-400/60'
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Egyedi szín"
                      value={getHotspotColor(selectedHotspot)}
                      onChange={(e) => handleUpdateSelected({ color: e.target.value })}
                      className="w-6 h-6 p-0 border-0 rounded cursor-pointer bg-transparent"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      Vastagság ({getHotspotStrokeWidth(selectedHotspot)}px):
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={10}
                      step={1}
                      value={getHotspotStrokeWidth(selectedHotspot)}
                      onChange={(e) => handleUpdateSelected({ strokeWidth: Number(e.target.value) })}
                      className="w-24 accent-[#397FE0] cursor-pointer"
                    />
                  </div>
                </div>
              )}

              <input
                type="text"
                value={selectedHotspot.title}
                onChange={(e) => handleUpdateSelected({ title: e.target.value })}
                placeholder="Cím / felirat (opcionális)"
                className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
              <textarea
                rows={3}
                value={selectedHotspot.description}
                onChange={(e) => handleUpdateSelected({ description: e.target.value })}
                placeholder="Szakmai magyarázat (mi ez az elem, mire figyeljen a kivitelező...)"
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500 resize-y"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export interface GalleryImage {
  id: string;
  url: string;
  alt: string;
  caption: string;
  source?: string;
  sourceUrl?: string;
  prompt: string;
}

export interface CheckItem {
  id: string;
  text: string;
}

export interface ContentBlock {
  id: string;
  type: BlockType;
  content?: string;
  level?: 'h2' | 'h3' | 'h4';
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  fontSize?: 'sm' | 'base' | 'lg' | 'xl';
  fontFamily?: 'sans' | 'serif' | 'mono';
  indent?: 0 | 1 | 2;
  
  // Image properties
  imageUrl?: string;
  imageAlt?: string;
  imageCaption?: string;
  imageSource?: string;
  imageSourceUrl?: string;
  imagePrompt?: string;
  imageWidth?: 'full' | 'large' | 'medium' | 'small';
  imageAlign?: 'left' | 'center' | 'right';
  hotspots?: ImageHotspot[];

  // Gallery properties
  galleryImages?: GalleryImage[];
  galleryLayout?: 'grid' | 'stacked' | 'lightbox';

  // Video properties (NEW)
  videoUrl?: string;
  videoEmbedCode?: string;
  videoProvider?: 'youtube' | 'vimeo';
  videoTitle?: string;
  videoDescription?: string;
  videoPoster?: string;
  videoWidth?: 'normal' | 'full';
  videoAlign?: 'left' | 'center' | 'right';

  items?: string[];
  tableHeaders?: string[];
  tableRows?: string[][];
  highlightType?: 'Jó tudni' | 'Figyelem' | 'Szakmai tipp' | 'Fontos' | 'Biztonság';
  highlightTitle?: string;
  warningType?: 'warning' | 'safety' | 'specialist' | 'technical';
  checkItems?: CheckItem[];
  calcInput?: string;
  calcFormula?: string;
  calcProcess?: string;
  calcResult?: string;
  calcNote?: string;

  // 3D Model properties (7B-1 / 7C-5)
  modelUrl?: string;
  modelFormat?: 'glb';
  title?: string;
  description?: string;
  posterUrl?: string;
  cameraControls?: boolean;
  autoRotate?: boolean;
  sceneData?: Model3DSceneProject;

  // Interactive Universal Map / Tool Brands World Map properties
  mapMode?: 'custom' | 'tool_brands';
  mapTileStyle?: MapTileStyle;
  mapZoom?: number;
  mapMarkers?: CustomMapMarker[];
  mapRegion?: string;
  mapCategory?: string;
  mapHeight?: number;
}

function normalizeModel3DBlock(blk: ContentBlock): ContentBlock {
  let normalizedSceneData: Model3DSceneProject | undefined;
  if (blk.sceneData !== undefined && blk.sceneData !== null) {
    const res = deserializeSceneProject(blk.sceneData);
    if (res.ok) {
      normalizedSceneData = serializeSceneProject(res.value);
    }
  }
  return {
    ...blk,
    modelUrl: typeof blk.modelUrl === 'string' ? blk.modelUrl : '',
    modelFormat: 'glb',
    title: typeof blk.title === 'string' ? blk.title : '',
    description: typeof blk.description === 'string' ? blk.description : '',
    posterUrl: typeof blk.posterUrl === 'string' ? blk.posterUrl : '',
    cameraControls: typeof blk.cameraControls === 'boolean' ? blk.cameraControls : true,
    autoRotate: typeof blk.autoRotate === 'boolean' ? blk.autoRotate : false,
    ...(normalizedSceneData ? { sceneData: normalizedSceneData } : {}),
  };
}

export interface ParsedVideoInfo {
  provider: 'youtube' | 'vimeo' | null;
  embedUrl: string | null;
  isValid: boolean;
  errorMessage?: string;
}

// eslint-disable-next-line react-refresh/only-export-components
export function parseAndSanitizeVideoInput(input: string | undefined): ParsedVideoInfo {
  if (!input || !input.trim()) {
    return { provider: null, embedUrl: null, isValid: false };
  }

  let str = input.trim();

  // If input contains an iframe tag, extract the src attribute value safely
  if (/<iframe/i.test(str)) {
    const srcMatch = str.match(/src=["']([^"']+)["']/i);
    if (srcMatch && srcMatch[1]) {
      str = srcMatch[1];
    } else {
      return { provider: null, embedUrl: null, isValid: false, errorMessage: 'Érvénytelen iframe kód: hiányzik a src attribútum.' };
    }
  }

  // Reject suspicious scripts, javascript: protocol, or event handlers
  if (/script|javascript:|onerror=|onload=/i.test(str)) {
    return { provider: null, embedUrl: null, isValid: false, errorMessage: 'Biztonsági hiba: nem megengedett kód vagy szkript van a beillesztésben.' };
  }

  // Ensure protocol
  if (str.startsWith('//')) {
    str = 'https:' + str;
  }

  try {
    const urlObj = new URL(str);
    const host = urlObj.hostname.toLowerCase();

    // Allowed YouTube domains
    if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'youtu.be' || host === 'youtube-nocookie.com' || host === 'www.youtube-nocookie.com') {
      let videoId = '';
      if (host === 'youtu.be') {
        videoId = urlObj.pathname.substring(1);
      } else if (urlObj.pathname.includes('/embed/')) {
        videoId = urlObj.pathname.split('/embed/')[1]?.split('?')[0] || '';
      } else if (urlObj.pathname.includes('/watch')) {
        videoId = urlObj.searchParams.get('v') || '';
      } else if (urlObj.pathname.includes('/v/')) {
        videoId = urlObj.pathname.split('/v/')[1]?.split('?')[0] || '';
      } else if (urlObj.pathname.includes('/shorts/')) {
        videoId = urlObj.pathname.split('/shorts/')[1]?.split('?')[0] || '';
      }

      videoId = videoId.replace(/[^a-zA-Z0-9_-]/g, '');

      if (videoId) {
        return {
          provider: 'youtube',
          embedUrl: `https://www.youtube.com/embed/${videoId}`,
          isValid: true,
        };
      } else {
        return { provider: 'youtube', embedUrl: null, isValid: false, errorMessage: 'Nem azonosítható a YouTube videó azonosítója.' };
      }
    }

    // Allowed Vimeo domains
    if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
      let videoId = '';
      if (host === 'player.vimeo.com') {
        videoId = urlObj.pathname.split('/video/')[1]?.split('?')[0] || '';
      } else {
        videoId = urlObj.pathname.substring(1).split('/')[0] || '';
      }

      videoId = videoId.replace(/[^0-9]/g, '');

      if (videoId) {
        return {
          provider: 'vimeo',
          embedUrl: `https://player.vimeo.com/video/${videoId}`,
          isValid: true,
        };
      } else {
        return { provider: 'vimeo', embedUrl: null, isValid: false, errorMessage: 'Nem azonosítható a Vimeo videó azonosítója.' };
      }
    }

    return {
      provider: null,
      embedUrl: null,
      isValid: false,
      errorMessage: 'Kizárólag engedélyezett szolgáltatók (YouTube, Vimeo) videói ágyazhatók be.',
    };
  } catch {
    return {
      provider: null,
      embedUrl: null,
      isValid: false,
      errorMessage: 'Érvénytelen videó URL vagy beágyazási kód.',
    };
  }
}


export interface GuideSEOData {
  seoTitle: string;
  metaDescription: string;
  primaryKeyword: string;
  relatedKeywords: string;
  coverImageSource?: string;
  coverImageSourceUrl?: string;
}

export type SourceType =
  | 'jogszabaly'
  | 'intezmenyi'
  | 'szakkepzes'
  | 'agazati'
  | 'gyartoi'
  | 'hatterforras';

export interface ArticleSource {
  id: string;
  sourceType: SourceType;
  sourceName: string;
  url?: string;
  checkDate?: string;
  status?: string;
}

// eslint-disable-next-line react-refresh/only-export-components
export const SOURCE_TYPE_MAP: Record<SourceType, { label: string; icon: string }> = {
  jogszabaly: { label: 'Jogszabály', icon: '⚖️' },
  intezmenyi: { label: 'Hivatalos intézményi forrás', icon: '🏛️' },
  szakkepzes: { label: 'Szakképzési dokumentum', icon: '🎓' },
  agazati: { label: 'Ágazati / szakmai forrás', icon: '🏗️' },
  gyartoi: { label: 'Gyártói dokumentáció', icon: '🏭' },
  hatterforras: { label: 'Szakmai háttérforrás', icon: '📚' },
};

interface FormState {
  title: string;
  slug: string;
  excerpt: string;
  article_type: 'hirek' | 'ujdonsagok' | 'utmutatok';
  category_id: string;
  subcategory_name: string;
  status: Article['status'];
  rejection_note: string;
  author: string;
  partner_id: string;
  partner_name: string;
  read_time: number;
  featured_image: string;
  featured: boolean;
  tags: string[];
}

const EMPTY_FORM: FormState = {
  title: '',
  slug: '',
  excerpt: '',
  article_type: 'utmutatok',
  category_id: '',
  subcategory_name: '',
  status: 'draft',
  rejection_note: '',
  author: 'ÉpítőTudás Szerkesztőség',
  partner_id: '',
  partner_name: '',
  read_time: 5,
  featured_image: '',
  featured: false,
  tags: [],
};

const DEFAULT_SEO: GuideSEOData = {
  seoTitle: '',
  metaDescription: '',
  primaryKeyword: '',
  relatedKeywords: '',
  coverImageSource: '',
  coverImageSourceUrl: '',
};

function formFromArticle(article: Article): FormState {
  return {
    title: article.title,
    slug: article.slug,
    excerpt: article.excerpt ?? '',
    article_type: (article.article_type as FormState['article_type']) || 'utmutatok',
    category_id: article.category_id ?? '',
    subcategory_name: article.subcategory_name ?? '',
    status: article.status || 'draft',
    rejection_note: article.rejection_note ?? '',
    author: article.author ?? 'ÉpítőTudás Szerkesztőség',
    partner_id: article.partner_id ?? '',
    partner_name: article.partner_name ?? '',
    read_time: article.read_time || 5,
    featured_image: article.featured_image ?? '',
    featured: article.featured ?? false,
    tags: article.tags ?? [],
  };
}

function calculateReadTimeFromBlocks(blocks: ContentBlock[]): number {
  let wordCount = 0;
  blocks.forEach((b) => {
    if (b.content) wordCount += b.content.trim().split(/\s+/).length;
    if (b.items) wordCount += b.items.join(' ').trim().split(/\s+/).length;
    if (b.tableRows) wordCount += b.tableRows.flat().join(' ').trim().split(/\s+/).length;
  });
  if (wordCount === 0) return 5;
  return Math.max(1, Math.ceil(wordCount / 200));
}

// ----------------------------------------------------------------------
// DATA SERIALIZATION & BACKWARD COMPATIBILITY HELPERS
// ----------------------------------------------------------------------

function serializeBlocksToContent(blocks: ContentBlock[], seo: GuideSEOData, sources?: ArticleSource[]): string {
  let md = '';

  blocks.forEach((block) => {
    switch (block.type) {
      case 'text':
        if (block.content?.trim()) {
          md += `${block.content.trim()}\n\n`;
        }
        break;

      case 'heading': {
        const prefix = block.level === 'h3' ? '###' : block.level === 'h4' ? '####' : '##';
        if (block.content?.trim()) {
          md += `${prefix} ${block.content.trim()}\n\n`;
        }
        break;
      }

      case 'image':
        if (block.imageUrl?.trim()) {
          md += `![${block.imageAlt || ''}](${block.imageUrl.trim()})\n`;
          if (block.imageCaption?.trim()) {
            md += `*${block.imageCaption.trim()}*\n`;
          }
          if (block.content?.trim()) {
            md += `${block.content.trim()}\n`;
          }
          md += `\n`;
        }
        break;

      case 'image_hotspot':
        if (block.imageUrl?.trim()) {
          md += `![${block.imageAlt || 'Interaktív képmagyarázat'}](${block.imageUrl.trim()})\n`;
          if (block.imageCaption?.trim()) {
            md += `*${block.imageCaption.trim()}*\n`;
          }
          (block.hotspots || []).forEach((hs, idx) => {
            const title = hs.title?.trim() || `${idx + 1}. pont`;
            const desc = hs.description?.trim() ? `: ${hs.description.trim()}` : '';
            md += `- **${idx + 1}. ${title}**${desc}\n`;
          });
          md += `\n`;
        }
        break;

      case 'tool_brands_map': {
        const isLegacyBrands =
          block.mapMode === 'tool_brands' ||
          (!block.mapMode && !Array.isArray(block.mapMarkers));
        md += `### ${block.title?.trim() || (isLegacyBrands ? 'A világ szerszámgyártóinak interaktív térképe' : 'Interaktív térkép')}\n`;
        if (block.description?.trim()) {
          md += `${block.description.trim()}\n`;
        }
        if (Array.isArray(block.mapMarkers) && block.mapMarkers.length > 0) {
          block.mapMarkers.forEach((m, mIdx) => {
            const isEvent = m.markerType === 'event';
            const loc = m.locationName?.trim() ? ` – ${m.locationName.trim()}` : '';
            const dt = isEvent && m.eventDate ? ` – ${m.eventDate}` : '';
            const tm = isEvent && m.startTime ? ` ${m.startTime}${m.endTime ? `–${m.endTime}` : ''}` : '';
            const desc = m.shortDescription?.trim() || m.description?.trim() || '';
            md += `- **${mIdx + 1}. ${isEvent ? '[Esemény] ' : ''}${m.name || 'Helyszín'}${loc}${dt}${tm}** (${m.lat}, ${m.lng})${desc ? `: ${desc}` : ''}\n`;
          });
        }
        md += `\n`;
        break;
      }

      case 'gallery':
        if (block.galleryImages && block.galleryImages.length > 0) {
          block.galleryImages.forEach((img) => {
            if (img.url?.trim()) {
              md += `![${img.alt || ''}](${img.url.trim()})\n`;
              if (img.caption?.trim()) md += `*${img.caption.trim()}*\n`;
            }
          });
          md += `\n`;
        }
        break;

      case 'video': {
        const parsed = parseAndSanitizeVideoInput(block.videoUrl || block.videoEmbedCode || '');
        if (parsed.isValid && parsed.embedUrl) {
          md += `<iframe src="${parsed.embedUrl}" title="${block.videoTitle || 'Beágyazott videó'}" loading="lazy"></iframe>\n`;
          if (block.videoTitle?.trim()) {
            md += `**${block.videoTitle.trim()}**\n`;
          }
          if (block.videoDescription?.trim()) {
            md += `*${block.videoDescription.trim()}*\n`;
          }
          md += `\n`;
        }
        break;
      }


      case 'list':
        if (block.items && block.items.length > 0) {
          block.items.forEach((item) => {
            if (item.trim()) md += `- ${item.trim()}\n`;
          });
          md += `\n`;
        }
        break;

      case 'numbered_list':
        if (block.items && block.items.length > 0) {
          block.items.forEach((item, idx) => {
            if (item.trim()) md += `${idx + 1}. ${item.trim()}\n`;
          });
          md += `\n`;
        }
        break;

      case 'table':
        if (block.tableHeaders && block.tableHeaders.length > 0 && block.tableRows) {
          md += `| ${block.tableHeaders.join(' | ')} |\n`;
          md += `| ${block.tableHeaders.map(() => '---').join(' | ')} |\n`;
          block.tableRows.forEach((row) => {
            md += `| ${row.join(' | ')} |\n`;
          });
          md += `\n`;
        }
        break;

      case 'highlight':
        if (block.content?.trim()) {
          md += `> **[${block.highlightType || 'Szakmai tipp'}] ${block.highlightTitle || ''}**\n> ${block.content.trim()}\n\n`;
        }
        break;

      case 'warning':
        if (block.content?.trim()) {
          const badge =
            block.warningType === 'safety' ? '🛑 BIZTONSÁG' :
            block.warningType === 'specialist' ? '⚡ SZAKEMBER' :
            block.warningType === 'technical' ? '📌 MŰSZAKI FELTÉTEL' : '⚠️ FIGYELEM';
          md += `> **${badge}**: ${block.content.trim()}\n\n`;
        }
        break;

      case 'checklist':
        if (block.checkItems && block.checkItems.length > 0) {
          block.checkItems.forEach((ci) => {
            if (typeof ci?.text === 'string' && ci.text.trim()) md += `- [ ] ${ci.text.trim()}\n`;
          });
          md += `\n`;
        }
        break;

      case 'calculation':
        if (block.calcInput || block.calcFormula || block.calcResult) {
          md += `### Anyagszükséglet / Számítási Példa\n\n`;
          if (block.calcInput) md += `- **Kiinduló adatok:** ${block.calcInput}\n`;
          if (block.calcFormula) md += `- **Képlet:** \`${block.calcFormula}\`\n`;
          if (block.calcProcess) md += `- **Számítás:** ${block.calcProcess}\n`;
          if (block.calcResult) md += `- **Eredmény:** **${block.calcResult}**\n`;
          if (block.calcNote) md += `- **Megjegyzés:** ${block.calcNote}\n`;
          md += `\n`;
        }
        break;

      case 'divider':
        md += `---\n\n`;
        break;
    }
  });

  const payload = JSON.stringify({ blocks, seo, sources: sources || [] });
  md += `\n\n[EPITOTUDAS_BLOCKS_DATA:${payload}]`;
  return md;
}

// eslint-disable-next-line react-refresh/only-export-components
export function parseBlocksFromContent(content: string): { blocks: ContentBlock[]; seo: GuideSEOData; sources: ArticleSource[] } {
  if (!content) {
    return { blocks: [], seo: { ...DEFAULT_SEO }, sources: [] };
  }

  // 1. Try parsing modern EPITOTUDAS_BLOCKS_DATA
  const blocksMatch = content.match(/\[EPITOTUDAS_BLOCKS_DATA:(.*)\]$/s);
  if (blocksMatch) {
    try {
      const parsed = JSON.parse(blocksMatch[1]);
      const normalizedBlocks = Array.isArray(parsed.blocks)
        ? (parsed.blocks as ContentBlock[]).map((blk) => {
            if (blk && blk.type === 'image_hotspot') {
              return { ...blk, hotspots: normalizeHotspots(blk.hotspots) };
            }
            if (blk && blk.type === 'model_3d') {
              return normalizeModel3DBlock(blk);
            }
            return blk;
          })
        : [];
      return {
        blocks: normalizedBlocks,
        seo: parsed.seo || { ...DEFAULT_SEO },
        sources: Array.isArray(parsed.sources) ? parsed.sources : [],
      };
    } catch (e) {
      console.error('EPITOTUDAS_BLOCKS_DATA parse error:', e);
    }
  }

  // 2. Try parsing legacy EPITOTUDAS_GUIDE_DATA for backward compatibility
  const legacyMatch = content.match(/\[EPITOTUDAS_GUIDE_DATA:(.*)\]$/s);
  if (legacyMatch) {
    try {
      interface LegacyGuideData {
        introduction?: string;
        warnings?: Array<{ type?: ContentBlock['warningType']; text?: string }>;
        workflow?: Array<{ title?: string }>;
        materials?: Array<{ name?: string; sizeType?: string; unit?: string; note?: string }>;
        tools?: Array<{ category?: string; name?: string; note?: string }>;
        safety?: Array<{ hazardName?: string; hazardType?: string; prevention?: string; explanation?: string }>;
        steps?: Array<{
          title?: string;
          whatWeDo?: string;
          howWeDo?: string;
          whatToWatch?: string;
          commonMistake?: string;
          verification?: string;
          imageUrl?: string;
          imageAlt?: string;
          imageCaption?: string;
          imagePrompt?: string;
        }>;
        techData?: Array<{ element?: string; value?: string; unit?: string; valueType?: string; note?: string }>;
        mistakes?: Array<{ mistake?: string; whyProblem?: string; prevention?: string; fix?: string }>;
        highlights?: Array<{ type?: ContentBlock['highlightType']; title?: string; content?: string }>;
        checklist?: Array<{ id?: string; text?: string }>;
        calculation?: { inputData?: string; formula?: string; calculation?: string; result?: string; note?: string };
        summary?: string;
        seo?: Partial<GuideSEOData>;
      }
      const g = JSON.parse(legacyMatch[1]) as LegacyGuideData;
      const blocks: ContentBlock[] = [];

      if (g.introduction?.trim()) {
        blocks.push({ id: 'legacy_intro', type: 'text', content: g.introduction.trim() });
      }

      if (g.warnings && g.warnings.length > 0) {
        g.warnings.forEach((w, idx: number) => {
          blocks.push({
            id: `legacy_warn_${idx}`,
            type: 'warning',
            warningType: w.type || 'warning',
            content: w.text || '',
          });
        });
      }

      if (g.workflow && g.workflow.length > 0) {
        blocks.push({ id: 'legacy_wf_title', type: 'heading', level: 'h2', content: 'A Munkafolyamat Áttekintése' });
        blocks.push({
          id: 'legacy_wf_list',
          type: 'numbered_list',
          items: g.workflow.map((item) => item.title || ''),
        });
      }

      if (g.materials && g.materials.length > 0) {
        blocks.push({ id: 'legacy_mat_title', type: 'heading', level: 'h2', content: 'Szükséges Anyagok' });
        blocks.push({
          id: 'legacy_mat_table',
          type: 'table',
          tableHeaders: ['Anyag', 'Méret / Típus', 'Egység', 'Megjegyzés'],
          tableRows: g.materials.map((m) => [m.name || '', m.sizeType || '', m.unit || '', m.note || '']),
        });
      }

      if (g.tools && g.tools.length > 0) {
        blocks.push({ id: 'legacy_tool_title', type: 'heading', level: 'h2', content: 'Szükséges Szerszámok' });
        blocks.push({
          id: 'legacy_tool_list',
          type: 'list',
          items: g.tools.map((t) => `[${t.category || 'Szerszám'}] ${t.name || ''}${t.note ? `: ${t.note}` : ''}`),
        });
      }

      if (g.safety && g.safety.length > 0) {
        blocks.push({ id: 'legacy_safe_title', type: 'heading', level: 'h2', content: 'Munkavédelem & Biztonság' });
        g.safety.forEach((s, idx: number) => {
          blocks.push({
            id: `legacy_safe_${idx}`,
            type: 'warning',
            warningType: 'safety',
            content: `${s.hazardName || ''} (${s.hazardType || ''}): ${s.prevention || s.explanation || ''}`,
          });
        });
      }

      if (g.steps && g.steps.length > 0) {
        blocks.push({ id: 'legacy_steps_title', type: 'heading', level: 'h2', content: 'Lépésenkénti Kivitelezés' });
        g.steps.forEach((st, idx: number) => {
          blocks.push({
            id: `legacy_step_h_${idx}`,
            type: 'heading',
            level: 'h3',
            content: `${idx + 1}. Lépés: ${st.title || ''}`,
          });
          const textContent = [
            st.whatWeDo ? `**Mit csinálunk?**\n${st.whatWeDo}` : '',
            st.howWeDo ? `**Hogyan csináljuk?**\n${st.howWeDo}` : '',
            st.whatToWatch ? `**Mire figyelj?**\n${st.whatToWatch}` : '',
            st.commonMistake ? `**Gyakori hiba:**\n${st.commonMistake}` : '',
            st.verification ? `**Ellenőrzés:**\n${st.verification}` : '',
          ].filter(Boolean).join('\n\n');

          if (textContent) {
            blocks.push({ id: `legacy_step_txt_${idx}`, type: 'text', content: textContent });
          }

          if (st.imageUrl) {
            blocks.push({
              id: `legacy_step_img_${idx}`,
              type: 'image',
              imageUrl: st.imageUrl,
              imageAlt: st.imageAlt || '',
              imageCaption: st.imageCaption || '',
              imagePrompt: st.imagePrompt || '',
            });
          }
        });
      }

      if (g.techData && g.techData.length > 0) {
        blocks.push({ id: 'legacy_tech_title', type: 'heading', level: 'h2', content: 'Méretek és Műszaki Adatok' });
        blocks.push({
          id: 'legacy_tech_table',
          type: 'table',
          tableHeaders: ['Elem / Művelet', 'Érték', 'Egység', 'Típus', 'Megjegyzés'],
          tableRows: g.techData.map((td) => [td.element || '', td.value || '', td.unit || '', td.valueType || '', td.note || '']),
        });
      }

      if (g.mistakes && g.mistakes.length > 0) {
        blocks.push({ id: 'legacy_mistakes_title', type: 'heading', level: 'h2', content: 'Gyakori Hibák' });
        g.mistakes.forEach((m, idx: number) => {
          blocks.push({
            id: `legacy_mistake_${idx}`,
            type: 'highlight',
            highlightType: 'Figyelem',
            highlightTitle: m.mistake || 'Gyakori hiba',
            content: `Miért probléma: ${m.whyProblem || ''}\nMegelőzés: ${m.prevention || ''}\nJavítás: ${m.fix || ''}`,
          });
        });
      }

      if (g.highlights && g.highlights.length > 0) {
        g.highlights.forEach((h, idx: number) => {
          blocks.push({
            id: `legacy_hl_${idx}`,
            type: 'highlight',
            highlightType: h.type || 'Szakmai tipp',
            highlightTitle: h.title || '',
            content: h.content || '',
          });
        });
      }

      if (g.checklist && g.checklist.length > 0) {
        blocks.push({ id: 'legacy_chk_title', type: 'heading', level: 'h2', content: 'Minőségellenőrző Lista' });
        blocks.push({
          id: 'legacy_chk_list',
          type: 'checklist',
          checkItems: g.checklist.map((c) => ({ id: c.id || Date.now().toString(), text: c.text || '' })),
        });
      }

      if (g.calculation && (g.calculation.inputData || g.calculation.formula || g.calculation.result)) {
        blocks.push({
          id: 'legacy_calc',
          type: 'calculation',
          calcInput: g.calculation.inputData || '',
          calcFormula: g.calculation.formula || '',
          calcProcess: g.calculation.calculation || '',
          calcResult: g.calculation.result || '',
          calcNote: g.calculation.note || '',
        });
      }

      if (g.summary?.trim()) {
        blocks.push({ id: 'legacy_summary_title', type: 'heading', level: 'h2', content: 'Összefoglalás' });
        blocks.push({ id: 'legacy_summary', type: 'text', content: g.summary.trim() });
      }

      const seo: GuideSEOData = g.seo ? { ...DEFAULT_SEO, ...g.seo } : { ...DEFAULT_SEO };
      return { blocks, seo, sources: [] };
    } catch (e) {
      console.error('Legacy guide parse error:', e);
    }
  }

  // 3. Fallback: Parse plain markdown text into basic text/heading blocks
  const cleanedText = content.replace(/\[EPITOTUDAS_.*\]$/s, '').trim();
  if (!cleanedText) return { blocks: [], seo: { ...DEFAULT_SEO }, sources: [] };

  const paragraphs = cleanedText.split(/\n\n+/);
  const blocks: ContentBlock[] = paragraphs.map((p, idx) => {
    if (/^##\s+/.test(p)) {
      return { id: `p_h2_${idx}`, type: 'heading', level: 'h2', content: p.replace(/^##\s+/, '') };
    }
    if (/^###\s+/.test(p)) {
      return { id: `p_h3_${idx}`, type: 'heading', level: 'h3', content: p.replace(/^###\s+/, '') };
    }
    const imgMatch = p.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)\s*(?:\n\*(.*)\*)?/);
    if (imgMatch) {
      return {
        id: `p_img_${idx}`,
        type: 'image',
        imageAlt: imgMatch[1],
        imageUrl: imgMatch[2],
        imageCaption: imgMatch[3] || '',
      };
    }
    return { id: `p_txt_${idx}`, type: 'text', content: p };
  });

  return { blocks, seo: { ...DEFAULT_SEO }, sources: [] };
}

// ----------------------------------------------------------------------
// STARTER TEMPLATES
// ----------------------------------------------------------------------

const STARTER_TEMPLATES: Record<
  string,
  { name: string; icon: string; description: string; getBlocks: () => ContentBlock[] }
> = {
  step_by_step: {
    name: 'Lépésről lépésre útmutató',
    icon: '🏗️',
    description: 'Kivitelezési útmutató anyag- és szerszámlistával, műveleti lépésekkel és ellenőrzőlistával.',
    getBlocks: () => [
      {
        id: 'b1',
        type: 'text',
        content: 'Rövid bevezetés: mutasd be a kivitelezés célját, a várt eredményt és a szükséges előfeltételeket.',
      },
      { id: 'b2', type: 'heading', level: 'h2', content: 'Szükséges Anyagok' },
      {
        id: 'b3',
        type: 'table',
        tableHeaders: ['Anyag megnevezése', 'Méret / Típus', 'Mennyiség / Egység', 'Megjegyzés'],
        tableRows: [
          ['Fő alapanyag', 'Standard méret', '10 m²', 'Első osztályú minőség'],
          ['Rögzítőelem', 'Standard csavar', '1 doboz', 'Gyártói ajánlásra'],
        ],
      },
      { id: 'b4', type: 'heading', level: 'h2', content: 'Szükséges Szerszámok' },
      {
        id: 'b5',
        type: 'list',
        items: [
          '[Mérőeszközök] Lézeres vízmérték és mérőszalag',
          '[Alapvető szerszámok] Kézi lemezvágó olló és szike',
          '[Gépek] Akkus csavarbehajtó mélységhatárolóval',
        ],
      },
      { id: 'b6', type: 'heading', level: 'h2', content: 'Munkavédelem & Biztonság' },
      {
        id: 'b7',
        type: 'warning',
        warningType: 'safety',
        content: 'Pormaszk (FFP2) és védőszemüveg viselése kötelező a vágási és csiszolási munkáknál!',
      },
      { id: 'b8', type: 'heading', level: 'h2', content: 'Lépésenkénti Kivitelezés' },
      { id: 'b9', type: 'heading', level: 'h3', content: '1. Lépés: Előkészítés és kitűzés' },
      {
        id: 'b10',
        type: 'text',
        content: 'Pontosan jelöld ki a nyomvonalat. Használj lézert vagy csapózsinórt a függőleges és vízszintes vonalak felrajzolásához.',
      },
      {
        id: 'b11',
        type: 'image',
        imageUrl: '',
        imageAlt: 'Kitűzés folyamata',
        imageCaption: 'Lézeres nyomvonal kitűzése a felületen',
        imagePrompt: 'Műszaki illusztráció: Építési felület lézeres kitűzése pontos méretekkel.',
      },
      { id: 'b12', type: 'heading', level: 'h3', content: '2. Lépés: Szerelés és rögzítés' },
      {
        id: 'b13',
        type: 'text',
        content: 'Rögzítsd az elemeket az előírt távolságok betartásával. Ügyelj rá, hogy a csavarfejek ne szakítsák át az anyagot.',
      },
      {
        id: 'b14',
        type: 'highlight',
        highlightType: 'Szakmai tipp',
        highlightTitle: 'Toldási szabály',
        content: 'Soha ne helyezz toldást ajtó- vagy ablaknyílások sarkához egy vonalban.',
      },
      { id: 'b15', type: 'heading', level: 'h2', content: 'Minőségellenőrző Lista' },
      {
        id: 'b16',
        type: 'checklist',
        checkItems: [
          { id: 'c1', text: 'A kitűzés pontos és függőleges' },
          { id: 'c2', text: 'A rögzítések szilárdak' },
          { id: 'c3', text: 'Az eltolt hézagolás szabályos' },
        ],
      },
      { id: 'b17', type: 'heading', level: 'h2', content: 'Összefoglalás' },
      {
        id: 'b18',
        type: 'text',
        content: 'A szakszerűen elvégzett munka szavatolja a tartósságot és a jó hangszigetelést.',
      },
    ],
  },
  concept_explainer: {
    name: 'Fogalommagyarázó / Szakmai cikk',
    icon: '💡',
    description: 'Építőipari szakkifejezések, technológiák és szabványok közérthető magyarázata.',
    getBlocks: () => [
      {
        id: 'b1',
        type: 'text',
        content: 'Bevezető: miért fontos ez a fogalom vagy technológia az építőiparban?',
      },
      { id: 'b2', type: 'heading', level: 'h2', content: 'Mi ez a technológia és mi a lényege?' },
      {
        id: 'b3',
        type: 'text',
        content: 'Írd le a pontos szakmai meghatározást, működési elvet és a történeti/szabványi hátteret.',
      },
      { id: 'b4', type: 'heading', level: 'h2', content: 'Hol és mikor alkalmazzák?' },
      {
        id: 'b5',
        type: 'text',
        content: 'Részletezd a tipikus építőipari alkalmazási területeket és a leggyakoribb épülettípusokat.',
      },
      {
        id: 'b6',
        type: 'highlight',
        highlightType: 'Jó tudni',
        highlightTitle: 'Fontos megkülönböztetés',
        content: 'Ne keverjük össze a rokon technológiákkal – a fő különbség az anyagösszetételben van.',
      },
      { id: 'b7', type: 'heading', level: 'h2', content: 'Főbb előnyök és hátrányok' },
      {
        id: 'b8',
        type: 'table',
        tableHeaders: ['Jellemző', 'Előnyök', 'Kihívások / Hátrányok'],
        tableRows: [
          ['Gyorsaság', 'Szárazépítés, azonnal folytatható', 'Környezeti páratartalomra érzékeny'],
          ['Költség', 'Gazdaságos anyagszükséglet', 'Szakszerű beépítést igényel'],
        ],
      },
      { id: 'b9', type: 'heading', level: 'h2', content: 'Összefoglalás' },
      { id: 'b10', type: 'text', content: 'Összegzés a legfontosabb szakmai tanulságokról.' },
    ],
  },
  material_overview: {
    name: 'Anyag- és technológiaismertető',
    icon: '🧱',
    description: 'Építőanyagok műszaki paraméterei, típusai, beépítési szabályai.',
    getBlocks: () => [
      {
        id: 'b1',
        type: 'text',
        content: 'Bevezetés az építőanyag világába: mire való, milyen szabványoknak felel meg.',
      },
      { id: 'b2', type: 'heading', level: 'h2', content: 'Anyagjellemzők és Típusok' },
      {
        id: 'b3',
        type: 'table',
        tableHeaders: ['Típus', 'Vastagság / Méret', 'Alkalmazási terület', 'Műszaki jellemző'],
        tableRows: [
          ['Normál (RB)', '12.5 mm', 'Beltéri válaszfalak', 'Standard száraz környezet'],
          ['Impregnált (RBI)', '12.5 mm', 'Vizes helyiségek', 'Fokozott páratűrés'],
        ],
      },
      { id: 'b4', type: 'heading', level: 'h2', content: 'Alkalmazási és Beépítési Szabályok' },
      {
        id: 'b5',
        type: 'text',
        content: 'A tárolási, szállítási és beépítési előírások betartása elengedhetetlen a szavatossághoz.',
      },
      {
        id: 'b6',
        type: 'warning',
        warningType: 'technical',
        content: 'Mindig fagymentes, száraz helyen tárolandó a beépítés előtt!',
      },
      { id: 'b7', type: 'heading', level: 'h2', content: 'Összefoglalás' },
      { id: 'b8', type: 'text', content: 'Összefoglaló tanácsok az anyagválasztáshoz.' },
    ],
  },
  comparison: {
    name: 'Összehasonlító cikk',
    icon: '⚖️',
    description: 'Két vagy több építőipari megoldás, anyag vagy technológia összevetése.',
    getBlocks: () => [
      {
        id: 'b1',
        type: 'text',
        content: 'Melyik a jobb választás a feladatra? Ebben a cikkben összehasonlítjuk az A és B opciót.',
      },
      { id: 'b2', type: 'heading', level: 'h2', content: 'Mikor melyik megoldást válasszuk?' },
      {
        id: 'b3',
        type: 'table',
        tableHeaders: ['Szempont', 'A Opció', 'B Opció'],
        tableRows: [
          ['Beépítési idő', 'Gyors', 'Lassabb'],
          ['Hangszigetelés', 'Közepes', 'Kiváló'],
          ['Árfekvés', 'Kedvezőbb', 'Magasabb'],
        ],
      },
      {
        id: 'b4',
        type: 'highlight',
        highlightType: 'Szakmai tipp',
        highlightTitle: 'Döntési javaslat',
        content: 'Nagyobb terhelésnél a B opciót, normál beltéri használatra az A opciót ajánljuk.',
      },
      { id: 'b5', type: 'heading', level: 'h2', content: 'Összefoglalás' },
      { id: 'b6', type: 'text', content: 'Végső konklúzió és döntési segítség.' },
    ],
  },
  blank: {
    name: 'Üres cikk',
    icon: '📄',
    description: 'Tiszta lap, teljesen szabadon felépíthető tartalom.',
    getBlocks: () => [
      { id: 'b1', type: 'heading', level: 'h2', content: 'Bevezetés' },
      { id: 'b2', type: 'text', content: 'Kezdd el írni a cikk tartalmát...' },
    ],
  },
};

// ----------------------------------------------------------------------
// MAIN COMPONENT
// ----------------------------------------------------------------------

export type TextFormatAction =
  | 'bold'
  | 'italic'
  | 'strike'
  | 'link'
  | 'bullet'
  | 'numbered'
  | 'quote';

export function applyMarkdownFormatting(
  value: string,
  start: number,
  end: number,
  action: TextFormatAction,
  linkUrl?: string
): { nextValue: string; nextStart: number; nextEnd: number } {
  const safeStart = Math.max(0, Math.min(start, value.length));
  const safeEnd = Math.max(safeStart, Math.min(end, value.length));

  if (action === 'bold' || action === 'italic' || action === 'strike') {
    const map = {
      bold: { prefix: '**', suffix: '**', placeholder: 'félkövér szöveg' },
      italic: { prefix: '*', suffix: '*', placeholder: 'dőlt szöveg' },
      strike: { prefix: '~~', suffix: '~~', placeholder: 'áthúzott szöveg' },
    }[action];

    if (safeStart !== safeEnd) {
      const selected = value.slice(safeStart, safeEnd);
      const before = value.slice(Math.max(0, safeStart - map.prefix.length), safeStart);
      const after = value.slice(safeEnd, safeEnd + map.suffix.length);
      if (before === map.prefix && after === map.suffix) {
        return {
          nextValue:
            value.slice(0, safeStart - map.prefix.length) +
            selected +
            value.slice(safeEnd + map.suffix.length),
          nextStart: safeStart - map.prefix.length,
          nextEnd: safeEnd - map.prefix.length,
        };
      }
      return {
        nextValue: value.slice(0, safeStart) + map.prefix + selected + map.suffix + value.slice(safeEnd),
        nextStart: safeStart + map.prefix.length,
        nextEnd: safeEnd + map.prefix.length,
      };
    }

    const nextValue =
      value.slice(0, safeStart) + map.prefix + map.placeholder + map.suffix + value.slice(safeEnd);
    return {
      nextValue,
      nextStart: safeStart + map.prefix.length,
      nextEnd: safeStart + map.prefix.length + map.placeholder.length,
    };
  }

  if (action === 'link') {
    const cleanUrl = (linkUrl || 'https://').trim() || 'https://';
    const label = safeStart !== safeEnd ? value.slice(safeStart, safeEnd) : 'hivatkozás';
    const nextValue =
      value.slice(0, safeStart) + `[${label}](${cleanUrl})` + value.slice(safeEnd);
    return {
      nextValue,
      nextStart: safeStart + 1,
      nextEnd: safeStart + 1 + label.length,
    };
  }

  const lineStart = safeStart === 0 ? 0 : value.lastIndexOf('\n', safeStart - 1) + 1;
  const rawLineEnd = value.indexOf('\n', safeEnd);
  const lineEnd = rawLineEnd === -1 ? value.length : rawLineEnd;
  const blockSlice = value.slice(lineStart, lineEnd);
  const lines = blockSlice.split('\n');

  const checkRegex =
    action === 'bullet'
      ? /^[-*]\s+/
      : action === 'numbered'
      ? /^\d+\.\s+/
      : /^>\s?/;

  const nonEmptyLines = lines.filter((l) => l.trim().length > 0);
  const allMatched =
    nonEmptyLines.length > 0 && nonEmptyLines.every((l) => checkRegex.test(l));

  let numberedIdx = 1;
  const nextLines = lines.map((line) => {
    if (allMatched) {
      return line.replace(checkRegex, '');
    }
    if (line.trim().length === 0 && lines.length > 1) {
      return line;
    }
    const stripped = line.replace(/^([-*]\s+|\d+\.\s+|>\s?)/, '');
    if (action === 'bullet') return `- ${stripped}`;
    if (action === 'numbered') return `${numberedIdx++}. ${stripped}`;
    return `> ${stripped}`;
  });

  const replaced = nextLines.join('\n');
  const nextValue = value.slice(0, lineStart) + replaced + value.slice(lineEnd);
  return {
    nextValue,
    nextStart: lineStart,
    nextEnd: lineStart + replaced.length,
  };
}

const UnderlineMark = Mark.create({
  name: 'underline',
  parseHTML() {
    return [
      { tag: 'u' },
      {
        style: 'text-decoration',
        getAttrs: (value) => (value === 'underline' ? {} : false),
      },
    ];
  },
  renderHTML({ HTMLAttributes }) {
    return ['u', mergeAttributes(HTMLAttributes), 0];
  },
  addStorage() {
    return {
      markdown: {
        serialize: {
          open: '<u>',
          close: '</u>',
          mixable: true,
          expelEnclosingWhitespace: true,
        },
        parse: {},
      },
    };
  },
});

function getMarkdownFromTiptap(editor: Editor | null): string {
  if (!editor) return '';
  const storage = editor.storage as unknown as { markdown?: { getMarkdown?: () => string } };
  if (storage?.markdown?.getMarkdown) {
    return storage.markdown.getMarkdown();
  }
  return editor.getText();
}

interface TextBlockWysiwygEditorProps {
  block: ContentBlock;
  isActive: boolean;
  placeholder: string;
  fieldStyle: React.CSSProperties;
  borderColor: string;
  accentColor: string;
  mutedTextColor: string;
  onActivate: (blockId: string, editor: Editor) => void;
  onRegisterEditor: (blockId: string, editor: Editor | null) => void;
  onSelectionTick: () => void;
  onChange: (markdown: string) => void;
}

function TextBlockWysiwygEditor({
  block,
  isActive,
  placeholder,
  fieldStyle,
  borderColor,
  accentColor,
  mutedTextColor,
  onActivate,
  onRegisterEditor,
  onSelectionTick,
  onChange,
}: TextBlockWysiwygEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3, 4] },
        codeBlock: false,
        code: false,
        horizontalRule: false,
      }),
      UnderlineMark,
      Link.configure({
        openOnClick: false,
        autolink: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
          class: 'underline underline-offset-2 font-medium',
        },
        validate: (href) =>
          Boolean(sanitizeExternalUrl(href, { allowAutoHttps: true, allowRelative: true })),
      }),
      Placeholder.configure({
        placeholder,
      }),
      Markdown.configure({
        html: true,
        tightLists: true,
        bulletListMarker: '-',
        transformPastedText: true,
        transformCopiedText: true,
      }),
    ],
    content: block.content || '',
    editorProps: {
      attributes: {
        'aria-label': placeholder,
        class: 'w-full px-3.5 py-2.5 min-h-[110px] leading-relaxed focus:outline-none break-words',
      },
    },
    onFocus: ({ editor: ed }) => {
      onActivate(block.id, ed);
      onSelectionTick();
    },
    onSelectionUpdate: () => {
      onSelectionTick();
    },
    onUpdate: ({ editor: ed }) => {
      const md = getMarkdownFromTiptap(ed);
      onChange(md);
      onSelectionTick();
    },
  });

  useEffect(() => {
    onRegisterEditor(block.id, editor);
    return () => {
      onRegisterEditor(block.id, null);
    };
  }, [block.id, editor, onRegisterEditor]);

  useEffect(() => {
    if (!editor) return;
    const incoming = block.content || '';
    const current = getMarkdownFromTiptap(editor);
    if (incoming !== current) {
      editor.commands.setContent(incoming, false);
    }
  }, [editor, block.content]);

  const alignClass =
    block.textAlign === 'center'
      ? 'text-center'
      : block.textAlign === 'right'
      ? 'text-right'
      : block.textAlign === 'justify'
      ? 'text-justify'
      : 'text-left';
  const sizeClass =
    block.fontSize === 'sm'
      ? 'text-sm md:text-base'
      : block.fontSize === 'lg'
      ? 'text-lg md:text-xl'
      : block.fontSize === 'xl'
      ? 'text-xl md:text-2xl'
      : 'text-base md:text-lg';
  const fontClass =
    block.fontFamily === 'serif'
      ? 'font-serif'
      : block.fontFamily === 'mono'
      ? 'font-mono'
      : 'font-sans';
  const indentClass =
    block.indent === 2 ? 'pl-8' : block.indent === 1 ? 'pl-4' : '';

  return (
    <div
      style={{
        ...fieldStyle,
        borderColor: isActive ? accentColor : borderColor,
      }}
      className={`et-admin-input w-full overflow-hidden transition-colors ${sizeClass} ${fontClass} ${alignClass} ${indentClass}`}
    >
      <div
        style={{ ['--et-placeholder-color' as string]: mutedTextColor }}
        className={[
          'w-full',
          '[&_.ProseMirror]:outline-none',
          '[&_.ProseMirror_h2]:text-2xl [&_.ProseMirror_h2]:font-extrabold [&_.ProseMirror_h2]:mt-3 [&_.ProseMirror_h2]:mb-1.5',
          '[&_.ProseMirror_h3]:text-xl [&_.ProseMirror_h3]:font-bold [&_.ProseMirror_h3]:mt-2.5 [&_.ProseMirror_h3]:mb-1',
          '[&_.ProseMirror_h4]:text-lg [&_.ProseMirror_h4]:font-semibold [&_.ProseMirror_h4]:mt-2 [&_.ProseMirror_h4]:mb-1',
          '[&_.ProseMirror_p]:my-1.5',
          '[&_.ProseMirror_ul]:list-disc [&_.ProseMirror_ul]:pl-6 [&_.ProseMirror_ul]:my-2',
          '[&_.ProseMirror_ol]:list-decimal [&_.ProseMirror_ol]:pl-6 [&_.ProseMirror_ol]:my-2',
          '[&_.ProseMirror_blockquote]:border-l-4 [&_.ProseMirror_blockquote]:pl-3.5 [&_.ProseMirror_blockquote]:py-1 [&_.ProseMirror_blockquote]:my-2 [&_.ProseMirror_blockquote]:italic [&_.ProseMirror_blockquote]:opacity-90',
          '[&_.ProseMirror_strong]:font-bold',
          '[&_.ProseMirror_em]:italic',
          '[&_.ProseMirror_u]:underline',
          '[&_.ProseMirror_s]:line-through',
          '[&_.ProseMirror_a]:underline',
          '[&_.ProseMirror_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]',
          '[&_.ProseMirror_p.is-editor-empty:first-child::before]:opacity-55',
          '[&_.ProseMirror_p.is-editor-empty:first-child::before]:float-left',
          '[&_.ProseMirror_p.is-editor-empty:first-child::before]:h-0',
          '[&_.ProseMirror_p.is-editor-empty:first-child::before]:pointer-events-none',
        ].join(' ')}
      >
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function UniversalMapBlockEditor({
  block,
  fieldStyle,
  textColor,
  mutedTextColor,
  cardBorder,
  onPatch,
}: {
  block: ContentBlock;
  fieldStyle: React.CSSProperties;
  textColor: string;
  mutedTextColor: string;
  cardBorder: string;
  onPatch: (patch: Partial<ContentBlock>) => void;
}) {
  const effectiveMode: 'custom' | 'tool_brands' =
    block.mapMode ?? (Array.isArray(block.mapMarkers) ? 'custom' : 'tool_brands');
  const markers: CustomMapMarker[] = Array.isArray(block.mapMarkers) ? block.mapMarkers : [];
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [samplePromptOpen, setSamplePromptOpen] = useState(false);

  const selectedMarker = markers.find((m) => m.id === selectedMarkerId) ?? null;
  const hasFilters =
    effectiveMode === 'tool_brands' ||
    markers.some((m) => Boolean(m.region) || Boolean(m.category) || Boolean(m.categories?.length));

  const updateMarker = (id: string, patch: Partial<CustomMapMarker>) => {
    onPatch({
      mapMode: 'custom',
      mapMarkers: markers.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    });
  };

  const removeMarker = (id: string) => {
    onPatch({
      mapMode: 'custom',
      mapMarkers: markers.filter((m) => m.id !== id),
    });
    if (selectedMarkerId === id) {
      setSelectedMarkerId(null);
    }
  };

  const handleLoadToolBrandsSample = (strategy: 'replace' | 'append') => {
    const sample = buildToolBrandsSampleMarkers();
    if (strategy === 'replace') {
      onPatch({
        mapMode: 'custom',
        mapMarkers: sample,
        title: block.title?.trim() || 'A világ szerszámgyártóinak interaktív térképe',
        description:
          block.description ||
          'Fedezd fel a világ vezető kézi- és elektromos szerszámgyártóit székhelyük szerint! Nagyíts rá az ipari központokra a márkák szétválasztásához.',
      });
      setSelectedMarkerId(null);
    } else {
      const existingIds = new Set(markers.map((m) => m.id));
      const appended = sample.map((m) =>
        existingIds.has(m.id)
          ? { ...m, id: `${m.id}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}` }
          : m,
      );
      onPatch({
        mapMode: 'custom',
        mapMarkers: [...markers, ...appended],
      });
    }
    setSamplePromptOpen(false);
  };

  const safeSelectedImg = selectedMarker?.imageUrl
    ? sanitizeExternalUrl(selectedMarker.imageUrl, { allowAutoHttps: true, allowRelative: true })
    : null;
  const hasInvalidWebsite = Boolean(
    selectedMarker?.website?.trim() &&
      !sanitizeExternalUrl(selectedMarker.website, { allowAutoHttps: true }),
  );
  const hasInvalidRegistration = Boolean(
    selectedMarker?.markerType === 'event' &&
      selectedMarker.registrationUrl?.trim() &&
      !sanitizeExternalUrl(selectedMarker.registrationUrl, { allowAutoHttps: true }),
  );
  const isSelectedEvent = selectedMarker?.markerType === 'event';

  return (
    <div className="space-y-3 text-xs">
      <div className="p-3 rounded-xl border border-[#14b8a6]/30 bg-[#081e36] text-[#cbd5e1] flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-bold text-[#2dd4bf] mb-0.5">
            {effectiveMode === 'tool_brands'
              ? 'Régi Szerszámgyártó Világtérkép (71 márka, csak megjelenítés)'
              : `Univerzális interaktív térkép (${markers.length} jelölő)`}
          </div>
          <p className="text-[11px] opacity-85">
            {effectiveMode === 'tool_brands'
              ? 'Ez a korábban mentett térkép érintetlenül tovább működik. Szabad szerkesztéshez átalakíthatod egyéni jelölőkké.'
              : 'Kattints a térképre új jelölő felvételéhez, húzd el a jelölőt az áthelyezéshez, vagy tölts be egy mintatérképet.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (effectiveMode === 'custom' && markers.length === 0) {
                handleLoadToolBrandsSample('replace');
              } else {
                setSamplePromptOpen(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#14b8a6]/20 hover:bg-[#14b8a6]/30 text-[#5eead4] border border-[#14b8a6]/40 text-[11px] font-bold cursor-pointer transition-colors"
          >
            <Globe size={12} />
            <span>Mintatérkép betöltése</span>
          </button>
        </div>
      </div>

      {samplePromptOpen && (
        <div className="p-3 rounded-xl border border-amber-400/50 bg-amber-950/40 text-amber-100 space-y-2">
          <p className="text-[11px] font-semibold">
            {effectiveMode === 'tool_brands'
              ? 'Szerszámgyártók világtérképe (71 márka) betöltése szerkeszthető jelölőkként:'
              : `A térképen jelenleg ${markers.length} jelölő található. Mit tegyek a „Szerszámgyártók világtérképe (71 márka)” mintával?`}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {effectiveMode === 'custom' && markers.length > 0 && (
              <button
                type="button"
                onClick={() => handleLoadToolBrandsSample('append')}
                className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#397FE0] hover:bg-[#2E6EC8] text-white cursor-pointer"
              >
                Hozzáadás új jelölőkként
              </button>
            )}
            <button
              type="button"
              onClick={() => handleLoadToolBrandsSample('replace')}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-[#0f172a] cursor-pointer"
            >
              {effectiveMode === 'tool_brands'
                ? 'Átalakítás szerkeszthetővé (71 jelölő)'
                : `Jelenlegi ${markers.length} jelölő lecserélése`}
            </button>
            <button
              type="button"
              onClick={() => setSamplePromptOpen(false)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold border border-white/20 bg-white/10 hover:bg-white/20 text-white cursor-pointer"
            >
              Mégse
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
            Térkép címe
          </label>
          <input
            type="text"
            value={block.title || ''}
            onChange={(e) => onPatch({ title: e.target.value })}
            placeholder="Interaktív térkép"
            style={fieldStyle}
            className="w-full px-3 py-2 border rounded-lg text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
            Térképnézet
          </label>
          <select
            value={block.mapTileStyle || 'osm'}
            onChange={(e) => onPatch({ mapTileStyle: e.target.value as MapTileStyle })}
            style={fieldStyle}
            className="w-full px-3 py-2 border rounded-lg text-xs"
          >
            <option value="osm">Utcai (OSM)</option>
            <option value="topo">Domborzati</option>
            <option value="voyager">Letisztult</option>
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
            Kezdő nagyítás (2–18)
          </label>
          <input
            type="number"
            min={2}
            max={18}
            step={1}
            value={block.mapZoom ?? 2}
            onChange={(e) => {
              const raw = Number(e.target.value);
              const clamped = Number.isFinite(raw) ? Math.max(2, Math.min(18, Math.round(raw))) : 2;
              onPatch({ mapZoom: clamped });
            }}
            style={fieldStyle}
            className="w-full px-3 py-2 border rounded-lg text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
            Rövid leírás / útmutató a térkép felett
          </label>
          <textarea
            rows={2}
            value={block.description || ''}
            onChange={(e) => onPatch({ description: e.target.value })}
            style={fieldStyle}
            className="w-full px-3 py-2 border rounded-lg text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
            Térkép magassága (px)
          </label>
          <input
            type="number"
            min={380}
            max={900}
            step={20}
            value={block.mapHeight ?? 540}
            onChange={(e) => {
              const value = Number(e.target.value) || 540;
              onPatch({ mapHeight: value });
            }}
            style={fieldStyle}
            className="w-full px-3 py-2 border rounded-lg text-xs"
          />
        </div>
      </div>

      {hasFilters && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
              Alapértelmezett régió szűrő
            </label>
            <select
              value={block.mapRegion || 'all'}
              onChange={(e) => onPatch({ mapRegion: e.target.value })}
              style={fieldStyle}
              className="w-full px-3 py-2 border rounded-lg text-xs"
            >
              <option value="all">Összes régió (Világtérkép)</option>
              <option value="europe">Európa</option>
              <option value="north_america">Észak-Amerika</option>
              <option value="asia">Ázsia</option>
              <option value="other">Egyéb régiók</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
              Alapértelmezett kategória szűrő
            </label>
            <select
              value={block.mapCategory || 'all'}
              onChange={(e) => onPatch({ mapCategory: e.target.value })}
              style={fieldStyle}
              className="w-full px-3 py-2 border rounded-lg text-xs"
            >
              <option value="all">Mindegyik kategória</option>
              <option value="power_tools">Elektromos & akkus gépek</option>
              <option value="hand_tools">Kéziszerszámok</option>
              <option value="measuring_laser">Méréstechnika & lézer</option>
              <option value="garden_forestry">Kerti & erdészeti gépek</option>
              <option value="construction_heavy">Építőipari & nehézgépek</option>
              <option value="accessories_fasteners">Tartozékok & rögzítéstechnika</option>
            </select>
          </div>
        </div>
      )}

      {/* Embedded Interactive Map */}
      <React.Suspense
        fallback={
          <div className="rounded-2xl border border-[#14b8a6]/30 bg-[#081e36] p-8 text-center text-xs text-[#cbd5e1]">
            Interaktív térkép betöltése...
          </div>
        }
      >
        <LazyUniversalMap
          title={block.title || undefined}
          description={block.description}
          mapMode={effectiveMode}
          markers={markers}
          defaultTileStyle={block.mapTileStyle || 'osm'}
          defaultZoom={block.mapZoom ?? 2}
          defaultRegion={
            (block.mapRegion as 'all' | 'europe' | 'north_america' | 'asia' | 'other') || 'all'
          }
          defaultCategory={
            (block.mapCategory as
              | 'all'
              | 'power_tools'
              | 'hand_tools'
              | 'measuring_laser'
              | 'garden_forestry'
              | 'construction_heavy'
              | 'accessories_fasteners') || 'all'
          }
          heightPx={400}
          editable={effectiveMode === 'custom'}
          selectedMarkerId={selectedMarkerId}
          onSelectMarker={setSelectedMarkerId}
          onChangeMarkers={(nextMarkers) => onPatch({ mapMode: 'custom', mapMarkers: nextMarkers })}
        />
      </React.Suspense>

      {/* Selected Marker Editor */}
      {effectiveMode === 'custom' && selectedMarker && (
        <div
          className="rounded-xl border p-3 space-y-2.5"
          style={{ borderColor: '#14b8a6', backgroundColor: 'rgba(20,184,166,0.06)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-xs" style={{ color: textColor }}>
              {isSelectedEvent ? 'Esemény adatlapja' : 'Kijelölt helyszín adatlapja'}:{' '}
              {selectedMarker.name || 'Névtelen jelölő'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => removeMarker(selectedMarker.id)}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-red-500/15 hover:bg-red-500/25 text-red-400 cursor-pointer"
              >
                <Trash2 size={12} />
                <span>Törlés</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMarkerId(null)}
                className="p-1 rounded hover:bg-white/10 cursor-pointer"
                style={{ color: mutedTextColor }}
                aria-label="Szerkesztő bezárása"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold" style={{ color: textColor }}>
              Jelölő típusa:
            </span>
            <button
              type="button"
              onClick={() => updateMarker(selectedMarker.id, { markerType: 'location' })}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                !isSelectedEvent
                  ? 'bg-[#14b8a6] text-[#042f2e] border-[#2dd4bf]'
                  : 'bg-white/5 border-white/15 hover:bg-white/10'
              }`}
              style={isSelectedEvent ? { color: textColor } : undefined}
            >
              Egyszerű helyszín
            </button>
            <button
              type="button"
              onClick={() => updateMarker(selectedMarker.id, { markerType: 'event' })}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                isSelectedEvent
                  ? 'bg-[#7c3aed] text-white border-[#a78bfa]'
                  : 'bg-white/5 border-white/15 hover:bg-white/10'
              }`}
              style={!isSelectedEvent ? { color: textColor } : undefined}
            >
              Esemény
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                {isSelectedEvent ? 'Esemény címe' : 'Megnevezés'}
              </label>
              <input
                type="text"
                value={selectedMarker.name}
                onChange={(e) => updateMarker(selectedMarker.id, { name: e.target.value })}
                placeholder={isSelectedEvent ? 'pl. Építőipari szakmai nap' : 'pl. Fő telephely'}
                style={fieldStyle}
                className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                Helyszín neve (opcionális)
              </label>
              <input
                type="text"
                value={selectedMarker.locationName || ''}
                onChange={(e) => updateMarker(selectedMarker.id, { locationName: e.target.value })}
                placeholder="pl. Pécs, Kodály Központ"
                style={fieldStyle}
                className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
              />
            </div>
          </div>

          {isSelectedEvent && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-2.5 rounded-lg border border-[#7c3aed]/35 bg-[#7c3aed]/10">
              <div>
                <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                  Esemény dátuma
                </label>
                <input
                  type="date"
                  value={selectedMarker.eventDate || ''}
                  onChange={(e) => updateMarker(selectedMarker.id, { eventDate: e.target.value })}
                  style={fieldStyle}
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                  Kezdési időpont
                </label>
                <input
                  type="time"
                  value={selectedMarker.startTime || ''}
                  onChange={(e) => updateMarker(selectedMarker.id, { startTime: e.target.value })}
                  style={fieldStyle}
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                  Befejezési időpont (opcionális)
                </label>
                <input
                  type="time"
                  value={selectedMarker.endTime || ''}
                  onChange={(e) => updateMarker(selectedMarker.id, { endTime: e.target.value })}
                  style={fieldStyle}
                  className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                Földrajzi szélesség (lat)
              </label>
              <input
                type="number"
                step="0.0001"
                min={-90}
                max={90}
                value={selectedMarker.lat}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= -90 && val <= 90) {
                    updateMarker(selectedMarker.id, { lat: val });
                  }
                }}
                style={fieldStyle}
                className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                Földrajzi hosszúság (lng)
              </label>
              <input
                type="number"
                step="0.0001"
                min={-180}
                max={180}
                value={selectedMarker.lng}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val) && val >= -180 && val <= 180) {
                    updateMarker(selectedMarker.id, { lng: val });
                  }
                }}
                style={fieldStyle}
                className="w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
              Rövid leírás (opcionális)
            </label>
            <input
              type="text"
              value={selectedMarker.shortDescription || ''}
              onChange={(e) => updateMarker(selectedMarker.id, { shortDescription: e.target.value })}
              placeholder="Egy mondatos összefoglaló..."
              style={fieldStyle}
              className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
              Részletes leírás (opcionális)
            </label>
            <textarea
              rows={2}
              value={selectedMarker.description || ''}
              onChange={(e) => updateMarker(selectedMarker.id, { description: e.target.value })}
              placeholder="Részletes szakmai leírás..."
              style={fieldStyle}
              className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                {isSelectedEvent ? 'Kép vagy plakát URL (opcionális)' : 'Kép URL (opcionális)'}
              </label>
              <input
                type="text"
                value={selectedMarker.imageUrl || ''}
                onChange={(e) => updateMarker(selectedMarker.id, { imageUrl: e.target.value })}
                placeholder="https://... vagy /images/..."
                style={fieldStyle}
                className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
              />
              {safeSelectedImg && (
                <img
                  src={safeSelectedImg}
                  alt={selectedMarker.name}
                  className="mt-1.5 h-16 w-28 object-cover rounded border border-white/15"
                />
              )}
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                Külső weboldal URL (opcionális)
              </label>
              <input
                type="text"
                value={selectedMarker.website || ''}
                onChange={(e) => updateMarker(selectedMarker.id, { website: e.target.value })}
                placeholder="https://pelda.hu"
                style={fieldStyle}
                className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
              />
              {hasInvalidWebsite && (
                <p className="mt-1 text-[10px] text-amber-400">
                  Csak érvényes http:// vagy https:// weboldalcím adható meg.
                </p>
              )}
            </div>
          </div>

          {isSelectedEvent && (
            <div>
              <label className="block text-[11px] font-bold mb-1" style={{ color: textColor }}>
                Regisztrációs hivatkozás URL (opcionális)
              </label>
              <input
                type="text"
                value={selectedMarker.registrationUrl || ''}
                onChange={(e) => updateMarker(selectedMarker.id, { registrationUrl: e.target.value })}
                placeholder="https://pelda.hu/regisztracio"
                style={fieldStyle}
                className="w-full px-2.5 py-1.5 border rounded-lg text-xs"
              />
              {hasInvalidRegistration && (
                <p className="mt-1 text-[10px] text-amber-400">
                  Csak érvényes http:// vagy https:// hivatkozás adható meg.
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Compact Marker List */}
      {effectiveMode === 'custom' && markers.length > 0 && (
        <div
          className="rounded-xl border p-2.5 space-y-1.5 max-h-44 overflow-y-auto"
          style={{ borderColor: cardBorder }}
        >
          <div className="text-[11px] font-bold" style={{ color: mutedTextColor }}>
            Felvett jelölők ({markers.length} db):
          </div>
          {markers.map((m, mIdx) => {
            const isSel = selectedMarkerId === m.id;
            return (
              <div
                key={m.id}
                className={`flex items-center justify-between gap-2 px-2 py-1 rounded-lg border text-[11px] ${
                  isSel ? 'border-[#14b8a6] bg-[#14b8a6]/15' : 'border-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedMarkerId(m.id)}
                  className="flex-1 flex items-center gap-1.5 text-left truncate cursor-pointer font-semibold"
                  style={{ color: textColor }}
                >
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase shrink-0 ${
                      m.markerType === 'event'
                        ? 'bg-[#7c3aed]/25 text-[#c4b5fd]'
                        : 'bg-[#14b8a6]/20 text-[#5eead4]'
                    }`}
                  >
                    {m.markerType === 'event' ? 'Esemény' : 'Helyszín'}
                  </span>
                  <span className="truncate">{mIdx + 1}. {m.name || 'Névtelen'}</span>
                  {m.locationName && <span className="opacity-70 shrink-0">· {m.locationName}</span>}
                  {m.markerType === 'event' && m.eventDate && (
                    <span className="text-[10px] text-[#c4b5fd] shrink-0">
                      {m.eventDate}{m.startTime ? ` ${m.startTime}` : ''}
                    </span>
                  )}
                  <span className="font-mono opacity-55 shrink-0">
                    ({m.lat.toFixed(4)}, {m.lng.toFixed(4)})
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => removeMarker(m.id)}
                  className="p-1 text-red-400 hover:bg-red-500/15 rounded cursor-pointer shrink-0"
                  aria-label={`${m.name} törlése`}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function EditArticleModal({ article, categories, lockedArticleType, onClose, onSaved }: EditArticleModalProps) {
  const { user, profile } = useAuth();
  const isCreate = article === null;
  const getModuleKeyForType = (type: FormState['article_type']): 'news' | 'articles' | 'guides' =>
    type === 'hirek' ? 'news' : type === 'utmutatok' ? 'guides' : 'articles';
  const defaultArticleType: FormState['article_type'] =
    profile?.role !== 'editor'
      ? 'utmutatok'
      : hasModuleActionPermission(profile?.role, 'news', 'view') && hasModuleActionPermission(profile?.role, 'news', 'create')
      ? 'hirek'
      : hasModuleActionPermission(profile?.role, 'articles', 'view') && hasModuleActionPermission(profile?.role, 'articles', 'create')
      ? 'ujdonsagok'
      : hasModuleActionPermission(profile?.role, 'guides', 'view') && hasModuleActionPermission(profile?.role, 'guides', 'create')
      ? 'utmutatok'
      : 'hirek';
  const [form, setForm] = useState<FormState>(() => {
    if (article) {
      const f = formFromArticle(article);
      if (lockedArticleType) f.article_type = lockedArticleType;
      return f;
    }
    const defaultAuthor =
      profile?.role === 'editor'
        ? profile.full_name?.trim() || ''
        : EMPTY_FORM.author;
    return {
      ...EMPTY_FORM,
      author: defaultAuthor,
      article_type: lockedArticleType || defaultArticleType,
    };
  });
  const moduleKey = getModuleKeyForType(lockedArticleType || form.article_type);
  const canPublish = hasModuleActionPermission(profile?.role, moduleKey, 'publish');
  const allowedStatusOptions = canPublish
    ? STATUS_OPTIONS
    : STATUS_OPTIONS.filter((s) => s.value !== 'published');

  const parsedData = article ? parseBlocksFromContent(article.content || '') : { blocks: [], seo: { ...DEFAULT_SEO }, sources: [] };
  const [blocks, setBlocks] = useState<ContentBlock[]>(parsedData.blocks);
  const [pendingTemplateKey, setPendingTemplateKey] = useState<string | null>(null);
  const [seo, setSeo] = useState<GuideSEOData>(parsedData.seo);
  const [sources, setSources] = useState<ArticleSource[]>(parsedData.sources || []);

  const [slugTouched, setSlugTouched] = useState(!isCreate);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'editor' | 'preview'>('editor');
  const [dirty, setDirty] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const savingRef = useRef(false);
  const [activeTextBlockId, setActiveTextBlockId] = useState<string | null>(null);
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkUrlInput, setLinkUrlInput] = useState('https://');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [uploadingImageBlockId, setUploadingImageBlockId] = useState<string | null>(null);
  const [imageUploadError, setImageUploadError] = useState<{ blockId: string; message: string } | null>(null);
  const [, setToolbarTick] = useState(0);
  const editorInstancesRef = useRef<Record<string, Editor | null>>({});

  useEffect(() => {
    if (
      isCreate &&
      profile?.role === 'editor' &&
      !dirty &&
      profile.full_name?.trim() &&
      (form.author === '' || form.author === EMPTY_FORM.author)
    ) {
      setForm((prev) => ({ ...prev, author: profile.full_name!.trim() }));
    }
  }, [isCreate, profile?.role, profile?.full_name, dirty, form.author]);

  useEffect(() => {
    if (article) {
      const f = formFromArticle(article);
      if (lockedArticleType) f.article_type = lockedArticleType;
      setForm(f);
      const p = parseBlocksFromContent(article.content || '');
      setBlocks(p.blocks);
      setSeo(p.seo);
      setSources(p.sources || []);
      setSlugTouched(true);
    } else {
      setForm({
        ...EMPTY_FORM,
        article_type: lockedArticleType || defaultArticleType,
      });
      setBlocks(STARTER_TEMPLATES.blank.getBlocks());
      setSeo({ ...DEFAULT_SEO });
      setSources([]);
      setSlugTouched(false);
    }
    setError(null);
    setDirty(false);
  }, [article, lockedArticleType, profile?.role, defaultArticleType]);


  const handleRequestClose = useCallback(() => {
    if (savingRef.current || saving) return;
    if (dirty) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [saving, dirty, onClose]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving && !confirmDiscardOpen && !pendingTemplateKey) {
        handleRequestClose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [saving, confirmDiscardOpen, pendingTemplateKey, handleRequestClose]);

  function handleAddSource() {
    setSources((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        sourceType: 'jogszabaly',
        sourceName: '',
        url: '',
        checkDate: new Date().toLocaleDateString('hu-HU', { year: 'numeric', month: '2-digit', day: '2-digit' }),
        status: 'Hatályos',
      },
    ]);
    setDirty(true);
  }

  function handleRemoveSource(index: number) {
    setSources((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  }

  function handleSourceChange<K extends keyof ArticleSource>(index: number, key: K, value: ArticleSource[K]) {
    setSources((prev) => {
      const list = [...prev];
      list[index] = { ...list[index], [key]: value };
      return list;
    });
    setDirty(true);
  }

  function updateForm<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }

  function updateBlocks(updater: (prev: ContentBlock[]) => ContentBlock[]) {
    setBlocks((prev) => {
      const next = updater(prev);
      setDirty(true);
      return next;
    });
  }

  async function handleArticleImageUpload(blockId: string, file: File, galleryIndex?: number) {
    const uploadId = typeof galleryIndex === 'number' ? `${blockId}:${galleryIndex}` : blockId;
    setImageUploadError(null);
    setUploadingImageBlockId(uploadId);
    try {
      const uploaded = await uploadArticleImage(file);
      updateBlocks((prev) => prev.map((block) => {
        if (block.id !== blockId) return block;
        if (typeof galleryIndex === 'number') {
          const galleryImages = [...(block.galleryImages || [])];
          if (!galleryImages[galleryIndex]) return block;
          galleryImages[galleryIndex] = { ...galleryImages[galleryIndex], url: uploaded.url };
          return { ...block, galleryImages };
        }
        return { ...block, imageUrl: uploaded.url };
      }));
    } catch (uploadError) {
      setImageUploadError({
        blockId: uploadId,
        message: uploadError instanceof Error ? uploadError.message : 'A képfeltöltés nem sikerült.',
      });
    } finally {
      setUploadingImageBlockId(null);
    }
  }

  function handleTitleChange(value: string) {
    updateForm('title', value);
    if (!slugTouched) updateForm('slug', slugify(value));
  }

  function handleSlugChange(value: string) {
    setSlugTouched(true);
    updateForm('slug', slugify(value));
  }

  function handleAutoReadTime() {
    const autoTime = calculateReadTimeFromBlocks(blocks);
    updateForm('read_time', autoTime);
  }

  function applyTemplate(key: string) {
    const tmpl = STARTER_TEMPLATES[key];
    if (tmpl) {
      if (blocks.length === 0) {
        setBlocks(tmpl.getBlocks());
        setDirty(true);
      } else {
        setPendingTemplateKey(key);
      }
    }
  }

  // Block management helpers
  function addBlock(type: BlockType) {
    const newBlock: ContentBlock = {
      id: Date.now().toString() + Math.random().toString(36).substring(2, 5),
      type,
    };

    switch (type) {
      case 'text':
        newBlock.content = '';
        break;
      case 'heading':
        newBlock.level = 'h2';
        newBlock.content = '';
        break;
      case 'image':
        newBlock.imageUrl = '';
        newBlock.imageAlt = '';
        newBlock.imageCaption = '';
        newBlock.imageSource = '';
        newBlock.imagePrompt = '';
        newBlock.imageWidth = 'full';
        newBlock.imageAlign = 'center';
        break;
      case 'image_hotspot':
        newBlock.imageUrl = '';
        newBlock.imageAlt = '';
        newBlock.imageCaption = '';
        newBlock.hotspots = [];
        break;
      case 'tool_brands_map':
        newBlock.title = 'Interaktív térkép';
        newBlock.description = '';
        newBlock.mapMode = 'custom';
        newBlock.mapTileStyle = 'osm';
        newBlock.mapZoom = 2;
        newBlock.mapMarkers = [];
        newBlock.mapRegion = 'all';
        newBlock.mapCategory = 'all';
        newBlock.mapHeight = 540;
        break;
      case 'gallery':
        newBlock.galleryImages = [];
        newBlock.galleryLayout = 'grid';
        break;
      case 'video':
        newBlock.videoUrl = '';
        newBlock.videoEmbedCode = '';
        newBlock.videoProvider = 'youtube';
        newBlock.videoTitle = '';
        newBlock.videoDescription = '';
        newBlock.videoPoster = '';
        newBlock.videoWidth = 'normal';
        newBlock.videoAlign = 'center';
        break;

      case 'list':
      case 'numbered_list':
        newBlock.items = [''];
        break;
      case 'table':
        newBlock.tableHeaders = ['Oszlop 1', 'Oszlop 2'];
        newBlock.tableRows = [['Adat 1', 'Adat 2']];
        break;
      case 'highlight':
        newBlock.highlightType = 'Szakmai tipp';
        newBlock.highlightTitle = '';
        newBlock.content = '';
        break;
      case 'warning':
        newBlock.warningType = 'warning';
        newBlock.content = '';
        break;
      case 'checklist':
        newBlock.checkItems = [{ id: Date.now().toString(), text: '' }];
        break;
      case 'calculation':
        newBlock.calcInput = '';
        newBlock.calcFormula = '';
        newBlock.calcProcess = '';
        newBlock.calcResult = '';
        newBlock.calcNote = '';
        break;
    }

    updateBlocks((prev) => [...prev, newBlock]);
  }

  function moveBlock(index: number, direction: 'up' | 'down') {
    updateBlocks((prev) => {
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      if (targetIndex < 0 || targetIndex >= prev.length) return prev;
      const list = [...prev];
      const temp = list[targetIndex];
      list[targetIndex] = list[index];
      list[index] = temp;
      return list;
    });
  }

  function duplicateBlock(index: number) {
    updateBlocks((prev) => {
      const original = prev[index];
      const copy: ContentBlock = JSON.parse(JSON.stringify(original));
      copy.id = Date.now().toString() + Math.random().toString(36).substring(2, 5);
      const list = [...prev];
      list.splice(index + 1, 0, copy);
      return list;
    });
  }

  function removeBlock(index: number) {
    updateBlocks((prev) => prev.filter((_, i) => i !== index));
  }

  const registerTextEditor = useCallback((blockId: string, editor: Editor | null) => {
    if (editor) {
      editorInstancesRef.current[blockId] = editor;
    } else {
      delete editorInstancesRef.current[blockId];
    }
  }, []);

  const bumpToolbarTick = useCallback(() => {
    setToolbarTick((t) => (t + 1) % 1000000);
  }, []);

  function updateActiveTextBlockMeta(patch: Partial<ContentBlock>) {
    if (!activeTextBlockId) return;
    updateBlocks((list) =>
      list.map((b) => (b.id === activeTextBlockId && b.type === 'text' ? { ...b, ...patch } : b))
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (savingRef.current) return;

    const requiredAction = isCreate ? 'create' : 'edit';
    const targetType = lockedArticleType || form.article_type;
    const targetModuleKey = getModuleKeyForType(targetType);
    if (!hasModuleActionPermission(profile?.role, targetModuleKey, requiredAction)) {
      setError('Nincs jogosultsága ehhez a művelethez.');
      setSaveStatus('error');
      return;
    }
    if (form.status === 'published' && !hasModuleActionPermission(profile?.role, targetModuleKey, 'publish')) {
      setError('Nincs jogosultsága a cikk közvetlen publikálásához.');
      setSaveStatus('error');
      return;
    }

    if (!form.title.trim()) {
      setError('A cím megadása kötelező.');
      setSaveStatus('error');
      return;
    }
    if (!form.slug.trim()) {
      setError('A slug megadása kötelező.');
      setSaveStatus('error');
      return;
    }
    if (!targetType || !['hirek', 'ujdonsagok', 'utmutatok'].includes(targetType)) {
      setError('A cikk típusa érvénytelen vagy hiányzik. Kérjük válasszon érvényes cikktípust!');
      setSaveStatus('error');
      setSaving(false);
      return;
    }

    if (lockedArticleType && form.article_type !== lockedArticleType) {
      setError(`A cikk típusa kötelezően "${lockedArticleType === 'hirek' ? 'Hír' : lockedArticleType === 'ujdonsagok' ? 'Újdonság' : 'Útmutató'}" kell legyen az indító gomb alapján.`);
      setSaveStatus('error');
      setSaving(false);
      return;
    }

    savingRef.current = true;
    setSaving(true);
    setSaveStatus('saving');
    setError(null);

    try {
      const serializedContent = serializeBlocksToContent(blocks, seo, sources);
      const calculatedReadTime = form.read_time || calculateReadTimeFromBlocks(blocks);

      const isEditorRole = profile?.role === 'editor';
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        slug: form.slug.trim(),
        excerpt: form.excerpt.trim() || null,
        content: serializedContent,
        article_type: targetType,
        category_id: form.category_id || null,
        subcategory_name: form.subcategory_name.trim() || null,
        tags: form.tags,
        status: form.status,
        rejection_note: form.status === 'rejected' ? (form.rejection_note.trim() || null) : null,
        author: form.author.trim() || null,
        partner_id: isEditorRole ? null : (form.partner_id || null),
        partner_name: isEditorRole ? null : (form.partner_name || null),
        featured: form.featured,
        read_time: calculatedReadTime,
        featured_image: form.featured_image.trim() || null,
        ...(isCreate && user?.id ? { created_by: user.id } : {}),
      };

      // Check slug change and register URL redirect
      if (article?.id && article.slug && article.slug !== form.slug.trim()) {
        addArticleRedirect(article.slug, form.slug.trim(), article.id);
      }

      let savedData: Article;
      if (article?.id) {
        savedData = await updateArticle(article.id, payload);
      } else {
        savedData = await createArticle(payload);
      }

      if (!savedData || savedData.article_type !== targetType) {
        savedData = { ...savedData, article_type: targetType };
      }

      setDirty(false);
      setSaveStatus('success');
      onSaved(savedData);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'A mentés nem sikerült. Próbáld újra.';
      if (/duplicate|unique|23505/i.test(msg)) {
        setError('Ez a slug már foglalt. Válasszon másikat.');
      } else {
        setError(msg);
      }
      setSaveStatus('error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  const {
    siteSettings,
    cardBg,
    cardHighlight,
    cardBorder,
    headerBg,
    inputBg,
    innerCardBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeBgColor,
    badgeTextColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);
  const sectionBg = innerCardBg;
  const blockBg = adjustColorBrightness(cardBg, -3);

  // Központi Admin Design System (Arculat & Színek) tokenek
  const pageBg = siteSettings.adminBgColor || cardBg;
  const pageTextColor = getContrastTextColor(pageBg);
  const toolbarBg = `color-mix(in srgb, var(--color-admin-surface-bg, ${headerBg}) 92%, transparent)`;
  const surfaceBg = cardBg;
  const accentColor = cardHighlight;
  const accentSoftBg = badgeBgColor;
  const accentTextOnSoft = badgeTextColor;
  const resolvedText = textColor;
  const resolvedMuted = mutedTextColor;
  const resolvedBorder = cardBorder;

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };
  const fieldClass = 'et-admin-input w-full px-3 py-2 text-sm';
  const labelClass = 'block text-xs font-bold mb-1.5 uppercase tracking-wide';
  const labelStyle: React.CSSProperties = {
    color: mutedTextColor,
  };

  const articleTypeLabel =
    lockedArticleType === 'hirek' || form.article_type === 'hirek'
      ? 'Hír'
      : lockedArticleType === 'ujdonsagok' || form.article_type === 'ujdonsagok'
      ? 'Szakmai cikk / újdonság'
      : lockedArticleType === 'utmutatok' || form.article_type === 'utmutatok'
      ? 'Útmutató'
      : 'Szakmai Cikk';

  const backButtonLabel =
    lockedArticleType === 'hirek' || form.article_type === 'hirek'
      ? 'Vissza a hírekhez'
      : lockedArticleType === 'ujdonsagok' || form.article_type === 'ujdonsagok'
      ? 'Vissza az újdonságokhoz'
      : lockedArticleType === 'utmutatok' || form.article_type === 'utmutatok'
      ? 'Vissza az útmutatókhoz'
      : 'Vissza';

  const editorContent = (
    <div
      data-et-admin-scope="true"
      style={{
        backgroundColor: pageBg,
        color: pageTextColor,
      }}
      className="fixed inset-0 z-[1100] flex flex-col w-full h-[100dvh] overflow-hidden transition-colors duration-200"
      role="region"
      aria-label={isCreate ? `Új ${articleTypeLabel} létrehozása` : `${articleTypeLabel} szerkesztése`}
    >
      {/* FELSŐ RÖGZÍTETT ESZKÖZTÁR (TELJES SZÉLESSÉG) */}
      <header
        style={{ backgroundColor: toolbarBg, borderColor: resolvedBorder, color: resolvedText }}
        className="w-full shrink-0 border-b backdrop-blur-md z-20 px-3 sm:px-6 py-2.5 sm:py-3"
      >
        <div className="max-w-[1600px] mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-4">
          {/* Bal oldal: Vissza + Cím (+ mobilon Bezárás) */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={handleRequestClose}
              disabled={saving}
              style={{ borderColor: resolvedBorder, color: resolvedText, backgroundColor: innerCardBg }}
              className="et-admin-btn-secondary et-focus-ring inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft size={15} />
              <span className="hidden sm:inline">{backButtonLabel}</span>
              <span className="sm:hidden">Vissza</span>
            </button>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  style={{ backgroundColor: accentSoftBg, color: accentTextOnSoft, borderColor: `${accentColor}45` }}
                  className="hidden md:inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-extrabold uppercase tracking-wider shrink-0"
                >
                  {articleTypeLabel}
                </span>
                <h2 className="text-sm sm:text-base font-black truncate" style={{ color: resolvedText }}>
                  {form.title.trim()
                    ? form.title.trim()
                    : isCreate
                    ? `Új ${articleTypeLabel.toLowerCase()} létrehozása`
                    : `${articleTypeLabel} szerkesztése`}
                </h2>
              </div>
              <p className="hidden lg:block text-[11px] truncate mt-0.5" style={{ color: resolvedMuted }}>
                {lockedArticleType === 'hirek' || form.article_type === 'hirek'
                  ? 'Publikálás után kizárólag a Hírek oldalon jelenik meg.'
                  : lockedArticleType === 'ujdonsagok' || form.article_type === 'ujdonsagok'
                  ? 'Publikálás után kizárólag az Újdonságok oldalon jelenik meg.'
                  : lockedArticleType === 'utmutatok' || form.article_type === 'utmutatok'
                  ? 'Publikálás után kizárólag az Útmutatók oldalon jelenik meg.'
                  : 'Teljes oldalas, blokkalapú CMS szerkesztő'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRequestClose}
              disabled={saving}
              aria-label="Bezárás"
              title="Bezárás"
              style={{ backgroundColor: innerCardBg, borderColor: resolvedBorder, color: resolvedText }}
              className="sm:hidden et-focus-ring p-1.5 rounded-xl border hover:opacity-80 transition-opacity cursor-pointer disabled:opacity-50 shrink-0"
            >
              <X size={16} />
            </button>
          </div>

          {/* Jobb oldal: Állapotjelző + Előnézet + Mentés + Bezárás */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0 flex-wrap justify-between sm:justify-end">
            {/* Mentési állapotjelző */}
            <span
              style={{ backgroundColor: innerCardBg, borderColor: resolvedBorder, color: resolvedMuted }}
              className="text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 px-2 sm:px-2.5 py-1 border rounded-full"
            >
              {saving ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping shrink-0" />
                  <span className="text-amber-400 font-bold">Mentés folyamatban</span>
                </>
              ) : saveStatus === 'error' || error ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
                  <span className="text-red-400 font-bold">Hiba</span>
                </>
              ) : dirty ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                  <span className="text-amber-400">Módosítások</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span className="text-emerald-400">Mentve</span>
                </>
              )}
            </span>

            <div className="flex items-center gap-1.5 sm:gap-2.5">
              {/* Szerkesztő / Előnézet váltó */}
              <div
                style={{ backgroundColor: inputBg, borderColor: resolvedBorder }}
                className="flex p-0.5 border rounded-xl"
              >
                <button
                  type="button"
                  onClick={() => setActiveTab('editor')}
                  style={
                    activeTab === 'editor'
                      ? { backgroundColor: accentColor, color: highlightTextColor }
                      : { color: resolvedMuted }
                  }
                  className="et-focus-ring px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <FileText size={14} />
                  <span className="hidden sm:inline">Szerkesztő</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('preview')}
                  style={
                    activeTab === 'preview'
                      ? { backgroundColor: accentColor, color: highlightTextColor }
                      : { color: resolvedMuted }
                  }
                  className="et-focus-ring px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye size={14} />
                  <span>Előnézet</span>
                </button>
              </div>

              {/* Mentés gomb */}
              <button
                type="submit"
                form="article-editor-form"
                disabled={saving}
                style={{ backgroundColor: accentColor, color: highlightTextColor }}
                className="et-admin-btn-primary et-focus-ring inline-flex items-center gap-1.5 px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                    <span>Mentés...</span>
                  </>
                ) : (
                  <>
                    <Save size={14} />
                    <span>Mentés</span>
                  </>
                )}
              </button>

              {/* Bezárás gomb (desktop/tablet) */}
              <button
                type="button"
                onClick={handleRequestClose}
                disabled={saving}
                aria-label="Bezárás"
                title="Bezárás"
                style={{ backgroundColor: innerCardBg, borderColor: resolvedBorder, color: resolvedText }}
                className="hidden sm:inline-flex et-focus-ring p-2 rounded-xl border hover:opacity-80 transition-opacity cursor-pointer disabled:opacity-50"
              >
                <X size={16} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* TELJES MAGASSÁGÚ SZERKESZTŐ / ELŐNÉZET TERÜLET */}
      <form
        id="article-editor-form"
        onSubmit={handleSubmit}
        className="flex-1 flex flex-col min-h-0 overflow-hidden"
      >
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-10 py-6 lg:py-8 space-y-6">
            {error && (
              <div className="p-4 bg-red-500/10 border border-red-500/25 rounded-xl flex items-center gap-3">
                <AlertCircle size={18} className="text-red-400 flex-shrink-0" />
                <p className="text-red-400 text-sm font-medium">{error}</p>
              </div>
            )}

            {activeTab === 'preview' ? (
              /* PREVIEW VIEW */
              <div className="max-w-4xl mx-auto">
                <div
                  style={{ backgroundColor: surfaceBg, borderColor: resolvedBorder, color: resolvedText }}
                  className="et-admin-glass border rounded-2xl p-6 sm:p-8 space-y-6 shadow-sm"
                >
                  <div style={{ borderColor: resolvedBorder }} className="border-b pb-4 flex flex-wrap items-center justify-between gap-2">
                    <span style={{ color: accentTextOnSoft }} className="text-xs font-black uppercase tracking-wider">
                      Cikkmegjelenítés Élő Előnézete
                    </span>
                    <span style={{ color: resolvedMuted }} className="text-xs">Formázott nézet mint a nyilvános Tudástárban</span>
                  </div>

                  <div>
                    <h1 style={{ color: resolvedText }} className="text-2xl sm:text-3xl font-extrabold leading-tight">
                      {form.title || 'Cikk címe'}
                    </h1>
                    <p style={{ color: resolvedMuted }} className="text-sm mt-2">{form.excerpt || 'Kivonat nem lett megadva.'}</p>
                  </div>

                  {form.featured_image && (
                    <div style={{ borderColor: resolvedBorder }} className="rounded-xl overflow-hidden max-h-80 border">
                      <img src={form.featured_image} alt={form.title} className="w-full h-full object-cover" />
                    </div>
                  )}

                  <div
                    style={{ borderColor: '#e5e7eb', backgroundColor: '#ffffff', color: '#1f2937' }}
                    className="border rounded-xl p-5 sm:p-6"
                  >
                    <ArticleContentRenderer content={serializeBlocksToContent(blocks, seo, sources)} showSources />
                  </div>
                </div>
              </div>
            ) : (
              /* TELJES OLDALAS KÉT-OSZLOPOS CMS SZERKESZTŐ */
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                {/* FŐ SZERKESZTÉSI TERÜLET (DESKTOPON BAL OLDAL, SZÉLES) */}
                <div className="lg:col-span-8 xl:col-span-9 space-y-8 min-w-0">
                  {/* SECTION 1: ALAPADATOK (CÍM, SLUG, KIVONAT) */}
                  <section
                    style={{ backgroundColor: sectionBg, borderColor: resolvedBorder }}
                    className="border rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm"
                  >
                    <div style={{ borderColor: resolvedBorder }} className="flex items-center gap-2.5 pb-3 border-b">
                      <span style={{ backgroundColor: accentSoftBg, color: accentTextOnSoft }} className="p-1.5 rounded-lg">
                        <BookMarked size={16} />
                      </span>
                      <h3 style={{ color: accentColor }} className="text-xs font-black uppercase tracking-wider">
                        1. Cikk Alapadatok
                      </h3>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <label style={labelStyle} className={labelClass}>
                          Cikk Címe <span className="text-red-400">*</span>
                        </label>
                        <input
                          style={fieldStyle}
                          className={`${fieldClass} text-base font-semibold py-2.5`}
                          value={form.title}
                          onChange={(e) => handleTitleChange(e.target.value)}
                          placeholder="Pl. Alaksajtolás és lemezmegmunkálás az építőiparban"
                        />
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div>
                          <label style={labelStyle} className={labelClass}>
                            URL-Azonosító (Slug) <span className="text-red-400">*</span>
                          </label>
                          <input
                            style={fieldStyle}
                            className={fieldClass}
                            value={form.slug}
                            onChange={(e) => handleSlugChange(e.target.value)}
                            placeholder="url-barat-azonosito"
                          />
                        </div>
                        <div className="flex items-end">
                          <p className="text-xs pb-2" style={{ color: resolvedMuted }}>
                            Nyilvános útvonal: <code className="font-mono opacity-90">/#cikk/{form.slug || 'slug'}</code>
                          </p>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label style={labelStyle} className={labelClass}>Rövid Kivonat (Csempe leírás)</label>
                          <span style={{ color: form.excerpt.length > 180 ? undefined : mutedTextColor }} className={`text-[11px] font-mono ${form.excerpt.length > 180 ? 'text-amber-400' : ''}`}>
                            {form.excerpt.length} kar.
                          </span>
                        </div>
                        <textarea
                          style={fieldStyle}
                          className={`${fieldClass} resize-none`}
                          rows={2}
                          value={form.excerpt}
                          onChange={(e) => updateForm('excerpt', e.target.value)}
                          placeholder="Kompakt, szakmailag pontos összefoglaló a csempekártyára..."
                        />
                      </div>
                    </div>
                  </section>

              {/* SECTION 1.B: FORRÁSOK ÉS HITELESSÉG */}
              <div style={{ backgroundColor: sectionBg, borderColor: cardBorder }} className="border rounded-2xl p-5 space-y-4 shadow-sm">
                <div style={{ borderColor: cardBorder }} className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={18} style={{ color: cardHighlight }} />
                    <h3 style={{ color: cardHighlight }} className="text-xs font-black uppercase tracking-wider">
                      1.B Forrás &amp; Hitelesség ({sources.length} forrás)
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddSource}
                    style={{ backgroundColor: cardHighlight, color: '#000000' }}
                    className="px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1 cursor-pointer hover:opacity-90 shadow-2xs shrink-0 whitespace-nowrap"
                  >
                    <Plus size={14} /> Forrás Hozzáadása
                  </button>
                </div>

                <p className="text-xs opacity-70">
                  Add meg azokat a hivatalos jogszabályokat, gyártói útmutatókat vagy szabványokat, amelyekre a cikk támaszkodik.
                </p>

                {sources.length === 0 ? (
                  <div style={{ backgroundColor: blockBg, borderColor: cardBorder }} className="text-center py-4 border border-dashed rounded-xl text-xs opacity-60">
                    Még nincs forrás hozzáadva ehhez a cikkhez. (Forrás hiányában a forrásblokk nem jelenik meg a látogatóknak).
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sources.map((src, idx) => (
                      <div key={src.id || idx} style={{ backgroundColor: blockBg, borderColor: cardBorder }} className="border rounded-xl p-4 space-y-3 relative">
                        <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-2">
                          <span style={{ color: cardHighlight }} className="text-xs font-extrabold">
                            #{idx + 1} Forrás
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveSource(idx)}
                            className="text-red-400 hover:text-red-300 p-1 cursor-pointer"
                            title="Forrás törlése"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label style={labelStyle} className={labelClass}>Forrás Típusa</label>
                            <select
                              style={fieldStyle}
                              className={fieldClass}
                              value={src.sourceType}
                              onChange={(e) => handleSourceChange(idx, 'sourceType', e.target.value as SourceType)}
                            >
                              <option value="jogszabaly">⚖️ Jogszabály</option>
                              <option value="intezmenyi">🏛️ Hivatalos intézményi forrás</option>
                              <option value="szakkepzes">🎓 Szakképzési dokumentum</option>
                              <option value="agazati">🏗️ Ágazati / szakmai forrás</option>
                              <option value="gyartoi">🏭 Gyártói dokumentáció</option>
                              <option value="hatterforras">📚 Szakmai háttérforrás</option>
                            </select>
                          </div>

                          <div>
                            <label style={labelStyle} className={labelClass}>Forrás Megnevezése *</label>
                            <input
                              style={fieldStyle}
                              className={fieldClass}
                              value={src.sourceName}
                              onChange={(e) => handleSourceChange(idx, 'sourceName', e.target.value)}
                              placeholder="Pl. 4/2002. (II. 20.) SzCsM–EüM rendelet"
                            />
                          </div>

                          <div>
                            <label style={labelStyle} className={labelClass}>Eredeti Forrás URL</label>
                            <input
                              style={fieldStyle}
                              className={fieldClass}
                              value={src.url || ''}
                              onChange={(e) => handleSourceChange(idx, 'url', e.target.value)}
                              placeholder="https://..."
                            />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <label style={labelStyle} className={labelClass}>Ellenőrzés Dátuma</label>
                              <input
                                style={fieldStyle}
                                className={fieldClass}
                                value={src.checkDate || ''}
                                onChange={(e) => handleSourceChange(idx, 'checkDate', e.target.value)}
                                placeholder="2026. 09. 04."
                              />
                            </div>
                            <div>
                              <label style={labelStyle} className={labelClass}>Állapot (pl. Hatályos)</label>
                              <input
                                style={fieldStyle}
                                className={fieldClass}
                                value={src.status || ''}
                                onChange={(e) => handleSourceChange(idx, 'status', e.target.value)}
                                placeholder="Hatályos"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* SECTION 2: KEZDŐSABLONOK */}
              <div style={{ backgroundColor: sectionBg, borderColor: cardBorder }} className="p-4 border rounded-2xl space-y-3 shadow-sm">
                <div className="flex items-center gap-2">
                  <Sparkles size={16} style={{ color: cardHighlight }} />
                  <span style={{ color: textColor }} className="text-xs font-black uppercase tracking-wide">
                    Opcionális Kezdősablon Betöltése:
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {Object.entries(STARTER_TEMPLATES).map(([key, t]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => applyTemplate(key)}
                      style={{ backgroundColor: blockBg, borderColor: cardBorder, color: textColor }}
                      className="p-2.5 border rounded-xl text-left transition-colors flex flex-col justify-between group cursor-pointer hover:opacity-90"
                    >
                      <span className="text-base mb-1">{t.icon}</span>
                      <span style={{ color: textColor }} className="text-xs font-bold truncate">
                        {t.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* SECTION 3: CIKK TARTALMA (BLOKKALAPÚ EDITOR) */}
              <div style={{ backgroundColor: sectionBg, borderColor: cardBorder }} className="border rounded-2xl p-5 space-y-6 shadow-sm">
                <div style={{ borderColor: cardBorder }} className="flex items-center justify-between pb-3 border-b">
                  <div className="flex items-center gap-2">
                    <FileText size={18} style={{ color: cardHighlight }} />
                    <h3 style={{ color: cardHighlight }} className="text-xs font-black uppercase tracking-wider">
                      2. Cikk Tartalma ({blocks.length} blokk)
                    </h3>
                  </div>
                  <span style={{ color: mutedTextColor }} className="text-xs italic">
                    Szabadon felépíthető tartalom blokkokból
                  </span>
                </div>

                {/* BLOCK LIST + BAL OLDALI KONTEXTUSÉRZÉKENY FORMÁZÓ ESZKÖZTÁR */}
                {blocks.length === 0 ? (
                  <div style={{ backgroundColor: blockBg, borderColor: cardBorder }} className="text-center py-10 border border-dashed rounded-2xl space-y-3">
                    <Type size={32} style={{ color: mutedTextColor }} className="mx-auto opacity-70" />
                    <p className="text-sm font-medium" style={{ color: textColor }}>A cikk jelenleg üres.</p>
                    <p style={{ color: mutedTextColor }} className="text-xs">Kattints az alábbi gombok egyikére a tartalom felépítéséhez!</p>
                  </div>
                ) : (
                  <div className="flex flex-col md:flex-row items-start gap-4">
                    {/* BAL OLDALI LEBEGŐ / STICKY WYSIWYG FORMÁZÓ ESZKÖZTÁR */}
                    {(() => {
                      const activeTextIndex = blocks.findIndex(
                        (b) => b.id === activeTextBlockId && b.type === 'text'
                      );
                      const activeTextBlock = activeTextIndex !== -1 ? blocks[activeTextIndex] : null;
                      const activeEditor =
                        activeTextBlock && activeTextBlockId
                          ? editorInstancesRef.current[activeTextBlockId] || null
                          : null;
                      const hasActive = Boolean(activeTextBlock && activeEditor);

                      const formatButtons: {
                        id: string;
                        label: string;
                        icon: React.ReactNode;
                        active: boolean;
                        disabled?: boolean;
                        onClick: () => void;
                      }[] = [
                        {
                          id: 'undo',
                          label: 'Visszavonás (Ctrl+Z)',
                          icon: <Undo2 size={14} />,
                          active: false,
                          disabled: !hasActive || !activeEditor?.can().undo(),
                          onClick: () => activeEditor?.chain().focus().undo().run(),
                        },
                        {
                          id: 'redo',
                          label: 'Újra (Ctrl+Y / Ctrl+Shift+Z)',
                          icon: <Redo2 size={14} />,
                          active: false,
                          disabled: !hasActive || !activeEditor?.can().redo(),
                          onClick: () => activeEditor?.chain().focus().redo().run(),
                        },
                        {
                          id: 'bold',
                          label: 'Félkövér',
                          icon: <Bold size={14} />,
                          active: Boolean(activeEditor?.isActive('bold')),
                          onClick: () => activeEditor?.chain().focus().toggleBold().run(),
                        },
                        {
                          id: 'italic',
                          label: 'Dőlt',
                          icon: <Italic size={14} />,
                          active: Boolean(activeEditor?.isActive('italic')),
                          onClick: () => activeEditor?.chain().focus().toggleItalic().run(),
                        },
                        {
                          id: 'underline',
                          label: 'Aláhúzott',
                          icon: <Underline size={14} />,
                          active: Boolean(activeEditor?.isActive('underline')),
                          onClick: () => activeEditor?.chain().focus().toggleMark('underline').run(),
                        },
                        {
                          id: 'strike',
                          label: 'Áthúzott',
                          icon: <Strikethrough size={14} />,
                          active: Boolean(activeEditor?.isActive('strike')),
                          onClick: () => activeEditor?.chain().focus().toggleStrike().run(),
                        },
                        {
                          id: 'h2',
                          label: 'H2 címsor',
                          icon: <Heading2 size={14} />,
                          active: Boolean(activeEditor?.isActive('heading', { level: 2 })),
                          onClick: () => activeEditor?.chain().focus().toggleHeading({ level: 2 }).run(),
                        },
                        {
                          id: 'h3',
                          label: 'H3 címsor',
                          icon: <Heading3 size={14} />,
                          active: Boolean(activeEditor?.isActive('heading', { level: 3 })),
                          onClick: () => activeEditor?.chain().focus().toggleHeading({ level: 3 }).run(),
                        },
                        {
                          id: 'bullet',
                          label: 'Felsorolás',
                          icon: <List size={14} />,
                          active: Boolean(activeEditor?.isActive('bulletList')),
                          onClick: () => activeEditor?.chain().focus().toggleBulletList().run(),
                        },
                        {
                          id: 'ordered',
                          label: 'Számozott lista',
                          icon: <ListOrdered size={14} />,
                          active: Boolean(activeEditor?.isActive('orderedList')),
                          onClick: () => activeEditor?.chain().focus().toggleOrderedList().run(),
                        },
                        {
                          id: 'indent',
                          label: 'Behúzás növelése',
                          icon: <Indent size={14} />,
                          active: Boolean((activeTextBlock?.indent || 0) > 0),
                          onClick: () => {
                            if (!activeEditor || !activeTextBlock) return;
                            if (activeEditor.can().sinkListItem('listItem')) {
                              activeEditor.chain().focus().sinkListItem('listItem').run();
                            } else {
                              const nextIndent = Math.min(2, (activeTextBlock.indent || 0) + 1) as 0 | 1 | 2;
                              updateActiveTextBlockMeta({ indent: nextIndent });
                              activeEditor.chain().focus().run();
                            }
                          },
                        },
                        {
                          id: 'outdent',
                          label: 'Behúzás csökkentése',
                          icon: <Outdent size={14} />,
                          active: false,
                          onClick: () => {
                            if (!activeEditor || !activeTextBlock) return;
                            if (activeEditor.can().liftListItem('listItem')) {
                              activeEditor.chain().focus().liftListItem('listItem').run();
                            } else {
                              const nextIndent = Math.max(0, (activeTextBlock.indent || 0) - 1) as 0 | 1 | 2;
                              updateActiveTextBlockMeta({ indent: nextIndent });
                              activeEditor.chain().focus().run();
                            }
                          },
                        },
                        {
                          id: 'quote',
                          label: 'Idézetblokk',
                          icon: <Quote size={14} />,
                          active: Boolean(activeEditor?.isActive('blockquote')),
                          onClick: () => activeEditor?.chain().focus().toggleBlockquote().run(),
                        },
                        {
                          id: 'link',
                          label: 'Hivatkozás beszúrása',
                          icon: <Link2 size={14} />,
                          active: Boolean(activeEditor?.isActive('link') || linkPopoverOpen),
                          onClick: () => {
                            if (!activeEditor) return;
                            const existingHref = (activeEditor.getAttributes('link')?.href as string | undefined) || '';
                            setLinkUrlInput(existingHref || 'https://');
                            setLinkError(null);
                            setLinkPopoverOpen((prev) => !prev);
                          },
                        },
                        {
                          id: 'clear',
                          label: 'Formázás törlése',
                          icon: <RemoveFormatting size={14} />,
                          active: false,
                          onClick: () => {
                            if (!activeEditor) return;
                            activeEditor.chain().focus().unsetAllMarks().clearNodes().run();
                            updateActiveTextBlockMeta({ indent: 0, textAlign: 'left', fontSize: 'base', fontFamily: 'sans' });
                          },
                        },
                      ];

                      const currentStyleValue = activeEditor?.isActive('heading', { level: 2 })
                        ? 'h2'
                        : activeEditor?.isActive('heading', { level: 3 })
                        ? 'h3'
                        : activeEditor?.isActive('blockquote')
                        ? 'quote'
                        : 'p';

                      return (
                        <aside
                          aria-label="Vizuális szövegformázó eszköztár"
                          style={{ backgroundColor: surfaceBg, borderColor: resolvedBorder, color: resolvedText }}
                          className="et-admin-glass border rounded-2xl p-2 w-full md:w-[76px] shrink-0 sticky top-2 md:top-4 z-10 flex flex-wrap md:flex-nowrap md:flex-col items-center gap-1.5 shadow-sm relative"
                        >
                          <div
                            title={
                              hasActive
                                ? `Aktív szövegblokk: #${activeTextIndex + 1}`
                                : 'Kattints egy szöveges blokkba a formázáshoz'
                            }
                            style={{
                              backgroundColor: hasActive ? accentSoftBg : innerCardBg,
                              color: hasActive ? accentTextOnSoft : resolvedMuted,
                              borderColor: hasActive ? `${accentColor}45` : resolvedBorder,
                            }}
                            className="px-2 py-1 md:w-full rounded-lg border text-[10px] font-black text-center shrink-0 select-none"
                          >
                            {hasActive ? `#${activeTextIndex + 1}` : '#'}
                          </div>

                          {/* Formázó gombok (2 oszlop desktopon, sorban mobilon) */}
                          <div className="flex flex-wrap md:grid md:grid-cols-2 items-center gap-1 min-w-0">
                            {formatButtons.map((btn) => (
                              <button
                                key={btn.id}
                                type="button"
                                disabled={!hasActive || btn.disabled}
                                title={
                                  hasActive
                                    ? btn.label
                                    : 'Kattints egy szöveges blokkba a formázáshoz'
                                }
                                aria-label={btn.label}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  if (btn.id !== 'link') setLinkPopoverOpen(false);
                                  btn.onClick();
                                }}
                                style={{
                                  backgroundColor: btn.active ? accentColor : innerCardBg,
                                  color: btn.active ? highlightTextColor : resolvedText,
                                  borderColor: btn.active ? accentColor : resolvedBorder,
                                }}
                                className="et-focus-ring w-8 h-8 rounded-lg border flex items-center justify-center transition-opacity hover:opacity-85 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                              >
                                {btn.icon}
                              </button>
                            ))}
                          </div>

                          {/* Igazítás gombok */}
                          <div
                            style={{ borderColor: resolvedBorder }}
                            className="flex flex-wrap md:grid md:grid-cols-2 items-center gap-1 md:pt-1.5 md:border-t md:w-full justify-items-center"
                          >
                            {(
                              [
                                { val: 'left', label: 'Balra igazítás', icon: <AlignLeft size={13} /> },
                                { val: 'center', label: 'Középre igazítás', icon: <AlignCenter size={13} /> },
                                { val: 'right', label: 'Jobbra igazítás', icon: <AlignRight size={13} /> },
                                { val: 'justify', label: 'Sorkizárt', icon: <AlignJustify size={13} /> },
                              ] as const
                            ).map((al) => {
                              const isCurrentAlign = (activeTextBlock?.textAlign || 'left') === al.val;
                              return (
                                <button
                                  key={al.val}
                                  type="button"
                                  disabled={!hasActive}
                                  title={al.label}
                                  aria-label={al.label}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => {
                                    updateActiveTextBlockMeta({ textAlign: al.val });
                                    activeEditor?.chain().focus().run();
                                  }}
                                  style={{
                                    backgroundColor: hasActive && isCurrentAlign ? accentColor : innerCardBg,
                                    color: hasActive && isCurrentAlign ? highlightTextColor : resolvedText,
                                    borderColor: hasActive && isCurrentAlign ? accentColor : resolvedBorder,
                                  }}
                                  className="et-focus-ring w-8 h-7 rounded-lg border flex items-center justify-center hover:opacity-85 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                                >
                                  {al.icon}
                                </button>
                              );
                            })}
                          </div>

                          {/* Tipográfia választók (Stílus, Méret, Betűcsalád) */}
                          <div
                            style={{ borderColor: resolvedBorder }}
                            className="grid grid-cols-3 md:flex md:flex-col items-center gap-1 w-full md:pt-1.5 md:border-t"
                          >
                            <select
                              disabled={!hasActive}
                              aria-label="Bekezdésstílus"
                              title="Bekezdésstílus"
                              value={currentStyleValue}
                              onChange={(e) => {
                                if (!activeEditor) return;
                                const v = e.target.value;
                                if (v === 'h2') activeEditor.chain().focus().setHeading({ level: 2 }).run();
                                else if (v === 'h3') activeEditor.chain().focus().setHeading({ level: 3 }).run();
                                else if (v === 'quote') activeEditor.chain().focus().toggleBlockquote().run();
                                else activeEditor.chain().focus().setParagraph().run();
                              }}
                              style={{ backgroundColor: inputBg, borderColor: resolvedBorder, color: inputTextColor }}
                              className="text-[10px] font-bold rounded-lg border px-1 py-1 md:w-full disabled:opacity-35"
                            >
                              <option value="p">Normál</option>
                              <option value="h2">H2 cím</option>
                              <option value="h3">H3 cím</option>
                              <option value="quote">Idézet</option>
                            </select>

                            <select
                              disabled={!hasActive}
                              aria-label="Betűméret"
                              title="Betűméret"
                              value={activeTextBlock?.fontSize || 'base'}
                              onChange={(e) => {
                                updateActiveTextBlockMeta({
                                  fontSize: e.target.value as ContentBlock['fontSize'],
                                });
                                activeEditor?.chain().focus().run();
                              }}
                              style={{ backgroundColor: inputBg, borderColor: resolvedBorder, color: inputTextColor }}
                              className="text-[10px] font-bold rounded-lg border px-1 py-1 md:w-full disabled:opacity-35"
                            >
                              <option value="sm">Kicsi</option>
                              <option value="base">Normál</option>
                              <option value="lg">Nagy</option>
                              <option value="xl">Kiemelt</option>
                            </select>

                            <select
                              disabled={!hasActive}
                              aria-label="Betűcsalád"
                              title="Betűcsalád"
                              value={activeTextBlock?.fontFamily || 'sans'}
                              onChange={(e) => {
                                updateActiveTextBlockMeta({
                                  fontFamily: e.target.value as ContentBlock['fontFamily'],
                                });
                                activeEditor?.chain().focus().run();
                              }}
                              style={{ backgroundColor: inputBg, borderColor: resolvedBorder, color: inputTextColor }}
                              className="text-[10px] font-bold rounded-lg border px-1 py-1 md:w-full disabled:opacity-35"
                            >
                              <option value="sans">Sans</option>
                              <option value="serif">Serif</option>
                              <option value="mono">Mono</option>
                            </select>
                          </div>

                          {linkPopoverOpen && hasActive && (
                            <div
                              style={{ backgroundColor: surfaceBg, borderColor: resolvedBorder, color: resolvedText }}
                              className="et-admin-glass border rounded-xl p-3 shadow-xl w-[min(16rem,calc(100vw-2.5rem))] space-y-2 absolute left-0 md:left-20 top-full mt-2 md:top-24 md:mt-0 z-30"
                            >
                              <label style={labelStyle} className="block text-[10px] font-bold uppercase tracking-wide">
                                Hivatkozás URL
                              </label>
                              <input
                                type="url"
                                style={fieldStyle}
                                className={`${fieldClass} text-xs`}
                                value={linkUrlInput}
                                onChange={(e) => {
                                  setLinkUrlInput(e.target.value);
                                  setLinkError(null);
                                }}
                                placeholder="https://..."
                                autoFocus
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    const trimmed = linkUrlInput.trim();
                                    if (!trimmed) {
                                      activeEditor?.chain().focus().extendMarkRange('link').unsetLink().run();
                                      setLinkPopoverOpen(false);
                                      return;
                                    }
                                    const safeUrl = sanitizeExternalUrl(trimmed, {
                                      allowAutoHttps: true,
                                      allowRelative: true,
                                    });
                                    if (!safeUrl) {
                                      setLinkError('Csak biztonságos http(s) vagy relatív hivatkozás adható meg.');
                                      return;
                                    }
                                    activeEditor?.chain().focus().extendMarkRange('link').setLink({ href: safeUrl }).run();
                                    setLinkPopoverOpen(false);
                                  } else if (e.key === 'Escape') {
                                    e.stopPropagation();
                                    setLinkPopoverOpen(false);
                                  }
                                }}
                              />
                              {linkError && <p className="text-[11px] text-red-400 font-semibold">{linkError}</p>}
                              <div className="flex items-center justify-end gap-1.5">
                                {activeEditor?.isActive('link') && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      activeEditor?.chain().focus().extendMarkRange('link').unsetLink().run();
                                      setLinkPopoverOpen(false);
                                      setLinkError(null);
                                    }}
                                    className="px-2 py-1 rounded-lg border border-red-500/30 text-red-400 text-[11px] font-bold cursor-pointer mr-auto"
                                  >
                                    Törlés
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLinkPopoverOpen(false);
                                    setLinkError(null);
                                  }}
                                  style={{ backgroundColor: innerCardBg, borderColor: resolvedBorder, color: resolvedText }}
                                  className="px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer"
                                >
                                  Mégse
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const trimmed = linkUrlInput.trim();
                                    if (!trimmed) {
                                      activeEditor?.chain().focus().extendMarkRange('link').unsetLink().run();
                                      setLinkPopoverOpen(false);
                                      return;
                                    }
                                    const safeUrl = sanitizeExternalUrl(trimmed, {
                                      allowAutoHttps: true,
                                      allowRelative: true,
                                    });
                                    if (!safeUrl) {
                                      setLinkError('Csak biztonságos http(s) vagy relatív hivatkozás adható meg.');
                                      return;
                                    }
                                    activeEditor?.chain().focus().extendMarkRange('link').setLink({ href: safeUrl }).run();
                                    setLinkPopoverOpen(false);
                                  }}
                                  style={{ backgroundColor: accentColor, color: highlightTextColor }}
                                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer"
                                >
                                  Beszúrás
                                </button>
                              </div>
                            </div>
                          )}
                        </aside>
                      );
                    })()}

                    <div className="flex-1 min-w-0 w-full space-y-4">
                      {blocks.map((block, idx) => (
                      <div
                        key={block.id}
                        style={{ backgroundColor: blockBg, borderColor: cardBorder }}
                        className="border rounded-xl p-4 space-y-3 relative group transition-colors shadow-sm"
                      >
                        {/* BLOCK CONTROLS HEADER */}
                        <div style={{ borderColor: cardBorder }} className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b">
                          <div className="flex items-center gap-2">
                            <span style={{ backgroundColor: sectionBg, color: cardHighlight }} className="w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center">
                              {idx + 1}
                            </span>
                            <span style={{ color: textColor }} className="text-xs font-black uppercase tracking-wider">
                              {block.type === 'text' && '📝 Szöveg'}
                              {block.type === 'heading' && `📌 Címsor (${block.level || 'h2'})`}
                              {block.type === 'image' && '🖼️ Kép'}
                              {block.type === 'image_hotspot' && '📍 Interaktív képmagyarázat'}
                              {block.type === 'tool_brands_map' && '🌍 Interaktív Térkép'}
                              {block.type === 'gallery' && '🖼️🖼️ Képgaléria'}
                              {block.type === 'video' && '🎬 Beágyazott Videó'}
                              {block.type === 'list' && '• Pontozott Lista'}

                              {block.type === 'numbered_list' && '1. Számozott Lista'}
                              {block.type === 'table' && '📊 Táblázat'}
                              {block.type === 'highlight' && `💡 Kiemelés (${block.highlightType || 'Szakmai tipp'})`}
                              {block.type === 'warning' && '⚠️ Munkavédelem & Biztonság'}
                              {block.type === 'checklist' && '☑️ Minőségellenőrző Lista'}
                              {block.type === 'calculation' && '🧮 Számítás / Képlet'}
                              {block.type === 'divider' && '➖ Elválasztó Vonal'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveBlock(idx, 'up')}
                              className="p-1 text-gray-500 hover:text-white disabled:opacity-20"
                              title="Mozgatás fel"
                            >
                              <ChevronUp size={16} />
                            </button>
                            <button
                              type="button"
                              disabled={idx === blocks.length - 1}
                              onClick={() => moveBlock(idx, 'down')}
                              className="p-1 text-gray-500 hover:text-white disabled:opacity-20"
                              title="Mozgatás le"
                            >
                              <ChevronDown size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => duplicateBlock(idx)}
                              className="p-1 text-gray-500 hover:text-[#FFC400]"
                              title="Másolás"
                            >
                              <Copy size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeBlock(idx)}
                              className="p-1 text-gray-500 hover:text-red-400"
                              title="Törlés"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {/* BLOCK EDITORS */}
                        {block.type === 'text' && (
                          <TextBlockWysiwygEditor
                            block={block}
                            isActive={activeTextBlockId === block.id}
                            placeholder="Írd ide a bekezdés tartalmát..."
                            fieldStyle={fieldStyle}
                            borderColor={cardBorder}
                            accentColor={accentColor}
                            mutedTextColor={mutedTextColor}
                            onActivate={(blockId) => setActiveTextBlockId(blockId)}
                            onRegisterEditor={registerTextEditor}
                            onSelectionTick={bumpToolbarTick}
                            onChange={(val) => {
                              updateBlocks((list) => {
                                const next = [...list];
                                if (next[idx]) next[idx] = { ...next[idx], content: val };
                                return next;
                              });
                            }}
                          />
                        )}

                        {block.type === 'heading' && (
                          <div className="flex items-center gap-2">
                            <select
                              style={fieldStyle}
                              className={`${fieldClass} w-32 shrink-0`}
                              value={block.level || 'h2'}
                              onChange={(e) => {
                                const val = e.target.value as 'h2' | 'h3' | 'h4';
                                updateBlocks((list) => {
                                  const next = [...list];
                                  next[idx].level = val;
                                  return next;
                                });
                              }}
                            >
                              <option value="h2">H2 (Főfejezet)</option>
                              <option value="h3">H3 (Alfejezet)</option>
                              <option value="h4">H4 (Aféle)</option>
                            </select>
                            <input
                              style={fieldStyle}
                              className={fieldClass}
                              placeholder="Címsor szövege..."
                              value={block.content || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateBlocks((list) => {
                                  const next = [...list];
                                  next[idx].content = val;
                                  return next;
                                });
                              }}
                            />
                          </div>
                        )}

                        {block.type === 'image_hotspot' && (
                          <ImageHotspotEditor
                            imageUrl={block.imageUrl || ''}
                            imageAlt={block.imageAlt || ''}
                            imageCaption={block.imageCaption || ''}
                            hotspots={block.hotspots || []}
                            onChange={(updates) => {
                              updateBlocks((list) => {
                                const next = [...list];
                                next[idx] = { ...next[idx], ...updates };
                                return next;
                              });
                            }}
                            onUploadFile={(file) => {
                              void handleArticleImageUpload(block.id, file);
                            }}
                            isUploading={uploadingImageBlockId === block.id}
                            uploadError={imageUploadError?.blockId === block.id ? imageUploadError.message : null}
                            uploadSubtitle={`JPEG, PNG vagy WebP · legfeljebb ${Math.round(MAX_ARTICLE_IMAGE_BYTES / 1024 / 1024)} MB`}
                            fieldStyle={fieldStyle}
                            mutedTextColor={mutedTextColor}
                            cardBorder={cardBorder}
                            textColor={textColor}
                          />
                        )}

                        {block.type === 'tool_brands_map' && (
                          <UniversalMapBlockEditor
                            block={block}
                            fieldStyle={fieldStyle}
                            textColor={textColor}
                            mutedTextColor={mutedTextColor}
                            cardBorder={cardBorder}
                            onPatch={(patch) => {
                              updateBlocks((list) => {
                                const next = [...list];
                                next[idx] = { ...next[idx], ...patch };
                                return next;
                              });
                            }}
                          />
                        )}

                        {block.type === 'image' && (
                          <div className="space-y-3">
                            <div
                              className="rounded-lg border border-dashed p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                              style={{ borderColor: cardBorder, backgroundColor: 'rgba(148,163,184,0.04)' }}
                            >
                              <div>
                                <p style={labelStyle} className={labelClass}>Kép feltöltése</p>
                                <p style={{ color: mutedTextColor }} className="text-[11px]">
                                  JPEG, PNG vagy WebP · legfeljebb {Math.round(MAX_ARTICLE_IMAGE_BYTES / 1024 / 1024)} MB
                                </p>
                              </div>
                              <label className={`inline-flex items-center justify-center rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer border ${uploadingImageBlockId === block.id ? 'opacity-60 cursor-wait' : ''}`} style={{ borderColor: cardBorder, color: textColor }}>
                                {uploadingImageBlockId === block.id ? 'Feltöltés folyamatban…' : 'Fájl kiválasztása'}
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  className="sr-only"
                                  disabled={uploadingImageBlockId !== null}
                                  onChange={(event) => {
                                    const file = event.currentTarget.files?.[0];
                                    if (file) void handleArticleImageUpload(block.id, file);
                                    event.currentTarget.value = '';
                                  }}
                                />
                              </label>
                            </div>
                            {imageUploadError?.blockId === block.id && (
                              <p className="text-xs text-red-400" role="alert">{imageUploadError.message}</p>
                            )}
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label style={labelStyle} className={labelClass}>Kép URL (Közvetlen link, https://...)</label>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="https://images.pexels.com/photos/..."
                                  value={block.imageUrl || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].imageUrl = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                              <div>
                                <label style={labelStyle} className={labelClass}>Képaláírás</label>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Megjelenő felirat a kép alatt..."
                                  value={block.imageCaption || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].imageCaption = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label style={labelStyle} className={labelClass}>ALT Leíró Szöveg (SEO/Akadálymentes)</label>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Leírás képernyőolvasóknak..."
                                  value={block.imageAlt || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].imageAlt = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <div>
                                  <label style={labelStyle} className={labelClass}>Szélesség</label>
                                  <select
                                    style={fieldStyle}
                                    className={fieldClass}
                                    value={block.imageWidth || 'full'}
                                    onChange={(e) => {
                                      const val = e.target.value as ContentBlock['imageWidth'];
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        next[idx].imageWidth = val;
                                        return next;
                                      });
                                    }}
                                  >
                                    <option value="full">100% Teljes</option>
                                    <option value="large">Nagy (75%)</option>
                                    <option value="medium">Közepes (50%)</option>
                                    <option value="small">Kicsi (30%)</option>
                                  </select>
                                </div>
                                <div>
                                  <label style={labelStyle} className={labelClass}>Igazítás</label>
                                  <select
                                    style={fieldStyle}
                                    className={fieldClass}
                                    value={block.imageAlign || 'center'}
                                    onChange={(e) => {
                                      const val = e.target.value as ContentBlock['imageAlign'];
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        next[idx].imageAlign = val;
                                        return next;
                                      });
                                    }}
                                  >
                                    <option value="center">Középre</option>
                                    <option value="left">Balra</option>
                                    <option value="right">Jobbra</option>
                                  </select>
                                </div>
                              </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label style={labelStyle} className={labelClass}>Kép forrása (opcionális)</label>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Pl. ÉMI, gyártói dokumentáció, Pexels"
                                  value={block.imageSource || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].imageSource = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                              <div>
                                <label style={labelStyle} className={labelClass}>Forrás URL-je (opcionális)</label>
                                <input
                                  type="url"
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="https://www.pexels.com/"
                                  value={block.imageSourceUrl || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].imageSourceUrl = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                            </div>

                            <div>
                              <label style={labelStyle} className={labelClass}>Kép melletti magyarázó szöveg (opcionális)</label>
                              <textarea
                                style={fieldStyle}
                                className={`${fieldClass} min-h-[110px] resize-y`}
                                rows={4}
                                placeholder="Írd le, mit mutat a kép, vagy milyen szakmai részletre kell figyelni..."
                                value={block.content || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateBlocks((list) => {
                                    const next = [...list];
                                    next[idx].content = val;
                                    return next;
                                  });
                                }}
                              />
                              <p style={{ color: mutedTextColor }} className="mt-1 text-[11px]">
                                Ha megadsz magyarázatot, a publikus cikkoldalon a kép és a szöveg egymás mellett jelenik meg; mobilon egymás alá rendeződnek.
                              </p>
                            </div>

                            {block.imageUrl && (
                              <div style={{ borderColor: cardBorder }} className="h-32 w-full overflow-hidden rounded-lg border bg-black/40 flex items-center justify-center">
                                <img src={block.imageUrl} alt={block.imageAlt || 'Előnézet'} className="h-full w-full object-contain" />
                              </div>
                            )}
                          </div>
                        )}

                        {block.type === 'gallery' && (
                          <div className="space-y-3">
                            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
                              <label style={labelStyle} className={labelClass}>Képek a galériában ({block.galleryImages?.length || 0} db)</label>
                              <div className="flex items-center gap-2">
                                <label style={labelStyle} className={labelClass}>Galéria Megjelenése:</label>
                                <select
                                  style={fieldStyle}
                                  className={`${fieldClass} w-48`}
                                  value={block.galleryLayout || 'grid'}
                                  onChange={(e) => {
                                    const val = e.target.value as ContentBlock['galleryLayout'];
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].galleryLayout = val;
                                      return next;
                                    });
                                  }}
                                >
                                  <option value="grid">▦ Rács (2-3 oszlopos)</option>
                                  <option value="stacked">≡ Egymás alatti képek</option>
                                  <option value="lightbox">🔍 Kattintással nagyítható</option>
                                </select>
                              </div>
                            </div>

                            {block.galleryImages?.map((gImg, gIdx) => (
                              <div key={gImg.id} style={{ backgroundColor: sectionBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-2">
                                <div className="flex items-center justify-between border-b pb-1.5" style={{ borderColor: cardBorder }}>
                                  <span className="text-xs font-bold text-amber-400">#{gIdx + 1} Kép a galériában</span>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={gIdx === 0}
                                      onClick={() => {
                                        updateBlocks((list) => {
                                          const next = [...list];
                                          const imgs = [...(next[idx].galleryImages || [])];
                                          const temp = imgs[gIdx - 1];
                                          imgs[gIdx - 1] = imgs[gIdx];
                                          imgs[gIdx] = temp;
                                          next[idx].galleryImages = imgs;
                                          return next;
                                        });
                                      }}
                                      className="p-1 text-gray-400 hover:text-white disabled:opacity-20 cursor-pointer"
                                      title="Mozgatás fel"
                                    >
                                      <ChevronUp size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={gIdx === (block.galleryImages?.length || 0) - 1}
                                      onClick={() => {
                                        updateBlocks((list) => {
                                          const next = [...list];
                                          const imgs = [...(next[idx].galleryImages || [])];
                                          const temp = imgs[gIdx + 1];
                                          imgs[gIdx + 1] = imgs[gIdx];
                                          imgs[gIdx] = temp;
                                          next[idx].galleryImages = imgs;
                                          return next;
                                        });
                                      }}
                                      className="p-1 text-gray-400 hover:text-white disabled:opacity-20 cursor-pointer"
                                      title="Mozgatás le"
                                    >
                                      <ChevronDown size={14} />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        updateBlocks((list) => {
                                          const next = [...list];
                                          next[idx].galleryImages = next[idx].galleryImages?.filter((_, i) => i !== gIdx);
                                          return next;
                                        });
                                      }}
                                      className="p-1 text-gray-400 hover:text-red-400 cursor-pointer"
                                      title="Törlés"
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                  <input
                                    style={fieldStyle}
                                    className={fieldClass}
                                    placeholder="Kép URL (https://...)"
                                    value={gImg.url}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        const imgs = [...(next[idx].galleryImages || [])];
                                        imgs[gIdx].url = val;
                                        next[idx].galleryImages = imgs;
                                        return next;
                                      });
                                    }}
                                  />
                                  <label className="inline-flex items-center justify-center rounded-lg px-2 py-2 text-xs font-semibold cursor-pointer border" style={{ borderColor: cardBorder, color: textColor }}>
                                    {uploadingImageBlockId === `${block.id}:${gIdx}` ? 'Feltöltés…' : 'Kép feltöltése'}
                                    <input
                                      type="file"
                                      accept="image/jpeg,image/png,image/webp"
                                      className="sr-only"
                                      disabled={uploadingImageBlockId !== null}
                                      onChange={(event) => {
                                        const file = event.currentTarget.files?.[0];
                                        if (file) void handleArticleImageUpload(block.id, file, gIdx);
                                        event.currentTarget.value = '';
                                      }}
                                    />
                                  </label>
                                  <input
                                    style={fieldStyle}
                                    className={fieldClass}
                                    placeholder="Képaláírás"
                                    value={gImg.caption}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        const imgs = [...(next[idx].galleryImages || [])];
                                        imgs[gIdx].caption = val;
                                        next[idx].galleryImages = imgs;
                                        return next;
                                      });
                                    }}
                                  />
                                  <input
                                    style={fieldStyle}
                                    className={fieldClass}
                                    placeholder="ALT leíró szöveg"
                                    value={gImg.alt || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        const imgs = [...(next[idx].galleryImages || [])];
                                        imgs[gIdx].alt = val;
                                        next[idx].galleryImages = imgs;
                                        return next;
                                      });
                                    }}
                                  />
                                </div>
                                {imageUploadError?.blockId === `${block.id}:${gIdx}` && (
                                  <p className="text-xs text-red-400" role="alert">{imageUploadError.message}</p>
                                )}
                                {gImg.url && (
                                  <div className="h-24 w-full overflow-hidden rounded-lg border flex items-center justify-center bg-black/20" style={{ borderColor: cardBorder }}>
                                    <img src={gImg.url} alt={gImg.alt || 'Galériakép előnézete'} className="h-full w-full object-contain" />
                                  </div>
                                )}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  <input
                                    style={fieldStyle}
                                    className={fieldClass}
                                    placeholder="Kép forrása (pl. ÉMI, Pexels)"
                                    value={gImg.source || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        const imgs = [...(next[idx].galleryImages || [])];
                                        imgs[gIdx].source = val;
                                        next[idx].galleryImages = imgs;
                                        return next;
                                      });
                                    }}
                                  />
                                  <input
                                    type="url"
                                    style={fieldStyle}
                                    className={fieldClass}
                                    placeholder="Forrás URL-je (opcionális)"
                                    value={gImg.sourceUrl || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        const imgs = [...(next[idx].galleryImages || [])];
                                        imgs[gIdx].sourceUrl = val;
                                        next[idx].galleryImages = imgs;
                                        return next;
                                      });
                                    }}
                                  />
                                </div>
                              </div>
                            ))}

                            <button
                              type="button"
                              onClick={() => {
                                updateBlocks((list) => {
                                  const next = [...list];
                                  const imgs = [...(next[idx].galleryImages || [])];
                                  imgs.push({ id: Date.now().toString() + Math.random().toString(36).substring(2, 4), url: '', caption: '', alt: '', source: '', sourceUrl: '', prompt: '' });
                                  next[idx].galleryImages = imgs;
                                  return next;
                                });
                              }}
                              style={{ backgroundColor: sectionBg, borderColor: cardBorder, color: cardHighlight }}
                              className="px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1 cursor-pointer hover:opacity-90"
                            >
                              <Plus size={14} /> Új Kép Hozzáadása a Galériához
                            </button>
                          </div>
                        )}

                        {block.type === 'video' && (() => {
                          const videoInput = block.videoUrl || block.videoEmbedCode || '';
                          const parsed = parseAndSanitizeVideoInput(videoInput);

                          return (
                            <div className="space-y-4">
                              <div>
                                <div className="flex items-center justify-between mb-1.5">
                                  <label style={labelStyle} className={labelClass}>
                                    Videó URL vagy Beágyazott Iframe Kód *
                                  </label>
                                  {videoInput && (
                                    parsed.isValid ? (
                                      <span className="text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                                        <CheckCircle2 size={12} /> Szanitált {parsed.provider === 'youtube' ? 'YouTube' : 'Vimeo'} Beágyazás
                                      </span>
                                    ) : (
                                      <span className="text-[11px] font-bold text-red-400 bg-red-500/10 border border-red-500/30 px-2 py-0.5 rounded-md flex items-center gap-1">
                                        <AlertCircle size={12} /> {parsed.errorMessage || 'Érvénytelen beágyazási kód'}
                                      </span>
                                    )
                                  )}
                                </div>

                                <textarea
                                  style={fieldStyle}
                                  className={`${fieldClass} resize-none font-mono text-xs`}
                                  rows={2}
                                  placeholder="Illeszd be a YouTube / Vimeo linket (pl. https://www.youtube.com/watch?v=...) vagy az iframe beágyazási kódot..."
                                  value={videoInput}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    const res = parseAndSanitizeVideoInput(val);
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].videoUrl = val;
                                      next[idx].videoEmbedCode = val;
                                      if (res.isValid && res.provider) {
                                        next[idx].videoProvider = res.provider;
                                      }
                                      return next;
                                    });
                                  }}
                                />
                                <p className="text-[11px] opacity-60 mt-1">
                                  Kizárólag engedélyezett szolgáltatók (YouTube, Vimeo) fogadhatók el. A rendszer tisztítja és szanitálja az iframe kódot a biztonság érdekében.
                                </p>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label style={labelStyle} className={labelClass}>Videó Címe (Akadálymentességhez)</label>
                                  <input
                                    style={fieldStyle}
                                    className={fieldClass}
                                    placeholder="Pl. Betonozás folyamata és tömörítés..."
                                    value={block.videoTitle || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        next[idx].videoTitle = val;
                                        return next;
                                      });
                                    }}
                                  />
                                </div>
                                <div>
                                  <label style={labelStyle} className={labelClass}>Videó Leírása / Képaláírás</label>
                                  <input
                                    style={fieldStyle}
                                    className={fieldClass}
                                    placeholder="Rövid leírás a videó alatt..."
                                    value={block.videoDescription || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        next[idx].videoDescription = val;
                                        return next;
                                      });
                                    }}
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <label style={labelStyle} className={labelClass}>Opcionális Borítókép URL</label>
                                  <input
                                    style={fieldStyle}
                                    className={fieldClass}
                                    placeholder="https://..."
                                    value={block.videoPoster || ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        next[idx].videoPoster = val;
                                        return next;
                                      });
                                    }}
                                  />
                                </div>
                                <div>
                                  <label style={labelStyle} className={labelClass}>Megjelenési Szélesség</label>
                                  <select
                                    style={fieldStyle}
                                    className={fieldClass}
                                    value={block.videoWidth || 'normal'}
                                    onChange={(e) => {
                                      const val = e.target.value as ContentBlock['videoWidth'];
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        next[idx].videoWidth = val;
                                        return next;
                                      });
                                    }}
                                  >
                                    <option value="normal">Normál Szélesség</option>
                                    <option value="full">Teljes Szélesség (100%)</option>
                                  </select>
                                </div>
                                <div>
                                  <label style={labelStyle} className={labelClass}>Igazítás</label>
                                  <select
                                    style={fieldStyle}
                                    className={fieldClass}
                                    value={block.videoAlign || 'center'}
                                    onChange={(e) => {
                                      const val = e.target.value as ContentBlock['videoAlign'];
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        next[idx].videoAlign = val;
                                        return next;
                                      });
                                    }}
                                  >
                                    <option value="center">Középre</option>
                                    <option value="left">Balra</option>
                                    <option value="right">Jobbra</option>
                                  </select>
                                </div>
                              </div>

                              {parsed.isValid && parsed.embedUrl && (
                                <div className="space-y-2 pt-2 border-t" style={{ borderColor: cardBorder }}>
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                                    🎬 Videó Beágyazás Előnézete (16:9 képarány, Lazy Loading):
                                  </span>
                                  <div className="aspect-video w-full max-w-xl mx-auto rounded-xl overflow-hidden border border-gray-700 bg-black shadow-md">
                                    <iframe
                                      src={parsed.embedUrl}
                                      title={block.videoTitle || 'Videó előnézet'}
                                      loading="lazy"
                                      className="w-full h-full border-0"
                                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                      allowFullScreen
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}


                        {(block.type === 'list' || block.type === 'numbered_list') && (
                          <div className="space-y-2">
                            {block.items?.map((item, itemIdx) => (
                              <div key={itemIdx} className="flex items-center gap-2">
                                <span className="text-xs font-mono text-gray-500 w-5 text-center">
                                  {block.type === 'numbered_list' ? `${itemIdx + 1}.` : '•'}
                                </span>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Lista elem szövege..."
                                  value={item}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      const items = [...(next[idx].items || [])];
                                      items[itemIdx] = val;
                                      next[idx].items = items;
                                      return next;
                                    });
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].items = next[idx].items?.filter((_, i) => i !== itemIdx);
                                      return next;
                                    });
                                  }}
                                  className="p-1.5 text-gray-400 hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                updateBlocks((list) => {
                                  const next = [...list];
                                  const items = [...(next[idx].items || []), ''];
                                  next[idx].items = items;
                                  return next;
                                });
                              }}
                              style={{ backgroundColor: sectionBg, borderColor: cardBorder, color: cardHighlight }}
                              className="px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1 cursor-pointer hover:opacity-90"
                            >
                              <Plus size={14} /> Új Lista Elem
                            </button>
                          </div>
                        )}

                        {block.type === 'table' && (
                          <div className="space-y-3 overflow-x-auto">
                            <div className="flex items-center justify-between">
                              <label style={labelStyle} className={labelClass}>Táblázat Fejlécek és Sorok</label>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      const headers = [...(next[idx].tableHeaders || []), `Oszlop ${(next[idx].tableHeaders?.length || 0) + 1}`];
                                      const rows = (next[idx].tableRows || []).map((row) => [...row, '']);
                                      next[idx].tableHeaders = headers;
                                      next[idx].tableRows = rows;
                                      return next;
                                    });
                                  }}
                                  style={{ backgroundColor: sectionBg, borderColor: cardBorder, color: textColor }}
                                  className="px-2 py-1 text-[11px] font-bold rounded border cursor-pointer hover:opacity-90"
                                >
                                  + Oszlop
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      const colCount = next[idx].tableHeaders?.length || 2;
                                      const rows = [...(next[idx].tableRows || []), new Array(colCount).fill('')];
                                      next[idx].tableRows = rows;
                                      return next;
                                    });
                                  }}
                                  style={{ backgroundColor: sectionBg, borderColor: cardBorder, color: textColor }}
                                  className="px-2 py-1 text-[11px] font-bold rounded border cursor-pointer hover:opacity-90"
                                >
                                  + Sor
                                </button>
                              </div>
                            </div>

                            {/* HEADERS */}
                            <div className="flex gap-2">
                              {block.tableHeaders?.map((header, hIdx) => (
                                <input
                                  key={hIdx}
                                  style={fieldStyle}
                                  className={`${fieldClass} font-bold text-center min-w-[120px]`}
                                  value={header}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      const headers = [...(next[idx].tableHeaders || [])];
                                      headers[hIdx] = val;
                                      next[idx].tableHeaders = headers;
                                      return next;
                                    });
                                  }}
                                />
                              ))}
                            </div>

                            {/* ROWS */}
                            {block.tableRows?.map((row, rIdx) => (
                              <div key={rIdx} className="flex gap-2 items-center">
                                {row.map((cell, cIdx) => (
                                  <input
                                    key={cIdx}
                                    style={fieldStyle}
                                    className={`${fieldClass} min-w-[120px]`}
                                    value={cell}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      updateBlocks((list) => {
                                        const next = [...list];
                                        const rows = [...(next[idx].tableRows || [])];
                                        rows[rIdx] = [...rows[rIdx]];
                                        rows[rIdx][cIdx] = val;
                                        next[idx].tableRows = rows;
                                        return next;
                                      });
                                    }}
                                  />
                                ))}
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].tableRows = next[idx].tableRows?.filter((_, i) => i !== rIdx);
                                      return next;
                                    });
                                  }}
                                  className="p-1.5 text-gray-400 hover:text-red-400 shrink-0 cursor-pointer"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}

                        {block.type === 'highlight' && (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <select
                                style={fieldStyle}
                                className={fieldClass}
                                value={block.highlightType || 'Szakmai tipp'}
                                onChange={(e) => {
                                  const val = e.target.value as ContentBlock['highlightType'];
                                  updateBlocks((list) => {
                                    const next = [...list];
                                    next[idx].highlightType = val;
                                    return next;
                                  });
                                }}
                              >
                                <option value="Jó tudni">💡 Jó tudni</option>
                                <option value="Figyelem">⚠️ Figyelem</option>
                                <option value="Szakmai tipp">🔧 Szakmai tipp</option>
                                <option value="Fontos">📌 Fontos</option>
                                <option value="Biztonság">🛑 Biztonság</option>
                              </select>
                              <input
                                style={fieldStyle}
                                className={fieldClass}
                                placeholder="Kiemelés címe..."
                                value={block.highlightTitle || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateBlocks((list) => {
                                    const next = [...list];
                                    next[idx].highlightTitle = val;
                                    return next;
                                  });
                                }}
                              />
                            </div>
                            <textarea
                              style={fieldStyle}
                              className={`${fieldClass} resize-none`}
                              rows={2}
                              placeholder="Kiemelés szöveges tartalma..."
                              value={block.content || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateBlocks((list) => {
                                  const next = [...list];
                                  next[idx].content = val;
                                  return next;
                                });
                              }}
                            />
                          </div>
                        )}

                        {block.type === 'warning' && (
                          <div className="space-y-2">
                            <select
                              style={fieldStyle}
                              className={`${fieldClass} w-48`}
                              value={block.warningType || 'warning'}
                              onChange={(e) => {
                                const val = e.target.value as ContentBlock['warningType'];
                                updateBlocks((list) => {
                                  const next = [...list];
                                  next[idx].warningType = val;
                                  return next;
                                });
                              }}
                            >
                              <option value="warning">⚠️ Figyelem</option>
                              <option value="safety">🛑 Biztonság</option>
                              <option value="specialist">⚡ Szakember szükséges</option>
                              <option value="technical">📌 Műszaki feltétel</option>
                            </select>
                            <input
                              style={fieldStyle}
                              className={fieldClass}
                              placeholder="Figyelmeztető vagy biztonsági előírás..."
                              value={block.content || ''}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateBlocks((list) => {
                                  const next = [...list];
                                  next[idx].content = val;
                                  return next;
                                });
                              }}
                            />
                          </div>
                        )}

                        {block.type === 'checklist' && (
                          <div className="space-y-2">
                            {block.checkItems?.filter((ci) => ci && typeof ci.text === 'string').map((ci, ciIdx) => (
                              <div key={ci.id} className="flex items-center gap-2">
                                <CheckCircle2 size={16} className="text-gray-500 shrink-0" />
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Ellenőrző pont..."
                                  value={ci.text}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      const items = [...(next[idx].checkItems || [])];
                                      items[ciIdx].text = val;
                                      next[idx].checkItems = items;
                                      return next;
                                    });
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].checkItems = next[idx].checkItems?.filter((_, i) => i !== ciIdx);
                                      return next;
                                    });
                                  }}
                                  className="p-1.5 text-gray-400 hover:text-red-400 cursor-pointer"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                updateBlocks((list) => {
                                  const next = [...list];
                                  const items = [...(next[idx].checkItems || []), { id: Date.now().toString(), text: '' }];
                                  next[idx].checkItems = items;
                                  return next;
                                });
                              }}
                              style={{ backgroundColor: sectionBg, borderColor: cardBorder, color: cardHighlight }}
                              className="px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1 cursor-pointer hover:opacity-90"
                            >
                              <Plus size={14} /> Új Ellenőrző Pont
                            </button>
                          </div>
                        )}

                        {block.type === 'calculation' && (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label style={labelStyle} className={labelClass}>Kiinduló adatok</label>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Pl. Fal hossza: 4m, magasság: 2.5m"
                                  value={block.calcInput || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].calcInput = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                              <div>
                                <label style={labelStyle} className={labelClass}>Képlet</label>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Pl. 4 x 2.5 = 10 m²"
                                  value={block.calcFormula || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].calcFormula = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                              <div>
                                <label style={labelStyle} className={labelClass}>Eredmény</label>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Pl. 22 m² gipszkarton lap"
                                  value={block.calcResult || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].calcResult = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                              <div>
                                <label style={labelStyle} className={labelClass}>Megjegyzés / Hulladék</label>
                                <input
                                  style={fieldStyle}
                                  className={fieldClass}
                                  placeholder="Pl. 10% szorzóval számolva"
                                  value={block.calcNote || ''}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    updateBlocks((list) => {
                                      const next = [...list];
                                      next[idx].calcNote = val;
                                      return next;
                                    });
                                  }}
                                />
                              </div>
                            </div>
                          </div>
                        )}

                        {block.type === 'divider' && (
                          <div className="py-2 flex items-center justify-center">
                            <div style={{ borderColor: cardBorder }} className="w-full border-t" />
                          </div>
                        )}
                      </div>
                    ))}
                    </div>
                  </div>
                )}

                {/* ADD BLOCK TOOLBAR */}
                <div style={{ borderColor: cardBorder }} className="pt-4 border-t space-y-2">
                  <span style={{ color: cardHighlight }} className="text-xs font-black uppercase tracking-wider block mb-2">
                    + Tartalom Hozzáadása:
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {[
                      { type: 'text', label: 'Szöveg', icon: <Type size={14} /> },
                      { type: 'heading', label: 'Címsor', icon: <Heading size={14} /> },
                      { type: 'image', label: 'Kép', icon: <ImageIcon size={14} /> },
                      { type: 'image_hotspot', label: 'Interaktív képmagyarázat', icon: <MapPin size={14} /> },
                      { type: 'tool_brands_map', label: 'Térkép', icon: <Globe size={14} /> },
                      { type: 'gallery', label: 'Galéria', icon: <ImageIcon size={14} /> },
                      { type: 'video', label: 'Videó', icon: <Video size={14} /> },
                      { type: 'list', label: 'Lista', icon: <List size={14} /> },
                      { type: 'numbered_list', label: 'Számozott', icon: <ListOrdered size={14} /> },
                      { type: 'table', label: 'Táblázat', icon: <TableIcon size={14} /> },
                      { type: 'highlight', label: 'Kiemelés', icon: <Sparkles size={14} /> },
                      { type: 'warning', label: 'Munkavédelem', icon: <ShieldAlert size={14} /> },
                      { type: 'checklist', label: 'Checklist', icon: <CheckSquare size={14} /> },
                      { type: 'calculation', label: 'Számítás', icon: <Calculator size={14} /> },
                      { type: 'divider', label: 'Elválasztó', icon: <Minus size={14} /> },
                    ].map((btn) => (

                      <button
                        key={btn.type}
                        type="button"
                        onClick={() => addBlock(btn.type as ContentBlock['type'])}
                        style={{ backgroundColor: blockBg, borderColor: cardBorder, color: textColor }}
                        className="px-3 py-2 border rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer hover:opacity-90 shadow-sm"
                      >
                        {btn.icon} {btn.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* SECTION 4: SEO ÉS METAADATOK + JOBB OLDALSÓ PANEL */}
                </div>

                {/* OLDALSÓ BEÁLLÍTÁSOK ÉS PUBLIKÁLÁSI PANEL (DESKTOPON JOBB OLDAL) */}
                <aside className="lg:col-span-4 xl:col-span-3 space-y-6 lg:sticky lg:top-6 min-w-0">
                  {/* PUBLIKÁLÁS ÉS MEGJELENÉS */}
                  <div
                    style={{ backgroundColor: surfaceBg, borderColor: resolvedBorder, color: resolvedText }}
                    className="et-admin-glass border rounded-2xl p-5 space-y-4 shadow-sm"
                  >
                    <div style={{ borderColor: resolvedBorder }} className="flex items-center gap-2 pb-2.5 border-b">
                      <Wrench size={16} style={{ color: accentColor }} />
                      <h3 style={{ color: accentColor }} className="text-xs font-black uppercase tracking-wider">
                        Publikálás &amp; Beállítások
                      </h3>
                    </div>

                    <div>
                      <label style={labelStyle} className={labelClass}>Publikálási Státusz</label>
                      <select
                        style={fieldStyle}
                        className={fieldClass}
                        value={form.status}
                        onChange={(e) => updateForm('status', e.target.value as Article['status'])}
                      >
                        {allowedStatusOptions.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    </div>

                    {form.status === 'rejected' && (
                      <div>
                        <label style={labelStyle} className={labelClass}>
                          Elutasítás Indoklása (rejection_note) <span className="text-red-400">*</span>
                        </label>
                        <textarea
                          style={fieldStyle}
                          className={`${fieldClass} resize-none`}
                          rows={2}
                          value={form.rejection_note}
                          onChange={(e) => updateForm('rejection_note', e.target.value)}
                          placeholder="Kérjük adja meg az elutasítás pontos okát..."
                        />
                      </div>
                    )}

                    <div>
                      <label style={labelStyle} className={labelClass}>Cikk Típusa *</label>
                      <div className="relative">
                        <select
                          style={fieldStyle}
                          className={`${fieldClass} ${lockedArticleType ? 'opacity-85 cursor-not-allowed border-amber-500/50 pr-24' : ''}`}
                          value={form.article_type}
                          disabled={Boolean(lockedArticleType)}
                          onChange={(e) => updateForm('article_type', e.target.value as FormState['article_type'])}
                        >
                          {hasModuleActionPermission(profile?.role, 'news', 'view') && hasModuleActionPermission(profile?.role, 'news', isCreate ? 'create' : 'edit') && (
                            <option value="hirek">Hír</option>
                          )}
                          {hasModuleActionPermission(profile?.role, 'articles', 'view') && hasModuleActionPermission(profile?.role, 'articles', isCreate ? 'create' : 'edit') && (
                            <option value="ujdonsagok">Szakmai cikk / újdonság</option>
                          )}
                          {hasModuleActionPermission(profile?.role, 'guides', 'view') && hasModuleActionPermission(profile?.role, 'guides', isCreate ? 'create' : 'edit') && (
                            <option value="utmutatok">Kivitelezési útmutató</option>
                          )}
                        </select>
                        {lockedArticleType && (
                          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1 text-[11px] text-amber-400 font-bold pointer-events-none bg-black/80 px-2 py-0.5 rounded border border-amber-500/30">
                            <Lock size={12} />
                            <span>Rögzítve</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <label style={labelStyle} className={labelClass}>Kategória</label>
                      <select
                        style={fieldStyle}
                        className={fieldClass}
                        value={form.category_id}
                        onChange={(e) => updateForm('category_id', e.target.value)}
                      >
                        <option value="">— Nincs —</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>{c.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label style={labelStyle} className={labelClass}>Olvasási Idő (perc)</label>
                        <button
                          type="button"
                          onClick={handleAutoReadTime}
                          style={{ color: accentColor }}
                          className="text-[11px] font-bold hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Calculator size={11} /> Automatikus
                        </button>
                      </div>
                      <input
                        type="number"
                        min={1}
                        style={fieldStyle}
                        className={fieldClass}
                        value={form.read_time}
                        onChange={(e) => updateForm('read_time', Number(e.target.value))}
                      />
                    </div>

                    <div>
                      <label style={labelStyle} className={labelClass}>Szerző / Forrás</label>
                      <input
                        style={fieldStyle}
                        className={fieldClass}
                        value={form.author}
                        onChange={(e) => updateForm('author', e.target.value)}
                        placeholder={profile?.role === 'editor' ? (profile.full_name?.trim() || 'Szerző neve') : 'ÉpítőTudás Szerkesztőség'}
                      />
                    </div>

                    <div>
                      <label style={labelStyle} className={labelClass}>Borítókép URL</label>
                      <input
                        style={fieldStyle}
                        className={fieldClass}
                        value={form.featured_image}
                        onChange={(e) => updateForm('featured_image', e.target.value)}
                        placeholder="https://..."
                      />
                      {form.featured_image.trim() && (
                        <div style={{ borderColor: resolvedBorder, backgroundColor: inputBg }} className="mt-2.5 rounded-xl overflow-hidden border h-28">
                          <img
                            src={form.featured_image}
                            alt="Borítókép előnézet"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}

                      <div className="mt-3 space-y-2.5">
                        <div>
                          <label style={labelStyle} className={labelClass}>Borítókép forrása (opcionális)</label>
                          <input
                            style={fieldStyle}
                            className={fieldClass}
                            value={seo.coverImageSource || ''}
                            onChange={(e) => {
                              setSeo((prev) => ({ ...prev, coverImageSource: e.target.value }));
                              setDirty(true);
                            }}
                            placeholder="Pl. Pexels, ÉMI, saját fotó"
                          />
                        </div>
                        <div>
                          <label style={labelStyle} className={labelClass}>Borítókép forrás URL-je (opcionális)</label>
                          <input
                            type="url"
                            style={fieldStyle}
                            className={fieldClass}
                            value={seo.coverImageSourceUrl || ''}
                            onChange={(e) => {
                              setSeo((prev) => ({ ...prev, coverImageSourceUrl: e.target.value }));
                              setDirty(true);
                            }}
                            placeholder="https://..."
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* SEO ÉS METAADATOK */}
                  <div
                    style={{ backgroundColor: surfaceBg, borderColor: resolvedBorder, color: resolvedText }}
                    className="et-admin-glass border rounded-2xl p-5 space-y-4 shadow-sm"
                  >
                    <div style={{ borderColor: resolvedBorder }} className="flex items-center gap-2 pb-2.5 border-b">
                      <Tag size={16} style={{ color: accentColor }} />
                      <h3 style={{ color: accentColor }} className="text-xs font-black uppercase tracking-wider">
                        SEO és Metaadatok
                      </h3>
                    </div>

                    <div>
                      <label style={labelStyle} className={labelClass}>SEO Cím</label>
                      <input
                        style={fieldStyle}
                        className={fieldClass}
                        placeholder="Keresőoptimalizált cím..."
                        value={seo.seoTitle}
                        onChange={(e) => {
                          setSeo((prev) => ({ ...prev, seoTitle: e.target.value }));
                          setDirty(true);
                        }}
                      />
                    </div>

                    <div>
                      <label style={labelStyle} className={labelClass}>Meta Leírás</label>
                      <textarea
                        style={fieldStyle}
                        className={`${fieldClass} resize-none`}
                        rows={2}
                        placeholder="Keresőmotor leírás..."
                        value={seo.metaDescription}
                        onChange={(e) => {
                          setSeo((prev) => ({ ...prev, metaDescription: e.target.value }));
                          setDirty(true);
                        }}
                      />
                    </div>

                    <div>
                      <label style={labelStyle} className={labelClass}>Fő Kulcsszó</label>
                      <input
                        style={fieldStyle}
                        className={fieldClass}
                        placeholder="Pl. lemezmegmunkálás"
                        value={seo.primaryKeyword}
                        onChange={(e) => {
                          setSeo((prev) => ({ ...prev, primaryKeyword: e.target.value }));
                          setDirty(true);
                        }}
                      />
                    </div>

                    <div>
                      <label style={labelStyle} className={labelClass}>Kapcsolódó Kulcsszavak</label>
                      <input
                        style={fieldStyle}
                        className={fieldClass}
                        placeholder="Pl. alaksajtolás, hidegalakítás, sajtolás"
                        value={seo.relatedKeywords}
                        onChange={(e) => {
                          setSeo((prev) => ({ ...prev, relatedKeywords: e.target.value }));
                          setDirty(true);
                        }}
                      />
                    </div>
                  </div>

                  {/* MENTÉSI ÁLLAPOT ÉS MŰVELETEK */}
                  <div
                    style={{ backgroundColor: surfaceBg, borderColor: resolvedBorder, color: resolvedText }}
                    className="et-admin-glass border rounded-2xl p-5 space-y-3 shadow-sm"
                  >
                    <p className="text-[11px] leading-relaxed" style={{ color: resolvedMuted }}>
                      Csak „Közzétéve (Published)” státuszú cikkek jelennek meg a nyilvános Tudástárban.
                    </p>

                    {saveStatus === 'saving' && (
                      <div className="flex items-center gap-2 px-3 py-2 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold rounded-xl">
                        <span className="w-3.5 h-3.5 border-2 border-amber-400 border-t-transparent rounded-full animate-spin shrink-0" />
                        Mentés folyamatban...
                      </div>
                    )}

                    {saveStatus === 'success' && (
                      <div className="flex items-center gap-2 px-3 py-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold rounded-xl">
                        <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                        A módosítások sikeresen mentve.
                      </div>
                    )}

                    {(saveStatus === 'error' || error) && (
                      <div className="flex items-center gap-2 px-3 py-2 bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold rounded-xl">
                        <AlertCircle size={16} className="text-red-400 shrink-0" />
                        {error || 'A mentés nem sikerült. Próbáld újra.'}
                      </div>
                    )}

                    <div className="flex items-center gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={handleRequestClose}
                        disabled={saving}
                        style={{ backgroundColor: innerCardBg, borderColor: resolvedBorder, color: resolvedText }}
                        className="et-admin-btn-secondary et-focus-ring border px-4 py-2 flex-1 justify-center cursor-pointer disabled:opacity-50"
                      >
                        Mégse
                      </button>
                      <button
                        type="submit"
                        disabled={saving}
                        style={{ backgroundColor: accentColor, color: highlightTextColor }}
                        className="et-admin-btn-primary et-focus-ring px-4 py-2 flex-1 justify-center shadow-sm cursor-pointer disabled:opacity-60"
                      >
                        {saving ? (
                          <>
                            <span className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin shrink-0" />
                            Mentés...
                          </>
                        ) : (
                          <>
                            <Save size={15} /> {isCreate ? 'Létrehozás' : 'Mentés'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </aside>
              </div>
            )}
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={Boolean(pendingTemplateKey)}
        title="Sablon betöltése"
        message="Biztosan betöltöd a sablont? A jelenlegi blokkok felülíródnak."
        confirmLabel="Betöltés"
        onConfirm={() => {
          if (pendingTemplateKey && STARTER_TEMPLATES[pendingTemplateKey]) {
            setBlocks(STARTER_TEMPLATES[pendingTemplateKey].getBlocks());
            setDirty(true);
          }
          setPendingTemplateKey(null);
        }}
        onCancel={() => setPendingTemplateKey(null)}
      />

      <ConfirmDialog
        open={confirmDiscardOpen}
        title="Nem mentett módosítások"
        message="Vannak el nem mentett módosítások. Biztosan bezárod a szerkesztőt? A nem mentett változtatások elvesznek."
        confirmLabel="Bezárás mentés nélkül"
        cancelLabel="Maradok"
        destructive
        onConfirm={() => {
          setConfirmDiscardOpen(false);
          onClose();
        }}
        onCancel={() => setConfirmDiscardOpen(false)}
      />
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(editorContent, document.body) : editorContent;
}

export default EditArticleModal;
