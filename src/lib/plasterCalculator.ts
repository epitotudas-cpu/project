export type PlasterWorkType =
  | 'interior_manual'
  | 'interior_machine'
  | 'exterior'
  | 'cement'
  | 'lime_cement'
  | 'gypsum'
  | 'base_coat'
  | 'thin_coat';

export const PLASTER_WORK_TYPE_LABELS: Record<PlasterWorkType, string> = {
  interior_manual: 'Beltéri kézi vakolás',
  interior_machine: 'Beltéri gépi vakolás',
  exterior: 'Kültéri vakolás',
  cement: 'Cementes vakolat',
  lime_cement: 'Mész-cement vakolat',
  gypsum: 'Gipszes vakolat',
  base_coat: 'Alapvakolat',
  thin_coat: 'Vékonyvakolat',
};

export interface PlasterInput {
  workType: PlasterWorkType;
  wallLengthM: number;
  wallHeightM: number;
  openingsCount: number;
  openingWidthM: number;
  openingHeightM: number;
  thicknessMm: number;
  layers: number;
  consumptionKgPerM2PerMm: number | null;
  packSizeKg: number;
  packUnit: 'zsák' | 'vödör';
  wastePercent: number;
  primerConsumptionLPerM2: number;
  bondingBridgeKgPerM2: number;
  useMesh: boolean;
  meshOverlapPercent: number;
  cornerBeadFm: number;
  guideRailFm: number;
}

export interface PlasterResult {
  isReady: boolean;
  validationError?: string;
  grossAreaM2: number;
  openingsAreaM2: number;
  netAreaM2: number;
  plasterVolumeM3: number;
  netPlasterKg: number;
  wastePlasterKg: number;
  grossPlasterKg: number;
  packsCount: number;
  packUnit: 'zsák' | 'vödör';
  primerLiters: number;
  bondingBridgeKg: number;
  meshAreaM2: number;
  cornerBeadFm: number;
  guideRailFm: number;
}

export interface PlasterPricingInput {
  plasterPackPrice: number | null;
  primerPricePerUnit: number | null;
  bondingBridgePricePerKg: number | null;
  meshPricePerM2: number | null;
  cornerBeadPricePerFm: number | null;
  guideRailPricePerFm: number | null;
  laborNet: number | null;
  shippingNet: number | null;
  otherNet: number | null;
  vatRatePercent: number;
}

