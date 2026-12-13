import { supabase } from '../lib/supabase';
import { logAuditAction } from './auditLogService';
import { checkEmailExists } from './userService';

export interface PartnerInvitation {
  id: string;
  partner_id?: string | null;
  organization_name?: string | null;
  organization_category?: string | null;
  email: string;
  code: string;
  created_by?: string | null;
  expires_at: string;
  status: 'active' | 'used' | 'revoked' | 'expired';
  used_at?: string | null;
  used_by_user_id?: string | null;
  created_at: string;
  partner_name?: string;
}

export interface InvitationInfoResult {
  valid: boolean;
  code?: string;
  partner_name?: string;
  partner_category?: string;
  requires_organization_details?: boolean;
  expires_at?: string;
  error?: string;
}

export interface AcceptInvitationResult {
  success: boolean;
  partner_id?: string;
  assigned_role?: string;
  message?: string;
}

export interface CreateInvitationPayload {
  partnerId?: string | null;
  organizationName?: string;
  organizationCategory?: string;
  email: string;
  expiresInDays?: number;
  allowExistingUser?: boolean;
}

function generateRandomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const cryptoApi = globalThis.crypto;

  if (!cryptoApi?.getRandomValues) {
    throw new Error('Biztonságos meghívókód-generálás nem érhető el ebben a böngészőben.');
  }

  // 256 is divisible by 32, so byte % alphabet length has no modulo bias.
  const randomBytes = cryptoApi.getRandomValues(new Uint8Array(10));
  const rand = Array.from(randomBytes, (byte) => chars[byte % chars.length]).join('');
  return `ET-INV-${rand}`;
}

export async function createInvitation(payload: CreateInvitationPayload): Promise<PartnerInvitation> {
  const cleanEmail = payload.email.trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Kérjük, adj meg érvényes e-mail-címet.');
  }

  if (!payload.allowExistingUser) {
    const isRegistered = await checkEmailExists(cleanEmail);
    if (isRegistered) {
      throw new Error('Ez az e-mail-cím már regisztrálva van.');
    }
  }

  const expiresInDays = payload.expiresInDays || 14;
  const expiresAt = new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString();

  let partnerId = payload.partnerId || null;
  if (partnerId) {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(partnerId);
    if (!isUuid) partnerId = null;
  }

  const { data: sessionData } = await supabase.auth.getSession();
  const currentUserId = sessionData.session?.user?.id ?? null;

  // 1. Try RPC method first (bypasses RLS issues via SECURITY DEFINER)
  const { data: rpcData, error: rpcError } = await supabase.rpc('create_partner_invitation', {
    p_partner_id: partnerId,
    p_email: cleanEmail,
    p_organization_name: payload.organizationName?.trim() || null,
    p_organization_category: payload.organizationCategory || null,
    p_expires_in_days: expiresInDays,
  });

  let createdInv: PartnerInvitation | null = null;
  if (!rpcError && rpcData) {
    createdInv = rpcData as PartnerInvitation;
  } else {
    // 2. Direct insert fallback
    const code = generateRandomCode();
    const { data, error } = await supabase
      .from('partner_invitations')
      .insert({
        partner_id: partnerId,
        organization_name: payload.organizationName?.trim() || null,
        organization_category: payload.organizationCategory || null,
        email: cleanEmail,
        code,
        expires_at: expiresAt,
        created_by: currentUserId,
        status: 'active',
      })
      .select('*')
      .single();

    if (error) {
      throw new Error(error.message || 'Hiba történt a meghívó létrehozásakor.');
    }
    createdInv = data as PartnerInvitation;
  }

  void logAuditAction(
    'PARTNER_INVITE',
    'partners',
    `Partner meghívó kiküldve: ${cleanEmail} (Szervezet: ${payload.organizationName || payload.partnerId || 'Új partner'})`
  );

  return createdInv;
}

