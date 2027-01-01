/**
 * learningService: Mikrotanulási tananyagok, önálló kvízek/tesztek és egyéni tanulókártyák
 * kezelése (__USER_QUIZ_ATTEMPTS_<userId>__, __USER_FLASHCARDS_<userId>__).
 * (A strukturált tanfolyamok, leckék és tanúsítványok az educationService.ts-ben találhatók.)
 */
import { supabase } from '../lib/supabase';
import {
  readAppConfig,
  writeAppConfig,
  readAppConfigWithVersion,
  writeAppConfigIfUnchanged,
  readUserAppState,
  writeUserAppState,
} from './appConfigService';
import type {
  LearningCourse,
  Quiz,
  QuizAttempt,
  QuizQuestion,
  Flashcard,
  CourseProgress,
  KeyTermItem,
} from '../lib/supabase';

// ── STORAGE KEYS ──
const COURSES_STORAGE_KEY = 'epitotudas_learning_courses_v1';
const QUIZZES_STORAGE_KEY = 'epitotudas_learning_quizzes_v1';
const PUBLIC_COURSES_STORAGE_KEY = 'epitotudas_public_learning_courses_v1';
const PUBLIC_QUIZZES_STORAGE_KEY = 'epitotudas_public_learning_quizzes_v1';
const FLASHCARDS_STORAGE_KEY = 'epitotudas_learning_flashcards_v1';
const PROGRESS_STORAGE_KEY = 'epitotudas_learning_progress_v1';
const ATTEMPTS_STORAGE_KEY = 'epitotudas_learning_attempts_v1';

const CLOUD_COURSES_KEY = '__SYSTEM_CONFIG_LEARNING_COURSES__';
const CLOUD_QUIZZES_KEY = '__SYSTEM_CONFIG_LEARNING_QUIZZES__';

export type LearningReadScope = 'public' | 'partner' | 'admin';

export function stripQuizAnswerKey(quiz: Quiz): Quiz {
  return {
    ...quiz,
    questions: (quiz.questions || []).map((question) => {
      const sanitizedQuestion = { ...question };
      delete sanitizedQuestion.correct_options;
      delete sanitizedQuestion.explanation;
      delete sanitizedQuestion.correct_option_index;
      return sanitizedQuestion;
    }),
  };
}

function stripQuizAnswerKeyList(quizzes: Quiz[]): Quiz[] {
  return quizzes.map(stripQuizAnswerKey);
}

// ── DEFAULT SEED COURSES ──
export const DEFAULT_COURSES: LearningCourse[] = [
  {
    id: 'course-1',
    title: 'Gipszkartonozás és Szárazépítési Alapismeretek',
    slug: 'gipszkartonozas-es-szarazepitesi-alapismeretek',
    excerpt: 'Átfogó oktatási tananyag a szárazépítészet alapjairól: UW/CW profilozás, lapválasztás, akusztika és glettelési szabványok.',
    content: 'Ez a tananyag lépésről lépésre vezeti be a tanulót a modern gipszkartonozási technológiákba és munkavédelmi előírásokba.',
    category_id: 'cat-1',
    category_name: 'Építési technológiák',
    subcategory_name: 'Szárazépítés',
    topic: 'Válaszfalak & Szerkezetépítés',
    difficulty: 'beginner',
    audience: 'everyone',
    estimated_time_minutes: 45,
    featured_image: 'https://images.unsplash.com/photo-1581094794329-c8112a89af12?auto=format&fit=crop&w=1200&q=80',
    documents: [
      { id: 'cdoc-1', title: 'Szarazepitesi_Normagyujtemeny.pdf', file_url: '/docs/szarazepites_norma.pdf', doc_type: 'szabvany', file_size: '1.8 MB' },
    ],
    video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    tags: ['szárazépítés', 'gipszkarton', 'profilok', 'akusztika', 'glettelés'],
    author: 'ÉpítőTudás Oktatási Csapat',
    partner_id: 'p-1',
    partner_name: 'Leier Hungária Kft.',
    status: 'published',
    rejection_note: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    key_terms: [
      {
        id: 'kt-1',
        term: 'UW Profil',
        definition: 'Vízszintes vezetőprofil padlóra és mennyezetre a válaszfal nyomvonalának kijelöléséhez.',
        explanation: 'Mindig rezgéscsillapító PE akusztikai szalaggal kell rögzíteni az aljzatra.',
        example: 'UW 75/40/0.6 profil padlórögzítése 60 cm-es dübeltávolsággal.',
      },
      {
        id: 'kt-2',
        term: 'CW Profil',
        definition: 'Függőleges tartóprofil, amelyet az UW profilokba csúsztatva állítunk be 600 mm kiosztással.',
        explanation: 'A CW profilokat nem szabad mereven hozzácsavarozni az UW profilhoz a hőtágulás és szerkezeti dilatáció miatt.',
        example: 'CW 75 függőleges profil rögzítése 15 mm dilatációs hézaggal a födémnél.',
      },
      {
        id: 'kt-3',
        term: 'Impregnált Gipszkarton (RBI)',
        definition: 'Zöld színű, pára- és vízálló adalékolással készült gipszkarton lap nedves helyiségekbe.',
        explanation: 'Fürdőszobákban és konyhákban használandó, de közvetlen vízterhelésnél kenhető vízszigetelést is igényel.',
        example: '12.5 mm vastag RBI zöld kartonlap fürdőszobai válaszfalhoz.',
      },
    ],
    chapters: [
      {
        id: 'chap-1',
        title: '1. Fejezet: Profilozás és vázszerkezet kitűzése',
        summary: 'A pontos lézeres nyomvonal kijelölése és a keretprofilok rögzítése.',
        content: `A szárazépítészeti munkák első és legfontosabb lépése a pontos lézeres kitűzés. A padlóra, oldalfalakra és mennyezetre felrajzolt vonal adja meg a leendő válaszfal síkját.\n\n### UW és CW profilok feladata:\n- **UW profil**: Padló és mennyezeti vízszintes tartó.\n- **CW profil**: Függőleges vázprofil 600 mm tengelytávolsággal.\n\n> **🛑 BIZTONSÁG**: Profilvágáznál lemezvágó ollót használjunk, és mindig viseljünk munkavédelmi kesztyűt!`,
        estimated_minutes: 15,
        key_terms: [
          {
            id: 'kt-1',
            term: 'UW Profil',
            definition: 'Vízszintes vezetőprofil padlóra és mennyezetre a válaszfal nyomvonalának kijelöléséhez.',
            explanation: 'Mindig rezgéscsillapító PE akusztikai szalaggal kell rögzíteni az aljzatra.',
          },
        ],
      },
      {
        id: 'chap-2',
        title: '2. Fejezet: Szigetelés és lapozás szabályai',
        summary: 'Hang- és hőszigetelő gyapot elhelyezése, valamint az eltolt kartonozási szabály.',
        content: `A vázszerkezet felállítása után helyezzük be a 75 mm vastag ásványgyapot szigetelést.\n\n### Eltolt kartonozás szabálya:\nA kétoldali kartonlapok függőleges és vízszintes illesztései ne essenek egy vonalba! A másik oldalon 60 cm eltolással indítsuk a lapokat.\n\n> **[Szakmai tipp] CSAVAROZÁSI TÁVOLSÁG**: A gipszkarton csavarokat (TN 25) max. 25 cm-enként kell behajtani.`,
        estimated_minutes: 15,
        key_terms: [
          {
            id: 'kt-3',
            term: 'Impregnált Gipszkarton (RBI)',
            definition: 'Zöld színű, pára- és vízálló adalékolással készült gipszkarton lap nedves helyiségekbe.',
          },
        ],
      },
      {
        id: 'chap-3',
        title: '3. Fejezet: Hézagolás és Q1-Q4 glettelési felületi minőségek',
        summary: 'A hézagerősítő papírszalag beágyazása és a felületi minőségi szintek elérése.',
        content: `A lapozást követően a hézagokat üvegszálas vagy papír hézagerősítő szalaggal kell megerősíteni a repedések elkerülése érdekében.\n\n| Minőségi Szint | Megnevezés | Felhasználási Terület |\n| --- | --- | --- |\n| Q1 | Alap hézagolás | Burkolólapok vagy csempe alá |\n| Q2 | Standard glettelés | Strukturált tapéta vagy közepes festés alá |\n| Q3 | Speciális glettelés | Finom festés és sima felületű tapéták alá |\n| Q4 | Prémium teljes glettelés | Selyemfényű festékek és fényes súrolófényes felületek alá |`,
        estimated_minutes: 15,
      },
    ],
  },
  {
    id: 'course-2',
    title: 'Építőipari Munkavédelem és Állványozási Biztonság',
    slug: 'epitoipari-munkavedelem-es-allvanyozasi-biztonsag',
    excerpt: 'Kötelező munkavédelmi ismeretek magasban végzett munkához, egyéni védőeszközök használatához és a leesés elleni védelemhez.',
    content: 'A munkabiztonsági előírások betartása az építkezésen az életvédelem és a balesetmentes kivitelezés alapja.',
    category_id: 'cat-2',
    category_name: 'Munkavédelem',
    subcategory_name: 'Magasban végzett munka',
    topic: 'Munkabiztonság & Életvédelem',
    difficulty: 'beginner',
    audience: 'everyone',
    estimated_time_minutes: 30,
    featured_image: 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?auto=format&fit=crop&w=1200&q=80',
    documents: [],
    video_url: null,
    tags: ['munkavédelem', 'állványozás', 'sisak', 'biztonság', 'magasban végzett munka'],
    author: 'Munkavédelmi Szakhatósági Csapat',
    partner_id: 'p-3',
    partner_name: 'BME Építőmérnöki Kar',
    status: 'published',
    rejection_note: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    key_terms: [
      {
        id: 'kt-mv-1',
        term: 'Leesés Elleni Védőeszköz (MEV)',
        definition: 'Teljes testheveder és energiaelnyelő kantár, amely 2 méter feletti munkavégzésnél kötelező.',
        explanation: 'Az állványozás és tetőfedés során a kikötési pont teherbírásának legalább 12 kN-nak kell lennie.',
      },
    ],
    chapters: [
      {
        id: 'chap-mv-1',
        title: '1. Fejezet: Magasban végzett munka és egyéni védőeszközök',
        summary: 'Védősisak, védőlábbeli és biztonsági heveder alkalmazása.',
        content: `A 2 métert meghaladó szintkülönbség esetén kötelező a leesés elleni védelem kiépítése vagy egyéni védőeszköz (teljes testheveder) használata.`,
        estimated_minutes: 15,
      },
      {
        id: 'chap-mv-2',
        title: '2. Fejezet: Építési állványok átvétele és ellenőrzése',
        summary: 'Állványtáblák ellenőrzése, védőkorlátok és bokalécek rögzítése.',
        content: `Minden homlokzati állványt az első használat előtt munkavédelmi szakembernek ellenőriznie kell és zöld jelzőtáblával ki kell helyeznie az átvételt.`,
        estimated_minutes: 15,
      },
    ],
  },
];

