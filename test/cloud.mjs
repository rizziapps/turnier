// node test/cloud.mjs — echter Worker auf nachgebautem D1, mehrere „Handys“. --gegenprobe muss anschlagen.
import fs from "node:fs"; import vm from "node:vm"; import worker from "../cloud/worker.js"; import { fakeD1 } from "./d1.mjs";
let src = fs.readFileSync(new URL("../cloud.js", import.meta.url), "utf8");
if (process.argv.includes("--gegenprobe")) src = src.replace("mischen(d ? d.basis : undefined, l, daten)", "l");
const env = { DB: fakeD1() }; let fehler = 0; const ok = (b, t) => { if (!b) { fehler++; console.log("✗ " + t); } };
const ruf = async (was, b) => { const r = await worker.fetch(new Request("https://x/api/" + was, { method: "POST", body: JSON.stringify(b) }), env); return { status: r.status, ...(await r.json()) }; };
function handy(app = "turnier", sp = new Map()) {
  const h = { sp, netz: true, S: { tid: "", players: [], gm: [] } };
  const c = vm.createContext({ console, setTimeout: () => 0, clearTimeout() {}, AbortController, Error, addEventListener() {}, localStorage: { getItem: k => sp.get(k) ?? null, setItem: (k, v) => sp.set(k, v) },
    fetch: async (u, o) => { if (!h.netz) throw new TypeError("offline"); if (h.vor) { const f = h.vor; h.vor = null; await f(u); } return worker.fetch(new Request(u, o), env); } });
  vm.runInContext(src + ";globalThis.Cloud=Cloud;globalThis.mischen=mischen;", c); h.c = c;
  h.neu = () => h.cloud = c.Cloud({ url: "https://x/", app, lesen: () => ({ aktuell: h.S }), leer: (i, d) => !d.tid && !d.players.length, schreiben: d => { h.S = d.aktuell; }, zeigen() {} });
  h.neu(); return h;
}
const J = JSON.stringify, A = handy(), B = handy();
await A.cloud.abgleich(); ok(!A.cloud.konto().token, "Leere App legt kein Konto an");
A.S = { tid: "1", players: ["Mia"], gm: [{ s: [] }, { s: [] }] };
await A.cloud.abgleich(); ok(A.cloud.zustand() === "gut" && A.cloud.konto().rettung.length === 20, "Erstes Speichern");
const code = await A.cloud.code(); ok(code.length === 8, "Code");
B.S = { tid: "9", players: ["Alt"], gm: [] };
await B.cloud.anmelden(code.toLowerCase()); ok(J(B.S) === J(A.S), "Verbinden übernimmt den Cloud-Stand");
ok((await ruf("anmelden", { code })).status === 400, "Code gilt nur einmal");
// beide tragen gleichzeitig ein
A.S.gm[0].s = [["21", "3"]]; B.S.gm[1].s = [["4", "21"]];
await A.cloud.abgleich(); await B.cloud.abgleich(); await A.cloud.abgleich();
ok(J(A.S.gm) === J([{ s: [["21", "3"]] }, { s: [["4", "21"]] }]) && J(A.S) === J(B.S), "Zwei Ergebnisse gleichzeitig: beide bleiben");
// Konflikt genau zwischen Holen und Setzen
A.S.gm[0].s = [["21", "5"]]; let einmal = false;
A.vor = async function f(u) { if (u.endsWith("holen")) { A.vor = f; return; } if (!einmal) { einmal = true; B.S.gm[1].s = [["9", "21"]]; await B.cloud.abgleich(); } };
await A.cloud.abgleich(); await B.cloud.abgleich();
ok(einmal && A.S.gm[1].s[0][0] === "9" && B.S.gm[0].s[0][1] === "5" && J(A.S) === J(B.S), "Konflikt beim Schreiben");
// ohne Netz weiter, App neu geöffnet, dann nachholen
A.netz = false; A.S.players.push("Tom"); await A.cloud.abgleich(); ok(A.cloud.zustand() === "fehler", "Ohne Netz: rot"); A.neu();
A.netz = true; await A.cloud.abgleich(); await B.cloud.abgleich(); ok(B.S.players.length === 2, "Offline-Änderung kommt nach");
// neue Auslosung gewinnt ganz, auch gegen spätes Ergebnis im alten Turnier
A.S = { tid: "2", players: ["Mia", "Tom"], gm: [{ s: [] }, { s: [] }] }; B.S.gm[0].s = [["21", "19"]];
await A.cloud.abgleich(); await B.cloud.abgleich(); await A.cloud.abgleich();
ok(B.S.tid === "2" && !B.S.gm[0].s.length && J(A.S) === J(B.S), "Neue Auslosung wird nicht mit der alten gemischt");
// Rettungscode auf neuem Handy; neuer Code macht den alten ungültig
const C = handy(), alt = A.cloud.konto().rettung; await C.cloud.anmelden(alt); ok(J(C.S) === J(A.S), "Rettungscode holt alles zurück");
await A.cloud.neueRettung(); ok((await ruf("anmelden", { code: alt })).status === 400, "Alter Rettungscode ungültig");
// Jede App hat ihren eigenen Code, auch auf demselben Gerät (gleicher Speicher)
const E = handy("backen", A.sp); E.S = { tid: "p", players: ["Pizza"], gm: [] }; await E.cloud.abgleich(); await A.cloud.abgleich();
ok(E.cloud.konto().rettung && E.cloud.konto().rettung !== A.cloud.konto().rettung && A.cloud.zustand() === "gut", "Zwei Apps, zwei Codes");
// alter gemeinsamer Schlüssel: die App, die ihn benutzt hat, behält ihn; eine andere fängt ihr eigenes Konto an
const token = A.cloud.konto().token, rettung = A.cloud.konto().rettung; A.sp.set("rizzi_cloud_v1", A.sp.get("turnier_konto_v1")); A.sp.delete("turnier_konto_v1"); A.sp.delete("backen_konto_v1"); A.sp.delete("backen_cloud_v1");
A.neu(); E.neu(); await A.cloud.abgleich(); await E.cloud.abgleich();
ok(A.cloud.konto().token === token && A.cloud.konto().rettung === rettung, "Umstellung: Code bleibt gleich"); ok(E.cloud.konto().token && E.cloud.konto().token !== token, "Umstellung: andere App eigenes Konto");
// fremde Schlüssel, Unfug, Trennung der Konten
ok((await ruf("holen", { token: "x".repeat(43), app: "turnier" })).status === 401, "Falscher Schlüssel");
const D = await ruf("neu", {}); ok((await ruf("holen", { token: D.token, app: "turnier" })).doks.length === 0, "Fremdes Konto sieht nichts");
ok((await ruf("toString", {})).status === 404 && (await ruf("setzen", { token: D.token, app: "a", id: "../x", daten: 1 })).status === 400, "Unfug abgelehnt");
ok((await ruf("setzen", { token: D.token, app: "a", id: "b", daten: "x".repeat(700000) })).status === 413, "Zu groß");
ok(!env.DB._db.prepare("SELECT hash FROM schluessel").all().some(z => z.hash === D.token || z.hash === D.rettung), "Schlüssel nur als Prüfsumme");
console.log(fehler ? fehler + " Fehler" : "Cloud in Ordnung"); process.exit(fehler ? 1 : 0);
