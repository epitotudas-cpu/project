import { useState, useEffect, useRef, useCallback } from 'react';
import { Search, Loader2, FileText, FolderTree, BookOpen, Drill, BrickWall, BookMarked, Users, X, Calculator } from 'lucide-react';
import { searchAll } from '../services/searchService';
import type { AdminView } from './AdminSidebar';
import { useAdminTheme } from './admin/adminTheme';

interface GlobalSearchProps {
  onNavigateView: (view: AdminView, searchQuery?: string) => void;
}

interface ResultItem {
  id: string;
  label: string;
  sublabel?: string;
  linkParam?: string;
}

interface ResultGroup {
  view: AdminView;
  title: string;
  icon: typeof FileText;
  items: ResultItem[];
  customNavigate?: (item: ResultItem) => void;
}

interface ArticleRow { id: string; title: string; status: string }
interface CategoryRow { id: string; name: string }
interface GlossaryRow { id: string; term: string; category: string | null }
interface ToolRow { id: string; name: string; type: string | null }
interface BookRow { id: string; title: string; author: string | null }
interface UserRow { id: string; email: string | null; full_name: string | null }
interface CalculatorRow { id: string; name: string; tab: string; description: string }
interface MaterialRow { id: string; name: string; brand?: string; category_name?: string }

