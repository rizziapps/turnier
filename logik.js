/* Spiellogik des Turnierplaners — fasst kein DOM an (Test: test/logik.mjs).
   Zeile für Zeile aus spikeball.html (strakekine/panini-wm-2026) übernommen;
   neu sind nur `tid` und die Funktionen ganz unten. */
"use strict";
let S;
const num = v => v==='' || v===null || v===undefined || isNaN(+v) ? null : +v;
const defRules = () => ({
  g:{ sets:1, target:21, two:true, sort:'diff' },   /* Gruppenphase */
  k:{ sets:3, target:21, two:true },   /* K.-o.-Phase  */
  d:{ sets:1, target:11, two:true }    /* Entscheidungsspiel bei Gleichstand */
});
const fresh = () => ({
  tid:'',                /* Kennung der Auslosung: der Abgleich mischt nie zwei Auslosungen */
  phase:'setup',
  players:[],
  teamSize:2,
  mode:'gruppen',       /* 'ko' | 'gruppen' */
  nGroups:2,
  qual:2,
  koAfterGroups:true,
  rules: defRules(),
  teams:[], groups:[], gm:[], gd:[], ko:null
});
/* ---------- Satz- und Partielogik ---------- */
/* Ergebnis eines Satzes: 'a', 'b', 'd' (unentschieden) oder null (noch offen) */
function setResult(x, y, R){
  const A = num(x), B = num(y);
  if(A===null || B===null) return null;
  if(R.target && Math.max(A,B) < R.target) return null;
  const d = Math.abs(A-B);
  if(R.two && d < 2) return null;
  if(d === 0) return R.target ? null : 'd';
  return A > B ? 'a' : 'b';
}
/* Warum ist ein eingetragener Satz noch nicht gewertet? */
function setProblem(x, y, R){
  const A = num(x), B = num(y);
  if(A===null || B===null) return null;
  if(R.target && Math.max(A,B) < R.target) return 'noch nicht zu Ende (bis '+R.target+')';
  if(R.two && Math.abs(A-B) < 2) return 'zwei Punkte Vorsprung nötig';
  if(A===B && R.target) return 'kein Sieger';
  return null;
}
/* Wie viele Satzsiege die Partie entscheiden. Bei gerader Satzzahl kann es
   gleich ausgehen (Gruppe: unentschieden, K.o.: ein Extrasatz entscheidet). */
const setsNeeded = n => n%2===1 ? (n+1)/2 : n/2+1;
/* Partie auswerten. */
function evalMatch(sets, R, isKO){
  const need = setsNeeded(R.sets);
  const maxRows = (R.sets%2===0 && isKO) ? R.sets+1 : R.sets;
  let wa=0, wb=0, pa=0, pb=0, played=0;
  for(let i=0; i<sets.length && i<maxRows; i++){
    const r = setResult(sets[i][0], sets[i][1], R);
    if(!r) break;
    played++;
    pa += num(sets[i][0]); pb += num(sets[i][1]);
    if(r==='a') wa++; else if(r==='b') wb++;
    if(wa>=need || wb>=need) break;
  }
  const w = wa>=need ? 'a' : wb>=need ? 'b' : null;
  const drawn = !w && played>=maxRows && wa===wb;
  return { w, drawn, wa, wb, pa, pb, played, maxRows };
}
const matchDone = ev => !!ev.w || ev.drawn;
const rulesOf = isKO => isKO ? S.rules.k : S.rules.g;
function rulesText(R, isKO){
  const bo = R.sets===1 ? 'ein Satz'
    : R.sets%2===1 ? 'Best of '+R.sets
    : R.sets+' Sätze'+(isKO ? ' (+ Entscheidungssatz)' : '');
  return bo + (R.target ? ' bis '+R.target : ' (ohne Zielwert)') + (R.two ? ', 2 Punkte Vorsprung' : '');
}

/* ---------- Hilfen ---------- */
function shuffle(a){ a=a.slice(); for(let i=a.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } return a; }
const team = id => S.teams.find(t=>t.id===id);
const tname = id => id===null||id===undefined ? null : (team(id)||{name:'?'}).name;

