import { supabase } from '../lib/supabase';
import { checkIsActiveSafetyExpert } from './safetyStudioService';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SHARE_SELECT_COLUMNS =
  'id, presentation_id, presentation_version, partner_id, shared_by_user_id, audience_mode, allow_online_view, allow_download, starts_at, expires_at, status, revoked_at, revoked_by, notes, created_at, updated_at';

export type SafetyPresentationShareAudienceMode = 'all_partner_users' | 'selected_users';
export type SafetyPresentationShareStatus = 'active' | 'revoked';

export interface ShareablePartner {
  id: string;
  name: string;
  officialName: string | null;
  status: string;
}

export interface PartnerShareCandidateUser {
  userId: string;
  fullName: string;
  email: string;
  memberRole: string;
}

export interface SafetyPresentationShareRecipient {
  id: string;
  shareId: string;
  partnerId: string;
  userId: string;
  createdAt: string;
}

export interface SafetyPresentationShare {
  id: string;
  presentationId: string | null;
  presentationVersion: number;
  partnerId: string;
  sharedByUserId: string;
  audienceMode: SafetyPresentationShareAudienceMode;
  allowOnlineView: boolean;
  allowDownload: boolean;
  startsAt: string;
  expiresAt: string | null;
  status: SafetyPresentationShareStatus;
  revokedAt: string | null;
  revokedBy: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  recipients: SafetyPresentationShareRecipient[];
}

export interface CreateSafetyPresentationShareInput {
  presentationId: string;
  presentationVersion: number;
  partnerId: string;
  audienceMode: SafetyPresentationShareAudienceMode;
  recipientUserIds?: string[];
  allowOnlineView: boolean;
  allowDownload: boolean;
  startsAt?: string;
  expiresAt?: string | null;
  notes?: string | null;
}

export class SafetyExpertShareAuthError extends Error {
  constructor(message = 'Hitelesített felhasználói munkamenet szükséges.') {
    super(message);
    this.name = 'SafetyExpertShareAuthError';
  }
}

export class SafetyExpertSharePermissionError extends Error {
  constructor(
    message = 'Csak aktív munkavédelmi szakértő kezelhet prezentációmegosztásokat.'
  ) {
    super(message);
    this.name = 'SafetyExpertSharePermissionError';
  }
}

export class SafetyExpertShareValidationError extends Error {
  constructor(message = 'Érvénytelen megosztási bemeneti adat.') {
    super(message);
    this.name = 'SafetyExpertShareValidationError';
  }
}

export class SafetyExpertShareRpcError extends Error {
  constructor(message = 'Adatbázis- vagy RPC-hiba a megosztási művelet során.') {
    super(message);
    this.name = 'SafetyExpertShareRpcError';
  }
}

export class SafetyExpertShareDataError extends Error {
  constructor(message = 'Érvénytelen formátumú válasz érkezett a szervertől.') {
    super(message);
    this.name = 'SafetyExpertShareDataError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertInputUuid(value: string, label: string): string {
  const trimmed = (value || '').trim();
  if (!UUID_RE.test(trimmed)) {
    throw new SafetyExpertShareValidationError(`Érvénytelen ${label} azonosító.`);
  }
  return trimmed;
}

function assertOutputUuid(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !UUID_RE.test(value.trim())) {
    throw new SafetyExpertShareDataError(
      `Érvénytelen vagy hiányzó UUID a(z) "${fieldName}" mezőben.`
    );
  }
  return value.trim();
}

function assertOutputDate(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !value.trim() || Number.isNaN(Date.parse(value))) {
    throw new SafetyExpertShareDataError(
      `Érvénytelen dátum a(z) "${fieldName}" mezőben.`
    );
  }
  return value;
}

function mapSupabaseError(err: { code?: string | null; message?: string | null }, fallback: string): Error {
  const msg = err.message || fallback;
  if (/munkamenet|hitelesített|jwt/i.test(msg)) {
    return new SafetyExpertShareAuthError(msg);
  }
  if (
    err.code === '42501' ||
    /row-level security|permission|not authorized|unauthorized|jogosult|szakértő|tulajdon/i.test(
      msg
    )
  ) {
    return new SafetyExpertSharePermissionError(msg);
  }
  return new SafetyExpertShareRpcError(msg);
}

