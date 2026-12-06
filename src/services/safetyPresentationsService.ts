import { supabase } from '../lib/supabase';
import type { SafetyCardLegalSource } from '../data/safetyCardsData';
import { checkIsActiveSafetyExpert } from './safetyStudioService';

export type SafetyPresentationStatus = 'draft' | 'active' | 'archived';

export type SafetySlideLayoutType =
  | 'title'
  | 'text_image'
  | 'hazard_prevention'
  | 'workflow_steps'
  | 'ppe_requirements'
  | 'legal_reference'
  | 'quiz_check'
  | 'summary';

export type SafetyPresentationVersionChangeType =
  | 'create'
  | 'create_from_package'
  | 'update'
  | 'status_change'
  | 'archive'
  | 'slide_create'
  | 'slide_update'
  | 'slide_delete'
  | 'slide_reorder';

export interface SafetySlideTextBlock {
  type: 'text';
  label?: string;
  text: string;
}

export interface SafetySlideWarningBlock {
  type: 'warning';
  label?: string;
  text: string;
}

export type SafetySlideImageSize = 'medium' | 'large' | 'full';
export type SafetySlideImageAlign = 'left' | 'center' | 'right';

export interface SafetySlideImageBlock {
  type: 'image';
  storage_path?: string;
  asset_id?: string;
  caption?: string;
  alt?: string;
  size?: SafetySlideImageSize;
  align?: SafetySlideImageAlign;
}

export interface SafetySlideRuleRefBlock {
  type: 'rule_ref';
  rule_id: string;
  rule_title?: string;
  rule_version?: number;
}

export interface SafetySlideLegalRefBlock {
  type: 'legal_ref';
  sources: SafetyCardLegalSource[];
}

export interface SafetySlideChecklistBlock {
  type: 'checklist';
  label?: string;
  items: string[];
}

export interface SafetySlideQuizBlock {
  type: 'quiz';
  question: string;
  options?: string[];
  answer_index?: number;
  explanation?: string;
}

export type SafetySlideBlock =
  | SafetySlideTextBlock
  | SafetySlideWarningBlock
  | SafetySlideImageBlock
  | SafetySlideRuleRefBlock
  | SafetySlideLegalRefBlock
  | SafetySlideChecklistBlock
  | SafetySlideQuizBlock;

export interface SafetyPresentationChecklistItem {
  id?: string;
  label: string;
  required?: boolean;
}

