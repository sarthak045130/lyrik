(() => {
'use strict';
const $ = (s) => document.querySelector(s);
const stage = $('#stage');
const hasApi = !!window.api;
const api = window.api || { onState() {}, onSettings() {}, ready() {}, cmd() {}, set() {}, settingsMenu() {}, hide() {}, lights() {}, openLights() {}, lightsStatus() {} };

const FONT_STACKS = {
  'SF Pro': '-apple-system,BlinkMacSystemFont,"SF Pro Display","Segoe UI Variable Display","Segoe UI","Helvetica Neue",sans-serif',
  'SF Rounded': 'ui-rounded,"SF Pro Rounded","Nunito","Segoe UI Variable Display","Segoe UI",-apple-system,sans-serif',
  'New York': 'ui-serif,"New York",Georgia,Cambria,serif',
  'Helvetica Neue': '"Helvetica Neue",Helvetica,Arial,sans-serif',
  'Avenir Next': '"Avenir Next",Avenir,"Segoe UI Variable Display","Segoe UI","Helvetica Neue",sans-serif',
  'Futura': 'Futura,"Century Gothic","Trebuchet MS","Helvetica Neue",sans-serif',
  'Didot': 'Didot,"Bodoni 72","Bodoni MT","Times New Roman",serif',
};

let S = {
  style: 'Fisheye Visual', font: 'SF Pro', size: 1, autoSync: true, dim: true, showArt: true,
  offset: 0, fullscreen: true, background: 'auto', glow: 'medium', glowColor: 'accent', halo: true, motion: 'full', reactive: true, translate: 'off', songOffsets: {}, colors: { lyric: '#ffd2a6', highlight: '#ffffff', secondary: '#ff944d' },
};
const PREVIEW = /[?&]preview=1/.test(location.search);        // the live preview inside the settings window
let autoColors = null;

// ───────── playback state ─────────
const P = { track: null, playing: false, pos: 0, at: performance.now(), lines: [], words: [], key: '', demo: false };
const songId = () => (P.demo || !P.track) ? 'demo' : `${P.track.title}|${P.track.artist}`.toLowerCase();
const songOffset = () => ((S.songOffsets || {})[songId()]) || 0;
const now = () => Math.max(0, P.pos + (P.playing ? (performance.now() - P.at) / 1000 : 0) + (S.offset || 0) + songOffset() + (P.asOff || 0));

// ───────── demo content (original text, shown when nothing is playing) ─────────
const DEMO = {
  title: 'Golden Hour Drive', artist: 'Demo Artist', album: 'Demo', duration: 64,
  lines: [
    [2, 'Wake up in the morning, sunlight on the road'],
    [6.5, 'Every little worry fades away like snow'],
    [11, 'Hold on to the story, dream another night'],
    [15.5, 'Dance until the stars begin to light the sky'],
    [20, 'Time keeps moving slowly, love is in my heart'],
    [24.5, 'Fly across the ocean, never miss the start'],
    [29, 'Close your eyes and listen to the rain'],
    [33.5, 'Sing it one more time, sing it once again'],
    [38, 'Burning like a fire, shining like the moon'],
    [42.5, 'We were always free, and we will be soon'],
    [47, 'Drive into the sunset, take me home'],
    [52, 'Nobody has to be alone'],
  ].map(([t, text]) => ({ t, text })),
};

function demoArt() {
  const c = document.createElement('canvas'); c.width = c.height = 600;
  const g = c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 600, 600);
  grd.addColorStop(0, '#2a0d06'); grd.addColorStop(.45, '#b4501c'); grd.addColorStop(1, '#f2b56a');
  g.fillStyle = grd; g.fillRect(0, 0, 600, 600);
  const rg = g.createRadialGradient(400, 180, 10, 400, 180, 260);
  rg.addColorStop(0, 'rgba(255,230,170,.9)'); rg.addColorStop(1, 'rgba(255,170,80,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 600, 600);
  return c.toDataURL('image/jpeg', .9);
}

// ───────── word timing ─────────
function iconFor(word) {
  const k = word.toLowerCase().replace(/[^a-z']/g, '').replace(/'s$/, '');
  return window.ICON_MAP[k] || window.ICON_MAP[k.replace(/in'$/, 'ing')] || '';
}
function buildTimeline(lyrics, duration) {
  let lines = (lyrics && lyrics.lines || []).map((l) => ({ t: l.t, text: l.text, src: l.words && l.words.length ? l.words : null }));
  if (lyrics && !lyrics.synced && lines.length) {           // unsynced: spread across the song
    const real = lines.filter((l) => l.text.trim());
    const step = (duration || real.length * 3) / (real.length + 1);
    let n = 0; lines = lines.map((l) => ({ t: l.text.trim() ? (++n) * step * .9 : 0, text: l.text, src: null }));
    lines = lines.filter((l) => l.text.trim());
  }
  lines = lines.filter((l) => l.text.trim());
  // lines sharing one timestamp (doubled chorus / backing vocals) would flash by in 0.6s and look "missed" — spread them
  for (let i = 0; i < lines.length;) {
    let j = i; while (j < lines.length && lines[j].t === lines[i].t) j++;
    if (j - i > 1 && !lines[i].src) {
      const end = lines[j] ? lines[j].t : lines[i].t + 4 * (j - i);
      const step = Math.min(end - lines[i].t, 4 * (j - i)) / (j - i);
      for (let k = i; k < j; k++) lines[k].t = lines[i].t + (k - i) * step;
    }
    i = j;
  }
  const nk = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), cnt = new Map();   // repeated lines = chorus
  lines.forEach((l) => { l.k = nk(l.text); cnt.set(l.k, (cnt.get(l.k) || 0) + 1); });
  lines.forEach((l) => { l.chorus = cnt.get(l.k) >= 2 && l.k.split(' ').length >= 3; });
  const words = [];
  lines.forEach((l, li) => {
    const next = lines[li + 1] ? lines[li + 1].t : l.t + 4;
    const span = Math.max(0.6, Math.min(next - l.t, 9)) * 0.92;
    let toks = l.src ? l.src.map((w) => w.text) : l.text.split(/\s+/).filter(Boolean);
    if (window.Intl && Intl.Segmenter && !l.src && /[\u3040-\u30ff\u4e00-\u9fff\u0e00-\u0e7f]/.test(l.text) && toks.length < 3) {   // Japanese / Chinese / Thai have no spaces
      toks = [...new Intl.Segmenter('und', { granularity: 'word' }).segment(l.text)].filter((x) => x.isWordLike).map((x) => x.segment);
    }
    // word weights ≈ how long each word takes to sing: syllables, a pause after commas/periods, and a held last note
    const syl = (w) => {
      const x = w.toLowerCase().replace(/[^\p{L}]/gu, ''); if (!x) return 1;
      if (/[^\u0000-\u024f]/.test(x)) return Math.max(1, Math.round(x.length / 2.3));
      const m = x.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g); return Math.max(1, m ? m.length : 1);
    };
    const wts = toks.map((w, i) => syl(w) + .45 + (/[,;:\u2014-]$/.test(w) ? .45 : /[.!?]$/.test(w) ? .7 : 0) + (i === toks.length - 1 ? .9 : 0));
    const sum = wts.reduce((a, b) => a + b, 0);
    let acc = 0, prevT = l.t;
    const exact = l.src && l.src.length === toks.length;            // the source gave real per-word times → use them as they are
    l.words = toks.map((text, i) => {
      let t = exact ? l.src[i].t : l.t + (acc / sum) * span;
      t = Math.max(prevT, t); prevT = t;
      const w = { text, t, line: li, i, gi: words.length, icon: iconFor(text), chorus: l.chorus };
      acc += wts[i]; words.push(w); return w;
    });
  });
  return { lines, words };
}
// ── auto-sync from the audio (beta): listens to the music, finds when the voice is singing, lines the lyrics up with it ──
const AS = window.AutoSync, asS = { feat: AS ? new AS.Feat() : null, pending: null, done: false, msg: '', shown: '', at: 0 };
function asSay(m) { if (m === asS.shown) return; asS.shown = m; const el = $('#asline'); if (!el) return; el.textContent = m ? '♪ Auto-sync · ' + m : ''; el.classList.toggle('on', !!m); clearTimeout(asS.hide); if (m) asS.hide = setTimeout(() => el.classList.remove('on'), /^(synced|already)/.test(m) ? 6000 : 4500); }
const asReset = () => { P.asOff = 0; asS.pending = null; asS.done = false; asS.shown = ''; if (asS.feat) { asS.feat.reset(); asS.feat.n = 0; } };
window.__tap = (x, sr) => {
  if (!asS.feat || asS.done || P.demo || !P.playing || !P.lyricsSynced || S.autoSyncAudio === false || !P.lines.length) return;
  asS.feat.push(x, sr, P.pos + (performance.now() - P.at) / 1000);
};
setInterval(() => {
  if (!asS.feat || asS.done || P.demo || !P.playing || S.autoSyncAudio === false) return;
  if (!P.lyricsSynced || !P.lines.length) return;
  const f = asS.feat, secs = f.first === null ? 0 : (f.last - f.first) * AS.BIN;
  if (f.n === 0) { const ls = window.Lights && Lights.state ? Lights.state() : {}; asSay(ls.deaf ? 'macOS is blocking Lyrik’s audio — see the fix in the app’s README / ask Claude (permission is stale)' : `no audio yet (${ls.cap || 'idle'}${ls.status ? ': ' + ls.status : ''})`); return; }
  if (f.peak < 0.002) { asSay('hearing silence — is the music playing through this Mac’s speakers?'); return; }
  if (secs < 24) { asSay(`listening ${Math.round(secs)}s / 25s`); return; }
  const e = AS.estimate(f.series(), P.lines), tn = performance.now();
  if (!AS.gate(e)) { asS.pending = null; asSay(e ? `not sure yet (best ${e.shift > 0 ? '+' : ''}${e.shift}s, confidence ${Math.round(Math.max(0, e.score) * 100)}%)` : 'listening…'); return; }
  if (!asS.pending || Math.abs(asS.pending.shift - e.shift) > .3) { asS.pending = { shift: e.shift, at: tn }; asSay(`checking ${e.shift > 0 ? '+' : ''}${e.shift}s…`); return; }
  if (tn - asS.pending.at < 5000) return;                           // same answer twice, ≥5 s apart → trust it
  asS.done = true;
  const off = +(e.shift - (S.offset || 0) - songOffset()).toFixed(1);
  if (Math.abs(off) >= .4) { P.asOff = off; asSay(`synced ${off > 0 ? '+' : ''}${off}s`); toast(`Auto-synced lyrics to the audio (${off > 0 ? '+' : ''}${off}s)`); }
  else asSay('already in sync');
}, 2000);
function setLyrics(lyrics, duration) {
  asReset();
  const { lines, words } = buildTimeline(lyrics, duration);
  P.lines = lines; P.words = words; buildLayout();
  clearStage();
}

// ───────── helpers ─────────
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function curIndex(arr, t, get) {
  let lo = 0, hi = arr.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (get(arr[m]) <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r;
}
const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const styleKey = () => S.style;
const isVisual = () => /Visual/.test(S.style);
const mode = () => ({
  'Ship': 'ship', 'Fisheye': 'fish', 'Fisheye Visual': 'fish', 'Visual': 'visual',
  'Codestyle': 'code', 'Codestyle Visual': 'code', 'Branches': 'branch', 'Web': 'web', 'Constellation': 'const', 'Constellation 2': 'const2',
}[S.style]);

let els = new Map();           // key -> element
let layoutCache = null;
function clearStage() {
  stage.innerHTML = ''; els = new Map(); lastLine = -2; lastWord = -2;
  stage.className = 's-' + ({ ship: 'ship', fish: 'fish', visual: 'visual', code: 'code', branch: 'branch', web: 'web', const: 'const', const2: 'const2' }[mode()]);
  buildLayout();
  if (mode() === 'branch') {
    stage.insertAdjacentHTML('beforeend', '<svg id="rail"></svg>');
  }
  if (mode() === 'web' || mode() === 'const') {
    stage.insertAdjacentHTML('beforeend', '<svg class="web"></svg>');
  }
  if (mode() === 'const2') c2Setup();
}

// graph positions for web / constellation (fixed per word, deterministic)
function buildLayout() {
  layoutCache = [];
  let x = 0, y = 0, ang = 0;
  for (let i = 0; i < P.words.length; i++) {
    ang += (hash(i + 3) - .5) * 2.4;
    const d = 22 + hash(i + 9) * 18;
    x += Math.cos(ang) * d * 1.25; y += Math.sin(ang) * d * .85;
    // soft pull to origin so the graph doesn't run away
    x *= .93; y *= .93;
    layoutCache.push({ x, y });
  }
}

// ───────── renderers ─────────
let lastLine = -2, lastWord = -2;

const LATIN = /^[\u0020-\u024F\u2018-\u201D]+$/;
const splitChars = (t) => (LATIN.test(t) && t.length <= 16) ? [...t].map((c, i) => `<i class="ch" style="--i:${i}">${esc(c)}</i>`).join('') : esc(t);
function wordEl(w, key) {
  let el = els.get(key);
  if (!el) {
    el = document.createElement('div'); el.className = 'w';
    el.innerHTML = `<span class="t">${splitChars(w.text)}</span>`;
    if (isVisual() && w.icon) {
      const ic = document.createElement('span'); ic.className = 'ic'; ic.textContent = w.icon;
      if (hash(w.gi * 7) > .5) el.prepend(ic); else el.append(ic);
    }
    el.style.opacity = 0; if (S.motion !== 'off') el.style.filter = 'blur(12px)';
    stage.append(el); els.set(key, el);
    el.getBoundingClientRect();                         // commit initial style for transitions
  }
  return el;
}

function renderWords(m, c) {
  const vh = innerHeight / 100, vw = innerWidth / 100;
  const base = vh * 17 * S.size;
  const keep = new Set();
  const range = m === 'web' ? 7 : m === 'const' ? 8 : 3;
  for (let i = c - range; i <= c + range; i++) {
    const w = P.words[i]; if (!w) continue;
    const d = i - c, a = Math.abs(d);
    const el = wordEl(w, i); keep.add(i);
    let x = 0, y = 0, s = 1, o = 1, blur = 0, col = 'var(--lyric)', wt = 800, fs = base;
    if (m === 'fish') {
      const sc = [1, .4, .29, .22, .17][a] || .15;
      y = (d === 0 ? 0 : Math.sign(d) * [0, 15, 23, 29, 34][a] * vh) - 4 * vh;
      x = d === 0 ? 0 : (hash(i) - .5) * 9 * vw;
      s = sc; o = d === 0 ? 1 : d > 0 ? [0, .9, .6, .35, .18][a] : [0, .55, .32, .18, .08][a];
      blur = a > 1 ? a - 1 : 0;
      col = d === 0 ? 'var(--hi)' : d > 0 ? 'var(--lyric)' : 'var(--sec)';
      wt = d === 0 ? 800 : 700;
      el.style.fontStyle = d !== 0 && hash(i + 1) > .6 ? 'italic' : 'normal';
    } else if (m === 'ship') {
      fs = base * .8; x = d * 26 * vw; y = Math.sin(i * 1.3) * 3 * vh;
      s = d === 0 ? 1 : .5; o = d === 0 ? 1 : clamp(.6 - a * .15, 0, .6);
      col = d === 0 ? 'var(--hi)' : d > 0 ? 'var(--lyric)' : 'var(--sec)';
    } else {                                              // web + constellation
      const p = layoutCache[i], q = layoutCache[c] || { x: 0, y: 0 };
      const k = m === 'const' ? .7 : 1.35; x = (p.x - q.x) * k * vw; y = (p.y - q.y) * k * vh * (m === 'const' ? .8 : 1);
      fs = vh * (m === 'const' ? 6.2 : 6.8) * S.size;
      s = d === 0 ? 1.9 : 1; o = d === 0 ? 1 : clamp(.85 - a * .1, .15, .85);
      col = d === 0 ? 'var(--hi)' : d > 0 ? 'var(--lyric)' : 'var(--sec)';
      wt = d === 0 ? 800 : 600;
      if (m === 'const') {                                // trail shrinks + fades behind the current word, next words stay readable
        s = d === 0 ? 2.1 : d > 0 ? Math.max(.62, .9 - a * .12) : Math.max(.3, .78 - a * .1);
        o = d === 0 ? 1 : d > 0 ? clamp(.8 - a * .22, .25, .8) : clamp(.78 - a * .1, .12, .78);
        col = d === 0 ? 'var(--hi)' : 'var(--lyric)'; wt = d === 0 ? 800 : 700;
      }
    }
    if (w.chorus && d === 0) s *= 1.1;
    el.classList.toggle('chorus', !!w.chorus);
    el.style.fontSize = fs + 'px';
    el.style.fontWeight = wt;
    el.style.color = col;
    el.style.opacity = o;
    el.style.filter = blur ? `blur(${blur * .06 * vh}px)` : 'none';
    el.classList.toggle('cur', d === 0);
    el.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px) scale(${s})`;
    el.dataset.x = x; el.dataset.y = y;
  }
  for (const [k, el] of els) if (!keep.has(k)) {
    els.delete(k); el.style.opacity = 0; setTimeout(() => el.remove(), 450);
  }
  if (m === 'web') drawGraph(m, c, keep);
}

// constellation: stars + lines follow the words' live (animated) positions every frame
function drawConst(c) {
  const svg = stage.querySelector('svg.web'); if (!svg) return;
  const pts = [], sr = stage.getBoundingClientRect();
  for (const [k, el] of els) {
    if (typeof k !== 'number') continue;
    const r = el.getBoundingClientRect(), o = +getComputedStyle(el).opacity;
    if (o < .02) continue;
    pts.push({ i: k, x: r.left - sr.left - 4, y: r.top - sr.top + r.height * .08, o });
  }
  pts.sort((a, b) => a.i - b.i);
  let html = '';
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k]; if (b.i - a.i !== 1) continue;
    html += `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" style="opacity:${(Math.min(a.o, b.o) * .7).toFixed(2)}"/>`;
  }
  for (const p of pts) {
    const cur = p.i === c, r = cur ? 11 : 5;
    if (cur) html += `<circle cx="${p.x}" cy="${p.y}" r="22" fill="none" stroke="var(--sec)" stroke-width="1.5" opacity=".55"/>`;
    html += `<path d="M${p.x},${p.y - r * 1.5} Q${p.x},${p.y} ${p.x + r * 1.5},${p.y} Q${p.x},${p.y} ${p.x},${p.y + r * 1.5} Q${p.x},${p.y} ${p.x - r * 1.5},${p.y} Q${p.x},${p.y} ${p.x},${p.y - r * 1.5}Z" fill="${cur ? 'var(--sec)' : '#fff'}" opacity="${(cur ? 1 : p.o).toFixed(2)}" style="filter:drop-shadow(0 0 ${cur ? 10 : 5}px var(--sec))"/>`;
  }
  svg.innerHTML = html;
}

function drawGraph(m, c, keep) {
  const svg = stage.querySelector('svg.web'); if (!svg) return;
  const W = innerWidth, H = innerHeight, cx = W / 2, cy = H * .46;
  let html = '';
  if (m === 'web') for (let r = 1; r <= 5; r++) html += `<circle class="ring" cx="${cx}" cy="${cy}" r="${r * H * .13}"/>`;
  const pts = [];
  for (const i of keep) { const el = els.get(i); if (el) pts.push([i, cx + +el.dataset.x, cy + +el.dataset.y]); }
  pts.sort((a, b) => a[0] - b[0]);
  for (let k = 1; k < pts.length; k++) {
    const [ia, xa, ya] = pts[k - 1], [ib, xb, yb] = pts[k];
    if (ib - ia !== 1) continue;
    html += `<line x1="${xa}" y1="${ya}" x2="${xb}" y2="${yb}" style="opacity:${m === 'const' ? .55 : .4}"/>`;
    if (m === 'web') {                                    // extra strands to the current node
      if (ib !== c && ia !== c) html += `<line x1="${xb}" y1="${yb}" x2="${cx}" y2="${cy}" style="opacity:.12"/>`;
    }
  }
  if (m === 'const') for (const [i, x, y] of pts) {
    html += `<circle cx="${x}" cy="${y - 0}" r="${i === c ? 5 : 2.4}" fill="#fff" opacity="${i === c ? 1 : .8}" style="filter:drop-shadow(0 0 6px var(--sec))"/>`;
  }
  svg.innerHTML = html;
}

// line based
function lineEl(li) {
  let el = els.get(li);
  if (!el) {
    const l = P.lines[li];
    el = document.createElement('div'); el.className = 'l'; el.dataset.n = li + 1;
    const toks = l.words.map((w) => {
      const ic = isVisual() && w.icon ? `<span class="ic">${w.icon}</span>` : '';
      return `<span class="k next" data-g="${w.gi}">${esc(w.text)}</span>${ic} `;
    }).join('');
    el.innerHTML = toks;
    if (mode() === 'code') {
      const first = l.words.find((w) => w.icon);
      el.innerHTML = '<span class="k" style="color:var(--sec)">print</span>("' + toks.trim() + '")'
        + (isVisual() && first ? `<span class="cm">// ${first.icon} ${esc(first.text.toLowerCase().replace(/[^a-z']/g, ''))}</span>` : '');
    }
    el.style.opacity = 0; if (S.motion !== 'off') el.style.filter = 'blur(10px)'; stage.append(el); els.set(li, el); el.getBoundingClientRect();
  }
  return el;
}
function renderLines(m, L, wordIdx) {
  const vh = innerHeight / 100;
  const keep = new Set();
  const span = m === 'visual' ? 3 : 5;
  for (let i = L - span; i <= L + span; i++) {
    if (!P.lines[i]) continue;
    const d = i - L, a = Math.abs(d); keep.add(i);
    const el = lineEl(i);
    let y, s, o, x = 0;
    if (m === 'visual') {
      y = d === 0 ? 0 : Math.sign(d) * (14 + (a - 1) * 9.5) * vh * (a === 1 ? 1 : 1);
      s = d === 0 ? 1 : [1, .46, .38, .3][a] || .3; o = d === 0 ? 1 : d > 0 ? .55 / a : .35 / a;
      el.style.filter = a > 1 ? `blur(${(a - 1) * .05 * vh}px)` : 'none';
    } else if (m === 'code') {
      y = d * 6.2 * vh; s = 1; o = a === 0 ? 1 : clamp(.62 - a * .1, .1, .6);
      el.classList.toggle('cur', d === 0);
    } else {                                              // branch
      y = d * 12 * vh; s = d === 0 ? 1 : .78; o = a === 0 ? 1 : clamp(.7 - a * .12, .1, .7);
      x = (i % 3 - 1) * 3 * vh;
      el.style.setProperty('--bx', (15 + (i % 3) * 3.2) + 'vw');
      el.style.paddingLeft = (26 + (i % 3) * 3.2) + 'vw';
      el.style.fontSize = vh * 5 * S.size + 'px';
    }
    if (P.lines[i].chorus && d === 0) s *= 1.05;
    el.classList.toggle('chorus', !!P.lines[i].chorus);
    if (m === 'visual') el.style.fontSize = vh * 7.2 * S.size + 'px';
    if (m === 'code') el.style.fontSize = vh * 3.1 * S.size + 'px';
    el.style.opacity = o;
    if (m !== 'visual') el.style.filter = 'none';
    el.style.transform = `translateY(-50%) translate(${x}px,${y}px) scale(${s})`;
    el.style.transformOrigin = m === 'visual' ? '50% 50%' : '0 50%';
    el.classList.toggle('cur', d === 0);
  }
  for (const [k, el] of els) if (!keep.has(k)) { els.delete(k); el.style.opacity = 0; setTimeout(() => el.remove(), 500); }
  // word highlight inside current line
  for (const [li, el] of els) {
    el.querySelectorAll('.k[data-g]').forEach((k) => {
      const g = +k.dataset.g;
      k.className = 'k ' + (li < L ? 'past' : li > L ? 'next' : g < wordIdx ? 'past' : g === wordIdx ? 'now' : 'next');
    });
  }
  if (m === 'branch') drawRail(L, keep);
}
function drawRail(L, keep) {
  const svg = stage.querySelector('#rail'); if (!svg) return;
  const H = innerHeight, W = innerWidth, pts = [];
  for (const i of [...keep].sort((a, b) => a - b)) {
    const el = els.get(i); if (!el) continue;
    const bx = (15 + (i % 3) * 3.2) / 100 * W;
    pts.push({ i, x: bx, y: H * .46 + (i - L) * 12 * H / 100 });
  }
  let d = '', branches = '';
  pts.forEach((p, k) => {
    if (k === 0) { d += `M${p.x},${p.y}`; return; }
    const q = pts[k - 1], my = (q.y + p.y) / 2;
    d += ` C${q.x},${my} ${p.x},${my} ${p.x},${p.y}`;
    if (p.i % 4 === 0) branches += `<path d="M${p.x},${p.y} C${p.x - 70},${p.y + 10} ${p.x - 70},${p.y + 50} ${p.x},${p.y + H * .12}" stroke="var(--lyric)" stroke-width="3" fill="none" opacity=".35"/>`;
  });
  svg.innerHTML = `<path d="${d}" stroke="var(--sec)" stroke-width="5" fill="none" opacity=".75" stroke-linecap="round"/>${branches}`;
}

// ───────── Constellation 2 (as in the reference video, made richer) ─────────
// Every lyric line grows its own random constellation: words fly out of the previous star one by one as they are sung
// (blur → sharp, big, red star + ripple), the previous word shrinks into the web, lines draw themselves in, stars twinkle,
// the camera drifts after the newest word, and a living star-field sits behind it all. Every line gets a fresh random layout.
const C2 = { line: -9, lay: new Map(), cam: { x: 0, y: 0 }, tx: 0, ty: 0, world: null };
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
const ANCHORS = [[0, -.12], [.5, -.22], [1, -.12], [.08, -.2], [.92, -.2], [-.06, .55], [.5, 1.1], [1.04, .5]];

function c2Setup() {                                        // sky + svg + world, in that order
  C2.line = -9; C2.lay = new Map(); C2.cam = { x: 0, y: 0 }; C2.tx = C2.ty = 0; C2.flow = null;
  C2.path = null; C2.rects = []; C2.last = -1; C2.amb = new Map(); C2.seed = (Math.random() * 1e9) | 0;
  stage.insertAdjacentHTML('beforeend', '<canvas class="c2amb"></canvas><svg class="web"></svg><div class="c2world"><div class="w c2" id="c2o" style="width:0;height:0;padding:0;opacity:0;transform:translate(-50%,-50%)"></div></div>');
  C2.world = stage.querySelector('.c2world'); C2.o = stage.querySelector('#c2o'); C2.cv = stage.querySelector('.c2amb'); C2.cx = C2.cv.getContext('2d'); C2.col = null;
}

function c2Layout(line) {                                   // fresh random constellation for a line
  const vh = innerHeight / 100, vw = innerWidth / 100, n = line.words.length;
  const fs = vh * 3.1 * S.size;
  const rtl = /[֐-ࣿ]/.test(line.words.map((w) => w.text).join(' '));
  const dense = n >= 8, bx = (dense ? 33 : 18) * vw, by = (dense ? 25 : 19) * vh;   // fast rap lines: bigger words, spread over more of the screen
  // continuous flow: each line starts where the last one ended and keeps travelling, turning a random way (never snapping back to the left)
  const fl = C2.flow || (C2.flow = { x: -bx * .7, y: rnd(-.4, .4) * by, a: rnd(-.5, .5) });
  const stepL = clamp(n * (dense ? 6.5 : 5) * vw, 12 * vw, (dense ? 66 : 36) * vw) / Math.max(1, n - 1);
  let ha = fl.a, endp = null;
  for (let t = 0; t < 24; t++) {
    const turn = (Math.random() < .5 ? -1 : 1) * rnd(.5, 2.0);
    const ca = t === 0 && Math.random() < .25 ? fl.a : fl.a + turn;
    const ex = fl.x + Math.cos(ca) * stepL * (n - 1), ey = fl.y + Math.sin(ca) * stepL * (n - 1) * .62;
    ha = ca; endp = { x: ex, y: ey };
    if (Math.abs(ex) < bx && Math.abs(ey) < by) break;
    if (t === 23) { ha = Math.atan2(-fl.y * 1.6, -fl.x); endp = { x: clamp(fl.x + Math.cos(ha) * stepL * (n - 1), -bx, bx), y: clamp(fl.y + Math.sin(ha) * stepL * (n - 1) * .62, -by, by) }; }
  }
  const wob = rnd(.4, 1) * 7 * vh, wph = rnd(0, 6.28);
  const rects = [], out = [];
  line.words.forEach((w, i) => {
    const r = Math.random(), len = w.text.length;
    const s = (dense ? (r < .3 ? rnd(1, 1.15) : r < .82 ? rnd(1.15, 1.45) : rnd(1.5, 1.95)) : (r < .5 ? rnd(.5, .82) : r < .86 ? rnd(.88, 1.22) : rnd(1.3, 1.8))) * (len > 7 ? 1.08 : 1);
    const bw = len * fs * s * .6 + fs * .6, bh = fs * s * 1.5;
    const f = n === 1 ? 0 : i / (n - 1);
    const baseX = n === 1 ? endp.x : fl.x + (endp.x - fl.x) * f, baseY = n === 1 ? endp.y : fl.y + (endp.y - fl.y) * f;
    let best = null, bestOv = 1e9;
    const maxX0 = Math.max(4 * vw, 50 * vw - (len * fs * 2.35 * .6) / 2 - 5 * vw), maxY0 = 44 * vh - fs * 1.6, T = dense ? 60 : 18;
    for (let tries = 0; tries < T; tries++) {
      const jit = tries === 0 ? 0 : rnd(-1, 1) * (tries / T + .3);
      let px = baseX + rnd(-1, 1) * (dense ? 5 : 2) * vw * (tries ? 1 : 0), py = baseY + Math.sin(wph + i * 1.7) * wob + (dense ? (i % 2 ? 1 : -1) * 3.5 * vh : 0) + jit * (dense ? 13 : 7) * vh;
      px = clamp(px, -maxX0, maxX0); py = clamp(py, -maxY0 - 4 * vh, maxY0 - 2 * vh);
      let ov = 0;
      for (const q of rects) {
        const dx = Math.abs(px - q.x) - (bw + q.w) / 2, dy = Math.abs(py - q.y) - (bh + q.h) / 2;
        if (dx < 0 && dy < 0) ov += (-dx) * (-dy);
      }
      if (ov < bestOv) { bestOv = ov; best = { x: px, y: py }; if (!ov) break; }
    }
    rects.push({ x: best.x, y: best.y, w: bw, h: bh });
    const a = ANCHORS[Math.floor(Math.random() ** 1.6 * ANCHORS.length)];
    // keep the whole (enlarged) word on screen
    const maxX = Math.max(4 * vw, 50 * vw - (len * fs * 2.35 * .6) / 2 - 5 * vw), maxY = 44 * vh - fs * 1.6;
    best.x = clamp(rtl ? -best.x : best.x, -maxX, maxX); best.y = clamp(best.y, -maxY - 4 * vh, maxY - 2 * vh);
    out.push({ x: best.x, y: best.y, s, ax: a[0], ay: a[1], sz: (2.3 + s * 2.1) * rnd(.85, 1.3), dot: Math.random() < .18,
      ph: rnd(0, 6.28), w1: Math.random(), w2: Math.random() });
  });
  fl.x = endp.x; fl.y = endp.y; fl.a = ha;
  return out;
}

// ── Constellation 2: one endless flow. Words are placed one after another along a wandering path (no clearing between lines);
//    the camera glides along with it, and a field of ~70 evenly-spread background stars (randomly linked) drifts past for depth.
const C2_KEEP = 4;                                           // current word + 4 before it; older words are gone
const C2_FADE = [1, .82, .6, .4, .22];
function c2Place(w) {
  const vh = innerHeight / 100, vw = innerWidth / 100, fs = vh * 3.1 * S.size, len = w.text.length;
  const r = Math.random(), s = (r < .35 ? rnd(1, 1.2) : r < .85 ? rnd(1.2, 1.55) : rnd(1.6, 2.05)) * (len > 7 ? 1.08 : 1);
  const bw = len * fs * s * .6 + fs * .6, bh = fs * s * 1.5;
  const P0 = C2.path || (C2.path = { x: -C2.cam.x, y: -C2.cam.y, a: rnd(-.6, .6), w: bw, h: bh });
  let best = null, bestOv = 1e9;
  for (let t = 0; t < 30; t++) {
    const a = P0.a - Math.sin(2 * P0.a) * .07 + rnd(-1, 1) * (1.05 + t * .06);   // wanders freely, gently drawn back toward left/right travel
    const clr = ((bw + P0.w) / 2 * Math.abs(Math.cos(a)) + (bh + P0.h) / 2 * Math.abs(Math.sin(a)) * .8) * 1.08;
    const step = Math.max(7 * vw, clr) * rnd(.95, 1.3);
    const x = P0.x + Math.cos(a) * step, y = P0.y + Math.sin(a) * step * .72;
    let ov = 0;
    for (const q of C2.rects) { const dx = Math.abs(x - q.x) - (bw + q.w) / 2, dy = Math.abs(y - q.y) - (bh + q.h) / 2; if (dx < 0 && dy < 0) ov += dx * dy; }
    if (ov < bestOv) { bestOv = ov; best = { x, y, a }; if (!ov) break; }
  }
  C2.rects.push({ x: best.x, y: best.y, w: bw, h: bh }); if (C2.rects.length > 40) C2.rects.shift();
  C2.path = { x: best.x, y: best.y, a: best.a, w: bw, h: bh };
  const an = ANCHORS[Math.floor(Math.random() ** 1.6 * ANCHORS.length)];
  return { x: best.x, y: best.y, s, ax: an[0], ay: an[1], sz: (2.3 + s * 2.1) * rnd(.85, 1.3), dot: Math.random() < .18, ph: rnd(0, 6.28), w1: Math.random(), w2: Math.random() };
}
function renderConst2(wi) {
  const keep = new Set();
  const cur = wi >= 0 ? P.words[wi] : null;
  if (cur) {
    const vh = innerHeight / 100;
    if (wi < C2.last || wi - C2.last > C2_KEEP) { C2.lay = new Map(); C2.rects = []; C2.path = null; C2.last = wi - 1; }   // seek / new song: restart the path where the camera is looking
    const lo = Math.max(0, wi - C2_KEEP, C2.last + 1 > wi - C2_KEEP ? C2.last + 1 : 0);
    for (let g = Math.max(0, wi - C2_KEEP); g <= wi; g++) if (!C2.lay.has(g)) C2.lay.set(g, c2Place(P.words[g]));
    C2.last = wi;
    const fs = vh * 3.1 * S.size;
    for (let g = Math.max(0, wi - C2_KEEP); g <= wi; g++) {
      const w = P.words[g], L = C2.lay.get(g); if (!L) continue;
      const d = g === wi;
      let el = els.get(g);
      if (!el) {
        const pv = C2.lay.get(g - 1) && els.has(g - 1) ? C2.lay.get(g - 1) : L;          // new word flies out of the previous star
        el = document.createElement('div'); el.className = 'w c2';
        el.innerHTML = `<span class="t">${esc(w.text)}</span>`;
        el.style.opacity = 0; el.style.filter = 'blur(14px)';
        el.style.transform = `translate(-50%,-50%) translate(${pv.x}px,${pv.y}px) scale(.25)`;
        el._m = { ...L, arr: performance.now(), gi: g };
        C2.world.append(el); els.set(g, el);
        el.getBoundingClientRect();                           // commit start state so it animates in
      }
      el._m.cur = d; keep.add(g);
      const age = wi - g;
      el.style.fontSize = fs + 'px';
      el.style.fontWeight = d ? 800 : 700;
      el.style.color = d ? 'var(--hi)' : 'var(--lyric)';
      el.style.textShadow = d ? '0 0 calc(22px * var(--g) * (1 + var(--beat,0) * .9)) var(--glowc), 0 0 6px rgba(0,0,0,.4)' : '0 0 10px rgba(0,0,0,.7)';
      el.classList.toggle('cur', d);
      el._o = C2_FADE[Math.min(age, C2_FADE.length - 1)];
      el.style.opacity = el._o;
      el.style.filter = 'none';
      el.style.transform = `translate(-50%,-50%) translate(${L.x}px,${L.y}px) scale(${d ? 2.35 : L.s})`;
      if (d) { C2.tx = -L.x; C2.ty = -L.y; }                  // the camera glides along the path
    }
  } else { C2.tx = C2.ty = 0; C2.last = -1; C2.lay = new Map(); C2.rects = []; C2.path = null; }
  for (const [k, el] of els) if (!keep.has(k)) { els.delete(k); el.style.opacity = 0; el.style.filter = 'blur(8px)'; setTimeout(() => el.remove(), 700); }
}

// evenly spread background stars (one jittered point per grid cell → guaranteed spacing), randomly linked to their neighbours
function c2Amb(i, j) {
  const key = i + ',' + j; let p = C2.amb.get(key); if (p !== undefined) return p;
  const h = (n) => { let x = (i * 374761393 + j * 668265263 + n * 2147483647 + C2.seed) | 0; x = Math.imul(x ^ (x >>> 13), 1274126177); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };
  const cell = Math.max(90, innerHeight * .145);
  p = h(1) < .13 ? null : { x: (i + .5 + (h(2) - .5) * .64) * cell, y: (j + .5 + (h(3) - .5) * .64) * cell, r: .7 + h(4) * 1.5, big: h(5) < .16, ph: h(6) * 6.28, e: [h(7) < .55, h(8) < .55, h(9) < .3], k: h(10) };
  if (C2.amb.size > 2500) C2.amb.clear();
  C2.amb.set(key, p); return p;
}
function sparkle(x, y, L, k = .17) {                        // 4-point star with concave sides
  const w = L * k;
  return `M${x},${y - L} Q${x + w},${y - w} ${x + L},${y} Q${x + w},${y + w} ${x},${y + L} Q${x - w},${y + w} ${x - L},${y} Q${x - w},${y - w} ${x},${y - L}Z`;
}

const C2DEFS = `<defs>
<radialGradient id="c2h"><stop offset="0" style="stop-color:var(--sec);stop-opacity:.42"/><stop offset="1" style="stop-color:var(--sec);stop-opacity:0"/></radialGradient>
<radialGradient id="c2r"><stop offset="0" stop-color="#ff2a2a" stop-opacity=".6"/><stop offset=".45" stop-color="#ff2a2a" stop-opacity=".18"/><stop offset="1" stop-color="#ff2a2a" stop-opacity="0"/></radialGradient>
<linearGradient id="c2f"><stop offset="0" stop-color="#ff3b30" stop-opacity="0"/><stop offset=".5" stop-color="#ff6a5a" stop-opacity=".9"/><stop offset="1" stop-color="#ff3b30" stop-opacity="0"/></linearGradient>
<linearGradient id="c2fv" gradientTransform="rotate(90)"><stop offset="0" stop-color="#ff3b30" stop-opacity="0"/><stop offset=".5" stop-color="#ff6a5a" stop-opacity=".7"/><stop offset="1" stop-color="#ff3b30" stop-opacity="0"/></linearGradient></defs>`;

function drawConst2() {
  const svg = stage.querySelector('svg.web'); if (!svg || !C2.world) return;
  const ms = performance.now(), vw = innerWidth / 100;
  // camera: eases toward the newest word, plus a slow breathing float
  const dtc = Math.min(.1, (ms - (C2.tms || ms)) / 1000); C2.tms = ms; const kc = 1 - Math.exp(-dtc / .24);      // frame-rate independent glide
  C2.cam.x += (C2.tx - C2.cam.x) * kc; C2.cam.y += (C2.ty - C2.cam.y) * kc;
  C2.world.style.transform = `translate(${(C2.cam.x + Math.sin(ms / 4300) * .7 * vw).toFixed(1)}px,${(C2.cam.y + Math.cos(ms / 5200) * .5 * vw).toFixed(1)}px) scale(${(1 + .012 * Math.sin(ms / 7000)).toFixed(4)})`;
  const camX = C2.cam.x + Math.sin(ms / 4300) * .7 * vw, camY = C2.cam.y + Math.cos(ms / 5200) * .5 * vw;
  if (C2.o && C2.cv) {
    const cv = C2.cv, g = C2.cx, W = innerWidth, H = innerHeight;
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    g.clearRect(0, 0, W, H);
    if (!C2.col || ms - C2.colAt > 600) { C2.colAt = ms; g.fillStyle = '#fff'; g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--lyric').trim() || '#ffd2a6'; const h = g.fillStyle; C2.col = h[0] === '#' ? [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)] : (h.match(/[\d.]+/g) || [255, 210, 166]).slice(0, 3).map(Number); }
    const [cr, cg, cb] = C2.col, rgba = (a) => `rgba(${cr},${cg},${cb},${a.toFixed(3)})`;
    const orr = C2.o.getBoundingClientRect(), F = .6, cell = Math.max(90, H * .145);
    const ox = orr.left - camX * (1 - F), oy = orr.top - camY * (1 - F);       // ambient layer moves slower than the words = depth
    const i0 = Math.floor((-ox - 40) / cell), i1 = Math.ceil((W - ox + 40) / cell), j0 = Math.floor((-oy - 40) / cell), j1 = Math.ceil((H - oy + 40) / cell);
    g.lineWidth = .8;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const p = c2Amb(i, j); if (!p) continue;
      const x = ox + p.x, y = oy + p.y, tw = .55 + .45 * Math.sin(ms / (700 + p.k * 900) + p.ph);
      for (let k = 0; k < 3; k++) {
        if (!p.e[k]) continue; const q = c2Amb(k === 1 ? i : i + 1, k === 0 ? j : j + 1); if (!q) continue;
        g.strokeStyle = rgba(.07 + .09 * (.5 + .5 * Math.sin(ms / 2600 + p.ph * 2)));
        g.beginPath(); g.moveTo(x, y); g.lineTo(ox + q.x, oy + q.y); g.stroke();
      }
      if (p.big) {
        const L = 3 + p.r * 2.2 * tw, w = L * .2; g.fillStyle = rgba(.5 + .3 * tw); g.beginPath();
        g.moveTo(x, y - L); g.quadraticCurveTo(x + w, y - w, x + L, y); g.quadraticCurveTo(x + w, y + w, x, y + L); g.quadraticCurveTo(x - w, y + w, x - L, y); g.quadraticCurveTo(x - w, y - w, x, y - L); g.fill();
      } else { g.fillStyle = rgba(.28 + .4 * tw); g.beginPath(); g.arc(x, y, p.r * (.8 + .3 * tw), 0, 6.283); g.fill(); }
    }
  }
  const pts = [];
  for (const [g, el] of els) {
    if (typeof g !== 'number' || !el._m) continue;
    const m = el._m, o = (el._o || 0) * Math.min(1, (ms - m.arr) / 450); if (o < .03) continue;
    const r = el.getBoundingClientRect();
    pts.push({ m, g, o, cur: !!m.cur, x: r.left + r.width * m.ax, y: r.top + r.height * (m.ay < 0 ? m.ay * .6 + .1 : m.ay) });
  }
  pts.sort((a, b) => a.g - b.g);
  let lines = '', stars = '';
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], age = ms - b.m.arr, p = ease(age / 560);
    const ex = a.x + (b.x - a.x) * p, ey = a.y + (b.y - a.y) * p, o = Math.min(a.o, b.o);
    lines += `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke-width="${b.cur ? 1.5 : 1.05}" style="opacity:${(o * (b.cur ? .85 : .6)).toFixed(2)}"/>`;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 110 && p > .99) for (const f of [.33, .66]) lines += `<circle cx="${(a.x + (b.x - a.x) * f).toFixed(1)}" cy="${(a.y + (b.y - a.y) * f).toFixed(1)}" r="1.2" fill="var(--lyric)" style="opacity:${(o * .5).toFixed(2)}"/>`;
  }
  for (const p of pts) {
    const m = p.m, tw = 1 + .22 * Math.sin(ms / 380 + m.ph);
    if (p.cur) {
      const age = ms - m.arr, pulse = 1 + .12 * Math.sin(ms / 260);
      const L = 8.5 * pulse;
      stars += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(46 * pulse).toFixed(1)}" fill="url(#c2r)"/>`
        + `<rect x="${(p.x - 90).toFixed(1)}" y="${(p.y - .7).toFixed(1)}" width="180" height="1.4" fill="url(#c2f)"/>`
        + `<rect x="${(p.x - .6).toFixed(1)}" y="${(p.y - 40).toFixed(1)}" width="1.2" height="80" fill="url(#c2fv)"/>`;
      for (const d of [0, 380]) { const e = (age - d) / 1100; if (e > 0 && e < 1) stars += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(6 + 44 * ease(e)).toFixed(1)}" fill="none" stroke="#ff3b30" stroke-width="1.2" opacity="${((1 - e) * .55).toFixed(2)}"/>`; }
      stars += `<path d="${sparkle(p.x, p.y, L, .2)}" fill="#ff3b30" style="filter:drop-shadow(0 0 7px #ff2a2a) drop-shadow(0 0 2px #ffb0a0)"/><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="1.8" fill="#fff"/>`;
    } else {
      const L = m.sz * tw;
      stars += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(L * 3.6).toFixed(1)}" fill="url(#c2h)" opacity="${p.o.toFixed(2)}"/>`;
      stars += m.dot
        ? `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${(L * .42).toFixed(1)}" fill="var(--lyric)" opacity="${(p.o * .9).toFixed(2)}"/>`
        : `<path d="${sparkle(p.x, p.y, L * 1.5)}" fill="var(--lyric)" opacity="${(p.o * (.8 + .2 * Math.sin(ms / 520 + m.ph))).toFixed(2)}"/>`;
    }
  }
  svg.innerHTML = C2DEFS + `<g stroke="var(--lyric)" stroke-linecap="round" style="filter:drop-shadow(0 0 calc(2px * var(--g)) var(--glowc))">${lines}</g>` + stars;
}

