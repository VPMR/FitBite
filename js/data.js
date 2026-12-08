/*
 * FitBite data layer: logs, wallet, streaks, badges and the pet's state.
 * Everything is per profile (FitBite.store) and lives in this browser's localStorage.
 *
 * Storage keys (under fitbite:u:<profileId>:)
 *   food:log        { day: [{ id, name, kcal, meal, protein?, carbs?, fat?, fibre?, qty?, unit?, grams?, units?, source?, time }] }
 *   food:favs       [{ name, kcal, protein, carbs, fat, fibre, qty, unit, grams, units }]
 *   food:notes      { day: { meal: { rating, message, source, sig } } }   (meal feedback from the coach)
 *   water:log       { day: [{ id, type, ml, effective, time }] }   water:goals { day: ml }
 *   weight:log      { day: kg }
 *   sleep:log       { day: { hours, quality } }   (day = the morning you woke up)
 *   steps:log       { day: steps }
 *   steps:synced    { day: { steps, source, at } }   (what the phone last sent for that day)
 *   workout:log     { day: [{ id, type, minutes, kcal, time }] }   (kcal = extra burned above resting)
 *   checkin:log     { day: { mood, energy, sleep, tip, focus } }
 *   craving:journal [{ id, at, craving, matched, hunger, mood, choice, kcalSaved, inrSaved }]
 *   wallet          [{ id, at, type, craving, credit, kcalSaved, inrSaved }]
 *   plan            { start, days: [{ date, meals: { Breakfast, Lunch, Dinner, Snack } }] }
 *   grocery:checked { itemKey: true }
 *   prefs           { theme, diet[], petName, petKind, petNames: { kind: name }, stepGoal, sleepGoal, weather: { city, lat, lon, place }, syncCode }
 *   pet:seen        { xp, stage, kind }   (what the companion card showed last, for the "grew since" line)
 *   pet:unlocked    { kind: isoDate }      (companions already announced as unlocked)
 *   badges:seen     { badgeId: isoDate }
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];

  /*
   * Reads go through a small cache that is only switched on while a heavy calculation
   * (streaks, badges, the pet) runs, so walking months of history stays fast.
   */
  let memo = null;
  const S = Object.assign({}, FB.store, {
    get(key, fallback) {
      if (!memo) return FB.store.get(key, fallback);
      if (!memo.has(key)) memo.set(key, FB.store.get(key, undefined));
      const v = memo.get(key);
      return v === undefined ? fallback : v;
    },
    set(key, value) { if (memo) memo.delete(key); FB.store.set(key, value); }
  });
  function cached(fn) {
    return function () {
      if (memo) return fn.apply(this, arguments);
      memo = new Map();
      try { return fn.apply(this, arguments); } finally { memo = null; }
    };
  }

  // ---------- Dates ----------
  function keyToDate(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); }
  function addDays(k, n) { const d = keyToDate(k); d.setDate(d.getDate() + n); return S.dayKey(d); }
  /** Day keys for the last n days, oldest first, ending today. */
  function lastKeys(n) { const t = S.dayKey(); const out = []; for (let i = n - 1; i >= 0; i--) out.push(addDays(t, -i)); return out; }
  function shortLabel(k, n) {
    const d = keyToDate(k);
    return n <= 7 ? d.toLocaleDateString(undefined, { weekday: 'short' }) : d.getDate() + '/' + (d.getMonth() + 1);
  }

  // ---------- Preferences ----------
  const prefs = {
    defaults: { theme: 'light', diet: [], petName: 'Basil', stepGoal: 8000, sleepGoal: 7.5, weather: null },
    get() { return Object.assign({}, prefs.defaults, S.get('prefs', {})); },
    set(changes) {
      const p = Object.assign(prefs.get(), changes);
      S.set('prefs', p);
      try { if (changes.theme) localStorage.setItem('fitbite:theme', changes.theme); } catch (e) { /* ignore */ }
      return p;
    }
  };

  // ---------- Water ----------
  const water = {
    log: () => S.get('water:log', {}),
    total: (k) => (water.log()[k || S.dayKey()] || []).reduce((s, e) => s + (Number(e.effective) || 0), 0),
    /** The goal that applied on a day (falls back to the latest earlier goal, then 2000 ml). */
    goalFor(k) {
      k = k || S.dayKey();
      const goals = S.get('water:goals', {});
      if (goals[k]) return goals[k];
      const earlier = Object.keys(goals).filter((x) => x < k).sort().pop();
      return earlier ? goals[earlier] : 2000;
    },
    met: (k) => water.total(k) >= water.goalFor(k) && (water.log()[k] || []).length > 0
  };

  // ---------- Food (meals with macros) ----------
  /** Share of the day's calorie budget each meal is suggested to take. */
  const MEAL_SPLIT = { Breakfast: 0.25, Lunch: 0.35, Snack: 0.1, Dinner: 0.3 };
  const FOOD_FIELDS = ['name', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'qty', 'unit', 'grams', 'units'];
  const r1 = (n) => Math.round(n * 10) / 10;
  const food = {
    log: () => S.get('food:log', {}),
    day: (k) => food.log()[k || S.dayKey()] || [],
    /**
     * Macros when the food database or AI gave them, otherwise an estimate from calories (20/50/30 split).
     * Fibre, when missing, is estimated as about 8% of carbs.
     */
    macros(f) {
      let m;
      if (f.protein != null || f.carbs != null || f.fat != null) m = { protein: Number(f.protein) || 0, carbs: Number(f.carbs) || 0, fat: Number(f.fat) || 0, est: false };
      else { const k = Number(f.kcal) || 0; m = { protein: (k * 0.2) / 4, carbs: (k * 0.5) / 4, fat: (k * 0.3) / 9, est: true }; }
      m.fibre = f.fibre != null && isFinite(f.fibre) ? Number(f.fibre) : m.carbs * 0.08;
      m.fibreEst = f.fibre == null;
      return m;
    },
    totals(list) {
      const t = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, est: false };
      (list || []).forEach((f) => {
        const m = food.macros(f);
        t.kcal += Number(f.kcal) || 0; t.protein += m.protein; t.carbs += m.carbs; t.fat += m.fat; t.fibre += m.fibre;
        if (m.est) t.est = true;
      });
      return t;
    },
    add(entry, k) {
      const all = food.log();
      k = k || S.dayKey();
      all[k] = all[k] || [];
      const item = Object.assign({ id: S.uid(), time: new Date().toISOString() }, entry);
      item.meal = MEALS.includes(item.meal) ? item.meal : 'Snack';
      ['protein', 'carbs', 'fat', 'fibre'].forEach((m) => { if (item[m] == null || !isFinite(item[m])) delete item[m]; else item[m] = r1(item[m]); });
      all[k].push(item);
      S.set('food:log', all);
      return item;
    },
    update(id, changes, k) {
      const all = food.log();
      k = k || S.dayKey();
      const list = all[k] || [];
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) return null;
      list[i] = Object.assign({}, list[i], changes);
      ['protein', 'carbs', 'fat', 'fibre'].forEach((m) => { if (list[i][m] != null && isFinite(list[i][m])) list[i][m] = r1(list[i][m]); });
      S.set('food:log', all);
      return list[i];
    },
    remove(id, k) {
      const all = food.log();
      k = k || S.dayKey();
      all[k] = (all[k] || []).filter((x) => x.id !== id);
      S.set('food:log', all);
    },
    /** Daily macro targets in grams from a calorie target: 25% protein, 45% carbs, 30% fat, 14 g fibre per 1000 kcal. */
    targets(kcal) { return kcal ? { protein: (kcal * 0.25) / 4, carbs: (kcal * 0.45) / 4, fat: (kcal * 0.3) / 9, fibre: (kcal / 1000) * 14 } : null; },
    /** A food as a reusable template (for recents and favourites). */
    template(f) { const t = {}; FOOD_FIELDS.forEach((key) => { if (f[key] != null) t[key] = f[key]; }); return t; },
    /** Foods eaten in the last 30 days, newest first, one per name. */
    recents(limit) {
      const all = food.log();
      const seen = new Set();
      const out = [];
      Object.keys(all).sort().reverse().slice(0, 30).forEach((k) => {
        (all[k] || []).slice().reverse().forEach((f) => {
          const key = String(f.name || '').toLowerCase();
          if (!key || seen.has(key)) return;
          seen.add(key);
          out.push(food.template(f));
        });
      });
      return out.slice(0, limit || 15);
    },
    favs: () => S.get('food:favs', []),
    isFav: (name) => food.favs().some((f) => f.name.toLowerCase() === String(name).toLowerCase()),
    toggleFav(f) {
      const list = food.favs();
      const i = list.findIndex((x) => x.name.toLowerCase() === String(f.name).toLowerCase());
      if (i >= 0) list.splice(i, 1); else list.unshift(food.template(f));
      S.set('food:favs', list.slice(0, 40));
      return i < 0;
    },
    /** Coach feedback saved for a meal. sig is the meal's item ids when the note was written. */
    note(meal, k) { return (S.get('food:notes', {})[k || S.dayKey()] || {})[meal] || null; },
    setNote(meal, note, k) {
      const all = S.get('food:notes', {});
      k = k || S.dayKey();
      all[k] = all[k] || {};
      if (note) all[k][meal] = note; else delete all[k][meal];
      S.set('food:notes', all);
    },
    sig: (items) => items.map((f) => f.id + ':' + f.kcal).sort().join(',')
  };

  // ---------- Weight, sleep, steps ----------
  const weight = {
    all: () => S.get('weight:log', {}),
    set(kg, k) {
      kg = Math.round(Number(kg) * 10) / 10;
      if (!(kg >= 20 && kg <= 350)) return false;
      const all = weight.all();
      all[k || S.dayKey()] = kg;
      S.set('weight:log', all);
      return true;
    },
    remove(k) { const all = weight.all(); delete all[k]; S.set('weight:log', all); },
    latest() { const all = weight.all(); const k = Object.keys(all).sort().pop(); return k ? { date: k, kg: all[k] } : null; }
  };
  const sleep = {
    all: () => S.get('sleep:log', {}),
    get: (k) => sleep.all()[k || S.dayKey()] || null,
    set(hours, quality, k) {
      hours = Math.round(Number(hours) * 4) / 4;
      if (!(hours > 0 && hours <= 16)) return false;
      const all = sleep.all();
      all[k || S.dayKey()] = { hours, quality: Number(quality) || null };
      S.set('sleep:log', all);
      return true;
    }
  };
  const steps = {
    all: () => S.get('steps:log', {}),
    get: (k) => { const v = steps.all()[k || S.dayKey()]; return v == null ? null : v; },
    set(n, k) {
      n = Math.round(Number(n));
      if (!(n >= 0 && n <= 100000)) return false;
      const all = steps.all();
      all[k || S.dayKey()] = n;
      S.set('steps:log', all);
      return true;
    },
    add(n, k) { return steps.set((steps.get(k) || 0) + Math.round(Number(n) || 0), k); },
    /** What the phone last sent for each day: { day: { steps, source, at } }. */
    synced: () => S.get('steps:synced', {}),
    /**
     * Apply days pulled from the phone. A day the phone sent again since the last pull replaces that
     * day's total (the phone app counts all your walking); a day it has not changed is left alone,
     * so you can still correct a number here. Returns the number of days updated.
     */
    applySynced(remote) {
      const seen = steps.synced();
      let n = 0;
      Object.keys(remote || {}).forEach((k) => {
        const r = remote[k];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !r || !(r.steps >= 0)) return;
        if (seen[k] && seen[k].at === r.at) return;
        if (steps.set(r.steps, k)) { seen[k] = { steps: Math.round(r.steps), source: String(r.source || 'Phone').slice(0, 40), at: r.at }; n++; }
      });
      if (n) S.set('steps:synced', seen);
      return n;
    },
    /** Steps a typical day already includes for each activity level (a guess; the maintenance figure counts these). */
    BASELINE: { sedentary: 3000, light: 5000, moderate: 7500, active: 10000, very: 12500 },
    /**
     * Calories from walking for a day. kcal is the whole walk; bonus is only the part above what your
     * activity level already assumes, so it is never counted twice. About 0.5 kcal per kg per 1,000 steps.
     */
    burn(k) {
      const n = steps.get(k);
      const p = FB.profile.load();
      const kg = Number(p.weightKg) || 70;
      const per = 0.0005 * kg;
      const base = steps.BASELINE[p.activity] || steps.BASELINE.light;
      if (n == null) return { steps: null, kcal: 0, bonus: 0, baseline: base };
      return { steps: n, kcal: Math.round(n * per), bonus: Math.round(Math.max(0, n - base) * per), baseline: base };
    }
  };

  // ---------- Workouts ----------
  /*
   * MET values (energy use compared with sitting still) from the Compendium of Physical Activities,
   * rounded. kcal = (MET - 1) x kg x hours: only the extra above resting, because the daily target
   * already includes resting calories. Walks and runs count toward the target only on days with no
   * step count, so a walk is not counted twice (once as steps, once as a workout).
   */
  const WORKOUTS = {
    walk: { label: 'Walk', met: 3.5, steps: true },
    briskWalk: { label: 'Brisk walk', met: 4.3, steps: true },
    run: { label: 'Run or jog', met: 8.5, steps: true },
    cycle: { label: 'Cycling', met: 7 },
    gym: { label: 'Gym / weights', met: 5 },
    yoga: { label: 'Yoga', met: 2.5 },
    dance: { label: 'Dance or Zumba', met: 5.5 },
    swim: { label: 'Swimming', met: 6 },
    sport: { label: 'Cricket, badminton or football', met: 6 },
    hiit: { label: 'HIIT / circuit', met: 8 },
    chores: { label: 'Housework or gardening', met: 3.3 },
    other: { label: 'Other exercise', met: 4 }
  };
  const workouts = {
    TYPES: WORKOUTS,
    log: () => S.get('workout:log', {}),
    day: (k) => workouts.log()[k || S.dayKey()] || [],
    /** Extra calories burned for a type and duration, for this profile's weight. */
    estimate(type, minutes) {
      const w = WORKOUTS[type] || WORKOUTS.other;
      const kg = Number(FB.profile.load().weightKg) || 70;
      return Math.max(0, Math.round(((w.met - 1) * kg * (Number(minutes) || 0)) / 60 / 5) * 5);
    },
    add(type, minutes, kcal, k) {
      minutes = Math.round(Number(minutes));
      if (!WORKOUTS[type] || !(minutes > 0 && minutes <= 600)) return null;
      kcal = kcal == null || kcal === '' ? workouts.estimate(type, minutes) : Math.round(Number(kcal));
      if (!(kcal >= 0 && kcal <= 3000)) return null;
      const all = workouts.log();
      const key = k || S.dayKey();
      const e = { id: S.uid(), type, minutes, kcal, time: new Date().toISOString() };
      all[key] = (all[key] || []).concat(e);
      S.set('workout:log', all);
      return e;
    },
    remove(id, k) {
      const all = workouts.log();
      const key = k || S.dayKey();
      all[key] = (all[key] || []).filter((e) => e.id !== id);
      if (!all[key].length) delete all[key];
      S.set('workout:log', all);
    },
    minutes: (k) => workouts.day(k).reduce((a, e) => a + (e.minutes || 0), 0),
    /** { kcal: all workouts, counted: what raises the day's target (walks skipped when steps are logged) }. */
    burn(k) {
      const list = workouts.day(k);
      const hasSteps = steps.get(k) != null;
      let kcal = 0, counted = 0;
      list.forEach((e) => {
        kcal += e.kcal || 0;
        if (!(hasSteps && (WORKOUTS[e.type] || {}).steps)) counted += e.kcal || 0;
      });
      return { kcal, counted, minutes: workouts.minutes(k), count: list.length };
    }
  };

  /** Calorie target for a day: the profile target plus walking above your usual level and logged workouts. */
  function kcalTarget(k) {
    const c = FB.profile.calc(FB.profile.load());
    if (!c.target) return null;
    return Math.round(c.target + steps.burn(k).bonus + workouts.burn(k).counted);
  }
  /** The parts of a day's target: { base, steps, workouts, total } (null base when the profile is incomplete). */
  function kcalParts(k) {
    const c = FB.profile.calc(FB.profile.load());
    const st = steps.burn(k).bonus, wo = workouts.burn(k).counted;
    return { base: c.target ? Math.round(c.target) : null, steps: st, workouts: wo, total: c.target ? Math.round(c.target + st + wo) : null };
  }

  // ---------- Daily check-in ----------
  const checkin = {
    all: () => S.get('checkin:log', {}),
    get: (k) => checkin.all()[k || S.dayKey()] || null,
    save(entry, k) { const all = checkin.all(); all[k || S.dayKey()] = Object.assign({ at: new Date().toISOString() }, entry); S.set('checkin:log', all); }
  };

  // ---------- Craving journal ----------
  const journal = {
    all: () => S.get('craving:journal', []),
    add(entry) {
      const list = journal.all();
      const item = Object.assign({ id: S.uid(), at: new Date().toISOString(), choice: null }, entry);
      list.unshift(item);
      S.set('craving:journal', list.slice(0, 500));
      return item;
    },
    update(id, changes) { S.set('craving:journal', journal.all().map((j) => (j.id === id ? Object.assign({}, j, changes) : j))); },
    remove(id) { S.set('craving:journal', journal.all().filter((j) => j.id !== id)); },
    isBoredom: (j) => (Number(j.hunger) > 0 && Number(j.hunger) <= 2) || j.mood === 'bored',
    stats(list) {
      list = list || journal.all();
      const rated = list.filter((j) => Number(j.hunger) > 0);
      const boredom = list.filter(journal.isBoredom).length;
      const avg = rated.length ? rated.reduce((s, j) => s + Number(j.hunger), 0) / rated.length : null;
      const moods = {};
      list.forEach((j) => { if (j.mood) moods[j.mood] = (moods[j.mood] || 0) + 1; });
      const top = {};
      list.forEach((j) => { const n = (j.matched || j.craving || '').toLowerCase(); if (n) top[n] = (top[n] || 0) + 1; });
      return { total: list.length, boredom, real: list.length - boredom, avgHunger: avg, moods, top: Object.keys(top).sort((a, b) => top[b] - top[a]).slice(0, 3) };
    }
  };

  // ---------- Craving credit and savings ----------
  // Healthier swap +10, lighter real thing +5, skipping a not-really-hungry craving +8. A real treat costs 25.
  // Spending more than you have puts you into "craving debt", which later swaps pay off.
  const CREDIT = { healthier: 10, lighter: 5, skip: 8, treat: -25 };
  const wallet = {
    CREDIT,
    events: () => S.get('wallet', []),
    record(type, swap) {
      if (CREDIT[type] == null) return null;
      const o = (swap && swap.original) || {};
      const opt = type === 'healthier' ? swap && swap.healthier : type === 'lighter' ? swap && swap.lighter : null;
      const kcalSaved = type === 'treat' ? 0 : type === 'skip' ? Number(o.kcal) || 0 : Math.max(0, (Number(o.kcal) || 0) - (Number(opt && opt.kcal) || 0));
      const inrSaved = type === 'treat' || o.inr == null ? 0 : type === 'skip' ? Number(o.inr) : Number(o.inr) - (opt && opt.inr != null ? Number(opt.inr) : Number(o.inr));
      const ev = { id: S.uid(), at: new Date().toISOString(), day: S.dayKey(), type, craving: (swap && (swap.matched || swap.craving)) || '', credit: CREDIT[type], kcalSaved, inrSaved };
      const list = wallet.events();
      list.unshift(ev);
      S.set('wallet', list.slice(0, 2000));
      return ev;
    },
    undo(id) { S.set('wallet', wallet.events().filter((e) => e.id !== id)); },
    balance: () => wallet.events().reduce((s, e) => s + e.credit, 0),
    totals() {
      const ev = wallet.events();
      const swaps = ev.filter((e) => e.type !== 'treat');
      // Was the balance ever negative, and is it back to zero or above?
      let run = 0, wasInDebt = false;
      ev.slice().reverse().forEach((e) => { run += e.credit; if (run < 0) wasInDebt = true; });
      return {
        balance: run, swaps: swaps.length, treats: ev.length - swaps.length,
        kcal: swaps.reduce((s, e) => s + (e.kcalSaved || 0), 0),
        inr: ev.reduce((s, e) => s + (e.inrSaved || 0), 0),
        healthier: ev.filter((e) => e.type === 'healthier').length,
        skips: ev.filter((e) => e.type === 'skip').length,
        clearedDebt: wasInDebt && run >= 0
      };
    },
    inrOn: (k) => wallet.events().filter((e) => e.day === k).reduce((s, e) => s + (e.inrSaved || 0), 0),
    swappedOn: (k) => wallet.events().some((e) => e.day === k && e.type !== 'treat')
  };

  // ---------- Goals per day, streaks ----------
  const GOALS = {
    water: (k) => water.met(k),
    food: (k) => food.day(k).length > 0,
    swap: (k) => wallet.swappedOn(k),
    checkin: (k) => !!checkin.get(k),
    // Moving counts on a day you hit your step goal or did 20+ minutes of exercise.
    steps: (k) => { const v = steps.get(k); return (v != null && v >= prefs.get().stepGoal) || workouts.minutes(k) >= 20; },
    sleep: (k) => { const v = sleep.get(k); return !!v && v.hours >= prefs.get().sleepGoal; }
  };
  function goalsOn(k) { const out = {}; Object.keys(GOALS).forEach((g) => { out[g] = GOALS[g](k); }); return out; }
  function goalCount(k) { const g = goalsOn(k); return Object.keys(g).filter((x) => g[x]).length; }
  /*
   * Partial credit for the companion: water, steps and sleep count as a share of their goal
   * (half your water = 0.5), so every glass, walk and hour of sleep shows up as growth.
   * The other goals are done or not done. Each goal is worth at most 1 a day.
   */
  const GOAL_PART = {
    water: (k) => { const g = water.goalFor(k); return g > 0 ? water.total(k) / g : 0; },
    steps: (k) => Math.max((steps.get(k) || 0) / (prefs.get().stepGoal || 8000), workouts.minutes(k) / 20),
    sleep: (k) => { const v = sleep.get(k); return v ? (Number(v.hours) || 0) / (prefs.get().sleepGoal || 7.5) : 0; }
  };
  function goalParts(k) {
    const met = goalsOn(k);
    const out = {};
    Object.keys(GOALS).forEach((g) => {
      const part = met[g] ? 1 : GOAL_PART[g] ? GOAL_PART[g](k) : 0;
      out[g] = Math.max(0, Math.min(met[g] ? 1 : 0.95, Number(part) || 0)); // not met yet stays under a full point
    });
    return out;
  }
  function growthOn(k) { const p = goalParts(k); return Object.keys(p).reduce((s, g) => s + p[g], 0); }

  /** Consecutive days meeting test, ending today (or yesterday if today isn't done yet). */
  function streak(test) {
    let k = S.dayKey();
    if (!test(k)) k = addDays(k, -1);
    let n = 0;
    while (n < 3650 && test(k)) { n++; k = addDays(k, -1); }
    return n;
  }
  function longest(test, days) {
    let best = 0, cur = 0;
    lastKeys(days || 120).forEach((k) => { cur = test(k) ? cur + 1 : 0; best = Math.max(best, cur); });
    return best;
  }
  function streaks() {
    return {
      water: streak(GOALS.water), food: streak(GOALS.food), checkin: streak(GOALS.checkin),
      swap: streak(GOALS.swap), steps: streak(GOALS.steps), sleep: streak(GOALS.sleep),
      any: streak((k) => goalCount(k) > 0)
    };
  }

  // ---------- Badges ----------
  const BADGES = [
    { id: 'first-swap', title: 'First swap', desc: 'Chose a healthier option for a craving.', test: (x) => x.w.healthier >= 1 },
    { id: 'swap-10', title: 'Swap habit', desc: '10 healthier choices.', test: (x) => x.w.healthier >= 10 },
    { id: 'swap-50', title: 'Swap master', desc: '50 healthier choices.', test: (x) => x.w.healthier >= 50 },
    { id: 'boredom-5', title: 'Boredom buster', desc: 'Skipped 5 cravings that were not real hunger.', test: (x) => x.w.skips >= 5 },
    { id: 'journal-10', title: 'Self-aware', desc: 'Rated your hunger for 10 cravings.', test: (x) => x.j.total >= 10 },
    { id: 'inr-500', title: '₹500 saved', desc: 'Swaps saved you ₹500.', test: (x) => x.w.inr >= 500 },
    { id: 'inr-2000', title: '₹2,000 saved', desc: 'Swaps saved you ₹2,000.', test: (x) => x.w.inr >= 2000 },
    { id: 'debt-free', title: 'Debt free', desc: 'Paid off your craving debt with swaps.', test: (x) => x.w.clearedDebt },
    { id: 'water-7', title: 'Hydrated week', desc: 'Met your water goal 7 days in a row.', test: (x) => x.best.water >= 7 },
    { id: 'water-30', title: 'Hydration hero', desc: 'Met your water goal 30 days in a row.', test: (x) => x.best.water >= 30 },
    { id: 'food-7', title: 'Food logger', desc: 'Logged meals 7 days in a row.', test: (x) => x.best.food >= 7 },
    { id: 'checkin-7', title: 'Daily ritual', desc: 'Checked in 7 days in a row.', test: (x) => x.best.checkin >= 7 },
    { id: 'steps-10k', title: '10K day', desc: 'Walked 10,000 steps in a day.', test: (x) => x.maxSteps >= 10000 },
    { id: 'sleep-7', title: 'Well rested', desc: 'Met your sleep goal 7 nights in a row.', test: (x) => x.best.sleep >= 7 },
    { id: 'planner', title: 'Planner', desc: 'Planned a week of meals.', test: (x) => x.planned },
    { id: 'weight-goal', title: 'Goal weight', desc: 'Reached your goal weight.', test: (x) => x.atGoal },
    { id: 'pet-bloom', title: 'In bloom', desc: 'Grew your companion to its fifth stage.', test: (x) => x.petStage >= 5 }
  ];
  function badgeStats() {
    const p = FB.profile.load();
    const lw = weight.latest();
    const goalKg = Number(p.goalWeightKg);
    const startKg = (() => { const all = weight.all(); const k = Object.keys(all).sort()[0]; return k ? all[k] : null; })();
    let atGoal = false;
    if (lw && goalKg && startKg != null) atGoal = startKg >= goalKg ? lw.kg <= goalKg + 0.2 : lw.kg >= goalKg - 0.2;
    const stepVals = Object.values(steps.all());
    return {
      w: wallet.totals(), j: journal.stats(),
      best: { water: longest(GOALS.water), food: longest(GOALS.food), checkin: longest(GOALS.checkin), sleep: longest(GOALS.sleep) },
      maxSteps: stepVals.length ? Math.max(...stepVals) : 0,
      planned: !!(S.get('plan', null) || {}).days,
      atGoal,
      petStage: pet.state().stage
    };
  }
  function badges() {
    const x = badgeStats();
    const seen = S.get('badges:seen', {});
    return BADGES.map((b) => ({ id: b.id, title: b.title, desc: b.desc, earned: !!b.test(x) || !!seen[b.id], at: seen[b.id] || null }));
  }
  /** Returns badges earned since last check and remembers them. */
  function newBadges() {
    const seen = S.get('badges:seen', {});
    const x = badgeStats();
    const fresh = BADGES.filter((b) => !seen[b.id] && b.test(x));
    if (fresh.length) {
      fresh.forEach((b) => { seen[b.id] = new Date().toISOString(); });
      S.set('badges:seen', seen);
    }
    return fresh;
  }

  // ---------- Pet companion ----------
  /*
   * One growth total is shared by every companion, so switching never loses progress.
   * Growth = the goal points of every day since you started (partial goals count, see goalParts).
   */
  const STAGES = [
    { xp: 0, name: 'Seed' }, { xp: 3, name: 'Sprout' }, { xp: 12, name: 'Seedling' }, { xp: 30, name: 'Young plant' },
    { xp: 60, name: 'Leafy plant' }, { xp: 100, name: 'Blooming' }, { xp: 160, name: 'Flourishing' }
  ];
  /** The collection. unlock = total growth needed. Drawings are in js/pet.js. */
  const COMPANIONS = [
    { kind: 'basil', title: 'Basil', family: 'plant', defaultName: 'Basil', unlock: 0,
      stages: ['Seed', 'Sprout', 'Seedling', 'Young plant', 'Leafy plant', 'Blooming', 'Flourishing'] },
    { kind: 'kitten', title: 'Kitten', family: 'pet', defaultName: 'Mochi', unlock: 0,
      stages: ['Newborn', 'Kitten', 'Playful kitten', 'Curious cat', 'Young cat', 'Grown cat', 'Royal cat'] },
    { kind: 'bonsai', title: 'Bonsai', family: 'tree', defaultName: 'Kiko', unlock: 0,
      stages: ['Seed', 'Sapling', 'Little tree', 'Shaped tree', 'Leafy crown', 'Blossoming', 'Ancient bonsai'] },
    { kind: 'cactus', title: 'Cactus', family: 'plant', defaultName: 'Spike', unlock: 6,
      stages: ['Seed', 'Nub', 'Little cactus', 'Spiky', 'Branching', 'Budding', 'In flower'] },
    { kind: 'sunflower', title: 'Sunflower', family: 'plant', defaultName: 'Sunny', unlock: 20,
      stages: ['Seed', 'Sprout', 'Seedling', 'Tall stem', 'Budding', 'Blooming', 'Golden'] },
    { kind: 'turtle', title: 'Turtle', family: 'pet', defaultName: 'Shelly', unlock: 40,
      stages: ['Egg', 'Hatchling', 'Little turtle', 'Paddler', 'Explorer', 'Wise turtle', 'Elder turtle'] },
    { kind: 'mango', title: 'Mango tree', family: 'tree', defaultName: 'Aamra', unlock: 75,
      stages: ['Seed', 'Sapling', 'Young tree', 'Leafy tree', 'Shady tree', 'Flowering', 'Fruiting'] },
    { kind: 'bunny', title: 'Bunny', family: 'pet', defaultName: 'Coco', unlock: 120,
      stages: ['Baby bunny', 'Bunny', 'Hopper', 'Fluffy', 'Big ears', 'Garden bunny', 'Champion bunny'] }
  ];
  const companionOf = (kind) => COMPANIONS.find((c) => c.kind === kind) || COMPANIONS[0];
  const round1 = (n) => Math.round(n * 10) / 10;
  function firstActiveDay() {
    const keys = [].concat(Object.keys(food.log()), Object.keys(water.log()), Object.keys(checkin.all()), Object.keys(steps.all()), Object.keys(sleep.all()));
    wallet.events().forEach((e) => e.day && keys.push(e.day));
    const u = FB.users.active();
    if (u && u.createdAt) keys.push(S.dayKey(new Date(u.createdAt)));
    return keys.length ? keys.sort()[0] : S.dayKey();
  }
  function totalGrowth() {
    const today = S.dayKey();
    let xp = 0;
    for (let k = firstActiveDay(), i = 0; k <= today && i < 3650; k = addDays(k, 1), i++) xp += growthOn(k);
    return round1(xp);
  }
  const pet = {
    STAGES,
    COMPANIONS,
    companionOf,
    /** The chosen companion (falls back to Basil if the choice is still locked). */
    kind() {
      const k = prefs.get().petKind;
      const c = COMPANIONS.find((x) => x.kind === k);
      return c && pet.isUnlocked(c.kind) ? c.kind : 'basil';
    },
    nameOf(kind) {
      const pr = prefs.get();
      const names = pr.petNames || {};
      if (names[kind]) return names[kind];
      if (kind === 'basil' && pr.petName) return pr.petName;
      return companionOf(kind).defaultName;
    },
    rename(name) {
      const kind = pet.kind();
      const names = Object.assign({}, prefs.get().petNames || {});
      names[kind] = String(name || '').trim().slice(0, 20) || companionOf(kind).defaultName;
      prefs.set(kind === 'basil' ? { petNames: names, petName: names[kind] } : { petNames: names });
      return names[kind];
    },
    isUnlocked(kind) { return totalGrowth() >= companionOf(kind).unlock || !!S.get('pet:unlocked', {})[kind]; },
    /** Every companion with whether it is unlocked and how far away it is. */
    companions() {
      const xp = totalGrowth();
      const seen = S.get('pet:unlocked', {});
      const cur = pet.kind();
      return COMPANIONS.map((c) => ({
        kind: c.kind, title: c.title, family: c.family, name: pet.nameOf(c.kind), unlock: c.unlock,
        unlocked: xp >= c.unlock || !!seen[c.kind], current: c.kind === cur, toGo: Math.max(0, round1(c.unlock - xp))
      }));
    },
    choose(kind) {
      if (!pet.isUnlocked(kind)) return false;
      prefs.set({ petKind: kind });
      return true;
    },
    /** Companions unlocked since the last call (starters are never announced). Remembers them. */
    newUnlocks() {
      const seen = S.get('pet:unlocked', {});
      const xp = totalGrowth();
      const fresh = COMPANIONS.filter((c) => c.unlock > 0 && !seen[c.kind] && xp >= c.unlock);
      if (fresh.length) {
        fresh.forEach((c) => { seen[c.kind] = new Date().toISOString(); });
        S.set('pet:unlocked', seen);
      }
      return fresh;
    },
    /** What the card showed last time, then remember now. */
    lastSeen(now) {
      const before = S.get('pet:seen', null);
      if (now) S.set('pet:seen', { xp: now.xp, stage: now.stage, kind: now.kind, day: S.dayKey() });
      return before;
    },
    state() {
      const today = S.dayKey();
      const start = firstActiveDay();
      const xp = totalGrowth();
      let stage = 0;
      STAGES.forEach((s, i) => { if (xp >= s.xp) stage = i; });
      // Health: the last 14 days before today. Good days (2+ goal points) heal, empty days wilt.
      let health = 70;
      lastKeys(15).slice(0, 14).forEach((k) => {
        if (k < start) return;
        const g = growthOn(k);
        health += g >= 2 ? 12 : g >= 1 ? 4 : g > 0 ? 0 : -18;
        health = Math.max(5, Math.min(100, health));
      });
      const todayGoals = goalsOn(today);
      const parts = goalParts(today);
      const growthToday = round1(growthOn(today));
      const doneToday = Object.keys(todayGoals).filter((x) => todayGoals[x]).length;
      health = Math.round(Math.max(5, Math.min(100, health + growthToday * 6)));
      const next = STAGES[stage + 1];
      const progress = next ? (xp - STAGES[stage].xp) / (next.xp - STAGES[stage].xp) : 1;
      const kind = pet.kind();
      const c = companionOf(kind);
      return {
        kind, family: c.family, species: c.title, name: pet.nameOf(kind), xp, stage, stageName: c.stages[stage],
        nextStageName: next ? c.stages[stage + 1] : null,
        nextXp: next ? next.xp : null, progress,
        growth: Math.min(6, stage + (next ? progress : 0)), // continuous 0-6, drives the drawing
        health, mood: health >= 70 ? 'thriving' : health >= 40 ? 'okay' : 'wilting',
        today: todayGoals, parts, growthToday, doneToday
      };
    }
  };
  ['isUnlocked', 'companions', 'newUnlocks', 'state'].forEach((f) => { pet[f] = cached(pet[f]); });

  // ---------- Backup: export and import this profile's data ----------
  /*
   * A backup file may come from anywhere, so only plain JSON data is kept: strings are capped,
   * numbers must be finite, and very deep or very large structures are cut off.
   */
  function cleanBackup(v, depth) {
    if (v == null || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string') return v.slice(0, 4000);
    if (depth > 8) return null;
    if (Array.isArray(v)) return v.slice(0, 20000).map((x) => cleanBackup(x, depth + 1));
    if (typeof v === 'object') {
      const out = {};
      Object.keys(v).slice(0, 5000).forEach((k) => {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
        out[k] = cleanBackup(v[k], depth + 1);
      });
      return out;
    }
    return null;
  }
  const backup = {
    exportProfile() {
      const u = FB.users.active();
      const prefix = 'fitbite:u:' + u.id + ':';
      const data = {};
      try {
        Object.keys(localStorage).filter((k) => k.startsWith(prefix)).forEach((k) => {
          try { data[k.slice(prefix.length)] = JSON.parse(localStorage.getItem(k)); } catch (e) { /* skip unreadable */ }
        });
      } catch (e) { /* storage blocked */ }
      return { app: 'FitBite', version: 2, exportedAt: new Date().toISOString(), profile: { name: u.name, color: u.color }, data };
    },
    /** mode 'merge' keeps existing entries and adds missing ones; 'replace' overwrites this profile. */
    /** Saves a backup file of this profile to the device and remembers when. */
    download() {
      const data = backup.exportProfile();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'fitbite-' + FB.users.active().name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + S.dayKey() + '.json';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      S.set('backup:last', new Date().toISOString());
    },
    /** ISO time of the last downloaded backup, or null. */
    last() { return S.get('backup:last', null); },
    importProfile(obj, mode) {
      if (!obj || obj.app !== 'FitBite' || !obj.data || typeof obj.data !== 'object' || Array.isArray(obj.data)) throw new Error('This is not a FitBite backup file.');
      obj = { data: cleanBackup(obj.data, 0) };
      const keys = Object.keys(obj.data).filter((k) => /^[a-z:]+$/i.test(k) && k.length < 40 && k !== 'backup:last');
      if (mode === 'replace') {
        const u = FB.users.active();
        const prefix = 'fitbite:u:' + u.id + ':';
        Object.keys(localStorage).filter((k) => k.startsWith(prefix)).forEach((k) => localStorage.removeItem(k));
        keys.forEach((k) => S.set(k, obj.data[k]));
        return keys.length;
      }
      keys.forEach((k) => {
        const incoming = obj.data[k];
        const cur = S.get(k, null);
        if (cur == null) { S.set(k, incoming); return; }
        if (Array.isArray(cur) && Array.isArray(incoming)) {
          const ids = new Set(cur.map((x) => x && x.id));
          S.set(k, cur.concat(incoming.filter((x) => !x || !ids.has(x.id))));
        } else if (cur && typeof cur === 'object' && incoming && typeof incoming === 'object' && !Array.isArray(incoming)) {
          // Day-keyed logs: merge days; for list days, add entries with new ids.
          const out = Object.assign({}, cur);
          Object.keys(incoming).forEach((d) => {
            if (out[d] == null) out[d] = incoming[d];
            else if (Array.isArray(out[d]) && Array.isArray(incoming[d])) {
              const ids = new Set(out[d].map((x) => x && x.id));
              out[d] = out[d].concat(incoming[d].filter((x) => !x || !ids.has(x.id)));
            }
          });
          S.set(k, out);
        }
      });
      return keys.length;
    }
  };

  // Seed the weight log from the profile the first time, so the chart has a starting point.
  (function seedWeight() {
    if (!FB.users.active()) return;
    const p = FB.profile.load();
    if (Number(p.weightKg) > 0 && !Object.keys(weight.all()).length) weight.set(p.weightKg);
  })();

  FB.data = { MEALS, MEAL_SPLIT, keyToDate, addDays, lastKeys, shortLabel, prefs, water, food, weight, sleep, steps, workouts, kcalTarget, kcalParts, checkin, journal, wallet,
    GOALS, goalsOn, goalCount, goalParts, growthOn, streak, streaks: cached(streaks), BADGES, badges: cached(badges), newBadges: cached(newBadges), pet, backup, cached };
})();
