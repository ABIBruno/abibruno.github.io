/* ABIdasmuss – Admin-Dashboard (admin.html) */
(function () {
  const W = 'https://abidasmuss-upload.brunokmoch08.workers.dev';
  let code = '';
  try { code = sessionStorage.getItem('abi-admin') || ''; } catch (e) {}
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  async function call(path, opt = {}) {
    const r = await fetch(W + path, { ...opt, headers: { 'Content-Type': 'application/json', 'X-Admin-Code': code, ...(opt.headers || {}) } });
    const j = await r.json().catch(() => ({ ok: false, error: 'Keine Antwort' }));
    if (!r.ok || !j.ok) throw new Error(j.error || 'Fehler');
    return j;
  }
  // Bereiche der Seite: Schlüssel wie im Worker, Name und Farbe fürs Dashboard
  const BEREICHE = [
    ['vbwl', 'VBWL', '#22d3ee'], ['geso', 'Geso', '#5be3a1'], ['deutsch', 'Deutsch', '#b58cff'], ['geschichte', 'Geschichte', '#ffb45a'],
    ['ethik', 'Ethik-Poster', '#f472b6'], ['podcast', 'Morgenbriefing', '#facc15'], ['konverter', 'PDF-Konverter', '#94a3b8'],
    ['start', 'Startseite', '#60a5fa'], ['sonstiges', 'Impressum/Datenschutz', '#64748b']
  ];
  const fmt = n => (n || 0).toLocaleString('de-DE');
  const datum = tag => new Date(tag + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
  function bereiche(t, tage) {
    // Summen über den Zeitraum pro Bereich
    const sum = (feld, k) => t.reduce((a, x) => a + ((x[feld] || {})[k] || 0), 0);
    const bekannt = new Set(BEREICHE.map(b => b[0]));
    const extra = [...new Set(t.flatMap(x => Object.keys(x.besuche || {})))].filter(k => !bekannt.has(k)).map(k => [k, k, '#64748b']);
    const rows = [...BEREICHE, ...extra].map(([k, name, farbe]) => ({ k, name, farbe, bes: sum('besuche', k), anm: sum('anmeldungenFach', k), ger: sum('geraeteFach', k) }));
    const gesamt = rows.reduce((a, r) => a + r.bes, 0) || 1;
    const sortiert = rows.slice().sort((a, b) => b.bes - a.bes || b.anm - a.anm);
    const aktiv = sortiert.filter(r => r.bes || r.anm);
    $('zeitraum').textContent = `· letzte ${tage} Tage`;
    // Kacheln: die Fächer zuerst, damit man VBWL/Geso/Deutsch sofort sieht
    $('bcards').innerHTML = rows.filter(r => r.k !== 'sonstiges' && (r.bes || r.anm || bekannt.has(r.k))).map(r =>
      `<div class="bc" style="border-color:${r.farbe}55"><span><i class="dot" style="background:${r.farbe}"></i>${esc(r.name)}</span><b style="color:${r.farbe}">${fmt(r.bes)}</b><span>${fmt(r.anm)} Anmeldungen</span></div>`).join('');
    $('btab').innerHTML = '<tr><th>Bereich</th><th>Besuche</th><th>Anmeldungen</th><th>Geräte</th><th>Ø pro Tag</th><th style="width:30%">Anteil an Besuchen</th></tr>' +
      (aktiv.length ? aktiv.map(r => `<tr><td><i class="dot" style="background:${r.farbe}"></i>${esc(r.name)}</td><td class="z">${fmt(r.bes)}</td><td class="z">${fmt(r.anm)}</td><td class="z">${fmt(r.ger)}</td><td class="z">${(r.bes / tage).toLocaleString('de-DE', { maximumFractionDigits: 1 })}</td><td><div class="share"><div class="bar" style="width:${r.bes / gesamt * 100}%;background:${r.farbe}"></div><span>${Math.round(r.bes / gesamt * 100)} %</span></div></td></tr>`).join('')
        : '<tr><td colspan="6"><small>Noch keine Daten in diesem Zeitraum.</small></td></tr>');
    // Matrix Tage × Bereiche (nur Bereiche mit Daten)
    const cols = aktiv.length ? aktiv : rows.slice(0, 4);
    $('mtab').innerHTML = '<tr><th>Tag</th>' + cols.map(r => `<th style="color:${r.farbe}">${esc(r.name)}</th>`).join('') + '</tr>' +
      t.map(x => '<tr><td>' + esc(datum(x.tag)) + '</td>' + cols.map(r => {
        const b = (x.besuche || {})[r.k] || 0, a = (x.anmeldungenFach || {})[r.k] || 0;
        return b || a ? `<td class="z">${fmt(b)}${a ? `<small>${fmt(a)} Anm.</small>` : ''}</td>` : '<td class="z null">–</td>';
      }).join('') + '</tr>').join('');
    const dienst = sortiert.find(r => !['start', 'sonstiges'].includes(r.k) && r.bes);
    return dienst || null;
  }
  async function load(tage = 14) {
    const j = await call('/admin/stats?tage=' + tage);
    $('login').hidden = true; $('dash').hidden = false;
    const t = j.tage, h = t[0] || {};
    const sum = k => t.reduce((a, x) => a + (x[k] || 0), 0);
    const bes = x => Object.values(x.besuche || {}).reduce((a, b) => a + b, 0);
    const top = bereiche(t, tage);
    $('kpis').innerHTML = [
      [h.geraete || 0, 'Geräte heute'], [h.anmeldungen || 0, 'Anmeldungen heute'], [h.mehrfach || 0, 'davon mehrfach heute'], [top ? top.name : '–', `Meistbesuchter Dienst (${tage} Tage)`],
      [sum('anmeldungen') + sum('anonymeAnmeldungen'), `Anmeldungen (${tage} Tage)`], [t.reduce((a, x) => a + bes(x), 0), `Besuche (${tage} Tage)`], [sum('kiTokens').toLocaleString('de-DE'), `KI-Tokens (${tage} Tage)`]
    ].map(([v, l]) => `<div class="kpi"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
    const max = Math.max(1, ...t.map(x => x.anmeldungen + x.anonymeAnmeldungen));
    $('tab').innerHTML = '<tr><th>Tag</th><th>Geräte</th><th>Anmeldungen</th><th>Mehrfach</th><th>Ohne Zustimmung</th><th>Besuche</th><th>KI-Tokens</th><th style="width:22%"></th></tr>' +
      t.map(x => `<tr><td>${esc(datum(x.tag))}</td><td>${x.geraete}</td><td>${x.anmeldungen}</td><td>${x.mehrfach}</td><td>${x.anonymeAnmeldungen}</td><td title="${esc(Object.entries(x.besuche || {}).map(([k, v]) => (BEREICHE.find(b => b[0] === k) || [0, k])[1] + ': ' + v).join(', '))}">${bes(x)}</td><td>${x.kiTokens.toLocaleString('de-DE')}</td><td><div class="bar" style="width:${(x.anmeldungen + x.anonymeAnmeldungen) / max * 100}%"></div></td></tr>`).join('');
    $('kiOn').checked = j.config.kiAktiv !== false; $('limOn').checked = !!j.config.limitAktiv; $('limN').value = j.config.limitTokens; $('dayN').value = j.config.tagesTokens;
  }
  $('f').onsubmit = async e => {
    e.preventDefault(); code = $('code').value.trim(); $('err').textContent = '';
    try { await load(); try { sessionStorage.setItem('abi-admin', code); } catch (x) {} } catch (x) { $('err').textContent = x.message; }
  };
  ['7', '14', '30', '60'].forEach(n => { $('d' + n).onclick = () => load(+n).catch(x => alert(x.message)); });
  $('save').onclick = async () => {
    try { await call('/admin/config', { method: 'POST', body: JSON.stringify({ kiAktiv: $('kiOn').checked, limitAktiv: $('limOn').checked, limitTokens: +$('limN').value, tagesTokens: +$('dayN').value }) }); $('msg').innerHTML = '<span class="ok">Gespeichert ✓</span>'; }
    catch (x) { $('msg').innerHTML = `<span class="err">${esc(x.message)}</span>`; }
  };
  if (code) load().catch(() => { code = ''; try { sessionStorage.removeItem('abi-admin'); } catch (x) {} });
})();
