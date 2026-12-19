import { supabase } from '../lib/supabase';
import { DEFAULT_ENCYCLOPEDIA_TOOLS } from './toolService';
import { fetchBooksFromCloud, getBooks } from './bookService';
import { fetchKnowledgeItemsFromCloud, getKnowledgeItemsLocal, type EducationalContentItem } from './knowledgeHubService';
import { fetchMaterialsFromCloud, getMaterialsLocal } from './materialsService';

export interface GlobalSearchArticleResult {
  id: string;
  title: string;
  slug?: string;
  status: string;
  article_type?: string | null;
  excerpt?: string;
  created_at?: string | null;
  updated_at?: string | null;
}

export interface GlobalSearchCategoryResult {
  id: string;
  name: string;
  slug?: string;
}

export interface GlobalSearchGlossaryResult {
  id: string;
  term: string;
  slug?: string;
  category: string | null;
  definition?: string;
}

export interface GlobalSearchToolResult {
  id: string;
  name: string;
  slug?: string;
  type: string | null;
}

export interface GlobalSearchBookResult {
  id: string;
  title: string;
  author: string | null;
}

export interface GlobalSearchUserResult {
  id: string;
  email: string | null;
  full_name: string | null;
}

export interface GlobalSearchCalculatorResult {
  id: string;
  name: string;
  tab: string;
  description: string;
}

export interface GlobalSearchKnowledgeResult {
  id: string;
  title: string;
  slug: string;
  hub_type: EducationalContentItem['hub_type'];
  summary: string;
  updated_at?: string;
}

export interface GlobalSearchMaterialResult {
  id: string;
  name: string;
  slug?: string;
  brand?: string;
  category_name?: string;
}

export interface GlobalSearchAllResult {
  articles: GlobalSearchArticleResult[];
  categories: GlobalSearchCategoryResult[];
  glossary: GlobalSearchGlossaryResult[];
  tools: GlobalSearchToolResult[];
  books: GlobalSearchBookResult[];
  users: GlobalSearchUserResult[];
  calculators: GlobalSearchCalculatorResult[];
  materials: GlobalSearchMaterialResult[];
  knowledge: GlobalSearchKnowledgeResult[];
}

export const PREDEFINED_CALCULATORS: GlobalSearchCalculatorResult[] = [
  { id: 'calc-drywall', name: 'Gipszkarton Kalkulátor', tab: 'drywall', description: 'Gipszkartonlapok, profilok, csavarok és hézagolóanyag számítás' },
  { id: 'calc-concrete', name: 'Beton & Zsaluzat Kalkulátor', tab: 'concrete', description: 'Alapozás, födém, koszorú betonmennyiség és sóder szükséglet' },
  { id: 'calc-tiling', name: 'Hidegburkolat & Csemperagasztó Kalkulátor', tab: 'tiling', description: 'Csempe, járólap, ragasztó és fugázóanyag igény felmérése' },
  { id: 'calc-insulation', name: 'Hőszigetelés & U-érték Kalkulátor', tab: 'insulation', description: 'Homlokzati és födém hőszigetelő lapok, ragasztótapasz, háló' },
  { id: 'calc-masonry', name: 'Falazat & Téglamennyiség Kalkulátor', tab: 'masonry', description: 'Égetett kerámia téglák, zsalukő és falazóhabarcs számítás' },
  { id: 'calc-roofing', name: 'Tetőfedés & Cserép Kalkulátor', tab: 'roofing', description: 'Tetőfelület, cserépdarabszám, tetőléc és fólia anyagszükséglet' },
  { id: 'calc-rafter', name: 'Szarufahossz & Tetőszerkezet Kalkulátor', tab: 'rafter', description: 'Szarufaméretezés és faanyag térfogat felmérés' },
  { id: 'calc-paint', name: 'Festék & Glettanyag Kalkulátor', tab: 'paint', description: 'Falfelületek festék- és glettszükségletének kalkulációja' },
  { id: 'calc-paving', name: 'Térkő & Szegélykő Kalkulátor', tab: 'paving', description: 'Térburkolat felület, ágyazóréteg és besöprőhomok számítás' },
  { id: 'calc-underfloor', name: 'Padlófűtés & Esztrich Kalkulátor', tab: 'underfloor', description: 'Fűtéscső hossz, osztó-gyűjtő és esztrich beton szükséglet' },
  { id: 'calc-cable', name: 'Kábel Keresztmetszet & Feszültségesés Kalkulátor', tab: 'cable', description: 'Villanyszerelési rézkábel méretezés és feszültségesés ellenőrzés' },
  { id: 'calc-earthwork', name: 'Földkitermelés & Kavicságyazat Kalkulátor', tab: 'earthwork', description: 'Földmunka térfogat és tömörödési együttható számítás' },
];

