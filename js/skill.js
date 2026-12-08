/*
 * FitBite agent skill: the ONE module every page talks to.
 *
 * Pages never call a provider directly. They call FitBite.skill.<task>(input), and the skill
 * routes it to the active provider (set in js/config.js), checks the answer's shape, and falls
 * back to the built-in provider if anything goes wrong.
 *
 * Provider contract:
 *   {
 *     name: 'my-provider',
 *     handle(task, input) -> Promise<result>   // task is one of FitBite.skill.TASKS
 *   }
 * Register it with FitBite.skill.registerProvider(provider).
 * The expected result shape for each task is in js/schemas.js (shared with the FitBite server).
 */
(function () {
  'use strict';
  const FB = (window.FitBite = window.FitBite || {});
  const providers = new Map();

  const isStr = (v) => typeof v === 'string' && v.trim().length > 0;
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const isObj = (v) => v && typeof v === 'object';
  const isOption = (o) => isObj(o) && isStr(o.name) && isStr(o.how) && (o.kcal == null || isNum(o.kcal));

  // Lenient on purpose: numbers written as text are read later, so one odd field never throws away the whole meal.
  const isMealItem = (i) => isObj(i) && isStr(i.name);
  const isMealResult = (r) => isObj(r) && Array.isArray(r.items) && r.items.length <= 25 && r.items.every(isMealItem) &&
    (r.feedback == null || (isObj(r.feedback) && isStr(r.feedback.message)));

  /** Result shapes live in js/schemas.js (shared with the server). */
  const SCHEMAS = FB.SCHEMAS || {};

  const VALIDATORS = {
    swapCraving: (r) => isObj(r) && isOption(r.healthier) && isOption(r.lighter),
    waterGoal: (r) => isObj(r) && isNum(r.goalMl) && r.goalMl >= 500 && r.goalMl <= 8000,
    waterTip: (r) => isObj(r) && isStr(r.message),
    bodyInsight: (r) => isObj(r) && Array.isArray(r.messages) && r.messages.length > 0 && r.messages.every(isStr),
    savedSummary: (r) => isObj(r) && isStr(r.headline),
    estimateFood: (r) => isObj(r) && Array.isArray(r.items) && isNum(r.totalKcal) &&
      r.items.every((i) => isObj(i) && isStr(i.name) && (i.kcal == null || isNum(i.kcal))),
    parseMeal: (r) => isMealResult(r),
    photoMeal: (r) => isMealResult(r),
    mealFeedback: (r) => isObj(r) && isStr(r.rating),
    agentCommand: (r) => isObj(r) && isStr(r.reply) && Array.isArray(r.actions) && r.actions.every((a) => isObj(a) && isStr(a.type)),
    moodCravings: (r) => isObj(r) && isStr(r.message),
    cravingOfDay: (r) => isObj(r) && isStr(r.craving) && isObj(r.swap),
    recipe: (r) => isObj(r) && Array.isArray(r.steps) && r.steps.length > 0 && r.steps.every(isStr) && (!r.ingredients || Array.isArray(r.ingredients)),
    planWeek: (r) => isObj(r) && Array.isArray(r.days) && r.days.length === 7,
    groceryList: (r) => isObj(r) && Array.isArray(r.sections),
    dailyCheckin: (r) => isObj(r) && isStr(r.tip),
    progressInsight: (r) => isObj(r) && Array.isArray(r.messages) && r.messages.length > 0,
    petStatus: (r) => isObj(r) && isStr(r.message)
  };

  const TASKS = Object.keys(SCHEMAS);

  function config() { return FB.config || {}; }

  function activeProviderName() {
    const wanted = config().provider || 'builtin';
    return providers.has(wanted) ? wanted : 'builtin';
  }

  /** Runs a provider call with a time limit; on timeout the request itself is cancelled too. */
  function withTimeout(start, ms) {
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { if (ctrl) ctrl.abort(); reject(new Error('Provider timed out')); }, ms);
      Promise.resolve().then(() => start(ctrl ? ctrl.signal : undefined))
        .then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
    });
  }

  /*
   * The built-in provider and its food and swap lists are about 200 KB, so pages that do not
   * need them straight away load them on first use instead of on every page load.
   */
  const BUILTIN_FILES = ['js/providers/food-data.js', 'js/providers/swap-data.js', 'js/providers/builtin.js', 'js/providers/builtin-food.js', 'js/providers/builtin-agent.js'];
  let builtinLoading = null;
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = () => resolve();
      s.onerror = () => { s.remove(); reject(new Error('Could not load ' + src)); };
      document.head.append(s);
    });
  }
  function ensureBuiltin() {
    if (providers.has('builtin')) return Promise.resolve();
    if (!builtinLoading) {
      const present = (f) => Array.from(document.scripts).some((s) => s.getAttribute('src') === f);
      builtinLoading = BUILTIN_FILES.filter((f) => !present(f))
        .reduce((p, f) => p.then(() => loadScript(f)), Promise.resolve())
        .catch((err) => { builtinLoading = null; throw err; });
    }
    return builtinLoading;
  }

  /*
   * To save AI requests (free tiers have limits), only these tasks ever go to an AI model.
   * They are all things the user explicitly asks for. Automatic tips, goals and summaries
   * that run when a page opens always use the built-in logic.
   */
  const AI_TASKS = new Set(['swapCraving', 'agentCommand', 'estimateFood', 'recipe', 'dailyCheckin', 'moodCravings', 'parseMeal', 'photoMeal']);
  /** Reading a photo takes longer than a text task. */
  // Gemini's newer Flash models think before answering, and a meal may need a follow-up question.
  const TASK_TIMEOUT = { photoMeal: 100000, parseMeal: 90000 };

  async function builtinRun(task, input, fellBack) {
    await ensureBuiltin();
    const builtin = providers.get('builtin');
    if (!builtin) throw new Error('Built-in provider is not loaded');
    const result = await builtin.handle(task, input);
    return Object.assign({}, result, { source: 'builtin', fellBack: !!fellBack });
  }

  async function run(task, input) {
    if (!VALIDATORS[task]) throw new Error('Unknown FitBite skill task: ' + task);
    input = input || {};
    const name = AI_TASKS.has(task) ? activeProviderName() : 'builtin';

    // Calorie estimates: use the built-in food list first, and ask the AI only when it
    // doesn't recognise every item.
    if (task === 'estimateFood' && name !== 'builtin') {
      const local = await builtinRun(task, input, false);
      if (local.confidence === 'high') return local;
    }
    // Recipes: use the built-in recipe book first; ask the AI only for dishes it doesn't have.
    if (task === 'recipe' && name !== 'builtin') {
      const local = await builtinRun(task, input, false);
      if (local.found) return local;
    }

    let reason = '';
    if (name !== 'builtin') {
      try {
        const timeout = TASK_TIMEOUT[task] || (config().ai && config().ai.timeoutMs) || 12000;
        const result = await withTimeout((signal) => providers.get(name).handle(task, input, signal), timeout);
        if (VALIDATORS[task](result)) return Object.assign({}, result, { source: name });
        console.warn('[FitBite skill] "' + name + '" returned an unexpected shape for ' + task + '; using built-in.', result);
        reason = 'FitBite AI sent an answer the app could not read.';
      } catch (err) {
        console.warn('[FitBite skill] "' + name + '" failed for ' + task + '; using built-in.', err);
        reason = err && /timed out/.test(err.message) ? 'FitBite AI took too long to answer.' : (err && err.reason) || 'Could not reach FitBite AI.';
      }
    }

    const out = await builtinRun(task, input, name !== 'builtin');
    if (reason) out.fallbackReason = reason;
    return out;
  }

  FB.skill = {
    TASKS,
    SCHEMAS,
    registerProvider(provider) {
      if (!provider || !isStr(provider.name) || typeof provider.handle !== 'function') {
        throw new Error('A provider needs a name and a handle(task, input) function');
      }
      providers.set(provider.name, provider);
    },
    providerName: activeProviderName,
    /** Resolves once the built-in provider and its food and swap lists are loaded. */
    ready: ensureBuiltin,
    providerLabel() {
      return activeProviderName() === 'builtin' ? 'built-in suggestions' : 'FitBite AI';
    },
    run,
    AI_TASKS,
    // Friendly wrappers used by the pages
    /** Runs a task on the built-in provider only (used to fill gaps in an AI answer). */
    builtin: (task, input) => builtinRun(task, input || {}, false),
    swapCraving: (craving, opts) => run('swapCraving', Object.assign({ craving }, opts || {})),
    waterGoal: (profile) => run('waterGoal', profile),
    moodCravings: (mood) => run('moodCravings', { mood }),
    cravingOfDay: (state) => run('cravingOfDay', state),
    recipe: (name, how) => run('recipe', { name, how }),
    planWeek: (state) => run('planWeek', state),
    groceryList: (items) => run('groceryList', { items }),
    dailyCheckin: (state) => run('dailyCheckin', state),
    progressInsight: (state) => run('progressInsight', state),
    petStatus: (state) => run('petStatus', state),
    waterTip: (state) => run('waterTip', state),
    bodyInsight: (state) => run('bodyInsight', state),
    savedSummary: (swaps) => run('savedSummary', { swaps }),
    estimateFood: (text) => run('estimateFood', { text }),
    parseMeal: (state) => run('parseMeal', state),
    photoMeal: (state) => run('photoMeal', state),
    mealFeedback: (state) => run('mealFeedback', state),
    agentCommand: (text, context) => run('agentCommand', { text, context: context || {} })
  };
})();
