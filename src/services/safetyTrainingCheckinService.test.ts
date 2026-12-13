import { describe, expect, it, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { mockRpc, mockGetUser, mockInvoke } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockGetUser: vi.fn(),
  mockInvoke: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: mockRpc,
    auth: {
      getUser: mockGetUser,
    },
    functions: {
      invoke: mockInvoke,
    },
  },
}));

import {
  buildSafetyTrainingCheckinUrl,
  previewSafetyTrainingCheckinToken,
  confirmSafetyTrainingCheckinToken,
  getPartnerTrainingEventPresentation,
  startPartnerTrainingEvent,
  issueTrainingAttendeeCheckinToken,
} from './safetyTrainingCheckinService';
import {
  getTrainingEventPresentationImageUrl,
  SafetyAssetValidationError,
} from './safetyPresentationAssetsService';
import {
  generateQrCodeMatrix,
  generateQrCodeSvg,
  generateQrCodeDataUrl,
} from '../lib/qrCodeSvg';

const EVENT_ID = '11111111-1111-4111-8111-111111111111';
const ATTENDEE_ID = '22222222-2222-4222-8222-222222222222';
const OWNER_ID = '33333333-3333-4333-8333-333333333333';
const PRES_ID = '44444444-4444-4444-8444-444444444444';

