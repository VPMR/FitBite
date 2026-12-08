/* Loaded in <head> so the saved theme (light or dark) applies before the page paints. */
(function () {
  'use strict';
  var theme = 'light';
  try {
    var id = localStorage.getItem('fitbite:activeUser');
    var prefs = id ? JSON.parse(localStorage.getItem('fitbite:u:' + id + ':prefs') || 'null') : null;
    theme = (prefs && prefs.theme) || localStorage.getItem('fitbite:theme') || 'light';
  } catch (e) { /* storage blocked: stay light */ }
  if (theme === 'system') theme = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
})();
