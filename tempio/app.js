'use strict';
/* Il Tempio — routine di mattina, pomeriggio, sera e notte, un'attività alla volta.
   Tutto resta sul telefono: routine e giorni fatti in localStorage, audio in IndexedDB. */

const KEY = 'tempio.v1';
const uid = () => Math.random().toString(36).slice(2, 9);

/* ---------------- Routine di partenza ---------------- */
const SPIRITO = 'Io sono TUTTO, il divino e l\'universo sono nel mio corpo e nel mio SPIRITO.';
const ANIMA = 'Il Fuoco della mia ANIMA.';
const cap = (symbol, label, text) => ({ id: uid(), type: 'capitolo', symbol, label, text });
const att = (title, o = {}) => ({
  id: o.id || uid(), type: 'attivita', title, note: o.note || '',
  minutes: o.minutes || 0, gongs: o.gongs || (o.minutes ? [0, o.minutes] : []),
  audio: o.audio || '', link: o.link || ''
});
const pranayama = () => att('Pranayama a narici alternate', { minutes: 5 });
const acquaLuce = () => att('Idratati ed esci al sole', { id: 'acqua', note: 'Siamo fatti di acqua e luce.' });

/* Novità aggiunte dopo la prima versione: entrano anche nelle routine già salvate sul telefono, una volta sola. */
const MIGRATIONS = [
  { id: 'acqua', run: s => { const m = s.routines.find(r => r.id === 'mattina'); if (m && !m.items.some(x => x.id === 'acqua')) m.items.unshift(acquaLuce()); } },
  { id: 'audio-meditazioni', run: s => {
    for (const [rid, title] of [['mattina', 'Meditazione Hong So'], ['sera', 'Meditazione']]) {
      const r = s.routines.find(x => x.id === rid);
      const it = r && r.items.find(x => x.type === 'attivita' && x.title === title);
      if (it && !it.audio) it.audio = 'file';
    }
  } },
  // Il pomeriggio del 4 dicembre 2026 era stato segnato per sbaglio.
  { id: 'annulla-pomeriggio-2026-12-04', run: s => {
    if (s.hist.pomeriggio) s.hist.pomeriggio = s.hist.pomeriggio.filter(d => d !== '2026-12-04');
  } }
];

function defaultRoutines() {
  return [
    { id: 'mattina', name: 'Mattina', items: [
      acquaLuce(),
      cap('tempio', 'Il risveglio', 'Caro guerriero in me, andiamo nel tempio per il risveglio del guerriero.'),
      cap('mente', 'Mente', 'Centratura della Mente.'),
      att('Yogananda', { note: 'Esercizio delle 20 parti del corpo' }),
      att('Asana yoga'),
      att('EFT'),
      pranayama(),
      cap('spirito', 'Spirito', SPIRITO),
      att('Meditazione Hong So', { id: 'hongso', minutes: 25, gongs: [0, 5, 20, 25], audio: 'file' }),
      cap('anima', 'Anima', ANIMA),
      att('Nutrire i tuoi demoni'),
      att('Write to Think'),
      att('Proteggi la tua attenzione', { note: 'Qual è la tua COSA SOLA oggi?' })
    ] },
    { id: 'pomeriggio', name: 'Pomeriggio', items: [
      att('NSDR', { id: 'nsdr', note: '10 minuti', audio: 'file' })
    ] },
    { id: 'sera', name: 'Sera', items: [
      cap('tempio', 'Gratitudine', 'Caro guerriero, sii grato per questa giornata e vai al tempio per pregare e rilassarti.'),
      cap('mente', 'Mente', 'Rilascio della Mente.'),
      att('Asana e shaking'),
      pranayama(),
      cap('spirito', 'Spirito', SPIRITO),
      att('Meditazione', { id: 'medsera', minutes: 20, audio: 'file' }),
      att('Mantra tibetano', { id: 'mantra', note: 'Pulitura', audio: 'file' }),
      cap('anima', 'Anima', ANIMA),
      att('Pianifica il domani')
    ] },
    { id: 'notte', name: 'Notte', items: [
      cap('mente', 'Mente', 'Mente.'),
      att('Yoga nidra', { id: 'nidra', note: '10 minuti', audio: 'file' }),
      cap('spirito', 'Spirito', 'Spirito.'),
      pranayama(),
      cap('anima', 'Anima', 'Buonanotte guerriero. Non dimenticarti di fare una richiesta all\'universo, e di dormire col sorriso e la gratitudine per chi sei e sarai.')
    ] }
  ];
}