// spotlight halo that glides to the current word / line
const HALO = { x: innerWidth / 2, y: innerHeight * .46, s: 1, o: 0 };
function updateCaption(li, started) {                               // small translated line under the lyrics
  const c = $('#caption'); if (!c) return;
  const txt = started && P.tr && S.translate !== 'off' ? (P.tr[li] || '') : '';
  if (txt === updateCaption.last) return;
  updateCaption.last = txt; c.style.opacity = 0;
  clearTimeout(updateCaption.h); updateCaption.h = setTimeout(() => { c.textContent = txt; c.style.opacity = txt ? 1 : 0; }, 220);
}
function updateGap(t) {                                             // instrumental break / long intro: breathing dots count down to the next line
  const g = $('#gap'); if (!g) return;
  let on = false, p = 0;
  if (P.lines.length && P.words.length) {
    const wi = Math.max(-1, curIndex(P.words, t, (w) => w.t));
    const nextLine = wi < 0 ? P.lines[0] : P.lines[(P.words[wi].line) + 1];
    let from = 0;
    if (wi >= 0) { const cl = P.lines[P.words[wi].line], lw = cl.words[cl.words.length - 1]; from = lw.t + 2.8; }
    if (nextLine && nextLine.t - from >= 4 && t >= from && t < nextLine.t - .05) { on = true; p = (t - from) / (nextLine.t - from); }
  }
  if (on !== updateGap.on) { updateGap.on = on; g.classList.toggle('on', on); document.body.classList.toggle('gapon', on); }
  if (on) g.style.setProperty('--p', p.toFixed(3));
}
function fxFocus(m, started, wi, li, wordy) {                     // tell the effects layer where the action is
  if (!window.Fx) return;
  Fx.set(m, S.motion);
  if (S.showLyrics === false) { Fx.focus(innerWidth / 2, innerHeight * .46, -1); return; }
  if (!started) { Fx.focus(innerWidth / 2, innerHeight * .46, -1); return; }
  let x = innerWidth / 2, y = innerHeight * .46;
  if (wordy) { const el = els.get(wi); if (el) { const r = el.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; } }
  else if (m === 'branch') { x = (15 + (li % 3) * 3.2) / 100 * innerWidth; }
  else { const el = els.get(li), k = el && el.querySelector('.k.now'); if (k) { const r = k.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; } else if (el) { const r = el.getBoundingClientRect(); x = r.left + r.width / 2; y = r.top + r.height / 2; } }
  Fx.focus(x, y, wordy || m !== 'branch' ? wi : li);
}
const PAR = { x: 0, y: 0, tx: 0, ty: 0 };
addEventListener('mousemove', (e) => { PAR.tx = e.clientX / innerWidth - .5; PAR.ty = e.clientY / innerHeight - .5; });
function parallax() {                                              // the whole lyric layer drifts gently with the mouse (+ a slow breathing sway)
  const k = S.motion === 'off' ? 0 : S.motion === 'gentle' ? .5 : 1, t = performance.now() / 1000;
  PAR.x += (PAR.tx - PAR.x) * .05; PAR.y += (PAR.ty - PAR.y) * .05;
  const bp = window.Atmo ? Atmo.pulse() : 0;
  if (mode() === 'const2') { stage.style.translate = ''; return; }
  stage.style.translate = `${(-PAR.x * innerWidth * .014 * k + Math.sin(t * .35) * innerWidth * .003 * k).toFixed(2)}px ${(-PAR.y * innerHeight * .016 * k + Math.cos(t * .29) * innerHeight * .004 * k).toFixed(2)}px`;
}
function updateHalo(el) {
  const h = $('#halo'); if (!h) return;
  if (el) {
    const r = el.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const ts = clamp(Math.max(r.width, r.height * 2.2) / (innerHeight * .55) + .85, 1, 3.4);
    HALO.x += (cx - HALO.x) * .12; HALO.y += (cy - HALO.y) * .12; HALO.s += (ts - HALO.s) * .08; HALO.o += (1 - HALO.o) * .07;
  } else HALO.o += (0 - HALO.o) * .08;
  const bp = window.Atmo ? Atmo.pulse() : 0;
  h.style.transform = `translate(${HALO.x.toFixed(1)}px,${HALO.y.toFixed(1)}px) scale(${(HALO.s * (1 + bp * .1)).toFixed(3)})`; h.style.opacity = Math.min(1, HALO.o * (1 + bp * .6)).toFixed(3);
}

