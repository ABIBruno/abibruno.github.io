# ABIdasmuss

Lernseite fürs Abitur (Berufliches Gymnasium Sachsen): VBWL, Geso, Deutsch, Geschichte.

**Dieses Repo ist öffentlich.** Alle Inhalte in den `data/`-Ordnern sind mit AES-256-GCM verschlüsselt (Schlüssel per PBKDF2 aus dem Passwort) und werden erst im Browser entschlüsselt.

| Datei | Zweck |
|---|---|
| `kern.js` | Gemeinsamer Kern aller Fächer: Krypto, Fenster, Farben, Timer, Upload |
| `app.js` (+ `geso/`, `deutsch/`, `geschichte/`) | Was nur das jeweilige Fach betrifft |
| `chat.js`, `check.js`, `consent.js` | Gruppenchat, „Antwort prüfen“, Cookie-Banner und Statistik |
| `datenschutz.html` | Einzige Fassung der Datenschutzerklärung – die Fenster in den Fächern laden sie von hier |
| `theme.js`, `start.js`, `ping.js` | Farben beim Laden, alte Links, Besuchszähler |

Regeln: **Keine Inline-Skripte** (`<script>…</script>` oder `onclick=`) – die Sicherheitsrichtlinie (CSP) erlaubt nur eigene Dateien.
Nach Änderungen an einer `.js`- oder `.css`-Datei die Nummer hinter `?v=` in den HTML-Seiten erhöhen.
