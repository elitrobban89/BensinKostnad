/* Bilresa — (c) 2026 Robert Andersson Kopler. Alla rattigheter forbehallna. */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('vm');
const fs = require('fs');

// ── DOM-stubb-harness ────────────────────────────────────────────
// Kör bensinkostnad-wpcode.js i en isolerad vm-kontext med precis så
// mycket webbläsar-API att logiken går att testa utan riktig DOM.
const SNIPPET = new vm.Script(
  fs.readFileSync(require.resolve('./src/bensinkostnad-wpcode.js'), 'utf8'),
  { filename: 'bensinkostnad-wpcode.js' }
);

// Statiska element som finns i WordPress-HTML-blocket — förregistreras.
// Dynamiska element (badge, chips, CO₂-ruta, dela-knapp) skapar koden själv.
const STATIC_IDS = [
  'bc-start', 'bc-dest', 'bc-km', 'bc-cons', 'bc-price', 'bc-returresa',
  'bc-brand', 'bc-model', 'bc-results', 'bc-mapCard', 'bc-error', 'bc-calcStatus',
  'bc-calcBtn', 'bc-gpsBtn', 'bc-gpsBtnLabel', 'bc-gpsHint',
  'bc-priceBtn', 'bc-priceBtnLabel', 'bc-priceHint', 'bc-priceLabel', 'bc-priceUnit',
  'bc-consUnit', 'bc-consHint', 'bc-card3Header',
  'bc-fLabel1', 'bc-fExpr1', 'bc-fExpr2', 'bc-rLitersLabel', 'bc-rLitersUnit',
  'bc-rKm', 'bc-rMil', 'bc-rLiters', 'bc-rCost',
  'bc-t1', 'bc-t2', 'bc-t3', 'bc-t4',
  'bc-demoBanner', 'bc-demoCount', 'bc-loginCta', 'bc-loginCtaCount'
];

function createEnv(opts) {
  opts = opts || {};
  const els = {};

  function makeEl(tag) {
    const el = {
      tagName: (tag || 'div').toUpperCase(),
      _id: '', _html: '', value: '', checked: false, disabled: false,
      textContent: '', placeholder: '',
      style: { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; } },
      children: [], listeners: {},
      options: { length: 1 },
      classList: {
        _s: new Set(),
        add(c) { this._s.add(c); },
        remove(c) { this._s.delete(c); },
        toggle(c, f) {
          if (f === undefined) f = !this._s.has(c);
          f ? this._s.add(c) : this._s.delete(c);
          return f;
        },
        contains(c) { return this._s.has(c); }
      },
      addEventListener(t, fn) { (this.listeners[t] = this.listeners[t] || []).push(fn); },
      appendChild(c) { this.children.push(c); return c; },
      insertBefore(c) { this.children.push(c); return c; },
      insertAdjacentElement(_pos, c) { this.children.push(c); return c; },
      querySelector() { return null; },
      setAttribute() {}, removeAttribute() {}, getAttribute() { return null; },
      remove() {}, scrollIntoView() {}, select() {},
      closest() { return null; },
      get parentNode() { return bodyEl; }
    };
    Object.defineProperty(el, 'id', {
      get() { return this._id; },
      set(v) { this._id = v; els[v] = el; }
    });
    // Registrera id:n som skapas via innerHTML (stubben parsar ingen HTML,
    // men koden förväntar sig kunna getElementById:a dem efteråt)
    Object.defineProperty(el, 'innerHTML', {
      get() { return this._html; },
      set(v) {
        this._html = String(v);
        // Som i riktig DOM: innerHTML ERSÄTTER innehållet. Utan det låg gamla
        // <option>-element kvar i children och en filtrerad modellista såg ofiltrerad ut.
        this.children.length = 0;
        for (const m of this._html.matchAll(/id="([^"]+)"/g)) {
          if (!els[m[1]]) els[m[1]] = makeEl();
        }
      }
    });
    return el;
  }

  const bodyEl = makeEl('body');
  bodyEl.classList._s = new Set(opts.loggedIn ? ['logged-in'] : []);
  STATIC_IDS.forEach(id => { els[id] = makeEl(); els[id]._id = id; });

  // Grid med .bc-big för CO₂-rutan, trace som ankare för jämförelsen
  const gridEl = makeEl('div');
  const bigEl = makeEl('div');
  gridEl.querySelector = sel => (sel === '.bc-big' ? bigEl : null);
  const traceAnchor = makeEl('div');

  const store = {};
  const fetchLog = [];

  const sandbox = {
    els, fetchLog, store,
    document: {
      readyState: 'loading', // gör att bcWireEvents inte körs vid laddning
      addEventListener() {},
      head: { appendChild() {} },
      body: bodyEl,
      getElementById(id) { return els[id] || null; },
      querySelector(sel) {
        if (sel === '#bc-results .bc-trace') return traceAnchor;
        if (sel === '#bc-results .bc-res-grid') return gridEl;
        return null;
      },
      querySelectorAll() { return []; },
      createElement(tag) { return makeEl(tag); }
    },
    window: { addEventListener() {} },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; }
    },
    location: opts.location || {
      origin: 'https://elitrobban.se', pathname: '/branslekostnad-berakning/', search: '', hash: ''
    },
    history: { replaceState() {} },
    navigator: {},
    fetch(url) {
      fetchLog.push(String(url));
      if (!opts.fetchHandler) return Promise.reject(new Error('ingen fetchHandler i testet'));
      return opts.fetchHandler(String(url));
    },
    // Långa timers (delad länk-kalkylen på 300 ms, knapp-återställningar) skulle
    // fyra av efter testets slut — hoppa över dem, korta (fetch-triggers) körs
    setTimeout(fn, ms) { if (!ms || ms < 250) return setTimeout(fn, ms); return 0; },
    clearTimeout,
    URLSearchParams,
    console,
    // Synkron count-up: två steg med stigande timestamp gör animationen klar direkt
    requestAnimationFrame: (function () { let t = 0; return cb => cb(t += 1000); })()
  };
  sandbox.globalThis = sandbox;
  const ctx = vm.createContext(sandbox);
  SNIPPET.runInContext(ctx);
  return ctx;
}

function jsonResponse(data) {
  return Promise.resolve({ ok: true, json: async () => data });
}

// Priskällorna har OLIKA svarsformer och koden läser fälten direkt (data.bensin95 kontra
// data.spot). En fetchHandler som ger samma objekt åt varenda adress testar därför en värld
// som inte finns — och tystnaden blir inte tyst: bränslepriset blev undefined och
// undefined.toFixed kastade EFTER provets slut, vilket node räknar som uncaughtException
// och fäller hela filen fast varje enskilt prov är grönt.
const prisSvar = (url) => url.indexOf('/api/electricity-price') !== -1
  ? jsonResponse({ zone: 'SE3', spot: 1.04 })
  : jsonResponse({ bensin95: 18.54, diesel: 23.04, updated: '2026-09-17', _source: 'globalpetrolprices' });

// Vänta ut promise-kedjor (jämförelsen renderar asynkront)
const tick = () => new Promise(r => setTimeout(r, 20));

// ── bcElZoneFromLat: latitud → elområde ──────────────────────────

test('bcElZoneFromLat mappar svenska städer till rätt elområde', () => {
  const ctx = createEnv();
  assert.equal(ctx.bcElZoneFromLat(null),  'SE3'); // ingen GPS → SE3
  assert.equal(ctx.bcElZoneFromLat(67.86), 'SE1'); // Kiruna
  assert.equal(ctx.bcElZoneFromLat(63.83), 'SE1'); // Umeå
  assert.equal(ctx.bcElZoneFromLat(62.39), 'SE2'); // Sundsvall
  assert.equal(ctx.bcElZoneFromLat(60.67), 'SE3'); // Gävle
  assert.equal(ctx.bcElZoneFromLat(59.33), 'SE3'); // Stockholm
  assert.equal(ctx.bcElZoneFromLat(57.71), 'SE3'); // Göteborg
  assert.equal(ctx.bcElZoneFromLat(55.60), 'SE4'); // Malmö
});

// ── CO₂-faktorer ─────────────────────────────────────────────────

test('bcCo2Factor följer valt bränsleläge', () => {
  const ctx = createEnv();
  ctx.bcIsElectric = false; ctx.bcIsDiesel = false;
  assert.equal(ctx.bcCo2Factor(), 2.36);
  ctx.bcIsDiesel = true;
  assert.equal(ctx.bcCo2Factor(), 2.68);
  ctx.bcIsElectric = true; ctx.bcIsDiesel = false;
  assert.equal(ctx.bcCo2Factor(), 0.04);
});

test('bcRenderCo2 skapar rutan och sätter rätt enhetsetikett', () => {
  const ctx = createEnv();
  ctx.bcIsElectric = true;
  ctx.bcRenderCo2(2.04);
  assert.match(ctx.els['bc-co2Item'].innerHTML, /CO₂-utsläpp/);
  assert.equal(ctx.els['bc-rCo2Unit'].textContent, 'kg CO₂ · svensk elmix');
  assert.equal(ctx.els['bc-rCo2'].textContent, '2,04');
  ctx.bcIsElectric = false;
  ctx.bcRenderCo2(53.1);
  assert.equal(ctx.els['bc-rCo2Unit'].textContent, 'kg CO₂ · vid förbränning');
});

// ── bcApplyEvData: parsning av carName från CarAdvice ────────────

test('bcApplyEvData parsar märken, tvåordsmärken och (el)-suffix', () => {
  const ctx = createEnv();
  ctx.bcApplyEvData([
    { carName: 'Volkswagen ID.7 Pro', kwhPerMil: 1.68 },
    { carName: 'Alfa Romeo Junior Elettrica', kwhPerMil: 1.5 },
    { carName: 'Land Rover Range Rover Electric', kwhPerMil: 2.2 },
    { carName: 'Tesla Model 3 (el)', kwhPerMil: 1.4 } // redan suffixat — ska inte dubblas
  ]);
  // 15 % laddförlust läggs på: CarAdvices tal är batteri / räckvidd
  assert.equal(ctx.BC_CAR_DB['Volkswagen']['ID.7 Pro (el)'], 1.93);
  assert.equal(ctx.BC_CAR_DB['Alfa Romeo']['Junior Elettrica (el)'], 1.73);
  assert.equal(ctx.BC_CAR_DB['Land Rover']['Range Rover Electric (el)'], 2.53);
  assert.equal(ctx.BC_CAR_DB['Tesla']['Model 3 (el)'], 1.61);
});

test('bcApplyEvData normaliserar MG-modeller med MG-prefix', () => {
  const ctx = createEnv();
  ctx.bcApplyEvData([
    { carName: 'MG IM5 Long Range', kwhPerMil: 1.36 },
    { carName: 'MG ZS EV', kwhPerMil: 1.65 },
    { carName: 'MG4 Long Range', kwhPerMil: 1.3 },   // MG4 = märket MG, prefixet kvar i modellen
    { carName: 'MG MG4 XPOWER', kwhPerMil: 1.52 },   // får inte bli "MG MG4 ..."
    { carName: 'MG MGS5 EV 64 kWh', kwhPerMil: 1.29 }
  ]);
  const mg = Object.keys(ctx.BC_CAR_DB['MG']);
  assert.ok(mg.includes('MG IM5 Long Range (el)'));
  assert.ok(!mg.includes('MG ZS EV (el)'), 'ligger under Long Range');
  // Samma bilar finns redan i den statiska listan och får inte ligga två gånger
  assert.ok(!mg.includes('MG4 Long Range (el)'));
  assert.equal(ctx.BC_CAR_DB['MG']['MG4 EV Long Range 64 kWh (el)'], 1.5);
  assert.equal(ctx.BC_CAR_DB['MG']['MG4 EV XPOWER AWD (el)'], 1.75);
  assert.ok(mg.includes('MGS5 EV 64 kWh (el)'));
  assert.ok(!mg.some(m => m.indexOf('MG MG') === 0), 'inget dubblerat MG-prefix');
});

