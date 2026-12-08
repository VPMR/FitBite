(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const $ = (id) => document.getElementById(id);
  const esc = FB.ui.esc;
  const calc = FB.profile.calc;
  const LB = 2.20462;
  let units = 'metric';
  let calRange = 7;
  let wRange = 30;

  // ---------- Units ----------
  function setUnits(u) {
    units = u;
    document.querySelectorAll('[data-units]').forEach((b) => b.classList.toggle('on', b.dataset.units === u));
    document.querySelector('.metric-only').classList.toggle('hidden', u !== 'metric');
    document.querySelector('.imperial-only').classList.toggle('hidden', u !== 'imperial');
    $('w-val').placeholder = u === 'metric' ? 'Weight (kg)' : 'Weight (lb)';
  }
  const r1 = (n) => Math.round(n * 10) / 10;

  function fillForm(p) {
    $('sex').value = p.sex || '';
    $('age').value = p.age || '';
    $('activity').value = p.activity || 'light';
    $('goal').value = p.goal || 'maintain';
    $('height-cm').value = p.heightCm ? Math.round(p.heightCm * 2) / 2 : '';
    $('weight-kg').value = p.weightKg ? r1(p.weightKg) : '';
    $('goal-kg').value = p.goalWeightKg ? r1(p.goalWeightKg) : '';
    if (p.heightCm) {
      const totalIn = p.heightCm / 2.54;
      $('height-ft').value = Math.floor(totalIn / 12);
      $('height-in').value = Math.round((totalIn % 12) * 2) / 2;
    }
    $('weight-lb').value = p.weightKg ? r1(p.weightKg * LB) : '';
    $('goal-lb').value = p.goalWeightKg ? r1(p.goalWeightKg * LB) : '';
    setUnits(p.units || 'metric');
  }

  function readForm() {
    const p = FB.profile.load();
    p.units = units;
    p.sex = $('sex').value;
    p.age = $('age').value ? Number($('age').value) : '';
    p.activity = $('activity').value;
    p.goal = $('goal').value;
    if (units === 'metric') {
      p.heightCm = $('height-cm').value ? Number($('height-cm').value) : '';
      p.weightKg = $('weight-kg').value ? Number($('weight-kg').value) : '';
      p.goalWeightKg = $('goal-kg').value ? Number($('goal-kg').value) : '';
    } else {
      const ft = Number($('height-ft').value) || 0, inch = Number($('height-in').value) || 0;
      p.heightCm = ft || inch ? r1((ft * 12 + inch) * 2.54) : '';
      p.weightKg = $('weight-lb').value ? r1(Number($('weight-lb').value) / LB) : '';
      p.goalWeightKg = $('goal-lb').value ? r1(Number($('goal-lb').value) / LB) : '';
    }
    return p;
  }

  const showW = (kg) => (units === 'imperial' ? r1(kg * LB) + ' lb' : r1(kg) + ' kg');

  // ---------- Body stats ----------
  async function renderBody() {
    const p = FB.profile.load();
    const c = calc(p);
    $('bmi').textContent = c.bmi ? c.bmi.toFixed(1) : '–';
    $('bmi-cat').textContent = c.bmiCategory || 'Add height and weight';
    $('tdee').textContent = c.tdee ? FB.ui.fmt(c.tdee) : '–';
    $('target').textContent = c.target ? FB.ui.fmt(c.target) : '–';
    const kp = D.kcalParts();
    const extra = [kp.steps ? FB.ui.fmt(kp.steps) + ' for steps' : '', kp.workouts ? FB.ui.fmt(kp.workouts) + ' for workouts' : ''].filter(Boolean);
    $('target-sub').textContent = c.target && extra.length ? 'kcal/day, plus ' + extra.join(' and ') + ' today' : 'kcal/day';
    const marker = $('bmi-marker');
    if (c.bmi) { marker.style.left = Math.min(100, Math.max(0, ((c.bmi - 15) / 25) * 100)) + '%'; marker.classList.remove('hidden'); } else marker.classList.add('hidden');
    const foods = D.food.day();
    const r = await FB.skill.bodyInsight({
      bmi: c.bmi, bmiCategory: c.bmiCategory, target: c.target, tdee: c.tdee, goal: p.goal,
      consumedKcal: D.food.totals(foods).kcal, foods: foods.map((f) => ({ name: f.name, kcal: f.kcal, meal: f.meal }))
    });
    FB.ui.coach($('coach'), r.messages, r);
  }

  // ---------- Charts ----------
  function renderCalChart() {
    const c = calc(FB.profile.load());
    const log = D.food.log();
    const pts = D.lastKeys(calRange).map((k) => {
      const v = (log[k] || []).reduce((s, f) => s + (Number(f.kcal) || 0), 0);
      const t = D.kcalTarget(k); // includes that day's steps and workouts
      return { label: D.shortLabel(k, calRange), value: v || null, state: t ? (v > t ? 'over' : 'met') : '' };
    });
    FB.charts.bar($('cal-chart'), pts, { goal: c.target ? Math.round(c.target) : null, goalLabel: 'Budget', unit: 'kcal', summary: 'Calories per day for the last ' + calRange + ' days' });
  }

  function renderWeight() {
    const p = FB.profile.load();
    const all = D.weight.all();
    const keys = D.lastKeys(wRange);
    const toU = (kg) => (units === 'imperial' ? r1(kg * LB) : kg);
    const pts = keys.map((k) => ({ label: D.shortLabel(k, wRange > 31 ? 30 : wRange), value: all[k] != null ? toU(all[k]) : null }));
    const goal = Number(p.goalWeightKg) > 0 ? toU(Number(p.goalWeightKg)) : null;
    FB.charts.line($('w-chart'), pts, { goal, goalLabel: 'Goal ' + (goal != null ? goal + (units === 'imperial' ? ' lb' : ' kg') : ''), unit: units === 'imperial' ? 'lb' : 'kg', connect: true, fmt: (v) => v.toFixed(1), labelEvery: Math.ceil(wRange / 6), summary: 'Weight over the last ' + wRange + ' days' });
    const sorted = Object.keys(all).sort();
    const inRange = sorted.filter((k) => k >= keys[0]);
    let sum = '';
    if (inRange.length >= 2) {
      const ch = all[inRange[inRange.length - 1]] - all[inRange[0]];
      sum = (Math.abs(ch) < 0.05 ? 'Steady' : (ch < 0 ? 'Down ' : 'Up ') + showW(Math.abs(ch))) + ' over this period.';
    } else if (!sorted.length) sum = 'Log your weight to see your trend.';
    if (goal != null && sorted.length) {
      const last = all[sorted[sorted.length - 1]];
      const diff = last - Number(p.goalWeightKg);
      sum += Math.abs(diff) < 0.25 ? ' You are at your goal.' : ' ' + showW(Math.abs(diff)) + ' to your goal.';
    } else if (sorted.length) sum += ' Add a goal weight above to see your goal line.';
    $('w-summary').textContent = sum.trim();
    const list = $('w-list');
    list.innerHTML = '';
    sorted.slice(-5).reverse().forEach((k) => {
      const li = document.createElement('li');
      li.innerHTML = '<span style="flex:1">' + D.keyToDate(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + '</span><strong>' + showW(all[k]) + '</strong>';
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn ghost sm'; del.textContent = 'Remove';
      del.addEventListener('click', () => { D.weight.remove(k); FB.app.changed(); });
      li.append(del);
      list.append(li);
    });
  }

  function renderAll() { renderBody(); FB.mealLog.render(); renderCalChart(); renderWeight(); }

  // ---------- Wire up ----------
  document.querySelectorAll('[data-units]').forEach((b) => b.addEventListener('click', () => {
    const p = readForm();
    setUnits(b.dataset.units);
    p.units = units;
    fillForm(p);
    renderWeight();
  }));
  document.querySelectorAll('[data-cal-range]').forEach((b) => b.addEventListener('click', () => {
    calRange = Number(b.dataset.calRange);
    document.querySelectorAll('[data-cal-range]').forEach((x) => x.classList.toggle('on', x === b));
    renderCalChart();
  }));
  document.querySelectorAll('[data-w-range]').forEach((b) => b.addEventListener('click', () => {
    wRange = Number(b.dataset.wRange);
    document.querySelectorAll('[data-w-range]').forEach((x) => x.classList.toggle('on', x === b));
    renderWeight();
  }));

  $('profile-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const p = readForm();
    FB.profile.save(p);
    if (Number(p.weightKg) > 0) D.weight.set(p.weightKg);
    FB.ui.toast('Saved.');
    FB.app.changed();
  });

  $('w-date').value = FB.store.dayKey();
  $('w-date').max = FB.store.dayKey();
  $('w-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = Number($('w-val').value);
    const kg = units === 'imperial' ? v / LB : v;
    const k = $('w-date').value || FB.store.dayKey();
    if (!D.weight.set(kg, k)) { FB.ui.toast('Enter a weight between 20 and 350 kg.'); return; }
    // Keep the profile weight in step with the newest entry.
    const latest = D.weight.latest();
    if (latest && latest.date === k) { const p = FB.profile.load(); p.weightKg = r1(kg); FB.profile.save(p); }
    $('w-val').value = '';
    FB.ui.toast('Weight logged.');
    FB.app.changed();
  });

  window.addEventListener('fitbite:changed', () => { fillForm(FB.profile.load()); renderAll(); });

  fillForm(FB.profile.load());
  renderAll();
})();
