import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Activity,
  Clock,
  Search,
  RefreshCw,
  Trash2,
  Filter,
  User,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  X,
  FileText,
} from 'lucide-react';
import { fetchAuditLogs, clearAuditLogs, type AuditLog } from '../services/auditLogService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import ConfirmDialog from '../components/ConfirmDialog';
import { useToast } from '../components/ToastProvider';

const MODULE_LABELS: Record<string, string> = {
  all: 'Összes modul',
  users: 'Felhasználók & Jogok',
  settings: 'Beállítások',
  articles: 'Cikkek',
  glossary: 'Fogalomtár',
  partners: 'Partnerek',
  moderation: 'Moderáció',
  ads: 'Hirdetések',
  courses: 'Kurzusok',
  books: 'Könyvek',
  tools: 'Szerszámok',
  legal: 'Jogi leírások',
  system: 'Rendszer',
};

function getActionBadgeClass(action: string): { labelClass: string; icon: React.ReactNode } {
  const upper = action.toUpperCase();
  if (upper.includes('DELETE') || upper.includes('REJECT') || upper.includes('REVOKE')) {
    return {
      labelClass: 'bg-red-500/10 text-red-400 border-red-500/30',
      icon: <ShieldAlert size={12} className="text-red-400" />,
    };
  }
  if (upper.includes('CREATE') || upper.includes('APPROVE') || upper.includes('PUBLISH')) {
    return {
      labelClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      icon: <CheckCircle2 size={12} className="text-emerald-400" />,
    };
  }
  if (upper.includes('ROLE') || upper.includes('UPDATE') || upper.includes('INVITE') || upper.includes('TOGGLE')) {
    return {
      labelClass: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
      icon: <AlertTriangle size={12} className="text-amber-400" />,
    };
  }
  return {
    labelClass: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
    icon: <FileText size={12} className="text-blue-400" />,
  };
}

