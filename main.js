const {
  app, BrowserWindow, Tray, Menu, screen, ipcMain, powerSaveBlocker, powerMonitor,
  nativeImage, dialog, globalShortcut, session, desktopCapturer,
} = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const createPlayers = require('./players');
const scriptTools = require('./script');
const sources = require('./sources');

const isMac = process.platform === 'darwin';
const isWin = process.platform === 'win32';
const APP = 'Lyrik';

// single instance
if (!app.requestSingleInstanceLock()) { app.quit(); }

// let the lights listen to whatever the computer is playing (system-audio loopback)
if (isMac) app.commandLine.appendSwitch('enable-features', 'MacLoopbackAudioForScreenShare,MacSckSystemAudioLoopbackOverride');

// ───────────────────────── settings ─────────────────────────
const STYLES = [
  'Ship', 'Fisheye', 'Visual', 'Fisheye Visual',
  'Codestyle', 'Codestyle Visual', 'Branches', 'Web', 'Constellation', 'Constellation 2',
];
const BACKGROUNDS = [
  ['auto', 'Auto (matches the style)'], ['art', 'Song Art'], ['black', 'Plain Black'], ['stars', 'Black + Stars'], ['space', 'Deep Space'],
  ['nebula', 'Nebula'], ['aurora', 'Aurora'], ['sunset', 'Sunset'], ['bokeh', 'Bokeh Night'], ['grid', 'Synthwave Grid'],
  ['rain', 'Rainy Window'], ['snow', 'Snowfall'], ['fireflies', 'Fireflies'],
];
const LOOK = ['style', 'background', 'glow', 'glowColor', 'halo', 'motion'];     // what "remember this look" / auto-rotate cover
const COMBOS = [                                                              // curated looks for auto-rotate
  ['Constellation 2', 'space'], ['Constellation 2', 'nebula'], ['Constellation 2', 'aurora'], ['Fisheye', 'nebula'], ['Fisheye', 'snow'],
  ['Ship', 'sunset'], ['Ship', 'rain'], ['Visual', 'bokeh'], ['Visual', 'rain'], ['Codestyle', 'grid'], ['Branches', 'aurora'],
  ['Branches', 'fireflies'], ['Web', 'space'], ['Constellation', 'stars'], ['Fisheye Visual', 'art'], ['Codestyle Visual', 'grid'],
];
const TR_LANGS = [['en', 'English'], ['hi', 'Hindi'], ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['pt', 'Portuguese'], ['ja', 'Japanese'], ['ko', 'Korean'], ['zh-CN', 'Chinese'], ['ar', 'Arabic'], ['ru', 'Russian'], ['bn', 'Bengali'], ['ta', 'Tamil'], ['te', 'Telugu'], ['mr', 'Marathi'], ['pa', 'Punjabi'], ['ur', 'Urdu']];
const GLOWS = [['off', 'Off'], ['soft', 'Soft'], ['medium', 'Medium'], ['strong', 'Strong'], ['neon', 'Neon']];
const GLOW_COLORS = [['accent', 'Accent (song)'], ['lyric', 'Lyric colour'], ['white', 'White'], ['red', 'Red'], ['cyan', 'Cyan'], ['violet', 'Violet'], ['rainbow', 'Rainbow (animated)']];
const MOTIONS = [['full', 'Full'], ['gentle', 'Gentle'], ['off', 'Off']];
const FONTS = ['SF Pro', 'SF Rounded', 'New York', 'Helvetica Neue', 'Avenir Next', 'Futura', 'Didot'];
const LIGHT_MODES = [
  ['auto', 'Album Art (auto)'], ['ends', 'Body + Ends (2 colors)'], ['single', 'Single Color'], ['gradient', 'Two-Color Gradient'],
  ['palette', 'Three-Color Palette'], ['rainbow', 'Rainbow'],
];

const DEFAULT_LIGHTS = {
  on: true,
  reaction: 'moving',            // moving = constant motion · beat = moves and pulses with the music
  colorMode: 'auto',             // auto | ends | single | gradient | palette | rainbow
  colors: ['#ffaa58', '#e63c14', '#e0451a'],   // ends mode: [body, ends]
  edges: { top: true, right: true, bottom: true, left: true },
  direction: 'ccw',              // ccw (as in the reference video) | cw
  strips: 1,                     // how many strips circle the screen (1–3)
  speed: 0.59,                   // lap time: 9 s (0) … 1.4 s (1); 0.59 = 3 s (as in the video)
  tail: 0.5,                     // strip length (0.5 ≈ 55% of the screen border)
  thickness: 0.6,                // line thickness
  glow: 0.35,                    // soft light around the line
  outline: 0,                    // optional faint line that always traces the whole border
  intensity: 0.9,                // overall brightness
  sensitivity: 0.5,              // beat mode: how easily beats trigger
  fade: 0.5,                     // beat mode: how slowly each pulse fades
  audio: 'system',               // system | mic | off
  preview: false,                // metronome preview for beat mode (never saved as on)
};