// ── DEFAULT SEED QUIZZES ──
export const DEFAULT_QUIZZES: Quiz[] = [
  {
    id: 'quiz-1',
    title: 'Gipszkartonozási és Szárazépítési Teszt',
    slug: 'gipszkartonozasi-es-szarazepitesi-teszt',
    description: 'Teszteld tudásodat az UW/CW profilokról, gipszkarton lapok típusairól és a glettelési felületi minőségekről!',
    category_id: 'cat-1',
    category_name: 'Építési technológiák',
    course_id: 'course-1',
    course_title: 'Gipszkartonozás és Szárazépítési Alapismeretek',
    difficulty: 'beginner',
    passing_score_percent: 75,
    time_limit_minutes: 10,
    status: 'published',
    partner_id: 'p-1',
    partner_name: 'Leier Hungária Kft.',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    questions: [
      {
        id: 'q-1',
        question: 'Milyen profil képezi a gipszkarton válaszfalak vízszintes vezetőkeretét a padlón és a mennyezeten?',
        question_type: 'single',
        options: ['CW profil', 'UW profil', 'UA profil', 'CD profil'],
        points: 10,
      },
      {
        id: 'q-2',
        question: 'Szabad-e a függőleges CW profilokat mereven hozzácsavarozni az UW padlóprofilhoz?',
        question_type: 'boolean',
        options: ['Igen, kötelező mereven csavarozni.', 'Nem, a CW profilnak hőtágulási dilatáció miatt mozognia kell az UW profilban.'],
        points: 10,
      },
      {
        id: 'q-3',
        question: 'Melyik gipszkarton lap alkalmas fürdőszobai, párás helyiségek burkolására?',
        question_type: 'single',
        options: ['Fehér színű normál (RB) lap', 'Zöld színű impregnált (RBI) lap', 'Rózsaszín tűzgátló (RF) lap', 'Kék akusztikai lap'],
        points: 10,
      },
      {
        id: 'q-4',
        question: 'Melyik felületi minőségi szint (Q1-Q4) képviseli a prémium, súrolófényben is tökéletesen sima teljes glettelést?',
        question_type: 'single',
        options: ['Q1', 'Q2', 'Q3', 'Q4'],
        points: 10,
      },
    ],
  },
];

// ── COURSES SERVICE HELPERS ──
export function getCoursesLocal(): LearningCourse[] {
  try {
    if (typeof window === 'undefined') return DEFAULT_COURSES;
    const raw = localStorage.getItem(COURSES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Hiba a tananyagok betöltésekor:', e);
  }
  return DEFAULT_COURSES;
}

export async function saveCoursesLocal(courses: LearningCourse[]): Promise<void> {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(COURSES_STORAGE_KEY, JSON.stringify(courses));
      window.dispatchEvent(new Event('learning-updated'));
    }
  } catch (e) {
    console.warn('Hiba a tananyagok mentésekor:', e);
  }
  await writeAppConfig(CLOUD_COURSES_KEY, courses);
}

async function getCoursesWithCloudSync(scope: LearningReadScope = 'public'): Promise<LearningCourse[]> {
  if (scope === 'admin') {
    try {
      const cloud = await readAppConfig<LearningCourse[]>(CLOUD_COURSES_KEY);
      if (Array.isArray(cloud) && cloud.length > 0) {
        if (typeof window !== 'undefined') {
          localStorage.setItem(COURSES_STORAGE_KEY, JSON.stringify(cloud));
        }
        return cloud;
      }
    } catch {
      // Fallback to localStorage cache
    }
    return getCoursesLocal();
  }

  if (scope === 'partner') {
    try {
      const { data, error } = await supabase.rpc('get_my_learning_items', {
        p_config_key: CLOUD_COURSES_KEY,
      });
      if (!error && Array.isArray(data)) {
        const items = data as LearningCourse[];
        if (typeof window !== 'undefined') {
          localStorage.setItem(COURSES_STORAGE_KEY, JSON.stringify(items));
        }
        return items;
      }
    } catch {
      // Fallback to partner local cache if RPC unavailable in unit tests
    }
    return getCoursesLocal();
  }

  try {
    const { data, error } = await supabase.rpc('get_published_learning_courses');
    if (!error && Array.isArray(data) && data.length > 0) {
      const published = data as LearningCourse[];
      if (typeof window !== 'undefined') {
        localStorage.setItem(PUBLIC_COURSES_STORAGE_KEY, JSON.stringify(published));
      }
      return published;
    }
  } catch {
    // Fallback to isolated public cache / published defaults
  }
  return getLocalListFallback<LearningCourse>(
    PUBLIC_COURSES_STORAGE_KEY,
    DEFAULT_COURSES.filter((c) => c.status === 'published')
  );
}

