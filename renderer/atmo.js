// Atmosphere: live, procedurally drawn backgrounds (no downloads) + floating particles, tinted by the song's colours.
//   Atmo.config({ bg, style, motion, lyric, sec })  ·  Atmo.resolve(bg, style)
(() => {
'use strict';
const cv = document.getElementById('atmo'); const ctx = cv.getContext('2d');
const AUTO = {                         // "Auto": a background that suits each text style
  'Ship': 'sunset', 'Fisheye': 'nebula', 'Fisheye Visual': 'art', 'Visual': 'bokeh',
  'Codestyle': 'grid', 'Codestyle Visual': 'grid', 'Branches': 'aurora', 'Web': 'space',
  'Constellation': 'stars', 'Constellation 2': 'space',
};
const S = { bg: 'art', reactive: true, pulse: 0, mood: .4, live: false, gridPhase: 0, flash: 0, motion: 'full', hue: 25, lyric: [255, 210, 166], sec: [255, 148, 77], W: 0, H: 0, time: 0, last: performance.now(), mx: 0, my: 0, tmx: 0, tmy: 0 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rnd = (a, b) => a + Math.random() * (b - a);
const resolve = (bg, style) => (!bg || bg === 'auto') ? (AUTO[style] || 'art') : bg;

// ───────── colour helpers ─────────
const tmp = document.createElement('canvas').getContext('2d');
function toRgb(css) {
  tmp.fillStyle = '#000'; tmp.fillStyle = css; const v = tmp.fillStyle;
  if (v[0] === '#') return [parseInt(v.slice(1, 3), 16), parseInt(v.slice(3, 5), 16), parseInt(v.slice(5, 7), 16)];
  return (v.match(/[\d.]+/g) || [255, 255, 255]).slice(0, 3).map(Number);
}
function hueOf([r, g, b]) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); if (mx === mn) return 25;
  const d = mx - mn; const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return h * 60;
}
const hsl = (h, s, l, a = 1) => `hsla(${((h % 360) + 360) % 360},${s}%,${l}%,${a})`;

// ───────── cloud texture (tileable fbm noise), recoloured on demand ─────────
const mask = (() => {
  const N = 256, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), img = g.createImageData(N, N);
  let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const oct = []; for (let o = 0; o < 4; o++) { const n = 3 << o, lat = new Float32Array(n * n); for (let i = 0; i < lat.length; i++) lat[i] = rand(); oct.push({ n, lat }); }
  const sm = (t) => t * t * (3 - 2 * t);
  const sample = ({ n, lat }, x, y) => {
    const fx = x * n, fy = y * n, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = sm(fx - x0), ty = sm(fy - y0);
    const a = lat[(y0 % n) * n + (x0 % n)], b = lat[(y0 % n) * n + ((x0 + 1) % n)], c2 = lat[((y0 + 1) % n) * n + (x0 % n)], d = lat[((y0 + 1) % n) * n + ((x0 + 1) % n)];
    return a + (b - a) * tx + (c2 - a) * ty + (a - b - c2 + d) * tx * ty;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let v = 0, amp = .5, tot = 0;
    for (const o of oct) { v += sample(o, x / N, y / N) * amp; tot += amp; amp *= .56; }
    v /= tot; let a = clamp((v - .4) / .34, 0, 1); a = a * a * (3 - 2 * a);
    const dx = x / N - .5, dy = y / N - .5, d = Math.sqrt(dx * dx + dy * dy) / .5, win = 1 - clamp((d - .55) / .45, 0, 1);   // fade to nothing at the edges (no visible square)
    a *= win * win * (3 - 2 * win);
    const i = (y * N + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = a * 255;
  }
  g.putImageData(img, 0, 0); return c;
})();
const tintCache = new Map();
function tint(color) {
  let c = tintCache.get(color);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.drawImage(mask, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, 256, 256);
    if (tintCache.size > 40) tintCache.clear(); tintCache.set(color, c);
  }
  return c;
}
let T = ctx;                                               // where clouds are drawn (the screen, or the low-res layer below)
function cloud(color, cx, cy, size, rot, alpha, comp = 'screen') {
  T.save(); T.globalCompositeOperation = comp; T.globalAlpha = alpha;
  T.translate(cx, cy); T.rotate(rot); T.drawImage(tint(color), -size / 2, -size / 2, size, size); T.restore();
}
// clouds are soft, so render them small and only every 3rd frame, then stretch once — several times cheaper than blending 3 huge rotated images each frame
const lowc = document.createElement('canvas'), lwg = lowc.getContext('2d'); let lowN = 0, lowKey = '';
function lowres(key, fn, k = .3) {
  const w = Math.ceil(S.W * k), h = Math.ceil(S.H * k);
  if (lowc.width !== w || lowc.height !== h || lowKey !== key) { lowc.width = w; lowc.height = h; lowN = 0; lowKey = key; }
  if (lowN++ % 3 === 0) { lwg.setTransform(k, 0, 0, k, 0, 0); lwg.clearRect(0, 0, S.W, S.H); T = lwg; fn(); T = ctx; }
  ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.drawImage(lowc, 0, 0, S.W, S.H); ctx.restore();
}
function sprite(color) {                                   // soft round glow
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, color.replace(/[\d.]+\)$/, '1)')); r.addColorStop(.55, color.replace(/[\d.]+\)$/, '.35)')); r.addColorStop(1, color.replace(/[\d.]+\)$/, '0)'));
  g.fillStyle = r; g.fillRect(0, 0, 128, 128); return c;
}

