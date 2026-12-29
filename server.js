/* Bilresa — (c) 2026 Robert Andersson Kopler. Alla rattigheter forbehallna. */
const express = require('express');
const EXPRESS_VERSION = require('express/package.json').version;

const app  = express();
const PORT = process.env.PORT || 3000;

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  next();
});

// ── Kalkylatorns frontend ──────────────────────────────────────────
// Serveras INTE härifrån längre. Den här tjänsten ligger på Renders gratisnivå
// och somnar efter ~15 min; mätt 2026-08-20 tog uppvakningen 13,3 s mot 0,09 s
// varm. Eftersom WordPress-sidan hämtade sin KOD härifrån blockerades hela
// gränssnittet av kallstarten — inte bara priserna — och användaren fick
// gateway timeout. CarAdvice ligger på betald plan och somnar aldrig.
//
// Redirecten finns kvar för länkar och cachade sidor som pekar hit. Den hjälper
// dock inte mot kallstarten: ska svaret vara snabbt måste anroparen peka direkt
// på CarAdvice, vilket WordPress-sidan gör sedan 2026-08-20.
const KALKYLATOR_URL = 'https://caradvice.onrender.com/bensinkostnad.js';
app.get('/bensinkostnad.js', (_, res) => res.redirect(301, KALKYLATOR_URL));

// Cache 12 timmar – GlobalPetrolPrices uppdaterar varje måndag
let cache   = null;
let cacheTs = 0;
let forsokTs = 0;   // senaste misslyckade hämtningen
const FORSOK_IGEN = 5 * 60 * 1000;
const CACHE_TTL = 12 * 60 * 60 * 1000;
// Utan besökare på kalkylatorn förnyas cachen aldrig, så efter 12 h visar
// /health "cold" och UptimeRobots nyckelordsövervakning larmar i onödan.
// 4 h ger tre hämtningsförsök per TTL-fönster — "cold" betyder därmed att
// skrapningen faktiskt är trasig, inte att sidan saknat trafik.
const REWARM_INTERVAL = 4 * 60 * 60 * 1000;

// Ungefärliga reservpriser, uppdateras manuellt. Circle K:s listpris 2026-11-20.
const FALLBACK = { bensin95: 15.39, diesel: 20.74, _source: 'fallback' };

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept-Language': 'sv-SE,sv;q=0.9,en;q=0.8'
};

async function fetchPrice(url) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const html = await res.text();
  // Dagspriset står som "SEK 16.39 per liter or USD 1.69 per liter" i brödtexten.
  // Första "SEK X.XX" på sidan är tioårsGENOMSNITTET (i meta-taggarna) — får inte användas.
  const m = html.match(/SEK\s+(\d+\.\d+)\s+per liter or USD/i);
  if (m) return { value: parseFloat(m[1]), daily: true };
  // Reserv om sidlayouten ändras: första SEK-priset (snittet) är bättre än inget,
  // men flaggas i _source så att en layoutändring inte passerar obemärkt
  const avg = html.match(/SEK\s+(\d+\.\d+)/);
  if (!avg) throw new Error('Hittade inget SEK-pris på sidan');
  return { value: parseFloat(avg[1]), daily: false };
}

async function fetchPrices() {
  const [bensin95, diesel] = await Promise.all([
    fetchPrice('https://www.globalpetrolprices.com/Sweden/gasoline_prices/'),
    fetchPrice('https://www.globalpetrolprices.com/Sweden/diesel_prices/')
  ]);
  const allDaily = bensin95.daily && diesel.daily;
  if (!allDaily) console.warn('OBS: dagsprisraden hittades inte — tioårssnittet används. Kolla sidlayouten!');
  return {
    bensin95: bensin95.value,
    diesel: diesel.value,
    updated: new Date().toISOString().split('T')[0],
    _source: allDaily ? 'globalpetrolprices' : 'globalpetrolprices-average'
  };
}

app.get('/api/fuel-price', async (req, res) => {
  if (cache && Date.now() - cacheTs < CACHE_TTL) {
    return res.json(cache);
  }
  // Källan svarade nyss inte: visa det gamla priset direkt i stället för att vänta på ett nytt fel
  if (cache && Date.now() - forsokTs < FORSOK_IGEN) return res.json(cache);
  try {
    const data = await fetchPrices();
    cache   = data;
    cacheTs = Date.now();
    console.log('Priser hämtade:', data);
    res.json(data);
  } catch (err) {
    forsokTs = Date.now();
    console.warn(`Fetch misslyckades, använder ${cache ? 'priset från ' + cache.updated : 'fallback'}:`, err.message);
    // Det senast hämtade priset är alltid nyare än de fasta reservpriserna
    res.json(cache || FALLBACK);
  }
});

