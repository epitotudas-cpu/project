export type RebarWorkType =
  | 'straight'
  | 'longitudinal'
  | 'stirrup'
  | 'mesh'
  | 'two_way_slab'
  | 'additional';

export type RebarStructureType = 'beam' | 'column' | 'strip_footing' | 'slab' | 'wall' | 'custom';

/**
 * EN 10080 / MSZ EN 10080 szerinti elméleti betonacél folyómétertömeg (kg/m),
 * acélsűrűség: 7850 kg/m³.
 */
export const REBAR_UNIT_WEIGHT_KG_PER_M: Record<number, number> = {
  6: 0.222,
  8: 0.395,
  10: 0.617,
  12: 0.888,
  14: 1.21,
  16: 1.58,
  20: 2.47,
  25: 3.85,
  28: 4.83,
  32: 6.31,
};

export const REBAR_DIAMETERS_MM = Object.keys(REBAR_UNIT_WEIGHT_KG_PER_M).map(Number);

export const REBAR_WORK_TYPE_LABELS: Record<RebarWorkType, string> = {
  straight: 'Egyenes betonacél szálak',
  longitudinal: 'Hosszvasalás',
  stirrup: 'Kengyelek',
  mesh: 'Hálóvasalás',
  two_way_slab: 'Kétirányú lemezvasalás',
  additional: 'Kiegészítő vasalás',
};

export const REBAR_STRUCTURE_LABELS: Record<RebarStructureType, string> = {
  beam: 'Gerenda / Áthidaló',
  column: 'Pillér / Oszlop',
  strip_footing: 'Sávalap / Koszorú',
  slab: 'Lemezalap / Födém',
  wall: 'Vasbeton fal',
  custom: 'Egyedi szerkezet',
};

export interface RebarAdditionalItem {
  id: string;
  label: string;
  diameterMm: number;
  count: number;
  lengthM: number;
  extraHookOrLapM: number;
}

export interface RebarInput {
  workType: RebarWorkType;
  structureType: RebarStructureType;
  lengthM: number;
  widthM: number;
  heightM: number;
  diameterMm: number;
  secondaryDiameterMm: number;
  barCount: number;
  spacingCm: number;
  secondarySpacingCm: number;
  singleBarLengthM: number;
  concreteCoverMm: number;
  lapLengthM: number;
  lapsPerBar: number;
  hookLengthCm: number;
  stirrupWidthCm: number;
  stirrupHeightCm: number;
  meshSheetLengthM: number;
  meshSheetWidthM: number;
  meshOverlapCm: number;
  layers: number;
  wastePercent: number;
  stockBarLengthM: number;
  additionalItems: RebarAdditionalItem[];
}

export interface RebarDiameterBreakdownRow {
  diameterMm: number;
  unitWeightKgPerM: number;
  pieces: number;
  netFm: number;
  grossFm: number;
  totalKg: number;
}

export interface RebarResult {
  isReady: boolean;
  validationError?: string;
  totalPieces: number;
  netLengthFm: number;
  overlapSurplusFm: number;
  bendSurplusFm: number;
  wasteLengthFm: number;
  grossLengthFm: number;
  netWeightKg: number;
  overlapWeightKg: number;
  wasteWeightKg: number;
  totalWeightKg: number;
  totalWeightTons: number;
  stockBarsToOrder: number;
  totalProcurementText: string;
  meshSheetsCount?: number;
  diameterBreakdown: RebarDiameterBreakdownRow[];
}

export interface RebarPricingInput {
  steelPricePerKg: number | null;
  laborNet: number | null;
  shippingNet: number | null;
  otherNet: number | null;
  vatRatePercent: number;
}

