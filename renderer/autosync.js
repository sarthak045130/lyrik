// Auto-sync from the actual audio (beta). Works with whatever player is on: it listens to the sound being played, notices when
// someone is singing (voice-band energy vs the whole mix), and finds the shift that best lines that up with when the lyrics say a line is sung.
// It only changes anything when the evidence is clear; otherwise lyrics stay exactly as they were.
(function (root) {
  'use strict';
  const BIN = 0.05, MAXSHIFT = 8, STEP = 0.1;

  // ── audio features: per 50 ms bin of SONG time → voice-band share of the sound ──
  function Feat() { this.reset(); }
  Feat.prototype.reset = function () { this.mid = new Map(); this.all = new Map(); this.hp = 0; this.lp = 0; this.pos = null; this.first = null; this.last = null; this.n = 0; this.peak = 0; };
  Feat.prototype.push = function (x, sr, posEnd) {             // x: mono samples; posEnd: the player's song clock (s) at the END of this chunk
    // our own clock = counted samples (steady). The player clock only tells us where we started; jitter in it is ignored, a real seek/pause resets.
    if (this.pos === null) this.pos = posEnd - x.length / sr;
    this.pos += x.length / sr;
    if (Math.abs(this.pos - posEnd) > 1.6) { const keep = this.n; this.reset(); this.n = keep; this.pos = posEnd; }
    const a1 = 1 - Math.exp(-2 * Math.PI * 300 / sr), a2 = 1 - Math.exp(-2 * Math.PI * 3400 / sr);        // band-pass ≈ 300 Hz – 3.4 kHz (where voices live)
    let eM = 0, eA = 0;
    for (let i = 0; i < x.length; i++) {
      const s = x[i]; this.hp += a1 * (s - this.hp); const hi = s - this.hp;     // high-pass 300
      this.lp += a2 * (hi - this.lp);                                              // low-pass 3.4k
      eM += this.lp * this.lp; eA += s * s;
    }
    this.n++; const rms = Math.sqrt(eA / Math.max(1, x.length)); if (rms > this.peak) this.peak = rms;
    const t = this.pos - x.length / sr / 2, b = Math.floor(t / BIN);
    this.mid.set(b, (this.mid.get(b) || 0) + eM); this.all.set(b, (this.all.get(b) || 0) + eA);
    if (this.first === null || b < this.first) this.first = b;
    if (this.last === null || b > this.last) this.last = b;
  };
  Feat.prototype.series = function () {                         // array of {b, v} voice share, smoothed
    if (this.first === null) return null;
    const out = [], n = this.last - this.first + 1; let prev = 0;
    for (let k = 0; k < n; k++) {
      const b = this.first + k, m = this.mid.get(b), a = this.all.get(b);
      let v = (m !== undefined && a > 1e-9) ? m / (a + 1e-9) : null;
      out.push(v);
    }
    // fill gaps, smooth ~0.4 s, log-ish
    for (let k = 0; k < n; k++) { if (out[k] === null) out[k] = prev; else prev = out[k]; }
    const sm = out.map((_, k) => { let s = 0, c = 0; for (let j = Math.max(0, k - 4); j <= Math.min(n - 1, k + 4); j++) { s += out[j]; c++; } return s / c; });
    return { first: this.first, v: sm, loud: this.all };
  };

  // ── lyric activity: 1 while a line is being sung, 0 in gaps ──
  function activity(lines) {
    const iv = [];
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i], s = l.t; if (!isFinite(s)) continue;
      const nx = i + 1 < lines.length ? lines[i + 1].t : s + 6;
      let end;
      if (l.words && l.words.length > 1) end = l.words[l.words.length - 1].t + 0.6;
      else end = s + Math.min(6, Math.max(1.2, 0.085 * (l.text || '').length + 0.8));
      end = Math.min(end, nx - 0.12); if (end <= s + 0.3) end = Math.min(nx - 0.05, s + 0.8);
      iv.push([s, end]);
    }
    return iv;
  }
  const act = (iv, t) => { for (let i = 0; i < iv.length; i++) { if (t < iv[i][0]) return 0; if (t <= iv[i][1]) return 1; } return 0; };   // iv is sorted

  // returns { shift, conf, score0, best } or null when there isn't enough evidence yet
  function estimate(series, lines) {
    if (!series || series.v.length < 24 / BIN) return null;        // need ≥ 24 s of listening
    const iv = activity(lines); if (iv.length < 4) return null;
    const v = series.v, n = v.length, t0 = series.first * BIN;
    let mean = 0; for (const x of v) mean += x; mean /= n;
    let sd = 0; for (const x of v) sd += (x - mean) * (x - mean); sd = Math.sqrt(sd / n);
    if (sd < 1e-4) return null;
    const z = v.map((x) => (x - mean) / sd);
    const scores = [];
    for (let d = -MAXSHIFT; d <= MAXSHIFT + 1e-9; d += STEP) {
      let ma = 0, c = 0; const a = new Array(n);
      for (let k = 0; k < n; k++) { const x = act(iv, t0 + k * BIN + d); a[k] = x; ma += x; }
      ma /= n; if (ma < 0.05 || ma > 0.95) { scores.push({ d, s: -1 }); continue; }      // no contrast → can't judge
      let va = 0, cov = 0; for (let k = 0; k < n; k++) { va += (a[k] - ma) * (a[k] - ma); cov += z[k] * (a[k] - ma); }
      scores.push({ d, s: cov / n / Math.sqrt(va / n) });
    }
    let best = scores[0]; for (const x of scores) if (x.s > best.s) best = x;
    let other = -1; for (const x of scores) if (Math.abs(x.d - best.d) > 1.5 && x.s > other) other = x.s;
    const s0 = (scores.find((x) => Math.abs(x.d) < 1e-6) || { s: 0 }).s;
    return { shift: +best.d.toFixed(1), score: best.s, margin: best.s - other, gain: best.s - s0, score0: s0 };
  }

  const gate = (e) => e && e.score >= 0.22 && e.margin >= 0.07 && (e.shift === 0 || e.gain >= 0.07);

  root.AutoSync = { Feat, estimate, activity, gate, BIN };
  if (typeof module !== 'undefined') module.exports = root.AutoSync;
})(typeof window !== 'undefined' ? window : globalThis);
