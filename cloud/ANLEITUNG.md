# Cloud-Speicher einrichten (einmalig, für alle Apps)

Gleicher Weg wie bei Listen, nur ohne Zeitplan. Bis das gemacht ist, laufen die Apps ganz normal,
speichern aber nur auf dem Gerät. Danach laden sie von selbst alles hoch.

1. **Datenbank:** Cloudflare → **Storage & Databases → D1 SQL Database** → **Create** → Name `speicher-daten` → **Create**.
   Tabellen legt der Worker selbst an.
2. **Worker:** **Compute (Workers) → Workers & Pages** → **Create** → **Worker** („Hello World“)
   → Name genau **`speicher`** → **Deploy**. Dann **Edit code** → alles löschen → den ganzen Inhalt von
   [`cloud/worker.js`](https://github.com/rizziapps/turnier/blob/main/cloud/worker.js) einfügen („Copy raw file“) → **Deploy**.
3. **Verbinden:** im Worker `speicher` → **Settings → Bindings → Add → D1 database** → Variable name genau **`DB`**
   → Datenbank `speicher-daten` → **Deploy**.
4. **Prüfen:** https://speicher.rjtp6r9s9h.workers.dev/ öffnen. Es muss `"db":true` da stehen.
   Bei `"db":false` fehlt Schritt 3 oder der Name ist nicht genau `DB`.

Danach die App öffnen, etwas eintragen und oben auf die Wolke tippen: grüner Punkt = liegt bei Cloudflare.
Dort steht auch der **Rettungscode**. Den außerhalb des Handys aufbewahren.

Sagt Claude „Worker neu einfügen“: nur „Edit code“ aus Schritt 2 wiederholen, die Daten bleiben.
