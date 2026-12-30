/* ABIdasmuss – Deutsch-Abiturtrainer
   Gleiches Konzept wie der Geso-Trainer: Inhalte liegen verschlüsselt (AES-GCM, Schlüssel per PBKDF2
   aus dem Passwort) in data/t.js und werden erst im Browser nach Passworteingabe entschlüsselt.
   Statt Lernbereichen gibt es die sechs Aufgabenarten des Deutsch-Abiturs (AA1–AA6); jede Aufgabe
   kennt ihre Aufgabenart(en) im Feld „lbs“ (gleiches Datenformat wie bei Geso).
   Material (Theorie, Arbeitsblätter) in data/lect.js + data/v/, Hochladen über den Briefkasten (eingang-deutsch/); kein Privat-Bereich. */
(() => {
  'use strict';

  const META = window.__META;
  const { UPLOAD, store, deriveKey, decrypt, importKey, keyPasst, decryptFile, loadScript, once, openModal, closeModals, bindPasswort, zeigePasswort, rohSchluessel,
    esc, twoTone, plain, mb, isNew, isSN, topicChips, timerHTML, bindTimer, timerReset, codeLesen, codeDauerhaft, bindUpload, stars } = AbiKern;
  // Aufgabenformate laut Überblick Abitur Deutsch 2026/27 (eine Aufgabe kann mehrere Formate haben)
  const TAG = 'F';
  const LB = {
    1: { name: 'Lyrik', full: 'Interpretation & vergleichende Interpretation Lyrik', emoji: '📜', accent: 'var(--lb1)' },
    2: { name: 'Kurzepik', full: 'Interpretation Kurzepik (Kurzgeschichte, Parabel, Kurzprosa)', emoji: '📖', accent: 'var(--lb2)' },
    3: { name: 'Epik', full: 'Interpretation Epik (Romanauszug, Novelle, Pflichtlektüre)', emoji: '📚', accent: 'var(--lb3)' },
    4: { name: 'Drama', full: 'Interpretation Drama (Dramenauszug, Pflichtlektüre)', emoji: '🎭', accent: 'var(--lb4)' },
    5: { name: 'Literarische Erörterung', full: 'Literarische Erörterung', emoji: '🖋️', accent: 'var(--lb5)' },
    6: { name: 'Textanalyse', full: 'Textanalyse – häufig mit textgebundener Erörterung', emoji: '📰', accent: 'var(--lb6)' },
    7: { name: 'Informieren', full: 'Materialgestütztes Schreiben informierender Texte', emoji: '🗂️', accent: 'var(--lb7)' },
    8: { name: 'Argumentieren', full: 'Materialgestütztes Schreiben argumentierender Texte', emoji: '💬', accent: 'var(--lb8)' },
  };
  const KURS = { GK: 'Grundkurs', LK: 'Leistungskurs' };
  // Volltexte bei Projekt Gutenberg (nur gemeinfreie Werke; geprüft Oktober 2026)
  const PG = 'https://projekt-gutenberg.org/authors/';
  const GUTENBERG = {
    'Irrungen, Wirrungen': PG + 'theodor-fontane/books/theodor-fontane-irrungen-wirrungen',
    'Der zerbrochene Krug': PG + 'heinrich-von-kleist/books/heinrich-von-kleist-der-zerbrochne-krug',
    'Woyzeck': PG + 'georg-buechner/books/buechners-woyzeck',
    'Iphigenie auf Tauris': PG + 'johann-wolfgang-von-goethe/books/iphigenie-auf-tauris',
    'Egmont': PG + 'johann-wolfgang-von-goethe/books/johann-wolfgang-goethe-egmont',
    'Die Jungfrau von Orleans': PG + 'friedrich-schiller/books/die-jungfrau-von-orleans',
    'Das Fräulein von Scuderi': PG + 'eta-hoffmann/books/das-fraeulein-von-scuderi',
    'Das Marmorbild': PG + 'joseph-von-eichendorff/books/eichendorff-das-marmorbild',
    'Draußen vor der Tür': PG + 'wolfgang-borchert/books/draussen-vor-der-tuer',
  };
  const pgLink = work => GUTENBERG[work] || null;
  const PART = { P: 'Pflichtaufgabe', W: 'Wahlaufgabe' };

  const app = document.getElementById('app');
  const cache = {};
  let key = null;
  let pending = null;

  const KEYNAME = 'abi-deutsch-key';   // eigener Schlüssel-Speicher, damit sich die Fächer nicht in die Quere kommen
  const KURSNAME = 'abi-deutsch-kurs';

  /* ---------- Schlüssel ---------- */
  const tryKey = k => keyPasst(k, META.check, 'ABIdasmuss-deutsch-ok');
  async function restoreKey() {
    try { const raw = store.get('sessionStorage', KEYNAME); if (raw) { const k = await importKey(raw); if (await tryKey(k)) key = k; } } catch {}
  }
  // Alle Aufgaben liegen in einer Datei (data/t.js); jede Aufgabe kennt ihre Lernbereiche (lbs)
  const lbLoading = {};
  const sortT = (a, b) => String(b.year).localeCompare(String(a.year)) || String(a.nr).localeCompare(String(b.nr), 'de', { numeric: true });
  function getTasks() {
    if (cache.t) return Promise.resolve(cache.t);
    return once(lbLoading, 't', async () => {
      if (!window.__ENC || !window.__ENC.t) { try { await loadScript('data/t.js'); } catch (e) { return (cache.t = []); } }
      return (cache.t = JSON.parse(await decrypt(key, window.__ENC.t)).tasks.sort(sortT));
    });
  }
  // Kursfilter (GK / LK / alle) – wird im Browser gemerkt
  let kurs = (() => { const k = store.get('localStorage', KURSNAME); return k === 'GK' || k === 'LK' ? k : 'alle'; })();
  const inKurs = t => kurs === 'alle' || t.kurs === kurs;
  const getTasksK = async () => (await getTasks()).filter(inKurs);
  const getLB = async n => ({ tasks: (await getTasksK()).filter(t => t.lbs.includes(+n)) });
  const cnt = n => { const l = META.lbs[n] || {}; return kurs === 'alle' ? (l.count || 0) : (l[kurs] || 0); };
  const total = () => kurs === 'alle' ? (META.total || 0) : ((META.kurs || {})[kurs] || 0);
  function kursBar() {
    const opt = [['alle', 'ALLE KURSE', META.total || 0], ['GK', 'GRUNDKURS', (META.kurs || {}).GK || 0], ['LK', 'LEISTUNGSKURS', (META.kurs || {}).LK || 0]];
    return `<div class="kursbar" role="group" aria-label="Kurs wählen">${opt.map(([k, t, n]) => `<button class="kchip${k === kurs ? ' on' : ''}" data-kurs="${k}" aria-pressed="${k === kurs}">${t}<small>${n}</small></button>`).join('')}</div>`;
  }
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-kurs]'); if (!b) return;
    kurs = b.dataset.kurs; store.set('localStorage', KURSNAME, kurs);
    const y = scrollY; render(); requestAnimationFrame(() => scrollTo(0, y));
  });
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
    window.AbiConsent?.ping('login', 'deutsch');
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
      for (const k in pdfCache) { URL.revokeObjectURL(pdfCache[k]); delete pdfCache[k]; }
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
  const label = t => `${t.kurs ? KURS[t.kurs] + ' · ' : ''}Abitur ${t.year}${t.part && PART[t.part] ? ' · ' + PART[t.part] : ''} · Aufgabe ${t.nr}`;
  const work = t => [t.author, t.work].filter(Boolean).join(': ');
  const tags = t => t.lbs.map(n => TAG + n).join(' · ');

  function cardHTML(t, lbn) {
    lbn = lbn || t.lbs[0];
    const acc = LB[lbn].accent;
    return `<a class="card" style="--accent:${acc}" href="#/lb/${lbn}/${t.id}">
      <div class="top">
        <span class="badge kurs ${t.kurs === 'LK' ? 'lk' : 'gk'}">${esc(t.kurs || '')}</span>
        <span class="badge year">${t.year}</span>
        <span class="badge part">${t.part && PART[t.part] ? PART[t.part] + ' · ' : 'Aufgabe '}${esc(t.nr)}</span>
        ${t.epoch ? `<span class="badge">${esc(t.epoch)}</span>` : ''}${t.field ? `<span class="badge">${esc(t.field)}</span>` : ''}
        ${t.pflicht ? '<span class="badge neu" title="Pflichtlektüre im Abitur 2027">📌 PFLICHT 2027</span>' : ''}
      </div>
      <h3>${twoTone(t.topic)}</h3>
      <p>${work(t) ? esc(work(t)) + ' · ' : ''}${tags(t)} · ${label(t)}</p>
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
        <span class="badge" style="color:${acc};border-color:color-mix(in srgb,${acc} 40%,transparent)">${TAG}${v.lb}</span>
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
  const EMPTY = '<p class="empty" style="margin:18px 0">Hier sind noch keine Aufgaben eingetragen – die Deutsch-Abiturprüfungen folgen.</p>';

  function home() {
    const tiles = Object.entries(LB).map(([n, l]) => `
      <a class="tile" style="--accent:${l.accent}" href="#/lb/${n}">
        <span class="lbtag">${TAG}${n}</span>
        ${key ? '' : '<span class="lockbadge">🔒</span>'}
        <span class="emoji">${l.emoji}</span>
        <span class="t">${esc(l.name)}</span>
        <span class="s">${cnt(n)} Aufgaben</span>
      </a>`).join('');
    app.innerHTML = `
      <section class="hero">
        <h1 class="brand">ABIdasmuss</h1>
        <p class="subtitle">Das Deutsch-Abitur-Universum</p>
        <p class="tagline">Abiturprüfungen 2020 – 2026 · Grund- und Leistungskurs</p>
      </section>
      <div class="searchrow">
        <label class="search"><span>🔍</span><input id="q" type="search" placeholder="Aufgabe suchen …" autocomplete="off"></label>
      </div>
      ${kursBar()}
      <div class="results" id="results"></div>
      <div class="sechead"><h2><b>8</b> AUFGABENFORMATE</h2></div>
      <div class="tiles lbtiles">${tiles}</div>
      <div class="sechead"><h2>EXTRAS</h2></div>
      <div class="tiles extras">
        <a class="tile" style="--accent:var(--gold)" href="#/ueberblick"><span class="emoji">🗓️</span><span class="t">Abi 2027</span><span class="s">Überblick &amp; Pflichtlektüre</span></a>
        <a class="tile" style="--accent:var(--sky)" href="#/vorlesungen">${key ? '' : '<span class="lockbadge">🔒</span>'}<span class="emoji">📚</span><span class="t">Material</span><span class="s">Theorie &amp; Übungen</span></a>
        <a class="tile" href="#/zufall"><span class="emoji">🎲</span><span class="t">Zufalls&shy;aufgabe</span><span class="s">Überrasch mich</span></a>
        <a class="tile" href="#/alle"><span class="emoji">🚀</span><span class="t">Alle Aufgaben</span><span class="s">${total()} Aufgaben</span></a>
        <a class="tile" style="--accent:var(--green)" href="#/upload"><span class="emoji">⬆️</span><span class="t">Hochladen</span><span class="s">Für Lehrkräfte</span></a>
        <a class="tile" style="--accent:var(--gold)" href="#/teilen"><span class="emoji">📝</span><span class="t">Notizen teilen</span><span class="s">Für Schüler</span></a>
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
    const all = await getTasksK();
    const hits = [];
    all.forEach(t => {
      if (!t._txt) t._txt = [t.topic, t.year, t.kurs, t.author, t.work, t.epoch, t.field, t.genre, t.format, plain(t.task), plain(t.solution)].filter(Boolean).join(' ').toLowerCase();
      if (t._txt.includes(term)) hits.push(cardHTML(t));
    });
    box.innerHTML = hits.length
      ? `<div class="cards" style="margin-top:6px">${hits.slice(0, 30).join('')}</div>`
      : `<p class="loading" style="padding:20px 0">${total() ? 'Nichts gefunden.' : 'Noch keine Aufgaben eingetragen.'}</p>`;
  }

  function chipsHTML(tasks, active) {
    if (!tasks.length) return '';
    const years = [...new Set(tasks.map(t => String(t.year)))].sort().reverse();
    const parts = ['P', 'W'].filter(p => tasks.some(t => t.part === p));
    const opts = ['alle', ...parts, ...years];
    return `<div class="chips">${opts.map(o => `<button class="chip${o === active ? ' on' : ''}" data-f="${o}">${o === 'alle' ? 'ALLE' : o === 'P' ? 'PFLICHT' : o === 'W' ? 'WAHL' : o}</button>`).join('')}</div>`;
  }
  const applyFilter = (tasks, f) => f === 'alle' ? tasks : (f === 'P' || f === 'W') ? tasks.filter(t => t.part === f) : tasks.filter(t => String(t.year) === f);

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
        <div><h1>${l.emoji} ${esc(l.name)}</h1><div class="meta">${esc(l.full)} · ${data.tasks.length} Aufgaben${kurs === 'alle' ? '' : ' im ' + KURS[kurs]}</div></div></div>
      ${kursBar()}
      ${mine.length ? `<details class="lectbox" style="--accent:${l.accent}" ${open ? 'open' : ''}>
        <summary><span>📚 MATERIAL ZU ${TAG}${n}</span><span class="cnt">${mine.length}</span></summary>
        ${topicChips(mine, topic)}${lectSplit(shown, 'cards small')}
      </details>` : ''}
      <div class="sechead"><h2>AUFGABEN</h2></div>
      ${chipsHTML(data.tasks, filter)}
      ${data.tasks.length ? `<div class="cards">${tasks.map(t => cardHTML(t, n)).join('')}</div>` : EMPTY}`;
    app.querySelectorAll('.chip[data-f]').forEach(c => c.addEventListener('click', () => listLB(n, c.dataset.f, topic, (app.querySelector('.lectbox') || {}).open)));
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
        <div><h1>Material</h1><div class="meta">${lect.length} Unterrichtsmaterialien · nach Aufgabenart und Thema filtern</div></div></div>
      ${lect.length ? `<div class="chips">${['alle', ...lbs].map(o => `<button class="chip${String(o) === String(lbSel) ? ' on' : ''}" data-lb="${o}">${o === 'alle' ? 'ALLE' : TAG + o + ' · ' + esc(plain(LB[o].name).toUpperCase())}</button>`).join('')}</div>
      ${lbSel === 'alle' ? '' : topicChips(inLb, topic)}
      ${lectSplit(shown, 'cards')}`
      : '<p class="empty" style="margin:18px 0">Noch kein Unterrichtsmaterial – Lehrkräfte können PDFs über „Hochladen“ einreichen. Sie werden automatisch einem Aufgabenformat, einem Thema und passenden Prüfungsaufgaben zugeordnet.</p>'}`;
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
        <div><h1>${esc(v.title)}</h1><div class="meta">${TAG}${v.lb} · ${esc(LB[v.lb] ? LB[v.lb].full : '')} · ${v.pages} Seiten</div></div></div>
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

  const pdfCache = {};
  async function pdfPage(file, page) {
    if (!/^[a-z0-9-]+$/.test(file)) { location.hash = '#/'; return; }
    app.innerHTML = '<p class="loading">ENTSCHLÜSSLE PDF …</p>';
    const seq = navSeq;
    if (!pdfCache[file]) pdfCache[file] = URL.createObjectURL(new Blob([await decryptFile(key, `data/p/${file}.bin`)], { type: 'application/pdf' }));
    if (seq !== navSeq) return;
    const url = pdfCache[file], pg = Math.max(1, parseInt(page, 10) || 1);
    const m = file.match(/^(gk|lk)(\d\d)([ae])$/);
    const title = m ? `${m[3] === 'a' ? 'Aufgaben' : 'Erwartungshorizont'} · ${KURS[m[1].toUpperCase()]} ${'20' + m[2]}` : 'PDF';
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/" id="pback" aria-label="Zurück">←</a>
        <div><h1>${esc(title)}</h1><div class="meta">Original-PDF · startet auf Seite ${pg}</div></div></div>
      <div class="task-layout">
        <aside class="side"><div class="box" style="display:grid;gap:8px">
          <div class="lbl">Dokument</div>
          <a class="btn" href="${url}#page=${pg}" target="_blank" rel="noopener">IN NEUEM TAB ÖFFNEN</a>
          <a class="btn ghost" href="${url}" download="Deutsch ${esc(title)}.pdf">HERUNTERLADEN</a>
        </div></aside>
        <div class="pdfwrap"><iframe class="pdf" src="${url}#page=${pg}&view=FitH" title="${esc(title)}"></iframe>
          <p class="pdfhint">Wird das PDF nicht angezeigt (z. B. am Handy)? Nutze „In neuem Tab öffnen“ oder „Herunterladen“ und blättere zu Seite ${pg}.</p></div>
      </div>`;
    document.getElementById('pback').addEventListener('click', e => { if (history.length > 1) { e.preventDefault(); history.back(); } });
    window.scrollTo(0, 0);
  }

  function overview() {
    const pf = { GK: ['Robert Seethaler: Der Trafikant', 'Jenny Erpenbeck: Heimsuchung', 'Heinrich von Kleist: Der zerbrochene Krug'],
                 LK: ['Theodor Fontane: Irrungen, Wirrungen', 'Jenny Erpenbeck: Heimsuchung', 'Heinrich von Kleist: Der zerbrochene Krug', 'Georg Büchner: Woyzeck', 'Bertolt Brecht: Der gute Mensch von Sezuan'] };
    const q = s => s.split(': ')[1];
    const lect = k => `<ul class="ovl">${pf[k].map(w => `<li><a class="ovlink" href="#/ueberblick" data-q="${esc(q(w))}">${esc(w)}</a>${pgLink(q(w)) ? ` <a class="pglink" href="${pgLink(q(w))}" target="_blank" rel="noopener noreferrer" title="Volltext bei Projekt Gutenberg">📖 Volltext</a>` : ' <small class="pgnone">(nicht gemeinfrei)</small>'}</li>`).join('')}</ul>`;
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/" aria-label="Zurück">←</a>
        <div><h1>Abitur Deutsch 2026/27</h1><div class="meta">Überblick aus dem Unterricht · Grund- und Leistungskurs</div></div></div>
      <div class="ovgrid">
        <section class="panel"><h2>🧩 AUFGABENFORMATE</h2>
          <ul class="ovl">${Object.entries(LB).map(([n, l]) => `<li><a href="#/lb/${n}">${l.emoji} ${esc(l.full)}</a>${n >= 7 ? ' <small>(nur schriftlich)</small>' : ''}</li>`).join('')}</ul>
          <p class="empty">Mischformen und Kombinationen der Formate sind jederzeit möglich (z. B. Interpretation eines Romanauszugs + literarische Erörterung).</p></section>
        <section class="panel"><h2>📌 PFLICHTLEKTÜRE</h2>
          <div class="ov2"><div><h3>Grundkurs</h3>${lect('GK')}</div><div><h3>Leistungskurs</h3>${lect('LK')}</div></div>
          <p class="empty">Klick auf ein Werk zeigt alle passenden Prüfungsaufgaben. „📖 Volltext“ öffnet das ganze Werk kostenlos bei Projekt Gutenberg – das gibt es nur für gemeinfreie Werke (Autor vor über 70 Jahren gestorben).</p></section>
        <section class="panel"><h2>🔭 WEITERE THEMENFELDER</h2>
          <ul class="ovl"><li>Sprache (Sprachwandel, Sprachverfall, Entwicklungstendenzen der Gegenwartssprache)</li><li>Kommunikation</li><li>Medien</li><li>Epochenwissen</li></ul></section>
        <section class="panel"><h2>✍️ SCHRIFTLICHE PRÜFUNG</h2>
          <div class="ov2"><div><h3>Grundkurs</h3><ul class="ovl"><li>255 Minuten</li><li>4 Themen zur Auswahl – du bearbeitest <b>eine</b> Aufgabe</li></ul></div>
          <div><h3>Leistungskurs</h3><ul class="ovl"><li>300 Minuten</li><li>4 Themen zur Auswahl – du bearbeitest <b>eine</b> Aufgabe</li></ul></div></div>
          <p class="empty">Die Aufgaben werden zentral erstellt und können alle Themen der letzten 4 Halbjahre sowie Grundwissen aus Klasse 11 enthalten.</p>
          <div class="kv"><span>Termin</span><b>27.04.2027</b></div><div class="kv"><span>Nachtermin</span><b>24.05.2027</b></div></section>
        <section class="panel"><h2>🗣️ MÜNDLICHE PRÜFUNG</h2>
          <div class="ov2"><div><h3>Grundkurs</h3><ul class="ovl"><li>20 Minuten Vorbereitung</li><li>15 Minuten Präsentation der Ergebnisse</li><li>15 Minuten Prüfungsgespräch</li><li>vom Fachlehrer erstellt, zwei weitere Deutschlehrkräfte sitzen dabei</li></ul>
            <div class="kv"><span>Termine</span><b>10.05. – 21.05.2027</b></div><div class="kv"><span>Nachtermine</span><b>31.05. – 02.06.2027</b></div></div>
          <div><h3>Leistungskurs</h3><ul class="ovl"><li>nur als freiwillige oder verpflichtende zusätzliche Prüfung</li><li>Ablauf wie im Grundkurs</li></ul></div></div>
          <div class="kv"><span>Zusätzliche mündliche Prüfungen</span><b>07.06. – 23.06.2027</b></div></section>
      </div>`;
    app.querySelectorAll('.ovlink').forEach(b => b.addEventListener('click', e => {
      e.preventDefault();
      const go = () => { location.hash = '#/'; setTimeout(() => { const i = document.getElementById('q'); if (i) { i.value = b.dataset.q; search(b.dataset.q); i.scrollIntoView({ block: 'start', behavior: 'smooth' }); } }, 60); };
      if (kurs !== 'alle') { kurs = 'alle'; store.set('localStorage', KURSNAME, kurs); }
      key ? go() : requireUnlock(go);
    }));
    window.scrollTo(0, 0);
  }

  async function listAll() {
    app.innerHTML = '<p class="loading">ENTSCHLÜSSLE …</p>';
    const seq = navSeq;
    const all = await getTasksK();
    if (seq !== navSeq) return;
    const years = [...new Set(all.map(t => String(t.year)))];
    const html = years.map(y => `<div class="sechead"><h2>ABITUR ${esc(y)}</h2></div>
      <div class="cards">${all.filter(t => String(t.year) === y).sort((a, b) => (a.kurs || '').localeCompare(b.kurs || '') || String(a.nr).localeCompare(String(b.nr))).map(t => cardHTML(t)).join('')}</div>`).join('');
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/" aria-label="Zurück">←</a>
        <div><h1>Alle Aufgaben</h1><div class="meta">${all.length} Aufgaben aus ${new Set(all.map(t => t.kurs + t.year)).size} Prüfungen</div></div></div>
      ${kursBar()}
      ${html || EMPTY}`;
  }

  async function taskPage(n, id) {
    app.innerHTML = '<p class="loading">ENTSCHLÜSSLE …</p>';
    const seq = navSeq;
    let [data, lectAll] = await Promise.all([getLB(n), getLect()]);
    if (seq !== navSeq) return;
    if (!data.tasks.some(t => t.id === id)) data = { tasks: (await getTasks()).filter(t => t.lbs.includes(+n)) };   // Link auf Aufgabe außerhalb des Kursfilters
    const i = data.tasks.findIndex(t => t.id === id);
    if (i < 0) { location.hash = `#/lb/${n}`; return; }
    const t = data.tasks[i], prev = data.tasks[i - 1], next = data.tasks[i + 1];
    const tl = lectAll.filter(v => (v.tasks || []).includes(t.id)).map(v => v.id);
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/lb/${n}" aria-label="Zurück">←</a>
        <div><h1>${esc(t.topic)}</h1><div class="meta">${TAG}${n} · ${esc(plain(LB[n].name))} · ${label(t)}</div></div></div>
      <div class="task-layout">
        <aside class="side">
          <div class="box">
            <div class="lbl">Steckbrief</div>
            ${t.kurs ? `<div class="kv"><span>Kurs</span><b>${KURS[t.kurs]}</b></div>` : ''}
            <div class="kv"><span>Jahr</span><b>${t.year}</b></div>
            ${t.part && PART[t.part] ? `<div class="kv"><span>Teil</span><b>${PART[t.part]}</b></div>` : ''}
            <div class="kv"><span>Aufgabe</span><b>${esc(t.nr)}</b></div>
            ${t.author ? `<div class="kv"><span>Autor</span><b>${esc(t.author)}</b></div>` : ''}
            ${t.work ? `<div class="kv"><span>Text</span><b>${esc(t.work)}</b></div>` : ''}
            ${t.genre ? `<div class="kv"><span>Gattung</span><b>${esc(t.genre)}</b></div>` : ''}
            ${t.epoch ? `<div class="kv"><span>Epoche</span><b>${esc(t.epoch)}</b></div>` : ''}
            ${t.field ? `<div class="kv"><span>Themenfeld</span><b>${esc(t.field)}</b></div>` : ''}
            <div class="kv"><span>Format</span><b>${t.lbs.map(x => esc(LB[x].name)).join(', ')}</b></div>
            ${t.be ? `<div class="kv"><span>Punkte</span><b>${t.be} BE</b></div>` : ''}
            <div class="kv"><span>Zeit</span><b>${t.minutes} min</b></div>
          </div>
          ${timerHTML(t, n, `<b>${t.minutes} min</b> Bearbeitungszeit · so viel Zeit hast du in der echten Prüfung (ohne Einlese- und Auswahlzeit).`)}
          <div class="box" style="display:grid;gap:8px">
            <div class="lbl">Aktionen</div>
            <button class="btn" id="showSol">ERWARTUNGSHORIZONT</button>
            ${pgLink(t.work) ? `<a class="btn ghost" href="${pgLink(t.work)}" target="_blank" rel="noopener noreferrer" title="Kompletter Text bei Projekt Gutenberg (öffnet neuen Tab)">📖 GANZES WERK (GUTENBERG)</a>` : ''}
            ${t.pdf ? `<a class="btn ghost" href="#/pdf/${t.pdf.a[0]}/${t.pdf.a[1]}">📄 AUFGABE ALS PDF</a>
            <a class="btn ghost" href="#/pdf/${t.pdf.e[0]}/${t.pdf.e[1]}">📄 ERWARTUNGSHORIZONT ALS PDF</a>` : ''}
            ${tl.length ? `<button class="btn lectbtn" id="lectBtn">📚 MATERIAL (${tl.length})</button>` : ''}
            <div class="nav2">
              ${prev ? `<a class="btn ghost" href="#/lb/${n}/${prev.id}">← ZURÜCK</a>` : '<button class="btn ghost" disabled>← ZURÜCK</button>'}
              ${next ? `<a class="btn ghost" href="#/lb/${n}/${next.id}">WEITER →</a>` : '<button class="btn ghost" disabled>WEITER →</button>'}
            </div>
          </div>
        </aside>
        <div>
          <section class="panel aufgabe"><h2>📝 AUFGABENSTELLUNG</h2>${t.pflicht ? '<p class="pflichtnote">📌 Dieses Werk ist Pflichtlektüre im Abitur 2027.</p>' : ''}<div class="content">${t.task}</div></section>
          <section class="panel loesung" id="sol">
            <h2>✅ ERWARTUNGSHORIZONT</h2>
            <div class="reveal" id="reveal"><p>Erst selbst gliedern oder schreiben – dann aufdecken.</p><button class="btn" id="showSol2">ERWARTUNGSHORIZONT AUFDECKEN</button></div>
            <div id="solBody" hidden>
              <p class="ewhint">Offizieller Erwartungshorizont in Stichpunkten (Orientierungsrahmen – andere schlüssige Lösungen zählen auch). Die Bewertungstabellen stehen im PDF.</p>
              <div class="content ewb">${t.solution}</div>
              ${t.check ? `<div class="info check">${t.check}</div>` : ''}
              ${t.extra ? `<div class="info extra">${t.extra}</div>` : ''}
            </div>
          </section>
        </div>
      </div>`;
    const reveal = () => {
      document.getElementById('reveal').hidden = true;
      document.getElementById('solBody').hidden = false;
      document.getElementById('showSol').textContent = 'ZUM ERWARTUNGSHORIZONT ↓';
      document.getElementById('sol').scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    document.getElementById('showSol').onclick = reveal;
    document.getElementById('showSol2').onclick = reveal;
    bindTimer(t.id);
    loadFigs();
    if (tl.length) document.getElementById('lectBtn').onclick = () => {
      const items = tl.map(id => lectAll.find(v => v.id === id)).filter(Boolean).sort((a, b) => isSN(a) - isSN(b));
      document.getElementById('lectList').innerHTML = items.map(v => `<a class="lectitem" href="#/vorlesung/${v.id}" data-close><span>${isSN(v) ? '📝' : '📄'}</span><span><b>${esc(v.title)}${isNew(v) ? ' <em class="neu">NEU</em>' : ''}${isSN(v) ? ' <em class="sn">SCHÜLERNOTIZ</em>' : ''}</b><small>${TAG}${v.lb} · ${esc(v.topic)} · ${v.pages} Seiten</small></span><span class="go">→</span></a>`).join('');
      openModal('lect');
    };
    window.scrollTo(0, 0);
  }

  /* ---------- Upload (Lehrkräfte) ---------- */
  function uploadPage(sn = false) {
    const speicher = 'abi-upcode' + (sn ? '-sn' : '');
    const code = codeLesen(speicher), merken = sn ? !code || codeDauerhaft(speicher) : codeDauerhaft(speicher);
    app.innerHTML = `
      <div class="pagehead"><a class="back" href="#/" aria-label="Zurück">←</a>
        <div><h1>Material hochladen · Deutsch</h1><div class="meta">Für Lehrkräfte · PDFs (Theorie, Arbeitsblätter, Lösungen) werden automatisch eingeordnet, verschlüsselt und veröffentlicht</div></div></div>
      ${UPLOAD ? '' : '<p class="empty" style="margin:18px 0">⚠️ Der Upload-Dienst ist noch nicht eingerichtet.</p>'}
      <div class="uplayout">
        <section class="panel">
          <h2 style="color:var(--green)">⬆️ HOCHLADEN</h2>
          <label class="fld"><span>Upload-Code</span>
            <input id="upcode" type="password" autocomplete="off" value="${esc(code)}" placeholder="Code vom Seitenbetreiber"></label>
          <label class="merk"><input id="upmerk" type="checkbox"${merken ? ' checked' : ''}> <span>Auf diesem Gerät merken <small>(nicht an Schul-PCs)</small></span></label>
          <label class="fld"><span>Aufgabenformat</span>
            <select id="uplb"><option value="0">Automatisch erkennen</option>${Object.entries(LB).map(([n, l]) => `<option value="${n}">${esc(l.name)} – ${esc(plain(l.full))}</option>`).join('')}</select></label>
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
            <li>PDF auswählen – das Aufgabenformat (z. B. Lyrik, Drama, Textanalyse) kannst du angeben oder erkennen lassen.</li>
            <li>Die Datei wird automatisch gelesen und einem <b>Aufgabenformat</b>, einem <b>Thema</b> und passenden <b>Prüfungsaufgaben</b> (Grund- und Leistungskurs) zugeordnet. Nennt die Datei ein Werk oder einen Autor aus einer Prüfung, wird diese Aufgabe bevorzugt.</li>
            <li>Nach ca. 1–2 Minuten erscheint hier das Ergebnis – und das Material ist auf der Seite.</li>
          </ol>
          <p class="empty">Datenschutz: Die Datei läuft über Cloudflare in ein privates GitHub-Repository, wird dort verschlüsselt und auf dieser Seite veröffentlicht; das unverschlüsselte Original wird danach gelöscht. Details: <button class="dslink" data-open="datenschutz">Datenschutzerklärung</button>.</p>
          <p class="empty">Tipp: Aussagekräftige Dateinamen (z. B. „Charakterisierung Dorfrichter Adam.pdf“) werden als Titel verwendet.</p>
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
    bindUpload({ fach: 'deutsch', speicher, bereich: lb => LB[lb] ? LB[lb].name : 'Format ' + lb });
  }

  async function randomTask() {
    const pool = (await getTasksK()).map(t => [t.lbs[0], t.id]);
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
      const needsKey = ['lb', 'zufall', 'alle', 'vorlesungen', 'vorlesung', 'pdf'].includes(parts[0]);
      if (needsKey && !key) { home(); return requireUnlock(render); }
      if (parts[0] === 'upload') return uploadPage();
      if (parts[0] === 'teilen') return uploadPage(true);
      if (parts[0] === 'ueberblick') return overview();
      if (parts[0] === 'vorlesungen') return await lectPage();
      if (parts[0] === 'vorlesung' && parts[1]) return await viewer(parts[1]);
      if (parts[0] === 'lb' && LB[parts[1]]) return await (parts[2] ? taskPage(parts[1], parts[2]) : listLB(parts[1]));
      if (parts[0] === 'pdf' && parts[1]) return await pdfPage(parts[1], parts[2]);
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
