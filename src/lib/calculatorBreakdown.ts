import type { CalculatorConfig } from '../services/calculatorConfigService';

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
  };
  drywall: {
    typeLabel: string;
    boardNames: string;
    area: string;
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
  };
  paint: {
    roomLength: string;
    roomWidth: string;
    roomHeight: string;
    openingArea: string;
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
  };
}

export function buildCalculatorReport(input: BuildCalculatorReportInput): CalculatorReportData {
  const { activeTab, calcConfig, costEstimate } = input;
  const costBreakdown: CostBreakdown = {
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
      const concreteSubtotal = Math.round(c.grossVol * calcConfig.concretePricePerM3);
      return {
        title: 'Beton & Zsaluzat Kalkulátor',
        inputsSummary: [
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
          { name: 'Cement (helyszíni keveréshez)', quantity: String(c.totalCementKg), unit: 'kg', note: `${c.cementBags25kg} zsák` },
          { name: 'Mosott sóder (0-24)', quantity: String(c.soderTons), unit: 'tonna', note: `~${c.soderM3} m³` },
          { name: 'Keverővíz', quantity: String(c.waterLiters), unit: 'liter' },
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
          { name: 'Cement (helyszíni alternatíva)', neededText: `${c.totalCementKg} kg`, packSizeText: '25 kg / zsák', orderCountText: `${c.cementBags25kg} zsák` },
          { name: 'Sóder (helyszíni alternatíva)', neededText: `${c.soderTons} t`, packSizeText: 'ömlesztett', orderCountText: `${c.soderTons} t` },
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
      const mortarSub = Math.round(m.netArea * calcConfig.masonryMortarPricePerM2);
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
            unitPrice: calcConfig.masonryMortarPricePerM2,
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
      const sysSub = Math.round(ins.meshM2 * calcConfig.insulationPricePerM2);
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
            name: `${ins.matName} rendszer (${ins.thicknessCm} cm)`,
            quantity: String(ins.meshM2),
            unit: 'm²',
            unitPrice: calcConfig.insulationPricePerM2,
            subtotal: sysSub,
            note: '10% hálóátfedéssel',
          },
          { name: 'Szigetelő táblák (0,5 m²/db)', quantity: String(ins.boardPcs), unit: 'db' },
          { name: 'Ragasztó- és beágyazó habarcs', quantity: String(ins.adhesiveBags), unit: 'zsák', note: '25 kg/zsák' },
          { name: 'Homlokzati dűbel', quantity: String(ins.dowelPcs), unit: 'db', note: '6 db/m²' },
          { name: 'Vakolatalapozó', quantity: String(ins.primerLiters), unit: 'liter' },
        ],
        procurementItems: [
          {
            name: 'Homlokzati hőszigetelő tábla + háló',
            neededText: `${ins.boardPcs} db (${ins.meshM2} m²)`,
            packSizeText: '0,5 m² / tábla',
            orderCountText: `${ins.boardPcs} db`,
            unitPrice: calcConfig.insulationPricePerM2,
            subtotal: sysSub,
          },
          { name: 'Ragasztóhabarcs', neededText: `${ins.adhesiveBags} zsák`, packSizeText: '25 kg / zsák', orderCountText: `${ins.adhesiveBags} zsák` },
          { name: 'Dűbel', neededText: `${ins.dowelPcs} db`, packSizeText: 'db', orderCountText: `${ins.dowelPcs} db` },
        ],
        costBreakdown,
        explanation: {
          formula: 'U = 1 / (R_fal + d / λ + 0,17)',
          steps: [
            `Nettó szigetelendő felület: ${ins.netArea} m².`,
            `Számított hőátbocsátási tényező: U = ${ins.uValue} W/m²K (${ins.passesKNE ? 'megfelel <= 0,24' : 'vastagabb szigetelés javasolt'}).`,
            `Rendszerköltség 10% üvegszövet háló átfedéssel számolva (${ins.meshM2} m²).`,
          ],
        },
      };
    }

    case 'tiling': {
      const t = input.tiling;
      const tileSub = t.type === 'tile' ? Math.round(t.tilesM2 * calcConfig.tilingTilePricePerM2) : 0;
      const adhSub = t.type === 'tile' ? Math.round(t.adhesiveBags * 25 * calcConfig.tilingAdhesivePricePerKg) : 0;
      const areaNum = Number(t.area) || 0;
      return {
        title: 'Vakolat, Esztrich & Burkolat Kalkulátor',
        inputsSummary: [
          { label: 'Munkafolyamat', value: t.type === 'tile' ? `Hidegburkolás (${t.tileSize} cm)` : t.type === 'screed' ? 'Esztrich beton' : 'Gépi vakolás' },
          { label: 'Nettó felület', value: `${t.area} m²` },
          ...(t.type !== 'tile' ? [{ label: 'Rétegvastagság', value: `${t.thicknessMm} mm` }] : []),
          { label: 'Ráhagyás', value: `${t.wastePercent}%` },
        ],
        wasteSummary: t.type === 'tile' ? {
          netQuantity: areaNum,
          wastePercent: t.wastePercent,
          grossQuantity: t.tilesM2,
          unit: 'm²',
        } : undefined,
        materialItems: t.type === 'tile'
          ? [
              { name: `Burkolólap (${t.tileSize} cm)`, quantity: String(t.tilesM2), unit: 'm²', unitPrice: calcConfig.tilingTilePricePerM2, subtotal: tileSub },
              { name: 'Csemperagasztó (25 kg/zsák)', quantity: String(t.adhesiveBags * 25), unit: 'kg', unitPrice: calcConfig.tilingAdhesivePricePerKg, subtotal: adhSub, note: `${t.adhesiveBags} zsák` },
              { name: 'Kenhető vízszigetelés', quantity: String(t.waterproofingKg), unit: 'kg' },
              { name: 'Fugázó anyag', quantity: String(t.groutKg), unit: 'kg' },
              { name: 'Mélyalapozó', quantity: String(t.primerLiters), unit: 'liter' },
            ]
          : [
              { name: 'Szárazhabarcs / Esztrich', quantity: String(t.screedBags), unit: 'zsák', note: '25 kg / zsák' },
              { name: 'Mélyalapozó', quantity: String(t.primerLiters), unit: 'liter' },
            ],
        procurementItems: t.type === 'tile'
          ? [
              { name: `Burkolólap (${t.tileSize} cm)`, neededText: `${t.tilesM2} m²`, packSizeText: 'm²', orderCountText: `${t.tilesM2} m²`, unitPrice: calcConfig.tilingTilePricePerM2, subtotal: tileSub },
              { name: 'Csemperagasztó', neededText: `${t.adhesiveBags * 25} kg`, packSizeText: '25 kg / zsák', orderCountText: `${t.adhesiveBags} zsák`, unitPrice: calcConfig.tilingAdhesivePricePerKg, subtotal: adhSub },
              { name: 'Fugázó + Vízszigetelés', neededText: `${t.groutKg} kg + ${t.waterproofingKg} kg`, packSizeText: 'kg', orderCountText: `${t.groutKg + t.waterproofingKg} kg` },
            ]
          : [
              { name: 'Szárazhabarcs / Esztrich', neededText: `${t.screedBags * 25} kg`, packSizeText: '25 kg / zsák', orderCountText: `${t.screedBags} zsák` },
            ],
        costBreakdown,
        explanation: {
          formula: t.type === 'tile' ? 'A_bruttó = ceil(A_nettó × (1 + r / 100))' : 'Zsák = ceil((A × d_cm × 19 × (1 + r/100)) / 25)',
          steps: t.type === 'tile'
            ? [
                `Nettó burkolandó felület: ${areaNum} m², +${t.wastePercent}% vágási veszteséggel = ${t.tilesM2} m².`,
                `Ragasztószükséglet (${t.tileSize}): ${t.adhesiveBags} zsák (${t.adhesiveBags * 25} kg).`,
              ]
            : [
                `Felület: ${areaNum} m², rétegvastagság: ${t.thicknessMm} mm, ráhagyás: ${t.wastePercent}%.`,
                `Szárazanyag-szükséglet: ${t.screedBags} zsák (25 kg/zsák).`,
              ],
        },
      };
    }

    case 'drywall': {
      const d = input.drywall;
      const boardSub = Math.round(d.boardCount * 2.4 * calcConfig.drywallBoardPricePerM2);
      return {
        title: 'Gipszkarton Kalkulátor',
        inputsSummary: [
          { label: 'Szerkezet', value: d.typeLabel },
          { label: 'Lap típusa', value: d.boardNames },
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
            `A 120×200 cm-es táblaméret (2,4 m²) és 5% vágási ráhagyás alapján: ${d.boardCount} tábla.`,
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
      const cableSub = Math.round(len * calcConfig.cableBasePricePerM + cb.recommendedGauge * calcConfig.cableGaugePricePerMm2);
      return {
        title: 'Kábelméretezés & Feszültségesés',
        inputsSummary: [
          { label: 'Hálózat', value: cb.phase === '1phase' ? '1 fázis (230V)' : '3 fázis (400V)' },
          { label: 'Vezető anyaga', value: cb.material === 'cu' ? 'Réz (Cu)' : 'Alumínium (Al)' },
          { label: 'Teljesítmény / Hossz', value: `${cb.powerKw} kW / ${cb.lengthM} m` },
          { label: 'cos φ', value: cb.cosPhi },
        ],
        materialItems: [
          {
            name: `${cb.material === 'cu' ? 'Réz (Cu)' : 'Alumínium (Al)'} kábel (${cb.recommendedGauge} mm²)`,
            quantity: String(len),
            unit: 'm',
            subtotal: cableSub,
            note: `Alapár ${calcConfig.cableBasePricePerM} Ft/m + ${cb.recommendedGauge} mm² × ${calcConfig.cableGaugePricePerMm2} Ft`,
          },
        ],
        procurementItems: [
          {
            name: `Kábel ${cb.recommendedGauge} mm² (${cb.material.toUpperCase()})`,
            neededText: `${len} m`,
            packSizeText: 'folyóméter',
            orderCountText: `${len} m`,
            subtotal: cableSub,
          },
        ],
        costBreakdown,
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
          { label: 'Rétegszám / Kiadósság', value: `${p.coats} réteg / ${p.coverage} m²/L` },
          { label: 'Glett vastagság', value: `${p.glettThickness} mm` },
        ],
        materialItems: [
          { name: `Beltéri falfesték (${p.coats} réteg, +10%)`, quantity: String(p.paintLiters), unit: 'liter', unitPrice: calcConfig.paintPricePerLiter, subtotal: paintSub },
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
            `Összes festendő fal- és mennyezetfelület: ${p.totalArea} m².`,
            `Szükséges festékmennyiség (+10% ráhagyással): ${p.paintLiters} liter (${canText}).`,
            `Glettszükséglet (+8% ráhagyással): ${p.glettKg} kg (${p.glettBags} zsák).`,
          ],
        },
      };
    }

    case 'paving': {
      const pv = input.paving;
      const areaNum = Number(pv.area) || 0;
      const stoneSub = Math.round(pv.grossArea * calcConfig.pavingStonePricePerM2);
      const borderSub = Math.round(pv.borderStones * calcConfig.pavingBorderPricePerPiece);
      const bedSub = Math.round(pv.beddingM3 * calcConfig.pavingBeddingPricePerM3);
      return {
        title: 'Térkövezés & Szegélykő Kalkulátor',
        inputsSummary: [
          { label: 'Nettó terület / Kerület', value: `${pv.area} m² / ${pv.perimeter} fm` },
          { label: 'Vastagság / Kötés', value: `${pv.thickness}, ${pv.pattern === 'diagonal' ? 'átlós' : 'normál'}` },
          { label: 'Ágyazat vastagság', value: `${pv.beddingThickness} cm` },
          { label: 'Vágási ráhagyás', value: `${pv.wastePercent}%` },
        ],
        wasteSummary: {
          netQuantity: areaNum,
          wastePercent: pv.wastePercent,
          grossQuantity: pv.grossArea,
          unit: 'm²',
        },
        materialItems: [
          { name: `Térkő (${pv.thickness})`, quantity: String(pv.grossArea), unit: 'm²', unitPrice: calcConfig.pavingStonePricePerM2, subtotal: stoneSub },
          { name: 'Kerti szegélykő (1 m/db)', quantity: String(pv.borderStones), unit: 'db', unitPrice: calcConfig.pavingBorderPricePerPiece, subtotal: borderSub },
          { name: 'Zúzottkő ágyazat (0/4 murva)', quantity: String(pv.beddingM3), unit: 'm³', unitPrice: calcConfig.pavingBeddingPricePerM3, subtotal: bedSub },
          { name: 'Szegély-beton (C16)', quantity: String(pv.borderConcreteM3), unit: 'm³' },
          { name: 'Kvarchomok (fugázáshoz)', quantity: String(pv.jointSandKg), unit: 'kg' },
        ],
        procurementItems: [
          { name: `Térkő (${pv.thickness})`, neededText: `${pv.grossArea} m²`, packSizeText: '10 m² / raklap', orderCountText: `${pv.pallets} raklap`, unitPrice: calcConfig.pavingStonePricePerM2, subtotal: stoneSub },
          { name: 'Szegélykő', neededText: `${pv.borderStones} db`, packSizeText: 'db (1 fm)', orderCountText: `${pv.borderStones} db`, unitPrice: calcConfig.pavingBorderPricePerPiece, subtotal: borderSub },
          { name: 'Ágyazó murva', neededText: `${pv.beddingM3} m³`, packSizeText: 'm³', orderCountText: `${pv.beddingM3} m³`, unitPrice: calcConfig.pavingBeddingPricePerM3, subtotal: bedSub },
        ],
        costBreakdown,
        explanation: {
          formula: 'A_bruttó = A_nettó × (1 + r / 100)',
          steps: [
            `${pv.pattern === 'diagonal' ? 'Átlós' : 'Normál'} kötéshez alkalmazott vágási ráhagyás (+${pv.wastePercent}%): bruttó térkő = ${pv.grossArea} m² (${pv.pallets} raklap).`,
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
      const pipeSub = Math.round(uf.totalPipeM * calcConfig.underfloorPipePricePerM);
      const screedSub = Math.round(uf.screedM3 * calcConfig.underfloorScreedPricePerM3);
      const circSub = Math.round(uf.circuits * calcConfig.underfloorCircuitPrice);
      return {
        title: 'Padlófűtés Csőhossz & Körszám',
        inputsSummary: [
          { label: 'Fűtött alapterület', value: `${uf.area} m²` },
          { label: 'Épület szigeteltsége', value: uf.insulationLabel },
          { label: 'Csőosztás / Max. körhossz', value: `${uf.spacing} / ${uf.maxCircuit} m` },
        ],
        materialItems: [
          { name: 'PE-RT / Alu-PEX cső (+8% gerinc)', quantity: String(uf.totalPipeM), unit: 'm', unitPrice: calcConfig.underfloorPipePricePerM, subtotal: pipeSub },
          { name: 'Esztrich beton (6,5 cm)', quantity: String(uf.screedM3), unit: 'm³', unitPrice: calcConfig.underfloorScreedPricePerM3, subtotal: screedSub },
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
          ],
          note: 'Figyelem: tájékoztató előméretezés! A tényleges hőtechnikai és hidraulikai méretezést épületgépész szakembernek kell jóváhagynia.',
        },
      };
    }
  }
}
