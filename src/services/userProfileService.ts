import { getUserTrustProfile, type UserTrustProfile } from './trustService';
import { readUserAppState, writeUserAppState } from './appConfigService';

export interface UserDetailedProfile {
  id: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  role: 'admin' | 'editor' | 'partner' | 'school' | 'teacher' | 'contact' | 'student' | 'user';
  userType?: 'tanulo' | 'szakember' | string;
  specialization?: string;
  experienceYears?: number;
  companyName?: string;
  institutionName?: string;
  bio?: string;
  createdAt: string;
  trustProfile: UserTrustProfile;
}

const IN_MEMORY_DETAILED_PROFILES: Map<string, UserDetailedProfile> = new Map();

export async function getUserDetailedProfile(
  userId: string,
  email?: string,
  fullName?: string,
  role: 'admin' | 'editor' | 'partner' | 'school' | 'teacher' | 'contact' | 'student' | 'user' = 'user',
  userType?: 'tanulo' | 'szakember' | 'partner' | 'oktato' | string
): Promise<UserDetailedProfile> {
  if (!IN_MEMORY_DETAILED_PROFILES.has(userId)) {
    try {
      const cloudProfile = await readUserAppState<Partial<UserDetailedProfile>>(
        userId,
        'detailed_profile',
        `__USER_DETAILED_PROFILE_${userId}__`
      );
      if (cloudProfile && cloudProfile.id === userId) {
        const trustProfile = await getUserTrustProfile(userId);
        const merged: UserDetailedProfile = {
          id: userId,
          email: email || cloudProfile.email || 'felhasznalo@epitotudas.hu',
          fullName: fullName || cloudProfile.fullName || 'Szakmai Felhasználó',
          role,
          userType: userType || cloudProfile.userType,
          specialization: cloudProfile.specialization,
          experienceYears: cloudProfile.experienceYears,
          companyName: cloudProfile.companyName,
          institutionName: cloudProfile.institutionName,
          bio: cloudProfile.bio,
          createdAt: cloudProfile.createdAt || new Date().toISOString(),
          trustProfile,
        };
        IN_MEMORY_DETAILED_PROFILES.set(userId, merged);
        return merged;
      }
    } catch {
      // fallback to default construction
    }
  }

  if (IN_MEMORY_DETAILED_PROFILES.has(userId)) {
    const cached = IN_MEMORY_DETAILED_PROFILES.get(userId)!;
    if (fullName && fullName.trim() !== '' && fullName !== cached.fullName) {
      cached.fullName = fullName;
    }
    const effectiveType = userType || cached.userType;
    if (effectiveType) {
      cached.userType = effectiveType;
      if (role === 'user') {
        if (effectiveType === 'tanulo') {
          cached.specialization = 'Tanuló';
          cached.bio = 'Tanulni és fejlődni vágyó felhasználó.';
        } else if (effectiveType === 'partner' || effectiveType === 'oktato' || effectiveType === 'iskola') {
          if (cached.specialization === 'Tanuló') {
            cached.specialization = '';
          }
        } else if (effectiveType === 'szakember' && cached.specialization === 'Tanuló') {
          cached.specialization = 'Építőipari Szakember';
          cached.bio = 'Elhivatott építőipari szakember és a hazai tudásmegosztás aktív támogatója.';
        }
      }
    }
    return cached;
  }

  const trustProfile = await getUserTrustProfile(userId);

  const isTanuloUser = userType === 'tanulo';
  const isPartnerUser = userType === 'partner' || userType === 'oktato' || userType === 'iskola';

  const defaultSpecialization = role === 'admin'
    ? 'Platform Kezelő'
    : role === 'editor'
      ? 'Magasépítés & Szerkezetépítés'
      : isPartnerUser
        ? ''
        : isTanuloUser
          ? 'Tanuló'
          : 'Építőipari Szakember';

  const defaultBio = role === 'admin' || role === 'editor'
    ? 'Elhivatott építőipari szakember és a hazai tudásmegosztás aktív támogatója.'
    : isPartnerUser
      ? 'Hivatalos partneri kapcsolattartó és szakmai képviselő.'
      : isTanuloUser
        ? 'Tanulni és fejlődni vágyó felhasználó.'
        : 'Elhivatott építőipari szakember és a hazai tudásmegosztás aktív támogatója.';

  const profile: UserDetailedProfile = {
    id: userId,
    email: email || 'felhasznalo@epitotudas.hu',
    fullName: fullName || 'Szakmai Felhasználó',
    role,
    userType: userType || (isPartnerUser ? 'partner' : 'tanulo'),
    specialization: defaultSpecialization,
    experienceYears: role === 'admin' ? 10 : 5,
    companyName: 'ÉpítőTudás Partner Kft.',
    institutionName: 'BME Építőmérnöki Kar',
    bio: defaultBio,
    createdAt: new Date().toISOString(),
    trustProfile,
  };

  IN_MEMORY_DETAILED_PROFILES.set(userId, profile);
  return profile;
}

