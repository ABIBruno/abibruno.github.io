/* ABIdasmuss – Geso-Abiturtrainer (Gesundheit und Soziales, LK)
   Gleiches Konzept wie der VBWL-Trainer: Inhalte liegen verschlüsselt (AES-GCM, Schlüssel per PBKDF2
   aus dem Passwort) in data/lbN.js und werden erst im Browser nach Passworteingabe entschlüsselt.
   Mit Vorlesungen und Hochladen (eigener Briefkasten-Eingang „eingang-geso/“), ohne Privat-Bereich. */
(() => {
  'use strict';

  const META = window.__META;
  const { UPLOAD, store, deriveKey, decrypt, importKey, keyPasst, decryptFile, loadScript, once, openModal, closeModals, bindPasswort, zeigePasswort, rohSchluessel,
    esc, twoTone, plain, mb, isNew, isSN, topicChips, timerHTML, bindTimer, timerReset, codeLesen, codeDauerhaft, bindUpload, stars } = AbiKern;
  const LB = {
    1: { name: 'Gleich\u00ADgewicht', full: 'Der Mensch im Gleichgewicht (Jgst. 12)', emoji: '⚖️', accent: 'var(--lb1)' },
    2: { name: 'Lernen', full: 'Der lernende Mensch (Jgst. 12)', emoji: '🧠', accent: 'var(--lb2)' },
    3: { name: 'Persönlich\u00ADkeit', full: 'Der Mensch als Persönlichkeit (Jgst. 12)', emoji: '🧩', accent: 'var(--lb3)' },
    4: { name: 'Entwicklung', full: 'Der sich entwickelnde Mensch (Jgst. 12)', emoji: '🌱', accent: 'var(--lb4)' },
    5: { name: 'Unter\u00ADstützung', full: 'Der zu unterstützende Mensch (Jgst. 13)', emoji: '🤝', accent: 'var(--lb5)' },
    6: { name: 'Teilhabe', full: 'Der teilhabende Mensch (Jgst. 13)', emoji: '🌍', accent: 'var(--lb6)' },
  };
  const PART = { P: 'Pflichtaufgabe', W: 'Wahlaufgabe', X: 'Wahl (3 aus 4)' };

  const app = document.getElementById('app');
  const cache = {};
  let key = null;
  let pending = null;

  const KEYNAME = 'abi-geso-key';   // eigener Schlüssel-Speicher, damit sich VBWL und Geso nicht in die Quere kommen

  /* ---------- Schlüssel ---------- */
  const tryKey = k => keyPasst(k, META.check, 'ABIdasmuss-geso-ok');
  async function restoreKey() {
    try { const raw = store.get('sessionStorage', KEYNAME); if (raw) { const k = await importKey(raw); if (await tryKey(k)) key = k; } } catch {}
  }
  // Alle Aufgaben liegen in einer Datei (data/t.js); jede Aufgabe kennt ihre Lernbereiche (lbs)
  const lbLoading = {};
  const sortT = (a, b) => b.year.localeCompare(a.year) || a.nr.localeCompare(b.nr);
  function getTasks() {
    if (cache.t) return Promise.resolve(cache.t);
    return once(lbLoading, 't', async () => {
      if (!window.__ENC || !window.__ENC.t) await loadScript('data/t.js');
      return (cache.t = JSON.parse(await decrypt(key, window.__ENC.t)).tasks.sort(sortT));
    });
  }
  const getLB = async n => ({ tasks: (await getTasks()).filter(t => t.lbs.includes(+n)) });
  let lectCache = null;
  const blobCache = {};
  function getLect() {
    if (lectCache) return Promise.resolve(lectCache);
    return once(lbLoading, 'lect', async () => {
      if (!window.__LECT) { try { await loadScript('data/lect.js'); } catch (e) { return (lectCache = []); } }
      return (lectCache = JSON.parse(await decrypt(key, window.__LECT)));
    });
  }
  const figCache = {};
  function loadFigs() {
    app.querySelectorAll('img[data-fig]').forEach(async img => {
      const id = img.dataset.fig;
      try {
        if (!figCache[id]) figCache[id] = URL.createObjectURL(new Blob([await decryptFile(key, `data/f/${id}.bin`)], { type: 'image/jpeg' }));
        img.src = figCache[id];
      } catch (e) { img.alt = 'Abbildung konnte nicht geladen werden'; }
    });
  }
  /* ---------- Sperre ---------- */
  const lockModal = document.getElementById('m-lock');
  const lockBtn = document.getElementById('lockBtn');

  function updateLockBtn() {
    lockBtn.textContent = key ? '🔓' : '🔒';
    lockBtn.title = key ? 'Wieder sperren' : 'Entsperren';
    lockBtn.setAttribute('aria-label', lockBtn.title);
  }
  function requireUnlock(then) {
    if (key) return then();
    pending = then;
    zeigePasswort('lock', 'pw', 'pwErr');
  }
  bindPasswort('lockForm', 'pw', 'pwErr', 'pwBtn', async pw => {
    const k = await deriveKey(pw);
    if (!await tryKey(k)) return false;
    key = k;
    store.set('sessionStorage', KEYNAME, await rohSchluessel(k));
    window.AbiConsent?.ping('login', 'geso');
    updateLockBtn(); closeModals();
    const p = pending; pending = null;
    p ? p() : render();
    return true;
  });
  lockBtn.addEventListener('click', () => {
    if (key) {
      key = null;
      timerReset();
      for (const k in cache) delete cache[k];
      for (const k in lbLoading) delete lbLoading[k];
      for (const k in figCache) { URL.revokeObjectURL(figCache[k]); delete figCache[k]; }
      for (const k in blobCache) { URL.revokeObjectURL(blobCache[k]); delete blobCache[k]; }
      lectCache = null;
      store.del('sessionStorage', KEYNAME); updateLockBtn();
      location.hash = '#/';
      render();
    } else requireUnlock(render);
  });

  /* ---------- Modals ---------- */
  function dismissModals() {
    if (lockModal.classList.contains('open') && pending && !key) { pending = null; if (!location.hash || location.hash === '#/') render(); else location.hash = '#/'; }
    closeModals();
  }
  document.addEventListener('click', e => {
    const o = e.target.closest('[data-open]'); if (o) openModal(o.dataset.open);
    if (e.target.closest('[data-close]') || e.target.classList.contains('modal')) dismissModals();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.querySelector('.modal.open')) dismissModals(); });
  /* ---------- Hilfen ---------- */
  const label = t => `Abiturprüfung ${t.year} · ${PART[t.part]} · Aufgabe ${t.nr}`;

  function cardHTML(t, lbn) {
    lbn = lbn || t.lbs[0];
    const acc = LB[lbn].accent;
    return `<a class="card" style="--accent:${acc}" href="#/lb/${lbn}/${t.id}">
      <div class="top">
        <span class="badge year">${t.year}</span>
        <span class="badge part">${PART[t.part]} · ${esc(t.nr)}</span>
        <span class="badge be">${t.be} BE · ⏱ ${t.minutes} min</span>
      </div>
      <h3>${twoTone(t.topic)}</h3>
      <p>${t.lbs.map(n => 'LB' + n).join(' · ')} · ${label(t)}</p>
    </a>`;
  }

  /* ---------- Schülernotizen (von Schülern geteilt, Tag 'schueler') ---------- */
  function lectSplit(list, cls) {
    const lv = list.filter(v => !isSN(v)), sn = list.filter(isSN);
    return (lv.length || !sn.length ? `<div class="${cls}">${lv.map(v => lectCardHTML(v)).join('')}</div>` : '') +
      (sn.length ? `<div class="snhead"><span>📝 SCHÜLERNOTIZEN</span><span class="cnt">${sn.length}</span><small>Von Schülern geteilt · nicht von Lehrkräften geprüft</small></div><div class="${cls}">${sn.map(v => lectCardHTML(v)).join('')}</div>` : '');
  }
  function lectCardHTML(v) {
    const acc = LB[v.lb]?.accent || 'var(--cyan)';
    const href = `#/vorlesung/${v.id}`;
    const n = v.tasks ? v.tasks.length : 0;
    return `<a class="card lect" style="--accent:${acc}" href="${href}">
      <div class="top">
        <span class="badge" style="color:${acc};border-color:color-mix(in srgb,${acc} 40%,transparent)">LB${v.lb}</span>
        ${v.topic ? `<span class="badge part">${esc(v.topic)}</span>` : ''}
        <span class="badge">${v.pages} S.</span>
        ${isNew(v) ? '<span class="badge neu">NEU</span>' : ''}
        ${isSN(v) ? '<span class="badge sn">📝 SCHÜLERNOTIZ</span>' : ''}
      </div>
      <h3><span class="docico">📄</span>${twoTone(v.title)}</h3>
      <p>${n ? `Passt zu ${n} Prüfungsaufgabe${n > 1 ? 'n' : ''}` : 'Grundlagen'} · ${mb(v.size)}</p>
    </a>`;
  }

  /* ---------- Seiten ---------- */
  const total = () => META.total || 0;
  const EMPTY = '<p class="empty" style="margin:18px 0">Hier sind noch keine Aufgaben eingetragen – die Prüfungsaufgaben 2017–2026 folgen.</p>';

  function home() {
    const tiles = Object.entries(LB).map(([n, l]) => `
      <a class="tile" style="--accent:${l.accent}" href="#/lb/${n}">
        <span class="lbtag">LB${n}</span>
        ${key ? '' : '<span class="lockbadge">🔒</span>'}
        <span class="emoji">${l.emoji}</span>
        <span class="t">${esc(l.name)}</span>
        <span class="s">${META.lbs[n].count} Aufgaben</span>
      </a>`).join('');
    app.innerHTML = `
      <section class="hero">
        <h1 class="brand">ABIdasmuss</h1>
        <p class="subtitle">Das Geso-Abitur-Universum</p>
        <p class="tagline">Abiturprüfungen 2017 – 2026 · nach Lernbereichen</p>
      </section>
      <div class="searchrow">
        <label class="search"><span>🔍</span><input id="q" type="search" placeholder="Aufgabe suchen …" autocomplete="off"></label>
      </div>
      <div class="results" id="results"></div>
      <div class="sechead"><h2><b>6</b> LERNBEREICHE</h2></div>
      <div class="tiles lbtiles">${tiles}</div>
      <div class="sechead"><h2>EXTRAS</h2></div>
      <div class="tiles extras">
        <a class="tile" style="--accent:var(--sky)" href="#/vorlesungen">${key ? '' : '<span class="lockbadge">🔒</span>'}<span class="emoji">📚</span><span class="t">Vorlesungen</span><span class="s">Nach Thema filtern</span></a>
        <a class="tile" href="#/zufall"><span class="emoji">🎲</span><span class="t">Zufalls&shy;aufgabe</span><span class="s">Überrasch mich</span></a>
        <a class="tile" href="#/alle"><span class="emoji">🚀</span><span class="t">Alle Aufgaben</span><span class="s">${total()} Aufgaben</span></a>
        <a class="tile" style="--accent:var(--green)" href="#/upload"><span class="emoji">⬆️</span><span class="t">Hochladen</span><span class="s">Für Lehrkräfte</span></a>
        <a class="tile" style="--accent:var(--gold)" href="#/teilen"><span class="emoji">📝</span><span class="t">Notizen teilen</span><span class="s">Für Schüler</span></a>
        <a class="tile" style="--accent:var(--violet)" href="#/chat">${key ? '' : '<span class="lockbadge">🔒</span>'}<span class="emoji">💬</span><span class="t">Gruppenchat</span><span class="s">Fragen zu Aufgaben</span></a>
        <button class="tile" data-open="about"><span class="emoji">💡</span><span class="t">So geht's</span><span class="s">Kurze Anleitung</span></button>
      </div>`;
    const q = document.getElementById('q');
    q.addEventListener('focus', () => { if (!key) { q.blur(); requireUnlock(() => { render(); setTimeout(() => document.getElementById('q')?.focus(), 30); }); } });
    let timer;
    q.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => search(q.value), 150); });
  }

  async function search(term) {
    const box = document.getElementById('results');
    term = term.trim().toLowerCase();
    if (term.length < 2) { box.innerHTML = ''; return; }
    const all = await getTasks();
    const hits = [];
    all.forEach(t => {
      if (!t._txt) t._txt = (t.topic + ' ' + t.year + ' ' + plain(t.task) + ' ' + plain(t.solution)).toLowerCase();
      if (t._txt.includes(term)) hits.push(cardHTML(t));
    });
    box.innerHTML = hits.length
      ? `<div class="cards" style="margin-top:6px">${hits.slice(0, 30).join('')}</div>`
      : `<p class="loading" style="padding:20px 0">${total() ? 'Nichts gefunden.' : 'Noch keine Aufgaben eingetragen.'}</p>`;
  }

  function chipsHTML(tasks, active) {
    if (!tasks.length) return '';
    const years = [...new Set(tasks.map(t => t.year))].sort().reverse();
    const parts = ['P', 'W'].filter(p => tasks.some(t => t.part === p));
    const opts = ['alle', ...parts, ...years];
    return `<div class="chips">${opts.map(o => `<button class="chip${o === active ? ' on' : ''}" data-f="${o}">${o === 'alle' ? 'ALLE' : o === 'P' ? 'PFLICHT' : o === 'W' ? 'WAHL' : o}</button>`).join('')}</div>`;
  }
  const applyFilter = (tasks, f) => f === 'alle' ? tasks : (f === 'P' || f === 'W') ? tasks.filter(t => t.part === f) : tasks.filter(t => t.year === f);

  async function listLB(n, filter = 'alle', topic = 'alle', open = true) {
    const l = LB[n];
    app.innerHTML = '<p class="loading">ENTSCHLÜSSLE …</p>';
    const seq = navSeq;
    const [data, lect] = await Promise.all([getLB(n), getLect()]);
    if (seq !== navSeq) return;
    const tasks = applyFilter(data.tasks, filter);
    const mine = lect.filter(v => v.lb == n);
    const shown = topic === 'alle' ? mine : mine.filter(v => v.topic === topic);
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/" aria-label="Zurück">←</a>
        <div><h1>LB${n} · ${esc(l.name)}</h1><div class="meta">${esc(l.full)} · ${data.tasks.length} Aufgaben · ${mine.length} Vorlesungen</div></div></div>
      <details class="lectbox" style="--accent:${l.accent}" ${open ? 'open' : ''}>
        <summary><span>📚 VORLESUNGEN ZU LB${n}</span><span class="cnt">${mine.length}</span></summary>
        ${mine.length ? `${topicChips(mine, topic)}${lectSplit(shown, 'cards small')}`
          : '<p class="empty">Zu diesem Lernbereich gibt es noch keine Vorlesungen – Lehrkräfte können sie über „Hochladen“ einreichen.</p>'}
      </details>
      <div class="sechead"><h2>AUFGABEN</h2></div>
      ${chipsHTML(data.tasks, filter)}
      ${data.tasks.length ? `<div class="cards">${tasks.map(t => cardHTML(t, n)).join('')}</div>` : EMPTY}`;
    app.querySelectorAll('.chip[data-f]').forEach(c => c.addEventListener('click', () => listLB(n, c.dataset.f, topic, app.querySelector('.lectbox').open)));
    app.querySelectorAll('.chip[data-topic]').forEach(c => c.addEventListener('click', () => listLB(n, filter, c.dataset.topic, true)));
  }

  async function lectPage(lbSel = 'alle', topic = 'alle') {
    app.innerHTML = '<p class="loading">ENTSCHLÜSSLE …</p>';
    const seq = navSeq;
    const lect = await getLect();
    if (seq !== navSeq) return;
    const inLb = lbSel === 'alle' ? lect : lect.filter(v => String(v.lb) === String(lbSel));
    const shown = topic === 'alle' ? inLb : inLb.filter(v => v.topic === topic);
    const lbs = [...new Set(lect.map(v => v.lb))].sort();
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/" aria-label="Zurück">←</a>
        <div><h1>Vorlesungen</h1><div class="meta">${lect.length} Vorlesungen aus dem Unterricht · nach Lernbereich und Thema filtern</div></div></div>
      ${lect.length ? `<div class="chips">${['alle', ...lbs].map(o => `<button class="chip${String(o) === String(lbSel) ? ' on' : ''}" data-lb="${o}">${o === 'alle' ? 'ALLE LB' : 'LB' + o + ' · ' + esc(plain(LB[o].name).toUpperCase())}</button>`).join('')}</div>
      ${lbSel === 'alle' ? '' : topicChips(inLb, topic)}
      ${lectSplit(shown, 'cards')}`
      : '<p class="empty" style="margin:18px 0">Noch keine Vorlesungen – Lehrkräfte können PDFs über „Hochladen“ einreichen. Sie werden automatisch einem Lernbereich, einem Thema und passenden Prüfungsaufgaben zugeordnet.</p>'}`;
    app.querySelectorAll('.chip[data-lb]').forEach(c => c.addEventListener('click', () => lectPage(c.dataset.lb, 'alle')));
    app.querySelectorAll('.chip[data-topic]').forEach(c => c.addEventListener('click', () => lectPage(lbSel, c.dataset.topic)));
  }

  async function viewer(id) {
    app.innerHTML = '<p class="loading">ENTSCHLÜSSLE DOKUMENT …</p>';
    const seq = navSeq;
    const list = await getLect();
    const v = list.find(x => x.id === id);
    if (!v) { location.hash = '#/vorlesungen'; return; }
    if (!blobCache[id]) {
      const buf = await decryptFile(key, `data/v/${id}.bin`);
      blobCache[id] = URL.createObjectURL(new Blob([buf], { type: 'application/pdf' }));
    }
    if (seq !== navSeq) return;
    const url = blobCache[id];
    let tasksHTML = '';
    if ((v.tasks || []).length) {
      const all = await getTasks();
      if (seq !== navSeq) return;
      const found = all.filter(t => v.tasks.includes(t.id)).map(t => `<a class="minitask" href="#/lb/${t.lbs.includes(+v.lb) ? v.lb : t.lbs[0]}/${t.id}"><b>${esc(t.year)} · ${esc(t.nr)}</b> ${esc(t.topic)}</a>`);
      tasksHTML = `<div class="box"><div class="lbl">Passende Prüfungsaufgaben</div><div class="minitasks">${found.join('')}</div></div>`;
    }
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/lb/${v.lb}" id="vback" aria-label="Zurück">←</a>
        <div><h1>${esc(v.title)}</h1><div class="meta">LB${v.lb} · ${esc(LB[v.lb] ? LB[v.lb].full : '')} · ${v.pages} Seiten</div></div></div>
      <div class="task-layout">
        <aside class="side">
          <div class="box" style="display:grid;gap:8px">
            <div class="lbl">Dokument</div>
            <a class="btn" href="${url}" target="_blank" rel="noopener">IN NEUEM TAB ÖFFNEN</a>
            <a class="btn ghost" href="${url}" download="${esc(v.file)}">HERUNTERLADEN</a>
          </div>
          ${tasksHTML}
        </aside>
        <div class="pdfwrap"><iframe class="pdf" src="${url}#view=FitH" title="${esc(v.title)}"></iframe>
          <p class="pdfhint">Wird das Dokument nicht angezeigt (z. B. am Handy)? Nutze „In neuem Tab öffnen“ oder „Herunterladen“.</p></div>
      </div>`;
    document.getElementById('vback').addEventListener('click', e => { if (history.length > 1) { e.preventDefault(); history.back(); } });
    window.scrollTo(0, 0);
  }

  async function listAll() {
    app.innerHTML = '<p class="loading">ENTSCHLÜSSLE …</p>';
    const seq = navSeq;
    const all = await getTasks();
    if (seq !== navSeq) return;
    const years = [...new Set(all.map(t => t.year))];
    const html = years.map(y => `<div class="sechead"><h2>ABITUR ${esc(y)}</h2></div>
      <div class="cards">${all.filter(t => t.year === y).map(t => cardHTML(t)).join('')}</div>`).join('');
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/" aria-label="Zurück">←</a>
        <div><h1>Alle Aufgaben</h1><div class="meta">${all.length} Aufgaben aus ${years.length} Prüfungen</div></div></div>
      ${html || EMPTY}`;
  }

  async function taskPage(n, id) {
    app.innerHTML = '<p class="loading">ENTSCHLÜSSLE …</p>';
    const seq = navSeq;
    const [data, lectAll] = await Promise.all([getLB(n), getLect()]);
    if (seq !== navSeq) return;
    const i = data.tasks.findIndex(t => t.id === id);
    if (i < 0) { location.hash = `#/lb/${n}`; return; }
    const t = data.tasks[i], prev = data.tasks[i - 1], next = data.tasks[i + 1];
    const tl = lectAll.filter(v => (v.tasks || []).includes(t.id)).map(v => v.id);
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/lb/${n}" aria-label="Zurück">←</a>
        <div><h1>${esc(t.topic)}</h1><div class="meta">LB${n} · ${esc(plain(LB[n].name))} · ${label(t)}</div></div></div>
      <div class="task-layout">
        <aside class="side">
          <div class="box">
            <div class="lbl">Steckbrief</div>
            <div class="kv"><span>Jahr</span><b>${t.year}</b></div>
            <div class="kv"><span>Teil</span><b>${PART[t.part]}</b></div>
            <div class="kv"><span>Aufgabe</span><b>${esc(t.nr)}</b></div>
            <div class="kv"><span>Punkte</span><b>${t.be} BE</b></div>
            <div class="kv"><span>Zeit</span><b>${t.minutes} min</b></div>
          </div>
          ${timerHTML(t, n, `${t.be} BE × 3 min = <b>${t.minutes} min</b> · so viel Zeit hast du in der echten Prüfung (270 min für 90 BE, ohne Lese- und Auswahlzeit).`)}
          <div class="box" style="display:grid;gap:8px">
            <div class="lbl">Aktionen</div>
            <button class="btn" id="showSol">LÖSUNG ZEIGEN</button>
            <button class="btn lectbtn" id="lectBtn" ${tl.length ? '' : 'disabled'}>📚 ${tl.length ? `VORLESUNG${tl.length > 1 ? 'EN' : ''} (${tl.length})` : 'KEINE VORLESUNG'}</button>
            <div class="nav2">
              ${prev ? `<a class="btn ghost" href="#/lb/${n}/${prev.id}">← ZURÜCK</a>` : '<button class="btn ghost" disabled>← ZURÜCK</button>'}
              ${next ? `<a class="btn ghost" href="#/lb/${n}/${next.id}">WEITER →</a>` : '<button class="btn ghost" disabled>WEITER →</button>'}
            </div>
          </div>
        </aside>
        <div>
          <section class="panel aufgabe"><h2>📝 AUFGABENSTELLUNG</h2><div class="content">${t.task}</div></section>
          <section class="panel loesung" id="sol">
            <h2>✅ LÖSUNG</h2>
            <div class="reveal" id="reveal"><p>Erst selbst probieren – dann aufdecken.</p><button class="btn" id="showSol2">LÖSUNG AUFDECKEN</button></div>
            <div id="solBody" hidden>
              <div class="content">${t.solution}</div>
              ${t.check ? `<div class="info check">${t.check}</div>` : ''}
              ${t.extra ? `<div class="info extra">${t.extra}</div>` : ''}
            </div>
          </section>
        </div>
      </div>`;
    const reveal = () => {
      document.getElementById('reveal').hidden = true;
      document.getElementById('solBody').hidden = false;
      document.getElementById('showSol').textContent = 'ZUR LÖSUNG ↓';
      document.getElementById('sol').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    document.getElementById('showSol').onclick = reveal;
    document.getElementById('showSol2').onclick = reveal;
    bindTimer(t.id);
    if (window.AbiChat && AbiChat.enabled) AbiChat.mark(t, n);
    loadFigs();
    document.getElementById('lectBtn').onclick = () => {
      const items = tl.map(id => lectAll.find(v => v.id === id)).filter(Boolean).sort((a, b) => isSN(a) - isSN(b));
      document.getElementById('lectList').innerHTML = items.map(v => `<a class="lectitem" href="#/vorlesung/${v.id}" data-close><span>${isSN(v) ? '📝' : '📄'}</span><span><b>${esc(v.title)}${isNew(v) ? ' <em class="neu">NEU</em>' : ''}${isSN(v) ? ' <em class="sn">SCHÜLERNOTIZ</em>' : ''}</b><small>LB${v.lb} · ${esc(v.topic)} · ${v.pages} Seiten</small></span><span class="go">→</span></a>`).join('');
      openModal('lect');
    };
    window.scrollTo(0, 0);
  }

  /* ---------- Upload (Lehrkräfte) ---------- */
  function uploadPage(sn = false) {
    const speicher = 'abi-upcode-geso' + (sn ? '-sn' : '');
    const code = codeLesen(speicher), merken = sn ? !code || codeDauerhaft(speicher) : codeDauerhaft(speicher);
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/" aria-label="Zurück">←</a>
        <div><h1>Vorlesung hochladen · Geso</h1><div class="meta">Für Lehrkräfte · PDFs für Gesundheit und Soziales werden automatisch eingeordnet, verschlüsselt und veröffentlicht</div></div></div>
      ${UPLOAD ? '' : '<p class="empty" style="margin:18px 0">⚠️ Der Upload-Dienst ist noch nicht eingerichtet.</p>'}
      <div class="uplayout">
        <section class="panel">
          <h2 style="color:var(--green)">⬆️ HOCHLADEN</h2>
          <label class="fld"><span>Upload-Code</span>
            <input id="upcode" type="password" autocomplete="off" value="${esc(code)}" placeholder="Code vom Seitenbetreiber"></label>
          <label class="merk"><input id="upmerk" type="checkbox"${merken ? ' checked' : ''}> <span>Auf diesem Gerät merken <small>(nicht an Schul-PCs)</small></span></label>
          <label class="fld"><span>Lernbereich</span>
            <select id="uplb"><option value="0">Automatisch erkennen</option>${Object.entries(LB).map(([n, l]) => `<option value="${n}">LB${n} · ${esc(plain(l.full))}</option>`).join('')}</select></label>
          <label class="drop" id="drop">
            <input type="file" id="upfile" accept="application/pdf,.pdf" multiple hidden>
            <span class="dropico">📄</span>
            <b>PDF hierher ziehen</b><small>oder klicken zum Auswählen · max. 25 MB · mehrere möglich</small>
          </label>
          <div id="uplist" class="uplist"></div>
        </section>
        <aside class="panel uphelp">
          <h2>ℹ️ SO FUNKTIONIERT'S</h2>
          <ol>
            <li>Upload-Code eingeben (wird nur mit Häkchen dauerhaft gemerkt).</li>
            <li>PDF auswählen – den Lernbereich kannst du angeben oder erkennen lassen.</li>
            <li>Die Datei wird automatisch gelesen und einem <b>Lernbereich</b>, einem <b>Thema</b> und passenden <b>Prüfungsaufgaben</b> zugeordnet.</li>
            <li>Nach ca. 1–2 Minuten erscheint hier das Ergebnis – und die Vorlesung ist auf der Seite.</li>
          </ol>
          <p class="empty">Datenschutz: Die Datei läuft über Cloudflare in ein privates GitHub-Repository, wird dort verschlüsselt und auf dieser Seite veröffentlicht; das unverschlüsselte Original wird danach gelöscht. Details: <button class="dslink" data-open="datenschutz">Datenschutzerklärung</button>.</p>
          <p class="empty">Tipp: Aussagekräftige Dateinamen (z. B. „Stressmodell nach Lazarus.pdf“) werden als Titel verwendet.</p>
        </aside>
      </div>`;
    if (sn) {
      app.querySelector('.pagehead h1').textContent = 'Notizen teilen';
      app.querySelector('.pagehead .meta').innerHTML = 'Für Schüler · deine Zusammenfassungen werden automatisch eingeordnet und erscheinen als <b>Schülernotiz</b>';
      const ci = document.getElementById('upcode');
      ci.placeholder = 'Schüler-Passwort';
      ci.closest('.fld').querySelector('span').textContent = 'Schüler-Passwort';
      const li = app.querySelector('.uphelp ol li'); if (li) li.textContent = 'Schüler-Passwort eingeben (wird nur mit Häkchen dauerhaft gemerkt).';
      app.querySelector('.uphelp h2').insertAdjacentHTML('afterend', `<div class="info snhint"><b>📝 Gemeinsam lernen</b><br>Teile deine Zusammenfassungen, Mitschriften oder Lernzettel als PDF. Sie stehen danach bei den Vorlesungen unter <b>Schülernotizen</b> und direkt bei den passenden Aufgaben.<br><br>Bitte nur <b>eigene</b> Inhalte – keine Namen oder Fotos von anderen, keine fremden Lösungen aus dem Netz. Unpassende Dateien werden wieder entfernt.</div>`);
    }
    bindUpload({ fach: 'geso', speicher, bereich: lb => 'LB' + lb });
  }

  async function randomTask() {
    const pool = (await getTasks()).map(t => [t.lbs[0], t.id]);
    if (!pool.length) { app.innerHTML = `<div class="pagehead"><a class="back" href="#/" aria-label="Zurück">←</a><div><h1>Zufallsaufgabe</h1></div></div>${EMPTY}`; return; }
    const [n, id] = pool[Math.floor(Math.random() * pool.length)];
    location.replace(`#/lb/${n}/${id}`);
  }

  /* ---------- Router ---------- */
  // navSeq zählt jede Navigation; Seiten prüfen nach dem Laden, ob sie noch aktuell sind
  let navSeq = 0;
  async function render() {
    navSeq++;
    const h = location.hash.replace(/^#\/?/, '');
    const parts = h.split('/').filter(Boolean);
    try {
      if (!parts.length) return home();
      if (parts[0] === 'upload') return uploadPage();
      if (parts[0] === 'chat' && window.AbiChat && AbiChat.enabled && key) return await AbiChat.page();
      if (parts[0] === 'teilen') return uploadPage(true);
      const needsKey = ['lb', 'zufall', 'alle', 'vorlesungen', 'vorlesung', 'chat'].includes(parts[0]);
      if (needsKey && !key) { home(); return requireUnlock(render); }
      if (parts[0] === 'vorlesungen') return await lectPage();
      if (parts[0] === 'vorlesung' && parts[1]) return await viewer(parts[1]);
      if (parts[0] === 'lb' && LB[parts[1]]) return await (parts[2] ? taskPage(parts[1], parts[2]) : listLB(parts[1]));
      if (parts[0] === 'zufall') return await randomTask();
      if (parts[0] === 'alle') return await listAll();
      location.hash = '#/';
    } catch (err) {
      console.error(err);
      app.innerHTML = `<p class="loading">Fehler beim Laden – bitte Seite neu laden.</p>`;
    }
  }
  window.addEventListener('hashchange', render);

  /* ---------- Start ---------- */
  stars();
  restoreKey().then(() => { updateLockBtn(); render(); });
})();
