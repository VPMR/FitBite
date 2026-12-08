/*
 * FitBite configuration.
 *
 * provider: which agent-skill provider every page uses.
 *   'builtin' -> the offline, rule-based suggestions in js/providers/builtin.js (default)
 *   'ai'      -> js/providers/ai-provider.js, which POSTs each task to ai.endpoint
 *
 * To plug in a real AI model: run a small server that calls your model (see README.md),
 * put its URL in ai.endpoint, and set provider to 'ai'.
 * If the AI call fails or returns the wrong shape, FitBite falls back to the built-in suggestions.
 *
 * Never put an API key in this file: it is visible to anyone who opens the page.
 */
window.FitBite = window.FitBite || {};
window.FitBite.config = {
  provider: 'builtin',
  ai: {
    endpoint: '',        // e.g. 'http://localhost:8787/skill'
    timeoutMs: 12000
  }
};
