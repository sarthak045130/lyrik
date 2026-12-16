// Extra lyric sources (main process). Everything here fails safe: any error / no match → null, and the caller falls back to LRCLIB.
//   neteaseLyrics()  — second source with WORD-LEVEL timing (yrc) for many songs, incl. Hindi / K-pop / J-pop
//   translateLines() — line-by-line translation (Google Translate web endpoint)
'use strict';

const norm = (s) => String(s || '').toLowerCase().replace(/[\(\[（].*?[\)\]）]/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function sim(a, b) {                                              // 0..1 token overlap (Dice)
  const A = new Set(norm(a).split(' ').filter(Boolean)), B = new Set(norm(b).split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let n = 0; for (const x of A) if (B.has(x)) n++;
  return 2 * n / (A.size + B.size);
}
const CJK = /[぀-ヿ㐀-鿿가-힯฀-๿]/;

// ───────── Netease "yrc" word-level format ─────────
//   [lineStartMs,lineDurMs](wordStartMs,wordDurMs,0)word(wordStartMs,wordDurMs,0)word …
function parseYrc(txt) {
  const lines = [];
  for (const row of String(txt || '').split(/\r?\n/)) {
    const m = row.match(/^\[(\d+),(\d+)\](.*)$/); if (!m) continue;
    const toks = [...m[3].matchAll(/\((\d+),(\d+),-?\d+\)([^(]*)/g)].map((x) => ({ t: +x[1] / 1000, d: +x[2] / 1000, raw: x[3] }));
    if (!toks.length) continue;
    const words = []; let cur = null, prevRaw = ' ';
    for (const k of toks) {
      const text = k.raw.replace(/\s+/g, ' ');
      if (!text.trim()) { prevRaw = ' '; continue; }
      const startsNew = !cur || /^\s/.test(text) || /\s$/.test(prevRaw) || CJK.test(text);
      if (startsNew) { cur = { t: k.t, text: text.trim() }; words.push(cur); } else cur.text += text.trim();
      prevRaw = text;
    }
    if (!words.length) continue;
    lines.push({ t: words[0].t, text: words.map((w) => w.text).join(' '), words });
  }
  return lines;
}
function parseLrcLines(txt) {
  const out = [];
  for (const row of String(txt || '').split(/\r?\n/)) {
    const m = row.match(/^((?:\[\d+:\d+(?:[.:]\d+)?\])+)\s*(.*)$/); if (!m) continue;
    const text = m[2].trim(); if (!text) continue;
    for (const ts of m[1].matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)) out.push({ t: +ts[1] * 60 + +ts[2] + (ts[3] ? parseFloat('0.' + ts[3]) : 0), text });
  }
  return out.sort((a, b) => a.t - b.t);
}

const HEAD = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36', Referer: 'https://music.163.com/', Cookie: 'appver=2.0.2' };
async function getJson(url, headers) {
  try { const r = await fetch(url, { headers: headers || HEAD, signal: AbortSignal.timeout(4500) }); return r.ok ? await r.json() : null; } catch (_) { return null; }
}

async function neteaseLyrics(t, title, artist) {
  const dur = t.duration || 0;
  const q = encodeURIComponent(`${title} ${artist}`.trim());
  const res = await getJson(`https://music.163.com/api/search/get?s=${q}&type=1&limit=10&offset=0`);
  const songs = res && res.result && res.result.songs; if (!Array.isArray(songs) || !songs.length) return null;
  let best = null, bestScore = 0;
  for (const s of songs) {
    const ts = sim(title, s.name), as = Math.max(0, ...((s.artists || s.ar || []).map((a) => sim(artist, a.name))), sim(artist, (s.artists || []).map((a) => a.name).join(' ')));
    const sd = ((s.duration || s.dt || 0) / 1000), dd = dur && sd ? Math.abs(sd - dur) : 0;
    if (dur && sd && dd > 2.5) continue;                              // wrong cut / different recording → its timings would be off
    const score = ts * 2 + as + (dur && sd ? (4 - dd) / 8 : 0);
    if (ts >= .6 && score > bestScore) { best = s; bestScore = score; }
  }
  if (!best) return null;
  const j = (await getJson(`https://music.163.com/api/song/lyric?id=${best.id}&lv=-1&kv=-1&tv=-1&yv=-1`))
    || (await getJson(`https://music.163.com/api/song/lyric/v1?id=${best.id}&lv=-1&kv=-1&tv=-1&yv=-1`));
  if (!j) return null;
  const yrc = j.yrc && j.yrc.lyric ? parseYrc(j.yrc.lyric) : [];
  if (yrc.length >= 4) return { synced: true, wordSync: true, source: 'netease', srcDur: (best.duration || best.dt || 0) / 1000, lines: yrc };
  const lrc = j.lrc && j.lrc.lyric ? parseLrcLines(j.lrc.lyric) : [];
  if (lrc.length >= 4) return { synced: true, source: 'netease', srcDur: (best.duration || best.dt || 0) / 1000, lines: lrc };
  return null;
}

// ───────── translation ─────────
async function gtx(text, lang) {
  try {
    const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(lang)}&dt=t&q=${encodeURIComponent(text)}`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) return null;
    const j = await r.json();
    return Array.isArray(j && j[0]) ? j[0].map((x) => x[0] || '').join('') : null;
  } catch (_) { return null; }
}
// returns an array aligned with `texts` ('' where nothing to translate), or null on failure
async function translateLines(texts, lang) {
  const out = texts.map(() => '');
  const idx = texts.map((s, i) => i).filter((i) => String(texts[i] || '').trim());
  for (let a = 0; a < idx.length; a += 30) {                        // chunks of 30 lines, joined by newlines
    const chunk = idx.slice(a, a + 30);
    const r = await gtx(chunk.map((i) => texts[i].replace(/\n/g, ' ')).join('\n'), lang);
    const parts = r ? r.split('\n') : null;
    if (parts && parts.length === chunk.length) chunk.forEach((i, k) => { out[i] = parts[k].trim(); });
    else {                                                          // newlines got merged → line by line
      let next = 0;
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (next < chunk.length) { const k = next++; const one = await gtx(texts[chunk[k]], lang); if (one) out[chunk[k]] = one.trim(); }
      }));
    }
  }
  return out.some(Boolean) ? out : null;
}

module.exports = { parseYrc, parseLrcLines, neteaseLyrics, translateLines, sim, norm };
