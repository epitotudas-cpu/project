import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserPlus,
  Mail,
  Copy,
  Check,
  Send,
  XCircle,
  Trash2,
  RefreshCw,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  createInvitation,
  sendInvitationEmail,
  listInvitations,
  revokeInvitation,
  deleteInvitation,
  generateEmailTemplate,
  type PartnerInvitation,
} from '../services/partnerInvitationService';
import ConfirmDialog from './ConfirmDialog';
import { useToast } from './ToastProvider';
import { copyTextToClipboard } from '../lib/clipboard';
import { useSafeTimeouts } from '../hooks/useSafeTimeouts';

interface PartnerTeamMemberRow {
  partner_id: string;
  user_id: string;
  member_role: string;
  created_at: string;
  full_name: string | null;
  email: string | null;
  profiles?: {
    full_name: string | null;
    email: string | null;
  } | null;
}

interface PartnerTeamMembersRpcResponse {
  data: PartnerTeamMemberRow[] | null;
  error: { message: string } | null;
}

const partnerTeamMembersRpc = supabase as unknown as {
  rpc: (
    functionName: 'list_partner_team_members',
    args: { p_partner_id: string }
  ) => Promise<PartnerTeamMembersRpcResponse>;
};

interface PartnerTeamInvitationsPanelProps {
  partnerId: string;
  partnerName: string;
  partnerCategory?: string | null;
  memberRole?: string | null;
}

const PARTNER_ADMIN_ROLES = new Set(['owner', 'admin', 'school_admin', 'partner_admin']);

const ROLE_LABELS: Record<string, string> = {
  owner: 'Tulajdonos (owner)',
  admin: 'Adminisztrátor (admin)',
  partner_admin: 'Partner adminisztrátor',
  school_admin: 'Iskolai adminisztrátor',
  instructor: 'Oktató',
  member: 'Tag (member)',
};

const INV_STATUS_LABELS: Record<PartnerInvitation['status'], string> = {
  active: 'Aktív',
  used: 'Felhasználva',
  revoked: 'Visszavonva',
  expired: 'Lejárt',
};

