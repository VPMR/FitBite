/*
 * Meal logger for the Food & BMI page.
 *
 * - A calorie budget ring with protein, carbs, fat and fibre bars.
 * - One card per meal (Breakfast, Lunch, Snacks, Dinner) with its suggested share of the budget,
 *   the foods eaten, and a short coach rating of the meal.
 * - An "Add food" sheet: describe the meal in words or snap a photo (both go through the agent
 *   skill, which uses FitBite AI (Gemini on the server) when the server is running and the built-in food list otherwise),
 *   or pick from recent foods and favourites. Every food can be adjusted by quantity and unit
 *   (piece, katori, bowl, cup, tbsp, grams) before it is added.
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const esc = FB.ui.esc;
  const fmt = FB.ui.fmt;
  const $ = (id) => document.getElementById(id);
  const r1 = (n) => Math.round(n * 10) / 10;
  const MEAL_ORDER = ['Breakfast', 'Lunch', 'Snack', 'Dinner'];
  /** Units that are often eaten in halves (half a katori of dal); counted items (roti, idli) step by one. */
  const ZERO_KCAL = /\b(water|black coffee|black tea|green tea|soda water|sparkling water|diet (coke|soda|cola))\b/i;
  const HALF_UNITS = /katori|bowl|cup|glass|tbsp|tsp|plate|serving|scoop|mug|bottle/;
  const mealLabel = (m) => (m === 'Snack' ? 'Snacks' : m);
  const RATING = { great: 'Great choice', good: 'Good', okay: 'Could be better', heavy: 'Heavy' };
  const ICON = {
    plus: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    x: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    star: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/></svg>',
    camera: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>'
  };

  let day = FB.store.dayKey();
  const today = () => FB.store.dayKey();
  // The day's budget includes walking above your usual level and logged workouts (FitBite.data.kcalTarget).
  const target = () => D.kcalTarget(day);
  const aiOn = () => FB.skill.providerName() !== 'builtin';

  // ---------- Day picker ----------
  function dayLabel(k) {
    if (k === today()) return 'Today';
    if (k === D.addDays(today(), -1)) return 'Yesterday';
    return D.keyToDate(k).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  }
  $('day-prev').addEventListener('click', () => { day = D.addDays(day, -1); render(); });
  $('day-next').addEventListener('click', () => { if (day < today()) { day = D.addDays(day, 1); render(); } });

  // ---------- Budget ring and nutrient bars ----------
  function ring(eaten, budget) {
    const frac = budget ? Math.min(1, eaten / budget) : 0;
    const over = budget && eaten > budget;
    const left = budget ? Math.round(budget - eaten) : null;
    return FB.ui.loop(budget ? frac : 0, {
      size: 160, tone: over ? 'over' : '',
      label: budget ? fmt(Math.abs(left)) + ' kcal ' + (over ? 'over budget' : 'left') : fmt(eaten) + ' kcal eaten',
      num: budget ? fmt(Math.abs(left)) : fmt(eaten),
      sub: budget ? (over ? 'kcal over' : 'kcal left') : 'kcal eaten',
    });
  }

  function renderBudget(foods) {
    const budget = target();
    const t = D.food.totals(foods);
    $('budget-ring').innerHTML = ring(t.kcal, budget);
    $('b-eaten').textContent = fmt(t.kcal);
    $('b-budget').textContent = budget ? fmt(budget) : '–';
    const tg = D.food.targets(budget);
    $('nutri').innerHTML = [['protein', 'Protein', ''], ['carbs', 'Carbs', ' blue'], ['fat', 'Fat', ' blue'], ['fibre', 'Fibre', '']].map(([k, label, cls]) => {
      const v = Math.round(t[k]);
      const goal = tg ? Math.round(tg[k]) : null;
      return '<div class="nutri-row"><div class="row" style="gap:6px"><span class="stat-label" style="margin:0">' + label + '</span><span class="spacer"></span><span class="small"><strong>' + v + '</strong>' + (goal ? ' / ' + goal : '') + ' g</span></div>' +
        '<div class="progress' + cls + (goal && v > goal * 1.15 && k !== 'protein' && k !== 'fibre' ? ' over' : '') + '"><span style="width:' + (goal ? Math.min(100, (v / goal) * 100) : 0) + '%"></span></div></div>';
    }).join('') + (budget ? '' : '<p class="small muted" style="margin:6px 0 0">Add your details under Body and weight to get a daily budget.</p>');
    $('macro-est').classList.toggle('hidden', !t.est);
  }

  // ---------- Meal cards ----------
  function portionText(f) {
    if (!f.qty || !f.unit) return '';
    const g = f.grams ? ' · ' + Math.round(f.grams) + (/ml|glass|cup|bottle|can/.test(f.unit) ? ' ml' : ' g') : '';
    return r1(f.qty) + ' ' + f.unit + (f.unit === 'g' || f.unit === 'ml' ? '' : g);
  }

  async function renderMeal(sec, meal, items) {
    const budget = target();
    const share = budget ? budget * D.MEAL_SPLIT[meal] : null;
    const t = D.food.totals(items);
    const range = share ? Math.round(share * 0.85 / 10) * 10 + ' - ' + Math.round(share * 1.15 / 10) * 10 + ' kcal suggested' : '';
    sec.innerHTML =
      '<div class="meal-head"><div><h3>' + mealLabel(meal) + '</h3><div class="small muted">' + range + '</div></div><span class="spacer"></span>' +
      '<div class="meal-kcal"><strong>' + fmt(t.kcal) + '</strong> <span class="muted small">kcal</span></div>' +
      '<button type="button" class="btn sm add-btn" aria-label="Add food to ' + mealLabel(meal) + '">' + ICON.plus + '<span>Add</span></button></div>' +
      (share && t.kcal ? '<div class="progress thin' + (t.kcal > share * 1.15 ? ' over' : '') + '"><span style="width:' + Math.min(100, (t.kcal / share) * 100) + '%"></span></div>' : '') +
      '<ul class="food-items"></ul><div class="meal-note hidden"></div>';
    sec.querySelector('.add-btn').addEventListener('click', () => openSheet(meal));
    const ul = sec.querySelector('.food-items');
    items.forEach((f) => {
      const m = D.food.macros(f);
      const li = document.createElement('li');
      const fav = D.food.isFav(f.name);
      li.innerHTML = '<button type="button" class="food-main" aria-label="Change portion of ' + esc(f.name) + '"><span class="food-name">' + esc(f.name) + '</span>' +
        '<span class="food-sub">' + esc(portionText(f)) + (portionText(f) ? ' · ' : '') + 'P ' + Math.round(m.protein) + ' · C ' + Math.round(m.carbs) + ' · F ' + Math.round(m.fat) + ' · Fib ' + Math.round(m.fibre) + ' g' + (m.est ? ' (est.)' : '') + '</span></button>' +
        '<strong class="food-kcal">' + fmt(f.kcal) + '</strong>' +
        '<button type="button" class="mini-btn fav' + (fav ? ' on' : '') + '" aria-pressed="' + fav + '" aria-label="' + (fav ? 'Remove from favourites' : 'Add to favourites') + '" title="Favourite">' + ICON.star + '</button>' +
        '<button type="button" class="mini-btn" aria-label="Remove ' + esc(f.name) + '" title="Remove">' + ICON.x + '</button>';
      const [main, favBtn, del] = li.querySelectorAll('button');
      main.addEventListener('click', () => openSheet(meal, { edit: f }));
      favBtn.addEventListener('click', () => { const on = D.food.toggleFav(f); FB.ui.toast(on ? f.name + ' added to favourites.' : 'Removed from favourites.'); render(); });
      del.addEventListener('click', () => { D.food.remove(f.id, day); FB.app.changed(); });
      ul.append(li);
    });
    if (!items.length) { ul.innerHTML = '<li class="food-empty">Nothing logged yet.</li>'; return; }

    // Coach rating: the AI's note from when the meal was logged, or the built-in rating if the meal changed since.
    const noteEl = sec.querySelector('.meal-note');
    let note = D.food.note(meal, day);
    if (!note || note.sig !== D.food.sig(items)) {
      const r = await FB.skill.mealFeedback({ meal, totals: t, budgetKcal: budget });
      note = { rating: r.rating, message: r.message, source: 'builtin' };
    }
    if (!note.message || note.rating === 'none') return;
    const rating = RATING[note.rating] ? note.rating : 'good';
    noteEl.className = 'meal-note r-' + rating;
    noteEl.innerHTML = '<span class="rating">' + RATING[rating] + '</span><span>' + esc(note.message) + '</span>' + (note.source && note.source !== 'builtin' ? '<span class="src">FitBite AI</span>' : '');
  }

  function render() {
    $('day-label').textContent = dayLabel(day);
    $('day-next').disabled = day >= today();
    const pill = $('ai-pill');
    pill.textContent = aiOn() ? 'FitBite AI on' : 'Built-in mode';
    pill.className = 'ai-pill' + (aiOn() ? ' on' : '');
    pill.title = aiOn() ? 'Meals are read by FitBite AI through the FitBite server.' : 'Open FitBite through Start-FitBite.bat to use FitBite AI, including photo logging.';
    const foods = D.food.day(day);
    renderBudget(foods);
    const host = $('meals');
    host.innerHTML = '';
    MEAL_ORDER.forEach((meal) => {
      const sec = document.createElement('section');
      sec.className = 'card meal-card';
      sec.dataset.meal = meal;
      host.append(sec);
      renderMeal(sec, meal, foods.filter((f) => f.meal === meal));
    });
  }

  // ---------- Portion maths ----------
  /** Turns an AI, built-in or saved food into an editable row: base nutrition for a known gram amount. */
  function toRow(x, source) {
    const qty = Number(x.qty) > 0 ? Number(x.qty) : 1;
    let unit = String(x.unit || 'serving').trim().toLowerCase().slice(0, 20) || 'serving';
    let units = Array.isArray(x.units) ? x.units.filter((u) => u && typeof u.unit === 'string' && Number(u.grams) > 0)
      .map((u) => ({ unit: u.unit.trim().toLowerCase().slice(0, 20), grams: Number(u.grams) })) : [];
    let gpu = Number(x.gramsPerUnit) > 0 ? Number(x.gramsPerUnit) : (x.grams > 0 ? x.grams / qty : 0);
    const own = units.find((u) => u.unit === unit);
    if (!gpu) gpu = own ? own.grams : 100;
    if (own) own.grams = gpu; else units.unshift({ unit, grams: gpu });
    const seen = new Set();
    units = units.filter((u) => !seen.has(u.unit) && seen.add(u.unit)).slice(0, 7);
    const num = (v) => {
      if (typeof v === 'string') { const m = v.replace(/,/g, '').match(/\d+(\.\d+)?/); v = m ? Number(m[0]) : null; }
      return v != null && isFinite(v) ? Math.max(0, Number(v)) : null;
    };
    const kcal = num(x.kcal != null ? x.kcal : x.calories);
    // A food counts as known whenever it has calories, whatever the model put in "matched".
    const matched = kcal != null && (kcal > 0 || ZERO_KCAL.test(String(x.name || '')));
    return {
      name: String(x.name || 'Food').slice(0, 60), qty, unit, units, matched, source,
      base: { grams: qty * gpu, kcal: matched ? Math.min(6000, kcal) : null, protein: num(x.protein), carbs: num(x.carbs), fat: num(x.fat), fibre: num(x.fibre != null ? x.fibre : x.fiber) }
    };
  }
  function rowValues(row) {
    const u = row.units.find((x) => x.unit === row.unit) || row.units[0];
    const grams = row.qty * u.grams;
    const s = row.base.grams > 0 ? grams / row.base.grams : 1;
    const v = (n) => (n == null ? null : n * s);
    return { grams, kcal: row.base.kcal == null ? null : Math.round(row.base.kcal * s), protein: v(row.base.protein), carbs: v(row.base.carbs), fat: v(row.base.fat), fibre: v(row.base.fibre) };
  }

  // ---------- Add food sheet ----------
  let sheet = null;

  function closeSheet() {
    if (!sheet) return;
    stopScan();
    sheet.el.remove();
    document.removeEventListener('keydown', sheet.onKey);
    document.body.classList.remove('sheet-open');
    if (sheet.prev && sheet.prev.focus) sheet.prev.focus();
    sheet = null;
  }

  function mealContext(meal) {
    const budget = target();
    const p = FB.profile.load();
    return {
      meal, budgetKcal: budget ? Math.round(budget) : null,
      mealShareKcal: budget ? Math.round(budget * D.MEAL_SPLIT[meal]) : null,
      eatenTodayKcal: Math.round(D.food.totals(D.food.day(day)).kcal),
      goal: p.goal || 'maintain', diet: D.prefs.get().diet || []
    };
  }

  function openSheet(meal, opts) {
    closeSheet();
    opts = opts || {};
    const editing = opts.edit || null;
    const back = document.createElement('div');
    back.className = 'sheet-back';
    back.innerHTML =
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title">' +
      '<div class="sheet-head"><h2 id="sheet-title">' + (editing ? 'Change portion' : 'Add food') + '</h2>' +
      (editing ? '' : '<select id="sheet-meal" aria-label="Meal">' + MEAL_ORDER.map((m) => '<option value="' + m + '"' + (m === meal ? ' selected' : '') + '>' + mealLabel(m) + '</option>').join('') + '</select>') +
      '<span class="spacer"></span><button type="button" class="mini-btn sheet-close" aria-label="Close">' + ICON.x + '</button></div>' +
      (editing ? '' :
        '<div class="segmented sheet-tabs" role="tablist">' +
        '<button type="button" role="tab" data-tab="describe" class="on">Describe</button>' +
        '<button type="button" role="tab" data-tab="photo">Photo</button>' +
        '<button type="button" role="tab" data-tab="search">Search</button>' +
        '<button type="button" role="tab" data-tab="recent">Recent</button>' +
        '<button type="button" role="tab" data-tab="favs">Favourites</button></div>' +
        '<div class="tab-pane" data-pane="describe">' +
        '<form id="describe-form"><label for="describe-text" class="sr-only">What did you eat?</label>' +
        '<textarea id="describe-text" rows="2" maxlength="300" placeholder="e.g. 2 idli, 1 katori sambar and a filter coffee"></textarea>' +
        '<div class="chips" id="describe-eg"></div>' +
        '<button class="btn" type="submit" id="describe-go">Work it out</button></form></div>' +
        '<div class="tab-pane hidden" data-pane="photo">' +
        '<label class="photo-drop" for="photo-input">' + ICON.camera + '<span>Take or choose a photo of your plate</span></label>' +
        '<input id="photo-input" type="file" accept="image/*" capture="environment" class="sr-only">' +
        '<img id="photo-preview" class="photo-preview hidden" alt="Your meal photo">' +
        '<input id="photo-hint" type="text" maxlength="120" placeholder="Optional note, e.g. I ate half of the rice" style="margin-top:10px">' +
        '<button class="btn" type="button" id="photo-go" disabled style="margin-top:10px">Read photo</button>' +
        (aiOn() ? '' : '<p class="small muted" style="margin:8px 0 0">Photo reading needs FitBite AI. Open FitBite with Start-FitBite.bat to turn it on.</p>') + '</div>' +
        '<div class="tab-pane hidden" data-pane="search">' +
        '<form id="search-form" class="search-row"><label for="search-text" class="sr-only">Search foods</label>' +
        '<input id="search-text" type="search" maxlength="80" placeholder="Food or brand, e.g. paneer, oats, Parle-G">' +
        '<button class="btn" type="submit" id="search-go">Search</button></form>' +
        '<form id="barcode-form" class="search-row"><label for="barcode-text" class="sr-only">Barcode number</label>' +
        '<input id="barcode-text" inputmode="numeric" maxlength="14" placeholder="Barcode number on a packet">' +
        '<button class="btn secondary" type="submit" id="barcode-go">Look up</button>' +
        '<button class="btn secondary hidden" type="button" id="barcode-scan">Scan</button></form>' +
        '<video id="scan-video" class="scan-video hidden" muted playsinline aria-label="Camera view for scanning a barcode"></video>' +
        '<div id="search-results" class="search-results"></div>' + FB.ui.kcalNote() +
        '<p class="small muted src-note">' + (aiOn() ? 'Searches the FitBite food list first, then USDA FoodData Central and Open Food Facts (packaged foods).' : 'Searching the FitBite food list. Open FitBite with Start-FitBite.bat to also search USDA and Open Food Facts and look up barcodes.') + '</p></div>' +
        '<div class="tab-pane hidden" data-pane="recent"><ul class="pick-list" id="recent-list"></ul></div>' +
        '<div class="tab-pane hidden" data-pane="favs"><ul class="pick-list" id="fav-list"></ul></div>') +
      '<p class="sheet-status small" id="sheet-status" aria-live="polite"></p>' +
      '<div id="review" class="review hidden"><h3>Check portions</h3><ul class="review-list" id="review-list"></ul>' +
      '<div class="review-total" id="review-total"></div>' + FB.ui.kcalNote('flush') + '<div class="meal-note hidden" id="review-note"></div>' +
      '<button class="btn big" type="button" id="review-save"></button></div>' +
      '</div>';
    document.body.append(back);
    document.body.classList.add('sheet-open');
    sheet = { el: back, meal, rows: [], feedback: null, prev: document.activeElement, editing };
    sheet.onKey = (e) => { if (e.key === 'Escape') closeSheet(); };
    document.addEventListener('keydown', sheet.onKey);
    back.addEventListener('click', (e) => { if (e.target === back) closeSheet(); });
    back.querySelector('.sheet-close').addEventListener('click', closeSheet);
    const q = (sel) => back.querySelector(sel);

    if (editing) {
      sheet.rows = [toRow(editing.grams ? Object.assign({}, editing, { gramsPerUnit: editing.grams / (editing.qty || 1) }) : editing, editing.source || 'manual')];
      if (!editing.qty) { sheet.rows[0].unit = 'serving'; sheet.rows[0].units = [{ unit: 'serving', grams: 100 }]; sheet.rows[0].base.grams = 100; }
      renderReview();
      return;
    }

    q('#sheet-meal').addEventListener('change', (e) => { sheet.meal = e.target.value; renderReview(); });
    back.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => {
      back.querySelectorAll('[data-tab]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
      back.querySelectorAll('[data-pane]').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== b.dataset.tab));
      if (b.dataset.tab !== 'search') stopScan();
      if (b.dataset.tab === 'search') setTimeout(() => q('#search-text').focus(), 30);
    }));

    // Describe
    const examples = { Breakfast: ['2 idli with sambar', 'poha and chai', '2 eggs and toast'], Lunch: ['2 roti, dal and bhindi', 'rajma chawal', 'curd rice'], Snack: ['handful of peanuts', 'banana', 'masala chai and 2 biscuits'], Dinner: ['dal khichdi with curd', 'paneer tikka and 1 roti', 'chicken curry with rice'] }[meal];
    q('#describe-eg').innerHTML = examples.map((e) => '<button type="button" class="chip">' + esc(e) + '</button>').join('');
    q('#describe-eg').addEventListener('click', (e) => { const c = e.target.closest('.chip'); if (c) { q('#describe-text').value = c.textContent; q('#describe-text').focus(); } });
    q('#describe-text').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); q('#describe-form').requestSubmit(); } });
    q('#describe-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = q('#describe-text').value.trim();
      if (!text) return;
      busy(q('#describe-go'), aiOn() ? 'Asking FitBite AI...' : 'Working it out...');
      const r = await FB.skill.parseMeal(Object.assign({ text }, mealContext(sheet.meal)));
      if (!sheet) return;
      done(q('#describe-go'), 'Work it out');
      takeResult(r);
      if (r.items.length) q('#describe-text').value = '';
    });

    // Photo
    let photo = null;
    q('#photo-input').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        photo = await shrink(file);
        q('#photo-preview').src = 'data:' + photo.mimeType + ';base64,' + photo.data;
        q('#photo-preview').classList.remove('hidden');
        q('#photo-go').disabled = false;
        status('');
      } catch (err) { status('Could not open that image. Try a JPEG or PNG photo.'); }
    });
    q('#photo-go').addEventListener('click', async () => {
      if (!photo) return;
      busy(q('#photo-go'), 'Reading photo...');
      const hint = q('#photo-hint').value.trim();
      const r = await FB.skill.photoMeal(Object.assign({ image: photo, hint }, mealContext(sheet.meal)));
      if (!sheet) return;
      done(q('#photo-go'), 'Read photo');
      // No photo reading without FitBite AI: switch to Describe, keep the note, and say why.
      if (r.source === 'builtin' && !(r.items || []).length) {
        sheet.el.querySelector('[data-tab="describe"]').click();
        if (hint) q('#describe-text').value = hint;
        q('#describe-text').focus();
        status((r.fallbackReason ? r.fallbackReason + ' ' : '') + 'Photos need FitBite AI, so type what is on the plate instead, for example "2 roti, 1 katori dal".', true);
        return;
      }
      takeResult(r);
    });

    // Search: the built-in food list, then USDA and Open Food Facts through the FitBite server.
    q('#search-form').addEventListener('submit', (e) => { e.preventDefault(); searchFoods(q('#search-text').value.trim()); });
    q('#barcode-form').addEventListener('submit', (e) => { e.preventDefault(); lookupBarcode(q('#barcode-text').value.replace(/\D/g, '')); });
    if (aiOn() && 'BarcodeDetector' in window && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      q('#barcode-scan').classList.remove('hidden');
      q('#barcode-scan').addEventListener('click', () => (sheet.scan ? stopScan() : startScan()));
    }
    if (!aiOn()) q('#barcode-form').classList.add('hidden');

    // Recent and favourites
    fillPick(q('#recent-list'), D.food.recents(20), 'Foods you log will show up here.');
    fillPick(q('#fav-list'), D.food.favs(), 'Tap the star next to any logged food to keep it here.');
    setTimeout(() => q('#describe-text').focus(), 30);
  }

  // ---------- Food search and barcodes (js/pages/meal-search.js) ----------
  const { searchFoods, lookupBarcode, startScan, stopScan } = FB.mealSearch({ sheet: () => sheet, status, busy, done, toRow, renderReview, aiOn, ICON });

  function status(msg, isError) {
    const el = sheet && sheet.el.querySelector('#sheet-status');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('error', !!isError);
  }
  function busy(btn, label) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = label; status(''); }
  function done(btn, label) { btn.disabled = false; btn.textContent = label; }

  /** If the AI left a food without calories, try the built-in food list for it. */
  async function fillGaps(rows) {
    for (const row of rows) {
      if (row.matched || row.source === 'builtin') continue;
      const u = row.units.find((x) => x.unit === row.unit);
      const text = (u && (row.unit === 'g' || row.unit === 'ml') ? Math.round(row.qty) + ' ' + row.unit + ' ' : row.qty !== 1 ? row.qty + ' ' : '') + row.name;
      const est = await FB.skill.builtin('estimateFood', { text });
      const hit = est.items.find((i) => i.matched && i.kcal > 0);
      if (!hit) continue;
      const k = hit.kcal;
      Object.assign(row.base, { kcal: k, protein: hit.protein != null ? hit.protein : (k * 0.2) / 4, carbs: hit.carbs != null ? hit.carbs : (k * 0.5) / 4, fat: hit.fat != null ? hit.fat : (k * 0.3) / 9, fibre: null });
      if (hit.grams && u) { row.base.grams = hit.grams; }
      row.matched = true;
      row.source = 'builtin';
      row.filled = true;
    }
  }

  async function takeResult(r) {
    const rows = (r.items || []).map((x) => toRow(x, r.source === 'builtin' ? 'builtin' : 'ai'));
    await fillGaps(rows);
    if (!sheet) return;
    if (!rows.length) {
      status(r.note || 'No food found in that. Try naming each item, like "2 roti and dal".', true);
      return;
    }
    if (r.meal && D.MEALS.includes(r.meal) && sheet.el.querySelector('#sheet-meal') && !sheet.rows.length) {
      sheet.meal = r.meal;
      sheet.el.querySelector('#sheet-meal').value = r.meal;
    }
    sheet.rows = sheet.rows.concat(rows);
    sheet.feedback = r.feedback && r.source !== 'builtin' ? r.feedback : null;
    const notes = [];
    if (r.fellBack) notes.push(r.fallbackReason && /built-in/.test(r.fallbackReason) ? r.fallbackReason : (r.fallbackReason || 'FitBite AI was not available.') + ' These come from the built-in food list.');
    if (r.note) notes.push(r.note);
    if (rows.some((x) => x.filled)) notes.push('Calories for ' + rows.filter((x) => x.filled).map((x) => x.name).join(', ') + ' came from the built-in food list.');
    if (r.source !== 'builtin' && rows.some((x) => !x.matched)) notes.push('Type the calories for ' + rows.filter((x) => !x.matched).map((x) => x.name).join(', ') + ', or tap Work it out again with more detail.');
    status(notes.join(' '), !!r.fellBack && !rows.some((x) => x.matched));
    renderReview();
  }

  function fillPick(ul, list, emptyMsg) {
    if (!list.length) { ul.innerHTML = '<li class="food-empty">' + esc(emptyMsg) + '</li>'; return; }
    list.forEach((f) => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="food-name">' + esc(f.name) + '<span class="food-sub">' + esc(portionText(f)) + '</span></span><strong>' + fmt(f.kcal) + '</strong><span class="muted small">kcal</span>';
      const add = document.createElement('button');
      add.type = 'button'; add.className = 'mini-btn'; add.innerHTML = ICON.plus; add.setAttribute('aria-label', 'Add ' + f.name);
      add.addEventListener('click', () => {
        sheet.rows.push(toRow(f.grams ? Object.assign({}, f, { gramsPerUnit: f.grams / (f.qty || 1) }) : Object.assign({ qty: 1, unit: 'serving', units: [{ unit: 'serving', grams: 100 }], gramsPerUnit: 100 }, f), 'recent'));
        sheet.feedback = null;
        renderReview();
        FB.ui.toast(f.name + ' added below. Check the portion, then save.');
      });
      li.append(add);
      ul.append(li);
    });
  }

  function renderReview() {
    if (!sheet) return;
    const box = sheet.el.querySelector('#review');
    const ul = sheet.el.querySelector('#review-list');
    box.classList.toggle('hidden', !sheet.rows.length);
    ul.innerHTML = '';
    sheet.rows.forEach((row, i) => {
      const v = rowValues(row);
      const li = document.createElement('li');
      li.innerHTML =
        '<div class="rv-top"><span class="food-name">' + esc(row.name) + '</span><span class="spacer"></span>' +
        (row.matched ? '<strong class="rv-kcal">' + fmt(v.kcal) + ' kcal</strong>' : '<label class="rv-manual"><input type="number" min="0" max="5000" inputmode="numeric" placeholder="kcal" aria-label="Calories for ' + esc(row.name) + '"> kcal</label>') +
        (sheet.editing ? '' : '<button type="button" class="mini-btn rv-del" aria-label="Remove ' + esc(row.name) + '">' + ICON.x + '</button>') + '</div>' +
        '<div class="rv-portion"><button type="button" class="step" data-d="-1" aria-label="Less">-</button>' +
        '<input type="number" class="rv-qty" min="0.1" max="5000" step="any" value="' + Math.round(row.qty * 100) / 100 + '" aria-label="Quantity of ' + esc(row.name) + '">' +
        '<button type="button" class="step" data-d="1" aria-label="More">+</button>' +
        '<select class="rv-unit" aria-label="Unit">' + row.units.map((u) => '<option value="' + esc(u.unit) + '"' + (u.unit === row.unit ? ' selected' : '') + '>' + esc(u.unit) + (u.unit === 'g' || u.unit === 'ml' ? '' : ' (' + Math.round(u.grams) + (/ml|glass/.test(u.unit) ? ' ml' : ' g') + ')') + '</option>').join('') + '</select>' +
        (row.matched && v.protein != null ? '<span class="food-sub">P ' + Math.round(v.protein) + ' · C ' + Math.round(v.carbs || 0) + ' · F ' + Math.round(v.fat || 0) + ' · Fib ' + Math.round(v.fibre != null ? v.fibre : (v.carbs || 0) * 0.08) + ' g</span>' : '') +
        '</div>';
      const qty = li.querySelector('.rv-qty');
      const setQty = (n) => { row.qty = Math.min(5000, Math.max(0.1, Math.round(n * 100) / 100)); renderReview(); };
      qty.addEventListener('change', () => setQty(Number(qty.value) || row.qty));
      li.querySelectorAll('.step').forEach((b) => b.addEventListener('click', () => {
        const down = b.dataset.d === '-1';
        const stepSize = row.unit === 'g' || row.unit === 'ml' ? 25
          : row.qty < 1 || (row.qty <= 1 && down) ? 0.25
          : HALF_UNITS.test(row.unit) || row.qty % 1 ? 0.5 : 1;
        setQty(row.qty + Number(b.dataset.d) * stepSize);
      }));
      li.querySelector('.rv-unit').addEventListener('change', (e) => {
        // Keep the same amount of food when the unit changes.
        const grams = rowValues(row).grams;
        row.unit = e.target.value;
        const u = row.units.find((x) => x.unit === row.unit);
        row.qty = Math.max(0.1, Math.round((grams / u.grams) * 10) / 10);
        renderReview();
      });
      const manual = li.querySelector('.rv-manual input');
      if (manual) manual.addEventListener('input', () => { row.manualKcal = Number(manual.value) || 0; updateTotal(); });
      if (manual && row.manualKcal) manual.value = row.manualKcal;
      const del = li.querySelector('.rv-del');
      if (del) del.addEventListener('click', () => { sheet.rows.splice(i, 1); sheet.feedback = null; renderReview(); });
      ul.append(li);
    });
    updateTotal();
    const note = sheet.el.querySelector('#review-note');
    if (sheet.feedback && sheet.feedback.message) {
      const rating = RATING[sheet.feedback.rating] ? sheet.feedback.rating : 'good';
      note.className = 'meal-note r-' + rating;
      note.innerHTML = '<span class="rating">' + RATING[rating] + '</span><span>' + esc(sheet.feedback.message) + '</span><span class="src">FitBite AI</span>';
    } else note.className = 'meal-note hidden';
    const save = sheet.el.querySelector('#review-save');
    save.textContent = sheet.editing ? 'Update' : 'Add ' + sheet.rows.length + ' item' + (sheet.rows.length === 1 ? '' : 's') + ' to ' + mealLabel(sheet.meal);
    save.onclick = saveRows;
  }

  function rowKcal(row) { return row.matched ? rowValues(row).kcal : row.manualKcal || 0; }
  function updateTotal() {
    const total = sheet.rows.reduce((s, r) => s + rowKcal(r), 0);
    sheet.el.querySelector('#review-total').innerHTML = 'Total <strong>' + fmt(total) + ' kcal</strong>' +
      (sheet.rows.some((r) => !r.matched && !r.manualKcal) ? '<span class="small muted"> · type calories for items FitBite did not recognise</span>' : '');
  }

  function saveRows() {
    const entries = [];
    for (const row of sheet.rows) {
      const kcal = rowKcal(row);
      if (!(kcal > 0)) {
        if (!row.matched) { status('Type the calories for ' + row.name + ', or remove it.', true); return; }
        continue; // zero-calorie drinks like water are skipped here; log them on the Water page
      }
      const v = rowValues(row);
      const e = { name: row.name, kcal, meal: sheet.meal, qty: row.qty, unit: row.unit, grams: Math.round(v.grams), units: row.units, source: row.source };
      if (row.matched) ['protein', 'carbs', 'fat', 'fibre'].forEach((k) => { if (v[k] != null) e[k] = v[k]; });
      entries.push(e);
    }
    if (sheet.editing) {
      const e = entries[0];
      if (!e) return;
      D.food.update(sheet.editing.id, { kcal: e.kcal, qty: e.qty, unit: e.unit, grams: e.grams, units: e.units, protein: e.protein, carbs: e.carbs, fat: e.fat, fibre: e.fibre }, day);
      FB.ui.toast('Portion updated.');
    } else {
      if (!entries.length) { status('Nothing with calories to add.', true); return; }
      entries.forEach((e) => D.food.add(e, day));
      // Keep the AI's feedback for this meal while the meal stays as it is now.
      if (sheet.feedback && sheet.feedback.message) {
        const items = D.food.day(day).filter((f) => f.meal === sheet.meal);
        D.food.setNote(sheet.meal, { rating: sheet.feedback.rating, message: String(sheet.feedback.message).slice(0, 300), source: 'ai', sig: D.food.sig(items) }, day);
      }
      FB.ui.toast('Added to ' + mealLabel(sheet.meal).toLowerCase() + '.');
    }
    closeSheet();
    FB.app.changed();
  }

  /** Shrinks a photo to at most 1024 px on the long side as JPEG, so it uploads fast. */
  function shrink(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        const data = c.toDataURL('image/jpeg', 0.82).split(',')[1];
        data ? resolve({ mimeType: 'image/jpeg', data }) : reject(new Error('empty'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('bad image')); };
      img.src = url;
    });
  }

  // Open the sheet straight away when linked with ?add=Lunch (used by the Today screen).
  const want = new URLSearchParams(location.search).get('add');
  if (want && D.MEALS.includes(want)) setTimeout(() => openSheet(want), 50);

  FB.mealLog = { render, openSheet };
})();
