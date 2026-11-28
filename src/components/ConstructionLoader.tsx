import { useEffect, useState } from 'react';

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
 * Építőipari témájú, animált betöltő komponens (teljes képernyős és szakasz-szintű nézethez).
 */
export default function ConstructionLoader({ fullScreen = false, label }: ConstructionLoaderProps) {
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
      {/* Animated rising construction blocks SVG */}
      <div className="relative mb-5 flex items-center justify-center">
        <div
          className={`absolute inset-0 rounded-full blur-xl opacity-30 animate-pulse ${
            fullScreen ? 'bg-accent' : 'bg-accent/50'
          }`}
        />
        <svg
          width="72"
          height="72"
          viewBox="0 0 72 72"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative drop-shadow-md"
          aria-hidden="true"
        >
          {/* Blueprint base line */}
          <line
            x1="10"
            y1="58"
            x2="62"
            y2="58"
            stroke={fullScreen ? 'rgba(255,255,255,0.28)' : 'rgba(11,27,51,0.2)'}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {/* Bottom left brick */}
          <rect
            x="14"
            y="42"
            width="20"
            height="12"
            rx="2.5"
            fill="var(--color-accent, #4165b4)"
            className="animate-pulse"
          />
          {/* Bottom right brick */}
          <rect
            x="38"
            y="42"
            width="20"
            height="12"
            rx="2.5"
            fill={fullScreen ? 'rgba(255,255,255,0.88)' : '#0b1b33'}
            className="animate-pulse"
            style={{ animationDelay: '200ms' }}
          />
          {/* Middle brick */}
          <rect
            x="24"
            y="27"
            width="24"
            height="12"
            rx="2.5"
            fill="#f59e0b"
            className="animate-bounce"
            style={{ animationDuration: '1.6s' }}
          />
          {/* Top roof/hard-hat accent */}
          <path
            d="M22 22L36 12L50 22"
            stroke={fullScreen ? '#ffffff' : '#0b1b33'}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      {fullScreen && (
        <div className="text-center mb-3">
          <p className="text-lg font-extrabold tracking-tight text-white">ÉpítőTudás</p>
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