export interface SafetyPresentation {
  id: string;
  owner_user_id: string;
  source_package_id: string | null;
  source_package_version: number | null;
  title: string;
  description: string;
  target_role_label: string | null;
  checklist: SafetyPresentationChecklistItem[];
  status: SafetyPresentationStatus;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface SafetyPresentationCreateInput {
  title: string;
  description?: string;
  target_role_label?: string | null;
  checklist?: SafetyPresentationChecklistItem[];
  status?: SafetyPresentationStatus;
  source_package_id?: string | null;
}

export interface SafetyPresentationUpdateInput {
  title?: string;
  description?: string;
  target_role_label?: string | null;
  checklist?: SafetyPresentationChecklistItem[];
  status?: SafetyPresentationStatus;
}

export interface SafetyPresentationSlide {
  id: string;
  presentation_id: string;
  position: number;
  layout_type: SafetySlideLayoutType;
  title: string;
  blocks: SafetySlideBlock[];
  speaker_notes: string;
  created_at: string;
  updated_at: string;
}

export interface SafetyPresentationSlideCreateInput {
  presentation_id: string;
  position?: number;
  layout_type: SafetySlideLayoutType;
  title: string;
  blocks?: SafetySlideBlock[];
  speaker_notes?: string;
}

export interface SafetyPresentationSlideUpdateInput {
  layout_type?: SafetySlideLayoutType;
  title?: string;
  blocks?: SafetySlideBlock[];
  speaker_notes?: string;
}

export interface SafetyPresentationVersionSnapshot {
  presentation: SafetyPresentation;
  slides: SafetyPresentationSlide[];
}

export interface SafetyPresentationVersion {
  id: string;
  presentation_id: string | null;
  owner_user_id: string;
  version: number;
  snapshot: SafetyPresentationVersionSnapshot;
  change_type: SafetyPresentationVersionChangeType;
  created_by: string | null;
  created_at: string;
}

export class SafetyPresentationPermissionError extends Error {
  constructor(
    message = 'Nincs aktív munkavédelmi szakértői jogosultság a prezentációs művelethez.'
  ) {
    super(message);
    this.name = 'SafetyPresentationPermissionError';
  }
}

export class SafetyPresentationNotFoundError extends Error {
  constructor(message = 'A kért saját prezentáció vagy dia nem található.') {
    super(message);
    this.name = 'SafetyPresentationNotFoundError';
  }
}

export class SafetyPresentationConflictError extends Error {
  constructor(
    message = 'A prezentációt időközben módosították vagy törölték. Kérjük, töltsd be újra a friss verziót.'
  ) {
    super(message);
    this.name = 'SafetyPresentationConflictError';
  }
}

export class SafetyPresentationUniqueConstraintError extends Error {
  constructor(message = 'Ez a dia- vagy verziópozíció már létezik.') {
    super(message);
    this.name = 'SafetyPresentationUniqueConstraintError';
  }
}

export class SafetyPresentationConstraintError extends Error {
  constructor(message = 'Érvénytelen adatkapcsolat vagy mezőkorlátozás.') {
    super(message);
    this.name = 'SafetyPresentationConstraintError';
  }
}

const ALLOWED_LAYOUT_TYPES = new Set<SafetySlideLayoutType>([
  'title',
  'text_image',
  'hazard_prevention',
  'workflow_steps',
  'ppe_requirements',
  'legal_reference',
  'quiz_check',
  'summary',
]);

const ALLOWED_BLOCK_TYPES = new Set<SafetySlideBlock['type']>([
  'text',
  'warning',
  'image',
  'rule_ref',
  'legal_ref',
  'checklist',
  'quiz',
]);

const ALLOWED_IMAGE_SIZES = new Set<SafetySlideImageSize>(['medium', 'large', 'full']);
const ALLOWED_IMAGE_ALIGNS = new Set<SafetySlideImageAlign>(['left', 'center', 'right']);

const FORBIDDEN_URL_KEYS = ['image_url', 'public_url', 'signed_url', 'cdn_url', 'url', 'src'];

function toReadablePresentationError(err: unknown, fallbackMessage: string): Error {
  if (
    err instanceof SafetyPresentationPermissionError ||
    err instanceof SafetyPresentationNotFoundError ||
    err instanceof SafetyPresentationConflictError ||
    err instanceof SafetyPresentationUniqueConstraintError ||
    err instanceof SafetyPresentationConstraintError
  ) {
    return err;
  }

  const rawMsg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
      ? String((err as { message?: unknown }).message ?? '')
      : '';
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  if (code === '40001' || /időközben módosították|elvárt prezentációverzió/i.test(rawMsg)) {
    return new SafetyPresentationConflictError(rawMsg || undefined);
  }

  if (code === '23505' || /duplicate key|unique constraint/i.test(rawMsg)) {
    return new SafetyPresentationUniqueConstraintError(rawMsg || undefined);
  }

  if (code === '23503' || code === '23514' || code === '22023') {
    return new SafetyPresentationConstraintError(rawMsg || undefined);
  }

  if (code === 'PGRST116') {
    return new SafetyPresentationNotFoundError();
  }

  if (
    code === '42501' ||
    /row-level security|permission denied|insufficient_privilege|aktív munkavédelmi szakértő/i.test(
      rawMsg
    )
  ) {
    return new SafetyPresentationPermissionError(rawMsg || undefined);
  }

  if (err instanceof Error) return err;
  return new Error(rawMsg || fallbackMessage);
}

async function requireAuthenticatedExpertUserId(): Promise<string> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    throw new SafetyPresentationPermissionError('Hitelesített felhasználói munkamenet szükséges.');
  }

  let isExpert = false;
  try {
    isExpert = await checkIsActiveSafetyExpert();
  } catch (err) {
    throw toReadablePresentationError(err, 'Nem sikerült ellenőrizni a szakértői jogosultságot.');
  }

  if (!isExpert) {
    throw new SafetyPresentationPermissionError(
      'Csak aktív munkavédelmi szakértő végezheti el ezt a prezentációs műveletet.'
    );
  }

  return userId;
}