async function requireActiveExpert(): Promise<void> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user?.id) {
    throw new SafetyExpertShareAuthError();
  }

  let isExpert = false;
  try {
    isExpert = await checkIsActiveSafetyExpert();
  } catch (err) {
    throw new SafetyExpertShareRpcError(
      err instanceof Error ? err.message : 'Nem sikerült ellenőrizni a szakértői jogosultságot.'
    );
  }

  if (!isExpert) {
    throw new SafetyExpertSharePermissionError();
  }
}

function parseShareRow(
  row: unknown,
  recipients: SafetyPresentationShareRecipient[] = []
): SafetyPresentationShare {
  if (!isPlainObject(row)) {
    throw new SafetyExpertShareDataError('A megosztási rekord nem érvényes objektum.');
  }

  const id = assertOutputUuid(row.id, 'id');
  const presentationId =
    row.presentation_id === null ? null : assertOutputUuid(row.presentation_id, 'presentation_id');
  const partnerId = assertOutputUuid(row.partner_id, 'partner_id');
  const sharedByUserId = assertOutputUuid(row.shared_by_user_id, 'shared_by_user_id');

  const version = row.presentation_version;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new SafetyExpertShareDataError('Érvénytelen prezentációverzió a válaszban.');
  }

  if (row.audience_mode !== 'all_partner_users' && row.audience_mode !== 'selected_users') {
    throw new SafetyExpertShareDataError('Érvénytelen közönségmód a válaszban.');
  }

  if (typeof row.allow_online_view !== 'boolean' || typeof row.allow_download !== 'boolean') {
    throw new SafetyExpertShareDataError('Érvénytelen jogosultsági mező a válaszban.');
  }

  if (row.status !== 'active' && row.status !== 'revoked') {
    throw new SafetyExpertShareDataError('Érvénytelen megosztási státusz a válaszban.');
  }

  const startsAt = assertOutputDate(row.starts_at, 'starts_at');
  const expiresAt = row.expires_at === null ? null : assertOutputDate(row.expires_at, 'expires_at');
  const revokedAt = row.revoked_at === null ? null : assertOutputDate(row.revoked_at, 'revoked_at');
  const revokedBy = row.revoked_by === null ? null : assertOutputUuid(row.revoked_by, 'revoked_by');
  const createdAt = assertOutputDate(row.created_at, 'created_at');
  const updatedAt = assertOutputDate(row.updated_at, 'updated_at');

  return {
    id,
    presentationId,
    presentationVersion: version,
    partnerId,
    sharedByUserId,
    audienceMode: row.audience_mode,
    allowOnlineView: row.allow_online_view,
    allowDownload: row.allow_download,
    startsAt,
    expiresAt,
    status: row.status,
    revokedAt,
    revokedBy,
    notes: typeof row.notes === 'string' ? row.notes : null,
    createdAt,
    updatedAt,
    recipients,
  };
}

function parseRecipientRow(row: unknown): SafetyPresentationShareRecipient {
  if (!isPlainObject(row)) {
    throw new SafetyExpertShareDataError('A címzettrekord nem érvényes objektum.');
  }

  return {
    id: assertOutputUuid(row.id, 'id'),
    shareId: assertOutputUuid(row.share_id, 'share_id'),
    partnerId: assertOutputUuid(row.partner_id, 'partner_id'),
    userId: assertOutputUuid(row.user_id, 'user_id'),
    createdAt: assertOutputDate(row.created_at, 'created_at'),
  };
}

/**
 * Lists published partner companies available for presentation sharing.
 */
export async function listShareablePartners(): Promise<ShareablePartner[]> {
  await requireActiveExpert();

  const { data, error } = await supabase
    .from('partners')
    .select('id, name, official_name, status')
    .eq('status', 'published')
    .order('name', { ascending: true });

  if (error) {
    throw mapSupabaseError(error, 'Nem sikerült lekérdezni a partnercégeket.');
  }

  if (!Array.isArray(data)) {
    throw new SafetyExpertShareDataError('A partnercégek listája nem tömb formátumban érkezett.');
  }

  return data.map((row) => {
    if (!isPlainObject(row) || typeof row.name !== 'string' || typeof row.status !== 'string') {
      throw new SafetyExpertShareDataError('Hibás partnercég-rekord a válaszban.');
    }
    return {
      id: assertOutputUuid(row.id, 'id'),
      name: row.name,
      officialName: typeof row.official_name === 'string' ? row.official_name : null,
      status: row.status,
    };
  });
}

