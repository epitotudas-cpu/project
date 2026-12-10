import { supabase } from '../lib/supabase';
import type { SafetyCardLegalSource } from '../data/safetyCardsData';

export type SafetyExpertStatus = 'active' | 'revoked';
export type CollaborationStatus = 'pending' | 'active' | 'rejected' | 'revoked';
export type CollaborationSide = 'expert' | 'partner';

export interface ExpertPartnerCollaborationRecord {
  partner_id: string;
  expert_user_id: string;
  status: CollaborationStatus;
  assigned_by: string | null;
  initiated_by_side: CollaborationSide | null;
  initiated_by_user_id: string | null;
  responded_by_user_id: string | null;
  responded_at: string | null;
  terminated_by_user_id: string | null;
  terminated_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ActiveSafetyExpertSummary {
  user_id: string;
  full_name: string;
}
export type SafetyRuleStatus = 'draft' | 'active' | 'archived';
export type SafetyRuleConfidence = 'magas' | 'közepes' | 'alacsony';
export type SafetyRuleTargetAudience = 'munkavállaló' | 'szakember';
export type SafetyRuleVersionChangeType = 'create' | 'clone' | 'update' | 'status_change' | 'archive';

export interface SafetyExpertRecord {
  user_id: string;
  status: SafetyExpertStatus;
  granted_by: string | null;
  granted_at: string;
  revoked_by: string | null;
  revoked_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SafetyExpertMutationResult {
  success: boolean;
  user_id: string;
  status: SafetyExpertStatus;
}

export interface SafetyStudioRule {
  id: string;
  owner_user_id: string;
  title: string;
  card_type: string;
  summary: string;
  content: string;
  danger: string;
  required_action: string;
  prohibited_action: string;
  why_it_matters: string;
  when_applicable: string;
  practical_example: string;
  ppe_requirements: string[];
  job_role_label: string | null;
  legal_sources: SafetyCardLegalSource[];
  target_audience: SafetyRuleTargetAudience[];
  confidence: SafetyRuleConfidence;
  source_card_id: string | null;
  source_checked_at: string | null;
  source_snapshot: Record<string, unknown> | null;
  source_cloned_at: string | null;
  version: number;
  status: SafetyRuleStatus;
  created_at: string;
  updated_at: string;
}

export interface SafetyStudioRuleCreateInput {
  title: string;
  card_type?: string;
  summary?: string;
  content?: string;
  danger?: string;
  required_action?: string;
  prohibited_action?: string;
  why_it_matters?: string;
  when_applicable?: string;
  practical_example?: string;
  ppe_requirements?: string[];
  job_role_label?: string | null;
  legal_sources?: SafetyCardLegalSource[];
  target_audience?: SafetyRuleTargetAudience[];
  confidence?: SafetyRuleConfidence;
  status?: SafetyRuleStatus;
}

export type SafetyStudioRuleUpdateInput = Partial<SafetyStudioRuleCreateInput>;

export interface SafetyStudioRuleVersion {
  id: string;
  rule_id: string | null;
  owner_user_id: string;
  version: number;
  snapshot: SafetyStudioRule;
  change_type: SafetyRuleVersionChangeType;
  created_by: string | null;
  created_at: string;
}

export interface ListSafetyRuleVersionsOptions {
  ruleId?: string;
  ownerUserId?: string;
}

export class SafetyRuleConflictError extends Error {
  constructor(
    message = 'A szabályt időközben módosították vagy törölték. Kérjük, töltsd be újra a friss verziót a mentés előtt.'
  ) {
    super(message);
    this.name = 'SafetyRuleConflictError';
  }
}

function toReadableStudioError(err: unknown, fallbackMessage: string): Error {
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
    code === '42501' ||
    /row-level security|permission denied|insufficient_privilege/i.test(rawMsg)
  ) {
    return new Error(rawMsg || 'Nincs jogosultság a Munkavédelmi Stúdió művelet végrehajtásához.');
  }
  if (err instanceof Error) return err;
  return new Error(rawMsg || fallbackMessage);
}

/**
 * Checks via Supabase RPC (`public.is_active_safety_expert()`) whether the
 * currently authenticated user is an active safety expert.
 */
export async function checkIsActiveSafetyExpert(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_active_safety_expert');
  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült ellenőrizni a szakértői jogosultságot.');
  }
  return data === true;
}