function validateSlideLayout(layout: SafetySlideLayoutType): void {
  if (!ALLOWED_LAYOUT_TYPES.has(layout)) {
    throw new SafetyPresentationConstraintError(`Érvénytelen diaelrendezés: ${layout}`);
  }
}

function validateSlideBlocks(blocks: SafetySlideBlock[] | undefined): SafetySlideBlock[] {
  if (blocks === undefined) return [];
  if (!Array.isArray(blocks)) {
    throw new SafetyPresentationConstraintError('A dia blocks mezője csak tömb lehet.');
  }

  for (const block of blocks) {
    if (!block || typeof block !== 'object') {
      throw new SafetyPresentationConstraintError('Minden diaelemnek objektumnak kell lennie.');
    }
    if (!ALLOWED_BLOCK_TYPES.has(block.type)) {
      throw new SafetyPresentationConstraintError(`Érvénytelen diaelem típus: ${String(block.type)}`);
    }

    const record = block as unknown as Record<string, unknown>;
    for (const key of FORBIDDEN_URL_KEYS) {
      if (key in record && record[key] !== undefined) {
        throw new SafetyPresentationConstraintError(
          'Képhivatkozásként nem tárolható publikus CDN vagy külső URL; használj privát storage_path vagy asset_id azonosítót.'
        );
      }
    }

    if (block.type === 'image') {
      const storagePath = typeof block.storage_path === 'string' ? block.storage_path.trim() : '';
      const assetId = typeof block.asset_id === 'string' ? block.asset_id.trim() : '';
      if (!storagePath && !assetId) {
        throw new SafetyPresentationConstraintError(
          'Kép típusú diaelemhez kötelező privát storage_path vagy asset_id megadása.'
        );
      }
      if (
        storagePath &&
        (/^(https?:)?\/\//i.test(storagePath) ||
          /^data:/i.test(storagePath) ||
          /media\.epitotudas\.hu/i.test(storagePath) ||
          storagePath.includes('..') ||
          storagePath.includes('?'))
      ) {
        throw new SafetyPresentationConstraintError(
          'Érvénytelen privát storage_path képhivatkozás.'
        );
      }
      if (block.size !== undefined && !ALLOWED_IMAGE_SIZES.has(block.size)) {
        throw new SafetyPresentationConstraintError(
          `Érvénytelen képméret beállítás: ${String(block.size)}`
        );
      }
      if (block.align !== undefined && !ALLOWED_IMAGE_ALIGNS.has(block.align)) {
        throw new SafetyPresentationConstraintError(
          `Érvénytelen képigazítás beállítás: ${String(block.align)}`
        );
      }
    }
  }

  return blocks;
}

// =============================================================================
// 1. PREZENTÁCIÓKEZELÉS
// =============================================================================

export async function listOwnSafetyPresentations(): Promise<SafetyPresentation[]> {
  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_presentations')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült betölteni a saját prezentációkat.');
  }
  return (data ?? []) as unknown as SafetyPresentation[];
}

export async function getSafetyPresentation(presentationId: string): Promise<SafetyPresentation> {
  const cleanId = presentationId.trim();
  if (!cleanId) {
    throw new SafetyPresentationConstraintError('Érvénytelen prezentáció-azonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_presentations')
    .select('*')
    .eq('id', cleanId)
    .maybeSingle();

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült betölteni a prezentációt.');
  }
  if (!data) {
    throw new SafetyPresentationNotFoundError();
  }
  return data as unknown as SafetyPresentation;
}

export async function createSafetyPresentation(
  input: SafetyPresentationCreateInput
): Promise<SafetyPresentation> {
  const cleanTitle = input.title?.trim();
  if (!cleanTitle) {
    throw new SafetyPresentationConstraintError('A prezentáció címe kötelező.');
  }

  const userId = await requireAuthenticatedExpertUserId();

  const payload = {
    owner_user_id: userId,
    source_package_id: input.source_package_id !== undefined ? input.source_package_id : null,
    title: cleanTitle,
    description: input.description ?? '',
    target_role_label: input.target_role_label !== undefined ? input.target_role_label : null,
    checklist: Array.isArray(input.checklist) ? input.checklist : [],
    status: input.status ?? 'draft',
  };

  const { data, error } = await supabase
    .from('safety_presentations')
    .insert([payload as never])
    .select('*')
    .single();

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült létrehozni a prezentációt.');
  }
  return data as unknown as SafetyPresentation;
}

