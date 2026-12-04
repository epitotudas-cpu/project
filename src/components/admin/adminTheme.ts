import {
  useSiteSettings,
  adjustColorBrightness,
  getContrastTextColor,
  normalizeAdminDesign,
} from '../../services/siteSettingsService';

function normalizeHex6(color: string | undefined, fallback: string): string {
  const raw = (color || '').trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(raw)) return `#${raw}`;
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    return `#${raw
      .split('')
      .map((c) => c + c)
      .join('')}`;
  }
  return fallback;
}

function isValidHex(color: string | undefined): boolean {
  const raw = (color || '').trim().replace('#', '');
  return /^[0-9a-fA-F]{3}$/.test(raw) || /^[0-9a-fA-F]{6}$/.test(raw);
}

/**
 * Resolves contrast-safe surface, border, and highlight tokens from SiteSettings.
 */
export function useAdminTheme() {
  const siteSettings = useSiteSettings();
  const adminDesign = normalizeAdminDesign(siteSettings.adminDesign);
  const cardBg = normalizeHex6(siteSettings.adminCardBgColor, '#111111');
  const cardHighlight = normalizeHex6(siteSettings.adminCardHighlightColor, '#FFC400');
  const textColor = getContrastTextColor(cardBg);
  const isLightCard = textColor === '#000000';
  const mutedTextColor = `color-mix(in srgb, ${textColor} var(--et-muted-contrast, ${adminDesign.mutedContrast}%), transparent)`;
  const defaultBorder = isLightCard
    ? 'rgba(15, 23, 42, 0.14)'
    : adjustColorBrightness(cardBg, 14);
  const cardBorder = isValidHex(siteSettings.adminBorderColor)
    ? normalizeHex6(siteSettings.adminBorderColor, defaultBorder)
    : defaultBorder;
  const headerBg = isValidHex(siteSettings.adminSurfaceBgColor)
    ? normalizeHex6(siteSettings.adminSurfaceBgColor, adjustColorBrightness(cardBg, 4))
    : adjustColorBrightness(cardBg, 4);
  const inputBg = isValidHex(siteSettings.adminInputBgColor)
    ? normalizeHex6(siteSettings.adminInputBgColor, adjustColorBrightness(cardBg, -4))
    : adjustColorBrightness(cardBg, -4);
  const inputTextColor = getContrastTextColor(inputBg);
  const innerCardBg = isLightCard
    ? 'rgba(15, 23, 42, 0.045)'
    : 'rgba(255, 255, 255, 0.045)';
  const skeletonBg = isLightCard
    ? 'rgba(15, 23, 42, 0.11)'
    : 'rgba(255, 255, 255, 0.11)';
  const badgeTextColor = isLightCard ? '#111827' : cardHighlight;
  const badgeBgColor = isLightCard ? `${cardHighlight}4D` : `${cardHighlight}1F`;

  return {
    siteSettings,
    adminDesign,
    cardBg,
    cardHighlight,
    cardBorder,
    headerBg,
    inputBg,
    innerCardBg,
    skeletonBg,
    textColor,
    inputTextColor,
    mutedTextColor,
    isLightCard,
    badgeTextColor,
    badgeBgColor,
  };
}