export async function listCourses(options?: {
  search?: string;
  category?: string;
  difficulty?: string;
  audience?: string;
  status?: string;
  partnerId?: string;
  scope?: LearningReadScope;
}): Promise<LearningCourse[]> {
  let resolvedScope: LearningReadScope = options?.scope || 'public';
  if (!options?.scope) {
    if (options?.status === 'published') {
      resolvedScope = 'public';
    } else if (await isPrivilegedSystemConfigWriter()) {
      resolvedScope = 'admin';
    } else if (options?.partnerId) {
      resolvedScope = 'partner';
    }
  }
  const all = await getCoursesWithCloudSync(resolvedScope);
  return all.filter((c) => {
    if (options?.status && options.status !== 'all' && c.status !== options.status) return false;
    if (options?.partnerId && c.partner_id !== options.partnerId) return false;
    if (options?.category && options.category !== 'all' && c.category_id !== options.category) return false;
    if (options?.difficulty && options.difficulty !== 'all' && c.difficulty !== options.difficulty) return false;
    if (options?.audience && options.audience !== 'all' && c.audience !== options.audience) return false;
    if (options?.search) {
      const q = options.search.toLowerCase().trim();
      const matchTitle = c.title.toLowerCase().includes(q);
      const matchExcerpt = c.excerpt?.toLowerCase().includes(q);
      const matchTag = c.tags?.some((t) => t.toLowerCase().includes(q));
      if (!matchTitle && !matchExcerpt && !matchTag) return false;
    }
    return true;
  });
}

export async function getCourseBySlug(slug: string): Promise<LearningCourse | null> {
  const published = await getCoursesWithCloudSync('public');
  const publicMatch = published.find((c) => c.slug === slug || c.id === slug);
  if (publicMatch) return publicMatch;

  if (await isPrivilegedSystemConfigWriter()) {
    const adminAll = await getCoursesWithCloudSync('admin');
    const adminMatch = adminAll.find((c) => c.slug === slug || c.id === slug);
    if (adminMatch) return adminMatch;
  }

  try {
    const { data: userData } = await supabase.auth.getUser();
    if (userData?.user?.id) {
      const partnerAll = await getCoursesWithCloudSync('partner');
      const partnerMatch = partnerAll.find((c) => c.slug === slug || c.id === slug);
      if (partnerMatch) return partnerMatch;
    }
  } catch {
    // ignore auth check failure
  }

  return null;
}

const MAX_CAS_ATTEMPTS = 3;

function getLocalListFallback<T>(storageKey: string, defaults: T[]): T[] {
  try {
    if (typeof window === 'undefined') return defaults;
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as T[];
    }
  } catch {
    // Ignore malformed cache
  }
  return defaults;
}

/**
 * Safely mutates a cloud JSON list using optimistic compare-and-swap (CAS).
 * Prevents concurrent editors editing different courses/quizzes from overwriting
 * each other's changes, and awaits cloud persistence before returning.
 */
async function mutateCloudListWithCAS<T extends { id: string; updated_at?: string }>(options: {
  cloudKey: string;
  storageKey: string;
  defaults: T[];
  mutate: (currentList: T[]) => { nextList: T[]; result: T | null };
}): Promise<T | null> {
  const canUseCAS =
    typeof readAppConfigWithVersion === 'function' &&
    typeof writeAppConfigIfUnchanged === 'function';

  for (let attempt = 0; attempt < MAX_CAS_ATTEMPTS; attempt++) {
    let currentList: T[] | null = null;
    let versionToken: string | null = null;

    if (canUseCAS) {
      const res = await readAppConfigWithVersion<T[]>(options.cloudKey);
      if (Array.isArray(res.value) && res.value.length > 0) {
        currentList = res.value;
      }
      versionToken = res.updatedAt;
    } else {
      const cloud = await readAppConfig<T[]>(options.cloudKey);
      if (Array.isArray(cloud) && cloud.length > 0) {
        currentList = cloud;
      }
    }

    if (!currentList) {
      currentList = getLocalListFallback(options.storageKey, options.defaults);
    }

    const { nextList, result } = options.mutate(currentList);

    if (canUseCAS) {
      const writeRes = await writeAppConfigIfUnchanged(options.cloudKey, nextList, versionToken);
      if (writeRes.conflict) {
        continue;
      }
    } else {
      await writeAppConfig(options.cloudKey, nextList);
    }

    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(options.storageKey, JSON.stringify(nextList));
        window.dispatchEvent(new Event('learning-updated'));
      }
    } catch (e) {
      console.warn('Hiba a helyi gyorsítótár frissítésekor:', e);
    }

    return result;
  }

  throw new Error('Párhuzamos módosítási ütközés történt. Kérjük, próbáld újra.');
}

function isStaleEdit(existingUpdatedAt?: string, payloadUpdatedAt?: string): boolean {
  if (!existingUpdatedAt || !payloadUpdatedAt) return false;
  const existingMs = Date.parse(existingUpdatedAt);
  const payloadMs = Date.parse(payloadUpdatedAt);
  if (Number.isNaN(existingMs) || Number.isNaN(payloadMs)) {
    return existingUpdatedAt > payloadUpdatedAt;
  }
  return existingMs > payloadMs;
}

async function isPrivilegedSystemConfigWriter(): Promise<boolean> {
  try {
    if (typeof supabase?.auth?.getUser !== 'function') return false;
    const { data: userData } = await supabase.auth.getUser();
    const uid = userData?.user?.id;
    if (!uid) return false;
    const { data: prof } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', uid)
      .maybeSingle();
    if (!prof?.role) return false;
    return prof.role === 'admin' || prof.role === 'editor';
  } catch {
    return false;
  }
}

async function syncLocalListAfterPartnerRpc<T extends { id: string }>(
  storageKey: string,
  getLocal: () => T[],
  cloudKey: string,
  fallbackTransform: (all: T[]) => T[]
): Promise<void> {
  const saveLocal = (list: T[]) => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.setItem(storageKey, JSON.stringify(list));
        window.dispatchEvent(new Event('learning-updated'));
      }
    } catch {
      // ignore storage errors
    }
  };
  try {
    const { data, error } = await supabase.rpc('get_my_learning_items', {
      p_config_key: cloudKey,
    });
    const next = !error && Array.isArray(data) ? (data as T[]) : fallbackTransform(getLocal());
    saveLocal(next);
  } catch {
    saveLocal(fallbackTransform(getLocal()));
  }
}

