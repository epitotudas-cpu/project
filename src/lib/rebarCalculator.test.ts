import { describe, expect, it } from 'vitest';
import {
  calculateRebar,
  calculateRebarCosts,
  REBAR_UNIT_WEIGHT_KG_PER_M,
  type RebarInput,
} from './rebarCalculator';

function baseInput(overrides: Partial<RebarInput> = {}): RebarInput {
  return {
    workType: 'straight',
    structureType: 'beam',
    lengthM: 6,
    widthM: 4,
    heightM: 0.5,
    diameterMm: 12,
    secondaryDiameterMm: 10,
    barCount: 10,
    spacingCm: 15,
    secondarySpacingCm: 15,
    singleBarLengthM: 6,
    concreteCoverMm: 30,
    lapLengthM: 0.6,
    lapsPerBar: 0,
    hookLengthCm: 0,
    stirrupWidthCm: 30,
    stirrupHeightCm: 50,
    meshSheetLengthM: 5,
    meshSheetWidthM: 2.15,
    meshOverlapCm: 15,
    layers: 1,
    wastePercent: 5,
    stockBarLengthM: 12,
    additionalItems: [
      { id: '1', label: 'Sarokvasalás', diameterMm: 12, count: 8, lengthM: 1.5, extraHookOrLapM: 0.3 },
      { id: '2', label: 'Távtartó / pótvas', diameterMm: 8, count: 12, lengthM: 1.0, extraHookOrLapM: 0 },
    ],
    ...overrides,
  };
}

