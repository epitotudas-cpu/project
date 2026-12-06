import { supabase } from '../lib/supabase';
import type {
  SafetyPresentation,
  SafetyPresentationSlide,
  SafetyPresentationVersionSnapshot,
} from './safetyPresentationsService';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface PartnerSharedPresentation {
  shareId: string;
  partnerId: string;
  presentationVersion: number;
  presentationTitle: string;
  allowOnlineView: boolean;
  allowDownload: boolean;
  startsAt: string;
  expiresAt: string | null;
  createdAt: string;
}

export interface PartnerSharedPresentationView {
  shareId: string;
  partnerId: string;
  presentationVersion: number;
  allowOnlineView: boolean;
  allowDownload: boolean;
  startsAt: string;
  expiresAt: string | null;
  versionSnapshot: SafetyPresentationVersionSnapshot;
}

export class SafetyPartnerPresentationAuthError extends Error {
  constructor(
    message = 'Hitelesített partneri munkamenet szükséges a megosztott prezentációk megtekintéséhez.'
  ) {
    super(message);
    this.name = 'SafetyPartnerPresentationAuthError';
  }
}

export class SafetyPartnerPresentationPermissionError extends Error {
  constructor(
    message = 'Nincs jogosultság a megosztott prezentáció online megtekintéséhez.'
  ) {
    super(message);
    this.name = 'SafetyPartnerPresentationPermissionError';
  }
}

export class SafetyPartnerPresentationRpcError extends Error {
  constructor(message = 'Nem sikerült lekérdezni a megosztott prezentációkat.') {
    super(message);
    this.name = 'SafetyPartnerPresentationRpcError';
  }
}

export class SafetyPartnerPresentationDataError extends Error {
  constructor(message = 'A szerver érvénytelen formátumú prezentációmegosztási adatot adott vissza.') {
    super(message);
    this.name = 'SafetyPartnerPresentationDataError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertValidUuid(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !UUID_RE.test(value.trim())) {
    throw new SafetyPartnerPresentationDataError(
      `Érvénytelen vagy hiányzó UUID a(z) "${fieldName}" mezőben.`
    );
  }
  return value.trim();
}

function assertValidDateString(value: unknown, fieldName: string): string {
  if (typeof value !== 'string' || !value.trim() || Number.isNaN(Date.parse(value))) {
    throw new SafetyPartnerPresentationDataError(
      `Érvénytelen dátumérték a(z) "${fieldName}" mezőben.`
    );
  }
  return value;
}

function parsePartnerSharedPresentationRow(row: unknown, index: number): PartnerSharedPresentation {
  if (!isPlainObject(row)) {
    throw new SafetyPartnerPresentationDataError(
      `A(z) ${index + 1}. megosztási rekord nem érvényes objektum.`
    );
  }

  const shareId = assertValidUuid(row.share_id, 'share_id');
  const partnerId = assertValidUuid(row.partner_id, 'partner_id');

  const rawVersion = row.presentation_version;
  if (
    typeof rawVersion !== 'number' ||
    !Number.isInteger(rawVersion) ||
    rawVersion < 1
  ) {
    throw new SafetyPartnerPresentationDataError(
      'Érvénytelen verziószám a "presentation_version" mezőben.'
    );
  }

  const rawTitle = row.presentation_title;
  if (typeof rawTitle !== 'string' || !rawTitle.trim()) {
    throw new SafetyPartnerPresentationDataError(
      'Hiányzó vagy érvénytelen cím a "presentation_title" mezőben.'
    );
  }

  if (typeof row.allow_online_view !== 'boolean') {
    throw new SafetyPartnerPresentationDataError(
      'Hiányzó vagy érvénytelen logikai érték az "allow_online_view" mezőben.'
    );
  }

  if (typeof row.allow_download !== 'boolean') {
    throw new SafetyPartnerPresentationDataError(
      'Hiányzó vagy érvénytelen logikai érték az "allow_download" mezőben.'
    );
  }

  const startsAt = assertValidDateString(row.starts_at, 'starts_at');
  const expiresAt =
    row.expires_at === null || row.expires_at === undefined
      ? row.expires_at === null
        ? null
        : (() => {
            throw new SafetyPartnerPresentationDataError(
              'Hiányzó "expires_at" mező (null vagy érvényes dátum szükséges).'
            );
          })()
      : assertValidDateString(row.expires_at, 'expires_at');
  const createdAt = assertValidDateString(row.created_at, 'created_at');

  return {
    shareId,
    partnerId,
    presentationVersion: rawVersion,
    presentationTitle: rawTitle.trim(),
    allowOnlineView: row.allow_online_view,
    allowDownload: row.allow_download,
    startsAt,
    expiresAt,
    createdAt,
  };
}

