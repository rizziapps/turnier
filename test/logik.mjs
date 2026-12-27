// node test/logik.mjs — Spiellogik. Mit --gegenprobe muss er anschlagen.
import fs from "node:fs"; import vm from "node:vm";
let src = fs.readFileSync(new URL("../logik.js", import.meta.url), "utf8");
if (process.argv.includes("--gegenprobe")) src = src.replace("t.von < q && t.bis >= q", "false");
const L = vm.createContext({ console });
vm.runInContext(src + ";globalThis.X={get S(){return S},set S(v){S=v}};", L);
const r = c => vm.runInContext(c, L); let fehler = 0;
const ok = (b, t) => { if (!b) { fehler++; console.log("✗ " + t); } };
const neu = (n, o = {}) => { r("S = fresh()"); Object.assign(L.X.S, { teamSize: 1, players: [...Array(n)].map((_, i) => "T" + i) }, o); };
// Ablauf: eine Wahl statt zwei Schalter
neu(4); for (const a of ["g", "gk", "ko"]) { r(`setAblauf('${a}')`); ok(r("ablauf()") === a, "Ablauf " + a); }
r("setAblauf('g')"); r("auslosen()"); ok(!r("hatKO()") && r("S.ko===null"), "Nur Gruppen hat kein K.-o.");
// Sätze
ok(r("setResult('21','20',{target:21,two:true})") === null && r("setResult('22','20',{target:21,two:true})") === "a", "Zwei-Punkte-Regel");
ok(r("evalMatch([['21','1'],['1','21']],{sets:2,target:21,two:true},false).drawn"), "2 Sätze: unentschieden");
ok(r("evalMatch([['21','1'],['1','21']],{sets:2,target:21,two:true},true).maxRows") === 3, "K.-o.: Extrasatz");
// Dreierkreis: alle gleich → Entscheidungsspiel, blockiert nur beim Einzug
neu(3, { nGroups: 1, qual: 1 }); r("auslosen()");
r("S.gm.forEach(m=>{ const s=(m.b-m.a+3)%3===1; m.s=[s?['21','10']:['10','21']]; })");
ok(r("tiesIn(tableFor(0)).length") === 1 && !r("allGroupsDone()"), "Gleichstand blockiert den K.-o.-Start");
r("S.koAfterGroups=false"); ok(r("allGroupsDone()"), "Nur Gruppen: Gleichstand blockiert nichts"); r("S.koAfterGroups=true");
r("entscheidungAnsetzen(0,tableFor(0).map(x=>x.id))"); ok(r("S.gd.length") === 3, "Drei Entscheidungsspiele");
r("S.gd.forEach(m=>{ m.s=[m.a<m.b?['11','2']:['2','11']]; })");
ok(r("allGroupsDone()") && r("tableFor(0)[0].id") === 0 && r("tableFor(0)[0].p") === 2, "Entscheidung bestimmt nur die Reihenfolge");
// Nur anbieten, was mit den Namen geht (Einzel: Name = Team)
const wahl = n => { neu(n, { nGroups: 4, qual: 4 }); r("S.teamSize=1"); return r("[[1,2,3,4].filter(gruppenGeht).join(''), gruppenZahl()].join(' ')"); };
for (const [n, soll] of [[0, "1234 4"], [2, "1 1"], [3, "1 1"], [4, "12 2"], [6, "123 3"], [8, "1234 4"]]) ok(wahl(n) === soll, n + " Teams: Gruppen " + wahl(n));
const weiter = (n, g) => { neu(n, { nGroups: g, qual: 4 }); r("S.teamSize=1"); return r("[1,2,4].filter(weiterGeht).join('')"); };
for (const [n, g, soll] of [[2, 1, "2"], [4, 1, "24"], [4, 2, "12"], [8, 2, "124"], [7, 2, "12"], [8, 4, "12"]]) ok(weiter(n, g) === soll, `${n} Teams, ${g} Gruppen: weiter ${weiter(n, g)}`);
neu(2, {}); ok(r("[1,2,3].filter(teamGeht).join('')") === "1", "2 Namen: nur Einzel"); neu(6, {}); ok(r("[1,2,3].filter(teamGeht).join('')") === "123", "6 Namen: alle Teamgrößen");
// Zufällige Turniere bis zum Sieger
for (let n = 2; n <= 17; n++) for (const a of ["g", "gk", "ko"]) for (const g of [1, 3]) {
  neu(n, { nGroups: g, qual: n % 3 ? 2 : 4 }); r(`setAblauf('${a}')`); r("auslosen()");
  const spiele = (l, w) => r(`S.${l}.forEach(m=>{ const R=S.rules.${w}; m.s=[Math.random()<.5?[''+R.target,''+Math.floor(Math.random()*(R.target-2))]:[''+Math.floor(Math.random()*(R.target-2)),''+R.target]]; })`);
  if (a !== "ko") { spiele("gm", "g"); for (let i = 0; i < 40 && !r("allGroupsDone()"); i++) { r("S.groups.forEach((_,g)=>tiesIn(tableFor(g)).forEach(t=>entscheidungAnsetzen(g,t.ids)))"); spiele("gd", "d"); } ok(r("allGroupsDone()"), `${n}/${a}/${g}: Gruppen fertig`); }
  if (a === "g") { ok(r("S.ko===null"), "kein K.-o."); continue; }
  if (a === "gk") r("S.ko=buildKO(qualifiers())");
  r("S.ko.rounds.forEach((q,i)=>q.forEach((m,j)=>{ const s=spiel('k|'+i+'-'+j); if(s.a!=null&&s.b!=null) m.s=Math.random()<.5?[['21','3'],['21','5']]:[['3','21'],['5','21']]; }))");
  ok(r("resolveKO().champ") != null, `${n}/${a}/${g}: Sieger steht fest`);
}
console.log(fehler ? fehler + " Fehler" : "Logik in Ordnung"); process.exit(fehler ? 1 : 0);