export interface PlasterCostResult {
  hasRequiredPrices: boolean;
  missingPriceLabels: string[];
  plasterCostNet: number;
  primerCostNet: number;
  bondingBridgeCostNet: number;
  meshCostNet: number;
  cornerBeadCostNet: number;
  guideRailCostNet: number;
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

export function calculatePlaster(input: PlasterInput): PlasterResult {
  const empty: PlasterResult = {
    isReady: false,
    grossAreaM2: 0,
    openingsAreaM2: 0,
    netAreaM2: 0,
    plasterVolumeM3: 0,
    netPlasterKg: 0,
    wastePlasterKg: 0,
    grossPlasterKg: 0,
    packsCount: 0,
    packUnit: input.packUnit,
    primerLiters: 0,
    bondingBridgeKg: 0,
    meshAreaM2: 0,
    cornerBeadFm: 0,
    guideRailFm: 0,
  };

  if (
    !Number.isFinite(input.wallLengthM) || input.wallLengthM <= 0 ||
    !Number.isFinite(input.wallHeightM) || input.wallHeightM <= 0 ||
    !Number.isFinite(input.thicknessMm) || input.thicknessMm <= 0 ||
    !Number.isFinite(input.layers) || input.layers < 1 ||
    !Number.isFinite(input.packSizeKg) || input.packSizeKg <= 0 ||
    !Number.isFinite(input.wastePercent) || input.wastePercent < 0 || input.wastePercent > 50 ||
    !Number.isFinite(input.openingsCount) || input.openingsCount < 0 ||
    !Number.isFinite(input.openingWidthM) || input.openingWidthM < 0 ||
    !Number.isFinite(input.openingHeightM) || input.openingHeightM < 0 ||
    !Number.isFinite(input.primerConsumptionLPerM2) || input.primerConsumptionLPerM2 < 0 ||
    !Number.isFinite(input.bondingBridgeKgPerM2) || input.bondingBridgeKgPerM2 < 0 ||
    !Number.isFinite(input.meshOverlapPercent) || input.meshOverlapPercent < 0 ||
    !Number.isFinite(input.cornerBeadFm) || input.cornerBeadFm < 0 ||
    !Number.isFinite(input.guideRailFm) || input.guideRailFm < 0
  ) {
    return {
      ...empty,
      validationError: 'Adj meg érvényes, nem negatív geometriai és rétegrendi adatokat.',
    };
  }

  if (
    input.consumptionKgPerM2PerMm === null ||
    !Number.isFinite(input.consumptionKgPerM2PerMm) ||
    input.consumptionKgPerM2PerMm <= 0
  ) {
    return {
      ...empty,
      validationError:
        'A számításhoz add meg a termék gyártói adatlap szerinti fajlagos fogyasztását (kg/m²/mm).',
    };
  }

  const grossAreaM2 = round2(input.wallLengthM * input.wallHeightM);
  const openingsCount = Math.floor(input.openingsCount);
  const openingsAreaM2 =
    openingsCount > 0 ? round2(openingsCount * input.openingWidthM * input.openingHeightM) : 0;

  if (openingsAreaM2 >= grossAreaM2) {
    return {
      ...empty,
      validationError: 'A nyílások felülete eléri vagy meghaladja a bruttó falfelületet.',
    };
  }

  const netAreaM2 = round2(grossAreaM2 - openingsAreaM2);
  const layers = Math.floor(input.layers);
  const wasteFactor = 1 + input.wastePercent / 100;

  const plasterVolumeM3 = round3(netAreaM2 * (input.thicknessMm / 1000) * layers * wasteFactor);
  const netPlasterKg = round2(netAreaM2 * input.thicknessMm * layers * input.consumptionKgPerM2PerMm);
  const grossPlasterKg = round2(netPlasterKg * wasteFactor);
  const wastePlasterKg = round2(grossPlasterKg - netPlasterKg);
  const packsCount = Math.ceil(grossPlasterKg / input.packSizeKg);

  const primerLiters =
    input.primerConsumptionLPerM2 > 0
      ? round2(netAreaM2 * input.primerConsumptionLPerM2 * wasteFactor)
      : 0;
  const bondingBridgeKg =
    input.bondingBridgeKgPerM2 > 0
      ? round2(netAreaM2 * input.bondingBridgeKgPerM2 * wasteFactor)
      : 0;
  const meshAreaM2 = input.useMesh
    ? round2(netAreaM2 * (1 + input.meshOverlapPercent / 100))
    : 0;

  return {
    isReady: true,
    grossAreaM2,
    openingsAreaM2,
    netAreaM2,
    plasterVolumeM3,
    netPlasterKg,
    wastePlasterKg,
    grossPlasterKg,
    packsCount,
    packUnit: input.packUnit,
    primerLiters,
    bondingBridgeKg,
    meshAreaM2,
    cornerBeadFm: round2(input.cornerBeadFm),
    guideRailFm: round2(input.guideRailFm),
  };
}

export function calculatePlasterCosts(
  result: PlasterResult,
  pricing: PlasterPricingInput
): PlasterCostResult {
  const missingPriceLabels: string[] = [];
  if (pricing.plasterPackPrice === null || pricing.plasterPackPrice <= 0) {
    missingPriceLabels.push(`Vakolóanyag egységár (Ft/${result.packUnit})`);
  }
  if (result.primerLiters > 0 && (pricing.primerPricePerUnit === null || pricing.primerPricePerUnit <= 0)) {
    missingPriceLabels.push('Alapozó egységár (Ft/liter)');
  }
  if (result.bondingBridgeKg > 0 && (pricing.bondingBridgePricePerKg === null || pricing.bondingBridgePricePerKg <= 0)) {
    missingPriceLabels.push('Tapadóhíd egységár (Ft/kg)');
  }
  if (result.meshAreaM2 > 0 && (pricing.meshPricePerM2 === null || pricing.meshPricePerM2 <= 0)) {
    missingPriceLabels.push('Üvegszövet háló egységár (Ft/m²)');
  }
  if (result.cornerBeadFm > 0 && (pricing.cornerBeadPricePerFm === null || pricing.cornerBeadPricePerFm <= 0)) {
    missingPriceLabels.push('Él- és sarokvédő egységár (Ft/fm)');
  }
  if (result.guideRailFm > 0 && (pricing.guideRailPricePerFm === null || pricing.guideRailPricePerFm <= 0)) {
    missingPriceLabels.push('Vezetősín egységár (Ft/fm)');
  }

  const hasRequiredPrices = result.isReady && missingPriceLabels.length === 0;
  if (!hasRequiredPrices) {
    return {
      hasRequiredPrices: false,
      missingPriceLabels,
      plasterCostNet: 0,
      primerCostNet: 0,
      bondingBridgeCostNet: 0,
      meshCostNet: 0,
      cornerBeadCostNet: 0,
      guideRailCostNet: 0,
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

  const plasterCostNet = Math.round(result.packsCount * (pricing.plasterPackPrice ?? 0));
  const primerCostNet = Math.round(result.primerLiters * (pricing.primerPricePerUnit ?? 0));
  const bondingBridgeCostNet = Math.round(result.bondingBridgeKg * (pricing.bondingBridgePricePerKg ?? 0));
  const meshCostNet = Math.round(result.meshAreaM2 * (pricing.meshPricePerM2 ?? 0));
  const cornerBeadCostNet = Math.round(result.cornerBeadFm * (pricing.cornerBeadPricePerFm ?? 0));
  const guideRailCostNet = Math.round(result.guideRailFm * (pricing.guideRailPricePerFm ?? 0));

  const materialNet =
    plasterCostNet +
    primerCostNet +
    bondingBridgeCostNet +
    meshCostNet +
    cornerBeadCostNet +
    guideRailCostNet;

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
    plasterCostNet,
    primerCostNet,
    bondingBridgeCostNet,
    meshCostNet,
    cornerBeadCostNet,
    guideRailCostNet,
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
