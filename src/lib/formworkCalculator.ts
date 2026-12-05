export type FormworkWorkType =
  | 'foundation_block'
  | 'strip_footing'
  | 'slab_edge'
  | 'wall'
  | 'column'
  | 'beam'
  | 'slab';

export type FormworkSheathingType = 'pine_board' | 'plywood' | 'steel_frame_panel' | 'custom';
export type FormworkLumberSection = '5x10' | '8x8' | '10x10' | '10x12';
export type FormworkTieType = 'threaded_rod' | 'form_clamp' | 'nail_screw';

export interface FormworkInput {
  workType: FormworkWorkType;
  lengthM: number;
  widthM: number;
  heightM: number;
  count: number;
  sides: number;
  openingsAreaM2: number;
  panelLengthM: number;
  panelWidthM: number;
  sheathingType: FormworkSheathingType;
  sheathingThicknessMm: number;
  lumberSection: FormworkLumberSection;
  bracingSpacingM: number;
  propSpacingM: number;
  tieType: FormworkTieType;
  tiesPerM2: number;
  wastePercent: number;
  reuseCycles: number;
}

export interface FormworkPricingInput {
  sheathingPricePerM2: number | null;
  lumberPricePerM3: number | null;
  propPricePerPiece: number | null;
  tiePricePerPiece: number | null;
  laborNet: number | null;
  shippingNet: number | null;
  otherNet: number | null;
  vatRatePercent: number;
}

export interface FormworkResult {
  isReady: boolean;
  validationError?: string;
  netAreaM2: number;
  wasteAreaM2: number;
  grossSheathingAreaM2: number;
  panelAreaM2: number;
  panelsPerCycle: number;
  panelsToProcure: number;
  bracingCount: number;
  bracingLengthFm: number;
  lumberNetFm: number;
  lumberWasteFm: number;
  lumberGrossFm: number;
  lumberVolumeM3: number;
  propCount: number;
  tieCount: number;
  wastePercent: number;
  reuseCycles: number;
}

