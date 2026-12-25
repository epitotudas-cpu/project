/**
 * Numeric input formatting and parsing helpers for calculator pages.
 */

/**
 * Formats a value for numeric input elements so that 0 is preserved as "0",
 * while empty string, null, or undefined is formatted as "" (truly empty).
 */
export const formatInputValue = (val: number | string | null | undefined): string => {
  if (val === '' || val === null || val === undefined || (typeof val === 'number' && Number.isNaN(val))) {
    return '';
  }
  return String(val);
};

const STRICT_NUMBER_REGEX = /^[+-]?(?:(?:\d{1,3}(?:[ \u00A0]\d{3})+|\d+)(?:[.,]\d+)?|[.,]\d+)$/;

/**
 * Safely parses input state (number | string | null | undefined) to number or null.
 * Returns null if the value is empty, null, undefined, non-finite, or malformed,
 * and returns the finite number (including 0) if valid.
 */
export const parseNumberValue = (val: number | string | null | undefined): number | null => {
  if (val === '' || val === null || val === undefined) {
    return null;
  }
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }
  const trimmed = String(val).trim();
  if (trimmed === '' || !STRICT_NUMBER_REGEX.test(trimmed)) {
    return null;
  }
  const normalized = trimmed.replace(/[ \u00A0]/g, '').replace(',', '.');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
};

/**
 * Fallback helper for legacy calculation routines where a numeric fallback is explicitly requested.
 */
export const safeNum = (val: number | string | null | undefined, fallback = 0): number => {
  const parsed = parseNumberValue(val);
  return parsed === null ? fallback : parsed;
};

