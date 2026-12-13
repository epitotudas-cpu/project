import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  areAllRegisteredAttendeesVerified,
  classifyTrainingAttendeeGroup,
} from './safetyPdfExporter';

describe('Phase 2 partneradmin document upload permissions & contracts', () => {
  const migrationSql = readFileSync(
    resolve(
      process.cwd(),
      'supabase/migrations/20261213093000_phase6_partner_admin_document_upload.sql'
    ),
    'utf8'
  );
  const blockManualMigrationSql = readFileSync(
    resolve(
      process.cwd(),
      'supabase/migrations/20261213103000_phase6_block_manual_registered_present.sql'
    ),
    'utf8'
  );
  const edgeFnCode = readFileSync(
    resolve(process.cwd(), 'supabase/functions/safety-training-documents/index.ts'),
    'utf8'
  );

  it('SQL finalize_verified_training_document_upload restricts partneradmin to own non-closed events and attendance doc types', () => {
    expect(migrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.finalize_verified_training_document_upload(p_intent_id uuid)'
    );
    expect(migrationSql).toContain('public.can_partner_admin_view_training_event(v_ev.id, v_ev.partner_id)');
    expect(migrationSql).toContain(
      "v_intent.document_type IN ('attendance_sheet_pdf', 'signed_attendance_scan')"
    );
    expect(migrationSql).toContain("v_ev.status IN ('scheduled', 'in_progress', 'completed')");
    expect(migrationSql).toContain("IF v_ev.status = 'closed' THEN");
    expect(migrationSql).toContain('IF NOT (v_is_admin OR v_is_owner_expert) THEN');
    expect(migrationSql).toContain("d.delete_status = 'active'");
    expect(migrationSql).toContain('észrevétlen felülírás nem engedélyezett');
  });

  it('Edge Function create-upload-url enforces partneradmin role via RPC, doc type allowlist, open status check, and 409 overwrite guard', () => {
    expect(edgeFnCode).toContain('can_partner_admin_view_training_event');
    expect(edgeFnCode).toContain("['scheduled', 'in_progress', 'completed'].includes(event.status)");
    expect(edgeFnCode).toContain("['attendance_sheet_pdf', 'signed_attendance_scan'].includes(documentType)");
    expect(edgeFnCode).toContain("event.status === 'closed'");
    expect(edgeFnCode).toContain("event.status === 'cancelled'");
    expect(edgeFnCode).toContain('reply(cors, 409');
  });

  it('handles all 3 attendee group compositions correctly for Phase 2 document rules', () => {
    const registeredOnly = [
      {
        userId: 'u-1',
        attendanceStatus: 'present' as const,
        verificationMethod: 'qr_token' as const,
      },
      { userId: 'u-2', attendanceStatus: 'absent' as const },
    ];
    expect(classifyTrainingAttendeeGroup(registeredOnly)).toBe('registered_only');
    expect(areAllRegisteredAttendeesVerified(registeredOnly)).toBe(true);

    const registeredIncomplete = [
      { userId: 'u-1', attendanceStatus: 'present' as const },
      { userId: 'u-2', attendanceStatus: 'invited' as const },
    ];
    expect(classifyTrainingAttendeeGroup(registeredIncomplete)).toBe('registered_only');
    expect(areAllRegisteredAttendeesVerified(registeredIncomplete)).toBe(false);

    const mixed = [
      { userId: 'u-1', attendanceStatus: 'present' as const },
      { userId: null, attendanceStatus: 'present' as const },
    ];
    expect(classifyTrainingAttendeeGroup(mixed)).toBe('mixed');

    const externalOnly = [
      { userId: null, attendanceStatus: 'present' as const },
      { userId: null, attendanceStatus: 'invited' as const },
    ];
    expect(classifyTrainingAttendeeGroup(externalOnly)).toBe('external_only');
    expect(areAllRegisteredAttendeesVerified(externalOnly)).toBe(false);
  });

  it('SQL guard_safety_training_child_write blocks manual present for registered users while keeping qr_checkin and external paper flow', () => {
    expect(blockManualMigrationSql).toContain(
      'CREATE OR REPLACE FUNCTION public.guard_safety_training_child_write()'
    );
    expect(blockManualMigrationSql).toContain("AND op_type = 'qr_checkin'");
    expect(blockManualMigrationSql).toContain('AND NEW.user_id IS NOT NULL');
    expect(blockManualMigrationSql).toContain("AND NEW.attendance_status = 'present'");
    expect(blockManualMigrationSql).toContain(
      'Regisztrált dolgozó jelenléte kizárólag hitelesített QR-beváltással igazolható.'
    );
    expect(blockManualMigrationSql).toContain("NEW.verification_method := 'qr_token'");
  });

  it('rejects auto-archive eligibility when any registered attendee is present without qr_token', () => {
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u-1', attendanceStatus: 'present', verificationMethod: 'manual' },
      ])
    ).toBe(false);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u-1', attendanceStatus: 'present', verificationMethod: 'qr_token' },
        { userId: 'u-2', attendanceStatus: 'present', verificationMethod: null },
      ])
    ).toBe(false);
    expect(
      areAllRegisteredAttendeesVerified([
        { userId: 'u-1', attendanceStatus: 'present', verificationMethod: 'qr_token' },
        { userId: 'u-2', attendanceStatus: 'absent' },
      ])
    ).toBe(true);
  });
});