/* ---------------- Salvataggio ---------------- */
let S = load();
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.routines) {
      const st = Object.assign({ hist: {}, prog: {}, mig: [] }, s);
      let changed = false;
      for (const m of MIGRATIONS) if (!st.mig.includes(m.id)) { m.run(st); st.mig.push(m.id); changed = true; }
      if (changed) { st.prog = {}; localStorage.setItem(KEY, JSON.stringify(st)); }
      return st;
    }
  } catch (e) { /* dati rovinati: si riparte */ }
  return { routines: defaultRoutines(), hist: {}, prog: {}, mig: MIGRATIONS.map(m => m.id) };
}
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }
const routine = id => S.routines.find(r => r.id === id);

/* La giornata cambia alle 4 di notte, così la routine della notte fatta dopo mezzanotte conta per il giorno giusto. */
function dayKey(d = new Date()) {
  const x = new Date(d.getTime() - 4 * 3600e3);
  return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0');
}
function doneToday(rid) { return (S.hist[rid] || []).includes(dayKey()); }
function streak(rid) {
  const set = new Set(S.hist[rid] || []);
  let d = new Date(), n = 0;
  if (!set.has(dayKey(d))) d = new Date(d.getTime() - 864e5);
  while (set.has(dayKey(d))) { n++; d = new Date(d.getTime() - 864e5); }
  return n;
}

/* ---------------- Audio salvati sul telefono (IndexedDB) ---------------- */
const idb = (() => {
  let p;
  const db = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('tempio', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('audio');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction('audio', mode);
      const req = fn(t.objectStore('audio'));
      t.oncomplete = () => res(req && req.result);
      t.onerror = () => rej(t.error);
    });
  };
  return { get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)) };
})();

/* ---------------- Gong (creato dall'app, funziona offline) ---------------- */
let AC = null;
function audioCtx() {
  if (!AC) {
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* non supportato */ }
    AC = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (AC.state !== 'running') AC.resume();
  return AC;
}
function gong(at) {
  const c = audioCtx();
  at = Math.max(at, c.currentTime + 0.05);
  const out = c.createGain();
  out.gain.value = 0.55;
  out.connect(c.destination);
  const f = 174;
  // [rapporto di frequenza, volume, durata in secondi]: suono di campana tibetana
  const parts = [[1, 1, 9], [1.006, .7, 9], [2.02, .45, 6], [2.76, .5, 5.5], [4.07, .28, 3.5], [5.43, .18, 2.5], [6.79, .1, 1.8]];
  const nodes = [];
  for (const [m, a, d] of parts) {
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'sine';
    o.frequency.value = f * m;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(a * .32, at + .012);
    g.gain.exponentialRampToValueAtTime(.0001, at + d);
    o.connect(g); g.connect(out);
    o.start(at); o.stop(at + d + .1);
    nodes.push(o);
  }
  return nodes;
}

/* ---------------- Schermo sempre acceso durante i timer ---------------- */
let WL = null;
async function keepAwake(on) {
  try {
    if (on && !WL && 'wakeLock' in navigator) {
      WL = await navigator.wakeLock.request('screen');
      WL.addEventListener('release', () => { WL = null; });
    } else if (!on && WL) { await WL.release(); WL = null; }
  } catch (e) { /* non disponibile */ }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && TM && TM.running) keepAwake(true);
});

