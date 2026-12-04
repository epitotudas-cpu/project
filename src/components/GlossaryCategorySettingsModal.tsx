import { useState, useEffect, useMemo, useRef } from 'react';
import { X, Save, Eye, EyeOff, Sparkles, Search, Layers, RefreshCw, Plus, Trash2, Upload, Image as ImageIcon, Link, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  getGlossaryCategorySettings,
  saveGlossaryCategorySettings,
  getDefaultCategoryIcon,
  type GlossaryCategorySettings,
  type GlossaryCategorySettingItem,
} from '../services/glossaryCategorySettingsService';
import { useToast } from './ToastProvider';
import { useAdminTheme } from './admin/adminTheme';
import ConfirmDialog from './ConfirmDialog';

interface GlossaryCategorySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  availableCategories?: string[];
}

const PRESET_EMOJIS = [
  '🏗️', '🚜', '🛠️', '🔧', '🛡️', '🌡️', '💧', '💨',
  '🧱', '🪵', '🏛️', '⚙️', '🏠', '⚡', '🖌️', '🔲',
  '🪚', '🧪', '📚', '🎯', '📦', '🏷️', '📐', '🔨',
  '⛏️', '🪓', '🪜', '🔌', '🚽', '🚿', '🔑', '🎨',
  '🚪', '🪟', '🌱', '📜', '🔒', '🧲',
];

