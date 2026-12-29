# ÉpítőTudás – Tananyagszerkesztő Stúdió
## Fejlesztési térkép és megvalósítási terv

**Dokumentum státusza:** tervezési alap  
**Dátum:** 2026. december 29.  
**Érintett termék:** ÉpítőTudás  
**Cél:** a jelenlegi tananyagszerkesztő továbbfejlesztése egy teljes képernyős, élő előnézetes digitális szakmai tankönyv-stúdióvá.

---

## 1. Vízió és alapelvek

A Tananyagszerkesztő Stúdió ne egy kis felugró ablak legyen, hanem egy teljes oldalas munkafelület. A szerkesztő a tananyag elkészítése közben ugyanazt a megjelenést lássa, amit a tanuló a nyilvános oldalon.

A cél nem egy új, párhuzamos oktatási rendszer létrehozása. A meglévő Tanulási Rendszerre, annak tananyagaira és fejezeteire építünk, a meglévő működés megőrzésével.

### Alapelvek

- **Digitális szakmai tankönyv:** visszafogott, jól olvasható, gyakorlatközpontú megjelenés.
- **Teljes képernyős stúdió:** ne a jelenlegi kis modalban történjen a teljes szerkesztés.
- **Élő előnézet:** a szerkesztő folyamatosan lássa a tanulói nézetet.
- **Jobb oldali beállítássáv:** a kiválasztott tananyag, fejezet vagy tartalmi elem beállításai itt jelenjenek meg.
- **Médiatár:** a képek és fájlok központi R2-tárhelyen legyenek, jogosultságokkal és eredetinformációval.
- **Újrafelhasználhatóság:** ugyanaz az engedélyezett gyártói média több tananyagban is felhasználható legyen, felesleges újrafeltöltés nélkül.
- **Jogosultság és licenc:** a feltöltés önmagában nem jelent szabad felhasználási engedélyt.
- **Mobilos olvashatóság:** a szerkesztő elsősorban nagy képernyőn legyen hatékony, a tanulói oldal viszont mobilon is legyen jól használható.
- **Fokozatos fejlesztés:** minden lépés előtt ellenőrzés, kis módosítási kör és teszt.

## 2. A stúdió tervezett munkafelülete

### Fő elrendezés

1. **Központi munkaterület:** a tananyag élő, tanulói megjelenése.
2. **Jobb oldali tulajdonságpanel:** a kijelölt elem beállításai – például cím, szöveg, kép, képaláírás, videó, forrás és megjelenési mód.
3. **Felső eszközsáv:** tananyag címe, mentési állapot, előnézeti mód, visszavonás/újra, mentés és publikálási műveletek – csak a meglévő jogosultságokkal összhangban.
4. **Opcionális tartalomvázlat:** fejezetek és blokkok gyors áttekintése. Ez csak akkor kerüljön be, ha a használhatósági terv indokolja; nem veheti el a helyet az élő előnézettől.

### Szerkesztési élmény

- A tananyag megnyitásakor a teljes oldalas stúdió jelenjen meg.
- A szerkesztő a központi előnézetben kiválaszthasson egy fejezetet vagy tartalmi elemet.
- A jobb oldali panel mindig a kiválasztott elemhez tartozó beállításokat mutassa.
- A változtatások előnézete mentés előtt is frissüljön.
- Legyen egyértelmű a különbség a még nem mentett, a mentett és a publikált állapot között.
- A kilépés vagy bezárás ne veszítse el észrevétlenül a módosításokat; legyen egyértelmű figyelmeztetés a nem mentett változásokról.

## 3. Tartalmi elemek – a digitális tankönyv építőkockái

A tartalom ne kizárólag hosszú szövegből álljon. A szerkesztő fokozatosan támogassa az alábbi elemeket:

