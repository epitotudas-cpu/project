import { useState, useEffect, useMemo } from 'react';
import { sanitizeExternalUrl } from '../lib/urlUtils';
import {
  Home,
  ChevronRight,
  ArrowRight,
  Clock,
  TrendingUp,
  Star,
  AlertCircle,
  UserCheck,
  Tag,
  BookOpen,
  Calculator,
  AlertTriangle,
  CheckSquare,
  Check,
  Lightbulb,
  Bookmark,
  BookmarkCheck,
  ShieldCheck,
  Construction,
  HardHat,
  Scale,
  Drill,
  Sparkles,
  ExternalLink,
  Calendar,
  FileText,
  Video,
} from 'lucide-react';
import SectionSubNav from '../components/SectionSubNav';
import { getArticleBySlug, getCategories } from '../lib/api';
import { incrementArticleViews } from '../services/articleService';
import { useArticleSettings } from '../services/articleSettingsService';
import { resolveRedirect } from '../services/articleRedirectsService';
import { getCuratedRelatedArticles } from '../services/articleRecommendationsService';
import CommunityCommentsSection from '../components/CommunityCommentsSection';
import {
  getContentRatingSummary,
  computeRatingSummary,
  isFollowingAuthor,
  toggleFollowAuthor,
  type RatingSummary,
} from '../services/communityService';
import { parseBlocksFromContent, parseAndSanitizeVideoInput, SOURCE_TYPE_MAP } from '../components/EditArticleModal';
import type { Article, Category } from '../lib/supabase';
import { TopAdBanner, InFeedAdBanner, SidebarAdBanner } from '../components/ModernAdBanner';
import { useAuth } from '../contexts/AuthContext';
import { isItemSaved, toggleSaveItem } from '../services/bookmarkService';
import SocialShareButton from '../components/SocialShareButton';
import { updateArticleMetaTags } from '../lib/seoMeta';

interface ArticlePageProps {
  onNavigate: (page: string, params?: { articleSlug?: string }) => void;
  articleSlug?: string | null;
}

export function formatImageSourceLabel(rawSource: string): string {
  const trimmed = rawSource.trim();
  if (!trimmed) return '';
  return /^(forrás|fotó)\s*:/i.test(trimmed) ? trimmed : `Forrás: ${trimmed}`;
}

export function renderImageSourceLine(source?: string, sourceUrl?: string, compact = false) {
  const label = source ? formatImageSourceLabel(source) : '';
  const safeUrl = sourceUrl ? sanitizeExternalUrl(sourceUrl, { allowAutoHttps: true }) : null;
  if (!label && !safeUrl) return null;

  const displayText = label || 'Forrás';

  return (
    <small
      className={`block text-gray-500 font-medium ${
        compact ? 'text-[10px] mt-0.5 truncate' : 'text-[11px] mt-1'
      }`}
    >
      {safeUrl ? (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="text-teal-700 hover:text-teal-800 underline underline-offset-2 transition-colors"
        >
          {displayText}
        </a>
      ) : (
        <span>{displayText}</span>
      )}
    </small>
  );
}

function formatDateHu(dateStr?: string | null): string {
  if (!dateStr) return '2026. augusztus 16.';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '2026. augusztus 16.';
    return d.toLocaleDateString('hu-HU', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  } catch {
    return '2026. augusztus 16.';
  }
}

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

