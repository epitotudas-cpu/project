# ÉpítőTudás – Tananyagszerkesztő Stúdió
## Teljes fejlesztési roadmap és megvalósítási terv

**Dokumentum státusza:** élő fejlesztési roadmap  
**Utolsó frissítés:** 2026. december 30.  
**Repository:** `epitotudas-cpu/project`  
**Fő ág:** `main`  
**Projekt:** ÉpítőTudás – Tanulási Rendszer és Tananyagszerkesztő Stúdió

---

## 1. Vízió

A Tananyagszerkesztő Stúdió célja, hogy az ÉpítőTudás oktatói modern, jól strukturált, látványos és interaktív szakmai tananyagokat készíthessenek. A tananyag ne egyszerű szöveges cikk legyen képekkel, hanem digitális szakmai oktatóanyag: képekkel, videókkal, interaktív jelölésekkel, 3D modellekkel, animált folyamatokkal és tudásellenőrzéssel.

A hosszú távú cél egy olyan egységes szerkesztői munkakörnyezet, amelyben az oktató:
- hagyományos szöveges és strukturált tananyagot készít;
- képet, videót és dokumentumot használ;
- képeken nyilakat, számozásokat és kattintható magyarázatokat helyez el;
- meglévő 3D modelleket tölt fel és tesz interaktívvá;
- egyszerű 3D szerkezeteket közvetlenül a szerkesztőben állít össze;
- rétegeket, metszeteket és robbantott ábrákat készít;
- lépésenkénti, animált szakmai folyamatokat állít össze;
- interaktív feladatokat kapcsol a tananyaghoz.

A tanuló mindezt a tananyagoldalon, külön alkalmazás telepítése nélkül, asztali és mobil böngészőből használhatja.

## 2. Alapelvek és korlátok

### 2.1. Meglévő rendszer megőrzése

- A fejlesztés a jelenlegi Tanulási Rendszerre, tananyagokra, fejezetekre és tartalomrendererre épül.
- Nem készül párhuzamos tananyag- vagy szerkesztőrendszer.
- A meglévő mentési, jogosultsági és megjelenítési működést meg kell őrizni.
- A meglévő tananyagoknak változtatás nélkül továbbra is működniük kell.
- Új adatbázis-séma vagy router/navigáció módosítás nem része az alapértelmezett megoldásnak.
- Ha egy új képességhez séma-, router- vagy több fájlt érintő változás szükséges, előbb hatásvizsgálat és külön jóváhagyás kell.

### 2.2. Fejlesztési munkamódszer

- Minden szakasz előtt read-only technikai audit.
- A legkisebb biztonságos módosítási kör.
- Nincs automatikus refaktor, cleanup vagy architektúraváltás.
- A tesztelés különítse el a kódellenőrzést, a mockolt böngészős tesztet és az éles integrációs tesztet.
- Nem igazolt működés nem jelölhető késznek.
- Élesítés és Git-művelet csak külön engedéllyel.
- Netlify preview/deploy nem használható.

### 2.3. Biztonság és jogosultság

- A fájlfeltöltés önmagában nem jelent nyilvános felhasználási engedélyt.
- A tanári, partneri és adminisztrátori hozzáférés a meglévő jogosultsági rendszerhez igazodjon.
- A privát fájlok hozzáférése nem alapulhat pusztán publikus URL-en.
- A 3D modellek és egyéb fájlok szerveroldali típus-, méret- és jogosultságellenőrzést igényelnek.
- Külső 3D modell vagy beágyazott tartalom nem kaphat korlátlan hozzáférést az alkalmazás környezetéhez.

---

## 3. Jelenlegi rendszer és elkészült képességek

Az alábbi állapot a korábbi fejlesztési és tesztelési jelentések alapján készült. A státuszok a dokumentum frissítésekor ismert állapotot tükrözik; a külön jelölt blokkolt éles teszteket nem szabad teljes éles igazolásként értelmezni.

### 3.1. Tananyag- és szerkesztőrendszer