function makeTeams(){
  const ps = shuffle(S.players), k = S.teamSize;
  if(k===1) return ps.map((p,i)=>({id:i,name:p}));
  const n = Math.max(1, Math.floor(ps.length/k));
  const buckets = Array.from({length:n},()=>[]);
  ps.forEach((p,i)=> buckets[i%n].push(p));
  return buckets.map((b,i)=>({id:i,name:b.join(' & ')}));
}
function roundRobin(ids){
  let a = ids.slice();
  if(a.length<2) return [];
  if(a.length%2) a.push(null);
  const n=a.length, rounds=[];
  for(let r=0;r<n-1;r++){
    const pairs=[];
    for(let i=0;i<n/2;i++){
      const x=a[i], y=a[n-1-i];
      if(x!==null && y!==null) pairs.push(r%2 ? [y,x] : [x,y]);
    }
    rounds.push(pairs);
    a = [a[0]].concat([a[n-1]], a.slice(1,n-1));
  }
  return rounds;
}
function buildGroupMatches(){
  S.gm = [];
  S.groups.forEach((ids,g)=>{
    roundRobin(ids).forEach((pairs,r)=>{
      pairs.forEach(p=> S.gm.push({g:g, r:r, a:p[0], b:p[1], s:[]}));
    });
  });
}

/* ---------- K.-o.-Baum ---------- */
function seedOrder(size){
  let o=[1];
  while(o.length<size){ const n=o.length*2, x=[]; o.forEach(s=>{ x.push(s, n+1-s); }); o=x; }
  return o;
}
function buildKO(seed){
  let size=1; while(size < seed.length) size*=2;
  if(size<2) size=2;
  let slots = seedOrder(size).map(pos => seed[pos-1]===undefined ? null : seed[pos-1]);
  slots = avoidSameGroup(slots);
  const rounds=[]; let cnt=size/2;
  while(cnt>=1){ rounds.push(Array.from({length:cnt},()=>({s:[]}))); cnt/=2; }
  return { seed: slots.map(x=> x ? x.id : null), rounds, third:{s:[]} };
}
/* Erste Runde: keine zwei Teams aus derselben Gruppe gegeneinander. */
function avoidSameGroup(slots){
  const clash = m => { const a=slots[2*m], b=slots[2*m+1]; return !!(a && b && a.g!=null && a.g===b.g); };
  const N = slots.length/2;
  [true,false].forEach(sameTierOnly=>{
    for(let pass=0; pass<3; pass++){
      for(let m=0;m<N;m++){
        if(!clash(m)) continue;
        let fixed=false;
        for(let n=0;n<N && !fixed;n++){
          if(n===m) continue;
          for(let i=0;i<2 && !fixed;i++) for(let j=0;j<2 && !fixed;j++){
            const A=slots[2*m+i], B=slots[2*n+j];
            if(!A || !B) continue;
            if(sameTierOnly && A.tier!==B.tier) continue;
            slots[2*m+i]=B; slots[2*n+j]=A;
            if(!clash(m) && !clash(n)) fixed=true; else { slots[2*m+i]=A; slots[2*n+j]=B; }
          }
        }
      }
    }
  });
  return slots;
}
function resolveKO(){
  const ko = S.ko; if(!ko) return null;
  const R = ko.rounds.map(r=> r.map(()=>({a:undefined,b:undefined,w:undefined,l:undefined})));
  for(let m=0;m<R[0].length;m++){ R[0][m].a = ko.seed[m*2]; R[0][m].b = ko.seed[m*2+1]; }
  for(let r=0;r<R.length;r++){
    for(let m=0;m<R[r].length;m++){
      const M=R[r][m];
      if(M.a===null && M.b===null){ M.w=null; }
      else if(M.a===null && M.b!=null){ M.w=M.b; }
      else if(M.b===null && M.a!=null){ M.w=M.a; }
      else if(M.a!=null && M.b!=null){
        const ev = evalMatch(ko.rounds[r][m].s||[], S.rules.k, true);
        if(ev.w){ M.w = ev.w==='a' ? M.a : M.b; M.l = ev.w==='a' ? M.b : M.a; }
      }
      if(M.w!==undefined && r+1<R.length){
        const nx = R[r+1][Math.floor(m/2)];
        if(m%2===0) nx.a=M.w; else nx.b=M.w;
      }
    }
  }
  const semis = R.length>=2 ? R[R.length-2] : null;
  const third = semis && semis.length===2 ? {a:semis[0].l, b:semis[1].l} : null;
  if(third && third.a!==undefined && third.b!==undefined){
    const ev = evalMatch(ko.third.s||[], S.rules.k, true);
    if(ev.w) third.w = ev.w==='a' ? third.a : third.b;
  }
  const fin = R[R.length-1][0];
  return { R, third, champ: fin.w, second: fin.w!==undefined ? (fin.a===fin.w ? fin.b : fin.a) : undefined };
}
function roundName(r,total){
  const left = total-r;
  return left===1?'Finale' : left===2?'Halbfinale' : left===3?'Viertelfinale' : left===4?'Achtelfinale' : 'Runde '+(r+1);
}