test('MG ZS EV visas en gång per batteri, med årsmodell', () => {
  const ctx = createEnv();
  ctx.bcApplyEvData([
    { carName: 'MG ZS EV', kwhPerMil: 1.65, rangeKm: 440 },
    { carName: 'MG ZS EV 44.5 kWh', kwhPerMil: 1.69, rangeKm: 263 }
  ]);
  const zs = Object.keys(ctx.BC_CAR_DB['MG']).filter(m => m.indexOf('MG ZS EV') === 0).sort();
  assert.deepEqual(zs, ['MG ZS EV 44.5 kWh 2019–2021 (el)', 'MG ZS EV Long Range 72.6 kWh från 2022 (el)',
    'MG ZS EV Standard Range 51 kWh från 2022 (el)']);
  assert.equal(ctx.BC_EV_RANGE['MG'][zs[0]], 263);
  assert.equal(ctx.BC_EV_RANGE['MG'][zs[1]], 440);
  assert.equal(ctx.BC_EV_RANGE['MG'][zs[2]], 320);
  assert.equal(ctx.BC_CAR_DB['MG'][zs[2]], 1.76);
  assert.equal(ctx.bcHittaBil('MG ZS EV', 'elbil').model, zs[1]);
});

test('samma elbil under två namn ligger en gång, och alla alias pekar på samma nyckel', () => {
  const ctx = createEnv();
  ctx.bcApplyEvData([
    { carName: 'Volvo XC60 PHEV', kwhPerMil: 2.47, rangeKm: 76, batteryKwh: 18.8 },
    { carName: 'Volvo XC60 T8', kwhPerMil: 2.47, rangeKm: 76, batteryKwh: 18.8 },
    { carName: 'Polestar 2', kwhPerMil: 1.2, rangeKm: 659, batteryKwh: 79 },
    { carName: 'Kia Niro EV', kwhPerMil: 1.4, rangeKm: 463, batteryKwh: 64.8 }
  ]);
  const el = b => Object.keys(ctx.BC_CAR_DB[b]).filter(m => / \(el\)$/.test(m));
  assert.equal(el('Volvo').filter(m => m.indexOf('XC60') === 0).length, 1);
  assert.ok(!el('Polestar').includes('2 (el)'));
  assert.equal(ctx.BC_EV_RANGE['Polestar']['Polestar 2 Long Range Single Motor (el)'], 659);
  assert.equal(el('Kia').filter(m => m.indexOf('Niro') === 0).length, 1);
  // Den statiska listan får inte själv ha två namn på samma bil
  const ren = createEnv(), sett = {};
  Object.keys(ren.BC_CAR_DB).forEach(b => Object.keys(ren.BC_CAR_DB[b]).forEach(m => {
    if (!/ \(el\)$/.test(m)) return;
    const n = ren.bcDubblettNyckel(b, m);
    assert.ok(!sett[n], b + ' ' + m + ' = ' + sett[n]);
    sett[n] = m;
  }));
});

test('namn utan version visas med batteriet när det finns fler versioner', () => {
  const ctx = createEnv();
  ctx.bcApplyEvData([
    { carName: 'Volkswagen ID.4', kwhPerMil: 1.37, rangeKm: 563, batteryKwh: 77 },
    { carName: 'Volkswagen ID.4 Pro 77 kWh', kwhPerMil: 1.6, rangeKm: 481, batteryKwh: 77 }
  ]);
  assert.equal(ctx.bcModellEtikett('ID.4 (el)'), 'ID.4 77 kWh');
  assert.equal(ctx.bcModellEtikett('ID.4 Pro 77 kWh (el)'), 'ID.4 Pro 77 kWh');
  assert.ok('ID.4 (el)' in ctx.BC_CAR_DB['Volkswagen'], 'nyckeln är oförändrad');
});

test('bcApplyEvData hoppar över okända märken, nollvärden och skriver inte över', () => {
  const ctx = createEnv();
  const before = ctx.BC_CAR_DB['Tesla']['Model Y Long Range AWD (el)'];
  ctx.bcApplyEvData([
    { carName: 'Wuling Air EV', kwhPerMil: 1.1 },              // okänt märke
    { carName: 'Tesla Model 3', kwhPerMil: 0 },                // saknar förbrukning
    { carName: 'Tesla Model Y Long Range AWD', kwhPerMil: 9.9 } // finns redan — behåll statiska värdet
  ]);
  assert.equal(ctx.BC_CAR_DB['Wuling'], undefined);
  assert.equal(ctx.BC_CAR_DB['Tesla']['Model 3 (el)'], undefined);
  assert.equal(ctx.BC_CAR_DB['Tesla']['Model Y Long Range AWD (el)'], before);
});

test('Lotus är borttaget och kommer inte tillbaka ur sparad serverdata', () => {
  const ctx = createEnv();
  ctx.bcApplyEvData([{ carName: 'Lotus Eletre 600', kwhPerMil: 2.2, rangeKm: 600 }]);
  assert.notEqual(ctx.BC_ICE_CACHE_KEY, 'bc_ice_cache'); // listan med Lotus Emira låg under det namnet
  assert.equal(ctx.BC_CAR_DB['Lotus'], undefined);
});

// ── bcApplyIceData: bensin/diesel från servern ───────────────────

test('bcApplyIceData matchar märkesprefix och sätter dieselsuffix', () => {
  const ctx = createEnv();
  ctx.bcApplyIceData([
    { carName: 'Volvo XC60 B4 Mild-Hybrid', literPerMil: 0.78, fuel: 'petrol' },
    { carName: 'Alfa Romeo Tonale 1.6 Diesel', literPerMil: 0.55, fuel: 'diesel' },
    { carName: 'Nyttmärke Modell X', literPerMil: 0.7, fuel: 'petrol' }
  ]);
  assert.equal(ctx.BC_CAR_DB['Volvo']['XC60 B4 Mild-Hybrid'], 0.78);
  assert.equal(ctx.BC_CAR_DB['Alfa Romeo']['Tonale 1.6 Diesel (diesel)'], 0.55);
  assert.equal(ctx.BC_CAR_DB['Nyttmärke']['Modell X'], 0.7);
});

// ── Delbara länkar ───────────────────────────────────────────────

test('delad länk fyller fälten och bygger identisk URL tillbaka', () => {
  const ctx = createEnv({
    location: {
      origin: 'https://elitrobban.se', pathname: '/branslekostnad-berakning/', search: '',
      hash: '#bc=start=Malm%C3%B6&dest=Stockholm&mil=61.2&mode=el&cons=1.7&pris=2.55&retur=1'
    },
    fetchHandler: () => jsonResponse({ zone: 'SE3', spot: 1.04 })
  });
  assert.equal(ctx.bcApplySharedLink(), true);
  assert.equal(ctx.els['bc-start'].value, 'Malmö');
  assert.equal(ctx.els['bc-dest'].value, 'Stockholm');
  assert.equal(ctx.els['bc-km'].value, '61.2');
  assert.equal(ctx.els['bc-cons'].value, '1.7');
  assert.equal(ctx.els['bc-price'].value, '2.55');
  assert.equal(ctx.els['bc-returresa'].checked, true);
  assert.equal(ctx.bcIsElectric, true);
  assert.equal(ctx.bcBuildShareUrl(), ctx.location.origin + ctx.location.pathname + ctx.location.hash);
});

test('elbilsappens länk väljer Kamiq och jämför med elbilen per år', async () => {
  const lank = mot => createEnv({
    location: { origin: 'https://elitrobban.se', pathname: '/branslekostnad-berakning/', search: '',
      hash: '#bc=ar=1500&mode=bensin&bil=Skoda+Kamiq+1.0+TSI+110+hk+DSG&pris=18.34&' + mot },
    fetchHandler: () => jsonResponse({ bensin95: 18.34, diesel: 22.3 })
  });
  const ctx = lank('mot=MG5+Long+Range&motkwh=1.80');
  assert.equal(ctx.bcApplySharedLink(), true);
  assert.equal(ctx.els['bc-cons'].value, 0.69);
  assert.equal(ctx.els['bc-price'].value, '18.34');
  assert.equal(ctx.bcArslage, true);
  assert.equal(ctx.bcLasArMil(), 1500);
  assert.equal(ctx.bcBil2.model, 'MG5 EV Long Range (el)');
  assert.equal(ctx.bcBil2.cons, 1.68);              // listans förbrukning går före länkens
  assert.match(ctx.bcBuildShareUrl(), /mot=MG5/);

  const okand = lank('mot=Nybil+X9&motkwh=1.91');   // finns bara i elbilsappen
  okand.bcApplySharedLink();
  assert.equal(okand.bcBil2.namn, 'Nybil X9');
  assert.equal(okand.bcBil2.cons, 1.91);
  const trasig = lank('mot=Nybil+X9&motkwh=999');
  trasig.bcApplySharedLink();
  assert.equal(trasig.bcBil2, null);
});

test('länk från CarAdvice: en bil utanför listan behåller sitt namn tills förbrukningen ändras', () => {
  const ctx = createEnv({
    location: { origin: 'https://elitrobban.se', pathname: '/branslekostnad-berakning/', search: '',
      hash: '#bc=ar=1200&mode=bensin&bil=Provbil+Z7&cons=0.63&pris=18.34&mot=MG5+Long+Range&motkwh=1.68' },
    fetchHandler: () => jsonResponse({ bensin95: 18.34, diesel: 22.3 })
  });
  ctx.bcApplySharedLink();
  assert.equal(ctx.bcNuvarandeBil().namn, 'Provbil Z7');
  assert.equal(ctx.bcNuvarandeBil().cons, 0.63);
  ctx.els['bc-cons'].value = '0.8';
  assert.equal(ctx.bcNuvarandeBil().namn, 'Din bensinbil');
});

test('bcApplySharedLink är no-op utan bc-hash', () => {
  const ctx = createEnv();
  assert.equal(ctx.bcApplySharedLink(), false);
  assert.equal(ctx.els['bc-start'].value, '');
});

// ── Prishämtning utan UI-sidoeffekter ────────────────────────────

test('bcGetElHomePriceAsync räknar hemmaladdningspris av spotpriset', async () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse({ zone: 'SE3', spot: 1.04 }) });
  const pris = await ctx.bcGetElHomePriceAsync();
  assert.equal(pris, 1.04 * 1.25 + 1.25); // spot × moms + schablon = 2.55
});

test('bcGetElHomePriceAsync använder cache och faller tillbaka vid fel', async () => {
  const ctx = createEnv({ fetchHandler: () => Promise.reject(new Error('nere')) });
  ctx.store['bc_el_cache_SE3'] = JSON.stringify({ ts: Date.now(), data: { zone: 'SE3', spot: 0.8 } });
  assert.equal(await ctx.bcGetElHomePriceAsync(), 0.8 * 1.25 + 1.25);
  assert.equal(ctx.fetchLog.length, 0); // cachen räckte
  delete ctx.store['bc_el_cache_SE3'];
  assert.equal(await ctx.bcGetElHomePriceAsync(), 2.00); // BC_EL_FALLBACK_TOTAL
});

test('bcGetFuelPricesAsync faller tillbaka på fasta priser vid nätverksfel', async () => {
  const ctx = createEnv({ fetchHandler: () => Promise.reject(new Error('nere')) });
  const priser = await ctx.bcGetFuelPricesAsync();
  assert.equal(priser.bensin95, 18.24);
  assert.equal(priser.diesel, 22.54);
});

// ── Bränslejämförelsen ───────────────────────────────────────────

