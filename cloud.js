/* Abgleich mit dem gemeinsamen Speicher (cloud/worker.js). Für alle Apps gleich, kein DOM.
   Das Handy hat immer seine eigene Kopie; `basis` = letzter gemeinsamer Stand, daraus wird bei
   Änderungen auf zwei Geräten Feld für Feld zusammengeführt (`mischen`). */
"use strict";
const kanon = x => JSON.stringify(x, (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v);
const gleich = (a, b) => kanon(a) === kanon(b);
/* basis, meins, ihres. Haben beide dasselbe Feld geändert, gilt meins. Unterschiedliche `tid`
   (neu ausgelost, neues Turnier) wird nie gemischt: die neue Auslosung gewinnt ganz. */
function mischen(b, m, t){
  if (gleich(m, t) || gleich(b, t)) return m;
  if (gleich(b, m)) return t;
  if (!m || !t || typeof m !== 'object' || typeof t !== 'object' || Array.isArray(m) !== Array.isArray(t)) return m;
  if (m.tid !== t.tid) return b && b.tid === m.tid ? t : m;
  if (Array.isArray(m)) return Array.isArray(b) && b.length === m.length && m.length === t.length ? m.map((x, i) => mischen(b[i], x, t[i])) : m;
  const o = {};
  for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) { const v = mischen(b ? b[k] : undefined, m[k], t[k]); if (v !== undefined) o[k] = v; }
  return o;
}
/* o = { url, app, lesen() → {id: dok}, schreiben({id: dok}), leer(id, dok), zeigen() } */
function Cloud(o){
  const KONTO = o.app + '_konto_v1', ALT = 'rizzi_cloud_v1', STAND = o.app + '_cloud_v1';
  const les = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } };
  const setz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  let konto = les(KONTO), st = les(STAND), laeuft = null, uhr = null, zustand = 'wartet';
  st.doks = st.doks || {};
  /* Bis 27.12.2026 lag der Schlüssel für alle Apps an einer Stelle. Nur übernehmen, wenn diese App ihn wirklich benutzt hat */
  if (!konto.token) { const a = les(ALT); if (a.token && st.konto === a.token.slice(0, 8)) { konto = a; setz(KONTO, a); } }
  const sagen = z => { if (z !== zustand) { zustand = z; o.zeigen(); } };
  async function ruf(was, k){
    const ab = new AbortController(), t = setTimeout(() => ab.abort(), 12000);
    try {
      const r = await fetch(o.url + 'api/' + was, { method: 'POST', body: JSON.stringify(k), signal: ab.signal });
      const j = await r.json();
      if (!r.ok) throw Object.assign(new Error(j.fehler || 'server'), { code: j.fehler });
      return j;
    } finally { clearTimeout(t); }
  }
  const klon = x => JSON.parse(JSON.stringify(x));
  const merkKonto = k => { konto = k; setz(KONTO, k); };
  const offen = () => { const l = o.lesen(); return Object.keys(l).filter(id => { const d = st.doks[id]; return d ? !gleich(l[id], d.basis) : !o.leer(id, l[id]); }); };
  function fremd(id, ver, daten){
    const l = o.lesen()[id], d = st.doks[id];
    const neu = st.ersetzen || l === undefined || (!d && o.leer(id, l)) ? daten : mischen(d ? d.basis : undefined, l, daten);
    st.doks[id] = { ver, basis: klon(daten) };
    if (!gleich(neu, l)) o.schreiben({ [id]: klon(neu) });
    setz(STAND, st);
  }
  async function einmal(){
    // Ein anderer Tab kann das Konto angelegt haben
    if (!konto.token) konto = les(KONTO);
    if (!konto.token) {
      if (!offen().length) { sagen('gut'); return; }
      const k = await ruf('neu', {}); merkKonto({ token: k.token, rettung: k.rettung, notiert: false });
    }
    if (st.konto !== undefined && st.konto !== konto.token.slice(0, 8)) st = { doks: {} };
    st.konto = konto.token.slice(0, 8);
    const h = await ruf('holen', { token: konto.token, app: o.app, stand: Object.fromEntries(Object.entries(st.doks).map(([i, d]) => [i, d.ver])) });
    for (const d of h.doks) fremd(d.id, d.ver, d.daten);
    delete st.ersetzen; setz(STAND, st);
    for (let n = 0; n < 6; n++) {
      const l = offen(); if (!l.length) break;
      for (const id of l) {
        const dok = klon(o.lesen()[id]);
        const r = await ruf('setzen', { token: konto.token, app: o.app, id, basis: st.doks[id] ? st.doks[id].ver : 0, daten: dok });
        if (r.konflikt) { if (r.daten === null) delete st.doks[id]; else fremd(id, r.ver, r.daten); }
        else st.doks[id] = { ver: r.ver, basis: dok };
        setz(STAND, st);
      }
    }
    sagen(offen().length ? 'wartet' : 'gut');
  }
  function abgleich(){
    clearTimeout(uhr);
    if (!o.url) return Promise.resolve();
    if (!laeuft) laeuft = einmal().catch(e => sagen(e.code === 'anmelden' ? 'abgemeldet' : 'fehler')).finally(() => { laeuft = null; });
    return laeuft;
  }
  const spaeter = ms => { clearTimeout(uhr); uhr = setTimeout(abgleich, ms); };
  return {
    abgleich, zustand: () => !o.url ? 'aus' : zustand === 'gut' && offen().length ? 'wartet' : zustand,
    konto: () => konto,
    geaendert(){ if (!o.url) return; if (zustand === 'gut') sagen('wartet'); spaeter(1200); },
    notiert(){ merkKonto({ ...konto, notiert: true }); },
    async code(){ await abgleich(); if (!konto.token) { const k = await ruf('neu', {}); merkKonto({ token: k.token, rettung: k.rettung, notiert: false }); } return (await ruf('code', { token: konto.token })).code; },
    async neueRettung(){ const r = await ruf('rettung', { token: konto.token }); merkKonto({ ...konto, rettung: r.rettung, notiert: false }); },
    /* Mit Code verbinden: was in der Cloud liegt, ersetzt den Stand auf diesem Gerät */
    async anmelden(code){
      const r = await ruf('anmelden', { code }), rein = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (laeuft) await laeuft;
      merkKonto({ token: r.token, rettung: rein.length === 20 ? rein : undefined, notiert: rein.length === 20 });
      st = { doks: {}, ersetzen: true, konto: r.token.slice(0, 8) }; setz(STAND, st);
      await abgleich();
      if (zustand === 'fehler' || zustand === 'abgemeldet') throw new Error(zustand);
    },
    start(){
      abgleich();
      setInterval(() => { if (!document.hidden) abgleich(); }, 20000);
      document.addEventListener('visibilitychange', () => abgleich());
      addEventListener('online', () => abgleich());
    }
  };
}