| Terület | Megvalósult képesség | Állapot |
|---|---|---|
| Tananyag- és fejezetkezelés | Meglévő LearningCourse / LearningChapter rendszer | Kész |
| Tartalomrenderer | Markdown és strukturált tartalomblokkok megjelenítése | Kész |
| Tananyagszerkesztő Stúdió | Teljes képernyős szerkesztési munkafelület | Kész |
| Előnézet és szerkesztési állapot | Élő előnézet, mentési állapot és kilépésvédelem | Kész |
| Visszavonás / újra | Undo/Redo, szerkesztési előzmények | Kész |
| Képfeltöltés | Meglévő learning-media Edge Function és R2-feltöltési útvonal | Kész |
| Kép–szöveg blokkok | Képigazítás, méret, képaláírás, forrás, több bekezdés | Kész |
| Videóblokkok | YouTube és Vimeo videóblokkok | Kész |
| Média újrafelhasználása | Aktuális tananyag és munkamenet képeinek/videóinak újrafelhasználása | Kész, korlátozott médiakör |
| Oktatásmódszertani blokkok | Célok, összefoglalók, kiemelések, figyelmeztetések, checklist | Kész |
| Kapcsolódó kvízek | Tananyaghoz kapcsolt publikált kvízek megjelenítése és indítása | Kész |
| Kérdésszintű diagnosztika | Kérdésenkénti eredmény és magyarázat a támogatott láthatósági szabályokkal | Kész |

### 3.2. Tanulói funkciók és tudásmegtartás

| Terület | Megvalósult képesség | Állapot |
|---|---|---|
| Tanulási folytatás | Utoljára megnyitott fejezet visszaállítása | Kész |
| Interaktív checklist | Fejezetenkénti, felhasználóhoz kötött állapot | Kész |
| Kvízeredmények | Próbálkozások és tananyagvégi összesítés | Kész |
| Ismétlési javaslatok | Sikertelen, gyengébb vagy régebbi eredmények alapján | Kész |
| Kérdésszintű eredménytárolás | `learning_quiz_question_outcomes` és szerveroldali mentés | Implementálva; éles hitelesített teszt hiányos |
| Kérdésstatisztikák | Korábbi próbálkozások összehasonlítása | Implementálva; éles integrációs teszt hiányos |
| Intelligens ismétlőlista | Kérdésenkénti prioritások | Implementálva; éles integrációs teszt hiányos |
| Célzott ismétlés | Kiválasztott hibás kérdések célzott gyakorlása | Implementálva; éles integrációs teszt hiányos |

### 3.3. 6D-2B éles ellenőrzési korlát

A korábbi ellenőrzések szerint:
- TypeScript, ESLint, diff-check és build sikeres.
- Vitest: 46 tesztfájl, 402/402 teszt sikeres.
- A `learning-quiz` Edge Function v5 ACTIVE.
- A szerveroldali RPC-jogosultságok és az anon hozzáférés tiltása ellenőrizve.
- A célzott mód mockolt böngészős tesztjei sikeresek.
- Az éles HTTP validációs hibatesztek sikeresek.

**Még nem igazolt teljesen:** valódi bejelentkezett felhasználóval végzett célzott kvízbeküldés, a kérdésszintű rekordok éles mentése és visszaolvasása, valamint az élő vizsgamód / `score_only` regressziós teszt. Ezekhez biztonságos tesztfelhasználói munkamenet szükséges.

### 3.4. Git-állapot megjegyzés

A roadmap frissítésekor ismert fejlesztési állapot:
- korábbi igazolt alap commit: `65b72a8`;
- a 6D-2B fejlesztésekhez kapcsolódó helyi módosítások és migrációs fájlok a korábbi jelentések szerint még nem voltak commitolva/pusholva;
- több, nem kapcsolódó helyi módosítás is jelen volt.

Ezért a roadmapben leírt funkciók implementáltsága nem jelenti automatikusan azt, hogy minden kapcsolódó helyi változás már a GitHub `main` ágon is megtalálható. A Git-állapotot külön kell ellenőrizni a fejlesztés folytatásakor. A jelen dokumentum frissítése önálló dokumentációs commit.

---

## 4. A teljes fejlesztési roadmap

A már elkészült 2A–6D fejlesztések után a következő nagy fejlesztési terület a 7. fázis: interaktív és vizuális tananyagkészítés.

### 7A – Interaktív képmagyarázó és annotációs szerkesztő

**Cél:** az oktató egy képen pontos, szerkeszthető szakmai jelöléseket és kattintható magyarázatokat tudjon elhelyezni.

**Szerkesztői funkciók:**
- nyíl hozzáadása, mozgatása, forgatása, méretezése és törlése;
- vonal, kör, pont, keret és számozott jelölés;
- szín, vonalvastagság és jelölési stílus beállítása;
- cím és részletes magyarázat hozzárendelése;
- jelölések sorrendjének és láthatóságának kezelése;
- visszavonás és újra, ha a meglévő szerkesztési mechanizmus biztonságosan kiterjeszthető.

