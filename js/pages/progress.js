(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const $ = (id) => document.getElementById(id);
  const esc = FB.ui.esc;
  let range = 7;
  const MOOD_LABEL = { stressed: 'Stressed', bored: 'Bored', tired: 'Tired', sad: 'Low', anxious: 'Anxious', celebrating: 'Celebrating', hungry: 'Really hungry' };
  const CH = { healthier: 'Healthier one', lighter: 'Lighter version', skip: 'Skipped', treat: 'Real treat' };

  function medal(earned) {
    return '<svg viewBox="0 0 48 48" aria-hidden="true"><path d="M16 4h6l4 12h-6zM32 4h-6l-4 12h6z" fill="' + (earned ? 'var(--accent)' : 'var(--border)') + '"/>' +
      '<circle cx="24" cy="30" r="13" fill="' + (earned ? 'var(--primary)' : 'var(--surface-2)') + '" stroke="' + (earned ? 'var(--primary-strong)' : 'var(--border)') + '" stroke-width="2"/>' +
      '<path d="M24 22.5l2.3 4.7 5.2.8-3.8 3.6.9 5.1-4.6-2.4-4.6 2.4.9-5.1-3.8-3.6 5.2-.8z" fill="' + (earned ? 'var(--surface)' : 'var(--border)') + '"/></svg>';
  }

  async function render() {
    const keys = D.lastKeys(range);
    const inRange = (iso) => { const k = FB.store.dayKey(new Date(iso)); return k >= keys[0]; };
    FB.pet.card($('pet'), { size: 150 });

    // Streaks
    const s = D.streaks();
    const SL = [['water', 'Water goal'], ['food', 'Meals logged'], ['checkin', 'Check-ins'], ['swap', 'Swaps'], ['steps', 'Step goal'], ['sleep', 'Sleep goal']];
    $('streaks').innerHTML = SL.map(([k, l]) => '<div class="streak-box"><div class="stat-label">' + l + '</div><div class="stat">' + s[k] + '</div><div class="small muted">day' + (s[k] === 1 ? '' : 's') + ' in a row</div></div>').join('');

    // Water
    const water = keys.map((k) => ({ k, ml: D.water.total(k), goal: D.water.goalFor(k) }));
    FB.charts.bar($('c-water'), water.map((w) => ({ label: D.shortLabel(w.k, range), value: w.ml || null, state: w.ml >= w.goal ? 'met' : '' })), { goal: D.water.goalFor(), goalLabel: 'Goal', fmt: (v) => (v / 1000).toFixed(1) + 'L', unit: 'ml', height: 180, summary: 'Water per day' });
    const met = water.filter((w) => w.ml >= w.goal && w.ml > 0).length;
    $('c-water-sub').textContent = 'Goal met on ' + met + ' of ' + range + ' days.';

    // Calories
    const c = FB.profile.calc(FB.profile.load());
    const kcal = keys.map((k) => ({ k, v: D.food.totals(D.food.day(k)).kcal }));
    FB.charts.bar($('c-kcal'), kcal.map((x) => { const t = D.kcalTarget(x.k); return { label: D.shortLabel(x.k, range), value: x.v || null, state: t ? (x.v > t ? 'over' : 'met') : '' }; }), { goal: c.target ? Math.round(c.target) : null, goalLabel: 'Target', unit: 'kcal', height: 180, summary: 'Calories per day' });
    const logged = kcal.filter((x) => x.v > 0);
    const avgK = logged.length ? logged.reduce((a, x) => a + x.v, 0) / logged.length : 0;
    $('c-kcal-sub').textContent = logged.length ? 'Average ' + FB.ui.fmt(avgK) + ' kcal on ' + logged.length + ' logged day' + (logged.length === 1 ? '' : 's') + '.' : 'No meals logged in this period.';

    // Weight
    const p = FB.profile.load();
    const wl = D.weight.all();
    const wpts = keys.map((k) => ({ label: D.shortLabel(k, range), value: wl[k] != null ? wl[k] : null }));
    FB.charts.line($('c-weight'), wpts, { goal: Number(p.goalWeightKg) || null, goalLabel: 'Goal', unit: 'kg', connect: true, fmt: (v) => v.toFixed(1), height: 180, summary: 'Weight' });
    const wk = Object.keys(wl).sort().filter((k) => k >= keys[0]);
    $('c-weight-sub').textContent = wk.length >= 2 ? 'Change: ' + (wl[wk[wk.length - 1]] - wl[wk[0]] > 0 ? '+' : '') + (Math.round((wl[wk[wk.length - 1]] - wl[wk[0]]) * 10) / 10) + ' kg.' : 'Log your weight on the Food & BMI page.';

    // Wallet
    const t = D.wallet.totals();
    const ev = D.wallet.events().filter((e) => inRange(e.at));
    const inrRange = ev.reduce((a, e) => a + (e.inrSaved || 0), 0);
    $('wallet').innerHTML =
      '<div><div class="stat-label">' + (t.balance < 0 ? 'Craving debt' : 'Treat credit') + '</div><div class="stat' + (t.balance < 0 ? ' neg' : '') + '">' + (t.balance < 0 ? '-' + Math.abs(t.balance) : t.balance) + '</div></div>' +
      '<div><div class="stat-label">Saved in total</div><div class="stat">' + FB.ui.inr(t.inr) + '</div><div class="small muted">' + FB.ui.inr(inrRange) + ' in this period</div></div>' +
      '<div><div class="stat-label">Calories saved</div><div class="stat">' + FB.ui.fmt(t.kcal) + '</div></div>' +
      '<div><div class="stat-label">Swaps / treats</div><div class="stat">' + t.swaps + ' / ' + t.treats + '</div></div>';
    FB.charts.bar($('c-inr'), keys.map((k) => ({ label: D.shortLabel(k, range), value: D.wallet.inrOn(k) || null, state: 'met' })), { fmt: (v) => '₹' + Math.round(v), unit: 'rupees', height: 150, summary: 'Rupees saved per day' });

    // Journal
    const all = D.journal.all();
    const jr = all.filter((j) => inRange(j.at));
    const st = D.journal.stats(jr);
    $('j-stats').innerHTML =
      '<div><div class="stat-label">Cravings logged</div><div class="stat">' + st.total + '</div></div>' +
      '<div><div class="stat-label">Boredom or habit</div><div class="stat">' + st.boredom + '</div><div class="small muted">' + (st.total ? Math.round((st.boredom / st.total) * 100) + '% of cravings' : '') + '</div></div>' +
      '<div><div class="stat-label">Real hunger</div><div class="stat">' + st.real + '</div></div>' +
      '<div><div class="stat-label">Average hunger</div><div class="stat">' + (st.avgHunger ? st.avgHunger.toFixed(1) : '–') + '</div></div>';
    const hist = [1, 2, 3, 4, 5].map((h) => ({ label: h + (h === 1 ? ' bored' : h === 5 ? ' starving' : ''), value: jr.filter((j) => Number(j.hunger) === h).length || null, state: h <= 2 ? 'over' : 'met' }));
    FB.charts.bar($('c-hunger'), hist, { height: 150, labelEvery: 1, fmt: (v) => (Math.abs(v - Math.round(v)) < 0.01 ? String(Math.round(v)) : ''), summary: 'Cravings by hunger rating' });
    const moods = Object.keys(st.moods).sort((a, b) => st.moods[b] - st.moods[a]);
    $('j-extra').textContent = (moods.length ? 'Most common feeling: ' + (MOOD_LABEL[moods[0]] || moods[0]).toLowerCase() + '. ' : '') + (st.top.length ? 'Top cravings: ' + st.top.join(', ') + '.' : '') + (st.total ? '' : 'Rate your hunger in the Craving Swapper to fill this in.');
    const list = $('j-list');
    list.innerHTML = jr.length ? '' : '<li class="empty">No cravings logged in this period.</li>';
    jr.slice(0, 30).forEach((j) => {
      const li = document.createElement('li');
      li.innerHTML = '<span style="flex:1"><strong>' + esc(j.matched || j.craving) + '</strong> ' +
        (j.hunger ? '<span class="tag' + (D.journal.isBoredom(j) ? ' warn' : '') + '">hunger ' + (Number(j.hunger) || 0) + '/5</span> ' : '') +
        (j.mood ? '<span class="tag blue">' + esc(MOOD_LABEL[j.mood] || j.mood) + '</span> ' : '') +
        '<div class="small muted">' + esc(j.choice ? CH[j.choice] : 'No choice recorded') + (j.inrSaved > 0 ? ' · ' + FB.ui.inr(j.inrSaved) + ' saved' : '') + '</div></span>' +
        '<span class="small muted">' + new Date(j.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + '</span>';
      const del = document.createElement('button');
      del.type = 'button'; del.className = 'btn ghost sm'; del.textContent = 'Remove';
      del.addEventListener('click', () => { D.journal.remove(j.id); render(); });
      li.append(del);
      list.append(li);
    });

    // Badges
    const b = D.badges();
    $('badges').innerHTML = b.map((x) => '<div class="badge' + (x.earned ? '' : ' locked') + '">' + medal(x.earned) + '<div class="bt">' + esc(x.title) + '</div><div class="bd">' + esc(x.desc) + '</div>' +
      (x.earned && x.at ? '<div class="bd">Earned ' + new Date(x.at).toLocaleDateString() + '</div>' : '') + '</div>').join('');

    // Coach
    const sl = keys.map((k) => D.sleep.get(k)).filter(Boolean);
    const stp = keys.map((k) => D.steps.get(k)).filter((v) => v != null);
    const r = await FB.skill.progressInsight({
      water: { days: range, daysMet: met },
      kcal: { target: c.target, avg: avgK, logged: logged.length },
      weight: { first: wk.length ? wl[wk[0]] : null, last: wk.length ? wl[wk[wk.length - 1]] : null, goal: Number(p.goalWeightKg) || null, count: wk.length },
      sleep: { avg: sl.length ? sl.reduce((a, x) => a + x.hours, 0) / sl.length : null },
      steps: { avg: stp.length ? stp.reduce((a, x) => a + x, 0) / stp.length : null, goal: D.prefs.get().stepGoal, walkKcal: keys.reduce((a, k) => a + D.steps.burn(k).kcal, 0) },
      workouts: { minutes: keys.reduce((a, k) => a + D.workouts.minutes(k), 0), kcal: keys.reduce((a, k) => a + D.workouts.burn(k).kcal, 0), days: keys.filter((k) => D.workouts.day(k).length).length },
      journal: { total: st.total, boredom: st.boredom },
      savings: { swaps: ev.filter((e) => e.type !== 'treat').length, kcal: ev.reduce((a, e) => a + (e.kcalSaved || 0), 0), inr: inrRange }
    });
    FB.ui.coach($('coach'), r.messages, r);
  }

  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    range = Number(b.dataset.range);
    document.querySelectorAll('[data-range]').forEach((x) => x.classList.toggle('on', x === b));
    render();
  }));
  window.addEventListener('fitbite:changed', render);
  render();
})();