test('en elbilsförare ser sin bil med annan laddning och en bensinbil som exempel', async () => {
  const ctx = createEnv({
    fetchHandler: url => url.includes('electricity')
      ? jsonResponse({ zone: 'SE3', spot: 1.04 })
      : jsonResponse({ bensin95: 14.87, diesel: 16.87 })
  });
  ctx.bcIsElectric = true; ctx.bcIsDiesel = false; ctx.bcLaddval = 'home';
  ctx.els['bc-cons'].value = '1.68'; ctx.els['bc-price'].value = '2.55';   // hemmapriset: 1,04 x 1,25 + 1,25
  ctx.bcRenderComparison(30);
  await tick();
  const html = ctx.els['bc-cmpRader'].innerHTML;
  assert.match(html, /bc-cmp-row din"[^]*129 kr/);         // 30 x 1,68 x 2,55
  // Laddningen man redan räknat på upprepas inte, men de andra sätten står kvar.
  assert.ok(!html.includes('Hemmaladdning'));
  assert.match(html, /Samma bil med annan laddning/);
  assert.match(html, /5,00 kr\/kWh, t\.ex\. ChargeNode vid Kungsmässan/);
  assert.match(html, /252 kr/);       // 30 x 1,68 x 5,00
  assert.match(html, /Snabbladdning Circle K 400 kW[^]*337 kr/);       // 30 x 1,68 x 6,69
  assert.match(html, /Recharge Move[^]*plus medlemskap 79 kr\/mån[^]*226 kr/);       // utan månadsavgiften
  assert.match(html, /Skoda Kamiq 1\.0 TSI 110 hk DSG[^]*308 kr/);       // 30 x 0,69 x 14,87
  assert.match(html, /dyrare/);
  // INGEN rad markeras har: alla alternativ ar dyrare. En markering bredvid "dyrare" vore tva
  // motsatta besked.
  assert.ok(!html.includes(' best"'));
});

test('bensinbilen jämförs med exempelbilens fyra laddsätt, och varje bil står bara en gång', async () => {
  const ctx = kamiqResa();                                // 40 mil, 414 kr
  await tick();
  const html = ctx.els['bc-cmpRader'].innerHTML;
  assert.match(html, /414 kr<\/span><span class="bc-cmp-diff same">din bil i dag/);   // måttstocken överst
  assert.match(html, /din"[^]*MG5 EV Long Range[^]*Publik laddare[^]*Hemmaladdning[^]*Circle K 400 kW[^]*Recharge Move/);
  assert.match(html, /cheaper/);
  for (const bil of ['Skoda Kamiq', 'MG5 EV Long Range']) assert.equal(html.split(bil).length, 2, bil);
  assert.ok(!html.includes('Golf'));
  assert.doesNotMatch(ctx.els['bc-arRader'].innerHTML, /bc-cmp-row/);   // årsrutan upprepar inte raderna
  // Billigaste raden lyfts fram. Hemmaladdning och medlemspris har inte alla.
  const best = (html.split(' best"')[1] || '').split('bc-cmp-row')[0];
  assert.match(best, /Publik laddare.*Billigast utan hemmaladdning och medlemskap/);
});

test('fältet säger vilken bil som byts ut, och en bensinbil går också att jämföra med', async () => {
  const ctx = kamiqResa();
  await tick();
  const etikett = () => ctx.els['bc-tvaEtikett'].textContent;
  assert.equal(etikett(), 'Byt ut exempelbilen MG5 EV Long Range mot en bil du är intresserad av');
  ctx.bcValjBil2(ctx.bcSokBilar('Golf 2.0 TDI 115 hk', 1)[0]);
  await tick();
  assert.match(etikett(), /^Byt ut Volkswagen Golf 2\.0 TDI 115 hk mot en annan bil/);
  const html = ctx.els['bc-cmpRader'].innerHTML;
  assert.match(html, /Volkswagen Golf 2\.0 TDI 115 hk/);
  assert.ok(!html.includes('MG5') && !html.includes('laddare'));
  const tillbaka = ctx.els['bc-tvaTips'].children.find(b => /^Tillbaka till MG5/.test(b.textContent));
  tillbaka.listeners.click[0]();
  await tick();
  assert.match(ctx.els['bc-cmpRader'].innerHTML, /MG5 EV Long Range/);
});

// ── Bränslelägesbyte ─────────────────────────────────────────────

test('bcSetFuelMode rensar priset vid byte el ↔ fossilt men inte bensin ↔ diesel', () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse({ zone: 'SE3', spot: 1.04 }) });
  ctx.els['bc-price'].value = '14.87';
  ctx.bcSetFuelMode('diesel');            // fossil → fossil: behåll
  assert.equal(ctx.els['bc-price'].value, '14.87');
  ctx.bcSetFuelMode('electric');          // fossil → el: rensa
  assert.equal(ctx.els['bc-price'].value, '');
  ctx.els['bc-price'].value = '2.55';
  ctx.bcSetFuelMode('petrol');            // el → fossil: rensa
  assert.equal(ctx.els['bc-price'].value, '');
});

// ── Bilväljaren: bränslefilter, ihopfälld märkesruta, grupperad modellista ──

// Hämtar alla <option>-värden ur modellistan, även de som ligger i en optgroup.
function modellVarden(sel) {
  const ut = [];
  sel.children.forEach(barn => {
    if (barn.tagName === 'OPTGROUP') barn.children.forEach(o => ut.push(o.value));
    else ut.push(barn.value);
  });
  return ut;
}
function gruppEtiketter(sel) {
  return sel.children.filter(b => b.tagName === 'OPTGROUP').map(g => g.label);
}

test('bcModellfamilj slår ihop BMW-serier och delar Range Rover, men rör inte 308', () => {
  const ctx = createEnv();
  assert.equal(ctx.bcModellfamilj('BMW', '320i 2.0 T 184 hk'), '3-serie');
  assert.equal(ctx.bcModellfamilj('BMW', '118d 2.0 D 150 hk (diesel)'), '1-serie');
  assert.equal(ctx.bcModellfamilj('BMW', 'M135i xDrive 306 hk'), '1-serie');
  assert.equal(ctx.bcModellfamilj('BMW', 'M3 Competition 510 hk'), '3-serie');
  assert.equal(ctx.bcModellfamilj('BMW', 'X5 xDrive40i 340 hk'), 'X5');   // ingen sifferserie
  assert.equal(ctx.bcModellfamilj('Tesla', 'Model 3 Long Range AWD (el)'), 'Model 3');
  assert.equal(ctx.bcModellfamilj('Tesla', 'Model Y Performance (el)'), 'Model Y');
  assert.equal(ctx.bcModellfamilj('Mazda', 'Mazda 3 2.0 Skyactiv-G 122 hk'), 'Mazda 3');
  assert.equal(ctx.bcModellfamilj('Mazda', 'CX-5 2.5 Turbo 230 hk'), 'CX-5');
  assert.equal(ctx.bcModellfamilj('Land Rover', 'Range Rover Evoque PHEV 309 hk'), 'Range Rover Evoque');
  assert.equal(ctx.bcModellfamilj('Land Rover', 'Range Rover 3.0 P360 360 hk'), 'Range Rover');
  // Peugeots 308 är en modell, inte en BMW-serie — regeln får inte läcka mellan märken
  assert.equal(ctx.bcModellfamilj('Peugeot', '308 1.2 PureTech 130 hk'), '308');
  assert.equal(ctx.bcModellfamilj('Porsche', '911 Carrera 3.0 385 hk'), '911');
});

test('bränslevalet filtrerar både märkeslistan och modellistan', () => {
  const ctx = createEnv();
  const elMarken = ctx.bcMarkenForBransle('electric');
  assert.ok(elMarken.includes('Tesla'));
  assert.ok(!elMarken.includes('Abarth'));           // Abarth har ingen elbil alls
  assert.ok(ctx.bcMarkenForBransle('diesel').includes('Volvo'));
  assert.ok(!ctx.bcMarkenForBransle('diesel').includes('Tesla'));
  ctx.bcModellerForBransle('Volvo', 'diesel').forEach(m => assert.match(m, /\(diesel\)/));
  ctx.bcModellerForBransle('Volvo', 'petrol').forEach(m => assert.doesNotMatch(m, /\((el|diesel)\)/));
});

test('modellistan visar bara valt bränsle, grupperat per familj och utan suffix', () => {
  const ctx = createEnv();
  ctx.bcIsElectric = false; ctx.bcIsDiesel = true;
  ctx.bcFyllModeller('Volvo', '');
  const model = ctx.els['bc-model'];
  const varden = modellVarden(model);
  assert.ok(varden.length > 0);
  varden.forEach(v => assert.match(v, /\(diesel\)/));          // värdet bär drivmedlet
  const grupper = gruppEtiketter(model);
  assert.ok(grupper.includes('XC60'), 'familjerubrik saknas: ' + grupper.join(','));
  // Etiketten är avskalad — bränslet står redan på knappen ovanför
  const etiketter = model.children
    .filter(b => b.tagName === 'OPTGROUP')
    .flatMap(g => g.children.map(o => o.textContent));
  etiketter.forEach(t => assert.doesNotMatch(t, /\(diesel\)/));
  assert.equal(model.disabled, false);
});

test('kort modellista med en enda familj grupperas inte', () => {
  const ctx = createEnv();
  ctx.bcIsElectric = false; ctx.bcIsDiesel = false;
  ctx.bcFyllModeller('Abarth', '');
  assert.deepEqual(gruppEtiketter(ctx.els['bc-model']), []);
  assert.equal(modellVarden(ctx.els['bc-model']).length, 5);
});

test('byte till el släpper märke, modell och förbrukning som inte finns i elläget', () => {
  const ctx = createEnv({ fetchHandler: prisSvar });
  ctx.els['bc-brand'].value = 'Abarth';
  ctx.bcOnBrandChange();
  ctx.els['bc-model'].value = '500 1.4 T-Jet 135 hk';
  ctx.bcOnModelChange();
  assert.equal(ctx.els['bc-cons'].value, 0.72);

  ctx.bcSetFuelMode('electric');
  ctx.bcApplyFuelFilter();
  assert.equal(ctx.els['bc-brand'].value, '');       // Abarth har ingen elbil
  assert.equal(ctx.els['bc-model'].value, '');
  assert.equal(ctx.els['bc-model'].disabled, true);
  assert.equal(ctx.els['bc-cons'].value, '');        // 0,72 l/mil får inte stå kvar som kWh
});

test('märket överlever bränslebytet när det finns i båda — modellen gör det inte', () => {
  // Bränslebytet startar ett prisanrop (bcFetchFuelPrice via setTimeout 0), så stubben
  // måste svara med BRÄNSLEformen här — se prisSvar.
  const ctx = createEnv({ fetchHandler: prisSvar });
  ctx.els['bc-brand'].value = 'Volvo';
  ctx.bcOnBrandChange();
  ctx.els['bc-model'].value = 'XC60 B4 AWD 197 hk';
  ctx.bcOnModelChange();

  ctx.bcSetFuelMode('diesel');
  ctx.bcApplyFuelFilter();
  assert.equal(ctx.els['bc-brand'].value, 'Volvo');
  assert.equal(ctx.els['bc-model'].value, '');
  modellVarden(ctx.els['bc-model']).forEach(v => assert.match(v, /\(diesel\)/));
});

test('valt märke fäller ihop märkesrutan, "Byt märke" fäller ut den igen', () => {
  const ctx = createEnv();
  ctx.bcInitBrands();
  const rutnat = ctx.els['bc-brandGrid'];
  const knapp  = ctx.els['bc-brandToggle'];
  assert.equal(rutnat.style.display, '');            // inget valt → rutan öppen
  assert.equal(knapp.style.display, 'none');

  ctx.els['bc-brand'].value = 'Volvo';
  ctx.bcOnBrandChange();
  assert.equal(rutnat.style.display, 'none');        // "Volvo" står kvar i select:en
  assert.equal(knapp.style.display, '');
  assert.equal(knapp.textContent, 'Byt märke');

  ctx.bcMarkesrutanOppen = true;
  ctx.bcRenderBrandGrid();
  assert.equal(rutnat.style.display, '');
  assert.equal(knapp.textContent, 'Dölj märkeslistan');
});

test('bcInitBrands fyller märkeslistan efter bränsle och nollar ett märke som fallit bort', () => {
  const ctx = createEnv();
  ctx.els['bc-brand'].value = 'Abarth';
  ctx.bcIsElectric = true;
  ctx.bcInitBrands();
  assert.equal(ctx.els['bc-brand'].value, '');
  const lagda = ctx.els['bc-brand'].children.map(o => o.value);
  assert.ok(lagda.includes('Tesla'));
  assert.ok(!lagda.includes('Abarth'));
});

// ── Demo-räknaren ────────────────────────────────────────────────

// Talet läses ur BC_DEMO_MAX, aldrig hårdkodat: provet skrevs när gränsen var 3 och blev
// rött den dag den höjdes till 30 — ett rött prov som inte visste något om koden, men som
// ändå tystade hela sviten. Samma sak gäller fönstret: gränsen gäller PER TIMME sedan
// BC_DEMO_WINDOW_MS infördes, så en räknare som bara summerar antal mäter fel sak.
test('demo-räknaren räknar ner från BC_DEMO_MAX och stannar på 0', () => {
  const ctx = createEnv();
  const max = ctx.BC_DEMO_MAX;
  assert.equal(ctx.bcDemoRemaining(), max);
  ctx.bcIncrementDemo();
  ctx.bcIncrementDemo();
  assert.equal(ctx.bcDemoRemaining(), max - 2);
  for (let i = 0; i < max + 5; i++) ctx.bcIncrementDemo();
  assert.equal(ctx.bcDemoRemaining(), 0);
});