**Tanulói funkciók:**
- kattintásra vagy érintésre megjelenő magyarázat;
- mobilon is könnyen kiválasztható jelölések;
- billentyűzettel használható interakciók;
- reszponzív pozíciók, amelyek nem csúsznak el képméretezéskor.

**Elfogadási feltételek:**
- a mentett jelölések a tanulói oldalon ugyanazon képrészletre mutatnak;
- a jelölések méretezés és reszponzív tördelés mellett is helyesek;
- a magyarázat kattintással, érintéssel és billentyűzettel is elérhető;
- a régi képblokkok változatlanul működnek.

### 7B – GLB/GLTF modellfeltöltés és interaktív megjelenítő

**Cél:** meglévő 3D modellek feltöltése, ellenőrzött tárolása és tananyagba illesztése.

**Tervezett formátumok:**
- elsődlegesen GLB;
- GLTF csak a kapcsolódó erőforrások és útvonalak biztonságos kezelésével.

**Funkciók:**
- modellfeltöltés;
- modell előnézete a szerkesztőben;
- forgatás, nagyítás és mozgatás;
- kamera alaphelyzetbe állítása;
- teljes képernyős megjelenítés, ha a meglévő UI ezt támogatja;
- háttér és megjelenítési beállítások;
- modellhez tartozó cím, leírás és forrás;
- tanulói oldali interaktív megjelenítés.

**Technikai vizsgálati pontok:**
- Three.js és React Three Fiber alkalmassága;
- GLB/GLTF parser és függőségek;
- fájlméret- és MIME-ellenőrzés;
- modellgeometria, textúra és memóriahasználat;
- R2 hozzáférés és jogosultság;
- külső erőforrások és nem megbízható modellek kockázatai.

**Elfogadási feltételek:**
- támogatott modell feltölthető és mentés után is megjelenik;
- a modell interaktívan forgatható és nagyítható;
- jogosulatlan felhasználó nem fér hozzá privát modellhez;
- gyengébb mobil eszközön is van használható fallback vagy érthető hibaállapot.

### 7C – Saját egyszerű 3D szerkesztő

**Cél:** az oktató külső modellezőprogram nélkül is össze tudjon állítani egyszerű szakmai szerkezeteket.

**Elsőként támogatandó objektumok:**
- doboz / téglatest;
- henger;
- gömb;
- sík és egyszerű felület;
- később profilok és egyéb építőipari formák, ha indokolt.

**Szerkesztési műveletek:**
- objektum létrehozása és törlése;
- pozíció, forgatás és méretezés;
- objektum kijelölése;
- szín és alapanyag-jellegű megjelenés;
- objektum duplikálása;
- objektumok elrejtése és megjelenítése;
- csoportosítás, ha a kezdeti modellstruktúra ezt biztonságosan támogatja;
- pontos méretadatok megadása.

**Oktatási célú kimenet:**
- egyszerű zsaluzat- és szerkezeti összeállítások;
- réteges fal- és födémszerkezetek;
- egyszerű csomópontok;
- alkatrészek elhelyezése és egymáshoz viszonyított bemutatása.

**Elfogadási feltételek:**
- a szerkesztőben létrehozott modell menthető és újranyitható;
- a geometria és transzformációk nem változnak meg újranyitáskor;
- a tanulói megjelenítő ugyanazt a modellt mutatja;
- a szerkesztő használható marad a meglévő tananyagoknál.

### 7D – 3D rétegek, robbantott ábrák és metszetek

**Cél:** összetett szerkezetek felépítésének és belső részeinek szemléltetése.

**Funkciók:**
- objektumok és rétegek csoportosítása;
- rétegek ki- és bekapcsolása;
- rétegek áttetszővé tétele;
- robbantott nézet;
- robbantási távolság szabályozása;
- metszősík és metszetnézet;
- rétegenkénti címke és magyarázat;
- alaphelyzet és mentett nézetek.

**Elfogadási feltételek:**
- a tanuló önállóan be- és kikapcsolhatja a rétegeket;
- a robbantott nézet nem módosítja az eredeti modell geometriáját;
- a mentett nézetek reprodukálhatók;
- a funkciók mobilon is vezérelhetők.

### 7E – Animált szakmai folyamatok

**Cél:** a kivitelezési és szerelési folyamatok időben, lépésről lépésre legyenek bemutathatók.