const DEFAULTS = {
  style: 'Fisheye Visual',
  keepAwake: true,
  nonLockscreen: false,          // "Non-lockscreen Visibility"
  font: 'SF Pro',
  size: 1,                       // text size multiplier (0.6 – 1.6)
  displays: [],                  // display ids that show lyrics ([] = primary)
  autoSync: true,                // lyric colours follow the album art
  colors: { lyric: '#ffd2a6', highlight: '#ffffff', secondary: '#ff944d' },
  dim: true,
  showArt: true,
  offset: 0,                     // lyric sync offset (seconds)
  fullscreen: true,
  background: 'auto',            // auto | art | stars | space | nebula | aurora | sunset | bokeh | grid
  glow: 'medium',                // off | soft | medium | strong | neon
  glowColor: 'accent',           // accent | lyric | white | red | cyan | violet | rainbow
  halo: true,                    // spotlight that follows the current word
  motion: 'full',                // full | gentle | off
  showLyrics: true,              // false = background + effects only, no lyric text
  reactive: true,                // backgrounds + glow move with the music (listens like Beat Sync)
  translate: 'off',              // 'off' or a language code: small translated line under the lyrics
  rotate: 0,                     // auto-rotate the look every N songs (0 = off)
  autoAlign: true,               // shift lyrics by how much longer/shorter the lyric version is than the song (different cut / intro)
  spotifyPos: 'events',          // 'events' = anchor on Spotify's own playback notifications (default) | 'applescript'
  playerOffsets: {},             // lyric timing offset for ALL songs per player, e.g. { spotify: 1.5 } (seconds)
  songOffsets: {},               // per-song lyric timing offsets (seconds)
  profiles: {},                  // remembered looks: 'song:<id>' / 'artist:<name>'
  script: 'original',            // lyric script: original | native | roman
  scriptLang: 'hi',              // language used for 'native' script
  lights: DEFAULT_LIGHTS,
};

const mergeLights = (base, patch) => ({
  ...base, ...patch,
  colors: (patch && patch.colors) ? patch.colors.slice(0, 3) : base.colors,
  edges: { ...base.edges, ...((patch && patch.edges) || {}) },
});

const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
let settings = { ...DEFAULTS };
function loadSettings() {
  try {
    const j = JSON.parse(fs.readFileSync(settingsFile(), 'utf8'));
    settings = { ...DEFAULTS, ...j };
    settings.colors = { ...DEFAULTS.colors, ...(j.colors || {}) };
  } catch (_) { settings = { ...DEFAULTS }; }
  if (!settings.songOffsets || typeof settings.songOffsets !== 'object') settings.songOffsets = {};
  if (!settings.playerOffsets || typeof settings.playerOffsets !== 'object') settings.playerOffsets = {};
  if (!settings.profiles || typeof settings.profiles !== 'object') settings.profiles = {};
  settings.lights = mergeLights(DEFAULT_LIGHTS, settings.lights || {});
  if (!['moving', 'beat'].includes(settings.lights.reaction)) settings.lights.reaction = 'moving';   // older builds had breathe/steady
  settings.lights.preview = false;
}
const saveSettings = () => {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(settings, null, 2)); } catch (_) {}
};

// ───────────────────────── state ─────────────────────────
let tray = null;
let wins = new Map();            // displayId -> BrowserWindow (lyrics + lights)
let lyricsVisible = false;
let lastState = null;
let blockerId = null;
let screenLocked = false;
let colorWin = null;
let lightsWin = null;
let lightsStatus = '';
let players = null;
// Spotify announces every play / pause / seek / track change (with the exact position at that instant). Its AppleScript "player position" is laggy and
// drifts differently on every song, so we anchor a local clock on these events instead and only use AppleScript for the title / artwork.
const spot = { pos: 0, at: 0, state: '', name: '', ok: false };
function watchSpotify() {
  if (process.platform !== 'darwin') return;
  try {
    require('electron').systemPreferences.subscribeNotification('com.spotify.client.PlaybackStateChanged', (_e, info) => {
      if (!info) return;
      const st = String(info['Player State'] || '').toLowerCase(), pp = Number(info['Playback Position']);
      if (!isFinite(pp)) return;
      spot.state = st; spot.pos = pp; spot.at = Date.now(); spot.name = String(info['Name'] || ''); spot.ok = true;
    });
  } catch (_) { spot.ok = false; }
}
function spotifyPosition(found) {                       // → seconds, or null to keep the AppleScript value
  if (found.player !== 'spotify' || !spot.ok || settings.spotifyPos === 'applescript') return null;
  if (spot.name && found.title && spot.name !== found.title) return null;         // notification belongs to another track (not yet updated)
  const est = spot.pos + (spot.state === 'playing' ? (Date.now() - spot.at) / 1000 : 0);
  if (Math.abs(est - found.position) > 6) { spot.pos = found.position; spot.at = Date.now(); return found.position; }   // a seek we weren't told about → trust AppleScript and re-anchor
  return est;
}
let activeKey = '';
let track = null;
const artCache = new Map();
const lyricCache = new Map();
const trCache = new Map();
let settingsWin = null;
let rotLook = null, rotCount = 0;           // auto-rotate: the look currently on loan (never saved)

