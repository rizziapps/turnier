// speicher — ein gemeinsamer Cloud-Speicher für die Apps von rizziapps (Cloudflare Worker + D1, Binding `DB`).
// Einrichten: cloud/ANLEITUNG.md. Tabellen legt er selbst an. Alles über POST /api/<was>, Körper JSON als text/plain.
// Ein Konto hat keinen Namen und keine E-Mail, nur Schlüssel; in der Datenbank liegt davon nur die Prüfsumme.
export const FASSUNG = "2026-12-27 a";
const MAX_DOK = 600000, MAX_DOKS = 500, MAX_NEU_TAG = 500, CODE_MS = 10 * 60e3;
const ZEICHEN = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // ohne 0/O, 1/I/L
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS konten (id TEXT PRIMARY KEY, seit INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS konten_seit ON konten (seit)",
  "CREATE TABLE IF NOT EXISTS schluessel (hash TEXT PRIMARY KEY, konto TEXT NOT NULL, art TEXT NOT NULL, bis INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS schluessel_konto ON schluessel (konto)",
  "CREATE TABLE IF NOT EXISTS doks (konto TEXT NOT NULL, app TEXT NOT NULL, id TEXT NOT NULL, ver INTEGER NOT NULL, daten TEXT NOT NULL, am INTEGER NOT NULL, PRIMARY KEY (konto, app, id))",
];
class Fehler extends Error { constructor(code, status = 400) { super(code); this.status = status; } }
const b64u = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const zufall = n => b64u(crypto.getRandomValues(new Uint8Array(n)));
const sha = async t => b64u(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)));
function code(n) {
  let s = "";
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n))) if (b < 248 && s.length < n) s += ZEICHEN[b % 31];
  return s;
}
const norm = s => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const antwort = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "access-control-allow-headers": "content-type", "cache-control": "no-store" } });
const nameOk = s => typeof s === "string" && /^[a-z0-9_-]{1,64}$/i.test(s);

const bereit = new WeakMap();
function schema(db) {
  if (!bereit.has(db)) bereit.set(db, (async () => { for (const s of SCHEMA) await db.prepare(s).run(); })().catch(e => { bereit.delete(db); throw e; }));
  return bereit.get(db);
}
async function merken(db, klar, konto, art, bis = 0) {
  await db.prepare("INSERT INTO schluessel (hash, konto, art, bis) VALUES (?1, ?2, ?3, ?4)").bind(await sha(klar), konto, art, bis).run();
  return klar;
}
async function wer(db, token) {
  if (typeof token !== "string" || token.length < 20) throw new Fehler("anmelden", 401);
  const r = await db.prepare("SELECT konto FROM schluessel WHERE hash = ?1 AND art = 'geraet'").bind(await sha(token)).first();
  if (!r) throw new Fehler("anmelden", 401);
  return r.konto;
}