**Funkciók:**
- lépések és idővonal;
- objektumok mozgatása, megjelenítése és elrejtése;
- rétegek fokozatos hozzáadása;
- lejátszás, szünet, előre- és visszalépés;
- sebességszabályozás;
- lépésenkénti magyarázat;
- animációhoz kapcsolt ellenőrző kérdés.

**Példák:**
- zsaluzat összeállítása;
- vasalás elhelyezése;
- betonozási folyamat;
- falrétegek felépítése;
- szerkezeti elemek szerelési sorrendje.

**Elfogadási feltételek:**
- az animáció ugyanúgy fut a szerkesztői előnézetben és a tanulói oldalon;
- a lejátszás megállítható és visszaléptethető;
- a lépésekhez tartozó magyarázat szinkronban marad;
- a mozgás nem okoz használhatatlan teljesítményproblémát.

### 7F – Interaktív 3D oktatási feladatok

**Cél:** a tanuló ne csak nézze, hanem aktívan használja és értelmezze a 3D modellt.

**Tervezett feladatok:**
- szerkezeti elem felismerése;
- megfelelő réteg kiválasztása;
- hibás elhelyezés felismerése;
- szerelési sorrend összeállítása;
- hiányzó elem azonosítása;
- kattintható 3D hotspotok;
- modellhez kapcsolt kérdések és visszajelzések.

**Elfogadási feltételek:**
- a feladat eredménye a meglévő tanulási és kvízrendszerrel összehangolt;
- a tanulói válaszok nem fedik fel előre a megoldást;
- a feladat mobilon és billentyűzettel is használható;
- a meglévő eredmény- és jogosultsági logika nem sérül.

### 7G – Közös vizuális tananyag-eszköztár és minőségbiztosítás

**Cél:** a képes, 3D és animált tartalmak egységesen kezelhetők és újrafelhasználhatók legyenek.

**Feladatok:**
- képmagyarázatok és 3D tartalmak közös médiakezelési elve;
- címek, leírások, források és alternatív szövegek;
- betöltési állapotok és hibakezelés;
- modell- és animációméret-korlátok;
- teljesítménymérés;
- hozzáférhetőségi ellenőrzés;
- tanulói és szerkesztői előnézet egyezősége;
- régi tananyagok regressziós tesztje.

---

## 5. Javasolt technológiai irány

A technológiai döntés a 7. fázis read-only auditjának eredménye után véglegesíthető. Előzetes irány:

| Terület | Vizsgálandó megoldás | Megjegyzés |
|---|---|---|
| 3D renderelés | Three.js | WebGL-alapú 3D megjelenítés |
| React integráció | React Three Fiber | React-kompatibilis 3D jelenet |
| 3D segédeszközök | Drei | Kamera, vezérlés és gyakori 3D elemek |
| Modellformátum | GLB / GLTF | Elsődleges csereformátum |
| Modelloptimalizálás | glTF Transform és kapcsolódó eszközök | Csak audit és biztonsági vizsgálat után |
| Képmagyarázat | meglévő rendererhez illeszkedő SVG/HTML annotációs réteg | A képpozíciók normalizált koordinátákkal tárolhatók, ha a meglévő blokkstruktúra támogatja |
| Animáció | 3D jelenet idővonal- és állapotkezelése | A kezdeti körben egyszerű, determinisztikus animációk |

A technológiai táblázat javaslat, nem telepítési vagy architektúradöntés. Csomag telepítése előtt ellenőrizni kell a jelenlegi függőségeket, a buildet, a böngészőtámogatást és a bundle méretet.

---

## 6. Adat- és tartalomkezelési elvek

### 6.1. Meglévő tartalomblokkok elsődlegessége

Elsőként azt kell megvizsgálni, hogy a meglévő `[EPITOTUDAS_BLOCKS_DATA:...]` tartalomformátum és a jelenlegi renderer képes-e az új elemek tárolására és megjelenítésére.

Lehetséges tartalmi típusok:
- image annotation;
- 3D model viewer;
- 3D scene;
- 3D layer/exploded view;
- 3D animation;
- interactive 3D task.

Ezek csak tervezett logikai típusok; a konkrét mezők és tárolási forma az audit után határozható meg.

### 6.2. Mentés és kompatibilitás