/* ---------------- Disegni ---------------- */
function ensoD() {
  const r = 70, N = 150, a0 = -1.3, span = Math.PI * 2 * 0.9, o = [], i = [];
  for (let k = 0; k <= N; k++) {
    const t = k / N, a = a0 + span * t;
    const w = 15 * Math.min(1, t / 0.05 + 0.4) * (1 - 0.85 * Math.pow(t, 2.3)) * (1 + 0.07 * Math.sin(t * 41) + 0.05 * Math.sin(t * 97));
    const rr = r * (1 + 0.02 * Math.sin(t * 6.3 + 1));
    const c = Math.cos(a), s = Math.sin(a);
    o.push([(rr + w / 2) * c, (rr + w / 2) * s]);
    i.push([(rr - w / 2) * c, (rr - w / 2) * s]);
  }
  return 'M' + o.concat(i.reverse()).map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L') + 'Z';
}
const ENSO = ensoD();
const FLAME = 'M0,-1C.18,-.62 .62,-.38 .62,.22C.62,.66 .34,.95 0,.95C-.34,.95 -.62,.66 -.62,.22C-.62,-.12 -.42,-.3 -.3,-.52C-.22,-.28 -.12,-.18 .02,-.2C.06,-.5 -.02,-.76 0,-1Z';
const SYMBOLS = { tempio: 'Tempio', mente: 'Cerchio zen', spirito: 'Tao', anima: 'Tao con fiamma', '': 'Nessuno' };

function sym(kind) {
  if (!kind) return '';
  const defs = '<defs><filter id="brush" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="2.6"/></filter>' +
    '<filter id="brushsoft" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency=".35" numOctaves="1" seed="2"/><feDisplacementMap in="SourceGraphic" scale="1.6"/></filter></defs>';
  let g = '';
  if (kind === 'tempio') {
    g = '<g fill="none" stroke="var(--ink)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" filter="url(#brushsoft)">' +
      '<path d="M-84,-24Q-62,-26 -52,-40L0,-68L52,-40Q62,-26 84,-24"/><path d="M-60,-18H60"/>' +
      '<path d="M-44,-18V40M-15,-18V40M15,-18V40M44,-18V40"/><path d="M-60,40H60M-70,50H70M-80,60H80"/>' +
      '<path d="M0,-68V-80"/><circle cy="-85" r="4"/></g>';
  } else {
    const R = 46;
    g = '<path d="' + ENSO + '" fill="var(--ink)" filter="url(#brush)"/>';
    if (kind === 'spirito' || kind === 'anima') {
      g += '<circle r="' + R + '" fill="none" stroke="var(--ink)" stroke-width="1.6"/>' +
        '<path d="M0,' + -R + 'A' + R + ',' + R + ' 0 0,1 0,' + R + 'A' + R / 2 + ',' + R / 2 + ' 0 0,1 0,0A' + R / 2 + ',' + R / 2 + ' 0 0,0 0,' + -R + 'Z" fill="var(--ink)"/>';
      if (kind === 'spirito') g += '<circle cy="' + -R / 2 + '" r="' + R / 7 + '" fill="var(--ink)"/><circle cy="' + R / 2 + '" r="' + R / 7 + '" fill="var(--bg)"/>';
      else g += '<g class="fire"><path d="' + FLAME + '" transform="scale(30)" fill="var(--ember)" stroke="var(--bg)" stroke-width=".1"/>' +
        '<path d="' + FLAME + '" transform="translate(0 10) scale(15)" fill="var(--ember2)"/></g>';
    }
  }
  return '<svg class="sym" viewBox="-100 -100 200 200" aria-hidden="true">' + defs + g + '</svg>';
}

/* ---------------- Utilità ---------------- */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mmss = sec => { sec = Math.max(0, Math.ceil(sec)); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
function suggested() {
  const h = new Date().getHours();
  return h >= 4 && h < 12 ? 'mattina' : h >= 12 && h < 18 ? 'pomeriggio' : h >= 18 && h < 22 ? 'sera' : 'notte';
}
function spotifyUri(url) {
  const m = /open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|episode|playlist|album|show)\/([A-Za-z0-9]+)/.exec(url || '');
  return m ? 'spotify:' + m[1] + ':' + m[2] : (url || 'spotify:');
}