// ───────── main loop ─────────
function frame() {
  parallax();
  const t = now();
  updateGap(t);
  const m = mode();
  if (P.words.length) {
    const wi = Math.max(0, curIndex(P.words, t, (w) => w.t));
    const li = P.words[wi] ? P.words[wi].line : 0;
    const started = P.words[0] && t >= P.words[0].t - 1.5;
    if (m === 'const2') {
      const w = P.words[wi], nextSame = P.words[wi + 1] && P.words[wi + 1].line === li;
      const hide = !started || (!nextSame && t - w.t > 3.4);               // line finished: let the constellation fade
      const key = hide ? -1 : wi;
      if (key !== lastWord || m !== frame.m) { lastWord = key; renderConst2(key); }
      drawConst2();
    } else if (m === 'fish' || m === 'ship' || m === 'web' || m === 'const') {
      if (wi !== lastWord || m !== frame.m) { lastWord = wi; renderWords(m, started ? wi : -1); }
    } else {
      if (wi !== lastWord || li !== lastLine || m !== frame.m) { lastWord = wi; lastLine = li; renderLines(m, started ? li : -1, started ? wi : -1); }
    }
    frame.m = m;
    if (m === 'const') drawConst(started ? wi : -1);
    const wordy = m === 'fish' || m === 'ship' || m === 'web' || m === 'const' || m === 'const2';
    updateHalo(started ? (wordy ? els.get(wi) : els.get(li)) : null);
    fxFocus(m, started, wi, li, wordy);
    updateCaption(li, started);
  } else if (!els.has('msg')) {
    const e = document.createElement('div'); e.className = 'w'; e.style.fontSize = '5vh'; e.style.color = 'var(--lyric)';
    e.style.transform = 'translate(-50%,-50%)'; e.textContent = P.track ? '♪  No lyrics found for this track' : '♪';
    stage.append(e); els.set('msg', e);
  }
  if (P.demo && P.playing && t > DEMO.duration + 2) { P.pos = 0; P.at = performance.now(); }
  requestAnimationFrame(frame);
}

