import { useState, useEffect } from 'react';
import { readAppConfig, writeAppConfig } from './appConfigService';

export interface CalculatorConfig {
  // Meglévő 8 konfigurációs mező (100% kompatibilis kulcsok)
  concretePricePerM3: number;
  masonryMortarPricePerM2: number;
  insulationPricePerM2: number;
  tilingAdhesivePricePerKg: number;
  drywallBoardPricePerM2: number;
  roofingTilePricePerM2: number;
  laborCostMultiplier: number;
  vatRatePercent: number;

  // Bővített mezők a 12 nyilvános kalkulátor számítási logikájához
  concreteDefaultWastePercent: number;
  masonryBrickPricePerPiece: number;
  masonryDefaultWastePercent: number;
  tilingTilePricePerM2: number;
  tilingDefaultWastePercent: number;
  rafterLumberPricePerM3: number;
  cableBasePricePerM: number;
  cableGaugePricePerMm2: number;
  paintPricePerLiter: number;
  puttyBagPrice: number;
  pavingStonePricePerM2: number;
  pavingBorderPricePerPiece: number;
  pavingBeddingPricePerM3: number;
  pavingStandardWastePercent: number;
  pavingDiagonalWastePercent: number;
  earthworkPricePerM3: number;
  gravelPricePerTonne: number;
  underfloorPipePricePerM: number;
  underfloorScreedPricePerM3: number;
  underfloorCircuitPrice: number;
}

export const DEFAULT_CALCULATOR_CONFIG: CalculatorConfig = {
  concretePricePerM3: 32000,
  masonryMortarPricePerM2: 4500,
  insulationPricePerM2: 6800,
  tilingAdhesivePricePerKg: 350,
  drywallBoardPricePerM2: 2200,
  roofingTilePricePerM2: 5400,
  laborCostMultiplier: 1.25,
  vatRatePercent: 27,

  concreteDefaultWastePercent: 5,
  masonryBrickPricePerPiece: 950,
  masonryDefaultWastePercent: 5,
  tilingTilePricePerM2: 3800,
  tilingDefaultWastePercent: 10,
  rafterLumberPricePerM3: 185000,
  cableBasePricePerM: 450,
  cableGaugePricePerMm2: 300,
  paintPricePerLiter: 2200,
  puttyBagPrice: 4500,
  pavingStonePricePerM2: 4500,
  pavingBorderPricePerPiece: 1800,
  pavingBeddingPricePerM3: 8500,
  pavingStandardWastePercent: 5,
  pavingDiagonalWastePercent: 10,
  earthworkPricePerM3: 3500,
  gravelPricePerTonne: 7500,
  underfloorPipePricePerM: 480,
  underfloorScreedPricePerM3: 35000,
  underfloorCircuitPrice: 25000,
};

function sanitizeNumber(value: unknown, fallback: number, min = 0): number {
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num) || num < min) return fallback;
  return num;
}

export function normalizeCalculatorConfig(raw?: Partial<CalculatorConfig> | null): CalculatorConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    concretePricePerM3: sanitizeNumber(src.concretePricePerM3, DEFAULT_CALCULATOR_CONFIG.concretePricePerM3),
    masonryMortarPricePerM2: sanitizeNumber(src.masonryMortarPricePerM2, DEFAULT_CALCULATOR_CONFIG.masonryMortarPricePerM2),
    insulationPricePerM2: sanitizeNumber(src.insulationPricePerM2, DEFAULT_CALCULATOR_CONFIG.insulationPricePerM2),
    tilingAdhesivePricePerKg: sanitizeNumber(src.tilingAdhesivePricePerKg, DEFAULT_CALCULATOR_CONFIG.tilingAdhesivePricePerKg),
    drywallBoardPricePerM2: sanitizeNumber(src.drywallBoardPricePerM2, DEFAULT_CALCULATOR_CONFIG.drywallBoardPricePerM2),
    roofingTilePricePerM2: sanitizeNumber(src.roofingTilePricePerM2, DEFAULT_CALCULATOR_CONFIG.roofingTilePricePerM2),
    laborCostMultiplier: sanitizeNumber(src.laborCostMultiplier, DEFAULT_CALCULATOR_CONFIG.laborCostMultiplier, 1),
    vatRatePercent: sanitizeNumber(src.vatRatePercent, DEFAULT_CALCULATOR_CONFIG.vatRatePercent),

    concreteDefaultWastePercent: sanitizeNumber(src.concreteDefaultWastePercent, DEFAULT_CALCULATOR_CONFIG.concreteDefaultWastePercent),
    masonryBrickPricePerPiece: sanitizeNumber(src.masonryBrickPricePerPiece, DEFAULT_CALCULATOR_CONFIG.masonryBrickPricePerPiece),
    masonryDefaultWastePercent: sanitizeNumber(src.masonryDefaultWastePercent, DEFAULT_CALCULATOR_CONFIG.masonryDefaultWastePercent),
    tilingTilePricePerM2: sanitizeNumber(src.tilingTilePricePerM2, DEFAULT_CALCULATOR_CONFIG.tilingTilePricePerM2),
    tilingDefaultWastePercent: sanitizeNumber(src.tilingDefaultWastePercent, DEFAULT_CALCULATOR_CONFIG.tilingDefaultWastePercent),
    rafterLumberPricePerM3: sanitizeNumber(src.rafterLumberPricePerM3, DEFAULT_CALCULATOR_CONFIG.rafterLumberPricePerM3),
    cableBasePricePerM: sanitizeNumber(src.cableBasePricePerM, DEFAULT_CALCULATOR_CONFIG.cableBasePricePerM),
    cableGaugePricePerMm2: sanitizeNumber(src.cableGaugePricePerMm2, DEFAULT_CALCULATOR_CONFIG.cableGaugePricePerMm2),
    paintPricePerLiter: sanitizeNumber(src.paintPricePerLiter, DEFAULT_CALCULATOR_CONFIG.paintPricePerLiter),
    puttyBagPrice: sanitizeNumber(src.puttyBagPrice, DEFAULT_CALCULATOR_CONFIG.puttyBagPrice),
    pavingStonePricePerM2: sanitizeNumber(src.pavingStonePricePerM2, DEFAULT_CALCULATOR_CONFIG.pavingStonePricePerM2),
    pavingBorderPricePerPiece: sanitizeNumber(src.pavingBorderPricePerPiece, DEFAULT_CALCULATOR_CONFIG.pavingBorderPricePerPiece),
    pavingBeddingPricePerM3: sanitizeNumber(src.pavingBeddingPricePerM3, DEFAULT_CALCULATOR_CONFIG.pavingBeddingPricePerM3),
    pavingStandardWastePercent: sanitizeNumber(src.pavingStandardWastePercent, DEFAULT_CALCULATOR_CONFIG.pavingStandardWastePercent),
    pavingDiagonalWastePercent: sanitizeNumber(src.pavingDiagonalWastePercent, DEFAULT_CALCULATOR_CONFIG.pavingDiagonalWastePercent),
    earthworkPricePerM3: sanitizeNumber(src.earthworkPricePerM3, DEFAULT_CALCULATOR_CONFIG.earthworkPricePerM3),
    gravelPricePerTonne: sanitizeNumber(src.gravelPricePerTonne, DEFAULT_CALCULATOR_CONFIG.gravelPricePerTonne),
    underfloorPipePricePerM: sanitizeNumber(src.underfloorPipePricePerM, DEFAULT_CALCULATOR_CONFIG.underfloorPipePricePerM),
    underfloorScreedPricePerM3: sanitizeNumber(src.underfloorScreedPricePerM3, DEFAULT_CALCULATOR_CONFIG.underfloorScreedPricePerM3),
    underfloorCircuitPrice: sanitizeNumber(src.underfloorCircuitPrice, DEFAULT_CALCULATOR_CONFIG.underfloorCircuitPrice),
  };
}

