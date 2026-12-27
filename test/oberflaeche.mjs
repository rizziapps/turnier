// node test/oberflaeche.mjs [--bilder ordner] — im Browser, zwei Handys gegen den echten Worker-Code (nachgebautes D1).
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import { createRequire } from "node:module";
import worker from "../cloud/worker.js"; import { fakeD1 } from "./d1.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");
const W = new URL("..", import.meta.url).pathname, env = { DB: fakeD1() }, bi = process.argv.indexOf("--bilder"), ordner = bi > 0 && process.argv[bi + 1];
let fehler = 0, nr = 0; const ok = (b, t) => { if (!b) { fehler++; console.log("✗ " + t); } };
const srv = http.createServer(async (q, s) => {
  const u = new URL(q.url, "http://x");
  if (u.pathname.startsWith("/api/")) { let b = ""; for await (const c of q) b += c; const r = await worker.fetch(new Request("http://x" + u.pathname, { method: "POST", body: b }), env); s.writeHead(r.status); return s.end(await r.text()); }
  const f = path.join(W, u.pathname === "/" ? "index.html" : u.pathname); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { "content-type": { ".html": "text/html", ".js": "text/javascript", ".png": "image/png" }[path.extname(f)] || "text/plain" }); s.end(fs.readFileSync(f));
}).listen(0); await new Promise(r => srv.on("listening", r));
const url = "http://localhost:" + srv.address().port + "/", br = await chromium.launch();
async function handy(o = {}) {
  const c = await br.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: ordner ? 2 : 1, ...o });
  await c.route(/googleapis|gstatic/, r => ordner ? r.continue() : r.abort());
  await c.addInitScript(u => { window.TEST_URL = u; }, url);
  const p = await c.newPage(); p.setDefaultTimeout(5000); p.on("pageerror", e => ok(false, "Seitenfehler: " + e.message)); await p.goto(url); return p;
}
const bild = async (p, n) => { if (ordner) { await p.waitForTimeout(400); await p.screenshot({ path: `${ordner}/${String(++nr).padStart(2, "0")}-${n}.png` }); } };
const auf = async (p, k) => { await p.click(`[data-s=${k}]`); await p.waitForTimeout(320); }, zu = async p => { if (await p.evaluate(() => offen())) await p.click("#sh .x"); await p.waitForTimeout(320); };
const breit = async (p, w) => ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.getElementById("sb").scrollWidth <= document.getElementById("sb").clientWidth), "zu breit: " + w);
try {
  const p = await handy(); await bild(p, "leer");
  // Uhr am iPhone: fester, deckender Streifen über 10px, kein black-translucent (sonst legt iOS einen Schleier darüber)
  ok(await p.evaluate(() => { const o = document.getElementById("oben"), r = o.getBoundingClientRect(), c = getComputedStyle(o); return c.position === "fixed" && r.top === 0 && r.height > 10 && r.width >= innerWidth && /^rgb\(/.test(c.backgroundColor) && !document.querySelector("[content=black-translucent]"); }), "Farbstreifen hinter der Uhr");
  const zug = () => p.evaluate(() => [document.body.style.backgroundColor, getComputedStyle(document.getElementById("oben")).backgroundColor, document.getElementById("app").getBoundingClientRect().height >= innerHeight, getComputedStyle(document.getElementById("app")).backgroundColor]);
  { const [h, o, voll, b] = await zug(); ok(h && h === o && voll && /^rgb\(/.test(b), "Runterziehen: Farbe des Streifens, Seite deckt sie sonst ab"); }
  { const v = p.viewportSize(); await p.setViewportSize({ width: 1100, height: 800 }); await p.waitForTimeout(150); ok((await zug())[0] === "", "Computer: Seitenränder bleiben hell"); await p.setViewportSize(v); await p.waitForTimeout(150); ok((await zug())[0], "Handy wieder gefärbt"); }
  const drueber = () => [...document.querySelectorAll("body *")].filter(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return e.id !== "oben" && c.position === "fixed" && c.visibility !== "hidden" && r.width && r.top < 12 && r.bottom > 0; }).map(e => e.id).join();
  ok(await p.evaluate(drueber) === "", "nichts Festes über dem Farbstreifen"); await auf(p, "cloud"); ok(await p.evaluate(drueber) === "", "auch nicht mit offener Karte"); await zu(p);
  for (const so of ["0px", "62px"]) ok(await p.evaluate(so => { document.documentElement.style.setProperty("--so", so); const r = document.querySelector("[data-s=cloud]").getBoundingClientRect(), o = document.getElementById("oben").getBoundingClientRect(); document.documentElement.style.removeProperty("--so"); return r.top >= o.bottom; }, so), "Wolke nicht unter dem Farbstreifen " + so);
  ok(await p.isDisabled("[data-a=start]"), "Ohne Teams kein Start"); await auf(p, "tn"); await p.click("#pname");
  for (const n of ["Mia", "Tom", "Jan", "Lea", "Ben", "Ida", "Max", "Zoe"]) { await p.keyboard.type(n); await p.keyboard.press("Enter"); }
  ok(await p.evaluate(() => S.players.length === 8 && document.activeElement.id === "pname"), "8 Namen, Tastatur bleibt offen"); await bild(p, "namen"); await zu(p);
  await auf(p, "tm"); ok(await p.locator("#sb").innerText().then(t => /weiter\?/.test(t)), "Gruppen + K.-o.: fragt, wer weiterkommt"); await bild(p, "ablauf");
  await p.click("[data-seg=ablauf] [data-v=g]"); ok(!/weiter\?/.test(await p.locator("#sb").innerText()), "Nur Gruppen: keine Frage zu K.-o."); await zu(p);
  await auf(p, "tr"); ok(!/K\.-o\./.test(await p.locator("#sb").innerText()), "Nur Gruppen: keine K.-o.-Regeln"); await zu(p);
  await auf(p, "tm"); await p.click("[data-seg=ablauf] [data-v=ko]"); ok(!/Gruppen\?/.test(await p.locator("#sb").innerText()), "Nur K.-o.: keine Gruppenzahl");
  await p.click("[data-seg=ablauf] [data-v=gk]"); await p.click("[data-seg=nGroups] [data-v='1']"); await zu(p);
  await auf(p, "tr"); await p.click("[data-d=g] summary"); await p.click("#ziel_g"); await p.keyboard.press("End"); await p.keyboard.press("Backspace"); await p.keyboard.press("Backspace"); await p.keyboard.type("15");
  ok(await p.evaluate(() => S.rules.g.target === 15 && document.activeElement.id === "ziel_g"), "Zielwert tippen"); await bild(p, "regeln"); await breit(p, "Regeln"); await zu(p);
  await bild(p, "bereit"); await breit(p, "Aufbau"); await p.click("[data-a=start]"); await bild(p, "spiele"); await breit(p, "Spiele");
  // Ergebnis eintippen
  await p.click(".gm"); await p.waitForTimeout(320); await p.click("#pkt0"); await p.keyboard.type("15"); ok(await p.evaluate(() => document.activeElement.id === "pkt0"), "Fokus bleibt beim Tippen");
  await p.click("#pkt1"); await p.keyboard.type("14"); ok(/Vorsprung/.test(await p.innerText("#hinw")), "15:14 zählt nicht");
  await p.click("[data-j='1'][data-pm='-1']"); ok(/gewinnt/.test(await p.innerText("#hinw")) && await p.inputValue("#pkt1") === "13", "Minus: 15:13 gilt"); await bild(p, "ergebnis"); await breit(p, "Ergebnis"); await p.click("#weiter [data-a=zu]"); await p.waitForTimeout(320);
  ok(/1 von 6/.test(await p.innerText(".hero")), "Zähler"); await p.reload(); ok(await p.evaluate(() => TAB === 'start' && document.querySelector('nav button').textContent === 'Start') && await p.locator('.gm').count() === 1, 'Öffnet auf Start (links) mit dem nächsten Spiel'); await p.waitForFunction(() => document.querySelector('.ck').textContent === 'Alles gespeichert'); await bild(p, 'start'); await breit(p, 'Start'); await p.click('[data-tab=spiele]'); ok(/1 von 6/.test(await p.innerText(".hero")), "Nach Neuladen noch da");
  // Zweites Handy
  await auf(p, "cloud"); await p.click("[data-a=code]"); await p.waitForSelector(".code:not(.k)"); await bild(p, "cloud"); await breit(p, "Cloud");
  const code = await p.innerText(".code:not(.k)"); await zu(p);
  const q = await handy({ colorScheme: "dark" }); await auf(q, "cloud"); await q.fill("#ccode", "falsch12"); await q.click("[data-a=verbinden]"); await q.waitForFunction(() => /gibt es nicht/.test(cfehler.textContent));
  await q.fill("#ccode", code); await q.click("[data-a=verbinden]"); await q.waitForFunction(() => S.phase === "turnier"); await zu(q); await q.click('[data-tab=spiele]'); ok(/1 von 6/.test(await q.innerText(".hero")), "Zweites Handy zeigt das Turnier"); await bild(q, "dunkel");
  // beide füllen den Rest: A die geraden, B die ungeraden Spiele
  for (const [x, r] of [[p, 0], [q, 1]]) await x.evaluate(async r => { S.gm.forEach((m, i) => { if (i % 2 === r && !m.s.length) m.s = [m.a < m.b ? ["15", String(m.b)] : [String(m.a), "15"]]; }); geaendert(); await cloud.abgleich(); }, r);
  await p.evaluate(() => cloud.abgleich()); ok(/Alles gespielt/.test(await p.innerText(".hero")), "Ergebnisse beider Handys zusammen");
  await p.click("[data-tab=tabelle]"); await bild(p, "tabelle"); await breit(p, "Tabelle"); await p.click("[data-tab=ko]"); await p.click("[data-a=mkko]");
  await p.click(".gm"); await p.waitForTimeout(320);
  for (const s of [["21", "10"], ["10", "21"], ["21", "19"]]) { await p.fill("#pkt0", s[0]); await p.fill("#pkt1", s[1]); const w = p.locator("#weiter [data-satz]"); if (await w.count()) await w.click(); }
  ok(/gewinnt/.test(await p.innerText("#hinw")), "Best of 3 entschieden"); await bild(p, "saetze"); await breit(p, "Sätze"); await zu(p); ok(/Sieger/.test(await p.innerText("#m")), "Sieger steht da"); await bild(p, "sieger");
  await p.click("[data-tab=start]"); ok(/Sieger ansehen/.test(await p.innerText("#m")), "Start: Sieger"); await bild(p, "turnier"); for (const k of ["teams", "tr", "neulos"]) { await auf(p, k); await breit(p, k); await zu(p); }
  await auf(p, "neu"); await p.click("#sb [data-a=neu]"); ok(await p.evaluate(() => S.phase === "setup" && S.players.length === 8), "Neues Turnier behält Namen");
  // Gleichstand
  await p.waitForTimeout(320); await p.evaluate(() => { S.teamSize = 1; S.players = ["A", "B", "C"]; S.nGroups = 1; S.qual = 1; auslosen(); S.gm.forEach(m => { m.s = [(m.b - m.a + 3) % 3 === 1 ? ["15", "9"] : ["9", "15"]]; }); geaendert(); });
  await p.click("[data-tab=tabelle]"); await bild(p, "gleichstand"); await p.click("[data-a=dec]"); ok(/Entscheidungsspiel/.test(await p.innerText("#m")), "Entscheidungsspiel steht unter Spiele");
  // Zwei Spieler: nur Mögliches antippbar
  await p.evaluate(() => { neuesTurnier(); S.teamSize = 1; S.nGroups = 4; S.players = ["Mia", "Tom"]; setAblauf("gk"); geaendert(); }); await auf(p, "tm");
  ok(await p.$$eval("[data-seg=nGroups] button:not([disabled]), [data-seg=qual] button:not([disabled])", b => b.map(x => x.textContent + (x.className ? "*" : "")).join()) === "1*,Die ersten 2*", "2 Spieler: nur 1 Gruppe wählbar"); await bild(p, "zwei-spieler"); await breit(p, "zwei"); await zu(p);
  await auf(p, "tt"); ok(await p.locator("[data-seg=teamSize] button[disabled]").count() === 2, "2 Spieler: nur Einzel wählbar"); await bild(p, "zwei-teams"); await zu(p);
  await p.click("[data-a=start]"); ok(await p.evaluate(() => S.groups.length === 1 && S.gm.length === 1), "startet mit einem Spiel");
  // Namen mit Sonderzeichen bleiben Text
  await p.evaluate(() => { neuesTurnier(); S.players = ['<img src=x onerror="window.boes=1">', "O'Neil"]; geaendert(); }); await auf(p, "tn"); ok(!(await p.evaluate(() => window.boes)) && await p.locator("#sb img").count() === 0, "Namen werden nicht ausgeführt");
} catch (e) { ok(false, e.message.split("\n").slice(0, 4).join(" ")); }
await br.close(); srv.close(); console.log(fehler ? fehler + " Fehler" : "Oberfläche in Ordnung"); process.exit(fehler ? 1 : 0);