export default function AdminAuditPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModule, setSelectedModule] = useState<string>('all');
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const toast = useToast();
  const {
    cardHighlight,
    cardBorder,
    inputBg,
    innerCardBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeTextColor,
    badgeBgColor,
  } = useAdminTheme();

  const loadLogs = useCallback(async (isSilent = false) => {
    try {
      if (!isSilent) setLoading(true);
      else setRefreshing(true);

      const data = await fetchAuditLogs();
      setLogs(data);
    } catch (err) {
      console.error('Hiba az audit napló betöltésekor:', err);
      toast.error(err instanceof Error ? err.message : 'Hiba az audit napló betöltésekor.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const filteredLogs = useMemo(() => {
    return logs.filter((log) => {
      // Module filter
      if (selectedModule !== 'all' && log.targetModule.toLowerCase() !== selectedModule.toLowerCase()) {
        return false;
      }
      // Search query filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          log.actorEmail.toLowerCase().includes(q) ||
          log.action.toLowerCase().includes(q) ||
          log.targetModule.toLowerCase().includes(q) ||
          (log.details && log.details.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [logs, selectedModule, searchQuery]);

  const handleClearLogs = async () => {
    try {
      await clearAuditLogs();
      setShowClearConfirm(false);
      toast.success('Audit napló ürítve.');
      await loadLogs();
    } catch (err) {
      console.error('Hiba az audit napló ürítésekor:', err);
      toast.error(err instanceof Error ? err.message : 'Hiba az audit napló ürítésekor.');
      setShowClearConfirm(false);
    }
  };

  return (
    <div className="space-y-6" style={{ color: textColor }}>
      <AdminPageHeader
        title="Audit Napló & Műveleti Előzmények"
        description="Adminisztrátori műveletek, jogosultságváltozások és biztonsági események valós idejű naplója"
        icon={<Activity size={22} />}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <>
            <button
              type="button"
              onClick={() => loadLogs(true)}
              disabled={refreshing}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="et-admin-btn-secondary et-focus-ring border px-3.5 py-2"
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              <span>Frissítés</span>
            </button>

            <button
              type="button"
              onClick={() => setShowClearConfirm(true)}
              className="et-admin-btn-danger et-focus-ring px-3.5 py-2"
            >
              <Trash2 size={14} />
              <span>Napló ürítése</span>
            </button>
          </>
        }
      />

      {/* Filter & Search Bar */}
      <div
        style={{ borderColor: cardBorder, color: textColor }}
        className="et-admin-glass et-dashboard-enter p-4 border rounded-2xl space-y-3 md:space-y-0 md:flex md:items-center md:justify-between md:gap-4"
      >
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2" style={{ color: mutedTextColor }} />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Keresés e-mail cím, akció vagy leírás alapján..."
            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
            className="et-admin-input w-full pl-9 pr-8 py-2 text-xs font-medium"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Keresés törlése"
              onClick={() => setSearchQuery('')}
              style={{ color: mutedTextColor }}
              className="et-focus-ring absolute right-2.5 top-1/2 -translate-y-1/2 hover:opacity-80 rounded cursor-pointer"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Module Selector */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Filter size={14} className="shrink-0" style={{ color: mutedTextColor }} />
          <select
            aria-label="Modul szűrő"
            value={selectedModule}
            onChange={(e) => setSelectedModule(e.target.value)}
            style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
            className="et-admin-input text-xs font-bold px-3 py-2 cursor-pointer"
          >
            {Object.entries(MODULE_LABELS).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <span
            style={{
              backgroundColor: badgeBgColor,
              borderColor: `${cardHighlight}40`,
              color: badgeTextColor,
            }}
            className="text-xs border font-mono font-bold px-2.5 py-1.5 rounded-xl shrink-0"
          >
            {filteredLogs.length} bejegyzés
          </span>
        </div>
      </div>

      {/* Logs Table / List */}
      {loading ? (
        <div
          style={{ borderColor: cardBorder, color: mutedTextColor }}
          className="et-admin-glass et-dashboard-enter p-12 border rounded-2xl text-center space-y-3"
        >
          <div
            className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-r-transparent"
            style={{ borderColor: `${cardHighlight} transparent ${cardHighlight} ${cardHighlight}` }}
          />
          <div className="text-xs font-medium">Audit napló adatok betöltése...</div>
        </div>
      ) : filteredLogs.length === 0 ? (
        <AdminEmptyState
          icon={<Activity size={24} />}
          title="Nincs a szűrésnek megfelelő audit bejegyzés"
          description="Próbáld meg megváltoztatni a keresési feltételeket vagy a modul szűrőt."
          cardBorder={cardBorder}
          cardHighlight={cardHighlight}
          textColor={textColor}
          mutedTextColor={mutedTextColor}
        />
      ) : (
        <div
          style={{ borderColor: cardBorder }}
          className="et-admin-glass et-dashboard-enter border rounded-2xl overflow-hidden"
        >
          <div style={{ borderColor: cardBorder }} className="divide-y divide-white/5">
            {filteredLogs.map((log) => {
              const badgeInfo = getActionBadgeClass(log.action);
              const moduleName = MODULE_LABELS[log.targetModule.toLowerCase()] || log.targetModule;

              return (
                <div
                  key={log.id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                >
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-lg border uppercase font-mono ${badgeInfo.labelClass}`}>
                        {badgeInfo.icon}
                        {log.action}
                      </span>
                      <span
                        style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }}
                        className="text-[11px] font-semibold border px-2 py-0.5 rounded-lg"
                      >
                        Modul: {moduleName}
                      </span>
                    </div>

                    <div style={{ color: textColor }} className="text-sm font-semibold leading-relaxed">
                      {log.details || '—'}
                    </div>

                    <div className="flex items-center gap-2 text-xs" style={{ color: mutedTextColor }}>
                      <User size={12} />
                      <span className="font-mono">{log.actorEmail}</span>
                    </div>
                  </div>

                  <div
                    style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }}
                    className="text-xs flex items-center gap-1.5 shrink-0 self-start md:self-auto font-mono px-2.5 py-1.5 rounded-xl border"
                  >
                    <Clock size={13} />
                    {new Date(log.timestamp).toLocaleString('hu-HU', {
                      year: 'numeric',
                      month: '2-digit',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Confirmation Modal for Clearing Audit Logs */}
      <ConfirmDialog
        open={showClearConfirm}
        title="Audit napló ürítése"
        message="Biztosan törölni szeretnéd az összes rögzített audit napló bejegyzést? Ez a művelet visszavonhatatlan, és törli a helyi biztonsági naplókat."
        confirmLabel="Igen, törlés"
        destructive
        onCancel={() => setShowClearConfirm(false)}
        onConfirm={handleClearLogs}
      />
    </div>
  );
}
