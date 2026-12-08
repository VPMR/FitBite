/*
 * Online food databases for the FitBite meal logger (used only when the FitBite server is running).
 *
 * - USDA FoodData Central: public domain (CC0). Cite "U.S. Department of Agriculture, Agricultural
 *   Research Service. FoodData Central". Uses USDA_API_KEY from .env, or the shared DEMO_KEY
 *   (about 30 searches an hour). A free key from https://fdc.nal.usda.gov/api-key-signup gives 1000 an hour.
 * - Open Food Facts: packaged foods and barcodes, Open Database License (ODbL), data by its contributors.
 *   Limits: 10 searches and 15 barcode reads a minute, so results are cached and searches are spaced out.
 *
 * Every result is normalised to { source, id, name, brand, per100: {kcal, protein, carbs, fat, fibre}, serving }.
 */
const USDA_URL = 'https://api.nal.usda.gov/fdc/v1/foods/search';
const OFF_BASE = process.env.OFF_BASE || 'https://world.openfoodfacts.org';
const USDA_BASE_OVERRIDE = process.env.USDA_URL || USDA_URL;
const UA = 'FitBite/2.4 (personal fitness app)';
const TIMEOUT = 12000;
const CACHE_MS = 6 * 60 * 60 * 1000;
const cache = new Map();

export const ATTRIBUTION = {
  usda: 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central (public domain).',
  off: 'Open Food Facts contributors, openfoodfacts.org (Open Database License).'
};

export class SourceError extends Error {
  constructor(message, status = 502) { super(message); this.status = status; }
}

function cached(key) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  return null;
}
function remember(key, value) {
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(key, { at: Date.now(), value });
  return value;
}

async function getJson(url, headers = {}) {
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(TIMEOUT) });
  } catch (err) {
    throw new SourceError(err.name === 'TimeoutError' ? 'The food database took too long to answer.' : 'Could not reach the food database. Check the internet connection.');
  }
  if (res.status === 429) throw new SourceError('The food database limit is used up for now. Try again later.', 429);
  if (res.status === 403 || res.status === 401) throw new SourceError('The food database refused the request (check USDA_API_KEY).', 502);
  if (res.status === 404) return null;
  if (!res.ok) throw new SourceError(`The food database is not available right now (${res.status}).`);
  try { return await res.json(); } catch { throw new SourceError('The food database sent an unreadable answer.'); }
}

const r1 = (n) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : null);
const clean = (s) => String(s || '').replace(/,(?=\S)/g, ', ').replace(/\s+/g, ' ').trim();
function titleCase(s) {
  s = clean(s);
  return s === s.toUpperCase() ? s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : s;
}

// ---------- USDA FoodData Central ----------
const USDA_N = { kcal: ['208', 1008], kj: ['268', 1062], protein: ['203', 1003], carbs: ['205', 1005], fat: ['204', 1004], fibre: ['291', 1079] };
function usdaNutrient(list, which) {
  const [num, id] = USDA_N[which];
  const n = (list || []).find((x) => String(x.nutrientNumber) === num || x.nutrientId === id);
  return n && Number.isFinite(Number(n.value)) ? Number(n.value) : null;
}
function usdaFood(f) {
  const n = f.foodNutrients;
  let kcal = usdaNutrient(n, 'kcal');
  if (kcal == null) { const kj = usdaNutrient(n, 'kj'); if (kj != null) kcal = kj / 4.184; }
  if (kcal == null) return null;
  // Branded foods report per 100 g too; servingSize tells the label portion.
  const serving = f.servingSize && /^(g|grm|ml|mlt)$/i.test(f.servingSizeUnit || '')
    ? { grams: r1(Number(f.servingSize)), label: clean(f.householdServingFullText) || `${r1(Number(f.servingSize))} g` } : null;
  return {
    source: 'usda', id: String(f.fdcId), name: titleCase(f.description), brand: clean(f.brandOwner || f.brandName) || null,
    kind: f.dataType || null,
    per100: { kcal: Math.round(kcal), protein: r1(usdaNutrient(n, 'protein')), carbs: r1(usdaNutrient(n, 'carbs')), fat: r1(usdaNutrient(n, 'fat')), fibre: r1(usdaNutrient(n, 'fibre')) },
    serving
  };
}
export async function searchUsda(q, limit = 12) {
  const key = 'usda:' + q.toLowerCase();
  const hit = cached(key);
  if (hit) return hit;
  const url = new URL(USDA_BASE_OVERRIDE);
  url.searchParams.set('api_key', process.env.USDA_API_KEY || 'DEMO_KEY');
  url.searchParams.set('query', q);
  url.searchParams.set('dataType', 'Foundation,SR Legacy,Survey (FNDDS)');
  url.searchParams.set('pageSize', String(limit));
  const data = await getJson(url.toString());
  const foods = ((data && data.foods) || []).map(usdaFood).filter(Boolean);
  return remember(key, foods);
}

