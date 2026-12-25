import { parseNumberValue } from './calculatorUtils';
import type { CalculatorConfig } from '../services/calculatorConfigService';
import {
  FORMWORK_SHEATHING_LABELS,
  FORMWORK_TIE_LABELS,
  FORMWORK_WORK_TYPE_LABELS,
  type FormworkCostResult,
  type FormworkInput,
  type FormworkPricingInput,
  type FormworkResult,
} from './formworkCalculator';
import {
  REBAR_STRUCTURE_LABELS,
  REBAR_WORK_TYPE_LABELS,
  type RebarCostResult,
  type RebarInput,
  type RebarPricingInput,
  type RebarResult,
} from './rebarCalculator';
import {
  PLASTER_WORK_TYPE_LABELS,
  type PlasterCostResult,
  type PlasterInput,
  type PlasterPricingInput,
  type PlasterResult,
} from './plasterCalculator';

export type CablePricingMode = 'one_time_gauge' | 'per_meter_gauge' | 'custom_per_meter';
export type PaintSurfaceMode = 'walls_and_ceiling' | 'walls_only';
export type DrywallGeometryMode = 'area_estimate' | 'dimensions';
export type PavingPalletMode = 'full_pallet' | 'individual';
export type ConcreteProcurementMode = 'ready_mix' | 'site_mix';
export type FormworkCostMode = 'purchase' | 'rental' | 'compare';
export type FormworkPurchaseUnit = 'per_m2' | 'per_panel';
export type FormworkRentalUnit = 'per_panel_per_day' | 'per_panel_per_week' | 'per_m2_per_day';
export type FormworkAccessoryMode = 'purchase' | 'rental' | 'excluded';

export interface FormworkAdvancedCostInput {
  costMode: FormworkCostMode;
  purchaseUnit: FormworkPurchaseUnit;
  sheathingPricePerM2: number | string | null | undefined;
  panelPurchasePricePerPiece: number | string | null | undefined;
  rentalUnit: FormworkRentalUnit;
  rentalPrice: number | string | null | undefined;
  rentalDays: number | string | null | undefined;
  minRentalDays?: number | string | null | undefined;
  propsMode: FormworkAccessoryMode;
  lumberMode: FormworkAccessoryMode;
  tiesMode: FormworkAccessoryMode;
  propPurchasePricePerPiece: number | string | null | undefined;
  propRentalPricePerDay: number | string | null | undefined;
  lumberPurchasePricePerM3: number | string | null | undefined;
  lumberRentalPricePerM3PerDay: number | string | null | undefined;
  tiePurchasePricePerPiece: number | string | null | undefined;
  tieRentalPricePerPiecePerDay: number | string | null | undefined;
  laborNet?: number | string | null | undefined;
  shippingNet?: number | string | null | undefined;
  returnShippingNet?: number | string | null | undefined;
  cleaningNet?: number | string | null | undefined;
  damageOrOtherNet?: number | string | null | undefined;
  depositNet?: number | string | null | undefined;
  vatRatePercent?: number | string | null | undefined;
}

export interface FormworkModeSideResult {
  hasRequiredPrices: boolean;
  missingPriceLabels: string[];
  sheathingOrRentalCostNet: number;
  propCostNet: number;
  lumberCostNet: number;
  tieCostNet: number;
  materialNet: number;
  laborNet: number;
  shippingNet: number;
  returnShippingNet: number;
  cleaningNet: number;
  damageOrOtherNet: number;
  otherTotalNet: number;
  subtotalNet: number;
  vatRatePercent: number;
  vatAmount: number;
  totalGross: number;
  depositNet: number;
  billableDays: number;
  billableWeeks: number;
  excludedItems: string[];
}

export interface FormworkAdvancedCostResult {
  costMode: FormworkCostMode;
  purchase: FormworkModeSideResult;
  rental: FormworkModeSideResult;
  active: FormworkModeSideResult;
  isComparisonReady: boolean;
  differenceNet: number;
  differenceGross: number;
  lowerGrossOption: 'purchase' | 'rental' | 'equal' | null;
}

