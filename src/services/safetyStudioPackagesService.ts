import { supabase } from '../lib/supabase';
import type {
  SafetyRuleTargetAudience,
  SafetyStudioRule,
} from './safetyStudioService';

export type SafetyStudioRoleStatus = 'draft' | 'active' | 'archived';
export type SafetyStudioPackageStatus = 'draft' | 'active' | 'archived';

export interface SafetyStudioRole {
  id: string;
  owner_user_id: string;
  name: string;
  description: string;
  workflows: string[];
  typical_hazards: string[];
  status: SafetyStudioRoleStatus;
  created_at: string;
  updated_at: string;
}

export interface SafetyStudioRoleCreateInput {
  name: string;
  description?: string;
  workflows?: string[];
  typical_hazards?: string[];
  status?: SafetyStudioRoleStatus;
}

export type SafetyStudioRoleUpdateInput = Partial<SafetyStudioRoleCreateInput>;

export interface SafetyStudioRoleRule {
  id: string;
  role_id: string;
  rule_id: string;
  created_at: string;
  rule?: SafetyStudioRule | null;
}

export interface SafetyStudioPackage {
  id: string;
  owner_user_id: string;
  title: string;
  description: string;
  target_role_id: string | null;
  target_role_label: string | null;
  target_audience: SafetyRuleTargetAudience[];
  estimated_minutes: number;
  status: SafetyStudioPackageStatus;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface SafetyStudioPackageCreateInput {
  title: string;
  description?: string;
  target_role_id?: string | null;
  target_role_label?: string | null;
  target_audience?: SafetyRuleTargetAudience[];
  estimated_minutes?: number;
  status?: SafetyStudioPackageStatus;
}

export type SafetyStudioPackageUpdateInput = Partial<SafetyStudioPackageCreateInput>;

export interface SafetyStudioPackageRule {
  id: string;
  package_id: string;
  rule_id: string;
  position: number;
  created_at: string;
  rule?: SafetyStudioRule | null;
}

export class SafetyStudioPermissionError extends Error {
  constructor(message = 'Nincs aktív munkavédelmi szakértői jogosultság a művelet végrehajtásához.') {
    super(message);
    this.name = 'SafetyStudioPermissionError';
  }
}

export class SafetyStudioNotFoundError extends Error {
  constructor(message = 'A kért saját rekord nem található vagy nem hozzáférhető.') {
    super(message);
    this.name = 'SafetyStudioNotFoundError';
  }
}

export class SafetyPackageConflictError extends Error {
  constructor(
    message = 'Az oktatási csomagot időközben módosították vagy törölték. Kérjük, töltsd be újra a friss verziót.'
  ) {
    super(message);
    this.name = 'SafetyPackageConflictError';
  }
}

export class SafetyStudioUniqueConstraintError extends Error {
  constructor(message = 'Ez a hozzárendelés vagy sorrendi pozíció már létezik.') {
    super(message);
    this.name = 'SafetyStudioUniqueConstraintError';
  }
}

function toReadablePackagesError(err: unknown, fallbackMessage: string): Error {
  if (
    err instanceof SafetyStudioPermissionError ||
    err instanceof SafetyStudioNotFoundError ||
    err instanceof SafetyPackageConflictError ||
    err instanceof SafetyStudioUniqueConstraintError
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

  if (
    code === '40001' ||
    /időközben módosították|elvárt verzió/i.test(rawMsg)
  ) {
    return new SafetyPackageConflictError(rawMsg || undefined);
  }

  if (
    code === '23505' ||
    /duplicate key|unique constraint/i.test(rawMsg)
  ) {
    return new SafetyStudioUniqueConstraintError(rawMsg || undefined);
  }

  if (code === 'PGRST116') {
    return new SafetyStudioNotFoundError();
  }

  if (
    code === '42501' ||
    /row-level security|permission denied|insufficient_privilege|aktív munkavédelmi szakértő/i.test(rawMsg)
  ) {
    return new SafetyStudioPermissionError(rawMsg || undefined);
  }

  if (err instanceof Error) return err;
  return new Error(rawMsg || fallbackMessage);
}

async function requireAuthenticatedExpertUserId(): Promise<string> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    throw new SafetyStudioPermissionError('Hitelesített felhasználói munkamenet szükséges.');
  }

