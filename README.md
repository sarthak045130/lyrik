# Lyrik — full-screen lyrics + beat-synced edge lights (Windows & Mac)

Copyright © 2026 Kumar Sarthak. All rights reserved. See [LICENSE](LICENSE).

Same app as before — word-by-word lyrics over the album art, 9 styles, fonts, text size, colours, multi-display —
plus **glowing lights around the screen edges that pulse with the beat**, fully customizable.

## Run it
1. Install Node.js (https://nodejs.org).
2. In a terminal inside this folder:
       npm install
       npm start
A menu-bar icon (Mac) / system-tray icon (Windows) appears. Play a song and the lyrics fill the screen.
Show/hide: Ctrl/Cmd+Alt+L or Esc.

## Make an installer
- On a Mac:      npm run dist:mac   → dist/Lyrik-*.dmg
- On Windows:    npm run dist:win   → dist/Lyrik Setup *.exe  (+ a portable .exe)
- GitHub Actions builds both installers. Run **Actions → Build Lyrik** for temporary test downloads,
  or push a version tag such as `v1.0.1` to build and publish installers in **Releases**.
Mac note: the build isn't code-signed. First launch: right-click the app → Open (or run `xattr -cr /Applications/Lyrik.app`).

## What plays the music
- Mac:     Apple Music and Spotify (allow the "control Music / Spotify" prompt).
- Windows: anything Windows can see in its media controls — Spotify, Apple Music for Windows, iTunes, browsers, VLC.
Lyrics come from LRCLIB (free). Song artwork comes from the player, or an artwork lookup if the player doesn't provide it.

## Edge lights — a moving strip
A thin light strip travels around the screen edges (counter-clockwise, one lap every 3 s by default): one long even
band, red-orange at both ends blending into amber in the middle, with the resting edge left dark.
Tray/menu-bar → Edge Lights → "Light Settings…" (or right-click the ★ button on the lyrics screen).
- Motion: **Constant Moving** (steady, no audio needed) · **Beat Sync** (keeps moving, surges forward and flares on every beat)
- Colour: Album Art (auto) · Body + Ends · Single · Two-colour gradient · Three-colour palette · Rainbow, plus presets
- Direction, number of strips (1–3), which edges, speed, length, thickness, glow, brightness, optional resting outline
- Beat Sync: sensitivity, pulse fade, beat source
Beat Sync listens to your computer's audio output (Windows: automatic; Mac 14.2+: allow "System Audio Recording"
for the app / Terminal). If audio can't be captured, the strip keeps moving at a steady pace and the settings
window tells you why.