function parsePositiveStrict(val: number | string | null | undefined): number | null {
  const parsed = parseNumberValue(val);
  if (parsed === null || !Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function parseOptionalNonNegative(
  val: number | string | null | undefined,
  label: string,
  missingLabels: string[]
): number {
  if (val === null || val === undefined) return 0;
  if (typeof val === 'string' && val.trim() === '') return 0;
  const parsed = parseNumberValue(val);
  if (parsed === null || !Number.isFinite(parsed) || parsed < 0) {
    missingLabels.push(`${label} (érvénytelen érték)`);
    return 0;
  }
  return parsed;
}

/**
 * Computes formwork purchase, rental, and comparison costs without modifying formworkCalculator.ts.
 */
export function calculateFormworkAdvancedCosts(
  result: FormworkResult,
  input: FormworkAdvancedCostInput
): FormworkAdvancedCostResult {
  const vatRaw = parseNumberValue(input.vatRatePercent);
  const vatRatePercent =
    vatRaw !== null && Number.isFinite(vatRaw) ? Math.min(50, Math.max(0, vatRaw)) : 27;

  const excludedItems: string[] = [];
  if (input.propsMode === 'excluded') excludedItems.push('Támaszok / dúcok');
  if (input.lumberMode === 'excluded') excludedItems.push('Zsaluzó faanyag');
  if (input.tiesMode === 'excluded') excludedItems.push('Kötőelemek');

  const computeRentalDuration = (missing: string[]): { billableDays: number; billableWeeks: number } => {
    const days = parsePositiveStrict(input.rentalDays);
    if (days === null) {
      missing.push('Bérleti időtartam (nap)');
      return { billableDays: 0, billableWeeks: 0 };
    }
    let minDays = 0;
    if (
      input.minRentalDays !== null &&
      input.minRentalDays !== undefined &&
      !(typeof input.minRentalDays === 'string' && input.minRentalDays.trim() === '')
    ) {
      const parsedMin = parsePositiveStrict(input.minRentalDays);
      if (parsedMin === null) {
        missing.push('Minimum bérleti idő (nap)');
      } else {
        minDays = parsedMin;
      }
    }
    const billableDays = Math.max(days, minDays);
    const billableWeeks = Math.ceil(billableDays / 7);
    return { billableDays, billableWeeks };
  };

  // --- PURCHASE SIDE ---
  const pMissing: string[] = [];
  let pSheathingCost = 0;
  if (input.purchaseUnit === 'per_panel') {
    const panelPrice = parsePositiveStrict(input.panelPurchasePricePerPiece);
    if (panelPrice === null) {
      pMissing.push('Zsalutábla beszerzési ár (Ft/db)');
    } else if (result.isReady) {
      pSheathingCost = Math.round(result.panelsToProcure * panelPrice);
    }
  } else {
    const m2Price = parsePositiveStrict(input.sheathingPricePerM2);
    if (m2Price === null) {
      pMissing.push('Zsaluhéj / zsalutábla egységár (Ft/m²)');
    } else if (result.isReady) {
      const effectiveSheathingArea = result.grossSheathingAreaM2 / result.reuseCycles;
      pSheathingCost = Math.round(effectiveSheathingArea * m2Price);
    }
  }

  const pNeedsRentalDuration =
    input.costMode === 'purchase' &&
    (input.propsMode === 'rental' || input.lumberMode === 'rental' || input.tiesMode === 'rental');
  const pDuration = pNeedsRentalDuration ? computeRentalDuration(pMissing) : { billableDays: 0, billableWeeks: 0 };

  let pPropCost = 0;
  if (input.propsMode === 'purchase') {
    const propPrice = parsePositiveStrict(input.propPurchasePricePerPiece);
    if (propPrice === null) pMissing.push('Támasz / dúc beszerzési ár (Ft/db)');
    else if (result.isReady) {
      pPropCost = Math.round(Math.ceil(result.propCount / result.reuseCycles) * propPrice);
    }
  } else if (input.propsMode === 'rental' && input.costMode === 'purchase') {
    const propRent = parsePositiveStrict(input.propRentalPricePerDay);
    if (propRent === null) pMissing.push('Támasz / dúc bérleti díj (Ft/db/nap)');
    else if (result.isReady && pDuration.billableDays > 0) {
      pPropCost = Math.round(Math.ceil(result.propCount / result.reuseCycles) * pDuration.billableDays * propRent);
    }
  }

  let pLumberCost = 0;
  if (input.lumberMode === 'purchase') {
    const lumberPrice = parsePositiveStrict(input.lumberPurchasePricePerM3);
    if (lumberPrice === null) pMissing.push('Zsaluzó faanyag egységár (Ft/m³)');
    else if (result.isReady) {
      pLumberCost = Math.round(result.lumberVolumeM3 * lumberPrice);
    }
  } else if (input.lumberMode === 'rental' && input.costMode === 'purchase') {
    const lumberRent = parsePositiveStrict(input.lumberRentalPricePerM3PerDay);
    if (lumberRent === null) pMissing.push('Zsaluzó faanyag bérleti díj (Ft/m³/nap)');
    else if (result.isReady && pDuration.billableDays > 0) {
      pLumberCost = Math.round(result.lumberVolumeM3 * pDuration.billableDays * lumberRent);
    }
  }

  let pTieCost = 0;
  if (input.tiesMode === 'purchase') {
    const tiePrice = parsePositiveStrict(input.tiePurchasePricePerPiece);
    if (tiePrice === null) pMissing.push('Kötőelem egységár (Ft/db)');
    else if (result.isReady) {
      pTieCost = Math.round(result.tieCount * tiePrice);
    }
  } else if (input.tiesMode === 'rental' && input.costMode === 'purchase') {
    const tieRent = parsePositiveStrict(input.tieRentalPricePerPiecePerDay);
    if (tieRent === null) pMissing.push('Kötőelem bérleti díj (Ft/db/nap)');
    else if (result.isReady && pDuration.billableDays > 0) {
      pTieCost = Math.round(result.tieCount * pDuration.billableDays * tieRent);
    }
  }

  const pLabor = Math.round(parseOptionalNonNegative(input.laborNet, 'Munkadíj', pMissing));
  const pShipping = Math.round(parseOptionalNonNegative(input.shippingNet, 'Szállítási díj', pMissing));
  const pOther = Math.round(parseOptionalNonNegative(input.damageOrOtherNet, 'Egyéb költség', pMissing));
  const pHasPrices = result.isReady && pMissing.length === 0;
  const pMaterialNet = pHasPrices ? pSheathingCost + pPropCost + pLumberCost + pTieCost : 0;
  const pOtherTotalNet = pHasPrices ? pShipping + pOther : 0;
  const pSubtotalNet = pHasPrices ? pMaterialNet + pLabor + pOtherTotalNet : 0;
  const pVatAmount = pHasPrices ? Math.round(pSubtotalNet * (vatRatePercent / 100)) : 0;
  const pTotalGross = pHasPrices ? pSubtotalNet + pVatAmount : 0;

  const purchase: FormworkModeSideResult = {
    hasRequiredPrices: pHasPrices,
    missingPriceLabels: pMissing,
    sheathingOrRentalCostNet: pHasPrices ? pSheathingCost : 0,
    propCostNet: pHasPrices ? pPropCost : 0,
    lumberCostNet: pHasPrices ? pLumberCost : 0,
    tieCostNet: pHasPrices ? pTieCost : 0,
    materialNet: pMaterialNet,
    laborNet: pHasPrices ? pLabor : 0,
    shippingNet: pHasPrices ? pShipping : 0,
    returnShippingNet: 0,
    cleaningNet: 0,
    damageOrOtherNet: pHasPrices ? pOther : 0,
    otherTotalNet: pOtherTotalNet,
    subtotalNet: pSubtotalNet,
    vatRatePercent,
    vatAmount: pVatAmount,
    totalGross: pTotalGross,
    depositNet: 0,
    billableDays: pDuration.billableDays,
    billableWeeks: pDuration.billableWeeks,
    excludedItems,
  };

  // --- RENTAL SIDE ---
  const rMissing: string[] = [];
  const rDuration = computeRentalDuration(rMissing);
  const rPrice = parsePositiveStrict(input.rentalPrice);
  if (rPrice === null) {
    const unitLabel =
      input.rentalUnit === 'per_panel_per_week'
        ? 'Ft/tábla/hét'
        : input.rentalUnit === 'per_m2_per_day'
          ? 'Ft/m²/nap'
          : 'Ft/tábla/nap';
    rMissing.push(`Zsalutábla bérleti díj (${unitLabel})`);
  }

  let rPanelRentalCost = 0;
  if (result.isReady && rPrice !== null && rDuration.billableDays > 0) {
    if (input.rentalUnit === 'per_panel_per_week') {
      rPanelRentalCost = Math.round(result.panelsToProcure * rDuration.billableWeeks * rPrice);
    } else if (input.rentalUnit === 'per_m2_per_day') {
      rPanelRentalCost = Math.round(result.grossSheathingAreaM2 * rDuration.billableDays * rPrice);
    } else {
      rPanelRentalCost = Math.round(result.panelsToProcure * rDuration.billableDays * rPrice);
    }
  }

  let rPropCost = 0;
  if (input.propsMode === 'rental') {
    const propRent = parsePositiveStrict(input.propRentalPricePerDay);
    if (propRent === null) rMissing.push('Támasz / dúc bérleti díj (Ft/db/nap)');
    else if (result.isReady && rDuration.billableDays > 0) {
      rPropCost = Math.round(Math.ceil(result.propCount / result.reuseCycles) * rDuration.billableDays * propRent);
    }
  } else if (input.propsMode === 'purchase') {
    const propPrice = parsePositiveStrict(input.propPurchasePricePerPiece);
    if (propPrice === null) rMissing.push('Támasz / dúc beszerzési ár (Ft/db)');
    else if (result.isReady) {
      rPropCost = Math.round(Math.ceil(result.propCount / result.reuseCycles) * propPrice);
    }
  }

  let rLumberCost = 0;
  if (input.lumberMode === 'rental') {
    const lumberRent = parsePositiveStrict(input.lumberRentalPricePerM3PerDay);
    if (lumberRent === null) rMissing.push('Zsaluzó faanyag bérleti díj (Ft/m³/nap)');
    else if (result.isReady && rDuration.billableDays > 0) {
      rLumberCost = Math.round(result.lumberVolumeM3 * rDuration.billableDays * lumberRent);
    }
  } else if (input.lumberMode === 'purchase') {
    const lumberPrice = parsePositiveStrict(input.lumberPurchasePricePerM3);
    if (lumberPrice === null) rMissing.push('Zsaluzó faanyag egységár (Ft/m³)');
    else if (result.isReady) {
      rLumberCost = Math.round(result.lumberVolumeM3 * lumberPrice);
    }
  }

  let rTieCost = 0;
  if (input.tiesMode === 'rental') {
    const tieRent = parsePositiveStrict(input.tieRentalPricePerPiecePerDay);
    if (tieRent === null) rMissing.push('Kötőelem bérleti díj (Ft/db/nap)');
    else if (result.isReady && rDuration.billableDays > 0) {
      rTieCost = Math.round(result.tieCount * rDuration.billableDays * tieRent);
    }
  } else if (input.tiesMode === 'purchase') {
    const tiePrice = parsePositiveStrict(input.tiePurchasePricePerPiece);
    if (tiePrice === null) rMissing.push('Kötőelem egységár (Ft/db)');
    else if (result.isReady) {
      rTieCost = Math.round(result.tieCount * tiePrice);
    }
  }

  const rLabor = Math.round(parseOptionalNonNegative(input.laborNet, 'Munkadíj', rMissing));
  const rShipping = Math.round(parseOptionalNonNegative(input.shippingNet, 'Kiszállítási díj', rMissing));
  const rReturnShipping = Math.round(parseOptionalNonNegative(input.returnShippingNet, 'Visszaszállítási díj', rMissing));
  const rCleaning = Math.round(parseOptionalNonNegative(input.cleaningNet, 'Tisztítási díj', rMissing));
  const rDamageOther = Math.round(parseOptionalNonNegative(input.damageOrOtherNet, 'Sérülési / egyéb díj', rMissing));
  const rDeposit = Math.round(parseOptionalNonNegative(input.depositNet, 'Kaució', rMissing));

  const rHasPrices = result.isReady && rMissing.length === 0;
  const rMaterialNet = rHasPrices ? rPanelRentalCost + rPropCost + rLumberCost + rTieCost : 0;
  const rOtherTotalNet = rHasPrices ? rShipping + rReturnShipping + rCleaning + rDamageOther : 0;
  const rSubtotalNet = rHasPrices ? rMaterialNet + rLabor + rOtherTotalNet : 0;
  const rVatAmount = rHasPrices ? Math.round(rSubtotalNet * (vatRatePercent / 100)) : 0;
  const rTotalGross = rHasPrices ? rSubtotalNet + rVatAmount : 0;

  const rental: FormworkModeSideResult = {
    hasRequiredPrices: rHasPrices,
    missingPriceLabels: rMissing,
    sheathingOrRentalCostNet: rHasPrices ? rPanelRentalCost : 0,
    propCostNet: rHasPrices ? rPropCost : 0,
    lumberCostNet: rHasPrices ? rLumberCost : 0,
    tieCostNet: rHasPrices ? rTieCost : 0,
    materialNet: rMaterialNet,
    laborNet: rHasPrices ? rLabor : 0,
    shippingNet: rHasPrices ? rShipping : 0,
    returnShippingNet: rHasPrices ? rReturnShipping : 0,
    cleaningNet: rHasPrices ? rCleaning : 0,
    damageOrOtherNet: rHasPrices ? rDamageOther : 0,
    otherTotalNet: rOtherTotalNet,
    subtotalNet: rSubtotalNet,
    vatRatePercent,
    vatAmount: rVatAmount,
    totalGross: rTotalGross,
    depositNet: rHasPrices ? rDeposit : 0,
    billableDays: rDuration.billableDays,
    billableWeeks: rDuration.billableWeeks,
    excludedItems,
  };

  const active = input.costMode === 'rental' ? rental : purchase;
  const isComparisonReady = purchase.hasRequiredPrices && rental.hasRequiredPrices;
  const differenceNet = isComparisonReady ? Math.abs(purchase.subtotalNet - rental.subtotalNet) : 0;
  const differenceGross = isComparisonReady ? Math.abs(purchase.totalGross - rental.totalGross) : 0;
  const lowerGrossOption = !isComparisonReady
    ? null
    : purchase.totalGross < rental.totalGross
      ? 'purchase'
      : rental.totalGross < purchase.totalGross
        ? 'rental'
        : 'equal';

  return {
    costMode: input.costMode,
    purchase,
    rental,
    active,
    isComparisonReady,
    differenceNet,
    differenceGross,
    lowerGrossOption,
  };
}

export interface ConcreteSiteMixCostInput {
  isReady: boolean;
  cementBags25kg: number;
  soderTons: number;
  cementPricePerBag: number | string | null | undefined;
  soderPricePerTonne: number | string | null | undefined;
}

export interface ConcreteSiteMixCostResult {
  cementPricePerBag: number | null;
  soderPricePerTonne: number | null;
  hasValidCementPrice: boolean;
  hasValidSoderPrice: boolean;
  hasValidPrices: boolean;
  cementCost: number | null;
  soderCost: number | null;
  siteMixMaterialCost: number | null;
}

/**
 * Validates and computes site-mixed concrete ingredient costs (cement + gravel).
 */
export function calculateConcreteSiteMixCosts(
  input: ConcreteSiteMixCostInput
): ConcreteSiteMixCostResult {
  const parsedCement = parseNumberValue(input.cementPricePerBag);
  const parsedSoder = parseNumberValue(input.soderPricePerTonne);

  const cementPricePerBag =
    parsedCement !== null && Number.isFinite(parsedCement) && parsedCement > 0
      ? parsedCement
      : null;
  const soderPricePerTonne =
    parsedSoder !== null && Number.isFinite(parsedSoder) && parsedSoder > 0
      ? parsedSoder
      : null;

  const hasValidCementPrice = cementPricePerBag !== null;
  const hasValidSoderPrice = soderPricePerTonne !== null;
  const hasValidPrices = input.isReady && hasValidCementPrice && hasValidSoderPrice;

  if (!input.isReady) {
    return {
      cementPricePerBag,
      soderPricePerTonne,
      hasValidCementPrice,
      hasValidSoderPrice,
      hasValidPrices: false,
      cementCost: null,
      soderCost: null,
      siteMixMaterialCost: null,
    };
  }

  const cementCost =
    cementPricePerBag !== null ? Math.round(input.cementBags25kg * cementPricePerBag) : null;
  const soderCost =
    soderPricePerTonne !== null ? Math.round(input.soderTons * soderPricePerTonne) : null;
  const siteMixMaterialCost =
    cementCost !== null && soderCost !== null ? cementCost + soderCost : null;

  return {
    cementPricePerBag,
    soderPricePerTonne,
    hasValidCementPrice,
    hasValidSoderPrice,
    hasValidPrices,
    cementCost,
    soderCost,
    siteMixMaterialCost,
  };
}
export interface TilingScreedCostResult {
  bagPrice: number | null;
  hasValidPrice: boolean;
  screedCostNet: number | null;
}

/**
 * Validates optional 25 kg screed bag price and computes net screed material cost.
 */
export function calculateTilingScreedCost(
  isReady: boolean,
  screedBags: number,
  screedBagPrice: number | string | null | undefined
): TilingScreedCostResult {
  const parsed = parseNumberValue(screedBagPrice);
  const bagPrice =
    parsed !== null && Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  const hasValidPrice = isReady && bagPrice !== null;
  const screedCostNet = hasValidPrice ? Math.round(screedBags * bagPrice) : null;
  return {
    bagPrice,
    hasValidPrice,
    screedCostNet,
  };
}

export type UnderfloorInsulationType = 'passive' | 'modern' | 'average' | 'old';
export type UnderfloorSpacingType = '10cm' | '15cm' | '20cm';

export interface UnderfloorCalculationInput {
  area: number | string;
  insulation: UnderfloorInsulationType;
  spacing: UnderfloorSpacingType;
  maxCircuit: number | string;
  screedThicknessCm: number | string;
}

export interface UnderfloorCalculationResult {
  isReady: boolean;
  heatLossKw: number;
  totalPipeM: number;
  circuits: number;
  avgCircuitM: number;
  screedM3: number;
  screedThicknessCm: number;
}

/**
 * Pure underfloor heating calculator with strict screed thickness validation.
 */
export function calculateUnderfloor(input: UnderfloorCalculationInput): UnderfloorCalculationResult {
  const area = parseNumberValue(input.area);
  const maxCircStr = typeof input.maxCircuit === 'string' ? input.maxCircuit.trim() : String(input.maxCircuit);
  const maxCirc = maxCircStr === '' ? 90 : parseNumberValue(input.maxCircuit);
  const thicknessCm = parseNumberValue(input.screedThicknessCm);

  if (
    area === null || area <= 0 ||
    maxCirc === null || maxCirc <= 0 ||
    thicknessCm === null || !Number.isFinite(thicknessCm) || thicknessCm <= 0 || thicknessCm > 50
  ) {
    return {
      isReady: false,
      heatLossKw: 0,
      totalPipeM: 0,
      circuits: 0,
      avgCircuitM: 0,
      screedM3: 0,
      screedThicknessCm: 0,
    };
  }

  const wPerM2 =
    input.insulation === 'passive' ? 35 :
    input.insulation === 'modern' ? 55 :
    input.insulation === 'average' ? 85 : 120;
  const heatLossKw = Math.round(((area * wPerM2) / 1000) * 10) / 10;

  const pipeMPerM2 =
    input.spacing === '10cm' ? 10 :
    input.spacing === '15cm' ? 6.7 : 5;
  const totalPipeM = Math.round(area * pipeMPerM2 * 1.08);

  const circuits = Math.ceil(totalPipeM / maxCirc);
  const avgCircuitM = circuits > 0 ? Math.round(totalPipeM / circuits) : 0;
  const screedM3 = Math.round(area * (thicknessCm / 100) * 10) / 10;

  return {
    isReady: true,
    heatLossKw,
    totalPipeM,
    circuits,
    avgCircuitM,
    screedM3,
    screedThicknessCm: thicknessCm,
  };
}

export interface PavingCalculationInput {
  area: number | string;
  perimeter: number | string;
  beddingThickness: number | string;
  pattern: 'straight' | 'diagonal';
  diagonalWastePercent: number;
  standardWastePercent: number;
  palletMode: PavingPalletMode;
  palletSizeM2: number | string;
}

export interface PavingCalculationResult {
  isReady: boolean;
  netArea: number;
  grossArea: number;
  pallets: number;
  informativePallets: number;
  palletSizeM2: number;
  procuredAreaM2: number;
  borderStones: number;
  borderConcreteM3: number;
  beddingM3: number;
  jointSandKg: number;
}

/**
 * Pure paving calculator with strict pallet capacity validation.
 */
export function calculatePaving(input: PavingCalculationInput): PavingCalculationResult {
  const area = parseNumberValue(input.area);
  const periStr = typeof input.perimeter === 'string' ? input.perimeter.trim() : String(input.perimeter);
  const peri = periStr === '' ? 0 : parseNumberValue(input.perimeter);
  const bedStr = typeof input.beddingThickness === 'string' ? input.beddingThickness.trim() : String(input.beddingThickness);
  const bedTh = bedStr === '' ? 4 : parseNumberValue(input.beddingThickness);
  const palletSizeM2 = parseNumberValue(input.palletSizeM2);

  if (
    area === null || area <= 0 ||
    peri === null || peri < 0 ||
    bedTh === null || bedTh < 0 ||
    palletSizeM2 === null || !Number.isFinite(palletSizeM2) || palletSizeM2 <= 0
  ) {
    return {
      isReady: false,
      netArea: 0,
      grossArea: 0,
      pallets: 0,
      informativePallets: 0,
      palletSizeM2: 0,
      procuredAreaM2: 0,
      borderStones: 0,
      borderConcreteM3: 0,
      beddingM3: 0,
      jointSandKg: 0,
    };
  }

  const wastePct = input.pattern === 'diagonal'
    ? input.diagonalWastePercent
    : input.standardWastePercent;
  const grossArea = Math.round(area * (1 + wastePct / 100) * 10) / 10;
  const pallets = Math.ceil(grossArea / palletSizeM2);
  const informativePallets = Math.round((grossArea / palletSizeM2) * 10) / 10;
  const procuredAreaM2 =
    input.palletMode === 'full_pallet'
      ? Math.round(pallets * palletSizeM2 * 10) / 10
      : grossArea;
  const borderStones = Math.ceil(peri * 1.05);
  const borderConcreteM3 = Math.round(peri * 0.05 * 1.10 * 100) / 100;
  const beddingM3 = Math.round(area * (bedTh / 100) * 1.25 * 10) / 10;
  const jointSandKg = Math.round(area * 3.5);

  return {
    isReady: true,
    netArea: Math.round(area * 10) / 10,
    grossArea,
    pallets,
    informativePallets,
    palletSizeM2,
    procuredAreaM2,
    borderStones,
    borderConcreteM3,
    beddingM3,
    jointSandKg,
  };
}

export type CalculatorTabId =
  | 'concrete'
  | 'masonry'
  | 'insulation'
  | 'tiling'
  | 'drywall'
  | 'roofing'
  | 'rafter'
  | 'cable'
  | 'paint'
  | 'paving'
  | 'earthwork'
  | 'underfloor';

export interface MaterialBreakdownRow {
  name: string;
  quantity: string;
  unit: string;
  unitPrice?: number;
  subtotal?: number;
  note?: string;
}

export interface ProcurementRow {
  name: string;
  neededText: string;
  packSizeText: string;
  orderCountText: string;
  unitPrice?: number;
  subtotal?: number;
}

export interface WasteSummary {
  netQuantity: number;
  wastePercent: number;
  grossQuantity: number;
  unit: string;
}

export interface CostBreakdown {
  hasPricing?: boolean;
  materialNet: number;
  machineryNet: number;
  laborNet: number;
  subtotalNet: number;
  vatRatePercent: number;
  vatAmount: number;
  totalGross: number;
}

export interface CalculatorExplanation {
  formula: string;
  steps: string[];
  note?: string;
}

export interface CalculatorReportData {
  title: string;
  inputsSummary: Array<{ label: string; value: string }>;
  wasteSummary?: WasteSummary;
  materialItems: MaterialBreakdownRow[];
  procurementItems: ProcurementRow[];
  costBreakdown: CostBreakdown;
  explanation: CalculatorExplanation;
}

export interface BuildCalculatorReportInput {
  activeTab: CalculatorTabId;
  hasPricing?: boolean;
  calcConfig: CalculatorConfig;
  costEstimate: {
    materialNet: number;
    machineryNet?: number;
    laborNet: number;
    subtotalNet: number;
    vatAmount: number;
    totalGross: number;
  };
  concrete: {
    shape: string;
    length: string;
    width: string;
    height: string;
    count: string;
    grade: string;
    wastePercent: number;
    netVol: number;
    grossVol: number;
    formArea: number;
    cementBags25kg: number;
    totalCementKg: number;
    soderTons: number;
    soderM3: number;
    waterLiters: number;
    rebarKg: number;
    procurementMode?: ConcreteProcurementMode;
    cementPricePerBag?: number | null;
    soderPricePerTonne?: number | null;
  };
  masonry: {
    brickName: string;
    length: string;
    height: string;
    deduction: string;
    wastePercent: number;
    netArea: number;
    grossPcs: number;
    pallets: number;
    mortarBags: number;
    zsalukoConcreteM3: number;
    isZsaluko: boolean;
    mortarName: string;
  };
  insulation: {
    baseName: string;
    matName: string;
    thicknessCm: string;
    grossArea: string;
    deduction: string;
    netArea: number;
    uValue: number;
    passesKNE: boolean;
    boardPcs: number;
    adhesiveBags: number;
    dowelPcs: number;
    meshM2: number;
    primerLiters: number;
  };
  tiling: {
    type: 'tile' | 'screed' | 'plaster';
    area: string;
    tileSize: string;
    thicknessMm: string;
    wastePercent: number;
    tilesM2: number;
    adhesiveBags: number;
    groutKg: number;
    screedBags: number;
    primerLiters: number;
    waterproofingKg: number;
    screedBagPrice?: number | null;
  };
  drywall: {
    typeLabel: string;
    boardNames: string;
    area: string;
    geometryMode?: DrywallGeometryMode;
    lengthM?: string;
    heightM?: string;
    boardCount: number;
    mainProfileFm: number;
    perimeterProfileFm: number;
    jointFillerKg: number;
    screwsPcs: number;
    tapeM: number;
    insulationM2: number;
  };
  roofing: {
    footprint: string;
    angle: string;
    tileTypeLabel: string;
    actualRoofArea: number;
    totalTiles: number;
    battenFm: number;
    counterBattenFm: number;
    membraneM2: number;
    ridgeTiles: number;
  };
  rafter: {
    span: string;
    angle: string;
    overhang: string;
    spacing: string;
    roofLength: string;
    sectionLabel: string;
    rafterLength: number;
    stdStockLength: number;
    totalRaftersBothSides: number;
    totalLumberMeters: number;
    totalLumberVolumeM3: number;
  };
  cable: {
    phase: '1phase' | '3phase';
    powerKw: string;
    lengthM: string;
    material: 'cu' | 'al';
    cosPhi: string;
    currentA: number;
    recommendedGauge: number;
    deltaV: number;
    deltaPercent: number;
    pricingMode?: CablePricingMode;
    customPricePerM?: number | null;
  };
  paint: {
    roomLength: string;
    roomWidth: string;
    roomHeight: string;
    openingArea: string;
    surfaceMode?: PaintSurfaceMode;
    coats: number;
    coverage: string;
    glettThickness: string;
    totalArea: number;
    paintLiters: number;
    cans14L: number;
    cans5L: number;
    cans25L: number;
    glettKg: number;
    glettBags: number;
  };
  paving: {
    area: string;
    perimeter: string;
    thickness: string;
    pattern: 'straight' | 'diagonal';
    beddingThickness: string;
    wastePercent: number;
    grossArea: number;
    pallets: number;
    palletMode?: PavingPalletMode;
    palletSizeM2?: number;
    procuredAreaM2?: number;
    informativePallets?: number;
    borderStones: number;
    borderConcreteM3: number;
    beddingM3: number;
    jointSandKg: number;
  };
  earthwork: {
    type: 'pit' | 'trench';
    length: string;
    width: string;
    depth: string;
    soilType: 'clay' | 'sand' | 'gravel';
    gravelBedThickness: string;
    bankM3: number;
    looseM3: number;
    truckLoads: number;
    gravelM3: number;
    gravelTonnes: number;
  };
  underfloor: {
    area: string;
    insulationLabel: string;
    spacing: string;
    maxCircuit: string;
    heatLossKw: number;
    totalPipeM: number;
    circuits: number;
    avgCircuitM: number;
    screedM3: number;
    screedThicknessCm?: number;
  };
}

export function buildCalculatorReport(input: BuildCalculatorReportInput): CalculatorReportData {
  let hasPricing = input.hasPricing ?? true;
  if (input.activeTab === 'concrete' && input.concrete.procurementMode === 'site_mix') {
    const siteMix = calculateConcreteSiteMixCosts({
      isReady: input.concrete.grossVol > 0,
      cementBags25kg: input.concrete.cementBags25kg,
      soderTons: input.concrete.soderTons,
      cementPricePerBag: input.concrete.cementPricePerBag,
      soderPricePerTonne: input.concrete.soderPricePerTonne,
    });
    if (!siteMix.hasValidPrices) {
      hasPricing = false;
    }
  }
  if (input.activeTab === 'tiling') {
    if (input.tiling.type === 'plaster') {
      hasPricing = false;
    } else if (input.tiling.type === 'screed') {
      const screedCost = calculateTilingScreedCost(
        input.tiling.screedBags > 0,
        input.tiling.screedBags,
        input.tiling.screedBagPrice
      );
      if (!screedCost.hasValidPrice) {
        hasPricing = false;
      }
    }
  }
  const report = buildCalculatorReportInner(input);
  if (hasPricing) {
    return report;
  }
  return {
    ...report,
    materialItems: report.materialItems.map((row) => ({
      ...row,
      unitPrice: undefined,
      subtotal: undefined,
    })),
    procurementItems: report.procurementItems.map((row) => ({
      ...row,
      unitPrice: undefined,
      subtotal: undefined,
    })),
    costBreakdown: {
      ...report.costBreakdown,
      hasPricing: false,
    },
  };
}

function buildCalculatorReportInner(input: BuildCalculatorReportInput): CalculatorReportData {
  const { activeTab, calcConfig, costEstimate, hasPricing = true } = input;
  const costBreakdown: CostBreakdown = {
    hasPricing,
    materialNet: costEstimate.materialNet,
    machineryNet: costEstimate.machineryNet ?? 0,
    laborNet: costEstimate.laborNet,
    subtotalNet: costEstimate.subtotalNet,
    vatRatePercent: calcConfig.vatRatePercent,
    vatAmount: costEstimate.vatAmount,
    totalGross: costEstimate.totalGross,
  };

  switch (activeTab) {
    case 'concrete': {
      const c = input.concrete;
      const procurementMode: ConcreteProcurementMode = c.procurementMode ?? 'ready_mix';
      if (procurementMode === 'site_mix') {
        const siteMix = calculateConcreteSiteMixCosts({
          isReady: c.grossVol > 0,
          cementBags25kg: c.cementBags25kg,
          soderTons: c.soderTons,
          cementPricePerBag: c.cementPricePerBag,
          soderPricePerTonne: c.soderPricePerTonne,
        });
        const missingPriceMsg =
          'A teljes helyszíni anyagköltséghez add meg a cement (Ft / 25 kg zsák) és a mosott sóder (Ft / tonna) egységárát.';
        return {
          title: 'Beton & Zsaluzat Kalkulátor',
          inputsSummary: [
            { label: 'Beszerzési mód', value: 'Helyszíni betonkeverés' },
            { label: 'Szerkezet típusa', value: c.shape },
            { label: 'Méretek (H × Sz × M)', value: `${c.length} × ${c.width} × ${c.height} m` },
            ...(c.count ? [{ label: 'Darabszám', value: `${c.count} db` }] : []),
            { label: 'Irányadó kategória', value: `${c.grade} (nem garantált szilárdsági osztály)` },
            { label: 'Veszteségi ráhagyás', value: `${c.wastePercent}%` },
          ],
          wasteSummary: {
            netQuantity: c.netVol,
            wastePercent: c.wastePercent,
            grossQuantity: c.grossVol,
            unit: 'm³',
          },
          materialItems: [
            {
              name: 'Cement (helyszíni keveréshez)',
              quantity: String(c.cementBags25kg),
              unit: 'zsák (25 kg)',
              note: `${c.totalCementKg} kg`,
              ...(siteMix.cementPricePerBag !== null && siteMix.cementCost !== null
                ? { unitPrice: siteMix.cementPricePerBag, subtotal: siteMix.cementCost }
                : {}),
            },
            {
              name: 'Mosott sóder (0-24)',
              quantity: String(c.soderTons),
              unit: 'tonna',
              note: `~${c.soderM3} m³`,
              ...(siteMix.soderPricePerTonne !== null && siteMix.soderCost !== null
                ? { unitPrice: siteMix.soderPricePerTonne, subtotal: siteMix.soderCost }
                : {}),
            },
            { name: 'Keverővíz', quantity: String(c.waterLiters), unit: 'liter' },
            { name: 'Becsült betonacél', quantity: String(c.rebarKg), unit: 'kg' },
            { name: 'Zsaluzási felület', quantity: String(c.formArea), unit: 'm²' },
          ],
          procurementItems: [
            {
              name: 'Cement (helyszíni keveréshez)',
              neededText: `${c.totalCementKg} kg`,
              packSizeText: '25 kg / zsák',
              orderCountText: `${c.cementBags25kg} zsák`,
              ...(siteMix.cementPricePerBag !== null && siteMix.cementCost !== null
                ? { unitPrice: siteMix.cementPricePerBag, subtotal: siteMix.cementCost }
                : {}),
            },
            {
              name: 'Mosott sóder (0-24)',
              neededText: `${c.soderTons} t`,
              packSizeText: 'tonna',
              orderCountText: `${c.soderTons} t (~${c.soderM3} m³)`,
              ...(siteMix.soderPricePerTonne !== null && siteMix.soderCost !== null
                ? { unitPrice: siteMix.soderPricePerTonne, subtotal: siteMix.soderCost }
                : {}),
            },
            {
              name: 'Keverővíz',
              neededText: `${c.waterLiters} liter`,
              packSizeText: 'liter',
              orderCountText: `${c.waterLiters} liter`,
            },
          ],
          costBreakdown,
          explanation: {
            formula: 'V_bruttó = V_nettó × (1 + r / 100)',
            steps: [
              `Nettó geometriai térfogat: ${c.netVol} m³.`,
              `Kivitelezési ráhagyás (+${c.wastePercent}%): bruttó betonigény = ${c.grossVol} m³.`,
              `Helyszíni keverési becslés (${c.grade} kategória): ${c.cementBags25kg} zsák cement (${c.totalCementKg} kg), ${c.soderTons} t mosott sóder (~${c.soderM3} m³), ${c.waterLiters} liter keverővíz.`,
              siteMix.siteMixMaterialCost !== null
                ? `Helyszíni anyagköltség (cement + sóder): ${siteMix.siteMixMaterialCost.toLocaleString('hu-HU')} Ft.`
                : missingPriceMsg,
            ],
            note: 'A feltüntetett anyagmennyiségek tájékoztató jellegű becslések. Nem minősülnek szabványos betonreceptúrának, és nem igazolják a megadott betonminőség vagy szerkezeti megfelelőség elérését.',
          },
        };
      }

      const concreteSubtotal = Math.round(c.grossVol * calcConfig.concretePricePerM3);
      return {
        title: 'Beton & Zsaluzat Kalkulátor',
        inputsSummary: [
          { label: 'Beszerzési mód', value: 'Transzportbeton' },
          { label: 'Szerkezet típusa', value: c.shape },
          { label: 'Méretek (H × Sz × M)', value: `${c.length} × ${c.width} × ${c.height} m` },
          ...(c.count ? [{ label: 'Darabszám', value: `${c.count} db` }] : []),
          { label: 'Betonminőség', value: c.grade },
          { label: 'Veszteségi ráhagyás', value: `${c.wastePercent}%` },
        ],
        wasteSummary: {
          netQuantity: c.netVol,
          wastePercent: c.wastePercent,
          grossQuantity: c.grossVol,
          unit: 'm³',
        },
        materialItems: [
          {
            name: `Transzportbeton (${c.grade})`,
            quantity: String(c.grossVol),
            unit: 'm³',
            unitPrice: calcConfig.concretePricePerM3,
            subtotal: concreteSubtotal,
          },
          { name: 'Becsült betonacél', quantity: String(c.rebarKg), unit: 'kg' },
          { name: 'Zsaluzási felület', quantity: String(c.formArea), unit: 'm²' },
        ],
        procurementItems: [
          {
            name: `Transzportbeton (${c.grade})`,
            neededText: `${c.grossVol} m³`,
            packSizeText: 'Mixer / m³',
            orderCountText: `${c.grossVol} m³`,
            unitPrice: calcConfig.concretePricePerM3,
            subtotal: concreteSubtotal,
          },
        ],
        costBreakdown,
        explanation: {
          formula: 'V_bruttó = V_nettó × (1 + r / 100)',
          steps: [
            `Nettó geometriai térfogat: ${c.netVol} m³.`,
            `Kivitelezési ráhagyás (+${c.wastePercent}%): bruttó betonigény = ${c.grossVol} m³.`,
            `Transzportbeton anyagköltség: ${c.grossVol} m³ × ${calcConfig.concretePricePerM3.toLocaleString('hu-HU')} Ft/m³ = ${concreteSubtotal.toLocaleString('hu-HU')} Ft.`,
          ],
        },
      };
    }

    case 'masonry': {
      const m = input.masonry;
      const mortarSub = m.isZsaluko
        ? Math.round(m.zsalukoConcreteM3 * calcConfig.concretePricePerM3)
        : Math.round(m.netArea * calcConfig.masonryMortarPricePerM2);
      const brickSub = Math.round(m.grossPcs * calcConfig.masonryBrickPricePerPiece);
      const netPcs = Math.round(m.grossPcs / (1 + m.wastePercent / 100));
      return {
        title: 'Falazóanyag & Habarcs Kalkulátor',
        inputsSummary: [
          { label: 'Falazóelem', value: m.brickName },
          { label: 'Fal mérete (H × M)', value: `${m.length} × ${m.height} m` },
          { label: 'Nyílászáró levonás', value: `${m.deduction || '0'} m²` },
          { label: 'Vágási veszteség', value: `${m.wastePercent}%` },
        ],
        wasteSummary: {
          netQuantity: netPcs,
          wastePercent: m.wastePercent,
          grossQuantity: m.grossPcs,
          unit: 'db',
        },
        materialItems: [
          {
            name: m.brickName,
            quantity: String(m.grossPcs),
            unit: 'db',
            unitPrice: calcConfig.masonryBrickPricePerPiece,
            subtotal: brickSub,
          },
          {
            name: m.isZsaluko ? 'Kiöntőbeton (zsalukőhöz)' : m.mortarName,
            quantity: m.isZsaluko ? String(m.zsalukoConcreteM3) : String(m.mortarBags),
            unit: m.isZsaluko ? 'm³' : 'zsák',
            unitPrice: m.isZsaluko ? calcConfig.concretePricePerM3 : calcConfig.masonryMortarPricePerM2,
            subtotal: mortarSub,
            note: `${m.netArea} m² nettó falfelületre`,
          },
        ],
        procurementItems: [
          {
            name: m.brickName,
            neededText: `${m.grossPcs} db`,
            packSizeText: 'raklapos kiszerelés',
            orderCountText: `${m.pallets} raklap (${m.grossPcs} db)`,
            unitPrice: calcConfig.masonryBrickPricePerPiece,
            subtotal: brickSub,
          },
          {
            name: m.isZsaluko ? 'Kiöntőbeton' : m.mortarName,
            neededText: m.isZsaluko ? `${m.zsalukoConcreteM3} m³` : `${m.mortarBags} zsák`,
            packSizeText: m.isZsaluko ? 'm³' : '25 kg / zsák',
            orderCountText: m.isZsaluko ? `${m.zsalukoConcreteM3} m³` : `${m.mortarBags} zsák`,
            ...(m.isZsaluko ? { unitPrice: calcConfig.concretePricePerM3 } : {}),
            subtotal: mortarSub,
          },
        ],
        costBreakdown,
        explanation: {
          formula: 'N_bruttó = ceil((A_nettó × db/m²) × (1 + r / 100))',
          steps: [
            `Nettó falfelület (nyílászárókkal csökkentve): ${m.netArea} m².`,
            `Szükséges falazóelem +${m.wastePercent}% vágási veszteséggel: ${m.grossPcs} db (${m.pallets} raklap).`,
            `Kötőanyag igény: ${m.isZsaluko ? `${m.zsalukoConcreteM3} m³ kiöntőbeton` : `${m.mortarBags} zsák`}.`,
          ],
        },
      };
    }

    case 'insulation': {
      const ins = input.insulation;
      const boardGrossM2 = Math.round(ins.boardPcs * 0.5 * 100) / 100;
      const boardSub = Math.round(boardGrossM2 * calcConfig.insulationPricePerM2);
      return {
        title: 'Hőszigetelés & U-érték Kalkulátor',
        inputsSummary: [
          { label: 'Meglévő falazat', value: ins.baseName },
          { label: 'Szigetelőanyag', value: `${ins.matName} (${ins.thicknessCm} cm)` },
          { label: 'Bruttó felület', value: `${ins.grossArea} m²` },
          { label: 'Nyílászáró levonás', value: `${ins.deduction || '0'} m²` },
        ],
        materialItems: [
          {
            name: 'Hőszigetelő táblák',
            quantity: String(boardGrossM2),
            unit: 'm²',
            unitPrice: calcConfig.insulationPricePerM2,
            subtotal: boardSub,
            note: `${ins.matName} (${ins.thicknessCm} cm) — ${ins.boardPcs} db (0,5 m²/db)`,
          },
          { name: 'Üvegszövet háló (+10% átfedés)', quantity: String(ins.meshM2), unit: 'm²' },
          { name: 'Ragasztó- és beágyazó habarcs', quantity: String(ins.adhesiveBags), unit: 'zsák', note: '25 kg/zsák' },
          { name: 'Homlokzati dűbel', quantity: String(ins.dowelPcs), unit: 'db', note: '6 db/m²' },
          { name: 'Vakolatalapozó', quantity: String(ins.primerLiters), unit: 'liter' },
        ],
        procurementItems: [
          {
            name: 'Hőszigetelő táblák',
            neededText: `${boardGrossM2} m² (${ins.boardPcs} db)`,
            packSizeText: '0,5 m² / tábla',
            orderCountText: `${ins.boardPcs} db`,
            unitPrice: calcConfig.insulationPricePerM2,
            subtotal: boardSub,
          },
          { name: 'Üvegszövet háló (+10% átfedés)', neededText: `${ins.meshM2} m²`, packSizeText: 'm²', orderCountText: `${ins.meshM2} m²` },
          { name: 'Ragasztóhabarcs', neededText: `${ins.adhesiveBags} zsák`, packSizeText: '25 kg / zsák', orderCountText: `${ins.adhesiveBags} zsák` },
          { name: 'Dűbel', neededText: `${ins.dowelPcs} db`, packSizeText: 'db', orderCountText: `${ins.dowelPcs} db` },
        ],
        costBreakdown,
        explanation: {
          formula: 'U = 1 / (R_fal + d / λ + 0,17)',
          steps: [
            `Nettó szigetelendő felület: ${ins.netArea} m².`,
            `Számított hőátbocsátási tényező: U = ${ins.uValue} W/m²K (${ins.passesKNE ? 'megfelel <= 0,24' : 'vastagabb szigetelés javasolt'}).`,
            `Hőszigetelő táblák beszerzési felülete (${ins.boardPcs} db × 0,5 m²): ${boardGrossM2} m² × ${calcConfig.insulationPricePerM2.toLocaleString('hu-HU')} Ft/m² = ${boardSub.toLocaleString('hu-HU')} Ft.`,
          ],
          note: 'A megadott Ft/m² egységár kizárólag a hőszigetelő táblák költségét tartalmazza; a ragasztó, dübel, üvegszövet háló és alapozó ára nincs benne a végösszegben.',
        },
      };
    }

    case 'tiling': {
      const t = input.tiling;
      const areaNum = Number(t.area) || 0;
      if (t.type === 'tile') {
        const tileSub = Math.round(t.tilesM2 * calcConfig.tilingTilePricePerM2);
        const adhSub = Math.round(t.adhesiveBags * 25 * calcConfig.tilingAdhesivePricePerKg);
        return {
          title: 'Vakolat, Esztrich & Burkolat Kalkulátor',
          inputsSummary: [
            { label: 'Munkafolyamat', value: `Hidegburkolás (${t.tileSize} cm)` },
            { label: 'Nettó felület', value: `${t.area} m²` },
            { label: 'Ráhagyás', value: `${t.wastePercent}%` },
          ],
          wasteSummary: {
            netQuantity: areaNum,
            wastePercent: t.wastePercent,
            grossQuantity: t.tilesM2,
            unit: 'm²',
          },
          materialItems: [
            { name: `Burkolólap (${t.tileSize} cm)`, quantity: String(t.tilesM2), unit: 'm²', unitPrice: calcConfig.tilingTilePricePerM2, subtotal: tileSub },
            { name: 'Csemperagasztó (25 kg/zsák)', quantity: String(t.adhesiveBags * 25), unit: 'kg', unitPrice: calcConfig.tilingAdhesivePricePerKg, subtotal: adhSub, note: `${t.adhesiveBags} zsák` },
            { name: 'Kenhető vízszigetelés', quantity: String(t.waterproofingKg), unit: 'kg' },
            { name: 'Fugázó anyag', quantity: String(t.groutKg), unit: 'kg' },
            { name: 'Mélyalapozó', quantity: String(t.primerLiters), unit: 'liter' },
          ],
          procurementItems: [
            { name: `Burkolólap (${t.tileSize} cm)`, neededText: `${t.tilesM2} m²`, packSizeText: 'm²', orderCountText: `${t.tilesM2} m²`, unitPrice: calcConfig.tilingTilePricePerM2, subtotal: tileSub },
            { name: 'Csemperagasztó', neededText: `${t.adhesiveBags * 25} kg`, packSizeText: '25 kg / zsák', orderCountText: `${t.adhesiveBags} zsák`, unitPrice: calcConfig.tilingAdhesivePricePerKg, subtotal: adhSub },
            { name: 'Fugázó + Vízszigetelés', neededText: `${t.groutKg} kg + ${t.waterproofingKg} kg`, packSizeText: 'kg', orderCountText: `${t.groutKg + t.waterproofingKg} kg` },
          ],
          costBreakdown,
          explanation: {
            formula: 'A_bruttó = ceil(A_nettó × (1 + r / 100))',
            steps: [
              `Nettó burkolandó felület: ${areaNum} m², +${t.wastePercent}% vágási veszteséggel = ${t.tilesM2} m².`,
              `Ragasztószükséglet (${t.tileSize}): ${t.adhesiveBags} zsák (${t.adhesiveBags * 25} kg).`,
            ],
            note: 'Részleges költségbecslés: a végösszeg csak a burkolólap és a csemperagasztó árát tartalmazza; a fugázó, a kenhető vízszigetelés és a mélyalapozó költsége nincs benne.',
          },
        };
      }

      if (t.type === 'screed') {
        const screedCost = calculateTilingScreedCost(
          t.screedBags > 0,
          t.screedBags,
          t.screedBagPrice
        );
        return {
          title: 'Vakolat, Esztrich & Burkolat Kalkulátor',
          inputsSummary: [
            { label: 'Munkafolyamat', value: 'Aljzatbeton / Esztrich terítés' },
            { label: 'Nettó felület', value: `${t.area} m²` },
            { label: 'Rétegvastagság', value: `${t.thicknessMm} mm` },
            { label: 'Anyagveszteség / ráhagyás', value: `${t.wastePercent}%` },
          ],
          materialItems: [
            {
              name: 'Szárazesztrich (25 kg/zsák)',
              quantity: String(t.screedBags),
              unit: 'zsák',
              note: '25 kg / zsák',
              ...(screedCost.hasValidPrice && screedCost.bagPrice !== null && screedCost.screedCostNet !== null
                ? { unitPrice: screedCost.bagPrice, subtotal: screedCost.screedCostNet }
                : {}),
            },
            { name: 'Mélyalapozó', quantity: String(t.primerLiters), unit: 'liter' },
          ],
          procurementItems: [
            {
              name: 'Szárazesztrich',
              neededText: `${t.screedBags * 25} kg`,
              packSizeText: '25 kg / zsák',
              orderCountText: `${t.screedBags} zsák`,
              ...(screedCost.hasValidPrice && screedCost.bagPrice !== null && screedCost.screedCostNet !== null
                ? { unitPrice: screedCost.bagPrice, subtotal: screedCost.screedCostNet }
                : {}),
            },
          ],
          costBreakdown: {
            ...costBreakdown,
            hasPricing: screedCost.hasValidPrice && costBreakdown.hasPricing,
          },
          explanation: {
            formula: 'Zsák = ceil((A × d_cm × 19 × (1 + r/100)) / 25)',
            steps: [
              `Felület: ${areaNum} m², rétegvastagság: ${t.thicknessMm} mm, anyagveszteség: ${t.wastePercent}%.`,
              `Szárazanyag-szükséglet: ${t.screedBags} zsák (25 kg/zsák).`,
              screedCost.hasValidPrice && screedCost.bagPrice !== null && screedCost.screedCostNet !== null
                ? `Esztrich anyagköltség: ${t.screedBags} zsák × ${screedCost.bagPrice.toLocaleString('hu-HU')} Ft/zsák = ${screedCost.screedCostNet.toLocaleString('hu-HU')} Ft.`
                : 'Árbevitel szükséges: opcionális 25 kg-os zsákár megadása esetén az esztrich anyagköltsége is kiszámítható.',
            ],
          },
        };
      }

      return {
        title: 'Vakolat, Esztrich & Burkolat Kalkulátor',
        inputsSummary: [
          { label: 'Munkafolyamat', value: 'Belső / Külső Vakolás (általános becslés)' },
          { label: 'Nettó felület', value: `${t.area} m²` },
          { label: 'Rétegvastagság', value: `${t.thicknessMm} mm` },
          { label: 'Anyagveszteség / ráhagyás', value: `${t.wastePercent}%` },
        ],
        materialItems: [
          { name: 'Szárazhabarcs / Vakolat (becslés)', quantity: String(t.screedBags), unit: 'zsák', note: '25 kg / zsák' },
          { name: 'Mélyalapozó', quantity: String(t.primerLiters), unit: 'liter' },
        ],
        procurementItems: [
          { name: 'Szárazhabarcs / Vakolat (becslés)', neededText: `${t.screedBags * 25} kg`, packSizeText: '25 kg / zsák', orderCountText: `${t.screedBags} zsák` },
        ],
        costBreakdown: {
          ...costBreakdown,
          hasPricing: false,
        },
        explanation: {
          formula: 'Zsák = ceil((A × d_cm × 19 × (1 + r/100)) / 25)',
          steps: [
            `Felület: ${areaNum} m², rétegvastagság: ${t.thicknessMm} mm, anyagveszteség: ${t.wastePercent}%.`,
            `Szárazanyag-szükséglet: ${t.screedBags} zsák (25 kg/zsák).`,
          ],
          note: 'Általános mennyiségi becslés (19 kg/m²/cm). A részletes, gyártói adatlap szerinti anyagnormákra (kg/m²/mm) épülő vakolási számítás és teljes árkalkuláció a dedikált Vakolás kalkulátorban érhető el.',
        },
      };
    }

    case 'drywall': {
      const d = input.drywall;
      const geometryMode: DrywallGeometryMode = d.geometryMode ?? 'area_estimate';
      const geometryModeLabel =
        geometryMode === 'dimensions' && d.lengthM && d.heightM
          ? `Pontos méretek (${d.lengthM} × ${d.heightM} m)`
          : 'Terület alapú becslés';
      const boardSub = Math.round(d.boardCount * 2.4 * calcConfig.drywallBoardPricePerM2);
      return {
        title: 'Gipszkarton Kalkulátor',
        inputsSummary: [
          { label: 'Szerkezet', value: d.typeLabel },
          { label: 'Lap típusa', value: d.boardNames },
          { label: 'Számítási mód', value: geometryModeLabel },
          { label: 'Felület', value: `${d.area} m²` },
        ],
        materialItems: [
          { name: d.boardNames, quantity: String(d.boardCount), unit: 'tábla', unitPrice: calcConfig.drywallBoardPricePerM2, subtotal: boardSub, note: `${(d.boardCount * 2.4).toFixed(1)} m² (2,4 m²/tábla)` },
          { name: 'CW / CD főprofil', quantity: String(d.mainProfileFm), unit: 'fm' },
          { name: 'UW / UD keretprofil', quantity: String(d.perimeterProfileFm), unit: 'fm' },
          { name: 'Hézagoló gipsz', quantity: String(d.jointFillerKg), unit: 'kg' },
          { name: 'Gyorsépítő csavar', quantity: String(d.screwsPcs), unit: 'db' },
          { name: 'Üvegszövet hézagerősítő szalag', quantity: String(d.tapeM), unit: 'fm' },
          { name: 'Hang- és hőszigetelő gyapot', quantity: String(d.insulationM2), unit: 'm²' },
        ],
        procurementItems: [
          { name: d.boardNames, neededText: `${(d.boardCount * 2.4).toFixed(1)} m²`, packSizeText: '2,4 m² / tábla (120×200 cm)', orderCountText: `${d.boardCount} tábla`, unitPrice: calcConfig.drywallBoardPricePerM2, subtotal: boardSub },
          { name: 'Profilok (CW/CD + UW/UD)', neededText: `${d.mainProfileFm + d.perimeterProfileFm} fm`, packSizeText: 'folyóméter', orderCountText: `${d.mainProfileFm + d.perimeterProfileFm} fm` },
          { name: 'Gyorsépítő csavar', neededText: `${d.screwsPcs} db`, packSizeText: 'db', orderCountText: `${d.screwsPcs} db` },
        ],
        costBreakdown,
        explanation: {
          formula: 'Tábla = ceil((A × rétegszám × 1,05) / 2,4)',
          steps: [
            `A 120×200 cm-es táblaméret (2,4 m²) és 5% vágási ráhagyás alapján (${geometryModeLabel}): ${d.boardCount} tábla.`,
            `Tartóváz: ${d.mainProfileFm} fm főprofil + ${d.perimeterProfileFm} fm keretprofil.`,
          ],
        },
      };
    }

    case 'roofing': {
      const r = input.roofing;
      const roofSub = Math.round(r.actualRoofArea * calcConfig.roofingTilePricePerM2);
      return {
        title: 'Tetőfedés & Cserép Kalkulátor',
        inputsSummary: [
          { label: 'Alaprajzi fedett terület', value: `${r.footprint} m²` },
          { label: 'Tető hajlásszöge', value: `${r.angle}°` },
          { label: 'Fedőanyag', value: r.tileTypeLabel },
        ],
        materialItems: [
          { name: r.tileTypeLabel, quantity: String(r.totalTiles), unit: 'db', unitPrice: calcConfig.roofingTilePricePerM2, subtotal: roofSub, note: `${r.actualRoofArea} m² tetőfelületre` },
          { name: 'Tetőléc (3×5 cm)', quantity: String(r.battenFm), unit: 'fm' },
          { name: 'Ellenléc (5×5 cm)', quantity: String(r.counterBattenFm), unit: 'fm' },
          { name: 'Páraáteresztő tetőfólia', quantity: String(r.membraneM2), unit: 'm²', note: '15% átfedéssel' },
          { name: 'Gerinccserép', quantity: String(r.ridgeTiles), unit: 'db' },
        ],
        procurementItems: [
          { name: r.tileTypeLabel, neededText: `${r.actualRoofArea} m² (${r.totalTiles} db)`, packSizeText: 'db / m²', orderCountText: `${r.totalTiles} db`, unitPrice: calcConfig.roofingTilePricePerM2, subtotal: roofSub },
          { name: 'Tetőfólia', neededText: `${r.membraneM2} m²`, packSizeText: 'm²', orderCountText: `${r.membraneM2} m²` },
          { name: 'Lécezés (tető + ellenléc)', neededText: `${r.battenFm + r.counterBattenFm} fm`, packSizeText: 'fm', orderCountText: `${r.battenFm + r.counterBattenFm} fm` },
        ],
        costBreakdown,
        explanation: {
          formula: 'A_tető = A_alap × (1 / cos(α)) × 1,10',
          steps: [
            `A ${r.angle}° hajlásszög miatti felületszorzóval számított tetőfelület (10% eresz/túlnyúlás): ${r.actualRoofArea} m².`,
            `Fedőanyag +6% vágási ráhagyással: ${r.totalTiles} db.`,
          ],
        },
      };
    }

    case 'rafter': {
      const rf = input.rafter;
      const woodSub = Math.round(rf.totalLumberVolumeM3 * calcConfig.rafterLumberPricePerM3);
      return {
        title: 'Szarufahossz & Faanyag Kalkulátor',
        inputsSummary: [
          { label: 'Fél-fesztávolság (L_v)', value: `${rf.span} m` },
          { label: 'Hajlásszög (α)', value: `${rf.angle}°` },
          { label: 'Eresz túlnyúlás', value: `${rf.overhang || '0'} m` },
          { label: 'Szarufa keresztmetszet', value: rf.sectionLabel },
          { label: 'Kiosztás / Tetőhossz', value: `${rf.spacing} cm / ${rf.roofLength || '—'} m` },
        ],
        materialItems: [
          {
            name: `Fűrészáru (${rf.sectionLabel})`,
            quantity: String(rf.totalLumberVolumeM3),
            unit: 'm³',
            unitPrice: calcConfig.rafterLumberPricePerM3,
            subtotal: woodSub,
            note: `${rf.totalRaftersBothSides} db × ${rf.stdStockLength} m (${rf.totalLumberMeters} fm)`,
          },
        ],
        procurementItems: [
          {
            name: `Szarufa (${rf.sectionLabel}, ${rf.stdStockLength} m-es szál)`,
            neededText: `${rf.rafterLength} m / szarufa`,
            packSizeText: `${rf.stdStockLength} m / szál`,
            orderCountText: `${rf.totalRaftersBothSides} szál (${rf.totalLumberVolumeM3} m³)`,
            unitPrice: calcConfig.rafterLumberPricePerM3,
            subtotal: woodSub,
          },
        ],
        costBreakdown,
        explanation: {
          formula: 'L_szarufa = (L_v + L_eresz) / cos(α)',
          steps: [
            `Egy szarufa elméleti hossza: ${rf.rafterLength} m → rendelendő szabvány szálhossz: ${rf.stdStockLength} m.`,
            `Két tetősíkra összesen: ${rf.totalRaftersBothSides} szál = ${rf.totalLumberMeters} fm (${rf.totalLumberVolumeM3} m³).`,
          ],
        },
      };
    }

    case 'cable': {
      const cb = input.cable;
      const len = Number(cb.lengthM) || 0;
      const pricingMode: CablePricingMode = cb.pricingMode ?? 'one_time_gauge';
      const customPerM = cb.customPricePerM ?? null;

      let cableSub = 0;
      let unitPrice: number | undefined;
      let pricingModeLabel = 'Egyszeri keresztmetszeti felár (Ft/mm²)';
      let note = '';
      let modeHasValidPrices = false;

      if (pricingMode === 'custom_per_meter') {
        pricingModeLabel = 'Egyedi folyóméterár (Ft/m)';
        modeHasValidPrices = customPerM !== null && Number.isFinite(customPerM) && customPerM > 0;
        if (modeHasValidPrices && customPerM !== null) {
          cableSub = Math.round(len * customPerM);
          unitPrice = Math.round(customPerM);
          note = `Egyedi folyóméterár: ${customPerM} Ft/m`;
        } else {
          note = 'Egyedi folyóméterár (Ft/m) nincs megadva';
        }
      } else if (pricingMode === 'per_meter_gauge') {
        pricingModeLabel = 'Méterenkénti keresztmetszeti felár (Ft/m/mm²)';
        modeHasValidPrices =
          Number.isFinite(calcConfig.cableBasePricePerM) &&
          calcConfig.cableBasePricePerM > 0 &&
          Number.isFinite(calcConfig.cableGaugePricePerMm2) &&
          calcConfig.cableGaugePricePerMm2 > 0;
        const effectivePerM = calcConfig.cableBasePricePerM + cb.recommendedGauge * calcConfig.cableGaugePricePerMm2;
        cableSub = modeHasValidPrices ? Math.round(len * effectivePerM) : 0;
        unitPrice = modeHasValidPrices ? Math.round(effectivePerM) : undefined;
        note = `Méterenkénti felár: ${calcConfig.cableBasePricePerM} Ft/m + ${cb.recommendedGauge} mm² × ${calcConfig.cableGaugePricePerMm2} Ft/m/mm²`;
      } else {
        modeHasValidPrices =
          Number.isFinite(calcConfig.cableBasePricePerM) &&
          calcConfig.cableBasePricePerM > 0 &&
          Number.isFinite(calcConfig.cableGaugePricePerMm2) &&
          calcConfig.cableGaugePricePerMm2 > 0;
        cableSub = modeHasValidPrices
          ? Math.round(len * calcConfig.cableBasePricePerM + cb.recommendedGauge * calcConfig.cableGaugePricePerMm2)
          : 0;
        note = `Egyszeri felár: ${calcConfig.cableBasePricePerM} Ft/m + ${cb.recommendedGauge} mm² × ${calcConfig.cableGaugePricePerMm2} Ft/mm²`;
      }

      const effectiveHasPricing = hasPricing && modeHasValidPrices;

      return {
        title: 'Kábelméretezés & Feszültségesés',
        inputsSummary: [
          { label: 'Hálózat', value: cb.phase === '1phase' ? '1 fázis (230V)' : '3 fázis (400V)' },
          { label: 'Vezető anyaga', value: cb.material === 'cu' ? 'Réz (Cu)' : 'Alumínium (Al)' },
          { label: 'Teljesítmény / Hossz', value: `${cb.powerKw} kW / ${cb.lengthM} m` },
          { label: 'cos φ', value: cb.cosPhi },
          { label: 'Árazási mód', value: pricingModeLabel },
        ],
        materialItems: [
          {
            name: `${cb.material === 'cu' ? 'Réz (Cu)' : 'Alumínium (Al)'} kábel (${cb.recommendedGauge} mm²)`,
            quantity: String(len),
            unit: 'm',
            ...(effectiveHasPricing && unitPrice !== undefined ? { unitPrice } : {}),
            ...(effectiveHasPricing ? { subtotal: cableSub } : {}),
            note,
          },
        ],
        procurementItems: [
          {
            name: `Kábel ${cb.recommendedGauge} mm² (${cb.material.toUpperCase()})`,
            neededText: `${len} m`,
            packSizeText: 'folyóméter',
            orderCountText: `${len} m`,
            ...(effectiveHasPricing && unitPrice !== undefined ? { unitPrice } : {}),
            ...(effectiveHasPricing ? { subtotal: cableSub } : {}),
          },
        ],
        costBreakdown: {
          ...costBreakdown,
          hasPricing: effectiveHasPricing,
        },
        explanation: {
          formula: cb.phase === '1phase' ? 'ΔU = (2 × L × I) / (σ × A)' : 'ΔU = (√3 × L × I × cos φ) / (σ × A)',
          steps: [
            `Üzemi áramerősség: ${cb.currentA} A.`,
            `Ajánlott legkisebb szabványos keresztmetszet (ΔU ≤ 2,5% és terhelhetőség alapján): ${cb.recommendedGauge} mm².`,
            `Számított feszültségesés: ${cb.deltaV} V (${cb.deltaPercent}%).`,
          ],
          note: 'Figyelem: tájékoztató előméretezés! A végleges kábeltípust, biztosítékot és fektetési módot regisztrált villanyszerelő / tervező köteles ellenőrizni az MSZ HD 60364 szerint.',
        },
      };
    }

    case 'paint': {
      const p = input.paint;
      const surfaceMode: PaintSurfaceMode = p.surfaceMode ?? 'walls_and_ceiling';
      const surfaceModeLabel = surfaceMode === 'walls_only' ? 'Csak oldalfalak' : 'Falak és mennyezet';
      const paintSub = Math.round(p.paintLiters * calcConfig.paintPricePerLiter);
      const puttySub = Math.round(p.glettBags * calcConfig.puttyBagPrice);
      const canText = [
        p.cans14L > 0 ? `${p.cans14L}×14L` : '',
        p.cans5L > 0 ? `${p.cans5L}×5L` : '',
        p.cans25L > 0 ? `${p.cans25L}×2.5L` : '',
      ].filter(Boolean).join(' + ') || '1×2.5L';
      return {
        title: 'Festés & Glettelés Kalkulátor',
        inputsSummary: [
          { label: 'Helyiség (H × Sz × M)', value: `${p.roomLength} × ${p.roomWidth} × ${p.roomHeight} m` },
          { label: 'Nyílászáró levonás', value: `${p.openingArea} m²` },
          { label: 'Felület típusa', value: surfaceModeLabel },
          { label: 'Rétegszám / Kiadósság', value: `${p.coats} réteg / ${p.coverage} m²/L` },
          { label: 'Glett vastagság', value: `${p.glettThickness} mm` },
        ],
        materialItems: [
          {
            name: surfaceMode === 'walls_only' ? `Beltéri falfesték (csak oldalfalak, ${p.coats} réteg, +10%)` : `Beltéri falfesték (${p.coats} réteg, +10%)`,
            quantity: String(p.paintLiters),
            unit: 'liter',
            unitPrice: calcConfig.paintPricePerLiter,
            subtotal: paintSub,
          },
          { name: `Glettelő anyag (${p.glettThickness} mm, +8%)`, quantity: String(p.glettBags), unit: 'zsák', unitPrice: calcConfig.puttyBagPrice, subtotal: puttySub, note: `${p.glettKg} kg (25 kg/zsák)` },
        ],
        procurementItems: [
          { name: 'Beltéri falfesték', neededText: `${p.paintLiters} liter`, packSizeText: '14L / 5L / 2,5L vödör', orderCountText: canText, unitPrice: calcConfig.paintPricePerLiter, subtotal: paintSub },
          { name: 'Glettelő anyag', neededText: `${p.glettKg} kg`, packSizeText: '25 kg / zsák', orderCountText: `${p.glettBags} zsák`, unitPrice: calcConfig.puttyBagPrice, subtotal: puttySub },
        ],
        costBreakdown,
        explanation: {
          formula: 'Festék (L) = ((A_össz × réteg) / kiadósság) × 1,10',
          steps: [
            `Összes festendő felület (${surfaceModeLabel.toLowerCase()}): ${p.totalArea} m².`,
            `Szükséges festékmennyiség (+10% ráhagyással): ${p.paintLiters} liter (${canText}).`,
            `Glettszükséglet (+8% ráhagyással): ${p.glettKg} kg (${p.glettBags} zsák).`,
          ],
        },
      };
    }

    case 'paving': {
      const pv = input.paving;
      const areaNum = Number(pv.area) || 0;
      const palletMode: PavingPalletMode = pv.palletMode ?? 'full_pallet';
      const palletSizeM2 =
        pv.palletSizeM2 !== undefined && Number.isFinite(pv.palletSizeM2) && pv.palletSizeM2 > 0
          ? pv.palletSizeM2
          : 10;
      const pallets =
        pv.grossArea > 0
          ? Math.ceil(pv.grossArea / palletSizeM2)
          : pv.pallets;
      const procuredAreaM2 =
        palletMode === 'full_pallet'
          ? Math.round(pallets * palletSizeM2 * 10) / 10
          : pv.grossArea;
      const informativePallets = Math.round((pv.grossArea / palletSizeM2) * 10) / 10;
      const modeLabel =
        palletMode === 'full_pallet' ? 'Teljes raklapos beszerzés' : 'Egyedi mennyiségi beszerzés';
      const stoneSub = Math.round(procuredAreaM2 * calcConfig.pavingStonePricePerM2);
      const borderSub = Math.round(pv.borderStones * calcConfig.pavingBorderPricePerPiece);
      const bedSub = Math.round(pv.beddingM3 * calcConfig.pavingBeddingPricePerM3);
      return {
        title: 'Térkövezés & Szegélykő Kalkulátor',
        inputsSummary: [
          { label: 'Nettó terület / Kerület', value: `${pv.area} m² / ${pv.perimeter} fm` },
          { label: 'Vastagság / Kötés', value: `${pv.thickness}, ${pv.pattern === 'diagonal' ? 'átlós' : 'normál'}` },
          { label: 'Ágyazat vastagság', value: `${pv.beddingThickness} cm` },
          { label: 'Vágási ráhagyás', value: `${pv.wastePercent}%` },
          { label: 'Beszerzési mód', value: modeLabel },
          { label: 'Raklapkapacitás', value: `${palletSizeM2} m²/raklap` },
        ],
        wasteSummary: {
          netQuantity: areaNum,
          wastePercent: pv.wastePercent,
          grossQuantity: pv.grossArea,
          unit: 'm²',
        },
        materialItems: [
          {
            name: `Térkő (${pv.thickness})`,
            quantity: String(procuredAreaM2),
            unit: 'm²',
            unitPrice: calcConfig.pavingStonePricePerM2,
            subtotal: stoneSub,
            note:
              palletMode === 'full_pallet'
                ? `Veszteséggel: ${pv.grossArea} m² → ${pallets} teljes raklap`
                : `Veszteséggel: ${pv.grossArea} m² (tájékoztató: ~${informativePallets} raklap)`,
          },
          { name: 'Kerti szegélykő (1 m/db)', quantity: String(pv.borderStones), unit: 'db', unitPrice: calcConfig.pavingBorderPricePerPiece, subtotal: borderSub },
          { name: 'Zúzottkő ágyazat (0/4 murva)', quantity: String(pv.beddingM3), unit: 'm³', unitPrice: calcConfig.pavingBeddingPricePerM3, subtotal: bedSub },
          { name: 'Szegély-beton (C16)', quantity: String(pv.borderConcreteM3), unit: 'm³' },
          { name: 'Kvarchomok (fugázáshoz)', quantity: String(pv.jointSandKg), unit: 'kg' },
        ],
        procurementItems: [
          {
            name: `Térkő (${pv.thickness})`,
            neededText: `${pv.grossArea} m²`,
            packSizeText: `${palletSizeM2} m² / raklap`,
            orderCountText:
              palletMode === 'full_pallet'
                ? `${pallets} raklap (${procuredAreaM2} m²)`
                : `${procuredAreaM2} m² (tájékoztató: ~${informativePallets} raklap)`,
            unitPrice: calcConfig.pavingStonePricePerM2,
            subtotal: stoneSub,
          },
          { name: 'Szegélykő', neededText: `${pv.borderStones} db`, packSizeText: 'db (1 fm)', orderCountText: `${pv.borderStones} db`, unitPrice: calcConfig.pavingBorderPricePerPiece, subtotal: borderSub },
          { name: 'Ágyazó murva', neededText: `${pv.beddingM3} m³`, packSizeText: 'm³', orderCountText: `${pv.beddingM3} m³`, unitPrice: calcConfig.pavingBeddingPricePerM3, subtotal: bedSub },
        ],
        costBreakdown,
        explanation: {
          formula: 'A_bruttó = A_nettó × (1 + r / 100)',
          steps: [
            palletMode === 'full_pallet'
              ? `${pv.pattern === 'diagonal' ? 'Átlós' : 'Normál'} kötéshez alkalmazott vágási ráhagyás (+${pv.wastePercent}%): ${pv.grossArea} m² → ${pallets} teljes raklap (${palletSizeM2} m²/raklap) = ${procuredAreaM2} m² beszerzés.`
              : `${pv.pattern === 'diagonal' ? 'Átlós' : 'Normál'} kötéshez alkalmazott vágási ráhagyás (+${pv.wastePercent}%): ${procuredAreaM2} m² egyedi beszerzés (tájékoztató: ~${informativePallets} raklap ${palletSizeM2} m²/raklappal).`,
            `Szegélykő (+5% vágás): ${pv.borderStones} db; ágyazat tömörödési ráhagyással (+25%): ${pv.beddingM3} m³.`,
          ],
        },
      };
    }

    case 'earthwork': {
      const ew = input.earthwork;
      const machSub = Math.round(ew.bankM3 * calcConfig.earthworkPricePerM3);
      const gravelSub = Math.round(ew.gravelTonnes * calcConfig.gravelPricePerTonne);
      const swellFactor = ew.soilType === 'clay' ? 1.30 : ew.soilType === 'sand' ? 1.15 : 1.20;
      return {
        title: 'Földmunka & Tömörítés Kalkulátor',
        inputsSummary: [
          { label: 'Munkatípus', value: ew.type === 'pit' ? 'Munkagödör' : 'Sávalap árok' },
          { label: 'Méretek (H × Sz × M)', value: `${ew.length} × ${ew.width} × ${ew.depth} m` },
          { label: 'Talajtípus (lazultság)', value: `${ew.soilType === 'clay' ? 'Agyagos' : ew.soilType === 'sand' ? 'Homokos' : 'Kavicsos'} (${swellFactor}×)` },
          { label: 'Kavicságy vastagság', value: `${ew.gravelBedThickness} cm` },
        ],
        materialItems: [
          { name: 'Gépi földkiemelés (tömör m³)', quantity: String(ew.bankM3), unit: 'm³', unitPrice: calcConfig.earthworkPricePerM3, subtotal: machSub, note: `Laza elszállítandó: ${ew.looseM3} m³ (${ew.truckLoads} fuvar)` },
          { name: 'Tömörített kavicságy', quantity: String(ew.gravelTonnes), unit: 'tonna', unitPrice: calcConfig.gravelPricePerTonne, subtotal: gravelSub, note: `~${ew.gravelM3} m³` },
        ],
        procurementItems: [
          { name: 'Gépi földmunka / elszállítás', neededText: `${ew.looseM3} laza m³`, packSizeText: '10 m³ / billencs', orderCountText: `${ew.truckLoads} fuvar`, unitPrice: calcConfig.earthworkPricePerM3, subtotal: machSub },
          { name: 'Kavicságy (zúzottkő)', neededText: `${ew.gravelTonnes} tonna`, packSizeText: 'tonna (1,8 t/m³)', orderCountText: `${ew.gravelTonnes} t`, unitPrice: calcConfig.gravelPricePerTonne, subtotal: gravelSub },
        ],
        costBreakdown,
        explanation: {
          formula: 'V_laza = V_tömör × lazultsági_tényező',
          steps: [
            `Tömör kiemelendő térfogat: ${ew.bankM3} m³ × ${swellFactor} = ${ew.looseM3} laza m³ (${ew.truckLoads} db 10 m³-es fuvar).`,
            `Kavicságy +25% tömörödési többlettel: ${ew.gravelM3} m³ (~${ew.gravelTonnes} tonna).`,
          ],
        },
      };
    }

    case 'underfloor': {
      const uf = input.underfloor;
      const thicknessCm =
        uf.screedThicknessCm !== undefined &&
        Number.isFinite(uf.screedThicknessCm) &&
        uf.screedThicknessCm > 0
          ? uf.screedThicknessCm
          : 6.5;
      const thicknessText = String(thicknessCm).replace('.', ',');
      const pipeSub = Math.round(uf.totalPipeM * calcConfig.underfloorPipePricePerM);
      const screedSub = Math.round(uf.screedM3 * calcConfig.underfloorScreedPricePerM3);
      const circSub = Math.round(uf.circuits * calcConfig.underfloorCircuitPrice);
      return {
        title: 'Padlófűtés Csőhossz & Körszám',
        inputsSummary: [
          { label: 'Fűtött alapterület', value: `${uf.area} m²` },
          { label: 'Épület szigeteltsége', value: uf.insulationLabel },
          { label: 'Csőosztás / Max. körhossz', value: `${uf.spacing} / ${uf.maxCircuit} m` },
          { label: 'Teljes esztrich rétegvastagság', value: `${thicknessText} cm` },
        ],
        materialItems: [
          { name: 'PE-RT / Alu-PEX cső (+8% gerinc)', quantity: String(uf.totalPipeM), unit: 'm', unitPrice: calcConfig.underfloorPipePricePerM, subtotal: pipeSub },
          { name: `Esztrich beton (${thicknessText} cm)`, quantity: String(uf.screedM3), unit: 'm³', unitPrice: calcConfig.underfloorScreedPricePerM3, subtotal: screedSub },
          { name: 'Osztó-gyűjtő fűtési kör', quantity: String(uf.circuits), unit: 'kör', unitPrice: calcConfig.underfloorCircuitPrice, subtotal: circSub, note: `átlag ${uf.avgCircuitM} m/kör` },
        ],
        procurementItems: [
          { name: 'Padlófűtéscső', neededText: `${uf.totalPipeM} m`, packSizeText: 'fm', orderCountText: `${uf.totalPipeM} m`, unitPrice: calcConfig.underfloorPipePricePerM, subtotal: pipeSub },
          { name: 'Esztrich beton', neededText: `${uf.screedM3} m³`, packSizeText: 'm³', orderCountText: `${uf.screedM3} m³`, unitPrice: calcConfig.underfloorScreedPricePerM3, subtotal: screedSub },
          { name: 'Osztó-gyűjtő kör', neededText: `${uf.circuits} kör`, packSizeText: 'kör', orderCountText: `${uf.circuits} kör`, unitPrice: calcConfig.underfloorCircuitPrice, subtotal: circSub },
        ],
        costBreakdown,
        explanation: {
          formula: 'L_cső = A × (m/m²) × 1,08; Körök = ceil(L_cső / L_max)',
          steps: [
            `Becsült fűtési hőigény: ${uf.heatLossKw} kW.`,
            `Szükséges csőhossz ${uf.spacing} osztással (+8% bekötő szakasz): ${uf.totalPipeM} m → ${uf.circuits} db kör.`,
            `Esztrich térfogat (${uf.area} m² × ${thicknessText} cm): ${uf.screedM3} m³.`,
          ],
          note: 'Figyelem: tájékoztató előméretezés! A tényleges hőtechnikai és hidraulikai méretezést épületgépész szakembernek kell jóváhagynia.',
        },
      };
    }
  }
}

export interface FormworkReportModeOptions {
  advancedInput: FormworkAdvancedCostInput;
  advancedCosts: FormworkAdvancedCostResult;
}

export function buildFormworkReport(
  input: FormworkInput,
  result: FormworkResult,
  pricing: FormworkPricingInput,
  costs: FormworkCostResult,
  modeOptions?: FormworkReportModeOptions
): CalculatorReportData {
  if (!modeOptions) {
    const hasPricing = costs.hasRequiredPrices;
    const effectiveSheathing = Math.round((result.grossSheathingAreaM2 / result.reuseCycles) * 100) / 100;
    const effectiveProps = Math.ceil(result.propCount / result.reuseCycles);

    return {
      title: `Zsaluzási Kalkulátor — ${FORMWORK_WORK_TYPE_LABELS[input.workType]}`,
      inputsSummary: [
        { label: 'Munkatípus', value: FORMWORK_WORK_TYPE_LABELS[input.workType] },
        { label: 'Hossz × Magasság', value: `${input.lengthM} m × ${input.heightM} m (${input.count} db)` },
        ...(input.openingsAreaM2 > 0 ? [{ label: 'Nyílások / kihagyások', value: `${input.openingsAreaM2} m²` }] : []),
        { label: 'Zsaluhéj', value: `${FORMWORK_SHEATHING_LABELS[input.sheathingType]} (${input.sheathingThicknessMm} mm)` },
        { label: 'Zsalutábla méret', value: `${input.panelLengthM} × ${input.panelWidthM} m` },
        { label: 'Faanyag / kiosztás', value: `${input.lumberSection} cm, merevítés: ${input.bracingSpacingM} m, támasz: ${input.propSpacingM} m` },
        { label: 'Újrafelhasználás', value: `${result.reuseCycles} ütem` },
      ],
      wasteSummary: {
        netQuantity: result.netAreaM2,
        wastePercent: result.wastePercent,
        grossQuantity: result.grossSheathingAreaM2,
        unit: 'm²',
      },
      materialItems: [
        {
          name: `${FORMWORK_SHEATHING_LABELS[input.sheathingType]} (${input.sheathingThicknessMm} mm)`,
          quantity: String(result.grossSheathingAreaM2),
          unit: 'm²',
          unitPrice: hasPricing ? (pricing.sheathingPricePerM2 ?? undefined) : undefined,
          subtotal: hasPricing ? costs.sheathingCostNet : undefined,
          note: `nettó ${result.netAreaM2} m² + ${result.wasteAreaM2} m² vágási veszteség${result.reuseCycles > 1 ? `, ${result.reuseCycles} ütemre osztva: ${effectiveSheathing} m²` : ''}`,
        },
        {
          name: `Zsaluzó faanyag (${input.lumberSection} cm, merevítés + heveder)`,
          quantity: String(result.lumberVolumeM3),
          unit: 'm³',
          unitPrice: hasPricing ? (pricing.lumberPricePerM3 ?? undefined) : undefined,
          subtotal: hasPricing ? costs.lumberCostNet : undefined,
          note: `${result.lumberGrossFm} fm (ebből ${result.lumberWasteFm} fm vágási ráhagyás)`,
        },
        {
          name: 'Támaszok / dúcok (kiosztás alapján)',
          quantity: String(result.propCount),
          unit: 'db',
          unitPrice: hasPricing ? (pricing.propPricePerPiece ?? undefined) : undefined,
          subtotal: hasPricing ? costs.propCostNet : undefined,
          note: result.reuseCycles > 1 ? `${result.reuseCycles} ütemre osztva: ${effectiveProps} db` : undefined,
        },
        {
          name: FORMWORK_TIE_LABELS[input.tieType],
          quantity: String(result.tieCount),
          unit: 'db',
          unitPrice: hasPricing ? (pricing.tiePricePerPiece ?? undefined) : undefined,
          subtotal: hasPricing ? costs.tieCostNet : undefined,
          note: `${input.tiesPerM2} db/m² alapján`,
        },
      ],
      procurementItems: [
        {
          name: 'Beszerzendő zsalutáblák',
          neededText: `${result.panelsToProcure} db tábla`,
          packSizeText: `${result.panelAreaM2} m²/tábla`,
          orderCountText: `${result.panelsToProcure} db tábla`,
          unitPrice: hasPricing ? (pricing.sheathingPricePerM2 ?? undefined) : undefined,
          subtotal: hasPricing ? costs.sheathingCostNet : undefined,
        },
        {
          name: `Faanyag (${input.lumberSection} cm)`,
          neededText: `${result.lumberNetFm} fm`,
          packSizeText: `${result.lumberGrossFm} fm (+${result.wastePercent}%)`,
          orderCountText: `${result.lumberVolumeM3} m³`,
          unitPrice: hasPricing ? (pricing.lumberPricePerM3 ?? undefined) : undefined,
          subtotal: hasPricing ? costs.lumberCostNet : undefined,
        },
        {
          name: 'Támasz / dúc',
          neededText: `${result.propCount} db`,
          packSizeText: '1 db / ütem',
          orderCountText: `${effectiveProps} db`,
          unitPrice: hasPricing ? (pricing.propPricePerPiece ?? undefined) : undefined,
          subtotal: hasPricing ? costs.propCostNet : undefined,
        },
        {
          name: FORMWORK_TIE_LABELS[input.tieType],
          neededText: `${result.tieCount} db`,
          packSizeText: '1 db',
          orderCountText: `${result.tieCount} db`,
          unitPrice: hasPricing ? (pricing.tiePricePerPiece ?? undefined) : undefined,
          subtotal: hasPricing ? costs.tieCostNet : undefined,
        },
      ],
      costBreakdown: {
        hasPricing,
        materialNet: costs.materialNet,
        machineryNet: costs.otherTotalNet,
        laborNet: costs.laborNet,
        subtotalNet: costs.subtotalNet,
        vatRatePercent: costs.vatRatePercent,
        vatAmount: costs.vatAmount,
        totalGross: costs.totalGross,
      },
      explanation: {
        formula: 'A_nettó × (1 + ráhagyás%), Tábla = ceil(A_nettó / A_tábla), Faanyag V = L_bruttó × A_keresztmetszet',
        steps: [
          `Nettó zsaluzandó felület: ${result.netAreaM2} m², vágási veszteség (+${result.wastePercent}%): ${result.wasteAreaM2} m² → ${result.grossSheathingAreaM2} m².`,
          `Teljes projekt táblaigénye: ${result.panelsPerCycle} db (${input.panelLengthM} × ${input.panelWidthM} m), beszerzendő zsalutáblák (${result.reuseCycles} ciklus alapján): ${result.panelsToProcure} db; merevítők: ${result.bracingCount} db (${result.bracingLengthFm} fm).`,
          `Összes faanyag: ${result.lumberGrossFm} fm (${result.lumberVolumeM3} m³); támaszok: ${result.propCount} db; kötőelemek: ${result.tieCount} db.`,
        ],
        note: 'Mennyiségi becslés a megadott geometriai és kiosztási adatok alapján. Nem helyettesíti a statikai, betonnyomási vagy munkavédelmi méretezési tervet; a támasz- és merevítés-kiosztást gyártói rendszeradat vagy felelős tervező határozza meg.',
      },
    };
  }

  const { advancedInput, advancedCosts } = modeOptions;
  const activeSide = advancedCosts.active;
  const hasPricing = activeSide.hasRequiredPrices;
  const effectiveProps = Math.ceil(result.propCount / result.reuseCycles);
  const effectiveSheathing = Math.round((result.grossSheathingAreaM2 / result.reuseCycles) * 100) / 100;
  const modeLabel =
    advancedInput.costMode === 'rental'
      ? 'Bérlés'
      : advancedInput.costMode === 'compare'
        ? 'Vásárlás és bérlés összehasonlítása'
        : 'Vásárlás';
  const accessoryLabel = (m: FormworkAccessoryMode) =>
    m === 'purchase' ? 'Vásárlás' : m === 'rental' ? 'Bérlés' : 'Kizárva';

  const materialItems: CalculatorReportData['materialItems'] = [];
  const procurementItems: CalculatorReportData['procurementItems'] = [];

  if (advancedInput.costMode === 'rental') {
    const rentalUnitText =
      advancedInput.rentalUnit === 'per_panel_per_week'
        ? `${activeSide.billableWeeks} hét (${activeSide.billableDays} nap)`
        : `${activeSide.billableDays} nap`;
    materialItems.push({
      name: `Zsalutábla bérlés (${FORMWORK_SHEATHING_LABELS[input.sheathingType]})`,
      quantity:
        advancedInput.rentalUnit === 'per_m2_per_day'
          ? String(result.grossSheathingAreaM2)
          : String(result.panelsToProcure),
      unit: advancedInput.rentalUnit === 'per_m2_per_day' ? 'm²' : 'db tábla',
      subtotal: hasPricing ? activeSide.sheathingOrRentalCostNet : undefined,
      note: `Számlázott időtartam: ${rentalUnitText}`,
    });
    procurementItems.push({
      name: 'Bérelt zsalutáblák',
      neededText: `${result.panelsToProcure} db tábla`,
      packSizeText: rentalUnitText,
      orderCountText: `${result.panelsToProcure} db tábla`,
      subtotal: hasPricing ? activeSide.sheathingOrRentalCostNet : undefined,
    });
  } else {
    materialItems.push({
      name: `${FORMWORK_SHEATHING_LABELS[input.sheathingType]} (${input.sheathingThicknessMm} mm)`,
      quantity:
        advancedInput.purchaseUnit === 'per_panel'
          ? String(result.panelsToProcure)
          : String(result.grossSheathingAreaM2),
      unit: advancedInput.purchaseUnit === 'per_panel' ? 'db tábla' : 'm²',
      subtotal: hasPricing ? activeSide.sheathingOrRentalCostNet : undefined,
      note:
        advancedInput.purchaseUnit === 'per_panel'
          ? `${result.panelsToProcure} db (${result.reuseCycles} ütem)`
          : `nettó ${result.netAreaM2} m² + ${result.wasteAreaM2} m² vágási veszteség${result.reuseCycles > 1 ? `, ${result.reuseCycles} ütemre osztva: ${effectiveSheathing} m²` : ''}`,
    });
    procurementItems.push({
      name: 'Beszerzendő zsalutáblák',
      neededText: `${result.panelsToProcure} db tábla`,
      packSizeText: `${result.panelAreaM2} m²/tábla`,
      orderCountText: `${result.panelsToProcure} db tábla`,
      subtotal: hasPricing ? activeSide.sheathingOrRentalCostNet : undefined,
    });
  }

  if (advancedInput.lumberMode !== 'excluded') {
    materialItems.push({
      name: `Zsaluzó faanyag (${input.lumberSection} cm — ${accessoryLabel(advancedInput.lumberMode)})`,
      quantity: String(result.lumberVolumeM3),
      unit: 'm³',
      subtotal: hasPricing ? activeSide.lumberCostNet : undefined,
      note: `${result.lumberGrossFm} fm (ebből ${result.lumberWasteFm} fm vágási ráhagyás)`,
    });
    procurementItems.push({
      name: `Faanyag (${input.lumberSection} cm — ${accessoryLabel(advancedInput.lumberMode)})`,
      neededText: `${result.lumberNetFm} fm`,
      packSizeText: `${result.lumberGrossFm} fm (+${result.wastePercent}%)`,
      orderCountText: `${result.lumberVolumeM3} m³`,
      subtotal: hasPricing ? activeSide.lumberCostNet : undefined,
    });
  }

  if (advancedInput.propsMode !== 'excluded') {
    materialItems.push({
      name: `Támaszok / dúcok (${accessoryLabel(advancedInput.propsMode)})`,
      quantity: String(result.propCount),
      unit: 'db',
      subtotal: hasPricing ? activeSide.propCostNet : undefined,
      note: result.reuseCycles > 1 ? `${result.reuseCycles} ütemre osztva: ${effectiveProps} db` : undefined,
    });
    procurementItems.push({
      name: `Támasz / dúc (${accessoryLabel(advancedInput.propsMode)})`,
      neededText: `${result.propCount} db`,
      packSizeText: '1 db / ütem',
      orderCountText: `${effectiveProps} db`,
      subtotal: hasPricing ? activeSide.propCostNet : undefined,
    });
  }

  if (advancedInput.tiesMode !== 'excluded') {
    materialItems.push({
      name: `${FORMWORK_TIE_LABELS[input.tieType]} (${accessoryLabel(advancedInput.tiesMode)})`,
      quantity: String(result.tieCount),
      unit: 'db',
      subtotal: hasPricing ? activeSide.tieCostNet : undefined,
      note: `${input.tiesPerM2} db/m² alapján`,
    });
    procurementItems.push({
      name: `${FORMWORK_TIE_LABELS[input.tieType]} (${accessoryLabel(advancedInput.tiesMode)})`,
      neededText: `${result.tieCount} db`,
      packSizeText: '1 db',
      orderCountText: `${result.tieCount} db`,
      subtotal: hasPricing ? activeSide.tieCostNet : undefined,
    });
  }

  const steps: string[] = [
    `Nettó zsaluzandó felület: ${result.netAreaM2} m², vágási veszteség (+${result.wastePercent}%): ${result.wasteAreaM2} m² → ${result.grossSheathingAreaM2} m².`,
    `Teljes projekt táblaigénye: ${result.panelsPerCycle} db, egyidejűleg szükséges készlet (${result.reuseCycles} ciklus): ${result.panelsToProcure} db.`,
  ];
  if (activeSide.excludedItems.length > 0) {
    steps.push(`Kizárt elemek (nem részei a költségszámításnak): ${activeSide.excludedItems.join(', ')}.`);
  }
  if (advancedInput.costMode === 'rental' && activeSide.depositNet > 0) {
    steps.push(`Visszatérítendő kaució – lekötött pénzügyi összeg (nem része a nettó/bruttó költségnek): ${activeSide.depositNet.toLocaleString('hu-HU')} Ft.`);
  }
  if (advancedInput.costMode === 'compare') {
    if (advancedCosts.isComparisonReady) {
      const lowerText =
        advancedCosts.lowerGrossOption === 'purchase'
          ? 'Vásárlás alacsonyabb'
          : advancedCosts.lowerGrossOption === 'rental'
            ? 'Bérlés alacsonyabb'
            : 'Megegyező összeg';
      steps.push(
        `Összehasonlítás (bruttó): Vásárlás = ${advancedCosts.purchase.totalGross.toLocaleString('hu-HU')} Ft, Bérlés = ${advancedCosts.rental.totalGross.toLocaleString('hu-HU')} Ft (${lowerText}, különbség: ${advancedCosts.differenceGross.toLocaleString('hu-HU')} Ft).`
      );
      if (advancedCosts.rental.depositNet > 0) {
        steps.push(`Bérléshez kapcsolódó visszatérítendő kaució (külön kezelve): ${advancedCosts.rental.depositNet.toLocaleString('hu-HU')} Ft.`);
      }
    } else {
      steps.push('Az összehasonlítás hiányos: add meg mindkét mód összes szükséges ár- és időtartam-adatát.');
    }
  }

  return {
    title: `Zsaluzási Kalkulátor — ${FORMWORK_WORK_TYPE_LABELS[input.workType]}`,
    inputsSummary: [
      { label: 'Költségszámítási mód', value: modeLabel },
      { label: 'Munkatípus', value: FORMWORK_WORK_TYPE_LABELS[input.workType] },
      { label: 'Hossz × Magasság', value: `${input.lengthM} m × ${input.heightM} m (${input.count} db)` },
      ...(input.openingsAreaM2 > 0 ? [{ label: 'Nyílások / kihagyások', value: `${input.openingsAreaM2} m²` }] : []),
      { label: 'Zsalutábla méret', value: `${input.panelLengthM} × ${input.panelWidthM} m (${result.panelsToProcure} db/ütem)` },
      { label: 'Újrafelhasználás', value: `${result.reuseCycles} ütem` },
      ...(advancedInput.costMode !== 'purchase' && advancedCosts.rental.billableDays > 0
        ? [{ label: 'Számlázott bérleti idő', value: `${advancedCosts.rental.billableDays} nap (${advancedCosts.rental.billableWeeks} hét)` }]
        : []),
      { label: 'Kiegészítők (Támasz / Fa / Kötőelem)', value: `${accessoryLabel(advancedInput.propsMode)} / ${accessoryLabel(advancedInput.lumberMode)} / ${accessoryLabel(advancedInput.tiesMode)}` },
    ],
    wasteSummary: {
      netQuantity: result.netAreaM2,
      wastePercent: result.wastePercent,
      grossQuantity: result.grossSheathingAreaM2,
      unit: 'm²',
    },
    materialItems,
    procurementItems,
    costBreakdown: {
      hasPricing: advancedInput.costMode === 'compare' ? advancedCosts.isComparisonReady : hasPricing,
      materialNet: activeSide.materialNet,
      machineryNet: activeSide.otherTotalNet,
      laborNet: activeSide.laborNet,
      subtotalNet: activeSide.subtotalNet,
      vatRatePercent: activeSide.vatRatePercent,
      vatAmount: activeSide.vatAmount,
      totalGross: activeSide.totalGross,
    },
    explanation: {
      formula: 'A_nettó × (1 + ráhagyás%), Tábla = ceil(A_nettó / A_tábla), Készlet = ceil(Tábla / Ciklus)',
      steps,
      note: 'Mennyiségi és költségbecslés a megadott adatok alapján. A kaució visszatérítendő pénzügyi teherként külön kezelendő, és nem része a nettó vagy bruttó költségnek.',
    },
  };
}

export function buildRebarReport(
  input: RebarInput,
  result: RebarResult,
  pricing: RebarPricingInput,
  costs: RebarCostResult
): CalculatorReportData {
  const hasPricing = costs.hasRequiredPrices;
  const pricePerKg = pricing.steelPricePerKg ?? 0;

  return {
    title: `Betonacél- és Vasaláskalkulátor — ${REBAR_WORK_TYPE_LABELS[input.workType]}`,
    inputsSummary: [
      { label: 'Számítás típusa', value: REBAR_WORK_TYPE_LABELS[input.workType] },
      ...(input.workType === 'longitudinal' || input.workType === 'stirrup' || input.workType === 'two_way_slab'
        ? [{ label: 'Szerkezet', value: REBAR_STRUCTURE_LABELS[input.structureType] }]
        : []),
      ...(input.workType !== 'straight' && input.workType !== 'additional'
        ? [{ label: 'Betonfedés', value: `${input.concreteCoverMm} mm` }]
        : []),
      { label: 'Vágási veszteség', value: `${input.wastePercent}%` },
      ...(input.workType !== 'mesh'
        ? [{ label: 'Beszerzési szálhossz', value: `${input.stockBarLengthM} m` }]
        : [{ label: 'Hálótábla méret', value: `${input.meshSheetLengthM} × ${input.meshSheetWidthM} m (${input.layers} réteg)` }]),
    ],
    wasteSummary: {
      netQuantity: result.netLengthFm,
      wastePercent: input.wastePercent,
      grossQuantity: result.grossLengthFm,
      unit: 'fm',
    },
    materialItems: result.diameterBreakdown.map((row) => ({
      name: `Betonacél / huzal Ø${row.diameterMm} mm (${row.unitWeightKgPerM} kg/fm)`,
      quantity: String(row.totalKg),
      unit: 'kg',
      unitPrice: hasPricing ? pricePerKg : undefined,
      subtotal: hasPricing ? Math.round(row.totalKg * pricePerKg) : undefined,
      note: `${row.pieces} db, ${row.grossFm} fm (nettó ${row.netFm} fm)`,
    })),
    procurementItems: [
      ...(input.workType === 'mesh'
        ? [
            {
              name: `Hegesztett síkháló Ø${input.diameterMm} mm (${input.meshSheetLengthM}×${input.meshSheetWidthM} m)`,
              neededText: `${result.netLengthFm} fm`,
              packSizeText: `${input.layers} réteg`,
              orderCountText: `${result.stockBarsToOrder} db hálótábla`,
              unitPrice: hasPricing ? pricePerKg : undefined,
              subtotal: hasPricing ? costs.materialNet : undefined,
            },
          ]
        : result.diameterBreakdown.map((row) => ({
            name: `Betonacél Ø${row.diameterMm} mm (${input.stockBarLengthM} m szál)`,
            neededText: `${row.grossFm} fm (${row.totalKg} kg)`,
            packSizeText: `${input.stockBarLengthM} m / szál`,
            orderCountText: `${Math.ceil(row.grossFm / input.stockBarLengthM)} db szál`,
            unitPrice: hasPricing ? pricePerKg : undefined,
            subtotal: hasPricing ? Math.round(row.totalKg * pricePerKg) : undefined,
          }))),
    ],
    costBreakdown: {
      hasPricing,
      materialNet: costs.materialNet,
      machineryNet: costs.otherTotalNet,
      laborNet: costs.laborNet,
      subtotalNet: costs.subtotalNet,
      vatRatePercent: costs.vatRatePercent,
      vatAmount: costs.vatAmount,
      totalGross: costs.totalGross,
    },
    explanation: {
      formula: 'm_össz = Σ (L_nettó + L_átlapolás + L_kampó) × (1 + ráhagyás%) × m_fm(Ø) [EN 10080]',
      steps: [
        `Nettó acélhossz: ${result.netLengthFm} fm (${result.netWeightKg} kg).`,
        `Átlapolás (+${result.overlapSurplusFm} fm) és kampó/hajlítás (+${result.bendSurplusFm} fm): ${result.overlapWeightKg} kg.`,
        `Vágási veszteség (+${input.wastePercent}%): +${result.wasteLengthFm} fm (${result.wasteWeightKg} kg) → Összesen: ${result.grossLengthFm} fm = ${result.totalWeightKg} kg (${result.totalWeightTons} t).`,
      ],
      note: 'A kalkuláció mennyiségi becslés. Nem helyettesíti a statikai tervet, a vasalási tervet vagy a felelős tervező által meghatározott szerkezeti kialakítást.',
    },
  };
}

export function buildPlasterReport(
  input: PlasterInput,
  result: PlasterResult,
  pricing: PlasterPricingInput,
  costs: PlasterCostResult
): CalculatorReportData {
  const hasPricing = costs.hasRequiredPrices;

  const materialItems: MaterialBreakdownRow[] = [
    {
      name: `${PLASTER_WORK_TYPE_LABELS[input.workType]} (${input.thicknessMm} mm, ${input.layers} réteg)`,
      quantity: String(result.grossPlasterKg),
      unit: 'kg',
      unitPrice: hasPricing && pricing.plasterPackPrice ? Math.round(pricing.plasterPackPrice / input.packSizeKg) : undefined,
      subtotal: hasPricing ? costs.plasterCostNet : undefined,
      note: `nettó ${result.netPlasterKg} kg + ${result.wastePlasterKg} kg veszteség → ${result.packsCount} ${result.packUnit} (${input.packSizeKg} kg/${result.packUnit})`,
    },
  ];

  const procurementItems: ProcurementRow[] = [
    {
      name: PLASTER_WORK_TYPE_LABELS[input.workType],
      neededText: `${result.grossPlasterKg} kg`,
      packSizeText: `${input.packSizeKg} kg / ${result.packUnit}`,
      orderCountText: `${result.packsCount} ${result.packUnit}`,
      unitPrice: hasPricing ? (pricing.plasterPackPrice ?? undefined) : undefined,
      subtotal: hasPricing ? costs.plasterCostNet : undefined,
    },
  ];

  if (result.primerLiters > 0) {
    materialItems.push({
      name: 'Mélyalapozó',
      quantity: String(result.primerLiters),
      unit: 'liter',
      unitPrice: hasPricing ? (pricing.primerPricePerUnit ?? undefined) : undefined,
      subtotal: hasPricing ? costs.primerCostNet : undefined,
    });
    procurementItems.push({
      name: 'Mélyalapozó',
      neededText: `${result.primerLiters} l`,
      packSizeText: 'liter',
      orderCountText: `${Math.ceil(result.primerLiters)} liter`,
      unitPrice: hasPricing ? (pricing.primerPricePerUnit ?? undefined) : undefined,
      subtotal: hasPricing ? costs.primerCostNet : undefined,
    });
  }

  if (result.bondingBridgeKg > 0) {
    materialItems.push({
      name: 'Tapadóhíd',
      quantity: String(result.bondingBridgeKg),
      unit: 'kg',
      unitPrice: hasPricing ? (pricing.bondingBridgePricePerKg ?? undefined) : undefined,
      subtotal: hasPricing ? costs.bondingBridgeCostNet : undefined,
    });
    procurementItems.push({
      name: 'Tapadóhíd',
      neededText: `${result.bondingBridgeKg} kg`,
      packSizeText: 'kg',
      orderCountText: `${Math.ceil(result.bondingBridgeKg)} kg`,
      unitPrice: hasPricing ? (pricing.bondingBridgePricePerKg ?? undefined) : undefined,
      subtotal: hasPricing ? costs.bondingBridgeCostNet : undefined,
    });
  }

  if (result.meshAreaM2 > 0) {
    materialItems.push({
      name: `Üvegszövet háló (+${input.meshOverlapPercent}% átlapolás)`,
      quantity: String(result.meshAreaM2),
      unit: 'm²',
      unitPrice: hasPricing ? (pricing.meshPricePerM2 ?? undefined) : undefined,
      subtotal: hasPricing ? costs.meshCostNet : undefined,
    });
    procurementItems.push({
      name: 'Üvegszövet háló',
      neededText: `${result.meshAreaM2} m²`,
      packSizeText: 'm²',
      orderCountText: `${Math.ceil(result.meshAreaM2)} m²`,
      unitPrice: hasPricing ? (pricing.meshPricePerM2 ?? undefined) : undefined,
      subtotal: hasPricing ? costs.meshCostNet : undefined,
    });
  }

  if (result.cornerBeadFm > 0) {
    materialItems.push({
      name: 'Él- és sarokvédő profil',
      quantity: String(result.cornerBeadFm),
      unit: 'fm',
      unitPrice: hasPricing ? (pricing.cornerBeadPricePerFm ?? undefined) : undefined,
      subtotal: hasPricing ? costs.cornerBeadCostNet : undefined,
    });
    procurementItems.push({
      name: 'Él- és sarokvédő',
      neededText: `${result.cornerBeadFm} fm`,
      packSizeText: 'fm',
      orderCountText: `${Math.ceil(result.cornerBeadFm)} fm`,
      unitPrice: hasPricing ? (pricing.cornerBeadPricePerFm ?? undefined) : undefined,
      subtotal: hasPricing ? costs.cornerBeadCostNet : undefined,
    });
  }

  if (result.guideRailFm > 0) {
    materialItems.push({
      name: 'Vakoló vezetősín',
      quantity: String(result.guideRailFm),
      unit: 'fm',
      unitPrice: hasPricing ? (pricing.guideRailPricePerFm ?? undefined) : undefined,
      subtotal: hasPricing ? costs.guideRailCostNet : undefined,
    });
    procurementItems.push({
      name: 'Vakoló vezetősín',
      neededText: `${result.guideRailFm} fm`,
      packSizeText: 'fm',
      orderCountText: `${Math.ceil(result.guideRailFm)} fm`,
      unitPrice: hasPricing ? (pricing.guideRailPricePerFm ?? undefined) : undefined,
      subtotal: hasPricing ? costs.guideRailCostNet : undefined,
    });
  }

  return {
    title: `Vakolási Kalkulátor — ${PLASTER_WORK_TYPE_LABELS[input.workType]}`,
    inputsSummary: [
      { label: 'Munkatípus', value: PLASTER_WORK_TYPE_LABELS[input.workType] },
      { label: 'Falfelület (bruttó / nettó)', value: `${result.grossAreaM2} m² / ${result.netAreaM2} m²` },
      ...(result.openingsAreaM2 > 0 ? [{ label: 'Nyílások levonása', value: `${result.openingsAreaM2} m² (${input.openingsCount} db)` }] : []),
      { label: 'Rétegvastagság / rétegek', value: `${input.thicknessMm} mm × ${input.layers} réteg` },
      { label: 'Gyártói fajlagos fogyasztás', value: `${input.consumptionKgPerM2PerMm} kg/m²/mm` },
      { label: 'Kiszerelés / veszteség', value: `${input.packSizeKg} kg/${input.packUnit}, +${input.wastePercent}%` },
    ],
    wasteSummary: {
      netQuantity: result.netPlasterKg,
      wastePercent: input.wastePercent,
      grossQuantity: result.grossPlasterKg,
      unit: 'kg',
    },
    materialItems,
    procurementItems,
    costBreakdown: {
      hasPricing,
      materialNet: costs.materialNet,
      machineryNet: costs.otherTotalNet,
      laborNet: costs.laborNet,
      subtotalNet: costs.subtotalNet,
      vatRatePercent: costs.vatRatePercent,
      vatAmount: costs.vatAmount,
      totalGross: costs.totalGross,
    },
    explanation: {
      formula: 'M_vakolat = A_nettó × d_mm × rétegszám × fajlagos_fogyasztás × (1 + ráhagyás%)',
      steps: [
        `Bruttó falfelület: ${result.grossAreaM2} m² − nyílások (${result.openingsAreaM2} m²) = ${result.netAreaM2} m² nettó.`,
        `Vakolat térfogata: ${result.plasterVolumeM3} m³; nettó anyagigény: ${result.netPlasterKg} kg + ${result.wastePlasterKg} kg veszteség = ${result.grossPlasterKg} kg → ${result.packsCount} ${result.packUnit}.`,
      ],
      note: 'A kalkulátor mennyiségi és költségbecslést ad. Nem helyettesíti a gyártói technológiai előírásokat, a műszaki specifikációt vagy a szakember által meghatározott rétegrendet.',
    },
  };
}