  const { data: isExpert, error: expertError } = await supabase.rpc('is_active_safety_expert');
  if (expertError) {
    throw toReadablePackagesError(expertError, 'Nem sikerült ellenőrizni a szakértői jogosultságot.');
  }
  if (isExpert !== true) {
    throw new SafetyStudioPermissionError(
      'Csak aktív munkavédelmi szakértő végezheti el ezt a műveletet.'
    );
  }

  return userId;
}

function normalizeStringArray(value: string[] | undefined): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => item.trim()).filter(Boolean);
}

function validateEstimatedMinutes(minutes: number | undefined): number {
  const resolved = minutes ?? 15;
  if (!Number.isInteger(resolved) || resolved < 1 || resolved > 1440) {
    throw new Error('A becsült oktatási időnek 1 és 1440 perc közötti egész számnak kell lennie.');
  }
  return resolved;
}

// =============================================================================
// A. FELADATKÖRÖK (safety_studio_roles & safety_studio_role_rules)
// =============================================================================

export async function listOwnSafetyRoles(): Promise<SafetyStudioRole[]> {
  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_roles')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült betölteni a saját feladatköröket.');
  }
  return (data ?? []) as unknown as SafetyStudioRole[];
}

export async function createSafetyRole(
  input: SafetyStudioRoleCreateInput
): Promise<SafetyStudioRole> {
  const cleanName = input.name?.trim();
  if (!cleanName) {
    throw new Error('A feladatkör megnevezése kötelező.');
  }

  const userId = await requireAuthenticatedExpertUserId();

  const payload = {
    owner_user_id: userId,
    name: cleanName,
    description: input.description ?? '',
    workflows: normalizeStringArray(input.workflows),
    typical_hazards: normalizeStringArray(input.typical_hazards),
    status: input.status ?? 'active',
  };

  const { data, error } = await supabase
    .from('safety_studio_roles')
    .insert([payload as never])
    .select('*')
    .single();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült létrehozni a feladatkört.');
  }
  return data as unknown as SafetyStudioRole;
}

export async function updateSafetyRole(
  roleId: string,
  input: SafetyStudioRoleUpdateInput
): Promise<SafetyStudioRole> {
  const cleanRoleId = roleId.trim();
  if (!cleanRoleId) {
    throw new Error('Érvénytelen feladatkör-azonosító.');
  }

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    const cleanName = input.name.trim();
    if (!cleanName) {
      throw new Error('A feladatkör megnevezése nem lehet üres.');
    }
    patch.name = cleanName;
  }
  if (input.description !== undefined) patch.description = input.description;
  if (input.workflows !== undefined) patch.workflows = normalizeStringArray(input.workflows);
  if (input.typical_hazards !== undefined) {
    patch.typical_hazards = normalizeStringArray(input.typical_hazards);
  }
  if (input.status !== undefined) patch.status = input.status;

  if (Object.keys(patch).length === 0) {
    throw new Error('Nincs módosítandó mező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_roles')
    .update(patch as never)
    .eq('id', cleanRoleId)
    .select('*')
    .maybeSingle();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült frissíteni a feladatkört.');
  }
  if (!data) {
    throw new SafetyStudioNotFoundError('A módosítandó saját feladatkör nem található.');
  }
  return data as unknown as SafetyStudioRole;
}