export async function sendInvitationEmail(
  invitation: PartnerInvitation,
  contactName?: string
): Promise<{ success: boolean; requires_manual_fallback?: boolean; error?: string }> {
  try {
    const invokeRes = await supabase.functions.invoke('send-invitation-email', {
      body: {
        invitation_id: invitation.id,
        contact_name: contactName || undefined,
      },
    });

    const { data, error } = invokeRes;

    if (error) {
      console.warn('Edge function invoke notice:', error);
      const friendlyErr = error.message?.includes('Failed to send a request')
        ? 'Az Edge Function CORS előellenőrzése vagy elérése meghiúsult.'
        : error.message;
      return { success: false, requires_manual_fallback: true, error: friendlyErr };
    }

    if (data) {
      if (data.ok === false || data.error || (data.statusCode && data.statusCode >= 400) || data.name === 'validation_error') {
        const msg = data.error?.message || data.error || data.message || data.name || JSON.stringify(data);
        return {
          success: false,
          requires_manual_fallback: true,
          error: typeof msg === 'string' ? msg : JSON.stringify(msg),
        };
      }
    }

    return { success: true };
  } catch (err: unknown) {
    console.warn('Email trigger warning:', err);
    return { success: false, requires_manual_fallback: true, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function getInvitationInfo(inviteCode: string): Promise<InvitationInfoResult> {
  const cleanCode = inviteCode.trim().toUpperCase();

  const { data, error } = await supabase.rpc('get_partner_invitation_info', {
    invite_code: cleanCode,
  });

  if (error) {
    return {
      valid: false,
      error: error.message || 'A meghívókód ellenőrzése sikertelen.',
    };
  }

  return data as InvitationInfoResult;
}

export async function acceptInvitation(
  inviteCode: string,
  orgPayload?: { name?: string; category?: string; description?: string; website_url?: string }
): Promise<AcceptInvitationResult> {
  const cleanCode = inviteCode.trim().toUpperCase();

  const { data, error } = await supabase.rpc('accept_partner_invitation', {
    invite_code: cleanCode,
    org_payload: orgPayload ? (orgPayload as Record<string, unknown>) : null,
  });

  if (error) {
    throw new Error(error.message || 'A meghívó elfogadása nem sikerült.');
  }

  return data as AcceptInvitationResult;
}

export async function listInvitations(partnerId?: string): Promise<PartnerInvitation[]> {
  let query = supabase
    .from('partner_invitations')
    .select('*, partners(name)')
    .order('created_at', { ascending: false });

  if (partnerId) {
    query = query.eq('partner_id', partnerId);
  }

  const { data, error } = await query;

  if (error) {
    console.warn('Invitations fetch notice:', error);
    return [];
  }

  return (data || []).map((row: PartnerInvitation & { partners?: { name?: string }; organization_name?: string }) => ({
    ...row,
    partner_name: row.partners?.name || row.organization_name || 'Új Szervezet',
  }));
}

export async function revokeInvitation(invitationId: string): Promise<boolean> {
  const { error } = await supabase
    .from('partner_invitations')
    .update({ status: 'revoked' })
    .eq('id', invitationId);

  if (error) {
    throw new Error(error.message || 'A meghívó visszavonása sikertelen.');
  }

  return true;
}

export async function updateInvitation(
  invitationId: string,
  payload: { email?: string; organization_name?: string; organization_category?: string; expires_at?: string; status?: 'active' | 'used' | 'revoked' | 'expired' }
): Promise<PartnerInvitation> {
  const { data, error } = await supabase
    .from('partner_invitations')
    .update(payload)
    .eq('id', invitationId)
    .select('*')
    .single();

  if (error) {
    throw new Error(error.message || 'A meghívó frissítése sikertelen.');
  }

  return data as PartnerInvitation;
}

export async function deleteInvitation(invitationId: string): Promise<boolean> {
  const { error } = await supabase
    .from('partner_invitations')
    .delete()
    .eq('id', invitationId);

  if (error) {
    throw new Error(error.message || 'A meghívó törlése sikertelen.');
  }

  return true;
}

export function generateEmailTemplate(
  partnerName: string,
  inviteCode: string,
  email: string,
  expiresAtIso?: string,
  contactName?: string
): { subject: string; body: string; inviteLink: string } {
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://epitotudas.hu';
  const inviteLink = `${baseUrl}/#register?code=${encodeURIComponent(inviteCode)}`;

  let expiryFormatted = '14 nap';
  if (expiresAtIso) {
    try {
      const d = new Date(expiresAtIso);
      expiryFormatted = d.toLocaleDateString('hu-HU', { year: 'numeric', month: 'long', day: 'numeric' });
    } catch {
      // Keep default expiry label if date formatting fails
    }
  }

  const greeting = contactName ? `Kedves ${contactName}!` : 'Tisztelt Kapcsolattartó!';
  const subject = `Meghívás az ÉpítőTudás platformra (${partnerName})`;
  const body = `${greeting}

Szeretnénk meghívni a(z) ${partnerName} szervezetet az ÉpítőTudás platform partneri rendszerébe.

A regisztrációhoz szükséges egyedi meghívókód:
${inviteCode}

A regisztrációt közvetlenül az alábbi hivatkozásra kattintva indíthatja el:
${inviteLink}

Fontos tudnivalók:
- A meghívó kizárólag a(z) ${email} e-mail címre érvényes.
- Amennyiben már rendelkezik ÉpítőTudás fiókkal, kérjük, jelentkezzen be a meghívó elfogadásához.
- A meghívó érvényességi ideje: ${expiryFormatted}.

Üdvözlettel:
ÉpítőTudás Csapat`;

  return { subject, body, inviteLink };
}