// ───────────────────────── disk cache (lyrics / art / translations work offline once seen) ─────────────────────────
const cacheDir = () => path.join(app.getPath('userData'), 'cache');
const hkey = (v) => crypto.createHash('sha1').update(String(v)).digest('hex').slice(0, 24);
const lyricKeyOf = (t) => `${sources.norm(t.title)}|${sources.norm(t.artist)}|${Math.round((t.duration || 0) / 2)}`;
let cacheWrites = 0;
function diskRead(kind, key) { try { return JSON.parse(fs.readFileSync(path.join(cacheDir(), `${kind}-${hkey(key)}.json`), 'utf8')); } catch (_) { return null; } }
function diskWrite(kind, key, val) {
  try {
    fs.mkdirSync(cacheDir(), { recursive: true });
    fs.writeFileSync(path.join(cacheDir(), `${kind}-${hkey(key)}.json`), JSON.stringify(val));
    if (++cacheWrites % 25 === 0) pruneCache();
  } catch (_) {}
}
function pruneCache() {
  try {
    const dir = cacheDir(), files = fs.readdirSync(dir).map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs })).sort((a, b) => a.t - b.t);
    if (files.length > 500) files.slice(0, files.length - 400).forEach((x) => fs.unlinkSync(path.join(dir, x.f)));
  } catch (_) {}
}

// ───────────────────────── looks: remembered per song / artist, auto-rotate ─────────────────────────
const artistKeyOf = (t) => 'artist:' + sources.norm(String(t.artist || '').split(/,|&| feat\.?| x /i)[0]);
const songKeyOf = (t) => 'song:' + lyricKeyOf(t);
function activeProfileId() {
  if (!track) return null;
  if (settings.profiles[track.songId]) return track.songId;
  if (settings.profiles[track.artistId]) return track.artistId;
  return null;
}
function effectiveSettings() {
  const pid = activeProfileId();
  return {
    ...settings, ...(rotLook || {}), ...(pid ? settings.profiles[pid] : {}),
    _track: track ? { player: track.player, title: track.title, artist: track.artist, hasSong: !!settings.profiles[track.songId], hasArtist: !!settings.profiles[track.artistId], rotating: !!rotLook, lyr: { source: track.lyrSource || '', srcDur: track.srcDur || 0, dur: track.duration || 0, auto: autoOff(track) } } : null,
  };
}
const pushSettings = () => send('settings', effectiveSettings());
function pickLook() {
  const cur = effectiveSettings();
  const pool = COMBOS.filter(([st, bg]) => !(st === cur.style && (cur.background === bg || cur.background === 'auto')));
  const [style, background] = pool[Math.floor(Math.random() * pool.length)];
  return { style, background };
}
function setSetting(key, value) {                     // one place for every change: keeps remembered looks + rotation consistent
  settings[key] = value;
  if (LOOK.includes(key)) {
    const pid = activeProfileId(); if (pid) settings.profiles[pid][key] = value;
    if (rotLook) delete rotLook[key];
  }
}
function afterChange(key) {
  if (key === 'keepAwake') applyAwake();
  if (key === 'nonLockscreen') applyVisibility();
  if (key === 'script' || key === 'scriptLang') applyScript();
  if (key === 'translate') applyTranslation();
  if (key === 'rotate') { rotCount = 0; rotLook = settings.rotate > 0 ? pickLook() : null; }
  if (key === 'fullscreen') for (const w of wins.values()) goFullscreen(w, !!value_of(key));
}
const value_of = (k) => settings[k];
function applySet(key, value) {
  setSetting(key, value); saveSettings(); afterChange(key); pushSettings(); refreshTray();
}
function remember(scope) {                            // save the look that's on screen right now
  if (!track) return;
  const id = scope === 'song' ? track.songId : track.artistId, eff = effectiveSettings(), look = {};
  for (const k of LOOK) look[k] = eff[k];
  settings.profiles[id] = look; saveSettings(); pushSettings(); refreshTray();
}
function forget(scope) {
  if (!track) return;
  delete settings.profiles[scope === 'song' ? track.songId : track.artistId];
  saveSettings(); pushSettings(); refreshTray();
}

const send = (channel, payload) => {
  for (const w of wins.values()) if (!w.isDestroyed()) w.webContents.send(channel, payload);
  if (lightsWin && !lightsWin.isDestroyed() && channel === 'settings') lightsWin.webContents.send(channel, payload);
  if (settingsWin && !settingsWin.isDestroyed() && channel === 'settings') settingsWin.webContents.send(channel, payload);
};
const goFullscreen = (w, on) => { if (isMac) w.setSimpleFullScreen(!!on); else w.setFullScreen(!!on); };

// ───────────────────────── now playing ─────────────────────────
async function poll() {
  const found = await players.poll();
  if (found) { const sp = spotifyPosition(found); if (sp != null) found.position = sp; }
  if (!found) { track = null; activeKey = ''; push({ track: null }); return; }
  const key = `${found.player}|${found.title}|${found.artist}|${found.album}`;
  if (key !== activeKey) {
    activeKey = key;
    track = { ...found, artwork: null, lyrics: null, translation: null };
    track.songId = songKeyOf(found); track.artistId = artistKeyOf(found);
    if (settings.rotate > 0) { rotCount++; if (!rotLook || rotCount >= settings.rotate) { rotCount = 0; rotLook = pickLook(); } } else rotLook = null;
    pushSettings();
    loadExtras(key, found);
  }
  push({
    track: { player: found.player, title: found.title, artist: found.artist, album: found.album, duration: found.duration,
             artwork: track && track.artwork, lyrics: track && track.lyrics, translation: track && track.translation, key },
    playing: found.playing, position: found.position + (+((settings.playerOffsets || {})[found.player]) || 0) + autoOff(track),
  });
}