/* ---------------- Navigazione ---------------- */
let VIEW = { name: 'home' };
function go(v) { stopTimer(); VIEW = v; render(); window.scrollTo(0, 0); }
function render() {
  const app = $('#app');
  if (VIEW.name === 'home') app.innerHTML = homeHTML();
  else if (VIEW.name === 'run') app.innerHTML = runHTML();
  else if (VIEW.name === 'finish') app.innerHTML = finishHTML();
  else if (VIEW.name === 'edit') app.innerHTML = editHTML();
  if (VIEW.name === 'run') afterRun();
}

/* ---------------- Home ---------------- */
function homeHTML() {
  const now = suggested();
  const h = new Date().getHours();
  const saluto = h >= 4 && h < 12 ? 'Buongiorno, guerriero' : h >= 12 && h < 18 ? 'Buon pomeriggio, guerriero' : h >= 18 && h < 22 ? 'Buonasera, guerriero' : 'Buonanotte, guerriero';
  const cards = S.routines.map(r => {
    const st = streak(r.id), p = S.prog[r.id];
    const n = r.items.filter(x => x.type === 'attivita').length;
    let meta = n + (n === 1 ? ' attività' : ' attività'), cls = '';
    if (doneToday(r.id)) { meta = '✓ Fatta oggi'; cls = ' ok'; }
    else if (p && p.day === dayKey() && p.i > 0) meta = 'Riprendi da dove eri';
    return '<button class="rcard' + (r.id === now ? ' now' : '') + '" data-go="' + r.id + '">' +
      '<span class="rtxt"><span class="rname">' + esc(r.name) + '</span><span class="rmeta' + cls + '">' + meta + '</span></span>' +
      '<span class="streak' + (st ? '' : ' zero') + '" title="giorni di fila">🔥 ' + st + '</span></button>';
  }).join('');
  return '<div class="fade"><header class="home-head">' + sym('anima') + '<h1>Il Tempio</h1><p>' + saluto + '</p></header>' +
    '<div class="rlist">' + cards + '</div></div>' +
    '<footer class="home-foot"><button class="link" data-act="edit">Modifica routine</button></footer>';
}

/* ---------------- Esecuzione ---------------- */
function startRoutine(rid) {
  const p = S.prog[rid];
  const i = p && p.day === dayKey() && !doneToday(rid) ? Math.min(p.i, routine(rid).items.length - 1) : 0;
  go({ name: 'run', rid, i });
}
function setStep(i) {
  const r = routine(VIEW.rid);
  if (i >= r.items.length) return completeRoutine();
  VIEW.i = Math.max(0, i);
  S.prog[r.id] = { day: dayKey(), i: VIEW.i };
  save();
  stopTimer();
  render();
  window.scrollTo(0, 0);
}
function completeRoutine() {
  const rid = VIEW.rid, k = dayKey();
  S.hist[rid] = S.hist[rid] || [];
  if (!S.hist[rid].includes(k)) S.hist[rid].push(k);
  delete S.prog[rid];
  save();
  go({ name: 'finish', rid });
}

