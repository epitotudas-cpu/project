import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Package,
  Plus,
  Search,
  Edit2,
  Trash2,
  AlertCircle,
  RefreshCw,
  X,
  Save,
  BookOpen,
  Clock,
  Users,
  Briefcase,
  ChevronUp,
  ChevronDown,
  ListOrdered,
  Unlink,
} from 'lucide-react';
import {
  listOwnSafetyPackages,
  createSafetyPackage,
  updateSafetyPackage,
  deleteSafetyPackage,
  listSafetyPackageRules,
  addRuleToSafetyPackage,
  removeRuleFromSafetyPackage,
  reorderSafetyPackageRules,
  listOwnSafetyRoles,
  SafetyPackageConflictError,
  type SafetyStudioPackage,
  type SafetyStudioPackageRule,
  type SafetyStudioPackageStatus,
  type SafetyStudioPackageCreateInput,
  type SafetyStudioRole,
} from '../services/safetyStudioPackagesService';
import {
  listOwnSafetyRules,
  type SafetyStudioRule,
  type SafetyRuleTargetAudience,
} from '../services/safetyStudioService';
import { useToast } from './ToastProvider';
import ConfirmDialog from './ConfirmDialog';

type PackageStatusFilter = 'all' | SafetyStudioPackageStatus;