// A lyric file made for a version of the song that is N s longer than yours usually has everything N s later (longer intro / silence) — shift to match
function autoOff(t) {
  if (!t || settings.autoAlign === false || !t.srcDur || !t.duration) return 0;
  const d = t.srcDur - t.duration;
  return Math.abs(d) >= 1.5 && Math.abs(d) <= 8 ? +d.toFixed(2) : 0;
}
function push(payload) { lastState = payload; send('state', payload); }

async function loadExtras(key, t) {
  const lk = lyricKeyOf(t);
  (async () => {                                           // artwork (memory → disk → player → web)
    let art = artCache.get(key) || null;
    if (!art) { const d = diskRead('art', lk); if (d && d.art) art = d.art; }
    if (!art) {
      art = await players.art(t);
      if (!art && t.artUrl) art = await fetchDataUrl(t.artUrl.replace(/\/\d+x\d+bb/, '/1000x1000bb'));
      if (!art) art = await itunesArt(t);
      if (art) diskWrite('art', lk, { art });
    }
    if (art) artCache.set(key, art);
    if (activeKey === key && track) { track.artwork = art; pushNow(); }
  })();
  (async () => {                                           // lyrics (memory → disk → LRCLIB + second source, shown as soon as the FIRST good result arrives)
    const lkL = lk + '|L3';
    let l = lyricCache.get(lkL) || diskRead('lyr', lkL);
    const show = async (res) => {
      if (activeKey !== key || !track || !res) return;
      track.lyricsRaw = res; track.srcDur = res.srcDur || 0; track.lyrSource = res.source || '';
      await applyScript(); applyTranslation(); pushSettings();
    };
    if (l && l.lines && l.lines.length) { lyricCache.set(lkL, l); return show(l); }
    l = await getLyrics(t, show) || await new Promise((r) => setTimeout(r, 1500)).then(() => getLyrics(t, show));
    if (l) { diskWrite('lyr', lkL, l); lyricCache.set(lkL, l); }
    else if (activeKey === key && track) { track.lyricsRaw = { synced: false, lines: [] }; applyScript(); }
  })();
}
// best available lyrics: word-level (second source) > line-synced (LRCLIB) > line-synced (second source) > plain text
async function getLyrics(t, onBetter) {
  const title = clean(t.title), artist = String(t.artist || '').split(/,|&| feat\.?| x /i)[0].trim();
  let best = null, rank = 0;
  const offer = (res, r) => { if (res && r > rank) { best = res; rank = r; if (onBetter) onBetter(res); } };
  await Promise.all([
    fetchLyrics(t).then((lr) => offer(lr, lr ? (lr.synced ? 3 : 1) : 0)).catch(() => {}),
    sources.neteaseLyrics(t, title, artist).then((ne) => offer(ne, ne ? (ne.wordSync ? 4 : ne.synced ? 2 : 1) : 0)).catch(() => {}),
  ]);
  return best;
}
// show the lyrics in the chosen script (original / native / roman); shown straight away, then upgraded when conversion finishes
let lyricRev = 0;
const scriptCache = new Map();
const mapLine = (x, f) => ({ ...x, text: f(x.text), ...(x.words ? { words: x.words.map((w) => ({ ...w, text: f(w.text) })) } : {}) });
async function applyScript() {
  if (!track || !track.lyricsRaw) return;
  const key = activeKey, raw = track.lyricsRaw, mode = settings.script, lang = settings.scriptLang;
  const show = (lyrics) => { if (activeKey !== key || !track) return; track.lyrics = { ...lyrics, rev: ++lyricRev }; pushNow(); };
  if (mode === 'original' || !raw.lines.length) return show(raw);
  const ck = `${key}|${mode}|${lang}`;
  if (scriptCache.has(ck)) return show(scriptCache.get(ck));
  const st = scriptTools;
  if (mode === 'roman') {
    const conv = { ...raw, lines: raw.lines.map((x) => mapLine(x, (s) => (st.isLatinLine(s) ? s : st.toRoman(s)))) };
    scriptCache.set(ck, conv); return show(conv);
  }
  // native: show what we have now, then swap in the native-script version
  if (!track.lyrics) show(raw);
  const needs = raw.lines.some((x) => x.text.trim() && st.isLatinLine(x.text));
  if (!needs) { scriptCache.set(ck, raw); return show(raw); }
  let conv = null;
  const t = track;
  const title = clean(t.title), artist = String(t.artist || '').split(/,|&| feat\.?| x /i)[0].trim();
  const alt = raw.synced ? await st.nativeAlt(fetchJson, t, title, artist, lang) : null;     // a real native-script version, if LRCLIB has one
  if (alt) { const lines = parseLrc(alt); if (lines.length) conv = { synced: true, lines }; }
  if (!conv) { const lines = await st.toNative(raw.lines, lang); if (lines) conv = { ...raw, lines }; }   // otherwise transliterate online
  if (conv) { scriptCache.set(ck, conv); show(conv); }
}
// small translated line under the lyrics (aligned with the non-empty lyric lines)
async function applyTranslation() {
  if (!track || !track.lyricsRaw) return;
  const key = activeKey, lang = settings.translate;
  if (!lang || lang === 'off') { if (track.translation) { track.translation = null; pushNow(); } return; }
  const texts = track.lyricsRaw.lines.filter((l) => l.text && l.text.trim()).map((l) => l.text);
  if (!texts.length) return;
  const ck = `${lyricKeyOf(track)}|${lang}`;
  let tr = trCache.get(ck) || (diskRead('tr', ck) || {}).lines;
  if (!tr) { tr = await sources.translateLines(texts, lang); if (tr) { diskWrite('tr', ck, { lines: tr }); } }
  if (tr) trCache.set(ck, tr);
  if (activeKey !== key || !track || settings.translate !== lang) return;
  track.translation = tr ? { rev: ++lyricRev, lines: tr } : null; pushNow();
}
function pushNow() {
  if (!track || !lastState || !lastState.track) return;
  push({ ...lastState, track: { ...lastState.track, artwork: track.artwork, lyrics: track.lyrics, translation: track.translation } });
}