function runHTML() {
  const r = routine(VIEW.rid), it = r.items[VIEW.i], last = VIEW.i === r.items.length - 1;
  const tasks = r.items.filter(x => x.type === 'attivita');
  const doneTasks = r.items.slice(0, VIEW.i).filter(x => x.type === 'attivita').length;
  const pct = Math.round(VIEW.i / r.items.length * 100);
  const top = '<div class="topbar"><button class="iconbtn" data-act="home" aria-label="Chiudi">✕</button>' +
    '<div class="bar"><i style="width:' + pct + '%"></i></div><span class="count">' + Math.min(doneTasks + (it.type === 'attivita' ? 1 : 0), tasks.length) + '/' + tasks.length + '</span></div>';
  const back = VIEW.i > 0 ? '<button class="back" data-act="prev">← Indietro</button>' : '';
  let body, btn;
  if (it.type === 'capitolo') {
    body = '<div class="chapter fade">' + sym(it.symbol) + '<div class="kicker">' + esc(it.label) + '</div><p class="phrase">' + esc(it.text) + '</p></div>';
    btn = last ? '<button class="done ember" data-act="next">Fatto ✓</button>' : '<button class="done" data-act="next">Entra</button>';
  } else {
    let ch = null;
    for (let k = VIEW.i; k >= 0; k--) if (r.items[k].type === 'capitolo') { ch = r.items[k]; break; }
    const chip = ch ? '<div class="chip">' + (ch.symbol ? sym(ch.symbol) : '') + esc(ch.label) + '</div>' : '';
    let extra = '';
    if (it.minutes > 0) extra += timerHTML(it);
    if (it.audio === 'file') extra += '<div class="audio" id="audiobox"><div class="aname">Carico l\'audio…</div></div>';
    if (it.audio === 'spotify') extra += '<a class="spotify" href="' + esc(spotifyUri(it.link)) + '">▶ Apri su Spotify</a>';
    body = '<div class="task fade">' + chip + '<h2>' + esc(it.title) + '</h2>' + (it.note ? '<p class="note">' + esc(it.note) + '</p>' : '') + extra + '</div>';
    btn = '<button class="done' + (last ? ' ember' : '') + '" data-act="next">Fatto ✓</button>';
  }
  return top + '<section class="stage">' + body + '</section><div class="actions">' + back + btn + '</div>';
}

function afterRun() {
  const it = routine(VIEW.rid).items[VIEW.i];
  if (it.type === 'attivita' && it.audio === 'file') fillAudio(it);
}
async function fillAudio(it) {
  const box = $('#audiobox');
  if (!box) return;
  let rec = null;
  try { rec = await idb.get(it.id); } catch (e) { /* nessun audio */ }
  const pick = label => '<label class="pill filebtn">' + label + '<input type="file" accept="audio/*,.mp3,.m4a,.wav,.aac" data-audio="' + it.id + '"></label>';
  if (rec && rec.data) {
    const url = URL.createObjectURL(new Blob([rec.data], { type: rec.type || 'audio/mpeg' }));
    box.innerHTML = '<div class="aname">♪ ' + esc(rec.name) + '</div><audio controls preload="metadata" src="' + url + '"></audio><div class="row">' + pick('Cambia audio') + '</div>';
  } else {
    box.innerHTML = '<div class="aname">Nessun audio. Se vuoi, sceglilo una volta dall\'app File: poi resta salvato qui, anche offline.</div><div class="row">' + pick('Scegli audio') + '</div>';
  }
}
async function saveAudio(id, file) {
  const box = $('#audiobox');
  if (box) box.querySelector('.aname').textContent = 'Salvo l\'audio…';
  try {
    const data = await file.arrayBuffer();
    await idb.set(id, { name: file.name, type: file.type, data });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  } catch (e) { alert('Non sono riuscito a salvare l\'audio. Riprova con un file più piccolo.'); }
  const it = routine(VIEW.rid).items[VIEW.i];
  fillAudio(it);
}

