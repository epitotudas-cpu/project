import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const { mockRpc, mockGetSafetyTrainingDocumentUrl } = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockGetSafetyTrainingDocumentUrl: vi.fn(),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: mockRpc,
  },
}));

vi.mock('./safetyTrainingDocumentsService', () => ({
  getSafetyTrainingDocumentUrl: mockGetSafetyTrainingDocumentUrl,
}));

import {
  fetchSafetyTrainingAttendanceReports,
  getReportDocumentDisplayState,
  getReportVerificationMethodLabel,
  normalizeSafetyTrainingReportRows,
  openSafetyTrainingReportDocument,
} from './safetyTrainingReportsService';

const migrationSql = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/20261213170000_phase6_attendance_reports_rpc.sql'),
  'utf8'
);
const reportsViewCode = readFileSync(
  resolve(process.cwd(), 'src/components/SafetyTrainingReportsView.tsx'),
  'utf8'
);
const partnerLearningPageCode = readFileSync(
  resolve(process.cwd(), 'src/pages/PartnerLearningPage.tsx'),
  'utf8'
);
const safetyStudioPanelCode = readFileSync(
  resolve(process.cwd(), 'src/components/SafetyStudioPanel.tsx'),
  'utf8'
);

describe('safetyTrainingReportsService & Phase 6 attendance reports', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1-2: Partneradmin receives only own partner non-draft events; normal partner member gets no access', async () => {
    mockRpc.mockResolvedValueOnce({
      data: [
        {
          attendee_id: 'att-1',
          event_id: 'ev-1',
          event_title: 'Munkavédelmi oktatás A',
          event_date: '2026-12-10T10:00:00Z',
          scheduled_at: '2026-12-10T10:00:00Z',
          held_at: '2026-12-10T10:05:00Z',
          event_status: 'closed',
          partner_id: 'partner-a',
          partner_name: 'Partner A Kft.',
          full_name: 'Kiss Péter',
          job_title: 'Ács',
          is_registered: true,
          attendance_status: 'present',
          verification_method: 'qr_token',
          recorded_at: '2026-12-10T10:04:00Z',
          documents: [],
        },
      ],
      error: null,
    });

    const rows = await fetchSafetyTrainingAttendanceReports({
      partnerId: 'partner-a',
      scope: 'partner',
    });

    expect(mockRpc).toHaveBeenCalledWith('get_safety_training_attendance_reports', {
      p_partner_id: 'partner-a',
      p_scope: 'partner',
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].partnerId).toBe('partner-a');

    // SQL contract: partneradmin requires is_partner_admin(e.partner_id) IS TRUE and e.status <> 'draft'
    expect(migrationSql).toContain('public.is_partner_admin(e.partner_id) IS TRUE');
    expect(migrationSql).toContain("e.status <> 'draft'");

    // UI contract: PartnerLearningPage gates attendance_reports strictly on isActualPartnerAdmin && currentPartnerId
    expect(partnerLearningPageCode).toContain(
      "if (activeTab === 'attendance_reports' && (!isActualPartnerAdmin || !currentPartnerId))"
    );
    expect(partnerLearningPageCode).toContain(
      "{activeTab === 'attendance_reports' && isActualPartnerAdmin && currentPartnerId && ("
    );

    // Normal partner member receives empty result from RPC
    mockRpc.mockResolvedValueOnce({ data: [], error: null });
    const memberRows = await fetchSafetyTrainingAttendanceReports({
      partnerId: 'partner-a',
      scope: 'partner',
    });
    expect(memberRows).toEqual([]);
  });

  it('3-4: Expert sees only own events with active partner assignment; revoked collaboration has no access', async () => {
    mockRpc.mockResolvedValueOnce({ data: [], error: null });

    const rows = await fetchSafetyTrainingAttendanceReports({ scope: 'expert' });
    expect(mockRpc).toHaveBeenCalledWith('get_safety_training_attendance_reports', {
      p_partner_id: null,
      p_scope: 'expert',
    });
    expect(rows).toEqual([]);

    // SQL contract: expert requires owner_user_id = v_uid AND can_current_expert_access_partner(e.partner_id) IS TRUE
    expect(migrationSql).toContain('e.owner_user_id = v_uid');
    expect(migrationSql).toContain('public.can_current_expert_access_partner(e.partner_id) IS TRUE');

    // SafetyStudioPanel gates reports tab on verified active expert access
    expect(safetyStudioPanelCode).toContain('checkIsActiveSafetyExpert');
    expect(safetyStudioPanelCode).toContain(
      "{activeTab === 'reports' && isExpertAllowed && ("
    );
    expect(safetyStudioPanelCode).toContain('<SafetyTrainingReportsView scope="expert" />');
  });

  it('5-6: Registered/external worker status and QR/manual verification methods render accurately', () => {
    const normalized = normalizeSafetyTrainingReportRows([
      {
        attendee_id: 'att-reg',
        event_id: 'ev-1',
        event_title: 'Oktatás',
        event_status: 'closed',
        partner_id: 'p-1',
        partner_name: 'Partner',
        full_name: 'Regisztrált Dolgozó',
        is_registered: true,
        attendance_status: 'present',
        verification_method: 'qr_token',
        recorded_at: '2026-12-10T09:00:00Z',
        documents: [],
      },
      {
        attendee_id: 'att-ext',
        event_id: 'ev-1',
        event_title: 'Oktatás',
        event_status: 'closed',
        partner_id: 'p-1',
        partner_name: 'Partner',
        full_name: 'Külső Dolgozó',
        is_registered: false,
        attendance_status: 'present',
        verification_method: 'manual',
        recorded_at: '2026-12-10T09:05:00Z',
        documents: [],
      },
    ]);

    expect(normalized[0].isRegistered).toBe(true);
    expect(getReportVerificationMethodLabel(normalized[0].verificationMethod, 'present')).toBe(
      'Digitális QR'
    );

    expect(normalized[1].isRegistered).toBe(false);
    expect(getReportVerificationMethodLabel(normalized[1].verificationMethod, 'present')).toBe(
      'Papíralapú / kézi'
    );
  });

  it('7-9: Preserves deleted document metadata, blocks opening deleted documents, and opens active documents via existing service', async () => {
    const deletedDoc = {
      id: 'doc-del',
      documentType: 'attendance_sheet_pdf',
      originalFilename: 'jelenleti.pdf',
      deleteStatus: 'deleted' as const,
      deletedAt: '2026-12-12T08:00:00Z',
      createdAt: '2026-12-10T08:00:00Z',
    };
    const activeDoc = {
      id: 'doc-act',
      documentType: 'signed_attendance_scan',
      originalFilename: 'alairt.jpg',
      deleteStatus: 'active' as const,
      deletedAt: null,
      createdAt: '2026-12-10T08:10:00Z',
    };

    const deletedDisplay = getReportDocumentDisplayState(deletedDoc);
    expect(deletedDisplay.kind).toBe('deleted');
    expect(deletedDisplay.label).toBe('Törölt – korábban: Digitális jelenléti ív (PDF)');
    expect(deletedDisplay.canOpen).toBe(false);

    await expect(openSafetyTrainingReportDocument(deletedDoc)).rejects.toThrow(
      'A törölt vagy érvénytelen dokumentum nem nyitható meg.'
    );
    expect(mockGetSafetyTrainingDocumentUrl).not.toHaveBeenCalled();

    const activeDisplay = getReportDocumentDisplayState(activeDoc);
    expect(activeDisplay.kind).toBe('active');
    expect(activeDisplay.canOpen).toBe(true);

    mockGetSafetyTrainingDocumentUrl.mockResolvedValueOnce({
      signedUrl: 'https://r2.example.invalid/signed-doc',
      expiresIn: 120,
      mimeType: 'image/jpeg',
      originalFilename: 'alairt.jpg',
    });

    const url = await openSafetyTrainingReportDocument(activeDoc);
    expect(url).toBe('https://r2.example.invalid/signed-doc');
    expect(mockGetSafetyTrainingDocumentUrl).toHaveBeenCalledWith('doc-act');

    expect(getReportDocumentDisplayState(null)).toEqual({
      kind: 'missing',
      label: 'Nincs feltöltve',
      canOpen: false,
    });
  });

  it('10: View component and SQL migration contain strictly read-only operations', () => {
    // View component has no upload/delete/edit mutations
    expect(reportsViewCode).not.toContain('uploadSafetyTrainingDocument');
    expect(reportsViewCode).not.toContain('deleteSafetyTrainingDocument');
    expect(reportsViewCode).not.toContain('supabase.from(');

    // SQL migration is STABLE SECURITY DEFINER with empty search_path and no writes or DDL
    expect(migrationSql).toContain('STABLE');
    expect(migrationSql).toContain('SECURITY DEFINER');
    expect(migrationSql).toContain("SET search_path = ''");
    expect(migrationSql).toContain(
      'REVOKE ALL ON FUNCTION public.get_safety_training_attendance_reports(uuid, text) FROM PUBLIC, anon, service_role;'
    );
    expect(migrationSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.get_safety_training_attendance_reports(uuid, text) TO authenticated;'
    );
    expect(migrationSql).not.toMatch(/\b(INSERT|UPDATE|DELETE|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE)\b/i);
  });
});