| Elem | Elvárt működés |
|---|---|
| Cím és bekezdés | Tagolt, jól olvasható szakmai szöveg |
| Kép | Feltöltés vagy médiatárból kiválasztás, képaláírás és forrás |
| Kép és szöveg | Kétoszlopos vagy egymás alatti elrendezés, mobilon megfelelő tördeléssel |
| Képgaléria | Több kép rendezett bemutatása |
| YouTube-videó | Link beillesztése, ellenőrzött beágyazás és rövid magyarázat |
| Szakmai tipp | Elkülönített, visszafogott kiemelés |
| Figyelmeztetés | Veszély, munkavédelmi vagy technológiai kockázat jól felismerhető jelzése |
| Munkafolyamat | Számozott, lépésenkénti bemutatás |
| Ellenőrzőlista | Gyakorlati ellenőrzési pontok |
| Tudásellenőrzés | A meglévő kvízrendszerrel összehangolt kérdések |
| Letölthető dokumentum | Engedélyezett PDF vagy más dokumentum hivatkozása |
| 3D szemléltetés | Csak a támogatott fájlformátumok és biztonságos megjelenítés ellenőrzése után |

| Interaktív képmagyarázat | Képen elhelyezhető, szerkeszthető nyilak, vonalak, pontok és számozások |
| Kattintható magyarázópont | A tanuló a jelölésre kattintva vagy koppintva részletes magyarázatot kap |

### 3.1. Interaktív képmagyarázatok és jelölések

A tanár a médiatárból kiválasztott vagy saját maga által feltöltött képen szerkeszthető jelöléseket helyezhessen el.

**Szerkesztői funkciók:**
- Nyíl hozzáadása, húzása, forgatása, méretezése és törlése.
- Vonal, kör/pont és számozott jelölés elhelyezése.
- A jelöléshez cím és részletes szakmai magyarázat rendelése.
- A jelölések sorrendjének és megjelenésének kezelése.
- A jelölések pontos pozíciójának megőrzése eltérő képernyőméreteken is.
- Élő előnézet a tanulói nézethez igazodva.

**Tanulói működés:**
- A nyíl vagy jelölő vizuálisan mutassa a kép megfelelő részét.
- Kattintásra vagy érintésre jelenjen meg a hozzá tartozó magyarázat.
- A magyarázat legyen billentyűzettel is elérhető, és mobilon se igényeljen precíz egérmozdulatot.
- A jelölések ne takarják el indokolatlanul a fontos képrészleteket.

**Fontos különbség:** a nyíl önmagában lehet egyszerű vizuális jelölés, a magyarázópont pedig interaktív tartalmi elem. A stúdió mindkettőt támogassa, akár ugyanazon a képen együtt.

**Elfogadási feltétel:** a tanár által elhelyezett és elmentett jelölések a tanulói oldalon ugyanazon a képrészleten jelenjenek meg; a magyarázat kattintással és érintéssel is megnyitható legyen.

**Fontos:** a fenti lista célállapot, nem azt jelenti, hogy minden elem már létezik vagy azonnal megvalósítható a jelenlegi adatmodellben.

## 4. Központi médiatár és R2

### 4.1. Tárolási elv

A képek, videófájlok, dokumentumok és – ha a technikai vizsgálat igazolja – 3D fájlok az R2 tárhelyre kerüljenek. Az alkalmazás a fájlokhoz tartozó adatokat és jogosultságokat a meglévő adatkezelési megoldásokon keresztül kezelje.

Az R2 önmagában nem jogosultságkezelő rendszer. A hozzáférést az ÉpítőTudás hitelesítési és jogosultsági logikájának kell ellenőriznie. Privát fájloknál nem szabad pusztán egy nyilvános URL-re hagyatkozni.

### 4.2. Saját tanári fájlok

- A tanár által feltöltött fájl alapértelmezés szerint a saját médiatárában jelenjen meg.
- Más tanár ne lássa és ne használhassa automatikusan.
- Megosztás csak külön, kifejezett engedéllyel történjen.
- A tanár a saját tananyagaiban használhassa fel a saját fájljait.

