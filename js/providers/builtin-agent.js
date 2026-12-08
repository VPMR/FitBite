/*
 * Built-in provider, part 3 of 3: the agent ("Ask FitBite") turns a typed request into app actions.
 * Loads after builtin.js and builtin-food.js, then registers the whole built-in provider.
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  const BI = FB._builtin;
  const { swapCraving, moodCravings, normaliseFood, estimateFood } = BI;
  // ---------- Agent: turn a typed request into app actions ----------
  const PAGES = { water: 'water.html', hydration: 'water.html', swap: 'swapper.html', swapper: 'swapper.html', craving: 'swapper.html', cravings: 'swapper.html',
    bmi: 'tracker.html', calorie: 'tracker.html', calories: 'tracker.html', food: 'tracker.html', tracker: 'tracker.html', meals: 'tracker.html', weight: 'tracker.html', macros: 'tracker.html',
    habits: 'habits.html', sleep: 'habits.html', steps: 'habits.html', checkin: 'habits.html',
    planner: 'planner.html', plan: 'planner.html', grocery: 'planner.html', groceries: 'planner.html', recipes: 'planner.html', shopping: 'planner.html',
    progress: 'progress.html', charts: 'progress.html', badges: 'progress.html', streaks: 'progress.html', journal: 'progress.html', savings: 'progress.html',
    settings: 'settings.html', backup: 'settings.html', export: 'settings.html', theme: 'settings.html',
    saved: 'saved.html', favourites: 'saved.html', favorites: 'saved.html', home: 'index.html', dashboard: 'index.html', pet: 'index.html', profile: 'profiles.html', profiles: 'profiles.html' };

  function mealNow() {
    const h = new Date().getHours();
    return h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snack';
  }

  // Words that name a workout type (see FitBite.data.workouts.TYPES).
  const WORKOUT_WORDS = [
    ['briskWalk', /\bbrisk(ly)? walk/], ['run', /\b(ran|run|running|jog|jogged|jogging)\b/], ['walk', /\b(walk|walked|walking|stroll)\b/],
    ['cycle', /\b(cycle|cycled|cycling|bike|biked|biking|spin)\b/], ['gym', /\b(gym|weights?|lifting|lifted|strength|workout|worked out|exercise|exercised)\b/],
    ['yoga', /\b(yoga|pilates|stretching|surya namaskar)\b/], ['dance', /\b(dance|danced|dancing|zumba|aerobics)\b/], ['swim', /\b(swim|swam|swimming)\b/],
    ['sport', /\b(cricket|badminton|football|soccer|tennis|basketball|volleyball|kabaddi|table tennis|squash)\b/], ['hiit', /\b(hiit|circuit|crossfit|burpees|skipping|jump rope)\b/],
    ['chores', /\b(housework|cleaning|gardening|mopping)\b/]
  ];
  /** { type, word } for the first workout word in the text, or null. */
  function workoutType(t) {
    for (const [type, re] of WORKOUT_WORDS) {
      const m = t.match(re);
      if (m) return { type, word: m[0] };
    }
    return null;
  }
  function workoutMinutes(t) {
    if (/\bhalf an? hour\b/.test(t)) return 30;
    if (/\b(an|one) hour\b/.test(t)) return 60;
    let m = t.match(/\b(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b(?:\s*(?:and\s*)?(\d+)\s*(?:m|min|mins|minutes?)\b)?/);
    if (m) return Math.round(Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0));
    m = t.match(/\b(\d+)\s*(?:m|min|mins|minutes?)\b/);
    return m ? Number(m[1]) : null;
  }

  function agentCommand({ text, context }) {
    const ctx = context || {};
    const t = normaliseFood(text);
    if (!t) return { reply: 'Tell me what you ate or drank, your weight, or a craving.', actions: [] };

    // Navigation: "open water", "go to saved swaps"
    let m = t.match(/^(?:open|go to|show(?: me)?|take me to)\s+(?:the\s+|my\s+)?(\w+)/);
    if (m && PAGES[m[1]]) return { reply: 'Opening ' + m[1] + '.', actions: [{ type: 'navigate', page: PAGES[m[1]] }] };

    // Weight: "I weigh 68 kg", "my weight is 150 lbs"
    m = t.match(/\b(?:i weigh|weigh|weight is|my weight|weighed)\s*(?:is\s*|now\s*|in at\s*)?(\d+(?:\.\d+)?)\s*(kg|kgs|kilos?|kilograms?|lb|lbs|pounds?)?\b/);
    if (m) {
      const n = Number(m[1]);
      const kg = m[2] && /^(lb|lbs|pound)/.test(m[2]) ? n / 2.20462 : n;
      return { reply: 'Updated your weight to ' + (Math.round(kg * 10) / 10) + ' kg. Your BMI, calorie target and water goal now use it.', actions: [{ type: 'setWeight', kg: Math.round(kg * 10) / 10 }] };
    }

    // Sleep: "slept 7 hours", "7.5 hours of sleep"
    m = t.match(/\b(?:slept|sleep|sleeping)\s*(?:for\s*|about\s*|around\s*)?(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/) || t.match(/\b(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\s*(?:of\s*)?sleep\b/);
    if (m) {
      const hours = Number(m[1]);
      return { reply: 'Logged ' + hours + ' hours of sleep for last night.' + (hours < 7 ? ' A little short: an earlier night tonight would help.' : ' Nice, that is a solid night.'), actions: [{ type: 'logSleep', hours }] };
    }

    // "Sync my steps", "connect Google Fit": the QR code for phone sync is on Habits.
    if (/\b(sync|connect|link|import)\b/.test(t) && /\b(steps?|phone|fit|health|fitness|samsung|fitbit|watch)\b/.test(t)) {
      return { reply: 'Opening Habits. Scan the QR code under "Sync steps from your phone" and your phone will send its step count here.', actions: [{ type: 'navigate', page: 'habits.html' }] };
    }

    // Workouts: "did 30 min yoga", "ran for 20 minutes", "played badminton for an hour"
    const wo = workoutType(t);
    const wMin = workoutMinutes(t);
    if (wo && wMin && wMin <= 600 && !/\bsteps?\b/.test(t)) {
      // Name it the way the person did ("badminton", "yoga"), or by its type for verbs like "ran".
      const label = /^(cricket|badminton|football|soccer|tennis|basketball|volleyball|kabaddi|table tennis|squash|yoga|pilates|zumba|aerobics|hiit|crossfit|gym|cycling|swimming|gardening|housework|cleaning)$/.test(wo.word)
        ? wo.word : ((FB.data && FB.data.workouts.TYPES[wo.type]) || { label: 'exercise' }).label.toLowerCase();
      return { reply: 'Logged ' + wMin + ' minutes of ' + label + '. It counts toward today\'s calorie budget.', actions: [{ type: 'logWorkout', workout: wo.type, minutes: wMin }] };
    }

    // Steps: "walked 8000 steps", "8k steps"
    m = t.match(/\b(\d+(?:\.\d+)?)\s*(k)?\s*steps\b/);
    if (m) {
      const steps = Math.round(Number(m[1]) * (m[2] ? 1000 : 1));
      return { reply: 'Logged ' + steps.toLocaleString() + ' steps for today.', actions: [{ type: 'logSteps', steps }] };
    }

    // Mood: "I'm stressed", "feeling bored"
    m = t.match(/\b(?:i'?m|i am|feeling|feel|so)\s+(?:so\s+|really\s+|very\s+|a bit\s+)?(stressed|bored|tired|sad|low|down|anxious|nervous|celebrating|happy|starving|hungry)\b/);
    if (m && !/\b(ate|had|log|drank)\b/.test(t)) {
      const key = { low: 'sad', down: 'sad', nervous: 'anxious', happy: 'celebrating', starving: 'hungry' }[m[1]] || m[1];
      const mc = moodCravings({ mood: key });
      return { reply: mc.message + ' ' + mc.nonFood, actions: [] };
    }

    // Credit and savings questions
    if (/\b(credit|credits|debt|saved|savings|rupees)\b/.test(t) && ctx.creditBalance != null) {
      return { reply: 'Your treat credit is ' + ctx.creditBalance + (ctx.creditBalance < 0 ? ' (that is craving debt; a couple of swaps will clear it)' : '') + '. Swaps have saved you about ₹' + (ctx.inrSaved || 0) + ' so far.', actions: [] };
    }

    // Craving: "craving pizza", "I want chocolate"
    m = t.match(/\b(?:craving|crave|i want|i fancy|feel like|swap)\s+(?:some\s+|a\s+|an\s+|for\s+)?(.+)/);
    if (m && !/\b(log|add|track)\b/.test(t)) {
      const swap = swapCraving({ craving: m[1] });
      return {
        reply: 'For ' + m[1] + ': try ' + swap.healthier.name + ' (about ' + swap.healthier.kcal + ' kcal), or ' + swap.lighter.name.charAt(0).toLowerCase() + swap.lighter.name.slice(1) + '.',
        actions: [{ type: 'openSwap', craving: m[1] }]
      };
    }

    // Questions
    if (/\?$/.test(String(text).trim()) || /^(how|what|why|should|can|is|am|do|does)\b/.test(t)) {
      if (/\bwater|hydrat|drink\b/.test(t) && ctx.waterGoalMl) {
        const left = Math.max(0, ctx.waterGoalMl - (ctx.waterTodayMl || 0));
        return { reply: 'Your goal today is ' + ctx.waterGoalMl + ' ml. You have had ' + (ctx.waterTodayMl || 0) + ' ml, so ' + left + ' ml to go.', actions: [] };
      }
      if (/calorie|kcal|eat/.test(t)) {
        if (!ctx.kcalTarget) return { reply: 'Add your age, height and weight on the BMI & Calories page and I can work out your daily target.', actions: [] };
        const left = Math.round(ctx.kcalTarget - (ctx.kcalToday || 0));
        return { reply: 'Your target is about ' + Math.round(ctx.kcalTarget) + ' kcal. You have logged ' + (ctx.kcalToday || 0) + ', so ' + (left >= 0 ? left + ' kcal left.' : Math.abs(left) + ' kcal over.'), actions: [] };
      }
    }

    // Food and drink: "2 eggs, toast and a latte for breakfast", "drank 500 ml water"
    const est = estimateFood({ text });
    const known = est.items.filter((x) => x.matched);
    if (known.length) {
      const meal = est.meal || mealNow();
      const actions = [];
      const parts = [];
      known.forEach((x) => {
        if (x.drink) actions.push({ type: 'logWater', ml: x.ml, drink: x.drink });
        if (x.kcal > 0) actions.push({ type: 'logFood', name: x.name, kcal: x.kcal, meal, protein: x.protein, carbs: x.carbs, fat: x.fat });
        parts.push(x.name.toLowerCase() + (x.kcal > 0 ? ' (' + x.kcal + ' kcal)' : ''));
      });
      const kcal = known.reduce((s, x) => s + x.kcal, 0);
      let reply = 'Logged ' + parts.join(', ') + '.';
      if (kcal > 0) reply += ' That is about ' + kcal + ' kcal for ' + meal.toLowerCase() + '.';
      if (est.unknown.length) reply += ' I could not estimate ' + est.unknown.join(', ') + ', so add it on the BMI & Calories page.';
      return { reply, actions };
    }

    return {
      reply: 'I can log food ("2 eggs and toast for breakfast"), water ("drank 500 ml water"), your weight ("I weigh 68 kg"), find a swap ("craving pizza"), or open a page ("open water").',
      actions: []
    };
  }

  BI.handlers.agentCommand = agentCommand;

  FB.skill.registerProvider({
    name: 'builtin',
    async handle(task, input) {
      const fn = BI.handlers[task];
      if (!fn) throw new Error('Built-in provider cannot handle ' + task);
      return fn(input || {});
    }
  });
})();
