/*
 * Phone setup page (phone.html), opened on the phone from the QR code in Settings on the PC.
 * Shows the certificate to install and the secure address of the full app.
 */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua)) $('ios-how').open = true;
  else if (/Android/.test(ua)) $('android-how').open = true;

  fetch('/api/phone').then((r) => r.json()).then((j) => {
    if (!j.lan) { $('off').classList.remove('hidden'); $('steps').classList.add('hidden'); return; }
    const url = 'https://' + location.hostname + ':' + j.httpsPort + '/';
    $('open-app').href = url;
    $('app-url').textContent = url;
    if (j.caName) $('ca-name').textContent = j.caName;
    if (j.fingerprint) $('fp').textContent = 'Certificate fingerprint (SHA-256) begins ' + j.fingerprint.slice(0, 23) + '. It matches the one shown in Settings on your PC.';
    // Already on the secure address: step 1 is done.
    if (location.protocol === 'https:') $('open-app').textContent = 'Open FitBite (secure)';
  }).catch(() => {
    $('off').classList.remove('hidden');
    $('steps').classList.add('hidden');
  });
})();