export async function saveCourse(payload: Partial<LearningCourse>): Promise<LearningCourse> {
  if (!(await isPrivilegedSystemConfigWriter())) {
    const now = new Date().toISOString();
    const existingList = await listCourses({ scope: 'partner' });
    const existing = payload.id ? existingList.find((c) => c.id === payload.id) : undefined;
    if (existing && isStaleEdit(existing.updated_at, payload.updated_at)) {
      throw new Error('A tananyagot időközben más módosította. Kérjük, töltsd újra az oldalt a legfrissebb verzióhoz!');
    }
    const itemToSave: LearningCourse = existing
      ? { ...existing, ...payload, updated_at: now }
      : {
          id: payload.id || `course-${Date.now()}`,
          title: payload.title || 'Új Tananyag',
          slug: payload.slug || `tananyag-${Date.now()}`,
          excerpt: payload.excerpt || '',
          content: payload.content || '',
          category_id: payload.category_id || 'cat-tech',
          category_name: payload.category_name || 'Építési technológiák',
          subcategory_name: payload.subcategory_name || undefined,
          topic: payload.topic || 'Általános',
          difficulty: payload.difficulty || 'beginner',
          audience: payload.audience || 'everyone',
          estimated_time_minutes: payload.estimated_time_minutes || 30,
          featured_image: payload.featured_image || 'https://images.unsplash.com/photo-1581094794329-c8112a89af12?auto=format&fit=crop&w=1200&q=80',
          documents: payload.documents || [],
          video_url: payload.video_url || null,
          keywords: payload.keywords || [],
          tags: payload.tags || ['oktatás'],
          related_quiz_ids: Array.isArray(payload.related_quiz_ids) ? payload.related_quiz_ids : [],
          chapters: payload.chapters || [],
          key_terms: payload.key_terms || [],
          status: payload.status === 'draft' ? 'draft' : 'pending',
          partner_id: payload.partner_id || null,
          partner_name: payload.partner_name || null,
          author: payload.author || 'Partner Szerző',
          created_at: now,
          updated_at: now,
        };
    const { data, error } = await supabase.rpc('upsert_partner_learning_item', {
      p_config_key: CLOUD_COURSES_KEY,
      p_item: itemToSave,
    });
    if (error) throw new Error(error.message);
    const saved = (data as LearningCourse) || itemToSave;
    await syncLocalListAfterPartnerRpc(COURSES_STORAGE_KEY, getCoursesLocal, CLOUD_COURSES_KEY, (all) =>
      existing ? all.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...all]
    );
    return saved;
  }
  const result = await mutateCloudListWithCAS<LearningCourse>({
    cloudKey: CLOUD_COURSES_KEY,
    storageKey: COURSES_STORAGE_KEY,
    defaults: DEFAULT_COURSES,
    mutate: (all) => {
      const now = new Date().toISOString();
      const existing = payload.id ? all.find((c) => c.id === payload.id) : undefined;

      if (existing) {
        if (isStaleEdit(existing.updated_at, payload.updated_at)) {
          throw new Error('A tananyagot időközben más módosította. Kérjük, töltsd újra az oldalt a legfrissebb verzióhoz!');
        }
        const updatedCourse: LearningCourse = {
          ...existing,
          ...payload,
          updated_at: now,
        };
        return {
          nextList: all.map((c) => (c.id === payload.id ? updatedCourse : c)),
          result: updatedCourse,
        };
      }

      const newCourse: LearningCourse = {
        id: payload.id || `course-${Date.now()}`,
        title: payload.title || 'Új Tananyag',
        slug: payload.slug || `tananyag-${Date.now()}`,
        excerpt: payload.excerpt || '',
        content: payload.content || '',
        category_id: payload.category_id || 'cat-1',
        category_name: payload.category_name || 'Építési technológiák',
        subcategory_name: payload.subcategory_name || undefined,
        topic: payload.topic || 'Általános',
        difficulty: payload.difficulty || 'beginner',
        audience: payload.audience || 'everyone',
        estimated_time_minutes: payload.estimated_time_minutes || 30,
        featured_image: payload.featured_image || 'https://images.unsplash.com/photo-1581094794329-c8112a89af12?auto=format&fit=crop&w=1200&q=80',
        documents: payload.documents || [],
        video_url: payload.video_url || null,
        keywords: payload.keywords || [],
        tags: payload.tags || ['oktatás'],
        related_quiz_ids: Array.isArray(payload.related_quiz_ids) ? payload.related_quiz_ids : [],
        chapters: payload.chapters || [],
        key_terms: payload.key_terms || [],
        status: payload.status || 'published',
        partner_id: payload.partner_id || null,
        partner_name: payload.partner_name || null,
        author: payload.author || 'ÉpítőTudás Oktatási Csapat',
        created_at: now,
        updated_at: now,
      };
      return {
        nextList: [newCourse, ...all],
        result: newCourse,
      };
    },
  });

  return result!;
}

export async function setCourseStatus(id: string, status: LearningCourse['status'], rejectionNote?: string | null): Promise<void> {
  if (!(await isPrivilegedSystemConfigWriter())) {
    const existingList = await listCourses({ scope: 'partner' });
    const existing = existingList.find((c) => c.id === id);
    if (!existing) throw new Error('A tananyag nem található.');
    const itemToSave: LearningCourse = {
      ...existing,
      status: status === 'draft' ? 'draft' : 'pending',
      rejection_note: rejectionNote ?? null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.rpc('upsert_partner_learning_item', {
      p_config_key: CLOUD_COURSES_KEY,
      p_item: itemToSave,
    });
    if (error) throw new Error(error.message);
    await syncLocalListAfterPartnerRpc(COURSES_STORAGE_KEY, getCoursesLocal, CLOUD_COURSES_KEY, (all) =>
      all.map((c) => (c.id === id ? itemToSave : c))
    );
    return;
  }

  await mutateCloudListWithCAS<LearningCourse>({
    cloudKey: CLOUD_COURSES_KEY,
    storageKey: COURSES_STORAGE_KEY,
    defaults: DEFAULT_COURSES,
    mutate: (all) => ({
      nextList: all.map((c) =>
        c.id === id ? { ...c, status, rejection_note: rejectionNote ?? null, updated_at: new Date().toISOString() } : c
      ),
      result: null,
    }),
  });
}

export async function deleteCourse(id: string): Promise<void> {
  if (!(await isPrivilegedSystemConfigWriter())) {
    const { error } = await supabase.rpc('delete_partner_learning_item', {
      p_config_key: CLOUD_COURSES_KEY,
      p_item_id: id,
    });
    if (error) throw new Error(error.message);
    await syncLocalListAfterPartnerRpc(COURSES_STORAGE_KEY, getCoursesLocal, CLOUD_COURSES_KEY, (all) =>
      all.filter((c) => c.id !== id)
    );
    return;
  }

  await mutateCloudListWithCAS<LearningCourse>({
    cloudKey: CLOUD_COURSES_KEY,
    storageKey: COURSES_STORAGE_KEY,
    defaults: DEFAULT_COURSES,
    mutate: (all) => ({
      nextList: all.filter((c) => c.id !== id),
      result: null,
    }),
  });
}

// ── QUIZZES SERVICE HELPERS ──
export function getQuizzesLocal(): Quiz[] {
  try {
    if (typeof window === 'undefined') return DEFAULT_QUIZZES;
    const raw = localStorage.getItem(QUIZZES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.warn('Hiba a tesztek betöltésekor:', e);
  }
  return DEFAULT_QUIZZES;
}

export async function saveQuizzesLocal(quizzes: Quiz[]): Promise<void> {
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(QUIZZES_STORAGE_KEY, JSON.stringify(quizzes));
      window.dispatchEvent(new Event('learning-updated'));
    }
  } catch (e) {
    console.warn('Hiba a tesztek mentésekor:', e);
  }
  await writeAppConfig(CLOUD_QUIZZES_KEY, quizzes);
}

async function getQuizzesWithCloudSync(scope: LearningReadScope = 'public'): Promise<Quiz[]> {
  if (scope === 'admin') {
    try {
      const cloud = await readAppConfig<Quiz[]>(CLOUD_QUIZZES_KEY);
      if (Array.isArray(cloud) && cloud.length > 0) {
        if (typeof window !== 'undefined') {
          localStorage.setItem(QUIZZES_STORAGE_KEY, JSON.stringify(cloud));
        }
        return cloud;
      }
    } catch {
      // Fallback to localStorage cache
    }
    return getQuizzesLocal();
  }

  if (scope === 'partner') {
    try {
      const { data, error } = await supabase.rpc('get_my_learning_items', {
        p_config_key: CLOUD_QUIZZES_KEY,
      });
      if (!error && Array.isArray(data)) {
        const items = data as Quiz[];
        if (typeof window !== 'undefined') {
          localStorage.setItem(QUIZZES_STORAGE_KEY, JSON.stringify(items));
        }
        return items;
      }
    } catch {
      // Fallback to partner local cache
    }
    return getQuizzesLocal();
  }

  try {
    const { data, error } = await supabase.rpc('get_published_learning_quizzes');
    if (!error && Array.isArray(data) && data.length > 0) {
      const sanitized = stripQuizAnswerKeyList(data as Quiz[]);
      if (typeof window !== 'undefined') {
        localStorage.setItem(PUBLIC_QUIZZES_STORAGE_KEY, JSON.stringify(sanitized));
      }
      return sanitized;
    }
  } catch {
    // Fallback to isolated & sanitized public cache
  }
  return stripQuizAnswerKeyList(
    getLocalListFallback<Quiz>(
      PUBLIC_QUIZZES_STORAGE_KEY,
      DEFAULT_QUIZZES.filter((q) => q.status === 'published')
    )
  );
}