/* ---------------- Timer con gong ---------------- */
let TM = null, TICK = null, IDLE = null;
function timerHTML(it) {
  const gl = it.gongs.slice().sort((a, b) => a - b).map(g => g === 0 ? 'inizio' : g >= it.minutes ? 'fine' : g + '\'').join(' · ');
  const C = 2 * Math.PI * 94;
  return '<div class="timer"><div class="ring"><svg viewBox="0 0 210 210"><circle cx="105" cy="105" r="94" fill="none" stroke="var(--line)" stroke-width="5"/>' +
    '<circle id="ringp" cx="105" cy="105" r="94" fill="none" stroke="var(--ember)" stroke-width="5" stroke-linecap="round" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + C.toFixed(1) + '"/></svg>' +
    '<div class="t"><div><span id="tleft">' + mmss(it.minutes * 60) + '</span></div></div></div>' +
    '<div class="tctl"><button class="pill main" data-act="tstart" id="tbtn">Avvia</button><button class="pill" data-act="treset">↺</button></div>' +
    '<div class="tinfo">' + (gl ? 'Gong: ' + gl : 'Senza gong') + '</div>' +
    ('wakeLock' in navigator ? '' : '<div class="tinfo">Se lo schermo si spegne il gong non suona: tieni il telefono sbloccato.</div>') + '</div>';
}
function timerItem() { return VIEW.name === 'run' ? routine(VIEW.rid).items[VIEW.i] : null; }
function timerToggle() {
  const it = timerItem();
  if (!it) return;
  if (!TM || TM.id !== it.id) TM = { id: it.id, total: it.minutes * 60, gongs: it.gongs, elapsed: 0, running: false, nodes: [] };
  if (TM.elapsed >= TM.total) TM.elapsed = 0;
  if (TM.running) { pauseTimer(); return; }
  const c = audioCtx();
  TM.running = true;
  TM.startMs = Date.now();
  const base = c.currentTime;
  for (const g of TM.gongs) {
    const at = g * 60 - TM.elapsed;
    if (at < -0.5 || (g === 0 && TM.elapsed > 1)) continue;
    TM.nodes.push(...gong(base + Math.max(at, 0) + 0.05));
  }
  keepAwake(true);
  TICK = setInterval(tick, 250);
  tick();
  armIdle();
}
function elapsedNow() { return TM.elapsed + (TM.running ? (Date.now() - TM.startMs) / 1000 : 0); }
function tick() {
  if (!TM) return;
  const e = Math.min(elapsedNow(), TM.total), left = TM.total - e;
  const C = 2 * Math.PI * 94;
  const tl = $('#tleft'), rp = $('#ringp'), b = $('#tbtn');
  if (tl) tl.textContent = mmss(left);
  if (rp) rp.setAttribute('stroke-dashoffset', (C * (1 - e / TM.total)).toFixed(1));
  if (b) b.textContent = TM.running ? 'Pausa' : (e >= TM.total ? 'Ricomincia' : (e > 0 ? 'Riprendi' : 'Avvia'));
  $('#dimtime').textContent = mmss(left);
  if (TM.running && e >= TM.total) {
    TM.elapsed = TM.total; TM.running = false; TM.nodes = [];
    clearInterval(TICK); keepAwake(false); undim();
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
    tick();
  }
}
function pauseTimer() {
  if (!TM || !TM.running) return;
  TM.elapsed = elapsedNow();
  TM.running = false;
  for (const n of TM.nodes) { try { n.stop(); } catch (e) { /* già finito */ } }
  TM.nodes = [];
  clearInterval(TICK);
  keepAwake(false);
  undim();
  tick();
}
function stopTimer() {
  if (TM) { pauseTimer(); TM = null; }
  clearInterval(TICK);
  undim();
}
function resetTimer() { const keep = TM; stopTimer(); if (keep) { render(); } }

/* Dopo 10 secondi senza toccare lo schermo durante un timer, lo schermo diventa nero. */
function armIdle() {
  clearTimeout(IDLE);
  if (TM && TM.running) IDLE = setTimeout(() => { if (TM && TM.running) $('#dim').hidden = false; }, 10000);
}
function undim() { clearTimeout(IDLE); $('#dim').hidden = true; }
$('#dim').addEventListener('click', () => { undim(); armIdle(); });
document.addEventListener('pointerdown', () => { if (TM && TM.running && $('#dim').hidden) armIdle(); });

/* ---------------- Fine routine ---------------- */
function finishHTML() {
  const r = routine(VIEW.rid), st = streak(r.id);
  return '<section class="stage finish fade">' + sym('anima') + '<h2>Routine completata</h2><p>' + esc(r.name) + ' · ' + new Date().toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' }) + '</p>' +
    '<p class="big">🔥 ' + st + (st === 1 ? ' giorno' : ' giorni') + ' di fila</p></section>' +
    '<div class="actions"><button class="done" data-act="home">Torna al tempio</button></div>';
}