/**
 * Lists active, authorized presentation shares for the authenticated partner user
 * exclusively via the server-side `list_partner_shared_presentations` RPC.
 *
 * Validation policy:
 * - Never queries `safety_presentation_shares` directly or requests `version_snapshot`.
 * - Rejects malformed rows (invalid UUID, version, boolean, or date) with
 *   `SafetyPartnerPresentationDataError` rather than returning partial/corrupt records.
 * - Returns `[]` when the user has no active shares.
 */
export async function listPartnerSharedPresentations(): Promise<PartnerSharedPresentation[]> {
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user?.id) {
    throw new SafetyPartnerPresentationAuthError();
  }

  const { data, error } = await supabase.rpc('list_partner_shared_presentations');

  if (error) {
    const msg = error.message || '';
    if (
      error.code === '42501' ||
      /munkamenet|hitelesített|permission|not authorized|unauthorized|jwt/i.test(msg)
    ) {
      throw new SafetyPartnerPresentationAuthError(
        msg || 'Nincs jogosultság a megosztott prezentációk lekérdezéséhez.'
      );
    }
    throw new SafetyPartnerPresentationRpcError(
      msg || 'Adatbázis- vagy RPC-hiba a megosztott prezentációk lekérdezésekor.'
    );
  }

  if (!Array.isArray(data)) {
    throw new SafetyPartnerPresentationDataError(
      'A megosztott prezentációk listája nem tömb formátumban érkezett.'
    );
  }

  return data.map((row, idx) => parsePartnerSharedPresentationRow(row, idx));
}

function parseVersionSnapshot(rawSnapshot: unknown): SafetyPresentationVersionSnapshot {
  if (!isPlainObject(rawSnapshot)) {
    throw new SafetyPartnerPresentationDataError(
      'A megosztott prezentáció verzió-snapshotja érvénytelen vagy hiányzik.'
    );
  }

  const rawPres = rawSnapshot.presentation;
  if (
    !isPlainObject(rawPres) ||
    typeof rawPres.id !== 'string' ||
    !rawPres.id.trim() ||
    typeof rawPres.title !== 'string' ||
    !rawPres.title.trim()
  ) {
    throw new SafetyPartnerPresentationDataError(
      'A megosztott prezentáció snapshotjának "presentation" metaadatai hibásak vagy hiányoznak.'
    );
  }

  const rawSlides = rawSnapshot.slides;
  if (!Array.isArray(rawSlides)) {
    throw new SafetyPartnerPresentationDataError(
      'A megosztott prezentáció snapshotjának "slides" mezője nem tömb.'
    );
  }

  for (let i = 0; i < rawSlides.length; i += 1) {
    const slide = rawSlides[i];
    if (
      !isPlainObject(slide) ||
      typeof slide.title !== 'string' ||
      typeof slide.layout_type !== 'string' ||
      typeof slide.position !== 'number' ||
      !Number.isInteger(slide.position) ||
      slide.position < 1 ||
      !Array.isArray(slide.blocks)
    ) {
      throw new SafetyPartnerPresentationDataError(
        `A snapshot ${i + 1}. diájának szerkezete vagy "blocks" tömbje érvénytelen.`
      );
    }

    for (let j = 0; j < slide.blocks.length; j += 1) {
      const block = slide.blocks[j];
      if (!isPlainObject(block) || typeof block.type !== 'string' || !block.type.trim()) {
        throw new SafetyPartnerPresentationDataError(
          `A snapshot ${i + 1}. diájának ${j + 1}. blokkja érvénytelen.`
        );
      }
    }
  }

  return {
    presentation: rawPres as unknown as SafetyPresentation,
    slides: rawSlides as unknown as SafetyPresentationSlide[],
  };
}