export async function listQuizzes(options?: {
  search?: string;
  category?: string;
  status?: string;
  partnerId?: string;
  scope?: LearningReadScope;
}): Promise<Quiz[]> {
  let resolvedScope: LearningReadScope = options?.scope || 'public';
  if (!options?.scope) {
    if (options?.status === 'published') {
      resolvedScope = 'public';
    } else if (await isPrivilegedSystemConfigWriter()) {
      resolvedScope = 'admin';
    } else if (options?.partnerId) {
      resolvedScope = 'partner';
    }
  }
  const all = await getQuizzesWithCloudSync(resolvedScope);
  return all.filter((q) => {
    if (options?.status && options.status !== 'all' && q.status !== options.status) return false;
    if (options?.partnerId && q.partner_id !== options.partnerId) return false;
    if (options?.category && options.category !== 'all' && q.category_id !== options.category) return false;
    if (options?.search) {
      const query = options.search.toLowerCase().trim();
      const matchTitle = q.title.toLowerCase().includes(query);
      const matchDesc = q.description.toLowerCase().includes(query);
      if (!matchTitle && !matchDesc) return false;
    }
    return true;
  });
}

export async function getQuizBySlug(slug: string): Promise<Quiz | null> {
  const published = await getQuizzesWithCloudSync('public');
  const publicMatch = published.find((q) => q.slug === slug || q.id === slug);
  if (publicMatch) return stripQuizAnswerKey(publicMatch);

  if (await isPrivilegedSystemConfigWriter()) {
    const adminAll = await getQuizzesWithCloudSync('admin');
    const adminMatch = adminAll.find((q) => q.slug === slug || q.id === slug);
    if (adminMatch) return adminMatch;
  }

  try {
    const { data: userData } = await supabase.auth.getUser();
    if (userData?.user?.id) {
      const partnerAll = await getQuizzesWithCloudSync('partner');
      const partnerMatch = partnerAll.find((q) => q.slug === slug || q.id === slug);
      if (partnerMatch) return partnerMatch;
    }
  } catch {
    // ignore auth check failure
  }

  return null;
}

export async function saveQuiz(payload: Partial<Quiz>): Promise<Quiz> {
  if (!(await isPrivilegedSystemConfigWriter())) {
    const now = new Date().toISOString();
    const existingList = await listQuizzes({ scope: 'partner' });
    const existing = payload.id ? existingList.find((q) => q.id === payload.id) : undefined;
    if (existing && isStaleEdit(existing.updated_at, payload.updated_at)) {
      throw new Error('A tesztet időközben más módosította. Kérjük, töltsd újra az oldalt a legfrissebb verzióhoz!');
    }
    const itemToSave: Quiz = existing
      ? { ...existing, ...payload, updated_at: now }
      : {
          id: payload.id || `quiz-${Date.now()}`,
          title: payload.title || 'Új Teszt',
          slug: payload.slug || `teszt-${Date.now()}`,
          description: payload.description || '',
          category_id: payload.category_id || 'cat-tech',
          category_name: payload.category_name || 'Építési technológiák',
          difficulty: payload.difficulty || 'beginner',
          passing_score_percent: payload.passing_score_percent || 70,
          time_limit_minutes: payload.time_limit_minutes || 15,
          questions: payload.questions || [],
          status: payload.status === 'draft' ? 'draft' : 'pending',
          partner_id: payload.partner_id || null,
          partner_name: payload.partner_name || null,
          created_at: now,
          updated_at: now,
        };
    const { data, error } = await supabase.rpc('upsert_partner_learning_item', {
      p_config_key: CLOUD_QUIZZES_KEY,
      p_item: itemToSave,
    });
    if (error) throw new Error(error.message);
    const saved = (data as Quiz) || itemToSave;
    await syncLocalListAfterPartnerRpc(QUIZZES_STORAGE_KEY, getQuizzesLocal, CLOUD_QUIZZES_KEY, (all) =>
      existing ? all.map((q) => (q.id === saved.id ? saved : q)) : [saved, ...all]
    );
    return saved;
  }

  const result = await mutateCloudListWithCAS<Quiz>({
    cloudKey: CLOUD_QUIZZES_KEY,
    storageKey: QUIZZES_STORAGE_KEY,
    defaults: DEFAULT_QUIZZES,
    mutate: (all) => {
      const now = new Date().toISOString();
      const existing = payload.id ? all.find((q) => q.id === payload.id) : undefined;

      if (existing) {
        if (isStaleEdit(existing.updated_at, payload.updated_at)) {
          throw new Error('A tesztet időközben más módosította. Kérjük, töltsd újra az oldalt a legfrissebb verzióhoz!');
        }
        const updatedQuiz: Quiz = {
          ...existing,
          ...payload,
          updated_at: now,
        };
        return {
          nextList: all.map((q) => (q.id === payload.id ? updatedQuiz : q)),
          result: updatedQuiz,
        };
      }

      const newQuiz: Quiz = {
        id: payload.id || `quiz-${Date.now()}`,
        title: payload.title || 'Új Teszt',
        slug: payload.slug || `teszt-${Date.now()}`,
        description: payload.description || '',
        category_id: payload.category_id || 'cat-1',
        difficulty: payload.difficulty || 'beginner',
        passing_score_percent: payload.passing_score_percent || 75,
        time_limit_minutes: payload.time_limit_minutes || 10,
        questions: payload.questions || [],
        status: payload.status || 'published',
        partner_id: payload.partner_id || null,
        partner_name: payload.partner_name || null,
        created_at: now,
        updated_at: now,
      };
      return {
        nextList: [newQuiz, ...all],
        result: newQuiz,
      };
    },
  });

  return result!;
}

export async function setQuizStatus(id: string, status: Quiz['status'], rejectionNote?: string | null): Promise<void> {
  if (!(await isPrivilegedSystemConfigWriter())) {
    const existingList = await listQuizzes({ scope: 'partner' });
    const existing = existingList.find((q) => q.id === id);
    if (!existing) throw new Error('A teszt nem található.');
    const itemToSave: Quiz = {
      ...existing,
      status: status === 'draft' ? 'draft' : 'pending',
      rejection_note: rejectionNote ?? null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.rpc('upsert_partner_learning_item', {
      p_config_key: CLOUD_QUIZZES_KEY,
      p_item: itemToSave,
    });
    if (error) throw new Error(error.message);
    await syncLocalListAfterPartnerRpc(QUIZZES_STORAGE_KEY, getQuizzesLocal, CLOUD_QUIZZES_KEY, (all) =>
      all.map((q) => (q.id === id ? itemToSave : q))
    );
    return;
  }

  await mutateCloudListWithCAS<Quiz>({
    cloudKey: CLOUD_QUIZZES_KEY,
    storageKey: QUIZZES_STORAGE_KEY,
    defaults: DEFAULT_QUIZZES,
    mutate: (all) => ({
      nextList: all.map((q) =>
        q.id === id ? { ...q, status, rejection_note: rejectionNote ?? null, updated_at: new Date().toISOString() } : q
      ),
      result: null,
    }),
  });
}

export async function deleteQuiz(id: string): Promise<void> {
  if (!(await isPrivilegedSystemConfigWriter())) {
    const { error } = await supabase.rpc('delete_partner_learning_item', {
      p_config_key: CLOUD_QUIZZES_KEY,
      p_item_id: id,
    });
    if (error) throw new Error(error.message);
    await syncLocalListAfterPartnerRpc(QUIZZES_STORAGE_KEY, getQuizzesLocal, CLOUD_QUIZZES_KEY, (all) =>
      all.filter((q) => q.id !== id)
    );
    return;
  }

  await mutateCloudListWithCAS<Quiz>({
    cloudKey: CLOUD_QUIZZES_KEY,
    storageKey: QUIZZES_STORAGE_KEY,
    defaults: DEFAULT_QUIZZES,
    mutate: (all) => ({
      nextList: all.filter((q) => q.id !== id),
      result: null,
    }),
  });
}

// ── QUIZ EVALUATION & ATTEMPTS ──
export interface QuizEvaluationQuestionResult {
  question_id: string;
  is_correct: boolean;
  correct_options: number[];
  explanation?: string;
  points_earned: number;
}

export interface QuizEvaluationResult {
  quiz_id: string;
  score: number;
  max_score: number;
  percentage: number;
  passed: boolean;
  passing_score_percent: number;
  results: QuizEvaluationQuestionResult[];
}

export interface LearningQuizExamSession {
  attempt_id: string;
  quiz_id: string;
  expires_at: string;
  title?: string;
  passing_score_percent?: number;
  time_limit_minutes?: number | null;
  questions: QuizQuestion[];
  answers: Record<string, number[]>;
  resumed?: boolean;
}

export interface LearningQuizExamResult extends QuizEvaluationResult {
  attempt_id: string;
  user_answers: Record<string, number[]>;
  completed_at: string;
  result_visibility?: 'score_only' | 'detailed_review';
}

async function invokeLearningQuiz<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('learning-quiz', { body });
  if (error) {
    throw new Error(error.message || 'A vizsgaszolgáltatás nem érhető el.');
  }
  if (!data || typeof data !== 'object') {
    throw new Error('Érvénytelen válasz érkezett a vizsgaszolgáltatástól.');
  }

  const response = data as Record<string, unknown>;
  if (response.ok === false) {
    throw new Error(
      typeof response.error === 'string'
        ? response.error
        : 'A vizsgaszolgáltatás elutasította a kérést.'
    );
  }

  return data as T;
}