function sanitizePostgrestTerm(value: string): string {
  return value.replace(/[(),{}*"'\\]/g, ' ').trim();
}

let lastBooksFetchAt = 0;
const BOOKS_SEARCH_CACHE_MS = 60_000;

async function getBooksForSearch() {
  const now = Date.now();
  if (now - lastBooksFetchAt > BOOKS_SEARCH_CACHE_MS) {
    lastBooksFetchAt = now;
    const cloudBooks = await fetchBooksFromCloud().catch(() => null);
    if (cloudBooks) return cloudBooks;
  }
  return getBooks();
}

function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scoreSearchMatch(query: string, fields: Array<{ value: unknown; weight: number }>): number {
  const q = normalizeSearchText(query);
  if (!q) return 0;
  let score = 0;
  for (const field of fields) {
    const value = normalizeSearchText(field.value);
    if (!value) continue;
    if (value === q) score = Math.max(score, field.weight + 40);
    else if (value.startsWith(q)) score = Math.max(score, field.weight + 25);
    else if (value.includes(q)) score = Math.max(score, field.weight);
    else {
      const words = q.split(' ').filter(Boolean);
      const matched = words.filter((word) => value.includes(word)).length;
      if (matched) score = Math.max(score, field.weight * (matched / words.length) * 0.65);
    }
  }
  return score;
}

function safeSearchLike(value: string): string {
  return '%' + sanitizePostgrestTerm(value) + '%';
}

export async function searchAll(query: string, limit = 8, includeUsers = false): Promise<GlobalSearchAllResult> {
  const cleanQuery = query.trim();
  const qLower = normalizeSearchText(cleanQuery);
  const empty: GlobalSearchAllResult = {
    articles: [], categories: [], glossary: [], tools: [], books: [],
    users: [], calculators: [], materials: [], knowledge: [],
  };
  if (qLower.length < 2) return empty;

  const like = safeSearchLike(cleanQuery);
  const [artsResult, catsResult, glossResult, toolsResult, usersResult, cloudBooks, cloudKnowledge, cloudMaterials] =
    await Promise.all([
      supabase.from('articles')
        .select('id, title, slug, status, article_type, excerpt, content, tags, created_at, updated_at')
        .eq('status', 'published')
        .or('title.ilike.' + like + ',excerpt.ilike.' + like + ',content.ilike.' + like)
        .order('updated_at', { ascending: false })
        .limit(100),
      supabase.from('categories')
        .select('id, name, slug, description')
        .or('name.ilike.' + like + ',description.ilike.' + like)
        .order('name')
        .limit(50),
      supabase.from('glossary_terms')
        .select('*')
        .or('term.ilike.' + like + ',definition.ilike.' + like + ',detailed_description.ilike.' + like + ',practical_applications.ilike.' + like)
        .order('term')
        .limit(100),
      supabase.from('tools')
        .select('*')
        .or('name.ilike.' + like + ',description.ilike.' + like + ',uses.ilike.' + like)
        .order('name')
        .limit(100),
      includeUsers
        ? supabase.from('profiles')
            .select('id, email, full_name')
            .or('email.ilike.' + like + ',full_name.ilike.' + like)
            .limit(limit)
        : Promise.resolve({ data: [] }),
      getBooksForSearch().catch(() => []),
      fetchKnowledgeItemsFromCloud().catch(() => null),
      fetchMaterialsFromCloud().catch(() => ({ items: null })),
    ]);

  const articles = (artsResult.data ?? [])
    .map((a: any) => ({
      id: String(a.id), title: String(a.title ?? ''), slug: a.slug ?? undefined,
      status: String(a.status ?? 'published'), article_type: a.article_type ?? null,
      excerpt: a.excerpt ?? '', created_at: a.created_at ?? null, updated_at: a.updated_at ?? null,
      _score: scoreSearchMatch(cleanQuery, [
        { value: a.title, weight: 100 }, { value: a.tags, weight: 76 },
        { value: a.excerpt, weight: 54 }, { value: a.content, weight: 30 },
      ]),
    }))
    .filter((a: any) => a._score > 0)
    .sort((a: any, b: any) => b._score - a._score || String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))
    .slice(0, limit)
    .map(({ _score, ...a }: any) => a) as GlobalSearchArticleResult[];

  const glossary = (glossResult.data ?? [])
    .map((g: any) => ({
      id: String(g.id), term: String(g.term ?? ''), slug: g.slug ?? undefined,
      category: g.category ?? null, definition: g.definition ?? '',
      _score: scoreSearchMatch(cleanQuery, [
        { value: g.term, weight: 130 }, { value: g.definition, weight: 70 },
        { value: g.detailed_description, weight: 48 }, { value: g.practical_applications, weight: 35 },
        { value: g.category, weight: 25 }, { value: g.kulcsszavak, weight: 45 },
      ]),
    }))
    .filter((g: any) => g._score > 0)
    .sort((a: any, b: any) => b._score - a._score || a.term.localeCompare(b.term, 'hu'))
    .slice(0, limit)
    .map(({ _score, ...g }: any) => g) as GlobalSearchGlossaryResult[];

  const knowledgeSource = Array.isArray(cloudKnowledge) && cloudKnowledge.length
    ? cloudKnowledge
    : getKnowledgeItemsLocal();
  const knowledge = knowledgeSource
    .filter((item) => item.status === 'published')
    .map((item) => ({
      id: item.id, title: item.title, slug: item.slug, hub_type: item.hub_type,
      summary: item.summary, updated_at: item.updated_at,
      _score: scoreSearchMatch(cleanQuery, [
        { value: item.title, weight: 105 }, { value: item.standard_code, weight: 90 },
        { value: item.keywords, weight: 78 }, { value: item.tags, weight: 65 },
        { value: item.topic, weight: 55 }, { value: item.summary, weight: 50 },
        { value: item.content, weight: 28 }, { value: item.important_notes, weight: 25 },
        { value: item.practical_examples, weight: 20 },
      ]),
    }))
    .filter((item) => item._score > 0)
    .sort((a, b) => b._score - a._score || String(b.updated_at ?? '').localeCompare(String(a.updated_at ?? '')))
    .slice(0, limit)
    .map(({ _score, ...item }) => item) as GlobalSearchKnowledgeResult[];

  const categories = (catsResult.data ?? [])
    .map((c: any) => ({
      id: String(c.id), name: String(c.name ?? ''), slug: c.slug ?? undefined,
      _score: scoreSearchMatch(cleanQuery, [{ value: c.name, weight: 80 }, { value: c.description, weight: 30 }]),
    }))
    .filter((c: any) => c._score > 0)
    .sort((a: any, b: any) => b._score - a._score)
    .slice(0, limit)
    .map(({ _score, ...c }: any) => c) as GlobalSearchCategoryResult[];

  const mergedTools = new Map<string, any>();
  [...(toolsResult.data ?? []), ...DEFAULT_ENCYCLOPEDIA_TOOLS].forEach((tool: any) => {
    const key = String(tool.id ?? tool.slug ?? tool.name);
    if (!mergedTools.has(key)) mergedTools.set(key, tool);
  });
  const tools = Array.from(mergedTools.values())
    .map((t: any) => ({
      id: String(t.id ?? t.slug ?? t.name), name: String(t.name ?? ''),
      slug: t.slug ?? undefined, type: t.type ?? null,
      _score: scoreSearchMatch(cleanQuery, [
        { value: t.name, weight: 95 }, { value: t.type, weight: 45 },
        { value: t.brand, weight: 35 }, { value: t.description, weight: 35 },
        { value: t.uses, weight: 30 }, { value: t.keywords, weight: 55 },
      ]),
    }))
    .filter((t: any) => t._score > 0)
    .sort((a: any, b: any) => b._score - a._score)
    .slice(0, limit)
    .map(({ _score, ...t }: any) => t) as GlobalSearchToolResult[];

  const cloudMaterialItems = cloudMaterials?.items;
  const materialSource = Array.isArray(cloudMaterialItems) && cloudMaterialItems.length
    ? cloudMaterialItems
    : getMaterialsLocal();
  const materials = materialSource
    .filter((m) => m.status === 'published' || m.status === 'approved')
    .map((m) => ({
      id: m.id, name: m.name, slug: m.slug, brand: m.brand,
      category_name: m.category_name,
      _score: scoreSearchMatch(cleanQuery, [
        { value: m.name, weight: 95 }, { value: m.brand, weight: 55 },
        { value: m.category_name, weight: 40 }, { value: m.short_description, weight: 45 },
        { value: m.full_description, weight: 25 }, { value: m.keywords, weight: 65 },
        { value: m.sku, weight: 35 }, { value: m.application_area, weight: 25 },
      ]),
    }))
    .filter((m) => m._score > 0)
    .sort((a, b) => b._score - a._score)
    .slice(0, limit)
    .map(({ _score, ...m }) => m) as GlobalSearchMaterialResult[];

  const matchedBooks: GlobalSearchBookResult[] = cloudBooks
    .filter((b) => scoreSearchMatch(cleanQuery, [
      { value: b.title, weight: 90 }, { value: b.author, weight: 45 }, { value: b.description, weight: 30 },
    ]) > 0)
    .slice(0, limit)
    .map((b) => ({ id: b.id, title: b.title, author: b.author || null }));

  const matchedCalcs = PREDEFINED_CALCULATORS
    .filter((c) => scoreSearchMatch(cleanQuery, [
      { value: c.name, weight: 90 }, { value: c.description, weight: 50 }, { value: c.tab, weight: 20 },
    ]) > 0)
    .slice(0, limit);

  return {
    articles, categories, glossary, tools, books: matchedBooks,
    users: (usersResult.data ?? []) as GlobalSearchUserResult[],
    calculators: matchedCalcs, materials, knowledge,
  };
}