export default function GlobalSearch({ onNavigateView }: GlobalSearchProps) {
  const {
    cardBg,
    cardBorder,
    headerBg,
    inputBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeBgColor,
    badgeTextColor,
    isLightCard,
  } = useAdminTheme();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [loading, setLoading] = useState(false);
  const [groups, setGroups] = useState<ResultGroup[]>([]);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  const runSearch = useCallback(async (q: string) => {
    setLoading(true);
    try {
      const { articles, categories, glossary, tools, books, users, calculators, materials } = await searchAll(q, 5, true);

      const next: ResultGroup[] = [];

      // 1. Cikkek
      const artsData = articles as ArticleRow[];
      if (artsData.length) {
        next.push({
          view: 'articles',
          title: 'Cikkek',
          icon: FileText,
          items: artsData.map((a) => ({ id: a.id, label: a.title, sublabel: a.status })),
        });
      }

      // 2. Kalkulátorok
      const calcsData = (calculators ?? []) as CalculatorRow[];
      if (calcsData.length) {
        next.push({
          view: 'articles',
          title: 'Kalkulátorok',
          icon: Calculator,
          items: calcsData.map((c) => ({ id: c.id, label: c.name, sublabel: c.description, linkParam: c.tab })),
          customNavigate: (item) => {
            window.location.hash = `calculations?mode=interactive&tab=${item.linkParam || 'concrete'}`;
          },
        });
      }

      // 3. Szerszámok & Gépek
      const toolsData = tools as ToolRow[];
      if (toolsData.length) {
        next.push({
          view: 'tools',
          title: 'Szerszámok & Gépek',
          icon: Drill,
          items: toolsData.map((t) => ({ id: t.id, label: t.name, sublabel: t.type ?? undefined })),
        });
      }

      // 4. Anyagok
      const matsData = (materials ?? []) as MaterialRow[];
      if (matsData.length) {
        next.push({
          view: 'materials',
          title: 'Építőanyagok',
          icon: BrickWall,
          items: matsData.map((m) => ({ id: m.id, label: m.name, sublabel: m.brand || m.category_name })),
        });
      }

      // 5. Szakkönyvek
      const booksData = books as BookRow[];
      if (booksData.length) {
        next.push({
          view: 'books',
          title: 'Szakkönyvek',
          icon: BookMarked,
          items: booksData.map((b) => ({ id: b.id, label: b.title, sublabel: b.author ?? undefined })),
        });
      }

      // 6. Kategóriák
      const catsData = categories as CategoryRow[];
      if (catsData.length) {
        next.push({
          view: 'categories',
          title: 'Kategóriák',
          icon: FolderTree,
          items: catsData.map((c) => ({ id: c.id, label: c.name })),
        });
      }

      // 7. Fogalmak
      const glossData = glossary as GlossaryRow[];
      if (glossData.length) {
        next.push({
          view: 'glossary',
          title: 'Fogalmak',
          icon: BookOpen,
          items: glossData.map((g) => ({ id: g.id, label: g.term, sublabel: g.category ?? undefined })),
        });
      }

      // 8. Felhasználók
      const usersData = users as UserRow[];
      if (usersData.length) {
        next.push({
          view: 'users',
          title: 'Felhasználók',
          icon: Users,
          items: usersData.map((u) => ({ id: u.id, label: u.full_name || u.email || 'Felhasználó', sublabel: u.email ?? undefined })),
        });
      }

      setGroups(next);
    } catch {
      setGroups([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (debounced.length < 2) {
      setGroups([]);
      setActiveIndex(-1);
      return;
    }
    runSearch(debounced);
  }, [debounced, runSearch]);

  const flatCount = groups.reduce((sum, g) => sum + g.items.length, 0);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  function select(g: ResultGroup, item: ResultItem) {
    if (g.customNavigate) {
      g.customNavigate(item);
    } else {
      onNavigateView(g.view, item.label || debounced);
    }
    setOpen(false);
    setQuery('');
    setDebounced('');
    setGroups([]);
    setActiveIndex(-1);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open || flatCount === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, flatCount - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      let idx = activeIndex;
      if (idx === -1) {
        if (flatCount > 0) {
          idx = 0;
        } else {
          return;
        }
      }
      for (const g of groups) {
        if (idx < g.items.length) {
          select(g, g.items[idx]);
          return;
        }
        idx -= g.items.length;
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  }

  let runningIndex = -1;

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative">
        <Search
          size={15}
          aria-hidden="true"
          style={{ color: mutedTextColor }}
          className="absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
        />
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Keresés cikkek, szerszámok, anyagok, kalkulátorok..."
          style={{
            backgroundColor: inputBg,
            borderColor: cardBorder,
            color: inputTextColor,
          }}
          className={`et-admin-input w-full pl-9 pr-9 py-2 text-xs sm:text-sm placeholder:opacity-60 ${
            isLightCard ? 'hover:border-slate-900/30' : 'hover:border-white/25'
          }`}
        />
        {loading && (
          <Loader2
            size={15}
            style={{ color: mutedTextColor }}
            className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin"
          />
        )}
        {!loading && query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setDebounced('');
              setGroups([]);
              setActiveIndex(-1);
            }}
            aria-label="Keresés törlése"
            style={{ color: mutedTextColor }}
            className="et-focus-ring absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md hover:opacity-80 transition-opacity cursor-pointer"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {open && debounced.length >= 2 && (
        <div
          style={{
            backgroundColor: cardBg,
            borderColor: cardBorder,
            color: textColor,
          }}
          className="et-admin-glass absolute top-full left-0 right-0 mt-2 border rounded-2xl shadow-2xl overflow-hidden z-50 max-h-[70vh] overflow-y-auto admin-scroll"
        >
          {loading && flatCount === 0 && (
            <div className="px-4 py-8 flex flex-col items-center gap-2">
              <Loader2 size={18} style={{ color: mutedTextColor }} className="animate-spin" />
              <p className="text-xs" style={{ color: mutedTextColor }}>Keresés...</p>
            </div>
          )}

          {!loading && flatCount === 0 && (
            <div className="px-4 py-8 text-center">
              <p className="text-sm" style={{ color: mutedTextColor }}>Nincs találat a „{debounced}” keresésre.</p>
            </div>
          )}

          {!loading &&
            groups.map((g) => (
              <div key={g.title} style={{ borderColor: cardBorder }} className="border-b last:border-b-0">
                <div
                  style={{ backgroundColor: headerBg, borderColor: cardBorder }}
                  className="px-4 py-2 flex items-center gap-2 sticky top-0 z-10 border-b"
                >
                  <g.icon size={13} style={{ color: badgeTextColor }} />
                  <span className="text-xs font-bold uppercase tracking-wide" style={{ color: mutedTextColor }}>{g.title}</span>
                  <span className="text-xs ml-auto" style={{ color: mutedTextColor }}>{g.items.length}</span>
                </div>
                {g.items.map((item) => {
                  runningIndex += 1;
                  const idx = runningIndex;
                  const active = idx === activeIndex;
                  return (
                    <button
                      key={`${g.view}-${item.id}`}
                      type="button"
                      onClick={() => select(g, item)}
                      onMouseEnter={() => setActiveIndex(idx)}
                      style={{ backgroundColor: active ? badgeBgColor : 'transparent' }}
                      className={`et-focus-ring w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer ${
                        active ? '' : isLightCard ? 'hover:bg-black/[0.04]' : 'hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          style={{ color: textColor }}
                          className={`text-sm truncate ${active ? 'font-bold' : ''}`}
                        >
                          {item.label}
                        </p>
                        {item.sublabel && (
                          <p className="text-xs truncate capitalize" style={{ color: mutedTextColor }}>{item.sublabel}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}

          {!loading && flatCount > 0 && (
            <button
              type="button"
              onClick={() => select(groups[0], groups[0].items[0])}
              style={{ borderColor: cardBorder, color: mutedTextColor }}
              className={`et-focus-ring w-full px-4 py-2.5 text-left text-xs border-t transition-colors cursor-pointer font-bold ${
                isLightCard ? 'hover:bg-black/[0.04]' : 'hover:bg-white/[0.04]'
              }`}
            >
              Enter → Ugrás az első találathoz (<span style={{ color: badgeTextColor }}>{groups[0].items[0]?.label}</span>)
            </button>
          )}
        </div>
      )}
    </div>
  );
}