export async function createSafetyPresentationFromPackage(
  packageId: string
): Promise<SafetyPresentation> {
  const cleanPackageId = packageId.trim();
  if (!cleanPackageId) {
    throw new SafetyPresentationConstraintError('Az oktatási csomag azonosítója kötelező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase.rpc('create_presentation_from_package', {
    p_package_id: cleanPackageId,
  });

  if (error) {
    throw toReadablePresentationError(
      error,
      'Nem sikerült létrehozni a prezentációt az oktatási csomagból.'
    );
  }
  return data as unknown as SafetyPresentation;
}

export async function updateSafetyPresentation(
  presentationId: string,
  input: SafetyPresentationUpdateInput,
  expectedVersion: number
): Promise<SafetyPresentation> {
  const cleanId = presentationId.trim();
  if (!cleanId) {
    throw new SafetyPresentationConstraintError('Érvénytelen prezentáció-azonosító.');
  }
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new SafetyPresentationConstraintError('Érvénytelen elvárt prezentációverzió.');
  }

  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new SafetyPresentationConstraintError('A prezentáció címe nem lehet üres.');
    }
    patch.title = cleanTitle;
  }
  if (input.description !== undefined) patch.description = input.description;
  if (input.target_role_label !== undefined) patch.target_role_label = input.target_role_label;
  if (input.checklist !== undefined) patch.checklist = input.checklist;
  if (input.status !== undefined) patch.status = input.status;

  if (Object.keys(patch).length === 0) {
    throw new SafetyPresentationConstraintError('Nincs módosítandó mező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_presentations')
    .update(patch as never)
    .eq('id', cleanId)
    .eq('version', expectedVersion)
    .select('*')
    .maybeSingle();

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült frissíteni a prezentációt.');
  }
  if (!data) {
    throw new SafetyPresentationConflictError();
  }
  return data as unknown as SafetyPresentation;
}

export async function deleteSafetyPresentation(presentationId: string): Promise<void> {
  const cleanId = presentationId.trim();
  if (!cleanId) {
    throw new SafetyPresentationConstraintError('Érvénytelen prezentáció-azonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_presentations')
    .delete()
    .eq('id', cleanId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült törölni a prezentációt.');
  }
  if (!data) {
    throw new SafetyPresentationNotFoundError('A törlendő saját prezentáció nem található.');
  }
}

// =============================================================================
// 2. DIAKEZELÉS ÉS DIASORREND
// =============================================================================

export async function listSafetyPresentationSlides(
  presentationId: string
): Promise<SafetyPresentationSlide[]> {
  const cleanPresId = presentationId.trim();
  if (!cleanPresId) {
    throw new SafetyPresentationConstraintError('Érvénytelen prezentáció-azonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_presentation_slides')
    .select('*')
    .eq('presentation_id', cleanPresId)
    .order('position', { ascending: true });

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült betölteni a prezentáció diáit.');
  }
  return (data ?? []) as unknown as SafetyPresentationSlide[];
}

export async function createSafetyPresentationSlide(
  input: SafetyPresentationSlideCreateInput
): Promise<SafetyPresentationSlide> {
  const cleanPresId = input.presentation_id?.trim();
  const cleanTitle = input.title?.trim();
  if (!cleanPresId) {
    throw new SafetyPresentationConstraintError('A prezentáció azonosítója kötelező.');
  }
  if (!cleanTitle) {
    throw new SafetyPresentationConstraintError('A dia címe kötelező.');
  }

  validateSlideLayout(input.layout_type);
  const safeBlocks = validateSlideBlocks(input.blocks);

  await requireAuthenticatedExpertUserId();

  let resolvedPosition = input.position;
  if (resolvedPosition === undefined) {
    const { data: maxRows, error: maxError } = await supabase
      .from('safety_presentation_slides')
      .select('position')
      .eq('presentation_id', cleanPresId)
      .order('position', { ascending: false })
      .limit(1);

    if (maxError) {
      throw toReadablePresentationError(maxError, 'Nem sikerült meghatározni a következő diapozíciót.');
    }
    const maxPos =
      Array.isArray(maxRows) && maxRows.length > 0
        ? Number((maxRows[0] as { position?: unknown }).position ?? 0)
        : 0;
    resolvedPosition = maxPos + 1;
  }

  if (!Number.isInteger(resolvedPosition) || resolvedPosition < 1) {
    throw new SafetyPresentationConstraintError('A diapozíciónak legalább 1-nek kell lennie.');
  }

  const payload = {
    presentation_id: cleanPresId,
    position: resolvedPosition,
    layout_type: input.layout_type,
    title: cleanTitle,
    blocks: safeBlocks,
    speaker_notes: input.speaker_notes ?? '',
  };

  const { data, error } = await supabase
    .from('safety_presentation_slides')
    .insert([payload as never])
    .select('*')
    .single();

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült létrehozni a diát.');
  }
  return data as unknown as SafetyPresentationSlide;
}

