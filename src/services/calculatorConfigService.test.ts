import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_CALCULATOR_CONFIG,
  fetchCalculatorConfigFromCloud,
  normalizeCalculatorConfig,
  saveCalculatorConfig,
  validateCalculatorConfig,
  type CalculatorConfig,
} from './calculatorConfigService';

const { readAppConfigMock, writeAppConfigMock } = vi.hoisted(() => ({
  readAppConfigMock: vi.fn(),
  writeAppConfigMock: vi.fn(),
}));

vi.mock('./appConfigService', () => ({
  readAppConfig: readAppConfigMock,
  writeAppConfig: writeAppConfigMock,
}));

describe('calculatorConfigService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writeAppConfigMock.mockResolvedValue(undefined);
  });

  it('normalizes legacy 8-field configs with safe defaults for all new fields', () => {
    const legacyPartial: Partial<CalculatorConfig> = {
      concretePricePerM3: 41000,
      masonryMortarPricePerM2: 5200,
      insulationPricePerM2: 7500,
      tilingAdhesivePricePerKg: 420,
      drywallBoardPricePerM2: 2600,
      roofingTilePricePerM2: 6100,
      laborCostMultiplier: 1.35,
      vatRatePercent: 27,
    };

    const normalized = normalizeCalculatorConfig(legacyPartial);

    expect(normalized.concretePricePerM3).toBe(41000);
    expect(normalized.laborCostMultiplier).toBe(1.35);
    // All newly added fields fall back safely to defaults
    expect(normalized.concreteDefaultWastePercent).toBe(DEFAULT_CALCULATOR_CONFIG.concreteDefaultWastePercent);
    expect(normalized.masonryBrickPricePerPiece).toBe(DEFAULT_CALCULATOR_CONFIG.masonryBrickPricePerPiece);
    expect(normalized.tilingTilePricePerM2).toBe(DEFAULT_CALCULATOR_CONFIG.tilingTilePricePerM2);
    expect(normalized.rafterLumberPricePerM3).toBe(DEFAULT_CALCULATOR_CONFIG.rafterLumberPricePerM3);
    expect(normalized.cableBasePricePerM).toBe(DEFAULT_CALCULATOR_CONFIG.cableBasePricePerM);
    expect(normalized.paintPricePerLiter).toBe(DEFAULT_CALCULATOR_CONFIG.paintPricePerLiter);
    expect(normalized.pavingStonePricePerM2).toBe(DEFAULT_CALCULATOR_CONFIG.pavingStonePricePerM2);
    expect(normalized.earthworkPricePerM3).toBe(DEFAULT_CALCULATOR_CONFIG.earthworkPricePerM3);
    expect(normalized.underfloorPipePricePerM).toBe(DEFAULT_CALCULATOR_CONFIG.underfloorPipePricePerM);
  });

  it('guards against invalid, negative, or NaN values', () => {
    const normalized = normalizeCalculatorConfig({
      concretePricePerM3: -500,
      laborCostMultiplier: 0.5, // min is 1
      vatRatePercent: Number.NaN,
    });

    expect(normalized.concretePricePerM3).toBe(DEFAULT_CALCULATOR_CONFIG.concretePricePerM3);
    expect(normalized.laborCostMultiplier).toBe(DEFAULT_CALCULATOR_CONFIG.laborCostMultiplier);
    expect(normalized.vatRatePercent).toBe(DEFAULT_CALCULATOR_CONFIG.vatRatePercent);
  });

  it('fetches cloud config and merges missing fields safely', async () => {
    readAppConfigMock.mockResolvedValue({
      concretePricePerM3: 39500,
      pavingStonePricePerM2: 5200,
    });

    const cloud = await fetchCalculatorConfigFromCloud();
    expect(readAppConfigMock).toHaveBeenCalledWith(
      '__SYSTEM_CONFIG_CALCULATOR_PRICES__',
      '00000000-0000-0000-0000-000000000005'
    );
    expect(cloud?.concretePricePerM3).toBe(39500);
    expect(cloud?.pavingStonePricePerM2).toBe(5200);
    expect(cloud?.underfloorCircuitPrice).toBe(DEFAULT_CALCULATOR_CONFIG.underfloorCircuitPrice);
  });

  it('persists normalized config via writeAppConfig on saveCalculatorConfig', async () => {
    const updated: CalculatorConfig = {
      ...DEFAULT_CALCULATOR_CONFIG,
      rafterLumberPricePerM3: 199000,
      pavingDiagonalWastePercent: 12,
    };

    await saveCalculatorConfig(updated);

    expect(writeAppConfigMock).toHaveBeenCalledWith(
      '__SYSTEM_CONFIG_CALCULATOR_PRICES__',
      expect.objectContaining({
        rafterLumberPricePerM3: 199000,
        pavingDiagonalWastePercent: 12,
      }),
      {
        id: '00000000-0000-0000-0000-000000000005',
        slug: 'system-calc-prices-config',
      }
    );
  });

  it('validates negative/zero prices as errors and unusual prices as warnings without mutating input', () => {
    const candidate: Partial<CalculatorConfig> = {
      ...DEFAULT_CALCULATOR_CONFIG,
      concretePricePerM3: -100,
      insulationPricePerM2: 50, // suspiciously low -> warning
      laborCostMultiplier: 0.8,
      vatRatePercent: 60,
    };

    const issues = validateCalculatorConfig(candidate);
    expect(issues.some((i) => i.field === 'concretePricePerM3' && i.severity === 'error')).toBe(true);
    expect(issues.some((i) => i.field === 'laborCostMultiplier' && i.severity === 'error')).toBe(true);
    expect(issues.some((i) => i.field === 'vatRatePercent' && i.severity === 'error')).toBe(true);
    expect(issues.some((i) => i.field === 'insulationPricePerM2' && i.severity === 'warning')).toBe(true);
    // Input is never mutated
    expect(candidate.concretePricePerM3).toBe(-100);
  });
});
