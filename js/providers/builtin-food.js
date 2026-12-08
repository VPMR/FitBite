/*
 * Built-in provider, part 2 of 3: food calorie estimator and meal logger (estimateFood, parseMeal,
 * photoMeal, mealFeedback). Uses the food list in food-data.js. Loads after builtin.js.
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  const BI = FB._builtin;
  // ---------- Food calorie estimator ----------
  const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, half: 0.5, quarter: 0.25, couple: 2, few: 3, some: 1 };
  const UNITS = {
    g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g', kg: 'kg', ml: 'ml', l: 'l', litre: 'l', litres: 'l', liter: 'l', liters: 'l', oz: 'oz',
    cup: 'cup', cups: 'cup', glass: 'glass', glasses: 'glass', mug: 'cup', mugs: 'cup', bowl: 'bowl', bowls: 'bowl', plate: 'plate', plates: 'plate',
    bottle: 'bottle', bottles: 'bottle', can: 'can', cans: 'can', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
    slice: 'piece', slices: 'piece', piece: 'piece', pieces: 'piece', pc: 'piece', pcs: 'piece', serving: 'piece', servings: 'piece', scoop: 'piece', scoops: 'piece', handful: 'piece', handfuls: 'piece'
  };
  // Approximate grams/ml for household measures when the food's own unit differs.
  const MEASURE_G = { cup: 240, glass: 250, bowl: 300, plate: 350, bottle: 500, can: 355, tbsp: 15, tsp: 5 };
  const WEIGHT_G = { g: 1, kg: 1000, ml: 1, l: 1000, oz: 28.35 };
  const FILLER = /^(?:(?:i|i've|ive|just|have|had|ate|eaten|eat|eating|drank|drink|drinking|log|add|for|my|the|of|about|around|some|also|then)\s+)+/;
  const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'];

  const FOOD_INDEX = (FB.FOODS || []).flatMap((food) => food.names.map((alias) => ({
    alias, food, re: new RegExp('(^|\\s)' + alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(e?s)?(?=\\s|$)')
  }))).sort((a, b) => b.alias.length - a.alias.length);
  const JOINED = FOOD_INDEX.filter((x) => / (with|and) /.test(x.alias)).map((x) => x.alias);

  function findFood(text) {
    for (const entry of FOOD_INDEX) if (entry.re.test(text)) return entry.food;
    return null;
  }

  function parseQty(word) {
    if (!word) return null;
    if (/^\d+\/\d+$/.test(word)) { const [a, b] = word.split('/').map(Number); return b ? a / b : null; }
    if (/^\d+(\.\d+)?$/.test(word)) return Number(word);
    return NUM_WORDS[word] != null ? NUM_WORDS[word] : null;
  }

  function estimatePart(raw) {
    let t = raw.replace(FILLER, '').trim();
    if (!t) return null;
    // "200g", "1.5l" -> "200 g", "1.5 l"
    t = t.replace(/(\d)(g|gm|gms|kg|ml|l|oz)\b/g, '$1 $2');
    const words = t.split(' ');
    let qty = null, unit = null, i = 0;
    const q = parseQty(words[i]);
    if (q != null) { qty = q; i++; if (words[i] === 'a' || words[i] === 'an') i++; }
    if (UNITS[words[i]]) { unit = UNITS[words[i]]; i++; }
    if (words[i] === 'of') i++;
    const rest = words.slice(i).join(' ');
    const food = findFood(rest) || findFood(t);
    if (!food) return { text: raw.trim(), name: rest || t, kcal: null, matched: false };
    qty = qty == null ? 1 : qty;
    let kcal, grams;
    if (unit && WEIGHT_G[unit]) {
      grams = qty * WEIGHT_G[unit];
      kcal = (grams / food.grams) * food.kcal;
    } else if (unit && MEASURE_G[unit] && !food.unit.includes(unit)) {
      grams = qty * MEASURE_G[unit];
      kcal = (grams / food.grams) * food.kcal;
    } else {
      grams = qty * food.grams;
      kcal = qty * food.kcal;
    }
    const clean = t.replace(/^(?:a|an)\s+/, '');
    const label = clean.charAt(0).toUpperCase() + clean.slice(1);
    const item = { text: raw.trim(), name: label, food: food.names[0], kcal: Math.round(kcal / 5) * 5, matched: true };
    // Portion details, used by the meal logger to let people change the amount.
    item.qty = qty;
    item.foodText = rest || t;
    item.grams = Math.round(grams);
    item.portionUnit = unit && (WEIGHT_G[unit] || (MEASURE_G[unit] && !food.unit.includes(unit))) ? unit : food.unit;
    if (food.drink) { item.drink = food.drink; item.ml = Math.round(grams); }
    if (food.protein != null) {
      const ratio = food.kcal > 0 ? kcal / food.kcal : 0;
      const r1 = (n) => Math.round(n * ratio * 10) / 10;
      item.protein = r1(food.protein); item.carbs = r1(food.carbs); item.fat = r1(food.fat);
    }
    return item;
  }

  // Like normalise(), but keeps decimals, fractions and list separators.
  function normaliseFood(text) {
    return String(text || '').toLowerCase().replace(/\.(?!\d)/g, ' ').replace(/[^a-z0-9&'.\/,;+ ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function estimateFood({ text }) {
    let t = normaliseFood(text);
    let meal = null;
    MEALS.forEach((m) => { if (new RegExp('\\b' + m + '\\b').test(t)) meal = m; });
    t = t.replace(/\b(?:for|at|with|during|as)?\s*(?:my\s+)?(?:breakfast|lunch|dinner|snack)\b/g, ' ').replace(/\s+/g, ' ');
    JOINED.forEach((a) => { t = t.split(a).join(a.replace(/ /g, '_')); });
    const parts = t.split(/\s*(?:,|;|\+|&|\band\b|\bwith\b|\bplus\b|\bthen\b)\s*/).map((p) => p.replace(/_/g, ' ').trim()).filter(Boolean);
    const items = parts.map(estimatePart).filter(Boolean);
    const known = items.filter((x) => x.matched);
    const unknown = items.filter((x) => !x.matched).map((x) => x.name);
    const totalKcal = known.reduce((sum, x) => sum + x.kcal, 0);
    const macro = (k) => Math.round(known.reduce((sum, x) => sum + (x[k] || 0), 0) * 10) / 10;
    return {
      items,
      totalKcal,
      totalProtein: macro('protein'),
      totalCarbs: macro('carbs'),
      totalFat: macro('fat'),
      meal: meal ? meal[0].toUpperCase() + meal.slice(1) : null,
      unknown,
      confidence: !known.length ? 'none' : unknown.length ? 'low' : 'high',
      note: unknown.length ? 'I could not estimate: ' + unknown.join(', ') + '. Enter those calories yourself.' : ''
    };
  }

  // ---------- Meal logger: portions, macros and meal feedback ----------
  const MEAL_NAMES = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
  const MEAL_SPLIT = { Breakfast: 0.25, Lunch: 0.35, Snack: 0.1, Dinner: 0.3 };
  const FOOD_BY_NAME = new Map((FB.FOODS || []).map((f) => [f.names[0], f]));

  /** Household units that make sense for a food, each with grams (or ml) per unit. */
  function unitOptions(food, chosen, gramsPerChosen) {
    const list = [];
    const add = (unit, grams) => { if (grams > 0 && !list.some((u) => u.unit === unit)) list.push({ unit, grams: Math.round(grams * 10) / 10 }); };
    if (chosen) add(chosen, gramsPerChosen);
    if (food) {
      add(food.unit, food.grams);
      if (food.drink || /glass|bottle|can/.test(food.unit)) { add('glass', 250); add('cup', 200); add('ml', 1); }
      else if (/bowl|cup|plate|serving/.test(food.unit)) { add('katori', 150); add('bowl', 250); add('tbsp', 15); add('g', 1); }
      else add('g', 1);
    }
    return list;
  }

  function parseMeal({ text, meal }) {
    const est = estimateFood({ text });
    const items = est.items.map((x) => {
      if (!x.matched) return { name: x.name.charAt(0).toUpperCase() + x.name.slice(1), qty: 1, unit: 'serving', units: [{ unit: 'serving', grams: 100 }], gramsPerUnit: 100, kcal: null, matched: false };
      const food = FOOD_BY_NAME.get(x.food);
      const qty = x.qty || 1;
      const gpu = x.grams && qty ? x.grams / qty : (food ? food.grams : 100);
      const k = x.kcal;
      const protein = x.protein != null ? x.protein : (k * 0.2) / 4;
      const carbs = x.carbs != null ? x.carbs : (k * 0.5) / 4;
      const fat = x.fat != null ? x.fat : (k * 0.3) / 9;
      const r1 = (n) => Math.round(n * 10) / 10;
      return {
        // Keep the user's own words ("kovakkai poriyal") rather than the list's general name ("poriyal").
        name: (function () { const n = x.foodText && x.foodText.length <= 40 ? x.foodText : food ? food.names[0] : x.name; return n.charAt(0).toUpperCase() + n.slice(1); })(),
        qty, unit: x.portionUnit, units: unitOptions(food, x.portionUnit, gpu), gramsPerUnit: r1(gpu),
        kcal: k, protein: r1(protein), carbs: r1(carbs), fat: r1(fat), fibre: r1(carbs * 0.08),
        matched: true, estimatedMacros: x.protein == null
      };
    });
    const m = est.meal || (MEAL_NAMES.includes(meal) ? meal : null);
    return {
      items,
      meal: m,
      feedback: null,
      note: est.unknown.length ? 'Not recognised: ' + est.unknown.join(', ') + '. Type the calories for those yourself.' : ''
    };
  }

  function photoMeal() {
    return {
      items: [],
      meal: null,
      feedback: null,
      unsupported: true,
      note: 'Reading photos needs FitBite AI. Start FitBite with Start-FitBite.bat (or the server) and try again, or describe the meal in words.'
    };
  }

  /** Rule-based meal rating: compares the meal with its share of the day's budget. */
  function mealFeedback({ meal, totals, budgetKcal }) {
    const t = totals || {};
    const kcal = Number(t.kcal) || 0;
    if (!kcal) return { rating: 'none', message: '' };
    const share = budgetKcal ? budgetKcal * (MEAL_SPLIT[meal] || 0.25) : null;
    const pPct = (t.protein * 4) / kcal;
    const fPct = (t.fat * 9) / kcal;
    const fibrePer1000 = (t.fibre / kcal) * 1000;
    const notes = [];
    let score = 0;
    if (share && kcal > share * 1.3) { score -= 2; notes.push('About ' + Math.round(kcal - share) + ' kcal over this meal\'s share, so keep the next meal light.'); }
    else if (share && kcal < share * 0.5 && meal !== 'Snack') notes.push('On the light side. Add something filling if you are still hungry.');
    if (pPct < 0.12) { score -= 1; notes.push('Low on protein. Dal, curd, paneer, eggs, sprouts or chicken would balance it.'); }
    else if (pPct >= 0.2) { score += 1; notes.push('Good protein.'); }
    if (fPct > 0.4) { score -= 1; notes.push('Quite high in fat, often from oil, ghee or frying.'); }
    if (fibrePer1000 < 8 && meal !== 'Snack') { score -= 1; notes.push('Add a vegetable, salad or fruit for fibre.'); }
    else if (fibrePer1000 >= 14) { score += 1; notes.push('Nice fibre.'); }
    const rating = score >= 1 ? 'great' : score === 0 ? 'good' : score === -1 ? 'okay' : 'heavy';
    return { rating, message: notes.slice(0, 2).join(' ') || 'Balanced and within its share of your budget.' };
  }

  Object.assign(BI, { normaliseFood, estimateFood });
  Object.assign(BI.handlers, { estimateFood, parseMeal, photoMeal, mealFeedback });
})();