export async function deleteSafetyRole(roleId: string): Promise<void> {
  const cleanRoleId = roleId.trim();
  if (!cleanRoleId) {
    throw new Error('Érvénytelen feladatkör-azonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_roles')
    .delete()
    .eq('id', cleanRoleId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült törölni a feladatkört.');
  }
  if (!data) {
    throw new SafetyStudioNotFoundError('A törlendő saját feladatkör nem található.');
  }
}

export async function listSafetyRoleRules(roleId: string): Promise<SafetyStudioRoleRule[]> {
  const cleanRoleId = roleId.trim();
  if (!cleanRoleId) {
    throw new Error('Érvénytelen feladatkör-azonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_role_rules')
    .select('*, rule:safety_studio_rules(*)')
    .eq('role_id', cleanRoleId)
    .order('created_at', { ascending: true });

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült betölteni a feladatkörhöz rendelt szabályokat.');
  }
  return (data ?? []) as unknown as SafetyStudioRoleRule[];
}

export async function assignRuleToSafetyRole(
  roleId: string,
  ruleId: string
): Promise<SafetyStudioRoleRule> {
  const cleanRoleId = roleId.trim();
  const cleanRuleId = ruleId.trim();
  if (!cleanRoleId || !cleanRuleId) {
    throw new Error('A feladatkör és a szabály azonosítója kötelező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_role_rules')
    .insert([{ role_id: cleanRoleId, rule_id: cleanRuleId } as never])
    .select('*')
    .single();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült hozzárendelni a szabályt a feladatkörhöz.');
  }
  return data as unknown as SafetyStudioRoleRule;
}

export async function unassignRuleFromSafetyRole(
  roleId: string,
  ruleId: string
): Promise<void> {
  const cleanRoleId = roleId.trim();
  const cleanRuleId = ruleId.trim();
  if (!cleanRoleId || !cleanRuleId) {
    throw new Error('A feladatkör és a szabály azonosítója kötelező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_role_rules')
    .delete()
    .eq('role_id', cleanRoleId)
    .eq('rule_id', cleanRuleId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült leválasztani a szabályt a feladatkörből.');
  }
  if (!data) {
    throw new SafetyStudioNotFoundError('A leválasztandó feladatkör-szabály kapcsolat nem található.');
  }
}

// =============================================================================
// B. OKTATÁSI CSOMAGOK (safety_studio_packages & safety_studio_package_rules)
// =============================================================================

export async function listOwnSafetyPackages(): Promise<SafetyStudioPackage[]> {
  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_packages')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült betölteni a saját oktatási csomagokat.');
  }
  return (data ?? []) as unknown as SafetyStudioPackage[];
}

export async function createSafetyPackage(
  input: SafetyStudioPackageCreateInput
): Promise<SafetyStudioPackage> {
  const cleanTitle = input.title?.trim();
  if (!cleanTitle) {
    throw new Error('Az oktatási csomag címe kötelező.');
  }

  const estimatedMinutes = validateEstimatedMinutes(input.estimated_minutes);
  const userId = await requireAuthenticatedExpertUserId();

  const payload = {
    owner_user_id: userId,
    title: cleanTitle,
    description: input.description ?? '',
    target_role_id: input.target_role_id !== undefined ? input.target_role_id : null,
    target_role_label: input.target_role_label !== undefined ? input.target_role_label : null,
    target_audience: Array.isArray(input.target_audience)
      ? input.target_audience
      : ['munkavállaló', 'szakember'],
    estimated_minutes: estimatedMinutes,
    status: input.status ?? 'draft',
  };

  const { data, error } = await supabase
    .from('safety_studio_packages')
    .insert([payload as never])
    .select('*')
    .single();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült létrehozni az oktatási csomagot.');
  }
  return data as unknown as SafetyStudioPackage;
}

export async function updateSafetyPackage(
  packageId: string,
  input: SafetyStudioPackageUpdateInput,
  expectedVersion: number
): Promise<SafetyStudioPackage> {
  const cleanPackageId = packageId.trim();
  if (!cleanPackageId) {
    throw new Error('Érvénytelen csomagazonosító.');
  }
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new Error('Érvénytelen elvárt csomagverzió.');
  }

  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error('Az oktatási csomag címe nem lehet üres.');
    }
    patch.title = cleanTitle;
  }
  if (input.description !== undefined) patch.description = input.description;
  if (input.target_role_id !== undefined) patch.target_role_id = input.target_role_id;
  if (input.target_role_label !== undefined) patch.target_role_label = input.target_role_label;
  if (input.target_audience !== undefined) patch.target_audience = input.target_audience;
  if (input.estimated_minutes !== undefined) {
    patch.estimated_minutes = validateEstimatedMinutes(input.estimated_minutes);
  }
  if (input.status !== undefined) patch.status = input.status;

  if (Object.keys(patch).length === 0) {
    throw new Error('Nincs módosítandó mező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_packages')
    .update(patch as never)
    .eq('id', cleanPackageId)
    .eq('version', expectedVersion)
    .select('*')
    .maybeSingle();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült frissíteni az oktatási csomagot.');
  }
  if (!data) {
    throw new SafetyPackageConflictError();
  }
  return data as unknown as SafetyStudioPackage;
}