export async function updateSafetyPresentationSlide(
  slideId: string,
  presentationId: string,
  input: SafetyPresentationSlideUpdateInput
): Promise<SafetyPresentationSlide> {
  const cleanSlideId = slideId.trim();
  const cleanPresId = presentationId.trim();
  if (!cleanSlideId || !cleanPresId) {
    throw new SafetyPresentationConstraintError('A dia és a prezentáció azonosítója kötelező.');
  }

  const patch: Record<string, unknown> = {};
  if (input.layout_type !== undefined) {
    validateSlideLayout(input.layout_type);
    patch.layout_type = input.layout_type;
  }
  if (input.title !== undefined) {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new SafetyPresentationConstraintError('A dia címe nem lehet üres.');
    }
    patch.title = cleanTitle;
  }
  if (input.blocks !== undefined) {
    patch.blocks = validateSlideBlocks(input.blocks);
  }
  if (input.speaker_notes !== undefined) {
    patch.speaker_notes = input.speaker_notes;
  }

  if (Object.keys(patch).length === 0) {
    throw new SafetyPresentationConstraintError('Nincs módosítandó diamező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_presentation_slides')
    .update(patch as never)
    .eq('id', cleanSlideId)
    .eq('presentation_id', cleanPresId)
    .select('*')
    .maybeSingle();

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült frissíteni a diát.');
  }
  if (!data) {
    throw new SafetyPresentationNotFoundError('A módosítandó dia nem található.');
  }
  return data as unknown as SafetyPresentationSlide;
}