export async function updateUserDetailedProfile(
  userId: string,
  payload: Partial<UserDetailedProfile>
): Promise<UserDetailedProfile> {
  const current = await getUserDetailedProfile(userId, undefined, undefined, undefined, payload.userType);
  const effectiveUserType = payload.userType || current.userType;
  const isPartnerUser = effectiveUserType === 'partner' || effectiveUserType === 'oktato' || effectiveUserType === 'iskola';
  
  let finalSpecialization = payload.specialization !== undefined ? payload.specialization : current.specialization;
  if (effectiveUserType === 'tanulo' && (!finalSpecialization || finalSpecialization === 'Építőipari Szakember')) {
    finalSpecialization = 'Tanuló';
  } else if (isPartnerUser && finalSpecialization === 'Tanuló') {
    finalSpecialization = '';
  }

  let finalBio = payload.bio !== undefined ? payload.bio : current.bio;
  if (effectiveUserType === 'tanulo' && (!finalBio || finalBio === 'Elhivatott építőipari szakember és a hazai tudásmegosztás aktív támogatója.')) {
    finalBio = 'Tanulni és fejlődni vágyó felhasználó.';
  }

  const updated: UserDetailedProfile = {
    ...current,
    ...payload,
    userType: effectiveUserType,
    specialization: finalSpecialization,
    bio: finalBio,
  };

  await writeUserAppState(userId, 'detailed_profile', updated);
  IN_MEMORY_DETAILED_PROFILES.set(userId, updated);
  return updated;
}


export interface UserContentPreferences {
  specialization: string;
  experienceLevel: string;
  interests: string[];
}

type ContentPreferenceUser = {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
} | null | undefined;

const CONTENT_INTEREST_KEYWORDS: Record<string, string[]> = {
  anyagismeret: ['anyag', 'beton', 'faipar', 'acel', 'tegla', 'habarcs', 'gipszkarton', 'szigetel'],
  szerszamismeret: ['szerszam', 'gep', 'furo', 'kalapacs', 'meroeszkoz', 'keziszerszam'],
  technologia: ['technologia', 'kivitelez', 'eljaras', 'retegrend', 'szereles', 'beepites'],
  szerkezetek: ['szerkezet', 'zsaluz', 'falaz', 'fodem', 'teto', 'alapoz', 'vasbeton'],
  szakmaalapok: ['alap', 'szakmai', 'munkafolyamat', 'alapismeret'],
  szamitasok: ['szamitas', 'kalkul', 'mennyiseg', 'norma', 'koltseg', 'meret'],
  munkavedelem: ['munkavede', 'biztonsag', 'vedoeszkoz', 'allvany', 'lees'],
  feluletkezeles: ['fest', 'mazol', 'lakkoz', 'felulet', 'glett', 'csiszol'],
  hibakereses: ['hiba', 'diagnoszt', 'ellenor', 'problema', 'vizsgalat'],
  hibajavitas: ['javit', 'helyreallit', 'repedes', 'serules'],
  ujtechnologiak: ['uj technologia', 'innovacio', 'modern technologia'],
  szabvanyokeselirasok: ['szabvany', 'eloiras', 'msz', 'eurocode', 'jogszabaly'],
};

