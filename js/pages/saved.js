(function () {
  'use strict';
  const FB = window.FitBite;
  const $ = (id) => document.getElementById(id);
  const esc = FB.ui.esc;
  let filter = 'all';
  let clearArmed = false;

  function update(id, changes) {
    const list = FB.swaps.all().map((s) => (s.id === id ? Object.assign({}, s, changes) : s));
    FB.swaps.saveAll(list);
  }

  async function summary() {
    const swaps = FB.swaps.all().map((s) => ({
      craving: s.craving,
      healthier: s.healthier && s.healthier.name,
      lighter: s.lighter && s.lighter.name,
      tags: s.tags || [],
      tried: !!s.tried,
      kcalSaved: s.original && s.healthier && s.original.kcal && s.healthier.kcal ? s.original.kcal - s.healthier.kcal : 0
    }));
    const r = await FB.skill.savedSummary(swaps);
    FB.ui.coach($('coach'), [r.headline].concat(r.details || []), r);
  }

  function render() {
    const q = $('search').value.trim().toLowerCase();
    const all = FB.swaps.all();
    const items = all.filter((s) => {
      if (filter === 'tried' && !s.tried) return false;
      if (filter === 'todo' && s.tried) return false;
      if (!q) return true;
      return [s.craving, s.matched, s.healthier && s.healthier.name, s.lighter && s.lighter.name, s.note].join(' ').toLowerCase().includes(q);
    });
    const host = $('list');
    host.innerHTML = '';
    if (!all.length) {
      host.innerHTML = '<div class="card empty" style="grid-column:1/-1">No saved swaps yet. <a href="swapper.html">Find a swap</a> and tap “Save swap”.</div>';
      return;
    }
    if (!items.length) {
      host.innerHTML = '<div class="card empty" style="grid-column:1/-1">No swaps match.</div>';
      return;
    }
    items.forEach((s) => {
      const card = document.createElement('article');
      card.className = 'card stack';
      const orig = s.original && s.original.kcal;
      card.innerHTML =
        '<div class="row"><h3 style="margin:0">' + esc(s.craving) + '</h3>' +
        (s.tried ? '<span class="tag green">Tried</span>' : '') + '<span class="spacer"></span>' +
        '<span class="muted small">' + new Date(s.savedAt).toLocaleDateString() + '</span></div>' +
        '<div class="swap-pair"><div class="swap-option healthy"><h3>' + esc(s.healthier.name) + '</h3><p class="swap-kind">Healthier alternative</p>' +
        ((s.healthier.diet || []).length ? '<div class="diet-tags">' + s.healthier.diet.map((k) => '<span class="tag blue">' + esc(FB.ui.dietLabel(k)) + '</span>').join('') + '</div>' : '') +
        '<p class="small">' + esc(s.healthier.how) + '</p>' +
        (s.healthier.kcal ? '<div class="small kcal">≈ ' + FB.ui.fmt(s.healthier.kcal) + ' kcal' + (orig ? ' (vs ' + FB.ui.fmt(orig) + ')' : '') + '</div>' : '') +
        (s.healthier.inr != null && s.original && s.original.inr != null && s.original.inr > s.healthier.inr ? '<div class="small money">Saves about ' + FB.ui.inr(s.original.inr - s.healthier.inr) + '</div>' : '') +
        '<button type="button" class="btn secondary sm" data-recipe style="margin-top:8px">View recipe</button></div>' +
        '<div class="swap-option lighter"><h3>' + esc(s.lighter.name) + '</h3><p class="swap-kind">Lighter way to enjoy the real thing</p><p class="small">' + esc(s.lighter.how) + '</p>' +
        (s.lighter.kcal ? '<div class="small kcal">≈ ' + FB.ui.fmt(s.lighter.kcal) + ' kcal</div>' : '') + '</div></div>' +
        '<div><label>Notes</label><textarea placeholder="How did it go?" maxlength="300">' + esc(s.note || '') + '</textarea></div>' +
        '<div class="row end"></div>';

      card.querySelector('[data-recipe]').addEventListener('click', () => {
        const h = s.healthier;
        if (h.recipe && h.recipe.steps) FB.ui.modal(FB.ui.recipeHtml(Object.assign({ source: 'builtin' }, h.recipe)), 'Recipe: ' + h.name);
        else FB.ui.showRecipe(h.name, h.how);
      });
      const note = card.querySelector('textarea');
      note.addEventListener('change', () => { update(s.id, { note: note.value }); FB.ui.toast('Note saved.'); });

      const actions = card.querySelector('.row.end');
      const tried = document.createElement('button');
      tried.type = 'button';
      tried.className = 'btn sm ' + (s.tried ? 'secondary' : '');
      tried.textContent = s.tried ? 'Mark as not tried' : 'Mark as tried';
      tried.addEventListener('click', () => { update(s.id, { tried: !s.tried }); render(); summary(); });
      const again = document.createElement('a');
      again.className = 'btn secondary sm';
      again.href = 'swapper.html?craving=' + encodeURIComponent(s.craving);
      again.textContent = 'Open in swapper';
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'btn danger sm';
      del.textContent = 'Delete';
      del.addEventListener('click', () => {
        FB.swaps.saveAll(FB.swaps.all().filter((x) => x.id !== s.id));
        render(); summary();
        FB.ui.toast('Deleted.');
      });
      const plan = document.createElement('a');
      plan.className = 'btn secondary sm';
      plan.href = 'planner.html';
      plan.textContent = 'Plan it';
      actions.append(again, plan, tried, del);
      host.append(card);
    });
  }

  $('search').addEventListener('input', render);
  document.querySelectorAll('[data-filter]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach((x) => x.classList.toggle('on', x === b));
    render();
  }));

  $('export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(FB.swaps.all(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fitbite-saved-swaps.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  // Two-tap confirm instead of a browser dialog
  $('clear').addEventListener('click', () => {
    if (!FB.swaps.all().length) return;
    if (!clearArmed) {
      clearArmed = true;
      $('clear').textContent = 'Tap again to clear';
      setTimeout(() => { clearArmed = false; $('clear').textContent = 'Clear all'; }, 3000);
      return;
    }
    FB.swaps.saveAll([]);
    clearArmed = false;
    $('clear').textContent = 'Clear all';
    render(); summary();
  });

  window.addEventListener('fitbite:changed', () => { render(); summary(); });
  render();
  summary();
})();