test('demosökningar äldre än fönstret räknas inte med', () => {
  const ctx = createEnv();
  const max = ctx.BC_DEMO_MAX;
  const utanfor = Date.now() - ctx.BC_DEMO_WINDOW_MS - 1000;
  ctx.store['bc_demo_times'] = JSON.stringify(new Array(max).fill(utanfor));
  assert.equal(ctx.bcDemoRemaining(), max);   // timmen har passerat — alla har åldrats ut
  ctx.bcIncrementDemo();
  assert.equal(ctx.bcDemoRemaining(), max - 1);
});

test('ett konto UTAN prenumeration ger inte obegränsat — bara demo', () => {
  // Regressionsvakt för buggen 2026-08-20: åtkomsten gick genom en bcIsLoggedIn() som
  // bara frågade om det fanns ett token, aldrig om subscriptionStatus. Ett gratiskonto
  // fick därför obegränsade sökningar — precis det prenumerationen säljer.
  const ctx = createEnv();
  assert.equal(ctx.bcHasUnlimited(), false);
  ctx.store['ca_token'] = 'nagon-token';
  assert.equal(ctx.bcHasUnlimited(), false);          // token räcker INTE
  ctx.store['ca_status'] = 'inactive';
  assert.equal(ctx.bcHasUnlimited(), false);
  ctx.store['ca_status'] = 'active';
  assert.equal(ctx.bcHasUnlimited(), true);           // prenumeration krävs
});

test('ca_status=active utan giltigt token ger inte tillgång', () => {
  // Går inte att sätta sig själv förbi vakten: serverkollen underkänner token och
  // bcAuthValid=false vinner över det cachade statusvärdet.
  const ctx = createEnv();
  ctx.store['ca_status'] = 'active';
  ctx.bcAuthValid = false;
  assert.equal(ctx.bcHasUnlimited(), false);
});

test('bcVerifyLogin: 401 rensar token och aktiverar demoläget', async () => {
  const ctx = createEnv({ fetchHandler: () => Promise.resolve({ ok: false, status: 401 }) });
  ctx.store['ca_token'] = 'gammal-token';
  ctx.store['ca_status'] = 'active';
  assert.equal(ctx.bcHasUnlimited(), true);
  ctx.bcVerifyLogin();
  await tick();
  assert.equal(ctx.bcHasUnlimited(), false);
  assert.equal(ctx.store['ca_token'], undefined);
  assert.equal(ctx.store['ca_status'], undefined);
  assert.ok(ctx.fetchLog[0].includes('/api/auth/me'));
});

test('bcVerifyLogin: 200 med active ger obegränsat och sparar status', async () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse({ email: 'a@b.se', subscriptionStatus: 'active' }) });
  ctx.store['ca_token'] = 'giltig-token';
  ctx.bcVerifyLogin();
  await tick();
  assert.equal(ctx.bcHasUnlimited(), true);
  assert.equal(ctx.store['ca_status'], 'active');
});

test('bcVerifyLogin: 200 med inactive ger demoläge trots giltigt token', async () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse({ email: 'a@b.se', subscriptionStatus: 'inactive' }) });
  ctx.store['ca_token'] = 'giltig-token';
  ctx.bcVerifyLogin();
  await tick();
  assert.equal(ctx.store['ca_status'], 'inactive');
  assert.equal(ctx.bcHasUnlimited(), false);
});

test('bcVerifyLogin: nätverksfel låser inte ute en prenumerant', async () => {
  // Render kallstartar och /api/auth/me svarar inte. En betalande får inte hamna i
  // demoläge för det — cachat ca_status får gälla tills servern säger något annat.
  const ctx = createEnv({ fetchHandler: () => Promise.reject(new Error('offline')) });
  ctx.store['ca_token'] = 'token';
  ctx.store['ca_status'] = 'active';
  ctx.bcVerifyLogin();
  await tick();
  assert.equal(ctx.bcHasUnlimited(), true);
});

test('bcVerifyLogin: nätverksfel ger inte en icke-prenumerant tillgång', async () => {
  const ctx = createEnv({ fetchHandler: () => Promise.reject(new Error('offline')) });
  ctx.store['ca_token'] = 'token';
  ctx.bcVerifyLogin();
  await tick();
  assert.equal(ctx.bcHasUnlimited(), false);
});

test('prenumeration tar bort demo-felet och aktiverar knappen', () => {
  const ctx = createEnv();
  ctx.bcShowError('Du har använt alla 3 demosökningar. Prenumerera för obegränsad tillgång.');
  ctx.els['bc-calcBtn'].disabled = true;
  assert.equal(ctx.els['bc-error'].classList.contains('show'), true);
  ctx.store['ca_status'] = 'active';   // nu prenumerant
  ctx.bcUpdateDemoUI();
  assert.equal(ctx.els['bc-error'].classList.contains('show'), false);
  assert.equal(ctx.els['bc-calcBtn'].disabled, false);
});

test('demoblockerad beräkning körs om automatiskt efter inloggning', async () => {
  const ctx = createEnv({ fetchHandler: (url) =>
    url.indexOf('/api/auth/me') !== -1
      ? jsonResponse({ email: 'a@b.se', subscriptionStatus: 'active' })
      : jsonResponse({}) });
  for (let i = 0; i < ctx.BC_DEMO_MAX; i++) ctx.bcIncrementDemo();  // fyll demogränsen
  ctx.bcCalculate();                                  // blockeras
  assert.equal(ctx.bcWasDemoBlocked, true);
  ctx.store['ca_token'] = 'token';                    // logga in
  ctx.bcVerifyLogin();
  await tick();
  assert.equal(ctx.bcWasDemoBlocked, false);          // flaggan nollställd = omkörning skedd
});

// ── Snabbladdarpris från Elbilsladdning-backenden ────────────────

test('bcFetchFastPrice visar närmaste station med operatör och avstånd i hinten', async () => {
  const ctx = createEnv({
    fetchHandler: () => jsonResponse({
      source: 'nearest-station', priceKr: 5.99, priceLabel: '~5,99 kr/kWh',
      station: 'Circle K Halmstad', operator: 'Circle K', distanceKm: 2.3,
      maxKw: 150, avgNationalKr: 4.72
    })
  });
  ctx.bcIsElectric = true;
  ctx.bcStartLat = 56.67; ctx.bcStartLon = 12.86;
  ctx.bcFetchFastPrice();
  await tick();
  assert.ok(ctx.fetchLog[0].includes('/api/charging-price?lat=56.67&lon=12.86'));
  assert.equal(ctx.els['bc-price'].value, '5.99');
  assert.match(ctx.els['bc-priceHint'].textContent, /närmaste snabbladdare/i);
  assert.match(ctx.els['bc-priceHint'].textContent, /Circle K/);
  assert.match(ctx.els['bc-priceHint'].textContent, /2,3 km/);
  assert.match(ctx.els['bc-srcBadge'].innerHTML, /NÄRMASTE SNABBLADDARE/);
  assert.match(ctx.els['bc-chipFast'].textContent, /5,99 kr\/kWh/);
});

test('bcFetchFastPrice utan position hämtar riksgenomsnittet', async () => {
  const ctx = createEnv({
    fetchHandler: () => jsonResponse({ source: 'national-average', priceKr: 4.72, avgNationalKr: 4.72 })
  });
  ctx.bcIsElectric = true;
  ctx.bcFetchFastPrice();
  await tick();
  assert.ok(!ctx.fetchLog[0].includes('lat='));
  assert.equal(ctx.els['bc-price'].value, '4.72');
  assert.match(ctx.els['bc-priceHint'].textContent, /Riksgenomsnitt/);
  assert.match(ctx.els['bc-srcBadge'].innerHTML, /SNITTPRIS/);
});

test('bcFetchFastPrice faller tillbaka på konstanten vid nätverksfel', async () => {
  const ctx = createEnv({ fetchHandler: () => Promise.reject(new Error('nere')) });
  ctx.bcIsElectric = true;
  ctx.bcFetchFastPrice();
  await tick();
  assert.equal(ctx.els['bc-price'].value, '6.69'); // BC_EL_FAST_AVG = BC_LADDPRIS.dc400 (snabbladdning)
  assert.match(ctx.els['bc-priceHint'].textContent, /4–7 kr\/kWh/);
});

// Circle K:s pris kommer från nattrutinens lista hos CarAdvice; talet i filen är reserv
const laddprisSvar = (pris) => (url) => url.indexOf('/api/laddpriser') !== -1
  ? jsonResponse({ priser: [{ natverk: 'ionity', pris: '~6,09 kr/kWh' }, { natverk: 'circle k', pris: pris }] })
  : new Promise(() => {});

test('Circle K-priset följer nattrutinens lista', async () => {
  const ctx = createEnv({ fetchHandler: laddprisSvar('~7,19 kr/kWh') });
  ctx.bcHamtaLaddpriser();
  await tick();
  assert.ok(ctx.fetchLog.some(u => u.endsWith('/api/laddpriser')));
  assert.equal(ctx.BC_LADDPRIS.dc400.kr, 7.19);
  ctx.bcIsElectric = true;
  ctx.bcSelectChargeMode('fast');
  assert.equal(ctx.els['bc-price'].value, '7.19');
});

test('ett orimligt eller trasigt Circle K-pris lämnar reserven', async () => {
  for (const pris of ['~0,50 kr/kWh', '~25 kr/kWh', 'Gratis', '6,69 kr']) {
    const ctx = createEnv({ fetchHandler: laddprisSvar(pris) });
    ctx.bcHamtaLaddpriser();
    await tick();
    assert.equal(ctx.BC_LADDPRIS.dc400.kr, 6.69, pris);
  }
});

// Nätverksvalet under ⚡ Snabbladdare: riktiga priser ur samma lista, abonnemang som eget val
const natverkSvar = (url) => url.indexOf('/api/laddpriser') !== -1
  ? jsonResponse({ priser: [
      { natverk: 'circle k', pris: '~6,69 kr/kWh', kontrollerad: '2026-12-14' },
      { natverk: 'circlek', pris: '~6,69 kr/kWh', kontrollerad: '2026-12-14' },
      { natverk: 'ikea', pris: 'Gratis (för kunder)', kontrollerad: '2026-12-14' },
      { natverk: 'recharge', pris: '~6,49 kr/kWh', kontrollerad: '2026-12-21',
        abonnemang: { namn: 'Recharge Move', pris: '~4,49 kr/kWh', manad: 79 } }] })
  : new Promise(() => {});

test('nätverkslistan får riktiga priser och Recharge Move som eget val', async () => {
  const ctx = createEnv({ fetchHandler: natverkSvar });
  ctx.bcHamtaLaddpriser();
  await tick();
  const namn = ctx.bcNatverk.map(n => n.namn + ' ' + n.kr + (n.manad ? '+' + n.manad : ''));
  assert.equal(namn.join(' | '), 'Circle K 6.69 | Recharge 6.49 | Recharge Move 4.49+79'); // circlek och gratis bort
});

test('att välja Recharge Move sätter priset och säger när abonnemanget lönar sig', async () => {
  const ctx = createEnv({ fetchHandler: natverkSvar });
  ctx.bcHamtaLaddpriser();
  await tick();
  ctx.bcIsElectric = true;
  ctx.bcSelectChargeMode('fast');
  ctx.bcValjNatverk(2);
  assert.equal(ctx.els['bc-price'].value, '4.49');
  assert.match(ctx.els['bc-priceHint'].textContent, /79 kr\/mån/);
  assert.match(ctx.els['bc-priceHint'].textContent, /mer än 40 kWh i månaden/);   // 79 / (6,49 - 4,49)
  assert.match(ctx.els['bc-chipFast'].textContent, /Recharge Move ~4,49/);
  assert.match(ctx.els['bc-srcBadge'].innerHTML, /NÄTVERKETS EGET PRIS/);
  assert.equal(ctx.els['bc-natverkVal'].value, '2');
});

test('snabbladdarpriset byts direkt, även när servern inte hunnit svara', () => {
  const ctx = createEnv({ fetchHandler: () => new Promise(() => {}) });
  ctx.bcIsElectric = true;
  ctx.els['bc-price'].value = '3.24';
  ctx.bcSelectChargeMode('fast');
  assert.equal(ctx.els['bc-price'].value, '6.69');
  assert.match(ctx.els['bc-priceHint'].textContent, /hämtar priset närmast dig/);
});

