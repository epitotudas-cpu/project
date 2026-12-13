import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  FileText,
  Filter,
  RefreshCw,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  fetchSafetyTrainingAttendanceReports,
  getReportDocumentDisplayState,
  getReportVerificationMethodLabel,
  openSafetyTrainingReportDocument,
  type SafetyTrainingReportDocument,
  type SafetyTrainingReportRow,
} from '../services/safetyTrainingReportsService';
import { useToast } from './ToastProvider';

interface SafetyTrainingReportsViewProps {
  scope: 'partner' | 'expert';
  partnerId?: string;
}

const ATTENDANCE_STATUS_META: Record<string, { label: string; cls: string }> = {
  invited: {
    label: 'Meghívva',
    cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  present: {
    label: 'Jelen volt',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  absent: {
    label: 'Hiányzott',
    cls: 'bg-red-500/15 text-red-300 border-red-500/30',
  },
  excused: {
    label: 'Igazoltan távol',
    cls: 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  },
};

const EVENT_STATUS_LABELS: Record<string, string> = {
  draft: 'Piszkozat',
  scheduled: 'Ütemezett',
  in_progress: 'Folyamatban',
  completed: 'Befejezett',
  closed: 'Lezárt',
  cancelled: 'Lemondva',
};

function formatDateTimeHu(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('hu-HU', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function SafetyTrainingReportsView({
  scope,
  partnerId,
}: SafetyTrainingReportsViewProps) {
  const toast = useToast();
  const [rows, setRows] = useState<SafetyTrainingReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openingDocId, setOpeningDocId] = useState<string | null>(null);

  const [partnerFilter, setPartnerFilter] = useState<string>(partnerId || 'all');
  const [eventFilter, setEventFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [verificationFilter, setVerificationFilter] = useState<string>('all');
  const [workerTypeFilter, setWorkerTypeFilter] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');

  useEffect(() => {
    setPartnerFilter(partnerId || 'all');
    setEventFilter('all');
  }, [partnerId]);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSafetyTrainingAttendanceReports({
        partnerId,
        scope,
      });
      setRows(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni a jelenléti kimutatásokat.'
      );
    } finally {
      setLoading(false);
    }
  }, [partnerId, scope]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const partnerOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of rows) {
      if (!map.has(row.partnerId)) {
        map.set(row.partnerId, row.partnerName);
      }
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'hu'));
  }, [rows]);

  const eventOptions = useMemo(() => {
    const map = new Map<string, { id: string; title: string; date: string | null }>();
    for (const row of rows) {
      if (partnerFilter !== 'all' && row.partnerId !== partnerFilter) continue;
      if (!map.has(row.eventId)) {
        map.set(row.eventId, {
          id: row.eventId,
          title: row.eventTitle,
          date: row.eventDate,
        });
      }
    }
    return Array.from(map.values());
  }, [rows, partnerFilter]);

  const filteredRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((row) => {
      if (partnerFilter !== 'all' && row.partnerId !== partnerFilter) return false;
      if (eventFilter !== 'all' && row.eventId !== eventFilter) return false;
      if (statusFilter !== 'all' && row.attendanceStatus !== statusFilter) return false;
      if (workerTypeFilter === 'registered' && !row.isRegistered) return false;
      if (workerTypeFilter === 'external' && row.isRegistered) return false;

      if (verificationFilter !== 'all') {
        if (verificationFilter === 'qr_token' && row.verificationMethod !== 'qr_token') {
          return false;
        }
        if (verificationFilter === 'manual' && row.verificationMethod !== 'manual') {
          return false;
        }
        if (verificationFilter === 'none' && row.verificationMethod !== null) {
          return false;
        }
      }

      if (q) {
        const haystack = [row.fullName, row.jobTitle ?? '', row.eventTitle, row.partnerName]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    rows,
    partnerFilter,
    eventFilter,
    statusFilter,
    workerTypeFilter,
    verificationFilter,
    searchTerm,
  ]);

  const handleOpenDocument = async (doc: SafetyTrainingReportDocument) => {
    if (doc.deleteStatus !== 'active') return;
    setOpeningDocId(doc.id);
    try {
      const signedUrl = await openSafetyTrainingReportDocument(doc);
      window.open(signedUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült megnyitni a dokumentumot.'
      );
    } finally {
      setOpeningDocId(null);
    }
  };

  const resetFilters = () => {
    setPartnerFilter(partnerId || 'all');
    setEventFilter('all');
    setStatusFilter('all');
    setVerificationFilter('all');
    setWorkerTypeFilter('all');
    setSearchTerm('');
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <UserCheck size={16} className="text-[#5ce1e6]" />
            Munkavédelmi jelenléti kimutatások
          </h3>
          <p className="text-xs text-gray-400">
            Csak olvasható összesítés a résztvevők jelenlétéről, az igazolás módjáról és a kapcsolódó dokumentumokról.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadReports()}
          disabled={loading}
          className="px-3 py-2 rounded-xl text-xs font-bold bg-[#1c1c1c] hover:bg-[#252525] text-gray-200 border border-[#2f2f2f] flex items-center gap-1.5 cursor-pointer self-start sm:self-auto disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          Frissítés
        </button>
      </div>

      {/* Szűrők */}
      <div className="bg-[#141414] border border-[#262626] rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-gray-300 flex items-center gap-1.5">
            <Filter size={13} className="text-[#5ce1e6]" />
            Szűrők
          </span>
          <button
            type="button"
            onClick={resetFilters}
            className="text-[11px] font-semibold text-gray-400 hover:text-white cursor-pointer"
          >
            Szűrők alaphelyzetbe
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {!partnerId && (
            <select
              aria-label="Szűrés partnerre"
              value={partnerFilter}
              onChange={(e) => {
                setPartnerFilter(e.target.value);
                setEventFilter('all');
              }}
              className="px-3 py-2 rounded-xl text-xs bg-[#0d0d0d] border border-[#2a2a2a] text-gray-200"
            >
              <option value="all">Minden partner</option>
              {partnerOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}

          <select
            aria-label="Szűrés eseményre"
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-[#0d0d0d] border border-[#2a2a2a] text-gray-200"
          >
            <option value="all">Minden esemény</option>
            {eventOptions.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
              </option>
            ))}
          </select>

          <select
            aria-label="Szűrés jelenléti státuszra"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-[#0d0d0d] border border-[#2a2a2a] text-gray-200"
          >
            <option value="all">Minden jelenléti státusz</option>
            <option value="present">Jelen volt</option>
            <option value="invited">Meghívva</option>
            <option value="absent">Hiányzott</option>
            <option value="excused">Igazoltan távol</option>
          </select>

          <select
            aria-label="Szűrés igazolási módra"
            value={verificationFilter}
            onChange={(e) => setVerificationFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-[#0d0d0d] border border-[#2a2a2a] text-gray-200"
          >
            <option value="all">Minden igazolási mód</option>
            <option value="qr_token">Digitális QR</option>
            <option value="manual">Papíralapú / kézi</option>
            <option value="none">Nincs igazolva</option>
          </select>

          <select
            aria-label="Szűrés dolgozó típusára"
            value={workerTypeFilter}
            onChange={(e) => setWorkerTypeFilter(e.target.value)}
            className="px-3 py-2 rounded-xl text-xs bg-[#0d0d0d] border border-[#2a2a2a] text-gray-200"
          >
            <option value="all">Minden dolgozó</option>
            <option value="registered">Regisztrált dolgozó</option>
            <option value="external">Külső dolgozó</option>
          </select>

          <div className="relative">
            <Search
              size={13}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none"
            />
            <input
              type="text"
              aria-label="Keresés név vagy esemény alapján"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Keresés névre, eseményre..."
              className="w-full pl-8 pr-3 py-2 rounded-xl text-xs bg-[#0d0d0d] border border-[#2a2a2a] text-gray-200 placeholder:text-gray-500"
            />
          </div>
        </div>
      </div>

      {/* Állapotok: betöltés, hiba, üres, táblázat */}
      {loading ? (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center text-xs text-gray-400">
          Jelenléti kimutatások betöltése...
        </div>
      ) : error ? (
        <div className="bg-red-500/10 border border-red-500/30 rounded-2xl p-5 flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-red-200">
            <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadReports()}
            className="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-500/20 hover:bg-red-500/30 text-red-100 cursor-pointer shrink-0"
          >
            Újrapróbálás
          </button>
        </div>
      ) : filteredRows.length === 0 ? (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center space-y-2">
          <Users size={24} className="mx-auto text-gray-500" />
          <p className="text-sm font-bold text-gray-200">Nincs megjeleníthető kimutatási sor</p>
          <p className="text-xs text-gray-400">
            A választott szűrőkkel vagy jogosultsági körrel nem található résztvevői adat.
          </p>
        </div>
      ) : (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#262626] bg-[#101010] text-gray-400 uppercase text-[10px] tracking-wider">
                  <th className="py-3 px-4 font-bold">Dolgozó</th>
                  <th className="py-3 px-4 font-bold">Típus</th>
                  <th className="py-3 px-4 font-bold">Jelenlét</th>
                  <th className="py-3 px-4 font-bold">Igazolási mód</th>
                  <th className="py-3 px-4 font-bold">Igazolás ideje</th>
                  <th className="py-3 px-4 font-bold">Partner &amp; Esemény</th>
                  <th className="py-3 px-4 font-bold">Dokumentumok</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#222]">
                {filteredRows.map((row) => {
                  const statusMeta = ATTENDANCE_STATUS_META[row.attendanceStatus] ?? {
                    label: row.attendanceStatus,
                    cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30',
                  };
                  return (
                    <tr key={row.attendeeId} className="hover:bg-[#1a1a1a]/60 align-top">
                      <td className="py-3 px-4">
                        <div className="font-bold text-white">{row.fullName}</div>
                        {row.jobTitle && (
                          <div className="text-[11px] text-gray-400 mt-0.5">{row.jobTitle}</div>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            row.isRegistered
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          }`}
                        >
                          {row.isRegistered ? 'Regisztrált' : 'Külső'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusMeta.cls}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-gray-200">
                        {getReportVerificationMethodLabel(
                          row.verificationMethod,
                          row.attendanceStatus
                        )}
                      </td>
                      <td className="py-3 px-4 text-gray-300 whitespace-nowrap">
                        {formatDateTimeHu(row.recordedAt)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-gray-100">{row.partnerName}</div>
                        <div className="text-gray-300 mt-0.5">{row.eventTitle}</div>
                        <div className="text-[10px] text-gray-500 mt-0.5">
                          {formatDateTimeHu(row.eventDate)} •{' '}
                          {EVENT_STATUS_LABELS[row.eventStatus] || row.eventStatus}
                        </div>
                      </td>
                      <td className="py-3 px-4 min-w-[220px]">
                        {row.documents.length === 0 ? (
                          <span className="text-gray-500 italic">
                            {getReportDocumentDisplayState(null).label}
                          </span>
                        ) : (
                          <div className="space-y-1.5">
                            {row.documents.map((doc) => {
                              const docState = getReportDocumentDisplayState(doc);
                              return (
                                <div
                                  key={doc.id}
                                  className="flex items-center justify-between gap-2 bg-[#0d0d0d] border border-[#262626] rounded-lg px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <div
                                      className={`text-[11px] font-semibold truncate flex items-center gap-1 ${
                                        docState.kind === 'deleted'
                                          ? 'text-gray-400'
                                          : 'text-gray-200'
                                      }`}
                                    >
                                      <FileText size={12} className="shrink-0" />
                                      <span className="truncate">{docState.label}</span>
                                    </div>
                                    {docState.kind === 'deleted' && doc.deletedAt && (
                                      <div className="text-[10px] text-gray-500">
                                        Törölve: {formatDateTimeHu(doc.deletedAt)}
                                      </div>
                                    )}
                                  </div>
                                  {docState.canOpen && (
                                    <button
                                      type="button"
                                      disabled={openingDocId === doc.id}
                                      onClick={() => void handleOpenDocument(doc)}
                                      className="px-2 py-1 rounded-md text-[10px] font-bold bg-[#4165b4]/25 hover:bg-[#4165b4]/40 text-[#93c5fd] border border-[#4165b4]/40 flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                                    >
                                      <ExternalLink size={11} />
                                      Megnyitás
                                    </button>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
