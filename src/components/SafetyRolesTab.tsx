import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Briefcase,
  Plus,
  Search,
  Edit2,
  Trash2,
  AlertCircle,
  RefreshCw,
  X,
  Save,
  Link2,
  Unlink,
  BookOpen,
  ShieldAlert,
  ListChecks,
} from 'lucide-react';
import {
  listOwnSafetyRoles,
  createSafetyRole,
  updateSafetyRole,
  deleteSafetyRole,
  listSafetyRoleRules,
  assignRuleToSafetyRole,
  unassignRuleFromSafetyRole,
  type SafetyStudioRole,
  type SafetyStudioRoleRule,
  type SafetyStudioRoleStatus,
  type SafetyStudioRoleCreateInput,
} from '../services/safetyStudioPackagesService';
import {
  listOwnSafetyRules,
  type SafetyStudioRule,
} from '../services/safetyStudioService';
import { useToast } from './ToastProvider';
import ConfirmDialog from './ConfirmDialog';

type RoleStatusFilter = 'all' | SafetyStudioRoleStatus;

const ROLE_STATUS_META: Record<SafetyStudioRoleStatus, { label: string; cls: string }> = {
  draft: { label: 'Piszkozat', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  active: { label: 'Aktív', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  archived: { label: 'Archivált', cls: 'bg-gray-500/15 text-gray-300 border-gray-500/30' },
};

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

interface RoleFormState {
  name: string;
  description: string;
  workflows: string[];
  typical_hazards: string[];
  status: SafetyStudioRoleStatus;
}

function createEmptyRoleForm(): RoleFormState {
  return {
    name: '',
    description: '',
    workflows: [],
    typical_hazards: [],
    status: 'active',
  };
}

function roleToFormState(role: SafetyStudioRole): RoleFormState {
  return {
    name: role.name,
    description: role.description || '',
    workflows: Array.isArray(role.workflows) ? [...role.workflows] : [],
    typical_hazards: Array.isArray(role.typical_hazards) ? [...role.typical_hazards] : [],
    status: role.status,
  };
}

export interface SafetyRolesTabProps {
  onRolesChanged?: () => void;
}

export default function SafetyRolesTab({ onRolesChanged }: SafetyRolesTabProps = {}) {
  const toast = useToast();

  const [roles, setRoles] = useState<SafetyStudioRole[]>([]);
  const [ownRules, setOwnRules] = useState<SafetyStudioRule[]>([]);
  const [roleRulesMap, setRoleRulesMap] = useState<Record<string, SafetyStudioRoleRule[]>>({});

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<RoleStatusFilter>('all');

  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<SafetyStudioRole | null>(null);
  const [form, setForm] = useState<RoleFormState>(() => createEmptyRoleForm());
  const [newWorkflowInput, setNewWorkflowInput] = useState('');
  const [newHazardInput, setNewHazardInput] = useState('');
  const [savingRole, setSavingRole] = useState(false);

  const [busyRoleId, setBusyRoleId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SafetyStudioRole | null>(null);

  const [detailRole, setDetailRole] = useState<SafetyStudioRole | null>(null);
  const [ruleSearchTerm, setRuleSearchTerm] = useState('');
  const [busyRuleLinkId, setBusyRuleLinkId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [loadedRoles, loadedRules] = await Promise.all([
        listOwnSafetyRoles(),
        listOwnSafetyRules(),
      ]);
      setRoles(loadedRoles);
      setOwnRules(loadedRules);

      const linksEntries = await Promise.all(
        loadedRoles.map(async (role) => {
          try {
            const links = await listSafetyRoleRules(role.id);
            return [role.id, links] as const;
          } catch {
            return [role.id, [] as SafetyStudioRoleRule[]] as const;
          }
        })
      );
      const nextMap: Record<string, SafetyStudioRoleRule[]> = {};
      for (const [roleId, links] of linksEntries) {
        nextMap[roleId] = links;
      }
      setRoleRulesMap(nextMap);

      setDetailRole((prev) =>
        prev ? loadedRoles.find((r) => r.id === prev.id) ?? null : null
      );
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Nem sikerült betölteni a feladatköröket.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const refreshSingleRoleLinks = useCallback(async (roleId: string) => {
    const links = await listSafetyRoleRules(roleId);
    setRoleRulesMap((prev) => ({ ...prev, [roleId]: links }));
  }, []);

  const filteredRoles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return roles.filter((role) => {
      if (statusFilter !== 'all' && role.status !== statusFilter) return false;
      if (!q) return true;
      const inName = role.name.toLowerCase().includes(q);
      const inDesc = (role.description || '').toLowerCase().includes(q);
      const inWorkflows = (role.workflows || []).some((w) => w.toLowerCase().includes(q));
      const inHazards = (role.typical_hazards || []).some((h) => h.toLowerCase().includes(q));
      return inName || inDesc || inWorkflows || inHazards;
    });
  }, [roles, searchTerm, statusFilter]);

  const openCreateModal = () => {
    setEditingRole(null);
    setForm(createEmptyRoleForm());
    setNewWorkflowInput('');
    setNewHazardInput('');
    setIsEditorOpen(true);
  };

  const openEditModal = (role: SafetyStudioRole) => {
    setEditingRole(role);
    setForm(roleToFormState(role));
    setNewWorkflowInput('');
    setNewHazardInput('');
    setIsEditorOpen(true);
  };

  const handleAddWorkflow = () => {
    const val = newWorkflowInput.trim();
    if (!val) return;
    if (form.workflows.some((w) => w.toLowerCase() === val.toLowerCase())) {
      toast.error('Ez a munkafolyamat már szerepel a listában.');
      return;
    }
    setForm((prev) => ({ ...prev, workflows: [...prev.workflows, val] }));
    setNewWorkflowInput('');
  };

  const handleRemoveWorkflow = (index: number) => {
    setForm((prev) => ({
      ...prev,
      workflows: prev.workflows.filter((_, idx) => idx !== index),
    }));
  };

  const handleAddHazard = () => {
    const val = newHazardInput.trim();
    if (!val) return;
    if (form.typical_hazards.some((h) => h.toLowerCase() === val.toLowerCase())) {
      toast.error('Ez a veszélyforrás már szerepel a listában.');
      return;
    }
    setForm((prev) => ({ ...prev, typical_hazards: [...prev.typical_hazards, val] }));
    setNewHazardInput('');
  };

  const handleRemoveHazard = (index: number) => {
    setForm((prev) => ({
      ...prev,
      typical_hazards: prev.typical_hazards.filter((_, idx) => idx !== index),
    }));
  };

  const handleSaveRole = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = form.name.trim();
    if (!cleanName) {
      toast.error('A feladatkör megnevezése kötelező.');
      return;
    }

    const payload: SafetyStudioRoleCreateInput = {
      name: cleanName,
      description: form.description,
      workflows: form.workflows,
      typical_hazards: form.typical_hazards,
      status: form.status,
    };

    setSavingRole(true);
    try {
      if (editingRole) {
        const updated = await updateSafetyRole(editingRole.id, payload);
        toast.success(`Feladatkör frissítve: ${updated.name}`);
      } else {
        const created = await createSafetyRole(payload);
        toast.success(`Új feladatkör létrehozva: ${created.name}`);
      }
      setIsEditorOpen(false);
      await loadData();
      onRolesChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A feladatkör mentése nem sikerült.');
    } finally {
      setSavingRole(false);
    }
  };

  const handleConfirmDeleteRole = async (role: SafetyStudioRole) => {
    if (busyRoleId === role.id) return;
    setBusyRoleId(role.id);
    try {
      await deleteSafetyRole(role.id);
      toast.success(`Feladatkör törölve: ${role.name}`);
      if (detailRole?.id === role.id) {
        setDetailRole(null);
      }
      await loadData();
      onRolesChanged?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'A feladatkör törlése nem sikerült.');
    } finally {
      setBusyRoleId(null);
    }
  };

  const handleAssignRule = async (roleId: string, rule: SafetyStudioRule) => {
    if (busyRuleLinkId === rule.id) return;
    setBusyRuleLinkId(rule.id);
    try {
      await assignRuleToSafetyRole(roleId, rule.id);
      await refreshSingleRoleLinks(roleId);
      toast.success(`Szabály hozzárendelve: ${rule.title}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült hozzárendelni a szabályt.');
    } finally {
      setBusyRuleLinkId(null);
    }
  };

  const handleUnassignRule = async (roleId: string, ruleId: string, ruleTitle: string) => {
    if (busyRuleLinkId === ruleId) return;
    setBusyRuleLinkId(ruleId);
    try {
      await unassignRuleFromSafetyRole(roleId, ruleId);
      await refreshSingleRoleLinks(roleId);
      toast.success(`Szabály leválasztva: ${ruleTitle}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Nem sikerült leválasztani a szabályt.');
    } finally {
      setBusyRuleLinkId(null);
    }
  };

  const detailAssignedLinks = useMemo(() => {
    if (!detailRole) return [];
    return roleRulesMap[detailRole.id] ?? [];
  }, [detailRole, roleRulesMap]);

  const detailAssignedRuleIds = useMemo(() => {
    return new Set(detailAssignedLinks.map((link) => link.rule_id));
  }, [detailAssignedLinks]);

  const ownRuleById = useMemo(() => {
    const map = new Map<string, SafetyStudioRule>();
    for (const r of ownRules) {
      map.set(r.id, r);
    }
    return map;
  }, [ownRules]);

  const availableRulesForDetail = useMemo(() => {
    const q = ruleSearchTerm.trim().toLowerCase();
    return ownRules.filter((rule) => {
      if (detailAssignedRuleIds.has(rule.id)) return false;
      if (!q) return true;
      return (
        rule.title.toLowerCase().includes(q) ||
        (rule.card_type || '').toLowerCase().includes(q) ||
        (rule.summary || '').toLowerCase().includes(q)
      );
    });
  }, [ownRules, detailAssignedRuleIds, ruleSearchTerm]);

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'active', 'draft', 'archived'] as RoleStatusFilter[]).map((st) => (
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
              {st === 'all' ? `Összes (${roles.length})` : ROLE_STATUS_META[st].label}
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
              placeholder="Keresés név, munkafolyamat, veszély..."
              className="w-full pl-9 pr-3 py-2 bg-[#141414] border border-[#262626] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#4165b4]"
            />
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-md shrink-0"
          >
            <Plus size={15} /> Új feladatkör
          </button>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center text-xs text-gray-400">
          Saját munkavédelmi feladatkörök betöltése...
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
      {!loading && !loadError && filteredRoles.length === 0 && (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-10 text-center space-y-3">
          <Briefcase size={32} className="mx-auto text-gray-500" />
          <p className="text-sm font-bold text-white">
            {roles.length === 0
              ? 'Még nincs saját munkavédelmi feladatköre'
              : 'Nincs találat a megadott szűrőkkel'}
          </p>
          <p className="text-xs text-gray-400 max-w-md mx-auto">
            {roles.length === 0
              ? 'Hozz létre saját munkaköröket (pl. zsaluzó ács, állványozó, gépkezelő), és rendelj hozzájuk munkavédelmi szabályokat.'
              : 'Módosítsd a keresőkifejezést vagy a státuszszűrőt.'}
          </p>
          {roles.length === 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white font-bold rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus size={14} /> Új feladatkör létrehozása
              </button>
            </div>
          )}
        </div>
      )}

      {/* List */}
      {!loading && !loadError && filteredRoles.length > 0 && (
        <div className="grid grid-cols-1 gap-3">
          {filteredRoles.map((role) => {
            const stMeta = ROLE_STATUS_META[role.status] || ROLE_STATUS_META.active;
            const assignedCount = (roleRulesMap[role.id] ?? []).length;
            const isBusy = busyRoleId === role.id;

            return (
              <div
                key={role.id}
                className="bg-[#141414] border border-[#262626] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#3A3A3A] transition-colors"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${stMeta.cls}`}>
                      {stMeta.label}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#1F1F1F] text-[#5ce1e6] border border-[#2F2F2F] inline-flex items-center gap-1">
                      <BookOpen size={11} /> {assignedCount} hozzárendelt szabály
                    </span>
                  </div>

                  <h4 className="text-base font-black text-white break-words">{role.name}</h4>
                  {role.description && (
                    <p className="text-xs text-gray-400 line-clamp-2">{role.description}</p>
                  )}

                  {(role.workflows.length > 0 || role.typical_hazards.length > 0) && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {role.workflows.slice(0, 3).map((wf) => (
                        <span
                          key={`wf-${wf}`}
                          className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#182238] text-[#93c5fd] border border-[#2b3f6b]"
                        >
                          {wf}
                        </span>
                      ))}
                      {role.typical_hazards.slice(0, 3).map((hz) => (
                        <span
                          key={`hz-${hz}`}
                          className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#221933] text-[#c4b5fd] border border-[#3b2c59]"
                        >
                          {hz}
                        </span>
                      ))}
                      {role.workflows.length + role.typical_hazards.length > 6 && (
                        <span className="px-2 py-0.5 rounded-md text-[10px] text-gray-400 bg-[#1F1F1F] border border-[#2F2F2F]">
                          +{role.workflows.length + role.typical_hazards.length - 6} további
                        </span>
                      )}
                    </div>
                  )}

                  <div className="text-[11px] text-gray-500 font-mono flex flex-wrap gap-x-3 gap-y-1">
                    <span>Létrehozva: {formatDateTimeHu(role.created_at)}</span>
                    <span>Módosítva: {formatDateTimeHu(role.updated_at)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setRuleSearchTerm('');
                      setDetailRole(role);
                    }}
                    disabled={isBusy}
                    className="px-3 py-2 bg-[#162738] hover:bg-[#1e354d] text-[#5ce1e6] border border-[#284b63] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Link2 size={13} /> Szabályok kezelése
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(role)}
                    disabled={isBusy}
                    className="px-3 py-2 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-white border border-[#333] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Edit2 size={13} /> Szerkesztés
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(role)}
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

      {/* CREATE / EDIT ROLE MODAL */}
      {isEditorOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveRole}
            className="w-full max-w-2xl bg-[#121212] border border-[#262626] rounded-3xl p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#262626] pb-3">
              <div>
                <h3 className="text-lg font-black text-white">
                  {editingRole ? 'Feladatkör szerkesztése' : 'Új munkavédelmi feladatkör'}
                </h3>
                <p className="text-xs text-gray-400">
                  Saját szakértői feladatkör adatai, munkafolyamatai és jellemző veszélyforrásai.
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

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                  Feladatkör megnevezése *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="pl. Zsaluzó ács, Állványozó, Gépkezelő..."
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
                    setForm({ ...form, status: e.target.value as SafetyStudioRoleStatus })
                  }
                  className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                >
                  <option value="active">Aktív</option>
                  <option value="draft">Piszkozat</option>
                  <option value="archived">Archivált</option>
                </select>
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
                placeholder="A feladatkör rövid munkavédelmi leírása..."
                className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
              />
            </div>

            {/* Structured Workflows List */}
            <div className="bg-[#181818] border border-[#262626] rounded-2xl p-4 space-y-3">
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#93c5fd] uppercase">
                <ListChecks size={13} /> Kapcsolódó munkafolyamatok ({form.workflows.length})
              </label>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newWorkflowInput}
                  onChange={(e) => setNewWorkflowInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddWorkflow();
                    }
                  }}
                  placeholder="pl. Födémzsalu építése és bontása..."
                  className="flex-1 px-3 py-2 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                />
                <button
                  type="button"
                  onClick={handleAddWorkflow}
                  className="px-3.5 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus size={13} /> Hozzáadás
                </button>
              </div>

              {form.workflows.length === 0 ? (
                <p className="text-[11px] text-gray-500">Még nincs hozzáadott munkafolyamat.</p>
              ) : (
                <ul className="space-y-1.5">
                  {form.workflows.map((wf, idx) => (
                    <li
                      key={`${wf}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#141414] border border-[#262626] rounded-xl text-xs text-gray-200"
                    >
                      <span className="truncate">{wf}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveWorkflow(idx)}
                        className="p-1 text-red-400 hover:bg-red-500/10 rounded-lg cursor-pointer shrink-0"
                        title="Eltávolítás"
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Structured Typical Hazards List */}
            <div className="bg-[#181818] border border-[#262626] rounded-2xl p-4 space-y-3">
              <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#c4b5fd] uppercase">
                <ShieldAlert size={13} /> Jellemző veszélyforrások ({form.typical_hazards.length})
              </label>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newHazardInput}
                  onChange={(e) => setNewHazardInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddHazard();
                    }
                  }}
                  placeholder="pl. Magasból való leesés, Zuhanó tárgyak..."
                  className="flex-1 px-3 py-2 bg-[#141414] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                />
                <button
                  type="button"
                  onClick={handleAddHazard}
                  className="px-3.5 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Plus size={13} /> Hozzáadás
                </button>
              </div>

              {form.typical_hazards.length === 0 ? (
                <p className="text-[11px] text-gray-500">Még nincs hozzáadott veszélyforrás.</p>
              ) : (
                <ul className="space-y-1.5">
                  {form.typical_hazards.map((hz, idx) => (
                    <li
                      key={`${hz}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-1.5 bg-[#141414] border border-[#262626] rounded-xl text-xs text-gray-200"
                    >
                      <span className="truncate">{hz}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveHazard(idx)}
                        className="p-1 text-red-400 hover:bg-red-500/10 rounded-lg cursor-pointer shrink-0"
                        title="Eltávolítás"
                      >
                        <X size={13} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#262626]">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                disabled={savingRole}
                className="px-4 py-2 bg-[#1F1F1F] text-gray-200 border border-[#333] rounded-xl text-xs font-bold cursor-pointer"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={savingRole}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Save size={14} /> {savingRole ? 'Mentés...' : 'Mentés'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ROLE DETAIL & RULE ASSIGNMENT MODAL */}
      {detailRole && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl bg-[#121212] border border-[#262626] rounded-3xl p-6 space-y-5 my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 border-b border-[#262626] pb-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      (ROLE_STATUS_META[detailRole.status] || ROLE_STATUS_META.active).cls
                    }`}
                  >
                    {(ROLE_STATUS_META[detailRole.status] || ROLE_STATUS_META.active).label}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#1F1F1F] text-[#5ce1e6] border border-[#2F2F2F]">
                    {detailAssignedLinks.length} hozzárendelt szabály
                  </span>
                </div>
                <h3 className="text-lg font-black text-white">{detailRole.name}</h3>
                {detailRole.description && (
                  <p className="text-xs text-gray-400">{detailRole.description}</p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setDetailRole(null)}
                className="p-2 rounded-xl bg-[#1F1F1F] text-gray-400 hover:text-white cursor-pointer shrink-0"
              >
                <X size={16} />
              </button>
            </div>

            {/* Assigned Rules */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-black text-white uppercase tracking-wider">
                Hozzárendelt saját szabályok ({detailAssignedLinks.length})
              </h4>

              {detailAssignedLinks.length === 0 ? (
                <div className="bg-[#181818] border border-[#262626] rounded-2xl p-4 text-xs text-gray-400">
                  Ehhez a feladatkörhöz még nincs hozzárendelt munkavédelmi szabály.
                </div>
              ) : (
                <div className="space-y-2">
                  {detailAssignedLinks.map((link) => {
                    const rule = link.rule ?? ownRuleById.get(link.rule_id) ?? null;
                    const ruleTitle = rule?.title || `Szabály (${link.rule_id})`;
                    const isBusy = busyRuleLinkId === link.rule_id;

                    return (
                      <div
                        key={link.id}
                        className="bg-[#181818] border border-[#262626] rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-white break-words">
                              {ruleTitle}
                            </span>
                            {rule && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[#141414] text-[#5ce1e6] border border-[#262626]">
                                v{rule.version}
                              </span>
                            )}
                          </div>
                          {rule?.summary && (
                            <p className="text-[11px] text-gray-400 line-clamp-1">{rule.summary}</p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleUnassignRule(detailRole.id, link.rule_id, ruleTitle)}
                          disabled={isBusy}
                          className="px-3 py-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <Unlink size={12} /> Leválasztás
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Available Own Rules to Assign */}
            <div className="space-y-2.5 pt-3 border-t border-[#262626]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h4 className="text-xs font-black text-white uppercase tracking-wider">
                  Elérhető saját szabályok ({availableRulesForDetail.length})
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
                  Még nincs saját munkavédelmi szabályod, amelyet hozzárendelhetnél.
                </div>
              ) : availableRulesForDetail.length === 0 ? (
                <div className="bg-[#181818] border border-[#262626] rounded-2xl p-4 text-xs text-gray-400">
                  Minden egyező saját szabály már hozzá van rendelve ehhez a feladatkörhöz.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {availableRulesForDetail.map((rule) => {
                    const isBusy = busyRuleLinkId === rule.id;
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
                          onClick={() => void handleAssignRule(detailRole.id, rule)}
                          disabled={isBusy}
                          className="px-3 py-1.5 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <Plus size={12} /> Hozzárendelés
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
        title="Feladatkör törlése"
        message={
          deleteTarget
            ? `Biztosan törlöd a(z) "${deleteTarget.name}" feladatkört? A hozzárendelt saját munkavédelmi szabályok megmaradnak.`
            : ''
        }
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) await handleConfirmDeleteRole(target);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