export async function evaluateQuizAttempt(
  quizId: string,
  userAnswers: Record<string, number[]>,
  turnstileToken?: string,
  questionIds?: string[]
): Promise<QuizEvaluationResult> {
  const normalizedQuestionIds = Array.isArray(questionIds)
    ? [...new Set(questionIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))]
    : [];

  return invokeLearningQuiz<QuizEvaluationResult>({
    action: 'practice-evaluate',
    quizId,
    userAnswers,
    ...(turnstileToken ? { turnstileToken } : {}),
    ...(normalizedQuestionIds.length > 0 ? { questionIds: normalizedQuestionIds } : {}),
  });
}

export async function startLearningQuizExam(
  quizId: string
): Promise<LearningQuizExamSession> {
  return invokeLearningQuiz<LearningQuizExamSession>({
    action: 'exam-start',
    quizId,
  });
}

export async function saveLearningQuizExamAnswers(
  attemptId: string,
  answers: Record<string, number[]>
): Promise<{ saved: boolean; saved_at: string; expires_at: string }> {
  const result = await invokeLearningQuiz<{ saved?: boolean; saved_at?: string; expires_at?: string; expired?: boolean }>({
    action: 'exam-save',
    attemptId,
    answers,
  });
  if (result.expired) throw new Error('A vizsgaidő lejárt; a válaszok már nem módosíthatók.');
  return result as { saved: boolean; saved_at: string; expires_at: string };
}

export async function resumeLearningQuizExam(
  attemptId: string
): Promise<LearningQuizExamSession> {
  const result = await invokeLearningQuiz<LearningQuizExamSession & { expired?: boolean }>({
    action: 'exam-resume',
    attemptId,
  });
  if (result.expired) throw new Error('A vizsgaidő lejárt.');
  return result;
}

export async function submitLearningQuizExam(
  attemptId: string,
  answers: Record<string, number[]>
): Promise<LearningQuizExamResult> {
  const result = await invokeLearningQuiz<LearningQuizExamResult & { expired?: boolean }>({
    action: 'exam-submit',
    attemptId,
    answers,
  });
  if (result.expired) throw new Error('A vizsgaidő lejárt, a beadás már nem fogadható el.');
  return result;
}

export async function getLearningQuizExamResult(
  attemptId: string
): Promise<LearningQuizExamResult> {
  return invokeLearningQuiz<LearningQuizExamResult>({
    action: 'exam-result',
    attemptId,
  });
}

function getAttemptsStorageKey(userId?: string): string {
  return `${ATTEMPTS_STORAGE_KEY}_${userId || 'anon_guest'}`;
}

export async function saveQuizAttempt(attempt: QuizAttempt): Promise<void> {
  const storageKey = getAttemptsStorageKey(attempt.user_id);
  let list: QuizAttempt[] = [];
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    list = Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn('Hiba a teszt eredményeinek olvasásakor:', e);
  }

  const isAuthenticated = Boolean(
    attempt.user_id &&
      attempt.user_id !== 'guest' &&
      attempt.user_id !== 'anon_guest' &&
      !attempt.user_id.startsWith('guest_')
  );

  if (isAuthenticated) {
    const { data, error } = await supabase
      .from('user_app_states' as never)
      .select('value')
      .eq('user_id', attempt.user_id)
      .eq('state_key', 'quiz_attempts')
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    if (data !== null && data !== undefined) {
      const rawCloud = (data as { value?: unknown }).value;
      if (!Array.isArray(rawCloud)) {
        throw new Error('Érvénytelen felhős kvízelőzmény formátum.');
      }
    }

    const rawCloud = (data as { value?: unknown } | null)?.value;
    const cloudList: unknown[] = data ? (rawCloud as unknown[]) : [];

    for (const item of cloudList) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new Error('Sérült felhős kvízelőzmény rekord.');
      }
      const rec = item as Partial<QuizAttempt>;
      if (typeof rec.id !== 'string' || rec.id.trim().length === 0) {
        throw new Error('Hiányzó azonosítójú kvízelőzmény rekord.');
      }
    }

    if (typeof attempt.id !== 'string' || attempt.id.trim().length === 0) {
      throw new Error('Hiányzó azonosítójú kvízelőzmény rekord.');
    }

    const seen = new Set<string>([attempt.id]);
    const merged: QuizAttempt[] = [attempt];
    for (const item of cloudList as QuizAttempt[]) {
      if (item.user_id === attempt.user_id && !seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
    }
    for (const item of list as unknown[]) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new Error('Sérült helyi kvízelőzmény rekord.');
      }
      const rec = item as Partial<QuizAttempt>;
      if (typeof rec.id !== 'string' || rec.id.trim().length === 0) {
        throw new Error('Hiányzó azonosítójú helyi kvízelőzmény rekord.');
      }
      if (rec.user_id === attempt.user_id && !seen.has(rec.id)) {
        seen.add(rec.id);
        merged.push(rec as QuizAttempt);
      }
    }

    await writeUserAppState(attempt.user_id, 'quiz_attempts', merged);

    try {
      localStorage.setItem(storageKey, JSON.stringify(merged));
    } catch (e) {
      console.warn('Hiba a teszt eredményének helyi mentésekor:', e);
    }
    return;
  }

  const alreadyExists = list.some((a) => a.id === attempt.id);
  const updated = alreadyExists ? list : [attempt, ...list];

  if (!alreadyExists) {
    try {
      localStorage.setItem(storageKey, JSON.stringify(updated));
    } catch (e) {
      console.warn('Hiba a teszt eredményének helyi mentésekor:', e);
    }
  }
}

