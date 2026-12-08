/* FitBite storage helpers: everything lives in the browser's localStorage, separated per profile. */
(function () {
  'use strict';
  const FB = (window.FitBite = window.FitBite || {});
  const ROOT = 'fitbite:';
  const USERS_KEY = ROOT + 'users';
  const ACTIVE_KEY = ROOT + 'activeUser';
  // Keys from before profiles existed; moved into the first profile automatically.
  const LEGACY_KEYS = ['profile', 'swaps', 'water:log', 'water:settings', 'water:goals', 'food:log'];

  function pad(n) { return String(n).padStart(2, '0'); }
  function readJSON(k, fallback) {
    try { const raw = localStorage.getItem(k); return raw == null ? fallback : JSON.parse(raw); } catch (e) {
      console.warn('[FitBite] could not read ' + k, e);
      return fallback;
    }
  }
  /** Returns false when the browser refused to save (storage full or blocked) and tells the page. */
  function writeJSON(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) {
      const full = e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014);
      console.warn('[FitBite] could not save ' + k, e);
      try { window.dispatchEvent(new CustomEvent('fitbite:storage-error', { detail: { key: k, full } })); } catch (e2) { /* old browser */ }
      return false;
    }
  }
  /*
   * The profile list and the active profile are read on every save and load, so they are kept in
   * memory for this page and refreshed when another tab changes them.
   */
  let usersCache = null;
  let activeCache;
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key === USERS_KEY) usersCache = null;
    if (e.key === null || e.key === ACTIVE_KEY) activeCache = undefined;
  });
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  const userPrefix = (id) => ROOT + 'u:' + id + ':';

  /*
   * App users ("Who's using FitBite?" profiles). Each user's data is stored under its own
   * key prefix, so water, food, body details and saved swaps never mix.
   * Guess for v1: profiles live only in this browser's localStorage (no accounts, no sync, no PIN).
   */
  FB.users = {
    COLORS: ['#8a3220', '#2f4b9a', '#9a6a00', '#276b43', '#a8213c', '#4a5068'],
    list() {
      if (!usersCache) usersCache = readJSON(USERS_KEY, []);
      return usersCache.slice();
    },
    get(id) { return FB.users.list().find((u) => u.id === id) || null; },
    active() {
      if (activeCache === undefined) {
        try { activeCache = localStorage.getItem(ACTIVE_KEY); } catch (e) { activeCache = null; }
      }
      return activeCache ? FB.users.get(activeCache) : null;
    },
    setActive(id) { activeCache = undefined; try { localStorage.setItem(ACTIVE_KEY, id); } catch (e) { console.warn('[FitBite] could not switch profile', e); } },
    signOut() { activeCache = undefined; try { localStorage.removeItem(ACTIVE_KEY); } catch (e) { /* storage blocked */ } },
    create(name, color) {
      const list = FB.users.list();
      const user = { id: uid(), name: String(name).trim().slice(0, 24), color: color || FB.users.COLORS[list.length % FB.users.COLORS.length], createdAt: new Date().toISOString() };
      list.push(user);
      usersCache = null;
      writeJSON(USERS_KEY, list);
      return user;
    },
    update(id, changes) {
      const list = FB.users.list().map((u) => (u.id === id ? Object.assign({}, u, changes) : u));
      usersCache = null;
      writeJSON(USERS_KEY, list);
    },
    remove(id) {
      const list = FB.users.list().filter((u) => u.id !== id);
      usersCache = null;
      writeJSON(USERS_KEY, list);
      activeCache = undefined;
      const prefix = userPrefix(id);
      try {
        Object.keys(localStorage).filter((k) => k.startsWith(prefix)).forEach((k) => localStorage.removeItem(k));
        if (localStorage.getItem(ACTIVE_KEY) === id) localStorage.removeItem(ACTIVE_KEY);
      } catch (e) { /* ignore */ }
    },
    initials(name) {
      const parts = String(name || '?').trim().split(/\s+/);
      return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
    }
  };

  // One-time move of data saved before profiles existed into a profile called "Me".
  (function migrate() {
    try {
      if (FB.users.list().length) return;
      const found = LEGACY_KEYS.filter((k) => localStorage.getItem(ROOT + k) != null);
      if (!found.length) return;
      const me = FB.users.create('Me');
      found.forEach((k) => {
        localStorage.setItem(userPrefix(me.id) + k, localStorage.getItem(ROOT + k));
        localStorage.removeItem(ROOT + k);
      });
      FB.users.setActive(me.id);
    } catch (e) { /* ignore */ }
  })();

  // Every page except the profile picker needs someone signed in.
  const page = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
  FB.isProfilesPage = page === 'profiles.html';
  if (!FB.isProfilesPage && !FB.users.active()) {
    location.replace('profiles.html?next=' + encodeURIComponent(page + location.search));
  }

  /** Per-user storage. Reads and writes go to the active profile only. */
  FB.store = {
    get(key, fallback) {
      const u = FB.users.active();
      return u ? readJSON(userPrefix(u.id) + key, fallback) : fallback;
    },
    set(key, value) {
      const u = FB.users.active();
      return u ? writeJSON(userPrefix(u.id) + key, value) : false;
    },
    /** How much browser storage FitBite uses: { total, profile, keys: [{ key, bytes }] } in bytes (UTF-16, as browsers count). */
    usage() {
      const u = FB.users.active();
      const prefix = u ? userPrefix(u.id) : null;
      let total = 0, profile = 0;
      const keys = [];
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k || !k.startsWith(ROOT)) continue;
          const bytes = (k.length + (localStorage.getItem(k) || '').length) * 2;
          total += bytes;
          if (prefix && k.startsWith(prefix)) { profile += bytes; keys.push({ key: k.slice(prefix.length), bytes }); }
        }
      } catch (e) { /* storage blocked */ }
      keys.sort((a, b) => b.bytes - a.bytes);
      return { total, profile, keys };
    },
    remove(key) {
      const u = FB.users.active();
      try { if (u) localStorage.removeItem(userPrefix(u.id) + key); } catch (e) { /* ignore */ }
    },
    /** Local date key like 2026-11-29 */
    dayKey(d) {
      d = d || new Date();
      return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    },
    /** The last n day keys, oldest first, ending today. */
    lastDays(n) {
      const out = [];
      for (let i = n - 1; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        out.push({ key: FB.store.dayKey(d), label: d.toLocaleDateString(undefined, { weekday: 'short' }) });
      }
      return out;
    },
    uid
  };

  /** Shared profile used by the water page and the BMI / calorie page (metric units internally). */
  FB.profile = {
    defaults: { units: 'metric', sex: '', age: '', heightCm: '', weightKg: '', goalWeightKg: '', activity: 'light', goal: 'maintain', climate: 'mild' },
    load() { return Object.assign({}, FB.profile.defaults, FB.store.get('profile', {})); },
    save(p) { FB.store.set('profile', p); },
    /** BMI, maintenance calories (Mifflin-St Jeor) and a daily target for the goal. */
    calc(p) {
      const MULT = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very: 1.9 };
      const GOAL_ADJ = { lose: -500, maintain: 0, gain: 300 };
      const h = Number(p.heightCm), w = Number(p.weightKg), a = Number(p.age);
      const out = { bmi: null, bmiCategory: null, tdee: null, target: null };
      if (h > 0 && w > 0) {
        out.bmi = w / Math.pow(h / 100, 2);
        out.bmiCategory = out.bmi < 18.5 ? 'Underweight' : out.bmi < 25 ? 'Healthy' : out.bmi < 30 ? 'Overweight' : 'Obese';
        if (a > 0) {
          const sexAdj = p.sex === 'male' ? 5 : p.sex === 'female' ? -161 : -78; // -78: midpoint when sex is not given (a guess)
          const bmr = 10 * w + 6.25 * h - 5 * a + sexAdj;
          out.tdee = bmr * (MULT[p.activity] || 1.375);
          out.target = Math.max(p.sex === 'male' ? 1500 : 1200, out.tdee + (GOAL_ADJ[p.goal] || 0));
        }
      }
      return out;
    }
  };

  /** Saved swaps shared by the swapper and the saved page. */
  FB.swaps = {
    all() { return FB.store.get('swaps', []); },
    saveAll(list) { FB.store.set('swaps', list); },
    add(swap) {
      const list = FB.swaps.all();
      const item = Object.assign({ id: FB.store.uid(), savedAt: new Date().toISOString(), tried: false, note: '' }, swap);
      list.unshift(item);
      FB.swaps.saveAll(list);
      return item;
    }
  };
})();
