import { useSiteSettings, getDynamicImageUrl } from '../services/siteSettingsService';

interface ConstructionLoaderProps {
  fullScreen?: boolean;
  label?: string;
}

/**
 * Letisztult, animációmentes logós betöltő komponens (sötétkék háttéren jól látható fehér logóval).
 */
export default function ConstructionLoader({ fullScreen = false, label }: ConstructionLoaderProps) {
  const siteSettings = useSiteSettings();
  const logoUrl = getDynamicImageUrl(siteSettings.logoUrl, '/logo.png', siteSettings.iconsUpdatedAt);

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
      <div
        className={
          fullScreen
            ? 'mb-4 flex items-center justify-center'
            : 'mb-4 flex items-center justify-center w-20 h-20 rounded-2xl bg-[#0b1b33] p-3 shadow-md'
        }
      >
        <img
          src={logoUrl}
          alt="ÉpítőTudás logó"
          className={fullScreen ? 'w-24 h-24 object-contain' : 'w-full h-full object-contain'}
          onError={(e) => {
            (e.currentTarget as HTMLImageElement).src = '/logo.png';
          }}
        />
      </div>

      {fullScreen && (
        <div className="text-center mb-2">
          <p className="text-lg font-extrabold tracking-tight text-white">
            {siteSettings.siteTitle || 'ÉpítőTudás'}
          </p>
        </div>
      )}

      <p className={`text-xs font-medium tracking-wide ${fullScreen ? 'text-blue-100/80' : 'text-gray-500'}`}>
        {label || 'Betöltés...'}
      </p>
    </div>
  );
}