// ───────── stars, shooting stars, dust ─────────
let stars = [], motes = [], shoots = [], bokeh = [], mount = [], drops = [], streaks = [], flakes = [], flies = [], city = [], pines = [];
function init() {
  stars = Array.from({ length: 230 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(.15, 1), r: rnd(.4, 1.5), tw: rnd(.6, 2.6), ph: rnd(0, 6.28), big: Math.random() < .07 }));
  motes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: rnd(.8, 2.8), vy: rnd(.006, .022), sw: rnd(.2, 1), ph: rnd(0, 6.28), a: rnd(.2, .8) }));
  bokeh = Array.from({ length: 44 }, () => ({ x: Math.random(), y: Math.random(), r: rnd(.03, .13), vx: rnd(-.006, .006), vy: rnd(-.004, .004), hue: rnd(-45, 45), a: rnd(.06, .26), ph: rnd(0, 6.28) }));
  drops = Array.from({ length: 80 }, () => ({ x: Math.random(), y: Math.random(), r: rnd(2, 6.5), wait: rnd(0, 14), vy: 0, slide: false, y0: 0 }));
  streaks = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), l: rnd(.025, .06), v: rnd(.9, 1.6) }));
  flakes = Array.from({ length: 170 }, () => ({ x: Math.random(), y: Math.random(), z: rnd(.1, 1), ph: rnd(0, 6.28), sw: rnd(.3, 1.2) }));
  flies = Array.from({ length: 64 }, () => ({ x: Math.random(), y: rnd(.35, .95), vx: rnd(-.02, .02), vy: rnd(-.015, .015), ph: rnd(0, 6.28), f: rnd(.5, 1.6), r: rnd(1.6, 3.2) }));
  city = Array.from({ length: 26 }, () => ({ x: Math.random(), y: rnd(.35, .95), r: rnd(.035, .1), hue: [0, 180, 35, 330, 200][Math.floor(Math.random() * 5)], a: rnd(.12, .3), ph: rnd(0, 6.28), v: rnd(-.004, .004) }));
  pines = Array.from({ length: 34 }, (_, i) => ({ x: i / 33 + rnd(-.015, .015), h: rnd(.12, .3), w: rnd(.03, .06), layer: i % 2 }));
  mount = Array.from({ length: 70 }, (_, i) => { const x = i / 69; return .86 - (.07 * Math.sin(x * 5.2) + .05 * Math.sin(x * 11.3 + 1) + .025 * Math.sin(x * 23 + 2)) - .03; });
}
init();
const lo = document.createElement('canvas'); const lg = lo.getContext('2d');
let sprites = {};