// ───────── colors / settings ─────────
function dominant(img) {
  const c = document.createElement('canvas'); c.width = c.height = 24;
  const g = c.getContext('2d', { willReadFrequently: true });
  try { g.drawImage(img, 0, 0, 24, 24); } catch (_) { return null; }
  const d = g.getImageData(0, 0, 24, 24).data;
  let r = 0, gg = 0, b = 0, wsum = 0;
  for (let i = 0; i < d.length; i += 4) {
    const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
    const w = (mx - mn) / 255 * (mx / 255) + .02;
    r += d[i] * w; gg += d[i + 1] * w; b += d[i + 2] * w; wsum += w;
  }
  return [r / wsum, gg / wsum, b / wsum];
}
function toHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let h = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn; s = l > .5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60;
  }
  return [h, s, l];
}
const hsl = (h, s, l) => `hsl(${h.toFixed(0)} ${(s * 100).toFixed(0)}% ${(l * 100).toFixed(0)}%)`;
function syncColors(img) {
  const rgb = dominant(img); if (!rgb) return;
  const [h, s] = toHsl(rgb), ss = clamp(s, .45, .95);
  autoColors = { lyric: hsl(h, ss, .78), highlight: hsl(h, clamp(s * .3, .05, .25), .97), secondary: hsl(h, ss, .6) };
  applyColors();
  if (window.Lights) window.Lights.setAuto(h, s);
}
function applyColors() {
  const c = S.autoSync && autoColors ? autoColors : S.colors;
  const r = document.documentElement.style;
  r.setProperty('--lyric', c.lyric); r.setProperty('--hi', c.highlight); r.setProperty('--sec', c.secondary);
  if (window.Atmo) Atmo.config({ lyric: c.lyric, sec: c.secondary });
}
function applySettings() {
  const r = document.documentElement.style;
  r.setProperty('--font', FONT_STACKS[S.font] || FONT_STACKS['SF Pro']);
  r.setProperty('--size', S.size);
  document.body.classList.toggle('dim', !!S.dim);
  document.body.classList.toggle('noart', !S.showArt);
  const GLOW = { off: 0, soft: .55, medium: 1, strong: 1.8, neon: 3 };
  const GLOWC = { accent: 'var(--sec)', lyric: 'var(--lyric)', white: '#ffffff', red: '#ff2a2a', cyan: '#4de1ff', violet: '#a16bff' };
  r.setProperty('--g', GLOW[S.glow] === undefined ? 1 : GLOW[S.glow]);
  document.documentElement.classList.toggle('glow-rainbow', S.glowColor === 'rainbow');
  if (S.glowColor !== 'rainbow') r.setProperty('--glowc', GLOWC[S.glowColor] || GLOWC.accent);
  document.body.classList.toggle('nohalo', S.halo === false);
  document.body.classList.toggle('nolyrics', S.showLyrics === false);
  document.body.classList.toggle('motion-off', S.motion === 'off');
  const bg = Atmo.resolve(S.background, S.style);
  document.body.classList.toggle('bgcustom', bg !== 'art');
  Atmo.config({ bg, motion: S.motion || 'full', reactive: S.reactive !== false });
  window.__musicReactive = hasApi && !PREVIEW && S.reactive !== false;
  window.__wantAudio = hasApi && !PREVIEW && S.autoSyncAudio !== false;
  document.body.classList.toggle('noicons', S.hideIcons === true);
  $('#b-dim').classList.toggle('off', !S.dim); $('#b-art').classList.toggle('off', !S.showArt);
  $('#b-icons').classList.toggle('off', S.hideIcons === true);
  applyColors();
  if (styleKey() !== applySettings.style || S.hideIcons !== applySettings.hide) {
    applySettings.style = styleKey(); applySettings.hide = S.hideIcons; clearStage();
  } else clearStageIfSize();
}
function clearStageIfSize() { if (applySettings.size !== S.size || applySettings.font !== S.font) { applySettings.size = S.size; applySettings.font = S.font; lastWord = lastLine = -2; } }