/* ---------- Tabelle ---------- */
function tableFor(g){
  const R = S.rules.g;
  const rows = S.groups[g].map(id=>({id, name:tname(id), sp:0,s:0,u:0,n:0, sw:0,sl:0, pf:0,pa:0, p:0}));
  const by={}; rows.forEach(r=> by[r.id]=r);
  S.gm.filter(m=>m.g===g).forEach(m=>{
    const ev = evalMatch(m.s||[], R, false);
    if(!matchDone(ev)) return;
    const A=by[m.a], B=by[m.b]; if(!A||!B) return;
    A.sp++; B.sp++;
    A.sw+=ev.wa; A.sl+=ev.wb; B.sw+=ev.wb; B.sl+=ev.wa;
    A.pf+=ev.pa; A.pa+=ev.pb; B.pf+=ev.pb; B.pa+=ev.pa;
    if(ev.w==='a'){ A.s++; B.n++; A.p+=2; }
    else if(ev.w==='b'){ B.s++; A.n++; B.p+=2; }
    else { A.u++; B.u++; A.p++; B.p++; }
  });
  return rankRows(rows, g);
}

/* Minitabelle nur aus den Spielen zwischen den genannten Teams.
   Dient dem direkten Vergleich und der Auswertung von Entscheidungsspielen. */
function miniTable(ids, g, list, R){
  const st = {}; ids.forEach(id=> st[id] = {p:0, sd:0, pd:0});
  list.filter(m=> m.g===g && ids.indexOf(m.a)>=0 && ids.indexOf(m.b)>=0).forEach(m=>{
    const ev = evalMatch(m.s||[], R, false);
    if(!matchDone(ev)) return;
    const A = st[m.a], B = st[m.b];
    A.sd += ev.wa-ev.wb; B.sd += ev.wb-ev.wa;
    A.pd += ev.pa-ev.pb; B.pd += ev.pb-ev.pa;
    if(ev.w==='a') A.p += 2; else if(ev.w==='b') B.p += 2; else { A.p++; B.p++; }
  });
  return st;
}
const cmpKey = (x,y) => { for(let i=0;i<x.length;i++){ if(x[i]!==y[i]) return y[i]-x[i]; } return 0; };

/* Reihenfolge in Stufen. Gleichstand nach allen Stufen bleibt Gleichstand
   (kein Alphabet): die Zeilen bekommen dieselbe Platznummer und werden als
   "Entscheidungsspiel nötig" markiert. */