function resize() {
  S.W = innerWidth; S.H = innerHeight; S.dpr = Math.min(devicePixelRatio || 1, 1.5);
  cv.width = S.W * S.dpr; cv.height = S.H * S.dpr; cv.style.width = S.W + 'px'; cv.style.height = S.H + 'px';
  lo.width = Math.ceil(S.W / 5); lo.height = Math.ceil(S.H / 5);
}
addEventListener('resize', resize); resize();
addEventListener('mousemove', (e) => { S.tmx = e.clientX / S.W - .5; S.tmy = e.clientY / S.H - .5; });

function drawStars(alpha = 1, dim = 1) {
  const { W, H, time } = S, par = S.motion === 'off' ? 0 : 1, lc = S.lyric;
  for (const s of stars) {
    const x = (((s.x * W + time * 4 * s.z) % W) + W) % W + S.mx * 30 * s.z * par, y = s.y * H + S.my * 20 * s.z * par;
    const tw = .55 + .45 * Math.sin(time * s.tw + s.ph), a = alpha * tw * (.35 + s.z * .65) * dim * (1 + S.pulse * .55);
    ctx.fillStyle = `rgba(${lerp(255, lc[0], .22) | 0},${lerp(255, lc[1], .22) | 0},${lerp(255, lc[2], .3) | 0},${a})`;
    ctx.beginPath(); ctx.arc(x, y, s.r * (.8 + s.z * .5), 0, 6.283); ctx.fill();
    if (s.big) {                                          // little cross flare
      const L = (7 + s.r * 6 * tw) * (1 + S.pulse * .6); ctx.fillStyle = `rgba(255,245,235,${a * .55})`;
      ctx.fillRect(x - L, y - .5, L * 2, 1); ctx.fillRect(x - .5, y - L, 1, L * 2);
    }
  }
}
const lerp = (a, b, t) => a + (b - a) * t;
function drawShoot(dt) {
  if (S.motion === 'off') return;
  if (Math.random() < dt / 9) shoots.push({ x: rnd(.1, .9) * S.W, y: rnd(.02, .45) * S.H, a: rnd(.35, .75), v: rnd(700, 1100), life: 0 });
  for (let i = shoots.length - 1; i >= 0; i--) {
    const s = shoots[i]; s.life += dt; const k = s.life / .9; if (k >= 1) { shoots.splice(i, 1); continue; }
    const dx = Math.cos(s.a) * s.v * s.life, dy = Math.sin(s.a) * s.v * s.life, len = 150;
    const x = s.x + dx, y = s.y + dy, g = ctx.createLinearGradient(x, y, x - Math.cos(s.a) * len, y - Math.sin(s.a) * len);
    g.addColorStop(0, `rgba(255,255,255,${(1 - k) * .9})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(s.a) * len, y - Math.sin(s.a) * len); ctx.stroke();
  }
}
function drawMotes(dt, density = 1) {
  if (S.motion === 'off') return;
  const { W, H, time } = S, n = Math.floor(motes.length * density * (S.motion === 'gentle' ? .5 : 1)), c = S.lyric;
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < n; i++) {
    const m = motes[i]; m.y -= m.vy * dt * (1 + S.pulse * 1.4); if (m.y < -.02) { m.y = 1.02; m.x = Math.random(); }
    const x = (m.x + Math.sin(time * m.sw + m.ph) * .015) * W, y = m.y * H, a = m.a * (.5 + .5 * Math.sin(time * 1.3 + m.ph)) * Math.min(1, m.y * 6, (1 - m.y) * 6) * (1 + S.pulse * .7);
    const r = m.r * 3.2, g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a})`); g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
}

// ───────── backgrounds ─────────
const BG = {
  art() { ctx.clearRect(0, 0, S.W, S.H); },
  black() { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S.W, S.H); },
  stars(dt) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S.W, S.H); drawStars(1); drawShoot(dt); },
  space(dt) {
    const { W, H, time } = S, g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#01020a'); g.addColorStop(.55, '#050a1e'); g.addColorStop(1, '#0c0722'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const h = S.hue, px = S.mx * 40, py = S.my * 25;
    lowres('space', () => {
    cloud(hsl(222, 70, 52), W * .5 + px + Math.sin(time * .02) * 60, H * .5 + py, Math.max(W, H) * 2.2 * (1 + S.pulse * .03), -.45 + time * .002, .38 + S.pulse * .16);
    cloud(hsl(h + 200, 60, 50), W * .62 + px * .6, H * .4 + py * .6, Math.max(W, H) * 1.3, .6 - time * .003, .22);
    });
    drawStars(1); drawShoot(dt);
  },
  nebula(dt) {
    const { W, H, time } = S, h = S.hue, M = Math.max(W, H), px = S.mx * 50, py = S.my * 30;
    ctx.fillStyle = '#03020a'; ctx.fillRect(0, 0, W, H);
    lowres('nebula', () => {
    cloud(hsl(h, 92, 50), W * .3 + Math.sin(time * .05) * 90 + px, H * .55 + Math.cos(time * .04) * 50 + py, M * 1.7 * (1 + S.pulse * .05), time * .006, .7 + S.pulse * .15);
    cloud(hsl(h + 195, 85, 46), W * .72 + Math.cos(time * .045) * 80 + px * .7, H * .38 + Math.sin(time * .05) * 60 + py * .7, M * 1.6 * (1 + S.pulse * .05), -time * .005 + 1, .62 + S.pulse * .18);
    cloud(hsl(h - 38, 85, 42), W * .5 + Math.sin(time * .03) * 120, H * .78 + py * .5, M * 1.4, time * .004 + 2, .45);
    });
    const gl = ctx.createRadialGradient(W * .5, H * .46, 0, W * .5, H * .46, M * .45);
    gl.addColorStop(0, hsl(h + 15, 100, 75, .22 + S.pulse * .3)); gl.addColorStop(1, hsl(h, 100, 60, 0));
    ctx.fillStyle = gl; ctx.fillRect(0, 0, W, H);
    drawStars(.95); drawShoot(dt);
  },
  aurora(dt) {
    const { W, H, time } = S, w = lo.width, h = lo.height;
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#010610'); g.addColorStop(.6, '#04122a'); g.addColorStop(1, '#06131f');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    drawStars(.8);
    lg.clearRect(0, 0, w, h); lg.globalCompositeOperation = 'lighter';
    const ribbons = [[150, .42, .7, 1.0, 1.2, .9], [285, .34, .55, .8, 1.5, .75], [S.hue, .5, .6, 1.1, 1.0, .65]];
    ribbons.forEach(([hue, base, len, f, sp, a], k) => {
      const grad = lg.createLinearGradient(0, h * (base - len * .5), 0, h * (base + .12));
      grad.addColorStop(0, hsl(hue, 100, 60, 0)); grad.addColorStop(.7, hsl(hue, 100, 58, .55 * a)); grad.addColorStop(1, hsl(hue + 25, 100, 70, .9 * a));
      lg.fillStyle = grad; lg.beginPath();
      const top = (x) => h * base + (Math.sin(x / w * 6.2 * f + time * .3 * sp + k) * h * .08 + Math.sin(x / w * 13 * f - time * .22 * sp) * h * .035) * (1 + S.pulse * .7);
      for (let x = 0; x <= w; x += 2) { const y = top(x) - h * len * (.5 + .5 * Math.sin(x / w * 9 + time * .4 + k * 2)) * .55; x === 0 ? lg.moveTo(x, y) : lg.lineTo(x, y); }
      for (let x = w; x >= 0; x -= 2) lg.lineTo(x, top(x) + h * .02);
      lg.closePath(); lg.fill();
    });
    ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = Math.min(1, .88 + S.pulse * .3); ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(lo, 0, 0, W, H); ctx.restore();
    ctx.fillStyle = '#02060c'; ctx.beginPath(); ctx.moveTo(0, H);
    mount.forEach((m, i) => ctx.lineTo(i / (mount.length - 1) * W, m * H)); ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    drawShoot(dt);
  },
  sunset(dt) {
    const { W, H, time } = S, hz = H * .68, sr = H * .13, sx = W * .5 + S.mx * 24;
    const g = ctx.createLinearGradient(0, 0, 0, hz);
    g.addColorStop(0, '#0d0828'); g.addColorStop(.35, '#3a1459'); g.addColorStop(.62, '#c42f6a'); g.addColorStop(.84, '#ff7a45'); g.addColorStop(1, '#ffc46b');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, hz);
    drawStars(.55, .6);
    cloud('rgba(255,140,170,1)', W * .3 + Math.sin(time * .03) * 160, hz * .6, W * 1.3, 0, .4);
    cloud('rgba(255,190,120,1)', W * .75 + Math.cos(time * .025) * 120, hz * .78, W, .3, .32);
    const gl = ctx.createRadialGradient(sx, hz, 0, sx, hz, H * .6 * (1 + S.pulse * .12)); gl.addColorStop(0, `rgba(255,200,120,${.65 + S.pulse * .3})`); gl.addColorStop(1, 'rgba(255,120,80,0)');
    ctx.fillStyle = gl; ctx.fillRect(0, 0, W, hz);
    const sg = ctx.createLinearGradient(0, hz - sr * 1.2, 0, hz); sg.addColorStop(0, '#fff2b8'); sg.addColorStop(1, '#ff9a5a');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, hz - sr * .15, sr * (1 + S.pulse * .04), Math.PI, 0); ctx.fill();
    const sea = ctx.createLinearGradient(0, hz, 0, H); sea.addColorStop(0, '#2b1040'); sea.addColorStop(1, '#07040f'); ctx.fillStyle = sea; ctx.fillRect(0, hz, W, H - hz);
    for (let j = 0; j < 34; j++) {                          // shimmering sun path on the water
      const y = hz + Math.pow(j / 34, 1.5) * (H - hz), wd = sr * (1.5 - j / 40) * (.55 + .45 * Math.sin(time * 1.6 + j * 1.7)) * (1 + j / 22);
      ctx.fillStyle = `rgba(255,170,100,${.5 * (1 - j / 38)})`; ctx.fillRect(sx - wd / 2, y, wd, 1.5 + j * .12);
    }
    drawShoot(dt);
  },
  bokeh(dt) {
    const { W, H, time } = S, h = S.hue, g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a0614'); g.addColorStop(.6, '#190a22'); g.addColorStop(1, '#0b0814'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    for (const b of bokeh) {
      if (S.motion !== 'off') { b.x += b.vx * dt; b.y += b.vy * dt; if (b.x < -.15) b.x = 1.15; if (b.x > 1.15) b.x = -.15; if (b.y < -.15) b.y = 1.15; if (b.y > 1.15) b.y = -.15; }
      const key = Math.round((h + b.hue) / 8); const sp = sprites[key] || (sprites[key] = sprite(hsl(key * 8, 95, 62, 1)));
      const r = b.r * H * (1 + .06 * Math.sin(time * .8 + b.ph) + S.pulse * .18);
      ctx.globalAlpha = Math.min(.7, b.a * 1.5 * (1 + S.pulse * .9)) * (.75 + .25 * Math.sin(time * .6 + b.ph)); ctx.drawImage(sp, b.x * W - r + S.mx * 26 * b.r * 8, b.y * H - r + S.my * 18 * b.r * 8, r * 2, r * 2);
    }
    ctx.restore();
  },
  grid(dt) {
    const { W, H, time } = S, h = S.hue, hz = H * .6, vx = W / 2 + S.mx * 40;
    const g = ctx.createLinearGradient(0, 0, 0, hz); g.addColorStop(0, '#06001a'); g.addColorStop(.7, '#2a0645'); g.addColorStop(1, hsl(h - 25, 80, 28));
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, hz);
    drawStars(.8, .8);
    const sr = H * .2, sg = ctx.createLinearGradient(0, hz - sr * 2, 0, hz); sg.addColorStop(0, hsl(h + 45, 100, 68)); sg.addColorStop(1, hsl(h - 30, 100, 55));
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(vx, hz - sr * .3, sr * (1 + S.pulse * .035), Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#240a3c'; for (let j = 1; j < 6; j++) ctx.fillRect(vx - sr, hz - sr * .3 - sr * (1 - j * .17) * .0 + (j - 1) * sr * .12 - sr * .05 * 0, sr * 2, j * 1.6);
    const fl = ctx.createLinearGradient(0, hz, 0, H); fl.addColorStop(0, '#1c0634'); fl.addColorStop(1, '#07010f'); ctx.fillStyle = fl; ctx.fillRect(0, hz, W, H - hz);
    ctx.lineWidth = 1.2;
    const line = (x1, y1, x2, y2, a) => { ctx.strokeStyle = hsl(h, 100, 60, a * .35); ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.strokeStyle = hsl(h + 20, 100, 72, a); ctx.lineWidth = 1.1; ctx.stroke(); };
    for (let i = -22; i <= 22; i++) line(vx + i * 6, hz, vx + i * W * .11, H, .75);
    S.gridPhase = (S.gridPhase + dt * (.28 + S.pulse * .9)) % 1; const sc = S.gridPhase;
    for (let k = 0; k < 16; k++) { const z = (k + sc) / 16, y = hz + (H - hz) * Math.pow(z, 2.3); line(0, y, W, y, Math.min(1, (.15 + z * .75) * (1 + S.pulse * .35))); }
    drawShoot(dt);
  },
  rain(dt) {                                               // rainy window at night: blurred city lights, beads of water, streaks outside
    const { W, H, time } = S, h = S.hue;
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#060912'); g.addColorStop(.6, '#0b1322'); g.addColorStop(1, '#101a2c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    for (const b of city) {
      if (S.motion !== 'off') { b.x += b.v * dt; if (b.x < -.1) b.x = 1.1; if (b.x > 1.1) b.x = -.1; }
      const hue = b.hue === 0 ? h : b.hue, key = Math.round(hue / 8), sp = sprites[key] || (sprites[key] = sprite(hsl(key * 8, 90, 62, 1)));
      const r = b.r * H * (1 + S.pulse * .15);
      ctx.globalAlpha = Math.min(.6, b.a * (1 + S.pulse * .8)) * (.75 + .25 * Math.sin(time * .7 + b.ph)); ctx.drawImage(sp, b.x * W - r + S.mx * 20, b.y * H - r + S.my * 14, r * 2, r * 2);
    }
    ctx.restore();
    ctx.save(); ctx.strokeStyle = 'rgba(190,210,255,.24)'; ctx.lineWidth = 1.2;     // rain falling outside
    const spd = 1 + S.pulse * .6;
    for (const r of streaks) {
      if (S.motion !== 'off') { r.y += r.v * dt * spd; r.x -= r.v * dt * .12 * spd; if (r.y > 1.05) { r.y = -.08; r.x = Math.random() * 1.1; } }
      ctx.beginPath(); ctx.moveTo(r.x * W, r.y * H); ctx.lineTo(r.x * W - r.l * H * .12, r.y * H - r.l * H); ctx.stroke();
    }
    ctx.restore();
    for (const d of drops) {                                // beads of water on the glass
      if (S.motion !== 'off') {
        if (!d.slide) { d.wait -= dt * (1 + S.pulse * 2); if (d.wait <= 0 && d.r > 2.2) { d.slide = true; d.vy = rnd(18, 60); d.y0 = d.y; } }
        else { d.y += d.vy * dt / H; d.vy *= 1 + dt * .35; d.r = Math.max(1.4, d.r - dt * .25); if (d.y > 1.05) { d.y = rnd(-.1, .3); d.x = Math.random(); d.r = rnd(2, 6.5); d.slide = false; d.wait = rnd(3, 16); } }
      }
      const x = d.x * W, y = d.y * H;
      if (d.slide) { const tg = ctx.createLinearGradient(0, d.y0 * H, 0, y); tg.addColorStop(0, 'rgba(200,220,255,0)'); tg.addColorStop(1, 'rgba(200,220,255,.18)'); ctx.strokeStyle = tg; ctx.lineWidth = d.r * .55; ctx.beginPath(); ctx.moveTo(x, d.y0 * H); ctx.lineTo(x, y); ctx.stroke(); }
      const rg = ctx.createRadialGradient(x - d.r * .3, y - d.r * .35, d.r * .1, x, y, d.r * 1.15);
      rg.addColorStop(0, 'rgba(255,255,255,.85)'); rg.addColorStop(.35, 'rgba(170,200,255,.3)'); rg.addColorStop(1, 'rgba(10,18,40,.7)');
      ctx.fillStyle = rg; ctx.beginPath(); ctx.ellipse(x, y, d.r * .85, d.r * 1.15, 0, 0, 6.283); ctx.fill();
    }
    if (S.live && S.pulse > .9 && S.flash < .05 && Math.random() < .04) S.flash = .22;      // rare lightning on the biggest hits
    if (S.flash > .004) { ctx.fillStyle = `rgba(200,220,255,${S.flash})`; ctx.fillRect(0, 0, W, H); S.flash *= Math.exp(-dt * 9); }
    const fog = ctx.createLinearGradient(0, H * .7, 0, H); fog.addColorStop(0, 'rgba(120,150,200,0)'); fog.addColorStop(1, 'rgba(120,150,200,.12)'); ctx.fillStyle = fog; ctx.fillRect(0, H * .7, W, H * .3);
  },
  snow(dt) {
    const { W, H, time } = S, gst = ctx.createLinearGradient(0, 0, 0, H);
    gst.addColorStop(0, '#070d20'); gst.addColorStop(.55, '#17224a'); gst.addColorStop(1, '#2d3b66'); ctx.fillStyle = gst; ctx.fillRect(0, 0, W, H);
    const mg = ctx.createRadialGradient(W * .8, H * .17, 0, W * .8, H * .17, H * .35); mg.addColorStop(0, `rgba(210,225,255,${.4 + S.pulse * .25})`); mg.addColorStop(.25, 'rgba(150,175,235,.16)'); mg.addColorStop(1, 'rgba(100,130,210,0)');
    ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(235,242,255,.9)'; ctx.beginPath(); ctx.arc(W * .8, H * .17, H * .026, 0, 6.283); ctx.fill();
    drawStars(.5, .6);
    const gust = Math.sin(time * .25) * .5 + S.pulse * .6;
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    for (const f of flakes) {
      if (S.motion !== 'off') { f.y += (.03 + f.z * .09) * dt * (1 + S.pulse * .8); f.x += (Math.sin(time * f.sw + f.ph) * .01 + gust * .012 * f.z) * dt; if (f.y > 1.03) { f.y = -.03; f.x = Math.random(); } if (f.x > 1.03) f.x = -.03; if (f.x < -.03) f.x = 1.03; }
      const x = f.x * W + S.mx * 30 * f.z, y = f.y * H, r = (2.2 + f.z * 6.5) * Math.min(1, W / 1100 + .25) * (1 + S.pulse * .2);
      const sp = sprites.snow || (sprites.snow = sprite('rgba(235,243,255,1)'));
      ctx.globalAlpha = .45 + f.z * .5; ctx.drawImage(sp, x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
    }
    ctx.restore();
    const mist = ctx.createLinearGradient(0, H * .75, 0, H); mist.addColorStop(0, 'rgba(190,205,240,0)'); mist.addColorStop(1, 'rgba(190,205,240,.22)'); ctx.fillStyle = mist; ctx.fillRect(0, H * .75, W, H * .25);
    drawShoot(dt);
  },
  fireflies(dt) {                                          // night meadow, pine silhouettes, wandering fireflies
    const { W, H, time } = S, h = S.hue, g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#020a10'); g.addColorStop(.6, '#05160f'); g.addColorStop(1, '#03100a'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    drawStars(.55, .7);
    const hill = (base, amp, col, ph) => { ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(0, H); for (let x = 0; x <= W; x += 24) ctx.lineTo(x, H * base + Math.sin(x / W * 4.1 + ph) * H * amp + Math.sin(x / W * 9.3 + ph * 2) * H * amp * .4); ctx.lineTo(W, H); ctx.fill(); };
    hill(.78, .035, '#04130c', 0); 
    for (const p of pines) {                               // pine trees
      const x = p.x * W, base = H * (p.layer ? .9 : .82), ht = p.h * H * (p.layer ? 1.2 : .8), wd = p.w * W;
      ctx.fillStyle = p.layer ? '#020a06' : '#041009'; ctx.beginPath(); ctx.moveTo(x - wd, base);
      for (let k = 0; k < 4; k++) { const yy = base - ht * (k + 1) / 4; ctx.lineTo(x - wd * (1 - k / 4) * .75, yy + ht * .06); ctx.lineTo(x - wd * (1 - (k + 1) / 4) * .6, yy); }
      ctx.lineTo(x, base - ht * 1.06); ctx.lineTo(x + wd * .1, base - ht); for (let k = 3; k >= 0; k--) { const yy = base - ht * (k + 1) / 4; ctx.lineTo(x + wd * (1 - (k + 1) / 4) * .6, yy); ctx.lineTo(x + wd * (1 - k / 4) * .75, yy + ht * .06); }
      ctx.lineTo(x + wd, base); ctx.fill();
    }
    hill(.9, .03, '#020906', 2);
    const fg = ctx.createLinearGradient(0, H * .7, 0, H); fg.addColorStop(0, 'rgba(90,150,130,0)'); fg.addColorStop(1, 'rgba(90,150,130,.12)'); ctx.fillStyle = fg; ctx.fillRect(0, H * .7, W, H * .3);
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const f of flies) {
      if (S.motion !== 'off') {
        f.vx += (Math.random() - .5) * .02 * dt * 60; f.vy += (Math.random() - .5) * .016 * dt * 60; f.vx *= .985; f.vy *= .985;
        f.x += f.vx * dt; f.y += f.vy * dt; if (f.x < -.05) f.x = 1.05; if (f.x > 1.05) f.x = -.05; if (f.y < .3) f.vy += .01; if (f.y > .97) f.vy -= .01;
      }
      const blink = Math.pow(.5 + .5 * Math.sin(time * f.f * 2 + f.ph), 3), a = clamp(.12 + blink * .85 + S.pulse * .5, 0, 1);
      const x = f.x * W + S.mx * 14, y = f.y * H, r = f.r * (4 + blink * 5 + S.pulse * 3);
      const key = Math.round((lerp(62, h, .25)) / 6), sp = sprites['f' + key] || (sprites['f' + key] = sprite(hsl(key * 6, 100, 62, 1)));
      ctx.globalAlpha = a; ctx.drawImage(sp, x - r, y - r, r * 2, r * 2);
      ctx.globalAlpha = a * .9; ctx.fillStyle = '#fffbd0'; ctx.fillRect(x - .8, y - .8, 1.6, 1.6);
    }
    ctx.restore();
  },
};