/* ---------------- Modifica routine ---------------- */
const OPEN = new Set();
function editHTML() {
  const r = routine(VIEW.rid || suggested());
  VIEW.rid = r.id;
  const tabs = S.routines.map(x => '<button class="tab' + (x.id === r.id ? ' on' : '') + '" data-tab="' + x.id + '">' + esc(x.name) + '</button>').join('');
  const items = r.items.map((it, i) => {
    const isCap = it.type === 'capitolo';
    const sum = isCap ? esc(it.label) + ' — ' + esc(it.text) : esc(it.title);
    const meta = isCap ? '' : [it.minutes ? it.minutes + '\'' : '', it.audio === 'file' ? '♪' : it.audio === 'spotify' ? 'Spotify' : ''].filter(Boolean).join(' ');
    let f;
    if (isCap) {
      f = '<label>Nome del capitolo<input data-f="label" value="' + esc(it.label) + '"></label>' +
        '<label>Frase<textarea data-f="text">' + esc(it.text) + '</textarea></label>' +
        '<label>Disegno<select data-f="symbol">' + Object.keys(SYMBOLS).map(k => '<option value="' + k + '"' + (it.symbol === k ? ' selected' : '') + '>' + SYMBOLS[k] + '</option>').join('') + '</select></label>';
    } else {
      f = '<label>Attività<input data-f="title" value="' + esc(it.title) + '"></label>' +
        '<label>Nota (facoltativa)<input data-f="note" value="' + esc(it.note) + '"></label>' +
        '<div class="two"><label>Timer (minuti, 0 = nessuno)<input type="number" inputmode="numeric" min="0" data-f="minutes" value="' + (it.minutes || 0) + '"></label>' +
        '<label>Gong ai minuti<input data-f="gongs" inputmode="numeric" placeholder="es. 0, 5, 20, 25" value="' + esc(it.gongs.join(', ')) + '"></label></div>' +
        '<label>Audio<select data-f="audio"><option value="">Nessuno</option><option value="file"' + (it.audio === 'file' ? ' selected' : '') + '>File salvato sul telefono</option><option value="spotify"' + (it.audio === 'spotify' ? ' selected' : '') + '>Spotify</option></select></label>' +
        (it.audio === 'spotify' ? '<label>Link Spotify (Condividi → Copia link)<input data-f="link" placeholder="https://open.spotify.com/…" value="' + esc(it.link) + '"></label>' : '');
    }
    f += '<div class="btns"><button data-mv="-1">↑ Su</button><button data-mv="1">↓ Giù</button><button class="del" data-del>Elimina</button></div>';
    return '<details class="item' + (isCap ? ' cap' : '') + '" data-i="' + i + '"' + (OPEN.has(it.id) ? ' open' : '') + '><summary><span class="k">' + (isCap ? 'Capitolo' : 'Attività') + '</span><span class="s">' + sum + '</span><span class="m">' + meta + '</span></summary><div class="fields">' + f + '</div></details>';
  }).join('');
  return '<div class="edit-head"><button class="iconbtn" data-act="home" aria-label="Indietro">←</button><h1>Modifica routine</h1></div>' +
    '<div class="tabs">' + tabs + '</div><div class="items">' + items + '</div>' +
    '<div class="addrow"><button data-add="attivita">+ Attività</button><button data-add="capitolo">+ Capitolo</button></div>' +
    '<p class="hint">Le modifiche si salvano da sole, sul telefono.<br>I capitoli sono le schermate con il disegno e la frase.</p>' +
    '<div class="edit-foot">' + (doneToday(r.id) ? '<button class="link" data-act="undo">↩ Segna “' + esc(r.name) + '” come non fatta oggi</button>' : '') +
    '<button class="link" data-act="testgong">🔔 Prova il gong</button><button class="link" data-act="reset">Ripristina questa routine com\'era all\'inizio</button></div>';
}

