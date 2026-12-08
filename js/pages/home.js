(function () {
  'use strict';
  const FB = window.FitBite;
  const D = FB.data;
  const $ = (id) => document.getElementById(id);

  $('quick-swap').addEventListener('submit', (e) => {
    e.preventDefault();
    const v = $('quick-craving').value.trim();
    if (v) location.href = 'swapper.html?craving=' + encodeURIComponent(v);
  });

  $('add-glass').addEventListener('click', () => {
    const goalMl = goal ? goal.goalMl : D.water.goalFor();
    const before = D.water.total();
    FB.agent.logWater(250, 'water');
    FB.ui.toast(before < goalMl && D.water.total() >= goalMl ? 'Daily water goal reached. Your companion says thanks.' : 'Added a 250 ml glass of water.');
    FB.app.changed();
  });

  const me = FB.users.active();
  const now = new Date();
  const h = now.getHours();
  $('today-date').textContent = now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' });
  $('greeting').textContent = (h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening') + (me ? ', ' + me.name : '');

  // "Log a meal" opens the meal logger on the meal for this time of day.
  const calCard = document.querySelector('a.today-card[href="tracker.html"]');
  if (calCard) calCard.href = 'tracker.html?add=' + (h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 18 ? 'Snack' : h < 22 ? 'Dinner' : 'Snack');

  const more = document.querySelector('details[data-fold="home-more"]');
  let goal = null;
  async function render() {
    // The day's kolam: one loop per daily goal
    FB.ui.kolam($('kolam'), D.goalParts(FB.store.dayKey()));

    // Calories left
    const t = D.food.totals(D.food.day());
    const c = { target: D.kcalTarget() }; // includes today's steps and workouts
    const bar = $('s-cal-bar');
    if (c.target) {
      const left = Math.round(c.target - t.kcal);
      $('s-left').textContent = left >= 0 ? FB.ui.fmt(left) : FB.ui.fmt(-left) + ' over';
      bar.querySelector('span').style.width = Math.min(100, (t.kcal / c.target) * 100) + '%';
      bar.classList.toggle('over', left < 0);
      $('s-cal-sub').textContent = FB.ui.fmt(t.kcal) + ' of ' + FB.ui.fmt(c.target) + ' kcal eaten';
    } else {
      $('s-left').textContent = FB.ui.fmt(t.kcal) + ' kcal';
      $('s-cal-sub').textContent = 'Eaten so far. Add your details on Food & BMI to see your budget.';
    }

    // Water
    const water = D.water.total();
    const goalMl = goal ? goal.goalMl : D.water.goalFor();
    $('s-water').textContent = FB.ui.fmt(water) + ' ml';
    $('s-water-bar').style.width = Math.min(100, (water / goalMl) * 100) + '%';
    $('s-water-sub').textContent = 'of ' + FB.ui.fmt(goalMl) + ' ml' + (goal && goal.weather && goal.weatherMl ? ' · +' + goal.weatherMl + ' for ' + Math.round(goal.weather.tempMaxC) + ' C' : '');

    // The tucked-away extras: only draw them when the section is open.
    const pr = D.prefs.get();
    const st = D.steps.get() || 0;
    const w = D.wallet.totals();
    $('more-sub').textContent = FB.ui.fmt(st) + ' steps · ' + (w.balance < 0 ? 'craving debt ' + Math.abs(w.balance) : w.balance + ' treat credit') + (D.checkin.get() ? ' · checked in' : ' · check-in waiting');
    if (more.open) {
      FB.pet.card($('pet'));
      FB.app.checkinCard($('checkin'));
      $('s-steps').textContent = FB.ui.fmt(st);
      $('s-steps-sub').textContent = 'of ' + FB.ui.fmt(pr.stepGoal) + ' steps';
      $('s-credit-label').textContent = w.balance < 0 ? 'Craving debt' : 'Treat credit';
      $('s-credit').textContent = w.balance < 0 ? '-' + Math.abs(w.balance) : String(w.balance);
      $('s-credit').classList.toggle('neg', w.balance < 0);
      $('s-credit-sub').textContent = FB.ui.inr(w.inr) + ' saved with ' + w.swaps + ' swap' + (w.swaps === 1 ? '' : 's');
    }

    const tip = await FB.skill.waterTip({ consumedMl: water, goalMl, hour: new Date().getHours(), entries: D.water.log()[FB.store.dayKey()] || [] });
    $('water-tip').textContent = tip.message;
  }

  async function cotd() {
    const recent = D.journal.all().slice(0, 5).map((j) => (j.matched || j.craving || '').toLowerCase());
    const r = await FB.skill.cravingOfDay({ hour: new Date().getHours(), diet: D.prefs.get().diet || [], recent });
    $('cotd-title').textContent = r.headline;
    $('cotd-why').textContent = r.why;
    $('cotd-link').href = 'swapper.html?craving=' + encodeURIComponent(r.craving);
  }

  window.addEventListener('fitbite:changed', render);
  window.addEventListener('fitbite:fold-open', render);
  render();
  cotd();
  FB.app.computeWaterGoal().then((g) => { goal = g; render(); });
})();
