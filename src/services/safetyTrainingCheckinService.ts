import { supabase } from '../lib/supabase';
import type { SafetyPresentationVersionSnapshot } from './safetyPresentationsService';

const DEFAULT_SUPABASE_URL = 'https://olmavxcmkvvcebgqxohe.supabase.co';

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
  const envUrl =
    typeof import.meta !== 'undefined' ? import.meta.env?.VITE_SUPABASE_URL : undefined;
  const baseUrl =
    envUrl && typeof envUrl === 'string' && envUrl.trim()
      ? envUrl.trim().replace(/\/+$/, '')
      : DEFAULT_SUPABASE_URL;

  return `${baseUrl}/functions/v1/safety-training-checkin#token=${encodeURIComponent(cleanToken)}`;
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