- A meglévő mentési útvonalat kell újrahasználni, ha az biztonságosan támogatja az új tartalmat.
- A régi blokkokat az új renderernek változtatás nélkül kell megjelenítenie.
- Ismeretlen vagy hibás új blokk ne törje össze a teljes tananyagoldalt.
- Nagy 3D bináris fájlt ne tároljunk közvetlenül a tananyag JSON-ban; a tananyag a biztonságosan elérhető fájlra és a szükséges megjelenítési adatokra hivatkozzon.
- A modell szerkesztési leírását és a modellfájlt külön kell kezelni, ha ezt a meglévő infrastruktúra lehetővé teszi.

### 6.3. Médiabiztonság

- Fájlméret- és formátumkorlátozás.
- MIME és fájlszerkezet ellenőrzése.
- GLTF külső erőforrás-hivatkozásainak ellenőrzése.
- Modellbetöltéskor idő- és memóriahatárok.
- Jogosultságellenőrzés feltöltéskor és megjelenítéskor.
- Privát és publikus média elválasztása a meglévő R2 biztonsági modell szerint.

---

## 7. Teljesítmény, reszponzivitás és hozzáférhetőség

Minden új vizuális funkciónál kötelező ellenőrizni:

- 390 × 844 mobil;
- 768 × 1024 tablet;
- 1440 × 900 desktop;
- vízszintes túlcsordulás;
- betöltési idő és bundle-növekedés;
- WebGL hiánya vagy hibája;
- memóriahasználat és nagy modell kezelése;
- billentyűzetes vezérlés;
- érintéses vezérlés;
- szöveges alternatíva és magyarázat;
- loading, empty és error állapotok.

A 3D nem lehet az egyetlen információhordozó: a szerkezeti magyarázatnak szövegesen is elérhetőnek kell maradnia.

---

## 8. Fejlesztési és tesztelési kapuk

Minden szakasz az alábbi kapukon haladjon át:

1. **Read-only audit:** jelenlegi kód, adatfolyam, jogosultság és függőségek.
2. **Hatókör:** pontosan mely fájlok és működések érintettek.
3. **Kockázatvizsgálat:** mentés, adatkompatibilitás, hozzáférés, teljesítmény.
4. **Jóváhagyás:** csak a felhasználó kifejezett engedélyével indulhat a módosítás.
5. **Implementáció:** a legkisebb biztonságos változtatás.
6. **Automatikus tesztek:** TypeScript, ESLint, Vitest, diff-check és build.
7. **Böngészős teszt:** szerkesztő, előnézet, tanulói nézet, mobil és desktop.
8. **Éles integrációs teszt:** csak biztonságos tesztadatokkal és megfelelő jogosultsággal.
9. **Git és élesítés:** külön engedély alapján.

Egy szakasz csak akkor jelölhető késznek, ha a hozzá tartozó elfogadási feltételeket ténylegesen ellenőrizték.

---

## 9. Haladáskövető

| Azonosító | Fázis | Státusz | Megjegyzés |
|---|---|---|---|
| 2A–2C | Tananyag- és Stúdióalapok | Kész | Meglévő tananyag- és renderer-rendszer |
| 3A | Képfeltöltés | Kész | learning-media és R2 |
| 3B | Kép–szöveg blokkok | Kész | Reszponzív megjelenítés |
| 3C | Videókezelés | Kész | YouTube és Vimeo |
| 3D | Média újrafelhasználása | Kész, korlátozott | Aktuális tananyag és munkamenet |
| 4 | Oktatásmódszertani elemek | Kész | Célok, összefoglalók és gyakorlati blokkok |
| 5 | Rendszervalidáció | Kész | A korábbi validáció hatókörében |
| 6A | Tanulási folytatás | Kész | Fejezetpozíció és navigáció |
| 6B | Interaktív checklist | Kész | Felhasználó- és fejezetszintű állapot |
| 6C-1 | Kapcsolódó tudásellenőrzés | Kész | Publikált kvízek |
| 6C-2 | Tanulói eredmények | Kész | Kvízszintű statisztikák |
| 6D-1 | Ismétlési javaslatok | Kész | Kvízszintű ajánlások |
| 6D-2A | Kérdésszintű diagnosztika | Kész | Eredmények és szűrés |
| 6D-2B-1 | Kérdésszintű tartós mentés | Implementálva | Éles hitelesített teszt hiányos |
| 6D-2B-2 | Eredmények összehasonlítása | Implementálva | Éles visszaolvasási teszt hiányos |
| 6D-2B-3 | Intelligens ismétlőlista | Implementálva | Mockolt E2E sikeres |
| 6D-2B-4 | Célzott ismétlés | Implementálva | Éles hitelesített teszt hiányos |
| 7.0 | Vizuális fejlesztések technikai auditja | Következő | READ-ONLY felmérés |
| 7A | Interaktív képmagyarázó | Tervezett | Nyilak, jelölések, hotspotok |
| 7B | GLB/GLTF feltöltés és megjelenítő | Tervezett | Meglévő modellek |
| 7C | Saját 3D szerkesztő | Tervezett | Egyszerű szerkezeti modellek |
| 7D | Rétegek, robbantott ábrák, metszetek | Tervezett | 3D oktatási nézetek |
| 7E | Animált szakmai folyamatok | Tervezett | Idővonalas bemutatók |
| 7F | Interaktív 3D feladatok | Tervezett | Tanulói interakciók |
| 7G | Közös vizuális eszköztár és minőségbiztosítás | Tervezett | Integráció és regresszió |

