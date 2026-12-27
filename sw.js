// Service Worker: offline (erst Netz, sonst Zwischenspeicher)
const SPEICHER = "turnier-v1";
const DATEIEN = ['./', 'index.html', 'logik.js', 'cloud.js', 'manifest.webmanifest', 'bilder/icon-180.png', 'bilder/icon-192.png'];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(SPEICHER).then(c => c.addAll(DATEIEN)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('turnier-') && k !== SPEICHER).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// Erst Netz, aber höchstens 3 s warten (aus „listen“: ein WLAN
// ohne Anmeldung oder schwaches Roaming lässt die Anfrage hängen statt scheitern). Dann der Zwischenspeicher; die
// Anfrage läuft weiter und frischt ihn auf. Ohne gespeicherte Kopie wird weiter aufs Netz gewartet.
const WARTEN_MS = 3000;
// Hing das Netz eben schon, warten die folgenden Dateien (Logik, Bilder …) nicht noch einmal je 3 s: 15 s lang gleich
// aus dem Speicher, aufgefrischt wird trotzdem.
let haengtSeit = 0;
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !e.request.url.startsWith(self.registration.scope)) return;   // nur Dateien dieser App; der Cloud-Speicher nie aus dem Zwischenspeicher
  const netz = fetch(e.request).then(r => {
    if (r.ok) { const kopie = r.clone(); return caches.open(SPEICHER).then(c => c.put(e.request, kopie)).then(() => r, () => r); }
    return r;
  });
  const gespeichert = () => caches.match(e.request, { ignoreSearch: true }).then(r => r || (e.request.mode === "navigate" ? caches.match("index.html") : undefined));
  e.waitUntil(netz.catch(() => {}));
  e.respondWith(new Promise(fertig => {
    let fertigGemacht = false;
    const geben = r => { if (!fertigGemacht && r) { fertigGemacht = true; clearTimeout(uhr); fertig(r); } };
    const warten = Date.now() - haengtSeit < 15000 ? 0 : WARTEN_MS;
    const uhr = setTimeout(() => gespeichert().then(r => { if (r && !fertigGemacht) haengtSeit = Date.now(); geben(r); }), warten);
    netz.then(geben, () => gespeichert().then(r => geben(r || Response.error())));
  }));
});
