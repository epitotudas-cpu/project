import { describe, expect, it } from 'vitest';
import { DEFAULT_CALCULATOR_CONFIG } from '../services/calculatorConfigService';
import { buildCalculatorReport, calculateConcreteSiteMixCosts, calculatePaving, calculateUnderfloor, type BuildCalculatorReportInput } from './calculatorBreakdown';

function createBaseInput(
  activeTab: BuildCalculatorReportInput['activeTab'],
  overrides: Partial<BuildCalculatorReportInput> = {}
): BuildCalculatorReportInput {
  return {
    activeTab,
    calcConfig: { ...DEFAULT_CALCULATOR_CONFIG },
    costEstimate: {
      materialNet: 336000,
      machineryNet: 0,
      laborNet: 84000,
      subtotalNet: 420000,
      vatAmount: 113400,
      totalGross: 533400,
    },
    concrete: {
      shape: 'Lemezalap / Födém',
      length: '5',
      width: '4',
      height: '0.5',
      count: '',
      grade: 'C20',
      wastePercent: 5,
      netVol: 10,
      grossVol: 10.5,
      formArea: 9,
      cementBags25kg: 135,
      totalCementKg: 3360,
      soderTons: 19.43,
      soderM3: 12.08,
      waterLiters: 1848,
      rebarKg: 683,
    },
    masonry: {
      brickName: 'Porotherm 30 N+F',
      length: '10',
      height: '3',
      deduction: '4',
      wastePercent: 5,
      netArea: 26,
      grossPcs: 437,
      pallets: 6,
      mortarBags: 39,
      zsalukoConcreteM3: 0,
      isZsaluko: false,
      mortarName: 'Falazóhabarcs (25kg)',
    },
    insulation: {
      baseName: 'Porotherm 30 N+F (30 cm)',
      matName: 'Grafitos EPS 80 polisztirol',
      thicknessCm: '15',
      grossArea: '120',
      deduction: '10',
      netArea: 110,
      uValue: 0.163,
      passesKNE: true,
      boardPcs: 220,
      adhesiveBags: 40,
      dowelPcs: 660,
      meshM2: 121,
      primerLiters: 22,
    },
    tiling: {
      type: 'tile',
      area: '20',
      tileSize: '60x60',
      thicknessMm: '',
      wastePercent: 10,
      tilesM2: 22,
      adhesiveBags: 4,
      groutKg: 8,
      screedBags: 0,
      primerLiters: 3,
      waterproofingKg: 30,
    },
    drywall: {
      typeLabel: '1 rétegű válaszfal',
      boardNames: 'Normál RB Gipszkarton (12.5mm)',
      area: '30',
      boardCount: 14,
      mainProfileFm: 84,
      perimeterProfileFm: 27,
      jointFillerKg: 15,
      screwsPcs: 540,
      tapeM: 45,
      insulationM2: 32,
    },
    roofing: {
      footprint: '100',
      angle: '35',
      tileTypeLabel: 'Kerámia tetőcserép',
      actualRoofArea: 134.3,
      totalTiles: 1495,
      battenFm: 430,
      counterBattenFm: 336,
      membraneM2: 155,
      ridgeTiles: 42,
    },
    rafter: {
      span: '4',
      angle: '35',
      overhang: '0.6',
      spacing: '85',
      roofLength: '10',
      sectionLabel: '7,5×15 cm',
      rafterLength: 5.62,
      stdStockLength: 6,
      totalRaftersBothSides: 26,
      totalLumberMeters: 156,
      totalLumberVolumeM3: 1.75,
    },
    cable: {
      phase: '1phase',
      powerKw: '3.5',
      lengthM: '25',
      material: 'cu',
      cosPhi: '0.95',
      currentA: 16,
      recommendedGauge: 2.5,
      deltaV: 1.43,
      deltaPercent: 0.62,
    },
    paint: {
      roomLength: '5',
      roomWidth: '4',
      roomHeight: '2.7',
      openingArea: '4.5',
      coats: 2,
      coverage: '8',
      glettThickness: '1.5',
      totalArea: 64.1,
      paintLiters: 17.6,
      cans14L: 1,
      cans5L: 0,
      cans25L: 2,
      glettKg: 97,
      glettBags: 4,
    },
    paving: {
      area: '45',
      perimeter: '28',
      thickness: '6cm',
      pattern: 'diagonal',
      beddingThickness: '4',
      wastePercent: 10,
      grossArea: 49.5,
      pallets: 5,
      borderStones: 30,
      borderConcreteM3: 1.54,
      beddingM3: 2.3,
      jointSandKg: 158,
    },
    earthwork: {
      type: 'pit',
      length: '10',
      width: '8',
      depth: '1.2',
      soilType: 'clay',
      gravelBedThickness: '20',
      bankM3: 96,
      looseM3: 124.8,
      truckLoads: 13,
      gravelM3: 20,
      gravelTonnes: 36,
    },
    underfloor: {
      area: '35',
      insulationLabel: 'Modern',
      spacing: '15cm',
      maxCircuit: '90',
      heatLossKw: 1.9,
      totalPipeM: 253,
      circuits: 3,
      avgCircuitM: 84,
      screedM3: 2.3,
    },
    ...overrides,
  };
}

