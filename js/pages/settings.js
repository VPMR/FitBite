(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const $ = (id) => document.getElementById(id);
  let deferredPrompt = null;

  function renderTheme() {
    const t = D.prefs.get().theme || 'light';
    document.querySelectorAll('[data-theme]').forEach((b) => b.classList.toggle('on', b.dataset.theme === t));
  }
  document.querySelectorAll('#theme [data-theme]').forEach((b) => b.addEventListener('click', () => { FB.ui.setTheme(b.dataset.theme); renderTheme(); }));

  const pr = D.prefs.get();
  const petLabel = document.querySelector('label[for="pet-name"]');
  if (petLabel) petLabel.textContent = 'Companion\'s name (' + D.pet.companionOf(D.pet.kind()).title + ')';
  $('pet-name').value = D.pet.nameOf(D.pet.kind());
  $('pet-name').addEventListener('change', () => { $('pet-name').value = D.pet.rename($('pet-name').value); FB.ui.toast('Saved.'); });
  $('ask-hunger').checked = pr.askHunger !== false;
  $('ask-hunger').addEventListener('change', () => D.prefs.set({ askHunger: $('ask-hunger').checked }));

  function renderDiets() {
    const host = $('diets');
    host.innerHTML = '';
    const diet = D.prefs.get().diet || [];
    ['veg', 'vegan', 'highProtein', 'lowSugar', 'budget'].forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip'; b.textContent = FB.ui.dietLabel(k);
      b.setAttribute('aria-pressed', String(diet.includes(k)));
      b.addEventListener('click', () => {
        let d = D.prefs.get().diet || [];
        d = d.includes(k) ? d.filter((x) => x !== k) : d.concat(k);
        if (k === 'vegan' && d.includes('vegan') && !d.includes('veg')) d.push('veg');
        if (k === 'veg' && !d.includes('veg')) d = d.filter((x) => x !== 'vegan');
        D.prefs.set({ diet: d });
        renderDiets();
      });
      host.append(b);
    });
  }

  // ---------- Backup ----------
  $('export').addEventListener('click', () => {
    FB.data.backup.download();
    FB.ui.toast('Backup downloaded.');
    renderStorage();
  });

  // ---------- Storage used (browsers allow about 5 MB per site) ----------
  const KEY_LABEL = { 'food:log': 'Meals', 'water:log': 'Water', swaps: 'Saved swaps', 'craving:journal': 'Craving journal', wallet: 'Credit', 'weight:log': 'Weight',
    plan: 'Meal plan', 'sleep:log': 'Sleep', 'steps:log': 'Steps', 'checkin:log': 'Check-ins', 'food:notes': 'Meal notes', 'food:favs': 'Favourite foods', prefs: 'Settings', profile: 'Body details' };
  function kb(b) { return b < 1024 ? b + ' bytes' : (b / 1024 < 100 ? (b / 1024).toFixed(1) : Math.round(b / 1024)) + ' KB'; }
  function renderStorage() {
    const u = FB.store.usage();
    const LIMIT = 5 * 1024 * 1024;
    const pct = Math.min(100, (u.total / LIMIT) * 100);
    $('storage-bar').style.width = pct.toFixed(1) + '%';
    $('storage-bar').parentElement.classList.toggle('over', pct > 80);
    $('storage-sum').textContent = 'FitBite uses ' + kb(u.total) + ' of about 5 MB in this browser (' + kb(u.profile) + ' for this profile).';
    const top = u.keys.slice(0, 4).map((k) => (KEY_LABEL[k.key] || k.key) + ' ' + kb(k.bytes));
    $('storage-top').textContent = top.length ? 'Largest: ' + top.join(', ') + '.' : '';
    const last = FB.data.backup.last();
    $('backup-last').textContent = last ? 'Last backup: ' + new Date(last).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) + '.' : 'No backup downloaded yet from this browser.';
  }
  renderStorage();
  let armed = false;
  $('import').addEventListener('click', async () => {
    const f = $('import-file').files[0];
    if (!f) { $('import-status').textContent = 'Choose a backup file first.'; return; }
    const mode = $('import-mode').value;
    if (mode === 'replace' && !armed) {
      armed = true;
      $('import').textContent = 'Tap again to replace';
      $('import-status').textContent = 'This replaces all of this profile\'s data with the backup. Download a backup first if you are unsure.';
      setTimeout(() => { armed = false; $('import').textContent = 'Restore'; }, 4000);
      return;
    }
    armed = false;
    $('import').textContent = 'Restore';
    try {
      if (f.size > 5 * 1024 * 1024) throw new Error('That file is too large to be a FitBite backup.');
      const obj = JSON.parse(await f.text());
      const n = FB.data.backup.importProfile(obj, mode);
      $('import-status').textContent = 'Restored ' + n + ' sections' + (obj.profile && obj.profile.name ? ' from ' + obj.profile.name + '\'s backup' : '') + '.';
      renderStorage();
      FB.ui.toast('Backup restored.');
      FB.app.changed();
      renderTheme(); renderDiets(); renderPlace();
    } catch (e) {
      $('import-status').textContent = e instanceof SyntaxError ? 'That file is not valid JSON.' : e.message;
    }
  });

  // ---------- Install / offline ----------
  function renderInstall() {
    const standalone = window.matchMedia && matchMedia('(display-mode: standalone)').matches;
    let tip;
    if (standalone) tip = 'FitBite is running as an installed app. It works offline; AI features need the server and an internet connection.';
    else if (location.protocol === 'file:') tip = 'Offline mode and installing need FitBite to run through its server. Double-click Start-FitBite.bat, then open this page again. (Opening index.html directly still works, just without install.)';
    else tip = 'FitBite works offline once you have opened it here. To install it like an app, use the button below, or your browser\'s menu ("Install app" or "Add to Home screen"). On a phone, use the QR code in "Use FitBite on your phone".';
    $('install-tip').textContent = tip;
    $('install').classList.toggle('hidden', !deferredPrompt);
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; renderInstall(); });
  $('install').addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try { await deferredPrompt.userChoice; } catch (e) { /* ignore */ }
    deferredPrompt = null;
    renderInstall();
  });

  function renderPlace() {
    const pl = D.prefs.get().weather;
    $('wx-place').textContent = pl ? 'Weather is checked for ' + (pl.place || 'your saved location') + ' (about ' + pl.lat + ', ' + pl.lon + ').' : 'No location saved. The water goal uses your manual weather setting.';
  }
  $('wx-clear').addEventListener('click', () => { FB.app.weather.clear(); renderPlace(); FB.ui.toast('Location forgotten.'); });

  // ---------- Phone access (QR code to phone.html on this PC's Wi-Fi address) ----------
  async function renderPhone() {
    const card = $('phone-card');
    const onPc = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
    if (location.protocol === 'file:' || !onPc || !(FB.config && FB.config.provider === 'ai')) { card.classList.add('hidden'); return; }
    let j = null;
    try { j = await (await fetch('/api/phone')).json(); } catch (e) { j = null; }
    if (!j || !j.lan) {
      $('phone-qr').innerHTML = '<div class="sync-qr-off small muted">Phone access off</div>';
      $('phone-status').textContent = 'Phone access is off. Remove FITBITE_LAN=0 from .env (if you set it) and start FitBite again with Start-FitBite.bat.';
      return;
    }
    if (!j.setupUrls || !j.setupUrls.length) {
      $('phone-qr').innerHTML = '<div class="sync-qr-off small muted">No Wi-Fi address</div>';
      $('phone-status').textContent = 'This PC has no Wi-Fi address right now. Connect to Wi-Fi and start FitBite again.';
      return;
    }
    $('phone-qr').innerHTML = FB.ui.qrSvg(j.setupUrls[0]);
    $('phone-status').innerHTML = 'Or type <code>' + FB.ui.esc(j.setupUrls[0]) + '</code> on your phone. Windows may ask to allow Node.js on private networks the first time: allow it.';
    $('phone-fp').textContent = j.fingerprint ? 'Certificate fingerprint begins ' + j.fingerprint.slice(0, 23) + '.' : '';
  }

  renderTheme();
  renderDiets();
  renderInstall();
  renderPlace();
  renderPhone();
})();
