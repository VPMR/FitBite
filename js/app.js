/*
 * Shared runtime on every page: offline support (service worker), water reminders,
 * the weather-aware water goal, and "new badge" toasts.
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  if (!FB.users.active() || FB.isProfilesPage) { registerSW(); return; }
  const D = FB.data;

  // ---------- Offline app (PWA) ----------
  function registerSW() {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => { /* offline support is optional */ }); });
  }
  registerSW();

  // ---------- Weather (Open-Meteo, free, no key) ----------
  const TIMEOUT = 8000;
  function fetchJSON(url) {
    const ctrl = 'AbortController' in window ? new AbortController() : null;
    const t = setTimeout(() => ctrl && ctrl.abort(), TIMEOUT);
    return fetch(url, ctrl ? { signal: ctrl.signal } : {}).then((r) => { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  const weather = {
    /** Saved place: { lat, lon, place } from geolocation or a city search. */
    place: () => D.prefs.get().weather,
    cached() { const c = FB.store.get('weather:cache', null); return c && c.date === FB.store.dayKey() ? c : null; },
    /** Today's forecast for the saved place. Resolves to null if there is no place or the request fails. */
    async today(force) {
      const pl = weather.place();
      if (!pl || pl.lat == null) return null;
      const c = weather.cached();
      if (c && !force && c.lat === pl.lat && c.lon === pl.lon) return c;
      try {
        const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + pl.lat + '&longitude=' + pl.lon +
          '&daily=temperature_2m_max,relative_humidity_2m_max,relative_humidity_2m_mean&current=temperature_2m,relative_humidity_2m&timezone=auto&forecast_days=1';
        const j = await fetchJSON(url);
        const d = j.daily || {};
        const out = {
          date: FB.store.dayKey(), lat: pl.lat, lon: pl.lon, place: pl.place || '',
          tempMaxC: Array.isArray(d.temperature_2m_max) ? d.temperature_2m_max[0] : null,
          humidity: Array.isArray(d.relative_humidity_2m_mean) && d.relative_humidity_2m_mean[0] != null ? d.relative_humidity_2m_mean[0]
            : Array.isArray(d.relative_humidity_2m_max) ? d.relative_humidity_2m_max[0] : null,
          nowC: j.current ? j.current.temperature_2m : null
        };
        if (out.tempMaxC == null) return null;
        FB.store.set('weather:cache', out);
        return out;
      } catch (e) {
        return c || null;
      }
    },
    /** Ask the browser for your location (needs your permission). */
    useMyLocation() {
      return new Promise((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error('Location is not available in this browser.'));
        navigator.geolocation.getCurrentPosition((pos) => {
          const lat = Math.round(pos.coords.latitude * 100) / 100, lon = Math.round(pos.coords.longitude * 100) / 100;
          D.prefs.set({ weather: { lat, lon, place: 'your location' } });
          resolve(weather.place());
        }, (err) => reject(new Error(err && err.code === 1 ? 'Location permission was declined. You can type your city instead.' : 'Could not get your location. You can type your city instead.')), { timeout: 10000, maximumAge: 3600000 });
      });
    },
    /** Look up a city with Open-Meteo's geocoder and save it. */
    async setCity(name) {
      const j = await fetchJSON('https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&format=json&name=' + encodeURIComponent(name));
      const r = j.results && j.results[0];
      if (!r) throw new Error('Could not find "' + name + '".');
      D.prefs.set({ weather: { lat: Math.round(r.latitude * 100) / 100, lon: Math.round(r.longitude * 100) / 100, place: r.name + (r.country_code ? ', ' + r.country_code : '') } });
      return weather.place();
    },
    clear() { D.prefs.set({ weather: null }); FB.store.remove('weather:cache'); }
  };

  // ---------- Today's water goal (shared by Home, Water and the agent) ----------
  async function computeWaterGoal(opts) {
    const p = FB.profile.load();
    const input = { weightKg: Number(p.weightKg) || undefined, activity: p.activity, climate: p.climate };
    let wx = null;
    if (p.climate === 'auto') {
      wx = opts && opts.noFetch ? weather.cached() : await weather.today();
      if (wx) input.weather = { tempMaxC: wx.tempMaxC, humidity: wx.humidity, place: wx.place };
      else input.climate = 'mild'; // no forecast available: fall back gracefully
    }
    const r = await FB.skill.waterGoal(input);
    const settings = FB.store.get('water:settings', {});
    const override = Number(settings.override);
    const goalMl = override >= 500 ? override : r.goalMl;
    const goals = FB.store.get('water:goals', {});
    if (goals[FB.store.dayKey()] !== goalMl) { goals[FB.store.dayKey()] = goalMl; FB.store.set('water:goals', goals); }
    return { goalMl, recommended: r.goalMl, explanation: r.explanation, weatherMl: r.weatherMl, weather: wx, override: override >= 500, autoWanted: p.climate === 'auto' };
  }

  // ---------- Water reminders (any open FitBite tab) ----------
  const reminders = {
    settings() { return Object.assign({ remindMins: 0, quietFrom: 22, quietTo: 7 }, FB.store.get('water:settings', {})); },
    inQuietHours(s, d) {
      const h = (d || new Date()).getHours();
      const a = Number(s.quietFrom), b = Number(s.quietTo);
      return a > b ? h >= a || h < b : h >= a && h < b;
    },
    async notify(title, body) {
      let shown = false;
      if ('Notification' in window && Notification.permission === 'granted') {
        try {
          const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
          if (reg && reg.showNotification) { await reg.showNotification(title, { body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'fitbite-water' }); shown = true; }
          else { new Notification(title, { body, icon: 'icons/icon-192.png', tag: 'fitbite-water' }); shown = true; }
        } catch (e) { /* some browsers block page notifications */ }
      }
      FB.ui.toast(body, 6000);
      return shown;
    },
    async requestPermission() {
      if (!('Notification' in window)) return 'unsupported';
      if (Notification.permission !== 'default') return Notification.permission;
      try { return await Notification.requestPermission(); } catch (e) { return 'denied'; }
    },
    tick() {
      const s = reminders.settings();
      const mins = Number(s.remindMins) || 0;
      if (!mins || reminders.inQuietHours(s)) return;
      const now = Date.now();
      let last = 0;
      try { last = Number(localStorage.getItem('fitbite:u:' + FB.users.active().id + ':water:lastRemind')) || 0; } catch (e) { /* ignore */ }
      if (!last) { reminders.mark(now); return; } // start counting from now
      if (now - last < mins * 60000) return;
      reminders.mark(now); // shared across tabs, so only one tab reminds
      const left = D.water.goalFor() - D.water.total();
      if (left <= 0) return;
      reminders.notify('Time for water', 'Have a glass of water. ' + FB.ui.fmt(left) + ' ml to go today.');
    },
    mark(t) { try { localStorage.setItem('fitbite:u:' + FB.users.active().id + ':water:lastRemind', String(t)); } catch (e) { /* ignore */ } }
  };
  setInterval(reminders.tick, 60000);
  setTimeout(reminders.tick, 5000);

  // ---------- Badges ----------
  function checkBadges() {
    const fresh = D.newBadges();
    fresh.forEach((b, i) => setTimeout(() => FB.ui.toast('New badge: ' + b.title + '. ' + b.desc, 5000), 400 + i * 1200));
  }
  window.addEventListener('fitbite:changed', () => setTimeout(checkBadges, 50));
  // Pre-existing data shouldn't flood you with toasts the first time this version runs.
  if (!FB.store.get('badges:seen', null)) { const seen = {}; D.badges().forEach((b) => { if (b.earned) seen[b.id] = new Date().toISOString(); }); FB.store.set('badges:seen', seen); }
  else setTimeout(checkBadges, 1200);

  /** Let pages announce data changes so the pet, badges and other widgets refresh. */
  function changed() { window.dispatchEvent(new CustomEvent('fitbite:changed')); }

  // ---------- Daily check-in card (Home and Habits) ----------
  const MOODS = [['great', 'Great'], ['ok', 'Okay'], ['low', 'Low']];
  function yesterdayStats() {
    const y = D.addDays(FB.store.dayKey(), -1);
    return {
      waterMl: D.water.total(y), waterGoal: D.water.goalFor(y),
      kcal: D.food.totals(D.food.day(y)).kcal, kcalTarget: D.kcalTarget(y),
      steps: D.steps.get(y), stepGoal: D.prefs.get().stepGoal
    };
  }
  function checkinCard(el) {
    if (!el) return;
    const done = D.checkin.get();
    const esc = FB.ui.esc;
    if (done && !el.dataset.editing) {
      el.innerHTML = '<div class="row"><h2 style="margin:0">Daily check-in</h2><span class="tag green">Done</span><span class="spacer"></span><button type="button" class="btn ghost sm" data-edit>Edit</button></div>' +
        '<p class="small muted" style="margin:6px 0 10px">Feeling ' + esc((MOODS.find((m) => m[0] === done.mood) || [0, done.mood])[1].toLowerCase()) + ', energy ' + esc(done.energy) + ' of 5' + (done.sleep ? ', slept ' + esc(done.sleep) + ' h' : '') + '. ' + D.streak(D.GOALS.checkin) + '-day streak.</p>' +
        '<div class="coach"><div><div class="coach-label">Today\'s tip</div><p>' + esc(done.tip || '') + '</p></div></div>';
      el.querySelector('[data-edit]').addEventListener('click', () => { el.dataset.editing = '1'; checkinCard(el); });
      return;
    }
    const sl = D.sleep.get();
    const st = { mood: done ? done.mood : null, energy: done ? done.energy : 3 };
    el.innerHTML = '<h2>Daily check-in</h2><p class="small muted" style="margin-top:-4px">Ten seconds. The coach turns it into one tip for today.</p>' +
      '<div class="field"><label>How do you feel?</label><div class="mood-pick">' + MOODS.map((m) => '<button type="button" class="chip" data-mood="' + m[0] + '" aria-pressed="' + (st.mood === m[0]) + '">' + m[1] + '</button>').join('') + '</div></div>' +
      '<div class="field"><label>Energy</label><div class="scale5">' + [1, 2, 3, 4, 5].map((n) => '<button type="button" data-energy="' + n + '" aria-pressed="' + (st.energy === n) + '" aria-label="Energy ' + n + ' of 5">' + n + '</button>').join('') + '</div></div>' +
      '<div class="field" style="max-width:220px"><label for="ci-sleep">Hours slept last night</label><input id="ci-sleep" type="number" min="0" max="16" step="0.25" value="' + (sl ? sl.hours : '') + '" placeholder="e.g. 7"></div>' +
      '<button type="button" class="btn" data-submit>Check in</button>';
    el.querySelectorAll('[data-mood]').forEach((b) => b.addEventListener('click', () => { st.mood = b.dataset.mood; el.querySelectorAll('[data-mood]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }));
    el.querySelectorAll('[data-energy]').forEach((b) => b.addEventListener('click', () => { st.energy = Number(b.dataset.energy); el.querySelectorAll('[data-energy]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); }));
    el.querySelector('[data-submit]').addEventListener('click', async (e) => {
      if (!st.mood) { FB.ui.toast('Pick how you feel first.'); return; }
      e.target.disabled = true;
      const hours = Number(el.querySelector('#ci-sleep').value);
      if (hours > 0) D.sleep.set(hours, null);
      const r = await FB.skill.dailyCheckin({ mood: st.mood, energy: st.energy, sleepHours: hours > 0 ? hours : null, yesterday: yesterdayStats(), streak: D.streak(D.GOALS.checkin) + 1 });
      D.checkin.save({ mood: st.mood, energy: st.energy, sleep: hours > 0 ? hours : null, tip: r.tip, focus: r.focus });
      delete el.dataset.editing;
      changed();
    });
  }

  // ---------- Storage full: tell the person instead of losing entries silently ----------
  let storageWarned = false;
  window.addEventListener('fitbite:storage-error', (e) => {
    if (storageWarned) return;
    storageWarned = true;
    const full = e.detail && e.detail.full;
    FB.ui.notice('storage', full
      ? 'This browser\'s storage for FitBite is full, so your last change was not saved. Download a backup, then check Settings > Storage.'
      : 'This browser would not let FitBite save your last change (private mode or blocked storage).',
    full ? [{ label: 'Download backup', primary: true, onClick: () => D.backup.download() }, { label: 'Settings', onClick: () => { location.href = 'settings.html'; } }] : []);
  });

  // ---------- Backup reminder: all data lives in this browser only ----------
  function backupReminder() {
    const u = FB.users.active();
    const today = FB.store.dayKey();
    if (!u || FB.store.get('backup:remindedOn', null) === today || /settings\.html$/.test(location.pathname)) return;
    const DAY = 86400000;
    const since = (t) => Math.floor((Date.now() - new Date(t).getTime()) / DAY);
    const last = D.backup.last();
    const age = since(last || u.createdAt || Date.now());
    if (age < 7 || FB.store.usage().profile < 2048) return; // nothing much to lose yet
    FB.store.set('backup:remindedOn', today);
    FB.ui.notice('backup', (last ? 'Your last FitBite backup was ' + age + ' days ago.' : 'You have not backed up FitBite yet.') +
      ' Everything lives only in this browser, so clearing browser data would erase it.',
    [{ label: 'Download backup', primary: true, onClick: () => { D.backup.download(); FB.ui.toast('Backup downloaded.'); } }]);
  }
  setTimeout(backupReminder, 2500);

  // ---------- Phone step sync ----------
  // The phone sends steps to the FitBite server (see sync.html); every open page pulls them in.
  const stepSync = {
    /** True when the page was opened through the FitBite server (Start-FitBite.bat), which holds synced steps. */
    // Only on the PC itself: a phone using FitBite over Wi-Fi has its own data and sends steps from sync.html.
    available: () => /^https?:$/.test(location.protocol) && !!(FB.config && FB.config.provider === 'ai') && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname),
    /** This profile's random sync code; made the first time it is needed. */
    code(create) {
      let c = D.prefs.get().syncCode;
      if (!c && create) {
        const a = new Uint8Array(15);
        (window.crypto || window.msCrypto).getRandomValues(a);
        c = Array.from(a, (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'[b % 56]).join('') + 'x' + Date.now().toString(36).slice(-4);
        D.prefs.set({ syncCode: c });
      }
      return c || null;
    },
    async post(path, body) {
      const r = await fetch('/api/sync/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || 'Sync failed (' + r.status + ')');
      return j;
    },
    lastPull: null,
    /** Fetch steps the phone sent and apply them. Resolves to the number of days updated. */
    async pull() {
      const code = stepSync.code(false);
      if (!code || !stepSync.available()) return 0;
      try {
        const j = await stepSync.post('pull', { code, name: FB.users.active().name });
        stepSync.lastPull = { at: Date.now(), lastPush: j.lastPush };
        const n = D.steps.applySynced(j.steps);
        if (n) { changed(); FB.ui.toast('Synced steps from your phone for ' + n + ' day' + (n === 1 ? '' : 's') + '.'); }
        return n;
      } catch (e) { return 0; }
    },
    /** The address a phone on the same Wi-Fi uses, or null if the PC has none. */
    async phoneUrl() {
      const r = await fetch('/api/sync/info');
      const j = await r.json();
      if (!j.urls || !j.urls.length) return null;
      return j.urls[0] + '/sync.html#' + stepSync.code(true);
    },
    /** Make a new code so the old QR code stops working. */
    async reset() {
      const old = stepSync.code(false);
      if (old && stepSync.available()) { try { await stepSync.post('forget', { code: old }); } catch (e) { /* ignore */ } }
      D.prefs.set({ syncCode: null });
      return stepSync.code(true);
    }
  };
  if (stepSync.available()) {
    if (stepSync.code(false)) setTimeout(stepSync.pull, 800);
    setInterval(() => { if (!document.hidden) stepSync.pull(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) stepSync.pull(); });
  }

  FB.app = { weather, computeWaterGoal, reminders, changed, checkinCard, stepSync };
})();
