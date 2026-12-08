(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const $ = (id) => document.getElementById(id);
  const esc = FB.ui.esc;
  const MOOD_KEYS = ['stressed', 'bored', 'tired', 'sad', 'anxious', 'celebrating', 'hungry'];
  const MOOD_LABEL = { stressed: 'Stressed', bored: 'Bored', tired: 'Tired', sad: 'Low', anxious: 'Anxious', celebrating: 'Celebrating', hungry: 'Really hungry' };
  const HUNGER_WORD = { 1: 'not hungry', 2: 'a little hungry', 3: 'peckish', 4: 'hungry', 5: 'starving' };

  let current = null;      // last swap result
  let journalId = null;    // journal entry for the current craving
  let pending = null;      // craving waiting for a hunger rating
  let mood = null;
  let chosen = false;

  // ---------- Diet filters (saved per profile) ----------
  function diet() { return D.prefs.get().diet || []; }
  function renderDiets() {
    const host = $('diets');
    host.innerHTML = '';
    ['veg', 'vegan', 'highProtein', 'lowSugar', 'budget'].forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = FB.ui.dietLabel(k);
      b.setAttribute('aria-pressed', String(diet().includes(k)));
      b.addEventListener('click', () => {
        let d = diet();
        d = d.includes(k) ? d.filter((x) => x !== k) : d.concat(k);
        if (k === 'vegan' && d.includes('vegan') && !d.includes('veg')) d.push('veg');
        if (k === 'veg' && !d.includes('veg')) d = d.filter((x) => x !== 'vegan');
        D.prefs.set({ diet: d });
        renderDiets();
        cravingOfDay();
        if (current && !pending && !chosen) runSwap(current.craving, journalHunger());
      });
      host.append(b);
    });
  }

  // ---------- Mood ----------
  function renderMoods() {
    const host = $('moods');
    host.innerHTML = '';
    MOOD_KEYS.forEach((k) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = MOOD_LABEL[k];
      b.setAttribute('aria-pressed', String(mood === k));
      b.addEventListener('click', () => { mood = mood === k ? null : k; renderMoods(); showMood(); });
      host.append(b);
    });
  }
  async function showMood() {
    const box = $('mood-box');
    if (!mood) { box.classList.add('hidden'); return; }
    const r = await FB.skill.moodCravings(mood);
    const likely = (r.likely || []).map((c) => '<button type="button" class="chip" data-crave="' + esc(c) + '">' + esc(c) + '</button>').join('');
    box.innerHTML = '<div style="flex:1"><div class="coach-label">Feeling ' + esc((MOOD_LABEL[mood] || mood).toLowerCase()) + '</div><p>' + esc(r.message) + '</p>' +
      '<p><strong>Not food:</strong> ' + esc(r.nonFood) + '</p>' +
      (likely ? '<div class="small muted" style="margin:6px 0 4px">Common cravings right now. Tap one for a swap:</div><div class="chips">' + likely + '</div>' : '') +
      (r.source && r.source !== 'builtin' ? '<div class="src">Source: AI</div>' : '') + '</div>';
    box.querySelectorAll('[data-crave]').forEach((b) => b.addEventListener('click', () => { $('craving').value = b.dataset.crave; start(b.dataset.crave); }));
    box.classList.remove('hidden');
  }

  // ---------- Craving of the day ----------
  async function cravingOfDay() {
    const recent = D.journal.all().slice(0, 5).map((j) => (j.matched || j.craving || '').toLowerCase());
    const r = await FB.skill.cravingOfDay({ hour: new Date().getHours(), diet: diet(), recent });
    $('cotd-title').textContent = r.headline;
    $('cotd-why').textContent = r.why;
    $('cotd-btn').onclick = () => { $('craving').value = r.craving; start(r.craving); };
  }

  // ---------- Flow: craving -> hunger rating -> swap -> choice ----------
  function start(text) {
    text = String(text || '').trim();
    if (!text) return;
    if (D.prefs.get().askHunger === false) { journalId = D.journal.add({ craving: text, hunger: null, mood }).id; runSwap(text, null); return; }
    pending = text;
    $('hunger-sub').textContent = 'You typed "' + text + '". Rate it honestly: it goes in your craving journal and changes the advice.';
    $('hunger').classList.remove('hidden');
    $('result').classList.add('hidden');
    $('hunger').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    const first = document.querySelector('#hunger [data-h="3"]');
    if (first) first.focus({ preventScroll: true });
  }

  document.querySelectorAll('#hunger [data-h]').forEach((b) => b.addEventListener('click', () => {
    const h = Number(b.dataset.h);
    const text = pending;
    pending = null;
    $('hunger').classList.add('hidden');
    journalId = D.journal.add({ craving: text, hunger: h, mood }).id;
    runSwap(text, h);
    FB.app.changed();
  }));
  $('hunger-skip').addEventListener('click', () => {
    const text = pending;
    pending = null;
    $('hunger').classList.add('hidden');
    journalId = D.journal.add({ craving: text, hunger: null, mood }).id;
    runSwap(text, null);
  });

  function journalHunger() {
    const j = D.journal.all().find((x) => x.id === journalId);
    return j ? j.hunger : null;
  }

  function kcalLine(kcal, original) {
    if (kcal == null) return '';
    const diff = original ? original - kcal : 0;
    return '≈ ' + FB.ui.fmt(kcal) + ' kcal' + (diff > 0 ? ' · saves ~' + FB.ui.fmt(diff) : '');
  }
  function inrLine(opt, orig) {
    if (!opt || opt.inr == null) return '';
    const o = orig && orig.inr;
    if (o == null) return 'About ' + FB.ui.inr(opt.inr);
    const d = o - opt.inr;
    return 'About ' + FB.ui.inr(opt.inr) + (d > 0 ? ' · <span class="money">saves ' + FB.ui.inr(d) + '</span>' : d < 0 ? ' · costs ' + FB.ui.inr(-d) + ' more' : '');
  }

  async function runSwap(text, hunger) {
    const btn = document.querySelector('#swap-form button');
    btn.disabled = true;
    try {
      const r = await FB.skill.swapCraving(text, { diet: diet(), mood: mood || undefined, hunger: hunger || undefined });
      current = r;
      chosen = false;
      if (journalId) D.journal.update(journalId, { matched: r.matched || null });
      const orig = r.original || {};
      $('result-title').textContent = 'Craving: ' + (r.matched || r.craving);
      $('result-badge').textContent = r.confidence === 'high' ? 'Matched' : 'Best guess';
      $('result-badge').className = 'tag ' + (r.confidence === 'high' ? 'green' : 'warn');
      $('original').textContent = orig.name ? 'Typical: ' + orig.name + (orig.kcal ? ' ≈ ' + FB.ui.fmt(orig.kcal) + ' kcal' : '') + (orig.inr != null ? ' · about ' + FB.ui.inr(orig.inr) : '') : '';
      $('filter-note').textContent = r.filterNote || '';
      $('filter-note').classList.toggle('hidden', !r.filterNote);
      $('h-name').textContent = r.healthier.name;
      $('h-diet').innerHTML = (r.healthier.diet || []).map((k) => '<span class="tag blue">' + esc(FB.ui.dietLabel(k)) + '</span>').join('') +
        (r.healthier.protein != null ? '<span class="tag">' + esc(r.healthier.protein) + ' g protein</span>' : '');
      $('h-how').textContent = r.healthier.how;
      $('h-kcal').textContent = kcalLine(r.healthier.kcal, orig.kcal);
      $('h-inr').innerHTML = inrLine(r.healthier, orig);
      $('l-name').textContent = r.lighter.name;
      $('l-how').textContent = r.lighter.how;
      $('l-kcal').textContent = kcalLine(r.lighter.kcal, orig.kcal);
      $('l-inr').innerHTML = inrLine(r.lighter, orig);
      FB.ui.coach($('coach'), r.tip || 'Enjoy it mindfully.', r);
      const already = FB.swaps.all().some((s) => s.craving.toLowerCase() === r.craving.toLowerCase());
      setSaved(already);
      setChoices(true);
      $('choice-msg').textContent = hunger && hunger <= 2 ? 'You rated your hunger low. Skipping earns credit too.' : '';
      $('result').classList.remove('hidden');
      renderJournal();
    } finally {
      btn.disabled = false;
    }
  }

  function setSaved(saved) {
    const b = $('save-btn');
    b.disabled = saved;
    b.textContent = saved ? 'Saved' : 'Save swap';
  }
  function setChoices(on) { document.querySelectorAll('#choices button').forEach((b) => { b.disabled = !on; }); }

  document.querySelectorAll('#choices button').forEach((b) => b.addEventListener('click', () => {
    if (!current || chosen) return;
    const type = b.dataset.choice;
    const before = D.wallet.balance();
    const ev = D.wallet.record(type, current);
    chosen = true;
    setChoices(false);
    if (journalId) D.journal.update(journalId, { choice: type, kcalSaved: ev.kcalSaved, inrSaved: ev.inrSaved });
    const bal = D.wallet.balance();
    let msg;
    if (type === 'treat') {
      msg = bal >= 0 ? 'Enjoy it, you earned it. ' + bal + ' credit left.' : (before >= 0 ? 'Enjoy it. You are now ' + Math.abs(bal) + ' credit in craving debt; a few swaps will clear it.' : 'Enjoy it. Craving debt is now ' + Math.abs(bal) + '.');
      msg += ' Tip: try the lighter way to enjoy it above.';
    } else {
      msg = '+' + ev.credit + ' credit' + (ev.inrSaved > 0 ? ', ' + FB.ui.inr(ev.inrSaved) + ' saved' : '') + (ev.kcalSaved > 0 ? ', about ' + FB.ui.fmt(ev.kcalSaved) + ' kcal saved' : '') + '.' +
        (before < 0 && bal >= 0 ? ' Craving debt cleared.' : bal < 0 ? ' ' + Math.abs(bal) + ' credit of debt left.' : '');
    }
    $('choice-msg').innerHTML = esc(msg) + ' <button type="button" class="btn ghost sm" id="undo-choice">Undo</button>';
    $('undo-choice').addEventListener('click', () => {
      D.wallet.undo(ev.id);
      if (journalId) D.journal.update(journalId, { choice: null, kcalSaved: 0, inrSaved: 0 });
      chosen = false;
      setChoices(true);
      $('choice-msg').textContent = 'Undone.';
      renderWallet(); renderJournal(); FB.app.changed();
    });
    FB.ui.toast(msg, 4000);
    if (mood) { mood = null; renderMoods(); showMood(); } // a feeling belongs to one craving
    renderWallet(); renderJournal(); FB.app.changed();
  }));

  $('h-recipe').addEventListener('click', () => {
    if (!current) return;
    const h = current.healthier;
    if (h.recipe && h.recipe.steps) FB.ui.modal(FB.ui.recipeHtml(Object.assign({ source: 'builtin' }, h.recipe)), 'Recipe: ' + h.name);
    else FB.ui.showRecipe(h.name, h.how);
  });

  $('swap-form').addEventListener('submit', (e) => { e.preventDefault(); start($('craving').value); });

  $('save-btn').addEventListener('click', () => {
    if (!current) return;
    FB.swaps.add({
      craving: current.craving, matched: current.matched, original: current.original,
      healthier: current.healthier, lighter: current.lighter, tip: current.tip, tags: current.tags || []
    });
    setSaved(true);
    FB.ui.toast('Saved. Find it on the Saved page, or plan it into your week.');
  });

  // ---------- Wallet and journal ----------
  function renderWallet() {
    const t = D.wallet.totals();
    $('w-credit').textContent = t.balance < 0 ? '-' + Math.abs(t.balance) : String(t.balance);
    $('w-credit').classList.toggle('neg', t.balance < 0);
    $('w-credit-label').textContent = t.balance < 0 ? 'Craving debt' : 'Treat credit';
    $('w-inr').textContent = FB.ui.inr(t.inr);
    $('w-kcal').textContent = FB.ui.fmt(t.kcal);
  }
  function renderJournal() {
    const list = D.journal.all();
    const st = D.journal.stats(list);
    $('j-stats').textContent = st.total
      ? st.total + ' craving' + (st.total === 1 ? '' : 's') + ' logged. ' + st.boredom + ' looked like boredom or habit (hunger 1-2 or feeling bored).' + (st.avgHunger ? ' Average hunger ' + st.avgHunger.toFixed(1) + ' of 5.' : '')
      : 'Each craving you swap is logged here with your hunger rating.';
    const host = $('journal');
    host.innerHTML = list.length ? '' : '<li class="empty">No cravings logged yet.</li>';
    const CH = { healthier: 'Had the healthier one', lighter: 'Had the lighter version', skip: 'Skipped it', treat: 'Had the real treat' };
    list.slice(0, 6).forEach((j) => {
      const li = document.createElement('li');
      li.innerHTML = '<span class="dot" aria-hidden="true"></span><span style="flex:1"><strong>' + esc(j.matched || j.craving) + '</strong>' +
        (j.hunger ? ' <span class="muted small">hunger ' + (Number(j.hunger) || 0) + '/5' + (D.journal.isBoredom(j) ? ', likely boredom' : '') + '</span>' : (j.mood === 'bored' ? ' <span class="muted small">bored</span>' : '')) +
        (j.mood && j.mood !== 'bored' ? ' <span class="tag">' + esc(MOOD_LABEL[j.mood] || j.mood) + '</span>' : '') +
        '<br><span class="small muted">' + esc(j.choice ? CH[j.choice] : 'No choice recorded') + (j.inrSaved > 0 ? ' · ' + FB.ui.inr(j.inrSaved) + ' saved' : '') + '</span></span>' +
        '<span class="muted small">' + new Date(j.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + FB.ui.time(j.at) + '</span>';
      host.append(li);
    });
  }

  // ---------- Examples and deep links ----------
  const ex = $('examples');
  (FB.builtinExamples || []).forEach((name) => {
    const c = document.createElement('button');
    c.type = 'button';
    c.className = 'chip';
    c.textContent = name;
    c.addEventListener('click', () => { $('craving').value = name; start(name); });
    ex.append(c);
  });

  renderDiets();
  renderMoods();
  renderWallet();
  renderJournal();
  cravingOfDay();
  window.addEventListener('fitbite:changed', () => { renderWallet(); renderJournal(); });

  // swapper.html?craving=pizza  or  ?mood=stressed
  const qs = new URLSearchParams(location.search);
  if (qs.get('mood') && MOOD_KEYS.includes(qs.get('mood'))) { mood = qs.get('mood'); renderMoods(); showMood(); }
  const q = qs.get('craving');
  if (q) { $('craving').value = q; start(q); }
})();