| Fázis | Állapot | Megjegyzés |
|---|---|---|
| 0. Kiinduló állapot és audit | Tervezett | A korábbi részleges auditot teljesíteni és frissíteni kell |
| 1. Stúdió felületének terve | Tervezett | Elrendezés és működési terv jóváhagyása |
| 2. Teljes képernyős szerkesztő | Tervezett | Élő előnézet és jobb oldali panel |
| 3. Képek és YouTube | Tervezett | Fejezetenkénti média |
| 4. Tartalmi blokkok | Tervezett | Tankönyvszerű leckeelemek |
| 5. Központi médiatár | Tervezett | R2 és jogosultságok |
| 6. 3D szemléltetés | Tervezett | Formátum- és teljesítményvizsgálat |
| 7. Próbaüzem és élesítés | Tervezett | Szerepkörös tesztek |
| 7E. Animált 3D szakmai folyamatok (7E-1–7E-4) | Technikai & lokális QA PASS (hálózati E2E nyitott) | Adatmodell, szerkesztői fül, tanulói lejátszó és 100-obj benchmark kész; éles DB/R2 írás tiltva, staging nincs |
| 7F. Interaktív 3D oktatási feladatok | Előkészítés kész | Követelményspecifikáció és MVP-terv rögzítve; fejlesztés jóváhagyásra vár |

### Munkamenet-szabály

Minden fejlesztési alkalom végén frissíteni kell:
1. Melyik fázison dolgoztunk?
2. Mi készült el ténylegesen?
3. Mely fájlok változtak?
4. Milyen tesztek futottak le, és mi lett az eredmény?
5. Mi a következő konkrét lépés?
6. Van-e nyitott döntés vagy kockázat?

Így egy megszakadt beszélgetés után is ebből a dokumentumból folytatható a munka.

---

## 10. Következő konkrét lépés

**7.0 – Read-only technikai audit.**

Az auditnak választ kell adnia:
- hogyan bővíthető a meglévő `EditCourseModal` és `ArticleContentRenderer`;
- a meglévő tartalomblokk-formátum alkalmas-e képmagyarázat és 3D tartalom tárolására;
- milyen 3D csomagok vannak már a projektben;
- a jelenlegi `learning-media` és R2 megoldás alkalmas-e GLB/GLTF fájlokra;
- hogyan valósítható meg a feltöltött modell és a saját 3D szerkesztő közös tananyagba illesztése;
- milyen fájlokat érintene az első fejlesztés;
- milyen kockázatok és teljesítménykorlátok vannak.

**A dokumentum a projekt közös fejlesztési térképe.** A státuszokat csak ténylegesen elvégzett és ellenőrzött munka után szabad frissíteni.

---

## 11. 7E Fázis lezárása – Animált szakmai folyamatok (2026. december 31.)

**Branch:** `feature/7b-3d-models` (kiinduló commit: `2a12920e36c1ed64f5ffd0af7821d85ec2224eba`, helyi módosításként)

### 11.1. Megvalósított szakaszok
- **7E-1 – Adatmodell és biztonságos alapok (`src/lib/model3dScene.ts`, `src/lib/model3dGlbExport.ts`, `src/components/Model3DViewer.tsx`):**
  - Opcionális `Model3DAnimationStep`, `Model3DAnimationObjectState` és `Model3DSceneProject.animationSteps` bevezetése (`version: 1` változatlan, régi `sceneData` visszafelé kompatibilis).
  - Szanitizáló és CRUD segédfüggvények (`sanitizeAnimationSteps`, `createAnimationStep`, `updateAnimationStep`, `renameAnimationStep`, `deleteAnimationStep`, `moveAnimationStepOrder`, `captureAnimationStepFromScene`, `resolveAnimationStepObjectTarget`).
  - GLB export bővítése: az alapjelenetben rejtett, de legalább egy animációs lépésben `visible: true` állapotú objektumok `initialVisible: false` metaadattal bekerülnek a GLB-be (`GLTFExporter` `onlyVisible: false`), míg a végig rejtett objektumok kimaradnak.
  - A `Model3DViewer` `MatchedViewerNodeEntry` struktúrája rögzíti az `originalPosition`, `originalRotation`, `originalScale` és `originalVisible` értékeket.