// ───────── state from main process ─────────
function setArt(src) {
  const img = $('#art');
  img.onload = () => syncColors(img);
  img.crossOrigin = 'anonymous'; img.src = src || '';
}
api.onSettings((s) => {
  S = { ...S, ...s, colors: { ...S.colors, ...(s.colors || {}) } }; applySettings();
  if (window.Lights && s.lights) { S.lights = s.lights; window.Lights.apply(s.lights); $('#b-lights').classList.toggle('off', !s.lights.on); }
});
api.onState((st) => {
  if (!st || !st.track) { startDemo(); return; }
  P.demo = false; document.body.classList.remove('demo');
  const t = st.track;
  const sameTrack = t.key === P.key, expected = P.pos + (performance.now() - P.at) / 1000;
  const keepClock = sameTrack && st.playing && P.playing && Math.abs(st.position - expected) < 0.45;   // ignore poll jitter
  P.playing = st.playing; if (!keepClock) { P.pos = st.position; P.at = performance.now(); }
  if (t.key !== P.key) { document.body.classList.add('songswap'); setTimeout(() => document.body.classList.remove('songswap'), 1900); P.key = t.key; P.track = t; setLyrics(null, 0); P.tr = null; P.trRev = null; P.lyricsSet = false; P.lyricsRev = null; P.lyricsSynced = false; setArt(t.artwork); P.artSet = !!t.artwork; }
  P.track = t;
  if (t.artwork && !P.artSet) { setArt(t.artwork); P.artSet = true; }
  if (t.lyrics && t.lyrics.lines && t.lyrics.lines.length && t.lyrics.rev !== P.lyricsRev) { P.lyricsRev = t.lyrics.rev; P.lyricsSet = true; setLyrics(t.lyrics, t.duration); P.lyricsSynced = !!t.lyrics.synced; }
  if (t.translation && t.translation.rev !== P.trRev) { P.trRev = t.translation.rev; P.tr = t.translation.lines; }
  else if (!t.translation && P.tr) { P.tr = null; P.trRev = null; }
  setPlayIcon();
});
function startDemo() {
  if (P.demo) return;
  P.demo = true; P.key = 'demo'; P.track = DEMO; P.playing = true; P.pos = 0; P.at = performance.now();
  document.body.classList.add('demo');
  setArt(demoArt()); setLyrics({ synced: true, lines: DEMO.lines }, DEMO.duration); setPlayIcon();
}
function setPlayIcon() {
  $('#i-pause').style.display = P.playing ? '' : 'none';
  $('#i-play').style.display = P.playing ? 'none' : '';
}