// ───────── loop ─────────
function frame(nowMs) {
  const dt = Math.min(.1, (nowMs - S.last) / 1000); S.last = nowMs;
  const en = window.Lights && Lights.energy ? Lights.energy() : null;
  S.live = !!(S.reactive && en && en.live);
  const target = S.live ? en.rp : (S.reactive ? .1 + .07 * Math.sin(S.time * 1.4) : 0);       // gentle breathing when no audio is available
  S.pulse += (target - S.pulse) * (target > S.pulse ? .6 : .14);
  S.mood += ((S.live && en.bpm ? clamp((en.bpm - 70) / 90, 0, 1) : .4) - S.mood) * .01;     // calm songs drift slower, energetic ones faster
  const ts = (S.motion === 'off' ? 0 : S.motion === 'gentle' ? .5 : 1) * (.8 + .5 * S.mood);
  if (Math.abs(S.pulse - (S.lastVar || 0)) > .04) { S.lastVar = S.pulse; const st = document.getElementById('stage'); if (st) st.style.setProperty('--beat', S.pulse.toFixed(2)); }
  S.time += dt * ts; S.mx += (S.tmx - S.mx) * .04; S.my += (S.tmy - S.my) * .04;
  ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, S.W, S.H);
  (BG[S.bg] || BG.art)(dt * ts);
  if (S.bg !== 'black') drawMotes(dt * ts, S.bg === 'art' ? 1 : .7);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.Atmo = {
  resolve,
  pulse: () => S.pulse,
  config(o) {
    if (o.bg) S.bg = o.bg;
    if (o.motion) S.motion = o.motion;
    if (o.reactive !== undefined) S.reactive = !!o.reactive;
    if (o.lyric) S.lyric = toRgb(o.lyric);
    if (o.sec) { S.sec = toRgb(o.sec); S.hue = hueOf(S.sec); sprites = {}; }
  },
};
})();