export default function GlossaryCategorySettingsModal({
  isOpen,
  onClose,
  availableCategories = [],
}: GlossaryCategorySettingsModalProps) {
  const toast = useToast();
  const { cardHighlight, cardBorder, inputBg, textColor, inputTextColor, mutedTextColor } = useAdminTheme();
  const [settings, setSettings] = useState<GlossaryCategorySettings>(getGlossaryCategorySettings());
  const [searchFilter, setSearchFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleteCatName, setDeleteCatName] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');

  // Form State for Adding a New Category Icon
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('🏗️');
  const [newCatImageUrl, setNewCatImageUrl] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);

  // Hidden File Input Ref for Local File Uploads
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeUploadCatName, setActiveUploadCatName] = useState<string | null>(null);

  function handleSave() {
    setSaving(true);
    setSaveStatus('saving');
    try {
      saveGlossaryCategorySettings(settings);
      setSaveStatus('success');
      toast.success('Fogalomtár kategória beállítások elmentve!');
      setTimeout(() => {
        onClose();
        setSaveStatus('idle');
      }, 1200);
    } catch {
      setSaveStatus('error');
      toast.error('Hiba történt a beállítások mentésekor.');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    if (isOpen) {
      const current = getGlossaryCategorySettings();
      const updatedItems = { ...current.categoryItems };
      const deletedList = current.deletedCategories || [];

      // Ensure all available categories are present in the settings object unless explicitly deleted
      availableCategories.forEach((cat) => {
        if (!deletedList.includes(cat)) {
          if (!updatedItems[cat]) {
            updatedItems[cat] = {
              categoryName: cat,
              icon: getDefaultCategoryIcon(cat),
              enabled: true,
            };
          } else if (updatedItems[cat].icon === '🧱' && !cat.toLowerCase().includes('fal') && !cat.toLowerCase().includes('kőműves')) {
            updatedItems[cat] = {
              ...updatedItems[cat],
              icon: getDefaultCategoryIcon(cat),
            };
          }
        } else {
          delete updatedItems[cat];
        }
      });

      setSettings({
        ...current,
        categoryItems: updatedItems,
      });
    }
  }, [isOpen, availableCategories]);

  const categoryList = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const items = Object.values(settings.categoryItems);
    if (!q) return items;
    return items.filter((item) => item.categoryName.toLowerCase().includes(q));
  }, [settings.categoryItems, searchFilter]);

  if (!isOpen) return null;

  function toggleGlobalSection(val: boolean) {
    setSettings((prev) => ({ ...prev, showFeaturedCategories: val }));
  }

  function toggleGlobalIcons(val: boolean) {
    setSettings((prev) => ({ ...prev, showCategoryIcons: val }));
  }

  function updateCategoryItem(catName: string, updates: Partial<GlossaryCategorySettingItem>) {
    setSettings((prev) => {
      const existing = prev.categoryItems[catName] || {
        categoryName: catName,
        icon: getDefaultCategoryIcon(catName),
        enabled: true,
      };

      const isUpdatingIconEmoji = updates.icon !== undefined && updates.customImageUrl === undefined;
      const updatedItem: GlossaryCategorySettingItem = {
        ...existing,
        ...updates,
        ...(isUpdatingIconEmoji ? { customImageUrl: undefined } : {}),
      };

      const updatedCategoryItems = { ...prev.categoryItems };
      const nextDeleted = (prev.deletedCategories || []).filter((c) => c !== catName && c !== updates.categoryName);

      if (updates.categoryName && updates.categoryName !== catName) {
        delete updatedCategoryItems[catName];
        updatedCategoryItems[updates.categoryName] = updatedItem;
      } else {
        updatedCategoryItems[catName] = updatedItem;
      }

      return {
        ...prev,
        categoryItems: updatedCategoryItems,
        deletedCategories: nextDeleted,
      };
    });
  }

  function handleDeleteCategoryItem(catName: string) {
    setDeleteCatName(catName);
  }

  function confirmDeleteCategoryItem(catName: string) {
    setSettings((prev) => {
      const nextItems = { ...prev.categoryItems };
      delete nextItems[catName];
      const nextDeleted = Array.from(new Set([...(prev.deletedCategories || []), catName]));
      const newSettings = {
        ...prev,
        categoryItems: nextItems,
        deletedCategories: nextDeleted,
      };
      saveGlossaryCategorySettings(newSettings);
      return newSettings;
    });
    toast.info(`"${catName}" kategória beállítása törölve.`);
  }

  function handleAddCategoryItem() {
    const name = newCatName.trim();
    if (!name) {
      toast.error('Kérjük, add meg a kategória nevét!');
      return;
    }

    if (settings.categoryItems[name]) {
      toast.error('Ez a kategória már létezik a listában!');
      return;
    }

    const nextDeleted = (settings.deletedCategories || []).filter((c) => c !== name);
    setSettings((prev) => ({
      ...prev,
      deletedCategories: nextDeleted,
      categoryItems: {
        ...prev.categoryItems,
        [name]: {
          categoryName: name,
          icon: newCatIcon || getDefaultCategoryIcon(name),
          customImageUrl: newCatImageUrl.trim() || undefined,
          enabled: true,
          isCustom: true,
        },
      },
    }));

    toast.success(`"${name}" kategória sikeresen hozzáadva!`);
    setNewCatName('');
    setNewCatIcon('🏗️');
    setNewCatImageUrl('');
    setShowAddForm(false);
  }

  // Handle Local Image File Upload
  function triggerLocalFileUpload(catName: string | null) {
    setActiveUploadCatName(catName);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  }

  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      toast.error('A kép mérete maximum 2 MB lehet!');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      if (dataUrl) {
        if (activeUploadCatName) {
          updateCategoryItem(activeUploadCatName, { customImageUrl: dataUrl, icon: '🖼️' });
          toast.success(`Saját ikonkép sikeresen feltöltve a(z) "${activeUploadCatName}" kategóriához!`);
        } else {
          setNewCatImageUrl(dataUrl);
          setNewCatIcon('🖼️');
          toast.success('Saját ikonkép sikeresen beolvasva az új kategóriához!');
        }
      }
    };
    reader.readAsDataURL(file);
  }

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };
  const labelStyle: React.CSSProperties = {
    color: mutedTextColor,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
      {/* Hidden File Input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileSelected}
        className="hidden"
      />

      <div style={{ borderColor: cardBorder, color: textColor }} className="et-admin-glass et-admin-modal border w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div style={{ borderColor: cardBorder }} className="px-6 py-5 border-b flex items-center justify-between bg-white/[0.03] backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }} className="p-2.5 border rounded-xl">
              <Sparkles size={20} />
            </div>
            <div>
              <h2 style={{ color: textColor }} className="text-lg font-black">Fogalomtár Kategóriák &amp; Ikonok Kezelője</h2>
              <p style={{ color: mutedTextColor }} className="text-xs mt-0.5">
                Állíts be meglévő kategória ikonokat, tölts fel saját ikonképet (PNG, SVG, JPG) vagy adj hozzá új kategóriát.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="et-focus-ring p-2 text-gray-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm">
          {/* Global Switches */}
          <div style={{ borderColor: cardBorder }} className="grid grid-cols-1 sm:grid-cols-2 gap-4 border bg-white/[0.03] rounded-xl p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div style={{ color: textColor }} className="font-bold text-xs sm:text-sm">Kiemelt Kategóriák Szekció</div>
                <div style={{ color: mutedTextColor }} className="text-[11px]">Szekció megjelenítése a Fogalomtárban</div>
              </div>
              <button
                type="button"
                onClick={() => toggleGlobalSection(!settings.showFeaturedCategories)}
                style={{ backgroundColor: settings.showFeaturedCategories ? cardHighlight : 'rgba(255,255,255,0.16)' }}
                className="et-focus-ring relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out"
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black shadow transition duration-200 ease-in-out ${
                    settings.showFeaturedCategories ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div style={{ borderColor: cardBorder }} className="flex items-center justify-between gap-3 border-t sm:border-t-0 sm:border-l pt-3 sm:pt-0 sm:pl-4">
              <div>
                <div style={{ color: textColor }} className="font-bold text-xs sm:text-sm">Kategória Ikonok Kártyákon</div>
                <div style={{ color: mutedTextColor }} className="text-[11px]">Ikonok megjelenítése a kategóriáknál</div>
              </div>
              <button
                type="button"
                onClick={() => toggleGlobalIcons(!settings.showCategoryIcons)}
                style={{ backgroundColor: settings.showCategoryIcons ? cardHighlight : 'rgba(255,255,255,0.16)' }}
                className="et-focus-ring relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out"
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-black shadow transition duration-200 ease-in-out ${
                    settings.showCategoryIcons ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Add New Category Panel Toggle */}
          <div style={{ borderColor: cardBorder }} className="border bg-white/[0.03] rounded-xl p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus size={16} style={{ color: cardHighlight }} />
                <h3 style={{ color: textColor }} className="font-bold text-xs sm:text-sm">Új Kategória &amp; Saját Ikon Felvitele</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddForm(!showAddForm)}
                className="et-admin-btn-secondary et-focus-ring px-3 py-1 text-xs cursor-pointer"
              >
                {showAddForm ? 'Bezárás' : '+ Kategória Felvitele'}
              </button>
            </div>

            {showAddForm && (
              <div style={{ borderColor: cardBorder }} className="pt-3 border-t space-y-4 animate-fadeIn">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label style={labelStyle} className="text-xs font-bold block">Kategória Neve</label>
                    <input
                      type="text"
                      placeholder="Pl. Bádogozás, Kertépítés..."
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      style={fieldStyle}
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <label style={labelStyle} className="text-xs font-bold block">Ikon Emoji VAGY Kép</label>
                    <div className="flex items-center gap-2">
                      <div style={{ borderColor: cardBorder }} className="w-9 h-9 rounded-lg border bg-white/[0.04] flex items-center justify-center text-lg shrink-0 overflow-hidden">
                        {newCatImageUrl ? (
                          <img src={newCatImageUrl} alt="" className="w-full h-full object-contain p-1" />
                        ) : (
                          newCatIcon
                        )}
                      </div>
                      <input
                        type="text"
                        value={newCatIcon}
                        onChange={(e) => {
                          setNewCatIcon(e.target.value);
                          setNewCatImageUrl('');
                        }}
                        placeholder="Emoji"
                        style={fieldStyle}
                        className="et-admin-input et-focus-ring w-full px-2.5 py-2 text-xs text-center font-bold"
                      />
                    </div>
                  </div>
                </div>

                {/* Custom Image URL or Upload */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="sm:col-span-2 space-y-1">
                    <label style={labelStyle} className="text-xs font-bold block flex items-center gap-1">
                      <Link size={12} style={{ color: cardHighlight }} /> Saját Ikon Kép URL (Opcionális)
                    </label>
                    <input
                      type="url"
                      placeholder="https://domain.com/my-icon.png"
                      value={newCatImageUrl}
                      onChange={(e) => setNewCatImageUrl(e.target.value)}
                      style={fieldStyle}
                      className="et-admin-input et-focus-ring w-full px-3 py-1.5 text-xs font-mono"
                    />
                  </div>

                  <div>
                    <button
                      type="button"
                      onClick={() => triggerLocalFileUpload(null)}
                      className="et-admin-btn-secondary et-focus-ring w-full py-1.5 px-3 text-xs gap-1.5 cursor-pointer"
                    >
                      <Upload size={13} style={{ color: cardHighlight }} /> Saját Kép Feltöltése
                    </button>
                  </div>
                </div>

                {/* Preset Emoji Picker for New Item */}
                <div className="space-y-1">
                  <span style={{ color: mutedTextColor }} className="text-[11px] font-bold block">Választhatsz a szabvány emojik közül is:</span>
                  <div style={{ borderColor: cardBorder }} className="flex items-center gap-1.5 flex-wrap p-2 bg-black/25 rounded-lg border max-h-24 overflow-y-auto">
                    {PRESET_EMOJIS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => {
                          setNewCatIcon(emoji);
                          setNewCatImageUrl('');
                        }}
                        style={newCatIcon === emoji && !newCatImageUrl ? { borderColor: cardHighlight, backgroundColor: `${cardHighlight}25` } : undefined}
                        className={`et-focus-ring p-1 text-sm rounded border border-transparent transition-transform hover:scale-125 cursor-pointer ${
                          newCatIcon === emoji && !newCatImageUrl ? 'scale-110' : 'hover:bg-white/10'
                        }`}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddCategoryItem}
                    className="et-admin-btn-primary et-focus-ring px-4 py-2 text-xs gap-1.5 cursor-pointer"
                  >
                    <Plus size={14} /> Hozzáadás a Listához
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Search Category */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h3 style={{ color: mutedTextColor }} className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
              <Layers size={14} style={{ color: cardHighlight }} /> Kategóriák &amp; Ikonképek Testreszabása ({categoryList.length}):
            </h3>
            <div className="relative w-48 sm:w-64">
              <Search size={14} style={{ color: mutedTextColor }} className="absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Kategória keresése..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                style={fieldStyle}
                className="et-admin-input et-focus-ring w-full pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          {/* Category List */}
          <div className="space-y-4 max-h-[38vh] overflow-y-auto pr-1">
            {categoryList.map((item) => {
              const hasCustomImg = item.customImageUrl || (item.icon && (item.icon.startsWith('http') || item.icon.startsWith('data:image')));

              return (
                <div
                  key={item.categoryName}
                  style={{ borderColor: cardBorder }}
                  className={`p-4 rounded-xl border bg-white/[0.03] transition-all flex flex-col space-y-3 ${
                    item.enabled ? '' : 'opacity-60'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    {/* Left: Icon Preview & Category Name */}
                    <div className="flex items-center gap-3">
                      <div style={{ borderColor: cardBorder }} className="w-11 h-11 rounded-xl bg-white/[0.04] border flex items-center justify-center text-xl shrink-0 overflow-hidden relative group">
                        {hasCustomImg ? (
                          <img
                            src={item.customImageUrl || item.icon}
                            alt=""
                            className="w-full h-full object-contain p-1"
                          />
                        ) : (
                          item.icon || '—'
                        )}
                      </div>
                      <div>
                        <input
                          type="text"
                          value={item.categoryName}
                          onChange={(e) => updateCategoryItem(item.categoryName, { categoryName: e.target.value })}
                          style={{ color: textColor }}
                          className="et-focus-ring font-bold text-sm bg-transparent border-b border-transparent hover:border-white/25 focus:outline-none rounded-sm"
                        />
                        <div style={{ color: mutedTextColor }} className="text-xs">
                          {item.enabled ? 'Aktív a kiemelt kategóriákban' : 'Rejtve a kiemelt listából'}
                        </div>
                      </div>
                    </div>

                    {/* Right Action Controls */}
                    <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                      {/* Upload Own Icon Button */}
                      <button
                        type="button"
                        onClick={() => triggerLocalFileUpload(item.categoryName)}
                        className="et-admin-btn-secondary et-focus-ring px-2.5 py-1.5 text-xs gap-1.5 shrink-0 cursor-pointer"
                        title="Saját ikonkép feltöltése gépről (PNG, SVG, JPG)"
                      >
                        <Upload size={13} style={{ color: cardHighlight }} />
                        <span>Kép feltöltése</span>
                      </button>

                      {/* Toggle Enable/Disable Category */}
                      <button
                        type="button"
                        onClick={() => updateCategoryItem(item.categoryName, { enabled: !item.enabled })}
                        className={`et-focus-ring px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 border cursor-pointer ${
                          item.enabled
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20'
                            : 'bg-white/5 text-gray-400 border-white/15 hover:text-white'
                        }`}
                      >
                        {item.enabled ? <Eye size={13} /> : <EyeOff size={13} />}
                        <span>{item.enabled ? 'Látható' : 'Kikapcsolva'}</span>
                      </button>

                      {/* Delete Button */}
                      <button
                        type="button"
                        onClick={() => handleDeleteCategoryItem(item.categoryName)}
                        className="et-admin-btn-danger et-focus-ring !p-2 rounded-lg shrink-0 cursor-pointer"
                        title="Kategória beállítás törlése"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>

                  {/* Bottom Line: Custom Image URL Input & Emoji Shortcuts */}
                  <div style={{ borderColor: cardBorder }} className="pt-2 border-t grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                    <div className="sm:col-span-2 flex items-center gap-2">
                      <ImageIcon size={13} style={{ color: mutedTextColor }} className="shrink-0" />
                      <input
                        type="text"
                        value={item.customImageUrl || (item.icon.startsWith('http') || item.icon.startsWith('data:') ? item.icon : '')}
                        onChange={(e) => updateCategoryItem(item.categoryName, { customImageUrl: e.target.value })}
                        placeholder="Saját ikonkép URL (https://...)"
                        style={fieldStyle}
                        className="et-admin-input et-focus-ring w-full px-2.5 py-1 text-xs font-mono"
                      />
                      {item.customImageUrl && (
                        <button
                          type="button"
                          onClick={() => updateCategoryItem(item.categoryName, { customImageUrl: undefined })}
                          className="et-focus-ring text-[10px] font-bold text-gray-400 hover:text-white shrink-0 cursor-pointer"
                          title="Saját ikonkép törlése, visszatérés emojihoz"
                        >
                          Töröl
                        </button>
                      )}
                    </div>

                    <div className="flex items-center justify-end gap-1.5">
                      <span style={{ color: mutedTextColor }} className="text-[11px] font-bold shrink-0">Emoji:</span>
                      <input
                        type="text"
                        value={item.icon}
                        onChange={(e) => updateCategoryItem(item.categoryName, { icon: e.target.value, customImageUrl: undefined })}
                        placeholder="Emoji"
                        style={fieldStyle}
                        className="et-admin-input et-focus-ring w-14 px-2 py-1 text-xs text-center font-bold"
                      />
                      <div style={{ borderColor: cardBorder }} className="flex items-center gap-1 shrink-0 p-0.5 bg-black/25 rounded-lg border">
                        {PRESET_EMOJIS.slice(0, 4).map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => updateCategoryItem(item.categoryName, { icon: emoji, customImageUrl: undefined })}
                            className="et-focus-ring hover:scale-125 transition-transform p-0.5 text-xs cursor-pointer"
                            title={`Emoji beállítása: ${emoji}`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Modal Footer */}
        <div style={{ borderColor: cardBorder }} className="px-6 py-4 border-t sticky bottom-0 z-10 bg-white/[0.03] backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setSettings(getGlossaryCategorySettings());
              toast.info('Beállítások visszaállítva az utolsó mentett állapotra.');
            }}
            className="et-admin-btn-secondary et-focus-ring px-3.5 py-2 text-xs gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <RefreshCw size={13} /> Alaphelyzet
          </button>

          <div className="flex flex-wrap items-center gap-3 ml-auto">
            {saveStatus === 'saving' && (
              <span className="flex items-center gap-2 px-3.5 py-1.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold rounded-xl animate-pulse">
                <span className="w-3.5 h-3.5 border-2 border-amber-400 border-t-transparent rounded-full animate-spin shrink-0" />
                Mentés folyamatban...
              </span>
            )}

            {saveStatus === 'success' && (
              <span className="flex items-center gap-2 px-3.5 py-1.5 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold rounded-xl animate-fadeIn">
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
                A módosítások sikeresen mentve.
              </span>
            )}

            {saveStatus === 'error' && (
              <span className="flex items-center gap-2 px-3.5 py-1.5 bg-red-500/15 border border-red-500/30 text-red-400 text-xs font-bold rounded-xl animate-fadeIn">
                <AlertCircle size={16} className="text-red-400 shrink-0" />
                A mentés nem sikerült. Próbáld újra.
              </span>
            )}

            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="et-admin-btn-secondary et-focus-ring px-4 py-2 text-xs disabled:opacity-40 cursor-pointer"
            >
              Mégse
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="et-admin-btn-primary et-focus-ring px-5 py-2 text-xs gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save size={14} /> {saving ? 'Mentés...' : 'Beállítások Mentése'}
            </button>
          </div>
        </div>
      </div>
      <ConfirmDialog
        open={Boolean(deleteCatName)}
        title="Kategória ikon beállítás törlése"
        message={deleteCatName ? `Biztosan törölni szeretnéd a(z) "${deleteCatName}" kategória ikon beállítását?` : ''}
        confirmLabel="Törlés"
        destructive
        onConfirm={() => {
          if (deleteCatName) confirmDeleteCategoryItem(deleteCatName);
          setDeleteCatName(null);
        }}
        onCancel={() => setDeleteCatName(null)}
      />
    </div>
  );
}
