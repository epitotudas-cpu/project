import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Presentation,
  Plus,
  Search,
  Trash2,
  AlertCircle,
  RefreshCw,
  X,
  Save,
  Briefcase,
  Package,
  Sparkles,
  Edit2,
  Play,
  Download,
  FileText,
  Share2,
} from 'lucide-react';
import {
  listOwnSafetyPresentations,
  createSafetyPresentation,
  createSafetyPresentationFromPackage,
  deleteSafetyPresentation,
  type SafetyPresentation,
  type SafetyPresentationStatus,
  type SafetyPresentationCreateInput,
} from '../services/safetyPresentationsService';
import {
  listOwnSafetyPackages,
  type SafetyStudioPackage,
} from '../services/safetyStudioPackagesService';
import {
  prepareSafetyPresentationExport,
  SafetyPresentationExportConflictError,
  SafetyPresentationExportAssetError,
} from '../services/safetyPresentationExportService';
import {
  generateSafetyPresentationPptx,
  SafetyPptxExportError,
} from '../services/safetyPptxExporter';
import {
  generateSafetyPresentationPdf,
  SafetyPdfExportError,
  SafetyPdfOverflowError,
} from '../services/safetyPdfExporter';
import { SafetyAssetBucketNotConfiguredError } from '../services/safetyPresentationAssetsService';
import { useToast } from './ToastProvider';
import ConfirmDialog from './ConfirmDialog';
import SafetyPresentationEditorModal from './SafetyPresentationEditorModal';
import SafetyPresentationPlayerModal from './SafetyPresentationPlayerModal';
import SafetyPresentationShareModal from './SafetyPresentationShareModal';

type PresentationStatusFilter = 'all' | SafetyPresentationStatus;

const PRESENTATION_STATUS_META: Record<
  SafetyPresentationStatus,
  { label: string; cls: string }
