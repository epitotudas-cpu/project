import { describe, it, expect, vi, beforeEach } from 'vitest';

const { rpcMock, invokeMock, getSessionMock, fromMock, logAuditActionMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  invokeMock: vi.fn(),
  getSessionMock: vi.fn().mockResolvedValue({ data: { session: { user: { id: 'admin-1' } } } }),
  fromMock: vi.fn(),
  logAuditActionMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../lib/supabase', () => ({
  supabase: {
    rpc: rpcMock,
    from: fromMock,
    auth: {
      getSession: getSessionMock,
    },
    functions: {
      invoke: invokeMock,
    },
  },
}));

vi.mock('./auditLogService', () => ({
  logAuditAction: logAuditActionMock,
}));

import { createInvitation, sendInvitationEmail, getInvitationInfo, acceptInvitation } from './partnerInvitationService';

describe('partnerInvitationService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects invalid email addresses in createInvitation', async () => {
    await expect(createInvitation({ email: 'nem-email' })).rejects.toThrow(
      'érvényes e-mail-címet'
    );
  });

  it('creates invitation via create_partner_invitation RPC when email is not yet registered', async () => {
    rpcMock.mockImplementation((fnName: string) => {
      if (fnName === 'check_email_exists') {
        return Promise.resolve({ data: false, error: null });
      }
      if (fnName === 'create_partner_invitation') {
        return Promise.resolve({
          data: {
            id: 'inv-1',
            email: 'uj@partner.hu',
            code: 'ET-INV-12345',
            status: 'active',
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const inv = await createInvitation({
      email: 'UJ@PARTNER.HU',
      organizationName: 'Új Partner Kft.',
    });

    expect(inv.code).toBe('ET-INV-12345');
    expect(rpcMock).toHaveBeenCalledWith(
      'create_partner_invitation',
      expect.objectContaining({ p_email: 'uj@partner.hu' })
    );
  });

  it('validates invitation info via get_invitation_by_code RPC', async () => {
    rpcMock.mockResolvedValue({
      data: { valid: true, organization_name: 'Minta Kft.', email: 'a@b.hu' },
      error: null,
    });

    const info = await getInvitationInfo('et-inv-12345');
    expect(info.valid).toBe(true);
    expect(rpcMock).toHaveBeenCalledWith('get_partner_invitation_info', {
      invite_code: 'ET-INV-12345',
    });
  });

  it('returns error details when sendInvitationEmail Edge Function fails', async () => {
    invokeMock.mockResolvedValue({
      data: null,
      error: { message: 'RESEND_API_KEY missing' },
    });

    const res = await sendInvitationEmail(
      {
        id: 'inv-1',
        partner_id: null,
        email: 'a@b.hu',
        code: 'ET-INV-12345',
        status: 'active',
        expires_at: '2026-12-01T00:00:00Z',
        created_at: '2026-11-14T00:00:00Z',
      },
      'Teszt Név'
    );

    expect(res.success).toBe(false);
    expect(res.error).toContain('RESEND_API_KEY missing');
  });

  it('normalizes invite code and passes null org_payload in acceptInvitation', async () => {
    rpcMock.mockResolvedValue({
      data: {
        success: true,
        partner_id: 'partner-1',
        assigned_role: 'member',
        message: 'Sikeres csatlakozás a szervezetükhöz!',
      },
      error: null,
    });

    const result = await acceptInvitation('  et-inv-999  ');

    expect(rpcMock).toHaveBeenCalledWith('accept_partner_invitation', {
      invite_code: 'ET-INV-999',
      org_payload: null,
    });
    expect(result).toEqual({
      success: true,
      partner_id: 'partner-1',
      assigned_role: 'member',
      message: 'Sikeres csatlakozás a szervezetükhöz!',
    });
  });

  it('forwards org_payload when onboarding a new organization via acceptInvitation', async () => {
    rpcMock.mockResolvedValue({
      data: {
        success: true,
        partner_id: 'school-1',
        assigned_role: 'owner',
        message: 'Sikeres csatlakozás a szervezetükhöz!',
      },
      error: null,
    });

    const orgPayload = { name: 'Teszt Iskola', category: 'iskola' };
    const result = await acceptInvitation('et-inv-school', orgPayload);

    expect(rpcMock).toHaveBeenCalledWith('accept_partner_invitation', {
      invite_code: 'ET-INV-SCHOOL',
      org_payload: orgPayload,
    });
    expect(result.assigned_role).toBe('owner');
    expect(result.partner_id).toBe('school-1');
  });

  it('throws an Error when accept_partner_invitation RPC fails', async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: { message: 'A megadott meghívókód érvénytelen, lejárt vagy már felhasználták.' },
    });

    await expect(acceptInvitation('ET-INV-BAD')).rejects.toThrow(
      'A megadott meghívókód érvénytelen, lejárt vagy már felhasználták.'
    );
  });

  it('passes existing partnerId and skips check_email_exists when allowExistingUser is true', async () => {
    const existingPartnerId = '11111111-2222-3333-4444-555555555555';
    rpcMock.mockImplementation((fnName: string) => {
      if (fnName === 'create_partner_invitation') {
        return Promise.resolve({
          data: {
            id: 'inv-existing-1',
            partner_id: existingPartnerId,
            email: 'tag@ceg.hu',
            code: 'ET-INV-EXIST1',
            status: 'active',
            expires_at: '2026-12-17T00:00:00Z',
            created_at: '2026-12-03T00:00:00Z',
          },
          error: null,
        });
      }
      return Promise.resolve({ data: null, error: null });
    });

    const inv = await createInvitation({
      partnerId: existingPartnerId,
      organizationName: 'Meglévő Partner Kft.',
      organizationCategory: 'ceg',
      email: 'Tag@Ceg.hu',
      allowExistingUser: true,
    });

    expect(fromMock).not.toHaveBeenCalledWith('profiles');
    expect(rpcMock).toHaveBeenCalledWith('create_partner_invitation', {
      p_partner_id: existingPartnerId,
      p_email: 'tag@ceg.hu',
      p_organization_name: 'Meglévő Partner Kft.',
      p_organization_category: 'ceg',
      p_expires_in_days: 14,
    });
    expect(inv.partner_id).toBe(existingPartnerId);
    expect(inv.code).toBe('ET-INV-EXIST1');
  });

  it('rejects already registered email when allowExistingUser is false or omitted', async () => {
    const ilike = vi.fn().mockResolvedValue({ count: 1, error: null });
    const select = vi.fn().mockReturnValue({ ilike });
    fromMock.mockImplementation((table: string) => {
      if (table === 'profiles') {
        return { select };
      }
      return {};
    });

    await expect(
      createInvitation({
        partnerId: '11111111-2222-3333-4444-555555555555',
        email: 'letezo@felhasznalo.hu',
      })
    ).rejects.toThrow('Ez az e-mail-cím már regisztrálva van.');

    expect(rpcMock).not.toHaveBeenCalledWith('create_partner_invitation', expect.anything());
  });

  it('propagates error when both create_partner_invitation RPC and direct insert fail', async () => {
    rpcMock.mockResolvedValue({
      data: null,
      error: { message: 'Hozzáférés megtagadva' },
    });

    const single = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'new row violates row-level security policy' },
    });
    const select = vi.fn().mockReturnValue({ single });
    const insert = vi.fn().mockReturnValue({ select });
    fromMock.mockReturnValue({ insert });

    await expect(
      createInvitation({
        partnerId: '11111111-2222-3333-4444-555555555555',
        email: 'tiltott@ceg.hu',
        allowExistingUser: true,
      })
    ).rejects.toThrow('new row violates row-level security policy');
  });
});