describe('rebarCalculator', () => {
  it('computes straight rebar bars with waste, EN 10080 unit weight, and stock bar rounding', () => {
    // 10 bars * 6m = 60 fm net; +5% waste = 63 fm; Ø12 = 0.888 kg/m -> 55.94 kg; ceil(63/12) = 6 stock bars
    const res = calculateRebar(baseInput({ workType: 'straight', barCount: 10, singleBarLengthM: 6, diameterMm: 12, wastePercent: 5, stockBarLengthM: 12 }));
    expect(res.isReady).toBe(true);
    expect(res.totalPieces).toBe(10);
    expect(res.netLengthFm).toBe(60);
    expect(res.wasteLengthFm).toBe(3);
    expect(res.grossLengthFm).toBe(63);
    expect(res.totalWeightKg).toBe(Math.round(63 * REBAR_UNIT_WEIGHT_KG_PER_M[12] * 100) / 100);
    expect(res.stockBarsToOrder).toBe(6);
  });

  it('computes longitudinal rebar subtracting concrete cover at both ends and adding lap splices', () => {
    // length 10m, cover 50mm -> netBarLength = 9.9m; 4 bars -> 39.6 fm net
    // 1 lap per bar * 0.6m = +2.4 fm overlap; 0% waste -> 42 fm gross
    const res = calculateRebar(
      baseInput({
        workType: 'longitudinal',
        lengthM: 10,
        concreteCoverMm: 50,
        barCount: 4,
        diameterMm: 16,
        lapLengthM: 0.6,
        lapsPerBar: 1,
        wastePercent: 0,
      })
    );
    expect(res.isReady).toBe(true);
    expect(res.netLengthFm).toBe(39.6);
    expect(res.overlapSurplusFm).toBe(2.4);
    expect(res.grossLengthFm).toBe(42);
    expect(res.totalWeightKg).toBe(Math.round(42 * 1.58 * 100) / 100);
  });

  it('computes stirrup count, inner perimeter from cover, and 2 hooks per stirrup', () => {
    // length 4.06m, cover 30mm -> span 4.00m; spacing 20cm -> floor(4/0.2)+1 = 21 stirrups
    // section 30x50cm, cover 30mm -> a = 0.24m, b = 0.44m -> perim = 2*(0.24+0.44) = 1.36m
    // 2 hooks * 10cm = 0.20m/stirrup -> net = 21*1.36 = 28.56 fm, bend = 21*0.20 = 4.20 fm
    const res = calculateRebar(
      baseInput({
        workType: 'stirrup',
        lengthM: 4.06,
        concreteCoverMm: 30,
        spacingCm: 20,
        stirrupWidthCm: 30,
        stirrupHeightCm: 50,
        hookLengthCm: 10,
        diameterMm: 8,
        wastePercent: 0,
      })
    );
    expect(res.isReady).toBe(true);
    expect(res.totalPieces).toBe(21);
    expect(res.netLengthFm).toBe(28.56);
    expect(res.bendSurplusFm).toBe(4.2);
    expect(res.grossLengthFm).toBe(32.76);
    expect(res.totalWeightKg).toBe(Math.round(32.76 * 0.395 * 100) / 100);
  });

  it('computes mesh reinforcement sheets with overlap and layers', () => {
    // area 10 x 5 = 50 m2; sheet 5 x 2.15, overlap 15cm -> eff 4.85 x 2.00 = 9.7 m2 -> ceil(50/9.7) = 6 sheets/layer
    const res = calculateRebar(
      baseInput({
        workType: 'mesh',
        lengthM: 10,
        widthM: 5,
        meshSheetLengthM: 5,
        meshSheetWidthM: 2.15,
        meshOverlapCm: 15,
        layers: 2,
        diameterMm: 6,
        spacingCm: 15,
        secondarySpacingCm: 15,
        wastePercent: 0,
      })
    );
    expect(res.isReady).toBe(true);
    expect(res.meshSheetsCount).toBe(12);
    expect(res.stockBarsToOrder).toBe(12);
    expect(res.totalWeightKg).toBeGreaterThan(0);
  });

  it('computes two-way slab and additional items with per-diameter breakdown', () => {
    const twoWay = calculateRebar(
      baseInput({
        workType: 'two_way_slab',
        lengthM: 5.06,
        widthM: 4.06,
        concreteCoverMm: 30,
        diameterMm: 12,
        secondaryDiameterMm: 10,
        spacingCm: 20,
        secondarySpacingCm: 20,
        layers: 1,
        wastePercent: 0,
      })
    );
    expect(twoWay.isReady).toBe(true);
    expect(twoWay.diameterBreakdown).toHaveLength(2);
    expect(twoWay.diameterBreakdown.map((d) => d.diameterMm)).toEqual([10, 12]);

    const additional = calculateRebar(baseInput({ workType: 'additional', wastePercent: 0 }));
    expect(additional.isReady).toBe(true);
    expect(additional.diameterBreakdown).toHaveLength(2);
    // Ø8: 12 * 1m = 12 fm; Ø12: 8 * (1.5 + 0.3) = 14.4 fm
    expect(additional.totalPieces).toBe(20);
    expect(additional.netLengthFm).toBe(24);
    expect(additional.overlapSurplusFm).toBe(2.4);
    expect(additional.grossLengthFm).toBe(26.4);
  });

  it('rejects zero, negative, NaN, unknown diameter, and excessive concrete cover safely', () => {
    expect(calculateRebar(baseInput({ barCount: 0 })).isReady).toBe(false);
    expect(calculateRebar(baseInput({ singleBarLengthM: -3 })).isReady).toBe(false);
    expect(calculateRebar(baseInput({ wastePercent: Number.NaN })).isReady).toBe(false);
    expect(calculateRebar(baseInput({ diameterMm: 99 })).isReady).toBe(false);
    expect(calculateRebar(baseInput({ workType: 'stirrup', stirrupWidthCm: 5, concreteCoverMm: 30 })).isReady).toBe(false);
  });

  it('handles missing steel price safely and computes material, labor, other, and VAT when complete', () => {
    const res = calculateRebar(baseInput({ workType: 'straight', barCount: 10, singleBarLengthM: 6, diameterMm: 12, wastePercent: 5 }));
    const missing = calculateRebarCosts(res, {
      steelPricePerKg: null,
      laborNet: 30000,
      shippingNet: 10000,
      otherNet: 5000,
      vatRatePercent: 27,
    });
    expect(missing.hasRequiredPrices).toBe(false);
    expect(missing.totalGross).toBe(0);

    const complete = calculateRebarCosts(res, {
      steelPricePerKg: 500,
      laborNet: 30000,
      shippingNet: 10000,
      otherNet: 5000,
      vatRatePercent: 27,
    });
    expect(complete.hasRequiredPrices).toBe(true);
    expect(complete.materialNet).toBe(Math.round(res.totalWeightKg * 500));
    expect(complete.laborNet).toBe(30000);
    expect(complete.otherTotalNet).toBe(15000);
    expect(complete.totalGross).toBe(complete.subtotalNet + complete.vatAmount);
  });

  it('guarantees stirrup actual spacing never exceeds max spacing on non-integer division', () => {
    // lengthM = 4.16m, cover = 30mm -> spanLen = 4.10m; spacing = 20cm -> 4.10 / 0.20 = 20.5
    // ceil(20.5) + 1 = 22 stirrups -> 21 intervals -> actual spacing = 4.10 / 21 = 19.52 cm <= 20 cm
    const res = calculateRebar(
      baseInput({
        workType: 'stirrup',
        lengthM: 4.16,
        concreteCoverMm: 30,
        spacingCm: 20,
        stirrupWidthCm: 30,
        stirrupHeightCm: 50,
        hookLengthCm: 10,
        diameterMm: 8,
        wastePercent: 0,
      })
    );
    expect(res.isReady).toBe(true);
    expect(res.totalPieces).toBe(22);
    const actualSpacingCm = (410 / (res.totalPieces - 1));
    expect(actualSpacingCm).toBeLessThanOrEqual(20);
  });

  it('rounds longitudinal stock bars for both 6m and 12m stock lengths with cover, lap, and hook', () => {
    // 6 bars, length 8.08m, cover 40mm -> netBarLen = 8.00m -> 48.0 fm
    // 1 lap/bar * 0.5m = +3.0 fm; hook 15cm/bar = +0.9 fm; 5% waste -> 51.9 * 1.05 = 54.495 -> 54.50 fm
    const bars6m = calculateRebar(
      baseInput({
        workType: 'longitudinal',
        lengthM: 8.08,
        concreteCoverMm: 40,
        barCount: 6,
        diameterMm: 14,
        lapLengthM: 0.5,
        lapsPerBar: 1,
        hookLengthCm: 15,
        wastePercent: 5,
        stockBarLengthM: 6,
      })
    );
    const bars12m = calculateRebar(
      baseInput({
        workType: 'longitudinal',
        lengthM: 8.08,
        concreteCoverMm: 40,
        barCount: 6,
        diameterMm: 14,
        lapLengthM: 0.5,
        lapsPerBar: 1,
        hookLengthCm: 15,
        wastePercent: 5,
        stockBarLengthM: 12,
      })
    );
    expect(bars6m.grossLengthFm).toBe(54.5);
    expect(bars6m.stockBarsToOrder).toBe(10); // ceil(54.5 / 6)
    expect(bars12m.stockBarsToOrder).toBe(5); // ceil(54.5 / 12)
  });

  it('handles mesh wastePercent and multi-layer two-way slab non-integer spacing accurately', () => {
    const meshWithWaste = calculateRebar(
      baseInput({
        workType: 'mesh',
        lengthM: 10,
        widthM: 5,
        meshSheetLengthM: 5,
        meshSheetWidthM: 2.15,
        meshOverlapCm: 15,
        layers: 1,
        diameterMm: 6,
        spacingCm: 15,
        secondarySpacingCm: 15,
        wastePercent: 10,
      })
    );
    // 6 sheets * 1.10 = 6.6 -> ceil = 7 sheets to procure
    expect(meshWithWaste.meshSheetsCount).toBe(6);
    expect(meshWithWaste.stockBarsToOrder).toBe(7);

    // two-way slab: netLenX = 5.00m, netLenY = 4.10m, spacingX = 20cm (barsX along netLenY: ceil(4.10/0.20)+1 = 22/layer)
    // spacingY = 15cm (barsY along netLenX: ceil(5.00/0.15)+1 = 35/layer), 2 layers -> 44 + 70 = 114 bars
    const slab = calculateRebar(
      baseInput({
        workType: 'two_way_slab',
        lengthM: 5.06,
        widthM: 4.16,
        concreteCoverMm: 30,
        diameterMm: 12,
        secondaryDiameterMm: 10,
        spacingCm: 20,
        secondarySpacingCm: 15,
        layers: 2,
        wastePercent: 0,
      })
    );
    expect(slab.totalPieces).toBe(114);
    expect(slab.diameterBreakdown.find((r) => r.diameterMm === 12)?.pieces).toBe(44);
    expect(slab.diameterBreakdown.find((r) => r.diameterMm === 10)?.pieces).toBe(70);
  });

  it('matches EN 10080 theoretical unit mass within 0.2% of rho=7850 kg/m3 for all diameters', () => {
    for (const [diamStr, tableKgPerM] of Object.entries(REBAR_UNIT_WEIGHT_KG_PER_M)) {
      const dMeters = Number(diamStr) / 1000;
      const exactKgPerM = 7850 * Math.PI * (dMeters * dMeters) / 4;
      const relDiff = Math.abs(tableKgPerM - exactKgPerM) / exactKgPerM;
      expect(relDiff).toBeLessThan(0.002);
    }
  });

  it('aligns mesh stockBarsToOrder and totalProcurementText across 0%, 5%, and 10% waste for 12 geometric sheets', () => {
    const cases = [
      { wastePercent: 0, expectedOrder: 12 },
      { wastePercent: 5, expectedOrder: 13 },
      { wastePercent: 10, expectedOrder: 14 },
    ];

    for (const { wastePercent, expectedOrder } of cases) {
      const res = calculateRebar(
        baseInput({
          workType: 'mesh',
          lengthM: 10,
          widthM: 5,
          meshSheetLengthM: 5,
          meshSheetWidthM: 2.15,
          meshOverlapCm: 15,
          layers: 2,
          diameterMm: 6,
          spacingCm: 15,
          secondarySpacingCm: 15,
          wastePercent,
        })
      );
      expect(res.isReady).toBe(true);
      expect(res.meshSheetsCount).toBe(12);
      expect(res.stockBarsToOrder).toBe(expectedOrder);
      expect(res.totalProcurementText).toContain(`${expectedOrder} db hálótábla`);
    }
  });
});