// ── Elpris: spotpris per elområde från elprisetjustnu.se ──────────
// Timpriser — cachas per zon och timme. Datumet i URL:en måste vara
// svensk lokaltid (servern kör UTC; kring midnatt skiljer sig dygnen åt).
const EL_ZONES = ['SE1', 'SE2', 'SE3', 'SE4'];
const EL_FALLBACK_SPOT = 0.80; // SEK/kWh exkl moms, ungefärligt
let elCache = {};

function elPriceUrl(zone, now) {
  const [y, m, d] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Stockholm' })
    .format(now).split('-');
  return `https://www.elprisetjustnu.se/api/v1/prices/${y}/${m}-${d}_${zone}.json`;
}

async function fetchDayHours(zone, date) {
  const res = await fetch(elPriceUrl(zone, date), { headers: HEADERS, signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchSpotPrice(zone, now = new Date()) {
  const hours = await fetchDayHours(zone, now);
  const t = now.getTime();
  const cur = hours.find(h =>
    new Date(h.time_start).getTime() <= t && t < new Date(h.time_end).getTime());
  if (!cur) throw new Error('Ingen prisrad för aktuell timme');

  // Billigaste kommande timmen — morgondagens fil publiceras ~13:00,
  // saknas den räcker dagens återstående timmar
  let all = hours;
  try {
    all = hours.concat(await fetchDayHours(zone, new Date(t + 24 * 3_600_000)));
  } catch (e) {}
  let cheapest = null;
  for (const h of all) {
    if (new Date(h.time_start).getTime() <= t) continue;
    if (!cheapest || h.SEK_per_kWh < cheapest.SEK_per_kWh) cheapest = h;
  }

  const out = { zone, spot: cur.SEK_per_kWh, updated: cur.time_start, _source: 'elprisetjustnu' };
  if (cheapest) out.cheapest = { start: cheapest.time_start, spot: cheapest.SEK_per_kWh };
  return out;
}

/**
 * Alla fyra elområden i ETT anrop.
 *
 * Finns för att jämföra zoner mot varandra (Elbilsladdnings faktakarusell visar spridningen
 * norr–söder). Fyra separata anrop från en webbläsare till en tjänst som somnar hade betytt
 * fyra kallstarter; här delar de på uppvakningen och på timcachen.
 *
 * Zoner som INTE gick att hämta utelämnas — de får aldrig fyllas med schablonen 0,80, för då
 * blir en spridning mellan två gissningar presenterad som en mätning. Går färre än två zoner
 * att hämta svarar vi 503 så anroparen kan tiga i stället för att visa en halv sanning.
 */
async function allaZoner() {
  const svar = await Promise.allSettled(EL_ZONES.map(z => hamtaZonMedCache(z)));
  return svar
    .filter(r => r.status === 'fulfilled' && r.value && r.value._source === 'elprisetjustnu')
    .map(r => ({ zone: r.value.zone, spot: r.value.spot, updated: r.value.updated }));
}

/** Delad av bägge vägarna så timcachen gäller lika för en zon som för alla fyra. */
async function hamtaZonMedCache(zone) {
  const hourKey = new Date().toISOString().slice(0, 13);
  const hit = elCache[zone];
  if (hit && hit.hourKey === hourKey) return hit.data;
  const data = await fetchSpotPrice(zone);
  elCache[zone] = { hourKey, data };
  return data;
}

/**
 * Snittet för ett elområde de senaste 12 månaderna, och för vinterhalvåret (oktober till mars) och
 * sommarhalvåret var för sig: priset just nu säger lite om resten av året. Var femte dag hämtas (73 dagar, alla veckodagar
 * kommer med lika ofta). Uppmätt 2026-12-22 för SE3: 0,96 och 0,93 kr med två olika startdagar.
 * Går färre än 60 dagar att hämta kastas ett fel, för då kan en hel årstid saknas.
 */
const SNITT_STEG = 5, SNITT_MINST = 60, SNITT_TTL = 24 * 3_600_000;
let elSnittCache = {};

async function fetchArssnitt(zone, now = new Date()) {
  const dagar = [];
  for (let i = 1; i <= 365; i += SNITT_STEG) dagar.push(new Date(now.getTime() - i * 24 * 3_600_000));
  const snitt = [], vinter = [], sommar = [];
  const medel = (a) => Math.round(a.reduce((x, y) => x + y, 0) / a.length * 10_000) / 10_000;
  const hamta = async () => {
    while (dagar.length) {
      try {
        const dag = dagar.shift(), manad = dag.getMonth();   // 0 = januari
        const rader = (await fetchDayHours(zone, dag)).filter(r => Number.isFinite(r.SEK_per_kWh));
        if (!rader.length) continue;
        const pris = rader.reduce((s, r) => s + r.SEK_per_kWh, 0) / rader.length;
        snitt.push(pris);
        (manad >= 3 && manad <= 8 ? sommar : vinter).push(pris);
      } catch (e) {}
    }
  };
  await Promise.all([hamta(), hamta(), hamta(), hamta()]);
  if (snitt.length < SNITT_MINST || !vinter.length || !sommar.length) throw new Error(`Bara ${snitt.length} dagar kunde hämtas`);
  return { zone, snitt: medel(snitt), vinter: medel(vinter), sommar: medel(sommar),
    dagar: snitt.length, manader: 12, _source: 'elprisetjustnu' };
}

/** Pågående hämtning delas, så att flera besökare samtidigt inte ger flera omgångar mot källan. */
function hamtaArssnittMedCache(zone) {
  const hit = elSnittCache[zone];
  if (hit && Date.now() - hit.ts < SNITT_TTL) return hit.lofte;
  const lofte = fetchArssnitt(zone);
  elSnittCache[zone] = { ts: Date.now(), lofte };
  lofte.catch(() => { if (elSnittCache[zone] && elSnittCache[zone].lofte === lofte) delete elSnittCache[zone]; });
  return lofte;
}

app.get('/api/electricity-price/snitt', async (req, res) => {
  const zone = String(req.query.zone || 'SE3').toUpperCase();
  if (!EL_ZONES.includes(zone)) {
    return res.status(400).json({ error: 'Ogiltig zon — använd SE1, SE2, SE3 eller SE4' });
  }
  try {
    res.json(await hamtaArssnittMedCache(zone));
  } catch (err) {
    console.warn('Årssnittet för elpriset kunde inte hämtas:', err.message);
    res.status(503).json({ error: 'Årssnittet går inte att räkna ut just nu' });
  }
});

app.get('/api/electricity-price', async (req, res) => {
  const zone = String(req.query.zone || 'SE3').toUpperCase();
  if (zone === 'ALLA') {
    const zoner = await allaZoner();
    if (zoner.length < 2) {
      return res.status(503).json({ error: 'Färre än två elområden kunde hämtas' });
    }
    return res.json({ zones: zoner, _source: 'elprisetjustnu' });
  }
  if (!EL_ZONES.includes(zone)) {
    return res.status(400).json({ error: 'Ogiltig zon — använd SE1, SE2, SE3 eller SE4' });
  }
  try {
    res.json(await hamtaZonMedCache(zone));
  } catch (err) {
    console.warn('Elprishämtning misslyckades, använder fallback:', err.message);
    res.json({ zone, spot: EL_FALLBACK_SPOT, _source: 'fallback' });
  }
});

// priceCache: 'warm'/'cold' — UptimeRobot-nyckelordsövervakning kan larma
// om skrapningen slutat fungera, inte bara om servern är nere.
// node/express läses ur den körande processen — splashen visar dem, så en
// uppgradering syns där utan att någon rör texten.
app.get('/health', (_, res) => res.json({
  status: 'OK',
  priceCache: cache && Date.now() - cacheTs < CACHE_TTL ? 'warm' : 'cold',
  node: process.versions.node,
  express: EXPRESS_VERSION,
  // Render sätter den i varje deploy; splash-vakten jämför med grenens topp. Lokalt saknas den.
  deployCommit: process.env.RENDER_GIT_COMMIT ? process.env.RENDER_GIT_COMMIT.slice(0, 7) : undefined
}));

function resetCache() {
  cache   = null;
  cacheTs = 0;
  forsokTs = 0;
  elCache = {};
  elSnittCache = {};
}

// Förvärm cachen vid start så första anropet efter en deploy/omstart
// inte behöver vänta på skrapningen
async function warmUpCache() {
  try {
    cache   = await fetchPrices();
    cacheTs = Date.now();
    console.log('Priscache förvärmd:', cache);
  } catch (err) {
    console.warn('Förvärmning misslyckades, hämtas vid första anropet:', err.message);
  }
}

if (require.main === module) {
  app.listen(PORT, () => console.log(`Bilresa server körs på port ${PORT}`));
  warmUpCache();
  setInterval(warmUpCache, REWARM_INTERVAL);
}

module.exports = { app, fetchPrice, fetchPrices, fetchSpotPrice, resetCache, warmUpCache, FALLBACK, EL_FALLBACK_SPOT, CACHE_TTL, REWARM_INTERVAL };