export async function fetchQuizAttemptsFromCloud(userId: string): Promise<QuizAttempt[]> {
  if (!userId || userId === 'guest' || userId === 'anon_guest' || userId.startsWith('guest_')) {
    return getQuizAttempts(userId);
  }

  const storageKey = getAttemptsStorageKey(userId);
  let practiceAttempts = getQuizAttempts(userId);
  let examAttempts: QuizAttempt[] = [];

  try {
    const cloud = await readUserAppState<QuizAttempt[]>(
      userId,
      'quiz_attempts',
      `__USER_QUIZ_ATTEMPTS_${userId}__`
    );
    if (Array.isArray(cloud)) {
      practiceAttempts = cloud.filter((attempt) => attempt?.user_id === userId);
    }
  } catch (e) {
    console.warn('Hiba a gyakorló kvízek eredményeinek felhő betöltésekor:', e);
  }

  try {
    const { data, error } = await supabase
      .from('learning_quiz_attempts' as never)
      .select('id,user_id,quiz_id,score,max_score,percentage,passed,answers,submitted_at')
      .eq('user_id', userId)
      .eq('status', 'submitted')
      .order('submitted_at', { ascending: false });

    if (error) throw new Error(error.message);

    if (Array.isArray(data)) {
      examAttempts = (data as unknown as Array<Record<string, unknown>>)
        .filter((row) =>
          row.user_id === userId &&
          typeof row.id === 'string' &&
          typeof row.quiz_id === 'string' &&
          typeof row.submitted_at === 'string'
        )
        .map((row) => ({
          id: row.id as string,
          user_id: userId,
          quiz_id: row.quiz_id as string,
          score: Number(row.score) || 0,
          max_score: Number(row.max_score) || 0,
          percentage: Number(row.percentage) || 0,
          passed: row.passed === true,
          user_answers: row.answers && typeof row.answers === 'object' && !Array.isArray(row.answers)
            ? row.answers as Record<string, number[]>
            : {},
          completed_at: row.submitted_at as string,
        }));
    }
  } catch (e) {
    // Older deployments may not have the additive exam-attempt table yet.
    console.warn('Hiba a szerveroldali vizsgaeredmények betöltésekor:', e);
  }

  const unique = new Map<string, QuizAttempt>();
  for (const attempt of [...practiceAttempts, ...examAttempts]) {
    if (attempt && attempt.user_id === userId && typeof attempt.id === 'string') {
      unique.set(attempt.id, attempt);
    }
  }

  const merged = [...unique.values()].sort(
    (a, b) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime()
  );

  try {
    localStorage.setItem(storageKey, JSON.stringify(merged));
  } catch (e) {
    console.warn('Hiba a teszteredmények helyi gyorsítótárazásakor:', e);
  }

  return merged;
}

export function getQuizAttempts(userId?: string): QuizAttempt[] {
  try {
    const raw = localStorage.getItem(getAttemptsStorageKey(userId));
    const list: QuizAttempt[] = raw ? JSON.parse(raw) : [];
    if (!userId) return list;
    return list.filter((a) => a.user_id === userId);
  } catch {
    return [];
  }
}

export interface LearningQuizQuestionOutcome {
  quiz_id: string;
  question_id: string;
  attempt_ref: string;
  is_correct: boolean;
  points_earned: number;
  max_points: number;
  completed_at: string;
}

export async function fetchQuizQuestionOutcomesFromCloud(
  userId: string,
  quizIds?: string[]
): Promise<LearningQuizQuestionOutcome[]> {
  if (!userId || userId === 'guest' || userId === 'anon_guest' || userId.startsWith('guest_')) {
    return [];
  }

  const normalizedQuizIds = Array.isArray(quizIds)
    ? [...new Set(quizIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean))]
    : [];

  const PAGE_SIZE = 500;
  const MAX_PAGES = 100;
  const deduped = new Map<string, LearningQuizQuestionOutcome>();

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const offset = page * PAGE_SIZE;
    let query = supabase
      .from('learning_quiz_question_outcomes' as never)
      .select('quiz_id,question_id,attempt_ref,is_correct,points_earned,max_points,completed_at')
      .eq('user_id', userId);

    if (normalizedQuizIds.length > 0) {
      query = query.in('quiz_id', normalizedQuizIds);
    }

    const { data, error } = await query
      .order('completed_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + PAGE_SIZE - 1);

    if (error) {
      throw new Error(error.message || 'A kérdésszintű eredmények betöltése sikertelen volt.');
    }

    if (!Array.isArray(data) || data.length === 0) {
      break;
    }

    for (const rawRow of data as unknown[]) {
      if (!rawRow || typeof rawRow !== 'object' || Array.isArray(rawRow)) continue;
      const row = rawRow as Record<string, unknown>;
      if (
        typeof row.quiz_id !== 'string' ||
        !row.quiz_id.trim() ||
        typeof row.question_id !== 'string' ||
        !row.question_id.trim() ||
        typeof row.attempt_ref !== 'string' ||
        !row.attempt_ref.trim() ||
        typeof row.is_correct !== 'boolean' ||
        typeof row.completed_at !== 'string' ||
        !row.completed_at.trim()
      ) {
        continue;
      }

      const pointsEarned =
        typeof row.points_earned === 'number' && Number.isFinite(row.points_earned) && row.points_earned >= 0
          ? row.points_earned
          : 0;
      const maxPoints =
        typeof row.max_points === 'number' && Number.isFinite(row.max_points) && row.max_points >= 0
          ? row.max_points
          : 0;

      const dedupeKey = `${row.attempt_ref.trim()}::${row.question_id.trim()}`;
      if (!deduped.has(dedupeKey)) {
        deduped.set(dedupeKey, {
          quiz_id: row.quiz_id.trim(),
          question_id: row.question_id.trim(),
          attempt_ref: row.attempt_ref.trim(),
          is_correct: row.is_correct,
          points_earned: pointsEarned,
          max_points: maxPoints,
          completed_at: row.completed_at.trim(),
        });
      }
    }

    if (data.length < PAGE_SIZE) {
      break;
    }
  }

  return [...deduped.values()];
}

// ── PERSONAL FLASHCARDS SERVICE HELPERS (🔒 PRIVATE PER USER) ──
const hydratedFlashcardUsers = new Set<string>();

async function readCloudFlashcardsStrict(
  userId: string
): Promise<{ exists: boolean; cards: Flashcard[] }> {
  if (!userId || userId === 'anon_guest' || userId.startsWith('guest_')) {
    return { exists: false, cards: [] };
  }

  const builder = supabase.from('user_app_states' as never) as unknown as {
    select?: (cols: string) => {
      eq: (col: string, val: string) => {
        eq: (col: string, val: string) => {
          maybeSingle: () => Promise<{ data: { value?: unknown } | null; error: { message: string } | null }>;
        };
      };
    };
  } | undefined;

  if (builder && typeof builder.select === 'function') {
    const { data, error } = await builder
      .select('value')
      .eq('user_id', userId)
      .eq('state_key', 'flashcards')
      .maybeSingle();

    if (error) {
      throw new Error(error.message);
    }

    if (data && Array.isArray(data.value)) {
      return { exists: true, cards: data.value as Flashcard[] };
    }

    const legacy = await readUserAppState<Flashcard[]>(
      userId,
      'flashcards',
      `__USER_FLASHCARDS_${userId}__`
    );
    if (Array.isArray(legacy)) {
      return { exists: true, cards: legacy };
    }
    return { exists: false, cards: [] };
  }

  const cloud = await readUserAppState<Flashcard[]>(
    userId,
    'flashcards',
    `__USER_FLASHCARDS_${userId}__`
  );
  if (Array.isArray(cloud)) {
    return { exists: true, cards: cloud };
  }
  return { exists: false, cards: [] };
}

