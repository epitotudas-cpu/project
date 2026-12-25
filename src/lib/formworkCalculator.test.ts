import { describe, expect, it } from 'vitest';
import {
  calculateFormwork,
  calculateFormworkCosts,
  type FormworkInput,
} from './formworkCalculator';

function baseInput(overrides: Partial<FormworkInput> = {}): FormworkInput {
  return {
    workType: 'wall',
    lengthM: 10,
    widthM: 0.3,
    heightM: 3,
    count: 1,
    sides: 2,
    openingsAreaM2: 6,
    panelLengthM: 2.5,
    panelWidthM: 0.5,
    sheathingType: 'plywood',
    sheathingThicknessMm: 21,
    lumberSection: '8x8',
    bracingSpacingM: 0.6,
    propSpacingM: 1.2,
    tieType: 'threaded_rod',
    tiesPerM2: 2.5,
    wastePercent: 5,
    reuseCycles: 1,
    ...overrides,
  };
}

describe('formworkCalculator', () => {
  it('computes wall formwork with openings deduction, waste, panels, props, ties, and lumber volume', () => {
    const res = calculateFormwork(baseInput());

    expect(res.isReady).toBe(true);
    // 10 * 3 - 6 = 24 m2 per side; 2 sides = 48 m2
    expect(res.netAreaM2).toBe(48);
    expect(res.grossSheathingAreaM2).toBe(50.4); // 48 * 1.05
    expect(res.wasteAreaM2).toBe(2.4);
    expect(res.panelAreaM2).toBe(1.25);
    expect(res.panelsPerCycle).toBe(39); // ceil(48 / 1.25)
    expect(res.tieCount).toBe(120); // ceil(48 * 2.5)
    expect(res.propCount).toBeGreaterThan(0);
    expect(res.lumberVolumeM3).toBeGreaterThan(0);
  });

  it('supports all 7 formwork work types with accurate geometry', () => {
    const column = calculateFormwork(
      baseInput({ workType: 'column', lengthM: 0.4, widthM: 0.4, heightM: 3, count: 4, openingsAreaM2: 0 })
    );
    expect(column.isReady).toBe(true);
    expect(column.netAreaM2).toBe(19.2); // 2*(0.4+0.4)*3*4

    const beam = calculateFormwork(
      baseInput({ workType: 'beam', lengthM: 6, widthM: 0.3, heightM: 0.5, count: 1, sides: 3, openingsAreaM2: 0 })
    );
    expect(beam.isReady).toBe(true);
    expect(beam.netAreaM2).toBe(7.8); // 6*(0.3 + 2*0.5)

    const slab = calculateFormwork(
      baseInput({ workType: 'slab', lengthM: 8, widthM: 5, heightM: 3, count: 1, openingsAreaM2: 4 })
    );
    expect(slab.isReady).toBe(true);
    expect(slab.netAreaM2).toBe(36); // 8*5 - 4

    const slabEdge = calculateFormwork(
      baseInput({ workType: 'slab_edge', lengthM: 40, heightM: 0.25, count: 1, openingsAreaM2: 0 })
    );
    expect(slabEdge.isReady).toBe(true);
    expect(slabEdge.netAreaM2).toBe(10);

    const foundationBlock = calculateFormwork(
      baseInput({ workType: 'foundation_block', lengthM: 1.5, widthM: 1.5, heightM: 1.0, count: 4, sides: 4, openingsAreaM2: 0 })
    );
    expect(foundationBlock.isReady).toBe(true);
    expect(foundationBlock.netAreaM2).toBe(24);

    const strip = calculateFormwork(
      baseInput({ workType: 'strip_footing', lengthM: 30, heightM: 0.8, count: 1, sides: 2, openingsAreaM2: 0 })
    );
    expect(strip.isReady).toBe(true);
    expect(strip.netAreaM2).toBe(48);
  });

  it('rejects zero, negative, NaN, and over-deducted openings safely', () => {
    expect(calculateFormwork(baseInput({ lengthM: 0 })).isReady).toBe(false);
    expect(calculateFormwork(baseInput({ heightM: -2 })).isReady).toBe(false);
    expect(calculateFormwork(baseInput({ bracingSpacingM: Number.NaN })).isReady).toBe(false);
    expect(calculateFormwork(baseInput({ openingsAreaM2: 50 })).isReady).toBe(false);
    expect(calculateFormwork(baseInput({ workType: 'slab', widthM: 0 })).isReady).toBe(false);
  });

  it('handles missing unit prices safely without producing a misleading total, and separates material, labor, and other costs when complete', () => {
    const res = calculateFormwork(baseInput());

    const incompleteCosts = calculateFormworkCosts(res, {
      sheathingPricePerM2: 4500,
      lumberPricePerM3: null,
      propPricePerPiece: 1200,
      tiePricePerPiece: 350,
      laborNet: 50000,
      shippingNet: 15000,
      otherNet: 5000,
      vatRatePercent: 27,
    });
    expect(incompleteCosts.hasRequiredPrices).toBe(false);
    expect(incompleteCosts.totalGross).toBe(0);
    expect(incompleteCosts.missingPriceLabels).toContain('Zsaluzó faanyag egységár (Ft/m³)');

    const completeCosts = calculateFormworkCosts(res, {
      sheathingPricePerM2: 4500,
      lumberPricePerM3: 185000,
      propPricePerPiece: 1200,
      tiePricePerPiece: 350,
      laborNet: 50000,
      shippingNet: 15000,
      otherNet: 5000,
      vatRatePercent: 27,
    });
    expect(completeCosts.hasRequiredPrices).toBe(true);
    expect(completeCosts.laborNet).toBe(50000);
    expect(completeCosts.otherTotalNet).toBe(20000);
    expect(completeCosts.subtotalNet).toBe(completeCosts.materialNet + 50000 + 20000);
    expect(completeCosts.totalGross).toBe(completeCosts.subtotalNet + completeCosts.vatAmount);
  });

  it('sizes panelsToProcure per concurrent cycle while keeping panelsPerCycle as total project panel equivalent', () => {
    const singleCycle = calculateFormwork(baseInput({ reuseCycles: 1 }));
    expect(singleCycle.isReady).toBe(true);
    expect(singleCycle.panelsPerCycle).toBe(39);
    expect(singleCycle.panelsToProcure).toBe(39);

    const threeCycles = calculateFormwork(baseInput({ reuseCycles: 3 }));
    expect(threeCycles.isReady).toBe(true);
    expect(threeCycles.reuseCycles).toBe(3);
    expect(threeCycles.panelsPerCycle).toBe(39);
    expect(threeCycles.panelsToProcure).toBe(13); // ceil(39 / 3)
    expect(threeCycles.lumberVolumeM3).toBe(singleCycle.lumberVolumeM3);
    expect(threeCycles.propCount).toBe(singleCycle.propCount);

    const twoCycles = calculateFormwork(baseInput({ reuseCycles: 2 }));
    expect(twoCycles.isReady).toBe(true);
    expect(twoCycles.panelsPerCycle).toBe(39);
    expect(twoCycles.panelsToProcure).toBe(20); // ceil(39 / 2) rounds up

    expect(calculateFormwork(baseInput({ reuseCycles: 0 })).isReady).toBe(false);
    expect(calculateFormwork(baseInput({ reuseCycles: -1 })).isReady).toBe(false);
    expect(calculateFormwork(baseInput({ reuseCycles: Number.NaN })).isReady).toBe(false);
    expect(calculateFormwork(baseInput({ reuseCycles: Number.POSITIVE_INFINITY })).isReady).toBe(false);
  });
});
