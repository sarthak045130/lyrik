// Per-style living effects, drawn on #fx (between the background and the lyrics). Purely additive.
//   ship → rolling sea + spray     fish → lens ripples + orbiting motes   visual → rising sparkles + bursts
//   code → falling glyph rain       branch → embers + drifting leaves       web → live network that reacts to the mouse
//   const → twinkle dust + shooting stars + star trail        everything → click bursts + soft cursor glow
(() => {
'use strict';
const cv = document.getElementById('fx'); if (!cv) return;
const ctx = cv.getContext('2d');
const F = { mode: '', motion: 'full', W: 0, H: 0, dpr: 1, t: 0, last: performance.now(), mx: -1, my: -1, key: null, fx: 0, fy: 0, pp: 0, beatCd: 0, cols: null, nodes: null, dust: null, shoot: 0 };
const P = [];                                           // particles
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let C = { sec: [255, 148, 77], lyric: [255, 210, 166], glow: [255, 148, 77], cAt: 0 };

function parse(str, fb) {
  try { ctx.fillStyle = '#000'; ctx.fillStyle = str; const h = ctx.fillStyle; if (h[0] === '#') return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; const m = h.match(/[\d.]+/g); if (m && m.length >= 3) return [+m[0], +m[1], +m[2]]; } catch (_) {}
  return fb;
}
function colors() {
  const cs = getComputedStyle(document.documentElement);
  C.sec = parse(cs.getPropertyValue('--sec').trim() || '#ff944d', C.sec);
  C.lyric = parse(cs.getPropertyValue('--lyric').trim() || '#ffd2a6', C.lyric);
  C.glow = parse(cs.getPropertyValue('--glowc').trim() || '#ff944d', C.glow);
}
const rgba = (c, a) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a, 0, 1).toFixed(3)})`;
const density = () => F.motion === 'gentle' ? .5 : 1;
const pulse = () => (window.Atmo && Atmo.pulse) ? Atmo.pulse() : 0;

function resize() {
  F.dpr = Math.min(2, window.devicePixelRatio || 1); F.W = innerWidth; F.H = innerHeight;
  cv.width = F.W * F.dpr; cv.height = F.H * F.dpr; cv.style.width = F.W + 'px'; cv.style.height = F.H + 'px';
  F.cols = F.nodes = F.dust = null;
}
addEventListener('resize', resize); resize();

// ───────── particles ─────────
function add(p) { if (P.length < 600) P.push(Object.assign({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, r: 2, kind: 'dot', c: C.glow, a: 1, g: 0, rot: 0, vr: 0, sw: 0 }, p)); }
function ring(x, y, c, size, dur) { add({ kind: 'ring', x, y, r: 6, vr: size / (dur || 1), max: dur || 1, c: c || C.glow, a: .6 }); }
function burst(x, y, n, speed, c, kind) {
  n = Math.round(n * density());
  for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), s = rnd(.3, 1) * speed; add({ kind: kind || 'dot', x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, max: rnd(.7, 1.6), r: rnd(1.2, 3.2), c: c || C.lyric, g: 40, a: 1 }); }
}

// ───────── interaction ─────────
addEventListener('mousemove', (e) => {
  F.mx = e.clientX; F.my = e.clientY;
  if (F.motion === 'off' || document.body.classList.contains('preview')) return;
});
addEventListener('pointerdown', (e) => {
  if (F.motion === 'off' || document.body.classList.contains('preview')) return;
  if (e.target.closest && e.target.closest('#controls')) return;
  ring(e.clientX, e.clientY, C.glow, 150, .9); burst(e.clientX, e.clientY, 22, 190, C.lyric);
  if (F.mode === 'web' && F.nodes) F.nodes.forEach((n) => { const d = Math.hypot(n.x - e.clientX, n.y - e.clientY); if (d < 300) { n.vx += (n.x - e.clientX) / d * 90; n.vy += (n.y - e.clientY) / d * 90; n.b = 1; } });
});

// ───────── API used by app.js ─────────
// set(mode, motion): current style mode (ship|fish|visual|code|branch|web|const|const2) and motion setting
// focus(x,y,key): where the current word is; a changed key = a new word
window.Fx = {
  set(mode, motion) { if (mode !== F.mode) { F.mode = mode; P.length = 0; F.cols = F.nodes = F.dust = null; } F.motion = motion || 'full'; },
  focus(x, y, key) {
    F.fx += (x - F.fx) * .5; F.fy += (y - F.fy) * .5;
    if (key === F.key) return;
    const first = F.key === null; F.key = key; F.fx = x; F.fy = y;
    if (first || key === -1 || F.motion === 'off') return;
  },
};
function wordHit(x, y) {
  const m = F.mode;
  if (m === 'fish') { ring(x, y, C.glow, innerHeight * .5, 1.5); ring(x, y, C.lyric, innerHeight * .32, 1.1); }
  else if (m === 'visual') burst(x, y, 9, 110, C.lyric, 'star');
  else if (m === 'code') { for (let i = 0; i < 6 * density(); i++) add({ kind: 'glyph', x: x + rnd(-30, 30), y, vx: rnd(-10, 10), vy: rnd(-70, -20), max: 1.1, r: rnd(11, 16), ch: '{}[]<>/=+*#$%&01'[Math.floor(rnd(0, 16))], c: C.sec, a: .8 }); }
  else if (m === 'branch') burst(x, y, 12, 90, C.sec);
  else if (m === 'web') { ring(x, y, C.glow, innerHeight * .4, 1.3); if (F.nodes) F.nodes.forEach((n) => { if (Math.hypot(n.x - x, n.y - y) < innerHeight * .5) n.b = 1; }); }
  else if (m === 'const') { burst(x, y, 7, 80, C.lyric, 'star'); ring(x, y, C.sec, 90, .9); }
  else if (m === 'ship') burst(x, y + 10, 6, 70, C.lyric);
}

// ───────── per-mode drawing ─────────
function glowDot(x, y, r, c, a) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
  g.addColorStop(0, rgba(c, a)); g.addColorStop(.25, rgba(c, a * .35)); g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r * 4, 0, 6.283); ctx.fill();
}
function starShape(x, y, r, rot, c, a) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = rgba(c, a);
  ctx.beginPath(); const w = r * .2;
  ctx.moveTo(0, -r); ctx.quadraticCurveTo(w, -w, r, 0); ctx.quadraticCurveTo(w, w, 0, r); ctx.quadraticCurveTo(-w, w, -r, 0); ctx.quadraticCurveTo(-w, -w, 0, -r); ctx.fill(); ctx.restore();
}

function ship(dt, pl) {                                          // layered rolling sea at the bottom + sun-glint
  const W = F.W, H = F.H, base = H * .86, t = F.t;
  const layers = [[.1, 1.1, .5, .16, C.sec], [.06, 1.7, 1.1, .2, C.glow], [.045, 2.3, 2.2, .26, C.lyric]];
  layers.forEach(([amp, fr, sp, al, c], k) => {
    ctx.beginPath(); ctx.moveTo(0, H);
    const A = H * amp * (1 + pl * .5) * (F.motion === 'gentle' ? .6 : 1);
    for (let x = 0; x <= W; x += 14) {
      const y = base + k * H * .035 + Math.sin(x / W * fr * 6.283 + t * sp) * A * .5 + Math.sin(x / W * fr * 11 + t * sp * 1.7 + k) * A * .22;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H); ctx.closePath();
    const g = ctx.createLinearGradient(0, base - A, 0, H); g.addColorStop(0, rgba(c, al * (1 + pl * .6))); g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g; ctx.fill();
  });
  if (Math.random() < dt * 5 * density()) add({ kind: 'dot', x: rnd(0, W), y: base + rnd(0, H * .08), vx: rnd(-20, 20), vy: rnd(-60, -20), max: rnd(.8, 1.5), r: rnd(1, 2.4), c: C.lyric, g: 60, a: .7 });
  if (F.beat) { for (let i = 0; i < 8 * density(); i++) add({ kind: 'dot', x: rnd(0, W), y: base, vx: rnd(-30, 30), vy: rnd(-160, -70), max: 1.2, r: rnd(1.4, 3), c: C.lyric, g: 260, a: .85 }); }
}

function fish(dt, pl) {                                          // motes orbiting the focus word like a lens
  if (!F.dust) F.dust = Array.from({ length: 46 }, () => ({ a: rnd(0, 6.283), r: rnd(.12, .62), s: rnd(.05, .22) * (Math.random() < .5 ? -1 : 1), z: rnd(.4, 1.4), p: rnd(0, 6.28) }));
  const cx = F.W / 2, cy = F.H * .46, R = F.H;
  for (const d of F.dust) {
    d.a += d.s * dt * (1 + pl * .8);
    const rr = d.r * R * (1 + Math.sin(F.t * .7 + d.p) * .05 + pl * .04);
    const x = cx + Math.cos(d.a) * rr * 1.5 + (F.fx - cx) * .12, y = cy + Math.sin(d.a) * rr * .72 + (F.fy - cy) * .12;
    glowDot(x, y, d.z * 1.6, d.z > 1 ? C.glow : C.lyric, .4 + Math.sin(F.t * 2 + d.p) * .2 + pl * .25);
  }
}

function visual(dt, pl) {                                        // rising sparkles
  if (Math.random() < dt * 7 * density()) add({ kind: 'star', x: rnd(0, F.W), y: F.H + 10, vx: rnd(-12, 12), vy: rnd(-70, -28), max: rnd(5, 9), r: rnd(2, 5.5), c: Math.random() < .5 ? C.lyric : C.glow, a: .55, sw: rnd(8, 26), rot: rnd(0, 3), vr: rnd(-.6, .6) });
  if (F.beat) burst(F.fx, F.fy, 7, 140, C.glow, 'star');
}

function code(dt, pl) {                                          // falling glyph columns
  const fs = Math.max(12, F.H * .02), n = Math.ceil(F.W / (fs * 1.1));
  if (!F.cols || F.cols.length !== n) F.cols = Array.from({ length: n }, () => ({ y: rnd(-F.H, 0), v: rnd(.35, 1.1), l: Math.floor(rnd(6, 18)), seed: rnd(0, 99) }));
  ctx.font = `${fs}px "SF Mono",Menlo,monospace`; ctx.textAlign = 'center';
  const G = '01{}[]<>/=+*#$%&;:()'.split('');
  F.cols.forEach((c, i) => {
    c.y += c.v * F.H * .16 * dt * (1 + pl * 1.2) * (F.motion === 'gentle' ? .6 : 1);
    if (c.y - c.l * fs > F.H) { c.y = rnd(-F.H * .4, 0); c.v = rnd(.35, 1.1); c.l = Math.floor(rnd(6, 18)); }
    const x = (i + .5) * fs * 1.1, edge = clamp(Math.abs(x - F.W / 2) / (F.W / 2), 0, 1);
    for (let k = 0; k < c.l; k++) {
      const y = c.y - k * fs; if (y < -fs || y > F.H + fs) continue;
      const a = (1 - k / c.l) * (.04 + edge * edge * .22 + pl * .05);
      ctx.fillStyle = rgba(k === 0 ? C.lyric : C.sec, k === 0 ? a * 2 : a);
      ctx.fillText(G[Math.floor((c.seed * 31 + i * 7 + k * 13 + Math.floor(F.t * (k === 0 ? 9 : 1.2))) % G.length)], x, y);
    }
  });
  ctx.textAlign = 'start';
}

function branch(dt, pl) {                                        // embers from the current node + drifting leaves
  if (Math.random() < dt * 5 * density()) add({ kind: 'dot', x: F.fx + rnd(-10, 10), y: F.fy + rnd(-6, 6), vx: rnd(-14, 14), vy: rnd(-60, -25), max: rnd(1.4, 2.6), r: rnd(1.2, 3), c: C.sec, g: -8, a: .9 });
  if (Math.random() < dt * 1.4 * density()) add({ kind: 'leaf', x: rnd(-40, F.W * .6), y: -20, vx: rnd(20, 55), vy: rnd(25, 55), max: 14, r: rnd(5, 10), c: C.lyric, a: .35, rot: rnd(0, 6), vr: rnd(-1.4, 1.4), sw: rnd(10, 30) });
  if (F.beat) burst(F.fx, F.fy, 8, 120, C.sec);
}

function web(dt, pl) {                                           // drifting network; nodes link up, flee/join the mouse, pulse on words
  const N = Math.round(46 * density());
  if (!F.nodes || F.nodes.length !== N) F.nodes = Array.from({ length: N }, () => ({ x: rnd(0, F.W), y: rnd(0, F.H), vx: rnd(-14, 14), vy: rnd(-14, 14), b: 0, r: rnd(1.2, 2.8) }));
  const L = F.H * .2, m = F.mx >= 0 ? { x: F.mx, y: F.my } : null;
  for (const n of F.nodes) {
    n.x += n.vx * dt; n.y += n.vy * dt; n.b = Math.max(0, n.b - dt * .6);
    n.vx *= .995; n.vy *= .995; if (Math.abs(n.vx) + Math.abs(n.vy) < 8) { n.vx += rnd(-3, 3); n.vy += rnd(-3, 3); }
    if (n.x < -20) n.x = F.W + 20; if (n.x > F.W + 20) n.x = -20; if (n.y < -20) n.y = F.H + 20; if (n.y > F.H + 20) n.y = -20;
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < F.nodes.length; i++) {
    const a = F.nodes[i];
    for (let j = i + 1; j < F.nodes.length; j++) {
      const b = F.nodes[j], d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < L) { ctx.strokeStyle = rgba(C.lyric, (1 - d / L) * (.16 + pl * .22 + Math.max(a.b, b.b) * .35)); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
    }
    if (m) { const d = Math.hypot(a.x - m.x, a.y - m.y); if (d < L * 1.3) { ctx.strokeStyle = rgba(C.glow, (1 - d / (L * 1.3)) * .45); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(m.x, m.y); ctx.stroke(); } }
    glowDot(a.x, a.y, a.r + a.b * 2.5 + pl * .8, a.b > .2 ? C.glow : C.lyric, .35 + a.b * .6);
  }
}

function constel(dt, pl) {                                       // twinkling dust, shooting stars, a trail behind the current star
  if (!F.dust) F.dust = Array.from({ length: Math.round(70 * density()) }, () => ({ x: rnd(0, F.W), y: rnd(0, F.H), z: rnd(.3, 1), p: rnd(0, 6.28), s: rnd(.6, 2.2) }));
  const mx = F.mx >= 0 ? (F.mx / F.W - .5) : 0, my = F.my >= 0 ? (F.my / F.H - .5) : 0;
  for (const d of F.dust) {
    const x = ((d.x + F.t * 3 * d.z - mx * 40 * d.z) % F.W + F.W) % F.W, y = d.y - my * 26 * d.z, tw = .5 + .5 * Math.sin(F.t * d.s + d.p);
    starShape(x, y, 1.5 + d.z * 2.6 * (.6 + tw * .6), 0, d.z > .75 ? C.glow : C.lyric, .2 + tw * .55 * d.z + pl * .15);
  }
  F.shoot -= dt;
  if (F.shoot <= 0) {
    F.shoot = rnd(4, 9); const a = rnd(.3, .9), sp = rnd(520, 800), x = rnd(0, F.W * .8), y = rnd(0, F.H * .4);
    add({ kind: 'streak', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, max: .9, r: rnd(90, 160), c: C.lyric, a: .9 });
  }
  if (Math.random() < dt * 9 * density() && F.key !== null && F.key !== -1) add({ kind: 'star', x: F.fx + rnd(-8, 8), y: F.fy + rnd(-8, 8), vx: rnd(-25, 25), vy: rnd(-25, 25), max: rnd(.8, 1.6), r: rnd(2, 4), c: C.glow, a: .8, rot: rnd(0, 3), vr: rnd(-1, 1) });
}

function updateParticles(dt) {
  for (let i = P.length - 1; i >= 0; i--) {
    const p = P[i]; p.life += dt;
    if (p.life >= p.max) { P.splice(i, 1); continue; }
    const k = p.life / p.max, fade = 1 - k;
    p.x += p.vx * dt + (p.sw ? Math.sin(p.life * 2 + p.rot) * p.sw * dt : 0); p.y += p.vy * dt; p.vy += p.g * dt; p.rot += p.vr * dt;
    if (p.kind === 'ring') { p.r += p.vr * dt; ctx.strokeStyle = rgba(p.c, p.a * fade * fade); ctx.lineWidth = 2 * fade + .5; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.stroke(); }
    else if (p.kind === 'star') starShape(p.x, p.y, p.r * (1 + .4 * Math.sin(p.life * 6)), p.rot, p.c, p.a * Math.min(1, fade * 2, k * 8));
    else if (p.kind === 'glyph') { ctx.font = `${p.r}px "SF Mono",Menlo,monospace`; ctx.fillStyle = rgba(p.c, p.a * fade); ctx.fillText(p.ch, p.x, p.y); }
    else if (p.kind === 'leaf') { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = rgba(p.c, p.a * Math.min(1, fade * 3, k * 6)); ctx.beginPath(); ctx.ellipse(0, 0, p.r, p.r * .45, 0, 0, 6.283); ctx.fill(); ctx.restore(); }
    else if (p.kind === 'streak') { const sp = Math.hypot(p.vx, p.vy), ux = p.vx / sp, uy = p.vy / sp; const g = ctx.createLinearGradient(p.x, p.y, p.x - ux * p.r, p.y - uy * p.r); g.addColorStop(0, rgba(p.c, p.a * fade)); g.addColorStop(1, rgba(p.c, 0)); ctx.strokeStyle = g; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - ux * p.r, p.y - uy * p.r); ctx.stroke(); }
    else glowDot(p.x, p.y, p.r, p.c, p.a * fade);
  }
}

function loop() {
  const now = performance.now(), dt = Math.min(.05, (now - F.last) / 1000); F.last = now; F.t += dt;
  requestAnimationFrame(loop);
  ctx.setTransform(F.dpr, 0, 0, F.dpr, 0, 0); ctx.clearRect(0, 0, F.W, F.H);
  if (F.motion === 'off' || !F.mode || F.mode === 'const2' || F.mode === 'const') { if (F.motion !== 'off') updateParticles(dt); else P.length = 0; return; }
  if (now - C.cAt > 400) { C.cAt = now; colors(); }
  const pl = pulse();
  F.beatCd -= dt; const rise = pl - F.pp; F.pp = pl;
  F.beat = pl > .5 && rise > .02 && F.beatCd <= 0; if (F.beat) F.beatCd = .35;
  ({ ship, fish, visual, code, branch, web }[F.mode] || (() => {}))(dt, pl);
  updateParticles(dt);
}
requestAnimationFrame(loop);
})();
