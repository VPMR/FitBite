(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const $ = (id) => document.getElementById(id);
  const FACTOR = FB.agent.WATER_FACTOR;
  const NAME = { water: 'Water', sparkling: 'Sparkling water', tea: 'Tea', coffee: 'Coffee', milk: 'Milk', juice: 'Juice', sports: 'Sports drink', soda: 'Soda' };

  let goalMl = D.water.goalFor();
  let range = 7;

  const logs = () => D.water.log();
  const settings = () => FB.app.reminders.settings();
  const today = () => logs()[FB.store.dayKey()] || [];
  const total = (entries) => entries.reduce((s, e) => s + e.effective, 0);

  async function computeGoal() {
    const r = await FB.app.computeWaterGoal();
    goalMl = r.goalMl;
    $('goal-why').textContent = 'Recommended: ' + FB.ui.fmt(r.recommended) + ' ml. ' + r.explanation + (r.override ? ' You are using your own goal.' : '');
    renderWeather(r);
  }

  function renderWeather(r) {
    const auto = $('w-climate').value === 'auto';
    $('wx-box').classList.toggle('hidden', !auto);
    const tag = $('wx-tag');
    if (r && r.weather) {
      tag.textContent = Math.round(r.weather.tempMaxC) + ' C today' + (r.weatherMl ? ' · +' + r.weatherMl + ' ml' : '');
      tag.classList.remove('hidden');
    } else tag.classList.add('hidden');
    if (!auto) return;
    const pl = FB.app.weather.place();
    if (!pl) $('wx-line').innerHTML = 'Set your location to raise your goal on hot or humid days. Until then FitBite assumes mild weather.';
    else if (r && r.weather) $('wx-line').innerHTML = 'Today in <strong>' + FB.ui.esc(pl.place || 'your area') + '</strong>: up to <strong>' + Math.round(r.weather.tempMaxC) + ' C</strong>' +
      (r.weather.humidity != null ? ', humidity around <strong>' + Math.round(r.weather.humidity) + '%</strong>' : '') + '. ' + (r.weatherMl ? 'Goal raised by ' + r.weatherMl + ' ml.' : 'No extra water needed for the weather.');
    else $('wx-line').innerHTML = 'Could not get today\'s weather for ' + FB.ui.esc(pl.place || 'your location') + ' (offline?). Using mild weather for now.';
  }

  function add(ml, type) {
    ml = Math.round(Number(ml));
    if (!(ml > 0 && ml <= 3000)) { FB.ui.toast('Enter an amount between 10 and 3000 ml.'); return; }
    type = type || $('drink').value;
    const before = total(today());
    FB.agent.logWater(ml, type);
    if (before < goalMl && total(today()) >= goalMl) FB.ui.toast('Daily water goal reached. Your plant says thanks.');
    FB.app.changed();
  }

  function remove(id) {
    const all = logs();
    const key = FB.store.dayKey();
    all[key] = (all[key] || []).filter((e) => e.id !== id);
    FB.store.set('water:log', all);
    FB.app.changed();
  }

  async function render() {
    const entries = today();
    const done = total(entries);
    const pct = Math.min(1, done / goalMl);
    $('water-loop').innerHTML = FB.ui.loop(pct, { tone: done >= goalMl ? 'done' : '' });
    $('ring-ml').textContent = FB.ui.fmt(done) + ' ml';
    $('ring-goal').textContent = 'of ' + FB.ui.fmt(goalMl) + ' ml';
    $('pct').textContent = Math.round((done / goalMl) * 100) + '%';
    $('streak').textContent = D.streak(D.GOALS.water) + '-day streak';

    const log = $('log');
    log.innerHTML = '';
    if (!entries.length) log.innerHTML = '<li class="empty">Nothing yet. Tap a button to log a drink.</li>';
    entries.slice().reverse().forEach((e) => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="dot" aria-hidden="true"></span>' +
        '<span style="flex:1">' + FB.ui.esc(NAME[e.type] || e.type) + ' · ' + FB.ui.fmt(e.ml) + ' ml' +
        (e.effective !== e.ml ? ' <span class="muted small">(counts ' + FB.ui.fmt(e.effective) + ')</span>' : '') + '</span>' +
        '<span class="muted small">' + FB.ui.time(e.time) + '</span>';
      const del = document.createElement('button');
      del.className = 'btn ghost sm';
      del.type = 'button';
      del.textContent = 'Remove';
      del.setAttribute('aria-label', 'Remove entry');
      del.addEventListener('click', () => remove(e.id));
      li.append(del);
      log.append(li);
    });

    renderChart();

    const tip = await FB.skill.waterTip({
      consumedMl: done, goalMl, hour: new Date().getHours(),
      entries: entries.map((e) => ({ type: e.type, ml: e.ml, time: e.time }))
    });
    FB.ui.coach($('coach'), tip.message, tip);
  }

  function renderChart() {
    const pts = D.lastKeys(range).map((k) => {
      const ml = D.water.total(k);
      const g = D.water.goalFor(k);
      return { label: D.shortLabel(k, range), value: ml || null, state: ml >= g ? 'met' : '', title: D.shortLabel(k, 30) + ': ' + FB.ui.fmt(ml) + ' of ' + FB.ui.fmt(g) + ' ml' };
    });
    FB.charts.bar($('chart'), pts, { goal: goalMl, goalLabel: 'Today\'s goal', unit: 'ml', fmt: (v) => (v / 1000).toFixed(1) + 'L', summary: 'Water per day for the last ' + range + ' days' });
  }

  // ---------- Reminders ----------
  function hourOptions(sel, value) {
    sel.innerHTML = '';
    for (let h = 0; h < 24; h++) {
      const o = document.createElement('option');
      o.value = h;
      o.textContent = new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: 'numeric' });
      sel.append(o);
    }
    sel.value = String(value);
  }
  function renderReminderStatus() {
    const s = settings();
    const mins = Number(s.remindMins) || 0;
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    $('notif-allow').classList.toggle('hidden', perm !== 'default');
    let msg = !mins ? 'Reminders are off.' : 'Every ' + mins + ' minutes, except ' + $('q-from').selectedOptions[0].textContent + ' to ' + $('q-to').selectedOptions[0].textContent + '.';
    if (mins && perm === 'denied') msg += ' Notifications are blocked in this browser, so you will see a message on the page instead. You can allow them in the browser\'s site settings.';
    if (mins && perm === 'unsupported') msg += ' This browser cannot show notifications, so you will see a message on the page.';
    if (mins && location.protocol === 'file:') msg += ' Tip: open FitBite through Start-FitBite.bat for the most reliable notifications.';
    $('remind-status').textContent = msg;
  }
  function saveSettings(changes) {
    const s = Object.assign(FB.store.get('water:settings', {}), changes);
    FB.store.set('water:settings', s);
    renderReminderStatus();
  }

  // ---------- Wire up ----------
  document.querySelectorAll('#quick button').forEach((b) => b.addEventListener('click', () => add(b.dataset.ml)));
  $('custom-form').addEventListener('submit', (e) => { e.preventDefault(); add($('custom-ml').value); $('custom-ml').value = ''; });
  $('undo').addEventListener('click', () => { const t = today(); if (t.length) remove(t[t.length - 1].id); });
  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    range = Number(b.dataset.range);
    document.querySelectorAll('[data-range]').forEach((x) => x.classList.toggle('on', x === b));
    renderChart();
  }));

  const p = FB.profile.load();
  $('w-weight').value = p.weightKg || '';
  $('w-activity').value = p.activity || 'light';
  $('w-climate').value = p.climate || 'mild';
  $('w-override').value = FB.store.get('water:settings', {}).override || '';
  $('remind').value = String(settings().remindMins || 0);
  hourOptions($('q-from'), settings().quietFrom);
  hourOptions($('q-to'), settings().quietTo);
  renderReminderStatus();

  ['w-weight', 'w-activity', 'w-climate'].forEach((id) => $(id).addEventListener('change', async () => {
    const prof = FB.profile.load();
    prof.weightKg = $('w-weight').value ? Number($('w-weight').value) : '';
    prof.activity = $('w-activity').value;
    prof.climate = $('w-climate').value;
    FB.profile.save(prof);
    if (id === 'w-weight' && prof.weightKg) D.weight.set(prof.weightKg);
    await computeGoal();
    render();
  }));
  $('w-override').addEventListener('change', async () => {
    saveSettings({ override: $('w-override').value });
    await computeGoal();
    render();
  });

  $('wx-loc').addEventListener('click', async () => {
    $('wx-line').textContent = 'Asking your browser for your location...';
    try { await FB.app.weather.useMyLocation(); await FB.app.weather.today(true); }
    catch (e) { FB.ui.toast(e.message, 5000); }
    await computeGoal(); render();
  });
  $('wx-city-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('wx-city').value.trim();
    if (!name) return;
    $('wx-line').textContent = 'Looking up ' + name + '...';
    try { await FB.app.weather.setCity(name); await FB.app.weather.today(true); $('wx-city').value = ''; }
    catch (err) { FB.ui.toast(err.message && !/abort/i.test(err.message) ? err.message : 'Could not reach the weather service. Check your connection.', 5000); }
    await computeGoal(); render();
  });

  $('remind').addEventListener('change', async () => {
    saveSettings({ remindMins: Number($('remind').value) });
    FB.app.reminders.mark(Date.now());
    if (Number($('remind').value)) await FB.app.reminders.requestPermission();
    renderReminderStatus();
  });
  $('q-from').addEventListener('change', () => saveSettings({ quietFrom: Number($('q-from').value) }));
  $('q-to').addEventListener('change', () => saveSettings({ quietTo: Number($('q-to').value) }));
  $('notif-allow').addEventListener('click', async () => { await FB.app.reminders.requestPermission(); renderReminderStatus(); });
  $('notif-test').addEventListener('click', async () => {
    await FB.app.reminders.requestPermission();
    const left = Math.max(0, goalMl - total(today()));
    FB.app.reminders.notify('Time for water', 'This is a test reminder. ' + FB.ui.fmt(left) + ' ml to go today.');
    renderReminderStatus();
  });

  window.addEventListener('fitbite:changed', () => { goalMl = D.water.goalFor(); render(); });
  render();
  computeGoal().then(render);
})();