/**
 * Lists safety expert records (RLS permits self or admin).
 */
export async function listSafetyExperts(): Promise<SafetyExpertRecord[]> {
  const { data, error } = await supabase
    .from('safety_experts')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült betölteni a szakértői jogosultságokat.');
  }
  return (data ?? []) as unknown as SafetyExpertRecord[];
}

export function partitionSafetyExpertsByStatus(records: SafetyExpertRecord[]): {
  active: SafetyExpertRecord[];
  revoked: SafetyExpertRecord[];
} {
  return {
    active: records.filter((r) => r.status === 'active'),
    revoked: records.filter((r) => r.status === 'revoked'),
  };
}

/**
 * Grants or reactivates safety expert access for a user (admin-only RPC).
 */
export async function grantSafetyExpertAccess(
  targetUserId: string,
  notes?: string
): Promise<SafetyExpertMutationResult> {
  const cleanUserId = targetUserId.trim();
  if (!cleanUserId) {
    throw new Error('Érvénytelen felhasználói azonosító.');
  }

  const cleanNotes = notes?.trim() ? notes.trim() : null;
  const { data, error } = await supabase.rpc('grant_safety_expert_access', {
    p_target_user_id: cleanUserId,
    p_notes: cleanNotes,
  });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült megadni a szakértői jogosultságot.');
  }
  return data as unknown as SafetyExpertMutationResult;
}

/**
 * Revokes safety expert access for a user (admin-only RPC).
 */
export async function revokeSafetyExpertAccess(
  targetUserId: string,
  notes?: string
): Promise<SafetyExpertMutationResult> {
  const cleanUserId = targetUserId.trim();
  if (!cleanUserId) {
    throw new Error('Érvénytelen felhasználói azonosító.');
  }

  const cleanNotes = notes?.trim() ? notes.trim() : null;
  const { data, error } = await supabase.rpc('revoke_safety_expert_access', {
    p_target_user_id: cleanUserId,
    p_notes: cleanNotes,
  });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült visszavonni a szakértői jogosultságot.');
  }
  return data as unknown as SafetyExpertMutationResult;
}

/**
 * Lists the authenticated safety expert's own rules ordered by `updated_at` DESC.
 */
export async function listOwnSafetyRules(): Promise<SafetyStudioRule[]> {
  const { data, error } = await supabase
    .from('safety_studio_rules')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült betölteni a saját munkavédelmi szabályokat.');
  }
  return (data ?? []) as unknown as SafetyStudioRule[];
}

/**
 * Creates a new private safety rule owned by the currently authenticated user.
 * Server-managed fields (`version`, `created_at`, `updated_at`, `source_*`) are never sent.
 */
export async function createSafetyRule(
  input: SafetyStudioRuleCreateInput
): Promise<SafetyStudioRule> {
  const cleanTitle = input.title?.trim();
  if (!cleanTitle) {
    throw new Error('A szabály címe kötelező.');
  }

  const { data: authData, error: authError } = await supabase.auth.getUser();
  const userId = authData?.user?.id;
  if (authError || !userId) {
    throw new Error('Hitelesített felhasználói munkamenet szükséges a szabály létrehozásához.');
  }

  const payload = {
    owner_user_id: userId,
    title: cleanTitle,
    card_type: input.card_type?.trim() || 'C) MUNKAVÉDELMI SZABÁLY',
    summary: input.summary ?? '',
    content: input.content ?? '',
    danger: input.danger ?? '',
    required_action: input.required_action ?? '',
    prohibited_action: input.prohibited_action ?? '',
    why_it_matters: input.why_it_matters ?? '',
    when_applicable: input.when_applicable ?? '',
    practical_example: input.practical_example ?? '',
    ppe_requirements: Array.isArray(input.ppe_requirements) ? input.ppe_requirements : [],
    job_role_label: input.job_role_label !== undefined ? input.job_role_label : null,
    legal_sources: Array.isArray(input.legal_sources) ? input.legal_sources : [],
    target_audience: Array.isArray(input.target_audience)
      ? input.target_audience
      : ['munkavállaló', 'szakember'],
    confidence: input.confidence ?? 'magas',
    status: input.status ?? 'draft',
  };

  const { data, error } = await supabase
    .from('safety_studio_rules')
    .insert([payload as never])
    .select('*')
    .single();

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült létrehozni a saját szabályt.');
  }
  return data as unknown as SafetyStudioRule;
}

