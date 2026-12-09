import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Search,
  AlertCircle,
  RefreshCw,
  Users,
  Award,
  CheckCircle2,
  Zap,
  Trash2,
  Calendar,
  Clock,
  Eye,
  UserCheck,
  X,
  HardHat,
} from 'lucide-react';
import type { Profile } from '../lib/supabase';
import { listProfiles, deleteUser, updateProfileRole } from '../services/userService';
import {
  listSafetyExperts,
  grantSafetyExpertAccess,
  revokeSafetyExpertAccess,
  type SafetyExpertRecord,
} from '../services/safetyStudioService';
import { useAuth } from '../contexts/AuthContext';
import { isAdmin as isAdminProfile } from '../lib/permissions';
import {
  getUserTrustProfile,
  setTrustedContributorStatus,
  incrementTrustScore,
  type UserTrustProfile,
} from '../services/trustService';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import { useToast } from '../components/ToastProvider';
import ConfirmDialog from '../components/ConfirmDialog';

const ROLE_BADGE: Record<Profile['role'], { label: string; class: string }> = {
  admin: { label: 'Adminisztrátor', class: 'bg-[#FFC400]/10 text-[#FFC400] border-[#FFC400]/30' },
  editor: { label: 'Szerkesztő', class: 'bg-purple-500/10 text-purple-400 border-purple-500/30' },
  partner: { label: 'Partner (Tulajdonos)', class: 'bg-blue-500/10 text-blue-400 border-blue-500/30' },
  contact: { label: 'Kapcsolattartó', class: 'bg-cyan-500/10 text-cyan-400 border-cyan-500/30' },
  school: { label: 'Iskola', class: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' },
  teacher: { label: 'Tanár / Oktató', class: 'bg-amber-500/10 text-amber-400 border-amber-500/30' },
  student: { label: 'Tanuló', class: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30' },
  user: { label: 'Felhasználó', class: 'bg-gray-500/10 text-gray-400 border-gray-500/30' },
};

type FilterTab = 'all' | 'confirmed' | 'pending' | 'staff' | 'trusted';

function formatHungarianDate(isoString?: string | null): string {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '—';
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${year}.${month}.${day}. ${hours}:${minutes}`;
  } catch {
    return '—';
  }
}

function getTimeAgo(isoString?: string | null): string {
  if (!isoString) return 'Még nem lépett be';
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return '—';
    const now = new Date();
    const diffMs = now.getTime() - d.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 5) return 'Épp most / Aktív';
    if (diffMins < 60) return `${diffMins} perce`;
    if (diffHours < 24) return `${diffHours} órája`;
    if (diffDays === 1) return 'Tegnap';
    if (diffDays < 7) return `${diffDays} napja`;
    return formatHungarianDate(isoString);
  } catch {
    return '—';
  }
}

function checkIsConfirmed(u: Profile): boolean {
  if (u.email_confirmed_at || u.confirmed_at) return true;
  if (u.role === 'admin' || u.role === 'editor') return true;
  return false;
}

interface AdminUsersPageProps {
  initialSearchQuery?: string;
}

export default function AdminUsersPage({ initialSearchQuery }: AdminUsersPageProps = {}) {
  const toast = useToast();
  const [deleteUserTarget, setDeleteUserTarget] = useState<Profile | null>(null);
  const { user: currentUser, profile: currentProfile } = useAuth();
  const isAdmin = isAdminProfile(currentProfile);
  const [users, setUsers] = useState<Profile[]>([]);
  const [trustProfiles, setTrustProfiles] = useState<Record<string, UserTrustProfile>>({});
  const [safetyExpertsMap, setSafetyExpertsMap] = useState<Record<string, SafetyExpertRecord>>({});
  const [safetyExpertsError, setSafetyExpertsError] = useState<string | null>(null);
  const [expertActionUserId, setExpertActionUserId] = useState<string | null>(null);
  const [revokeExpertTarget, setRevokeExpertTarget] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roleUpdateError, setRoleUpdateError] = useState<string | null>(null);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [sqlCopied, setSqlCopied] = useState(false);
  const [search, setSearch] = useState(initialSearchQuery || '');
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [selectedUserDetail, setSelectedUserDetail] = useState<Profile | null>(null);

  useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setSearch(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const refreshSafetyExperts = useCallback(async () => {
    setSafetyExpertsError(null);
    try {
      const experts = await listSafetyExperts();
      const map: Record<string, SafetyExpertRecord> = {};
      experts.forEach((rec) => {
        map[rec.user_id] = rec;
      });
      setSafetyExpertsMap(map);
    } catch (err) {
      setSafetyExpertsError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni a munkavédelmi szakértői státuszokat.'
      );
    }
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await listProfiles();
      setUsers(data);

      const trustMap: Record<string, UserTrustProfile> = {};
      await Promise.all(
        data.map(async (u) => {
          trustMap[u.id] = await getUserTrustProfile(u.id);
        })
      );
      setTrustProfiles(trustMap);
      await refreshSafetyExperts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba történt a felhasználók betöltésekor.');
    } finally {
      setLoading(false);
    }
  }, [refreshSafetyExperts]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  async function handleToggleTrusted(userId: string, currentStatus: boolean) {
    try {
      const updated = await setTrustedContributorStatus(userId, !currentStatus);
      setTrustProfiles((prev) => ({
        ...prev,
        [userId]: updated,
      }));
    } catch (err) {
      console.error('Hiba a megbízható státusz módosításakor:', err);
      toast.error(err instanceof Error ? err.message : 'Hiba a megbízható státusz módosításakor.');
    }
  }

  async function handleAdjustScore(userId: string, delta: number) {
    try {
      const updated = await incrementTrustScore(userId, delta);
      setTrustProfiles((prev) => ({
        ...prev,
        [userId]: updated,
      }));
    } catch (err) {
      console.error('Hiba a bizalmi pontszám módosításakor:', err);
      toast.error(err instanceof Error ? err.message : 'Hiba a bizalmi pontszám módosításakor.');
    }
  }

  async function handleGrantSafetyExpert(targetUser: Profile) {
    if (!isAdmin) {
      toast.error('Kizárólag Adminisztrátor jelölhet ki munkavédelmi szakértőt.');
      return;
    }
    if (expertActionUserId === targetUser.id) return;
    setExpertActionUserId(targetUser.id);
    try {
      await grantSafetyExpertAccess(targetUser.id);
      await refreshSafetyExperts();
      toast.success(`Munkavédelmi szakértői jogosultság megadva: ${targetUser.full_name || targetUser.email || targetUser.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült megadni a szakértői jogosultságot.');
    } finally {
      setExpertActionUserId(null);
    }
  }

  async function confirmRevokeSafetyExpert(targetUser: Profile) {
    if (!isAdmin) {
      toast.error('Kizárólag Adminisztrátor vonhat vissza szakértői jogosultságot.');
      return;
    }
    if (expertActionUserId === targetUser.id) return;
    setExpertActionUserId(targetUser.id);
    try {
      await revokeSafetyExpertAccess(targetUser.id);
      await refreshSafetyExperts();
      toast.success(`Munkavédelmi szakértői jogosultság visszavonva: ${targetUser.full_name || targetUser.email || targetUser.id}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült visszavonni a szakértői jogosultságot.');
    } finally {
      setExpertActionUserId(null);
    }
  }

  function handleDeleteUser(userToDelete: Profile) {
    setDeleteUserTarget(userToDelete);
  }

  async function confirmDeleteUser(userToDelete: Profile) {
    setDeletingId(userToDelete.id);
    try {
      await deleteUser(userToDelete.id);
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
      if (selectedUserDetail?.id === userToDelete.id) {
        setSelectedUserDetail(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'A felhasználó törlése nem sikerült.');
    } finally {
      setDeletingId(null);
    }
  }

  // Calculate Summary Statistics
  const stats = useMemo(() => {
    const total = users.length;
    let confirmed = 0;
    let pending = 0;

    users.forEach((u) => {
      if (checkIsConfirmed(u)) {
        confirmed++;
      } else {
        pending++;
      }
    });

    const trustedCount = Object.values(trustProfiles).filter((tp) => tp.autoApprovalEnabled).length;

    return { total, confirmed, pending, trustedCount };
  }, [users, trustProfiles]);

  // Filtering Logic
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      // Search filter
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.full_name ?? '').toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        u.id.toLowerCase().includes(q);

      if (!matchesSearch) return false;

      const isConfirmed = checkIsConfirmed(u);
      const tp = trustProfiles[u.id];

      if (activeTab === 'confirmed') return isConfirmed;
      if (activeTab === 'pending') return !isConfirmed;
      if (activeTab === 'staff') {
        return (
          u.role === 'admin' ||
          u.role === 'editor' ||
          safetyExpertsMap[u.id]?.status === 'active'
        );
      }
      if (activeTab === 'trusted') return tp?.autoApprovalEnabled || tp?.isTrusted;

      return true;
    });
  }, [users, search, activeTab, trustProfiles, safetyExpertsMap]);

  useEffect(() => {
    if (search && filteredUsers.length > 0) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`admin-user-${filteredUsers[0].id}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('ring-4', 'ring-amber-400', 'transition-all');
          setTimeout(() => {
            el.classList.remove('ring-4', 'ring-amber-400');
          }, 2500);
        }
      }, 200);
      return () => clearTimeout(timer);
    }
  }, [search, filteredUsers]);

  const {
    cardBg,
    cardHighlight,
    cardBorder,
    headerBg,
    inputBg,
    innerCardBg,
    skeletonBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeTextColor,
    badgeBgColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };

  return (
    <div className="space-y-6" style={{ color: textColor }}>
      <AdminPageHeader
        title="Felhasználók & Jogosultságok Kezelője"
        description="Regisztrált fiókok, szerepkörök, e-mail visszagazolás státuszok és auto-publikációs bizalmi pontok."
        icon={<Users size={22} />}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <>
            <button
              type="button"
              onClick={() => setShowSqlModal(true)}
              style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}45`, color: badgeTextColor }}
              className="et-admin-btn-secondary et-focus-ring border px-3.5 py-2"
            >
              📋 Supabase SQL Javító Script
            </button>
            {!loading && (
              <button
                type="button"
                onClick={loadUsers}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Adatok Frissítése
              </button>
            )}
          </>
        }
      />

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 border rounded-2xl flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400 shrink-0">
            <Users size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider block truncate" style={{ color: mutedTextColor }}>Összes Felhasználó</span>
            <span style={{ color: textColor }} className="text-xl sm:text-2xl font-black tabular-nums">{stats.total} fő</span>
          </div>
        </div>

        <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 border rounded-2xl flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
            <UserCheck size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider block truncate" style={{ color: mutedTextColor }}>Megerősített Fiókok</span>
            <span className="text-xl sm:text-2xl font-black text-emerald-400 tabular-nums">{stats.confirmed} fiók</span>
          </div>
        </div>

        <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 border rounded-2xl flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
            <Clock size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider block truncate" style={{ color: mutedTextColor }}>Megerősítésre Vár</span>
            <span className="text-xl sm:text-2xl font-black text-amber-400 tabular-nums">{stats.pending} fiók</span>
          </div>
        </div>

        <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-kpi-card et-dashboard-enter p-4 border rounded-2xl flex items-center gap-3.5">
          <div style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}40`, color: badgeTextColor }} className="w-11 h-11 rounded-xl border flex items-center justify-center shrink-0">
            <Zap size={20} />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider block truncate" style={{ color: mutedTextColor }}>Megbízható Feltöltők</span>
            <span style={{ color: badgeTextColor }} className="text-xl sm:text-2xl font-black tabular-nums">{stats.trustedCount} fő</span>
          </div>
        </div>
      </div>

      {/* Trust System Info Banner */}
      <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-dashboard-enter p-4 border rounded-2xl flex items-start gap-3 text-xs">
        <Zap size={18} style={{ color: badgeTextColor }} className="shrink-0 mt-0.5" />
        <div className="space-y-1">
          <strong className="text-sm font-bold block" style={{ color: textColor }}>Szakmai Moderációs és Bizalmi Rendszer (Auto-Approve Invariant):</strong>
          <p className="leading-relaxed" style={{ color: mutedTextColor }}>
            A legalább <strong>50 bizalmi ponttal</strong> rendelkező vagy kézzel megjelölt <strong>Megbízható Feltöltők</strong> által írt szakmai tudástári cikkek automatikusan publikálásra kerülnek a moderációs várakozási sor megkerülésével.
          </p>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3">
          <AlertCircle size={18} className="text-red-400 shrink-0" />
          <p className="text-red-400 text-xs flex-1">{error}</p>
          <button onClick={loadUsers} className="text-red-400 text-xs font-bold hover:text-red-300">Újrapróbálás</button>
        </div>
      )}

      {roleUpdateError && (
        <div className="p-4 bg-red-950/60 border border-red-500/40 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200">
          <div className="flex items-center gap-3">
            <AlertCircle size={20} className="text-red-400 shrink-0" />
            <div>
              <strong className="block text-white font-bold">A szerepkör mentése nem sikerült az adatbázisban!</strong>
              <span>{roleUpdateError}</span>
            </div>
          </div>
          <button
            onClick={() => setShowSqlModal(true)}
            className="px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white font-extrabold rounded-lg shrink-0 cursor-pointer shadow-md"
          >
            📋 Supabase SQL Javítása
          </button>
        </div>
      )}

      {/* Controls Bar: Search & Filter Tabs */}
      <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border rounded-2xl p-3 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Filter Tabs */}
        <div style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="flex items-center gap-1.5 p-1 border rounded-xl overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab('all')}
            style={
              activeTab === 'all'
                ? { backgroundColor: cardHighlight, color: highlightTextColor }
                : { color: textColor }
            }
            className={`et-focus-ring px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${activeTab === 'all' ? 'font-extrabold shadow-sm' : 'hover:opacity-80'
              }`}
          >
            Összes ({stats.total})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('confirmed')}
            style={
              activeTab === 'confirmed'
                ? { backgroundColor: '#10B981', color: '#000000' }
                : { color: textColor }
            }
            className={`et-focus-ring px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${activeTab === 'confirmed' ? 'font-extrabold shadow-sm' : 'hover:opacity-80'
              }`}
          >
            Megerősített ({stats.confirmed})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('pending')}
            style={
              activeTab === 'pending'
                ? { backgroundColor: '#F59E0B', color: '#000000' }
                : { color: textColor }
            }
            className={`et-focus-ring px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${activeTab === 'pending' ? 'font-extrabold shadow-sm' : 'hover:opacity-80'
              }`}
          >
            Megerősítésre Vár ({stats.pending})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('staff')}
            style={
              activeTab === 'staff'
                ? { backgroundColor: '#3B82F6', color: '#FFFFFF' }
                : { color: textColor }
            }
            className={`et-focus-ring px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${activeTab === 'staff' ? 'font-extrabold shadow-sm' : 'hover:opacity-80'
              }`}
          >
            Adminok &amp; Szerkesztők
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('trusted')}
            style={
              activeTab === 'trusted'
                ? { backgroundColor: '#A855F7', color: '#FFFFFF' }
                : { color: textColor }
            }
            className={`et-focus-ring px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${activeTab === 'trusted' ? 'font-extrabold shadow-sm' : 'hover:opacity-80'
              }`}
          >
            Megbízhatóak ({stats.trustedCount})
          </button>
        </div>

        {/* Search Field */}
        <div className="relative w-full lg:w-72 shrink-0">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2" style={{ color: mutedTextColor }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Keresés e-mail, név, ID..."
            style={fieldStyle}
            className="et-admin-input w-full pl-9 pr-3 py-2 text-xs placeholder-gray-500"
          />
        </div>
      </div>

      {/* Main Data Table */}
      {safetyExpertsError && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-3 text-xs text-amber-300 flex items-center justify-between gap-2">
          <span>
            <strong>Munkavédelmi szakértői státusz figyelmeztetés:</strong> {safetyExpertsError}
          </span>
          <button
            type="button"
            onClick={() => void refreshSafetyExperts()}
            className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500/30 rounded-lg font-bold text-[11px] cursor-pointer shrink-0"
          >
            Újrapróbálás
          </button>
        </div>
      )}
      <div style={{ borderColor: cardBorder }} className="et-admin-glass et-dashboard-enter border rounded-2xl overflow-hidden">
        <div tabIndex={0} role="region" aria-label="Felhasználók táblázata" className="et-admin-table-wrap">
          <table className="et-admin-table">
            <thead>
              <tr style={{ backgroundColor: headerBg, borderColor: cardBorder, color: mutedTextColor }} className="border-b font-bold uppercase tracking-wider">
                <th className="px-4 py-3.5">Felhasználó / E-mail</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Szerepkör</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Munkavédelmi Szakértő</th>
                <th className="px-4 py-3.5 whitespace-nowrap">E-mail Visszaigazolás</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Regisztrált</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Utolsó Aktivitás</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Bizalmi Pont (Trust)</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Auto-Publikáció</th>
                <th className="px-4 py-3.5 whitespace-nowrap text-right">Műveletek</th>
              </tr>
            </thead>
            <tbody style={{ borderColor: cardBorder }} className="divide-y divide-white/5">
              {loading &&
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="animate-pulse">
                    <td className="px-4 py-4"><div style={{ backgroundColor: skeletonBg }} className="h-4 w-48 rounded" /></td>
                    <td className="px-4 py-4"><div style={{ backgroundColor: skeletonBg }} className="h-5 w-20 rounded-full" /></td>
                    <td className="px-4 py-4"><div style={{ backgroundColor: skeletonBg }} className="h-5 w-28 rounded-md" /></td>
                    <td className="px-4 py-4"><div style={{ backgroundColor: skeletonBg }} className="h-5 w-24 rounded-md" /></td>
                    <td className="px-4 py-4"><div style={{ backgroundColor: skeletonBg }} className="h-4 w-28 rounded" /></td>
                    <td className="px-4 py-4"><div style={{ backgroundColor: skeletonBg }} className="h-4 w-24 rounded" /></td>
                    <td className="px-4 py-4"><div style={{ backgroundColor: skeletonBg }} className="h-5 w-20 rounded-md" /></td>
                    <td className="px-4 py-4"><div style={{ backgroundColor: skeletonBg }} className="h-5 w-24 rounded-md" /></td>
                    <td className="px-4 py-4 text-right"><div style={{ backgroundColor: skeletonBg }} className="h-7 w-20 rounded-xl ml-auto" /></td>
                  </tr>
                ))}

              {!loading && filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-4 py-16 text-center">
                    <Users size={36} className="mx-auto text-gray-500 mb-3" />
                    <p className="text-gray-400 font-bold text-sm">Nincs megjeleníthető felhasználó a megadott szűrőkkel.</p>
                    <p className="text-gray-500 text-xs mt-1">Próbáld meg tisztítani a keresési mezőt vagy a szűrőfüleket.</p>
                  </td>
                </tr>
              )}

              {!loading &&
                filteredUsers.map((u) => {
                  const badge = ROLE_BADGE[u.role] || ROLE_BADGE.user;
                  const tp = trustProfiles[u.id] || { trustScore: 10, isTrusted: false, autoApprovalEnabled: false };
                  const isSelf = (currentUser?.id && u.id === currentUser.id) || (currentUser?.email && u.email && currentUser.email.toLowerCase() === u.email.toLowerCase());
                  const isDeleting = deletingId === u.id;
                  const isConfirmed = checkIsConfirmed(u);

                  const confirmDateStr = u.email_confirmed_at || u.confirmed_at;
                  const lastActiveIso = u.last_sign_in_at || u.updated_at || u.created_at;

                  async function handleRoleChange(userId: string, newRole: string) {
                    if (newRole === '__grant_safety_expert__') {
                      await handleGrantSafetyExpert(u);
                      return;
                    }
                    if (newRole === '__revoke_safety_expert__') {
                      setRevokeExpertTarget(u);
                      return;
                    }
                    if (!isAdmin) {
                      toast.error('Kizárólag Adminisztrátor módosíthatja a platform szerepköröket.');
                      return;
                    }
                    setRoleUpdateError(null);
                    // Optimistic UI update so select dropdown responds instantly
                    setUsers((prev) =>
                      prev.map((item) => (item.id === userId ? { ...item, role: newRole as Profile['role'] } : item))
                    );
                    try {
                      await updateProfileRole(userId, newRole);
                      setUsers((prev) =>
                        prev.map((item) => (item.id === userId ? { ...item, role: newRole as Profile['role'] } : item))
                      );
                    } catch (err: unknown) {
                      await loadUsers(); // Rollback on failure
                      const msg = err instanceof Error ? err.message : 'A szerepkör módosítása nem sikerült.';
                      setRoleUpdateError(msg);
                    }
                  }

                  return (
                    <tr key={u.id} id={`admin-user-${u.id}`}>
                      {/* User Info */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-3">
                          <div style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }} className="w-9 h-9 rounded-full border flex items-center justify-center font-bold text-xs shrink-0">
                            {(u.full_name || u.email || 'U').substring(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <span style={{ color: textColor }} className="font-bold block truncate max-w-[200px]">
                              {u.full_name || 'Nincs név megadva'}
                            </span>
                            <span className="text-gray-400 font-mono text-[11px] block truncate max-w-[200px]">
                              {u.email || 'Nincs e-mail'}
                            </span>
                          </div>
                        </div>
                      </td>

                      {/* Role Badge / Interactive Dropdown */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {isAdmin ? (
                          isSelf ? (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.class}`}>
                                {badge.label}
                              </span>
                              <span className="text-[10px] text-gray-500 font-medium">(Saját fiók)</span>
                              {safetyExpertsMap[u.id]?.status === 'active' ? (
                                <button
                                  type="button"
                                  disabled={expertActionUserId === u.id}
                                  onClick={() => setRevokeExpertTarget(u)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 hover:bg-red-500/15 hover:text-red-300 hover:border-red-500/30 transition-colors cursor-pointer disabled:opacity-40"
                                  title="Munkavédelmi szakértői jog visszavonása"
                                >
                                  <HardHat size={11} /> ✓ Szakértő
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={expertActionUserId === u.id}
                                  onClick={() => void handleGrantSafetyExpert(u)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30 hover:bg-emerald-500/20 transition-colors cursor-pointer disabled:opacity-40"
                                >
                                  <HardHat size={11} /> + Szakértővé jelölés
                                </button>
                              )}
                            </div>
                          ) : (
                            <select
                              value={u.role}
                              disabled={expertActionUserId === u.id}
                              onChange={(e) => handleRoleChange(u.id, e.target.value)}
                              style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                              className="border text-xs font-bold rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-amber-400 cursor-pointer disabled:opacity-50"
                            >
                              <option value="student">Tanuló (Student)</option>
                              <option value="user">Felhasználó (User)</option>
                              <option value="editor">Szerkesztő (Editor)</option>
                              <option value="partner">Partner Tulajdonos (Partner)</option>
                              <option value="contact">Kapcsolattartó (Contact)</option>
                              <option value="school">Iskola (School)</option>
                              <option value="teacher">Tanár / Oktató (Teacher)</option>
                              <option value="admin">Adminisztrátor (Admin)</option>
                              <optgroup label="Munkavédelmi Stúdió (kiegészítő)">
                                {safetyExpertsMap[u.id]?.status === 'active' ? (
                                  <option value="__revoke_safety_expert__">✓ Munkavédelmi szakértő (Visszavonás)</option>
                                ) : (
                                  <option value="__grant_safety_expert__">+ Kijelölés munkavédelmi szakértőnek</option>
                                )}
                              </optgroup>
                            </select>
                          )
                        ) : (
                          <span className={`inline-flex items-center px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.class}`}>
                            {badge.label}
                          </span>
                        )}
                      </td>

                      {/* Safety Expert Status & Actions */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {(() => {
                          const expertRecord = safetyExpertsMap[u.id];
                          const isBusy = expertActionUserId === u.id;
                          const isActiveExpert = expertRecord?.status === 'active';
                          const isRevokedExpert = expertRecord?.status === 'revoked';

                          return (
                            <div className="flex items-center gap-2">
                              {isActiveExpert ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                                  <HardHat size={12} /> Aktív szakértő
                                </span>
                              ) : isRevokedExpert ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/10 text-amber-400 border border-amber-500/20">
                                  Visszavont
                                </span>
                              ) : (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-gray-500/10 text-gray-400 border border-gray-500/20">
                                  Nem szakértő
                                </span>
                              )}

                              {isAdmin && (
                                isActiveExpert ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => setRevokeExpertTarget(u)}
                                    className="px-2 py-0.5 text-[10px] font-bold rounded-md border border-red-500/30 bg-red-500/10 text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                  >
                                    {isBusy ? 'Folyamatban...' : 'Visszavonás'}
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleGrantSafetyExpert(u)}
                                    className="px-2 py-0.5 text-[10px] font-bold rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/20 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                                  >
                                    {isBusy ? 'Folyamatban...' : isRevokedExpert ? 'Újrakijelölés' : 'Kijelölés'}
                                  </button>
                                )
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Email Confirmation Status */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {isConfirmed ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md">
                              <CheckCircle2 size={12} /> Megerősítve ✓
                            </span>
                            {confirmDateStr && (
                              <span className="text-[10px] text-gray-500 block font-mono">
                                {formatHungarianDate(confirmDateStr)}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
                            <Clock size={12} /> Várakozik...
                          </span>
                        )}
                      </td>

                      {/* Registration Date */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-gray-300 font-medium">
                          <Calendar size={13} className="text-gray-500 shrink-0" />
                          <span className="font-mono text-[11px]">{formatHungarianDate(u.created_at)}</span>
                        </div>
                      </td>

                      {/* Last Active Timestamp */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 text-gray-300 font-medium">
                          <Clock size={13} className="text-gray-500 shrink-0" />
                          <span className="text-[11px]">{getTimeAgo(lastActiveIso)}</span>
                        </div>
                      </td>

                      {/* Trust Score Adjustment */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            style={
                              tp.trustScore >= 50
                                ? undefined
                                : { backgroundColor: `${cardHighlight}15`, borderColor: `${cardHighlight}30`, color: cardHighlight }
                            }
                            className={`inline-flex items-center gap-1 font-extrabold text-[11px] px-2 py-0.5 rounded-md border ${tp.trustScore >= 50
                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                : ''
                              }`}
                          >
                            <Award size={12} /> {tp.trustScore} pt
                          </span>
                          <button
                            onClick={() => handleAdjustScore(u.id, 10)}
                            title="+10 bizalmi pont adása"
                            style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }}
                            className="px-1.5 py-0.5 text-[10px] font-bold border rounded hover:opacity-90 transition-colors cursor-pointer"
                          >
                            +10
                          </button>
                        </div>
                      </td>

                      {/* Auto Approval Status */}
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <button
                          onClick={() => handleToggleTrusted(u.id, tp.isTrusted)}
                          style={
                            tp.isTrusted || tp.autoApprovalEnabled
                              ? undefined
                              : { backgroundColor: cardBg, borderColor: cardBorder, color: textColor }
                          }
                          className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border transition-all cursor-pointer ${tp.isTrusted || tp.autoApprovalEnabled
                              ? 'bg-purple-500/15 text-purple-300 border-purple-500/30 hover:bg-purple-500/25'
                              : 'hover:opacity-80'
                            }`}
                        >
                          {tp.isTrusted ? '✓ Auto-Publikál' : '+ Megbízhatóvá tétel'}
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5 whitespace-nowrap text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Details Button */}
                          <button
                            onClick={() => setSelectedUserDetail(u)}
                            title="Részletes adatok megtekintése"
                            style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }}
                            className="p-1.5 border hover:opacity-80 rounded-lg transition-colors cursor-pointer"
                          >
                            <Eye size={14} />
                          </button>

                          {/* Delete Button */}
                          <button
                            onClick={() => handleDeleteUser(u)}
                            disabled={isSelf || isDeleting}
                            title={isSelf ? 'Saját magadat nem törölheted' : 'Felhasználói fiók törlése'}
                            className={`p-1.5 rounded-lg border transition-all cursor-pointer ${isSelf
                                ? 'opacity-30 cursor-not-allowed bg-gray-800 text-gray-600 border-gray-700'
                                : 'bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20 hover:border-red-500/40'
                              }`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Full Details Modal */}
      {selectedUserDetail && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder, color: textColor }} className="border rounded-3xl w-full max-w-xl overflow-hidden shadow-2xl space-y-0">
            {/* Modal Header */}
            <div style={{ backgroundColor: headerBg, borderColor: cardBorder }} className="p-6 border-b flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }} className="w-10 h-10 rounded-2xl border flex items-center justify-center font-black text-sm">
                  {(selectedUserDetail.full_name || selectedUserDetail.email || 'U').substring(0, 2).toUpperCase()}
                </div>
                <div>
                  <h3 style={{ color: textColor }} className="text-base font-extrabold">
                    {selectedUserDetail.full_name || 'Névtelen Felhasználó'}
                  </h3>
                  <p className="text-xs text-gray-400 font-mono">{selectedUserDetail.email || 'Nincs e-mail'}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedUserDetail(null)}
                className="p-2 text-gray-400 hover:text-white rounded-xl transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Body: Full Information Audit */}
            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Felhasználói ID (UUID)</span>
                  <span style={{ color: textColor }} className="font-mono text-[11px] block truncate select-all">{selectedUserDetail.id}</span>
                </div>

                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Rendszer Szerepkör</span>
                  <span style={{ color: cardHighlight }} className="font-bold block capitalize">{selectedUserDetail.role}</span>
                </div>

                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Regisztráció Időpontja</span>
                  <span style={{ color: textColor }} className="font-mono block">{formatHungarianDate(selectedUserDetail.created_at)}</span>
                </div>

                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Utolsó Aktivitás / Belépés</span>
                  <span className="font-mono text-emerald-400 block">
                    {formatHungarianDate(selectedUserDetail.last_sign_in_at || selectedUserDetail.updated_at || selectedUserDetail.created_at)}
                  </span>
                </div>

                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">E-mail Visszaigazolás Status</span>
                  {checkIsConfirmed(selectedUserDetail) ? (
                    <span className="font-bold text-emerald-400 block">
                      Megerősítve ✓ {selectedUserDetail.email_confirmed_at || selectedUserDetail.confirmed_at ? `(${formatHungarianDate(selectedUserDetail.email_confirmed_at || selectedUserDetail.confirmed_at)})` : ''}
                    </span>
                  ) : (
                    <span className="font-bold text-amber-400 block">
                      Megerősítésre vár ⏳ (Függőben)
                    </span>
                  )}
                </div>

                <div style={{ backgroundColor: inputBg, borderColor: cardBorder }} className="p-3 border rounded-xl space-y-1">
                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">Bizalmi Pontszám (Trust)</span>
                  <span style={{ color: cardHighlight }} className="font-extrabold block">
                    {(trustProfiles[selectedUserDetail.id]?.trustScore || 10)} pont
                  </span>
                </div>
              </div>

              {/* Action Buttons in Modal */}
              <div style={{ borderColor: cardBorder }} className="pt-4 border-t flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => handleToggleTrusted(selectedUserDetail.id, trustProfiles[selectedUserDetail.id]?.isTrusted || false)}
                    className="px-4 py-2 bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold rounded-xl hover:bg-purple-500/30 transition-colors cursor-pointer text-xs"
                  >
                    {trustProfiles[selectedUserDetail.id]?.isTrusted ? '✓ Auto-Publikációs Jog Visszavonása' : '+ Megbízható Feltöltővé Tétel'}
                  </button>

                  {isAdmin && (
                    safetyExpertsMap[selectedUserDetail.id]?.status === 'active' ? (
                      <button
                        type="button"
                        disabled={expertActionUserId === selectedUserDetail.id}
                        onClick={() => setRevokeExpertTarget(selectedUserDetail)}
                        className="px-4 py-2 bg-amber-500/15 text-amber-300 border border-amber-500/30 font-bold rounded-xl hover:bg-amber-500/25 transition-colors cursor-pointer text-xs flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <HardHat size={14} />
                        {expertActionUserId === selectedUserDetail.id ? 'Folyamatban...' : 'Szakértői Jog Visszavonása'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={expertActionUserId === selectedUserDetail.id}
                        onClick={() => void handleGrantSafetyExpert(selectedUserDetail)}
                        className="px-4 py-2 bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-bold rounded-xl hover:bg-emerald-500/25 transition-colors cursor-pointer text-xs flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <HardHat size={14} />
                        {expertActionUserId === selectedUserDetail.id
                          ? 'Folyamatban...'
                          : safetyExpertsMap[selectedUserDetail.id]?.status === 'revoked'
                          ? 'Szakértői Jog Újrakijelölése'
                          : 'Kijelölés Munkavédelmi Szakértőnek'}
                      </button>
                    )
                  )}
                </div>

                <button
                  onClick={() => handleDeleteUser(selectedUserDetail)}
                  disabled={!isAdmin || currentUser?.id === selectedUserDetail.id || deletingId === selectedUserDetail.id}
                  className="px-4 py-2 bg-red-500/10 text-red-400 border border-red-500/20 font-bold rounded-xl hover:bg-red-500/20 transition-colors cursor-pointer text-xs flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Trash2 size={14} /> Fiók Törlése
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SQL MIGRATION HELPER MODAL */}
      {showSqlModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fade-in">
          <div style={{ backgroundColor: cardBg, borderColor: cardBorder }} className="border rounded-2xl p-6 md:p-8 max-w-2xl w-full space-y-5 shadow-2xl relative text-xs">
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Zap size={20} style={{ color: cardHighlight }} /> Supabase SQL Javító Migrációs Script
              </h3>
              <button onClick={() => setShowSqlModal(false)} className="text-gray-400 hover:text-white p-1">
                <X size={20} />
              </button>
            </div>

            <p className="text-gray-300 leading-relaxed">
              Ha a Supabase adatbázisodban még nem futott le az <code>update_user_platform_role</code> tárolt eljárás, vagy az RLS házirend megakadályozza a szerepkör frissítést, másold ki az alábbi SQL kódblokkot és futtasd le a <strong>Supabase Dashboard -&gt; SQL Editor</strong> felületén:
            </p>

            <div className="relative">
              <pre className="p-4 bg-black/90 border border-gray-800 rounded-xl font-mono text-[11px] text-amber-300 overflow-x-auto max-h-60 leading-relaxed">
{`CREATE OR REPLACE FUNCTION public.update_user_platform_role(target_user_id uuid, new_role text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.is_admin_role() THEN
    RAISE EXCEPTION 'Nincs jogosultság a szerepkör módosításához.' USING ERRCODE = '42501';
  END IF;

  IF new_role NOT IN ('user', 'editor', 'partner', 'school', 'teacher', 'contact', 'student', 'moderator', 'admin') THEN
    RAISE EXCEPTION 'Érvénytelen szerepkör: %', new_role;
  END IF;

  UPDATE public.profiles
  SET role = new_role, updated_at = now()
  WHERE id = target_user_id;

  UPDATE auth.users
  SET raw_user_meta_data =
    COALESCE(raw_user_meta_data, '{}'::jsonb) ||
    jsonb_build_object('role', new_role, 'user_type', new_role)
  WHERE id = target_user_id;

  RETURN jsonb_build_object('success', true, 'user_id', target_user_id, 'role', new_role);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_user_platform_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_user_platform_role(uuid, text) TO authenticated, service_role;

DROP POLICY IF EXISTS "Admins update all profiles" ON public.profiles;
CREATE POLICY "Admins update all profiles" ON public.profiles
FOR UPDATE TO authenticated
USING (public.is_admin_role())
WITH CHECK (public.is_admin_role());`}
              </pre>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                onClick={() => {
                  const sqlText = `CREATE OR REPLACE FUNCTION public.update_user_platform_role(target_user_id uuid, new_role text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' AND NOT public.is_admin_role() THEN
    RAISE EXCEPTION 'Nincs jogosultság a szerepkör módosításához.' USING ERRCODE = '42501';
  END IF;

  IF new_role NOT IN ('user', 'editor', 'partner', 'school', 'teacher', 'contact', 'student', 'moderator', 'admin') THEN
    RAISE EXCEPTION 'Érvénytelen szerepkör: %', new_role;
  END IF;

  UPDATE public.profiles
  SET role = new_role, updated_at = now()
  WHERE id = target_user_id;

  UPDATE auth.users
  SET raw_user_meta_data =
    COALESCE(raw_user_meta_data, '{}'::jsonb) ||
    jsonb_build_object('role', new_role, 'user_type', new_role)
  WHERE id = target_user_id;

  RETURN jsonb_build_object('success', true, 'user_id', target_user_id, 'role', new_role);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_user_platform_role(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_user_platform_role(uuid, text) TO authenticated, service_role;

DROP POLICY IF EXISTS "Admins update all profiles" ON public.profiles;
CREATE POLICY "Admins update all profiles" ON public.profiles
FOR UPDATE TO authenticated
USING (public.is_admin_role())
WITH CHECK (public.is_admin_role());`;
                  navigator.clipboard.writeText(sqlText).catch(() => {});
                  setSqlCopied(true);
                  setTimeout(() => setSqlCopied(false), 3000);
                }}
                style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                className="et-admin-btn-primary et-focus-ring px-5 py-2.5 shadow-md"
              >
                {sqlCopied ? '✓ Másolva a Vágólapra!' : '📋 SQL Kód Másolása Vágólapra'}
              </button>
              <button
                type="button"
                onClick={() => setShowSqlModal(false)}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-4 py-2.5"
              >
                Bezárás
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(deleteUserTarget)}
        title="Felhasználó törlése"
        message={
          deleteUserTarget
            ? `Biztosan törölni szeretnéd "${deleteUserTarget.full_name || deleteUserTarget.email}" fiókját? Ez a művelet visszavonhatatlan!`
            : ''
        }
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          if (deleteUserTarget) await confirmDeleteUser(deleteUserTarget);
          setDeleteUserTarget(null);
        }}
        onCancel={() => setDeleteUserTarget(null)}
      />
      <ConfirmDialog
        open={Boolean(revokeExpertTarget)}
        title="Munkavédelmi szakértői jogosultság visszavonása"
        message={
          revokeExpertTarget
            ? `Biztosan visszavonod "${revokeExpertTarget.full_name || revokeExpertTarget.email}" munkavédelmi szakértői jogosultságát? A visszavonás után a Stúdió-hozzáférése azonnal megszűnik.`
            : ''
        }
        confirmLabel="Visszavonás"
        destructive
        onConfirm={async () => {
          const target = revokeExpertTarget;
          setRevokeExpertTarget(null);
          if (target) await confirmRevokeSafetyExpert(target);
        }}
        onCancel={() => setRevokeExpertTarget(null)}
      />
    </div>
  );
}
