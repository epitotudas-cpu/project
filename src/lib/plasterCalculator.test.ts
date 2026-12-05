import { describe, expect, it } from 'vitest';
import {
  calculatePlaster,
  calculatePlasterCosts,
  type PlasterInput,
} from './plasterCalculator';

function baseInput(overrides: Partial<PlasterInput> = {}): PlasterInput {
  return {
    workType: 'lime_cement',
    wallLengthM: 12,
    wallHeightM: 3,
    openingsCount: 2,
    openingWidthM: 1.5,
    openingHeightM: 2,
    thicknessMm: 15,
    layers: 1,
    consumptionKgPerM2PerMm: 1.4,
    packSizeKg: 25,
    packUnit: 'zsák',
    wastePercent: 5,
    primerConsumptionLPerM2: 0.15,
    bondingBridgeKgPerM2: 0,
    useMesh: true,
    meshOverlapPercent: 10,
    cornerBeadFm: 14,
    guideRailFm: 12,
    ...overrides,
  };
}

describe('plasterCalculator', () => {
  it('computes wall area, openings deduction, volume, weight, pack rounding, primer, mesh, and profiles', () => {
    // gross = 12 * 3 = 36 m2; openings = 2 * 1.5 * 2 = 6 m2; net = 30 m2
    // netPlasterKg = 30 * 15 * 1 * 1.4 = 630 kg; +5% waste = 661.5 kg -> ceil(661.5 / 25) = 27 bags
    // volume = 30 * 0.015 * 1 * 1.05 = 0.4725 -> 0.473 m3
    // primer = 30 * 0.15 * 1.05 = 4.725 -> 4.73 L
    // mesh = 30 * 1.10 = 33 m2
    const res = calculatePlaster(baseInput());

    expect(res.isReady).toBe(true);
    expect(res.grossAreaM2).toBe(36);
    expect(res.openingsAreaM2).toBe(6);
    expect(res.netAreaM2).toBe(30);
    expect(res.plasterVolumeM3).toBe(0.473);
    expect(res.netPlasterKg).toBe(630);
    expect(res.wastePlasterKg).toBe(31.5);
    expect(res.grossPlasterKg).toBe(661.5);
    expect(res.packsCount).toBe(27);
    expect(res.primerLiters).toBe(4.73);
    expect(res.meshAreaM2).toBe(33);
    expect(res.cornerBeadFm).toBe(14);
    expect(res.guideRailFm).toBe(12);
  });

  it('scales plaster weight and volume by layers and supports thin-coat buckets & bonding bridge', () => {
    // net = 20 m2, 2 layers * 2mm * 1.6 kg/m2/mm = 128 kg net; 0% waste; 15 kg/bucket -> ceil(128/15) = 9 buckets
    // bondingBridge = 20 * 0.25 = 5 kg
    const res = calculatePlaster(
      baseInput({
        workType: 'thin_coat',
        wallLengthM: 10,
        wallHeightM: 2,
        openingsCount: 0,
        thicknessMm: 2,
        layers: 2,
        consumptionKgPerM2PerMm: 1.6,
        packSizeKg: 15,
        packUnit: 'vödör',
        wastePercent: 0,
        primerConsumptionLPerM2: 0,
        bondingBridgeKgPerM2: 0.25,
        useMesh: false,
        cornerBeadFm: 0,
        guideRailFm: 0,
      })
    );

    expect(res.isReady).toBe(true);
    expect(res.netPlasterKg).toBe(128);
    expect(res.packsCount).toBe(9);
    expect(res.packUnit).toBe('vödör');
    expect(res.bondingBridgeKg).toBe(5);
    expect(res.meshAreaM2).toBe(0);
  });

  it('refuses to compute quantities when product consumption (kg/m2/mm) is missing or zero', () => {
    const missing = calculatePlaster(baseInput({ consumptionKgPerM2PerMm: null }));
    expect(missing.isReady).toBe(false);
    expect(missing.validationError).toContain('fajlagos fogyasztását');

    const zero = calculatePlaster(baseInput({ consumptionKgPerM2PerMm: 0 }));
    expect(zero.isReady).toBe(false);
  });

  it('rejects negative, NaN, and over-deducted openings inputs safely', () => {
    expect(calculatePlaster(baseInput({ wallLengthM: -5 })).isReady).toBe(false);
    expect(calculatePlaster(baseInput({ thicknessMm: Number.NaN })).isReady).toBe(false);
    expect(calculatePlaster(baseInput({ openingsCount: 15 })).isReady).toBe(false);
    expect(calculatePlaster(baseInput({ packSizeKg: 0 })).isReady).toBe(false);
  });

  it('handles missing unit prices safely without producing a misleading 0 Ft total', () => {
    const res = calculatePlaster(baseInput());
    const missing = calculatePlasterCosts(res, {
      plasterPackPrice: 2400,
      primerPricePerUnit: null,
      bondingBridgePricePerKg: null,
      meshPricePerM2: 450,
      cornerBeadPricePerFm: 300,
      guideRailPricePerFm: 350,
      laborNet: 90000,
      shippingNet: 15000,
      otherNet: 5000,
      vatRatePercent: 27,
    });
    expect(missing.hasRequiredPrices).toBe(false);
    expect(missing.totalGross).toBe(0);
    expect(missing.missingPriceLabels).toContain('Alapozó egységár (Ft/liter)');

    const complete = calculatePlasterCosts(res, {
      plasterPackPrice: 2400,
      primerPricePerUnit: 1800,
      bondingBridgePricePerKg: null, // not used since bondingBridgeKg == 0
      meshPricePerM2: 450,
      cornerBeadPricePerFm: 300,
      guideRailPricePerFm: 350,
      laborNet: 90000,
      shippingNet: 15000,
      otherNet: 5000,
      vatRatePercent: 27,
    });
    expect(complete.hasRequiredPrices).toBe(true);
    expect(complete.plasterCostNet).toBe(27 * 2400);
    expect(complete.laborNet).toBe(90000);
    expect(complete.otherTotalNet).toBe(20000);
    expect(complete.totalGross).toBe(complete.subtotalNet + complete.vatAmount);
  });
});