/**
 * Updates editable content or status fields on an existing private safety rule.
 * When `expectedVersion` is provided, performs an optimistic version check to prevent silent overwrites.
 * Server-managed fields (`id`, `owner_user_id`, `version`, `created_at`, `updated_at`, `source_*`) are never sent.
 */
export async function updateSafetyRule(
  ruleId: string,
  input: SafetyStudioRuleUpdateInput,
  expectedVersion?: number
): Promise<SafetyStudioRule> {
  const cleanRuleId = ruleId.trim();
  if (!cleanRuleId) {
    throw new Error('Érvénytelen szabályazonosító.');
  }

  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const cleanTitle = input.title.trim();
    if (!cleanTitle) {
      throw new Error('A szabály címe nem lehet üres.');
    }
    patch.title = cleanTitle;
  }
  if (input.card_type !== undefined) patch.card_type = input.card_type;
  if (input.summary !== undefined) patch.summary = input.summary;
  if (input.content !== undefined) patch.content = input.content;
  if (input.danger !== undefined) patch.danger = input.danger;
  if (input.required_action !== undefined) patch.required_action = input.required_action;
  if (input.prohibited_action !== undefined) patch.prohibited_action = input.prohibited_action;
  if (input.why_it_matters !== undefined) patch.why_it_matters = input.why_it_matters;
  if (input.when_applicable !== undefined) patch.when_applicable = input.when_applicable;
  if (input.practical_example !== undefined) patch.practical_example = input.practical_example;
  if (input.ppe_requirements !== undefined) patch.ppe_requirements = input.ppe_requirements;
  if (input.job_role_label !== undefined) patch.job_role_label = input.job_role_label;
  if (input.legal_sources !== undefined) patch.legal_sources = input.legal_sources;
  if (input.target_audience !== undefined) patch.target_audience = input.target_audience;
  if (input.confidence !== undefined) patch.confidence = input.confidence;
  if (input.status !== undefined) patch.status = input.status;

  if (Object.keys(patch).length === 0) {
    throw new Error('Nincs módosítandó mező.');
  }

  if (expectedVersion !== undefined) {
    if (!Number.isInteger(expectedVersion) || expectedVersion < 1) {
      throw new Error('Érvénytelen elvárt verziószám.');
    }

    const { data, error } = await supabase
      .from('safety_studio_rules')
      .update(patch as never)
      .eq('id', cleanRuleId)
      .eq('version', expectedVersion)
      .select('*')
      .maybeSingle();

    if (error) {
      throw toReadableStudioError(error, 'Nem sikerült frissíteni a szabályt.');
    }
    if (!data) {
      throw new SafetyRuleConflictError();
    }
    return data as unknown as SafetyStudioRule;
  }

  const { data, error } = await supabase
    .from('safety_studio_rules')
    .update(patch as never)
    .eq('id', cleanRuleId)
    .select('*')
    .single();

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült frissíteni a szabályt.');
  }
  return data as unknown as SafetyStudioRule;
}

/**
 * Deletes an existing private safety rule (historical versions remain preserved with rule_id = null).
 */
export async function deleteSafetyRule(ruleId: string): Promise<void> {
  const cleanRuleId = ruleId.trim();
  if (!cleanRuleId) {
    throw new Error('Érvénytelen szabályazonosító.');
  }

  const { error } = await supabase
    .from('safety_studio_rules')
    .delete()
    .eq('id', cleanRuleId);

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült törölni a szabályt.');
  }
}