// ───────── controls ─────────
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 1400);
}
const cmd = (c) => { if (P.demo) { if (c === 'toggle') { P.pos = now() - (S.offset || 0); P.playing = !P.playing; P.at = performance.now(); setPlayIcon(); } if (c === 'prev' || c === 'next') { P.pos = 0; P.at = performance.now(); } } else api.cmd(c); };
$('#b-prev').onclick = () => cmd('prev');
$('#b-next').onclick = () => cmd('next');
$('#b-play').onclick = () => cmd('toggle');
$('#b-repeat').onclick = () => { cmd('repeat'); toast('Repeat toggled'); };
$('#b-settings').onclick = () => api.settingsMenu();
$('#b-dim').onclick = () => api.set('dim', !S.dim) || (!hasApi && (S.dim = !S.dim, applySettings()));
$('#b-art').onclick = () => api.set('showArt', !S.showArt) || (!hasApi && (S.showArt = !S.showArt, applySettings()));
$('#b-lights').onclick = () => {
  const on = !(S.lights ? S.lights.on : true);
  if (hasApi) api.lights({ on }); else { S.lights = { ...(S.lights || {}), on }; window.Lights.apply({ on }); $('#b-lights').classList.toggle('off', !on); }
  toast(on ? 'Edge lights on' : 'Edge lights off');
};
$('#b-lights').oncontextmenu = (e) => { e.preventDefault(); api.openLights(); };
$('#b-icons').onclick = () => { S.hideIcons = !S.hideIcons; applySettings(); toast(S.hideIcons ? 'Word icons off' : 'Word icons on'); };
$('#b-full').onclick = () => { api.set('fullscreen', !S.fullscreen); if (!hasApi) S.fullscreen = !S.fullscreen; toast(S.fullscreen ? 'Windowed' : 'Fullscreen'); };
function nudge(d) {                                               // lyric timing, remembered for THIS song (every song's recording can differ)
  const o = +(songOffset() + d).toFixed(2);
  S.songOffsets = { ...(S.songOffsets || {}), [songId()]: o };
  if (!o) delete S.songOffsets[songId()];
  api.set('songOffsets', S.songOffsets);
  toast(`This song's lyrics ${o > 0 ? '+' : ''}${o}s${o ? ' — remembered' : ' (reset)'}`);
}
$('#b-sync').onclick = (e) => nudge(e.shiftKey ? -.25 : .25);
$('#b-sync').title = 'Lyric timing for this song, remembered (click +0.25s, ⇧-click −0.25s; keys [ ] fine-tune, \\ resets)';
addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); cmd('toggle'); }
  else if (e.key === 'ArrowRight') cmd('next'); else if (e.key === 'ArrowLeft') cmd('prev');
  else if (e.key === 'Escape') api.hide();
  else if (e.key === 'l' || e.key === 'L') { if (!e.metaKey && !e.ctrlKey && !e.altKey) api.set('showLyrics', S.showLyrics === false); }
  else if (e.key === '[') nudge(-.1); else if (e.key === ']') nudge(.1); else if (e.key === '\\') nudge(-songOffset());
});
let idleT; const wake = () => { document.body.classList.add('active'); document.body.classList.remove('idle'); clearTimeout(idleT);
  idleT = setTimeout(() => { document.body.classList.remove('active'); document.body.classList.add('idle'); }, 3500); };