function rankRows(rows, g){
  const order = S.rules.g.sort==='h2h'
    ? ['p','h2h','sd','pd','pf','dec']
    : ['p','sd','pd','pf','h2h','dec'];
  const out = []; let tie = 0;
  (function part(block, i){
    if(block.length===1){ out.push(block[0]); return; }
    if(i>=order.length){ const t = ++tie; block.forEach(r=> r.tie = t); out.push.apply(out, block); return; }
    const c = order[i];
    let keyf;
    if(c==='p')       keyf = r=>[r.p];
    else if(c==='sd') keyf = r=>[r.sw-r.sl];
    else if(c==='pd') keyf = r=>[r.pf-r.pa];
    else if(c==='pf') keyf = r=>[r.pf];
    else {
      const st = c==='h2h' ? miniTable(block.map(r=>r.id), g, S.gm, S.rules.g)
                           : miniTable(block.map(r=>r.id), g, S.gd, S.rules.d);
      keyf = r=> [st[r.id].p, st[r.id].sd, st[r.id].pd];
    }
    const sorted = block.slice().sort((a,b)=> cmpKey(keyf(a), keyf(b)));
    let cur = [sorted[0]];
    for(let j=1;j<sorted.length;j++){
      if(cmpKey(keyf(sorted[j]), keyf(cur[0]))===0) cur.push(sorted[j]);
      else { part(cur, i+1); cur = [sorted[j]]; }
    }
    part(cur, i+1);
  })(rows.slice(), 0);
  return out;
}
/* Gleichstandsgruppen einer Tabelle: [{tie, von, bis, ids, namen}] */
function tiesIn(rows){
  const out = [];
  rows.forEach((r,i)=>{
    if(!r.tie) return;
    let t = out.find(x=>x.tie===r.tie);
    if(!t){ t = {tie:r.tie, von:i, bis:i, ids:[], namen:[]}; out.push(t); }
    t.bis = i; t.ids.push(r.id); t.namen.push(r.name);
  });
  return out;
}
/* Ein Gleichstand blockiert nur, wenn er über den Einzug entscheidet. */
function tieBlocks(g){
  if(!S.koAfterGroups) return false;
  const rows = tableFor(g), q = S.qual;
  if(q >= rows.length) return false;
  return tiesIn(rows).some(t=> t.von < q && t.bis >= q);
}
const groupDone = g => S.gm.filter(m=>m.g===g).every(m=> matchDone(evalMatch(m.s||[], S.rules.g, false)))
                    && S.gd.filter(m=>m.g===g).every(m=> matchDone(evalMatch(m.s||[], S.rules.d, false)));
const allGroupsDone = () => S.groups.every((_,g)=> groupDone(g) && !tieBlocks(g));

/* Setzliste: erst alle Gruppensieger, dann alle Zweiten, je nach Stärke. */
function qualifiers(){
  const tabs = S.groups.map((_,g)=> tableFor(g));
  const maxQ = Math.min.apply(null, tabs.map(t=>t.length));
  const q = Math.max(1, Math.min(S.qual, maxQ));
  const seed=[];
  for(let pos=0; pos<q; pos++){
    const tier = tabs.map((t,g)=>({ id:t[pos].id, g:g, tier:pos, p:t[pos].p, sd:t[pos].sw-t[pos].sl, d:t[pos].pf-t[pos].pa }));
    tier.sort((a,b)=> b.p-a.p || b.sd-a.sd || b.d-a.d);
    tier.forEach(x=> seed.push(x));
  }
  return seed;
}

function holder(type, idx){
  if(type==='g') return S.gm[+idx];
  if(type==='d') return S.gd[+idx];
  if(type==='k'){ const p = idx.split('-'); return S.ko.rounds[+p[0]][+p[1]]; }
  return S.ko.third;
}
function setScore(k, val){
  const p = k.split('|');            /* typ | index | satz | seite */
  const o = holder(p[0], p[1]); if(!o) return;
  const i = +p[2];
  o.s = o.s || [];
  while(o.s.length <= i) o.s.push(['','']);
  o.s[i][p[3]==='a' ? 0 : 1] = val;
}


/* ---------- neu ---------- */
/* Fehlende Felder eines älteren Stands ergänzen */
function migrate(st){
  const d = defRules();
  if(!st.rules) st.rules = d;
  for(const k of ['g','k','d']) if(!st.rules[k]) st.rules[k] = d[k];
  if(!st.rules.g.sort) st.rules.g.sort = 'diff';
  if(!Array.isArray(st.gd)) st.gd = [];
  return st;
}
const neueTid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,8);
/* Ein Turnier-Ablauf in einer Wahl statt zweier Schalter (Nutzer: verwirrend) */
const ABLAUF = { g:'Nur Gruppen', gk:'Gruppen, dann K.-o.', ko:'Nur K.-o.' };
const ablauf = () => S.mode==='ko' ? 'ko' : S.koAfterGroups ? 'gk' : 'g';
function setAblauf(v){ S.mode = v==='ko' ? 'ko' : 'gruppen'; if(v!=='ko') S.koAfterGroups = v==='gk'; }
const hatKO = () => ablauf()!=='g';
const anzTeams = () => S.teamSize===1 ? S.players.length : S.players.length ? Math.max(1, Math.floor(S.players.length/S.teamSize)) : 0;