test('ett sent hemmapris skriver inte över snabbladdarpriset', async () => {
  let slappHemma;
  const ctx = createEnv({
    fetchHandler: url => url.includes('electricity-price')
      ? new Promise(r => { slappHemma = () => r(jsonResponse({ zone: 'SE4', spot: 1.59, _source: 'elprisetjustnu' })); })
      : jsonResponse({ source: 'national-average', priceKr: 4.72 })
  });
  ctx.bcIsElectric = true;
  ctx.bcSelectChargeMode('home');
  ctx.bcSelectChargeMode('fast');
  await tick();
  slappHemma();
  await tick();
  assert.equal(ctx.els['bc-price'].value, '4.72');
  // Positionen hämtar om priset, men valet står kvar på snabbladdare.
  ctx.bcAutoFetchFuelPrice('Malmö', 55.6, 13);
  await tick();
  assert.equal(ctx.els['bc-price'].value, '4.72');
});

test('resultatet räknas om när man byter till snabbladdare', async () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse({ source: 'national-average', priceKr: 5 }) });
  let omraknat = 0;
  ctx.bcRefreshCalc = () => { omraknat++; };
  ctx.bcIsElectric = true;
  ctx.bcSelectChargeMode('fast');
  await tick();
  assert.equal(omraknat, 2); // snittpriset direkt, sedan det hämtade
});

test('bcFetchFastPrice använder 30-minuterscachen utan nytt anrop', async () => {
  const ctx = createEnv({ fetchHandler: () => Promise.reject(new Error('ska inte anropas')) });
  ctx.bcIsElectric = true;
  ctx.store['bc_fast_cache_riks'] = JSON.stringify({
    ts: Date.now(), data: { source: 'national-average', priceKr: 4.5 }
  });
  ctx.bcFetchFastPrice();
  await tick();
  assert.equal(ctx.fetchLog.length, 0);
  assert.equal(ctx.els['bc-price'].value, '4.50');
});

// ── Extrarader: milersättning, samåkning, pendling ───────────────

// sv-SE-tusentalsavgränsare är smalt hårt mellanslag (U+202F) — normalisera
const normSp = s => s.replace(/[   ]/g, ' ');

test('bcRenderExtras räknar milersättning och markerar marginal/underskott', () => {
  const ctx = createEnv();
  ctx.bcRenderExtras(61.2, 500); // ersättning 61,2 × 25 = 1 530 kr > 500 kr
  assert.match(normSp(ctx.els['bc-milersRow'].innerHTML), /1 530 kr/);
  assert.match(normSp(ctx.els['bc-milersRow'].innerHTML), /1 030 kr över/);
  assert.match(normSp(ctx.els['bc-mer-ers-tal'].innerHTML), /\+1 030 kr/);
  ctx.bcRenderExtras(10, 500); // ersättning 250 kr < 500 kr
  assert.match(normSp(ctx.els['bc-milersRow'].innerHTML), /saknas 250 kr/);
  assert.match(normSp(ctx.els['bc-mer-ers-tal'].innerHTML), /−250 kr/);
});

test('samåkningschips ger kr/person och pendling ger årskostnad', () => {
  const ctx = createEnv();
  ctx.bcRenderExtras(30, 500);
  assert.match(ctx.els['bc-mer-dela-tal'].innerHTML, /1 person/);
  ctx.bcPersons = 4;
  ctx.bcUpdateExtras();
  assert.match(ctx.els['bc-mer-dela-tal'].innerHTML, /125 kr\/person/);
  assert.ok(ctx.els['bc-pers4'].classList.contains('active'));
  // pendling utan retur-kryss: dagskostnad dubblas → 500 × 2 × 220 = 220 000
  ctx.bcCommute = true;
  ctx.bcUpdateExtras();
  assert.match(normSp(ctx.els['bc-mer-pendla-tal'].innerHTML), /220 000 kr\/år/);
  // med retur-kryss är kostnaden redan tur & retur → 500 × 220 = 110 000
  ctx.els['bc-returresa'].checked = true;
  ctx.bcUpdateExtras();
  assert.match(normSp(ctx.els['bc-mer-pendla-tal'].innerHTML), /110 000 kr\/år/);
});

test('tillvalen sist i resultatet är stängda från början och behåller läget vid ny beräkning', () => {
  const ctx = createEnv();
  ctx.bcRenderExtras(30, 500);
  assert.equal(ctx.els['bc-merPanel'].hidden, true);
  ctx.els['bc-merKnapp'].listeners.click[0]();
  assert.equal(ctx.els['bc-merPanel'].hidden, false);
  ctx.bcRenderExtras(40, 500);
  assert.equal(ctx.els['bc-merPanel'].hidden, false);
});

test('temats sektion runt kalkylatorn går inte att scrolla inuti', () => {
  const ctx = createEnv();
  const yttre = { overflowY: 'visible', scrollTop: 0, style: {}, parentElement: ctx.document.body };
  const sektion = { overflowY: 'hidden', scrollTop: 1350, style: {}, parentElement: yttre };
  ctx.getComputedStyle = el => ({ overflowY: el.overflowY });
  ctx.bcLasSektionen({ parentElement: sektion });
  assert.equal(sektion.scrollTop, 0);
  assert.equal(sektion.style.overflow, 'clip');
  assert.equal(yttre.style.overflow, undefined);
});

test('hela rutten visas om när kartan byter storlek, men inte när användaren själv zoomat', () => {
  const ctx = createEnv();
  const anrop = [];
  let storlek;
  ctx.ResizeObserver = function(fn) { storlek = fn; this.observe = () => {}; };
  ctx.els['bc-map'] = { clientWidth: 334, clientHeight: 400, l: {}, addEventListener(t, fn) { this.l[t] = fn; } };
  ctx.bcMap = { invalidateSize() { anrop.push('mät'); }, fitBounds() { anrop.push('visa'); } };
  ctx.bcRouteLayer = { getBounds() { return {}; } };
  ctx.bcFoljKartan();
  storlek();
  assert.deepEqual(anrop, ['mät', 'visa']);
  ctx.els['bc-map'].l.wheel();
  storlek();
  assert.deepEqual(anrop, ['mät', 'visa', 'mät']);
});

test('delad länk bär med sig personer och pendlingsläge', () => {
  const ctx = createEnv({
    location: {
      origin: 'https://elitrobban.se', pathname: '/branslekostnad-berakning/', search: '',
      hash: '#bc=mil=30&mode=bensin&cons=0.85&pris=14.87&pers=3&pendla=1'
    },
    fetchHandler: () => jsonResponse({ bensin95: 14.87, diesel: 16.87 })
  });
  assert.equal(ctx.bcApplySharedLink(), true);
  assert.equal(ctx.bcPersons, 3);
  assert.equal(ctx.bcCommute, true);
  assert.match(ctx.bcBuildShareUrl(), /pers=3/);
  assert.match(ctx.bcBuildShareUrl(), /pendla=1/);
});

// ── Laddstopp längs rutten ───────────────────────────────────────

const STOPS_DATA = {
  totalDistanceKm: 398.0, stopsNeeded: 1, carName: 'Generisk elbil',
  stops: [{ order: 1, distanceFromStartKm: 199.0, station: {
    name: 'Ionity Mariestad', address: 'E20', distanceKm: 1.2, lat: 58.7, lon: 13.8,
    maxEffKw: 350, stationKw: 350, connectorType: 'CCS Combo 2 (DC)', operator: 'Ionity',
    usageCost: null, chargepricePerKwh: '~6,96 kr/kWh', connectorCount: 6, ocmId: '99'
  }}]
};

test('bcFetchChargeStops hämtar och visar stopp med station, effekt och pris', async () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse(STOPS_DATA) });
  ctx.bcIsElectric = true;
  ctx.els['bc-dest'].value = 'Stockholm';
  ctx.els['bc-km'].value = '40'; // 400 km — över tröskeln
  ctx.bcRouteStartLat = 57.71; ctx.bcRouteStartLon = 11.97;
  ctx.bcRouteEndLat = 59.33;   ctx.bcRouteEndLon = 18.07;
  ctx.bcFetchChargeStops();
  await tick();
  assert.ok(ctx.fetchLog[0].includes('/api/route-stations?startLat=57.71'));
  assert.ok(ctx.fetchLog[0].includes('rangeKm=400'));
  const html = ctx.els['bc-chargeStops'].innerHTML;
  assert.match(html, /Ionity Mariestad/);
  assert.match(html, /19,9 mil från start/);
  assert.match(html, /350 kW/);
  assert.match(html, /~6,96 kr\/kWh/);
});

test('bcFetchChargeStops hoppar över korta resor och fossilläge', () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse(STOPS_DATA) });
  ctx.els['bc-dest'].value = 'Stockholm';
  ctx.els['bc-km'].value = '40';
  ctx.bcRouteStartLat = 57.71; ctx.bcRouteStartLon = 11.97;
  ctx.bcRouteEndLat = 59.33;   ctx.bcRouteEndLon = 18.07;
  ctx.bcIsElectric = false; // fossilläge — inga stopp
  ctx.bcFetchChargeStops();
  assert.equal(ctx.fetchLog.length, 0);
  ctx.bcIsElectric = true;
  ctx.els['bc-km'].value = '20'; // 200 km — under tröskeln
  ctx.bcFetchChargeStops();
  assert.equal(ctx.fetchLog.length, 0);
});

test('bcFetchChargeStops planerar på den valda bilens räckvidd ur CarAdvice', async () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse(STOPS_DATA) });
  ctx.bcApplyEvData([{ carName: 'Abarth 500e Convertible', kwhPerMil: 1.46, rangeKm: 255 }]);
  ctx.els['bc-brand'].value = 'Abarth';
  ctx.els['bc-model'].value = '500e Convertible (el)';
  ctx.bcIsElectric = true;
  ctx.els['bc-dest'].value = 'Jönköping';
  ctx.els['bc-km'].value = '20'; // 200 km — under 25 mil, men över ett hopp (191 km) för den här bilen
  ctx.bcRouteStartLat = 57.71; ctx.bcRouteStartLon = 11.97;
  ctx.bcRouteEndLat = 57.78;   ctx.bcRouteEndLon = 14.16;
  ctx.bcFetchChargeStops();
  await tick();
  assert.equal(ctx.fetchLog.length, 1);
  assert.ok(ctx.fetchLog[0].includes('rangeKm=255'));
  assert.match(ctx.els['bc-chargeStops'].innerHTML, /Abarth 500e Convertibles räckvidd, 25,5 mil \(WLTP\)/);
});

test('bcFetchChargeStops faller tillbaka på generiska 40 mil när bilen saknar räckvidd', async () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse(STOPS_DATA) });
  ctx.bcIsElectric = true;
  ctx.els['bc-dest'].value = 'Stockholm';
  ctx.els['bc-km'].value = '40';
  ctx.bcRouteStartLat = 57.71; ctx.bcRouteStartLon = 11.97;
  ctx.bcRouteEndLat = 59.33;   ctx.bcRouteEndLon = 18.07;
  ctx.bcFetchChargeStops();
  await tick();
  assert.ok(ctx.fetchLog[0].includes('rangeKm=400'));
  assert.match(ctx.els['bc-chargeStops'].innerHTML, /generisk elbil med 40 mil räckvidd/);
});

test('bcRenderChargeStops döljer rutan när inga stopp behövs', () => {
  const ctx = createEnv();
  ctx.bcRenderChargeStops(STOPS_DATA); // skapa rutan först
  ctx.bcRenderChargeStops({ totalDistanceKm: 100, stopsNeeded: 0, stops: [] });
  assert.equal(ctx.els['bc-chargeStops'].style.display, 'none');
});

// ── Billigaste laddtimmen i hemmaladdnings-hinten ────────────────

test('bcFetchElPrice visar billigaste kommande timmen när den är >10 % billigare', async () => {
  const ctx = createEnv({
    fetchHandler: () => jsonResponse({
      zone: 'SE3', spot: 1.00, _source: 'elprisetjustnu',
      cheapest: { start: new Date().toISOString(), spot: 0.30 }
    })
  });
  ctx.bcIsElectric = true;
  ctx.bcFetchElPrice();
  await tick();
  assert.match(ctx.els['bc-priceHint'].textContent, /Billigast i dag kl. \d\d:\d\d: 1,63 kr\/kWh/);   // 0,30 x 1,25 + 1,25
  assert.match(ctx.els['bc-priceHint'].textContent, /Elpris 1,00 \+ moms 0,25 \+ elnät och skatt 1,25 = 2,50 kr\/kWh/);
});