addEventListener('mousemove', wake); wake();
addEventListener('resize', () => { lastWord = lastLine = -2; });
if (PREVIEW) {                                                  // live preview in the settings window: demo lyrics, no controls, no audio
  document.body.classList.add('preview');
  addEventListener('message', (e) => { const d = e.data; if (d && d.lyrikPreview) { S = { ...S, ...d.lyrikPreview, colors: { ...S.colors, ...(d.lyrikPreview.colors || {}) } }; applySettings(); } });
  if (window.Lights) window.Lights.apply({ on: false });
}

window.__lyrik = { setLyrics: (l, d) => setLyrics(l, d), P: () => P, setBg: (b) => { S.background = b; applySettings(); }, setStyle: (s) => { S.style = s; applySettings(); }, S: () => S, seek: (t) => { P.pos = t; P.at = performance.now(); } };
api.ready();
applySettings();
setTimeout(() => { if (!P.track) startDemo(); }, 1200);
requestAnimationFrame(frame);


// ───────── lyric card: save / copy the current line as a styled image ─────────
async function lyricCard() {
  const t = now(), wi = Math.max(0, curIndex(P.words, t, (w) => w.t)), li = P.words[wi] ? P.words[wi].line : 0;
  const line = P.lines[li]; if (!line) return toast('Nothing to save yet');
  const W = 1600, H = 900, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const cover = (src, blur) => { const w = src.width || src.naturalWidth, h = src.height || src.naturalHeight; if (!w) return; const k = Math.max(W / w, H / h); g.save(); if (blur) g.filter = 'blur(' + blur + 'px) saturate(1.2)'; g.drawImage(src, (W - w * k) / 2, (H - h * k) / 2, w * k, h * k); g.restore(); };
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  try { if (document.body.classList.contains('bgcustom')) cover($('#atmo')); else cover($('#art'), 36); } catch (_) {}
  const sh = g.createRadialGradient(W / 2, H / 2, H * .2, W / 2, H / 2, H * .95); sh.addColorStop(0, 'rgba(0,0,0,.2)'); sh.addColorStop(1, 'rgba(0,0,0,.65)'); g.fillStyle = sh; g.fillRect(0, 0, W, H);
  const cs = getComputedStyle(document.documentElement), hi = cs.getPropertyValue('--hi').trim() || '#fff', sec = cs.getPropertyValue('--sec').trim() || '#ff944d';
  const font = cs.getPropertyValue('--font').trim() || 'sans-serif';
  let fs = 96; const words = line.text.split(/\s+/), maxW = W * .78; let rows;
  for (;; fs -= 4) {
    g.font = `800 ${fs}px ${font}`; rows = []; let cur = '';
    for (const w of words) { const tt = cur ? cur + ' ' + w : w; if (g.measureText(tt).width > maxW && cur) { rows.push(cur); cur = w; } else cur = tt; }
    rows.push(cur); if (rows.length * fs * 1.2 < H * .55 || fs <= 40) break;
  }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = hi; g.shadowColor = sec; g.shadowBlur = 40;
  const y0 = H / 2 - (rows.length - 1) * fs * .6; rows.forEach((r, i) => g.fillText(r, W / 2, y0 + i * fs * 1.2)); g.shadowBlur = 0;
  const tr = P.track && P.track.title ? `${P.track.title}${P.track.artist ? ' — ' + P.track.artist : ''}` : '';
  g.font = `600 30px ${font}`; g.fillStyle = 'rgba(255,255,255,.7)'; if (tr) g.fillText(tr, W / 2, H - 70);
  g.fillStyle = sec; g.fillRect(W / 2 - 40, H - 118, 80, 4);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  let copied = false;
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); copied = true; } catch (_) {}
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `lyrik-${(P.track && P.track.title || 'lyric').replace(/[^\w]+/g, '-')}.png`; document.body.append(a); a.click(); a.remove();
  toast(copied ? 'Lyric card copied + saved' : 'Lyric card saved');
}
$('#b-card').onclick = lyricCard;

// ───────── dim when idle for a long time (night-friendly, easier on the screen) ─────────
if (!PREVIEW) {
  let sleepT; const rest = () => { document.body.classList.remove('sleep'); clearTimeout(sleepT); sleepT = setTimeout(() => document.body.classList.add('sleep'), 240000); };
  ['mousemove', 'keydown', 'pointerdown'].forEach((e) => addEventListener(e, rest)); rest();
}

})();