/**
 * Clones an official central safety card exclusively via the server-side
 * `clone_official_safety_card` RPC using only the source card ID.
 */
export async function cloneOfficialSafetyCard(
  sourceCardId: string
): Promise<SafetyStudioRule> {
  const cleanCardId = sourceCardId.trim();
  if (!cleanCardId) {
    throw new Error('A központi kártya azonosítója kötelező.');
  }

  const { data, error } = await supabase.rpc('clone_official_safety_card', {
    p_source_card_id: cleanCardId,
  });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült lemásolni a központi munkavédelmi kártyát.');
  }
  return data as unknown as SafetyStudioRule;
}

/**
 * Lists version snapshots from `safety_studio_rule_versions`, optionally filtered
 * by `ruleId` and/or `ownerUserId`.
 */
export async function listSafetyRuleVersions(
  options?: ListSafetyRuleVersionsOptions
): Promise<SafetyStudioRuleVersion[]> {
  let query = supabase
    .from('safety_studio_rule_versions')
    .select('*');

  if (options?.ruleId?.trim()) {
    query = query.eq('rule_id', options.ruleId.trim());
  }
  if (options?.ownerUserId?.trim()) {
    query = query.eq('owner_user_id', options.ownerUserId.trim());
  }

  const { data, error } = await query
    .order('version', { ascending: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült betölteni a szabály verziótörténetét.');
  }
  return (data ?? []) as unknown as SafetyStudioRuleVersion[];
}

// =============================================================================
// SZAKÉRTŐ–PARTNER KÖLCSÖNÖS EGYÜTTMŰKÖDÉS (RPC-K ÉS RLS-VÉDETT LEKÉRDEZÉSEK)
// =============================================================================

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertCollaborationUuid(value: string, label: string): string {
  const clean = typeof value === 'string' ? value.trim() : '';
  if (!UUID_PATTERN.test(clean)) {
    throw new Error(`Érvénytelen ${label} azonosító.`);
  }
  return clean;
}

function assertCollaborationSide(side: CollaborationSide): CollaborationSide {
  if (side !== 'expert' && side !== 'partner') {
    throw new Error('Érvénytelen szereplői oldal.');
  }
  return side;
}

const COLLABORATION_SELECT_COLUMNS =
  'partner_id, expert_user_id, status, assigned_by, initiated_by_side, initiated_by_user_id, responded_by_user_id, responded_at, terminated_by_user_id, terminated_at, created_at, updated_at';

/**
 * Lists active safety experts visible to a partner admin for mutual collaboration selection.
 */
export async function listActiveSafetyExpertsForPartner(
  partnerId: string
): Promise<ActiveSafetyExpertSummary[]> {
  const cleanPartnerId = assertCollaborationUuid(partnerId, 'partner');

  const { data, error } = await supabase.rpc('list_active_safety_experts_for_partner', {
    p_partner_id: cleanPartnerId,
  });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült betölteni az aktív munkavédelmi szakértőket.');
  }
  return (data ?? []) as unknown as ActiveSafetyExpertSummary[];
}

/**
 * Lists collaboration records (pending, active, rejected, revoked) for the given expert.
 */
export async function listOwnExpertPartnerCollaborations(
  expertUserId: string
): Promise<ExpertPartnerCollaborationRecord[]> {
  const cleanExpertId = assertCollaborationUuid(expertUserId, 'szakértő');

  const { data, error } = await supabase
    .from('safety_expert_partner_assignments')
    .select(COLLABORATION_SELECT_COLUMNS)
    .eq('expert_user_id', cleanExpertId)
    .order('updated_at', { ascending: false });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült betölteni a partneri együttműködéseket.');
  }
  return (data ?? []) as unknown as ExpertPartnerCollaborationRecord[];
}

/**
 * Lists collaboration records (pending, active, rejected, revoked) for the given partner.
 */