// ---------- Open Food Facts ----------
const OFF_FIELDS = 'code,product_name,product_name_en,brands,nutriments,serving_size,serving_quantity,quantity';
function offFood(p) {
  if (!p) return null;
  const n = p.nutriments || {};
  const num = (k) => (n[k] == null || n[k] === '' ? null : Number(n[k]));
  let kcal = num('energy-kcal_100g');
  if (kcal == null && num('energy-kj_100g') != null) kcal = num('energy-kj_100g') / 4.184;
  if (kcal == null && num('energy_100g') != null) kcal = num('energy_100g') / 4.184; // energy_100g is in kJ
  const name = clean(p.product_name_en || p.product_name);
  if (kcal == null || !name) return null;
  const sq = Number(p.serving_quantity);
  return {
    source: 'off', id: String(p.code || ''), name, brand: clean(String(p.brands || '').split(',')[0]) || null,
    kind: clean(p.quantity) || null,
    per100: { kcal: Math.round(kcal), protein: r1(num('proteins_100g')), carbs: r1(num('carbohydrates_100g')), fat: r1(num('fat_100g')), fibre: r1(num('fiber_100g')) },
    serving: Number.isFinite(sq) && sq > 0 ? { grams: r1(sq), label: clean(p.serving_size) || `${r1(sq)} g` } : null
  };
}
// Open Food Facts asks for at most 10 searches a minute, so searches from this server are spaced out.
let offQueue = Promise.resolve();
let lastOffSearch = 0;
function offTurn() {
  const turn = offQueue.then(async () => {
    const wait = lastOffSearch + 6500 - Date.now();
    if (wait > 0) {
      if (wait > 15000) throw new SourceError('Too many packaged-food searches. Try again in a minute.', 429);
      await new Promise((r) => setTimeout(r, wait));
    }
    lastOffSearch = Date.now();
  });
  offQueue = turn.catch(() => {});
  return turn;
}
export async function searchOff(q, limit = 12) {
  const key = 'off:' + q.toLowerCase();
  const hit = cached(key);
  if (hit) return hit;
  await offTurn();
  // Full-text search is only on the older search endpoint; India products are listed first.
  const url = new URL(OFF_BASE + '/cgi/search.pl');
  url.searchParams.set('search_terms', q);
  url.searchParams.set('search_simple', '1');
  url.searchParams.set('action', 'process');
  url.searchParams.set('json', '1');
  url.searchParams.set('page_size', String(limit * 2));
  url.searchParams.set('fields', OFF_FIELDS);
  url.searchParams.set('sort_by', 'unique_scans_n');
  const data = await getJson(url.toString());
  const foods = ((data && data.products) || []).map(offFood).filter(Boolean).slice(0, limit);
  return remember(key, foods);
}
export async function barcodeOff(code) {
  if (!/^\d{6,14}$/.test(code)) throw new SourceError('A barcode has 8 to 14 digits.', 400);
  const key = 'bc:' + code;
  const hit = cached(key);
  if (hit !== null) return hit;
  const data = await getJson(`${OFF_BASE}/api/v2/product/${code}.json?fields=${OFF_FIELDS}`);
  const food = data && data.status !== 0 ? offFood(data.product) : null;
  return remember(key, food);
}

/** Routes: GET /api/foods/search?q=...&source=usda|off and GET /api/foods/barcode/<digits>. */
export async function handleFoods(req, send, res) {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/foods/search') {
      const q = clean(url.searchParams.get('q')).slice(0, 80);
      const source = url.searchParams.get('source') || 'usda';
      if (q.length < 2) return send(res, 400, { error: 'Type at least 2 letters.' });
      if (source !== 'usda' && source !== 'off') return send(res, 400, { error: 'Unknown source.' });
      const foods = source === 'usda' ? await searchUsda(q) : await searchOff(q);
      return send(res, 200, { source, foods, attribution: ATTRIBUTION[source] });
    }
    const m = url.pathname.match(/^\/api\/foods\/barcode\/(\w+)$/);
    if (m) {
      const food = await barcodeOff(m[1]);
      if (!food) return send(res, 404, { error: 'This barcode is not in Open Food Facts yet, or it has no calories listed.' });
      return send(res, 200, { source: 'off', food, attribution: ATTRIBUTION.off });
    }
    return send(res, 404, { error: 'Not found' });
  } catch (err) {
    if (!(err instanceof SourceError)) console.log('Food database error:', err);
    return send(res, err.status || 502, { error: err instanceof SourceError ? err.message : 'The food database is not available right now.' });
  }
}

export function sourcesStatus() {
  return { usda: process.env.USDA_API_KEY ? 'own key' : 'DEMO_KEY (shared, about 30 searches an hour)', off: 'on' };
}
