import { useState, useEffect } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import type { Category } from '../lib/supabase';
import { deleteCategoryAndReassignArticles } from '../services/categoryService';
import { getArticlesLocal } from '../services/articleService';
import { logAuditAction } from '../services/auditLogService';
import { useToast } from './ToastProvider';
import { useAdminTheme } from './admin/adminTheme';

interface DeleteCategoryModalProps {
  category: Category;
  allCategories: Category[];
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function DeleteCategoryModal({
  category,
  allCategories,
  isOpen,
  onClose,
  onSuccess,
}: DeleteCategoryModalProps) {
  const toast = useToast();
  const {
    cardBorder,
    headerBg,
    inputBg,
    innerCardBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    badgeTextColor,
  } = useAdminTheme();
  const [targetCategoryId, setTargetCategoryId] = useState<string>('');
  const [affectedArticleCount, setAffectedArticleCount] = useState<number>(0);
  const [submitting, setSubmitting] = useState(false);

  const otherCategories = allCategories.filter((c) => c.id !== category.id);

  useEffect(() => {
    if (isOpen && category) {
      const articles = getArticlesLocal();
      const count = articles.filter((a) => a.category_id === category.id).length;
      setAffectedArticleCount(count);

      const available = allCategories.filter((c) => c.id !== category.id);
      // Default target category to the first available category
      if (available.length > 0) {
        setTargetCategoryId(available[0].id);
      } else {
        setTargetCategoryId('');
      }
    }
  }, [isOpen, category, allCategories]);

  if (!isOpen) return null;

  async function handleDelete() {
    if (affectedArticleCount > 0 && !targetCategoryId) {
      toast.error('Kérjük, válassz ki egy célkategóriát a meglévő cikkek áthelyezéséhez!');
      return;
    }

    setSubmitting(true);
    try {
      const targetName = otherCategories.find((c) => c.id === targetCategoryId)?.name || 'Másik kategória';
      await deleteCategoryAndReassignArticles(category.id, targetCategoryId);

      void logAuditAction(
        'CATEGORY_DELETE',
        'categories',
        `Kategória törölve: "${category.name}". ${affectedArticleCount} cikk áthelyezve ide: "${targetName}".`
      );

      toast.success(`A(z) "${category.name}" kategória sikeresen törölve!`);
      onSuccess();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a kategória törlésekor.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
      <div
        style={{ borderColor: 'rgba(239, 68, 68, 0.35)', color: textColor }}
        className="et-admin-glass et-admin-modal border max-w-lg w-full p-6 space-y-5"
      >
        <div style={{ borderColor: cardBorder }} className="flex items-center justify-between border-b pb-4">
          <div className="flex items-center gap-3 text-red-400">
            <AlertTriangle className="h-6 w-6" />
            <h3 className="text-lg font-bold" style={{ color: textColor }}>Kategória törlése megerősítéssel</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ color: mutedTextColor }}
            className="et-focus-ring p-1 hover:bg-white/10 rounded-lg transition-colors cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4 text-sm" style={{ color: mutedTextColor }}>
          <p>
            Biztosan törölni szeretnéd a(z) <span className="font-bold" style={{ color: textColor }}>"{category.name}"</span> kategóriát?
          </p>

          <div style={{ backgroundColor: innerCardBg, borderColor: cardBorder }} className="border p-4 rounded-xl space-y-2">
            <div className="flex items-center justify-between">
              <span style={{ color: mutedTextColor }}>Érintett cikkek száma:</span>
              <span className="font-extrabold text-base" style={{ color: badgeTextColor }}>{affectedArticleCount} cikk</span>
            </div>
            {affectedArticleCount > 0 ? (
              <p className="et-admin-muted" style={{ color: mutedTextColor }}>
                A törlés előtt a kategóriában található cikkeket kötelezően át kell sorolni egy másik aktív kategóriába.
              </p>
            ) : (
              <p className="et-admin-muted text-emerald-400">
                Ebben a kategóriában jelenleg nincsenek cikkek.
              </p>
            )}
          </div>

          {affectedArticleCount > 0 && (
            <div className="space-y-2">
              <label className="block text-xs font-bold" style={{ color: textColor }}>
                Válassz célkategóriát a cikkek áthelyezéséhez:
              </label>
              <select
                value={targetCategoryId}
                onChange={(e) => setTargetCategoryId(e.target.value)}
                style={{ backgroundColor: inputBg, borderColor: cardBorder, color: inputTextColor }}
                className="et-admin-input w-full px-3 py-2.5 text-sm"
              >
                {otherCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.slug})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ borderColor: cardBorder, backgroundColor: headerBg }} className="-mx-6 -mb-6 px-6 py-4 rounded-b-[var(--et-radius-modal,24px)] flex items-center justify-end gap-3 border-t">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
            className="et-admin-btn-secondary et-focus-ring border px-4 py-2"
          >
            Mégse
          </button>
          <button
            type="button"
            onClick={handleDelete}
            disabled={submitting || (affectedArticleCount > 0 && !targetCategoryId)}
            className="et-admin-btn-danger et-focus-ring px-5 py-2"
          >
            <Trash2 size={16} />
            {submitting ? 'Törlés folyamatban...' : 'Kategória törlése és áthelyezés'}
          </button>
        </div>
      </div>
    </div>
  );
}