export async function listPartnerExpertCollaborations(
  partnerId: string
): Promise<ExpertPartnerCollaborationRecord[]> {
  const cleanPartnerId = assertCollaborationUuid(partnerId, 'partner');

  const { data, error } = await supabase
    .from('safety_expert_partner_assignments')
    .select(COLLABORATION_SELECT_COLUMNS)
    .eq('partner_id', cleanPartnerId)
    .order('updated_at', { ascending: false });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült betölteni a szakértői együttműködéseket.');
  }
  return (data ?? []) as unknown as ExpertPartnerCollaborationRecord[];
}

/**
 * Initiates a mutual collaboration request (`pending`) from either expert or partner side.
 */
export async function requestExpertPartnerCollaboration(
  partnerId: string,
  expertUserId: string,
  requesterSide: CollaborationSide
): Promise<ExpertPartnerCollaborationRecord> {
  const cleanPartnerId = assertCollaborationUuid(partnerId, 'partner');
  const cleanExpertId = assertCollaborationUuid(expertUserId, 'szakértő');
  const cleanSide = assertCollaborationSide(requesterSide);

  const { data, error } = await supabase.rpc('request_expert_partner_collaboration', {
    p_partner_id: cleanPartnerId,
    p_expert_user_id: cleanExpertId,
    p_requester_side: cleanSide,
  });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült elküldeni az együttműködési felkérést.');
  }
  return data as unknown as ExpertPartnerCollaborationRecord;
}

/**
 * Accepts a pending collaboration request (`active`) as the receiving side.
 */
export async function acceptExpertPartnerCollaboration(
  partnerId: string,
  expertUserId: string,
  responderSide: CollaborationSide
): Promise<ExpertPartnerCollaborationRecord> {
  const cleanPartnerId = assertCollaborationUuid(partnerId, 'partner');
  const cleanExpertId = assertCollaborationUuid(expertUserId, 'szakértő');
  const cleanSide = assertCollaborationSide(responderSide);

  const { data, error } = await supabase.rpc('respond_expert_partner_collaboration', {
    p_partner_id: cleanPartnerId,
    p_expert_user_id: cleanExpertId,
    p_responder_side: cleanSide,
    p_accept: true,
  });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült elfogadni az együttműködési felkérést.');
  }
  return data as unknown as ExpertPartnerCollaborationRecord;
}

/**
 * Rejects a pending collaboration request (`rejected`) as the receiving side.
 */
export async function rejectExpertPartnerCollaboration(
  partnerId: string,
  expertUserId: string,
  responderSide: CollaborationSide
): Promise<ExpertPartnerCollaborationRecord> {
  const cleanPartnerId = assertCollaborationUuid(partnerId, 'partner');
  const cleanExpertId = assertCollaborationUuid(expertUserId, 'szakértő');
  const cleanSide = assertCollaborationSide(responderSide);

  const { data, error } = await supabase.rpc('respond_expert_partner_collaboration', {
    p_partner_id: cleanPartnerId,
    p_expert_user_id: cleanExpertId,
    p_responder_side: cleanSide,
    p_accept: false,
  });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült elutasítani az együttműködési felkérést.');
  }
  return data as unknown as ExpertPartnerCollaborationRecord;
}

/**
 * Terminates an active collaboration (`revoked`) by either participating side.
 */
export async function terminateExpertPartnerCollaboration(
  partnerId: string,
  expertUserId: string,
  actorSide: CollaborationSide
): Promise<ExpertPartnerCollaborationRecord> {
  const cleanPartnerId = assertCollaborationUuid(partnerId, 'partner');
  const cleanExpertId = assertCollaborationUuid(expertUserId, 'szakértő');
  const cleanSide = assertCollaborationSide(actorSide);

  const { data, error } = await supabase.rpc('terminate_expert_partner_collaboration', {
    p_partner_id: cleanPartnerId,
    p_expert_user_id: cleanExpertId,
    p_actor_side: cleanSide,
  });

  if (error) {
    throw toReadableStudioError(error, 'Nem sikerült megszüntetni az együttműködést.');
  }
  return data as unknown as ExpertPartnerCollaborationRecord;
}
