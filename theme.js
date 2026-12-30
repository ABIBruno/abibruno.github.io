/* ABIdasmuss – gewählte Farben schon vor dem ersten Zeichnen setzen (sonst blitzt die Seite kurz dunkel auf) */
(function () {
  try {
    var d = document.documentElement, farbe = /^#[0-9a-f]{6}$/i;
    if (localStorage.getItem('abi-theme') === 'light') d.dataset.theme = 'light';
    var bg = localStorage.getItem('abi-bg'), fg = localStorage.getItem('abi-fg');
    if (farbe.test(bg || '')) { d.style.setProperty('--userbg', bg); d.classList.add('custombg'); }
    if (farbe.test(fg || '')) { d.style.setProperty('--userfg', fg); d.classList.add('customfg'); }
  } catch (e) { /* Speicher gesperrt: Standardfarben */ }
})();