/**
 * Lists candidate partner users for a published partner via `list_partner_share_candidate_users` RPC.
 */
export async function listPartnerShareCandidateUsers(
  partnerId: string
): Promise<PartnerShareCandidateUser[]> {
  const cleanPartnerId = assertInputUuid(partnerId, 'partner');
  await requireActiveExpert();

  const { data, error } = await supabase.rpc('list_partner_share_candidate_users', {
    p_partner_id: cleanPartnerId,
  });

  if (error) {
    throw mapSupabaseError(error, 'Nem sikerült lekérdezni a partnerfelhasználókat.');
  }

  if (!Array.isArray(data)) {
    throw new SafetyExpertShareDataError('A partnerfelhasználók listája nem tömb formátumban érkezett.');
  }

  return data.map((row) => {
    if (
      !isPlainObject(row) ||
      typeof row.full_name !== 'string' ||
      typeof row.email !== 'string' ||
      typeof row.member_role !== 'string'
    ) {
      throw new SafetyExpertShareDataError('Hibás partnerfelhasználó-rekord a válaszban.');
    }
    return {
      userId: assertOutputUuid(row.user_id, 'user_id'),
      fullName: row.full_name,
      email: row.email,
      memberRole: row.member_role,
    };
  });
}

/**
 * Lists the expert's own shares (without `version_snapshot`) and attached recipients
 * for a specific presentation via RLS-enforced SELECT queries.
 */
export async function listOwnPresentationShares(
  presentationId: string
): Promise<SafetyPresentationShare[]> {
  const cleanPresentationId = assertInputUuid(presentationId, 'prezentáció');
  await requireActiveExpert();

  const { data: shareRows, error: shareError } = await supabase
    .from('safety_presentation_shares')
    .select(SHARE_SELECT_COLUMNS)
    .eq('presentation_id', cleanPresentationId)
    .order('created_at', { ascending: false });

  if (shareError) {
    throw mapSupabaseError(shareError, 'Nem sikerült lekérdezni a prezentáció megosztásait.');
  }

  if (!Array.isArray(shareRows)) {
    throw new SafetyExpertShareDataError('A megosztások listája nem tömb formátumban érkezett.');
  }

  if (shareRows.length === 0) {
    return [];
  }

  const parsedShares = shareRows.map((row) => parseShareRow(row, []));
  const shareIds = parsedShares.map((s) => s.id);

  const { data: recipientRows, error: recipientError } = await supabase
    .from('safety_presentation_share_recipients')
    .select('id, share_id, partner_id, user_id, created_at')
    .in('share_id', shareIds);

  if (recipientError) {
    throw mapSupabaseError(recipientError, 'Nem sikerült lekérdezni a megosztási címzetteket.');
  }

  if (!Array.isArray(recipientRows)) {
    throw new SafetyExpertShareDataError('A címzettek listája nem tömb formátumban érkezett.');
  }

  const recipientsByShareId = new Map<string, SafetyPresentationShareRecipient[]>();
  for (const row of recipientRows) {
    const rec = parseRecipientRow(row);
    const list = recipientsByShareId.get(rec.shareId) || [];
    list.push(rec);
    recipientsByShareId.set(rec.shareId, list);
  }

  return parsedShares.map((share) => ({
    ...share,
    recipients: recipientsByShareId.get(share.id) || [],
  }));
}

/**
 * Creates a new partner share with an immutable version snapshot via
 * `create_safety_presentation_share` RPC and returns a snapshot-free summary.
 */
