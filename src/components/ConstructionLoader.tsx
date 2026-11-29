import { useEffect, useState } from 'react';
import { useSiteSettings, getDynamicImageUrl } from '../services/siteSettingsService';

const LOADING_MESSAGES = [
  'Kivitelezési alapok előkészítése...',
  'Műszaki tudástár és szabványok szinkronizálása...',
  'Kalkulátorok és szakmai anyagok betöltése...',
];

interface ConstructionLoaderProps {
  fullScreen?: boolean;
  label?: string;
}

/**
 * Animált logós betöltő komponens (teljes képernyős és szakasz-szintű nézethez).
 */
export default function ConstructionLoader({ fullScreen = false, label }: ConstructionLoaderProps) {
  const siteSettings = useSiteSettings();
  const logoUrl = getDynamicImageUrl(siteSettings.logoUrl, '/logo.png', siteSettings.iconsUpdatedAt);
  const [msgIndex, setMsgIndex] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 1800);
    return () => clearInterval(interval);
  }, []);

  return (
    <div
      className={
        fullScreen
          ? 'min-h-screen bg-gradient-to-b from-[#052558] via-[#081f44] to-[#0b1b33] flex flex-col items-center justify-center p-6 text-white select-none'
          : 'min-h-[50vh] bg-background flex flex-col items-center justify-center p-8 select-none'
      }
      role="status"
      aria-live="polite"
    >
      {/* Animated site logo with orbital blueprint ring & glow */}
      <div className="relative mb-5 flex items-center justify-center w-24 h-24">
        <div
          className={`absolute -inset-1 rounded-full blur-xl opacity-45 animate-pulse ${
            fullScreen ? 'bg-accent' : 'bg-accent/40'
          }`}
        />
        <div
          className={`absolute inset-0 rounded-full border-2 border-dashed animate-spin ${
            fullScreen
              ? 'border-white/25 border-t-amber-400 border-r-accent'
              : 'border-primary/20 border-t-amber-500 border-r-accent'
          }`}
          style={{ animationDuration: '4.5s' }}
        />
        <div
          className={`relative w-[74px] h-[74px] rounded-2xl p-2.5 flex items-center justify-center overflow-hidden shadow-lg animate-pulse ${
            fullScreen
              ? 'bg-white/95 ring-1 ring-white/50'
              : 'bg-white ring-1 ring-gray-200'
          }`}
          style={{ animationDuration: '2.2s' }}
        >
          <img
            src={logoUrl}
            alt="ÉpítőTudás logó"
            className="w-full h-full object-contain"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/logo.png';
            }}
          />
        </div>
      </div>

      {fullScreen && (
        <div className="text-center mb-3">
          <p className="text-lg font-extrabold tracking-tight text-white">
            {siteSettings.siteTitle || 'ÉpítőTudás'}
          </p>
          <p className="text-[11px] uppercase tracking-[0.2em] text-blue-200/70 font-semibold mt-0.5">
            Tudás, ami épít
          </p>
        </div>
      )}

      <p className={`text-xs font-medium tracking-wide ${fullScreen ? 'text-blue-100/80' : 'text-gray-500'}`}>
        {label || LOADING_MESSAGES[msgIndex]}
      </p>
    </div>
  );
}
