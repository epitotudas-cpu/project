import { useMemo } from 'react';
import { QrCode, X, Clock, ShieldCheck } from 'lucide-react';
import { generateQrCodeDataUrl } from '../lib/qrCodeSvg';
import type { IssuedAttendeeCheckinToken } from '../services/safetyTrainingCheckinService';

interface TrainingAttendeeQrModalProps {
  open: boolean;
  attendeeName: string;
  eventTitle: string;
  issued: IssuedAttendeeCheckinToken | null;
  onClose: () => void;
}

export default function TrainingAttendeeQrModal({
  open,
  attendeeName,
  eventTitle,
  issued,
  onClose,
}: TrainingAttendeeQrModalProps) {
  const qrDataUrl = useMemo(() => {
    if (!issued?.checkin_url) return '';
    return generateQrCodeDataUrl(issued.checkin_url, 4);
  }, [issued?.checkin_url]);

  if (!open || !issued) return null;

  const expiresLabel = issued.expires_at
    ? new Date(issued.expires_at).toLocaleString('hu-HU', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '-';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="QR jelenléti igazoló kód"
    >
      <div className="w-full max-w-md bg-[#12161f] border border-[#222938] rounded-2xl shadow-2xl overflow-hidden text-white">
        <div className="px-5 py-4 border-b border-[#222938] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#5ce1e6]/15 border border-[#5ce1e6]/30 flex items-center justify-center text-[#5ce1e6] shrink-0">
              <QrCode size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">QR jelenléti igazolás</h3>
              <p className="text-[11px] text-slate-400 truncate">{eventTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-[#1b2232] transition-colors cursor-pointer"
            aria-label="Bezárás"
          >
            <X size={16} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-center">
          <div>
            <div className="text-xs text-slate-400">Résztvevő</div>
            <div className="text-base font-bold text-white mt-0.5">{attendeeName}</div>
          </div>

          {qrDataUrl && (
            <div className="mx-auto w-56 h-56 bg-white p-3 rounded-xl shadow-inner flex items-center justify-center">
              <img
                src={qrDataUrl}
                alt={`QR jelenléti kód – ${attendeeName}`}
                className="w-full h-full object-contain"
              />
            </div>
          )}

          <div className="bg-[#0b0e14] border border-[#222938] rounded-xl p-3 text-left space-y-1.5 text-xs text-slate-300">
            <div className="flex items-center gap-1.5 text-[#5ce1e6] font-semibold">
              <ShieldCheck size={14} /> Egyszer használatos, személyre szóló kód
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              A résztvevő a telefonja kamerájával beolvashatja a kódot, majd a megnyíló oldalon
              megerősítheti jelenlétét. Új kód kiadása azonnal érvényteleníti a korábbit.
            </p>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 pt-1">
              <Clock size={12} /> Lejárat: <span className="text-slate-200 font-medium">{expiresLabel}</span>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-[#222938] bg-[#0e121a] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#4165b4] hover:bg-[#355499] text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Bezárás
          </button>
        </div>
      </div>
    </div>
  );
}