test('bcFetchElPrice visar ingen billigast-tips när skillnaden är liten', async () => {
  const ctx = createEnv({
    fetchHandler: () => jsonResponse({
      zone: 'SE3', spot: 1.00, _source: 'elprisetjustnu',
      cheapest: { start: new Date().toISOString(), spot: 0.95 }
    })
  });
  ctx.bcIsElectric = true;
  ctx.bcFetchElPrice();
  await tick();
  assert.doesNotMatch(ctx.els["bc-priceHint"].textContent, /Billigast/);
});

// ── bcDoCalculate: hela beräkningskedjan ─────────────────────────

test('bcDoCalculate räknar kostnad, CO₂ och returresa rätt', async () => {
  const ctx = createEnv({
    fetchHandler: url => url.includes('electricity')
      ? jsonResponse({ zone: 'SE3', spot: 1.04 })
      : jsonResponse({ bensin95: 14.87, diesel: 16.87 })
  });
  ctx.store['ca_status'] = 'active'; // hoppa över demo-räknaren
  ctx.bcIsElectric = false; ctx.bcIsDiesel = false;
  ctx.els['bc-km'].value = '61.2';
  ctx.els['bc-returresa'].checked = true;
  ctx.bcDoCalculate(0.85, 14.87);
  await tick();
  // 61,2 × 2 = 122,4 mil → 104,04 l → 1 547,07 kr → 245,5 kg CO₂
  const norm = s => s.replace(/[  ]/g, ' ');
  assert.equal(norm(ctx.els['bc-rMil'].textContent), '122,40');
  assert.equal(norm(ctx.els['bc-rLiters'].textContent), '104,04');
  assert.equal(norm(ctx.els['bc-rCost'].textContent), '1 547,07');
  assert.equal(norm(ctx.els['bc-rCo2'].textContent), '245,5');
  assert.ok(ctx.els['bc-results'].classList.contains('show'));
  assert.ok(ctx.els['bc-shareRow'], 'dela-knappen renderas');
});

test('bcHittaBil hittar raden i bil-listan som en vektorträff från CarAdvice motsvarar', () => {
  const ctx = createEnv();
  ctx.bcApplyEvData([
    { carName: 'Kia EV9', kwhPerMil: 2.2 },
    { carName: 'MG4 Long Range', kwhPerMil: 1.3 }
  ]);
  ctx.bcApplyIceData([
    { carName: 'Volkswagen Golf 2.0 TDI', literPerMil: 0.48, fuel: 'diesel' },
    { carName: 'Toyota Corolla 1.8 Hybrid', literPerMil: 0.45, fuel: 'hybrid' }
  ]);
  const ev9 = ctx.bcHittaBil('Kia EV9', 'elbil');
  assert.equal(ev9.brand, 'Kia');
  assert.equal(ev9.model, 'EV9 (el)');
  assert.equal(ev9.bransle, 'electric');
  assert.equal(ctx.bcHittaBil('MG4 Long Range', 'elbil').model, 'MG4 EV Long Range 64 kWh (el)');
  const golf = ctx.bcHittaBil('Volkswagen Golf 2.0 TDI', 'diesel');
  assert.equal(golf.model, 'Golf 2.0 TDI (diesel)');
  assert.equal(golf.bransle, 'diesel');
  assert.equal(ctx.bcHittaBil('Toyota Corolla 1.8 Hybrid', 'hybrid').bransle, 'petrol');
  // Fel drivmedel eller okänd bil ger ingen träff i stället för en gissning
  assert.equal(ctx.bcHittaBil('Kia EV9', 'diesel'), null);
  assert.equal(ctx.bcHittaBil('Finns Inte 3000', 'bensin'), null);
});

test('bcRullvinkel: plant i mittfältet, lutar mot kanterna och aldrig mer än fullt', () => {
  const ctx = createEnv();
  const v = (topp, botten) => { const r = ctx.bcRullvinkel(topp, botten, 800); return [r.y, r.upp]; };
  assert.deepEqual(v(200, 600), [0, false]);     // mitt på skärmen
  assert.deepEqual(v(-500, 700), [0, false]);    // högre än skärmen: plant medan man läser det
  assert.deepEqual(v(600, 900), [0.5, false]);   // halvvägs in nerifrån
  assert.deepEqual(v(2000, 2300), [1, false]);
  assert.deepEqual(v(-300, 140), [0.5, true]);   // halvvägs ut uppåt
  assert.deepEqual(v(-900, -500), [1, true]);
});

// ── Jämför två bilar, spara i tio minuter och chatten ────────────

const PRISER = url => url.includes('electricity')
  ? jsonResponse({ zone: 'SE3', spot: 1.04 })            // hemma: 1,04 x 1,25 + 1,25 = 2,55
  : jsonResponse({ bensin95: 15.00, diesel: 20.00 });

/** Kamiq 1.0 TSI 110 hk DSG (0,69) på 40 mil till 15 kr/l = 414 kr. */
function kamiqResa(raknat = true) {
  const ctx = createEnv({ fetchHandler: PRISER });
  ctx.store['ca_status'] = 'active';
  ctx.bcApplyEvData([
    { carName: 'MG5 Long Range', kwhPerMil: 1.53, rangeKm: 400 },
    { carName: 'MG5 Standard Range', kwhPerMil: 1.57, rangeKm: 320 },
    { carName: 'Tesla Model 3', kwhPerMil: 1.12, rangeKm: 534 },
    { carName: 'Tesla Model 3 RWD (Highland)', kwhPerMil: 1.12, rangeKm: 534 }
  ]);
  if (raknat) {
    ctx.els['bc-brand'].value = 'Skoda';
    ctx.els['bc-model'].value = 'Kamiq 1.0 TSI 110 hk DSG';
    ctx.els['bc-cons'].value = '0.69';
    ctx.els['bc-price'].value = '15.00';
    ctx.els['bc-km'].value = '40';
    ctx.bcDoCalculate(0.69, 15);
  }
  return ctx;
}

test('MG5 ligger en gång per variant, med CarAdvices förbrukning och räckvidd', () => {
  const ctx = kamiqResa(false);
  const lr = Object.keys(ctx.BC_CAR_DB['MG']).filter(m => /^MG5.*Long Range/.test(m));
  assert.deepEqual(lr, ['MG5 EV Long Range (el)']);
  assert.equal(ctx.BC_CAR_DB['MG'][lr[0]], 1.76);        // uppgivet WLTP 17,5 kWh/100 km
  assert.equal(ctx.BC_EV_RANGE['MG'][lr[0]], 400);
});

test('bcHittaITexten hittar båda bilarna i en mening och gissar inte på vanliga ord', () => {
  const ctx = kamiqResa(false);
  const h = ctx.bcHittaITexten('Jag har en skoda kamiq, jämför med en Tesla Model 3');
  assert.equal(h.length, 2);
  assert.ok(h[0].traffar.every(b => /Kamiq/.test(b.namn)));
  assert.equal(h[0].exakt, null);                          // flera motorer: måste väljas
  assert.equal(h[1].exakt.namn, 'Tesla Model 3');
  assert.equal(ctx.bcHittaITexten('kamiq 110 dsg')[0].exakt.cons, 0.69);
  assert.ok(ctx.bcHittaITexten('i3')[0] === undefined || ctx.bcHittaITexten('i3')[0].traffar.every(b => b.brand === 'BMW'));
  assert.equal(ctx.bcHittaITexten('vad kostar en resa med bil till Stockholm om jag kör en lång sträcka').length, 0);
});

test('chattens snabbval besvaras utan AI, och utan bil räknas årskörningen på exempelbilarna', async () => {
  for (const raknat of [true, false]) {
    const ctx = kamiqResa(raknat);
    await tick();
    assert.equal(/^Har Skoda Kamiq.*1500 mil per år$/.test(ctx.bcStartfraga('Jag kör 1500 mil per år')), !raknat);
    for (const [, namn, fraga] of ctx.BC_STARTVAL) {
      const svar = await ctx.bcChattSvar(ctx.bcStartfraga(fraga));
      assert.ok(svar.text || svar.html || svar.kort, namn);
    }
    assert.ok(!ctx.fetchLog.some(u => u.includes('/api/chat')), 'räknas utan språkmodell');
  }
});

test('chattens id:n krockar inte med fälten i WordPress-blocket', () => {
  const fs = require('fs'), path = require('path');
  const ids = t => [...t.matchAll(/id="(bc-[\w-]+)"/g)].map(m => m[1]);
  const kod = fs.readFileSync(path.join(__dirname, 'src', 'bensinkostnad-wpcode.js'), 'utf8');
  const chatt = kod.slice(kod.indexOf('function bcInitChatt()'), kod.indexOf('function bcInjectDemoUI()'));
  const block = new Set(ids(fs.readFileSync(path.join(__dirname, 'src', 'bensinkostnad-wordpress.html'), 'utf8')));
  assert.ok(ids(chatt).length > 4 && block.has('bc-start'));
  assert.deepEqual(ids(chatt).filter(i => block.has(i)), []);
});

test('chatten räknar samma resa med MG5 och Tesla direkt, på bilarnas egen förbrukning', async () => {
  const ctx = kamiqResa();
  await tick();
  const svar = await ctx.bcChattSvar('okej samma resa men med en MG5 eller en Tesla model 3');
  const t = normSp(svar.text);
  assert.match(t, /40,0 mil × 0,69 l\/10km = 27,6 liter/);
  assert.match(t, /\*\*414 kr\*\*/);
  assert.match(t, /MG5 EV Long Range\*\*\n40,0 mil × 1,76 kWh\/mil = 70,4 kWh/);
  assert.match(t, /70,4 × 5,00 kr\/kWh = \*\*352 kr\*\*/);
  assert.match(t, /MG5 EV Standard Range/);
  assert.match(t, /Tesla Model 3\*\*\n40,0 mil × 1,29 kWh\/mil = 51,6 kWh/);
  assert.match(t, /51,6 × 2,55 kr\/kWh = \*\*132 kr\*\*/);
  assert.match(t, /Med Tesla Model 3 hade du sparat 156 kr med publik laddare \(5,00 kr\/kWh\)/);
  assert.match(t, /Med hemmaladdning \(2,55 kr\/kWh\) hade du sparat 282 kr/);
  assert.ok(!ctx.fetchLog.some(u => u.includes('/api/chat')), 'räknas utan språkmodell');
});

test('utan resa frågar chatten vilken Kamiq och räknar sedan', async () => {
  const ctx = kamiqResa(false);
  const svar = await ctx.bcChattSvar('Jag har en Skoda Kamiq, jämför med Tesla Model 3');
  assert.match(svar.text, /Vilken variant/);
  const nasta = await svar.valj(svar.bilar.find(b => b.cons === 0.69));
  assert.equal(ctx.els['bc-cons'].value, 0.69);
  assert.equal(ctx.bcBil2.namn, 'Tesla Model 3');
  assert.match(normSp(nasta.text), /1 000 mil om året[^]*Tesla Model 3[^]*sparat [\d ]+ kr om året/);   // ingen resa: per år
});

test('sparad beräkning ligger kvar i tio minuter och jämförs med nästa bil', async () => {
  const ctx = kamiqResa();
  assert.match((await ctx.bcChattSvar('spara')).text, /Sparat i 10 minuter: Skoda Kamiq/);
  // Byt bil i formuläret och räkna samma resa
  ctx.bcIsElectric = true;
  ctx.els['bc-brand'].value = 'Tesla'; ctx.els['bc-model'].value = 'Model 3 (el)';
  ctx.els['bc-cons'].value = '1.29'; ctx.els['bc-price'].value = '2.55';
  ctx.bcDoCalculate(1.29, 2.55);
  await tick();
  assert.match(normSp(ctx.els['bc-tvaText'].innerHTML), /Med en Tesla Model 3 skulle du spara <strong>282 kr på resan/);
  const o = JSON.parse(ctx.store['bc_sparad_v1']);
  o.ts = Date.now() - 10 * 60 * 1000 - 1;
  ctx.store['bc_sparad_v1'] = JSON.stringify(o);
  assert.equal(ctx.bcLasSparad(), null);
  assert.equal(ctx.store['bc_sparad_v1'], undefined);
});

test('att fråga hur mycket man sparar räknas inte som att spara beräkningen', async () => {
  const ctx = kamiqResa();
  const svar = await ctx.bcChattSvar('hur mycket hade jag kunnat spara om jag hade haft elbil?');
  assert.match(svar.text, /Vilken elbil/);
  assert.equal(ctx.store['bc_sparad_v1'], undefined);
  assert.match(normSp((await ctx.bcChattSvar('vad säger skatteverket?')).text), /25 kr per mil.*1 000 kr/);
});