describe('calculatorBreakdown', () => {
  it('builds detailed material, waste, procurement, and explanation for concrete', () => {
    const report = buildCalculatorReport(createBaseInput('concrete'));

    expect(report.title).toContain('Beton');
    expect(report.wasteSummary).toEqual({
      netQuantity: 10,
      wastePercent: 5,
      grossQuantity: 10.5,
      unit: 'm³',
    });
    expect(report.materialItems[0].subtotal).toBe(336000);
    expect(report.procurementItems[0].orderCountText).toBe('10.5 m³');
    expect(report.explanation.formula).toContain('V_bruttó');
  });

  it('separates machineryNet and materialNet for earthwork', () => {
    const report = buildCalculatorReport(
      createBaseInput('earthwork', {
        costEstimate: {
          materialNet: 270000,
          machineryNet: 336000,
          laborNet: 151500,
          subtotalNet: 757500,
          vatAmount: 204525,
          totalGross: 962025,
        },
      })
    );

    expect(report.costBreakdown.machineryNet).toBe(336000);
    expect(report.costBreakdown.materialNet).toBe(270000);
    expect(report.procurementItems[0].orderCountText).toBe('13 fuvar');
  });

  it('includes professional disclaimer on cable and underfloor calculators', () => {
    const cableReport = buildCalculatorReport(createBaseInput('cable'));
    const underfloorReport = buildCalculatorReport(createBaseInput('underfloor'));

    expect(cableReport.explanation.note).toContain('villanyszerelő');
    expect(underfloorReport.explanation.note).toContain('épületgépész');
  });

  it('generates valid non-empty breakdown and procurement items for all 12 calculators', () => {
    const tabs: BuildCalculatorReportInput['activeTab'][] = [
      'concrete', 'masonry', 'insulation', 'tiling', 'drywall', 'roofing',
      'rafter', 'cable', 'paint', 'paving', 'earthwork', 'underfloor',
    ];

    for (const tab of tabs) {
      const report = buildCalculatorReport(createBaseInput(tab));
      expect(report.materialItems.length).toBeGreaterThan(0);
      expect(report.procurementItems.length).toBeGreaterThan(0);
      expect(report.explanation.steps.length).toBeGreaterThan(0);
    }
  });

  it('omits unitPrice and subtotal when hasPricing is false without affecting quantities', () => {
    const report = buildCalculatorReport({
      ...createBaseInput('concrete'),
      hasPricing: false,
    });

    expect(report.costBreakdown.hasPricing).toBe(false);
    expect(report.materialItems.length).toBeGreaterThan(0);
    expect(report.materialItems.every((r) => r.unitPrice === undefined && r.subtotal === undefined)).toBe(true);
    expect(report.procurementItems.every((r) => r.unitPrice === undefined && r.subtotal === undefined)).toBe(true);
  });

  describe('cable pricing modes', () => {
    const cableConfig = {
      ...DEFAULT_CALCULATOR_CONFIG,
      cableBasePricePerM: 450,
      cableGaugePricePerMm2: 300,
    };

    it('uses one_time_gauge by default (and when pricingMode is omitted): 25m, 450 Ft/m, 2.5 mm2, 300 Ft/mm2 -> 12 000 Ft', () => {
      const reportOmitted = buildCalculatorReport(
        createBaseInput('cable', {
          calcConfig: cableConfig,
          costEstimate: { materialNet: 12000, laborNet: 0, subtotalNet: 12000, vatAmount: 3240, totalGross: 15240 },
        })
      );
      expect(reportOmitted.costBreakdown.hasPricing).toBe(true);
      expect(reportOmitted.materialItems[0].subtotal).toBe(12000);
      expect(reportOmitted.procurementItems[0].subtotal).toBe(12000);
      expect(reportOmitted.materialItems[0].note).toContain('Ft/mm²');

      const reportExplicit = buildCalculatorReport(
        createBaseInput('cable', {
          calcConfig: cableConfig,
          costEstimate: { materialNet: 12000, laborNet: 0, subtotalNet: 12000, vatAmount: 3240, totalGross: 15240 },
          cable: {
            ...createBaseInput('cable').cable,
            pricingMode: 'one_time_gauge',
          },
        })
      );
      expect(reportExplicit.materialItems[0].subtotal).toBe(12000);
    });

    it('computes per_meter_gauge accurately: 25m, 450 Ft/m, 2.5 mm2, 300 Ft/m/mm2 -> 30 000 Ft', () => {
      const report = buildCalculatorReport(
        createBaseInput('cable', {
          calcConfig: cableConfig,
          costEstimate: { materialNet: 30000, laborNet: 0, subtotalNet: 30000, vatAmount: 8100, totalGross: 38100 },
          cable: {
            ...createBaseInput('cable').cable,
            pricingMode: 'per_meter_gauge',
          },
        })
      );
      expect(report.costBreakdown.hasPricing).toBe(true);
      expect(report.materialItems[0].unitPrice).toBe(1200);
      expect(report.materialItems[0].subtotal).toBe(30000);
      expect(report.procurementItems[0].subtotal).toBe(30000);
      expect(report.materialItems[0].note).toContain('Ft/m/mm²');
    });

    it('computes custom_per_meter independently of base/gauge prices: 25m, 1350 Ft/m -> 33 750 Ft', () => {
      const report = buildCalculatorReport(
        createBaseInput('cable', {
          calcConfig: { ...DEFAULT_CALCULATOR_CONFIG, cableBasePricePerM: 0, cableGaugePricePerMm2: 0 },
          costEstimate: { materialNet: 33750, laborNet: 0, subtotalNet: 33750, vatAmount: 9113, totalGross: 42863 },
          cable: {
            ...createBaseInput('cable').cable,
            pricingMode: 'custom_per_meter',
            customPricePerM: 1350,
          },
        })
      );
      expect(report.costBreakdown.hasPricing).toBe(true);
      expect(report.materialItems[0].unitPrice).toBe(1350);
      expect(report.materialItems[0].subtotal).toBe(33750);
      expect(report.procurementItems[0].subtotal).toBe(33750);
      expect(report.materialItems[0].note).toContain('1350 Ft/m');
    });

    it('marks hasPricing false when active mode price is missing, zero, or negative', () => {
      const zeroCustom = buildCalculatorReport(
        createBaseInput('cable', {
          cable: { ...createBaseInput('cable').cable, pricingMode: 'custom_per_meter', customPricePerM: 0 },
        })
      );
      expect(zeroCustom.costBreakdown.hasPricing).toBe(false);
      expect(zeroCustom.materialItems[0].subtotal).toBeUndefined();

      const negCustom = buildCalculatorReport(
        createBaseInput('cable', {
          cable: { ...createBaseInput('cable').cable, pricingMode: 'custom_per_meter', customPricePerM: -500 },
        })
      );
      expect(negCustom.costBreakdown.hasPricing).toBe(false);

      const missingCustom = buildCalculatorReport(
        createBaseInput('cable', {
          cable: { ...createBaseInput('cable').cable, pricingMode: 'custom_per_meter', customPricePerM: null },
        })
      );
      expect(missingCustom.costBreakdown.hasPricing).toBe(false);

      const zeroBasePerMeter = buildCalculatorReport(
        createBaseInput('cable', {
          calcConfig: { ...DEFAULT_CALCULATOR_CONFIG, cableBasePricePerM: 0 },
          cable: { ...createBaseInput('cable').cable, pricingMode: 'per_meter_gauge' },
        })
      );
      expect(zeroBasePerMeter.costBreakdown.hasPricing).toBe(false);
    });
  });

  describe('paint surface modes', () => {
    it('labels walls_only mode in inputsSummary, materialItems, and explanation while preserving defaults when omitted', () => {
      const wallsOnly = buildCalculatorReport(
        createBaseInput('paint', {
          paint: {
            ...createBaseInput('paint').paint,
            surfaceMode: 'walls_only',
          },
        })
      );
      expect(wallsOnly.inputsSummary).toContainEqual({ label: 'Felület típusa', value: 'Csak oldalfalak' });
      expect(wallsOnly.materialItems[0].name).toContain('csak oldalfalak');
      expect(wallsOnly.materialItems[0].subtotal).toBe(wallsOnly.procurementItems[0].subtotal);
      expect(wallsOnly.explanation.steps[0]).toContain('csak oldalfalak');

      const defaultMode = buildCalculatorReport(createBaseInput('paint'));
      expect(defaultMode.inputsSummary).toContainEqual({ label: 'Felület típusa', value: 'Falak és mennyezet' });
      expect(defaultMode.materialItems[0].name).not.toContain('csak oldalfalak');
    });
  });

  describe('drywall geometry modes', () => {
    it('reports dimensions mode with lengthM × heightM and area while preserving area_estimate when omitted', () => {
      const dimensionsReport = buildCalculatorReport(
        createBaseInput('drywall', {
          drywall: {
            ...createBaseInput('drywall').drywall,
            geometryMode: 'dimensions',
            lengthM: '6',
            heightM: '2.7',
            area: '16.2',
          },
        })
      );
      expect(dimensionsReport.inputsSummary).toContainEqual({
        label: 'Számítási mód',
        value: 'Pontos méretek (6 × 2.7 m)',
      });
      expect(dimensionsReport.inputsSummary).toContainEqual({
        label: 'Felület',
        value: '16.2 m²',
      });
      expect(dimensionsReport.explanation.steps[0]).toContain('Pontos méretek (6 × 2.7 m)');

      const defaultReport = buildCalculatorReport(createBaseInput('drywall'));
      expect(defaultReport.inputsSummary).toContainEqual({
        label: 'Számítási mód',
        value: 'Terület alapú becslés',
      });
    });
  });

  describe('paving pallet modes and capacity', () => {
    it('1. full_pallet mode: 80 m2 net, 5% waste, 10 m2/pallet -> 84 m2 gross, 9 pallets, 90 m2 procured', () => {
      const calc = calculatePaving({
        area: '80',
        perimeter: '28',
        beddingThickness: '4',
        pattern: 'straight',
        diagonalWastePercent: 10,
        standardWastePercent: 5,
        palletMode: 'full_pallet',
        palletSizeM2: '10',
      });
      expect(calc.isReady).toBe(true);
      expect(calc.netArea).toBe(80);
      expect(calc.grossArea).toBe(84);
      expect(calc.pallets).toBe(9);
      expect(calc.procuredAreaM2).toBe(90);

      const report = buildCalculatorReport(
        createBaseInput('paving', {
          paving: {
            ...createBaseInput('paving').paving,
            area: '80',
            pattern: 'straight',
            wastePercent: 5,
            grossArea: calc.grossArea,
            pallets: calc.pallets,
            palletMode: 'full_pallet',
            palletSizeM2: calc.palletSizeM2,
            procuredAreaM2: calc.procuredAreaM2,
            informativePallets: calc.informativePallets,
          },
        })
      );
      expect(report.inputsSummary).toContainEqual({ label: 'Beszerzési mód', value: 'Teljes raklapos beszerzés' });
      expect(report.inputsSummary).toContainEqual({ label: 'Raklapkapacitás', value: '10 m²/raklap' });
      expect(report.materialItems[0].quantity).toBe('90');
      expect(report.materialItems[0].subtotal).toBe(Math.round(90 * DEFAULT_CALCULATOR_CONFIG.pavingStonePricePerM2));
      expect(report.procurementItems[0].orderCountText).toBe('9 raklap (90 m²)');
      expect(report.explanation?.steps[0]).toContain('9 teljes raklap');
      expect(report.explanation?.steps[0]).toContain('90 m² beszerzés');
    });

    it('2. individual mode: 80 m2 net, 5% waste, 10 m2/pallet -> 84 m2 procured and ~8.4 informative pallets', () => {
      const calc = calculatePaving({
        area: '80',
        perimeter: '28',
        beddingThickness: '4',
        pattern: 'straight',
        diagonalWastePercent: 10,
        standardWastePercent: 5,
        palletMode: 'individual',
        palletSizeM2: '10',
      });
      expect(calc.isReady).toBe(true);
      expect(calc.grossArea).toBe(84);
      expect(calc.procuredAreaM2).toBe(84);
      expect(calc.informativePallets).toBe(8.4);

      const report = buildCalculatorReport(
        createBaseInput('paving', {
          paving: {
            ...createBaseInput('paving').paving,
            area: '80',
            pattern: 'straight',
            wastePercent: 5,
            grossArea: calc.grossArea,
            pallets: calc.pallets,
            palletMode: 'individual',
            palletSizeM2: calc.palletSizeM2,
            procuredAreaM2: calc.procuredAreaM2,
            informativePallets: calc.informativePallets,
          },
        })
      );
      expect(report.inputsSummary).toContainEqual({ label: 'Beszerzési mód', value: 'Egyedi mennyiségi beszerzés' });
      expect(report.materialItems[0].quantity).toBe('84');
      expect(report.materialItems[0].subtotal).toBe(Math.round(84 * DEFAULT_CALCULATOR_CONFIG.pavingStonePricePerM2));
      expect(report.procurementItems[0].orderCountText).toBe('84 m² (tájékoztató: ~8.4 raklap)');
      expect(report.explanation?.steps[0]).toContain('84 m² egyedi beszerzés');
      expect(report.explanation?.steps[0]).toContain('~8.4 raklap');
    });

    it('3. custom 12 m2/pallet capacity: ceiling rounding, procured area, and stone cost', () => {
      const exactFit = calculatePaving({
        area: '80',
        perimeter: '28',
        beddingThickness: '4',
        pattern: 'straight',
        diagonalWastePercent: 10,
        standardWastePercent: 5,
        palletMode: 'full_pallet',
        palletSizeM2: '12',
      });
      expect(exactFit.isReady).toBe(true);
      expect(exactFit.grossArea).toBe(84);
      expect(exactFit.pallets).toBe(7);
      expect(exactFit.procuredAreaM2).toBe(84);

      const roundedUpCalc = calculatePaving({
        area: '81',
        perimeter: '28',
        beddingThickness: '4',
        pattern: 'straight',
        diagonalWastePercent: 10,
        standardWastePercent: 5,
        palletMode: 'full_pallet',
        palletSizeM2: '12',
      });
      expect(roundedUpCalc.isReady).toBe(true);
      expect(roundedUpCalc.grossArea).toBe(85.1);
      expect(roundedUpCalc.pallets).toBe(8);
      expect(roundedUpCalc.procuredAreaM2).toBe(96);

      const roundedUpReport = buildCalculatorReport(
        createBaseInput('paving', {
          paving: {
            ...createBaseInput('paving').paving,
            area: '81',
            pattern: 'straight',
            wastePercent: 5,
            grossArea: roundedUpCalc.grossArea,
            pallets: roundedUpCalc.pallets,
            palletMode: 'full_pallet',
            palletSizeM2: 12,
          },
        })
      );
      expect(roundedUpReport.inputsSummary).toContainEqual({ label: 'Raklapkapacitás', value: '12 m²/raklap' });
      expect(roundedUpReport.materialItems[0].quantity).toBe('96');
      expect(roundedUpReport.materialItems[0].subtotal).toBe(Math.round(96 * DEFAULT_CALCULATOR_CONFIG.pavingStonePricePerM2));
      expect(roundedUpReport.procurementItems[0].packSizeText).toBe('12 m² / raklap');
      expect(roundedUpReport.procurementItems[0].orderCountText).toBe('8 raklap (96 m²)');
      expect(roundedUpReport.procurementItems[0].subtotal).toBe(roundedUpReport.materialItems[0].subtotal);
    });

    it('4. invalid palletSizeM2 (empty, zero, negative, non-numeric, NaN, Infinity) returns isReady: false without 10 m2 fallback', () => {
      const invalidInputs: Array<number | string> = ['', '   ', '0', 0, '-5', -1, 'abc', 'NaN', NaN, 'Infinity', Infinity, -Infinity];
      for (const invalidCapacity of invalidInputs) {
        const res = calculatePaving({
          area: '80',
          perimeter: '28',
          beddingThickness: '4',
          pattern: 'straight',
          diagonalWastePercent: 10,
          standardWastePercent: 5,
          palletMode: 'full_pallet',
          palletSizeM2: invalidCapacity,
        });
        expect(res.isReady).toBe(false);
        expect(res.palletSizeM2).toBe(0);
        expect(res.procuredAreaM2).toBe(0);
        expect(res.pallets).toBe(0);
      }
    });

    it('5. keeps report procured area, pallet count, and stone cost consistent even if input.pallets is stale', () => {
      const report = buildCalculatorReport(
        createBaseInput('paving', {
          paving: {
            ...createBaseInput('paving').paving,
            area: '80',
            pattern: 'straight',
            wastePercent: 5,
            grossArea: 84,
            pallets: 99,
            palletMode: 'full_pallet',
            palletSizeM2: 12,
          },
        })
      );
      const expectedCost = Math.round(84 * DEFAULT_CALCULATOR_CONFIG.pavingStonePricePerM2);
      expect(report.materialItems[0].quantity).toBe('84');
      expect(report.materialItems[0].subtotal).toBe(expectedCost);
      expect(report.procurementItems[0].orderCountText).toBe('7 raklap (84 m²)');
      expect(report.procurementItems[0].subtotal).toBe(expectedCost);
      expect(report.explanation?.steps[0]).toContain('7 teljes raklap');
      expect(report.explanation?.steps[0]).toContain('84 m² beszerzés');
    });

    it('6. remains backward-compatible when legacy paving report input omits optional pallet fields', () => {
      const legacyReport = buildCalculatorReport(createBaseInput('paving'));
      // createBaseInput('paving'): grossArea = 49.5, default palletSizeM2 = 10 -> 5 pallets, 50 m2
      const expectedStoneCost = Math.round(50 * DEFAULT_CALCULATOR_CONFIG.pavingStonePricePerM2);
      expect(legacyReport.inputsSummary).toContainEqual({ label: 'Beszerzési mód', value: 'Teljes raklapos beszerzés' });
      expect(legacyReport.inputsSummary).toContainEqual({ label: 'Raklapkapacitás', value: '10 m²/raklap' });
      expect(legacyReport.materialItems[0].quantity).toBe('50');
      expect(legacyReport.materialItems[0].subtotal).toBe(expectedStoneCost);
      expect(legacyReport.procurementItems[0].orderCountText).toBe('5 raklap (50 m²)');
      expect(legacyReport.procurementItems[0].subtotal).toBe(expectedStoneCost);
    });
  });

  describe('underfloor screed thickness and validation', () => {
    it('1-6. calculates screed volume proportionally (6.5 cm -> 2.3 m3, 8 cm -> 2.8 m3, 10 cm -> 3.5 m3) without altering heat loss, pipe length, or circuits', () => {
      const base = calculateUnderfloor({
        area: '35',
        insulation: 'modern',
        spacing: '15cm',
        maxCircuit: '90',
        screedThicknessCm: '6.5',
      });
      expect(base.isReady).toBe(true);
      expect(base.screedThicknessCm).toBe(6.5);
      expect(base.screedM3).toBe(2.3);
      expect(base.heatLossKw).toBe(1.9);
      expect(base.totalPipeM).toBe(253);
      expect(base.circuits).toBe(3);

      const cm8 = calculateUnderfloor({
        area: '35',
        insulation: 'modern',
        spacing: '15cm',
        maxCircuit: '90',
        screedThicknessCm: '8',
      });
      expect(cm8.isReady).toBe(true);
      expect(cm8.screedThicknessCm).toBe(8);
      expect(cm8.screedM3).toBe(2.8);
      expect(cm8.heatLossKw).toBe(base.heatLossKw);
      expect(cm8.totalPipeM).toBe(base.totalPipeM);
      expect(cm8.circuits).toBe(base.circuits);

      const cm10 = calculateUnderfloor({
        area: '35',
        insulation: 'modern',
        spacing: '15cm',
        maxCircuit: '90',
        screedThicknessCm: '10',
      });
      expect(cm10.isReady).toBe(true);
      expect(cm10.screedThicknessCm).toBe(10);
      expect(cm10.screedM3).toBe(3.5);
      expect(cm10.heatLossKw).toBe(base.heatLossKw);
      expect(cm10.totalPipeM).toBe(base.totalPipeM);
      expect(cm10.circuits).toBe(base.circuits);
    });

    it('7-12. rejects empty, whitespace, zero, negative, non-numeric, NaN, Infinity, and > 50 cm screed thickness', () => {
      const invalidThicknesses: Array<number | string> = [
        '',
        '   ',
        '0',
        0,
        '-2',
        -6.5,
        'abc',
        'NaN',
        NaN,
        'Infinity',
        Infinity,
        -Infinity,
        '50.1',
        51,
      ];
      for (const bad of invalidThicknesses) {
        const res = calculateUnderfloor({
          area: '35',
          insulation: 'modern',
          spacing: '15cm',
          maxCircuit: '90',
          screedThicknessCm: bad,
        });
        expect(res.isReady).toBe(false);
        expect(res.screedM3).toBe(0);
        expect(res.screedThicknessCm).toBe(0);
      }
    });

    it('13. accepts 50 cm upper boundary as valid', () => {
      const maxValid = calculateUnderfloor({
        area: '35',
        insulation: 'modern',
        spacing: '15cm',
        maxCircuit: '90',
        screedThicknessCm: '50',
      });
      expect(maxValid.isReady).toBe(true);
      expect(maxValid.screedThicknessCm).toBe(50);
      expect(maxValid.screedM3).toBe(17.5);
    });

    it('14 & 16. aligns report thickness, screed quantity, explanation, and cost with calculated values', () => {
      const calc = calculateUnderfloor({
        area: '35',
        insulation: 'modern',
        spacing: '15cm',
        maxCircuit: '90',
        screedThicknessCm: '8',
      });
      const expectedScreedCost = Math.round(calc.screedM3 * DEFAULT_CALCULATOR_CONFIG.underfloorScreedPricePerM3);
      const report = buildCalculatorReport(
        createBaseInput('underfloor', {
          underfloor: {
            ...createBaseInput('underfloor').underfloor,
            area: '35',
            ...calc,
          },
        })
      );
      expect(report.inputsSummary).toContainEqual({ label: 'Teljes esztrich rétegvastagság', value: '8 cm' });
      expect(report.materialItems[1].name).toBe('Esztrich beton (8 cm)');
      expect(report.materialItems[1].quantity).toBe('2.8');
      expect(report.materialItems[1].subtotal).toBe(expectedScreedCost);
      expect(report.procurementItems[1].neededText).toBe('2.8 m³');
      expect(report.procurementItems[1].subtotal).toBe(expectedScreedCost);
      expect(report.explanation?.steps[2]).toContain('35 m² × 8 cm');
      expect(report.explanation?.steps[2]).toContain('2.8 m³');
    });

    it('15. remains backward-compatible when legacy report input omits screedThicknessCm (defaults to 6,5 cm)', () => {
      const legacyReport = buildCalculatorReport(createBaseInput('underfloor'));
      const expectedScreedCost = Math.round(2.3 * DEFAULT_CALCULATOR_CONFIG.underfloorScreedPricePerM3);
      expect(legacyReport.inputsSummary).toContainEqual({ label: 'Teljes esztrich rétegvastagság', value: '6,5 cm' });
      expect(legacyReport.materialItems[1].name).toBe('Esztrich beton (6,5 cm)');
      expect(legacyReport.materialItems[1].quantity).toBe('2.3');
      expect(legacyReport.materialItems[1].subtotal).toBe(expectedScreedCost);
    });
  });

  describe('concrete procurement modes (ready_mix vs site_mix)', () => {
    it('1, 2, 14 & 15. ready_mix is default, computes grossVol * concretePricePerM3, omits site_mix items, and stays backward-compatible without mode fields', () => {
      const legacyReport = buildCalculatorReport(createBaseInput('concrete'));
      expect(legacyReport.inputsSummary).toContainEqual({ label: 'Beszerzési mód', value: 'Transzportbeton' });
      expect(legacyReport.materialItems[0].name).toBe('Transzportbeton (C20)');
      expect(legacyReport.materialItems[0].subtotal).toBe(336000);
      expect(legacyReport.procurementItems).toHaveLength(1);
      expect(legacyReport.procurementItems[0].name).toBe('Transzportbeton (C20)');
      expect(legacyReport.materialItems.some((item) => item.name.includes('Cement'))).toBe(false);
      expect(legacyReport.materialItems.some((item) => item.name.includes('sóder'))).toBe(false);
      expect(legacyReport.materialItems.some((item) => item.name.includes('Keverővíz'))).toBe(false);

      const explicitReady = buildCalculatorReport(
        createBaseInput('concrete', {
          concrete: {
            ...createBaseInput('concrete').concrete,
            procurementMode: 'ready_mix',
          },
        })
      );
      expect(explicitReady.materialItems[0].subtotal).toBe(336000);
      expect(explicitReady.procurementItems).toHaveLength(1);
    });

    it('3, 4, 5, 12, 13 & 16. site_mix computes cement, soder, and total cost, omits ready_mix items, preserves concrete volume, and includes professional warning', () => {
      const baseConcrete = createBaseInput('concrete').concrete;
      const siteCosts = calculateConcreteSiteMixCosts({
        isReady: true,
        cementBags25kg: baseConcrete.cementBags25kg, // 135
        soderTons: baseConcrete.soderTons, // 19.43
        cementPricePerBag: '2400',
        soderPricePerTonne: '8500',
      });
      expect(siteCosts.hasValidPrices).toBe(true);
      expect(siteCosts.cementCost).toBe(Math.round(135 * 2400)); // 324000
      expect(siteCosts.soderCost).toBe(Math.round(19.43 * 8500)); // 165155
      expect(siteCosts.siteMixMaterialCost).toBe(324000 + 165155); // 489155

      const siteReport = buildCalculatorReport(
        createBaseInput('concrete', {
          concrete: {
            ...baseConcrete,
            procurementMode: 'site_mix',
            cementPricePerBag: siteCosts.cementPricePerBag,
            soderPricePerTonne: siteCosts.soderPricePerTonne,
          },
        })
      );
      expect(siteReport.inputsSummary).toContainEqual({ label: 'Beszerzési mód', value: 'Helyszíni betonkeverés' });
      expect(siteReport.wasteSummary).toEqual({
        netQuantity: 10,
        wastePercent: 5,
        grossQuantity: 10.5,
        unit: 'm³',
      });
      expect(siteReport.materialItems.some((item) => item.name.includes('Transzportbeton'))).toBe(false);
      expect(siteReport.procurementItems.some((item) => item.name.includes('Transzportbeton'))).toBe(false);
      expect(siteReport.materialItems[0].name).toBe('Cement (helyszíni keveréshez)');
      expect(siteReport.materialItems[0].subtotal).toBe(324000);
      expect(siteReport.materialItems[1].name).toBe('Mosott sóder (0-24)');
      expect(siteReport.materialItems[1].subtotal).toBe(165155);
      expect(siteReport.materialItems[2].name).toBe('Keverővíz');
      expect(siteReport.materialItems[2].subtotal).toBeUndefined();
      expect(siteReport.explanation.note).toContain('tájékoztató jellegű becslések');
      expect(siteReport.explanation.note).toContain('szabványos betonreceptúrának');
    });

    it('6-11. missing, empty, zero, negative, or non-numeric site_mix prices yield no total cost while keeping quantities available', () => {
      const invalidPrices: Array<string | number> = ['', '   ', '0', 0, '-500', -1, 'abc', 'NaN', 'Infinity'];
      for (const badPrice of invalidPrices) {
        const missingCement = calculateConcreteSiteMixCosts({
          isReady: true,
          cementBags25kg: 135,
          soderTons: 19.43,
          cementPricePerBag: badPrice,
          soderPricePerTonne: '8500',
        });
        expect(missingCement.hasValidPrices).toBe(false);
        expect(missingCement.siteMixMaterialCost).toBeNull();

        const missingSoder = calculateConcreteSiteMixCosts({
          isReady: true,
          cementBags25kg: 135,
          soderTons: 19.43,
          cementPricePerBag: '2400',
          soderPricePerTonne: badPrice,
        });
        expect(missingSoder.hasValidPrices).toBe(false);
        expect(missingSoder.siteMixMaterialCost).toBeNull();
      }

      const reportWithoutSoderPrice = buildCalculatorReport(
        createBaseInput('concrete', {
          concrete: {
            ...createBaseInput('concrete').concrete,
            procurementMode: 'site_mix',
            cementPricePerBag: 2400,
            soderPricePerTonne: null,
          },
        })
      );
      expect(reportWithoutSoderPrice.materialItems[0].quantity).toBe('135');
      expect(reportWithoutSoderPrice.materialItems[1].quantity).toBe('19.43');
      expect(reportWithoutSoderPrice.materialItems[0].subtotal).toBeUndefined();
      expect(reportWithoutSoderPrice.materialItems[1].subtotal).toBeUndefined();
      expect(reportWithoutSoderPrice.costBreakdown.hasPricing).toBe(false);
    });

    it('17. invalid concrete volume (isReady: false) produces no valid site_mix cost estimate', () => {
      const invalidVol = calculateConcreteSiteMixCosts({
        isReady: false,
        cementBags25kg: 0,
        soderTons: 0,
        cementPricePerBag: '2400',
        soderPricePerTonne: '8500',
      });
      expect(invalidVol.hasValidPrices).toBe(false);
      expect(invalidVol.cementCost).toBeNull();
      expect(invalidVol.soderCost).toBeNull();
      expect(invalidVol.siteMixMaterialCost).toBeNull();
    });
  });
});
