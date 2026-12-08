(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const $ = (id) => document.getElementById(id);
  const esc = FB.ui.esc;
  const SD = FB.SWAP_DATA || { STAPLES: [] };
  const SLOTS = D.MEALS;
  const SLOT_LABEL = { Breakfast: 'Breakfast', Lunch: 'Lunch', Dinner: 'Dinner', Snack: 'Snacks' };
  const DIETS = FB.builtinDiets || {};

  const getPlan = () => FB.store.get('plan', null);
  const setPlan = (p) => { FB.store.set('plan', p); };

  function mondayOf(d) { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return FB.store.dayKey(x); }

  // ---------- Options: saved swaps + staples ----------
  function options() {
    const diet = D.prefs.get().diet || [];
    const out = [];
    FB.swaps.all().forEach((s) => {
      if (s.healthier) out.push({ key: 'swap:' + s.id + ':h', name: s.healthier.name, kcal: s.healthier.kcal, how: s.healthier.how, recipe: s.healthier.recipe, tags: s.tags || [], group: 'Saved swaps', protein: s.healthier.protein });
      if (s.lighter) out.push({ key: 'swap:' + s.id + ':l', name: s.lighter.name + ' (treat)', kcal: s.lighter.kcal, how: s.lighter.how, tags: s.tags || [], group: 'Saved swaps: lighter real thing', treat: true });
    });
    SD.STAPLES.forEach((s, i) => {
      const fits = diet.every((k) => !DIETS[k] || DIETS[k].test(s));
      if (fits) out.push({ key: 'staple:' + i, name: s.name, kcal: s.kcal, how: s.how, meals: s.meals, group: 'Staples' });
    });
    return out;
  }
  function lookup(key, opts) { return (opts || options()).find((o) => o.key === key) || null; }

  // ---------- Plan table ----------
  function ensurePlan() {
    let p = getPlan();
    if (!p || !Array.isArray(p.days) || p.days.length !== 7) {
      const start = mondayOf(new Date());
      p = { start, days: [0, 1, 2, 3, 4, 5, 6].map((i) => ({ date: D.addDays(start, i), meals: { Breakfast: null, Lunch: null, Dinner: null, Snack: null } })) };
    }
    return p;
  }

  function render() {
    const p = ensurePlan();
    const opts = options();
    $('start').value = p.start;
    const groups = {};
    opts.forEach((o) => { (groups[o.group] = groups[o.group] || []).push(o); });
    const optionHtml = (sel) => '<option value="">Nothing planned</option>' + Object.keys(groups).map((g) => '<optgroup label="' + esc(g) + '">' +
      groups[g].map((o) => '<option value="' + esc(o.key) + '"' + (o.key === sel ? ' selected' : '') + '>' + esc(o.name) + (o.kcal ? ' · ' + o.kcal + ' kcal' : '') + '</option>').join('') + '</optgroup>').join('');

    const table = $('plan');
    table.innerHTML = '<thead><tr><th>Day</th>' + SLOTS.map((s) => '<th>' + SLOT_LABEL[s] + '</th>').join('') + '</tr></thead><tbody></tbody>';
    const tb = table.querySelector('tbody');
    p.days.forEach((d, di) => {
      const tr = document.createElement('tr');
      const kcal = SLOTS.reduce((s, sl) => { const o = d.meals[sl] && lookup(d.meals[sl], opts); return s + (o && o.kcal ? o.kcal : 0); }, 0);
      tr.innerHTML = '<th scope="row">' + D.keyToDate(d.date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) + '<div class="day-kcal">' + (kcal ? '≈ ' + FB.ui.fmt(kcal) + ' kcal planned' : '') + '</div></th>';
      SLOTS.forEach((sl) => {
        const td = document.createElement('td');
        td.dataset.meal = SLOT_LABEL[sl];
        const key = d.meals[sl];
        const missing = key && !lookup(key, opts);
        td.innerHTML = '<select aria-label="' + esc(SLOT_LABEL[sl] + ' on ' + d.date) + '">' + optionHtml(key) + (missing ? '<option value="' + esc(key) + '" selected>(removed item)</option>' : '') + '</select>' +
          (key && !missing ? '<div class="cell-actions"><button type="button" class="btn ghost" data-recipe>Recipe</button></div>' : '');
        td.querySelector('select').addEventListener('change', (e) => {
          const plan = ensurePlan();
          plan.days[di].meals[sl] = e.target.value || null;
          setPlan(plan);
          render();
          FB.app.changed();
        });
        const rb = td.querySelector('[data-recipe]');
        if (rb) rb.addEventListener('click', () => openRecipe(lookup(key, opts)));
        tr.append(td);
      });
      tb.append(tr);
    });
    renderGrocery();
    renderRecipes(opts);
  }

  function openRecipe(o) {
    if (!o) return;
    const name = o.name.replace(/ \(treat\)$/, '');
    if (o.recipe && o.recipe.steps) FB.ui.modal(FB.ui.recipeHtml(Object.assign({ source: 'builtin' }, o.recipe)), 'Recipe: ' + name);
    else FB.ui.showRecipe(name, o.how);
  }

  // ---------- Grocery list ----------
  async function renderGrocery() {
    const p = getPlan();
    const opts = options();
    const items = [];
    if (p) p.days.forEach((d) => SLOTS.forEach((sl) => {
      const o = d.meals[sl] && lookup(d.meals[sl], opts);
      if (o && !o.treat) items.push({ name: o.name, recipe: o.recipe && o.recipe.ingredients ? o.recipe : undefined });
    }));
    const host = $('grocery');
    if (!items.length) { $('g-sub').textContent = 'Plan some meals and your shopping list appears here.'; host.innerHTML = ''; return; }
    const r = await FB.skill.groceryList(items);
    const checked = FB.store.get('grocery:checked', {});
    const count = r.sections.reduce((s, x) => s + x.items.length, 0);
    $('g-sub').textContent = count + ' items for ' + items.length + ' planned meals.' + (r.missing && r.missing.length ? ' No ingredient list for: ' + r.missing.join(', ') + '.' : '');
    host.innerHTML = r.sections.map((sec) => '<div class="section"><h3>' + esc(sec.name) + '</h3><ul class="list">' + sec.items.map((it) => {
      const k = it.item.toLowerCase();
      return '<li class="' + (checked[k] ? 'done' : '') + '"><label><input type="checkbox" data-k="' + esc(k) + '"' + (checked[k] ? ' checked' : '') + '><span class="it">' + esc(it.item) + '</span></label><span class="small muted">' + esc(it.qty) + (it.count > 1 ? ' (' + it.count + ' meals)' : '') + '</span></li>';
    }).join('') + '</ul></div>').join('');
    host.querySelectorAll('input[type=checkbox]').forEach((cb) => cb.addEventListener('change', () => {
      const c = FB.store.get('grocery:checked', {});
      if (cb.checked) c[cb.dataset.k] = true; else delete c[cb.dataset.k];
      FB.store.set('grocery:checked', c);
      cb.closest('li').classList.toggle('done', cb.checked);
    }));
    host.dataset.text = r.sections.map((sec) => sec.name + '\n' + sec.items.map((it) => '- ' + it.item + ' (' + it.qty + ')').join('\n')).join('\n\n');
  }

  function renderRecipes(opts) {
    const list = opts.filter((o) => !o.treat);
    $('recipes').innerHTML = list.length ? '' : '<li class="empty">Save some swaps to build your recipe book.</li>';
    list.forEach((o) => {
      const li = document.createElement('li');
      li.innerHTML = '<span style="flex:1">' + esc(o.name) + '<div class="small muted">' + esc(o.group) + (o.kcal ? ' · ≈ ' + o.kcal + ' kcal' : '') + '</div></span>';
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn secondary sm'; b.textContent = 'Recipe';
      b.addEventListener('click', () => openRecipe(o));
      li.append(b);
      $('recipes').append(li);
    });
  }

  // ---------- Wire up ----------
  $('autofill').addEventListener('click', async () => {
    const p = ensurePlan();
    const opts = options().filter((o) => !o.treat && !o.key.startsWith('staple:'));
    const r = await FB.skill.planWeek({ options: opts.map((o) => ({ key: o.key, name: o.name, kcal: o.kcal, tags: o.tags })), diet: D.prefs.get().diet || [], start: p.start });
    const all = options();
    // Keep only keys that exist (an AI might invent some).
    p.days = r.days.slice(0, 7).map((d, i) => {
      const meals = {};
      SLOTS.forEach((sl) => { meals[sl] = d.meals && d.meals[sl] && lookup(d.meals[sl], all) ? d.meals[sl] : null; });
      return { date: D.addDays(p.start, i), meals };
    });
    setPlan(p);
    FB.store.set('grocery:checked', {});
    $('plan-note').textContent = r.note || '';
    render();
    FB.app.changed();
  });
  $('clear').addEventListener('click', () => {
    const p = ensurePlan();
    p.days.forEach((d) => SLOTS.forEach((sl) => { d.meals[sl] = null; }));
    setPlan(p);
    FB.store.set('grocery:checked', {});
    $('plan-note').textContent = 'Cleared.';
    render();
  });
  $('start').addEventListener('change', () => {
    const v = $('start').value;
    if (!v) return;
    const p = ensurePlan();
    p.start = v;
    p.days.forEach((d, i) => { d.date = D.addDays(v, i); });
    setPlan(p);
    render();
  });
  $('copy').addEventListener('click', async () => {
    const t = $('grocery').dataset.text;
    if (!t) { FB.ui.toast('Nothing to copy yet.'); return; }
    try { await navigator.clipboard.writeText(t); FB.ui.toast('Grocery list copied.'); } catch (e) { FB.ui.toast('Copy is blocked here. Use Print instead.'); }
  });
  $('print').addEventListener('click', () => window.print());
  $('reset').addEventListener('click', () => { FB.store.set('grocery:checked', {}); renderGrocery(); });

  if (!FB.swaps.all().length) $('plan-note').textContent = 'You have no saved swaps yet. Auto-fill uses staples for now; save swaps in the Craving Swapper to see them here.';
  render();
})();
