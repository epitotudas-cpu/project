import { useState, useEffect, useCallback } from 'react';
import {
  Pencil,
  Trash2,
  AlertCircle,
  RefreshCw,
  FolderTree,
  Plus,
  Star,
  Layers,
  Thermometer,
  Droplets,
  Zap,
  Paintbrush,
  Wrench,
  Hammer,
  Building,
  Home,
  Shield,
  HardHat,
  Truck,
  Ruler,
  Compass,
  Grid,
  Settings,
} from 'lucide-react';
import type { Category } from '../lib/supabase';
import { listCategories, countArticlesForCategories } from '../services/categoryService';
import { useToast } from '../components/ToastProvider';
import EditCategoryModal from '../components/EditCategoryModal';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import DeleteCategoryModal from '../components/DeleteCategoryModal';
import { useAuth } from '../contexts/AuthContext';
import { hasModuleActionPermission } from '../services/permissionService';

type CategoryWithCount = Category & { articleCount: number };

const ICON_MAP: Record<string, React.ElementType> = {
  Layers,
  Thermometer,
  Droplets,
  Zap,
  Paintbrush,
  Wrench,
  Hammer,
  Building,
  Home,
  Shield,
  HardHat,
  Truck,
  Ruler,
  Compass,
  Grid,
  Settings,
};

interface AdminCategoriesPageProps {
  initialSearchQuery?: string;
  readOnly?: boolean;
  effectiveRole?: string;
}