/* Nur anbieten, was mit den eingetragenen Namen geht (Nutzer, 27.12.2026: 4 Gruppen bei 2 Spielern). Ohne Namen ist alles
   offen. S.nGroups und S.qual sind der Wunsch, gruppenZahl() und weiterZahl() das, was damit wirklich gespielt wird. */
const teamGeht = k => !S.players.length || S.players.length >= 2*k;
const gruppenGeht = g => { const t = anzTeams(); return g===1 || !t || t >= 2*g; };
const gruppenZahl = () => { let g = S.nGroups; while(!gruppenGeht(g)) g--; return g; };
/* höchstens so viele, wie in der kleinsten Gruppe sind; und zusammen mindestens zwei, sonst gibt es kein Spiel */
const weiterGeht = q => { const t = anzTeams(), g = gruppenZahl(); return g*q >= 2 && (!t || q <= Math.max(2, Math.floor(t/g))); };
const weiterZahl = () => [4,2,1].find(q=> q<=S.qual && weiterGeht(q)) || 2;
function auslosen(){
  S.nGroups = gruppenZahl(); S.qual = weiterZahl();
  S.tid = neueTid();
  S.teams = makeTeams();
  S.ko = null; S.gm = []; S.gd = []; S.groups = [];
  if(S.mode==='ko'){
    S.ko = buildKO(shuffle(S.teams.map(t=>t.id)).map(id=>({id:id, g:null, tier:0})));
  } else {
    const ids = shuffle(S.teams.map(t=>t.id));
    const n = Math.min(S.nGroups, Math.max(1, Math.floor(ids.length/2)));
    S.groups = Array.from({length:n},()=>[]);
    ids.forEach((id,i)=> S.groups[i%n].push(id));
    buildGroupMatches();
  }
  S.phase='turnier';
}
function neuesTurnier(){
  const k = S;
  S = Object.assign(fresh(), {tid:neueTid(), players:k.players, teamSize:k.teamSize, mode:k.mode, nGroups:k.nGroups, qual:k.qual, koAfterGroups:k.koAfterGroups, rules:k.rules});
}
function entscheidungAnsetzen(g, ids){
  for(let i=0;i<ids.length;i++) for(let j=i+1;j<ids.length;j++){
    if(!S.gd.some(d=> d.g===g && ((d.a===ids[i]&&d.b===ids[j])||(d.a===ids[j]&&d.b===ids[i]))))
      S.gd.push({g:g, a:ids[i], b:ids[j], s:[]});
  }
}
/* Regeln und Teams eines Spiels; key wie in setScore: typ|index */
function spiel(key){
  const p = key.split('|'), o = holder(p[0], p[1]), ko = p[0]==='k' || p[0]==='t';
  if(!o) return null;
  let a=o.a, b=o.b;
  if(ko){ const r = resolveKO(), M = p[0]==='t' ? r.third : r.R[+p[1].split('-')[0]][+p[1].split('-')[1]]; a = M && M.a; b = M && M.b; }
  const R = p[0]==='d' ? S.rules.d : ko ? S.rules.k : S.rules.g;
  const ev = evalMatch(o.s||[], R, ko);
  return { key, o, a, b, R, ko, ev, fertig:matchDone(ev), offen:a==null||b==null,
    zeilen: Math.max(1, Math.min(ev.maxRows, ev.played + (matchDone(ev) ? 0 : 1))) };
}
const stand = sp => sp.R.sets===1 ? (sp.o.s[0]||['','']).map(x=> x===''?'0':x).join(' : ') : sp.ev.wa+' : '+sp.ev.wb;
