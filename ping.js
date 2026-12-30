/* Besuchszähler für Seiten ohne Cookie-Banner (Podcast, Ethik): nur eine Zahl pro Tag und Bereich, keine Kennung.
   Aufruf: <script src="../ping.js" data-fach="podcast"></script> */
(function () {
  try {
    var fach = document.currentScript.dataset.fach, k = 'abi-visit-' + fach;
    if (sessionStorage.getItem(k)) return;
    sessionStorage.setItem(k, '1');
    fetch('https://abidasmuss-upload.brunokmoch08.workers.dev/ping', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ev: 'visit', fach: fach }), keepalive: true }).catch(function () {});
  } catch (e) { /* Zähler darf nie stören */ }
})();
