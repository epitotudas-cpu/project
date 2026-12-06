import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Presentation,
  Play,
  Download,
  FileText,
  RefreshCw,
  AlertCircle,
  Clock,
  Calendar,
  Building2,
  Eye,
  Lock,
} from 'lucide-react';
import {
  listPartnerSharedPresentations,
  getPartnerSharedPresentationView,
  SafetyPartnerPresentationAuthError,
  SafetyPartnerPresentationPermissionError,
  SafetyPartnerPresentationDataError,
  type PartnerSharedPresentation,
  type PartnerSharedPresentationView,
} from '../services/safetyPartnerPresentationsService';
import {
  preparePartnerSharedPresentationExport,
  SafetyPresentationExportAssetError,
  SafetyPresentationExportSnapshotError,
} from '../services/safetyPresentationExportService';
import { SafetyAssetBucketNotConfiguredError } from '../services/safetyPresentationAssetsService';
import { SafetyPresentationPermissionError } from '../services/safetyPresentationsService';
import {
  generateSafetyPresentationPptx,
  SafetyPptxExportError,
} from '../services/safetyPptxExporter';
import {
  generateSafetyPresentationPdf,
  SafetyPdfExportError,
  SafetyPdfOverflowError,
} from '../services/safetyPdfExporter';
import SafetyPresentationPlayerModal from './SafetyPresentationPlayerModal';
import { useToast } from './ToastProvider';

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

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getPermissionBadgeMeta(share: PartnerSharedPresentation): {
  label: string;
  cls: string;
} {
  if (share.allowOnlineView && share.allowDownload) {
    return {
      label: 'Online megtekinthető és letölthető',
      cls: 'bg-[#5ce1e6]/15 text-[#5ce1e6] border-[#5ce1e6]/35',
    };
  }
  if (share.allowOnlineView) {
    return {
      label: 'Csak online megtekinthető',
      cls: 'bg-[#4165b4]/20 text-[#93c5fd] border-[#4165b4]/45',
    };
  }
  return {
    label: 'Csak letölthető',
    cls: 'bg-[#221933] text-[#c4b5fd] border-[#3b2c59]',
  };
}