describe('safetyTrainingCheckinService & QR check-in contract', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('builds checkin URL on epitotudas.hu with #token= fragment and never query param', () => {
    const url = buildSafetyTrainingCheckinUrl('abcdef0123456789abcdef0123456789');
    expect(url).toBe(
      'https://www.epitotudas.hu/?safety_checkin=1#token=abcdef0123456789abcdef0123456789'
    );
    expect(url).not.toContain('?token=');
  });

  it('calls safety-training-checkin JSON API for preview and confirm with optional JWT', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    try {
      fetchMock.mockResolvedValueOnce({
        json: async () => ({
          valid: true,
          requires_auth: true,
          event_id: EVENT_ID,
          event_title: 'Munkavédelmi oktatás',
          partner_name: 'Teszt Kft.',
          reason: null,
        }),
      });

      const prev = await previewSafetyTrainingCheckinToken('t'.repeat(32));
      expect(prev.valid).toBe(true);
      expect(prev.requires_auth).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('/functions/v1/safety-training-checkin'),
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        })
      );

      fetchMock.mockResolvedValueOnce({
        json: async () => ({
          ok: true,
          requires_auth: true,
          auth_error: false,
          event_id: EVENT_ID,
          event_title: 'Munkavédelmi oktatás',
          partner_name: 'Teszt Kft.',
          attendee_full_name: 'Minta János',
          verified_at: '2026-12-13T06:00:00Z',
          reason: null,
        }),
      });

      const conf = await confirmSafetyTrainingCheckinToken('t'.repeat(32), 'jwt-123');
      expect(conf.ok).toBe(true);
      expect(conf.attendee_full_name).toBe('Minta János');
      expect(fetchMock).toHaveBeenLastCalledWith(
        expect.stringContaining('/functions/v1/safety-training-checkin'),
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer jwt-123',
          },
        })
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('verifies SafetyTrainingCheckinView keeps token in memory only and handles account mismatch', () => {
    const viewPath = resolve(process.cwd(), 'src/components/SafetyTrainingCheckinView.tsx');
    const viewCode = readFileSync(viewPath, 'utf8');

    expect(viewCode).not.toContain('localStorage');
    expect(viewCode).not.toContain('sessionStorage');
    expect(viewCode).toContain("setToken('')");
    expect(viewCode).toContain('Fiókütközés:');
    expect(viewCode).toContain('Hiányzó vagy lejárt jelenléti kód');
  });

  it('generates deterministic local QR SVG and data URL for long checkin URLs', () => {
    const url = buildSafetyTrainingCheckinUrl('a'.repeat(64));
    const matrix1 = generateQrCodeMatrix(url);
    const matrix2 = generateQrCodeMatrix(url);
    expect(matrix1.size).toBeGreaterThanOrEqual(21);
    expect(Array.from(matrix1.modules)).toEqual(Array.from(matrix2.modules));

    const svg = generateQrCodeSvg(url);
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg).toContain('viewBox=');
    expect(svg).toContain('<path d=');

    const dataUrl = generateQrCodeDataUrl(url);
    expect(dataUrl.startsWith('data:image/svg+xml;utf8,')).toBe(true);
  });

  it('calls get_partner_training_event_presentation RPC and returns snapshot row', async () => {
    const mockRow = {
      event_id: EVENT_ID,
      partner_id: '55555555-5555-4555-8555-555555555555',
      title: 'Tűzvédelmi oktatás',
      status: 'in_progress',
      held_at: '2026-12-11T08:00:00Z',
      presentation_id: PRES_ID,
      presentation_version_id: '66666666-6666-4666-8666-666666666666',
      presentation_version: 2,
      presentation_snapshot: {
        presentation: { id: PRES_ID, title: 'Tűzvédelem' },
        slides: [],
      },
    };
    mockRpc.mockResolvedValueOnce({ data: [mockRow], error: null });

    const res = await getPartnerTrainingEventPresentation(EVENT_ID);
    expect(mockRpc).toHaveBeenCalledWith('get_partner_training_event_presentation', {
      p_event_id: EVENT_ID,
    });
    expect(res.event_id).toBe(EVENT_ID);
    expect(res.presentation_snapshot.presentation.title).toBe('Tűzvédelem');
  });

  it('calls start_partner_training_event RPC and throws on error', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [{ event_id: EVENT_ID, status: 'in_progress', held_at: '2026-12-11T08:00:00Z' }],
      error: null,
    });

    const started = await startPartnerTrainingEvent(EVENT_ID);
    expect(mockRpc).toHaveBeenCalledWith('start_partner_training_event', {
      p_event_id: EVENT_ID,
    });
    expect(started.status).toBe('in_progress');

    mockRpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'Nincs jogosultsága az oktatási esemény elindításához.' },
    });
    await expect(startPartnerTrainingEvent(EVENT_ID)).rejects.toThrow(
      'Nincs jogosultsága az oktatási esemény elindításához.'
    );
  });

  it('issues attendee QR token and builds fragment URL', async () => {
    const rawToken = 'f'.repeat(64);
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          attendee_id: ATTENDEE_ID,
          event_id: EVENT_ID,
          raw_token: rawToken,
          expires_at: '2026-12-11T12:00:00Z',
        },
      ],
      error: null,
    });

    const issued = await issueTrainingAttendeeCheckinToken(ATTENDEE_ID);
    expect(mockRpc).toHaveBeenCalledWith('issue_training_attendee_checkin_token', {
      p_attendee_id: ATTENDEE_ID,
    });
    expect(issued.raw_token).toBe(rawToken);
    expect(issued.checkin_url).toContain(`#token=${rawToken}`);
  });

  it('requests training_event signed R2 URL and rejects invalid eventId', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: OWNER_ID } }, error: null });
    await expect(
      getTrainingEventPresentationImageUrl(`${OWNER_ID}/${PRES_ID}/slide.png`, 'bad-id')
    ).rejects.toBeInstanceOf(SafetyAssetValidationError);

    mockInvoke.mockResolvedValueOnce({
      data: { success: true, signed_url: 'https://r2.example/signed.png', expires_in: 60 },
      error: null,
    });

    const signed = await getTrainingEventPresentationImageUrl(
      `${OWNER_ID}/${PRES_ID}/slide.png`,
      EVENT_ID
    );
    expect(mockInvoke).toHaveBeenCalledWith('safety-presentation-images', {
      body: {
        action: 'create-read-url',
        mode: 'training_event',
        object_key: `${OWNER_ID}/${PRES_ID}/slide.png`,
        event_id: EVENT_ID,
      },
    });
    expect(signed.signedUrl).toBe('https://r2.example/signed.png');
  });

  it('verifies SQL migration static security & locking invariants', () => {
    const sqlPath = resolve(
      process.cwd(),
      'supabase/migrations/20261211051500_phase6_partner_presentation_and_checkin.sql'
    );
    const sql = readFileSync(sqlPath, 'utf8');

    // Preserves all existing op_types + adds event_start and qr_checkin
    for (const op of [
      "'close'::text",
      "'correct'::text",
      "'upload'::text",
      "'doc_delete'::text",
      "'assignment_write'::text",
      "'event_start'::text",
      "'qr_checkin'::text",
      "'token_issue'::text",
    ]) {
      expect(sql).toContain(op);
    }

    // QR redemption sets recorded_by := NULL and never uses auth.uid() or user_id as recorded_by
    expect(sql).toContain('NEW.recorded_by := NULL;');
    expect(sql).toContain("NEW.verification_method := 'qr_token';");

    // Manual status change clears all 5 token fields including checkin_token_used_at
    expect(sql).toContain('NEW.checkin_token_hash := NULL;');
    expect(sql).toContain('NEW.checkin_token_issued_by := NULL;');
    expect(sql).toContain('NEW.checkin_token_issued_at := NULL;');
    expect(sql).toContain('NEW.checkin_token_expires_at := NULL;');
    expect(sql).toContain('NEW.checkin_token_used_at := NULL;');

    // Direct UPDATE without status change preserves OLD token fields
    expect(sql).toContain('NEW.checkin_token_hash := OLD.checkin_token_hash;');
    expect(sql).toContain('NEW.checkin_token_issued_by := OLD.checkin_token_issued_by;');
    expect(sql).toContain('NEW.checkin_token_issued_at := OLD.checkin_token_issued_at;');
    expect(sql).toContain('NEW.checkin_token_expires_at := OLD.checkin_token_expires_at;');
    expect(sql).toContain('NEW.checkin_token_used_at := OLD.checkin_token_used_at;');

    // Audit includes old_checkin_token_issued_at and old_checkin_token_expires_at
    expect(sql).toContain("'old_checkin_token_issued_at', OLD.checkin_token_issued_at");
    expect(sql).toContain("'old_checkin_token_expires_at', OLD.checkin_token_expires_at");

    // authenticated-only RPCs explicitly revoke service_role
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.get_partner_training_event_presentation(uuid) FROM PUBLIC, anon, service_role;'
    );
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.start_partner_training_event(uuid) FROM PUBLIC, anon, service_role;'
    );
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.issue_training_attendee_checkin_token(uuid) FROM PUBLIC, anon, service_role;'
    );

    // service_role-only privileges for preview & verify RPCs
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.preview_training_attendee_checkin_token(text) FROM PUBLIC, anon, authenticated;'
    );
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.preview_training_attendee_checkin_token(text) TO service_role;'
    );
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.verify_training_attendee_checkin_token(text) FROM PUBLIC, anon, authenticated;'
    );
    expect(sql).toContain(
      'GRANT EXECUTE ON FUNCTION public.verify_training_attendee_checkin_token(text) TO service_role;'
    );

    // Unified lock order matching direct UPDATE + guard trigger:
    // safety_training_attendees FOR UPDATE before safety_training_events FOR UPDATE
    const issueIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.issue_training_attendee_checkin_token');
    const previewIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.preview_training_attendee_checkin_token');
    const verifyIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.verify_training_attendee_checkin_token');
    const correctIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.correct_closed_training_attendee');
    const issueBody = sql.slice(issueIdx, previewIdx);
    const verifyBody = sql.slice(verifyIdx, correctIdx);
    const correctBody = sql.slice(correctIdx);

    expect(issueBody.indexOf('FROM public.safety_training_attendees a')).toBeLessThan(
      issueBody.indexOf('FROM public.safety_training_events e')
    );
    expect(verifyBody.indexOf('FROM public.safety_training_attendees a')).toBeLessThan(
      verifyBody.indexOf('FROM public.safety_training_events e')
    );
    expect(correctBody.indexOf('FROM public.safety_training_attendees')).toBeLessThan(
      correctBody.indexOf('FROM public.safety_training_events')
    );

    // Cleanup of all 3 new safety_training_internal_ops records after UPDATE (aliased to avoid OUT param ambiguity)
    expect(sql).toContain(
      "DELETE FROM public.safety_training_internal_ops AS ops\n  WHERE ops.txid = v_txid AND ops.event_id = v_event.id AND ops.op_type = 'event_start';"
    );
    expect(sql).toContain(
      "DELETE FROM public.safety_training_internal_ops AS ops\n  WHERE ops.txid = v_txid AND ops.event_id = v_event.id AND ops.op_type = 'token_issue';"
    );
    expect(sql).toContain(
      "DELETE FROM public.safety_training_internal_ops AS ops\n  WHERE ops.txid = v_txid AND ops.event_id = v_event.id AND ops.op_type = 'qr_checkin';"
    );
    expect(sql).toContain(
      'REVOKE ALL ON FUNCTION public.correct_closed_training_attendee(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, service_role;'
    );

    // correct_closed_training_attendee explicit audit preserves QR provenance fields (no raw token/hash)
    for (const field of [
      "'old_verification_method', v_old.verification_method",
      "'new_verification_method', v_new.verification_method",
      "'old_recorded_by', v_old.recorded_by",
      "'new_recorded_by', v_new.recorded_by",
      "'old_recorded_at', v_old.recorded_at",
      "'new_recorded_at', v_new.recorded_at",
      "'old_checkin_token_issued_by', v_old.checkin_token_issued_by",
      "'old_checkin_token_issued_at', v_old.checkin_token_issued_at",
      "'old_checkin_token_expires_at', v_old.checkin_token_expires_at",
      "'old_checkin_token_used_at', v_old.checkin_token_used_at",
    ]) {
      expect(correctBody).toContain(field);
    }
    expect(correctBody).not.toContain('checkin_token_hash');

    // start_partner_training_event must qualify held_at and event_id to avoid PL/pgSQL OUT param ambiguity (42702)
    expect(sql).toContain('held_at = COALESCE(ste.held_at, clock_timestamp())');
    expect(sql).not.toContain('COALESCE(held_at,');
  });

  it('verifies safety-training-checkin Edge Function security headers and fragment handling', () => {
    const fnPath = resolve(
      process.cwd(),
      'supabase/functions/safety-training-checkin/index.ts'
    );
    const fnCode = readFileSync(fnPath, 'utf8');

    expect(fnCode).toContain('no-store');
    expect(fnCode).toContain('no-referrer');
    expect(fnCode).toContain('window.location.hash');
    expect(fnCode).toContain('window.history.replaceState');
    expect(fnCode).toContain("action === 'preview'");
    expect(fnCode).toContain("action === 'confirm'");
    expect(fnCode).toContain("adminClient.rpc('preview_training_attendee_checkin_token'");
    expect(fnCode).toContain("adminClient.rpc('verify_training_attendee_checkin_token'");
    expect(fnCode).toContain('userClient.auth.getUser()');
    expect(fnCode).toContain('p_caller_user_id: verifiedCallerUserId');
    expect(fnCode).toContain('requires_auth');
    expect(fnCode).toContain('attendee_full_name: row.ok ? (row.attendee_full_name ?? null) : null');
    expect(fnCode).not.toContain('body.user_id');
    expect(fnCode).not.toContain('localStorage');
    expect(fnCode).not.toContain('sessionStorage');
    // Account switch & success cleanup clear token/credentials from memory
    expect(fnCode).toContain('switchAccountBtn');
    expect(fnCode).toContain("accessToken = ''");
    expect(fnCode).toContain("loginPasswordInput.value = ''");
    expect(fnCode).toContain('verifiedCallerUserId\n        ? 403\n        : 401');
  });

  it('verifies registered attendee QR auth SQL migration invariants', () => {
    const sqlPath = resolve(
      process.cwd(),
      'supabase/migrations/20261212124500_phase6_registered_attendee_qr_auth.sql'
    );
    const sql = readFileSync(sqlPath, 'utf8');

    // Trigger enforces registered recorded_by = OLD.user_id, external recorded_by = NULL, and user_id immutability
    expect(sql).toContain('OR NEW.user_id IS DISTINCT FROM OLD.user_id');
    expect(sql).toContain('NEW.user_id := OLD.user_id;');
    expect(sql).toContain('IF OLD.user_id IS NOT NULL THEN');
    expect(sql).toContain('IF NEW.recorded_by IS DISTINCT FROM OLD.user_id THEN');
    expect(sql).toContain('NEW.recorded_by := NULL;');

    // Old 1-arg RPC signatures dropped before creating updated signatures
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.preview_training_attendee_checkin_token(text);');
    expect(sql).toContain('DROP FUNCTION IF EXISTS public.verify_training_attendee_checkin_token(text);');

    // Preview returns requires_auth without attendee full_name
    const previewIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.preview_training_attendee_checkin_token');
    const verifyIdx = sql.indexOf('CREATE OR REPLACE FUNCTION public.verify_training_attendee_checkin_token');
    const previewBody = sql.slice(previewIdx, verifyIdx);
    const verifyBody = sql.slice(verifyIdx);

    expect(previewBody).toContain('requires_auth boolean');
    expect(previewBody).not.toContain('full_name');

    // Verify checks p_caller_user_id = v_attendee.user_id under FOR UPDATE and returns full_name only on success
    expect(verifyBody).toContain('p_caller_user_id uuid DEFAULT NULL');
    expect(verifyBody).toContain('IF p_caller_user_id IS NULL THEN');
    expect(verifyBody).toContain('IF p_caller_user_id IS DISTINCT FROM v_attendee.user_id THEN');
    // Failed auth returns BEFORE INSERT INTO safety_training_internal_ops / UPDATE (preserves single-use token)
    expect(verifyBody.indexOf('IF p_caller_user_id IS DISTINCT FROM v_attendee.user_id THEN')).toBeLessThan(
      verifyBody.indexOf('INSERT INTO public.safety_training_internal_ops')
    );
    // Single-use check preserved
    expect(verifyBody).toContain('IF v_attendee.checkin_token_used_at IS NOT NULL THEN');
    // External attendee (user_id IS NULL) skips user_id check and sets recorded_by = NULL
    expect(verifyBody).toContain('recorded_by = CASE WHEN v_attendee.user_id IS NOT NULL THEN p_caller_user_id ELSE NULL END');
    expect(verifyBody).toContain('v_attendee.full_name');
    expect(verifyBody).toContain(
      'REVOKE ALL ON FUNCTION public.verify_training_attendee_checkin_token(text, uuid) FROM PUBLIC, anon, authenticated;'
    );
    expect(verifyBody).toContain(
      'GRANT EXECUTE ON FUNCTION public.verify_training_attendee_checkin_token(text, uuid) TO service_role;'
    );
  });
});