export interface FormworkCostResult {
  hasRequiredPrices: boolean;
  missingPriceLabels: string[];
  sheathingCostNet: number;
  lumberCostNet: number;
  propCostNet: number;
  tieCostNet: number;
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

export const FORMWORK_WORK_TYPE_LABELS: Record<FormworkWorkType, string> = {
  foundation_block: 'Alaptest zsaluzása',
  strip_footing: 'Sávalap zsaluzása',
  slab_edge: 'Lemezalap szélezése',
  wall: 'Falzsaluzás',
  column: 'Pillérzsaluzás',
  beam: 'Gerendazsaluzás',
  slab: 'Födémzsaluzás',
};

export const FORMWORK_SHEATHING_LABELS: Record<FormworkSheathingType, string> = {
  pine_board: 'Fenyő zsaludeszka',
  plywood: 'Rétegelt falemez (zsaluhéj)',
  steel_frame_panel: 'Acélkeretes rendszerzsalu',
  custom: 'Egyedi zsaluhéj',
};

export const FORMWORK_LUMBER_AREA_M2: Record<FormworkLumberSection, number> = {
  '5x10': 0.05 * 0.1,
  '8x8': 0.08 * 0.08,
  '10x10': 0.1 * 0.1,
  '10x12': 0.1 * 0.12,
};

export const FORMWORK_TIE_LABELS: Record<FormworkTieType, string> = {
  threaded_rod: 'Átmenő menetes szár + anya',
  form_clamp: 'Zsalukapocs / gyorsrögzítő',
  nail_screw: 'Szeg / facsavar kötőelem',
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function calculateFormwork(input: FormworkInput): FormworkResult {
  const empty: FormworkResult = {
    isReady: false,
    netAreaM2: 0,
    wasteAreaM2: 0,
    grossSheathingAreaM2: 0,
    panelAreaM2: 0,
    panelsPerCycle: 0,
    panelsToProcure: 0,
    bracingCount: 0,
    bracingLengthFm: 0,
    lumberNetFm: 0,
    lumberWasteFm: 0,
    lumberGrossFm: 0,
    lumberVolumeM3: 0,
    propCount: 0,
    tieCount: 0,
    wastePercent: 0,
    reuseCycles: 1,
  };

  if (
    !Number.isFinite(input.lengthM) || input.lengthM <= 0 ||
    !Number.isFinite(input.heightM) || input.heightM <= 0 ||
    !Number.isFinite(input.count) || input.count < 1 ||
    !Number.isFinite(input.panelLengthM) || input.panelLengthM <= 0 ||
    !Number.isFinite(input.panelWidthM) || input.panelWidthM <= 0 ||
    !Number.isFinite(input.sheathingThicknessMm) || input.sheathingThicknessMm <= 0 ||
    !Number.isFinite(input.bracingSpacingM) || input.bracingSpacingM <= 0 ||
    !Number.isFinite(input.propSpacingM) || input.propSpacingM <= 0 ||
    !Number.isFinite(input.tiesPerM2) || input.tiesPerM2 < 0 ||
    !Number.isFinite(input.wastePercent) || input.wastePercent < 0 || input.wastePercent > 50 ||
    !Number.isFinite(input.reuseCycles) || input.reuseCycles < 1
  ) {
    return {
      ...empty,
      validationError: 'Kérjük, adj meg érvényes, pozitív geometriai és zsalurendszer-adatokat.',
    };
  }

  const needsWidth =
    input.workType === 'foundation_block' ||
    input.workType === 'column' ||
    input.workType === 'beam' ||
    input.workType === 'slab';

  if (needsWidth && (!Number.isFinite(input.widthM) || input.widthM <= 0)) {
    return {
      ...empty,
      validationError: 'A kiválasztott munkatípushoz pozitív szélesség (m) megadása szükséges.',
    };
  }

  if (!Number.isFinite(input.openingsAreaM2) || input.openingsAreaM2 < 0) {
    return {
      ...empty,
      validationError: 'A nyílások / kihagyások felülete nem lehet negatív.',
    };
  }

  let grossRawAreaM2 = 0;
  let linearSpanM = input.lengthM * input.count;
  let supportHeightOrSpanM = input.heightM;

  switch (input.workType) {
    case 'foundation_block': {
      const sides = input.sides === 2 ? 2 : 4;
      const perimeterPerBlock = sides === 4 ? 2 * (input.lengthM + input.widthM) : 2 * input.lengthM;
      grossRawAreaM2 = perimeterPerBlock * input.heightM * input.count;
      linearSpanM = perimeterPerBlock * input.count;
      break;
    }
    case 'strip_footing': {
      const sides = input.sides === 1 ? 1 : 2;
      grossRawAreaM2 = input.lengthM * input.heightM * sides * input.count;
      linearSpanM = input.lengthM * sides * input.count;
      break;
    }
    case 'slab_edge': {
      grossRawAreaM2 = input.lengthM * input.heightM * input.count;
      linearSpanM = input.lengthM * input.count;
      break;
    }
    case 'wall': {
      const sides = input.sides === 1 ? 1 : 2;
      const oneSideGross = Math.max(0, input.lengthM * input.heightM * input.count - input.openingsAreaM2);
      grossRawAreaM2 = oneSideGross * sides;
      linearSpanM = input.lengthM * sides * input.count;
      break;
    }
    case 'column': {
      const perim = 2 * (input.lengthM + input.widthM);
      grossRawAreaM2 = perim * input.heightM * input.count;
      linearSpanM = perim * input.count;
      break;
    }
    case 'beam': {
      const sideFactor = input.sides === 2 ? 2 : 3;
      const sectionPerim = sideFactor === 3 ? input.widthM + 2 * input.heightM : 2 * input.heightM;
      grossRawAreaM2 = input.lengthM * sectionPerim * input.count;
      linearSpanM = input.lengthM * (sideFactor === 3 ? 2 : 2) * input.count;
      supportHeightOrSpanM = input.lengthM;
      break;
    }
    case 'slab': {
      grossRawAreaM2 = Math.max(0, input.lengthM * input.widthM * input.count - input.openingsAreaM2);
      linearSpanM = input.lengthM * input.count;
      supportHeightOrSpanM = input.widthM;
      break;
    }
  }

  if (grossRawAreaM2 <= 0) {
    return {
      ...empty,
      validationError: 'A nyílások levonása után a nettó zsaluzandó felület 0 m² vagy kisebb.',
    };
  }

  const netAreaM2 = round2(grossRawAreaM2);
  const wasteFactor = 1 + input.wastePercent / 100;
  const grossSheathingAreaM2 = round2(netAreaM2 * wasteFactor);
  const wasteAreaM2 = round2(grossSheathingAreaM2 - netAreaM2);

  const panelAreaM2 = round3(input.panelLengthM * input.panelWidthM);
  const panelsPerCycle = Math.ceil(netAreaM2 / panelAreaM2);
  // Reusable elements are sized for 1 concurrent cycle (or ceil(gross/cycles) when multi-cycle)
  const reuseCycles = Math.floor(input.reuseCycles);
  const panelsToProcure = Math.ceil(panelsPerCycle / 1); // Concurrent cycle requires panelsPerCycle; reuse divides effective project need per m²

  // Bracing (merevítők) along linear span using user-supplied bracingSpacingM
  let bracingCount = 0;
  let bracingLengthFm = 0;
  if (input.workType === 'slab') {
    const primaryRunners = Math.ceil(input.widthM / input.bracingSpacingM) + 1;
    bracingCount = primaryRunners * input.count;
    bracingLengthFm = round2(primaryRunners * input.lengthM * input.count);
  } else {
    const ribsPerSpan = Math.ceil(linearSpanM / input.bracingSpacingM) + 1;
    bracingCount = ribsPerSpan;
    bracingLengthFm = round2(ribsPerSpan * input.heightM);
  }

  // Top & bottom walers / longitudinal framing (2 horizontal rows for vertical/edge, or secondary joists for slab)
  const walerFm =
    input.workType === 'slab'
      ? round2((Math.ceil(input.lengthM / input.bracingSpacingM) + 1) * supportHeightOrSpanM * input.count)
      : round2(linearSpanM * 2);

  const lumberNetFm = round2(bracingLengthFm + walerFm);
  const lumberGrossFm = round2(lumberNetFm * wasteFactor);
  const lumberWasteFm = round2(lumberGrossFm - lumberNetFm);
  const sectionAreaM2 = FORMWORK_LUMBER_AREA_M2[input.lumberSection];
  const lumberVolumeM3 = round3(lumberGrossFm * sectionAreaM2);

  // Props / shores (támaszok) using user-supplied propSpacingM
  let propCount = 0;
  if (input.workType === 'slab') {
    const gridX = Math.ceil(input.lengthM / input.propSpacingM) + 1;
    const gridY = Math.ceil(input.widthM / input.propSpacingM) + 1;
    propCount = gridX * gridY * input.count;
  } else if (input.workType === 'beam') {
    propCount = (Math.ceil(input.lengthM / input.propSpacingM) + 1) * input.count;
  } else if (input.workType === 'column') {
    propCount = 4 * input.count;
  } else {
    propCount = Math.ceil(linearSpanM / input.propSpacingM) + 1;
  }

  const tieCount = Math.ceil(netAreaM2 * input.tiesPerM2);

  return {
    isReady: true,
    netAreaM2,
    wasteAreaM2,
    grossSheathingAreaM2,
    panelAreaM2,
    panelsPerCycle,
    panelsToProcure,
    bracingCount,
    bracingLengthFm,
    lumberNetFm,
    lumberWasteFm,
    lumberGrossFm,
    lumberVolumeM3,
    propCount,
    tieCount,
    wastePercent: input.wastePercent,
    reuseCycles,
  };
}

export function calculateFormworkCosts(
  result: FormworkResult,
  pricing: FormworkPricingInput
): FormworkCostResult {
  const missingPriceLabels: string[] = [];
  if (pricing.sheathingPricePerM2 === null || pricing.sheathingPricePerM2 <= 0) {
    missingPriceLabels.push('Zsaluhéj / zsalutábla egységár (Ft/m²)');
  }
  if (pricing.lumberPricePerM3 === null || pricing.lumberPricePerM3 <= 0) {
    missingPriceLabels.push('Zsaluzó faanyag egységár (Ft/m³)');
  }
  if (pricing.propPricePerPiece === null || pricing.propPricePerPiece <= 0) {
    missingPriceLabels.push('Támasz / dúc egységár vagy bérleti díj (Ft/db)');
  }
  if (pricing.tiePricePerPiece === null || pricing.tiePricePerPiece <= 0) {
    missingPriceLabels.push('Kötőelem egységár (Ft/db)');
  }

  const hasRequiredPrices = result.isReady && missingPriceLabels.length === 0;
  if (!hasRequiredPrices) {
    return {
      hasRequiredPrices: false,
      missingPriceLabels,
      sheathingCostNet: 0,
      lumberCostNet: 0,
      propCostNet: 0,
      tieCostNet: 0,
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

  // Reusable sheathing & props amortize across reuseCycles when reuseCycles > 1
  const effectiveSheathingArea = result.grossSheathingAreaM2 / result.reuseCycles;
  const effectivePropCount = Math.ceil(result.propCount / result.reuseCycles);

  const sheathingCostNet = Math.round(effectiveSheathingArea * (pricing.sheathingPricePerM2 ?? 0));
  const lumberCostNet = Math.round(result.lumberVolumeM3 * (pricing.lumberPricePerM3 ?? 0));
  const propCostNet = Math.round(effectivePropCount * (pricing.propPricePerPiece ?? 0));
  const tieCostNet = Math.round(result.tieCount * (pricing.tiePricePerPiece ?? 0));

  const materialNet = sheathingCostNet + lumberCostNet + propCostNet + tieCostNet;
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
    sheathingCostNet,
    lumberCostNet,
    propCostNet,
    tieCostNet,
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
