(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const $ = (id) => document.getElementById(id);
  const esc = FB.ui.esc;
  let stRange = 7, slRange = 7;

  function render() {
    const pr = D.prefs.get();
    FB.app.checkinCard($('checkin'));
    const st = D.steps.get() || 0;
    $('s-steps').textContent = FB.ui.fmt(st);
    $('s-steps-bar').style.width = Math.min(100, (st / pr.stepGoal) * 100) + '%';
    $('s-steps-sub').textContent = 'of ' + FB.ui.fmt(pr.stepGoal) + ' · ' + D.streak(D.GOALS.steps) + '-day move streak (steps or 20+ min workout)';
    const sl = D.sleep.get();
    $('s-sleep').textContent = sl ? sl.hours + ' h' : '–';
    $('s-sleep-bar').style.width = sl ? Math.min(100, (sl.hours / pr.sleepGoal) * 100) + '%' : '0';
    $('s-sleep-sub').textContent = 'goal ' + pr.sleepGoal + ' h' + (sl && sl.quality ? ' · quality ' + sl.quality + '/5' : '') + ' · ' + D.streak(D.GOALS.sleep) + '-night streak';

    const steps = D.steps.all();
    FB.charts.bar($('steps-chart'), D.lastKeys(stRange).map((k) => ({ label: D.shortLabel(k, stRange), value: steps[k] || null, state: steps[k] >= pr.stepGoal ? 'met' : '' })),
      { goal: pr.stepGoal, goalLabel: 'Goal', unit: 'steps', fmt: (v) => (v >= 1000 ? (v / 1000).toFixed(v >= 10000 ? 0 : 1) + 'k' : Math.round(v)), summary: 'Steps per day' });
    const sleep = D.sleep.all();
    FB.charts.bar($('sleep-chart'), D.lastKeys(slRange).map((k) => ({ label: D.shortLabel(k, slRange), value: sleep[k] ? sleep[k].hours : null, state: sleep[k] && sleep[k].hours >= pr.sleepGoal ? 'met' : '' })),
      { goal: pr.sleepGoal, goalLabel: 'Goal', unit: 'hours', fmt: (v) => v.toFixed(1), min: 0, max: Math.max(10, pr.sleepGoal + 1), summary: 'Hours of sleep per night' });

    const ci = D.checkin.all();
    const keys = Object.keys(ci).sort().reverse().slice(0, 7);
    const MOOD = { great: 'Great', ok: 'Okay', low: 'Low' };
    $('ci-list').innerHTML = keys.length ? keys.map((k) => '<li><span style="flex:1"><strong>' + D.keyToDate(k).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }) + '</strong> <span class="tag">' + esc(MOOD[ci[k].mood] || ci[k].mood) + '</span> <span class="small muted">energy ' + esc(ci[k].energy) + '/5</span><div class="small muted">' + esc(ci[k].tip || '') + '</div></span></li>').join('')
      : '<li class="empty">No check-ins yet.</li>';
  }

  $('steps-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = Number($('steps-in').value);
    if (!(n > 0)) return;
    const ok = $('steps-mode').value === 'set' ? D.steps.set(n) : D.steps.add(n);
    if (!ok) { FB.ui.toast('Enter a number of steps up to 100,000.'); return; }
    $('steps-in').value = '';
    FB.app.changed();
  });
  document.querySelectorAll('[data-steps]').forEach((b) => b.addEventListener('click', () => { D.steps.add(Number(b.dataset.steps)); FB.app.changed(); }));

  $('sleep-date').value = FB.store.dayKey();
  $('sleep-date').max = FB.store.dayKey();
  $('sleep-form').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!D.sleep.set($('sleep-h').value, $('sleep-q').value, $('sleep-date').value || undefined)) { FB.ui.toast('Enter hours between 0.5 and 16.'); return; }
    $('sleep-h').value = ''; $('sleep-q').value = '';
    FB.ui.toast('Sleep saved.');
    FB.app.changed();
  });

  const pr = D.prefs.get();
  $('g-steps').value = pr.stepGoal;
  $('g-sleep').value = pr.sleepGoal;
  $('g-steps').addEventListener('change', () => { const v = Number($('g-steps').value); if (v >= 1000 && v <= 40000) { D.prefs.set({ stepGoal: v }); FB.app.changed(); } });
  $('g-sleep').addEventListener('change', () => { const v = Number($('g-sleep').value); if (v >= 4 && v <= 12) { D.prefs.set({ sleepGoal: v }); FB.app.changed(); } });

  document.querySelectorAll('[data-st-range]').forEach((b) => b.addEventListener('click', () => { stRange = Number(b.dataset.stRange); document.querySelectorAll('[data-st-range]').forEach((x) => x.classList.toggle('on', x === b)); render(); }));
  document.querySelectorAll('[data-sl-range]').forEach((b) => b.addEventListener('click', () => { slRange = Number(b.dataset.slRange); document.querySelectorAll('[data-sl-range]').forEach((x) => x.classList.toggle('on', x === b)); render(); }));

  // ---------- Workouts ----------
  const WT = D.workouts.TYPES;
  $('wo-type').innerHTML = Object.keys(WT).map((k) => '<option value="' + k + '">' + esc(WT[k].label) + '</option>').join('');
  $('wo-type').value = D.prefs.get().lastWorkout && WT[D.prefs.get().lastWorkout] ? D.prefs.get().lastWorkout : 'walk';
  function updateEstimate() {
    const min = Number($('wo-min').value);
    const est = min > 0 ? D.workouts.estimate($('wo-type').value, min) : null;
    $('wo-kcal').placeholder = est != null ? 'About ' + est : 'Worked out for you';
    $('wo-est').textContent = est != null && !$('wo-kcal').value ? 'About ' + FB.ui.fmt(est) + ' kcal for your weight.' : '';
  }
  ['wo-type', 'wo-min', 'wo-kcal'].forEach((id) => $(id).addEventListener('input', updateEstimate));
  $('wo-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const type = $('wo-type').value;
    const kcal = $('wo-kcal').value === '' ? null : Number($('wo-kcal').value);
    const entry = D.workouts.add(type, $('wo-min').value, kcal);
    if (!entry) { FB.ui.toast('Enter minutes between 1 and 600, and calories up to 3,000.'); return; }
    D.prefs.set({ lastWorkout: type });
    $('wo-min').value = ''; $('wo-kcal').value = '';
    updateEstimate();
    FB.ui.toast('Logged ' + entry.minutes + ' min ' + WT[type].label.toLowerCase() + ', about ' + FB.ui.fmt(entry.kcal) + ' kcal.');
    FB.app.changed();
  });
  function renderWorkouts() {
    const list = D.workouts.day();
    const b = D.workouts.burn();
    const host = $('wo-list');
    host.innerHTML = list.length ? '' : '<li class="empty">No workouts logged today.</li>';
    list.forEach((w) => {
      const li = document.createElement('li');
      const skipped = D.steps.get() != null && (WT[w.type] || {}).steps;
      li.innerHTML = '<span style="flex:1"><strong>' + esc((WT[w.type] || WT.other).label) + '</strong> <span class="muted small">' + FB.ui.fmt(w.minutes) + ' min · ' + FB.ui.fmt(w.kcal) + ' kcal' +
        (skipped ? ' (already in your steps)' : '') + '</span></span><span class="muted small">' + FB.ui.time(w.time) + '</span>';
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn ghost sm'; del.textContent = 'Remove';
      del.setAttribute('aria-label', 'Remove ' + (WT[w.type] || WT.other).label);
      del.addEventListener('click', () => { D.workouts.remove(w.id); FB.app.changed(); });
      li.append(del);
      host.append(li);
    });
    if (list.length) host.insertAdjacentHTML('beforeend', '<li class="small"><span style="flex:1"><strong>Today: ' + FB.ui.fmt(b.minutes) + ' min, ' + FB.ui.fmt(b.counted) + ' kcal added to your budget</strong></span></li>');
  }
  updateEstimate();

  // ---------- Phone step sync (QR code) ----------
  const sync = FB.app.stepSync;
  let phoneLink = null;

  const qrSvg = FB.ui.qrSvg;

  function ago(iso) {
    const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + ' min ago';
    const h = Math.round(m / 60);
    if (h < 24) return h + ' h ago';
    const d = Math.round(h / 24);
    return d + ' day' + (d === 1 ? '' : 's') + ' ago';
  }

  function renderSyncStatus() {
    const syn = D.steps.synced();
    const last = Object.keys(syn).sort((a, b) => (syn[a].at < syn[b].at ? -1 : syn[a].at > syn[b].at ? 1 : a < b ? -1 : 1)).pop();
    const today = syn[FB.store.dayKey()];
    let html;
    if (!last) html = '<span class="tag">Not linked yet</span> <span class="muted">Nothing has come from a phone yet.</span>';
    else {
      const e = syn[last];
      html = '<span class="tag green">Linked</span> <span class="muted">Last sync ' + esc(ago(e.at)) + ' from ' + esc(e.source) + ': ' + FB.ui.fmt(e.steps) + ' steps for ' +
        (last === FB.store.dayKey() ? 'today' : esc(D.keyToDate(last).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))) + '.</span>';
      if (!today) html += ' <span class="muted">No steps from the phone for today yet.</span>';
    }
    $('sync-status').innerHTML = html;
  }

  async function setupSync() {
    renderSyncStatus();
    const box = $('sync-qr');
    const buttons = ['sync-now', 'sync-copy', 'sync-reset'];
    if (!sync.available()) {
      box.innerHTML = '<div class="sync-qr-off small muted">QR code unavailable</div>';
      $('sync-status').innerHTML = '<span class="tag warn">Server needed</span> <span class="muted">Phone sync works when FitBite is started with Start-FitBite.bat (or npm start) and opened at http://localhost:8787. Until then you can type steps above.</span>';
      buttons.forEach((id) => { $(id).disabled = true; });
      return;
    }
    try { phoneLink = await sync.phoneUrl(); } catch (e) { phoneLink = null; }
    if (!phoneLink) {
      box.innerHTML = '<div class="sync-qr-off small muted">No Wi-Fi address</div>';
      $('sync-status').insertAdjacentHTML('beforeend', '<div class="muted" style="margin-top:6px">This PC has no Wi-Fi or network address right now, so a phone cannot reach it. Connect to Wi-Fi and reload this page.</div>');
      $('sync-copy').disabled = true;
      return;
    }
    box.innerHTML = qrSvg(phoneLink);
  }

  $('sync-now').addEventListener('click', async (e) => {
    e.target.disabled = true;
    const n = await sync.pull();
    e.target.disabled = false;
    if (!n) FB.ui.toast(sync.lastPull ? 'No new steps from your phone yet.' : 'Could not reach the FitBite server.');
    renderSyncStatus();
  });
  $('sync-copy').addEventListener('click', async () => {
    if (!phoneLink) return;
    try { await navigator.clipboard.writeText(phoneLink); FB.ui.toast('Phone link copied. Send it to your phone and open it there.'); }
    catch (e) { FB.ui.modal('<h2>Phone link</h2><p class="small muted">Open this on your phone (same Wi-Fi as this PC):</p><p><code style="word-break:break-all">' + esc(phoneLink) + '</code></p>', 'Phone link'); }
  });
  $('sync-reset').addEventListener('click', async () => {
    await sync.reset();
    await setupSync();
    FB.ui.toast('New code made. The old QR code and any phone shortcut using it no longer work.');
  });
  // The first pull registers this profile's code with the server, so the phone page recognises it.
  if (sync.available()) { sync.code(true); sync.pull().then(renderSyncStatus); }
  setupSync();

  window.addEventListener('fitbite:changed', () => { render(); renderWorkouts(); renderSyncStatus(); });
  render();
  renderWorkouts();
})();