const STORAGE_KEY = 'epitotudas_calc_config_v1';
const SUPABASE_CALC_ID = '00000000-0000-0000-0000-000000000005';

declare global {
  interface Window {
    __GLOBAL_CALC_CONFIG__?: CalculatorConfig;
  }
}

export function getCalculatorConfig(): CalculatorConfig {
  try {
    if (typeof window !== 'undefined' && window.__GLOBAL_CALC_CONFIG__) {
      return window.__GLOBAL_CALC_CONFIG__;
    }
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const config = normalizeCalculatorConfig(parsed);
      if (typeof window !== 'undefined') window.__GLOBAL_CALC_CONFIG__ = config;
      return config;
    }
  } catch (err) {
    console.error('Hiba a kalkulátor árak olvasásakor:', err);
  }

  if (typeof window !== 'undefined') window.__GLOBAL_CALC_CONFIG__ = DEFAULT_CALCULATOR_CONFIG;
  return DEFAULT_CALCULATOR_CONFIG;
}

export async function saveCalculatorConfig(config: CalculatorConfig): Promise<void> {
  const normalized = normalizeCalculatorConfig(config);
  try {
    if (typeof window !== 'undefined') {
      window.__GLOBAL_CALC_CONFIG__ = normalized;
    }
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Ignore storage quota / SSR errors
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('calc-config-changed'));
    }

    // Cloud sync to Supabase app_configs (with legacy categories fallback)
    await writeAppConfig('__SYSTEM_CONFIG_CALCULATOR_PRICES__', normalized, {
      id: SUPABASE_CALC_ID,
      slug: 'system-calc-prices-config',
    });
  } catch (err) {
    console.error('Hiba a kalkulátor árak mentésekor:', err);
    throw err;
  }
}

export async function fetchCalculatorConfigFromCloud(): Promise<CalculatorConfig | null> {
  try {
    const parsed = await readAppConfig<Partial<CalculatorConfig>>(
      '__SYSTEM_CONFIG_CALCULATOR_PRICES__',
      SUPABASE_CALC_ID
    );
    if (parsed && typeof parsed === 'object') {
      const config = normalizeCalculatorConfig(parsed);
      if (typeof window !== 'undefined') {
        window.__GLOBAL_CALC_CONFIG__ = config;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
        window.dispatchEvent(new Event('calc-config-changed'));
      }
      return config;
    }
  } catch (err) {
    console.warn('Cloud calc config fetch info:', err);
  }
  return null;
}

export function useCalculatorConfig(): CalculatorConfig {
  const [config, setConfig] = useState<CalculatorConfig>(() => getCalculatorConfig());

  useEffect(() => {
    function handleChange() {
      setConfig(getCalculatorConfig());
    }
    handleChange();

    void fetchCalculatorConfigFromCloud().then((cloudConfig) => {
      if (cloudConfig) setConfig(cloudConfig);
    });

    window.addEventListener('calc-config-changed', handleChange);
    return () => window.removeEventListener('calc-config-changed', handleChange);
  }, []);

  return config;
}