export interface RebarCostResult {
  hasRequiredPrices: boolean;
  missingPriceLabels: string[];
  materialNet: number;
  laborNet: number;
  shippingNet: number;
  otherNet: number;
  otherTotalNet: number;
  subtotalNet: number;
  vatRatePercent: number;
  vatAmount: number;
  totalGross: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function getRebarUnitWeight(diameterMm: number): number | null {
  return REBAR_UNIT_WEIGHT_KG_PER_M[diameterMm] ?? null;
}

export function calculateRebar(input: RebarInput): RebarResult {
  const empty: RebarResult = {
    isReady: false,
    totalPieces: 0,
    netLengthFm: 0,
    overlapSurplusFm: 0,
    bendSurplusFm: 0,
    wasteLengthFm: 0,
    grossLengthFm: 0,
    netWeightKg: 0,
    overlapWeightKg: 0,
    wasteWeightKg: 0,
    totalWeightKg: 0,
    totalWeightTons: 0,
    stockBarsToOrder: 0,
    totalProcurementText: '—',
    diameterBreakdown: [],
  };

  if (
    !Number.isFinite(input.wastePercent) ||
    input.wastePercent < 0 ||
    input.wastePercent > 50 ||
    !Number.isFinite(input.stockBarLengthM) ||
    input.stockBarLengthM <= 0
  ) {
    return {
      ...empty,
      validationError: 'Érvénytelen vágási veszteség (0–50%) vagy beszerzési szálhossz (> 0 m).',
    };
  }

  const wasteFactor = 1 + input.wastePercent / 100;
  const coverM = Number.isFinite(input.concreteCoverMm) && input.concreteCoverMm >= 0
    ? input.concreteCoverMm / 1000
    : NaN;

  if (!Number.isFinite(coverM)) {
    return { ...empty, validationError: 'A betonfedés nem lehet negatív vagy hibás érték.' };
  }

  const byDiameter = new Map<number, { pieces: number; netFm: number; overlapFm: number; bendFm: number }>();
  const addDiameterEntry = (diameterMm: number, pieces: number, netFm: number, overlapFm = 0, bendFm = 0) => {
    const existing = byDiameter.get(diameterMm) ?? { pieces: 0, netFm: 0, overlapFm: 0, bendFm: 0 };
    byDiameter.set(diameterMm, {
      pieces: existing.pieces + pieces,
      netFm: existing.netFm + netFm,
      overlapFm: existing.overlapFm + overlapFm,
      bendFm: existing.bendFm + bendFm,
    });
  };

  let totalPieces = 0;
  let meshSheetsCount: number | undefined;

  switch (input.workType) {
    case 'straight': {
      const unitW = getRebarUnitWeight(input.diameterMm);
      if (!unitW) return { ...empty, validationError: 'Ismeretlen betonacél átmérő.' };
      if (
        !Number.isFinite(input.barCount) || input.barCount < 1 ||
        !Number.isFinite(input.singleBarLengthM) || input.singleBarLengthM <= 0 ||
        !Number.isFinite(input.lapLengthM) || input.lapLengthM < 0 ||
        !Number.isFinite(input.lapsPerBar) || input.lapsPerBar < 0 ||
        !Number.isFinite(input.hookLengthCm) || input.hookLengthCm < 0
      ) {
        return { ...empty, validationError: 'Adj meg érvényes darabszámot, szálhosszt és opcionális toldás/kampó adatot.' };
      }
      const count = Math.floor(input.barCount);
      const netFm = count * input.singleBarLengthM;
      const overlapFm = count * input.lapLengthM * Math.floor(input.lapsPerBar);
      const bendFm = count * (input.hookLengthCm / 100);
      totalPieces = count;
      addDiameterEntry(input.diameterMm, count, netFm, overlapFm, bendFm);
      break;
    }

    case 'longitudinal': {
      const unitW = getRebarUnitWeight(input.diameterMm);
      if (!unitW) return { ...empty, validationError: 'Ismeretlen betonacél átmérő.' };
      if (
        !Number.isFinite(input.lengthM) || input.lengthM <= 0 ||
        !Number.isFinite(input.barCount) || input.barCount < 1 ||
        !Number.isFinite(input.lapLengthM) || input.lapLengthM < 0 ||
        !Number.isFinite(input.lapsPerBar) || input.lapsPerBar < 0 ||
        !Number.isFinite(input.hookLengthCm) || input.hookLengthCm < 0
      ) {
        return { ...empty, validationError: 'Adj meg érvényes szerkezeti hosszt, szálak számát és betonfedést.' };
      }
      const netBarLen = input.lengthM - 2 * coverM;
      if (netBarLen <= 0) {
        return { ...empty, validationError: 'A betonfedés kétszerese eléri vagy meghaladja a szerkezeti hosszt.' };
      }
      const count = Math.floor(input.barCount);
      const netFm = count * netBarLen;
      const overlapFm = count * input.lapLengthM * Math.floor(input.lapsPerBar);
      const bendFm = count * (input.hookLengthCm / 100);
      totalPieces = count;
      addDiameterEntry(input.diameterMm, count, netFm, overlapFm, bendFm);
      break;
    }

    case 'stirrup': {
      const unitW = getRebarUnitWeight(input.diameterMm);
      if (!unitW) return { ...empty, validationError: 'Ismeretlen betonacél átmérő.' };
      if (
        !Number.isFinite(input.lengthM) || input.lengthM <= 0 ||
        !Number.isFinite(input.spacingCm) || input.spacingCm <= 0 ||
        !Number.isFinite(input.stirrupWidthCm) || input.stirrupWidthCm <= 0 ||
        !Number.isFinite(input.stirrupHeightCm) || input.stirrupHeightCm <= 0 ||
        !Number.isFinite(input.hookLengthCm) || input.hookLengthCm < 0
      ) {
        return { ...empty, validationError: 'Adj meg érvényes szerkezeti hosszt, kengyelkiosztást és keresztmetszeti méreteket.' };
      }
      const spanLen = input.lengthM - 2 * coverM;
      const a = input.stirrupWidthCm / 100 - 2 * coverM;
      const b = input.stirrupHeightCm / 100 - 2 * coverM;
      if (spanLen <= 0 || a <= 0 || b <= 0) {
        return { ...empty, validationError: 'A betonfedés kétszerese meghaladja a szerkezeti vagy kengyelméretet.' };
      }
      const spacingM = input.spacingCm / 100;
      const stirrupCount = Math.ceil(spanLen / spacingM - 1e-9) + 1;
      const perimPerStirrup = 2 * (a + b);
      const hooksPerStirrupM = 2 * (input.hookLengthCm / 100);
      totalPieces = stirrupCount;
      addDiameterEntry(
        input.diameterMm,
        stirrupCount,
        stirrupCount * perimPerStirrup,
        0,
        stirrupCount * hooksPerStirrupM
      );
      break;
    }

    case 'mesh': {
      const unitW = getRebarUnitWeight(input.diameterMm);
      if (!unitW) return { ...empty, validationError: 'Ismeretlen huzalátmérő.' };
      if (
        !Number.isFinite(input.lengthM) || input.lengthM <= 0 ||
        !Number.isFinite(input.widthM) || input.widthM <= 0 ||
        !Number.isFinite(input.meshSheetLengthM) || input.meshSheetLengthM <= 0 ||
        !Number.isFinite(input.meshSheetWidthM) || input.meshSheetWidthM <= 0 ||
        !Number.isFinite(input.spacingCm) || input.spacingCm <= 0 ||
        !Number.isFinite(input.secondarySpacingCm) || input.secondarySpacingCm <= 0 ||
        !Number.isFinite(input.meshOverlapCm) || input.meshOverlapCm < 0 ||
        !Number.isFinite(input.layers) || input.layers < 1
      ) {
        return { ...empty, validationError: 'Adj meg érvényes terület-, táblaméret-, kiosztás- és rétegszám-adatokat.' };
      }
      const overlapM = input.meshOverlapCm / 100;
      const effLen = input.meshSheetLengthM - overlapM;
      const effWid = input.meshSheetWidthM - overlapM;
      if (effLen <= 0 || effWid <= 0) {
        return { ...empty, validationError: 'Az átlapolás nem lehet nagyobb vagy egyenlő a hálótábla méretével.' };
      }
      const layers = Math.floor(input.layers);
      const netArea = input.lengthM * input.widthM;
      const effSheetArea = effLen * effWid;
      const sheetsPerLayer = Math.ceil(netArea / effSheetArea);
      meshSheetsCount = sheetsPerLayer * layers;
      totalPieces = meshSheetsCount;

      // Wire length per sheet along X and Y directions
      const wiresXPerSheet = Math.ceil(input.meshSheetWidthM / (input.spacingCm / 100) - 1e-9) + 1;
      const wiresYPerSheet = Math.ceil(input.meshSheetLengthM / (input.secondarySpacingCm / 100) - 1e-9) + 1;
      const wireLengthPerSheet =
        wiresXPerSheet * input.meshSheetLengthM + wiresYPerSheet * input.meshSheetWidthM;

      // Net area wire length (without overlap) vs actual sheet wire length
      const netWiresX = (Math.ceil(input.widthM / (input.spacingCm / 100) - 1e-9) + 1) * input.lengthM * layers;
      const netWiresY = (Math.ceil(input.lengthM / (input.secondarySpacingCm / 100) - 1e-9) + 1) * input.widthM * layers;
      const netFm = netWiresX + netWiresY;
      const totalSheetWireFm = meshSheetsCount * wireLengthPerSheet;
      const overlapFm = Math.max(0, totalSheetWireFm - netFm);

      addDiameterEntry(input.diameterMm, meshSheetsCount, netFm, overlapFm, 0);
      break;
    }

    case 'two_way_slab': {
      const unitW1 = getRebarUnitWeight(input.diameterMm);
      const unitW2 = getRebarUnitWeight(input.secondaryDiameterMm);
      if (!unitW1 || !unitW2) return { ...empty, validationError: 'Ismeretlen betonacél átmérő.' };
      if (
        !Number.isFinite(input.lengthM) || input.lengthM <= 0 ||
        !Number.isFinite(input.widthM) || input.widthM <= 0 ||
        !Number.isFinite(input.spacingCm) || input.spacingCm <= 0 ||
        !Number.isFinite(input.secondarySpacingCm) || input.secondarySpacingCm <= 0 ||
        !Number.isFinite(input.layers) || input.layers < 1 ||
        !Number.isFinite(input.lapLengthM) || input.lapLengthM < 0 ||
        !Number.isFinite(input.lapsPerBar) || input.lapsPerBar < 0 ||
        !Number.isFinite(input.hookLengthCm) || input.hookLengthCm < 0
      ) {
        return { ...empty, validationError: 'Adj meg érvényes lemezméret-, kiosztás- és rétegszám-adatokat.' };
      }
      const netLenX = input.lengthM - 2 * coverM;
      const netLenY = input.widthM - 2 * coverM;
      if (netLenX <= 0 || netLenY <= 0) {
        return { ...empty, validationError: 'A betonfedés kétszerese meghaladja a lemez hosszát vagy szélességét.' };
      }
      const layers = Math.floor(input.layers);
      const barsX = (Math.ceil(netLenY / (input.spacingCm / 100) - 1e-9) + 1) * layers;
      const barsY = (Math.ceil(netLenX / (input.secondarySpacingCm / 100) - 1e-9) + 1) * layers;

      const netFmX = barsX * netLenX;
      const netFmY = barsY * netLenY;
      const laps = Math.floor(input.lapsPerBar);
      const overlapFmX = barsX * input.lapLengthM * laps;
      const overlapFmY = barsY * input.lapLengthM * laps;
      const bendFmX = barsX * (input.hookLengthCm / 100);
      const bendFmY = barsY * (input.hookLengthCm / 100);

      totalPieces = barsX + barsY;
      addDiameterEntry(input.diameterMm, barsX, netFmX, overlapFmX, bendFmX);
      addDiameterEntry(input.secondaryDiameterMm, barsY, netFmY, overlapFmY, bendFmY);
      break;
    }

    case 'additional': {
      if (!input.additionalItems || input.additionalItems.length === 0) {
        return { ...empty, validationError: 'Adj hozzá legalább egy kiegészítő vasalási sort.' };
      }
      for (const item of input.additionalItems) {
        const unitW = getRebarUnitWeight(item.diameterMm);
        if (
          !unitW ||
          !Number.isFinite(item.count) || item.count < 1 ||
          !Number.isFinite(item.lengthM) || item.lengthM <= 0 ||
          !Number.isFinite(item.extraHookOrLapM) || item.extraHookOrLapM < 0
        ) {
          return { ...empty, validationError: 'Minden kiegészítő sorban érvényes átmérő, darabszám és hossz szükséges.' };
        }
        const count = Math.floor(item.count);
        totalPieces += count;
        addDiameterEntry(
          item.diameterMm,
          count,
          count * item.lengthM,
          count * item.extraHookOrLapM,
          0
        );
      }
      break;
    }
  }

  let netLengthFm = 0;
  let overlapSurplusFm = 0;
  let bendSurplusFm = 0;
  let wasteLengthFm = 0;
  let grossLengthFm = 0;
  let netWeightKg = 0;
  let overlapWeightKg = 0;
  let wasteWeightKg = 0;
  let totalWeightKg = 0;

  const diameterBreakdown: RebarDiameterBreakdownRow[] = [];
  for (const [diameterMm, entry] of Array.from(byDiameter.entries()).sort((a, b) => a[0] - b[0])) {
    const unitW = REBAR_UNIT_WEIGHT_KG_PER_M[diameterMm];
    const subtotalBeforeWaste = entry.netFm + entry.overlapFm + entry.bendFm;
    const grossFm = subtotalBeforeWaste * wasteFactor;
    const wasteFm = grossFm - subtotalBeforeWaste;
    const kg = grossFm * unitW;

    netLengthFm += entry.netFm;
    overlapSurplusFm += entry.overlapFm;
    bendSurplusFm += entry.bendFm;
    wasteLengthFm += wasteFm;
    grossLengthFm += grossFm;

    netWeightKg += entry.netFm * unitW;
    overlapWeightKg += (entry.overlapFm + entry.bendFm) * unitW;
    wasteWeightKg += wasteFm * unitW;
    totalWeightKg += kg;

    diameterBreakdown.push({
      diameterMm,
      unitWeightKgPerM: unitW,
      pieces: entry.pieces,
      netFm: round2(entry.netFm),
      grossFm: round2(grossFm),
      totalKg: round2(kg),
    });
  }

  const stockBarsToOrder =
    input.workType === 'mesh' && meshSheetsCount !== undefined
      ? Math.ceil(meshSheetsCount * wasteFactor)
      : Math.ceil(grossLengthFm / input.stockBarLengthM);

  const totalProcurementText =
    input.workType === 'mesh' && meshSheetsCount !== undefined
      ? `${stockBarsToOrder} db hálótábla (${round2(grossLengthFm)} fm)`
      : `${stockBarsToOrder} db × ${input.stockBarLengthM} m szál (${round2(totalWeightKg)} kg)`;

  return {
    isReady: true,
    totalPieces,
    netLengthFm: round2(netLengthFm),
    overlapSurplusFm: round2(overlapSurplusFm),
    bendSurplusFm: round2(bendSurplusFm),
    wasteLengthFm: round2(wasteLengthFm),
    grossLengthFm: round2(grossLengthFm),
    netWeightKg: round2(netWeightKg),
    overlapWeightKg: round2(overlapWeightKg),
    wasteWeightKg: round2(wasteWeightKg),
    totalWeightKg: round2(totalWeightKg),
    totalWeightTons: round3(totalWeightKg / 1000),
    stockBarsToOrder,
    totalProcurementText,
    meshSheetsCount,
    diameterBreakdown,
  };
}

export function calculateRebarCosts(
  result: RebarResult,
  pricing: RebarPricingInput
): RebarCostResult {
  const missingPriceLabels: string[] = [];
  if (pricing.steelPricePerKg === null || pricing.steelPricePerKg <= 0) {
    missingPriceLabels.push('Betonacél / háló egységár (Ft/kg)');
  }

  const hasRequiredPrices = result.isReady && missingPriceLabels.length === 0;
  if (!hasRequiredPrices) {
    return {
      hasRequiredPrices: false,
      missingPriceLabels,
      materialNet: 0,
      laborNet: 0,
      shippingNet: 0,
      otherNet: 0,
      otherTotalNet: 0,
      subtotalNet: 0,
      vatRatePercent: pricing.vatRatePercent,
      vatAmount: 0,
      totalGross: 0,
    };
  }

  const materialNet = Math.round(result.totalWeightKg * (pricing.steelPricePerKg ?? 0));
  const laborNet = Math.round(Math.max(0, pricing.laborNet ?? 0));
  const shippingNet = Math.round(Math.max(0, pricing.shippingNet ?? 0));
  const otherNet = Math.round(Math.max(0, pricing.otherNet ?? 0));
  const otherTotalNet = shippingNet + otherNet;
  const subtotalNet = materialNet + laborNet + otherTotalNet;
  const vatRatePercent = Math.min(50, Math.max(0, pricing.vatRatePercent));
  const vatAmount = Math.round(subtotalNet * (vatRatePercent / 100));
  const totalGross = subtotalNet + vatAmount;

  return {
    hasRequiredPrices: true,
    missingPriceLabels: [],
    materialNet,
    laborNet,
    shippingNet,
    otherNet,
    otherTotalNet,
    subtotalNet,
    vatRatePercent,
    vatAmount,
    totalGross,
  };
}