// ───────────────────────── network helpers ─────────────────────────
async function fetchJson(url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Lyrik/1.0' }, signal: AbortSignal.timeout(6000) });
    return r.ok ? await r.json() : null;
  } catch (_) { return null; }
}
async function fetchDataUrl(url) {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return `data:${r.headers.get('content-type') || 'image/jpeg'};base64,${buf.toString('base64')}`;
  } catch (_) { return null; }
}
async function itunesArt(t) {
  const j = await fetchJson(`https://itunes.apple.com/search?entity=song&limit=1&term=${encodeURIComponent(`${t.artist} ${t.title}`)}`);
  const u = j && j.results && j.results[0] && j.results[0].artworkUrl100;
  return u ? fetchDataUrl(u.replace('100x100bb', '1000x1000bb')) : null;
}

const clean = (s) => String(s).replace(/\s*[\(\[].*?(remaster|version|feat|with|live|deluxe|edit).*?[\)\]]/gi, '').replace(/\s*-\s*(remaster|single|live).*/i, '').trim();

async function fetchLyrics(t) {
  const q = (o) => new URLSearchParams(o).toString();
  const title = clean(t.title);
  const full = String(t.artist || '');
  const first = full.split(/,|&| feat\.?| x /i)[0].trim();
  const dur = Math.round(t.duration || 0);
  const near = (x) => Math.abs((x.duration || 0) - (t.duration || 0));
  const usable = (x) => x && !x.instrumental && (x.syncedLyrics || x.plainLyrics);
  let best = null;
  const consider = (x) => { if (!usable(x)) return; if (!best || (x.syncedLyrics && !best.syncedLyrics)) best = x; };
  // 1) exact lookups (full artist + first artist) in parallel
  const exact = await Promise.all([...new Set([full, first])].filter(Boolean).map((artist) =>
    fetchJson(`https://lrclib.net/api/get?${q({ track_name: title, artist_name: artist, album_name: t.album || '', duration: dur })}`)));
  exact.forEach(consider);
  // 2) search (all variants at once) — best synced match closest in length (never a wildly different cut: its chorus timing would be off)
  if (!best || !best.syncedLyrics) {
    const lists = await Promise.all([{ track_name: title, artist_name: first }, { q: `${title} ${first}` }, { track_name: title }]
      .map((params) => fetchJson(`https://lrclib.net/api/search?${q(params)}`)));
    for (const list of lists) {
      if (!Array.isArray(list)) continue;
      const ok = list.filter(usable);
      const synced = ok.filter((x) => x.syncedLyrics && (!dur || near(x) <= 5)).sort((a, b) => near(a) - near(b))[0];
      if (synced) { best = synced; break; }
      if (!best) { const any = ok.sort((a, b) => near(a) - near(b))[0]; if (any) best = any; }
    }
  }
  if (!best) return null;
  if (best.syncedLyrics) { const lines = parseLrc(best.syncedLyrics); if (lines.length) return { synced: true, source: 'lrclib', srcDur: +best.duration || 0, lines }; }
  if (best.plainLyrics) return { synced: false, lines: best.plainLyrics.split(/\r?\n/).map((text) => ({ t: 0, text })) };
  return null;
}
function parseLrc(txt) {
  const out = [];
  for (const row of txt.split(/\r?\n/)) {
    const m = row.match(/^((?:\[\d+:\d+(?:[.:]\d+)?\])+)\s*(.*)$/);
    if (!m) continue;
    const text = m[2].replace(/<\d+:\d+(?:\.\d+)?>/g, '').trim();
    for (const ts of m[1].matchAll(/\[(\d+):(\d+)(?:[.:](\d+))?\]/g)) {
      const frac = ts[3] ? parseFloat('0.' + ts[3]) : 0;
      out.push({ t: +ts[1] * 60 + +ts[2] + frac, text });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

// ───────────────────────── windows ─────────────────────────
const webPrefs = () => ({
  preload: path.join(__dirname, 'preload.js'), contextIsolation: true, autoplayPolicy: 'no-user-gesture-required',
});
const appIcon = () => path.join(__dirname, 'assets', isWin ? 'icon.ico' : 'icon.png');

function createWindowFor(display) {
  const b = display.bounds;
  const win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    frame: false, show: false, backgroundColor: '#000000', icon: appIcon(),
    hasShadow: false, resizable: true, fullscreenable: !isMac, skipTaskbar: true,
    webPreferences: webPrefs(),
  });
  win.setAlwaysOnTop(true, isWin ? 'screen-saver' : 'floating');
  if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.on('did-finish-load', () => {
    win.webContents.send('settings', effectiveSettings());
    if (lastState) win.webContents.send('state', lastState);
  });
  win.on('closed', () => wins.delete(display.id));
  return win;
}

function targetDisplays() {
  const all = screen.getAllDisplays();
  const chosen = all.filter((d) => settings.displays.includes(d.id));
  return chosen.length ? chosen : [screen.getPrimaryDisplay()];
}

function showLyrics() {
  lyricsVisible = true;
  const want = targetDisplays();
  for (const [id, w] of wins) if (!want.find((d) => d.id === id)) { w.destroy(); wins.delete(id); }
  for (const d of want) {
    let w = wins.get(d.id);
    if (!w || w.isDestroyed()) { w = createWindowFor(d); wins.set(d.id, w); }
    w.setBounds(d.bounds);
    const reveal = () => { w.show(); if (settings.fullscreen) goFullscreen(w, true); };
    if (w.webContents.isLoading()) w.once('ready-to-show', reveal); else reveal();
  }
  applyVisibility();
  refreshTray();
}
function hideLyrics() {
  lyricsVisible = false;
  for (const w of wins.values()) if (!w.isDestroyed()) { goFullscreen(w, false); w.hide(); }
  refreshTray();
}
const toggleLyrics = () => (lyricsVisible ? hideLyrics() : showLyrics());

function applyVisibility() {       // "Non-lockscreen Visibility": hide while the screen is locked
  for (const w of wins.values()) {
    if (w.isDestroyed()) continue;
    if (settings.nonLockscreen && screenLocked) w.hide(); else if (lyricsVisible) w.show();
  }
}
function applyAwake() {
  if (settings.keepAwake && blockerId === null) blockerId = powerSaveBlocker.start('prevent-display-sleep');
  if (!settings.keepAwake && blockerId !== null) { powerSaveBlocker.stop(blockerId); blockerId = null; }
}

function openLightsWindow() {
  if (lightsWin && !lightsWin.isDestroyed()) { lightsWin.show(); lightsWin.focus(); return; }
  lightsWin = new BrowserWindow({
    width: 480, height: 760, minWidth: 420, minHeight: 560, title: `${APP} — Edge Lights`, icon: appIcon(),
    backgroundColor: '#1c1c1f', autoHideMenuBar: true, webPreferences: webPrefs(),
  });
  lightsWin.setMenuBarVisibility(false);
  lightsWin.loadFile(path.join(__dirname, 'renderer', 'lights-settings.html'));
  lightsWin.webContents.on('did-finish-load', () => {
    lightsWin.webContents.send('settings', effectiveSettings());
    lightsWin.webContents.send('lights-status', lightsStatus);
  });
  lightsWin.on('closed', () => { lightsWin = null; if (settings.lights.preview) patchLights({ preview: false }); });
}
function openSettingsWindow() {
  if (settingsWin && !settingsWin.isDestroyed()) { settingsWin.show(); settingsWin.focus(); return; }
  settingsWin = new BrowserWindow({
    width: 1020, height: 720, minWidth: 860, minHeight: 560, title: `${APP} — Settings`, icon: appIcon(),
    backgroundColor: '#101014', autoHideMenuBar: true, webPreferences: webPrefs(),
  });
  settingsWin.setAlwaysOnTop(true, 'screen-saver');           // stays above the full-screen lyrics
  settingsWin.setMenuBarVisibility(false);
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  settingsWin.webContents.on('did-finish-load', () => settingsWin.webContents.send('settings', effectiveSettings()));
  settingsWin.on('closed', () => { settingsWin = null; });
}
function openSizeWindow(key, label) {
  if (colorWin && !colorWin.isDestroyed()) colorWin.close();
  colorWin = new BrowserWindow({
    width: 320, height: 150, resizable: false, minimizable: false, maximizable: false,
    title: label.replace('…', ''), alwaysOnTop: true, icon: appIcon(), webPreferences: webPrefs(),
  });
  colorWin.setMenuBarVisibility(false);
  colorWin.loadFile(path.join(__dirname, 'renderer', 'color.html'), {
    query: { key, value: key === 'size' ? settings.size : settings.colors[key], label },
  });
}

function patchLights(patch) {
  settings.lights = mergeLights(settings.lights, patch);
  const toSave = settings.lights.preview;
  settings.lights.preview = false; saveSettings(); settings.lights.preview = toSave;
  pushSettings(); refreshTray();
}

// ───────────────────────── tray / menu-bar menu ─────────────────────────
const header = (label) => ({ label, enabled: false });
function buildMenu() {
  const change = (key, value) => () => applySet(key, value);
  const eff = effectiveSettings();
  const colorItem = (label, key) => ({ label, click: () => openSizeWindow(key, label) });
  const displays = screen.getAllDisplays();
  const chosen = new Set(targetDisplays().map((d) => d.id));
  const L = settings.lights;

  return Menu.buildFromTemplate([
    { label: lyricsVisible ? 'Hide Lyrics' : 'Show Lyrics', accelerator: 'CommandOrControl+Alt+L', click: toggleLyrics },
    { label: 'Settings…', accelerator: 'CommandOrControl+,', click: openSettingsWindow },
    { type: 'separator' },
    header('Style'),
    ...STYLES.map((s) => ({ label: s, type: 'checkbox', checked: eff.style === s, click: change('style', s) })),
    { type: 'separator' },
    { label: 'Keep Screen Awake', type: 'checkbox', checked: settings.keepAwake, click: () => change('keepAwake', !settings.keepAwake)() },
    { label: 'Non-lockscreen Visibility', type: 'checkbox', checked: settings.nonLockscreen, click: () => change('nonLockscreen', !settings.nonLockscreen)() },
    { type: 'separator' },
    { label: 'Background', submenu: BACKGROUNDS.map(([id, label]) => ({ label, type: 'radio', checked: eff.background === id, click: change('background', id) })) },
    { label: 'Glow', submenu: [
      header('Intensity'), ...GLOWS.map(([id, label]) => ({ label, type: 'radio', checked: eff.glow === id, click: change('glow', id) })),
      { type: 'separator' }, header('Colour'), ...GLOW_COLORS.map(([id, label]) => ({ label, type: 'radio', checked: eff.glowColor === id, click: change('glowColor', id) })),
      { type: 'separator' }, { label: 'Spotlight Halo', type: 'checkbox', checked: eff.halo !== false, click: () => change('halo', eff.halo === false)() },
    ] },
    { label: 'Motion', submenu: MOTIONS.map(([id, label]) => ({ label, type: 'radio', checked: eff.motion === id, click: change('motion', id) })) },
    { label: 'Lyric Text (off = background only)', type: 'checkbox', checked: settings.showLyrics !== false, accelerator: 'CommandOrControl+Shift+L', click: () => change('showLyrics', settings.showLyrics === false)() },
    { label: 'Music-Reactive Visuals', type: 'checkbox', checked: settings.reactive !== false, click: () => change('reactive', settings.reactive === false)() },
    { label: 'Auto-Rotate Looks', submenu: [[0, 'Off'], [1, 'Every song'], [3, 'Every 3 songs'], [5, 'Every 5 songs']].map(([n, label]) => ({ label, type: 'radio', checked: settings.rotate === n, click: change('rotate', n) })) },
    { label: 'Remember This Look', submenu: [
      { label: 'For this song', enabled: !!track, click: () => remember('song') }, { label: 'For this artist', enabled: !!track, click: () => remember('artist') },
      { label: 'Forget for this song', enabled: !!(track && settings.profiles[track.songId]), click: () => forget('song') },
      { label: 'Forget for this artist', enabled: !!(track && settings.profiles[track.artistId]), click: () => forget('artist') } ] },
    { type: 'separator' },
    header('Lyric Script'),
    { label: 'Original (as the song provides)', type: 'checkbox', checked: settings.script === 'original', click: change('script', 'original') },
    { label: 'Native script (e.g. हिन्दी)', type: 'checkbox', checked: settings.script === 'native', click: change('script', 'native') },
    { label: 'Roman letters (e.g. "hum")', type: 'checkbox', checked: settings.script === 'roman', click: change('script', 'roman') },
    { label: 'Language for Native script', submenu: scriptTools.LANGS.map(([code, label]) => ({ label, type: 'radio', checked: settings.scriptLang === code, click: () => { settings.script = 'native'; applySet('scriptLang', code); } })) },
    { label: 'Translation', submenu: [{ label: 'Off', type: 'radio', checked: settings.translate === 'off', click: change('translate', 'off') },
      ...TR_LANGS.map(([code, label]) => ({ label, type: 'radio', checked: settings.translate === code, click: change('translate', code) }))] },
    { type: 'separator' },
    header('Font'),
    ...FONTS.map((f) => ({ label: f, type: 'checkbox', checked: settings.font === f, click: change('font', f) })),
    { type: 'separator' },
    header('Text Size'),
    { label: `Adjust Size… (${Math.round(settings.size * 100)}%)`, click: () => openSizeWindow('size', 'Text Size') },
    { label: 'Reset Size', click: change('size', 1) },
    { type: 'separator' },
    header('Display'),
    ...displays.map((d, i) => ({
      label: d.label || (isMac && i === 0 ? 'Built-in Retina Display' : `Display ${i + 1}`),
      type: 'checkbox', checked: chosen.has(d.id),
      click: () => {
        const set = new Set(chosen);
        set.has(d.id) ? set.delete(d.id) : set.add(d.id);
        if (!set.size) set.add(d.id);
        settings.displays = [...set]; saveSettings();
        if (lyricsVisible) showLyrics();
        refreshTray();
      },
    })),
    { type: 'separator' },
    header('Color'),
    { label: 'Auto Sync', type: 'checkbox', checked: settings.autoSync, click: () => change('autoSync', !settings.autoSync)() },
    colorItem('Lyric Text…', 'lyric'),
    colorItem('Highlight…', 'highlight'),
    colorItem('Secondary Text…', 'secondary'),
    { label: 'Reset Colors', click: () => { settings.colors = { ...DEFAULTS.colors }; settings.autoSync = true; saveSettings(); pushSettings(); refreshTray(); } },
    { type: 'separator' },
    header('Edge Lights'),
    { label: 'Edge Lights', type: 'checkbox', checked: L.on, click: () => patchLights({ on: !L.on }) },
    { label: 'Constant Moving', type: 'checkbox', checked: L.reaction === 'moving', click: () => patchLights({ reaction: 'moving' }) },
    { label: 'Beat Sync', type: 'checkbox', checked: L.reaction === 'beat', click: () => patchLights({ reaction: 'beat' }) },
    { type: 'separator' },
    ...LIGHT_MODES.map(([id, label]) => ({ label, type: 'checkbox', checked: L.colorMode === id, click: () => patchLights({ colorMode: id }) })),
    { type: 'separator' },
    { label: 'Light Settings…', click: openLightsWindow },
    { type: 'separator' },
    { label: 'Check for Updates…', click: () => dialog.showMessageBox({ message: `${APP} is up to date.`, detail: `Version ${app.getVersion()}` }) },
    { label: 'License…', click: () => dialog.showMessageBox({ message: APP, detail: `Personal-use build. Lyrics are provided by LRCLIB (lrclib.net); song info comes from ${isMac ? 'the Music and Spotify apps on your Mac' : 'Windows media controls (Spotify, Apple Music, iTunes, browsers and more)'}.` }) },
    { type: 'separator' },
    { label: `Quit ${APP}`, accelerator: 'CommandOrControl+Q', click: () => app.quit() },
  ]);
}
function refreshTray() { if (tray) tray.setContextMenu(buildMenu()); }

// ───────────────────────── IPC ─────────────────────────
ipcMain.on('ready', (e) => {
  e.sender.send('settings', effectiveSettings());
  if (lastState) e.sender.send('state', lastState);
  e.sender.send('lights-status', lightsStatus);
});
ipcMain.on('cmd', async (_e, name) => { await players.cmd(name); poll(); });
ipcMain.on('set', (_e, key, value) => { applySet(key, value); });
ipcMain.on('open-settings', openSettingsWindow);
ipcMain.on('profile', (_e, action, scope) => { if (action === 'remember') remember(scope); else if (action === 'forget') forget(scope); });
ipcMain.on('settings-menu', () => buildMenu().popup());
ipcMain.on('hide', hideLyrics);
ipcMain.on('lights', (_e, patch) => patchLights(patch));
ipcMain.on('open-lights', openLightsWindow);
ipcMain.on('lights-status', (_e, text) => {
  lightsStatus = text;
  if (lightsWin && !lightsWin.isDestroyed()) lightsWin.webContents.send('lights-status', text);
});
ipcMain.on('color-result', (_e, key, value) => {
  if (key === 'size') { settings.size = +value; saveSettings(); pushSettings(); refreshTray(); return; }
  settings.colors[key] = value; settings.autoSync = false;
  saveSettings(); pushSettings(); refreshTray();
});

// ───────────────────────── app lifecycle ─────────────────────────
app.whenReady().then(() => {
  loadSettings();
  players = createPlayers({ nativeImage });
  watchSpotify();
  if (isMac && app.dock) app.dock.hide();

  // system-audio loopback for the beat-synced lights
  session.defaultSession.setDisplayMediaRequestHandler(async (_req, cb) => {
    try {
      if (isWin) {
        const sources = await desktopCapturer.getSources({ types: ['screen'] });
        cb({ video: sources[0], audio: 'loopback' });
      } else cb({ audio: 'loopback' });                    // macOS: audio only — needs just "System Audio Recording", never Screen Recording
    } catch (_) { cb({}); }
  });

  const iconFile = isMac ? 'trayTemplate.png' : 'tray.png';
  const icon = nativeImage.createFromPath(path.join(__dirname, 'assets', iconFile));
  if (isMac) icon.setTemplateImage(true);
  tray = new Tray(icon);
  tray.setToolTip(APP);
  refreshTray();
  tray.on('click', () => tray.popUpContextMenu());
  tray.on('right-click', () => tray.popUpContextMenu());

  applyAwake();
  powerMonitor.on('lock-screen', () => { screenLocked = true; applyVisibility(); });
  powerMonitor.on('unlock-screen', () => { screenLocked = false; applyVisibility(); });
  screen.on('display-added', refreshTray);
  screen.on('display-removed', refreshTray);
  globalShortcut.register('CommandOrControl+Alt+L', toggleLyrics);

  // one poll at a time (a slow Spotify answer used to let polls pile up and arrive out of order = lyrics lagging far behind), as fast as the player answers
  (async function loop() {
    const t0 = Date.now();
    try { await poll(); } catch (_) {}
    setTimeout(loop, Math.max(120, 450 - (Date.now() - t0)));
  })();
  showLyrics();
});

app.on('second-instance', () => { if (!lyricsVisible) showLyrics(); });
app.on('window-all-closed', (e) => e.preventDefault());
app.on('will-quit', () => { globalShortcut.unregisterAll(); if (players && players.stop) players.stop(); });