export function getFlashcardsLocal(userId: string = 'anon_guest'): Flashcard[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(`${FLASHCARDS_STORAGE_KEY}_${userId}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn('Hiba a tanulókártyák betöltésekor:', e);
  }

  // Seed initial flashcard for new learner
  const seed: Flashcard[] = [
    {
      id: 'fc-seed-1',
      user_id: userId,
      term: 'UW Profil',
      definition: 'Vízszintes vezetőprofil padlóra és mennyezetre a válaszfal nyomvonalának kijelöléséhez.',
      explanation: 'Akusztikai rezgéscsillapító szalaggal kell rögzíteni berögzítő dübellel.',
      example: 'UW 75/40/0.6 profil padlórögzítése 80 cm dübeltávval.',
      category: 'Szárazépítés',
      tags: ['gipszkarton', 'profilok'],
      master_level: 1,
      created_at: new Date().toISOString(),
    },
    {
      id: 'fc-seed-2',
      user_id: userId,
      term: 'Impregnált Gipszkarton (RBI)',
      definition: 'Zöld színű, pára- és vízálló adalékolású szárazépítési lap.',
      explanation: 'Fürdőszobákban és konyhákban használandó, zuhanyzónál kenhető vízszigeteléssel.',
      example: '12.5 mm vastag zöld kartonlap.',
      category: 'Anyagismeret',
      tags: ['vízálló', 'gipszkarton'],
      master_level: 2,
      created_at: new Date().toISOString(),
    },
  ];
  return seed;
}

export async function saveFlashcardsLocal(userId: string = 'anon_guest', cards: Flashcard[]): Promise<void> {
  const storageKey = `${FLASHCARDS_STORAGE_KEY}_${userId}`;
  let previousRaw: string | null = null;
  const isGuest = !userId || userId === 'guest' || userId === 'anon_guest' || userId.startsWith('guest_');

  if (typeof window !== 'undefined') {
    try {
      previousRaw = localStorage.getItem(storageKey);
      localStorage.setItem(storageKey, JSON.stringify(cards));
      if (isGuest) {
        window.dispatchEvent(new Event('learning-updated'));
      }
    } catch (e) {
      console.warn('Hiba a tanulókártyák helyi mentésekor:', e);
    }
  }

  if (isGuest) {
    return;
  }

  try {
    let cardsToPersist = cards;
    if (!hydratedFlashcardUsers.has(userId)) {
      const { exists, cards: cloudCards } = await readCloudFlashcardsStrict(userId);
      if (exists && cloudCards.length > 0) {
        const cloudIds = new Set(cloudCards.map((c) => c.id));
        const extraCards = cards.filter(
          (c) => !cloudIds.has(c.id) && !c.id.startsWith('fc-seed-')
        );
        cardsToPersist = [...extraCards, ...cloudCards];
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(storageKey, JSON.stringify(cardsToPersist));
          } catch {
            // ignore
          }
        }
      }
    }

    await writeUserAppState(userId, 'flashcards', cardsToPersist);
    hydratedFlashcardUsers.add(userId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('learning-updated'));
    }
  } catch (e) {
    if (typeof window !== 'undefined') {
      try {
        if (previousRaw === null) {
          localStorage.removeItem(storageKey);
        } else {
          localStorage.setItem(storageKey, previousRaw);
        }
        window.dispatchEvent(new Event('learning-updated'));
      } catch {
        // ignore
      }
    }
    throw e;
  }
}

export async function fetchFlashcardsFromCloud(userId: string): Promise<Flashcard[]> {
  if (!userId || userId === 'anon_guest' || userId.startsWith('guest_')) {
    return getFlashcardsLocal(userId);
  }

  const { exists, cards } = await readCloudFlashcardsStrict(userId);
  hydratedFlashcardUsers.add(userId);

  if (exists) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(`${FLASHCARDS_STORAGE_KEY}_${userId}`, JSON.stringify(cards));
      } catch {
        // ignore
      }
    }
    return cards;
  }

  return getFlashcardsLocal(userId);
}

export async function addTermToFlashcards(userId: string = 'anon_guest', termItem: KeyTermItem, categoryName?: string): Promise<Flashcard> {
  const currentCards = getFlashcardsLocal(userId);

  // Check if already exists
  const existing = currentCards.find((c) => c.term.toLowerCase() === termItem.term.toLowerCase());
  if (existing) return existing;

  const newCard: Flashcard = {
    id: `fc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    user_id: userId, // 🔒 Strictly bound to learner
    term: termItem.term,
    definition: termItem.definition,
    explanation: termItem.explanation,
    example: termItem.example,
    category: categoryName || 'Általános',
    tags: ['mentett fogalom'],
    master_level: 0,
    created_at: new Date().toISOString(),
  };

  await saveFlashcardsLocal(userId, [newCard, ...currentCards]);
  return newCard;
}

export async function updateFlashcardMastery(userId: string = 'anon_guest', cardId: string, knewIt: boolean): Promise<void> {
  const cards = getFlashcardsLocal(userId);
  const updated = cards.map((c) => {
    if (c.id === cardId) {
      const nextLevel = knewIt ? Math.min(5, c.master_level + 1) : Math.max(0, c.master_level - 1);
      return {
        ...c,
        master_level: nextLevel,
        last_reviewed_at: new Date().toISOString(),
      };
    }
    return c;
  });
  await saveFlashcardsLocal(userId, updated);
}

export async function deleteFlashcard(userId: string = 'anon_guest', cardId: string): Promise<void> {
  const cards = getFlashcardsLocal(userId);
  await saveFlashcardsLocal(userId, cards.filter((c) => c.id !== cardId));
}

// ── LEARNER COURSE PROGRESS HELPERS ──
export function getCourseProgress(userId: string = 'anon_guest', courseId: string): CourseProgress {
  try {
    const raw = localStorage.getItem(`${PROGRESS_STORAGE_KEY}_${userId}_${courseId}`);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }

  return {
    id: `prog-${courseId}`,
    user_id: userId,
    course_id: courseId,
    completed_chapter_ids: [],
    progress_percent: 0,
    status: 'not_started',
    last_accessed_at: new Date().toISOString(),
  };
}

export async function saveCourseProgressSupabase(progress: CourseProgress): Promise<void> {
  if (!progress.user_id || progress.user_id === 'anon_guest' || progress.user_id.startsWith('guest_')) return;
  const { error } = await supabase.from('user_course_progress').upsert(
    {
      user_id: progress.user_id,
      course_id: progress.course_id,
      completed_chapter_ids: progress.completed_chapter_ids,
      progress_percent: progress.progress_percent,
      status: progress.status,
      last_accessed_at: progress.last_accessed_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id,course_id' }
  );
  if (error) {
    throw new Error(error.message);
  }
}

export async function fetchUserCourseProgressSupabase(
  userId: string,
  courseId?: string
): Promise<CourseProgress[]> {
  if (!userId || userId === 'anon_guest' || userId.startsWith('guest_')) return [];
  let query = supabase.from('user_course_progress').select('*').eq('user_id', userId);
  if (courseId) {
    query = query.eq('course_id', courseId);
  }
  const { data, error } = await query;
  if (error) {
    throw new Error(error.message);
  }
  if (!data) return [];
  return data.map((d: Record<string, unknown>) => ({
    id: String(d.id),
    user_id: String(d.user_id),
    course_id: String(d.course_id),
    completed_chapter_ids: (d.completed_chapter_ids as string[]) || [],
    progress_percent: Number(d.progress_percent || 0),
    status: (d.status as CourseProgress['status']) || 'not_started',
    last_accessed_at: String(d.last_accessed_at || d.updated_at || new Date().toISOString()),
  }));
}

export async function toggleChapterCompletion(
  userId: string = 'anon_guest',
  courseId: string,
  chapterId: string,
  totalChaptersCount: number
): Promise<CourseProgress> {
  const isAuthenticated = Boolean(userId && userId !== 'guest' && userId !== 'anon_guest' && !userId.startsWith('guest_'));
  let current = getCourseProgress(userId, courseId);

  if (isAuthenticated) {
    const cloudList = await fetchUserCourseProgressSupabase(userId, courseId);
    if (cloudList.length > 0) {
      current = cloudList[0];
    }
  }

  const isCompleted = current.completed_chapter_ids.includes(chapterId);

  const updatedChapterIds = isCompleted
    ? current.completed_chapter_ids.filter((id) => id !== chapterId)
    : [...current.completed_chapter_ids, chapterId];

  const total = Math.max(1, totalChaptersCount);
  const percent = Math.min(100, Math.round((updatedChapterIds.length / total) * 100));
  const status = percent === 100 ? 'completed' : percent > 0 ? 'in_progress' : 'not_started';

  const updatedProgress: CourseProgress = {
    ...current,
    completed_chapter_ids: updatedChapterIds,
    progress_percent: percent,
    status,
    last_accessed_at: new Date().toISOString(),
  };

  if (isAuthenticated) {
    await saveCourseProgressSupabase(updatedProgress);
  }

  try {
    localStorage.setItem(`${PROGRESS_STORAGE_KEY}_${userId}_${courseId}`, JSON.stringify(updatedProgress));
    window.dispatchEvent(new Event('learning-updated'));
  } catch (e) {
    console.warn('Hiba a haladás mentésekor:', e);
  }

  return updatedProgress;
}