export default function PartnerTeamInvitationsPanel({
  partnerId,
  partnerName,
  partnerCategory = 'ceg',
  memberRole,
}: PartnerTeamInvitationsPanelProps) {
  const toast = useToast();
  const scheduleTimeout = useSafeTimeouts();

  const canManageInvitations = Boolean(memberRole && PARTNER_ADMIN_ROLES.has(memberRole));

  const [members, setMembers] = useState<PartnerTeamMemberRow[]>([]);
  const [invitations, setInvitations] = useState<PartnerInvitation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [contactName, setContactName] = useState('');
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [manualFallbackTemplate, setManualFallbackTemplate] = useState<{
    code: string;
    body: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [busyInviteId, setBusyInviteId] = useState<string | null>(null);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    destructive?: boolean;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const loadTeamAndInvitations = useCallback(async () => {
    if (!partnerId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const [membersRes, invList] = await Promise.all([
        canManageInvitations
          ? partnerTeamMembersRpc.rpc('list_partner_team_members', { p_partner_id: partnerId })
          : supabase
              .from('partner_users')
              .select('partner_id, user_id, member_role, created_at, profiles!partner_users_user_id_fkey(full_name, email)')
              .eq('partner_id', partnerId)
              .order('created_at', { ascending: true }),
        listInvitations(partnerId),
      ]);

      if (membersRes.error) {
        throw new Error(membersRes.error.message || 'Nem sikerült betölteni a csapattagokat.');
      }

      const memberRows = (membersRes.data ?? []) as PartnerTeamMemberRow[];
      setMembers(
        memberRows.map((member) => {
          const row = member as PartnerTeamMemberRow;
          return {
            ...row,
            full_name: row.full_name ?? row.profiles?.full_name ?? null,
            email: row.email ?? row.profiles?.email ?? null,
          };
        })
      );
      setInvitations(invList);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Hiba történt a csapatadatok és meghívók betöltésekor.';
      setLoadError(msg);
    } finally {
      setLoading(false);
    }
  }, [partnerId, canManageInvitations]);

  useEffect(() => {
    void loadTeamAndInvitations();
  }, [loadTeamAndInvitations]);

  const handleCreateInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageInvitations || inviting) return;

    const cleanEmail = inviteEmail.trim();
    if (!cleanEmail) {
      setInviteError('Kérjük, adja meg a meghívandó tag e-mail-címét.');
      return;
    }

    setInviting(true);
    setInviteError(null);
    setInviteSuccess(null);
    setManualFallbackTemplate(null);

    try {
      const inv = await createInvitation({
        partnerId,
        organizationName: partnerName,
        organizationCategory: partnerCategory || 'ceg',
        email: cleanEmail,
        allowExistingUser: true,
      });

      const emailRes = await sendInvitationEmail(inv, contactName.trim() || undefined);
      if (emailRes.success) {
        setInviteSuccess(
          `Meghívó létrehozva és kiküldve a(z) ${inv.email} címre (kód: ${inv.code}).`
        );
        toast.success('Tagmeghívó sikeresen kiküldve.');
      } else {
        const template = generateEmailTemplate(
          partnerName,
          inv.code,
          inv.email,
          inv.expires_at,
          contactName.trim() || undefined
        );
        setManualFallbackTemplate({ code: inv.code, body: template.body });
        setInviteSuccess(
          `A meghívó létrejött (kód: ${inv.code}), de az automatikus e-mail küldés meghiúsult: ${
            emailRes.error || 'e-mail szerver hiba'
          }. Használja az alábbi másolható sablont.`
        );
      }

      setInviteEmail('');
      setContactName('');
      const updatedInvs = await listInvitations(partnerId);
      setInvitations(updatedInvs);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'A meghívó létrehozása nem sikerült.';
      setInviteError(msg);
    } finally {
      setInviting(false);
    }
  };

  const handleCopyText = async (text: string, marker: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedCode(marker);
      scheduleTimeout(() => setCopiedCode(null), 2000);
    } else {
      toast.error('A másolás nem sikerült.');
    }
  };

  const handleResend = async (inv: PartnerInvitation) => {
    if (!canManageInvitations || busyInviteId) return;
    setBusyInviteId(inv.id);
    try {
      const res = await sendInvitationEmail(inv);
      if (res.success) {
        toast.success(`Meghívó újraküldve a(z) ${inv.email} címre.`);
      } else {
        const template = generateEmailTemplate(partnerName, inv.code, inv.email, inv.expires_at);
        setManualFallbackTemplate({ code: inv.code, body: template.body });
        toast.error(
          `E-mail küldési hiba: ${res.error || 'szerverhiba'}. A sablon lentebb másolható.`
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Az újraküldés nem sikerült.');
    } finally {
      setBusyInviteId(null);
    }
  };

  const handleRevoke = (inv: PartnerInvitation) => {
    if (!canManageInvitations || busyInviteId) return;
    setConfirmState({
      title: 'Meghívó visszavonása',
      message: `Biztosan visszavonja a(z) ${inv.email} címre szóló meghívót (${inv.code})?`,
      confirmLabel: 'Visszavonás',
      destructive: true,
      onConfirm: async () => {
        setBusyInviteId(inv.id);
        try {
          await revokeInvitation(inv.id);
          const updated = await listInvitations(partnerId);
          setInvitations(updated);
          toast.success('Meghívó visszavonva.');
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'A visszavonás nem sikerült.');
        } finally {
          setBusyInviteId(null);
        }
      },
    });
  };

  const handleDelete = (inv: PartnerInvitation) => {
    if (!canManageInvitations || busyInviteId) return;
    setConfirmState({
      title: 'Meghívó törlése',
      message: `Biztosan törli a(z) ${inv.email} címre szóló meghívót (${inv.code})?`,
      confirmLabel: 'Törlés',
      destructive: true,
      onConfirm: async () => {
        setBusyInviteId(inv.id);
        try {
          await deleteInvitation(inv.id);
          const updated = await listInvitations(partnerId);
          setInvitations(updated);
          toast.success('Meghívó törölve.');
        } catch (err) {
          toast.error(err instanceof Error ? err.message : 'A törlés nem sikerült.');
        } finally {
          setBusyInviteId(null);
        }
      },
    });
  };

  const activeInvitations = invitations.filter((inv) => inv.status === 'active');

  return (
    <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-base font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-400" />
            Csapattagok &amp; Tagmeghívás ({members.length} tag)
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            A(z) <strong className="text-slate-200">{partnerName}</strong> szervezethez tartozó tagok és aktív meghívók kezelése.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTeamAndInvitations()}
          disabled={loading}
          className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold rounded-xl border border-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Frissítés
        </button>
      </div>

      {loadError && (
        <div className="p-3.5 rounded-xl border border-red-500/40 bg-red-500/10 text-xs text-red-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={() => void loadTeamAndInvitations()}
            className="px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-white font-bold cursor-pointer shrink-0"
          >
            Újrapróbálás
          </button>
        </div>
      )}

      {/* Invite Form (Partner Admin / Owner only; enforced by DB RLS as well) */}
      {canManageInvitations ? (
        <form
          onSubmit={handleCreateInvitation}
          className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3"
        >
          <div className="text-xs font-bold text-white flex items-center gap-2">
            <UserPlus className="w-4 h-4 text-amber-400" />
            Új tag meghívása a szervezethez
          </div>
          <p className="text-[11px] text-slate-400">
            Már regisztrált ÉpítőTudás-felhasználó és új felhasználó is meghívható. Az elfogadáskor az új tag automatikusan tagi (<code className="text-amber-300">member</code>) jogosultságot kap.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="email"
              required
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="Meghívott e-mail-címe *"
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
            />
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Kapcsolattartó neve (opcionális)"
              className="px-3 py-2 bg-slate-900 border border-slate-700 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={inviting}
              className="px-4 py-2 bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Mail className="w-4 h-4" />
              {inviting ? 'Küldés...' : 'Meghívó küldése'}
            </button>
          </div>

          {inviteError && (
            <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-xs text-red-200">
              {inviteError}
            </div>
          )}

          {inviteSuccess && (
            <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-200">
              {inviteSuccess}
            </div>
          )}

          {manualFallbackTemplate && (
            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-amber-300">
                  Másolható meghívósablon (kód: {manualFallbackTemplate.code})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopyText(manualFallbackTemplate.body, `tpl-${manualFallbackTemplate.code}`)
                  }
                  className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-200 font-bold flex items-center gap-1 cursor-pointer"
                >
                  {copiedCode === `tpl-${manualFallbackTemplate.code}` ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Sablon másolása
                </button>
              </div>
              <pre className="whitespace-pre-wrap text-[11px] text-slate-300 bg-slate-950 p-2.5 rounded-lg border border-slate-800 max-h-40 overflow-y-auto">
                {manualFallbackTemplate.body}
              </pre>
            </div>
          )}
        </form>
      ) : (
        <div className="p-3.5 rounded-xl border border-slate-700 bg-slate-950/50 text-xs text-slate-300 flex items-center gap-2">
          <Lock className="w-4 h-4 text-slate-400 shrink-0" />
          Tagok meghívásához és a meghívók kezeléséhez partner-adminisztrátori jogosultság (<code className="text-amber-300">owner</code> / <code className="text-amber-300">admin</code>) szükséges.
        </div>
      )}

      {/* Members List & Invitations Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Current Members */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Jelenlegi tagok ({members.length})
          </h4>
          {loading ? (
            <div className="text-xs text-slate-400 py-4">Csapattagok betöltése...</div>
          ) : members.length === 0 ? (
            <div className="text-xs text-slate-400 py-4 px-3 rounded-xl border border-slate-800 bg-slate-950/40">
              Nincs megjeleníthető tag ehhez a partnerhez.
            </div>
          ) : (
            <div className="space-y-2">
              {members.map((m) => (
                <div
                  key={`${m.partner_id}-${m.user_id}`}
                  className="p-3 rounded-xl border border-slate-800 bg-slate-950/40 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {m.full_name || m.email || 'Név nincs megadva'}
                    </div>
                    {m.email && (
                      <div className="text-[11px] text-slate-400 truncate">{m.email}</div>
                    )}
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-blue-500/10 border border-blue-500/20 text-blue-300 text-[11px] font-bold shrink-0">
                    {ROLE_LABELS[m.member_role] || m.member_role}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Invitations List */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Meghívók ({activeInvitations.length} aktív / {invitations.length} összesen)
          </h4>
          {loading ? (
            <div className="text-xs text-slate-400 py-4">Meghívók betöltése...</div>
          ) : invitations.length === 0 ? (
            <div className="text-xs text-slate-400 py-4 px-3 rounded-xl border border-slate-800 bg-slate-950/40">
              Még nem készült meghívó ehhez a partnerhez.
            </div>
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
              {invitations.map((inv) => {
                const isActive = inv.status === 'active';
                const isBusy = busyInviteId === inv.id;
                return (
                  <div
                    key={inv.id}
                    className="p-3 rounded-xl border border-slate-800 bg-slate-950/40 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{inv.email}</div>
                        <div className="flex items-center gap-2 mt-1 text-[11px] text-slate-400">
                          <span className="font-mono text-amber-300">{inv.code}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopyText(inv.code, inv.code)}
                            className="text-slate-400 hover:text-white cursor-pointer"
                            title="Kód másolása"
                          >
                            {copiedCode === inv.code ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                          isActive
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : 'bg-slate-800 text-slate-400 border border-slate-700'
                        }`}
                      >
                        {INV_STATUS_LABELS[inv.status] || inv.status}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-800/80">
                      <span>
                        Lejárat: {new Date(inv.expires_at).toLocaleDateString('hu-HU')}
                      </span>
                      {canManageInvitations && (
                        <div className="flex items-center gap-1.5">
                          {isActive && (
                            <>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleResend(inv)}
                                title="E-mail újraküldése"
                                className="px-2 py-1 rounded-lg bg-blue-500/10 hover:bg-blue-500/20 text-blue-300 font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <Send className="w-3 h-3" /> Újraküldés
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRevoke(inv)}
                                title="Meghívó visszavonása"
                                className="px-2 py-1 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 font-bold flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                <XCircle className="w-3 h-3" /> Visszavonás
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(inv)}
                            title="Meghívó törlése"
                            className="p-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || 'Megerősítés'}
        destructive={confirmState?.destructive}
        onConfirm={async () => {
          if (!confirmState) return;
          try {
            await confirmState.onConfirm();
          } finally {
            setConfirmState(null);
          }
        }}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
