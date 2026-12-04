import { useState, useMemo } from 'react';
import {
  X, Save, Plus, Trash2, Globe, Shield, RefreshCw, CheckCircle2, AlertCircle, Pencil
} from 'lucide-react';
import {
  useGlossaryLanguages,
  saveGlossaryLanguage,
  toggleLanguageActive,
  deleteGlossaryLanguage,
} from '../services/languageService';
import type { GlossaryLanguage } from '../lib/supabase';
import { useToast } from './ToastProvider';
import { useAdminTheme } from './admin/adminTheme';
import ConfirmDialog from './ConfirmDialog';

interface GlossaryLanguageSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const DEFAULT_PRESET_FLAGS = ['🇬🇧', '🇩🇪', '🇷🇴', '🇸🇰', '🇭🇷', '🇮🇹', '🇫🇷', '🇪🇸', '🇵🇱', '🇺🇦', '🇹🇷'];

export default function GlossaryLanguageSettingsModal({
  isOpen,
  onClose,
}: GlossaryLanguageSettingsModalProps) {
  const toast = useToast();
  const { languages, loading, refresh } = useGlossaryLanguages();
  
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingLang, setEditingLang] = useState<GlossaryLanguage | null>(null);

  // Form State
  const [code, setCode] = useState('');
  const [nameHu, setNameHu] = useState('');
  const [nativeName, setNativeName] = useState('');
  const [flagEmoji, setFlagEmoji] = useState('🌐');
  const [shortLabel, setShortLabel] = useState('');
  const [sortOrder, setSortOrder] = useState(10);
  const [isActive, setIsActive] = useState(true);
  const [isRtl, setIsRtl] = useState(false);

  const [saving, setSaving] = useState(false);
  const [deleteLangTarget, setDeleteLangTarget] = useState<GlossaryLanguage | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  function resetForm() {
    setCode('');
    setNameHu('');
    setNativeName('');
    setFlagEmoji('🌐');
    setShortLabel('');
    setSortOrder(languages.length * 10 + 10);
    setIsActive(true);
    setIsRtl(false);
    setEditingLang(null);
    setShowAddForm(false);
  }

  function handleOpenCreate() {
    resetForm();
    setShowAddForm(true);
  }

  function handleOpenEdit(lang: GlossaryLanguage) {
    setEditingLang(lang);
    setCode(lang.iso_code);
    setNameHu(lang.name_hu);
    setNativeName(lang.name_native);
    setFlagEmoji(lang.flag_emoji || '🌐');
    setShortLabel(lang.short_label);
    setSortOrder(lang.sort_order);
    setIsActive(lang.is_active);
    setIsRtl(lang.is_rtl || false);
    setShowAddForm(true);
  }

  async function handleToggleActive(lang: GlossaryLanguage) {
    if (lang.is_system_protected || lang.iso_code === 'hu') {
      toast.error('Az alapértelmezett magyar (HU) nyelv nem kapcsolható ki!');
      return;
    }
    try {
      await toggleLanguageActive(lang.id);
      toast.success(`${lang.name_hu} (${lang.short_label}) állapota frissítve!`);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba a nyelv állapotának módosításakor.');
    }
  }

  function handleDelete(lang: GlossaryLanguage) {
    if (lang.is_system_protected || lang.iso_code === 'hu') {
      toast.error('Az alapértelmezett magyar (HU) nyelv nem törölhető!');
      return;
    }
    setDeleteLangTarget(lang);
  }

  async function confirmDeleteLanguage(lang: GlossaryLanguage) {
    try {
      await deleteGlossaryLanguage(lang.id);
      toast.success(`${lang.name_hu} sikeresen törölve!`);
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Hiba történt a nyelv törlésekor.');
    }
  }

  async function handleSubmitForm(e: React.FormEvent) {
    e.preventDefault();
    setStatusMessage(null);

    const cleanCode = code.trim().toLowerCase();
    const cleanNameHu = nameHu.trim();
    const cleanNativeName = nativeName.trim() || cleanNameHu;
    const cleanShortLabel = (shortLabel.trim() || cleanCode).toUpperCase();

    if (!cleanCode || cleanCode.length < 2) {
      setStatusMessage({ type: 'error', text: 'Az ISO 639-1 nyelvkód legalább 2 karakteres legyen (pl. en, de, sk).' });
      return;
    }
    if (!cleanNameHu) {
      setStatusMessage({ type: 'error', text: 'A nyelv magyar neve kötelező!' });
      return;
    }

    // Uniqueness check for new language
    if (!editingLang && languages.some((l) => l.iso_code === cleanCode)) {
      setStatusMessage({ type: 'error', text: `A(z) "${cleanCode}" nyelvkód már létezik!` });
      return;
    }

    setSaving(true);
    try {
      await saveGlossaryLanguage({
        id: editingLang?.id,
        iso_code: cleanCode,
        name_hu: cleanNameHu,
        name_native: cleanNativeName,
        flag_emoji: flagEmoji.trim() || '🌐',
        short_label: cleanShortLabel,
        sort_order: Number(sortOrder) || 10,
        is_active: editingLang?.is_system_protected ? true : isActive,
        is_default: editingLang?.is_default || false,
        is_system_protected: editingLang?.is_system_protected || false,
        is_rtl: isRtl,
      });

      setStatusMessage({ type: 'success', text: 'A nyelv beállításai sikeresen elmentve!' });
      toast.success(`Nyelv mentve: ${cleanNameHu} (${cleanShortLabel})`);
      refresh();
      setTimeout(() => {
        resetForm();
      }, 1000);
    } catch (err) {
      setStatusMessage({ type: 'error', text: err instanceof Error ? err.message : 'Hiba a mentés során.' });
    } finally {
      setSaving(false);
    }
  }

  const { cardHighlight, cardBorder, inputBg, textColor, inputTextColor, mutedTextColor } = useAdminTheme();

  const fieldStyle: React.CSSProperties = {
    backgroundColor: inputBg,
    borderColor: cardBorder,
    color: inputTextColor,
  };
  const labelStyle: React.CSSProperties = {
    color: mutedTextColor,
  };

  const sortedLanguages = useMemo(() => {
    return [...languages].sort((a, b) => a.sort_order - b.sort_order);
  }, [languages]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
      <div
        style={{ borderColor: cardBorder, color: textColor }}
        className="et-admin-glass et-admin-modal border w-full max-w-3xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div style={{ borderColor: cardBorder }} className="px-6 py-5 border-b flex items-center justify-between bg-white/[0.03] backdrop-blur-md">
          <div className="flex items-center gap-3">
            <div style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }} className="p-2.5 border rounded-xl">
              <Globe size={20} />
            </div>
            <div>
              <h2 style={{ color: textColor }} className="text-lg font-black">Szótár Nyelveinek Kezelése</h2>
              <p style={{ color: mutedTextColor }} className="text-xs mt-0.5">
                Adj hozzá új célnyelveket a többnyelvű szakszótárhoz, szerkeszd vagy kapcsolod ki azokat.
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

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm">
          {/* Action Bar */}
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div style={{ color: mutedTextColor }} className="text-xs font-bold uppercase tracking-wider flex items-center gap-2">
              <span>Nyelvek száma:</span>
              <span style={{ color: textColor }} className="font-mono bg-white/10 px-2 py-0.5 rounded-full">{languages.length}</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={refresh}
                className="et-admin-btn-secondary et-focus-ring px-3 py-1.5 text-xs gap-1.5 cursor-pointer"
              >
                <RefreshCw size={13} /> Frissítés
              </button>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="et-admin-btn-primary et-focus-ring px-3.5 py-1.5 text-xs gap-1.5 cursor-pointer"
              >
                <Plus size={14} /> Új Nyelv Hozzáadása
              </button>
            </div>
          </div>

          {/* Form Modal/Accordion */}
          {showAddForm && (
            <form onSubmit={handleSubmitForm} style={{ borderColor: `${cardHighlight}60` }} className="border-2 bg-white/[0.03] rounded-xl p-5 space-y-4 animate-fadeIn">
              <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: cardBorder }}>
                <h3 style={{ color: cardHighlight }} className="font-black text-sm flex items-center gap-2">
                  <Globe size={16} /> {editingLang ? `"${editingLang.name_hu}" Nyelv Szerkesztése` : 'Új Nyelv Felvétele'}
                </h3>
                <button type="button" onClick={resetForm} className="et-focus-ring text-xs text-gray-400 hover:text-white cursor-pointer rounded px-2 py-1">
                  Mégse
                </button>
              </div>

              {statusMessage && (
                <div className={`p-3 rounded-lg flex items-center gap-2 text-xs font-bold ${
                  statusMessage.type === 'success' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'
                }`}>
                  {statusMessage.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                  <span>{statusMessage.text}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label style={labelStyle} className="text-xs font-bold block">ISO 639-1 Kód *</label>
                  <input
                    type="text"
                    required
                    disabled={editingLang?.is_system_protected}
                    placeholder="pl. en, de, sk, ro"
                    value={code}
                    onChange={(e) => {
                      setCode(e.target.value);
                      if (!shortLabel) setShortLabel(e.target.value.toUpperCase());
                    }}
                    style={fieldStyle}
                    className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-mono uppercase"
                  />
                  <p style={{ color: mutedTextColor }} className="text-[10px]">Egyedi 2 betűs kód</p>
                </div>

                <div className="space-y-1">
                  <label style={labelStyle} className="text-xs font-bold block">Név magyarul *</label>
                  <input
                    type="text"
                    required
                    placeholder="pl. Szlovák, Angol"
                    value={nameHu}
                    onChange={(e) => setNameHu(e.target.value)}
                    style={fieldStyle}
                    className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <label style={labelStyle} className="text-xs font-bold block">Natív név</label>
                  <input
                    type="text"
                    placeholder="pl. Slovenčina, English"
                    value={nativeName}
                    onChange={(e) => setNativeName(e.target.value)}
                    style={fieldStyle}
                    className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div className="space-y-1">
                  <label style={labelStyle} className="text-xs font-bold block">Rövid címke</label>
                  <input
                    type="text"
                    placeholder="pl. SK, EN, DE"
                    value={shortLabel}
                    onChange={(e) => setShortLabel(e.target.value.toUpperCase())}
                    style={fieldStyle}
                    className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-bold text-center uppercase"
                  />
                </div>

                <div className="space-y-1">
                  <label style={labelStyle} className="text-xs font-bold block">Zászló Emoji / Ikon</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={flagEmoji}
                      onChange={(e) => setFlagEmoji(e.target.value)}
                      placeholder="🇸🇰"
                      style={fieldStyle}
                      className="et-admin-input et-focus-ring w-full px-3 py-2 text-center font-bold text-base"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label style={labelStyle} className="text-xs font-bold block">Sorrend</label>
                  <input
                    type="number"
                    value={sortOrder}
                    onChange={(e) => setSortOrder(parseInt(e.target.value) || 10)}
                    style={fieldStyle}
                    className="et-admin-input et-focus-ring w-full px-3 py-2 text-xs font-bold text-center"
                  />
                </div>

                <div className="flex items-center gap-3 py-2">
                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      disabled={editingLang?.is_system_protected}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="et-focus-ring h-4 w-4 rounded cursor-pointer"
                    />
                    <span>Aktív</span>
                  </label>

                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isRtl}
                      onChange={(e) => setIsRtl(e.target.checked)}
                      className="et-focus-ring h-4 w-4 rounded cursor-pointer"
                    />
                    <span>RTL</span>
                  </label>
                </div>
              </div>

              {/* Preset Emoji Row */}
              <div className="space-y-1 pt-1">
                <span style={{ color: mutedTextColor }} className="text-[11px] font-bold">Válassz zászlót gyorsan:</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {DEFAULT_PRESET_FLAGS.map((flag) => (
                    <button
                      key={flag}
                      type="button"
                      onClick={() => setFlagEmoji(flag)}
                      style={flagEmoji === flag ? { borderColor: cardHighlight, backgroundColor: `${cardHighlight}25` } : { borderColor: cardBorder }}
                      className="et-focus-ring px-2 py-1 border bg-black/20 rounded text-sm hover:scale-125 transition-transform cursor-pointer"
                    >
                      {flag}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t" style={{ borderColor: cardBorder }}>
                <button
                  type="button"
                  onClick={resetForm}
                  className="et-admin-btn-secondary et-focus-ring px-4 py-2 text-xs cursor-pointer"
                >
                  Mégse
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="et-admin-btn-primary et-focus-ring px-5 py-2 text-xs gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save size={14} /> {saving ? 'Mentés...' : 'Nyelv Mentése'}
                </button>
              </div>
            </form>
          )}

          {/* Language List */}
          <div className="space-y-3">
            {loading ? (
              <div style={{ color: mutedTextColor }} className="p-8 text-center font-bold animate-pulse">
                Nyelvek betöltése...
              </div>
            ) : sortedLanguages.length === 0 ? (
              <div style={{ color: mutedTextColor }} className="p-8 text-center">
                Még nincs rögzített nyelv a szótárban.
              </div>
            ) : (
              sortedLanguages.map((lang) => (
                <div
                  key={lang.id || lang.iso_code}
                  style={{
                    borderColor: cardBorder,
                  }}
                  className={`p-4 border bg-white/[0.03] rounded-xl flex items-center justify-between gap-4 transition-all ${
                    !lang.is_active ? 'opacity-60' : ''
                  }`}
                >
                  {/* Left: Info */}
                  <div className="flex items-center gap-3.5 min-w-0">
                    <span className="text-2xl shrink-0 leading-none">{lang.flag_emoji || '🌐'}</span>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 style={{ color: textColor }} className="font-bold text-sm">
                          {lang.name_hu}
                        </h4>
                        <span style={{ backgroundColor: `${cardHighlight}20`, borderColor: `${cardHighlight}40`, color: cardHighlight }} className="px-2 py-0.5 rounded text-[10px] font-mono font-bold border">
                          {lang.short_label}
                        </span>
                        <span style={{ color: mutedTextColor }} className="text-[10px] font-mono">({lang.iso_code})</span>
                        {lang.is_system_protected && (
                          <span className="bg-amber-500/10 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded text-[10px] font-bold flex items-center gap-1">
                            <Shield size={10} /> Alapértelmezett Rendszernyelv
                          </span>
                        )}
                        {lang.is_rtl && (
                          <span className="bg-blue-500/10 text-blue-400 border border-blue-500/30 px-2 py-0.5 rounded text-[10px] font-bold">
                            RTL
                          </span>
                        )}
                      </div>
                      <p style={{ color: mutedTextColor }} className="text-xs mt-0.5">
                        Natív: <span style={{ color: textColor }} className="italic">{lang.name_native}</span> • Sorrend: {lang.sort_order}
                      </p>
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={lang.is_system_protected || lang.iso_code === 'hu'}
                      onClick={() => handleToggleActive(lang)}
                      className={`et-focus-ring px-3 py-1.5 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                        lang.is_active
                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20'
                          : 'bg-white/5 text-gray-400 border-white/15 hover:text-white'
                      } ${lang.is_system_protected || lang.iso_code === 'hu' ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      {lang.is_active ? 'Aktív' : 'Inaktív'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(lang)}
                      className="et-admin-btn-secondary et-focus-ring !p-2 rounded-lg cursor-pointer"
                      title="Szerkesztés"
                    >
                      <Pencil size={14} />
                    </button>

                    <button
                      type="button"
                      disabled={lang.is_system_protected || lang.iso_code === 'hu'}
                      onClick={() => handleDelete(lang)}
                      className={`et-focus-ring p-2 rounded-lg transition-colors ${
                        lang.is_system_protected || lang.iso_code === 'hu'
                          ? 'text-gray-600 cursor-not-allowed'
                          : 'et-admin-btn-danger cursor-pointer'
                      }`}
                      title={lang.is_system_protected || lang.iso_code === 'hu' ? 'A védett alapnyelv nem törölhető' : 'Nyelv törlése'}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Footer */}
        <div style={{ borderColor: cardBorder }} className="px-6 py-4 border-t sticky bottom-0 z-10 bg-white/[0.03] backdrop-blur-md flex items-center justify-between">
          <div style={{ color: mutedTextColor }} className="text-xs">
            A rendszer automatikusan szinkronizálja az aktív nyelveket a nyilvános szótárral.
          </div>
          <button
            type="button"
            onClick={onClose}
            className="et-admin-btn-primary et-focus-ring px-5 py-2 text-xs cursor-pointer"
          >
            Bezárás
          </button>
        </div>
      </div>
      <ConfirmDialog
        open={Boolean(deleteLangTarget)}
        title="Nyelv törlése"
        message={deleteLangTarget ? `Biztosan törölni szeretnéd a(z) ${deleteLangTarget.name_hu} (${deleteLangTarget.short_label}) nyelvet?` : ''}
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          if (deleteLangTarget) await confirmDeleteLanguage(deleteLangTarget);
          setDeleteLangTarget(null);
        }}
        onCancel={() => setDeleteLangTarget(null)}
      />
    </div>
  );
}