function normalizeContentPreferenceText(value: unknown): string {
  return (typeof value === 'string' ? value : '')
    .normalize('NFD')
    .replace(/[\\u0300-\\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export async function getUserContentPreferences(
  user: ContentPreferenceUser
): Promise<UserContentPreferences> {
  if (!user?.id) {
    return { specialization: '', experienceLevel: '', interests: [] };
  }

  const metadata = user.user_metadata || {};
  let storedPreferences =
    metadata.preferences && typeof metadata.preferences === 'object'
      ? (metadata.preferences as Record<string, unknown>)
      : {};

  if (typeof window !== 'undefined') {
    try {
      const localRaw = window.localStorage.getItem(`epitotudas_user_pref_${user.id}`);
      if (localRaw) {
        const localPreferences = JSON.parse(localRaw) as Record<string, unknown>;
        storedPreferences = { ...localPreferences, ...storedPreferences };
      }
    } catch {
      // Cloud preferences remain the primary source if the local fallback is unavailable.
    }
  }

  let specialization = '';
  try {
    const detailedProfile = await getUserDetailedProfile(
      user.id,
      user.email,
      typeof metadata.full_name === 'string' ? metadata.full_name : undefined,
      'user',
      typeof metadata.user_type === 'string' ? metadata.user_type : undefined
    );
    specialization = detailedProfile.specialization || '';
  } catch {
    // Interest preferences can still personalize content if the detailed profile is unavailable.
  }

  if (['építőipari szakember', 'platform kezelő', 'tanuló'].includes(specialization.trim().toLowerCase())) {
    specialization = '';
  }

  return {
    specialization,
    experienceLevel: typeof storedPreferences.experienceLevel === 'string'
      ? storedPreferences.experienceLevel
      : '',
    interests: Array.isArray(storedPreferences.selectedInterests)
      ? storedPreferences.selectedInterests.filter((item): item is string => typeof item === 'string')
      : [],
  };
}

export function getContentRelevanceScore(
  item: Record<string, unknown>,
  preferences: UserContentPreferences
): number {
  if (!preferences.specialization && preferences.interests.length === 0) return 0;

  const fields = [
    'title', 'name', 'excerpt', 'summary', 'description', 'content',
    'category_id', 'category_name', 'subcategory_name', 'topic',
    'standard_code', 'type', 'hub_type',
  ];
  const textParts = fields.map((key) => normalizeContentPreferenceText(item[key]));
  for (const key of ['tags', 'keywords', 'professions', 'uses']) {
    const value = item[key];
    if (Array.isArray(value)) {
      textParts.push(...value.map(normalizeContentPreferenceText));
    }
  }
  const searchableText = textParts.filter(Boolean).join(' ');

  let score = 0;
  const trade = normalizeContentPreferenceText(preferences.specialization);
  if (trade) {
    const tradeParts = trade.split(/[\\/,&]+/).map((part) => part.trim()).filter((part) => part.length > 2);
    if (tradeParts.some((part) => searchableText.includes(part))) score += 10;
  }

  for (const interest of preferences.interests) {
    const normalizedInterest = normalizeContentPreferenceText(interest).replace(/[^a-z0-9]/g, '');
    const directMatch = normalizedInterest && searchableText.includes(normalizedInterest);
    const mappedKeywords = CONTENT_INTEREST_KEYWORDS[normalizedInterest] || [];
    if (directMatch || mappedKeywords.some((keyword) => searchableText.includes(keyword))) {
      score += 3;
    }
  }

  return score;
}

export function rankContentByPreferences<T extends object>(
  items: T[],
  preferences: UserContentPreferences
): T[] {
  if (!preferences.specialization && preferences.interests.length === 0) return items;

  return items
    .map((item, index) => ({ item, index, score: getContentRelevanceScore(item as Record<string, unknown>, preferences) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ item }) => item);
}
