import { readAppConfig, writeAppConfig } from './appConfigService';

export type SoftwareCategory = 'bim_cad' | 'koltsegvetes' | 'statika' | 'projekt';

export interface SoftwareEntry {
  id: string;
  name: string;
  vendor: string;
  category: SoftwareCategory;
  categoryLabel: string;
  license: string;
  platform: string;
  summary: string;
  highlights: string[];
  targetRoles: string[];
  websiteUrl: string;
}

export const SOFTWARE_CATALOG_CONFIG_KEY = '__SYSTEM_CONFIG_SOFTWARE_CATALOG__';

export const SOFTWARE_CATEGORY_LABELS: Record<SoftwareCategory, string> = {
  bim_cad: 'BIM & CAD Tervezés',
  koltsegvetes: 'Költségvetés & Árazás',
  statika: 'Statika & Műszaki Számítás',
  projekt: 'Projekt & Építésvezetés',
};

export const DEFAULT_SOFTWARE_CATALOG: SoftwareEntry[] = [
  {
    id: 'archicad',
    name: 'Graphisoft Archicad',
    vendor: 'Graphisoft',
    category: 'bim_cad',
    categoryLabel: 'BIM & CAD Tervezés',
    license: 'Előfizetés / Oktatási licenc',
    platform: 'Windows, macOS',
    summary:
      'Magyar fejlesztésű, nemzetközileg piacvezető OpenBIM építészeti tervezőszoftver 3D modellalapú dokumentációval és mennyiségszámítással.',
    highlights: [
      'Valós idejű 2D/3D tervdokumentáció',
      'Natív IFC és OpenBIM együttműködés',
      'Beépített konszignáció és mennyiségi kimutatás',
    ],
    targetRoles: ['Építész tervező', 'BIM menedzser', 'Tanuló'],
    websiteUrl: 'https://graphisoft.com/solutions/archicad',
  },
  {
    id: 'autocad',
    name: 'Autodesk AutoCAD',
    vendor: 'Autodesk',
    category: 'bim_cad',
    categoryLabel: 'BIM & CAD Tervezés',
    license: 'Előfizetés / Oktatási licenc',
    platform: 'Windows, macOS, Web',
    summary:
      'Ipari szabványnak számító 2D és 3D CAD rajzolóprogram kiviteli tervekhez, csomóponti részletrajzokhoz és műszaki dokumentációkhoz.',
    highlights: [
      'Univerzális DWG/DXF fájlformátum',
      'Precíz 2D szerkesztés és rétegkezelés',
      'Széleskörű szakági bővítmény-támogatás',
    ],
    targetRoles: ['Tervező', 'Kivitelező', 'Műszaki előkészítő'],
    websiteUrl: 'https://www.autodesk.com/products/autocad/overview',
  },
  {
    id: 'revit',
    name: 'Autodesk Revit',
    vendor: 'Autodesk',
    category: 'bim_cad',
    categoryLabel: 'BIM & CAD Tervezés',
    license: 'Előfizetés / Oktatási licenc',
    platform: 'Windows',
    summary:
      'Multidiszciplináris BIM tervezőkörnyezet építész, tartószerkezeti és épületgépészeti (MEP) szakágak összehangolt modellezéséhez.',
    highlights: [
      'Paraméteres családok és ütközésvizsgálat',
      'Szakági modellek közös koordinációja',
      'Automatizált tervlap- és anyaglisták',
    ],
    targetRoles: ['BIM tervező', 'Épületgépész', 'Tartószerkezeti tervező'],
    websiteUrl: 'https://www.autodesk.com/products/revit/overview',
  },
  {
    id: 'terc-vip',
    name: 'TERC V.I.P. / ÉTDR Költségvetés',
    vendor: 'TERC Kft.',
    category: 'koltsegvetes',
    categoryLabel: 'Költségvetés & Árazás',
    license: 'Kereskedelmi licenc',
    platform: 'Windows',
    summary:
      'A magyar építőipar egyik legelterjedtebb költségvetés-készítő és árelemző rendszere, ÖN-normagyűjteménnyel és naprakész anyagár-adatbázissal.',
    highlights: [
      'Beépített ÖN költségvetési normarendszer',
      'Árazatlan és árazott kiírások exportálása',
      'Kivitelezői ajánlatok gyors összehasonlítása',
    ],
    targetRoles: ['Árajánlat-készítő', 'Műszaki ellenőr', 'Beruházó'],
    websiteUrl: 'https://www.terc.hu/',
  },
  {
    id: 'axisvm',
    name: 'AxisVM',
    vendor: 'Inter-CAD Kft.',
    category: 'statika',
    categoryLabel: 'Statika & Műszaki Számítás',
    license: 'Moduláris licenc / Oktatási verzió',
    platform: 'Windows',
    summary:
      'Magyar fejlesztésű végeselemes (FEM) statikai és dinamikai méretezőszoftver Eurocode-szabvány szerinti vasbeton, acél és fa szerkezetekhez.',
    highlights: [
      'Eurocode (MSZ EN) szerinti méretezés',
      '3D végeselemes modell és szeizmikus analízis',
      'Kétirányú BIM kapcsolat Archicad/Revit felé',
    ],
    targetRoles: ['Statikus tervező', 'Tartószerkezeti mérnök'],
    websiteUrl: 'https://axisvm.eu/',
  },
  {
    id: 'planradar',
    name: 'PlanRadar',
    vendor: 'PlanRadar GmbH',
    category: 'projekt',
    categoryLabel: 'Projekt & Építésvezetés',
    license: 'SaaS előfizetés',
    platform: 'Web, iOS, Android',
    summary:
      'Digitális építési napló, hibafelvételi és kivitelezés-követő platform, amely az alaprajzokon rögzíti a feladatokat, fotókat és átadási jegyzőkönyveket.',
    highlights: [
      'Alaprajzhoz kötött hibajegyek és fotódokumentáció',
      'Offline mobilhasználat az építési területen',
      'Automatikus PDF átadási és műszaki ellenőr riportok',
    ],
    targetRoles: ['Építésvezető', 'Műszaki ellenőr', 'Fővállalkozó'],
    websiteUrl: 'https://www.planradar.com/hu/',
  },
  {
    id: 'dalux',
    name: 'Dalux Field & BIM Viewer',
    vendor: 'Dalux',
    category: 'projekt',
    categoryLabel: 'Projekt & Építésvezetés',
    license: 'Ingyenes Viewer / Pro előfizetés',
    platform: 'Web, iOS, Android',
    summary:
      'Helyszíni BIM modell-megjelenítő és minőségbiztosítási alkalmazás, amellyel a kivitelezők tableten tekinthetik meg a 3D terveket és metszeteket.',
    highlights: [
      'Gyors 3D BIM / IFC modell-nézegető mobilon',
      'AR (kiterjesztett valóság) tervvetítés a helyszínen',
      'Minőségbiztosítási és munkavédelmi ellenőrzőlisták',
    ],
    targetRoles: ['Kivitelező', 'Építésvezető', 'BIM koordinátor'],
    websiteUrl: 'https://www.dalux.com/',
  },
  {
    id: 'sketchup',
    name: 'SketchUp Pro',
    vendor: 'Trimble',
    category: 'bim_cad',
    categoryLabel: 'BIM & CAD Tervezés',
    license: 'Előfizetés / Oktatási',
    platform: 'Windows, macOS, Web',
    summary:
      'Gyors és intuitív 3D látvány- és tömegmodellező eszköz belsőépítészeti, kertépítészeti és koncepciótervek bemutatásához.',
    highlights: [
      'Gyors tanulási görbe és 3D Warehouse könyvtár',
      'Méretezett 2D Layout kimenetek',
      'Látványtervező render bővítmények (V-Ray, Enscape)',
    ],
    targetRoles: ['Belsőépítész', 'Asztalos', 'Kivitelező'],
    websiteUrl: 'https://www.sketchup.com/',
  },
];

export async function listSoftwareCatalog(): Promise<SoftwareEntry[]> {
  try {
    const cloud = await readAppConfig<SoftwareEntry[]>(SOFTWARE_CATALOG_CONFIG_KEY);
    if (Array.isArray(cloud) && cloud.length > 0) {
      return cloud;
    }
  } catch {
    // Fallback to defaults when cloud config is unavailable
  }
  return DEFAULT_SOFTWARE_CATALOG;
}

export async function saveSoftwareCatalog(items: SoftwareEntry[]): Promise<void> {
  await writeAppConfig<SoftwareEntry[]>(SOFTWARE_CATALOG_CONFIG_KEY, items);
}
