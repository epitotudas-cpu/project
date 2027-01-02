import React, { Component, Suspense, lazy, useState } from 'react';
import { AlertTriangle, CheckSquare, Check, Lightbulb, ShieldCheck, ExternalLink, MapPin } from 'lucide-react';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import {
  parseBlocksFromContent,
  parseAndSanitizeVideoInput,
  SOURCE_TYPE_MAP,
  type ContentBlock,
  type ImageHotspot,
  clampHotspotCoord,
  getHotspotKind,
  getHotspotColor,
  getHotspotStrokeWidth,
  getHotspotDisplayNumber,
} from './EditArticleModal';

const Model3DViewer = lazy(() => import('./Model3DViewer'));
const ToolBrandsWorldMap = lazy(() => import('./ToolBrandsWorldMap'));

class Model3DErrorBoundary extends Component<
  { children: React.ReactNode; message?: string },
  { hasError: boolean }
> {
  constructor(props: { children: React.ReactNode; message?: string }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="my-6 rounded-2xl border border-amber-500/30 bg-[#081e36] p-5 text-center text-xs text-amber-200">
          {this.props.message || 'A 3D modell megjelenítő betöltése közben hiba történt.'}
        </div>
      );
    }
    return this.props.children;
  }
}

function InteractiveHotspotBlock({ block }: { block: ContentBlock }) {
  const safeImageUrl = sanitizeExternalUrl(block.imageUrl, {
    allowAutoHttps: true,
    allowRelative: true,
  });
  const hotspots: ImageHotspot[] = Array.isArray(block.hotspots) ? block.hotspots : [];
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(
    () => hotspots[0]?.id ?? null
  );
  const [failedImageUrl, setFailedImageUrl] = useState<string | null>(null);
  const imageLoadFailed = failedImageUrl === safeImageUrl;

  if (!safeImageUrl) return null;

  const interactiveHotspots = hotspots.filter(
    (h) =>
      getHotspotKind(h) === 'point' ||
      getHotspotKind(h) === 'numbered' ||
      Boolean(h.title?.trim()) ||
      Boolean(h.description?.trim())
  );
  const activeHotspot =
    interactiveHotspots.find((h) => h.id === activeHotspotId) || interactiveHotspots[0] || null;

  return (
    <figure className="my-6 rounded-2xl border border-[#14b8a6]/30 bg-[#081e36] text-[#f8fafc] overflow-hidden shadow-lg">
      <div className="flex items-center justify-between gap-2 px-4 py-2.5 bg-[#0b2a4a] border-b border-[#14b8a6]/25">
        <div className="flex items-center gap-2 min-w-0">
          <MapPin className="w-4 h-4 text-[#2dd4bf] shrink-0" />
          <span className="text-xs font-bold tracking-wide text-[#f8fafc] truncate">
            {block.imageCaption?.trim() || 'Interaktív képmagyarázó'}
          </span>
        </div>
        {hotspots.length > 0 && (
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#8b5cf6]/20 text-[#ddd6fe] border border-[#8b5cf6]/35 shrink-0">
            {hotspots.length} jelölés
          </span>
        )}
      </div>

      <div className="flex justify-center w-full bg-[#051424]">
        {imageLoadFailed ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 px-6 text-center text-xs text-amber-200">
            <AlertTriangle className="w-6 h-6 text-amber-400" />
            <p className="font-semibold">A képmagyarázó ábra nem tölthető be.</p>
            <p className="text-[11px] text-[#94a3b8] break-all max-w-md">
              Ellenőrizd a kép URL-jét a szerkesztőben ({safeImageUrl}).
            </p>
          </div>
        ) : (
        <div className="relative inline-block max-w-full">
          <img
            src={safeImageUrl}
            alt={block.imageAlt || block.imageCaption || 'Interaktív szakmai ábra'}
            onError={() => setFailedImageUrl(safeImageUrl)}
            className="block max-w-full h-auto max-h-[520px]"
          />

          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full pointer-events-none z-10"
          >
            <defs>
              {hotspots
                .filter((h) => getHotspotKind(h) === 'arrow')
                .map((h) => (
                  <marker
                    key={`viewer-arrow-marker-${h.id}`}
                    id={`viewer-arrow-${h.id}`}
                    markerWidth="6"
                    markerHeight="6"
                    refX="5"
                    refY="3"
                    orient="auto"
                    markerUnits="strokeWidth"
                  >
                    <path d="M0,0.5 L6,3 L0,5.5 Z" fill={getHotspotColor(h)} />
                  </marker>
                ))}
            </defs>
            {hotspots.map((hotspot) => {
              const kind = getHotspotKind(hotspot);
              if (kind !== 'arrow' && kind !== 'line') return null;
              const x1 = clampHotspotCoord(hotspot.x);
              const y1 = clampHotspotCoord(hotspot.y);
              const x2 = clampHotspotCoord(hotspot.x2 ?? x1 + 14);
              const y2 = clampHotspotCoord(hotspot.y2 ?? y1 + 10);
              const color = getHotspotColor(hotspot);
              const sw = getHotspotStrokeWidth(hotspot);
              const hasDetails = Boolean(hotspot.title?.trim() || hotspot.description?.trim());
              const isActive = activeHotspot?.id === hotspot.id;
              return (
                <g
                  key={`viewer-vec-${hotspot.id}`}
                  className={hasDetails ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'}
                  onClick={() => {
                    if (hasDetails) setActiveHotspotId(hotspot.id);
                  }}
                >
                  {hasDetails && (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="transparent"
                      strokeWidth={Math.max(12, sw + 8)}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  {isActive && hasDetails && (
                    <line
                      x1={x1}
                      y1={y1}
                      x2={x2}
                      y2={y2}
                      stroke="#ffffff"
                      strokeWidth={sw + 3}
                      strokeOpacity={0.5}
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={color}
                    strokeWidth={sw}
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                    markerEnd={kind === 'arrow' ? `url(#viewer-arrow-${hotspot.id})` : undefined}
                  />
                </g>
              );
            })}
          </svg>

          {hotspots.map((hotspot) => {
            const kind = getHotspotKind(hotspot);
            if (kind === 'arrow' || kind === 'line') return null;
            const isActive = activeHotspot?.id === hotspot.id;
            const x = clampHotspotCoord(hotspot.x);
            const y = clampHotspotCoord(hotspot.y);
            const num = getHotspotDisplayNumber(hotspots, hotspot.id) ?? 1;
            const isNumbered = kind === 'numbered';
            return (
              <button
                key={hotspot.id}
                type="button"
                onClick={() => setActiveHotspotId(hotspot.id)}
                aria-label={`${isNumbered ? 'Számozott jelölő' : 'Magyarázó pont'} ${num}: ${hotspot.title || 'Részlet'}`}
                aria-pressed={isActive}
                style={{ left: `${x}%`, top: `${y}%` }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-7 h-7 sm:w-8 sm:h-8 ${
                  isNumbered ? 'rounded-lg' : 'rounded-full'
                } text-xs font-extrabold flex items-center justify-center border-2 transition-all cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#2dd4bf] focus:ring-offset-2 focus:ring-offset-[#081e36] ${
                  isActive
                    ? isNumbered
                      ? 'bg-[#397FE0] text-white border-[#f8fafc] scale-115 shadow-lg z-20'
                      : 'bg-[#14b8a6] text-[#051a2e] border-[#f8fafc] scale-115 shadow-lg z-20'
                    : isNumbered
                    ? 'bg-[#1e3a5f]/95 text-white border-[#60a5fa] hover:bg-[#397FE0] hover:scale-105 shadow-md z-10'
                    : 'bg-[#0b2a4a]/95 text-[#f8fafc] border-[#2dd4bf] hover:bg-[#14b8a6]/90 hover:text-[#051a2e] hover:scale-105 shadow-md z-10'
                }`}
              >
                {num}
              </button>
            );
          })}
        </div>
        )}
      </div>

      {interactiveHotspots.length > 0 && (
        <div className="p-4 space-y-3 bg-[#0b2a4a]/70 border-t border-[#14b8a6]/20">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Magyarázó pontok">
            {interactiveHotspots.map((hotspot) => {
              const isActive = activeHotspot?.id === hotspot.id;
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
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveHotspotId(hotspot.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#2dd4bf] ${
                    isActive
                      ? 'bg-[#14b8a6] text-[#051a2e] border-[#2dd4bf]'
                      : 'bg-[#081e36] text-[#cbd5e1] border-white/15 hover:border-[#2dd4bf]/60 hover:text-white'
                  }`}
                >
                  <span>{badge}</span>
                  <span className="max-w-[160px] truncate">{hotspot.title || 'Részlet'}</span>
                </button>
              );
            })}
          </div>

          {activeHotspot && (
            <div className="rounded-xl border border-[#8b5cf6]/30 bg-[#081e36]/90 p-3.5 space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-[#14b8a6] text-[#051a2e] text-[11px] font-extrabold shrink-0">
                  {getHotspotDisplayNumber(hotspots, activeHotspot.id) ??
                    (getHotspotKind(activeHotspot) === 'arrow' ? '→' : '—')}
                </span>
                <h4 className="text-sm font-bold text-[#f8fafc]">
                  {activeHotspot.title || 'Magyarázó pont'}
                </h4>
              </div>
              {activeHotspot.description ? (
                <p className="text-sm leading-relaxed text-[#e2e8f0] whitespace-pre-line pl-7">
                  {activeHotspot.description}
                </p>
              ) : (
                <p className="text-xs italic text-[#94a3b8] pl-7">
                  Ehhez a ponthoz még nincs részletes leírás megadva.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

function hashChecklistText(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function renderImageSourceLine(source?: string, sourceUrl?: string, compact = false) {
  const trimmedSource = source?.trim() || '';
  const label = trimmedSource
    ? (/^(forrás|fotó)\s*:/i.test(trimmedSource) ? trimmedSource : `Forrás: ${trimmedSource}`)
    : '';
  const safeUrl = sourceUrl ? sanitizeExternalUrl(sourceUrl, { allowAutoHttps: true }) : null;
  if (!label && !safeUrl) return null;
  const displayText = label || 'Forrás';
  return (
    <small className={`block text-gray-500 font-medium ${compact ? 'text-[10px] mt-0.5 truncate' : 'text-[11px] mt-1'}`}>
      {safeUrl ? (
        <a href={safeUrl} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()} className="text-teal-700 hover:text-teal-800 underline underline-offset-2 transition-colors">
          {displayText}
        </a>
      ) : <span>{displayText}</span>}
    </small>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function renderFormattedInlineText(text: string, keyPrefix = 'inline'): React.ReactNode {
  if (!text) return text;
  const tokenRegex = /(\[[^\]\n]+\]\([^)\n]+\)|\*\*[^*\n]+\*\*|~~[^~\n]+~~|<u>[^<\n]+<\/u>|\*[^\s*\n](?:[^*\n]*[^\s*\n])?\*)/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;

    if (token.startsWith('[')) {
      const linkMatch = token.match(/^\[([^\]\n]+)\]\(([^)\n]+)\)$/);
      if (linkMatch) {
        const [, label, rawUrl] = linkMatch;
        const safeUrl = sanitizeExternalUrl(rawUrl, { allowAutoHttps: true });
        if (safeUrl) {
          parts.push(
            <a
              key={key}
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-accent underline underline-offset-2 hover:opacity-80 font-medium"
            >
              {label}
            </a>
          );
        } else {
          parts.push(label);
        }
      } else {
        parts.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key} className="font-bold text-gray-900">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      parts.push(
        <del key={key} className="line-through opacity-75">
          {token.slice(2, -2)}
        </del>
      );
    } else if (token.startsWith('<u>') && token.endsWith('</u>')) {
      parts.push(
        <u key={key} className="underline underline-offset-2">
          {token.slice(3, -4)}
        </u>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={key} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      parts.push(token);
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}

const MARKDOWN_IMAGE_LINE_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)$/;
const MARKDOWN_TABLE_SEP_RE = /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/;

function parseMarkdownTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isMarkdownTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false;
  const header = lines[index].trim();
  const separator = lines[index + 1].trim();
  return header.includes('|') && MARKDOWN_TABLE_SEP_RE.test(separator);
}

function expandInlineHeadingList(line: string): string[] {
  const match = line.match(/^(#{2,4}\s+.+?:)\s+(-\s+.+)$/);
  if (!match) return [line];
  const headingPart = match[1];
  const listTail = match[2].replace(/\s+-\s+(?=\*\*)/g, '\n- ');
  return [headingPart, ...listTail.split('\n')];
}

// eslint-disable-next-line react-refresh/only-export-components
export function renderFormattedTextBlock(text: string, keyPrefix = 'txt'): React.ReactNode {
  const lines = text.split('\n').flatMap(expandInlineHeadingList);
  const nodes: React.ReactNode[] = [];
  let idx = 0;
  let segmentIdx = 0;

  while (idx < lines.length) {
    const line = lines[idx];

    const headingMatch = line.match(/^(#{2,4})\s+(.*)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      if (level === 2) {
        nodes.push(
          <h2
            key={`${keyPrefix}-h2-${segmentIdx++}`}
            className="text-2xl md:text-3xl font-extrabold text-gray-900 mt-8 mb-3 border-b border-gray-200 pb-2"
          >
            {renderFormattedInlineText(headingText, `${keyPrefix}-h2i-${segmentIdx}`)}
          </h2>
        );
      } else if (level === 3) {
        nodes.push(
          <h3
            key={`${keyPrefix}-h3-${segmentIdx++}`}
            className="text-xl font-bold text-gray-900 mt-6 mb-2"
          >
            {renderFormattedInlineText(headingText, `${keyPrefix}-h3i-${segmentIdx}`)}
          </h3>
        );
      } else {
        nodes.push(
          <h4
            key={`${keyPrefix}-h4-${segmentIdx++}`}
            className="text-lg font-semibold text-gray-900 mt-5 mb-2"
          >
            {renderFormattedInlineText(headingText, `${keyPrefix}-h4i-${segmentIdx}`)}
          </h4>
        );
      }
      idx += 1;
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (idx < lines.length && /^>\s?/.test(lines[idx])) {
        quoteLines.push(lines[idx].replace(/^>\s?/, ''));
        idx += 1;
      }
      nodes.push(
        <blockquote
          key={`${keyPrefix}-q-${segmentIdx++}`}
          className="my-4 pl-4 border-l-4 border-accent/60 bg-gray-50/80 py-2.5 pr-4 rounded-r-xl italic text-gray-700 whitespace-pre-line"
        >
          {renderFormattedInlineText(quoteLines.join('\n'), `${keyPrefix}-qi-${segmentIdx}`)}
        </blockquote>
      );
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      const bulletItems: string[] = [];
      while (idx < lines.length && /^[-*]\s+/.test(lines[idx])) {
        bulletItems.push(lines[idx].replace(/^[-*]\s+/, ''));
        idx += 1;
      }
      nodes.push(
        <ul
          key={`${keyPrefix}-ul-${segmentIdx++}`}
          className="my-4 space-y-1.5 pl-6 list-disc text-gray-800 text-base md:text-lg leading-relaxed"
        >
          {bulletItems.map((item, itemIdx) => (
            <li key={itemIdx}>{renderFormattedInlineText(item, `${keyPrefix}-uli-${segmentIdx}-${itemIdx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(line)) {
      const orderedItems: string[] = [];
      while (idx < lines.length && /^\d+\.\s+/.test(lines[idx])) {
        orderedItems.push(lines[idx].replace(/^\d+\.\s+/, ''));
        idx += 1;
      }
      nodes.push(
        <ol
          key={`${keyPrefix}-ol-${segmentIdx++}`}
          className="my-4 space-y-1.5 pl-6 list-decimal text-gray-800 text-base md:text-lg leading-relaxed"
        >
          {orderedItems.map((item, itemIdx) => (
            <li key={itemIdx}>{renderFormattedInlineText(item, `${keyPrefix}-oli-${segmentIdx}-${itemIdx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    const imgMatch = line.trim().match(MARKDOWN_IMAGE_LINE_RE);
    if (imgMatch) {
      const safeImgUrl = sanitizeExternalUrl(imgMatch[2], { allowAutoHttps: true, allowRelative: true });
      if (safeImgUrl) {
        let caption: string | undefined;
        if (idx + 1 < lines.length) {
          const capMatch = lines[idx + 1].trim().match(/^\*([^*]+)\*$/);
          if (capMatch) {
            caption = capMatch[1].trim();
            idx += 1;
          }
        }
        nodes.push(
          <figure key={`${keyPrefix}-img-${segmentIdx++}`} className="my-6 rounded-3xl overflow-hidden border border-gray-200 shadow-sm bg-gray-50 max-w-full">
            <img src={safeImgUrl} alt={imgMatch[1] || ''} className="w-full h-auto max-h-[550px] object-cover" loading="lazy" />
            {caption && (
              <figcaption className="p-3.5 text-center text-xs text-gray-600 bg-gray-100/80 italic border-t border-gray-200 font-medium">
                {caption}
              </figcaption>
            )}
          </figure>
        );
        idx += 1;
        continue;
      }
    }

    if (isMarkdownTableStart(lines, idx)) {
      const headers = parseMarkdownTableCells(lines[idx]);
      idx += 2;
      const rows: string[][] = [];
      while (idx < lines.length && lines[idx].trim().includes('|') && lines[idx].trim() !== '') {
        rows.push(parseMarkdownTableCells(lines[idx]));
        idx += 1;
      }
      nodes.push(
        <div key={`${keyPrefix}-tbl-${segmentIdx++}`} className="my-6 overflow-x-auto rounded-2xl border border-gray-200 shadow-2xs">
          <table className="w-full text-left border-collapse text-sm md:text-base">
            <thead className="bg-gray-100 text-gray-900 font-bold border-b border-gray-200">
              <tr>
                {headers.map((header, hIdx) => (
                  <th key={hIdx} className="px-4 py-3 whitespace-nowrap">
                    {renderFormattedInlineText(header, `${keyPrefix}-th-${segmentIdx}-${hIdx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-gray-50/70">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-4 py-3 text-gray-800">
                      {renderFormattedInlineText(row[cIdx] || '', `${keyPrefix}-td-${segmentIdx}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      idx < lines.length &&
      !/^#{2,4}\s+/.test(lines[idx]) &&
      !/^>\s?/.test(lines[idx]) &&
      !/^[-*]\s+/.test(lines[idx]) &&
      !/^\d+\.\s+/.test(lines[idx]) &&
      !MARKDOWN_IMAGE_LINE_RE.test(lines[idx].trim()) &&
      !isMarkdownTableStart(lines, idx)
    ) {
      paragraphLines.push(lines[idx]);
      idx += 1;
    }
    if (paragraphLines.length === 0) {
      paragraphLines.push(lines[idx]);
      idx += 1;
    }
    const paragraphText = paragraphLines.join('\n');
    nodes.push(
      <p
        key={`${keyPrefix}-p-${segmentIdx++}`}
        className="text-gray-800 text-base md:text-lg leading-relaxed my-4 whitespace-pre-line"
      >
        {renderFormattedInlineText(paragraphText, `${keyPrefix}-pi-${segmentIdx}`)}
      </p>
    );
  }

  return nodes.length === 1 ? nodes[0] : <>{nodes}</>;
}

// eslint-disable-next-line react-refresh/only-export-components

export function ArticleContentRenderer({
  content,
  showSources = false,
  emptyText = 'A cikk tartalma hamarosan elérhető...',
  forceMobileLayout = false,
  interactiveChecklist = false,
  checklistCheckedMap,
  onToggleChecklistItem,
}: {
  content: string;
  showSources?: boolean;
  emptyText?: string;
  forceMobileLayout?: boolean;
  interactiveChecklist?: boolean;
  checklistCheckedMap?: Record<string, string>;
  onToggleChecklistItem?: (itemKey: string, itemText: string) => void;
}) {
  const { blocks, sources } = parseBlocksFromContent(content);
  const [activeLightboxImg, setActiveLightboxImg] = useState<{ url: string; alt: string; caption?: string } | null>(null);

  if (!blocks || blocks.length === 0) {
    const cleanContent = content ? content.replace(/\[EPITOTUDAS_.*\]$/s, '').trim() : '';
    if (!cleanContent) {
      return (
        <div className="text-gray-800 text-base md:text-lg leading-relaxed whitespace-pre-line space-y-4">
          {emptyText}
        </div>
      );
    }
    return (
      <div className="text-gray-800 text-base md:text-lg leading-relaxed space-y-4">
        {renderFormattedTextBlock(cleanContent, 'plain')}
      </div>
    );
  }

  let headingIdx = 0;

  return (
    <div className="space-y-6 text-gray-800 text-base md:text-lg leading-relaxed">
      {/* Lightbox Modal Overlay */}
      {activeLightboxImg && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 cursor-zoom-out animate-fadeIn"
          onClick={() => setActiveLightboxImg(null)}
        >
          <div className="relative max-w-5xl w-full max-h-[90vh] flex flex-col items-center justify-center" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setActiveLightboxImg(null)}
              className="absolute -top-10 right-0 text-white hover:text-accent font-bold text-sm flex items-center gap-1 bg-black/50 px-3 py-1 rounded-full border border-white/20"
            >
              <span>Bezárás</span> ✕
            </button>
            <img
              src={activeLightboxImg.url}
              alt={activeLightboxImg.alt}
              className="max-h-[80vh] w-auto object-contain rounded-2xl shadow-2xl border border-white/10"
            />
            {activeLightboxImg.caption && (
              <p className="mt-4 text-center text-sm text-gray-300 font-medium max-w-2xl bg-black/60 px-4 py-2 rounded-xl backdrop-blur-sm">
                {activeLightboxImg.caption}
              </p>
            )}
          </div>
        </div>
      )}

      {blocks.map((block, index) => {
        switch (block.type) {
          case 'heading': {
            const hId = `heading-${headingIdx++}`;
            const rawHeading = (block.content || '').trim();
            const inlineListMatch = rawHeading.match(/^(.+?:)\s+(-\s+[\s\S]+)$/);
            const headingTitle = inlineListMatch ? inlineListMatch[1] : rawHeading;
            const inlineListItems = inlineListMatch
              ? inlineListMatch[2]
                  .replace(/\s+-\s+(?=\*\*)/g, '\n- ')
                  .split('\n')
                  .map((item) => item.replace(/^-\s+/, '').trim())
                  .filter(Boolean)
              : [];

            const headingNode = block.level === 'h3' ? (
              <h3 id={hId} className="text-xl font-bold text-gray-900 mt-8 mb-3 scroll-mt-24">
                {renderFormattedInlineText(headingTitle, `${block.id || index}-h3`)}
              </h3>
            ) : block.level === 'h4' ? (
              <h4 id={hId} className="text-lg font-semibold text-gray-900 mt-6 mb-2 scroll-mt-24">
                {renderFormattedInlineText(headingTitle, `${block.id || index}-h4`)}
              </h4>
            ) : (
              <h2
                id={hId}
                className="text-2xl md:text-3xl font-extrabold text-gray-900 mt-10 mb-4 border-b border-gray-200 pb-3 flex items-center gap-2 scroll-mt-24"
              >
                {renderFormattedInlineText(headingTitle, `${block.id || index}-h2`)}
              </h2>
            );

            if (inlineListItems.length === 0) {
              return <React.Fragment key={block.id || index}>{headingNode}</React.Fragment>;
            }

            return (
              <React.Fragment key={block.id || index}>
                {headingNode}
                <ul className="my-4 space-y-1.5 pl-6 list-disc text-gray-800 text-base md:text-lg leading-relaxed">
                  {inlineListItems.map((item, itemIdx) => (
                    <li key={itemIdx}>
                      {renderFormattedInlineText(item, `${block.id || index}-li-${itemIdx}`)}
                    </li>
                  ))}
                </ul>
              </React.Fragment>
            );
          }

          case 'text': {
            const txt = block.content || '';
            const imgMatch = txt.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)\s*(?:\n\*(.*)\*)?$/);
            if (imgMatch) {
              return (
                <figure key={block.id || index} className="my-8 rounded-3xl overflow-hidden border border-gray-200 shadow-sm bg-gray-50 max-w-full">
                  <img src={imgMatch[2]} alt={imgMatch[1] || ''} className="w-full h-auto max-h-[550px] object-cover" loading="lazy" />
                  {imgMatch[3] && (
                    <figcaption className="p-3.5 text-center text-xs text-gray-600 bg-gray-100/80 italic border-t border-gray-200 font-medium">
                      {imgMatch[3]}
                    </figcaption>
                  )}
                </figure>
              );
            }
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
                key={block.id || index}
                className={`text-gray-800 ${sizeClass} ${fontClass} ${alignClass} ${indentClass}`}
              >
                {renderFormattedTextBlock(txt, `block-${block.id || index}`)}
              </div>
            );
          }

          case 'model_3d':
            return (
              <Model3DErrorBoundary key={block.id || index}>
                <Suspense
                  fallback={
                    <div className="my-6 rounded-2xl border border-[#14b8a6]/30 bg-[#081e36] p-8 text-center text-xs text-[#cbd5e1]">
                      3D megjelenítő előkészítése...
                    </div>
                  }
                >
                  <Model3DViewer
                    modelUrl={block.modelUrl}
                    modelFormat={block.modelFormat}
                    title={block.title}
                    description={block.description}
                    posterUrl={block.posterUrl}
                    cameraControls={block.cameraControls}
                    autoRotate={block.autoRotate}
                    sceneData={block.sceneData}
                  />
                </Suspense>
              </Model3DErrorBoundary>
            );

          case 'image_hotspot':
            return <InteractiveHotspotBlock key={block.id || index} block={block} />;

          case 'tool_brands_map':
            return (
              <Model3DErrorBoundary
                key={block.id || index}
                message="Az interaktív térkép betöltése közben hiba történt."
              >
                <Suspense
                  fallback={
                    <div className="my-6 rounded-2xl border border-[#14b8a6]/30 bg-[#081e36] p-8 text-center text-xs text-[#cbd5e1]">
                      Interaktív térkép betöltése...
                    </div>
                  }
                >
                  <ToolBrandsWorldMap
                    title={block.title || undefined}
                    description={block.description}
                    mapMode={block.mapMode}
                    markers={block.mapMarkers}
                    defaultTileStyle={block.mapTileStyle}
                    defaultZoom={block.mapZoom}
                    defaultRegion={(block.mapRegion as 'all' | 'europe' | 'north_america' | 'asia' | 'other') || 'all'}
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
                    heightPx={typeof block.mapHeight === 'number' && block.mapHeight >= 360 ? block.mapHeight : 540}
                    editable={false}
                  />
                </Suspense>
              </Model3DErrorBoundary>
            );

          case 'image': {
            const safeImageUrl = sanitizeExternalUrl(block.imageUrl, {
              allowAutoHttps: true,
              allowRelative: true,
            });
            if (!safeImageUrl) return null;

            const hasSideText = Boolean(block.content?.trim());
            const isSideBySide =
              hasSideText &&
              block.imageWidth !== 'full' &&
              block.imageAlign !== 'center';

            const widthClass =
              block.imageWidth === 'small'
                ? 'max-w-xs'
                : block.imageWidth === 'medium'
                ? 'max-w-md'
                : block.imageWidth === 'large'
                ? 'max-w-2xl'
                : 'w-full';

            const alignClass =
              block.imageAlign === 'left'
                ? 'mr-auto'
                : block.imageAlign === 'right'
                ? 'ml-auto'
                : 'mx-auto';

            const sourceLine = renderImageSourceLine(block.imageSource, block.imageSourceUrl);

            const renderFigure = (fillColumn: boolean) => (
              <figure
                className={`rounded-3xl overflow-hidden border border-gray-200 shadow-sm bg-gray-50 ${
                  fillColumn ? 'w-full' : `${widthClass} ${alignClass}`
                }`}
              >
                <img
                  src={safeImageUrl}
                  alt={block.imageAlt || ''}
                  className="w-full h-auto max-h-[550px] object-cover"
                  loading="lazy"
                />
                {(block.imageCaption || sourceLine) && (
                  <figcaption className="p-3.5 text-center text-xs text-gray-600 bg-gray-100/80 border-t border-gray-200 font-medium">
                    {block.imageCaption && <span className="italic block">{block.imageCaption}</span>}
                    {sourceLine}
                  </figcaption>
                )}
              </figure>
            );

            if (isSideBySide) {
              const isRight = block.imageAlign === 'right';
              const imageColSpan =
                block.imageWidth === 'small'
                  ? 'md:col-span-4'
                  : block.imageWidth === 'medium'
                  ? 'md:col-span-5'
                  : 'md:col-span-6';
              const textColSpan =
                block.imageWidth === 'small'
                  ? 'md:col-span-8'
                  : block.imageWidth === 'medium'
                  ? 'md:col-span-7'
                  : 'md:col-span-6';

              return (
                <div
                  key={block.id || index}
                  className={`my-8 grid grid-cols-1 ${
                    forceMobileLayout ? '' : 'md:grid-cols-12'
                  } gap-6 items-start`}
                >
                  <div
                    className={
                      forceMobileLayout
                        ? ''
                        : `${imageColSpan} ${isRight ? 'md:order-2' : 'md:order-1'}`
                    }
                  >
                    {renderFigure(true)}
                  </div>
                  <div
                    className={`min-w-0 text-sm md:text-base text-gray-800 leading-relaxed space-y-3 ${
                      forceMobileLayout
                        ? ''
                        : `${textColSpan} ${isRight ? 'md:order-1' : 'md:order-2'}`
                    }`}
                  >
                    {renderFormattedTextBlock(block.content || '', `image-text-${block.id || index}`)}
                  </div>
                </div>
              );
            }

            if (hasSideText) {
              return (
                <div key={block.id || index} className="my-8 space-y-4">
                  {renderFigure(false)}
                  <div className="min-w-0 text-sm md:text-base text-gray-800 leading-relaxed space-y-3">
                    {renderFormattedTextBlock(block.content || '', `image-text-${block.id || index}`)}
                  </div>
                </div>
              );
            }

            return <div key={block.id || index} className="my-8">{renderFigure(false)}</div>;
          }

          case 'gallery': {
            if (!block.galleryImages || block.galleryImages.length === 0) return null;
            const layout = block.galleryLayout || 'grid';

            if (layout === 'stacked') {
              return (
                <div key={block.id || index} className="my-8 space-y-6">
                  {block.galleryImages.map((img, gIdx) => {
                    const sourceLine = renderImageSourceLine(img.source, img.sourceUrl);
                    return (
                      <figure key={img.id || gIdx} className="rounded-3xl overflow-hidden border border-gray-200 shadow-sm bg-gray-50">
                        <img src={img.url} alt={img.alt || ''} className="w-full h-auto max-h-[500px] object-cover" loading="lazy" />
                        {(img.caption || sourceLine) && (
                          <figcaption className="p-3 text-center text-xs text-gray-600 bg-gray-100/80 border-t border-gray-200 font-medium">
                            {img.caption && <span className="italic block">{img.caption}</span>}
                            {sourceLine}
                          </figcaption>
                        )}
                      </figure>
                    );
                  })}
                </div>
              );
            }

            return (
              <div key={block.id || index} className="my-8 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                  {block.galleryImages.map((img, gIdx) => {
                    const sourceLine = renderImageSourceLine(img.source, img.sourceUrl, true);
                    return (
                      <figure
                        key={img.id || gIdx}
                        onClick={() => {
                          if (layout === 'lightbox') {
                            setActiveLightboxImg({ url: img.url, alt: img.alt || '', caption: img.caption });
                          }
                        }}
                        className={`rounded-2xl overflow-hidden border border-gray-200 shadow-xs bg-gray-50 group flex flex-col ${
                          layout === 'lightbox' ? 'cursor-zoom-in hover:shadow-md transition-all' : ''
                        }`}
                      >
                        <div className="aspect-[4/3] w-full overflow-hidden relative bg-gray-200">
                          <img
                            src={img.url}
                            alt={img.alt || ''}
                            loading="lazy"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          {layout === 'lightbox' && (
                            <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white font-bold text-xs">
                              🔍 Nagyítás
                            </div>
                          )}
                        </div>
                        {(img.caption || sourceLine) && (
                          <figcaption className="p-2.5 text-center text-xs text-gray-600 bg-gray-50 border-t border-gray-100">
                            {img.caption && <span className="font-semibold block truncate">{img.caption}</span>}
                            {sourceLine}
                          </figcaption>
                        )}
                      </figure>
                    );
                  })}
                </div>
              </div>
            );
          }

          case 'video': {
            const videoInput = block.videoUrl || block.videoEmbedCode || '';
            const parsed = parseAndSanitizeVideoInput(videoInput);
            if (!parsed.isValid || !parsed.embedUrl) return null;

            const widthClass = block.videoWidth === 'full' ? 'w-full' : 'w-full max-w-4xl';
            const alignClass =
              block.videoAlign === 'left'
                ? 'mr-auto'
                : block.videoAlign === 'right'
                ? 'ml-auto'
                : 'mx-auto';

            return (
              <figure key={block.id || index} className={`my-8 space-y-3 ${widthClass} ${alignClass}`}>
                <div className="aspect-video w-full rounded-3xl overflow-hidden border border-gray-200 shadow-lg bg-black relative">
                  <iframe
                    src={parsed.embedUrl}
                    title={block.videoTitle || 'Beágyazott videó'}
                    loading="lazy"
                    className="w-full h-full border-0"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                </div>
                {(block.videoTitle || block.videoDescription) && (
                  <figcaption className="text-center space-y-1">
                    {block.videoTitle && (
                      <div className="font-bold text-gray-900 text-sm sm:text-base">{block.videoTitle}</div>
                    )}
                    {block.videoDescription && (
                      <div className="text-xs sm:text-sm text-gray-600 italic">{block.videoDescription}</div>
                    )}
                  </figcaption>
                )}
              </figure>
            );
          }

          case 'table':
            if (!block.tableHeaders || block.tableHeaders.length === 0) return null;
            return (
              <div key={block.id || index} className="overflow-x-auto my-8 border border-gray-200 rounded-2xl shadow-xs bg-white">
                <table className="min-w-full divide-y divide-gray-200 text-sm">
                  <thead className="bg-primary/5 text-primary font-bold">
                    <tr>
                      {block.tableHeaders.map((header, hIdx) => (
                        <th key={hIdx} className="px-5 py-3.5 text-left font-bold text-gray-900 border-b border-gray-200">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {block.tableRows?.map((row, rIdx) => (
                      <tr key={rIdx} className={rIdx % 2 === 0 ? 'bg-white' : 'bg-gray-50/60'}>
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="px-5 py-3.5 text-gray-800 font-medium">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );

          case 'warning': {
            const warningPresentation = {
              safety: {
                label: 'BIZTONSÁG',
                container: 'border-red-500 bg-red-50/90 text-red-950',
                icon: 'text-red-600',
              },
              specialist: {
                label: 'SZAKEMBER SZÜKSÉGES',
                container: 'border-blue-500 bg-blue-50/90 text-blue-950',
                icon: 'text-blue-600',
              },
              technical: {
                label: 'MŰSZAKI FELTÉTEL',
                container: 'border-indigo-500 bg-indigo-50/90 text-indigo-950',
                icon: 'text-indigo-600',
              },
              warning: {
                label: 'FIGYELEM',
                container: 'border-amber-500 bg-amber-50/90 text-amber-950',
                icon: 'text-amber-600',
              },
            }[block.warningType || 'warning'] || {
              label: 'FIGYELEM',
              container: 'border-amber-500 bg-amber-50/90 text-amber-950',
              icon: 'text-amber-600',
            };

            return (
              <div key={block.id || index} className={`my-8 p-5 rounded-2xl border-l-4 flex items-start gap-4 shadow-2xs ${warningPresentation.container}`}>
                <AlertTriangle size={24} className={`${warningPresentation.icon} shrink-0 mt-0.5`} />
                <div className="text-sm md:text-base leading-relaxed font-medium">
                  <div className="text-xs font-extrabold tracking-wider mb-1">{warningPresentation.label}</div>
                  {block.content}
                </div>
              </div>
            );
          }

          case 'highlight':
            return (
              <div key={block.id || index} className="my-8 p-6 rounded-2xl border-l-4 border-accent bg-accent/5 text-gray-900 space-y-2 shadow-2xs">
                <div className="font-extrabold text-accent text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Lightbulb size={16} /> [{block.highlightType || 'Szakmai tipp'}] {block.highlightTitle}
                </div>
                <div className="text-sm md:text-base text-gray-800 leading-relaxed">{block.content}</div>
              </div>
            );

          case 'checklist': {
            const checkItems = Array.isArray(block.checkItems)
              ? block.checkItems.filter((item) => item && typeof item.text === 'string' && item.text.trim())
              : [];
            if (checkItems.length === 0) return null;

            if (!interactiveChecklist) {
              return (
                <div key={block.id || index} className="my-8 bg-gray-50 p-6 rounded-3xl border border-gray-200 shadow-xs space-y-4">
                  <div className="font-bold text-gray-900 text-base flex items-center gap-2">
                    <CheckSquare size={18} className="text-accent" /> Minőségellenőrző Ellenőrzőlista
                  </div>
                  <div className="space-y-2.5">
                    {checkItems.map((item, itemIdx) => (
                      <div key={item.id || `static-${itemIdx}`} className="flex items-center gap-3 text-sm md:text-base text-gray-800 font-medium">
                        <div className="w-5 h-5 rounded-md border border-accent/40 bg-accent/10 flex items-center justify-center text-accent shrink-0">
                          <Check size={14} strokeWidth={3} />
                        </div>
                        <span>{item.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            }

            const blockKey =
              typeof block.id === 'string' && block.id.trim()
                ? block.id.trim()
                : `chk-pos-${index}-${hashChecklistText(checkItems.map((i) => i.text.trim()).join('\u001f'))}`;
            const seenItemKeys = new Set<string>();
            const resolvedItems = checkItems.map((item, itemIdx) => {
              const trimmedText = item.text.trim();
              const baseItemId =
                typeof item.id === 'string' && item.id.trim()
                  ? item.id.trim()
                  : `idx-${itemIdx}`;
              let itemKey = `${blockKey}::${baseItemId}`;
              if (seenItemKeys.has(itemKey)) {
                itemKey = `${blockKey}::${baseItemId}::${itemIdx}`;
              }
              seenItemKeys.add(itemKey);
              const isChecked = checklistCheckedMap?.[itemKey] === trimmedText;
              return { item, itemKey, trimmedText, isChecked };
            });

            const completedCount = resolvedItems.filter((entry) => entry.isChecked).length;

            return (
              <div key={blockKey} className="my-8 bg-gray-50 p-5 sm:p-6 rounded-3xl border border-gray-200 shadow-xs space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="font-bold text-gray-900 text-base flex items-center gap-2">
                    <CheckSquare size={18} className="text-accent" /> Minőségellenőrző Ellenőrzőlista
                  </div>
                  <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-white border border-gray-200 text-gray-700">
                    {completedCount} / {resolvedItems.length} kész
                  </span>
                </div>
                <div className="space-y-2">
                  {resolvedItems.map(({ item, itemKey, trimmedText, isChecked }) => (
                    <button
                      key={itemKey}
                      type="button"
                      role="checkbox"
                      aria-checked={isChecked}
                      onClick={() => onToggleChecklistItem?.(itemKey, trimmedText)}
                      className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-2xl border text-left transition-all flex items-center gap-3 cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-50/80 border-emerald-200 text-gray-500'
                          : 'bg-white border-gray-200 hover:border-accent/50 text-gray-800'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isChecked
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-gray-300 bg-white text-transparent'
                        }`}
                      >
                        <Check size={14} strokeWidth={3} />
                      </span>
                      <span
                        className={`text-sm md:text-base font-medium leading-snug ${
                          isChecked ? 'line-through text-gray-500' : 'text-gray-800'
                        }`}
                      >
                        {item.text}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            );
          }

          case 'list':
          case 'numbered_list':
            return (
              <ul key={block.id || index} className="my-6 space-y-2.5 pl-6 list-disc text-gray-800 text-base md:text-lg leading-relaxed">
                {block.items?.map((item, itemIdx) => (
                  <li key={itemIdx}>{item}</li>
                ))}
              </ul>
            );

          default:
            return (
              <p key={block.id || index} className="text-gray-800 text-base md:text-lg leading-relaxed my-4 whitespace-pre-line">
                {block.content}
              </p>
            );
        }
      })}

      {showSources && sources.length > 0 && (
        <div className="border-t border-gray-100 pt-8 space-y-4">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
              <ShieldCheck size={20} className="text-accent shrink-0" />
              <span>Forrás és Hitelesség</span>
            </h3>
            <span className="text-xs font-bold text-gray-400">
              {sources.length} ellenőrzött forrás
            </span>
          </div>
          <div className="space-y-3">
            {sources.map((src, idx) => {
              const info = SOURCE_TYPE_MAP[src.sourceType] || { label: 'Szakmai forrás', icon: '📚' };
              const safeSourceUrl = sanitizeExternalUrl(src.url, { allowAutoHttps: true, allowRelative: true });
              return (
                <div
                  key={src.id || idx}
                  className="p-4 rounded-2xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs hover:border-gray-300 transition-colors"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap text-xs">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-primary/10 text-primary-950 border border-primary/20 flex items-center gap-1">
                        <span>{info.icon}</span>
                        <span>{info.label}</span>
                      </span>
                      {src.status && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300">
                          Állapot: {src.status}
                        </span>
                      )}
                      {src.checkDate && (
                        <span className="text-[11px] text-gray-500 font-semibold">
                          Ellenőrizve: {src.checkDate}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-gray-900 leading-snug">{src.sourceName}</h4>
                  </div>
                  {safeSourceUrl && (
                    <a
                      href={safeSourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 bg-primary hover:bg-primary-700 text-white font-extrabold text-xs rounded-xl shadow-xs transition-all inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <span>Eredeti megnyitása</span>
                      <ExternalLink size={13} />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
}