export async function createSafetyPresentationShare(
  input: CreateSafetyPresentationShareInput
): Promise<SafetyPresentationShare> {
  const cleanPresentationId = assertInputUuid(input.presentationId, 'prezentáció');
  const cleanPartnerId = assertInputUuid(input.partnerId, 'partner');

  if (
    typeof input.presentationVersion !== 'number' ||
    !Number.isInteger(input.presentationVersion) ||
    input.presentationVersion < 1
  ) {
    throw new SafetyExpertShareValidationError('A megosztandó verziószám csak pozitív egész lehet.');
  }

  if (input.audienceMode !== 'all_partner_users' && input.audienceMode !== 'selected_users') {
    throw new SafetyExpertShareValidationError('Érvénytelen közönségmód.');
  }

  let recipientUserIds: string[] = [];
  if (input.audienceMode === 'selected_users') {
    const rawList = Array.isArray(input.recipientUserIds) ? input.recipientUserIds : [];
    const deduped = new Set<string>();
    for (const id of rawList) {
      deduped.add(assertInputUuid(id, 'címzett'));
    }
    recipientUserIds = Array.from(deduped);
    if (recipientUserIds.length === 0) {
      throw new SafetyExpertShareValidationError(
        'Kijelölt címzettek módnál legalább egy partnerfelhasználót ki kell választani.'
      );
    }
  }

  if (!input.allowOnlineView && !input.allowDownload) {
    throw new SafetyExpertShareValidationError(
      'Legalább az online megtekintést vagy a letöltést engedélyezni kell.'
    );
  }

  const startsAt = input.startsAt?.trim() ? input.startsAt.trim() : new Date().toISOString();
  const startsMs = Date.parse(startsAt);
  if (Number.isNaN(startsMs)) {
    throw new SafetyExpertShareValidationError('Érvénytelen kezdési időpont.');
  }

  let expiresAt: string | null = null;
  if (input.expiresAt && input.expiresAt.trim()) {
    expiresAt = input.expiresAt.trim();
    const expiresMs = Date.parse(expiresAt);
    if (Number.isNaN(expiresMs)) {
      throw new SafetyExpertShareValidationError('Érvénytelen lejárati időpont.');
    }
    if (expiresMs <= startsMs) {
      throw new SafetyExpertShareValidationError(
        'A lejárati időpontnak a kezdési időpont után kell lennie.'
      );
    }
  }

  await requireActiveExpert();

  const { data, error } = await supabase.rpc('create_safety_presentation_share', {
    p_presentation_id: cleanPresentationId,
    p_presentation_version: input.presentationVersion,
    p_partner_id: cleanPartnerId,
    p_audience_mode: input.audienceMode,
    p_recipient_user_ids: recipientUserIds,
    p_allow_online_view: Boolean(input.allowOnlineView),
    p_allow_download: Boolean(input.allowDownload),
    p_starts_at: startsAt,
    p_expires_at: expiresAt,
    p_notes: input.notes?.trim() ? input.notes.trim() : null,
  });

  if (error) {
    throw mapSupabaseError(error, 'A megosztás létrehozása sikertelen.');
  }

  return parseShareRow(data, []);
}

/**
 * Revokes a single share via `revoke_safety_presentation_share` RPC
 * without direct client UPDATE/DELETE on `safety_presentation_shares`.
 */
export async function revokeSafetyPresentationShare(
  shareId: string,
  notes?: string
): Promise<SafetyPresentationShare> {
  const cleanShareId = assertInputUuid(shareId, 'megosztás');
  await requireActiveExpert();

  const { data, error } = await supabase.rpc('revoke_safety_presentation_share', {
    p_share_id: cleanShareId,
    p_notes: notes?.trim() ? notes.trim() : null,
  });

  if (error) {
    throw mapSupabaseError(error, 'A megosztás visszavonása sikertelen.');
  }

  return parseShareRow(data, []);
}

/**
 * Atomically revokes an active share and creates a new active share using the
 * latest saved presentation version via `refresh_safety_presentation_share` RPC.
 */
export async function refreshSafetyPresentationShare(
  shareId: string
): Promise<SafetyPresentationShare> {
  const cleanShareId = assertInputUuid(shareId, 'megosztás');
  await requireActiveExpert();

  const { data, error } = await supabase.rpc('refresh_safety_presentation_share', {
    p_share_id: cleanShareId,
  });

  if (error) {
    throw mapSupabaseError(error, 'A megosztás frissítése sikertelen.');
  }

  return parseShareRow(data, []);
}