### 4.3. Gyártói fájlok

A gyártó a partneri felületén tölthet fel például:

- termékfotókat;
- műszaki rajzokat;
- PDF adatlapokat;
- beépítési útmutatókat;
- oktatóvideókat;
- 3D modelleket és egyéb szakmai fájlokat.

A gyártó fájlonként vagy jól körülhatárolt fájlcsoportonként adhassa meg a felhasználási feltételeket.

### 4.4. Tervezett engedélytípusok

| Engedély | Jelentés |
|---|---|
| Privát | Csak a gyártó és az általa engedélyezett felhasználók férnek hozzá |
| Oktatási felhasználás | Az engedélyezett tanárok beilleszthetik saját tananyagaikba |
| Nyilvános megjelenítés | A tartalom a meghatározott feltételekkel nyilvános tananyagban is megjelenhet |
| Letöltés engedélyezése | A fájl letölthető is, ha ezt a gyártó külön engedélyezi |

Az engedélyek pontos hatályát, időtartamát, területi és felhasználási korlátait a gyártó által elfogadott feltételeknek kell meghatározniuk. A „nyilvánosan megjeleníthető” és a „letölthető” ne legyen automatikusan ugyanaz.

### 4.5. Felhasználás és visszavonás

- A tanár a médiatárban lássa a fájl forrását és felhasználási feltételeit.
- Beillesztés előtt a rendszer ellenőrizze, hogy az adott tanár és tananyag jogosult-e a felhasználásra.
- A rendszer tartsa nyilván, mely tananyagok hivatkoznak egy gyártói fájlra.
- A gyártó visszavonási kérelme ne törölje észrevétlenül a fájlt vagy ne törje el csendben a tananyagokat.
- Visszavonáskor legyen ellenőrizhető folyamat: érintett tananyagok listája, értesítés, felülvizsgálat és a licencfeltételek szerinti további megjelenítés kezelése.
- A fájl cseréje vagy új verziója ne változtassa meg észrevétlenül a már felhasznált tartalmat.

**Jogi ellenőrzési pont:** a gyártó feltöltési nyilatkozatának és a tanárok felhasználási feltételeinek rendezniük kell a szerzői jogokat, a licenc terjedelmét, a visszavonást és a már publikált tananyagok kezelését. Ezt élesítés előtt jogilag ellenőrizni kell.

## 5. Fejlesztési útvonal – mérföldkövek

### 0. fázis – Kiinduló állapot és biztonsági audit

**Cél:** pontosan tudjuk, mi van már készen, és mit szabad módosítani.

Feladatok:
- A jelenlegi Tanulási Rendszer és szerkesztő működésének ellenőrzése.
- A tananyag- és fejezetadatok tényleges mezőinek ellenőrzése.
- A tanulói megjelenítő működésének ellenőrzése.
- A meglévő R2 feltöltési és hozzáférési folyamatok feltérképezése.
- A gyártói és tanári szerepkörök, jogosultságok áttekintése.
- A meglévő komponensek és szolgáltatások újrafelhasználhatóságának felmérése.

**Késznek tekinthető, ha:** van dokumentált jelenállapot, fájllista, kockázatlista és olyan terv, amely nem feltételez nem létező mezőket vagy funkciókat.

### 1. fázis – A stúdió felületének megtervezése

**Cél:** a teljes képernyős munkafelület és az interakciók rögzítése a kód módosítása előtt.

Feladatok:
- Teljes oldalas elrendezés megtervezése.
- Központi élő előnézet meghatározása.
- Jobb oldali beállítássáv megtervezése.
- Felső eszközsáv és mentési állapot megtervezése.
- Asztali és mobil tanulói megjelenés megtervezése.
- Nem mentett módosítások és kilépési helyzetek megtervezése.

