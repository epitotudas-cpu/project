import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  X,
  Share2,
  Building2,
  Users,
  Search,
  Eye,
  Download,
  Calendar,
  Clock,
  AlertCircle,
  RefreshCw,
  Ban,
  Check,
} from 'lucide-react';
import {
  listSafetyPresentationVersions,
  type SafetyPresentation,
  type SafetyPresentationVersion,
} from '../services/safetyPresentationsService';
import {
  listShareablePartners,
  listPartnerShareCandidateUsers,
  listOwnPresentationShares,
  createSafetyPresentationShare,
  revokeSafetyPresentationShare,
  refreshSafetyPresentationShare,
  type ShareablePartner,
  type PartnerShareCandidateUser,
  type SafetyPresentationShare,
  type SafetyPresentationShareAudienceMode,
} from '../services/safetyExpertSharesService';
import ConfirmDialog from './ConfirmDialog';
import { useToast } from './ToastProvider';

export interface SafetyPresentationShareModalProps {
  open: boolean;
  presentation: SafetyPresentation | null;
  onClose: () => void;
}

function toLocalDateTimeInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function formatDateTimeHu(iso?: string | null): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('hu-HU', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

function getShareDisplayState(share: SafetyPresentationShare): {
  dbLabel: string;
  temporalLabel: string | null;
  badgeCls: string;
} {
  if (share.status === 'revoked') {
    return {
      dbLabel: 'Visszavont',
      temporalLabel: null,
      badgeCls: 'bg-red-500/15 text-red-300 border-red-500/35',
    };
  }

  const now = Date.now();
  const startsMs = Date.parse(share.startsAt);
  const expiresMs = share.expiresAt ? Date.parse(share.expiresAt) : NaN;

  if (!Number.isNaN(startsMs) && startsMs > now) {
    return {
      dbLabel: 'Aktív',
      temporalLabel: 'Még nem kezdődött el',
      badgeCls: 'bg-[#221933] text-[#c4b5fd] border-[#3b2c59]',
    };
  }

  if (!Number.isNaN(expiresMs) && expiresMs <= now) {
    return {
      dbLabel: 'Aktív',
      temporalLabel: 'Lejárt',
      badgeCls: 'bg-slate-700/40 text-[#cbd5e1] border-slate-500/40',
    };
  }

  return {
    dbLabel: 'Aktív',
    temporalLabel: null,
    badgeCls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  };
}

export default function SafetyPresentationShareModal({
  open,
  presentation,
  onClose,
}: SafetyPresentationShareModalProps) {
  const toast = useToast();

  const [versions, setVersions] = useState<SafetyPresentationVersion[]>([]);
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [partners, setPartners] = useState<ShareablePartner[]>([]);
  const [partnersError, setPartnersError] = useState<string | null>(null);
  const [shares, setShares] = useState<SafetyPresentationShare[]>([]);
  const [sharesError, setSharesError] = useState<string | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(false);

  const [selectedVersion, setSelectedVersion] = useState<number>(1);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>('');
  const [audienceMode, setAudienceMode] =
    useState<SafetyPresentationShareAudienceMode>('all_partner_users');
  const [candidates, setCandidates] = useState<PartnerShareCandidateUser[]>([]);
  const [loadingCandidates, setLoadingCandidates] = useState(false);
  const [candidatesError, setCandidatesError] = useState<string | null>(null);
  const [candidateSearch, setCandidateSearch] = useState('');
  const [selectedRecipientIds, setSelectedRecipientIds] = useState<string[]>([]);

  const [allowOnlineView, setAllowOnlineView] = useState(true);
  const [allowDownload, setAllowDownload] = useState(false);
  const [startsAtInput, setStartsAtInput] = useState(() => toLocalDateTimeInputValue(new Date()));
  const [expiresAtInput, setExpiresAtInput] = useState('');
  const [notes, setNotes] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [revokeTarget, setRevokeTarget] = useState<SafetyPresentationShare | null>(null);
  const [revokingShareId, setRevokingShareId] = useState<string | null>(null);
  const [refreshTarget, setRefreshTarget] = useState<SafetyPresentationShare | null>(null);
  const [refreshingShareId, setRefreshingShareId] = useState<string | null>(null);

  const loadInitialData = useCallback(async (pres: SafetyPresentation) => {
    setLoadingInitial(true);
    setVersionsError(null);
    setPartnersError(null);
    setSharesError(null);

    const [versionsRes, partnersRes, sharesRes] = await Promise.allSettled([
      listSafetyPresentationVersions(pres.id),
      listShareablePartners(),
      listOwnPresentationShares(pres.id),
    ]);

    if (versionsRes.status === 'fulfilled') {
      const sorted = [...versionsRes.value].sort((a, b) => b.version - a.version);
      setVersions(sorted);
      setSelectedVersion(sorted[0]?.version ?? pres.version);
    } else {
      setVersions([]);
      setSelectedVersion(pres.version);
      setVersionsError(
        versionsRes.reason instanceof Error
          ? versionsRes.reason.message
          : 'Nem sikerült betölteni a prezentációverziókat.'
      );
    }

    if (partnersRes.status === 'fulfilled') {
      setPartners(partnersRes.value);
      setSelectedPartnerId((prev) =>
        prev && partnersRes.value.some((p) => p.id === prev)
          ? prev
          : partnersRes.value[0]?.id ?? ''
      );
    } else {
      setPartners([]);
      setSelectedPartnerId('');
      setPartnersError(
        partnersRes.reason instanceof Error
          ? partnersRes.reason.message
          : 'Nem sikerült betölteni a partnercégeket.'
      );
    }

    if (sharesRes.status === 'fulfilled') {
      setShares(sharesRes.value);
    } else {
      setShares([]);
      setSharesError(
        sharesRes.reason instanceof Error
          ? sharesRes.reason.message
          : 'Nem sikerült betölteni a korábbi megosztásokat.'
      );
    }

    setLoadingInitial(false);
  }, []);

  const refreshSharesOnly = useCallback(async (presentationId: string) => {
    setSharesError(null);
    try {
      const fresh = await listOwnPresentationShares(presentationId);
      setShares(fresh);
    } catch (err) {
      setSharesError(
        err instanceof Error ? err.message : 'Nem sikerült frissíteni a megosztásokat.'
      );
    }
  }, []);

  useEffect(() => {
    if (!open || !presentation) return;
    setAudienceMode('all_partner_users');
    setCandidateSearch('');
    setSelectedRecipientIds([]);
    setAllowOnlineView(true);
    setAllowDownload(false);
    setStartsAtInput(toLocalDateTimeInputValue(new Date()));
    setExpiresAtInput('');
    setNotes('');
    setSubmitError(null);
    setRevokeTarget(null);
    setRefreshTarget(null);
    void loadInitialData(presentation);
  }, [open, presentation, loadInitialData]);

  useEffect(() => {
    if (!open || !selectedPartnerId) {
      setCandidates([]);
      setCandidatesError(null);
      setSelectedRecipientIds([]);
      return;
    }

    let active = true;
    setLoadingCandidates(true);
    setCandidatesError(null);
    setSelectedRecipientIds([]);

    void listPartnerShareCandidateUsers(selectedPartnerId)
      .then((list) => {
        if (!active) return;
        setCandidates(list);
      })
      .catch((err) => {
        if (!active) return;
        setCandidates([]);
        setCandidatesError(
          err instanceof Error ? err.message : 'Nem sikerült betölteni a partnerfelhasználókat.'
        );
      })
      .finally(() => {
        if (active) setLoadingCandidates(false);
      });

    return () => {
      active = false;
    };
  }, [open, selectedPartnerId]);

  const partnersById = useMemo(() => {
    const map = new Map<string, ShareablePartner>();
    for (const p of partners) map.set(p.id, p);
    return map;
  }, [partners]);

  const latestSavedVersion = useMemo(() => {
    if (versions.length > 0) {
      return Math.max(...versions.map((v) => v.version));
    }
    return presentation?.version ?? 1;
  }, [versions, presentation?.version]);

  const filteredCandidates = useMemo(() => {
    const term = candidateSearch.trim().toLowerCase();
    if (!term) return candidates;
    return candidates.filter(
      (c) =>
        c.fullName.toLowerCase().includes(term) ||
        c.email.toLowerCase().includes(term) ||
        c.memberRole.toLowerCase().includes(term)
    );
  }, [candidates, candidateSearch]);

  const toggleRecipient = (userId: string) => {
    setSelectedRecipientIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  if (!open || !presentation) return null;

  const hasPermissionSelected = allowOnlineView || allowDownload;
  const isFormInvalid =
    !selectedPartnerId ||
    !hasPermissionSelected ||
    (audienceMode === 'selected_users' && selectedRecipientIds.length === 0) ||
    !startsAtInput;

  const handleCreateShare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || revokingShareId !== null || refreshingShareId !== null) return;
    setSubmitError(null);

    if (!hasPermissionSelected) {
      setSubmitError('Legalább az online megtekintést vagy a letöltést engedélyezni kell.');
      return;
    }
    if (audienceMode === 'selected_users' && selectedRecipientIds.length === 0) {
      setSubmitError('Kijelölt címzettek módnál legalább egy partnerfelhasználót válassz ki.');
      return;
    }

    const startsDate = new Date(startsAtInput);
    if (Number.isNaN(startsDate.getTime())) {
      setSubmitError('Érvénytelen kezdési időpont.');
      return;
    }

    let expiresIso: string | null = null;
    if (expiresAtInput.trim()) {
      const expiresDate = new Date(expiresAtInput);
      if (Number.isNaN(expiresDate.getTime())) {
        setSubmitError('Érvénytelen lejárati időpont.');
        return;
      }
      if (expiresDate.getTime() <= startsDate.getTime()) {
        setSubmitError('A lejárati időpontnak a kezdési időpont után kell lennie.');
        return;
      }
      expiresIso = expiresDate.toISOString();
    }

    setSubmitting(true);
    try {
      await createSafetyPresentationShare({
        presentationId: presentation.id,
        presentationVersion: selectedVersion,
        partnerId: selectedPartnerId,
        audienceMode,
        recipientUserIds: audienceMode === 'selected_users' ? selectedRecipientIds : [],
        allowOnlineView,
        allowDownload,
        startsAt: startsDate.toISOString(),
        expiresAt: expiresIso,
        notes: notes.trim() ? notes.trim() : null,
      });

      toast.success(`A prezentáció v${selectedVersion} verziója sikeresen megosztva.`);
      setSelectedRecipientIds([]);
      setNotes('');
      setExpiresAtInput('');
      await refreshSharesOnly(presentation.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'A megosztás létrehozása sikertelen.';
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmRevoke = async (target: SafetyPresentationShare) => {
    if (revokingShareId !== null || refreshingShareId !== null) return;
    setRevokingShareId(target.id);
    try {
      await revokeSafetyPresentationShare(target.id);
      toast.success('A megosztás sikeresen visszavonva.');
      await refreshSharesOnly(presentation.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A visszavonás sikertelen.');
    } finally {
      setRevokingShareId(null);
    }
  };

  const handleConfirmRefresh = async (target: SafetyPresentationShare) => {
    if (refreshingShareId !== null || revokingShareId !== null) return;
    setRefreshingShareId(target.id);
    try {
      const refreshed = await refreshSafetyPresentationShare(target.id);
      toast.success(`A megosztás sikeresen frissítve a(z) v${refreshed.presentationVersion} verzióra.`);
      await refreshSharesOnly(presentation.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A megosztás frissítése sikertelen.');
    } finally {
      setRefreshingShareId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-5xl max-h-[92vh] bg-[#0f172a] border border-[#2b3f6b] rounded-3xl shadow-2xl flex flex-col overflow-hidden text-[#f8fafc]">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-[#162033] border-b border-[#2b3f6b] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs font-bold text-[#5ce1e6]">
              <Share2 size={14} /> Partneri prezentációmegosztás
            </div>
            <h3 className="text-base sm:text-lg font-black text-[#f8fafc] truncate mt-0.5">
              {presentation.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-[#0f172a] hover:bg-[#1e2d47] text-[#cbd5e1] hover:text-[#f8fafc] border border-[#2b3f6b] cursor-pointer shrink-0"
            aria-label="Bezárás"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {loadingInitial ? (
            <div className="bg-[#162033] border border-[#2b3f6b] rounded-2xl p-8 text-center text-xs text-[#93c5fd]">
              Megosztási adatok, verziók és partnercégek betöltése...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              {/* LEFT: CREATE SHARE FORM */}
              <form
                onSubmit={handleCreateShare}
                className="bg-[#162033] border border-[#2b3f6b] rounded-2xl p-4 sm:p-5 space-y-4"
              >
                <h4 className="text-sm font-black text-[#f8fafc] flex items-center gap-2">
                  <Share2 size={15} className="text-[#5ce1e6]" /> Új partneri megosztás
                </h4>

                {/* Version Select */}
                <div>
                  <label className="block text-[11px] font-bold text-[#93c5fd] uppercase mb-1">
                    Megosztandó verzió *
                  </label>
                  {versionsError && (
                    <p className="text-[11px] text-red-300 mb-1">{versionsError}</p>
                  )}
                  <select
                    value={selectedVersion}
                    onChange={(e) => setSelectedVersion(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-[#0f172a] border border-[#2b3f6b] rounded-xl text-xs text-[#f8fafc] focus:outline-none focus:border-[#5ce1e6]"
                  >
                    {versions.length > 0 ? (
                      versions.map((ver) => (
                        <option key={ver.id} value={ver.version}>
                          v{ver.version} • {formatDateTimeHu(ver.created_at)}
                        </option>
                      ))
                    ) : (
                      <option value={presentation.version}>
                        v{presentation.version} (aktuális verzió)
                      </option>
                    )}
                  </select>
                </div>

                {/* Partner Select */}
                <div>
                  <label className="block text-[11px] font-bold text-[#93c5fd] uppercase mb-1">
                    Partnercég *
                  </label>
                  {partnersError && (
                    <p className="text-[11px] text-red-300 mb-1">{partnersError}</p>
                  )}
                  <select
                    value={selectedPartnerId}
                    onChange={(e) => setSelectedPartnerId(e.target.value)}
                    disabled={partners.length === 0}
                    className="w-full px-3 py-2 bg-[#0f172a] border border-[#2b3f6b] rounded-xl text-xs text-[#f8fafc] focus:outline-none focus:border-[#5ce1e6] disabled:opacity-50"
                  >
                    {partners.length === 0 ? (
                      <option value="">Nincs elérhető publikált partnercég</option>
                    ) : (
                      partners.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                          {p.officialName && p.officialName !== p.name
                            ? ` (${p.officialName})`
                            : ''}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {/* Audience Mode */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-[#93c5fd] uppercase">
                    Címzettek köre *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setAudienceMode('all_partner_users')}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border text-left cursor-pointer ${
                        audienceMode === 'all_partner_users'
                          ? 'bg-[#4165b4]/30 text-[#f8fafc] border-[#5ce1e6]'
                          : 'bg-[#0f172a] text-[#cbd5e1] border-[#2b3f6b]'
                      }`}
                    >
                      Minden partnerfelhasználó
                    </button>
                    <button
                      type="button"
                      onClick={() => setAudienceMode('selected_users')}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border text-left cursor-pointer ${
                        audienceMode === 'selected_users'
                          ? 'bg-[#4165b4]/30 text-[#f8fafc] border-[#5ce1e6]'
                          : 'bg-[#0f172a] text-[#cbd5e1] border-[#2b3f6b]'
                      }`}
                    >
                      Csak kijelölt felhasználók
                    </button>
                  </div>

                  {audienceMode === 'selected_users' && (
                    <div className="bg-[#0f172a] border border-[#2b3f6b] rounded-xl p-3 space-y-2">
                      <div className="relative">
                        <Search
                          size={13}
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#93c5fd]"
                        />
                        <input
                          type="text"
                          value={candidateSearch}
                          onChange={(e) => setCandidateSearch(e.target.value)}
                          placeholder="Keresés név, e-mail vagy szerep alapján..."
                          className="w-full pl-8 pr-3 py-1.5 bg-[#162033] border border-[#2b3f6b] rounded-lg text-xs text-[#f8fafc] focus:outline-none focus:border-[#5ce1e6]"
                        />
                      </div>

                      {loadingCandidates ? (
                        <p className="text-[11px] text-[#93c5fd] py-2 text-center">
                          Partnerfelhasználók betöltése...
                        </p>
                      ) : candidatesError ? (
                        <p className="text-[11px] text-red-300 py-1">{candidatesError}</p>
                      ) : filteredCandidates.length === 0 ? (
                        <p className="text-[11px] text-[#cbd5e1] py-2 text-center">
                          Nincs megjeleníthető partnerfelhasználó.
                        </p>
                      ) : (
                        <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                          {filteredCandidates.map((cand) => {
                            const checked = selectedRecipientIds.includes(cand.userId);
                            return (
                              <button
                                key={cand.userId}
                                type="button"
                                onClick={() => toggleRecipient(cand.userId)}
                                className={`w-full px-2.5 py-2 rounded-lg border text-left flex items-center justify-between gap-2 cursor-pointer ${
                                  checked
                                    ? 'bg-[#4165b4]/25 border-[#5ce1e6]'
                                    : 'bg-[#162033] border-[#2b3f6b] hover:border-[#4165b4]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-[#f8fafc] truncate">
                                      {cand.fullName}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-[#221933] text-[#c4b5fd] border border-[#3b2c59] text-[10px] font-mono">
                                      {cand.memberRole}
                                    </span>
                                  </div>
                                  <p className="text-[11px] text-[#93c5fd] truncate">
                                    {cand.email}
                                  </p>
                                </div>
                                <span
                                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                                    checked
                                      ? 'bg-[#5ce1e6] border-[#5ce1e6] text-[#0f172a]'
                                      : 'border-[#4165b4]'
                                  }`}
                                >
                                  {checked && <Check size={11} />}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                      <p className="text-[11px] text-[#93c5fd]">
                        Kiválasztva: {selectedRecipientIds.length} fő
                      </p>
                    </div>
                  )}
                </div>

                {/* Permissions */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-[#93c5fd] uppercase">
                    Jogosultságok *
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-[#f8fafc] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowOnlineView}
                      onChange={(e) => setAllowOnlineView(e.target.checked)}
                      className="rounded border-[#4165b4]"
                    />
                    <Eye size={14} className="text-[#5ce1e6]" />
                    <span>Online megtekintés engedélyezése</span>
                  </label>
                  <label className="flex items-center gap-2.5 text-xs text-[#f8fafc] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowDownload}
                      onChange={(e) => setAllowDownload(e.target.checked)}
                      className="rounded border-[#4165b4]"
                    />
                    <Download size={14} className="text-[#c4b5fd]" />
                    <span>PPTX / PDF letöltés engedélyezése</span>
                  </label>
                  {!hasPermissionSelected && (
                    <p className="text-[11px] text-red-300">
                      Legalább az egyik jogosultságot be kell kapcsolni.
                    </p>
                  )}
                </div>

                {/* Timing */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-[#93c5fd] uppercase mb-1">
                      Kezdési időpont *
                    </label>
                    <input
                      type="datetime-local"
                      required
                      value={startsAtInput}
                      onChange={(e) => setStartsAtInput(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0f172a] border border-[#2b3f6b] rounded-xl text-xs text-[#f8fafc] focus:outline-none focus:border-[#5ce1e6]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-[#93c5fd] uppercase mb-1">
                      Lejárat (opcionális)
                    </label>
                    <input
                      type="datetime-local"
                      value={expiresAtInput}
                      onChange={(e) => setExpiresAtInput(e.target.value)}
                      className="w-full px-3 py-2 bg-[#0f172a] border border-[#2b3f6b] rounded-xl text-xs text-[#f8fafc] focus:outline-none focus:border-[#5ce1e6]"
                    />
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-[11px] font-bold text-[#93c5fd] uppercase mb-1">
                    Megjegyzés (opcionális)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="pl. Q1 munkavédelmi oktatás az alvállalkozónak..."
                    className="w-full px-3 py-2 bg-[#0f172a] border border-[#2b3f6b] rounded-xl text-xs text-[#f8fafc] focus:outline-none focus:border-[#5ce1e6]"
                  />
                </div>

                {submitError && (
                  <div className="bg-red-950/50 border border-red-500/35 rounded-xl p-2.5 text-xs text-red-200 flex items-start gap-2">
                    <AlertCircle size={14} className="text-red-300 shrink-0 mt-0.5" />
                    <span>{submitError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || refreshingShareId !== null || isFormInvalid}
                  className="w-full px-4 py-2.5 rounded-xl text-xs font-bold bg-[#4165b4] hover:bg-[#365496] text-[#f8fafc] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  <Share2 size={14} />
                  {submitting ? 'Megosztás létrehozása...' : `Megosztás létrehozása (v${selectedVersion})`}
                </button>
              </form>

              {/* RIGHT: EXISTING SHARES */}
              <div className="bg-[#162033] border border-[#2b3f6b] rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-black text-[#f8fafc] flex items-center gap-2">
                    <Users size={15} className="text-[#c4b5fd]" /> Korábbi megosztások ({shares.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => void refreshSharesOnly(presentation.id)}
                    className="p-1.5 rounded-lg bg-[#0f172a] hover:bg-[#1e2d47] text-[#93c5fd] border border-[#2b3f6b] cursor-pointer"
                    title="Lista frissítése"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>

                {sharesError && (
                  <div className="bg-red-950/50 border border-red-500/35 rounded-xl p-3 text-xs text-red-200">
                    {sharesError}
                  </div>
                )}

                {shares.length === 0 ? (
                  <div className="bg-[#0f172a] border border-[#2b3f6b] rounded-xl p-6 text-center text-xs text-[#93c5fd]">
                    Ehhez a prezentációhoz még nem készült partneri megosztás.
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[58vh] overflow-y-auto pr-1">
                    {shares.map((share) => {
                      const state = getShareDisplayState(share);
                      const partnerName =
                        partnersById.get(share.partnerId)?.name || share.partnerId;
                      const expiresMs = share.expiresAt ? Date.parse(share.expiresAt) : NaN;
                      const isExpired = !Number.isNaN(expiresMs) && expiresMs <= Date.now();
                      const hasNewerVersion = share.presentationVersion < latestSavedVersion;
                      const canRefreshShare =
                        share.status === 'active' && !isExpired && hasNewerVersion;

                      return (
                        <div
                          key={share.id}
                          className="bg-[#0f172a] border border-[#2b3f6b] rounded-xl p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <Building2 size={13} className="text-[#5ce1e6] shrink-0" />
                              <span className="text-xs font-bold text-[#f8fafc] truncate">
                                {partnerName}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#162033] text-[#93c5fd] border border-[#2b3f6b]">
                                v{share.presentationVersion}
                              </span>
                              {canRefreshShare && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#5ce1e6]/15 text-[#5ce1e6] border border-[#5ce1e6]/40">
                                  Újabb verzió elérhető (v{latestSavedVersion})
                                </span>
                              )}
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${state.badgeCls}`}
                              >
                                {state.dbLabel}
                                {state.temporalLabel ? ` • ${state.temporalLabel}` : ''}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#cbd5e1]">
                            <span>
                              {share.audienceMode === 'all_partner_users'
                                ? 'Minden partnerfelhasználó'
                                : `Kijelölt címzettek (${share.recipients.length} fő)`}
                            </span>
                            <span>
                              Online: {share.allowOnlineView ? 'Engedélyezve' : 'Tiltva'}
                            </span>
                            <span>
                              Letöltés: {share.allowDownload ? 'Engedélyezve' : 'Tiltva'}
                            </span>
                          </div>

                          <div className="text-[11px] text-[#93c5fd] space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <Calendar size={11} /> Létrehozva: {formatDateTimeHu(share.createdAt)}
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Clock size={11} /> Kezdés: {formatDateTimeHu(share.startsAt)}
                              {share.expiresAt ? ` • Lejárat: ${formatDateTimeHu(share.expiresAt)}` : ''}
                            </div>
                          </div>

                          {share.notes && (
                            <p className="text-[11px] text-[#cbd5e1] italic border-t border-[#2b3f6b] pt-1.5">
                              {share.notes}
                            </p>
                          )}

                          {share.status === 'active' && (
                            <div className="pt-1 flex flex-wrap justify-end gap-2">
                              {canRefreshShare && (
                                <button
                                  type="button"
                                  onClick={() => setRefreshTarget(share)}
                                  disabled={
                                    refreshingShareId !== null ||
                                    revokingShareId !== null ||
                                    submitting
                                  }
                                  className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-[#5ce1e6]/15 hover:bg-[#5ce1e6]/25 text-[#5ce1e6] border border-[#5ce1e6]/40 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                                >
                                  <RefreshCw
                                    size={12}
                                    className={refreshingShareId === share.id ? 'animate-spin' : ''}
                                  />
                                  {refreshingShareId === share.id
                                    ? 'Frissítés...'
                                    : 'Megosztás frissítése'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setRevokeTarget(share)}
                                disabled={
                                  revokingShareId !== null ||
                                  refreshingShareId !== null ||
                                  submitting
                                }
                                className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-red-500/15 hover:bg-red-500/25 text-red-300 border border-red-500/35 flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                              >
                                <Ban size={12} />
                                {revokingShareId === share.id ? 'Visszavonás...' : 'Visszavonás'}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 bg-[#162033] border-t border-[#2b3f6b] flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#0f172a] hover:bg-[#1e2d47] text-[#f8fafc] border border-[#2b3f6b] cursor-pointer"
          >
            Bezárás
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(revokeTarget)}
        title="Megosztás visszavonása"
        message={
          revokeTarget
            ? `Biztosan visszavonod a(z) "${
                partnersById.get(revokeTarget.partnerId)?.name || revokeTarget.partnerId
              }" partnercég v${revokeTarget.presentationVersion} megosztását? A többi megosztás érintetlen marad.`
            : ''
        }
        confirmLabel="Visszavonás"
        destructive
        onConfirm={async () => {
          const target = revokeTarget;
          setRevokeTarget(null);
          if (target) await handleConfirmRevoke(target);
        }}
        onCancel={() => setRevokeTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(refreshTarget)}
        title="Megosztás frissítése"
        message={
          refreshTarget
            ? `Biztosan frissíted a(z) "${
                partnersById.get(refreshTarget.partnerId)?.name || refreshTarget.partnerId
              }" partnercég megosztását v${refreshTarget.presentationVersion} verzióról v${latestSavedVersion} verzióra? A régi megosztás visszavonásra kerül, az új pedig örökli a korábbi beállításokat és címzetteket.`
            : ''
        }
        confirmLabel="Megosztás frissítése"
        onConfirm={async () => {
          const target = refreshTarget;
          setRefreshTarget(null);
          if (target) await handleConfirmRefresh(target);
        }}
        onCancel={() => setRefreshTarget(null)}
      />
    </div>
  );
}