test('jämförelsen räknas på bil nummer 2 i stället för exempelbilen', async () => {
  const ctx = kamiqResa();
  ctx.bcValjBil2(ctx.bcSokBilar('tesla model 3', 1)[0]);
  await tick();
  const html = ctx.els['bc-cmpRader'].innerHTML;
  assert.match(html, /<strong>Tesla Model 3<\/strong><span>1,29 kWh\/mil/);
  assert.ok(!html.includes('MG5'));
});

test('öppna frågor går till språkmodellen med den färdiga beräkningen', async () => {
  let kropp;
  const ctx = kamiqResa();
  const forra = ctx.fetch;
  ctx.fetch = (url, o) => url.includes('/api/chat')
    ? (kropp = JSON.parse(o.body), jsonResponse({ reply: 'Ja.' })) : forra(url);
  const svar = await ctx.bcChattSvar('är Kamiq en pålitlig bil?');
  assert.equal(svar.ai, true);
  assert.match(kropp.context, /Skoda Kamiq 1\.0 TSI 110 hk DSG: 0,69 l\/10km/);
});

test('prisraden säger vilket pris det är och varifrån det kommer', async () => {
  const ctx = createEnv({ fetchHandler: () => jsonResponse(
    { bensin95: 15.39, diesel: 20.74, updated: '2026-12-22', _source: 'globalpetrolprices' }) });
  ctx.bcFetchFuelPrice();
  await tick();
  assert.equal(ctx.els['bc-priceHint'].textContent, 'Bensinpris (95) från globalpetrolprices.com, hämtat 2026-12-22');
});

test('sträckan visas i en ruta, i mil med kilometer efter', () => {
  const ctx = createEnv();
  const ruta = () => ({ style: {}, enhet: {}, classList: { add() {} }, querySelector() { return this.enhet; } });
  const km = ruta(), mil = ruta();
  ctx.els['bc-rKm'].closest = () => km;
  ctx.els['bc-rMil'].closest = () => mil;
  ctx.bcVisaStracka(5.4);
  assert.equal(km.style.display, 'none');
  assert.equal(ctx.els['bc-rMil'].textContent, '5,40');
  assert.equal(mil.enhet.textContent, 'mil = 54 km');
});

test('en Kamiq jämförs med MG5 som exempel utan att man väljer bil, inte med ett snitt', async () => {
  const ctx = kamiqResa();                                // 40 mil, 414 kr
  await tick();
  const html = ctx.els['bc-cmpRader'].innerHTML;
  assert.match(html, /MG5 EV Long Range<\/strong><span>exempelbil, 1,76 kWh\/mil/);
  assert.match(html, /352 kr/);                            // 40 x 1,76 x 5,00
});

test('bubblan räknar vad en elbil hade sparat på just den här resan', async () => {
  const ctx = kamiqResa();                                // 414 kr
  const s = await ctx.bcSmygInnehall();
  assert.equal(s.bil.namn, 'MG5 EV Long Range');
  assert.equal(s.hur, 'publik laddare');
  assert.equal(s.spar, 414 - 352);                         // 40 x 1,76 x 5,00 = 352
  ctx.bcValjBil2(ctx.bcSokBilar('tesla model 3', 1)[0]);
  assert.equal((await ctx.bcSmygInnehall()).spar, 414 - 258);
});

