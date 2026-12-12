<p align="center"><img src="assets/icon.png" width="96" alt="MiniPlayer icon"></p>

# MiniPlayer

A small liquid-glass now-playing widget for Windows and macOS. It floats on top of your desktop and shows what
Spotify (or any media app) is playing, with synced lyrics and effects that move to the beat.

<p align="center">
  <img src="assets/screenshots/wide.png" width="560" alt="MiniPlayer, wide layout with synced lyrics">
</p>
<p align="center">
  <img src="assets/screenshots/square.png" width="270" alt="MiniPlayer, square layout">
  <img src="assets/screenshots/mini.png" width="360" alt="MiniPlayer, mini strip layout">
</p>

- **Liquid glass:** the desktop behind the widget is refracted live on the GPU, with bent edges, a slight colour split and frost
- **Synced lyrics** from [LRCLIB](https://lrclib.net), filled line by line like karaoke (toggle with the Lyrics chip)
- **Beat-reactive:** listens to your system audio; particles, light pulses and a spectrum wave follow the bass
- **Any shape:** drag an edge or the corner grip; square, tall, wide or a slim strip down to 200×90
- Play/pause (a spinning CD), previous and next; drag anywhere to move; it remembers size and position

## Setup

You need [Node.js](https://nodejs.org) 18 or newer (check with `node -v`) and
[Git](https://git-scm.com). No Spotify login, API key or Premium is needed.

### Windows

Works on Windows 10 (2004+) and Windows 11 with the Spotify desktop app, or any player that shows up
in the Windows media controls (the panel you get from the volume flyout).

1. Open PowerShell and run:

   ```powershell
   git clone https://github.com/arshchatrath/miniplayer.git
   cd miniplayer
   npm install
   npm start
   ```

2. Play something in Spotify. The widget shows it within a second.
3. Optional: add a desktop shortcut with the MiniPlayer icon:

   ```powershell
   npm run shortcut
   ```

MiniPlayer adds itself to Windows startup the first time it runs. To turn that off, open
Task Manager → Startup apps → MiniPlayer → Disable.

### macOS

Works with the Spotify desktop app or Apple Music. Beat effects need macOS 14.2 or newer; on older
versions everything else works.

1. Open Terminal and run:

   ```bash
   git clone https://github.com/arshchatrath/miniplayer.git
   cd miniplayer
   npm install
   npm start
   ```

2. Play something in Spotify or Music. macOS asks two things; allow both:
   - **"Electron" wants to control "Spotify"** (or Music): needed to read the song and use play/pause/next
   - **Screen & System Audio Recording:** needed for the glass and beat effects. Turn on Electron in
     System Settings → Privacy & Security → Screen & System Audio Recording.
3. Close the widget (× on hover) and run `npm start` again so the recording permission takes effect.

On macOS the widget has no Dock icon and doesn't start at login. Apple Music shows no cover art
(Spotify does).

### If something goes wrong

- **"Electron failed to install correctly"** after `npm install`: run `node node_modules/electron/install.js` once.
- **Widget says nothing is playing:** start playback in the desktop app first (the web player isn't read on macOS).
- **macOS, no song shown:** System Settings → Privacy & Security → Automation → Electron, turn on Spotify / Music.
- **No glass or beat:** the screen (and audio) capture permission is off; see the setup steps above.

## Using it

| Action | How |
|---|---|
| Move | Drag anywhere on the widget |
| Resize | Drag an edge or the grip in the bottom-right corner (shows on hover) |
| Lyrics on/off | "Lyrics" chip, top right (shows on hover) |
| Hide / show | `Ctrl` + `Alt` + `M` (macOS: `Control` + `Option` + `M`) |
| Close | × top right (shows on hover) |

## Good to know

- To refract the desktop live, the widget hides itself from screen capture. **Screenshots and screen recordings won't show it.**
- Beat effects react to all system audio, not only Spotify.
- Lyrics appear only for songs with time-synced lyrics on LRCLIB.
- Everything stays on your computer: the screen and audio feeds are processed locally; the only network calls are to LRCLIB and Google Fonts.

## How it works

| File | Role |
|---|---|
| `main.js` | Frameless always-on-top Electron window; saves position and size; hover detection; screen/audio capture permission |
| `media.ps1` | Reads now-playing info and sends play/pause/next/previous through Windows media controls |
| `media-mac.js` | The same for macOS, through AppleScript (Spotify, then Apple Music) |
| `app.js` | UI, lyrics sync, beat detection (Web Audio), particles, and the WebGL liquid-glass shader |
| `style.css` | Layouts for square, tall, wide and mini sizes |
| `scripts/make-icon.py` | Draws the app icon (`npm run icon`, needs Pillow) |
