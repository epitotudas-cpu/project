import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  GripVertical,
  Home,
  LayoutGrid,
  LogOut,
  Monitor,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  X,
  type LucideIcon,
} from 'lucide-react';
import { readUserAppState, writeUserAppState } from '../services/appConfigService';

export type PanelNavStateKey =
  | 'panel_nav_admin_v1'
  | 'panel_nav_editor_v1'
  | 'panel_nav_partner_v1';

export type TabletNavMode = 'bottom' | 'desktop';

export interface PanelNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  group?: string;
}

export interface PanelNavPreferences {
  order: string[];
  hidden: string[];
  tabletMode: TabletNavMode;
}

export const MAX_MOBILE_PINNED_ITEMS = 5;

function getLocalCacheKey(userId: string, stateKey: PanelNavStateKey): string {
  return `epitotudas_${stateKey}_${userId}`;
}

function readLocalCache(userId: string | null | undefined, stateKey: PanelNavStateKey): unknown {
  if (!userId || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(getLocalCacheKey(userId, stateKey));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeLocalCache(
  userId: string | null | undefined,
  stateKey: PanelNavStateKey,
  prefs: PanelNavPreferences
): void {
  if (!userId || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getLocalCacheKey(userId, stateKey), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota/privacy errors
  }
}

export function createDefaultPanelNavPreferences(validIds: string[]): PanelNavPreferences {
  return {
    order: Array.from(new Set(validIds)),
    hidden: [],
    tabletMode: 'bottom',
  };
}

/**
 * Validates and normalizes saved user navigation preferences against the
 * currently permitted menu IDs. Never grants access to unpermitted items and
 * guarantees at least one visible item remains.
 */
export function sanitizePanelNavPreferences(
  raw: unknown,
  validIds: string[]
): PanelNavPreferences {
  const uniqueValidIds = Array.from(new Set(validIds));
  if (uniqueValidIds.length === 0) {
    return { order: [], hidden: [], tabletMode: 'bottom' };
  }

  const validSet = new Set(uniqueValidIds);
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

  const rawOrder = Array.isArray(obj.order)
    ? obj.order.filter((id): id is string => typeof id === 'string' && validSet.has(id))
    : [];
  const orderSet = new Set(rawOrder);
  for (const id of uniqueValidIds) {
    if (!orderSet.has(id)) {
      orderSet.add(id);
    }
  }
  const order = Array.from(orderSet);

  const rawHidden = Array.isArray(obj.hidden)
    ? obj.hidden.filter((id): id is string => typeof id === 'string' && validSet.has(id))
    : [];
  const hiddenSet = new Set(rawHidden);

  // Ensure at least one item stays visible
  const visibleCount = order.filter((id) => !hiddenSet.has(id)).length;
  if (visibleCount === 0 && order.length > 0) {
    hiddenSet.delete(order[0]);
  }

  const tabletMode: TabletNavMode = obj.tabletMode === 'desktop' ? 'desktop' : 'bottom';

  return {
    order,
    hidden: Array.from(hiddenSet),
    tabletMode,
  };
}

export function reorderPanelNavIds(
  currentOrder: string[],
  draggedId: string,
  targetId: string
): string[] {
  if (draggedId === targetId) return currentOrder;
  const fromIdx = currentOrder.indexOf(draggedId);
  const toIdx = currentOrder.indexOf(targetId);
  if (fromIdx === -1 || toIdx === -1) return currentOrder;

  const next = [...currentOrder];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export function resolveOrderedNavItems<T extends { id: string }>(
  permittedItems: T[],
  prefs: PanelNavPreferences
): {
  allOrderedItems: T[];
  visibleItems: T[];
  pinnedBottomItems: T[];
  overflowItems: T[];
} {
  const byId = new Map(permittedItems.map((item) => [item.id, item]));
  const hiddenSet = new Set(prefs.hidden);
  const orderedIds = sanitizePanelNavPreferences(
    prefs,
    permittedItems.map((i) => i.id)
  ).order;

  const allOrderedItems = orderedIds
    .map((id) => byId.get(id))
    .filter((item): item is T => Boolean(item));

  const visibleItems = allOrderedItems.filter((item) => !hiddenSet.has(item.id));
  const pinnedBottomItems = visibleItems.slice(0, MAX_MOBILE_PINNED_ITEMS);
  const overflowItems = visibleItems.slice(MAX_MOBILE_PINNED_ITEMS);

  return {
    allOrderedItems,
    visibleItems,
    pinnedBottomItems,
    overflowItems,
  };
}

export function usePanelNavPreferences<T extends { id: string }>(
  userId: string | null | undefined,
  stateKey: PanelNavStateKey,
  permittedItems: T[]
) {
  const validIds = useMemo(() => permittedItems.map((i) => i.id), [permittedItems]);
  const validIdsKey = useMemo(() => validIds.join('|'), [validIds]);

  const [rawPrefs, setRawPrefs] = useState<PanelNavPreferences>(() => {
    const cached = readLocalCache(userId, stateKey);
    return sanitizePanelNavPreferences(cached, validIds);
  });

  // Prevent flashing default menu before personal settings load when no local cache exists
  const [ready, setReady] = useState<boolean>(() => {
    if (!userId) return true;
    return readLocalCache(userId, stateKey) !== null;
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) {
      setRawPrefs(createDefaultPanelNavPreferences(validIds));
      setReady(true);
      setSaveError(null);
      return;
    }

    let active = true;
    const cached = readLocalCache(userId, stateKey);
    if (cached !== null) {
      setRawPrefs(sanitizePanelNavPreferences(cached, validIds));
      setReady(true);
    } else {
      setReady(false);
    }

    void readUserAppState<PanelNavPreferences>(userId, stateKey)
      .then((cloudPrefs) => {
        if (!active) return;
        if (cloudPrefs) {
          const sanitized = sanitizePanelNavPreferences(cloudPrefs, validIds);
          setRawPrefs(sanitized);
          writeLocalCache(userId, stateKey, sanitized);
        } else if (cached === null) {
          setRawPrefs(createDefaultPanelNavPreferences(validIds));
        }
        setReady(true);
      })
      .catch(() => {
        if (!active) return;
        // Keep cached/current state on read error without discarding user prefs
        setReady(true);
      });

    return () => {
      active = false;
    };
  }, [userId, stateKey, validIdsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const preferences = useMemo(
    () => sanitizePanelNavPreferences(rawPrefs, validIds),
    [rawPrefs, validIds]
  );

  const resolved = useMemo(
    () => resolveOrderedNavItems(permittedItems, preferences),
    [permittedItems, preferences]
  );

  const savePreferences = useCallback(
    async (next: PanelNavPreferences): Promise<boolean> => {
      const sanitized = sanitizePanelNavPreferences(next, validIds);
      setRawPrefs(sanitized);
      writeLocalCache(userId, stateKey, sanitized);
      setSaveError(null);

      if (!userId) return true;

      setSaving(true);
      try {
        await writeUserAppState(userId, stateKey, sanitized);
        return true;
      } catch {
        setSaveError(
          'A felhőmentés sikertelen volt, de a beállításaid helyben megmaradtak.'
        );
        return false;
      } finally {
        setSaving(false);
      }
    },
    [userId, stateKey, validIds]
  );

  const resetPreferences = useCallback(async (): Promise<boolean> => {
    return savePreferences(createDefaultPanelNavPreferences(validIds));
  }, [savePreferences, validIds]);

  return {
    preferences,
    ready,
    saving,
    saveError,
    clearSaveError: () => setSaveError(null),
    savePreferences,
    resetPreferences,
    ...resolved,
  };
}

interface ResponsivePanelBottomNavProps {
  panelTitle: string;
  activeView: string;
  allOrderedItems: PanelNavItem[];
  pinnedBottomItems: PanelNavItem[];
  overflowItems: PanelNavItem[];
  preferences: PanelNavPreferences;
  ready: boolean;
  saving: boolean;
  saveError: string | null;
  onSelectView: (id: string) => void;
  onNavigateHome: () => void;
  onSignOut?: () => void;
  onSavePreferences: (next: PanelNavPreferences) => Promise<boolean>;
  onResetPreferences: () => Promise<boolean>;
  customizerOpen?: boolean;
  onCustomizerOpenChange?: (open: boolean) => void;
}

export default function ResponsivePanelBottomNav({
  panelTitle,
  activeView,
  allOrderedItems,
  pinnedBottomItems,
  overflowItems,
  preferences,
  ready,
  saving,
  saveError,
  onSelectView,
  onNavigateHome,
  onSignOut,
  onSavePreferences,
  onResetPreferences,
  customizerOpen: controlledCustomizerOpen,
  onCustomizerOpenChange,
}: ResponsivePanelBottomNavProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const [internalCustomizerOpen, setInternalCustomizerOpen] = useState(false);

  const isCustomizerOpen =
    controlledCustomizerOpen !== undefined ? controlledCustomizerOpen : internalCustomizerOpen;
  const setCustomizerOpen = useCallback(
    (open: boolean) => {
      if (onCustomizerOpenChange) onCustomizerOpenChange(open);
      else setInternalCustomizerOpen(open);
    },
    [onCustomizerOpenChange]
  );

  const [draftOrder, setDraftOrder] = useState<string[]>(preferences.order);
  const [draftHidden, setDraftHidden] = useState<string[]>(preferences.hidden);
  const [draftTabletMode, setDraftTabletMode] = useState<TabletNavMode>(preferences.tabletMode);
  const [draggedId, setDraggedId] = useState<string | null>(null);

  useEffect(() => {
    if (isCustomizerOpen) {
      setDraftOrder(preferences.order);
      setDraftHidden(preferences.hidden);
      setDraftTabletMode(preferences.tabletMode);
    }
  }, [isCustomizerOpen, preferences]);

  const itemMap = useMemo(
    () => new Map(allOrderedItems.map((item) => [item.id, item])),
    [allOrderedItems]
  );

  const draftOrderedItems = useMemo(
    () =>
      draftOrder
        .map((id) => itemMap.get(id))
        .filter((item): item is PanelNavItem => Boolean(item)),
    [draftOrder, itemMap]
  );

  const draftHiddenSet = useMemo(() => new Set(draftHidden), [draftHidden]);
  const draftVisibleCount = useMemo(
    () => draftOrderedItems.filter((item) => !draftHiddenSet.has(item.id)).length,
    [draftOrderedItems, draftHiddenSet]
  );

  const toggleDraftVisibility = (id: string) => {
    setDraftHidden((prev) => {
      const set = new Set(prev);
      if (set.has(id)) {
        set.delete(id);
      } else {
        // Never allow hiding the last remaining visible item
        if (draftVisibleCount <= 1) return prev;
        set.add(id);
      }
      return Array.from(set);
    });
  };

  const moveDraftItem = (id: string, direction: 'up' | 'down') => {
    setDraftOrder((prev) => {
      const idx = prev.indexOf(id);
      if (idx === -1) return prev;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      return reorderPanelNavIds(prev, id, prev[targetIdx]);
    });
  };

  const handleSaveDraft = async () => {
    await onSavePreferences({
      order: draftOrder,
      hidden: draftHidden,
      tabletMode: draftTabletMode,
    });
    setCustomizerOpen(false);
  };

  const handleResetDraft = async () => {
    await onResetPreferences();
    setCustomizerOpen(false);
  };

  const isOverflowActive = overflowItems.some((item) => item.id === activeView);

  // Mobile (<768px) always shows bottom nav; Tablet (768-1023px) shows bottom nav unless tabletMode === 'desktop'
  const bottomBarVisibilityClass =
    preferences.tabletMode === 'desktop' ? 'md:hidden' : 'lg:hidden';

  return (
    <>
      {/* Fixed Bottom Navigation Bar */}
      <nav
        aria-label={`${panelTitle} alsó navigáció`}
        className={`${bottomBarVisibilityClass} fixed bottom-0 inset-x-0 z-40 bg-[#0B1426]/92 backdrop-blur-xl border-t border-[#1E3354] shadow-[0_-8px_30px_rgba(2,8,23,0.6)] pb-[max(0.45rem,env(safe-area-inset-bottom))] pt-1.5 px-1.5`}
      >
        {!ready ? (
          <div className="flex items-center justify-around gap-1 max-w-xl mx-auto px-2 py-1">
            {[0, 1, 2, 3, 4].map((idx) => (
              <div
                key={idx}
                className="flex-1 h-12 rounded-xl bg-[#13223D]/70 animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="flex items-stretch justify-around gap-1 max-w-2xl mx-auto">
            {pinnedBottomItems.map((item) => {
              const Icon = item.icon;
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onSelectView(item.id);
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`flex-1 min-w-0 min-h-[48px] px-1.5 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all duration-150 cursor-pointer border ${
                    active
                      ? 'bg-[#5CE1E6]/15 border-[#5CE1E6]/40 text-[#5CE1E6] shadow-[0_0_16px_rgba(92,225,230,0.18)]'
                      : 'bg-transparent border-transparent text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon size={18} className="shrink-0" />
                  <span className="text-[10px] font-bold leading-tight truncate max-w-full">
                    {item.label}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setMoreOpen((prev) => !prev)}
              aria-expanded={moreOpen}
              className={`min-w-[58px] min-h-[48px] px-2 py-1.5 rounded-xl flex flex-col items-center justify-center gap-1 transition-all duration-150 cursor-pointer border ${
                moreOpen || isOverflowActive
                  ? 'bg-purple-500/20 border-purple-400/40 text-purple-200'
                  : 'bg-transparent border-transparent text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/[0.04]'
              }`}
            >
              <LayoutGrid size={18} className="shrink-0" />
              <span className="text-[10px] font-bold leading-tight">Több</span>
            </button>
          </div>
        )}
      </nav>

      {/* "Több" Overflow & Quick Actions Drawer */}
      {moreOpen && (
        <div
          className={`${bottomBarVisibilityClass} fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-end justify-center`}
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full max-w-xl bg-[#0B1426] border-t border-x border-[#1E3354] rounded-t-3xl p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4 shadow-2xl max-h-[82vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#1E3354] pb-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#F1F5F9]">{panelTitle}</h3>
                <p className="text-[11px] text-[#94A3B8]">További menüpontok és beállítások</p>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="p-2 rounded-xl bg-[#13223D] text-[#94A3B8] hover:text-white cursor-pointer"
                aria-label="Bezárás"
              >
                <X size={16} />
              </button>
            </div>

            {overflowItems.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {overflowItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        onSelectView(item.id);
                      }}
                      className={`w-full min-h-[46px] px-3 py-2.5 rounded-xl flex items-center gap-2.5 text-left text-xs font-semibold transition-all cursor-pointer border ${
                        active
                          ? 'bg-[#5CE1E6]/15 border-[#5CE1E6]/40 text-[#5CE1E6]'
                          : 'bg-[#101C33] border-[#1E3354] text-[#F1F5F9] hover:border-[#5CE1E6]/35'
                      }`}
                    >
                      <Icon size={16} className="shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="pt-2 border-t border-[#1E3354] flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setCustomizerOpen(true);
                }}
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-purple-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
              >
                <SlidersHorizontal size={15} />
                Navigáció testreszabása
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onNavigateHome();
                }}
                className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#13223D] hover:bg-[#1B2F52] border border-[#1E3354] text-[#F1F5F9] text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Home size={15} />
                Főoldal
              </button>
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    onSignOut();
                  }}
                  className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-950/50 hover:bg-rose-900/60 border border-rose-800/50 text-rose-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  title="Kijelentkezés"
                >
                  <LogOut size={15} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Drag-and-Drop Navigation Customizer Modal */}
      {isCustomizerOpen && (
        <div
          className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setCustomizerOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigáció testreszabása"
            className="w-full max-w-lg bg-[#0B1426] border border-[#1E3354] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-[#1E3354] flex items-center justify-between bg-[#0F1B33]">
              <div>
                <h3 className="text-sm font-extrabold text-[#F1F5F9] flex items-center gap-2">
                  <SlidersHorizontal size={16} className="text-[#5CE1E6]" />
                  Navigáció testreszabása
                </h3>
                <p className="text-[11px] text-[#94A3B8] mt-0.5">
                  Húzd át a menüpontokat a sorrendhez; az első 5 látható elem kerül a mobil alsó sávba.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizerOpen(false)}
                className="p-2 rounded-xl text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Bezárás"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              {saveError && (
                <div className="px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-200 text-xs">
                  {saveError}
                </div>
              )}

              {/* Tablet Layout Mode Selector */}
              <div className="bg-[#101C33] border border-[#1E3354] rounded-xl p-3 space-y-2">
                <div className="text-xs font-bold text-[#F1F5F9]">
                  Tablet nézet (768–1023 px)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setDraftTabletMode('bottom')}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border cursor-pointer transition-all ${
                      draftTabletMode === 'bottom'
                        ? 'bg-[#5CE1E6]/15 border-[#5CE1E6]/45 text-[#5CE1E6]'
                        : 'bg-[#0B1426] border-[#1E3354] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <Smartphone size={14} />
                    Alsó navigáció
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftTabletMode('desktop')}
                    className={`min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-2 border cursor-pointer transition-all ${
                      draftTabletMode === 'desktop'
                        ? 'bg-purple-500/20 border-purple-400/45 text-purple-200'
                        : 'bg-[#0B1426] border-[#1E3354] text-[#94A3B8] hover:text-white'
                    }`}
                  >
                    <Monitor size={14} />
                    Asztali oldalsáv
                  </button>
                </div>
              </div>

              {/* Draggable Menu List */}
              <div className="space-y-1.5">
                {(() => {
                  let visibleRank = 0;
                  return draftOrderedItems.map((item, idx) => {
                    const Icon = item.icon;
                    const isHidden = draftHiddenSet.has(item.id);
                    if (!isHidden) visibleRank += 1;
                    const isPinnedMobile = !isHidden && visibleRank <= MAX_MOBILE_PINNED_ITEMS;

                    return (
                      <div
                        key={item.id}
                        data-nav-item-id={item.id}
                        draggable
                        onDragStart={() => setDraggedId(item.id)}
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (draggedId && draggedId !== item.id) {
                            setDraftOrder((prev) => reorderPanelNavIds(prev, draggedId, item.id));
                          }
                        }}
                        onDragEnd={() => setDraggedId(null)}
                        className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border transition-all ${
                          draggedId === item.id
                            ? 'bg-[#5CE1E6]/15 border-[#5CE1E6]/50 opacity-80'
                            : isHidden
                            ? 'bg-[#0B1426]/60 border-[#1E3354]/60 opacity-55'
                            : 'bg-[#101C33] border-[#1E3354]'
                        }`}
                      >
                        <span
                          role="button"
                          tabIndex={-1}
                          aria-label={`${item.label} húzása`}
                          onTouchStart={() => setDraggedId(item.id)}
                          onTouchMove={(e) => {
                            const touch = e.touches[0];
                            if (!touch || typeof document === 'undefined') return;
                            const el = document.elementFromPoint(touch.clientX, touch.clientY);
                            const row = el?.closest?.('[data-nav-item-id]') as HTMLElement | null;
                            const targetId = row?.dataset?.navItemId;
                            if (targetId && targetId !== item.id) {
                              setDraftOrder((prev) => reorderPanelNavIds(prev, item.id, targetId));
                            }
                          }}
                          onTouchEnd={() => setDraggedId(null)}
                          className="touch-none p-1 -ml-1 text-[#64748B] shrink-0 cursor-grab active:cursor-grabbing"
                        >
                          <GripVertical size={16} />
                        </span>
                        <Icon
                          size={15}
                          className={isHidden ? 'text-[#64748B] shrink-0' : 'text-[#5CE1E6] shrink-0'}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-[#F1F5F9] truncate">
                            {item.label}
                          </div>
                          {isPinnedMobile && (
                            <span className="inline-block text-[10px] font-bold text-[#5CE1E6]">
                              Kiemelt (mobil)
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => moveDraftItem(item.id, 'up')}
                            disabled={idx === 0}
                            aria-label={`${item.label} feljebb`}
                            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveDraftItem(item.id, 'down')}
                            disabled={idx === draftOrderedItems.length - 1}
                            aria-label={`${item.label} lejjebb`}
                            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-white hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleDraftVisibility(item.id)}
                            disabled={!isHidden && draftVisibleCount <= 1}
                            aria-label={isHidden ? `${item.label} megjelenítése` : `${item.label} elrejtése`}
                            className={`p-1.5 rounded-lg border cursor-pointer disabled:opacity-30 ${
                              isHidden
                                ? 'bg-slate-800 border-slate-700 text-slate-400 hover:text-white'
                                : 'bg-[#5CE1E6]/10 border-[#5CE1E6]/30 text-[#5CE1E6] hover:bg-[#5CE1E6]/20'
                            }`}
                          >
                            {isHidden ? <EyeOff size={13} /> : <Eye size={13} />}
                          </button>
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-[#1E3354] bg-[#0F1B33] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void handleResetDraft()}
                disabled={saving}
                className="px-3 py-2 rounded-xl text-xs font-semibold text-[#94A3B8] hover:text-white hover:bg-white/10 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RotateCcw size={13} />
                Alapértelmezett
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCustomizerOpen(false)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#13223D] text-[#F1F5F9] hover:bg-[#1B2F52] cursor-pointer"
                >
                  Mégse
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveDraft()}
                  className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#5CE1E6] hover:bg-[#49cfd4] text-[#0B1426] cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Mentés...' : 'Mentés'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
