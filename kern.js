/* ABIdasmuss – gemeinsamer Kern aller Fächer (VBWL, Geso, Deutsch, Geschichte)
   Speicher, Krypto, Fenster, Farben, Timer, Upload und Sternenhimmel. Was nur ein Fach betrifft, steht in dessen app.js.
   Einstellungen je Seite stehen als data-Attribute am Script-Tag (kein Inline-Skript, damit die CSP nur eigene Dateien erlaubt):
     data-v       Version der verschlüsselten Dateien (?v=…, bei Änderungen an data/ erhöhen)
     data-upload  Adresse des Upload-Dienstes
     data-chat    Fach des Gruppenchats, data-chat-key = Name des Schlüssels im sessionStorage */
window.AbiKern = (() => {
  'use strict';
  const SKRIPT = document.currentScript, CFG = SKRIPT.dataset;
  const WURZEL = new URL('.', SKRIPT.src).href;      // Ordner von kern.js = Startordner der Seite
  window.__V = CFG.v || '1';
  if (CFG.upload) window.__UPLOAD = CFG.upload;
  if (CFG.chat) window.__CHAT = { fach: CFG.chat, keyName: CFG.chatKey };
  const UPLOAD = CFG.upload || '';

  /* ---------- Speicher (sicher gekapselt) ---------- */
  const store = {
    get(s, k) { try { return window[s].getItem(k); } catch { return null; } },
    set(s, k, v) { try { window[s].setItem(k, v); } catch {} },
    del(s, k) { try { window[s].removeItem(k); } catch {} },
  };


  /* ---------- Krypto ---------- */
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const toB64 = buf => { const u = new Uint8Array(buf); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  async function deriveKey(pw, salt = window.__META.salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64(salt), iterations: window.__META.iter, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
  }
  async function decrypt(k, blob) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(blob.iv) }, k, b64(blob.ct));
    return new TextDecoder().decode(pt);
  }
  const importKey = raw => crypto.subtle.importKey('raw', b64(raw), { name: 'AES-GCM' }, true, ['decrypt']);
  // Passt der Schlüssel? Die Prüfsumme in meta.js ist ein bekannter, verschlüsselter Text
  async function keyPasst(k, blob, soll) {
    try { return (await decrypt(k, blob)) === soll; } catch { return false; }
  }
  async function decryptFile(k, url) {
    const res = await fetch(url + '?v=' + (window.__V || '1'));
    if (!res.ok) throw new Error('Datei nicht gefunden: ' + url);
    const buf = new Uint8Array(await res.arrayBuffer());
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.subarray(0, 12) }, k, buf.subarray(12));
  }

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src + '?v=' + (window.__V || '1'); s.onload = res; s.onerror = () => rej(new Error('Laden fehlgeschlagen: ' + src));
      document.head.appendChild(s);
    });
  }
  // Laufende Ladevorgänge merken, damit parallele Aufrufe dieselbe Datei nicht doppelt laden/entschlüsseln
  const once = (store, id, fn) => store[id] || (store[id] = fn().catch(e => { delete store[id]; throw e; }));

  /* ---------- Fenster ---------- */
  function openModal(id) { if (id === 'datenschutz') ladeDatenschutz(); document.getElementById('m-' + id).classList.add('open'); }
  function closeModals() { document.querySelectorAll('.modal.open').forEach(m => m.classList.remove('open')); }
  // Die Datenschutzerklärung gibt es nur einmal (datenschutz.html); das Fenster lädt sie beim ersten Öffnen
  async function ladeDatenschutz() {
    const ziel = document.getElementById('dsInhalt');
    if (!ziel || ziel.dataset.da) return;
    try {
      const r = await fetch(WURZEL + 'datenschutz.html');
      if (!r.ok) throw new Error(r.status);
      const box = new DOMParser().parseFromString(await r.text(), 'text/html').querySelector('.box');
      box.querySelectorAll('a[href]').forEach(a => { const h = a.getAttribute('href'); if (!/^[a-z]+:/i.test(h)) a.setAttribute('href', WURZEL + h); });
      ziel.replaceChildren(...[...box.childNodes].map(n => document.importNode(n, true)));
      ziel.dataset.da = '1';
    } catch (e) { ziel.innerHTML = `<p>Konnte gerade nicht geladen werden. <a href="${WURZEL}datenschutz.html">Datenschutzerklärung als eigene Seite öffnen</a></p>`; }
  }

  // Passwort-Formular in einem Fenster: pruefen(passwort) gibt true zurück, wenn es stimmt (und erledigt dann alles Weitere)
  function bindPasswort(formId, feldId, fehlerId, knopfId, pruefen) {
    const form = document.getElementById(formId), feld = document.getElementById(feldId), btn = document.getElementById(knopfId), text = btn.textContent;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      btn.disabled = true; btn.textContent = 'PRÜFE …';
      let ok = false;
      try { ok = await pruefen(feld.value.trim()); } finally { btn.disabled = false; btn.textContent = text; }
      if (ok) return;
      document.getElementById(fehlerId).hidden = false;
      const box = form.closest('.modal-box');
      box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      feld.select();
    });
  }
  function zeigePasswort(fenster, feldId, fehlerId) {
    const feld = document.getElementById(feldId);
    document.getElementById(fehlerId).hidden = true; feld.value = '';
    openModal(fenster); setTimeout(() => feld.focus(), 50);
  }
  const rohSchluessel = async k => toB64(await crypto.subtle.exportKey('raw', k));

  /* ---------- Hilfen ---------- */
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const twoTone = t => { const w = t.split(' '); if (w.length < 2) return `<span class="hl">${esc(t)}</span>`; const l = w.pop(); return `${esc(w.join(' '))} <span class="hl">${esc(l)}</span>`; };
  const plain = html => { const d = document.createElement('div'); d.innerHTML = html; return d.textContent || ''; };
  const mb = n => (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
  const isNew = v => v.added && (Date.now() - new Date(v.added).getTime()) < 21 * 864e5;
  const isSN = v => v && v.tag === 'schueler';
  function topicChips(list, active, attr = 'data-topic') {
    const topics = [...new Set(list.map(v => v.topic))];
    return `<div class="chips">${['alle', ...topics].map(o => `<button class="chip${o === active ? ' on' : ''}" ${attr}="${esc(o)}">${o === 'alle' ? 'ALLE THEMEN' : esc(o.toUpperCase())}</button>`).join('')}</div>`;
  }

  /* ---------- Hell/Dunkel ---------- */
  const themeBtn = document.getElementById('themeBtn');
  function setTheme(t, save) {
    document.documentElement.dataset.theme = t;
    themeBtn.textContent = t === 'light' ? '🌙' : '☀️';
    themeBtn.title = t === 'light' ? 'Dunkler Modus' : 'Heller Modus';
    themeBtn.setAttribute('aria-label', themeBtn.title);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'light' ? '#f4f6fb' : '#05070f');
    if (save) store.set('localStorage', 'abi-theme', t);
  }
  setTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', false);
  themeBtn.addEventListener('click', () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true));

  /* ---------- Hintergrundfarbe (Farbtabelle) ---------- */
  const PALETTE = '000c82,0923a4,08349b,014393,055899,0872a1,0b89a7,0b889b,0c8790,0b8783,0b8674,0c8664,0e8653,2d8450,49834a,568248,6a8045,787f43;0000e1,002be8,034be0,036bf0,0a8adc,0faada,00ffff,13e0cf,14e5c2,12e1b3,11e8a4,11f48f,13fa75,45e274,6cd773,8ad271,a0d170,b6cf70;1731d6,1244da,1657d8,1d73d5,2194d7,23afd8,2edad9,23ded1,22e1c3,20e4b5,20e6a8,26e896,30ea85,4ce17a,6cd773,8dd577,a1d170,b6ce6f;3159d2,275bd3,316fd2,2d7ed4,379ed6,3cb6d7,40d7d8,38d9d1,33ddc3,31dfb9,3be0ac,3de29f,45e18f,4de17a,6fd977,8dd577,a3d275,b6ce6f;4976d2,457cd1,4381d2,4d96d5,4da9d7,4fbed7,53d7d9,50d7d3,49d9c6,4fdabc,56ddb4,57deaa,61e09d,67dd8e,82d98c,98d688,b3d793,c1d285;70a2d9,70a2d9,70a2d9,69a7d7,66b6da,66c4d7,67d4d5,67d4d5,67d3d4,65d4d8,6cdbba,70ddb5,77e0a9,79de9a,8edb98,a3d996,b3d794,c4d591;88bceb,88bceb,88bceb,88c0e2,89c8e1,8bd1e0,80d7d9,7ed6d8,79d7cc,7adbc7,81ddc0,86debf,8ce0b5,8adea8,9bdda5,acd9a1,badb9f,cbd89c;97c6e2,97c6e2,96c7e1,91c4df,94cee0,8fd2df,93dbdb,92dbdb,8fdad0,90ddcc,8dddc4,96dfc7,9be2bf,9ae1b4,a2e0b2,b7deae,c2ddaa,d1dba8;aad9eb,aad9eb,abd9ea,abd9ea,a5d8e3,a3dde2,a3dde2,a8dfdc,a3ded5,a5e1d2,a2e2cd,a5e1ce,a0e5c2,aae4c0,b5e1bc,bfe1ba,cae0b5,d7deb2;bfe5e7,bee6e7,c2e7e7,c2e7e7,c2e7e7,c2e7e7,c2e7e7,bce5e2,b5e3db,b5e5d8,b2e4d2,b2e4d2,b1e7cc,b8e7ca,bfe6c6,c7e4c2,d1e3be,dbe1bb;c9e9e5,c8e9e6,caeae6,cbe9e6,cbeae6,cbeae6,caeae7,c4e9e4,c2e9e1,c0eade,c0e9d9,bfead9,c1ead2,c1ead2,c7e9ce,cde6c9,d5e7c8,e0e5c2;d1f2ef,d1f2ef,d1f2ef,d1f2ef,d1f2ef,d1f2ef,d1f2ef,c8e9e4,c4e8df,c1eadd,c4ebdb,c4ecd9,c3ecd7,c6ead5,cae9d1,d0e8cd,d7e6c8,e0e6c5;a6783b,ac7336,b3692f,bf5e26,cb511c,c5481d,ff3c0d,d53e26,c7403b,bd4052,b84160,b4426d,b1437c,913d84,793789,60308f,3e2596,291fba;d1cb71,debd69,fbaf61,ffa055,ff8d47,ff6c29,ff5415,ff543e,fd5963,ff577b,ff5891,ff5aa1,ff5aac,ff52b1,ae46b4,803cb9,5c31c1,3b26c9;d1d086,dcbe6d,fab064,ffa35c,ff914e,ff7737,ff5b1c,ff5c3e,fd5f5f,ff6076,ff6094,ff5fa4,ff61ae,dd55b3,ad51b5,8648ba,623fc0,4b3fc5;d1d087,d7c375,fab064,ffaa67,ff914e,ff8344,ff6629,ff6849,fe6b67,ff6a7e,ff6c99,ff6aa7,ff6cb2,ff61ae,b25fb8,8d5abc,6d52c0,5a54c5;d1d086,d8c57f,e2bb7a,fab075,ffa167,ff9051,ff763c,ff7a57,fe7a73,ff7b88,ff7aa1,ff78ae,ff79b6,d771ba,b771bc,976ec0,7d6ac3,6b6bc7;d3d391,d7cb8c,dec187,eab984,ffad76,ff9f62,ff8a51,ff8b65,fe8a7d,ff8a91,ff8aa9,ff86b4,ff88bd,d683bf,bd84c0,a182c2,8b81c6,7c81c7;d7d59b,d9cf97,ddc894,e4c292,f0b684,ffaa6f,ff9f67,ff9b72,fe9a89,ff9a9c,ff99b3,ff96bd,ff98c2,d794c4,c396c5,ac98c8,9b99c9,8c96ca;dbd9a6,ddd4a2,dfd09f,e4cb9f,e8c092,fbb17a,f7b278,ffa883,fea89b,ffa9aa,ffa9bd,ffa7c7,ffa7cb,dda6ca,c9a8cb,b8aacd,aaadce,9caace;dfddaf,e1d9ad,e2d7ac,e5d4ac,e6cda3,e7c395,e5bd87,fcba9c,febaab,f9b8af,ffb7c6,ffb4ce,ffb5d1,e1b5d1,d1b9d2,c2bbd3,b8c1d6,aabcd3;e2e1b8,e3e0b8,e5ddb7,e8dcb7,e7d7b2,e5d0a9,e3cda1,eccbaf,edc9ba,f7c7c4,fac3ce,ffc1d7,f5c2d7,d9c7d9,d9c7d9,c9c9d9,c2d0dd,b5cad8;e6e4bf,e6e3bf,e8e3be,e6e2be,e5e0bc,e6dcb7,e6dbb7,e8d7bc,ecd3c3,f0d0cb,f4ccd4,f5cbdc,f5cadd,eacdde,eacdde,d2d5e0,cadae0,c0d9df;e7e5c2,e7e3bf,e6e5c2,e7e5c2,e8e5c2,e5e4c0,e7e4c2,e7e2c4,e9d9c7,f0d5cf,f3d1d8,f6cfe0,f3cede,ebd0df,dfd4e1,d6d9e1,d0e2e5,cae7e4;000000,1e2020,2d2f30,3e4041,4f5252,5f6262,666666,6f7372,818484,909494,999999,9fa2a3,adb0b0,b8bbbb,c4c6c6,cccccc,d4d5d5,ffffff'.split(';').map(r => r.split(',').map(c => '#' + c));
  const lum = hex => { const v = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
  let colorMode = 'bg';   // 'bg' = Hintergrund, 'fg' = Schrift
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
  const curVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  function markSwatches() {
    const cur = colorMode === 'bg' ? curVar('--userbg') : curVar('--userfg');
    document.querySelectorAll('#bgGrid .sw').forEach(b => b.classList.toggle('on', b.dataset.c === cur));
    document.querySelectorAll('.bgtab').forEach(t => t.classList.toggle('on', t.dataset.mode === colorMode));
    document.getElementById('bgHint').textContent = colorMode === 'bg'
      ? 'Such dir eine Hintergrundfarbe aus. Hell oder dunkel stellt sich automatisch passend ein.'
      : 'Such dir eine Farbe für Überschriften und Beschriftungen aus. Aufgaben- und Lösungstext bleiben unverändert.';
    // Lesbarkeit: Schrift gegen die Kästen (dunkel bzw. weiß)
    const panel = document.documentElement.dataset.theme === 'light' ? '#ffffff' : '#0f131c';
    const fg = curVar('--userfg') || (document.documentElement.dataset.theme === 'light' ? '#0270a0' : '#38d6ff');
    const k = contrast(fg, panel), pv = document.getElementById('fgPreview');
    pv.style.background = panel; pv.style.color = fg;
    pv.querySelector('b').textContent = k >= 4.5 ? '✓ gut lesbar' : k >= 3 ? '~ noch lesbar' : '⚠️ schwer lesbar';
    pv.querySelector('b').className = k >= 4.5 ? 'ok' : k >= 3 ? 'mid' : 'bad';
  }
  function setBg(c) {
    const root = document.documentElement;
    if (c) { root.style.setProperty('--userbg', c); root.classList.add('custombg'); setTheme(lum(c) > .22 ? 'light' : 'dark', true); }
    else { root.style.removeProperty('--userbg'); root.classList.remove('custombg'); }
    c ? store.set('localStorage', 'abi-bg', c) : store.del('localStorage', 'abi-bg');
    markSwatches();
  }
  function setFg(c) {
    const root = document.documentElement;
    if (c) { root.style.setProperty('--userfg', c); root.classList.add('customfg'); }
    else { root.style.removeProperty('--userfg'); root.classList.remove('customfg'); }
    c ? store.set('localStorage', 'abi-fg', c) : store.del('localStorage', 'abi-fg');
    markSwatches();
  }
  document.getElementById('bgBtn')?.addEventListener('click', () => {
    const g = document.getElementById('bgGrid');
    if (!g.childElementCount) {
      g.innerHTML = PALETTE.map((row, i) => (i === 12 ? '<div class="bgsep">Komplementärfarben</div>' : '') + '<div class="bgrow">' +
        row.map(c => `<button class="sw" data-c="${c}" style="background:${c}" title="${c.toUpperCase()}" aria-label="Farbe ${c.toUpperCase()}"></button>`).join('') + '</div>').join('');
      g.addEventListener('click', e => { const b = e.target.closest('.sw'); if (b) (colorMode === 'bg' ? setBg : setFg)(b.dataset.c); });
      document.querySelectorAll('.bgtab').forEach(t => t.addEventListener('click', () => { colorMode = t.dataset.mode; markSwatches(); }));
    }
    markSwatches();
    openModal('bg');
  });
  document.getElementById('bgReset')?.addEventListener('click', () => { if (colorMode === 'bg') { setBg(null); setTheme('dark', true); markSwatches(); } else setFg(null); });

  document.getElementById('fsBtn').addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen?.(); else document.documentElement.requestFullscreen?.();
  });

  /* ---------- Timer ---------- */
  const timers = {};          // id -> { acc, start, total, lb, label, beeped }
  let activeTimer = null;     // id des zuletzt gestarteten Timers
  const fmt = ms => { const neg = ms < 0; ms = Math.abs(ms); const s = Math.floor(ms / 1000); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sec = s % 60;
    return (neg ? '+' : '') + (h ? h + ':' + String(m).padStart(2, '0') : String(m).padStart(2, '0')) + ':' + String(sec).padStart(2, '0'); };
  const elapsed = tm => tm.acc + (tm.start ? Date.now() - tm.start : 0);
  function beep() {
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      [0, .35, .7].forEach(d => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(.0001, ac.currentTime + d); g.gain.exponentialRampToValueAtTime(.25, ac.currentTime + d + .02); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + d + .25);
        o.start(ac.currentTime + d); o.stop(ac.currentTime + d + .3); });
    } catch {}
  }
  const pill = document.createElement('a');
  pill.className = 'timerpill'; pill.hidden = true;
  document.body.appendChild(pill);
  function tick() {
    for (const id in timers) {
      const tm = timers[id], el = elapsed(tm), left = tm.total - el, over = left < 0;
      if (over && tm.start && !tm.beeped) { tm.beeped = true; beep(); }
      const box = document.querySelector(`.timer[data-id="${id}"]`);
      if (box) {
        box.querySelector('.tdisp').textContent = fmt(over ? left : left + 999);
        box.classList.toggle('over', over); box.classList.toggle('running', !!tm.start);
        box.querySelector('.tbar i').style.width = Math.min(100, el / tm.total * 100) + '%';
        box.querySelector('.tstart').textContent = tm.start ? '❚❚ PAUSE' : (el ? '▶ WEITER' : '▶ START');
        box.querySelector('.tstate').textContent = over ? 'Zeit abgelaufen – Überzeit' : tm.start ? 'läuft …' : el ? 'pausiert' : 'bereit';
        const min = el / 60000;
        box.querySelectorAll('.plan li').forEach(li => {
          const a = +li.dataset.a, e = +li.dataset.e;
          li.classList.toggle('done', min >= e); li.classList.toggle('now', min >= a && min < e);
        });
      }
    }
    const tm = activeTimer && timers[activeTimer];
    const onPage = activeTimer && document.querySelector(`.timer[data-id="${activeTimer}"]`);
    if (tm && tm.start && !(onPage && onPage.dataset.visible === '1')) {
      const left = tm.total - elapsed(tm);
      pill.hidden = false; pill.href = `#/lb/${tm.lb}/${activeTimer}`;
      pill.classList.toggle('over', left < 0);
      pill.innerHTML = `<span>⏱</span><b>${fmt(left < 0 ? left : left + 999)}</b><small>${esc(tm.label)}</small>`;
    } else pill.hidden = true;
  }
  let ticker = null;
  function syncTicker() {
    const running = Object.values(timers).some(tm => tm.start);
    if (running && !ticker) ticker = setInterval(tick, 250);
    else if (!running && ticker) { clearInterval(ticker); ticker = null; tick(); }
  }


  function timerHTML(t, lbn, hinweis) {
    if (!timers[t.id]) timers[t.id] = { acc: 0, start: null, total: t.minutes * 60000, lb: lbn, label: `${t.year} · ${t.nr}`, beeped: false };
    let a = 0;
    const plan = (t.plan || []).map(([nr, be, mins]) => { const li = `<li data-a="${a}" data-e="${a + mins}"><span class="pnr">${esc(nr)}</span><span class="pbe">${be} BE</span><span class="pmin">${mins} min</span><span class="pto">bis ${a + mins}′</span></li>`; a += mins; return li; }).join('');
    return `<div class="box timer" data-id="${t.id}">
      <div class="lbl">⏱ Prüfungs-Timer</div>
      <div class="tdisp">${fmt(t.minutes * 60000 + 999)}</div>
      <div class="tstate">bereit</div>
      <div class="tbar"><i></i></div>
      <div class="tbtns"><button class="btn tstart">▶ START</button><button class="btn ghost treset" title="Zurücksetzen">↺</button></div>
      <p class="tnote">${hinweis}</p>
      ${plan ? `<details class="planbox" open><summary>Zeitplan Teilaufgaben</summary><ol class="plan">${plan}</ol></details>` : ''}
    </div>`;
  }
  function bindTimer(id) {
    const box = document.querySelector(`.timer[data-id="${id}"]`); if (!box) return;
    const tm = timers[id];
    box.querySelector('.tstart').onclick = () => {
      if (tm.start) { tm.acc += Date.now() - tm.start; tm.start = null; }
      else {
        for (const o in timers) if (o !== id && timers[o].start) { timers[o].acc += Date.now() - timers[o].start; timers[o].start = null; }
        tm.start = Date.now(); activeTimer = id;
      }
      syncTicker(); tick();
    };
    box.querySelector('.treset').onclick = () => { tm.acc = 0; tm.start = null; tm.beeped = false; syncTicker(); tick(); };
    if ('IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(e => { box.dataset.visible = e.isIntersecting ? '1' : '0'; tick(); })).observe(box);
    tick();
  }

  function timerReset() { for (const k in timers) delete timers[k]; activeTimer = null; syncTicker(); }

  /* ---------- Upload ---------- */
  // Der Code bleibt nur mit Häkchen dauerhaft auf dem Gerät, sonst bis zum Schließen des Tabs (Schul-PCs!)
  const codeLesen = k => store.get('localStorage', k) || store.get('sessionStorage', k) || '';
  const codeDauerhaft = k => !!store.get('localStorage', k);
  function codeVergessen(k) { store.del('localStorage', k); store.del('sessionStorage', k); }
  function codeMerken(k, code) { codeVergessen(k); store.set(document.getElementById('upmerk').checked ? 'localStorage' : 'sessionStorage', k, code); }
  // u = { fach, speicher (Name im Browser-Speicher), bereich(lb) -> Anzeigename }
  function bindUpload(u) {
    const input = document.getElementById('upfile'), drop = document.getElementById('drop');
    input.onchange = () => { hochladen([...input.files], u); input.value = ''; };
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', e => hochladen([...e.dataTransfer.files], u));
  }
  function b64file(file) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(file); });
  }
  async function hochladen(files, u) {
    const code = document.getElementById('upcode').value.trim();
    const lb = document.getElementById('uplb').value;
    const list = document.getElementById('uplist');
    if (!UPLOAD) { alertRow(list, 'Upload-Dienst noch nicht eingerichtet.'); return; }
    if (!code) { alertRow(list, 'Bitte zuerst den Upload-Code eingeben.'); document.getElementById('upcode').focus(); return; }
    codeMerken(u.speicher, code);
    for (const f of files) {
      const row = document.createElement('div'); row.className = 'uprow';
      row.innerHTML = `<span class="upico">📄</span><div><b>${esc(f.name)}</b><small class="upst">Wird hochgeladen …</small></div>`;
      list.prepend(row);
      const st = row.querySelector('.upst');
      const fail = m => { row.classList.add('err'); st.textContent = '❌ ' + m; };
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { fail('Nur PDF-Dateien sind erlaubt.'); continue; }
      if (f.size > 25 * 1048576) { fail('Datei ist größer als 25 MB.'); continue; }
      try {
        const body = await b64file(f);
        const r = await fetch(UPLOAD + '/upload', { method: 'POST', headers: { 'X-Upload-Code': encodeURIComponent(code), 'X-Fach': u.fach, 'X-LB': lb, 'X-File-Name': encodeURIComponent(f.name), 'Content-Type': 'text/plain' }, body });
        const j = await r.json().catch(() => ({ ok: false, error: 'Antwort unlesbar (' + r.status + ')' }));
        if (!j.ok) { fail(j.error || 'Fehler beim Hochladen'); if (r.status === 401) codeVergessen(u.speicher); continue; }
        row.classList.add('wait'); st.textContent = '⏳ Hochgeladen – wird eingeordnet (ca. 1–2 Minuten) …';
        poll(j.name, code, row, st, u);
      } catch (e) { fail('Keine Verbindung zum Upload-Dienst.'); }
    }
  }
  function alertRow(list, msg) { const d = document.createElement('div'); d.className = 'uprow err'; d.innerHTML = `<span class="upico">⚠️</span><div><b>${esc(msg)}</b></div>`; list.prepend(d); }
  async function poll(name, code, row, st, u, tries = 0) {
    if (!document.body.contains(row)) return;
    if (tries > 60) { st.textContent = '⌛ Dauert länger als erwartet – das Ergebnis kommt als Meldung per E-Mail an den Seitenbetreiber.'; return; }
    try {
      const r = await fetch(UPLOAD + '/status?name=' + encodeURIComponent(name), { headers: { 'X-Upload-Code': encodeURIComponent(code), 'X-Fach': u.fach } });
      const j = await r.json();
      if (j.ok && !j.pending) {
        const x = j.result; row.classList.remove('wait');
        if (x.status === 'ok') {
          row.classList.add('ok');
          if (x.duplikat) st.innerHTML = `♻️ <b>Schon vorhanden</b> – diese Datei ist bereits auf der Seite (${esc(x.titel || '')}, ${esc(u.bereich(x.lb))}) und wurde nicht doppelt eingetragen.`; else
          st.innerHTML = `✅ Veröffentlicht als <b>${esc(u.bereich(x.lb))} · ${esc(x.thema)}</b>` + (x.aufgaben && x.aufgaben.length ? `<br>Passt zu: ${x.aufgaben.map(esc).join(' · ')}` : '<br>Keine passenden Prüfungsaufgaben gefunden.') + '<br><span class="upnote">Kann bis zu 10 Minuten dauern, bis sie bei allen erscheint.</span>';
        } else { row.classList.add('err'); st.textContent = '❌ ' + (x.fehler || 'Konnte nicht verarbeitet werden.'); }
        return;
      }
    } catch {}
    setTimeout(() => poll(name, code, row, st, u, tries + 1), 5000);
  }

  /* ---------- Sternenhimmel ---------- */
  function stars(farbe = '#cfe4ff') {
    const c = document.getElementById('stars'), ctx = c.getContext('2d');
    let pts = [];
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const dpr = Math.min(devicePixelRatio || 1, 2);   // Handys mit 3x-Display: halbe Rechenlast, sieht gleich aus
    let last = 0, rt;
    function size() {
      c.width = innerWidth * dpr; c.height = innerHeight * dpr;
      const n = Math.round(innerWidth * innerHeight / 3500);
      pts = Array.from({ length: n }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, r: Math.random() * 1.3 + .2, p: Math.random() * 6.28, s: Math.random() * .02 + .005 }));
    }
    function draw(now = 0) {
      if (!reduce) requestAnimationFrame(draw);
      if (now - last < 33) return;              // ca. 30 Bilder pro Sekunde reichen für das Funkeln
      const step = last ? Math.min((now - last) / 16.7, 4) : 1; last = now;
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = farbe;
      for (const s of pts) {
        s.p += s.s * step;
        ctx.globalAlpha = .35 + .5 * Math.abs(Math.sin(s.p));
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r * dpr, 0, 6.28); ctx.fill();
      }
    }
    size(); draw(); if (reduce) draw(34);
    addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { size(); if (reduce) { last = 0; draw(34); } }, 150); });
  }


  return { UPLOAD, store, b64, toB64, deriveKey, decrypt, importKey, keyPasst, decryptFile, loadScript, once, openModal, closeModals, bindPasswort, zeigePasswort, rohSchluessel,
    esc, twoTone, plain, mb, isNew, isSN, topicChips, timerHTML, bindTimer, timerReset, codeLesen, codeDauerhaft, bindUpload, stars };
})();