export async function deleteSafetyPackage(packageId: string): Promise<void> {
  const cleanPackageId = packageId.trim();
  if (!cleanPackageId) {
    throw new Error('Érvénytelen csomagazonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_packages')
    .delete()
    .eq('id', cleanPackageId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült törölni az oktatási csomagot.');
  }
  if (!data) {
    throw new SafetyStudioNotFoundError('A törlendő saját oktatási csomag nem található.');
  }
}

export async function listSafetyPackageRules(
  packageId: string
): Promise<SafetyStudioPackageRule[]> {
  const cleanPackageId = packageId.trim();
  if (!cleanPackageId) {
    throw new Error('Érvénytelen csomagazonosító.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_package_rules')
    .select('*, rule:safety_studio_rules(*)')
    .eq('package_id', cleanPackageId)
    .order('position', { ascending: true });

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült betölteni a csomaghoz rendelt szabályokat.');
  }
  return (data ?? []) as unknown as SafetyStudioPackageRule[];
}

export async function addRuleToSafetyPackage(
  packageId: string,
  ruleId: string,
  position?: number
): Promise<SafetyStudioPackageRule> {
  const cleanPackageId = packageId.trim();
  const cleanRuleId = ruleId.trim();
  if (!cleanPackageId || !cleanRuleId) {
    throw new Error('A csomag és a szabály azonosítója kötelező.');
  }

  await requireAuthenticatedExpertUserId();

  let resolvedPosition = position;
  if (resolvedPosition === undefined) {
    const { data: existingMax, error: maxError } = await supabase
      .from('safety_studio_package_rules')
      .select('position')
      .eq('package_id', cleanPackageId)
      .order('position', { ascending: false })
      .limit(1);

    if (maxError) {
      throw toReadablePackagesError(maxError, 'Nem sikerült meghatározni a következő sorrendi pozíciót.');
    }
    const maxPos = Array.isArray(existingMax) && existingMax.length > 0
      ? Number((existingMax[0] as { position?: unknown }).position ?? 0)
      : 0;
    resolvedPosition = maxPos + 1;
  }

  if (!Number.isInteger(resolvedPosition) || resolvedPosition < 1) {
    throw new Error('A pozíciónak 1 vagy annál nagyobb egész számnak kell lennie.');
  }

  const { data, error } = await supabase
    .from('safety_studio_package_rules')
    .insert([{ package_id: cleanPackageId, rule_id: cleanRuleId, position: resolvedPosition } as never])
    .select('*')
    .single();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült hozzáadni a szabályt az oktatási csomaghoz.');
  }
  return data as unknown as SafetyStudioPackageRule;
}

export async function removeRuleFromSafetyPackage(
  packageId: string,
  ruleId: string
): Promise<void> {
  const cleanPackageId = packageId.trim();
  const cleanRuleId = ruleId.trim();
  if (!cleanPackageId || !cleanRuleId) {
    throw new Error('A csomag és a szabály azonosítója kötelező.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase
    .from('safety_studio_package_rules')
    .delete()
    .eq('package_id', cleanPackageId)
    .eq('rule_id', cleanRuleId)
    .select('id')
    .maybeSingle();

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült eltávolítani a szabályt az oktatási csomagból.');
  }
  if (!data) {
    throw new SafetyStudioNotFoundError('Az eltávolítandó csomag-szabály kapcsolat nem található.');
  }
}

export async function reorderSafetyPackageRules(
  packageId: string,
  ruleIds: string[],
  expectedVersion: number
): Promise<SafetyStudioPackage> {
  const cleanPackageId = packageId.trim();
  if (!cleanPackageId) {
    throw new Error('Érvénytelen csomagazonosító.');
  }
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
    throw new Error('Az elvárt csomagverzió megadása kötelező.');
  }
  if (!Array.isArray(ruleIds)) {
    throw new Error('A szabályazonosítók listája kötelező.');
  }

  const cleanRuleIds = ruleIds.map((id) => id.trim());
  if (cleanRuleIds.some((id) => !id)) {
    throw new Error('A szabályazonosítók listája nem tartalmazhat üres azonosítót.');
  }
  if (new Set(cleanRuleIds).size !== cleanRuleIds.length) {
    throw new Error('A szabályazonosítók listája nem tartalmazhat ismétlődő elemet.');
  }

  await requireAuthenticatedExpertUserId();

  const { data, error } = await supabase.rpc('reorder_safety_package_rules', {
    p_package_id: cleanPackageId,
    p_rule_ids: cleanRuleIds,
    p_expected_version: expectedVersion,
  });

  if (error) {
    throw toReadablePackagesError(error, 'Nem sikerült átrendezni az oktatási csomag szabályait.');
  }
  return data as unknown as SafetyStudioPackage;
}