- **7E-2 – Szerkesztői felület és előnézeti lejátszó (`src/components/Model3DEditorModal.tsx`, `src/components/Model3DEditorCanvas.tsx`):**
  - Új **„Folyamat”** fül a 3D Szerkesztő Stúdióban: lépésrögzítés tiszta JSON-ként (kamera, metszetsíkok, objektumállapotok az eredeti jelenet módosítása nélkül), inline átnevezés, leírás, `DurationMsInput` (100–30000 ms), fel/le sorrendezés, törlés.
  - Nem-destruktív előnézeti lejátszó: Lejátszás/Szünet, Újraindítás, Előző/Következő lépés, `0.5x` / `1x` / `2x` sebesség, `Vector3.lerp` + `Quaternion.slerp` interpoláció, és teljes visszaállítás *Alapállapot* gombra vagy modal bezárásakor.
- **7E-3 – Tanulói animációlejátszó (`src/components/Model3DViewer.tsx`):**
  - Csak akkor jelenik meg, ha `sceneData.animationSteps` tartalmaz legalább 1 érvényes lépést; statikus modelleknél változatlan UI.
  - Lejátszás/Szünet (előrehaladás megőrzésével), Újraindítás, Előző/Következő, `0.5x`/`1x`/`2x` sebesség, folyamatjelző sáv, lépéscím és szakmai magyarázat.
  - `THREE.Vector3` és `THREE.Quaternion.slerp` alapú nem-halmozódó interpoláció `objectId` párosítással (régi `objectId` nélküli GLB esetén biztonságos fallback), kézi `OrbitControls` interakcióval megszakítható kameraátmenetek, lépésenként frissülő `clippingPlanes`, és teljes `RAF` / WebGL cleanup.
- **7E-4 – Integrációs QA és célzott hibajavítás:**
  - Desktop (`1280×800`) és mobil (`390×844`) szerkesztői WebGL böngészős QA sikeres (5 objektum, 3 lépés, konzol- és túlcsordulás-mentes).
  - 100 objektumos, 10 lépéses teljesítményteszt (`Model3DViewer.test.ts`): GLB `686 624 B`, export `150.5 ms`, `GLTFLoader` betöltés `167.5 ms`, 20 interpolációs frame `21.2 ms`, heap `40.09 MB`.
  - Feltárt és javított hiba: `DurationMsInput` fókusz közbeni gépelés-clampelési hiba javítva a `Model3DEditorModal.tsx`-ben.

### 11.2. Ellenőrzési eredmények (7E-4 után)
- **Vitest:** `50/50` tesztfájl PASS, `437/437` teszt PASS.
- **TypeScript (`tsc --noEmit`):** PASS (`0` hiba).
- **ESLint:** `0` error, `5` meglévő `react-refresh/only-export-components` warning (`Model3DViewer.tsx`).
- **Production build (`npm run build`):** PASS.
- **Desktop és mobil szerkesztői böngészős tesztek:** PASS.

### 11.3. Fennmaradó korlátozás (nyitott hálózati validáció)
> **FONTOS:** A 7E teljes **mentés → R2 feltöltés → tanulói kurzusoldal** adatfolyam **nem lett éles környezetben végponttól végpontig tesztelve**. Ennek oka, hogy jelenleg nincs elkülönített staging Supabase-adatbázis és staging R2 bucket, éles adatokkal pedig nem végzünk tesztírást.
> Ezért a 7E fázis:
> - **technikai és lokális QA szempontból sikeres**,
> - **teljes hálózati integrációs validáció szempontjából még nem lezárt**.

---

## 12. 7F Előkészítés – Interaktív 3D oktatási feladatok

### 12.1. Cél és alapelv
A tanuló a 3D modellek és animált folyamatok megtekintése mellett interaktív gyakorlófeladatokat is megoldhasson közvetlenül a `Model3DViewer` komponensben, a meglévő `Model3DSceneProject` (`sceneData`) JSON-struktúrára és az `objectId` alapú GLB-párosításra építve, **Supabase-séma- és router-módosítás nélkül**.