**Késznek tekinthető, ha:** a fő képernyő és a legfontosabb szerkesztési folyamatok egyértelműen bemutathatók és jóváhagyhatók.

### 2. fázis – Teljes képernyős szerkesztő és élő előnézet

**Cél:** a jelenlegi kis szerkesztőablak helyett használható stúdió legyen.

Feladatok:
- A meglévő tananyagszerkesztés teljes oldalas megjelenítése.
- Jobb oldali beállítássáv.
- Központi tanulói előnézet.
- A meglévő tananyag- és fejezetmezők szerkesztése.
- Mentési állapot és nem mentett változások kezelése.

**Késznek tekinthető, ha:** a meglévő tananyag szerkeszthető a stúdióban, és az előnézet a tanulói megjelenítéssel egyezik.

### 3. fázis – Képek és YouTube-videók

**Cél:** a tananyag fejezetei ne csak szöveget tartalmazhassanak.

Feladatok:
- Fejezetenkénti kép hozzáadása és előnézete.
- Képaláírás és forrás megadása, ha a meglévő tárolás ezt biztonságosan lehetővé teszi.
- YouTube-link beillesztése és érvényességének ellenőrzése.
- Biztonságos beágyazás.
- A tanulói oldali megjelenítés ellenőrzése.
- Mobilos megjelenés tesztelése.

**Késznek tekinthető, ha:** a szerkesztőben hozzáadott kép és videó a tanulói oldalon is helyesen jelenik meg, és mentés után is megmarad.

### 4. fázis – Tartalmi blokkok

**Cél:** a tananyag valódi, jól tagolt digitális szakmai tankönyvvé váljon.

Feladatok:
- Kép és szöveg kombinációja.
- Interaktív képmagyarázat: szerkeszthető nyilak, vonalak, pontok és számozások elhelyezése.
- Kattintható magyarázópontok, amelyek a tanulói oldalon szakmai leírást nyitnak meg.
- A jelölések pozíciójának és működésének ellenőrzése asztali és mobil nézetben.
- Szakmai tipp és figyelmeztetés.
- Számozott munkafolyamat.
- Ellenőrzőlista.
- Letölthető dokumentum.
- A meglévő kvízekkel való összehangolás.

**Késznek tekinthető, ha:** a tanár egy változatos, jól olvasható leckét tud létrehozni, és a tanulói oldal ugyanazt a tartalmat helyesen jeleníti meg.

### 5. fázis – Központi médiatár

**Cél:** a tanárok és gyártók fájljainak rendezett, jogosultságvezérelt kezelése.

Feladatok:
- Saját tanári médiatár.
- Gyártói médiatár.
- R2 feltöltés és fájlmegjelenítés.
- Kategóriák, keresés és szűrés.
- Forrás és licencinformáció megjelenítése.
- Engedélyezett fájl beillesztése a tananyagba.
- A felhasználások nyilvántartása.

**Késznek tekinthető, ha:** a tanár csak a saját és számára engedélyezett fájlokat látja, és a gyártói fájl újrafeltöltés nélkül, szabályosan beilleszthető.

### 6. fázis – 3D és fejlettebb szemléltetés

**Cél:** összetett szerkezeti és termékbemutatók támogatása.

Feladatok:
- A gyártók által használt 3D fájlformátumok felmérése.
- Böngészőben biztonságosan megjeleníthető formátumok kiválasztása.
- 3D előnézet és tananyagba illesztés.
- Nagy fájlok, teljesítmény és mobilos korlátok tesztelése.

**Késznek tekinthető, ha:** a kiválasztott fájlformátumok megbízhatóan megjelennek, és a fájlok hozzáférése továbbra is jogosultságvezérelt.

### 7. fázis – Próbaüzem és élesítés

**Cél:** a rendszer valós tanárokkal és gyártói tartalmakkal is ellenőrzött legyen.

