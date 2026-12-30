/* ABIdasmuss – Ethik-Poster entsperren
   Poster, Bilder und Video liegen nur verschlüsselt in data/ (AES-256-GCM, Schlüssel per PBKDF2 aus dem Passwort).
   Quelle und Build: privates Repo ABIdasmuss-Werkzeuge, Ordner ethik/ (ethik_build.py). */
(() => {
  'use strict';
  const META = window.__ETHIK, KEYNAME = 'abi-ethik-key';
  const gate = document.getElementById('gate'), pw = document.getElementById('gatePw'), btn = document.getElementById('gateBtn'), err = document.getElementById('gateErr');
  const b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
  const merken = { get: () => { try { return sessionStorage.getItem(KEYNAME); } catch { return null; } }, set: v => { try { sessionStorage.setItem(KEYNAME, v); } catch { /* privater Modus */ } } };

  async function ableiten(passwort) {
    const basis = await crypto.subtle.importKey('raw', new TextEncoder().encode(passwort), 'PBKDF2', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: b64(META.salt), iterations: META.iter, hash: 'SHA-256' }, basis, 256));
  }
  const importieren = roh => crypto.subtle.importKey('raw', roh, 'AES-GCM', false, ['decrypt']);
  const entschluesseln = (key, d) => crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.subarray(0, 12) }, key, d.subarray(12));
  async function datei(key, name) {
    const r = await fetch(`data/${name}.bin?v=${META.v}`);
    if (!r.ok) throw new Error('Datei fehlt: ' + name);
    return entschluesseln(key, new Uint8Array(await r.arrayBuffer()));
  }

  async function oeffnen(key) {
    const p = JSON.parse(new TextDecoder().decode(await datei(key, 'poster')));
    const url = async m => URL.createObjectURL(new Blob([await datei(key, m.name)], { type: m.typ }));
    // Bilder sofort, das große Video erst, wenn es geöffnet wird
    const bilder = {}, videos = {};
    await Promise.all(Object.entries(p.medien).filter(([, m]) => m.typ.startsWith('image/')).map(async ([pfad, m]) => { bilder[pfad] = await url(m); }));
    window.PosterMedien = {
      bild: pfad => bilder[pfad] || 'data:,',
      video: pfad => videos[pfad] || (videos[pfad] = p.medien[pfad] ? url(p.medien[pfad]) : Promise.reject(new Error('Video fehlt'))),
    };
    const st = document.createElement('style'); st.textContent = p.css; document.head.appendChild(st);
    document.body.insertAdjacentHTML('beforeend', p.html);
    await new Promise((ok, nein) => {
      const s = document.createElement('script');
      s.src = URL.createObjectURL(new Blob([p.js], { type: 'text/javascript' })); s.onload = ok; s.onerror = () => nein(new Error('Skript'));
      document.body.appendChild(s);
    });
    gate.remove();
    window.dispatchEvent(new Event('load'));   // das Poster zeichnet seine Verbindungslinien beim load-Ereignis
  }

  document.getElementById('gateForm').addEventListener('submit', async e => {
    e.preventDefault();
    btn.disabled = true; btn.textContent = 'Wird geprüft …'; err.textContent = '';
    try {
      const roh = await ableiten(pw.value), key = await importieren(roh);
      try { await entschluesseln(key, b64(META.check)); }
      catch { err.textContent = 'Falsches Passwort.'; pw.select(); return; }
      btn.textContent = 'Wird geladen …';
      merken.set(btoa(String.fromCharCode(...roh)));
      await oeffnen(key);
    } catch (x) { console.error(x); err.textContent = 'Konnte nicht geladen werden. Bitte Seite neu laden.'; }
    finally { btn.disabled = false; btn.textContent = 'Öffnen'; }
  });

  (async () => {
    const alt = merken.get(); if (!alt) return;
    try { const key = await importieren(b64(alt)); await entschluesseln(key, b64(META.check)); await oeffnen(key); }
    catch { try { sessionStorage.removeItem(KEYNAME); } catch { /* egal */ } }
  })();
})();
