import { useState, useEffect } from 'react';
import { CheckCircle2, Clock, CheckSquare, Eye, Archive } from 'lucide-react';
import {
  listContentByLifecycleStatus,
  transitionContentStatus,
  getStatusLabel,
  type ContentLifecycleMetadata,
  type ContentLifecycleStatus,
} from '../services/contentLifecycleService';
import { getContrastTextColor } from '../services/siteSettingsService';
import { useAdminTheme } from '../components/admin/adminTheme';
import AdminPageHeader from '../components/admin/AdminPageHeader';
import AdminEmptyState from '../components/admin/AdminEmptyState';
import { useToast } from '../components/ToastProvider';
import { useAuth } from '../contexts/AuthContext';
import { hasModuleActionPermission } from '../services/permissionService';

export default function AdminModerationPage() {
  const toast = useToast();
  const { profile } = useAuth();
  const [items, setItems] = useState<ContentLifecycleMetadata[]>([]);
  const [activeFilter, setActiveFilter] = useState<ContentLifecycleStatus | 'all'>('all');
  const [loading, setLoading] = useState(true);

  const {
    cardHighlight,
    cardBorder,
    innerCardBg,
    textColor,
    mutedTextColor,
    badgeTextColor,
    badgeBgColor,
  } = useAdminTheme();
  const highlightTextColor = getContrastTextColor(cardHighlight);

  useEffect(() => {
    loadItems();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeFilter]);

  async function loadItems() {
    try {
      setLoading(true);
      const data = await listContentByLifecycleStatus(activeFilter === 'all' ? undefined : activeFilter);
      setItems([...data]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba a moderációs lista betöltésekor.');
    } finally {
      setLoading(false);
    }
  }

  async function handleTransition(id: string, newStatus: ContentLifecycleStatus) {
    const requiredAction = newStatus === 'published' ? 'publish' : 'edit';
    if (!hasModuleActionPermission(profile?.role, 'moderation', requiredAction)) {
      toast.error('Nincs jogosultsága ehhez a moderációs művelethez.');
      return;
    }
    try {
      await transitionContentStatus(id, newStatus);
      toast.success(`Állapot sikeresen módosítva: ${getStatusLabel(newStatus)}`);
      await loadItems();
    } catch (err) {
      toast.error(err instanceof Error ? `Hiba: ${err.message}` : 'Hiba történt az állapot módosításakor.');
    }
  }

  return (
    <div className="space-y-6" style={{ color: textColor }}>
      <AdminPageHeader
        title="Tartalom Életciklus & Moderációs Workflow"
        description="Egységes 6-lépcsős életciklus állapotgép (Piszkozat → Beküldve → Ellenőrzés → Jóváhagyva → Publikálva → Archiválva)"
        icon={<CheckSquare size={22} />}
        cardBorder={cardBorder}
        cardHighlight={cardHighlight}
        textColor={textColor}
        mutedTextColor={mutedTextColor}
        badge={
          <span
            style={{
              backgroundColor: badgeBgColor,
              borderColor: `${cardHighlight}40`,
              color: badgeTextColor,
            }}
            className="text-xs border font-bold px-3 py-1 rounded-full"
          >
            {items.length} Tartalom Folyamatban
          </span>
        }
      />

      {/* Workflow Status Filter Bar */}
      <div
        style={{ borderColor: cardBorder }}
        className="et-admin-glass et-dashboard-enter border rounded-2xl p-3 flex flex-wrap gap-2"
      >
        {(['all', 'draft', 'submitted', 'review', 'approved', 'published', 'archived'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setActiveFilter(st)}
            style={
              activeFilter === st
                ? { backgroundColor: cardHighlight, borderColor: cardHighlight, color: highlightTextColor }
                : { backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }
            }
            className={`et-focus-ring px-3 py-1.5 border rounded-xl text-xs transition-all cursor-pointer ${
              activeFilter === st ? 'font-bold shadow-sm' : 'font-semibold hover:opacity-90'
            }`}
          >
            {st === 'all' ? 'Összes Állapot' : getStatusLabel(st)}
          </button>
        ))}
      </div>

      {loading ? (
        <div
          style={{ borderColor: cardBorder, color: mutedTextColor }}
          className="et-admin-glass et-dashboard-enter border rounded-2xl p-12 text-center space-y-3"
        >
          <div
            className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-r-transparent"
            style={{ borderColor: `${cardHighlight} transparent ${cardHighlight} ${cardHighlight}` }}
          />
          <div className="text-xs font-medium">Tartalom életciklus lista betöltése...</div>
        </div>
      ) : items.length === 0 ? (
        <AdminEmptyState
          icon={<CheckSquare size={24} />}
          title="Nincs moderálásra váró tartalom"
          description="A kiválasztott életciklus-szűrővel jelenleg nem található egyetlen elem sem."
          cardBorder={cardBorder}
          cardHighlight={cardHighlight}
          textColor={textColor}
          mutedTextColor={mutedTextColor}
        />
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div
              key={item.id}
              style={{ borderColor: cardBorder, color: textColor }}
              className="et-admin-glass et-dashboard-enter border rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-5"
            >
              <div className="space-y-2 flex-1 min-w-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span
                    style={{ backgroundColor: badgeBgColor, borderColor: `${cardHighlight}40`, color: badgeTextColor }}
                    className="text-xs uppercase font-bold px-2.5 py-0.5 rounded-lg border"
                  >
                    {item.contentType}
                  </span>
                  <span
                    style={{ backgroundColor: innerCardBg, borderColor: cardBorder, color: textColor }}
                    className="text-xs font-semibold px-2.5 py-0.5 rounded-lg border"
                  >
                    Verzió: v{item.version}
                  </span>
                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-lg ${
                    item.status === 'published'
                      ? 'bg-green-500/10 text-green-400 border border-green-500/20'
                      : item.status === 'approved'
                      ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20'
                      : item.status === 'review'
                      ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20'
                      : item.status === 'submitted'
                      ? 'bg-yellow-500/10 text-yellow-400 border border-yellow-500/20'
                      : item.status === 'archived'
                      ? 'bg-red-500/10 text-red-400 border border-red-500/20'
                      : 'bg-gray-500/10 text-gray-400 border border-gray-500/20'
                  }`}>
                    {getStatusLabel(item.status)}
                  </span>
                </div>
                <h2 style={{ color: textColor }} className="text-lg font-bold">{item.title}</h2>
                {item.excerpt && <p className="text-sm" style={{ color: mutedTextColor }}>{item.excerpt}</p>}
                <div className="flex items-center gap-4 text-xs pt-1 flex-wrap" style={{ color: mutedTextColor }}>
                  <span>Szerző: <strong style={{ color: textColor }}>{item.author}</strong></span>
                  <span className="flex items-center gap-1"><Clock size={12} /> {new Date(item.submittedAt).toLocaleString('hu-HU')}</span>
                  {item.approvedBy && (
                    <span>Jóváhagyó: <strong style={{ color: badgeTextColor }}>{item.approvedBy}</strong></span>
                  )}
                </div>
              </div>

              {/* Interactive Workflow Controls */}
              <div className="flex items-center gap-2 flex-wrap">
                {item.status === 'draft' && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleTransition(item.id, 'submitted')}
                      className="et-focus-ring px-3 py-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer hover:bg-amber-500/20 transition-colors"
                    >
                      <Eye size={14} /> Beküldés jóváhagyásra
                    </button>
                    <button
                      type="button"
                      onClick={() => handleTransition(item.id, 'published')}
                      style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                      className="et-admin-btn-primary et-focus-ring px-3.5 py-1.5"
                    >
                      <CheckCircle2 size={14} /> Publikálás
                    </button>
                  </>
                )}
                {item.status === 'submitted' && (
                  <button
                    type="button"
                    onClick={() => handleTransition(item.id, 'review')}
                    className="et-focus-ring px-3 py-1.5 bg-blue-500/10 border border-blue-500/30 text-blue-400 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer hover:bg-blue-500/20 transition-colors"
                  >
                    <Eye size={14} /> Ellenőrzésre
                  </button>
                )}
                {(item.status === 'submitted' || item.status === 'review') && (
                  <button
                    type="button"
                    onClick={() => handleTransition(item.id, 'approved')}
                    className="et-focus-ring px-3 py-1.5 bg-cyan-500/10 border border-cyan-500/30 text-cyan-400 text-xs font-semibold rounded-xl flex items-center gap-1.5 cursor-pointer hover:bg-cyan-500/20 transition-colors"
                  >
                    <CheckCircle2 size={14} /> Jóváhagyás
                  </button>
                )}
                {(item.status === 'approved' || item.status === 'review') && (
                  <button
                    type="button"
                    onClick={() => handleTransition(item.id, 'published')}
                    style={{ backgroundColor: cardHighlight, color: highlightTextColor }}
                    className="et-admin-btn-primary et-focus-ring px-3.5 py-1.5"
                  >
                    <CheckCircle2 size={14} /> Publikálás
                  </button>
                )}
                {item.status !== 'archived' && (
                  <button
                    type="button"
                    onClick={() => handleTransition(item.id, 'archived')}
                    className="et-admin-btn-danger et-focus-ring px-3 py-1.5"
                  >
                    <Archive size={14} /> Archiválás
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