> = {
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

interface CreatePresentationFormState {
  title: string;
  description: string;
  target_role_label: string;
}

function createEmptyFormState(): CreatePresentationFormState {
  return {
    title: '',
    description: '',
    target_role_label: '',
  };
}

export default function SafetyPresentationsTab() {
  const toast = useToast();

  const [presentations, setPresentations] = useState<SafetyPresentation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<PresentationStatusFilter>('all');

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [form, setForm] = useState<CreatePresentationFormState>(() => createEmptyFormState());
  const [savingPresentation, setSavingPresentation] = useState(false);

  const [isPackageModalOpen, setIsPackageModalOpen] = useState(false);
  const [packages, setPackages] = useState<SafetyStudioPackage[]>([]);
  const [loadingPackages, setLoadingPackages] = useState(false);
  const [packagesError, setPackagesError] = useState<string | null>(null);
  const [selectedPackageId, setSelectedPackageId] = useState('');
  const [generatingFromPackage, setGeneratingFromPackage] = useState(false);

  const [busyPresentationId, setBusyPresentationId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SafetyPresentation | null>(null);
  const [editorPresentationId, setEditorPresentationId] = useState<string | null>(null);
  const [playerPresentationId, setPlayerPresentationId] = useState<string | null>(null);
  const [sharePresentation, setSharePresentation] = useState<SafetyPresentation | null>(null);
  const [exportState, setExportState] = useState<{
    presentationId: string;
    format: 'pptx' | 'pdf';
    stage: string;
  } | null>(null);

  const loadPresentations = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await listOwnSafetyPresentations();
      setPresentations(data);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni a saját prezentációkat.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPresentations();
  }, [loadPresentations]);

  const loadPackagesForGenerator = useCallback(async () => {
    setLoadingPackages(true);
    setPackagesError(null);
    try {
      const data = await listOwnSafetyPackages();
      setPackages(data);
      setSelectedPackageId((prev) => {
        if (prev && data.some((p) => p.id === prev)) return prev;
        return data[0]?.id ?? '';
      });
    } catch (err) {
      setPackagesError(
        err instanceof Error ? err.message : 'Nem sikerült betölteni az oktatási csomagokat.'
      );
    } finally {
      setLoadingPackages(false);
    }
  }, []);

  const filteredPresentations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return presentations.filter((pres) => {
      if (statusFilter !== 'all' && pres.status !== statusFilter) return false;
      if (!q) return true;
      const inTitle = pres.title.toLowerCase().includes(q);
      const inDesc = (pres.description || '').toLowerCase().includes(q);
      return inTitle || inDesc;
    });
  }, [presentations, searchTerm, statusFilter]);

  const openCreateModal = () => {
    setForm(createEmptyFormState());
    setIsCreateModalOpen(true);
  };

  const openPackageGeneratorModal = () => {
    setIsPackageModalOpen(true);
    void loadPackagesForGenerator();
  };

  const openEditorModal = (pres: SafetyPresentation) => {
    if (!pres?.id) {
      toast.error('Érvénytelen prezentáció-azonosító a szerkesztő megnyitásához.');
      return;
    }
    setPlayerPresentationId(null);
    setEditorPresentationId(pres.id);
  };

  const openPlayerModal = (pres: SafetyPresentation) => {
    if (!pres?.id) {
      toast.error('Érvénytelen prezentáció-azonosító az előadás indításához.');
      return;
    }
    setEditorPresentationId(null);
    setPlayerPresentationId(pres.id);
  };

  const handleCreatePresentation = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = form.title.trim();
    if (!cleanTitle) {
      toast.error('A prezentáció címe kötelező.');
      return;
    }

    const payload: SafetyPresentationCreateInput = {
      title: cleanTitle,
      description: form.description,
      target_role_label: form.target_role_label.trim() || null,
    };

    setSavingPresentation(true);
    try {
      const created = await createSafetyPresentation(payload);
      toast.success(`Új prezentáció létrehozva: ${created.title} (v${created.version}).`);
      setIsCreateModalOpen(false);
      await loadPresentations();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Nem sikerült létrehozni a prezentációt.'
      );
    } finally {
      setSavingPresentation(false);
    }
  };

  const handleGenerateFromPackage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPackageId || generatingFromPackage) return;

    setGeneratingFromPackage(true);
    try {
      const created = await createSafetyPresentationFromPackage(selectedPackageId);
      toast.success(
        `Prezentáció létrehozva oktatási csomagból: ${created.title} (v${created.version}).`
      );
      setIsPackageModalOpen(false);
      await loadPresentations();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Nem sikerült létrehozni a prezentációt a kiválasztott csomagból.'
      );
    } finally {
      setGeneratingFromPackage(false);
    }
  };

  const handleConfirmDeletePresentation = async (pres: SafetyPresentation) => {
    if (busyPresentationId === pres.id) return;
    setBusyPresentationId(pres.id);
    try {
      await deleteSafetyPresentation(pres.id);
      toast.success(`Prezentáció törölve: ${pres.title}`);
      await loadPresentations();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'A prezentáció törlése nem sikerült.'
      );
    } finally {
      setBusyPresentationId(null);
    }
  };

  const triggerBlobDownload = (blob: Blob, fileName: string) => {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    try {
      link.click();
    } finally {
      document.body.removeChild(link);
      setTimeout(() => {
        URL.revokeObjectURL(objectUrl);
      }, 1000);
    }
  };

  const handleExportPresentation = async (
    presentationId: string,
    format: 'pptx' | 'pdf'
  ): Promise<void> => {
    if (!presentationId || exportState !== null) return;

    setExportState({
      presentationId,
      format,
      stage: 'Előkészítés...',
    });

    try {
      const prepared = await prepareSafetyPresentationExport(presentationId);

      if (format === 'pptx') {
        setExportState({
          presentationId,
          format,
          stage: 'PPTX generálása...',
        });
        const pptxRes = await generateSafetyPresentationPptx(prepared);
        setExportState({
          presentationId,
          format,
          stage: 'Letöltés...',
        });
        triggerBlobDownload(pptxRes.blob, pptxRes.fileName);
        toast.success(`PowerPoint sikeresen exportálva: ${pptxRes.fileName}`);
      } else {
        setExportState({
          presentationId,
          format,
          stage: 'PDF generálása...',
        });
        const pdfRes = await generateSafetyPresentationPdf(prepared);
        setExportState({
          presentationId,
          format,
          stage: 'Letöltés...',
        });
        triggerBlobDownload(pdfRes.blob, pdfRes.fileName);
        toast.success(`PDF sikeresen exportálva: ${pdfRes.fileName}`);
      }
    } catch (err) {
      if (err instanceof SafetyPresentationExportConflictError) {
        toast.error(err.message);
        void loadPresentations();
      } else if (err instanceof SafetyAssetBucketNotConfiguredError) {
        toast.error(
          'A privát képfeltöltési infrastruktúra (safety-presentation-assets bucket) még nincs konfigurálva, ezért a képet tartalmazó export nem hajtható végre.'
        );
      } else if (err instanceof SafetyPresentationExportAssetError) {
        toast.error(err.message);
      } else if (err instanceof SafetyPdfOverflowError) {
        toast.error(`${err.slideNumber}. dia túlcsordulás: ${err.message}`);
      } else if (err instanceof SafetyPdfExportError) {
        toast.error(err.message);
      } else if (err instanceof SafetyPptxExportError) {
        toast.error(err.message);
      } else {
        toast.error(
          err instanceof Error ? err.message : 'Az exportálás során váratlan hiba történt.'
        );
      }
    } finally {
      setExportState(null);
    }
  };

  const selectedPackageObj = useMemo(
    () => packages.find((p) => p.id === selectedPackageId) ?? null,
    [packages, selectedPackageId]
  );

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(['all', 'draft', 'active', 'archived'] as PresentationStatusFilter[]).map((st) => (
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
              {st === 'all' ? `Összes (${presentations.length})` : PRESENTATION_STATUS_META[st].label}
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
              placeholder="Keresés cím vagy leírás alapján..."
              className="w-full pl-9 pr-3 py-2 bg-[#141414] border border-[#262626] rounded-xl text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#4165b4]"
            />
          </div>

          <button
            type="button"
            onClick={openPackageGeneratorModal}
            className="px-4 py-2 bg-[#162738] hover:bg-[#1e354d] text-[#5ce1e6] border border-[#284b63] font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          >
            <Sparkles size={14} /> Generálás csomagból
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white font-bold rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-md shrink-0"
          >
            <Plus size={15} /> Új prezentáció
          </button>
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-8 text-center text-xs text-gray-400">
          Saját prezentációk betöltése...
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
            onClick={() => void loadPresentations()}
            className="px-3.5 py-2 bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 rounded-xl font-bold text-white flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw size={13} /> Újrapróbálás
          </button>
        </div>
      )}

      {/* Empty */}
      {!loading && !loadError && filteredPresentations.length === 0 && (
        <div className="bg-[#141414] border border-[#262626] rounded-2xl p-10 text-center space-y-3">
          <Presentation size={32} className="mx-auto text-gray-500" />
          <p className="text-sm font-bold text-white">
            {presentations.length === 0
              ? 'Még nincs saját prezentációd'
              : 'Nincs találat a megadott szűrőkkel'}
          </p>
          <p className="text-xs text-gray-400 max-w-md mx-auto">
            {presentations.length === 0
              ? 'Hozz létre egy új önálló prezentációt, vagy generálj egyet a meglévő oktatási csomagjaid egyikéből.'
              : 'Módosítsd a keresőkifejezést vagy a státuszszűrőt.'}
          </p>
          {presentations.length === 0 && (
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={openCreateModal}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white font-bold rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus size={14} /> Új prezentáció
              </button>
              <button
                type="button"
                onClick={openPackageGeneratorModal}
                className="px-4 py-2 bg-[#162738] hover:bg-[#1e354d] text-[#5ce1e6] border border-[#284b63] font-bold rounded-xl text-xs cursor-pointer inline-flex items-center gap-1.5"
              >
                <Sparkles size={14} /> Generálás csomagból
              </button>
            </div>
          )}
        </div>
      )}

      {/* List */}
      {!loading && !loadError && filteredPresentations.length > 0 && (
        <div className="grid grid-cols-1 gap-3">
          {filteredPresentations.map((pres) => {
            const stMeta = PRESENTATION_STATUS_META[pres.status] || PRESENTATION_STATUS_META.draft;
            const isBusy = busyPresentationId === pres.id;

            return (
              <div
                key={pres.id}
                className="bg-[#141414] border border-[#262626] rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#3A3A3A] transition-colors"
              >
                <div className="space-y-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${stMeta.cls}`}>
                      {stMeta.label}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-bold bg-[#1F1F1F] text-[#60a5fa] border border-[#2F2F2F]">
                      v{pres.version}
                    </span>
                    {pres.source_package_version !== null && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#182238] text-[#93c5fd] border border-[#2b3f6b] inline-flex items-center gap-1">
                        <Package size={11} /> Forráscsomag: v{pres.source_package_version}
                      </span>
                    )}
                    {pres.target_role_label && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-[#221933] text-[#c4b5fd] border border-[#3b2c59] inline-flex items-center gap-1">
                        <Briefcase size={10} /> {pres.target_role_label}
                      </span>
                    )}
                  </div>

                  <h4 className="text-base font-black text-white break-words">{pres.title}</h4>
                  {pres.description && (
                    <p className="text-xs text-gray-400 line-clamp-2">{pres.description}</p>
                  )}

                  <div className="text-[11px] text-gray-500 font-mono flex flex-wrap gap-x-3 gap-y-1">
                    <span>Létrehozva: {formatDateTimeHu(pres.created_at)}</span>
                    <span>Módosítva: {formatDateTimeHu(pres.updated_at)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openPlayerModal(pres)}
                    disabled={isBusy}
                    className="px-3 py-2 bg-[#162738] hover:bg-[#1e354d] text-[#5ce1e6] border border-[#284b63] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Play size={13} /> Előadás indítása
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditorModal(pres)}
                    disabled={isBusy}
                    className="px-3 py-2 bg-[#1F1F1F] hover:bg-[#2A2A2A] text-white border border-[#333] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Edit2 size={13} /> Szerkesztés
                  </button>

                  <button
                    type="button"
                    onClick={() => setSharePresentation(pres)}
                    disabled={isBusy}
                    className="px-3 py-2 bg-[#162033] hover:bg-[#1e2d47] text-[#5ce1e6] border border-[#2b3f6b] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Share2 size={13} /> Megosztás
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleExportPresentation(pres.id, 'pptx')}
                    disabled={isBusy || exportState !== null}
                    className="px-3 py-2 bg-[#182238] hover:bg-[#22304d] text-[#93c5fd] border border-[#2b3f6b] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <Download size={13} />{' '}
                    {exportState?.presentationId === pres.id && exportState.format === 'pptx'
                      ? exportState.stage
                      : 'PowerPoint letöltése'}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleExportPresentation(pres.id, 'pdf')}
                    disabled={isBusy || exportState !== null}
                    className="px-3 py-2 bg-[#221933] hover:bg-[#2d2144] text-[#c4b5fd] border border-[#3b2c59] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                  >
                    <FileText size={13} />{' '}
                    {exportState?.presentationId === pres.id && exportState.format === 'pdf'
                      ? exportState.stage
                      : 'PDF letöltése'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(pres)}
                    disabled={isBusy || exportState !== null}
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

      {/* MODAL A: STANDALONE CREATE PRESENTATION */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleCreatePresentation}
            className="w-full max-w-xl bg-[#121212] border border-[#262626] rounded-3xl p-6 space-y-5 my-8"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#262626] pb-3">
              <div>
                <h3 className="text-lg font-black text-white">Új önálló prezentáció</h3>
                <p className="text-xs text-gray-400">
                  Üres kiindulási prezentáció létrehozása saját munkavédelmi oktatáshoz.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="p-2 rounded-xl bg-[#1F1F1F] text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                Prezentáció címe *
              </label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="pl. Állványozási munkavédelmi oktatás"
                className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                Célfeladatkör megnevezése (opcionális)
              </label>
              <input
                type="text"
                value={form.target_role_label}
                onChange={(e) => setForm({ ...form, target_role_label: e.target.value })}
                placeholder="pl. Állványozó, Zsaluzó ács..."
                className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                Leírás
              </label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="A prezentáció célja és összefoglalója..."
                className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#262626]">
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                disabled={savingPresentation}
                className="px-4 py-2 bg-[#1F1F1F] text-gray-200 border border-[#333] rounded-xl text-xs font-bold cursor-pointer"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={savingPresentation}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Save size={14} /> {savingPresentation ? 'Mentés...' : 'Létrehozás'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL B: GENERATE FROM TRAINING PACKAGE */}
      {isPackageModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleGenerateFromPackage}
            className="w-full max-w-xl bg-[#121212] border border-[#262626] rounded-3xl p-6 space-y-5 my-8"
          >
            <div className="flex items-center justify-between gap-4 border-b border-[#262626] pb-3">
              <div>
                <h3 className="text-lg font-black text-white">Prezentáció generálása csomagból</h3>
                <p className="text-xs text-gray-400">
                  Válassz egy saját oktatási csomagot; a generálás nem módosítja az eredeti csomagot.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsPackageModalOpen(false)}
                className="p-2 rounded-xl bg-[#1F1F1F] text-gray-400 hover:text-white cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {loadingPackages && (
              <div className="bg-[#181818] border border-[#262626] rounded-2xl p-5 text-center text-xs text-gray-400">
                Saját oktatási csomagok betöltése...
              </div>
            )}

            {!loadingPackages && packagesError && (
              <div className="bg-red-950/50 border border-red-500/30 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-red-200">
                <span className="flex items-center gap-2">
                  <AlertCircle size={15} className="text-red-400 shrink-0" />
                  {packagesError}
                </span>
                <button
                  type="button"
                  onClick={() => void loadPackagesForGenerator()}
                  className="px-3 py-1.5 bg-red-500/20 hover:bg-red-500/30 border border-red-400/40 rounded-xl font-bold text-white shrink-0 cursor-pointer"
                >
                  Újra
                </button>
              </div>
            )}

            {!loadingPackages && !packagesError && packages.length === 0 && (
              <div className="bg-[#181818] border border-[#262626] rounded-2xl p-6 text-center space-y-2">
                <Package size={28} className="mx-auto text-gray-500" />
                <p className="text-xs font-bold text-white">Nincs elérhető saját oktatási csomag</p>
                <p className="text-[11px] text-gray-400">
                  Előbb hozz létre egy oktatási csomagot az „Oktatási csomagok” fülön, vagy válaszd az önálló prezentáció létrehozását.
                </p>
              </div>
            )}

            {!loadingPackages && !packagesError && packages.length > 0 && (
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-400 uppercase mb-1">
                    Oktatási csomag *
                  </label>
                  <select
                    value={selectedPackageId}
                    onChange={(e) => setSelectedPackageId(e.target.value)}
                    required
                    className="w-full px-3 py-2 bg-[#1A1A1A] border border-[#2F2F2F] rounded-xl text-xs text-white focus:outline-none focus:border-[#4165b4]"
                  >
                    {packages.map((pkg) => (
                      <option key={pkg.id} value={pkg.id}>
                        {pkg.title} (v{pkg.version})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedPackageObj && (
                  <div className="bg-[#181818] border border-[#262626] rounded-2xl p-4 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white">{selectedPackageObj.title}</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-[#141414] text-[#60a5fa] border border-[#262626]">
                        v{selectedPackageObj.version}
                      </span>
                      <span className="text-[11px] text-[#5ce1e6]">
                        {selectedPackageObj.estimated_minutes} perc
                      </span>
                    </div>
                    {selectedPackageObj.description && (
                      <p className="text-[11px] text-gray-400">{selectedPackageObj.description}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-[#262626]">
              <button
                type="button"
                onClick={() => setIsPackageModalOpen(false)}
                disabled={generatingFromPackage}
                className="px-4 py-2 bg-[#1F1F1F] text-gray-200 border border-[#333] rounded-xl text-xs font-bold cursor-pointer"
              >
                Mégse
              </button>
              <button
                type="submit"
                disabled={generatingFromPackage || loadingPackages || !selectedPackageId}
                className="px-4 py-2 bg-[#4165b4] hover:bg-[#365496] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Sparkles size={14} />{' '}
                {generatingFromPackage ? 'Generálás...' : 'Prezentáció generálása'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRM DIALOG */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Prezentáció törlése"
        message={
          deleteTarget
            ? `Biztosan törlöd a(z) "${deleteTarget.title}" prezentációt? A prezentációhoz tartozó diák is törlődnek, míg a kapcsolódó oktatási csomag és munkavédelmi szabályok megmaradnak.`
            : ''
        }
        confirmLabel="Törlés"
        destructive
        onConfirm={async () => {
          const target = deleteTarget;
          setDeleteTarget(null);
          if (target) await handleConfirmDeletePresentation(target);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* PRESENTATION EDITOR MODAL */}
      <SafetyPresentationEditorModal
        open={Boolean(editorPresentationId)}
        presentationId={editorPresentationId}
        onPresentationUpdated={(updated) => {
          setPresentations((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        }}
        onExportPresentation={handleExportPresentation}
        exportingFormat={
          exportState && exportState.presentationId === editorPresentationId
            ? exportState.format
            : null
        }
        exportStage={
          exportState && exportState.presentationId === editorPresentationId
            ? exportState.stage
            : null
        }
        isExportBusy={exportState !== null}
        onClose={() => {
          setEditorPresentationId(null);
          void loadPresentations();
        }}
      />

      {/* PRESENTATION PLAYER MODAL */}
      <SafetyPresentationPlayerModal
        open={Boolean(playerPresentationId)}
        presentationId={playerPresentationId}
        onClose={() => setPlayerPresentationId(null)}
      />

      {/* PRESENTATION SHARE MODAL */}
      <SafetyPresentationShareModal
        open={Boolean(sharePresentation)}
        presentation={sharePresentation}
        onClose={() => setSharePresentation(null)}
      />
    </div>
  );
}
