/*
 * AI provider for the FitBite agent skill.
 *
 * It only registers itself when config.ai.endpoint is set (js/config.js).
 * For each task it POSTs { task, input } to your endpoint and expects JSON back
 * in the shape given for that task in js/schemas.js. Your endpoint is where you call the real model
 * (keep the API key on the server). See README.md for a minimal server example.
 */
(function () {
  'use strict';
  const FB = window.FitBite;
  const ai = (FB.config && FB.config.ai) || {};
  if (!ai.endpoint) return;

  FB.skill.registerProvider({
    name: 'ai',
    async handle(task, input, signal) {
      // Only the task and its input are sent: the server keeps its own copy of the schemas (js/schemas.js).
      const res = await fetch(ai.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task, input }),
        signal
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        const err = new Error('AI endpoint returned ' + res.status);
        err.reason = body.reason || (res.status === 400 && body.error === 'Unknown task'
          ? 'The FitBite server is running older code. Close its window and start it again.' : '');
        throw err;
      }
      return res.json();
    }
  });
})();