export default function AdminCategoriesPage({ initialSearchQuery, readOnly = false, effectiveRole }: AdminCategoriesPageProps = {}) {
  const { profile } = useAuth();
  const activeRole = effectiveRole ?? profile?.role;
  const canViewCategory = hasModuleActionPermission(activeRole, 'categories', 'view');
  const canCreateCategory = !readOnly && hasModuleActionPermission(activeRole, 'categories', 'create');
  const canEditCategory = !readOnly && hasModuleActionPermission(activeRole, 'categories', 'edit');
  const canDeleteCategory = !readOnly && hasModuleActionPermission(activeRole, 'categories', 'delete');
  const toast = useToast();
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Category | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CategoryWithCount | null>(null);
  const [searchQuery, setSearchQuery] = useState(initialSearchQuery || '');

  useEffect(() => {
    if (initialSearchQuery !== undefined) {
      setSearchQuery(initialSearchQuery);
    }
  }, [initialSearchQuery]);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await listCategories();
      const countMap = await countArticlesForCategories(list.map((c) => c.id));
      const sorted = list
        .map((c) => ({ ...c, articleCount: countMap.get(c.id) ?? 0 }))
        .sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
      setCategories(sorted);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hiba történt a kategóriák betöltésekor.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!canViewCategory) {
      setLoading(false);
      return;
    }
    loadCategories();
  }, [canViewCategory, loadCategories]);

  const filteredCategories = categories.filter((c) => {
    return (
      !searchQuery.trim() ||
      c.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (c.description ?? '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.slug.toLowerCase().includes(searchQuery.toLowerCase())
    );
  });

  useEffect(() => {
    if (searchQuery && filteredCategories.length > 0) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`admin-category-${filteredCategories[0].id}`);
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
  }, [searchQuery, filteredCategories]);

  function openCreate() {
    if (!canCreateCategory) return;
    setEditing(null);
    setEditorOpen(true);
  }

  function openEdit(category: CategoryWithCount) {
    if (!canEditCategory) return;
    setEditing(category);
    setEditorOpen(true);
  }

  function closeEditor() {
    setEditorOpen(false);
    setEditing(null);
  }

  function handleDelete(category: CategoryWithCount) {
    if (!canDeleteCategory) return;
    setDeleteTarget(category);
  }

  function handleSaved(saved: Category) {
    const existed = categories.some((c) => c.id === saved.id);
    setCategories((prev) => {
      let updatedList: CategoryWithCount[];
      if (existed) {
        updatedList = prev.map((c) => (c.id === saved.id ? { ...c, ...saved } : c));
      } else {
        updatedList = [...prev, { ...saved, articleCount: 0 }];
      }
      return updatedList.sort((a, b) => (a.sort_order ?? 99) - (b.sort_order ?? 99));
    });
    toast.success(existed ? 'Kategória frissítve.' : 'Kategória létrehozva.');
    closeEditor();
  }

  const {
    cardHighlight,
    cardBorder,
    headerBg,
    innerCardBg,
    skeletonBg,
    textColor,
    mutedTextColor,
    badgeTextColor,
    badgeBgColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);

  if (!canViewCategory) {
    return (
      <div className="p-4 md:p-6">
        <div className="p-6 bg-red-500/10 border border-red-500/20 rounded-2xl flex items-center gap-3">
          <AlertCircle size={20} className="text-red-400 flex-shrink-0" />
          <p className="text-red-300 text-sm font-semibold">
            Nincs jogosultság a kategóriák megtekintéséhez.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" style={{ color: textColor }}>
      <AdminPageHeader
        title="Kategóriák Készlete & Szerkesztés"
        description={`${categories.length} kategória kezelése és testreszabása`}
        icon={<FolderTree size={22} />}
        badge={`${categories.length} kategória`}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        actions={
          <>
            {canCreateCategory && (
              <button
                type="button"
                onClick={openCreate}
                style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                className="et-admin-btn-primary et-focus-ring px-4 py-2 shadow-md"
              >
                <Plus size={16} /> Új kategória
              </button>
            )}
            {!loading && (
              <button
                type="button"
                onClick={loadCategories}
                style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                className="et-admin-btn-secondary et-focus-ring border px-3.5 py-2"
              >
                <RefreshCw size={14} /> Frissítés
              </button>
            )}
          </>
        }
      />

      {error && (
        <div className="p-4 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-3">
          <AlertCircle size={18} className="text-red-400 flex-shrink-0" />
          <p className="text-red-400 text-sm flex-1">{error}</p>
          <button type="button" onClick={loadCategories} className="et-focus-ring text-red-400 text-sm font-bold hover:text-red-300 cursor-pointer">
            Újrapróbálás
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 et-admin-grid">
        {loading &&
          Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              style={{ borderColor: cardBorder }}
              className="et-admin-glass border p-5 overflow-hidden"
            >
              <div style={{ backgroundColor: skeletonBg }} className="h-32 rounded-xl animate-pulse" />
              <div style={{ backgroundColor: skeletonBg }} className="h-5 w-32 rounded animate-pulse mt-4" />
              <div style={{ backgroundColor: skeletonBg }} className="h-4 w-full rounded animate-pulse mt-2" />
            </div>
          ))}

        {!loading && categories.length === 0 && (
          <div className="col-span-full">
            <AdminEmptyState
              icon={<FolderTree size={28} />}
              title="Még nincs kategória rögzítve"
              description="Hozz létre egy új kategóriát a tartalmak rendszerezéséhez."
              cardBorder={cardBorder}
              cardHighlight={cardHighlight}
              textColor={textColor}
              mutedTextColor={mutedTextColor}
            />
          </div>
        )}

        {!loading &&
          filteredCategories.map((c) => {
            const IconComp = (c.icon_name && ICON_MAP[c.icon_name]) || Layers;
            const categoryColor = c.color || cardHighlight;

            return (
              <div
                key={c.id}
                id={`admin-category-${c.id}`}
                style={{ borderColor: cardBorder, color: textColor }}
                className="et-admin-glass et-admin-kpi-card et-dashboard-enter border overflow-hidden flex flex-col group !p-0"
              >
                {/* Fejléc / Borítókép */}
                <div style={{ backgroundColor: headerBg }} className="h-36 relative overflow-hidden flex items-center justify-center">
                  {c.image_url ? (
                    <img
                      src={c.image_url}
                      alt={c.name}
                      className="w-full h-full group-hover:scale-105 transition-transform duration-500 opacity-85"
                      style={{
                        objectFit: (c.image_fit as 'cover' | 'contain' | 'fill') || 'cover',
                        objectPosition: c.image_position || 'center',
                        transform: c.image_zoom && c.image_zoom !== 100 ? `scale(${c.image_zoom / 100})` : undefined,
                        transformOrigin: c.image_position || 'center',
                      }}
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center opacity-20"
                      style={{ backgroundColor: categoryColor }}
                    >
                      <IconComp size={64} style={{ color: textColor }} />
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />

                  {/* Ikon jelvény a borítóképen */}
                  <div
                    className="absolute bottom-3 left-4 w-11 h-11 rounded-xl flex items-center justify-center border shadow-xl backdrop-blur-md"
                    style={{
                      backgroundColor: `${categoryColor}30`,
                      borderColor: `${categoryColor}60`,
                      color: categoryColor,
                    }}
                  >
                    <IconComp size={22} />
                  </div>

                  {/* Jelvények jobb felül */}
                  <div className="absolute top-3 right-3 flex items-center gap-1.5">
                    {c.featured && (
                      <span
                        style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black shadow-md"
                      >
                        <Star size={11} className="fill-current" /> Kiemelt
                      </span>
                    )}
                    <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[10px] font-black bg-black/75 text-white border border-white/15 backdrop-blur">
                      {c.articleCount} cikk
                    </span>
                  </div>
                </div>

                {/* Kártya tartalom */}
                <div className="p-5 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-black line-clamp-1 transition-colors" style={{ color: textColor }}>
                        {c.name}
                      </h3>
                      {c.sort_order && (
                        <span
                          style={{ color: mutedTextColor, borderColor: cardBorder, backgroundColor: innerCardBg }}
                          className="text-[10px] font-mono px-1.5 py-0.5 border rounded"
                        >
                          #{c.sort_order}
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-mono mt-0.5" style={{ color: mutedTextColor }}>/{c.slug}</p>
                    <p className="et-admin-muted mt-2.5 line-clamp-2 leading-relaxed" style={{ color: mutedTextColor }}>
                      {c.description || '— Nincs leírás megadva —'}
                    </p>
                  </div>

                  <div style={{ borderColor: cardBorder }} className="pt-3 border-t flex items-center justify-between">
                    <span
                      className="inline-block w-3 h-3 rounded-full border border-white/20"
                      style={{ backgroundColor: categoryColor }}
                      title={`Színkód: ${categoryColor}`}
                    />

                    <div className="flex items-center gap-2">
                      {canEditCategory && (
                        <button
                          type="button"
                          onClick={() => openEdit(c)}
                          style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}40`, color: badgeTextColor }}
                          className="et-admin-btn-secondary et-focus-ring border px-3 py-1.5"
                        >
                          <Pencil size={13} /> Szerkesztés
                        </button>
                      )}
                      {canDeleteCategory && (
                        <button
                          type="button"
                          onClick={() => handleDelete(c)}
                          className="et-admin-btn-danger et-focus-ring px-3 py-1.5"
                          title="Kategória törlése"
                        >
                          <Trash2 size={13} /> Törlés
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      {editorOpen && (
        <EditCategoryModal
          category={editing}
          onClose={closeEditor}
          onSaved={handleSaved}
        />
      )}
      {canDeleteCategory && deleteTarget && (
        <DeleteCategoryModal
          category={deleteTarget}
          allCategories={categories}
          isOpen={Boolean(deleteTarget)}
          onClose={() => setDeleteTarget(null)}
          onSuccess={() => {
            setDeleteTarget(null);
            void loadCategories();
          }}
        />
      )}
    </div>
  );
}