export function renderFormattedTextBlock(text: string, keyPrefix = 'txt'): React.ReactNode {
  const lines = text.split('\n');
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

    const paragraphLines: string[] = [];
    while (
      idx < lines.length &&
      !/^#{2,4}\s+/.test(lines[idx]) &&
      !/^>\s?/.test(lines[idx]) &&
      !/^[-*]\s+/.test(lines[idx]) &&
      !/^\d+\.\s+/.test(lines[idx])
    ) {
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
export function ArticleContentRenderer({ content }: { content: string }) {
  const { blocks } = parseBlocksFromContent(content);
  const [activeLightboxImg, setActiveLightboxImg] = useState<{ url: string; alt: string; caption?: string } | null>(null);

  if (!blocks || blocks.length === 0) {
    const cleanContent = content ? content.replace(/\[EPITOTUDAS_.*\]$/s, '').trim() : '';
    return (
      <div className="text-gray-800 text-base md:text-lg leading-relaxed whitespace-pre-line space-y-4">
        {cleanContent || 'A cikk tartalma hamarosan elérhető...'}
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
            if (block.level === 'h3') {
              return (
                <h3 key={block.id || index} id={hId} className="text-xl font-bold text-gray-900 mt-8 mb-3 scroll-mt-24">
                  {block.content}
                </h3>
              );
            }
            if (block.level === 'h4') {
              return (
                <h4 key={block.id || index} id={hId} className="text-lg font-semibold text-gray-900 mt-6 mb-2 scroll-mt-24">
                  {block.content}
                </h4>
              );
            }
            return (
              <h2
                key={block.id || index}
                id={hId}
                className="text-2xl md:text-3xl font-extrabold text-gray-900 mt-10 mb-4 border-b border-gray-200 pb-3 flex items-center gap-2 scroll-mt-24"
              >
                {block.content}
              </h2>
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

          case 'image': {
            if (!block.imageUrl) return null;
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

            return (
              <figure key={block.id || index} className={`my-8 rounded-3xl overflow-hidden border border-gray-200 shadow-sm bg-gray-50 ${widthClass} ${alignClass}`}>
                <img src={block.imageUrl} alt={block.imageAlt || ''} className="w-full h-auto max-h-[550px] object-cover" loading="lazy" />
                {(block.imageCaption || sourceLine) && (
                  <figcaption className="p-3.5 text-center text-xs text-gray-600 bg-gray-100/80 border-t border-gray-200 font-medium">
                    {block.imageCaption && <span className="italic block">{block.imageCaption}</span>}
                    {sourceLine}
                  </figcaption>
                )}
              </figure>
            );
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

          case 'warning':
            return (
              <div key={block.id || index} className="my-8 p-5 rounded-2xl border-l-4 border-amber-500 bg-amber-50/90 text-amber-950 flex items-start gap-4 shadow-2xs">
                <AlertTriangle size={24} className="text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm md:text-base leading-relaxed font-medium">{block.content}</div>
              </div>
            );

          case 'highlight':
            return (
              <div key={block.id || index} className="my-8 p-6 rounded-2xl border-l-4 border-accent bg-accent/5 text-gray-900 space-y-2 shadow-2xs">
                <div className="font-extrabold text-accent text-xs uppercase tracking-wider flex items-center gap-1.5">
                  <Lightbulb size={16} /> [{block.highlightType || 'Szakmai tipp'}] {block.highlightTitle}
                </div>
                <div className="text-sm md:text-base text-gray-800 leading-relaxed">{block.content}</div>
              </div>
            );

          case 'checklist':
            return (
              <div key={block.id || index} className="my-8 bg-gray-50 p-6 rounded-3xl border border-gray-200 shadow-xs space-y-4">
                <div className="font-bold text-gray-900 text-base flex items-center gap-2">
                  <CheckSquare size={18} className="text-accent" /> Minőségellenőrző Ellenőrzőlista
                </div>
                <div className="space-y-2.5">
                  {block.checkItems?.map((item) => (
                    <div key={item.id} className="flex items-center gap-3 text-sm md:text-base text-gray-800 font-medium">
                      <div className="w-5 h-5 rounded-md border border-accent/40 bg-accent/10 flex items-center justify-center text-accent shrink-0">
                        <Check size={14} strokeWidth={3} />
                      </div>
                      <span>{item.text}</span>
                    </div>
                  ))}
                </div>
              </div>
            );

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
    </div>
  );
}


interface RelevantCalculator {
  tab: string;
  name: string;
  desc: string;
}

function getRelevantCalculator(art: Article): RelevantCalculator | null {
  const text = `${art.title} ${art.slug} ${art.excerpt || ''} ${art.content || ''}`.toLowerCase();
  if (text.includes('gipszkarton') || text.includes('szárazépítés')) {
    return {
      tab: 'drywall',
      name: 'Gipszkarton Fal- és Mennyezet Kalkulátor',
      desc: 'Számold ki a szükséges gipszkarton lapok, CW/UW profilok, csavarok és hézagoló anyagok pontos mennyiségét!',
    };
  }
  if (text.includes('beton') || text.includes('alapozás') || text.includes('szerkezetépítés')) {
    return {
      tab: 'concrete',
      name: 'Beton és Alapozási Anyagszükséglet Kalkulátor',
      desc: 'Számold ki a köbméterben szükséges készbetont vagy a sóder, cement és víz pontos arányait.',
    };
  }
  if (text.includes('burkol') || text.includes('csempe') || text.includes('fuga') || text.includes('járólap')) {
    return {
      tab: 'tiling',
      name: 'Hidegburkolat és Csemperagasztó Kalkulátor',
      desc: 'Lapmennyiség, vágási ráhagyás, csemperagasztó és fugázóanyag igény gyors kalkulációja.',
    };
  }
  if (text.includes('szigetel') || text.includes('hőszigetel') || text.includes('kőzetgyapot') || text.includes('hungarocell')) {
    return {
      tab: 'insulation',
      name: 'Homlokzati és Födém Hőszigetelés Kalkulátor',
      desc: 'Szigetelőanyag felület, ragasztótapasz, üvegszövet háló és dűbel darabszám számítás.',
    };
  }
  if (text.includes('tető') || text.includes('cserép') || text.includes('bádog')) {
    return {
      tab: 'roofing',
      name: 'Tetőfedés és Cserépszükséglet Kalkulátor',
      desc: 'Tetőfelület, cserépdarabszám, tetőléc és fólia anyagszükséglet pontos felmérése.',
    };
  }
  if (text.includes('falaz') || text.includes('tégla') || text.includes('habarcs')) {
    return {
      tab: 'masonry',
      name: 'Falazat és Téglamennyiség Kalkulátor',
      desc: 'Számold ki a szükséges tégla vagy zsalukő darabszámot és falazóhabarcs igényt.',
    };
  }
  return null;
}

export default function ArticlePage({ onNavigate, articleSlug }: ArticlePageProps) {
  const { user } = useAuth();
  const articleSettings = useArticleSettings();
  const [article, setArticle] = useState<Article | null>(null);
  const [relatedArticles, setRelatedArticles] = useState<Article[]>([]);
  const [categoryObj, setCategoryObj] = useState<Category | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [followingAuthor, setFollowingAuthor] = useState(false);
  const [followLoading, setFollowLoading] = useState(false);
  const [followError, setFollowError] = useState<string | null>(null);
  const [ratingSummary, setRatingSummary] = useState<RatingSummary>({ average: 0, count: 0 });

  const authorId = article?.created_by ?? null;
  const canFollowAuthor = Boolean(
    user?.id &&
    authorId &&
    !article?.partner_id &&
    authorId !== user.id
  );

  const relevantCalc = useMemo(() => (article ? getRelevantCalculator(article) : null), [article]);

  useEffect(() => {
    if (article) {
      setSaved(isItemSaved(user?.id, article.id, 'article'));
    } else {
      setSaved(false);
    }
  }, [article, user]);

  useEffect(() => {
    let cancelled = false;
    if (!canFollowAuthor || !user?.id || !authorId) {
      setFollowingAuthor(false);
      setFollowLoading(false);
      setFollowError(null);
      return;
    }

    setFollowLoading(true);
    setFollowError(null);
    isFollowingAuthor(user.id, authorId)
      .then((res) => {
        if (!cancelled) {
          setFollowingAuthor(res);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFollowError('A követési állapot betöltése nem sikerült.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setFollowLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [canFollowAuthor, user?.id, authorId]);

  const handleToggleFollowAuthor = async () => {
    if (!canFollowAuthor || !user?.id || !authorId || followLoading) return;
    setFollowLoading(true);
    setFollowError(null);
    try {
      const next = await toggleFollowAuthor(user.id, authorId);
      setFollowingAuthor(next);
    } catch {
      setFollowError('A követési művelet sikertelen volt.');
    } finally {
      setFollowLoading(false);
    }
  };

  const handleToggleBookmark = async () => {
    if (!article) return;
    try {
      const res = await toggleSaveItem(user?.id, {
        itemId: article.id,
        itemType: 'article',
        title: article.title,
        subtitle: categoryObj?.name || article.author || 'ÉpítőTudás',
        description: article.excerpt || undefined,
        slug: article.slug,
        imageUrl: article.featured_image || undefined,
        readTime: article.read_time,
      });
      setSaved(res.isSaved);
    } catch (err) {
      console.warn('A könyvjelző mentése sikertelen volt:', err);
    }
  };

  useEffect(() => {
    async function loadData() {
      try {
        setLoading(true);
        let slugToFetch = articleSlug || 'gipszkarton-valaszfal-keszitese-lepesrol-lepesre';

        // Check if slug has a registered redirect
        const redirectSlug = resolveRedirect(slugToFetch);
        if (redirectSlug && redirectSlug !== slugToFetch) {
          slugToFetch = redirectSlug;
        }

        const [articleData, categoriesData] = await Promise.all([
          getArticleBySlug(slugToFetch),
          getCategories(),
        ]);
        setArticle(articleData);
        if (articleData) {
          updateArticleMetaTags(
            articleData.title,
            articleData.excerpt || 'ÉpítőTudás szakmai cikk és útmutató',
            articleData.featured_image || undefined
          );

          const cat = categoriesData.find((c) => c.id === articleData.category_id || c.slug === articleData.category_id);
          setCategoryObj(cat || null);

          try {
            sessionStorage.setItem('epitotudas_article_type', articleData.article_type || 'hirek');
          } catch {
            // ignore
          }

          const related = getCuratedRelatedArticles(articleData.id, articleData.category_id, articleData.tags || [], 3);
          setRelatedArticles(related);

          // Increment view count in Supabase / DB
          incrementArticleViews(articleData.id).then((newViews) => {
            if (newViews > 0) {
              setArticle((prev) => (prev ? { ...prev, views: newViews } : prev));
            }
          });

          getContentRatingSummary('article', articleData.id, articleData.slug).then(setRatingSummary);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Hiba történt');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [articleSlug]);

  const formatViews = (views: number) => {
    if (views >= 1000) return `${(views / 1000).toFixed(1)}K`;
    return views.toString();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-accent border-r-transparent" />
          <p className="mt-4 text-gray-500 text-sm">Betöltés...</p>
        </div>
      </div>
    );
  }

  if (error || !article) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center max-w-md mx-auto px-4">
          <AlertCircle size={48} className="mx-auto text-red-500 mb-4" />
          <h2 className="text-lg font-bold text-gray-900 mb-2">Hiba történt</h2>
          <p className="text-gray-600 text-sm mb-4">{error || 'Cikk nem található'}</p>
          <button onClick={() => onNavigate('category?type=hirek')} className="px-4 py-2 bg-accent text-white font-semibold rounded-lg">
            Vissza a cikkekhez
          </button>
        </div>
      </div>
    );
  }

  const { seo } = parseBlocksFromContent(article.content || '');
  const articleTags = seo.primaryKeyword
    ? [seo.primaryKeyword, ...(seo.relatedKeywords?.split(',').map((k) => k.trim()) || [])]
    : article.tags && article.tags.length > 0
    ? article.tags
    : ['Gipszkarton', 'Szárazépítés', 'Anyagismeret', 'Kivitelezés'];

  const articleTypeKey = article.article_type || 'hirek';
  const isUtmutato = articleTypeKey === 'utmutatok';
  const articleTypeLabel =
    articleTypeKey === 'hirek'
      ? 'Hírek'
      : articleTypeKey === 'ujdonsagok'
      ? 'Újdonságok'
      : 'Kivitelezési útmutatók';

  return (
    <div className="min-h-screen bg-[#f8fafc] text-[#1e293b]">
      {/* 1. Header Breadcrumb Bar */}
      <div className="bg-primary border-b border-primary-700">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center gap-2 text-xs sm:text-sm text-gray-400">
            <button onClick={() => onNavigate('home')} className="flex items-center gap-1 hover:text-white transition-colors">
              <Home size={13} /> Főoldal
            </button>
            {isUtmutato ? (
              <>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('tudastar')} className="hover:text-white transition-colors">
                  Tudástár
                </button>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('category?type=utmutatok')} className="hover:text-white transition-colors">
                  Kivitelezési útmutatók
                </button>
                {(categoryObj || article.subcategory_name) && (
                  <>
                    <ChevronRight size={13} />
                    <button
                      onClick={() =>
                        onNavigate(`category?type=utmutatok&cat=${categoryObj?.slug || categoryObj?.id || article.category_id || ''}`)
                      }
                      className="hover:text-white transition-colors"
                    >
                      {categoryObj?.name || article.subcategory_name}
                    </button>
                  </>
                )}
                <ChevronRight size={13} />
                <span className="text-gray-300 font-medium truncate max-w-xs md:max-w-md">{article.title}</span>
              </>
            ) : (
              <>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate('category?type=hirek')} className="hover:text-white transition-colors">
                  Cikkek
                </button>
                <ChevronRight size={13} />
                <button onClick={() => onNavigate(`category?type=${articleTypeKey}`)} className="hover:text-white transition-colors">
                  {articleTypeLabel}
                </button>
                <ChevronRight size={13} />
                <span className="text-gray-300 font-medium truncate max-w-xs md:max-w-md">{article.title}</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* 2. Sub-navigation Ribbon */}
      <SectionSubNav
        ariaLabel={isUtmutato ? 'Tudástár almenü navigáció' : 'Cikkek almenü navigáció'}
        onNavigate={onNavigate}
        items={
          isUtmutato
            ? [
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
                  active: true,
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
              ]
            : [
                {
                  label: 'Hírek',
                  page: 'category?type=hirek',
                  icon: <Sparkles size={14} className="text-accent" />,
                  active: articleTypeKey === 'hirek',
                },
                {
                  label: 'Újdonságok',
                  page: 'category?type=ujdonsagok',
                  icon: <Calendar size={14} className="text-accent" />,
                  active: articleTypeKey === 'ujdonsagok',
                },
              ]
        }
      />

      <TopAdBanner />

      {/* 3. MAIN FULL-WIDTH ARTICLE CONTAINER */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
        
        {/* HERO AREA: Full-width Header Banner */}
        <div className="space-y-6 border-b border-gray-200 pb-8">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black text-gray-900 tracking-tight leading-[1.15]">
            {article.title}
          </h1>

          {article.excerpt && (
            <p className="text-lg md:text-xl text-gray-600 font-medium leading-relaxed max-w-4xl">
              {article.excerpt}
            </p>
          )}

          {/* META BAR: Author, Date, Read time, Views, Actions */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-gray-100 text-xs md:text-sm text-gray-600">
            {articleSettings.showAuthor && (
              <div className="flex flex-wrap items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center text-primary font-bold">
                  <UserCheck size={20} />
                </div>
                <div>
                  <div className="font-bold text-gray-900 text-sm md:text-base">{article.author || 'ÉpítőTudás Szerkesztőség'}</div>
                  <div className="text-xs text-gray-500">Minősített Szakmai Szerző</div>
                </div>
                {canFollowAuthor && (
                  <div className="flex flex-col items-start gap-1">
                    <button
                      type="button"
                      onClick={handleToggleFollowAuthor}
                      disabled={followLoading}
                      className={`px-3.5 py-1.5 rounded-xl border text-xs font-extrabold transition-all flex items-center gap-1.5 ${
                        followLoading ? 'opacity-60 cursor-wait' : 'cursor-pointer'
                      } ${
                        followingAuthor
                          ? 'bg-amber-400 border-amber-500 text-gray-950 hover:bg-amber-300'
                          : 'bg-gray-900 border-gray-900 text-white hover:bg-gray-800'
                      }`}
                    >
                      {followingAuthor ? (
                        <>
                          <Check size={14} />
                          <span>Követed</span>
                        </>
                      ) : (
                        <>
                          <UserCheck size={14} />
                          <span>Követés</span>
                        </>
                      )}
                    </button>
                    {followError && (
                      <span className="text-[11px] text-red-600 font-medium">{followError}</span>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex items-center gap-4 flex-wrap">
              {articleSettings.showDate && (
                <span className="flex items-center gap-1.5 font-medium"><Calendar size={14} className="text-gray-400" /> {formatDateHu(article.created_at)}</span>
              )}
              {articleSettings.showReadTime && (
                <span className="flex items-center gap-1.5 font-medium"><Clock size={14} className="text-gray-400" /> {article.read_time || 5} perc olvasás</span>
              )}
              <span className="flex items-center gap-1.5 font-medium"><TrendingUp size={14} className="text-gray-400" /> {formatViews(article.views)} megtekintés</span>
              {ratingSummary.count > 0 && (
                <span className="flex items-center gap-1 font-bold text-amber-500"><Star size={14} fill="currentColor" /> {ratingSummary.average.toFixed(1)} ({ratingSummary.count})</span>
              )}
            </div>

            {/* Quick Share & Save */}
            <div className="flex items-center gap-2">
              {articleSettings.showShareButtons && (
                <SocialShareButton
                  title={article.title}
                  excerpt={article.excerpt || ''}
                  imageUrl={article.featured_image || undefined}
                />
              )}
              <button
                onClick={handleToggleBookmark}
                className={`px-4 py-2 rounded-xl border transition-all flex items-center gap-2 text-xs font-extrabold cursor-pointer ${
                  saved
                    ? 'bg-amber-100 border-amber-300 text-amber-900 hover:bg-amber-200'
                    : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                }`}
              >
                {saved ? (
                  <>
                    <BookmarkCheck size={16} className="text-amber-700 fill-amber-500" />
                    <span>Elmentve</span>
                  </>
                ) : (
                  <>
                    <Bookmark size={16} />
                    <span>Mentés</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* MAIN ARTICLE CONTENT GRID & SIDEBAR WRAPPER */}
        {(() => {
          const { blocks } = parseBlocksFromContent(article.content || '');
          const headings = blocks?.filter((b) => b.type === 'heading') || [];

          return (
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-8 items-start">
              
              {/* MAIN ARTICLE BODY */}
              <div className="space-y-8 w-full min-w-0">
                
                {/* Featured Image */}
                {articleSettings.showFeaturedImage && article.featured_image && (() => {
                  const { seo: coverSeo } = parseBlocksFromContent(article.content || '');
                  const coverSourceLine = renderImageSourceLine(
                    coverSeo.coverImageSource,
                    coverSeo.coverImageSourceUrl
                  );
                  return (
                    <figure className="space-y-2">
                      <div className="rounded-3xl overflow-hidden shadow-md border border-gray-200 bg-gray-100 aspect-[16/9] w-full">
                        <img
                          src={article.featured_image}
                          alt={article.title}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      {coverSourceLine && (
                        <figcaption className="px-2 text-center">
                          {coverSourceLine}
                        </figcaption>
                      )}
                    </figure>
                  );
                })()}

                {/* Main Article Content Card */}
                <div className="bg-white rounded-3xl p-6 sm:p-8 md:p-10 border border-gray-200/90 shadow-xs space-y-8">
                  
                  <ArticleContentRenderer content={article.content || ''} />

                  {/* Forrás és Hitelesség Section */}
                  {(() => {
                    const { sources } = parseBlocksFromContent(article.content || '');
                    if (!sources || sources.length === 0) return null;
                    return (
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

                                  <h4 className="text-sm font-bold text-gray-900 leading-snug">
                                    {src.sourceName}
                                  </h4>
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
                    );
                  })()}

                  {/* Csatolt Szakmai Dokumentumok & Mellékletek */}
                  {article.documents && article.documents.length > 0 && (
                    <div className="border-t border-gray-100 pt-8 space-y-4">
                      <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-2">
                          <FileText size={20} className="text-accent shrink-0" />
                          <span>Csatolt Dokumentumok &amp; Segédletek</span>
                        </h3>
                        <span className="text-xs font-bold text-gray-400">
                          {article.documents.length} letölthető fájl
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {article.documents.map((doc: { id?: string; title: string; file_url: string; file_size?: string }, idx: number) => (
                          <a
                            key={doc.id || idx}
                            href={sanitizeExternalUrl(doc.file_url, { allowRelative: true }) || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-4 rounded-2xl bg-gray-50 border border-gray-200 flex items-center justify-between gap-3 hover:border-accent hover:bg-amber-50/50 transition-all group cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-accent/10 border border-accent/20 flex items-center justify-center text-accent shrink-0 font-black text-xs">
                                PDF
                              </div>
                              <div className="min-w-0">
                                <div className="font-bold text-xs text-gray-900 truncate group-hover:text-primary transition-colors">
                                  {doc.title}
                                </div>
                                <div className="text-[11px] text-gray-500 font-medium">
                                  {doc.file_size || 'Letölthető dokumentum'}
                                </div>
                              </div>
                            </div>
                            <ExternalLink size={14} className="text-gray-400 group-hover:text-accent shrink-0" />
                          </a>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Csatolt Oktató Videó */}
                  {article.video_url && (() => {
                    const parsed = parseAndSanitizeVideoInput(article.video_url);
                    if (!parsed.isValid || !parsed.embedUrl) return null;
                    return (
                      <div className="border-t border-gray-100 pt-8 space-y-4">
                        <h3 className="text-base font-extrabold text-gray-900 flex items-center gap-2 border-b border-gray-100 pb-3">
                          <Video size={20} className="text-accent shrink-0" />
                          <span>Oktató &amp; Kivitelezési Videó</span>
                        </h3>
                        <div className="aspect-video w-full rounded-3xl overflow-hidden border border-gray-200 shadow-lg bg-black">
                          <iframe
                            src={parsed.embedUrl}
                            title={article.title}
                            loading="lazy"
                            className="w-full h-full border-0"
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                        </div>
                      </div>
                    );
                  })()}

                  {/* Contextual Embedded Calculator Widget (P2 Tartalomháló) */}
                  {relevantCalc && (
                    <div className="border-t border-gray-100 pt-8">
                      <div className="p-6 md:p-8 rounded-3xl bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-slate-900/40 border border-amber-500/30 shadow-lg space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1.5">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider bg-accent text-primary-950 shadow-sm">
                              <Calculator size={13} /> Kapcsolódó Szakmai Kalkulátor
                            </span>
                            <h3 className="text-xl font-extrabold text-gray-900">
                              {relevantCalc.name}
                            </h3>
                            <p className="text-xs sm:text-sm text-gray-600 max-w-xl leading-relaxed font-medium">
                              {relevantCalc.desc}
                            </p>
                          </div>
                          <button
                            onClick={() => onNavigate(`calculations?mode=interactive&tab=${relevantCalc.tab}`)}
                            className="px-6 py-3.5 bg-accent hover:bg-yellow-400 text-primary-950 font-black text-xs sm:text-sm rounded-2xl shadow-md transition-all flex items-center gap-2 shrink-0 cursor-pointer"
                          >
                            <span>Számítás Indítása</span>
                            <ArrowRight size={16} />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Partner Attribution Card */}
                  {articleSettings.showPartnerBlock && article.partner_name && (
                    <div className="border-t border-gray-100 pt-8">
                      <div className="bg-primary/5 border border-primary/15 rounded-2xl p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                        <div className="space-y-1">
                          <span className="text-[10px] font-black uppercase tracking-wider text-accent bg-primary px-2.5 py-1 rounded-md inline-block">
                            Hivatalos Építőipari Partner
                          </span>
                          <h4 className="font-extrabold text-gray-900 text-base">{article.partner_name}</h4>
                          <p className="text-xs text-gray-600 leading-relaxed">
                            Ez a szakmai cikk a {article.partner_name} szakmai közreműködésével és jóváhagyásával készült.
                          </p>
                        </div>
                        <button
                          onClick={() => onNavigate('partners')}
                          className="px-4 py-2.5 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary-hover transition-colors shrink-0 cursor-pointer shadow-xs"
                        >
                          Partner Profilja
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Tags & Keywords */}
                  {articleSettings.showTags && (
                    <div className="border-t border-gray-100 pt-6 space-y-3">
                      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider flex items-center gap-1.5">
                        <Tag size={14} /> Szakmai Kulcsszavak &amp; Témakörök
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {articleTags.map((tag, i) => (
                          <span key={i} className="px-3.5 py-1.5 bg-gray-100 text-gray-700 text-xs font-semibold rounded-full border border-gray-200 hover:bg-gray-200 transition-colors">
                            #{tag}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Community Comments & Ratings Section */}
                {articleSettings.showComments && article && (
                  <CommunityCommentsSection
                    contentType="article"
                    contentId={article.id}
                    altContentId={article.slug}
                    title={article.title}
                    onCommentsChange={(list) => setRatingSummary(computeRatingSummary(list))}
                  />
                )}
              </div>

              {/* RIGHT SIDEBAR COLUMN */}
              <aside className="w-full space-y-6 lg:sticky lg:top-24">
                {/* Table of Contents Widget (if article has headings) */}
                {headings.length > 0 && (
                  <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-xs space-y-3">
                    <h3 className="text-xs font-black text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-2.5">
                      <BookOpen size={15} className="text-accent" />
                      <span>Tartalomjegyzék</span>
                    </h3>
                    <nav className="space-y-1.5 text-xs">
                      {headings.map((h, hIdx) => (
                        <a
                          key={h.id || hIdx}
                          href={`#heading-${hIdx}`}
                          className="block text-gray-700 hover:text-primary font-medium transition-colors py-1 line-clamp-1 border-l-2 border-transparent hover:border-accent pl-2"
                        >
                          {h.content}
                        </a>
                      ))}
                    </nav>
                  </div>
                )}

                {/* Single Sidebar Ad Banner */}
                <SidebarAdBanner />

                {/* Related Articles Widget */}
                {relatedArticles.length > 0 && (
                  <div className="bg-white rounded-3xl border border-gray-200 p-5 shadow-xs space-y-4">
                    <h3 className="text-xs font-black text-gray-900 uppercase tracking-wider flex items-center gap-2 border-b border-gray-100 pb-2.5">
                      <TrendingUp size={15} className="text-accent" />
                      <span>Ajánlott Szakcikkek</span>
                    </h3>
                    <div className="space-y-3">
                      {relatedArticles.slice(0, 3).map((rel) => (
                        <div
                          key={rel.id}
                          onClick={() => onNavigate('article', { articleSlug: rel.slug })}
                          className="group cursor-pointer p-2 rounded-2xl hover:bg-gray-50 transition-colors space-y-1"
                        >
                          <h4 className="text-xs font-bold text-gray-900 group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                            {rel.title}
                          </h4>
                          <span className="text-[11px] text-gray-500 font-medium flex items-center gap-1.5">
                            <Clock size={11} /> {rel.read_time || 5} perc olvasás
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Calculators Shortcut Widget */}
                <div className="bg-gradient-to-br from-primary via-primary-900 to-primary-950 text-white rounded-3xl p-5 shadow-sm space-y-3 border border-primary-800">
                  <div className="flex items-center gap-2 text-xs font-bold text-accent uppercase tracking-wider">
                    <Calculator size={15} /> Szakmai Számítások
                  </div>
                  <h4 className="text-sm font-extrabold leading-snug">
                    {relevantCalc ? relevantCalc.name : 'Építőipari Kalkulátorok'}
                  </h4>
                  <p className="text-xs text-gray-300 leading-relaxed">
                    {relevantCalc ? relevantCalc.desc : 'Pontos anyagszükséglet és költségbecslés pár kattintással!'}
                  </p>
                  <button
                    onClick={() => {
                      if (relevantCalc) {
                        onNavigate(`calculations?mode=interactive&tab=${relevantCalc.tab}`);
                      } else {
                        onNavigate('calculations');
                      }
                    }}
                    className="w-full py-2.5 bg-accent hover:bg-yellow-400 text-primary-950 font-extrabold text-xs rounded-xl transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>{relevantCalc ? 'Kalkulátor megnyitása' : 'Összes kalkulátor'}</span>
                    <ChevronRight size={14} />
                  </button>
                </div>
              </aside>
            </div>
          );
        })()}

        {/* In-Feed Ad Banner */}
        <InFeedAdBanner onNavigate={onNavigate} />

        {/* BOTTOM SECTION: Full Width Related Articles Grid */}
        {articleSettings.showRelatedArticles && relatedArticles.length > 0 && (
          <div className="pt-10 border-t border-gray-200 space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-black text-gray-900 flex items-center gap-2">
                <BookOpen size={24} className="text-accent" />
                <span>További Kapcsolódó Szakcikkek</span>
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {relatedArticles.map((rel) => (
                <article
                  key={rel.id}
                  onClick={() => onNavigate('article', { articleSlug: rel.slug })}
                  className="bg-white border border-gray-200 hover:border-primary/40 hover:shadow-xl rounded-3xl p-6 transition-all duration-300 group cursor-pointer flex flex-col justify-between space-y-4 shadow-xs"
                >
                  <div className="space-y-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-accent bg-accent/10 px-2.5 py-1 rounded-md inline-block">
                      Kapcsolódó tartalom
                    </span>
                    <h3 className="font-extrabold text-gray-900 text-base group-hover:text-primary transition-colors line-clamp-2">
                      {rel.title}
                    </h3>
                    <p className="text-xs text-gray-600 line-clamp-3 leading-relaxed">
                      {rel.excerpt}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-gray-100 text-xs">
                    <span className="text-gray-500 font-medium">{rel.read_time || 5} perc olvasás</span>
                    <span className="text-primary font-black group-hover:underline flex items-center gap-1">
                      Cikk megnyitása <ChevronRight size={14} />
                    </span>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}

        {/* BOTTOM BACK BUTTON */}
        <div className="pt-6 flex items-center justify-center">
          <button
            onClick={() => onNavigate(`category?type=${articleTypeKey}`)}
            className="px-8 py-4 bg-primary hover:bg-primary-700 text-white font-extrabold text-sm rounded-2xl shadow-md transition-all flex items-center gap-3 hover:gap-4 cursor-pointer"
          >
            <span>← Vissza a {articleTypeLabel} kategóriához</span>
          </button>
        </div>

      </div>
    </div>
  );
}
