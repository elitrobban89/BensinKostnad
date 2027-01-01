# Bränslekostnadsberäkning

[![Build & Test](https://github.com/elitrobban89/BensinKostnad/actions/workflows/node.yml/badge.svg)](https://github.com/elitrobban89/BensinKostnad/actions/workflows/node.yml)

En interaktiv webbkalkylator för att beräkna resekostnaden för bensin-, diesel- och elbilar. Byggd för WordPress och publicerad på [elitrobban.se/branslekostnad-berakning](https://elitrobban.se/branslekostnad-berakning/).

---

## Installera på mobilen

Bränslekostnad går att lägga till som en app på hemskärmen, utan App Store eller Google Play.

- **Android (Chrome):** öppna [elitrobban.se/branslekostnad-berakning](https://elitrobban.se/branslekostnad-berakning/) och tryck på knappen **"Installera Bränslekostnad"** nere till vänster. Syns den inte: menyn ⋮ → **"Lägg till på startskärmen"** eller **"Installera app"**.
- **iPhone (Safari):** öppna sidan, tryck på **Dela** och välj **"Lägg till på hemskärmen"**.

Appen öppnas i ett eget fönster utan adressfält och kräver internet. Stänger man knappen kommer den tillbaka efter 30 dagar.

## Funktioner

- **PWA-stöd** (2026-12-25) — sidan går att installera som app på Android och iPhone. Manifest, ikoner och installationsknapp ligger i CarAdvice (`app-install.js` och `static/app/branslekostnad.json`) och laddas av `bensinkostnad.js`
- **Laddpumpen i chatten** (2026-12-26, `BC_PUMPIS`) — egen figur, halvt bensinpump och halvt laddstolpe, som vinkar med en laddkontakt i knappen och sitter vid svaren. Samtalet har en nattöppen mack i botten (`BC_MACK`), fyra snabbval (`BC_STARTVAL`) ersätter den långa instruktionen, och på liggande telefon får panelen full höjd
- **Chatt som jämför bilar** (2026-12-22, `bcChattSvar`) — "samma resa men med en MG5 eller en Tesla Model 3" ger hela uträkningen direkt. Bilnamn, jämförelse, sparande, priser och milersättning räknas i webbläsaren. Bara öppna frågor går till CarAdvice `POST /api/chat`, med den färdiga beräkningen som underlag, och de drar från samma timpott som bilrådgivningen
- **Snabbknapp i chatten** (2026-12-22, `bcSnabbfraga`) — ett tryck räknar vad man sparar per år på att byta sin bil mot MG5:an eller bil nummer 2. Utan vald bil används Kamiqen och 500 mil. Meningen går också att skriva: "har skoda kamiq, byter till mg5, kör 500 mil per år"
- **Chattens svar som kort** (2026-12-22, `bcChattKort`) — besparingen först, sedan bilarna med stapel och hela räkningen. Utan uträknad resa räknas ett påhittat literpris på körsträckan per år
- **Mörk karta och laddstopp** (2026-12-22, `bcShowMapRoute`, `bcRenderChargeStops`, `bcVisaStopp`) — samma OpenStreetMap-bilder med ett CSS-filter. Rutten är en guldlinje, laddstoppen en tidslinje från A till B, och ett tryck på ett stopp zoomar kartan dit
- **Levande jämförelse** (2026-12-22, `bcRenderComparison`, `bcRitaFlode`, `bcRitaBil2Val`) — formuläret (`.bc-wrap.bc-scen`) och alla resultatrutor (`.bc-driv`) har samma mörka stil. Jämförelsen visas med din bil som måttstock och elbilens laddsätt under en egen rubrik. Så räknade vi är fyra kort i följd, och under fältet för exempelbilen ligger några elbilar som snabbval. Rörelserna startar när rutan syns och är av med `prefers-reduced-motion`
- **Chatten känner till bilarna** (2026-12-22, `bcChattLasFalt`, `bcChattVet`) — bilen i kalkylatorn och bil nummer 2 läses när chatten öppnas och före varje svar, även om de bara är skrivna i fälten. Utan uträknad resa jämförs de på körsträckan per år
- **En resa eller per år** (2026-12-22, `bcSattLage`, `bcInStracka`) — panelen Sträcka har en växlare. I årsläget byts start och mål mot mil per år, hela resultatet gäller året och karta, laddstopp och pendling är dolda. Delade länkar bär läget (`ar=500`)
- **Kostnad per år** (2026-12-22, `bcRenderAr`, `bcChattAr`) — rutan "Vad kostar det per år?" under jämförelsen räknar bilarna på den egna körsträckan (reglage eller fält, sparas i webbläsaren). Ett andra reglage simulerar bensin- eller dieselpriset, till exempel 30 kr, utan att priset i kalkylatorn ändras. I chatten: "jag kör 500 mil per år", även ihop med ett påhittat bensinpris
- **Simulera literpriset i chatten** (2026-12-22, `bcTolkaLiterpris`, `bcChattLiterpris`) — "tänk om bensinen går upp till 30:-" eller "ökar med 5 kr" räknar om resan mot MG5:an eller den bil som nämns, och säger vid vilket bensinpris elbilen blir billigare. Snabbknappar för 20, 25, 30 och 40 kr. Priset i kalkylatorn ändras inte
- **Pumpen hälsar** (2026-12-26, `bcHalsa`) — "Hej, du kan fråga mig!" i en pratbubbla när sidan har landat, en gång per sidvisning och aldrig ovanpå uppstartsskärmen, en öppen chatt eller ett uträknat resultat. Försvinner efter 9 sekunder
- **Chatten smyger fram** (2026-12-22, `bcSmygFram`) — när resultatet rullar in glider den gula blixten fram och säger vad resan hade kostat med en elbil. Glöd, ljuskant och gnistor animerar bara transform och opacity och är avstängda vid `prefers-reduced-motion`. Under en uträkning står ett tips om ETS2 (2028, samma tal som i elbilsappen: `BC_ETS2_KR`) med länk till elbilsappen
- **Byt ut exempelbilen** (2026-12-22, i samma ruta som resten sedan 2026-12-25) — en annan bil skrivs in under jämförelsen. Varje bil räknas på sin egen förbrukning, och en elbil visas både med hemmaladdning och vid publik laddare (5,00 kr/kWh, `BC_LADDPRIS.ac11`)
- **Spara beräkningen i 10 minuter** (2026-12-22, `bcSparaBerakning`) — ligger i webbläsarens localStorage, överlever en omladdning och blir den bil som nästa bil jämförs mot
- **Laddförluster och inga dubbletter** (2026-12-22, `bcApplyEvData`) — CarAdvices elförbrukning är batteri delat med räckvidd. 15 % läggs på för laddförluster, vilket ger tillverkarnas WLTP-värden (MG5 Long Range 1,76, uppgivet 1,75). Samma bil under två namn slås ihop: "MG5 EV Long Range" och "MG5 Long Range" låg båda i listan
- **Aurora bakom kalkylatorn och glaspanel** (2026-09-27) — WordPress-sektionen bakom appen (förut vit) får en mättad aurora i bärnsten, rosa, violett och cyan som driver och skiftar; appens panel blir frostat glas med vandrande färgkant och pulserande färgsken, korten inuti är vita som förut. Första försöket gjorde korten till glas och lades inne i appen — fel yta, och appen var bättre förut
- **Hela kalkylatorn i en vy, med 3D** (2026-12-20, `bcScen`/`bcSamla`) — från 1000 px ligger sträcka, fordon och pris i tre kolumner på en mörk panel; ytterkolumnerna är vinklade inåt och rätas upp vid hover eller fokus. Resultatet har kartan till vänster och siffrorna till höger. På mobil staplas allt, med resultatrutorna två och två. All CSS injiceras från JS:et, så WordPress-blocket behöver inte klistras om
- **Appen är bara kalkylatorn** (2026-12-25, `bcAppLage`) — öppnad från hemskärmen göms WordPress-sidans meny, säljtext och sidfot, och kalkylatorn fyller skärmen. I webbläsaren är sidan oförändrad, men den som varit där förut landar direkt i kalkylatorn. Fälten är 16 px på telefon, för annars zoomar iPhone in när man skriver
- **3D i rullningen på telefonen** (2026-12-21, `bcRullscen`) — under 1000 px lutar korten, kartan och resultatet bakåt (upp till 18°) när de rullar in nerifrån och när de lämnar uppåt, och rätar upp sig i mitten av skärmen. Kortet man skriver i ligger alltid plant, och dolda delar lämnas i fred. Står still vid `prefers-reduced-motion`
- **Gula knappen "Räkna ut kostnaden"** (`bcGlasknapp`, gul sedan 2026-12-22) — samma glöd som chatten: gul yta, vandrande ljuskant och ett sken som andas bakom. Kostnaden i resultatet är en mörk ruta med gult lysande tal. På telefon står kanten still, och allt är avstängt vid `prefers-reduced-motion`. På bred skärm ligger jämförelsen och årskostnaden bredvid varandra
- **Scrollar till resultatet** efter beräkningen — förut scrollades kartan till "närmaste" läge och resultatet låg ofta kvar under kanten; `scroll-margin-top` håller rubriken fri från temats huvud. `bcLasSektionen` sätter `overflow:clip` på temats sektion runt kalkylatorn; med `hidden` scrollade webbläsaren inuti den och innehållet gled sedan tillbaka av sig självt
- **Stöd för bensin, diesel och el** — väljer rätt enheter och formel automatiskt baserat på fordonstyp
- **Automatisk bränsleprishämtning** — hämtar aktuellt bensin/dieselpris från [globalpetrolprices.com](https://www.globalpetrolprices.com/Sweden/) via Bilresa-backend; cachas 6 timmar i localStorage
- **Automatiskt elpris** — spotpriset hämtas från [elprisetjustnu.se](https://www.elprisetjustnu.se) för rätt elområde (SE1–SE4 väljs via GPS-latitud); fältet fylls med ett uppskattat hemmaladdningspris (spot × 1,25 moms + schablon 1,25 kr för energiskatt, nätavgift och påslag), cachas 1 timme. Hinten visar hur priset räknas fram och tipsar om **billigaste kommande laddtimmen**, med dag och i samma slags pris (inkl. moms, elnät och skatt) (även över dygnsgränsen när morgondagens priser publicerats) när den är >10 % billigare än nu
- **Glödande källbadges** — pulserande LIVE-badge under prisfältet visar datakällan (grön för globalpetrolprices, violett för elprisetjustnu, bärnsten för reservpris); respekterar `prefers-reduced-motion`
- **Gymmet och Jobbet** (2026-12-25) — två val till i elläget, 💪 Gymmet och 💼 Jobbet, för den som kan ladda där bilen ändå står. Priset står i det vanliga prisfältet och kan ändras (gymmet börjar på 5,23 kr/kWh, ChargeNode vid Kungsbacka badhus, avläst på plats). Under valen skriver man hur fort bilen laddar, hur länge man står och hur ofta, och ser mil och kronor per gång, hur många besök resan kräver och i årsläget hur stor del av körningen det täcker (`bcPlatsRakna`). Parkeringen räknas inte, för den betalas även med en bensinbil. Värdena sparas i webbläsaren (`bc_platser_v1`). Samma idé finns i Elbilsladdnings laddsida
- **Laddningsval-chips** — i elläget är 🔌 Publik laddare (5 kr/kWh) förvald sedan 2026-12-22, även i chatten och jämförelserna. Man kan byta till 🏠 Ladda hemma (spotbaserat) eller ⚡ Snabbladdare, plus länk till [elbilsladdning-appen](https://elitrobban.se/elbilsladdning/) för operatörspriser. Snabbladdarpriset hämtas från Elbilsladdning-backendens `GET /api/charging-price`: med position (GPS/vald startort) priset hos **närmaste DC-station med känd operatör** — hinten visar operatör och avstånd, badgen säger NÄRMASTE SNABBLADDARE — annars riksgenomsnittet av operatörstabellen. Konstanten `BC_EL_FAST_AVG` (4,75 kr/kWh) är sista reserv vid nätverksfel; 30 min localStorage-cache per position
- **En jämförelse i stället för tre** (2026-12-25, `bcRenderComparison`) — under resultatet står din bil överst och sedan bilen du jämför med. En elbil visas med publik laddare 5 kr, hemmaladdning, Circle K 400 kW och Recharge Move, där medlemsavgiften räknas in i årsläget och står utskriven på en resa. Utan eget val är exemplet MG5 EV Long Range (`BC_CMP_REF`; Skoda Kamiq för den som redan kör elbil), och fältet under säger att man byter ut exempelbilen mot en bil man är intresserad av. En bensin- eller dieselbil går lika bra. Förut stod samma bilar i två eller tre rutor. Årsrutan under har bara reglagen och svaret, och i årsläget följer raderna literpriset
- **ETS2 och elbilspremien** (2026-12-25, `bcRitaBidrag`, `bcPremieText`) — sist i årsrutan ser den som kör bensin eller diesel vad ETS2 kan lägga på per år från 2028, och vem som kan få elbilspremien, hur mycket (46 800 kr, eller 64 800 kr med starttillägg) och var man söker hos Naturvårdsverket. Chatten svarar med samma text
- **Tillval sist i resultatet** (2026-12-20, `#bc-mer`) — dela kostnaden, pendling och Skatteverkets milersättning ligger bakom en liten knapp allra sist. Uträkningen är sedan 2026-12-22 hopfälld direkt under siffrorna (`#bc-steg`). Jämförelsen med andra drivmedel har en egen rad i full bredd, med dela-knappen under
- **Välj laddnätverk med riktiga priser** (2026-12-21, `bcRitaNatverk`) — under ⚡ Snabbladdare finns listan Laddnätverk med nätverken ur nattrutinens prislista (`GET /api/laddpriser` hos CarAdvice): IONITY, Allego, Mer, Circle K, Recharge, Eviny, E.ON och Lidl. Abonnemang som **Recharge Move** (4,49 kr/kWh + 79 kr/mån) är ett eget val, med hur mycket man måste ladda i månaden för att det ska löna sig. Circle K:s jämförelsepris kommer ur samma lista (6,69 kr/kWh, reserv om listan inte svarar); priser utanför 1–15 kr/kWh avvisas
- **Laddpriset byts direkt** (2026-12-20) — snittpriset visas så fort man väljer snabbladdare och ersätts när priset från Elbilsladdning kommit, och ett framme resultat räknas om. Ett sent svar kan inte skriva över ett nyare val (`bcPrisNr`)
- **Hela rutten i bild och en stilla sida** (2026-12-20) — kartan mäts om när den byter storlek och visar hela rutten, och sidan glider inte längre efter en beräkning
- **Milersättning** — resultatet jämför bränslekostnaden med Skatteverkets skattefria schablon (25 kr/mil) och visar marginal eller underskott
- **Samåkning** — chips 1–5 personer delar kostnaden och visar kr/person; valet följer med i delade länkar (`pers`)
- **Pendlingsläge** — kryssruta som räknar årskostnad (220 arbetsdagar, tur & retur); följer med i delade länkar (`pendla`)
- **Laddstopp längs rutten** — i elläget på resor över 25 mil hämtas laddstopp från Elbilsladdning-backendens `/api/route-stations`, planerade på den valda bilens WLTP-räckvidd ur CarAdvice `/api/ev-consumption` (sedan 2026-12-04; utan känd räckvidd en generisk elbil med 40 mil, och för en kortdistansbil redan under 25 mil): bästa station per stopp visas med effekt och ungefärligt pris i en ruta **direkt under kartan**, plus ⚡-markörer på själva kartan
- **CO₂ per resa** — resultatgriden får en CO₂-ruta (bensin 2,36 kg/l, diesel 2,68 kg/l vid förbränning; el 0,04 kg/kWh svensk elmix) och jämförelseraderna visar ~CO₂ per alternativ
- **Direktlänk med två bilar** (2026-12-30) — `#bc=ar=1500&mode=bensin&bil=Skoda Kamiq 1.0 TSI 110 hk DSG&mot=MG5 Long Range&motkwh=1.68` väljer bilen man har (`bil`) och bilen att jämföra med (`mot`). Elbilsappen länkar hit. `motkwh` används bara när elbilen saknas i kalkylatorns lista, och utan `pris` hämtas dagens bensinpris. CarAdvice skickar även `cons`, så att en bil som saknas i listan får rätt förbrukning och namn. Med `start` och `dest` i stället för `ar` gäller länken en resa
- **Delbara länkar** — "🔗 Dela beräkningen" kopierar en URL (mobil: delningsmenyn) med hela beräkningen i hashen (`#bc=start=...&mode=el...`); mottagaren får fälten ifyllda och resultatet uträknat direkt. Hashen når aldrig servern och stör inte WordPress-cachen; adressfältets URL hålls också delbar via `history.replaceState`
- **GPS-position** — hämtar användarens position, fyller i närmaste gatuadress och triggar automatisk prisuppdatering
- **Adressautocomplete** — Nominatim-sökning föreslår adresser medan man skriver i startfältet (320 ms debounce, nordiska länder)
- **Automatisk ruttberäkning** — beräknar körsträckan i svenska mil via [OSRM](http://router.project-osrm.org) när destination anges
- **Interaktiv karta** — visar rutten med A/B-markörer via [Leaflet.js](https://leafletjs.com) + OpenStreetMap. Kartan mäts om när den byter storlek (`bcFoljKartan`), så att hela rutten syns bredvid resultatet; har man själv zoomat lämnas utsnittet i fred, och **Visa hela rutten** tar en tillbaka. På mobil scrollar sidan till kartan, med resultatet direkt under
- **Fordonsval** — 35+ bilmärken med hundratals motorvarianter (bensin/diesel/el) inklusive DSG/DCT/EAT/EDC-automatlådor
- **Adaptivt gränssnitt** — bränslepriset byter etikett och enhet (SEK/l → SEK/kWh) vid elval
- **Klickbara bränsletyp-badges** — Bensin / Diesel / El markerar valt drivmedel och kan klickas för att byta läge direkt; pris- och förbrukningsfält rensas vid byte el ↔ fossilt eftersom enheterna inte är utbytbara
- **Count-up animation** — siffrorna räknas upp med mjuk animation när resultaten visas
- **Returresa** — kryssruta som dubblar sträckan; uppdaterar resultaten dynamiskt utan ny sökning
- **EV-data caching** — CarAdvice API-svar cachas i localStorage med 24 h TTL
- **Serverdata för bensin/diesel/hybrid** — förbrukningssiffror hämtas från CarAdvice `/api/ice-consumption` (960 varianter ur `ice_consumption`-tabellen) vid sidladdning, 24 h localStorage-cache; den statiska databasen i JS:en är fallback när API:et inte svarar
- **Demo-läge** — utloggade användare får 3 gratis sökningar; blockeras därefter med login-CTA
- **Login-medvetenhet** — kalkylator-JS:et läser WordPress `body.logged-in`-klass och injicerar demo-banner + login-CTA dynamiskt
- **Promo-kort** — komponent för elbilsladdningssidan med login-medveten visning
- **Aurora-design** — långsamt driftande lila/indigo-gradient i header med glödande blobbar, hover-lyft på kort, animerad gradient + glow på beräkna-knappen och totalkostnadskortet, entré-animationer för karta/resultat; allt stängs av vid `prefers-reduced-motion`
- **Responsiv design** — fungerar på mobil och desktop

---

## Fordonsdata

| Typ | Enhet | Exempel |
|-----|-------|---------|
| Bensinbil | l/10km | Golf 0,65 · Golf DSG 0,68 · Kamiq 110 hk DSG 0,69 · XC90 1,02 |
| Dieselbil | l/10km | Golf TDI 0,52 · Tucson CRDi 0,62 · XC60 D (diesel) 0,62 |
| Elbil | kWh/mil | ID.3 1,65 · Tesla Model Y 1,70 · IONIQ 5 1,80 |

**35+ märken** med detaljerade motorvarianter för den svenska marknaden, bl.a.:

Abarth, Alfa Romeo, Alpine, Audi, BMW, BYD, Citroën, Cupra, Dacia, DS, Fiat, Ford, Genesis, Honda, Hyundai, Jaguar, Jeep, Kia, Lancia, Land Rover, Lexus, Mazda, Mercedes-Benz, MG, Mini, Mitsubishi, Nio, Nissan, Opel, Peugeot, Polestar, Porsche, Renault, Rolls-Royce, Saab, SEAT, Skoda, Smart, Subaru, Suzuki, Tesla, Toyota, Volkswagen, Volvo, VinFast, Xpeng, Zeekr

Automatlådsvarianter (DSG, DCT, EAT8, EDC, CVT) finns inkluderade för alla populära modeller.

---

## Filer

| Fil | Beskrivning |
|-----|-------------|
| `src/bensinkostnad-wordpress.html` | HTML + CSS för WordPress Anpassad HTML-block (enda HTML-varianten — äldre generationer är borttagna) |
| `src/bensinkostnad-wpcode.js` | Kalkylatorns JavaScript — **testas här, serveras av CarAdvice.** Filen finns i två repon och måste vara identisk i båda; drift-vakten i `server.test.js` larmar annars |
| `src/elbilsladdning-promo.html` | Promo-kort för elbilsladdningssidan |
| `src/projekt-kort.html` | Projekt-kort för hemsidan |
| `src/bilresa-effekter-wpcode.js` / `.html` / `-shortcode.php` | Effekt-snippets för Bilresa-sidan |
| `src/hemssida-effekter-wpcode.js` | Effekt-snippet för startsidan |
| `server.js` | Node.js/Express backend — bränsle- och elpris-API + serverar kalkylatorfrontenden (`/bensinkostnad.js`) |
| `server.test.js` | Backend-testsvit (30 tester) |
| `frontend.test.js` | Frontend-testsvit — kör kalkylator-JS:et i DOM-stubbad vm-kontext (89 tester) |
| `.github/workflows/node.yml` | CI: syntaxkontroll + testsvit på varje push |
| `package.json` | Node.js-beroenden |
| `Dockerfile` | Docker-konfiguration för Render.com |

> **Varför kalkylatorfilen bor på två ställen.** Den *serveras* av CarAdvice därför att den
> här tjänsten ligger på gratisnivån och somnar — och eftersom WordPress-sidan hämtade sin
> kod härifrån blockerades hela gränssnittet av kallstarten, inte bara priserna. Den *testas*
> här därför att vm-harnessen med 46 frontend-tester redan bor här; CarAdvice är ett
> Maven-projekt utan JS-runner. Uppdelningen är inte snygg, och den kostade tyst drift inom
> timmar första dagen — därför finns drift-vakten. **Ändrar du filen: ändra i båda repona.**

---

## Teknisk stack

| Teknologi | Användning |
|-----------|-----------|
| HTML / CSS / JavaScript | Frontend |
| [Leaflet.js](https://leafletjs.com) | Interaktiv karta |
| [OpenStreetMap](https://www.openstreetmap.org) | Kartdata |
| [Nominatim](https://nominatim.org) | Geocoding + adressautocomplete |
| [OSRM](http://router.project-osrm.org) | Ruttberäkning |
| [elprisetjustnu.se](https://www.elprisetjustnu.se) | Spotpris el per elområde (öppet API) |
| Node.js 26 + Express 5 | Bilresa backend (bilresa.onrender.com) |
| [globalpetrolprices.com](https://www.globalpetrolprices.com) | Bränsleprisdata (scraping, uppdateras varje måndag) |
| WordPress | CMS — kalkylatorn bor i ett Anpassad HTML-block som laddar JS:et från backenden (WPCode avvecklat 2026-07-14) |
| Docker + Render.com | Backend-hosting |

---

## Backend

Ett minimalt Node.js/Express-API körs på `https://bilresa.onrender.com`:

| Endpoint | Beskrivning |
|----------|-------------|
| `GET /api/fuel-price` | Returnerar aktuellt bensin95 + dieselpris för Sverige |
| `GET /api/electricity-price?zone=SE3` | Aktuellt spotpris (SEK/kWh exkl moms) för ett elområde, från elprisetjustnu.se; cachas per zon och timme. Svaret innehåller även `cheapest` — billigaste kommande priset (inkl. morgondagens fil när den publicerats, 15-minupplösning) |
| `GET /api/electricity-price/snitt?zone=SE3` | **Reserv** sedan 2026-12-29: elbilsappen frågar CarAdvices `/api/elpris/snitt` först. Snittet av spotpriset de senaste 12 månaderna (SEK/kWh exkl moms), och för vinterhalvåret (oktober till mars) och sommarhalvåret var för sig, räknat på var femte dag. Cachas ett dygn; 503 när färre än 60 dagar kunde hämtas. Elbilsladdning visar dem i rutan "När lönar det sig att byta till elbil?" |
| `GET /bensinkostnad.js` | **301-redirect till `caradvice.onrender.com/bensinkostnad.js`.** Filen serveras inte härifrån längre: den här tjänsten ligger på Renders gratisnivå och somnar efter ~15 min (uppmätt 2026-08-20: 13,3 s uppvakning mot 0,09 s varm), och eftersom WordPress-sidan hämtade sin *kod* härifrån blockerades hela gränssnittet av kallstarten. Redirecten hjälper inte mot kallstarten — den finns för länkar som pekar hit; snabbt svar kräver att anroparen pekar direkt på CarAdvice |
| `GET /health` | Hälsokontroll — `priceCache: warm/cold` visar om prisskrapningen fungerar |

- Priset hämtas från globalpetrolprices.com (statisk HTML, uppdateras varje måndag)
- Cachas 12 timmar på servern + 6 timmar i webbläsarens localStorage
- Priscachen förvärms vid serverstart — första besökaren efter en deploy slipper vänta på skrapningen — och förnyas därefter var 4:e timme, så `/health` visar `warm` även under trafikfria perioder (utan omvärmningen kallnade cachen efter 12 h utan besök och UptimeRobot larmade falskt)
- Faller tillbaka på senast kända priser vid nätverksfel; elpriset faller tillbaka på ett fast spotpris (flaggas med `_source: 'fallback'`)
- Övervakas med UptimeRobot mot `/health`; nyckelordsövervakning på `warm` kan även larma om skrapningen slutar fungera

Kör lokalt:
```bash
npm install
node server.js
```

Bygg och kör med Docker:
```bash
docker build -t bilresa-server .
docker run -p 3000:3000 bilresa-server
```

---

## Tester & CI

121 tester med Nodes inbyggda testrunner — inga extra beroenden.

**Backend (`server.test.js`, 30 st):**

- **Prisparsningen** — dagspriset ("SEK X per liter or USD") väljs, inte tioårssnittet i meta-taggarna; reservmönstret när dagsraden saknas; fel när SEK-pris saknas helt; HTTP-fel kastar
- **`/api/fuel-price`** — bensin + diesel ur källan, 12h-cache (andra anropet hämtar inte om), fallback-priser vid nätverksfel, misslyckad hämtning cachas inte, `_source: 'globalpetrolprices-average'` flaggar när reservpriset används (sidlayouten har ändrats)
- **`/api/electricity-price`** — spotpriset för aktuell timme, zonval + normalisering, 400 vid ogiltig zon, cache per zon och timme, `?zone=alla` ger alla fyra elområden (zoner som fallerar utelämnas, 503 under två), fallback vid nätverksfel eller när prisraden saknas; **billigaste kommande timmen** hittas över dygnsgränsen (morgondagens fil) och saknad morgondagsfil tolereras
- **`/bensinkostnad.js`** — svarar 301 mot CarAdvice (filen serveras inte härifrån)
- **drift-vakten** — hämtar den fil CarAdvice faktiskt serverar och jämför med `src/bensinkostnad-wpcode.js`. Hoppas över när nätet inte svarar; ett rött bygge för att Render är nere säger inget om koden
- **`/health`** — status OK + CORS-headern; versionerna splashen läser (Node 26, Express 5); `priceCache` rapporterar `cold` före och `warm` efter en lyckad prishämtning
- **`warmUpCache`** — förvärmningen fyller cachen vid start så första anropet svarar direkt; fel sväljs så servern startar ändå; omvärmningsintervallet rymmer minst två försök per TTL-fönster så ett enstaka hämtningsfel inte ger falskt cold-larm

**Frontend (`frontend.test.js`, 101 st):** kör `bensinkostnad-wpcode.js` i en DOM-stubbad vm-kontext —

- **Elzoner** — latitud → SE1–SE4 (Kiruna/Umeå/Sundsvall/Gävle/Stockholm/Malmö), null → SE3
- **CO₂** — faktor per bränsleläge; rutan skapas med rätt enhetsetikett (elmix/förbränning)
- **Bildataparsning** — märken, tvåordsmärken (Alfa Romeo, Land Rover), (el)-suffix, MG-prefixnormalisering utan dubblering, okända märken/nollvärden hoppas över, statiska värden skrivs inte över; ICE-datans märkesprefix + dieselsuffix
- **Delbara länkar** — hash → fält → återbyggd URL blir identisk; no-op utan hash; personer + pendlingsläge följer med
- **Prishämtning** — hemmaladdningspris = spot × 1,25 + schablon; cache före fetch; fallback vid nätverksfel (el + bensin/diesel)
- **Snabbladdarpris** — närmaste station med operatör/avstånd i hinten, riksgenomsnitt utan position, konstant-fallback vid nätverksfel, 30-minuterscache
- **Billigaste laddtimmen** — visas i hemmaladdnings-hinten när den är >10 % billigare än nu, döljs annars
- **Extraraderna** — milersättning (25 kr/mil) med marginal/underskott, kr/person-samåkning, pendlingsårskostnad med/utan returresa
- **Laddstopp** — hämtas och visas med station/effekt/pris; hoppas över för korta resor och fossilläge; döljs när inga stopp behövs
- **Jämförelsen** — visar de två andra drivmedlen med rätt kostnad/CO₂ och billigare/dyrare-badge
- **Lägesbyte** — priset rensas vid el ↔ fossilt men behålls bensin ↔ diesel
- **Demo-räknaren & inloggningen** — `BC_DEMO_MAX` → 0, stannar på 0, och sökningar äldre än `BC_DEMO_WINDOW_MS` räknas inte med (gränsen gäller per timme). Talen läses ur konstanterna: provet hårdkodade 3, och stod rött från den dag gränsen höjdes till 30 — ett rött prov som inte visste något om koden men ändå tystade hela sviten; `ca_token` räknas optimistiskt som inloggad tills `bcVerifyLogin` fått svar från CarAdvice `/api/auth/me` (samma konto som Bilrådgivningen/Elbilsladdning): 401 rensar tokenen och aktiverar demoläget, 200 behåller inloggningen och uppdaterar `ca_status`, nätverksfel fail open
- **`bcDoCalculate`** — hela kedjan med returresa: mil, liter, kostnad, CO₂ och dela-knappen

```bash
npm test
```

GitHub Actions ([node.yml](.github/workflows/node.yml)) syntaxkontrollerar och kör testsviten på varje push — badgen överst visar status.

---

## Formel

**Bensin / Diesel**
```
Liter åtgång  = antal mil × förbrukning (l/10km)
Total kostnad = liter åtgång × pris (SEK/liter)
```

**Elbil**
```
kWh åtgång    = antal mil × förbrukning (kWh/mil)
Total kostnad = kWh åtgång × laddningspris (SEK/kWh)
```

---

## WordPress-installation

### 1. HTML + CSS + JavaScript
Klistra in hela innehållet från `bensinkostnad-wordpress.html` i ett **Anpassad HTML**-block på sidan. Blocket innehåller `<script src="https://caradvice.onrender.com/bensinkostnad.js" defer>` — kalkylatorlogiken serveras av **CarAdvice**, som ligger på betald plan och aldrig somnar. Bilresa ligger på gratisnivån; hämtades filen därifrån stod kalkylatorn tom i upp till två minuter efter en paus. En ändring i `bensinkostnad.js` går därför live via en push till CarAdvice (filen måste vara identisk i båda repona). Inget WPCode-snippet behövs längre (det gamla JS-snippetet ska vara raderat/inaktiverat).

### 2. Leaflet
Leaflet laddas automatiskt via CDN i HTML-blocket — ingen extra installation krävs.

---
## Upphovsrätt och användning

Copyright © 2026 Robert Andersson Kopler. Alla rättigheter förbehållna.

Koden är märkt med upphovsmannens namn överst i varje JS-, HTML- och PHP-fil, i `NOTICE`
och i git-historiken, som är den daterade källan.

**Du får** läsa koden, köra den lokalt, lära av den och låta dig inspireras av den i egna
studie- och portföljprojekt.

**Du får inte** sprida den vidare som din egen, publicera kopior av den, eller använda den —
helt eller delvis — i kommersiellt syfte eller i en tjänst som konkurrerar med denna.

Vill du använda något härifrån utanför de ramarna går det ofta bra — fråga först.

Att ta bort märkningen ur källkoden är tekniskt möjligt för den som har koden. Det som
skyddar upphovet är upphovsrätten och git-historiken; lagren ovan finns för att göra ett
intrång arbetsamt och synligt, inte omöjligt.