test('ETS2-tipset räknar på resans liter och länkar till elbilsappen', async () => {
  const ctx = kamiqResa();
  const svar = await ctx.bcChattSvar('vad händer med bensinen när ETS2 införs?');
  assert.match(svar.html, /börjar 2028/);
  assert.match(svar.html, /ungefär 31 kr mer/);            // 27,6 liter x 1,11
  assert.match(svar.html, /elitrobban\.se\/elbilsladdning\/#byta-till-elbil/);
  const bidrag = normSp((await ctx.bcChattSvar('finns det något elbilsbidrag?')).html);
  assert.match(bidrag, /upp till 64 800 kr[^]*landsbygden[^]*naturvardsverket\.se\/bidrag\/elbilspremien[^]*elbilsbidrag med mera i elbilsappen/);
  assert.equal((await ctx.bcChattSvar('samma resa med en mg5')).tipsa, true);
});

test('årsrutan visar ETS2 och elbilspremien för bensinbilen men inte för elbilen', async () => {
  const ctx = kamiqResa();
  ctx.bcSattArMil(500);
  await tick();
  const box = ctx.els['bc-bidrag'];
  assert.equal(box.hidden, false);
  assert.match(normSp(box.innerHTML), /ungefär 383 kr mer om året[^]*Elbilspremien: upp till 64 800 kr/);   // 500 x 0,69 x 1,11
  ctx.bcIsElectric = true;
  ctx.bcRitaBidrag();
  assert.equal(box.hidden, true);
  assert.equal(box.innerHTML, '');
});

test('publik laddare är förvald i elläget, hemmaladdning går att välja', async () => {
  const ctx = createEnv({ fetchHandler: PRISER });
  ctx.bcSetFuelMode('electric');
  await tick(); await tick(); await tick();
  assert.equal(ctx.els['bc-price'].value, '5.00');
  assert.match(ctx.els['bc-priceHint'].textContent, /ChargeNode vid Kungsmässan/);
  assert.ok(ctx.els['bc-chipPublik'].classList.contains('active'));
  ctx.bcSelectChargeMode('home');
  await tick(); await tick(); await tick();
  assert.equal(ctx.els['bc-price'].value, '2.55');
  assert.ok(!ctx.els['bc-chipPublik'].classList.contains('active'));
});

test('laddning på gymmet och jobbet sätter priset och räknar mil per besök', async () => {
  const ctx = createEnv({ fetchHandler: PRISER });
  ctx.bcSetFuelMode('electric');
  await tick(); await tick(); await tick();
  assert.equal(ctx.els['bc-price'].value, '5.00');           // publik laddare är fortfarande förvald
  ctx.els['bc-cons'].value = '2';
  ctx.els['bc-km'].value = '25';
  ctx.bcSelectChargeMode('gym');
  assert.equal(ctx.els['bc-price'].value, '5.23');
  assert.ok(ctx.els['bc-chipGym'].classList.contains('active'));
  assert.ok(!ctx.els['bc-chipPublik'].classList.contains('active'));
  const text = () => ctx.els['bc-platsText'].innerHTML.replace(/<[^>]+>/g, '').replace(/\s/g, ' ');
  assert.match(text(), /ungefär 11 mil \(22 kWh\) för 115 kr\. Resan kräver 3 besök\. På en månad blir det 88 mil/);
  ctx.bcSattPlats('gym', 'kr', '4,50');                      // eget pris sparas och kommer tillbaka
  ctx.bcSattPlats('gym', 'tim', '');                         // tomt fält ändrar inget
  ctx.bcSelectChargeMode('jobb');
  assert.equal(ctx.els['bc-price'].value, '5.00');
  assert.ok(ctx.els['bc-chipJobb'].classList.contains('active'));
  ctx.bcSelectChargeMode('gym');
  assert.equal(ctx.els['bc-price'].value, '4.50');
  assert.equal(JSON.parse(ctx.store.bc_platser_v1).gym.tim, 2);
  ctx.bcSelectChargeMode('publik');
  assert.equal(ctx.els['bc-plats'].style.display, 'none');
  assert.equal(ctx.els['bc-price'].value, '5.00');
});

test('ett sent bensinpris skriver inte över elpriset när man bytt till elbil', async () => {
  let slapp;
  const ctx = createEnv({ fetchHandler: url => url.indexOf('/api/fuel-price') !== -1
    ? new Promise(r => { slapp = () => r({ ok: true, json: async () => ({ bensin95: 18.24, diesel: 21 }) }); }) : PRISER(url) });
  ctx.bcFetchFuelPrice();
  ctx.bcSetFuelMode('electric');
  await tick(); await tick();
  assert.equal(ctx.els['bc-price'].value, '5.00');
  slapp();
  await tick(); await tick();
  assert.equal(ctx.els['bc-price'].value, '5.00');
});

test('bcPlatsRakna: taket på 80 % av räckvidden, året och saknad förbrukning', () => {
  const ctx = createEnv(), p = { kr: 5, kw: 11, tim: 8, ggr: 2 };
  assert.equal(ctx.bcPlatsRakna(p, 2, 400, 0, false).mil, 32);
  assert.equal(ctx.bcPlatsRakna(p, 2, null, 0, false).mil, 44);
  assert.equal(ctx.bcPlatsRakna(p, 2, 400, 1536, true).andel, 50);
  assert.equal(ctx.bcPlatsRakna(p, 2, 400, 100, true).andel, 100);
  assert.equal(ctx.bcPlatsRakna(p, NaN, 400, 100, true), null);
});

test('bcTolkaLiterpris förstår nya priser och höjningar, men inte andra tal', () => {
  const ctx = kamiqResa(false);
  const kr = t => { const p = ctx.bcTolkaLiterpris(t, 18); return p && p.kr; };
  assert.equal(kr('tänk om bensinpriset går upp till 30:-'), 30);
  assert.equal(kr('bensin 30 kr jämför med en mg5'), 30);
  assert.equal(kr('om bensinen kostar 27,50 och jag hade haft en Model 3'), 27.5);
  assert.equal(kr('vad händer om bensinen ökar med 5 kr'), 23);
  assert.equal(kr('om dieseln blir 2 kr dyrare per liter'), 20);
  assert.equal(kr('om bensinen sjunker med 3 kr'), 15);
  ['vad kostar bensinen', 'min bensinbil på 40 mil', 'bensin eller el för 5 kr/kWh', 'blir bensinen dyrare till 2028',
    'samma resa men med en mg5', 'jämför med Golf 1.5 TSI 150 hk bensin'].forEach(t => assert.equal(kr(t), null, t));
});

test('chatten simulerar bensin för 30 kr mot MG5 utan att röra kalkylatorn', async () => {
  const ctx = kamiqResa();                                // 27,6 liter
  for (const fraga of ['tänk om bensinpriset går upp till 30:-', 'bensin 30 kr, jämför med en mg5 long range']) {
    const svar = await ctx.bcChattSvar(fraga), t = normSp(svar.text);
    assert.match(t, /= \*\*828 kr\*\*/);                  // 27,6 x 30
    assert.match(t, /414 kr mer än i dag/);
    assert.match(t, /Med MG5 EV Long Range hade du sparat 476 kr med publik laddare/);   // 828 - 352
    assert.match(t, /kostar över 12,75 kr/);               // 1,76 x 5 / 0,69
    assert.ok(svar.prisknappar.kr.includes(20) && !svar.prisknappar.kr.includes(30));
  }
  assert.equal(ctx.els['bc-price'].value, '15.00');
  assert.equal(ctx.bcBil2, null);
  assert.match(normSp((await ctx.bcChattSvar('om bensinen kostar 30 kr, jämför med tesla model 3')).text), /Tesla Model 3 hade du sparat 570 kr/);
});

test('bcTolkaArMil förstår årlig körsträcka men inte resans längd', () => {
  const ctx = kamiqResa(false);
  assert.equal(ctx.bcTolkaArMil('säg jag kör bara 500mil/år'), 500);
  assert.equal(ctx.bcTolkaArMil('jag kör 1 200 mil om året'), 1200);
  assert.equal(ctx.bcTolkaArMil('årlig körsträcka på 800 mil'), 800);
  assert.equal(ctx.bcTolkaArMil('en resa på 40 mil'), 0);
  assert.equal(ctx.bcTolkaArMil('jag kör bensinbil sedan 5 år'), 0);
});

test('årskostnaden räknas på egen körsträcka, i rutan och i chatten', async () => {
  const ctx = kamiqResa();
  const j = await ctx.bcJamforBilar(500);
  assert.equal(Math.round(j.basKostnad), 5175);           // 500 x 0,69 x 15
  assert.equal(Math.round(j.lista[1].rader[0].cost), 4400); // MG5: 500 x 1,76 x 5
  const t = normSp((await ctx.bcChattSvar('jag kör bara 500 mil/år')).text);
  assert.match(t, /500 mil om året/);
  assert.match(t, /sparat 775 kr om året med publik laddare/);
  assert.equal(ctx.store['bc-armil'], '500');
  const dyr = normSp((await ctx.bcChattSvar('tänk om bensinen kostar 30 kr och jag kör 500 mil per år')).text);
  assert.match(dyr, /5 175 kr mer än i dag/);
  assert.match(dyr, /sparat 5 950 kr om året/);           // 10 350 - 4 400
  assert.equal(ctx.bcLastMil, 40);
});

test('årsrutan simulerar bensin för 30 kr med 500 mil om året', async () => {
  const ctx = kamiqResa();
  const j = await ctx.bcJamforBilar(500, { bransle: 'petrol', kr: 30 });
  assert.equal(Math.round(j.basKostnad), 10350);           // 500 x 0,69 x 30
  assert.equal(Math.round(j.lista[1].rader[0].cost), 4400); // elen påverkas inte
  assert.equal(j.idag, 15);
  ctx.bcArPris = { bransle: 'petrol', kr: 30 };
  assert.match(normSp(ctx.bcArSkillnad(j.lista[0].bil, j)), /5 175 kr mer om året än i dag/);
  assert.equal(ctx.bcArSkillnad(j.lista[1].bil, j), '');
  assert.equal(Math.round((await ctx.bcJamforBilar(500)).basKostnad), 5175);   // dagens pris igen
  assert.equal(ctx.els['bc-price'].value, '15.00');
});

test('årsläget räknar på mil per år utan resa, och resan står kvar när man byter tillbaka', async () => {
  const ctx = kamiqResa(false);
  ctx.els['bc-brand'].value = 'Skoda';
  ctx.els['bc-model'].value = 'Kamiq 1.0 TSI 110 hk DSG';
  ctx.els['bc-cons'].value = '0.69';
  ctx.els['bc-price'].value = '15.00';
  ctx.els['bc-returresa'].checked = true;                 // gäller bara resan
  ctx.bcSattLage(true);
  ctx.bcSattArMil(500);
  ctx.bcCalculate();
  assert.equal(ctx.bcLastMil, 500);
  assert.equal(Math.round(ctx.bcLastCost), 5175);          // 500 x 0,69 x 15
  assert.match(ctx.bcBuildShareUrl(), /ar=500/);
  await tick();
  assert.equal(ctx.els['bc-arSvar'].innerHTML, '');        // dagens svar står en gång, i jämförelsen
  assert.match(normSp(ctx.els['bc-tvaText'].innerHTML), /Om du skulle byta till elbil, exempel:<\/b> Med en MG5 EV Long Range skulle du spara <strong>775 kr om året/);
  ctx.bcValjBil2(ctx.bcSokBilar('MG5 Long Range', 1)[0]);
  await tick();
  assert.match(ctx.els['bc-tvaText'].innerHTML, /byta till elbil:<\/b>/);   // eget val är inget exempel
  // Recharge Move: 500 x 1,76 x 4,49 + 12 x 79 = 4 899 kr, avgiften räknas in per år
  assert.match(normSp(ctx.els['bc-cmpRader'].innerHTML), /Recharge Move[^]*medlemskapet på 948 kr om året är inräknat[^]*4 899 kr/);
  ctx.bcSattArPris(30);                                    // raderna följer literpriset
  await tick();
  assert.match(normSp(ctx.els['bc-cmpRader'].innerHTML), /din"[^]*× 30,00 kr\/l[^]*10 350 kr/);
  assert.match(normSp(ctx.els['bc-arSvar'].innerHTML), /5 950 kr om året/);
  ctx.bcSattArPris(null);
  await tick();
  assert.match(normSp((await ctx.bcChattSvar('jämför med en mg5')).text), /sparat 775 kr om året/);
  ctx.els['bc-km'].value = '40';
  ctx.bcSattLage(false);
  assert.equal(ctx.bcInStracka().mil, 80);
  assert.doesNotMatch(ctx.bcBuildShareUrl(), /ar=/);
});

test('chatten förstår "har kamiq, byter till mg5, kör 500 mil per år" utan vald bil', async () => {
  const ctx = kamiqResa(false);
  const egen = t => { const b = ctx.bcChattEgenBil(t, ctx.bcNuvarandeBil()); return b && b.namn; };
  const mening = 'har skoda kamiq bensin byter till mg5 long range kör 500mil per år.';
  assert.equal(egen(mening), 'Skoda Kamiq 1.0 TSI 110 hk DSG');
  assert.equal(egen('om jag hade haft en mg5 i stället, 500 mil per år'), null);
  assert.equal(ctx.bcSnabbfraga().text, 'Har Skoda Kamiq 1.0 TSI 110 hk DSG, byter till MG5 EV Long Range, kör 500 mil per år');
  const med = kamiqResa();                                 // Kamiqen står redan i kalkylatorn
  assert.equal(med.bcSnabbfraga().text, 'Byter till MG5 EV Long Range, kör 500 mil per år');
  for (const t of [mening, med.bcSnabbfraga().text])
    assert.match(normSp((await med.bcChattSvar(t)).text), /sparat 775 kr om året med publik laddare/);
});

test('chatten känner till bilen i kalkylatorn och bil nummer 2, också utan uträknad resa', async () => {
  const ctx = kamiqResa(false);
  assert.equal(ctx.bcChattVet(), '');
  ctx.els['bc-brand'].value = 'Skoda';
  ctx.els['bc-model'].value = 'Kamiq 1.0 TSI 110 hk DSG';
  ctx.els['bc-cons'].value = '0.69';
  ctx.els['bc-price'].value = '';                          // priset har inte hunnit komma
  assert.match(ctx.bcChattVet(), /Du kör <strong>Skoda Kamiq/);
  assert.match((await ctx.bcChattSvar('jämför')).text, /Du kör Skoda Kamiq.*Vilken bil vill du jämföra med/);
  ctx.els['bc-tvaInput'] = { value: 'mg5 long range' };   // skrivet men inte valt i listan
  await ctx.bcChattForbered();
  assert.equal(ctx.bcBil2.namn, 'MG5 EV Long Range');
  assert.ok(parseFloat(ctx.els['bc-price'].value) > 0);
  assert.match(ctx.bcChattVet(), /och jämför med <strong>MG5 EV Long Range/);
  assert.match(await ctx.bcChattKontext(), /Besökarens bil: Skoda Kamiq.*Jämför med: MG5/);
  ctx.els['bc-price'].value = '15.00';
  ctx.bcArMil = 500;
  for (const t of ['jämför', 'vad sparar jag?'])
    assert.match(normSp((await ctx.bcChattSvar(t)).text), /500 mil om året[^]*sparat 775 kr om året/);
});

test('Så räknade vi visar stegen i följd, och snabbvalen byter ut exempelbilen', async () => {
  const ctx = kamiqResa();                                 // 40 mil x 0,69 x 15 = 414 kr
  await tick(); await tick();
  const flode = normSp(ctx.els['bc-flode'].innerHTML.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' '));
  assert.match(flode, /Sträcka 40,00 mil 400 km.*Bränsle 27,60 liter × 0,69 l\/10km.*Kostnad 414,00 kr × 15,00 kr\/l.*Per mil 10,35 kr ÷ 40,00 mil/);
  const val = ctx.els['bc-tvaTips'].children.map(b => normSp(b.innerHTML.replace(/<[^>]+>/g, ' ')));
  assert.equal(val.length, 3);
  assert.match(val[0], /Tesla Model 3/);
  ctx.els['bc-tvaTips'].children[0].listeners.click[0]();
  await tick();
  assert.match(ctx.bcBil2.namn, /^Tesla Model 3/);
  assert.ok(ctx.els['bc-cmpRader'].innerHTML.includes(ctx.bcBil2.namn));
});

test('kartans rutor skyddar ortnamn från delade länkar, och ett laddstopp går att visa på kartan', () => {
  const ctx = createEnv();
  const rutor = [], vyer = [];
  const nal = () => ({ addTo() { return this; }, bindPopup(h) { rutor.push(h); return this; }, getLatLng: () => [58.7, 13.8], openPopup() { vyer.push('ruta'); } });
  ctx.L = { polyline: () => ({}), featureGroup: () => ({ addTo() { return { getBounds() { return {}; } }; } }), divIcon: o => o, marker: nal, Marker: function() {} };
  ctx.bcMap = { eachLayer() {}, removeLayer() {}, invalidateSize() {}, fitBounds() { vyer.push('hela'); }, setView(p, z) { vyer.push(z); } };
  ctx.bcShowMapRoute(55.6, 13, 59.3, 18, [[13, 55.6], [18, 59.3]], '<img src=x onerror=alert(1)>', 'Stockholm');
  assert.ok(rutor[0].includes('&lt;img') && !rutor[0].includes('<img'));
  ctx.els['bc-map'] = { getBoundingClientRect: () => ({ top: 0, bottom: 100 }) };
  ctx.innerHeight = 800;
  ctx.bcRenderChargeStops(STOPS_DATA);
  assert.match(ctx.els['bc-chargeStops'].innerHTML, /1 laddstopp längs rutten[^]*data-stopp="0"/);
  ctx.bcVisaStopp(0);
  assert.deepEqual(vyer, ['hela', 13, 'ruta']);
  assert.equal(ctx.bcKartaEgen, true);                     // kartan hoppar inte tillbaka av sig själv
});

test('chattens uträkning visas som kort med besparingen först, och bilnamn skyddas', async () => {
  const ctx = kamiqResa(false);
  Object.assign(ctx.els['bc-brand'], { value: 'Skoda' }); ctx.els['bc-model'].value = 'Kamiq 1.0 TSI 110 hk DSG';
  ctx.els['bc-cons'].value = '0.69'; ctx.els['bc-price'].value = '15.00';
  ctx.bcArMil = 500;                                       // ingen resa: literpriset räknas på året
  const svar = await ctx.bcChattSvar('tänk om bensinen kostar 30 kr');
  const text = normSp(svar.kort.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' '));
  assert.match(text, /^ ?500 mil per år, bensin för 30,00 kr litern Du sparar med MG5 EV Long Range 5 950 kr om året/);
  assert.match(text, /500 mil × 0,69 l\/10km = 345,0 liter.*345,0 × 30,00 kr\/l 10 350 kr/);
  assert.match(text, /I dag kostar bensinen 15,00 kr\. Skoda Kamiq.* blir då 5 175 kr dyrare om året/);
  const bil = namn => ({ bil: { namn, bransle: 'petrol', cons: 1 }, rader: [{ hur: '', kr: 10, cost: 100 }] });
  assert.ok(!ctx.bcChattKort('', 10, false, [bil('<img src=x>'), bil('B')]).includes('<img'));
});

// ── Appen på telefonen ───────────────────────────────────────────

test('bcInstallerad: sant från hemskärmen på Android och iPhone, annars falskt', () => {
  const ctx = createEnv();
  assert.equal(ctx.bcInstallerad(), false);                // webbläsare utan matchMedia
  ctx.window.matchMedia = q => ({ matches: q === '(display-mode: standalone)' });
  assert.equal(ctx.bcInstallerad(), true);
  ctx.window.matchMedia = () => ({ matches: false });
  assert.equal(ctx.bcInstallerad(), false);
  ctx.navigator.standalone = true;                         // iPhone
  assert.equal(ctx.bcInstallerad(), true);
});

test('bcAppLage gömmer sidan runt kalkylatorn i appen men rör inget i webbläsaren', () => {
  const el = (klass, id) => {
    const s = new Set(klass ? klass.split(' ') : []);
    return { tagName: 'DIV', id: id || '', children: [], parentElement: null, classList: { add: c => s.add(c), contains: c => s.has(c) },
      getAttribute: () => [...s].join(' ') };
  };
  const bygg = () => {
    const d = { sajt: el('wp-site-blocks'), huvud: el('header'), main: el('main'), salj: el('salj'), wrap: el('bc-wrap'), egen: el('', 'bc-hjalp') };
    const lagg = (f, ...b) => b.forEach(x => { f.children.push(x); x.parentElement = f; });
    lagg(el(''), d.sajt); lagg(d.sajt, d.huvud, d.main); lagg(d.main, d.salj, d.wrap, d.egen);
    return d;
  };
  const kor = app => {
    const ctx = createEnv(), d = bygg();
    ctx.document.documentElement = el('');
    ctx.document.head.appendChild = x => x;
    ctx.document.querySelector = q => (q === '.bc-wrap' ? d.wrap : null);
    ctx.navigator.standalone = app;
    ctx.bcAppLage();
    return Object.keys(d).filter(k => d[k].classList.contains('bc-app-dold'));
  };
  assert.deepEqual(kor(true), ['huvud', 'salj']);          // kalkylatorns egna delar blir kvar
  assert.deepEqual(kor(false), []);
});