function parsePartnerSharedPresentationView(payload: unknown): PartnerSharedPresentationView {
  if (!isPlainObject(payload)) {
    throw new SafetyPartnerPresentationDataError(
      'A megosztott prezentáció nézeti válasza nem érvényes objektum.'
    );
  }

  const shareId = assertValidUuid(payload.share_id, 'share_id');
  const partnerId = assertValidUuid(payload.partner_id, 'partner_id');

  const rawVersion = payload.presentation_version;
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
    throw new SafetyPartnerPresentationDataError(
      'Érvénytelen verziószám a "presentation_version" mezőben.'
    );
  }

  if (typeof payload.allow_online_view !== 'boolean') {
    throw new SafetyPartnerPresentationDataError(
      'Hiányzó vagy érvénytelen logikai érték az "allow_online_view" mezőben.'
    );
  }

  if (typeof payload.allow_download !== 'boolean') {
    throw new SafetyPartnerPresentationDataError(
      'Hiányzó vagy érvénytelen logikai érték az "allow_download" mezőben.'
    );
  }

  const startsAt = assertValidDateString(payload.starts_at, 'starts_at');
  const expiresAt =
    payload.expires_at === null || payload.expires_at === undefined
      ? payload.expires_at === null
        ? null
        : (() => {
            throw new SafetyPartnerPresentationDataError(
              'Hiányzó "expires_at" mező (null vagy érvényes dátum szükséges).'
            );
          })()
      : assertValidDateString(payload.expires_at, 'expires_at');

  const versionSnapshot = parseVersionSnapshot(payload.version_snapshot);

  return {
    shareId,
    partnerId,
    presentationVersion: rawVersion,
    allowOnlineView: payload.allow_online_view,
    allowDownload: payload.allow_download,
    startsAt,
    expiresAt,
    versionSnapshot,
  };
}

/**
 * Loads the immutable shared presentation snapshot for online playback
 * exclusively via the server-side `get_partner_shared_presentation_view` RPC.
 */
export async function getPartnerSharedPresentationView(
  shareId: string
): Promise<PartnerSharedPresentationView> {
  const cleanShareId = (shareId || '').trim();
  if (!cleanShareId || !UUID_RE.test(cleanShareId)) {
    throw new SafetyPartnerPresentationDataError('Érvénytelen megosztás-azonosító.');
  }

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user?.id) {
    throw new SafetyPartnerPresentationAuthError();
  }

  const { data, error } = await supabase.rpc('get_partner_shared_presentation_view', {
    p_share_id: cleanShareId,
  });

  if (error) {
    const msg = error.message || '';
    if (/munkamenet|hitelesített|jwt/i.test(msg)) {
      throw new SafetyPartnerPresentationAuthError(msg);
    }
    if (
      error.code === '42501' ||
      /nem érhető el|lejárt|visszavont|nincs engedélyezve|permission|not authorized|unauthorized/i.test(
        msg
      )
    ) {
      throw new SafetyPartnerPresentationPermissionError(
        msg || 'Nincs jogosultság a megosztott prezentáció online megtekintéséhez.'
      );
    }
    throw new SafetyPartnerPresentationRpcError(
      msg || 'Adatbázis- vagy RPC-hiba a megosztott prezentáció lekérdezésekor.'
    );
  }

  const view = parsePartnerSharedPresentationView(data);

  // Secondary client-side guard (authoritative enforcement is in the SQL RPC)
  if (!view.allowOnlineView) {
    throw new SafetyPartnerPresentationPermissionError(
      'Ehhez a megosztott prezentációhoz az online megtekintés nincs engedélyezve.'
    );
  }

  return view;
}
