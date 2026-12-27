# turnier — Turnierplaner

Nutzer: Laurent (Deutsch, Du-Form, iPhone vom Home-Bildschirm). Repo der Organisation rizziapps, jede App ein eigenes Repo,
öffentlich wegen GitHub Pages. Änderungen direkt auf `main`. Keine Schlüssel oder Daten committen.
Am 27.12.2026 neu gebaut aus `spikeball.html` (strakekine/panini-wm-2026). Die alte Datei bleibt dort unverändert stehen.
**Vorgabe: Funktionen nicht ändern, nur einfacher und schöner** — Kacheln mit Symbolen, Einzelheiten als Karte von unten
(wie seine App `alerts_web`), Leiste unten. Kein Durchscrollen.

| Datei | Was |
|---|---|
| `index.html` | Oberfläche. `FASSUNG` bei jeder Änderung hochzählen |
| `logik.js` | Spiellogik ohne DOM, zeilengleich aus der alten App; neu nur der Teil ab „neu“ |
| `cloud.js` | Abgleich mit dem Speicher, ohne DOM, **für alle rizziapps-Apps gleich** (Kopie je Repo, Quelle ist hier) |
| `cloud/worker.js` | gemeinsamer Speicher (Cloudflare Worker `speicher`, D1-Binding `DB`), `cloud/ANLEITUNG.md` |
| `sw.js` | offline: erst Netz (3 s), dann Zwischenspeicher. Neue Datei → in `DATEIEN` eintragen |

## Regeln
- **Ablauf ist eine Wahl** (vom Nutzer, zwei Schalter waren verwirrend): Nur Gruppen / Gruppen, dann K.-o. / Nur K.-o.
  (`ablauf`, `setAblauf` → alte Felder `mode`, `koAfterGroups`). Was nicht passt, wird nicht gezeigt.
- **Nur Mögliches ist antippbar** (vom Nutzer: 4 Gruppen bei 2 Spielern): Gruppen ab 2 Teams je Gruppe, Weiterkommen höchstens die
  kleinste Gruppe und zusammen mindestens zwei, Teamgröße ab zwei Teams. Der Rest ist grau, mit Satz, ab wann er geht.
- **Entscheidungsspiel**: nur wenn nach allen Stufen gleich; zählt nur für die Reihenfolge, blockiert den K.-o.-Start nur, wenn es
  über den Einzug entscheidet. Kein alphabetischer Stichentscheid. Angeboten erst, wenn die Gruppe fertig gespielt ist (die alte App
  zeigte den Hinweis schon vor dem ersten Spiel). Einstellungen unter Spielregeln → Weitere Einstellungen.
- **Start ganz links in der Leiste** (vom Nutzer: „die Leute gucken immer unten links“), nicht „Turnier“ rechts. Die App öffnet dort,
  oben das nächste Spiel zum Eintragen (`naechstes`), darunter Teams, Regeln, Neu auslosen, Neues Turnier, Speicherung.
- iPhone: Felder mit Fokus nie neu bauen, ohne Fokus und Cursor zurückzugeben (`frisch`). Kein `confirm()`. `viewport-fit=cover` + Abstände `--so`/`--su` + fester
  Farbstreifen `#oben` gehören zusammen. **Nie `apple-mobile-web-app-status-bar-style: black-translucent`** (am iPhone des Nutzers ausprobiert:
  heller Schleier über dem Kopf) und `#oben` immer **höher als 10px**, deckend, volle Breite, **nichts Festes darüber, auch nicht unsichtbar** (`#dim`, `#dlg` beginnen darum erst darunter): nur dann malt iOS die Fläche hinter der Uhr in
  dieser Farbe statt zu verwischen (Regeln: github.com/rexdotsh/ios-pwa-top-blur). Den Statusleisten-Stil liest iOS nur beim Ablegen.
  Uhr-Fläche am iPhone bestätigt (27.12.2026). `zugFarbe`: Farbe beim Runterziehen = Farbe von `<body>`
  (nur `<html>` zu färben half am iPhone nicht), oben wie der Streifen; den Seitengrund malt darum `#app`.
- App-Symbol (vom Nutzer bestätigt, 27.12.2026): Pokal statt Spikeball-Netz, weil die App für jede Sportart ist.

## Cloud
- Vom Nutzer: nie mehr von Hand sichern, soll für alle Apps gelten (die Rezepte-App später). Ein Worker für alle.
- **Jede App hat ihren eigenen Code** (vom Nutzer, 27.12.2026): `<app>_konto_v1` in localStorage; der frühere gemeinsame Schlüssel `rizzi_cloud_v1`
  wird nur noch einmal übernommen, von der App, die ihn benutzt hat.
- Konto ohne Name: Rettungscode (20 Zeichen, dauerhaft), Verbindungscode (8 Zeichen, 10 min, einmal), je Gerät ein eigener Schlüssel;
  in D1 nur Prüfsummen. Das Konto entsteht bei der ersten Änderung. Safari und
  Home-Bildschirm haben getrennte Speicher → Verbindungscode.
- `setzen` schreibt nur auf die bekannte `ver`, sonst Konflikt → `mischen(basis, meins, ihres)` Feld für Feld. `tid` verschieden
  (neu ausgelost) wird nie gemischt.
- `WORKER_URL` steht schon auf `https://speicher.rjtp6r9s9h.workers.dev/`. **Eingerichtet vom Nutzer, am 27.12.2026 live geprüft** (zwei Browser, beide Apps, ein Konto).

## Tests (alle drei vor jedem Push)
`node test/logik.mjs` · `node test/cloud.mjs` (beide mit `--gegenprobe`, muss anschlagen) · `node test/oberflaeche.mjs [--bilder ordner]`
(Playwright, zwei Handys gegen den echten Worker-Code auf nachgebautem D1). Am iPhone noch nicht ausprobiert.

## iPhone: Farbe hinter der Uhr und beim Ziehen (Rezept, auch für neue Apps)
Vom Nutzer am iPhone bestätigt (27.12.2026, hell und dunkel). Nach vielen Fehlversuchen so, nicht neu ausprobieren:
1. Kein `apple-mobile-web-app-status-bar-style: black-translucent`. iOS liest das nur beim Ablegen auf dem Home-Bildschirm;
   alles andere hier wirkt nach Schließen und Öffnen, **neu ablegen ist dann nicht nötig**.
2. Oben ein fester Kasten in Kopffarbe (`#oben`: `position:fixed`, volle Breite, höher als 10px, deckend). Aus ihm nimmt iOS die Farbe.
3. Nichts Festes darf darüber liegen, auch nichts Unsichtbares: Ein `#dim` mit `opacity:0` machte die Fläche grau.
   Geschlossen `visibility:hidden`, offen erst unterhalb von `#oben` beginnen.
4. Wechselt die Farbe (Seite, Pizza/Brot), `#oben` neu einsetzen (`replaceWith(cloneNode())`), sonst liest iOS sie nicht neu.
5. Lücke beim Runterziehen: Farbe von **`body`** (nur `html` half nicht). `zugFarbe()` setzt oben die Kopffarbe, weiter unten
   keine; den Seitengrund malt `#app`. Nur bis 480px Breite, sonst werden am Computer die Ränder bunt.
6. Kein Browser hier zeigt das. Tests prüfen nur die Regeln; Aussehen immer per Bild vom Nutzer bestätigen lassen und vorher nach der
   Fassung unten in der App schauen. Ist die ganze Seite einfarbig (Listen, Recipes), fällt das Problem gar nicht auf.