### 12.2. Feladattípusok technikai megvalósíthatósága

| Típus | Működés | Adatmodell & `objectId` | Technikai megvalósíthatóság |
|---|---|---|---|
| **A. Objektumfelismerés (MVP)** | „Kattints a megnevezett szerkezeti elemre!” – helyes/helytelen visszajelzés | `targetObjectId` -> `userData.objectId` | **Magas (ajánlott MVP):** `THREE.Raycaster` a `Model3DViewer`-ben (`<= 5px` pointer elmozdulás, `OrbitControls` megtartva) |
| **B. Sorrendbe rendezés** | Elemek/lépések helyes technológiai sorrendbe állítása | `orderedObjectIds` vagy `animationSteps` ID-k | **Magas:** UI lista + opcionális 3D kijelölési kiemelés |
| **C. Objektumhoz kapcsolódó kérdés** | Objektum kiválasztása után feleletválasztós kérdés + magyarázat | `objectId` + `question`, `options`, `correctIndex` | **Magas:** `A` típus raycast kijelölésére és kvíz UI-ra épül |
| **D. Interaktív folyamatfeladat** | A 7E folyamat adott pontján a következő lépés/elem kiválasztása | `animationSteps` ID + elvárt válasz | **Közepes:** a 7E `jumpToAnimationStep` motorra épül |
| **E. Metszet- és rétegfeladatok** | Adott réteg/belső elem azonosítása metszet segítségével | `objectId -> sceneObject.layerId -> layers` + `clippingPlanes` | **Közepes:** réteg-feloldás `sceneData`-ból már lehetséges, metszet bekapcsolása utáni raycast figyeléssel |

**Régi tananyagok kompatibilitása:** opcionális `interactiveTasks?: Model3DInteractiveTask[]` mező a `Model3DSceneProject`-ben (`version: 1` marad); `objectId` nélküli régi GLB-knél a 3D kijelöléses feladatok nem jelennek meg vagy biztonságos jelzéssel tiltva maradnak.

### 12.3. Javasolt 7F MVP és fejlesztési bontás

1. **7F-1 – Adatmodell és `Raycaster` alapok (`model3dScene.ts`, `Model3DViewer.tsx`):**
   - *Cél:* `Model3DInteractiveTask` (`recognition` / `question` alap) típusok, `sanitizeInteractiveTasks`, valamint könnyűsúlyú kattintásos objektumkijelölés (`THREE.Raycaster`, `<= 5px` küszöb) a `Model3DViewer`-ben.
   - *Teszt:* szanitizálás, régi `sceneData` kompatibilitás, mock raycast / `objectId` nélküli fallback.
   - *Kockázat / Komplexitás:* alacsony / közepes (függőség: 7E-1 `objectId` térkép).
2. **7F-2 – MVP Objektumfelismerő feladat szerkesztője és tanulói visszajelzés (`Model3DEditorModal.tsx`, `Model3DViewer.tsx`):**
   - *Cél:* szerkesztői „Feladatok” fül (célobjektum kiválasztása, kérdés/utasítás, magyarázat), tanulói felületen azonnali helyes/helytelen visszajelzés, vizuális kiemelés és pontszámkijelzés (mobilon is kényelmes érintéssel).
   - *Teszt:* feladat CRUD, mentés/visszatöltés, helyes/helytelen ellenőrzés.
   - *Kockázat / Komplexitás:* közepes (függőség: 7F-1).
3. **7F-3 – Sorrendbe rendezés és 7E folyamatfeladatok (`Model3DEditorModal.tsx`, `Model3DViewer.tsx`):**
   - *Cél:* technológiai sorrend-feladatok és 7E `animationSteps`-hez kötött interaktív lépésválasztás.
   - *Teszt:* sorrend-kiértékelés, 7E lépésszinkron.
   - *Kockázat / Komplexitás:* közepes (függőség: 7F-2, 7E-3).
4. **7F-4 – Metszet- és rétegalapú feladatok + 7F QA (`Model3DViewer.tsx`, böngészős tesztek):**
   - *Cél:* réteghez és aktív metszetsíkhoz kötött felismerési feladatok + desktop/mobil QA.
   - *Teszt:* metszet + raycast együttműködés, `objectId` nélküli fallback.
   - *Kockázat / Komplexitás:* közepes (függőség: 7F-2).