Feladatok:
- Próba egy saját tanári képpel.
- Próba egy engedélyezett gyártói képpel.
- Próba egy YouTube-videóval.
- Próba egy PDF-fel.
- Jogosultsági tesztek különböző szerepkörökkel.
- Mentés, szerkesztés, előnézet és publikálás tesztelése.
- Hibák javítása és csak ezután élesítés.

**Késznek tekinthető, ha:** a tanár, a gyártó és a tanuló szerepkörében is sikeresek a tesztek, és nincs ismert jogosultsági vagy adatvesztési hiba.

---

## 6. Szerepkörök és felelősségek

| Szerepkör | Fő jogosultság |
|---|---|
| Adminisztrátor | A platform működésének és jogosultságainak kezelése |
| Gyártó / partner | Saját fájlok feltöltése, leírása és felhasználási engedélyeinek kezelése |
| Tanár / oktató | Saját tananyagok szerkesztése, saját és engedélyezett médiák felhasználása |
| Tanuló | Publikált tananyagok megtekintése és a kapcsolódó feladatok elvégzése |

A szerepkörök pontos jogosultságait a jelenlegi ÉpítőTudás jogosultsági rendszeréhez kell igazítani. Nem hozunk létre párhuzamos szerepkör- vagy hozzáféréskezelést.

## 7. Minőségi és elfogadási feltételek

Minden mérföldkőnél ellenőrizni kell:

- A meglévő tananyagok továbbra is megnyithatók.
- A régi tananyagok tartalma nem sérül.
- A mentés és a kilépés kiszámítható.
- Az előnézet és a tanulói megjelenítés egyezik.
- A fájlok hozzáférése nem válik véletlenül nyilvánossá.
- A tanár nem lát más tanár privát fájljaihoz hozzáférést.
- A gyártói fájl csak a megadott engedéllyel használható.
- A mobilos tanulói nézet olvasható.
- A meglévő router és adatbázisséma változatlan marad, kivéve ha később külön, indokolt és jóváhagyott döntés születik.

## 8. Módosítási és fejlesztési korlátok

A projekt biztonságos továbbfejlesztéséhez:

- Elsőként mindig a meglévő kód és adatfolyam megértése történjen meg.
- Ne legyen automatikus refaktor, takarítás vagy architektúraváltás.
- A router és az adatbázisséma nem módosítható ebben a tervben.
- Egy konkrét javítás lehetőleg legfeljebb egy-két fájlt érintsen.
- Ha egy feladat kettőnél több fájlt, új adatmezőt, sémamódosítást vagy routerváltoztatást igényel, a munka álljon meg, készüljön hatásvizsgálat, és külön döntés szükséges.
- Minden módosítás után célzott teszt, majd buildellenőrzés szükséges.
- Élesítés előtt legyen ellenőrizhető commit és visszaállítási lehetőség.

**Fontos realitás:** a teljes stúdió és a jogosultságvezérelt médiatár várhatóan több, egymástól elkülönített fejlesztési lépésből áll. Nem szabad egyetlen nagy módosításként bevezetni. A fenti korlátok miatt minden fázist külön kell felmérni és jóváhagyni.

## 9. Haladáskövető

Ezt a táblázatot minden fejlesztési alkalommal frissíteni kell. A státusz csak ellenőrzött eredmény alapján változhat.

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

**Nem a kódolással kezdünk.** Először a 0. fázis auditját zárjuk le, majd elkészítjük és jóváhagyjuk a teljes képernyős stúdió képernyőtervét.

Az első fejlesztési cél a teljes képernyős szerkesztő és az élő előnézet legyen. A médiatár, a gyártói engedélyek, a videók és a 3D modellek ennek a stúdiónak a későbbi, egymásra épülő képességei.

**A dokumentum a projekt közös fejlesztési térképe.** A státuszokat csak ténylegesen elvégzett és ellenőrzött munka után szabad frissíteni.
