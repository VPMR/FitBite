/*
 * FitBite agent: the "Ask FitBite" panel on every page.
 * The shared skill (FitBite.skill.agentCommand) decides WHAT to do; this file checks each
 * action and carries it out (log water, log food, update weight, open a swap or a page).
 * Actions are validated here, so a misbehaving AI model can't write junk into the app.
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  const esc = (s) => FB.ui.esc(s);

  const WATER_FACTOR = { water: 1, sparkling: 1, milk: 1, sports: 1, tea: 0.9, juice: 0.9, soda: 0.85, coffee: 0.8 };
  const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
  const NAV_PAGES = ['index.html', 'swapper.html', 'water.html', 'tracker.html', 'habits.html', 'planner.html', 'progress.html', 'saved.html', 'settings.html', 'profiles.html'];
  const HISTORY_MAX = 30;

  // ---------- Data helpers shared with the pages ----------
  function waterGoalFromStore() { return FB.data.water.goalFor(); }

  function logWater(ml, drink) {
    const all = FB.store.get('water:log', {});
    const key = FB.store.dayKey();
    all[key] = all[key] || [];
    all[key].push({ id: FB.store.uid(), time: new Date().toISOString(), type: drink, ml, effective: Math.round(ml * (WATER_FACTOR[drink] || 1)) });
    FB.store.set('water:log', all);
  }

  function logFood(name, kcal, meal, macros) {
    FB.data.food.add(Object.assign({ name, kcal, meal, byAgent: true }, macros || {}));
  }

  function context() {
    const day = FB.store.dayKey();
    const p = FB.profile.load();
    return {
      page: (location.pathname.split('/').pop() || 'index.html'),
      waterGoalMl: waterGoalFromStore(),
      waterTodayMl: (FB.store.get('water:log', {})[day] || []).reduce((s, e) => s + e.effective, 0),
      kcalTarget: FB.data.kcalTarget(), // includes today's steps and workouts
      walkingKcalToday: FB.data.steps.burn().kcal,
      workoutKcalToday: FB.data.workouts.burn().kcal,
      kcalToday: (FB.store.get('food:log', {})[day] || []).reduce((s, f) => s + f.kcal, 0),
      weightKg: Number(p.weightKg) || null,
      goalWeightKg: Number(p.goalWeightKg) || null,
      sleepLastNight: (FB.data.sleep.get() || {}).hours || null,
      stepsToday: FB.data.steps.get(),
      creditBalance: FB.data.wallet.balance(),
      inrSaved: Math.round(FB.data.wallet.totals().inr)
    };
  }

  /** Validate and run actions. Returns { done: string[], skipped: number, navigateTo: string|null }. */
  function execute(actions) {
    let changed = false, skipped = 0, navigateTo = null;
    (actions || []).slice(0, 12).forEach((a) => {
      if (!a || typeof a !== 'object') { skipped++; return; }
      if (a.type === 'logWater') {
        const ml = Math.round(Number(a.ml));
        const drink = WATER_FACTOR[a.drink] != null ? a.drink : 'water';
        if (ml >= 10 && ml <= 3000) { logWater(ml, drink); changed = true; } else skipped++;
      } else if (a.type === 'logFood') {
        const name = String(a.name || '').trim().slice(0, 60);
        const kcal = Math.round(Number(a.kcal));
        const meal = MEALS.includes(a.meal) ? a.meal : 'Snack';
        const macros = {};
        ['protein', 'carbs', 'fat'].forEach((m) => { const v = Number(a[m]); if (a[m] != null && v >= 0 && v <= 500) macros[m] = v; });
        if (name && kcal > 0 && kcal <= 5000) { logFood(name, kcal, meal, macros); changed = true; } else skipped++;
      } else if (a.type === 'setWeight') {
        const kg = Math.round(Number(a.kg) * 10) / 10;
        if (kg >= 20 && kg <= 350) { const p = FB.profile.load(); p.weightKg = kg; FB.profile.save(p); FB.data.weight.set(kg); changed = true; } else skipped++;
      } else if (a.type === 'logSleep') {
        const h = Number(a.hours);
        if (h > 0 && h <= 16) { FB.data.sleep.set(h, a.quality); changed = true; } else skipped++;
      } else if (a.type === 'logSteps') {
        const n = Math.round(Number(a.steps));
        if (n > 0 && n <= 100000) { FB.data.steps.set(n); changed = true; } else skipped++;
      } else if (a.type === 'logWorkout') {
        const min = Math.round(Number(a.minutes));
        const type = FB.data.workouts.TYPES[a.workout] ? a.workout : 'other';
        const kcal = a.kcal != null && Number(a.kcal) >= 0 && Number(a.kcal) <= 3000 ? Number(a.kcal) : null;
        if (min > 0 && min <= 600 && FB.data.workouts.add(type, min, kcal)) changed = true; else skipped++;
      } else if (a.type === 'openSwap') {
        const craving = String(a.craving || '').trim().slice(0, 80);
        if (craving) navigateTo = 'swapper.html?craving=' + encodeURIComponent(craving); else skipped++;
      } else if (a.type === 'navigate') {
        if (NAV_PAGES.includes(a.page)) navigateTo = a.page; else skipped++;
      } else skipped++;
    });
    if (changed) window.dispatchEvent(new CustomEvent('fitbite:changed'));
    return { changed, skipped, navigateTo };
  }

  // ---------- Panel UI ----------
  const history = () => FB.store.get('agent:history', []);
  function pushHistory(role, text) {
    const h = history();
    h.push({ role, text, at: new Date().toISOString() });
    FB.store.set('agent:history', h.slice(-HISTORY_MAX));
  }

  function build() {
    if (FB.isProfilesPage || !FB.users.active()) return;
    const fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'agent-fab';
    fab.setAttribute('aria-expanded', 'false');
    fab.setAttribute('aria-label', 'Ask FitBite');
    fab.setAttribute('aria-controls', 'agent-panel');
    fab.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/></svg><span>Ask FitBite</span>';

    const panel = document.createElement('section');
    panel.id = 'agent-panel';
    panel.className = 'agent-panel hidden';
    panel.setAttribute('aria-label', 'FitBite agent');
    panel.innerHTML =
      '<header class="agent-head"><div><div class="agent-title">FitBite Agent</div><div class="agent-sub">' + esc(FB.skill.providerLabel()) + '</div></div>' +
      '<button type="button" class="btn ghost sm agent-close" aria-label="Close">Close</button></header>' +
      '<div class="agent-log" role="log" aria-live="polite"></div>' +
      '<div class="agent-chips"></div>' +
      '<form class="agent-form" autocomplete="off"><input type="text" maxlength="300" placeholder="e.g. 2 eggs and toast for breakfast" aria-label="Tell FitBite what to do"><button class="btn" type="submit">Send</button></form>';

    document.body.append(fab, panel);
    const log = panel.querySelector('.agent-log');
    const input = panel.querySelector('input');
    const form = panel.querySelector('form');

    function bubble(role, text) {
      const div = document.createElement('div');
      div.className = 'agent-msg ' + role;
      div.textContent = text;
      log.append(div);
      log.scrollTop = log.scrollHeight;
    }

    function renderHistory() {
      log.innerHTML = '';
      const h = history();
      if (!h.length) bubble('bot', 'Hi ' + FB.users.active().name + '. Tell me what you ate or drank and I will log it with calories. I can also log sleep and steps, update your weight, find a swap for a craving, or open a page.');
      h.forEach((m) => bubble(m.role, m.text));
    }

    const examples = ['2 eggs and toast for breakfast', 'Drank 500 ml water', 'Craving samosa', 'Slept 7 hours', 'Walked 6000 steps', 'I am stressed', 'I weigh 68 kg', 'How much credit do I have?'];
    const chips = panel.querySelector('.agent-chips');
    examples.forEach((e) => {
      const c = document.createElement('button');
      c.type = 'button';
      c.className = 'chip';
      c.textContent = e;
      c.addEventListener('click', () => { input.value = e; form.requestSubmit(); });
      chips.append(c);
    });

    function setOpen(open) {
      panel.classList.toggle('hidden', !open);
      fab.classList.toggle('hidden', open);
      fab.setAttribute('aria-expanded', String(open));
      if (open) { renderHistory(); input.focus(); }
    }
    fab.addEventListener('click', () => setOpen(true));
    panel.querySelector('.agent-close').addEventListener('click', () => setOpen(false));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !panel.classList.contains('hidden')) setOpen(false); });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      bubble('user', text);
      pushHistory('user', text);
      const btn = form.querySelector('button');
      btn.disabled = true;
      const thinking = document.createElement('div');
      thinking.className = 'agent-msg bot muted';
      thinking.textContent = 'Working on it...';
      log.append(thinking);
      try {
        const r = await FB.skill.agentCommand(text, context());
        const res = execute(r.actions);
        let reply = r.reply;
        if (res.skipped) reply += ' (I skipped ' + res.skipped + ' step' + (res.skipped > 1 ? 's' : '') + ' that did not look right.)';
        if (r.fellBack) reply += ' (AI unavailable, used built-in.)';
        if ((r.actions || []).some((a) => a && a.type === 'logFood')) reply += ' ' + FB.ui.KCAL_NOTE;
        thinking.remove();
        bubble('bot', reply);
        pushHistory('bot', reply);
        if (res.navigateTo) setTimeout(() => { location.href = res.navigateTo; }, 900);
      } catch (err) {
        thinking.remove();
        bubble('bot', 'Sorry, something went wrong. Please try again.');
      } finally {
        btn.disabled = false;
        input.focus();
      }
    });
  }

  FB.agent = { WATER_FACTOR, execute, context, logWater, logFood };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