const WAS = {
  async neu(db, b, jetzt) {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM konten WHERE seit > ?1").bind(jetzt - 864e5).first();
    if (n.n >= MAX_NEU_TAG) throw new Fehler("zu_viele", 429);
    const konto = zufall(12);
    await db.prepare("INSERT INTO konten (id, seit) VALUES (?1, ?2)").bind(konto, jetzt).run();
    return { rettung: await merken(db, code(20), konto, "rettung"), token: await merken(db, zufall(32), konto, "geraet") };
  },
  // Rettungscode (20 Zeichen, bleibt gültig) oder Verbindungscode (8 Zeichen, 10 min, einmal)
  async anmelden(db, b, jetzt) {
    const c = norm(b.code), art = c.length === 20 ? "rettung" : c.length === 8 ? "code" : null;
    if (!art) throw new Fehler("code_unbekannt");
    const h = await sha(c);
    const r = await db.prepare("SELECT konto, bis FROM schluessel WHERE hash = ?1 AND art = ?2").bind(h, art).first();
    if (!r) throw new Fehler("code_unbekannt");
    if (art === "code") {
      const weg = await db.prepare("DELETE FROM schluessel WHERE hash = ?1").bind(h).run();
      if (!weg.meta.changes) throw new Fehler("code_unbekannt");
      if (r.bis < jetzt) throw new Fehler("code_abgelaufen");
    }
    return { token: await merken(db, zufall(32), r.konto, "geraet") };
  },
  async code(db, b, jetzt) {
    const konto = await wer(db, b.token);
    await db.prepare("DELETE FROM schluessel WHERE art = 'code' AND (konto = ?1 OR bis < ?2)").bind(konto, jetzt).run();
    return { code: await merken(db, code(8), konto, "code", jetzt + CODE_MS) };
  },
  // Neuer Rettungscode, der alte gilt dann nicht mehr
  async rettung(db, b) {
    const konto = await wer(db, b.token);
    await db.prepare("DELETE FROM schluessel WHERE konto = ?1 AND art = 'rettung'").bind(konto).run();
    return { rettung: await merken(db, code(20), konto, "rettung") };
  },
  // stand = { id: ver }, zurück kommt nur, was anders ist
  async holen(db, b) {
    const konto = await wer(db, b.token);
    if (!nameOk(b.app)) throw new Fehler("app");
    const st = b.stand && typeof b.stand === "object" ? b.stand : {};
    const l = await db.prepare("SELECT id, ver FROM doks WHERE konto = ?1 AND app = ?2").bind(konto, b.app).all();
    const doks = [];
    for (const d of l.results) if (st[d.id] !== d.ver) {
      const r = await db.prepare("SELECT ver, daten FROM doks WHERE konto = ?1 AND app = ?2 AND id = ?3").bind(konto, b.app, d.id).first();
      if (r) doks.push({ id: d.id, ver: r.ver, daten: JSON.parse(r.daten) });
    }
    return { doks };
  },
  // Schreibt nur, wenn seit `basis` niemand anders geschrieben hat; sonst kommt der fremde Stand zurück.
  async setzen(db, b, jetzt) {
    const konto = await wer(db, b.token);
    if (!nameOk(b.app) || !nameOk(b.id) || b.daten === undefined) throw new Fehler("daten");
    const t = JSON.stringify(b.daten), basis = Number(b.basis) || 0;
    if (t.length > MAX_DOK) throw new Fehler("zu_gross", 413);
    let r;
    if (basis) r = await db.prepare("UPDATE doks SET ver = ver + 1, daten = ?5, am = ?6 WHERE konto = ?1 AND app = ?2 AND id = ?3 AND ver = ?4").bind(konto, b.app, b.id, basis, t, jetzt).run();
    else {
      const n = await db.prepare("SELECT COUNT(*) AS n FROM doks WHERE konto = ?1").bind(konto).first();
      if (n.n >= MAX_DOKS) throw new Fehler("zu_viele", 429);
      r = await db.prepare("INSERT OR IGNORE INTO doks (konto, app, id, ver, daten, am) VALUES (?1, ?2, ?3, 1, ?4, ?5)").bind(konto, b.app, b.id, t, jetzt).run();
    }
    if (r.meta.changes) return { ver: basis + 1 };
    const d = await db.prepare("SELECT ver, daten FROM doks WHERE konto = ?1 AND app = ?2 AND id = ?3").bind(konto, b.app, b.id).first();
    return { konflikt: true, ver: d ? d.ver : 0, daten: d ? JSON.parse(d.daten) : null };
  },
};
export default {
  async fetch(req, env) {
    const pfad = new URL(req.url).pathname;
    if (req.method === "OPTIONS") return antwort({});
    if (req.method === "GET") return antwort({ app: "speicher", fassung: FASSUNG, db: !!env.DB });
    try {
      const m = pfad.match(/^\/api\/([a-z]+)$/);
      if (req.method !== "POST" || !m || !Object.hasOwn(WAS, m[1])) throw new Fehler("unbekannt", 404);
      if (!env.DB) throw new Fehler("db_fehlt", 500);
      const text = await req.text();
      if (text.length > MAX_DOK + 2000) throw new Fehler("zu_gross", 413);
      let b; try { b = JSON.parse(text); } catch { throw new Fehler("json"); }
      if (!b || typeof b !== "object") throw new Fehler("json");
      await schema(env.DB);
      return antwort(await WAS[m[1]](env.DB, b, Date.now()));
    } catch (e) {
      if (e instanceof Fehler) return antwort({ fehler: e.message }, e.status);
      console.error(e); return antwort({ fehler: "server" }, 500);
    }
  },
};