function editField(el) {
  const d = el.closest('details'), r = routine(VIEW.rid), it = r.items[+d.dataset.i], f = el.dataset.f;
  let v = el.value;
  if (f === 'minutes') {
    v = Math.max(0, parseInt(v, 10) || 0);
    if (!it.gongs.length || (it.gongs.length === 2 && it.gongs[0] === 0 && it.gongs[1] === it.minutes)) {
      it.gongs = v ? [0, v] : [];
      const gi = d.querySelector('[data-f="gongs"]');
      if (gi) gi.value = it.gongs.join(', ');
    }
  }
  if (f === 'gongs') v = v.split(/[,\s;]+/).map(x => parseFloat(x.replace(',', '.'))).filter(x => !isNaN(x) && x >= 0);
  it[f] = v;
  save();
  if (f === 'audio' || f === 'symbol') { OPEN.add(it.id); render(); }
  else {
    const s = d.querySelector('summary .s');
    s.textContent = it.type === 'capitolo' ? it.label + ' — ' + it.text : it.title;
  }
}

/* ---------------- Clic e tocchi ---------------- */
document.addEventListener('click', e => {
  const t = e.target.closest('button, [data-go]');
  if (!t) return;
  const act = t.dataset.act;
  if (t.dataset.go) return startRoutine(t.dataset.go);
  if (act === 'home') return go({ name: 'home' });
  if (act === 'edit') return go({ name: 'edit', rid: suggested() });
  if (act === 'next') return setStep(VIEW.i + 1);
  if (act === 'prev') return setStep(VIEW.i - 1);
  if (act === 'tstart') return timerToggle();
  if (act === 'treset') return resetTimer();
  if (act === 'undo') {
    const k = dayKey();
    S.hist[VIEW.rid] = (S.hist[VIEW.rid] || []).filter(d => d !== k);
    save(); render();
    return;
  }
  if (act === 'testgong') { gong(audioCtx().currentTime); return; }
  if (act === 'reset') {
    if (confirm('Rimettere questa routine com\'era all\'inizio? Le tue modifiche a questa routine si perdono.')) {
      const fresh = defaultRoutines().find(x => x.id === VIEW.rid);
      const i = S.routines.findIndex(x => x.id === VIEW.rid);
      S.routines[i] = fresh; delete S.prog[VIEW.rid]; save(); render();
    }
    return;
  }
  if (t.dataset.tab) { VIEW.rid = t.dataset.tab; OPEN.clear(); return render(); }
  const r = VIEW.name === 'edit' ? routine(VIEW.rid) : null;
  if (r && t.dataset.add) {
    const it = t.dataset.add === 'capitolo' ? cap('mente', 'Nuovo capitolo', '') : att('Nuova attività');
    r.items.push(it); OPEN.add(it.id); save(); render();
    window.scrollTo(0, document.body.scrollHeight);
    return;
  }
  const d = t.closest('details.item');
  if (r && d) {
    const i = +d.dataset.i;
    if (t.dataset.mv) {
      const j = i + +t.dataset.mv;
      if (j < 0 || j >= r.items.length) return;
      [r.items[i], r.items[j]] = [r.items[j], r.items[i]];
      OPEN.add(r.items[j].id); save(); render();
    } else if ('del' in t.dataset) {
      if (confirm('Eliminare "' + (r.items[i].title || r.items[i].label) + '"?')) { r.items.splice(i, 1); delete S.prog[r.id]; save(); render(); }
    }
  }
});
document.addEventListener('toggle', e => {
  const d = e.target;
  if (!d.matches || !d.matches('details.item')) return;
  const it = routine(VIEW.rid).items[+d.dataset.i];
  if (d.open) OPEN.add(it.id); else OPEN.delete(it.id);
}, true);
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.audio && el.files && el.files[0]) return saveAudio(el.dataset.audio, el.files[0]);
  if (el.dataset.f) editField(el);
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.dataset.f && el.tagName !== 'SELECT') editField(el);
});

/* ---------------- Avvio ---------------- */
render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