export async function deleteSafetyPresentationSlide(
  slideId: string,
  presentationId: string
): Promise<void> {
  const cleanSlideId = slideId.trim();
  const cleanPresId = presentationId.trim();
  if (!cleanSlideId || !cleanPresId) {
    throw new SafetyPresentationConstraintError('A dia és a prezentáció azonosítója kötelező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_presentation_slides')
    .delete()
    .eq('id', cleanSlideId)
    .eq('presentation_id', cleanPresId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült törölni a diát.');
  }
  if (!data) {
    throw new SafetyPresentationNotFoundError('A törlendő dia nem található.');
  }
}

export async function reorderSafetyPresentationSlides(
  presentationId: string,
  slideIds: string[],
  expectedVersion: number
): Promise<SafetyPresentation> {
  const cleanPresId = presentationId.trim();
  if (!cleanPresId) {
    throw new SafetyPresentationConstraintError('Érvénytelen prezentáció-azonosító.');
  }
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new SafetyPresentationConstraintError('Az elvárt prezentációverzió megadása kötelező.');
  }
  if (!Array.isArray(slideIds)) {
    throw new SafetyPresentationConstraintError('A diaazonosítók listája kötelező.');
  }

  const cleanSlideIds = slideIds.map((id) => id.trim());
  if (cleanSlideIds.some((id) => !id)) {
    throw new SafetyPresentationConstraintError(
      'A diaazonosítók listája nem tartalmazhat üres azonosítót.'
    );
  }
  if (new Set(cleanSlideIds).size !== cleanSlideIds.length) {
    throw new SafetyPresentationConstraintError(
      'A diaazonosítók listája nem tartalmazhat ismétlődő elemet.'
    );
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase.rpc('reorder_safety_presentation_slides', {
    p_presentation_id: cleanPresId,
    p_slide_ids: cleanSlideIds,
    p_expected_version: expectedVersion,
  });

  if (error) {
    throw toReadablePresentationError(error, 'Nem sikerült átrendezni a prezentáció diáit.');
  }
  return data as unknown as SafetyPresentation;
}

// =============================================================================
// 3. VERZIÓELŐZMÉNYEK
// =============================================================================

export async function listSafetyPresentationVersions(
  presentationId: string,
  order: 'asc' | 'desc' = 'desc'
): Promise<SafetyPresentationVersion[]> {
  const cleanPresId = presentationId.trim();
  if (!cleanPresId) {
    throw new SafetyPresentationConstraintError('Érvénytelen prezentáció-azonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_presentation_versions')
    .select('*')
    .eq('presentation_id', cleanPresId)
    .order('version', { ascending: order === 'asc' });

  if (error) {
    throw toReadablePresentationError(
      error,
      'Nem sikerült betölteni a prezentáció verziótörténetét.'
    );
  }
  return (data ?? []) as unknown as SafetyPresentationVersion[];
}

const VERSION_HISTORY_PAGE_SIZE = 500;

/**
 * Fetches all preserved versions of a presentation (with pagination and exact count
 * verification) and collects every `storage_path` referenced by any `image` block.
 * Throws if the version history is incomplete or malformed (fail-closed).
 */
export async function listAllPresentationVersionImagePaths(
  presentationId: string
): Promise<Set<string>> {
  const cleanPresId = presentationId.trim();
  if (!cleanPresId) {
    throw new SafetyPresentationConstraintError('Érvénytelen prezentáció-azonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const referencedPaths = new Set<string>();
  let from = 0;
  let totalCount: number | null = null;
  let fetchedCount = 0;

  while (true) {
    const { data, error, count } = await supabase
      .from('safety_presentation_versions')
      .select('version, snapshot', { count: 'exact' })
      .eq('presentation_id', cleanPresId)
      .order('version', { ascending: true })
      .range(from, from + VERSION_HISTORY_PAGE_SIZE - 1);

    if (error) {
      throw toReadablePresentationError(
        error,
        'Nem sikerült teljes körűen ellenőrizni a prezentáció verziótörténetét.'
      );
    }

    if (typeof count === 'number') {
      totalCount = count;
    }

    const rows = (data ?? []) as Array<{ version?: unknown; snapshot?: unknown }>;
    for (const row of rows) {
      const snap = row?.snapshot as { slides?: unknown } | null | undefined;
      if (!snap || typeof snap !== 'object' || !Array.isArray(snap.slides)) {
        throw new SafetyPresentationConstraintError(
          'A prezentáció egyik korábbi verziójának snapshotja hiányos vagy érvénytelen.'
        );
      }

      for (const slide of snap.slides) {
        const slideObj = slide as { blocks?: unknown } | null | undefined;
        if (!slideObj || typeof slideObj !== 'object' || !Array.isArray(slideObj.blocks)) {
          throw new SafetyPresentationConstraintError(
            'A prezentáció egyik korábbi verziójának dia-snapshotja érvénytelen.'
          );
        }
        for (const block of slideObj.blocks) {
          const blk = block as { type?: unknown; storage_path?: unknown } | null | undefined;
          if (blk && typeof blk === 'object' && blk.type === 'image') {
            const path = typeof blk.storage_path === 'string' ? blk.storage_path.trim() : '';
            if (path) {
              referencedPaths.add(path);
            }
          }
        }
      }
    }

    fetchedCount += rows.length;
    if (rows.length < VERSION_HISTORY_PAGE_SIZE) {
      break;
    }
    if (totalCount !== null && fetchedCount >= totalCount) {
      break;
    }
    from += VERSION_HISTORY_PAGE_SIZE;
  }

  if (totalCount !== null && fetchedCount !== totalCount) {
    throw new SafetyPresentationConstraintError(
      'A prezentáció verziótörténete nem volt teljes körűen lekérdezhető.'
    );
  }

  return referencedPaths;
}
