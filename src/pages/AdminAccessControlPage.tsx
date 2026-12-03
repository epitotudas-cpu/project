import { useState, useEffect } from 'react';
import { Shield, CheckSquare, Square, Save, RotateCcw, AlertTriangle, Lock, UserCheck, Briefcase, School, GraduationCap } from 'lucide-react';
import {
  SYSTEM_MODULES,
  getRoleModulePermissions,
  saveRoleModulePermissions,
  resetRoleModulePermissions,
  fetchRolePermissionsFromCloud,
  type ModuleActionPermissions,
  type ConfigurableRole,
} from '../services/permissionService';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import { useToast } from '../components/ToastProvider';

const ROLE_LABELS: Record<ConfigurableRole, string> = {
  editor: 'Szerkesztő',
  partner: 'Partner',
  school: 'Iskola',
  teacher: 'Tanár',
};

export function AdminAccessControlPage() {
  const toast = useToast();
  const {
    cardHighlight,
    cardBorder,
    headerBg,
    innerCardBg,
    textColor,
    mutedTextColor,
    badgeTextColor,
    badgeBgColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);
  const [selectedRole, setSelectedRole] = useState<ConfigurableRole>('editor');
  const [permissions, setPermissions] = useState<Record<string, ModuleActionPermissions>>(() =>
    getRoleModulePermissions(selectedRole)
  );

  useEffect(() => {
    void fetchRolePermissionsFromCloud().then(() => {
      setPermissions(getRoleModulePermissions(selectedRole));
    });
  }, [selectedRole]);

  const handleRoleChange = (role: ConfigurableRole) => {
    setSelectedRole(role);
    setPermissions(getRoleModulePermissions(role));
  };

  const handlePermissionToggle = (moduleId: string, action: keyof ModuleActionPermissions) => {
    setPermissions((prev) => {
      const currentMod = prev[moduleId] || {
        view: false,
        create: false,
        edit: false,
        submit: false,
        publish: false,
        delete: false,
      };
      return {
        ...prev,
        [moduleId]: {
          ...currentMod,
          [action]: !currentMod[action],
        },
      };
    });
  };

  const handleBulkCategoryToggle = (categoryName: string, enable: boolean) => {
    const modulesInCategory = SYSTEM_MODULES.filter((m) => m.category === categoryName && !m.isAdminOnly);
    setPermissions((prev) => {
      const next = { ...prev };
      modulesInCategory.forEach((m) => {
        next[m.id] = {
          view: enable,
          create: enable,
          edit: enable,
          submit: enable,
          publish: enable,
          delete: enable,
        };
      });
      return next;
    });
  };

  const handleSave = async () => {
    try {
      await saveRoleModulePermissions(selectedRole, permissions);
      toast.success(
        `A(z) ${ROLE_LABELS[selectedRole]} szerepkör jogosultságai sikeresen elmentve a felhőbe!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a jogosultságok mentésekor.');
    }
  };

  const handleReset = async () => {
    try {
      const defaults = await resetRoleModulePermissions(selectedRole);
      setPermissions(defaults);
      toast.success(`A(z) ${ROLE_LABELS[selectedRole]} jogosultságok visszaállítva az alapértelmezettekre.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a visszaállítás során.');
    }
  };

  const categories = Array.from(new Set(SYSTEM_MODULES.map((m) => m.category)));

  return (
    <div className="space-y-6" style={{ color: textColor }}>
      <AdminPageHeader
        title="Szerepkörök és Jogosultságok Kezelése"
        description="Konfiguráld a Szerkesztői, Partneri, Iskolai és Tanári panelek hozzáférési mátrixát. Állítsd be modulonként a megtekintési, létrehozási, szerkesztési, publikálási és törlési jogosultságokat."
        icon={<Shield size={22} />}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <>
            <button
              type="button"
              onClick={handleReset}
              style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
              className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Visszaállítás</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
              className="et-admin-btn-primary et-focus-ring px-5 py-2 shadow-md"
            >
              <Save className="w-4 h-4" />
              <span>Mentés</span>
            </button>
          </>
        }
      />

      {/* Role Selection Tabs */}
      <div
        style={{ borderColor: cardBorder }}
        className="et-admin-glass et-dashboard-enter border rounded-2xl p-3 flex flex-wrap items-center gap-2.5"
      >
        <button
          type="button"
          onClick={() => handleRoleChange('editor')}
          style={
            selectedRole === 'editor'
              ? undefined
              : { backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }
          }
          className={`et-focus-ring flex items-center gap-2.5 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border transition-all cursor-pointer ${
            selectedRole === 'editor'
              ? 'bg-purple-500/15 border-purple-500/40 text-purple-300 shadow-sm'
              : 'hover:opacity-90'
          }`}
        >
          <UserCheck className="w-4 h-4 text-purple-400 shrink-0" />
          <span>Szerkesztő Szerepkör</span>
          <span
            style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }}
            className="text-[11px] px-2 py-0.5 rounded-full border"
          >
            /szerkeszto
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleRoleChange('partner')}
          style={
            selectedRole === 'partner'
              ? undefined
              : { backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }
          }
          className={`et-focus-ring flex items-center gap-2.5 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border transition-all cursor-pointer ${
            selectedRole === 'partner'
              ? 'bg-blue-500/15 border-blue-500/40 text-blue-300 shadow-sm'
              : 'hover:opacity-90'
          }`}
        >
          <Briefcase className="w-4 h-4 text-blue-400 shrink-0" />
          <span>Partner Szerepkör</span>
          <span
            style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }}
            className="text-[11px] px-2 py-0.5 rounded-full border"
          >
            /partner
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleRoleChange('school')}
          style={
            selectedRole === 'school'
              ? undefined
              : { backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }
          }
          className={`et-focus-ring flex items-center gap-2.5 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border transition-all cursor-pointer ${
            selectedRole === 'school'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 shadow-sm'
              : 'hover:opacity-90'
          }`}
        >
          <School className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Iskola Szerepkör</span>
          <span
            style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }}
            className="text-[11px] px-2 py-0.5 rounded-full border"
          >
            /partner
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleRoleChange('teacher')}
          style={
            selectedRole === 'teacher'
              ? undefined
              : { backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }
          }
          className={`et-focus-ring flex items-center gap-2.5 px-4 py-2.5 rounded-xl font-semibold text-xs sm:text-sm border transition-all cursor-pointer ${
            selectedRole === 'teacher'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 shadow-sm'
              : 'hover:opacity-90'
          }`}
        >
          <GraduationCap className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Tanár Szerepkör</span>
          <span
            style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: mutedTextColor }}
            className="text-[11px] px-2 py-0.5 rounded-full border"
          >
            /teacher
          </span>
        </button>
      </div>

      {/* Categorized Modules List */}
      <div className="space-y-6">
        {categories.map((catName) => {
          const categoryModules = SYSTEM_MODULES.filter((m) => m.category === catName);

          return (
            <div
              key={catName}
              style={{ borderColor: cardBorder }}
              className="et-admin-glass et-dashboard-enter border rounded-2xl overflow-hidden"
            >
              {/* Category Header */}
              <div
                style={{ backgroundColor: headerBg, borderColor: cardBorder }}
                className="px-5 sm:px-6 py-4 border-b flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <Shield className="w-5 h-5" style={{ color: badgeTextColor }} />
                  <h2 className="text-base sm:text-lg font-bold" style={{ color: textColor }}>
                    {catName}
                  </h2>
                </div>

                {!categoryModules.every((m) => m.isAdminOnly) && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleBulkCategoryToggle(catName, true)}
                      className="et-focus-ring text-xs bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3 py-1.5 rounded-xl font-semibold transition-colors cursor-pointer"
                    >
                      Kategória engedélyezése
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBulkCategoryToggle(catName, false)}
                      className="et-focus-ring text-xs bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 px-3 py-1.5 rounded-xl font-semibold transition-colors cursor-pointer"
                    >
                      Kategória tiltása
                    </button>
                  </div>
                )}
              </div>

              {/* Modules Table / Grid */}
              <div className="divide-y divide-white/5">
                {categoryModules.map((mod) => {
                  if (mod.isAdminOnly) {
                    return (
                      <div
                        key={mod.id}
                        style={{ backgroundColor: innerCardBg }}
                        className="p-5 sm:p-6 opacity-80 flex flex-col md:flex-row md:items-center justify-between gap-4"
                      >
                        <div className="flex items-center gap-3">
                          <Lock className="w-5 h-5" style={{ color: mutedTextColor }} />
                          <div>
                            <span className="font-semibold" style={{ color: textColor }}>
                              {mod.name}
                            </span>
                            <p className="text-xs" style={{ color: mutedTextColor }}>
                              Rendszerigazgatási modul
                            </p>
                          </div>
                        </div>

                        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-medium self-start md:self-auto">
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                          <span>Kizárólag Adminisztrátor által kezelhető</span>
                        </div>
                      </div>
                    );
                  }

                  const currentModPerms = permissions[mod.id] || {
                    view: false,
                    create: false,
                    edit: false,
                    submit: false,
                    publish: false,
                    delete: false,
                  };

                  const actions: Array<{ key: keyof ModuleActionPermissions; label: string }> = [
                    { key: 'view', label: 'Megtekintés' },
                    { key: 'create', label: 'Létrehozás' },
                    { key: 'edit', label: 'Szerkesztés' },
                    { key: 'submit', label: 'Beküldés' },
                    { key: 'publish', label: 'Publikálás' },
                    { key: 'delete', label: 'Törlés' },
                  ];

                  return (
                    <div
                      key={mod.id}
                      className="p-5 sm:p-6 hover:bg-white/[0.025] transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                    >
                      <div className="space-y-1 lg:w-1/3">
                        <h3 className="font-semibold text-sm sm:text-base" style={{ color: textColor }}>
                          {mod.name}
                        </h3>
                        <p className="text-xs font-mono" style={{ color: mutedTextColor }}>
                          Modul kulcs: {mod.id}
                        </p>
                      </div>

                      {/* Action Toggles */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 lg:w-2/3">
                        {actions.map(({ key, label }) => {
                          const isChecked = currentModPerms[key];
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() => handlePermissionToggle(mod.id, key)}
                              style={
                                isChecked
                                  ? {
                                      backgroundColor: badgeBgColor,
                                      borderColor: `${cardHighlight}55`,
                                      color: badgeTextColor,
                                    }
                                  : {
                                      backgroundColor: innerCardBg,
                                      borderColor: cardBorder,
                                      color: mutedTextColor,
                                    }
                              }
                              className="et-focus-ring flex items-center gap-2 p-2.5 rounded-xl border text-xs font-medium transition-all cursor-pointer hover:opacity-90"
                            >
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4 shrink-0" style={{ color: badgeTextColor }} />
                              ) : (
                                <Square className="w-4 h-4 shrink-0 opacity-60" />
                              )}
                              <span className="truncate">{label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Save Bottom Bar */}
      <div
        style={{ borderColor: cardBorder }}
        className="et-admin-glass-hero sticky bottom-6 border p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3"
      >
        <p className="text-xs" style={{ color: mutedTextColor }}>
          A beállított jogosultságok azonnal életbe lépnek a(z){' '}
          <strong className="font-bold" style={{ color: badgeTextColor }}>
            {ROLE_LABELS[selectedRole]}
          </strong>{' '}
          felhasználók számára.
        </p>

        <button
          type="button"
          onClick={handleSave}
          style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
          className="et-admin-btn-primary et-focus-ring px-5 py-2.5 shadow-md"
        >
          <Save className="w-4 h-4" />
          <span>Mentés Most</span>
        </button>
      </div>
    </div>
  );
}
