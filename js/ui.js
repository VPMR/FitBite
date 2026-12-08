/* Shared UI: header, footer, toasts and the coach box that shows agent-skill output. */
(function () {
  'use strict';
  const FB = window.FitBite;

  /*
   * Navigation: four main tabs, each grouping related pages. The sub-pages show as a small row
   * under the header, so the top bar stays calm while every feature is still one tap away.
   */
  const GROUPS = [
    { key: 'home', label: 'Home', pages: [{ href: 'index.html', label: 'Today' }],
      icon: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>' },
    { key: 'swap', label: 'Swap', pages: [{ href: 'swapper.html', label: 'Swapper' }, { href: 'saved.html', label: 'Saved' }, { href: 'planner.html', label: 'Planner' }],
      icon: '<path d="M4 9h13l-3-3"/><path d="M20 15H7l3 3"/>' },
    { key: 'track', label: 'Track', pages: [{ href: 'tracker.html', label: 'Food & BMI' }, { href: 'water.html', label: 'Water' }, { href: 'habits.html', label: 'Habits' }],
      icon: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>' },
    { key: 'me', label: 'Me', pages: [{ href: 'progress.html', label: 'Progress' }, { href: 'settings.html', label: 'Settings' }],
      icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>' }
  ];
  const PAGES = GROUPS.reduce((all, g) => all.concat(g.pages), []);
  const groupOf = (href) => GROUPS.find((g) => g.pages.some((p) => p.href === href)) || null;
  const tabIcon = (g) => '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + g.icon + '</svg>';
  const ICON = {
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>'
  };
  function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
  function setTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme === 'dark' || (theme === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light');
    if (FB.data && FB.users.active()) FB.data.prefs.set({ theme });
    else { try { localStorage.setItem('fitbite:theme', theme); } catch (e) { /* ignore */ } }
    const b = document.querySelector('.theme-toggle');
    if (b) { b.innerHTML = isDark() ? ICON.sun : ICON.moon; b.setAttribute('aria-label', isDark() ? 'Switch to light mode' : 'Switch to dark mode'); b.title = b.getAttribute('aria-label'); }
  }
  function tools() {
    return '<div class="head-tools">' +
      '<button type="button" class="icon-btn theme-toggle" aria-label="' + (isDark() ? 'Switch to light mode' : 'Switch to dark mode') + '" title="' + (isDark() ? 'Switch to light mode' : 'Switch to dark mode') + '">' + (isDark() ? ICON.sun : ICON.moon) + '</button>' +
      '</div>';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function avatar(user, size) {
    return '<span class="avatar" style="background:' + esc(user.color) + (size ? ';width:' + size + 'px;height:' + size + 'px;font-size:' + Math.round(size * 0.38) + 'px' : '') + '" aria-hidden="true">' + esc(FB.users.initials(user.name)) + '</span>';
  }

  function userChip() {
    const u = FB.users.active();
    if (!u || FB.isProfilesPage) return '';
    return '<a class="user-chip" href="profiles.html" title="Switch or manage profiles">' + avatar(u) + '<span class="user-name">' + esc(u.name) + '</span><span class="user-switch">Switch</span></a>';
  }

  function renderChrome() {
    const current = (location.pathname.split('/').pop() || 'index.html').toLowerCase();
    const group = groupOf(current);
    const showNav = !FB.isProfilesPage && FB.users.active();
    const tabs = (cls) => GROUPS.map((g) => '<a href="' + g.pages[0].href + '" class="' + cls + (group === g ? ' active' : '') + '"' + (group === g ? ' aria-current="page"' : '') + '>' + (cls === 'tab' ? tabIcon(g) : '') + '<span>' + g.label + '</span></a>').join('');
    const header = document.createElement('header');
    header.className = 'site-header';
    header.innerHTML =
      '<div class="inner">' +
      '<a class="brand" href="index.html"><span class="brand-mark" aria-hidden="true">' + KOLAM_MARK + '</span>FitBite</a>' +
      '<nav class="nav" aria-label="Main">' + (showNav ? tabs('nav-tab') : '') + '</nav>' + tools() + userChip() + '</div>' +
      (showNav && group && group.pages.length > 1
        ? '<nav class="subnav" aria-label="' + esc(group.label) + ' pages"><div class="inner">' +
          group.pages.map((p) => '<a href="' + p.href + '"' + (p.href === current ? ' class="active" aria-current="page"' : '') + '>' + esc(p.label) + '</a>').join('') +
          '</div></nav>'
        : '');
    document.body.prepend(header);
    if (showNav) {
      const bar = document.createElement('nav');
      bar.className = 'tabbar';
      bar.setAttribute('aria-label', 'Main');
      bar.innerHTML = tabs('tab');
      document.body.append(bar);
      document.body.classList.add('has-tabbar');
    }
    header.querySelector('.theme-toggle').addEventListener('click', () => setTheme(isDark() ? 'light' : 'dark'));

    const footer = document.createElement('footer');
    footer.className = 'site-footer';
    footer.innerHTML = 'FitBite coach is using <code>' + esc(FB.skill.providerLabel()) + '</code>. Calorie figures are estimates, not medical advice. Profiles and data stay in this browser.';
    document.body.append(footer);

    const host = document.createElement('div');
    host.className = 'toast-host';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.append(host);
  }

  const KCAL_NOTE = 'Calories are approximate estimates, not exact values.';

  /*
   * The kolam: the day drawn as a rice-flour pattern. Six loops around a centre dot, one per
   * daily goal. A loop is drawn by its share (solid when done), and its guide stays dotted until
   * then, so the state reads from line form as well as colour.
   */
  const PETAL = 'M0 -15 C 27 -34 33 -92 0 -98 C -33 -92 -27 -34 0 -15 Z';
  const KOLAM_GOALS = [
    { key: 'water', label: 'Water', href: 'water.html' },
    { key: 'food', label: 'Meals logged', href: 'tracker.html' },
    { key: 'swap', label: 'Craving swapped', href: 'swapper.html' },
    { key: 'checkin', label: 'Check-in', href: 'habits.html' },
    { key: 'steps', label: 'Moved', href: 'habits.html' },
    { key: 'sleep', label: 'Sleep', href: 'habits.html' }
  ];
  function kolamSvg(parts, size) {
    let petals = '', dots = '';
    KOLAM_GOALS.forEach((g, i) => {
      const p = Math.max(0, Math.min(1, Number(parts[g.key]) || 0));
      const done = p >= 1;
      const rot = i * 60;
      petals += '<g transform="rotate(' + rot + ')" class="kp' + (done ? ' done' : p > 0 ? ' part' : '') + '">' +
        '<path class="kp-guide" d="' + PETAL + '" pathLength="100"/>' +
        (p > 0 ? '<path class="kp-line" d="' + PETAL + '" pathLength="100" stroke-dasharray="' + (p * 100).toFixed(1) + ' 100" style="--p:' + (p * 100).toFixed(1) + ';--i:' + i + '"/>' : '') + '</g>';
      const a = (rot - 90) * Math.PI / 180;
      dots += '<circle class="kp-dot" cx="' + (Math.cos(a) * 66).toFixed(1) + '" cy="' + (Math.sin(a) * 66).toFixed(1) + '" r="4"/>';
      const b = (rot - 60) * Math.PI / 180;
      dots += '<circle class="kp-dot small" cx="' + (Math.cos(b) * 44).toFixed(1) + '" cy="' + (Math.sin(b) * 44).toFixed(1) + '" r="2.6"/>';
    });
    return '<svg class="kolam-svg" viewBox="-110 -110 220 220" width="' + (size || 200) + '" height="' + (size || 200) + '" aria-hidden="true">' +
      petals + dots + '<circle class="kp-dot centre" r="5"/></svg>';
  }
  /* One goal drawn as a kolam loop: a dotted guide, the line drawn round by share,
     pulli dots in the notches. tone: 'done' | 'over' | ''. Used by the water and calorie meters. */
  function loopPath() {
    let d = '';
    for (let k = 0; k <= 160; k++) {
      const t = -Math.PI / 2 + (k / 160) * Math.PI * 2;
      const r = 82 + 6 * Math.cos(8 * (t + Math.PI / 2));
      d += (k ? 'L' : 'M') + (Math.cos(t) * r).toFixed(1) + ' ' + (Math.sin(t) * r).toFixed(1);
    }
    return d + 'Z';
  }
  const LOOP_D = loopPath();
  function loop(frac, opts) {
    opts = opts || {};
    const p = Math.max(0, Math.min(1, Number(frac) || 0));
    let dots = '';
    for (let k = 0; k < 8; k++) {
      const a = -Math.PI / 2 + (k + 0.5) * Math.PI / 4;
      dots += '<circle class="lp-dot" cx="' + (Math.cos(a) * 93).toFixed(1) + '" cy="' + (Math.sin(a) * 93).toFixed(1) + '" r="3.4"/>';
    }
    const size = opts.size || 200;
    return '<svg class="loop-svg' + (opts.tone ? ' ' + opts.tone : '') + '" viewBox="-100 -100 200 200" width="' + size + '" height="' + size + '"' +
      (opts.label ? ' role="img" aria-label="' + esc(opts.label) + '"' : ' aria-hidden="true"') + '>' +
      '<path class="lp-guide" d="' + LOOP_D + '" pathLength="100"/>' +
      (p > 0 ? '<path class="lp-line" d="' + LOOP_D + '" pathLength="100" stroke-dasharray="' + (p * 100).toFixed(1) + ' 100"/>' : '') +
      dots + (opts.num != null ? '<text y="4" text-anchor="middle" class="ring-num">' + esc(opts.num) + '</text>' +
      '<text y="26" text-anchor="middle" class="ring-sub">' + esc(opts.sub || '') + '</text>' : '') + '</svg>';
  }
  /** The kolam card for a day: the drawing plus a labelled list of the six goals. */
  function kolam(el, parts) {
    if (!el) return;
    const done = KOLAM_GOALS.filter((g) => (parts[g.key] || 0) >= 1).length;
    el.innerHTML = '<div class="kolam-art">' + kolamSvg(parts, 196) + '</div>' +
      '<div class="kolam-body"><h2 class="kolam-count"><strong>' + done + '</strong> of 6 loops closed today</h2>' +
      '<ul class="kolam-list">' + KOLAM_GOALS.map((g) => {
        const p = Math.max(0, Math.min(1, Number(parts[g.key]) || 0));
        const state = p >= 1 ? 'Done' : p > 0 ? Math.round(p * 100) + '%' : 'Not yet';
        return '<li class="' + (p >= 1 ? 'done' : p > 0 ? 'part' : '') + '"><a href="' + g.href + '"><span class="kl-mark" aria-hidden="true"></span>' + esc(g.label) + '<span class="kl-state">' + state + '</span></a></li>';
      }).join('') + '</ul></div>';
    el.setAttribute('aria-label', 'Today: ' + done + ' of 6 daily goals done');
    // The loops draw themselves once, when the page opens; later updates just change.
    el.classList.toggle('intro', !el.dataset.drawn);
    el.dataset.drawn = '1';
  }
  /* Brand mark: four loops around a centre dot, drawn in rice white on the oxide shell. */
  const KOLAM_MARK = '<svg viewBox="-50 -50 100 100" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="7" stroke-linejoin="round">' +
    [0, 90, 180, 270].map((r) => '<path transform="rotate(' + r + ')" d="M0 -8 C 15 -18 18 -42 0 -45 C -18 -42 -15 -18 0 -8 Z"/>').join('') +
    '</g><g fill="currentColor">' + [45, 135, 225, 315].map((r) => { const a = (r - 90) * Math.PI / 180; return '<circle cx="' + (Math.cos(a) * 30).toFixed(1) + '" cy="' + (Math.sin(a) * 30).toFixed(1) + '" r="5"/>'; }).join('') +
    '<circle r="6"/></g></svg>';
  FB.ui = {
    esc,
    KCAL_NOTE,
    kolam,
    kolamSvg,
    loop,
    KOLAM_GOALS,
    /** Small muted note saying food calories are approximate. Returns markup; extra adds classes. */
    kcalNote(extra) { return '<p class="kcal-note' + (extra ? ' ' + extra : '') + '">' + KCAL_NOTE + '</p>'; },
    avatar,
    setTheme,
    PAGES,
    GROUPS,
    /** Simple accessible modal. html is trusted markup built by the page. opts.print false hides Print. Returns a close function. */
    modal(html, label, opts) {
      opts = opts || {};
      const back = document.createElement('div');
      back.className = 'modal-back';
      back.innerHTML = '<div class="modal" role="dialog" aria-modal="true" aria-label="' + esc(label || 'Details') + '">' + html +
        '<div class="row end no-print" style="margin-top:16px">' + (opts.print === false ? '' : '<button type="button" class="btn secondary modal-print">Print</button>') + '<button type="button" class="btn modal-close">Close</button></div></div>';
      const prev = document.activeElement;
      function close() { back.remove(); document.removeEventListener('keydown', onKey); if (prev && prev.focus) prev.focus(); }
      function onKey(e) { if (e.key === 'Escape') close(); }
      back.addEventListener('click', (e) => { if (e.target === back) close(); });
      back.querySelector('.modal-close').addEventListener('click', close);
      const printBtn = back.querySelector('.modal-print');
      if (printBtn) printBtn.addEventListener('click', () => window.print());
      document.addEventListener('keydown', onKey);
      document.body.append(back);
      back.querySelector('.modal-close').focus();
      return close;
    },
    /** Recipe markup from a skill.recipe() result. */
    recipeHtml(r, extra) {
      const meta = [r.serves ? 'Serves ' + r.serves : '', r.minutes ? r.minutes + ' min' : ''].filter(Boolean).join(' · ');
      return '<h2>' + esc(r.name) + '</h2>' + (meta ? '<p class="muted small">' + esc(meta) + '</p>' : '') + (extra || '') +
        (r.ingredients && r.ingredients.length ? '<h3>Ingredients</h3><ul>' + r.ingredients.map((i) => '<li>' + esc(i.qty ? i.qty + ' ' : '') + esc(i.item) + '</li>').join('') + '</ul>' : '') +
        '<h3>Steps</h3><ol>' + (r.steps || []).map((s) => '<li>' + esc(s) + '</li>').join('') + '</ol>' +
        (r.found === false && r.source === 'builtin' ? '<p class="small muted">No detailed recipe for this one in the built-in book yet, so these steps come from the swap description.</p>' : '') +
        (r.source && r.source !== 'builtin' ? '<p class="small muted">Recipe from the AI model.</p>' : '');
    },
    async showRecipe(name, how) {
      const r = await FB.skill.recipe(name, how);
      FB.ui.modal(FB.ui.recipeHtml(r), 'Recipe: ' + name);
    },
    inr(n) { return '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN'); },
    dietLabel(k) { return ({ veg: 'Vegetarian', vegan: 'Vegan', highProtein: 'High protein', lowSugar: 'Low sugar', budget: 'Budget' })[k] || k; },
    toast(msg, ms) {
      const host = document.querySelector('.toast-host');
      if (!host) return;
      const t = document.createElement('div');
      t.className = 'toast';
      t.textContent = msg;
      host.append(t);
      setTimeout(() => t.remove(), ms || 2600);
    },
    /** QR code as SVG markup (needs js/vendor/qrcode.js). Always dark on white so every phone camera reads it. */
    qrSvg(text) {
      const q = window.qrcode(0, 'M');
      q.addData(text);
      q.make();
      const n = q.getModuleCount(), pad = 4, size = n + pad * 2;
      let d = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + pad) + ' ' + (r + pad) + 'h1v1h-1z';
      return '<svg viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="' + size + '" height="' + size + '" fill="#ffffff"/><path d="' + d + '" fill="#2a1636"/></svg>';
    },
    /**
     * A notice that stays until the person acts on it or closes it (backup reminders, storage full).
     * actions: [{ label, onClick, primary? }]. Only one notice with the same id shows at a time.
     */
    notice(id, msg, actions) {
      const host = document.querySelector('.toast-host');
      if (!host || host.querySelector('[data-notice="' + id + '"]')) return null;
      const t = document.createElement('div');
      t.className = 'toast notice';
      t.dataset.notice = id;
      const p = document.createElement('p');
      p.textContent = msg;
      const row = document.createElement('div');
      row.className = 'row end';
      const close = () => t.remove();
      (actions || []).concat([{ label: 'Close' }]).forEach((a) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'btn sm' + (a.primary ? '' : ' ghost');
        b.textContent = a.label;
        b.addEventListener('click', () => { close(); if (a.onClick) a.onClick(); });
        row.append(b);
      });
      t.append(p, row);
      host.append(t);
      return close;
    },
    /** Render skill output into a coach box. body: string or string[] */
    coach(el, body, result) {
      if (!el) return;
      const content = Array.isArray(body)
        ? '<ul>' + body.map((m) => '<li>' + esc(m) + '</li>').join('') + '</ul>'
        : '<p>' + esc(body) + '</p>';
      const src = result && result.source
        ? '<div class="src">Source: ' + (result.source === 'builtin' ? 'built-in suggestions' : 'FitBite AI') + (result.fellBack ? ' (AI unavailable, used built-in)' : '') + '</div>'
        : '';
      el.innerHTML = '<div><div class="coach-label">FitBite Coach</div>' + content + src + '</div>';
      el.classList.remove('hidden');
    },
    fmt(n) { return Math.round(Number(n) || 0).toLocaleString(); },
    time(iso) { return new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  };

  /** Collapsible sections (<details data-fold="name">) remember whether they were open, per browser. */
  function folds() {
    document.querySelectorAll('details[data-fold]').forEach((d) => {
      const key = 'fitbite:fold:' + d.dataset.fold;
      try { const v = localStorage.getItem(key); if (v != null) d.open = v === '1'; } catch (e) { /* ignore */ }
      d.addEventListener('toggle', () => {
        try { localStorage.setItem(key, d.open ? '1' : '0'); } catch (e) { /* ignore */ }
        if (d.open) window.dispatchEvent(new CustomEvent('fitbite:fold-open', { detail: d.dataset.fold }));
      });
    });
  }
  function init() { renderChrome(); folds(); }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