const PACKAGE_STATUS_META: Record<SafetyStudioPackageStatus, { label: string; cls: string }> = {
  draft: { label: 'Piszkozat', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  active: { label: 'Aktív', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  archived: { label: 'Archivált', cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30' },
};

const AUDIENCE_OPTIONS: { value: SafetyRuleTargetAudience; label: string }[] = [
  { value: 'munkavállaló', label: 'Munkavállaló' },
  { value: 'szakember', label: 'Szakember' },
];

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

interface PackageFormState {
  title: string;
  description: string;
  target_role_id: string;
  target_role_label: string;
  target_audience: SafetyRuleTargetAudience[];
  estimated_minutes: number;
  status: SafetyStudioPackageStatus;
}

function createEmptyPackageForm(): PackageFormState {
  return {
    title: '',
    description: '',
    target_role_id: '',
    target_role_label: '',
    target_audience: ['munkavállaló', 'szakember'],
    estimated_minutes: 15,
    status: 'draft',
  };
}

function packageToFormState(pkg: SafetyStudioPackage): PackageFormState {
  return {
    title: pkg.title,
    description: pkg.description || '',
    target_role_id: pkg.target_role_id || '',
    target_role_label: pkg.target_role_label || '',
    target_audience:
      Array.isArray(pkg.target_audience) && pkg.target_audience.length > 0
        ? [...pkg.target_audience]
        : ['munkavállaló', 'szakember'],
    estimated_minutes: pkg.estimated_minutes || 15,
    status: pkg.status,
  };
}

export default function SafetyPackagesTab() {
  const toast = useToast();

  const [packages, setPackages] = useState<SafetyStudioPackage[]>([]);
  const [roles, setRoles] = useState<SafetyStudioRole[]>([]);
  const [ownRules, setOwnRules] = useState<SafetyStudioRule[]>([]);
  const [packageRulesMap, setPackageRulesMap] = useState<Record<string, SafetyStudioPackageRule[]>>(
    {}
  );

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<PackageStatusFilter>('all');

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingPackage, setEditingPackage] = useState<SafetyStudioPackage | null>(null);
  const [form, setForm] = useState<PackageFormState>(() => createEmptyPackageForm());
  const [savingPackage, setSavingPackage] = useState(false);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);

  const [busyPackageId, setBusyPackageId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SafetyStudioPackage | null>(null);

  const [detailPackage, setDetailPackage] = useState<SafetyStudioPackage | null>(null);
  const [orderedLinks, setOrderedLinks] = useState<SafetyStudioPackageRule[]>([]);
  const [ruleSearchTerm, setRuleSearchTerm] = useState('');
  const [busyRuleActionId, setBusyRuleActionId] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [loadedPackages, loadedRoles, loadedRules] = await Promise.all([
        listOwnSafetyPackages(),
        listOwnSafetyRoles(),
        listOwnSafetyRules(),
      ]);
      setPackages(loadedPackages);
      setRoles(loadedRoles);
      setOwnRules(loadedRules);

      const ruleLinksEntries = await Promise.all(
        loadedPackages.map(async (pkg) => {
          try {
            const links = await listSafetyPackageRules(pkg.id);
            return [pkg.id, links] as const;
          } catch {
            return [pkg.id, [] as SafetyStudioPackageRule[]] as const;
          }
        })
      );
      const nextMap: Record<string, SafetyStudioPackageRule[]> = {};
      for (const [pkgId, links] of ruleLinksEntries) {
        nextMap[pkgId] = links;
      }
      setPackageRulesMap(nextMap);

      setDetailPackage((prev) => {
        if (!prev) return null;
        const fresh = loadedPackages.find((p) => p.id === prev.id) ?? null;
        if (fresh) {
          setOrderedLinks(nextMap[fresh.id] ?? []);
        }
        return fresh;
      });
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni az oktatási csomagokat.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const roleById = useMemo(() => {
    const map = new Map<string, SafetyStudioRole>();
    for (const r of roles) {
      map.set(r.id, r);
    }
    return map;
  }, [roles]);

  const ownRuleById = useMemo(() => {
    const map = new Map<string, SafetyStudioRule>();
    for (const r of ownRules) {
      map.set(r.id, r);
    }
    return map;
  }, [ownRules]);

  const resolveTargetRoleName = useCallback(
    (pkg: SafetyStudioPackage): string | null => {
      if (pkg.target_role_id) {
        const role = roleById.get(pkg.target_role_id);
        if (role) return role.name;
      }
      if (pkg.target_role_label && pkg.target_role_label.trim()) {
        return pkg.target_role_label.trim();
      }
      return null;
    },
    [roleById]
  );

  const filteredPackages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return packages.filter((pkg) => {
      if (statusFilter !== 'all' && pkg.status !== statusFilter) return false;
      if (!q) return true;
      const roleLabel = (resolveTargetRoleName(pkg) || '').toLowerCase();
      const inTitle = pkg.title.toLowerCase().includes(q);
      const inDesc = (pkg.description || '').toLowerCase().includes(q);
      const inRole = roleLabel.includes(q);
      const inAudience = (pkg.target_audience || []).some((a) => a.toLowerCase().includes(q));
      return inTitle || inDesc || inRole || inAudience;
    });
  }, [packages, searchTerm, statusFilter, resolveTargetRoleName]);

  const openCreateModal = () => {
    setEditingPackage(null);
    setForm(createEmptyPackageForm());
    setConflictNotice(null);
    setIsEditorOpen(true);
  };

  const openEditModal = (pkg: SafetyStudioPackage) => {
    setEditingPackage(pkg);
    setForm(packageToFormState(pkg));
    setConflictNotice(null);
    setIsEditorOpen(true);
  };

  const toggleAudience = (audience: SafetyRuleTargetAudience) => {
    setForm((prev) => {
      const exists = prev.target_audience.includes(audience);
      if (exists) {
        const next = prev.target_audience.filter((a) => a !== audience);
        return { ...prev, target_audience: next };
      }
      return { ...prev, target_audience: [...prev.target_audience, audience] };
    });
  };

  const handleSavePackage = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = form.title.trim();
    if (!cleanTitle) {
      toast.error('Az oktatási csomag címe kötelező.');
      return;
    }

    const minutes = Number(form.estimated_minutes);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
      toast.error('A becsült oktatási időnek 1 és 1440 perc közötti egész számnak kell lennie.');
      return;
    }

    const selectedRole = form.target_role_id ? roleById.get(form.target_role_id) : undefined;
    const resolvedLabel = selectedRole
      ? selectedRole.name
      : form.target_role_label.trim() || null;

    const payload: SafetyStudioPackageCreateInput = {
      title: cleanTitle,
      description: form.description,
      target_role_id: form.target_role_id || null,
      target_role_label: resolvedLabel,
      target_audience: form.target_audience,
      estimated_minutes: minutes,
      status: form.status,
    };

    setSavingPackage(true);
    setConflictNotice(null);
    try {
      if (editingPackage) {
        const updated = await updateSafetyPackage(
          editingPackage.id,
          payload,
          editingPackage.version
        );
        toast.success(`Oktatási csomag frissítve (v${updated.version}).`);
      } else {
        const created = await createSafetyPackage(payload);
        toast.success(`Új oktatási csomag létrehozva (v${created.version}).`);
      }
      setIsEditorOpen(false);
      await loadData();
    } catch (err) {
      if (err instanceof SafetyPackageConflictError) {
        toast.error(err.message);
        setConflictNotice(
          `${err.message} A háttérben frissítettük a csomagok listáját; a módosításaid nem vesztek el.`
        );
        void loadData();
      } else {
        toast.error(
          err instanceof Error ? err.message : 'Az oktatási csomag mentése nem sikerült.'
        );
      }
    } finally {
      setSavingPackage(false);
    }
  };

  const handleConfirmDeletePackage = async (pkg: SafetyStudioPackage) => {
    if (busyPackageId === pkg.id) return;
    setBusyPackageId(pkg.id);
    try {
      await deleteSafetyPackage(pkg.id);
      toast.success(`Oktatási csomag törölve: ${pkg.title}`);
      if (detailPackage?.id === pkg.id) {
        setDetailPackage(null);
        setOrderedLinks([]);
      }
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Az oktatási csomag törlése nem sikerült.'
      );
    } finally {
      setBusyPackageId(null);
    }
  };

  const openDetailModal = (pkg: SafetyStudioPackage) => {
    setDetailPackage(pkg);
    setOrderedLinks(packageRulesMap[pkg.id] ?? []);
    setRuleSearchTerm('');
  };

  const serverOrderedLinks = useMemo(() => {
    if (!detailPackage) return [];
    return packageRulesMap[detailPackage.id] ?? [];
  }, [detailPackage, packageRulesMap]);

  const hasOrderChanges = useMemo(() => {
    if (orderedLinks.length !== serverOrderedLinks.length) return false;
    return orderedLinks.some((item, idx) => item.rule_id !== serverOrderedLinks[idx]?.rule_id);
  }, [orderedLinks, serverOrderedLinks]);

  const moveRuleInOrder = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= orderedLinks.length) return;
    setOrderedLinks((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleSaveOrder = async () => {
    if (!detailPackage || savingOrder || !hasOrderChanges) return;
    const previousOrder = [...serverOrderedLinks];
    const ruleIds = orderedLinks.map((item) => item.rule_id);

    setSavingOrder(true);
    try {
      const updatedPkg = await reorderSafetyPackageRules(
        detailPackage.id,
        ruleIds,
        detailPackage.version
      );
      setDetailPackage(updatedPkg);
      toast.success(`Szabálysorrend mentve (v${updatedPkg.version}).`);
      await loadData();
    } catch (err) {
      setOrderedLinks(previousOrder);
      if (err instanceof SafetyPackageConflictError) {
        toast.error(err.message);
        await loadData();
      } else {
        toast.error(
          err instanceof Error ? err.message : 'Nem sikerült menteni a szabályok sorrendjét.'
        );
      }
    } finally {
      setSavingOrder(false);
    }
  };

  const handleAddRule = async (rule: SafetyStudioRule) => {
    if (!detailPackage || busyRuleActionId === rule.id) return;
    setBusyRuleActionId(rule.id);
    try {
      await addRuleToSafetyPackage(detailPackage.id, rule.id);
      toast.success(`Szabály hozzáadva a csomaghoz: ${rule.title}`);
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült hozzáadni a szabályt a csomaghoz.'
      );
    } finally {
      setBusyRuleActionId(null);
    }
  };

  const handleRemoveRule = async (ruleId: string, ruleTitle: string) => {
    if (!detailPackage || busyRuleActionId === ruleId) return;
    setBusyRuleActionId(ruleId);
    try {
      await removeRuleFromSafetyPackage(detailPackage.id, ruleId);
      toast.success(`Szabály eltávolítva a csomagból: ${ruleTitle}`);
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült eltávolítani a szabályt a csomagból.'
      );
    } finally {
      setBusyRuleActionId(null);
    }
  };

  const assignedRuleIds = useMemo(
    () => new Set(orderedLinks.map((link) => link.rule_id)),
    [orderedLinks]
  );

  const availableRulesForDetail = useMemo(() => {
    const q = ruleSearchTerm.trim().toLowerCase();
    return ownRules.filter((rule) => {
      if (assignedRuleIds.has(rule.id)) return false;
      if (!q) return true;
      return (
        rule.title.toLowerCase().includes(q) ||
        (rule.card_type || '').toLowerCase().includes(q) ||
        (rule.summary || '').toLowerCase().includes(q)
      );
    });
  }, [ownRules, assignedRuleIds, ruleSearchTerm]);

  const latestServerPackageForEditor = useMemo(() => {
    if (!editingPackage) return null;
    return packages.find((p) => p.id === editingPackage.id) ?? null;
  }, [editingPackage, packages]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'draft', 'active', 'archived'] as PackageStatusFilter[]).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-white text-black'
                  : 'bg-[#141414] text-gray-400 hover:text-white border border-[#262626]'
              }`}
            >
              {st === 'all' ? `Összes (${packages.length})` : PACKAGE_STATUS_META[st].label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Keresés cím, feladatkör, célközönség..."
              className="w-full pl-9 pr-3 py-2 bg-[#141414] border border-[#262626] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#4165b4]"
            />
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-md shrink-0"
          >
            <Plus size={15} /> Új oktatási csomag
          </button>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center text-xs text-gray-400">
          Saját oktatási csomagok betöltése...
        </div>
      )}

      {/* Error */}
      {!loading && loadError && (
        <div className="bg-red-950/50 border border-red-500/30 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200">
          <span className="flex items-center gap-2">
            <AlertCircle size={16} className="text-red-400 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={() => void loadData()}
            className="px-3.5 py-2 bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 rounded-xl font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw size={13} /> Újrapróbálás
          </button>
        </div>
      )}

      {/* Empty */}
      {!loading && !loadError && filteredPackages.length === 0 && (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-10 text-center space-y-3">
          <Package size={32} className="mx-auto text-gray-500" />
          <p className="text-sm font-bold text-white">
            {packages.length === 0
              ? 'Még nincs saját oktatási csomagod'
              : 'Nincs találat a megadott szűrőkkel'}
          </p>
          <p className="text-xs text-gray-400 max-w-md mx-auto">
            {packages.length === 0
              ? 'Állíts össze tematikus vagy feladatkör-specifikus oktatási csomagokat a saját munkavédelmi szabályaidból.'
              : 'Módosítsd a keresőkifejezést vagy a státuszszűrőt.'}
          </p>
          {packages.length === 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white font-bold rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus size={14} /> Új oktatási csomag létrehozása
              </button>
            </div>
          )}
        </div>
      )}

      {/* Package List */}
      {!loading && !loadError && filteredPackages.length > 0 && (
        <div className="grid grid-cols-1 gap-3">
          {filteredPackages.map((pkg) => {
            const stMeta = PACKAGE_STATUS_META[pkg.status] || PACKAGE_STATUS_META.draft;
            const roleName = resolveTargetRoleName(pkg);
            const assignedCount = (packageRulesMap[pkg.id] ?? []).length;
            const isBusy = busyPackageId === pkg.id;

            return (
              <div
                key={pkg.id}
                className="bg-[#141414] border border-[#262626] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#3A3A3A] transition-colors"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${stMeta.cls}`}>
                      {stMeta.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#1F1F1F] text-[#60a5fa] border border-[#2F2F2F]">
                      v{pkg.version}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#1F1F1F] text-[#5ce1e6] border border-[#2F2F2F] inline-flex items-center gap-1">
                      <BookOpen size={11} /> {assignedCount} szabály
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#182238] text-[#93c5fd] border border-[#2b3f6b] inline-flex items-center gap-1">
                      <Clock size={11} /> {pkg.estimated_minutes} perc
                    </span>
                  </div>

                  <h4 className="text-base font-black text-white break-words">{pkg.title}</h4>
                  {pkg.description && (
                    <p className="text-xs text-gray-400 line-clamp-2">{pkg.description}</p>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {roleName && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#221933] text-[#c4b5fd] border border-[#3b2c59] inline-flex items-center gap-1">
                        <Briefcase size={10} /> Feladatkör: {roleName}
                      </span>
                    )}
                    {Array.isArray(pkg.target_audience) &&
                      pkg.target_audience.map((aud) => (
                        <span
                          key={aud}
                          className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#1A1A1A] text-gray-300 border border-[#2F2F2F] inline-flex items-center gap-1"
                        >
                          <Users size={10} /> {aud}
                        </span>
                      ))}
                  </div>

                  <div className="text-[11px] text-gray-500 font-mono flex flex-wrap gap-x-3 gap-y-1">
                    <span>Létrehozva: {formatDateTimeHu(pkg.created_at)}</span>
                    <span>Módosítva: {formatDateTimeHu(pkg.updated_at)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openDetailModal(pkg)}
                    disabled={isBusy}
                    className="px-3 py-2 bg-[#162738] hover:bg-[#1e354d] text-[#5ce1e6] border border-[#284b63] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <ListOrdered size={13} /> Szabályok és sorrend
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(pkg)}
                    disabled={isBusy}
                    className="px-3 py-2 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-white border border-[#333] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Edit2 size={13} /> Szerkesztés
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(pkg)}
                    disabled={isBusy}
                    className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Trash2 size={13} /> Törlés
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT PACKAGE MODAL */}
      {isEditorOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSavePackage}
            className="w-full max-w-2xl bg-[#121212] border border-[#262626] rounded-3xl p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#262626] pb-3">
              <div>
                <h3 className="text-lg font-black text-white">
                  {editingPackage ? 'Oktatási csomag szerkesztése' : 'Új oktatási csomag'}
                </h3>
                <p className="text-xs text-gray-400">
                  {editingPackage
                    ? `Betöltött verzió: v${editingPackage.version}`
                    : 'Csomag metaadatok, célfeladatkör és becsült időtartam.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="p-2 rounded-xl bg-[#1F1F1F] text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {conflictNotice && (
              <div className="bg-amber-950/60 border border-amber-500/40 rounded-2xl p-4 text-xs text-amber-200 space-y-1.5">
                <p className="font-bold flex items-center gap-1.5 text-amber-300">
                  <AlertCircle size={14} /> Verzióütközés történt
                </p>
                <p>{conflictNotice}</p>
                {latestServerPackageForEditor && (
                  <p className="font-mono text-[11px] text-amber-300/90">
                    Aktuális szerververzió: v{latestServerPackageForEditor.version} • Státusz:{' '}
                    {(PACKAGE_STATUS_META[latestServerPackageForEditor.status] || PACKAGE_STATUS_META.draft).label}
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                  Csomag címe *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="pl. Magasban végzett munka belépő oktatás"
                  className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                  Státusz
                </label>
                <select
                  value={form.status}
                  onChange={(e) =>
                    setForm({ ...form, status: e.target.value as SafetyStudioPackageStatus })
                  }
                  className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                >
                  <option value="draft">Piszkozat</option>
                  <option value="active">Aktív</option>
                  <option value="archived">Archivált</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                  Célfeladatkör (opcionális)
                </label>
                <select
                  value={form.target_role_id}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const role = nextId ? roleById.get(nextId) : undefined;
                    setForm({
                      ...form,
                      target_role_id: nextId,
                      target_role_label: role ? role.name : '',
                    });
                  }}
                  className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                >
                  <option value="">— Nincs kiválasztott feladatkör —</option>
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                  Becsült oktatási idő (perc)
                </label>
                <input
                  type="number"
                  min={1}
                  max={1440}
                  required
                  value={form.estimated_minutes}
                  onChange={(e) =>
                    setForm({ ...form, estimated_minutes: Number(e.target.value) || 1 })
                  }
                  className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                />
              </div>
            </div>

            {!form.target_role_id && (
              <div>
                <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                  Egyéni célfeladatkör megnevezés (opcionális)
                </label>
                <input
                  type="text"
                  value={form.target_role_label}
                  onChange={(e) => setForm({ ...form, target_role_label: e.target.value })}
                  placeholder="pl. Általános építőipari belépő"
                  className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1.5">
                Célközönség
              </label>
              <div className="flex flex-wrap gap-2">
                {AUDIENCE_OPTIONS.map((opt) => {
                  const selected = form.target_audience.includes(opt.value);
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => toggleAudience(opt.value)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#4165b4] text-white border-[#4165b4]'
                          : 'bg-[#1A1A1A] text-gray-400 border-[#2F2F2F] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                Leírás
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Az oktatási csomag célja és tartalmi összefoglalója..."
                className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#262626]">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                disabled={savingPackage}
                className="px-4 py-2 bg-[#1F1F1F] text-gray-200 border border-[#333] rounded-xl text-xs font-bold cursor-pointer"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={savingPackage}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Save size={14} /> {savingPackage ? 'Mentés...' : 'Mentés'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* PACKAGE DETAIL: RULES & ORDERING MODAL */}
      {detailPackage && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-[#121212] border border-[#262626] rounded-3xl p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-[#262626] pb-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      (PACKAGE_STATUS_META[detailPackage.status] || PACKAGE_STATUS_META.draft).cls
                    }`}
                  >
                    {(PACKAGE_STATUS_META[detailPackage.status] || PACKAGE_STATUS_META.draft).label}
                  </span>
                  <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#1F1F1F] text-[#60a5fa] border border-[#2F2F2F]">
                    v{detailPackage.version}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#1F1F1F] text-[#5ce1e6] border border-[#2F2F2F]">
                    {orderedLinks.length} hozzárendelt szabály
                  </span>
                </div>
                <h3 className="text-lg font-black text-white">{detailPackage.title}</h3>
                {detailPackage.description && (
                  <p className="text-xs text-gray-400">{detailPackage.description}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setDetailPackage(null);
                  setOrderedLinks([]);
                }}
                className="p-2 rounded-xl bg-[#1F1F1F] text-gray-400 hover:text-white cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            {/* Ordered Rules in Package */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-black text-white uppercase tracking-wider">
                  Csomag szabályai és sorrendje ({orderedLinks.length})
                </h4>

                {hasOrderChanges && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setOrderedLinks(serverOrderedLinks)}
                      disabled={savingOrder}
                      className="px-3 py-1.5 bg-[#1F1F1F] text-gray-300 border border-[#333] rounded-xl text-xs font-bold cursor-pointer disabled:opacity-40"
                    >
                      Visszaállítás
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveOrder()}
                      disabled={savingOrder}
                      className="px-3.5 py-1.5 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                    >
                      <Save size={13} /> {savingOrder ? 'Mentés...' : 'Sorrend mentése'}
                    </button>
                  </div>
                )}
              </div>

              {orderedLinks.length === 0 ? (
                <div className="bg-[#181818] border border-[#262626] rounded-2xl p-4 text-xs text-gray-400">
                  Ehhez az oktatási csomaghoz még nincs hozzárendelt szabály.
                </div>
              ) : (
                <div className="space-y-2">
                  {orderedLinks.map((link, idx) => {
                    const rule = link.rule ?? ownRuleById.get(link.rule_id) ?? null;
                    const ruleTitle = rule?.title || `Szabály (${link.rule_id})`;
                    const isBusy = busyRuleActionId === link.rule_id || savingOrder;

                    return (
                      <div
                        key={link.id}
                        className="bg-[#181818] border border-[#262626] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <span className="px-2 py-1 rounded-lg text-xs font-mono font-black bg-[#141414] text-[#5ce1e6] border border-[#262626] shrink-0">
                            #{idx + 1}
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-white break-words">
                                {ruleTitle}
                              </span>
                              {rule && (
                                <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[#141414] text-[#60a5fa] border border-[#262626]">
                                  v{rule.version}
                                </span>
                              )}
                            </div>
                            {rule?.summary && (
                              <p className="text-[11px] text-gray-400 line-clamp-1">
                                {rule.summary}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveRuleInOrder(idx, -1)}
                            disabled={idx === 0 || isBusy}
                            className="p-1.5 bg-[#141414] hover:bg-[#1F1F1F] text-gray-200 border border-[#2F2F2F] rounded-lg cursor-pointer disabled:opacity-30"
                            title="Feljebb"
                          >
                            <ChevronUp size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveRuleInOrder(idx, 1)}
                            disabled={idx === orderedLinks.length - 1 || isBusy}
                            className="p-1.5 bg-[#141414] hover:bg-[#1F1F1F] text-gray-200 border border-[#2F2F2F] rounded-lg cursor-pointer disabled:opacity-30"
                            title="Lejjebb"
                          >
                            <ChevronDown size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveRule(link.rule_id, ruleTitle)}
                            disabled={isBusy}
                            className="px-2.5 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 ml-1"
                          >
                            <Unlink size={12} /> Eltávolítás
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Available Own Rules to Add */}
            <div className="space-y-2.5 pt-3 border-t border-[#262626]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-black text-white uppercase tracking-wider">
                  Saját szabály hozzáadása ({availableRulesForDetail.length})
                </h4>
                <div className="relative w-full sm:w-64">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                  <input
                    type="text"
                    value={ruleSearchTerm}
                    onChange={(e) => setRuleSearchTerm(e.target.value)}
                    placeholder="Szabály keresése..."
                    className="w-full pl-8 pr-3 py-1.5 bg-[#181818] border border-[#262626] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#4165b4]"
                  />
                </div>
              </div>

              {ownRules.length === 0 ? (
                <div className="bg-[#181818] border border-[#262626] rounded-2xl p-4 text-xs text-gray-400">
                  Még nincs saját munkavédelmi szabályod, amelyet hozzáadhatnál.
                </div>
              ) : availableRulesForDetail.length === 0 ? (
                <div className="bg-[#181818] border border-[#262626] rounded-2xl p-4 text-xs text-gray-400">
                  Minden egyező saját szabály már szerepel ebben a csomagban.
                </div>
              ) : (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {availableRulesForDetail.map((rule) => {
                    const isBusy = busyRuleActionId === rule.id || savingOrder;
                    return (
                      <div
                        key={rule.id}
                        className="bg-[#181818] border border-[#262626] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-white break-words">
                              {rule.title}
                            </span>
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[#141414] text-gray-300 border border-[#262626]">
                              {rule.card_type}
                            </span>
                          </div>
                          {rule.summary && (
                            <p className="text-[11px] text-gray-400 line-clamp-1">{rule.summary}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleAddRule(rule)}
                          disabled={isBusy}
                          className="px-3 py-1.5 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <Plus size={12} /> Hozzáadás
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM DIALOG */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Oktatási csomag törlése"
        message={
          deleteTarget
            ? `Biztosan törlöd a(z) "${deleteTarget.title}" oktatási csomagot? A csomaghoz tartozó szabálykapcsolatok törlődnek, de maguk a munkavédelmi szabályok nem.`
            : ''
        }
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) await handleConfirmDeletePackage(target);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