export default function PartnerSharedPresentationsTab() {
  const toast = useToast();

  const [shares, setShares] = useState<PartnerSharedPresentation[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [openingShareId, setOpeningShareId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<PartnerSharedPresentationView | null>(null);

  const [exportState, setExportState] = useState<{
    shareId: string;
    format: 'pptx' | 'pdf';
    stage: string;
  } | null>(null);

  const loadShares = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const items = await listPartnerSharedPresentations();
      setShares(items);
    } catch (err) {
      const msg =
        err instanceof SafetyPartnerPresentationAuthError ||
        err instanceof SafetyPartnerPresentationDataError ||
        err instanceof Error
          ? err.message
          : 'Nem sikerült betölteni a megosztott prezentációkat.';
      setListError(msg);
      setShares([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadShares();
  }, [loadShares]);

  const distinctPartnerCount = useMemo(
    () => new Set(shares.map((s) => s.partnerId)).size,
    [shares]
  );

  const handleOpenOnline = async (share: PartnerSharedPresentation) => {
    if (!share.allowOnlineView || openingShareId !== null) return;
    setOpeningShareId(share.shareId);
    setActionError(null);
    try {
      const view = await getPartnerSharedPresentationView(share.shareId);
      setActiveView(view);
    } catch (err) {
      const msg =
        err instanceof SafetyPartnerPresentationPermissionError ||
        err instanceof SafetyPartnerPresentationAuthError ||
        err instanceof SafetyPartnerPresentationDataError ||
        err instanceof Error
          ? err.message
          : 'A megosztott prezentáció nem nyitható meg.';
      setActionError(msg);
      toast.error(msg);
      if (err instanceof SafetyPartnerPresentationPermissionError) {
        void loadShares();
      }
    } finally {
      setOpeningShareId(null);
    }
  };

  const handleExport = async (share: PartnerSharedPresentation, format: 'pptx' | 'pdf') => {
    if (!share.allowDownload) return;
    if (exportState !== null && exportState.shareId === share.shareId) return;
    if (exportState !== null) return;

    setActionError(null);
    setExportState({
      shareId: share.shareId,
      format,
      stage: 'Előkészítés...',
    });

    try {
      const prepared = await preparePartnerSharedPresentationExport(share.shareId);

      if (format === 'pptx') {
        setExportState({
          shareId: share.shareId,
          format,
          stage: 'PPTX generálása...',
        });
        const pptxRes = await generateSafetyPresentationPptx(prepared);
        setExportState({
          shareId: share.shareId,
          format,
          stage: 'Letöltés...',
        });
        triggerBlobDownload(pptxRes.blob, pptxRes.fileName);
        toast.success(`PowerPoint sikeresen letöltve: ${pptxRes.fileName}`);
      } else {
        setExportState({
          shareId: share.shareId,
          format,
          stage: 'PDF generálása...',
        });
        const pdfRes = await generateSafetyPresentationPdf(prepared);
        setExportState({
          shareId: share.shareId,
          format,
          stage: 'Letöltés...',
        });
        triggerBlobDownload(pdfRes.blob, pdfRes.fileName);
        toast.success(`PDF sikeresen letöltve: ${pdfRes.fileName}`);
      }
    } catch (err) {
      let msg = 'A prezentáció letöltése sikertelen.';
      if (err instanceof SafetyPresentationPermissionError) {
        msg = err.message;
        void loadShares();
      } else if (err instanceof SafetyAssetBucketNotConfiguredError) {
        msg =
          'A privát képfeltöltési tárhely (safety-presentation-assets) még nincs konfigurálva, ezért a képet tartalmazó export nem hajtható végre.';
      } else if (
        err instanceof SafetyPresentationExportAssetError ||
        err instanceof SafetyPresentationExportSnapshotError ||
        err instanceof SafetyPdfOverflowError ||
        err instanceof SafetyPdfExportError ||
        err instanceof SafetyPptxExportError ||
        err instanceof Error
      ) {
        msg = err.message;
      }
      setActionError(msg);
      toast.error(msg);
    } finally {
      setExportState(null);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="bg-[#0f172a] border border-[#284b63] rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-lg">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-[#5ce1e6]">
            <Presentation size={15} /> Megosztott munkavédelmi prezentációk
          </div>
          <p className="text-xs text-[#cbd5e1]">
            A szakértők által megosztott prezentációk online megtekintése és engedélyezett exportja.
            {distinctPartnerCount > 1 && ` (${distinctPartnerCount} partnercég megosztásai)`}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadShares()}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#162033] hover:bg-[#1e2d47] text-[#f8fafc] border border-[#2b3f6b] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Frissítés
        </button>
      </div>

      {actionError && (
        <div className="bg-[#221933] border border-[#3b2c59] rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-[#f8fafc]">
          <AlertCircle size={16} className="text-[#c4b5fd] shrink-0 mt-0.5" />
          <span className="flex-1">{actionError}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-[#0f172a] border border-[#2b3f6b] rounded-2xl p-10 text-center text-xs text-[#93c5fd]">
          Megosztott prezentációk betöltése...
        </div>
      ) : listError ? (
        <div className="bg-[#0f172a] border border-[#3b2c59] rounded-2xl p-6 text-center space-y-3">
          <AlertCircle size={24} className="mx-auto text-[#c4b5fd]" />
          <p className="text-xs text-[#f8fafc]">{listError}</p>
          <button
            type="button"
            onClick={() => void loadShares()}
            className="px-4 py-2 rounded-xl text-xs font-bold bg-[#4165b4] hover:bg-[#365496] text-[#f8fafc] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={13} /> Újrapróbálás
          </button>
        </div>
      ) : shares.length === 0 ? (
        <div className="bg-[#0f172a] border border-[#2b3f6b] rounded-2xl p-10 sm:p-12 text-center space-y-3 shadow-lg">
          <Presentation size={44} className="mx-auto text-[#4165b4]" />
          <h3 className="text-base sm:text-lg font-bold text-[#f8fafc]">
            Jelenleg nincs a felhasználó számára megosztott munkavédelmi prezentáció
          </h3>
          <p className="text-xs text-[#93c5fd] max-w-md mx-auto">
            Amint egy munkavédelmi szakértő megoszt veled vagy a partnercégeddel egy prezentációt, az itt fog megjelenni.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          {shares.map((share) => {
            const badge = getPermissionBadgeMeta(share);
            const isExportingThis = exportState?.shareId === share.shareId;
            const isExportBusy = exportState !== null;
            const isOpeningThis = openingShareId === share.shareId;

            return (
              <div
                key={share.shareId}
                className="bg-[#0f172a] border border-[#2b3f6b] rounded-2xl p-5 sm:p-6 space-y-4 shadow-lg flex flex-col justify-between hover:border-[#4165b4] transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-bold bg-[#162033] text-[#93c5fd] border border-[#2b3f6b]">
                      v{share.presentationVersion}
                    </span>
                  </div>

                  <h3 className="text-base sm:text-lg font-bold text-[#f8fafc] leading-snug">
                    {share.presentationTitle}
                  </h3>

                  <div className="space-y-1.5 text-xs text-[#cbd5e1]">
                    <div className="flex items-center gap-2">
                      <Calendar size={13} className="text-[#5ce1e6] shrink-0" />
                      <span>Megosztva: {formatDateTimeHu(share.createdAt)}</span>
                    </div>
                    {share.expiresAt && (
                      <div className="flex items-center gap-2">
                        <Clock size={13} className="text-[#c4b5fd] shrink-0" />
                        <span>Lejárat: {formatDateTimeHu(share.expiresAt)}</span>
                      </div>
                    )}
                    <div className="flex items-center gap-2 text-[11px] text-[#93c5fd]">
                      <Building2 size={12} className="shrink-0" />
                      <span className="font-mono truncate" title={share.partnerId}>
                        Partner azonosító: {share.partnerId}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t border-[#2b3f6b] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px] text-[#93c5fd]">
                    {share.allowOnlineView ? (
                      <span className="inline-flex items-center gap-1">
                        <Eye size={12} className="text-[#5ce1e6]" /> Online nézet
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#c4b5fd]">
                        <Lock size={12} /> Csak offline export
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {share.allowOnlineView && (
                      <button
                        type="button"
                        onClick={() => void handleOpenOnline(share)}
                        disabled={openingShareId !== null || isExportingThis}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-[#4165b4] hover:bg-[#365496] text-[#f8fafc] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Play size={13} />
                        {isOpeningThis ? 'Betöltés...' : 'Megnyitás'}
                      </button>
                    )}

                    {share.allowDownload && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleExport(share, 'pptx')}
                          disabled={isExportBusy}
                          className="px-3 py-2 rounded-xl text-xs font-bold bg-[#162738] hover:bg-[#1e354d] text-[#5ce1e6] border border-[#284b63] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Download size={13} />
                          {isExportingThis && exportState?.format === 'pptx'
                            ? exportState.stage
                            : 'PPTX'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExport(share, 'pdf')}
                          disabled={isExportBusy}
                          className="px-3 py-2 rounded-xl text-xs font-bold bg-[#221933] hover:bg-[#2d2144] text-[#c4b5fd] border border-[#3b2c59] flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <FileText size={13} />
                          {isExportingThis && exportState?.format === 'pdf'
                            ? exportState.stage
                            : 'PDF'}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SafetyPresentationPlayerModal
        open={Boolean(activeView)}
        partnerShare={activeView}
        onClose={() => setActiveView(null)}
      />
    </div>
  );
}
