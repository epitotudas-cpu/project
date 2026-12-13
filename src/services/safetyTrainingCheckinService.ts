import { supabase } from '../lib/supabase';
import type { SafetyPresentationVersionSnapshot } from './safetyPresentationsService';

const DEFAULT_SUPABASE_URL = 'https://olmavxcmkvvcebgqxohe.supabase.co';
const DEFAULT_APP_ORIGIN = 'https://www.epitotudas.hu';

export interface SafetyCheckinPreviewResponse {
  valid: boolean;
  requires_auth: boolean;
  event_id: string | null;
  event_title: string | null;
  partner_name: string | null;
  reason: string | null;
}

export interface SafetyCheckinConfirmResponse {
  ok: boolean;
  requires_auth: boolean;
  auth_error: boolean;
  event_id: string | null;
  event_title: string | null;
  partner_name: string | null;
  attendee_full_name: string | null;
  verified_at: string | null;
  reason: string | null;
}

function getSupabaseBaseUrl(): string {
  const envUrl =
    typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_URL : undefined;
  return envUrl && typeof envUrl === 'string' && envUrl.trim()
    ? envUrl.trim().replace(/\/+$/, '')
    : DEFAULT_SUPABASE_URL;
}

function getCheckinAppOrigin(): string {
  if (
    typeof window !== 'undefined' &&
    typeof window.location?.hostname === 'string' &&
    /^(www\.)?epitotudas\.hu$/i.test(window.location.hostname)
  ) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return DEFAULT_APP_ORIGIN;
}

export interface TrainingEventPresentationResult {
  event_id: string;
  partner_id: string;
  title: string;
  status: string;
  held_at: string | null;
  presentation_id: string;
  presentation_version_id: string;
  presentation_version: number;
  presentation_snapshot: SafetyPresentationVersionSnapshot;
}

export interface StartPartnerTrainingEventResult {
  event_id: string;
  status: string;
  held_at: string | null;
}

export interface IssuedAttendeeCheckinToken {
  attendee_id: string;
  event_id: string;
  raw_token: string;
  expires_at: string;
  checkin_url: string;
}

export function buildSafetyTrainingCheckinUrl(rawToken: string): string {
  const cleanToken = rawToken.trim();
  const baseOrigin = getCheckinAppOrigin();
  return `${baseOrigin}/?safety_checkin=1#token=${encodeURIComponent(cleanToken)}`;
}

export async function previewSafetyTrainingCheckinToken(
  token: string
): Promise<SafetyCheckinPreviewResponse> {
  const cleanToken = token.trim();
  const res = await fetch(`${getSupabaseBaseUrl()}/functions/v1/safety-training-checkin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'preview', token: cleanToken }),
  });

  const data = (await res.json().catch(() => null)) as SafetyCheckinPreviewResponse | null;
  if (!data) {
    throw new Error('A jelenléti kód ellenőrzése sikertelen.');
  }
  return data;
}

export async function confirmSafetyTrainingCheckinToken(
  token: string,
  accessToken?: string | null
): Promise<SafetyCheckinConfirmResponse> {
  const cleanToken = token.trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken && accessToken.trim()) {
    headers.Authorization = `Bearer ${accessToken.trim()}`;
  }

  const res = await fetch(`${getSupabaseBaseUrl()}/functions/v1/safety-training-checkin`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ action: 'confirm', token: cleanToken }),
  });

  const data = (await res.json().catch(() => null)) as SafetyCheckinConfirmResponse | null;
  if (!data) {
    throw new Error('A jelenlét rögzítése sikertelen.');
  }
  return data;
}

export async function getPartnerTrainingEventPresentation(
  eventId: string
): Promise<TrainingEventPresentationResult> {
  const { data, error } = await supabase.rpc('get_partner_training_event_presentation', {
    p_event_id: eventId,
  });

  if (error) {
    throw new Error(error.message || 'Nem sikerült betölteni az oktatási esemény prezentációját.');
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | TrainingEventPresentationResult
    | undefined
    | null;
  if (!row || !row.presentation_snapshot) {
    throw new Error('Az oktatási eseményhez nem található érvényes prezentációs pillanatkép.');
  }

  return row;
}

export async function startPartnerTrainingEvent(
  eventId: string
): Promise<StartPartnerTrainingEventResult> {
  const { data, error } = await supabase.rpc('start_partner_training_event', {
    p_event_id: eventId,
  });

  if (error) {
    throw new Error(error.message || 'Nem sikerült elindítani az oktatási eseményt.');
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | StartPartnerTrainingEventResult
    | undefined
    | null;
  if (!row) {
    throw new Error('Az esemény elindítása nem adott vissza érvényes választ.');
  }

  return row;
}

export async function issueTrainingAttendeeCheckinToken(
  attendeeId: string
): Promise<IssuedAttendeeCheckinToken> {
  const { data, error } = await supabase.rpc('issue_training_attendee_checkin_token', {
    p_attendee_id: attendeeId,
  });

  if (error) {
    throw new Error(error.message || 'Nem sikerült kiadni a QR jelenléti kódot.');
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | {
        attendee_id: string;
        event_id: string;
        raw_token: string;
        expires_at: string;
      }
    | undefined
    | null;

  if (!row || !row.raw_token) {
    throw new Error('A szerver nem adott vissza érvényes QR jelenléti tokent.');
  }

  return {
    ...row,
    checkin_url: buildSafetyTrainingCheckinUrl(row.raw_token),
  };
}
