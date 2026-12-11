<p align="center"><img src="assets/icon.png" width="96" alt="MiniPlayer icon"></p>

# MiniPlayer

A small liquid-glass now-playing widget for Windows. It floats on top of your desktop and shows what
Spotify (or any media app) is playing, with synced lyrics and effects that move to the beat.

- **Liquid glass:** the desktop behind the widget is refracted live on the GPU, with bent edges, a slight colour split and frost
- **Synced lyrics** from [LRCLIB](https://lrclib.net), filled line by line like karaoke (toggle with the Lyrics chip)
- **Beat-reactive:** listens to your system audio; particles, light pulses and a spectrum wave follow the bass
- **Any shape:** drag an edge or the corner grip; square, tall, wide or a slim strip down to 200×90
- Play/pause (a spinning CD), previous and next; drag anywhere to move; it remembers size and position

## Requirements

- Windows 10 (2004+) or Windows 11
- [Node.js](https://nodejs.org) 18 or newer
- Spotify desktop app (or any player that shows up in Windows media controls)

No Spotify account login, API key or Premium is needed: it uses Windows media controls.

## Setup

```powershell
git clone https://github.com/arshchatrath/miniplayer.git
cd miniplayer
npm install
npm start
```

If `npm install` skips the Electron download (you'll see "Electron failed to install correctly"), run
`node node_modules/electron/install.js` once.

Optional: add a desktop shortcut with the icon:

```powershell
npm run shortcut
```

MiniPlayer adds itself to Windows startup the first time it runs. To turn that off, open
Task Manager → Startup apps → MiniPlayer → Disable.

## Using it

| Action | How |
|---|---|
| Move | Drag anywhere on the widget |
| Resize | Drag an edge or the grip in the bottom-right corner (shows on hover) |
| Lyrics on/off | "Lyrics" chip, top right (shows on hover) |
| Hide / show | `Ctrl` + `Alt` + `M` |
| Close | × top right (shows on hover) |

## Good to know

- To refract the desktop live, the widget hides itself from screen capture. **Screenshots and screen recordings won't show it.**
- Beat effects react to all system audio, not only Spotify.
- Lyrics appear only for songs with time-synced lyrics on LRCLIB.
- Everything stays on your PC: the screen and audio feeds are processed locally; the only network calls are to LRCLIB and Google Fonts.

## How it works

| File | Role |
|---|---|
| `main.js` | Frameless always-on-top Electron window; saves position and size; hover detection; screen/audio capture permission |
| `media.ps1` | Reads now-playing info and sends play/pause/next/previous through Windows media controls |
| `app.js` | UI, lyrics sync, beat detection (Web Audio), particles, and the WebGL liquid-glass shader |
| `style.css` | Layouts for square, tall, wide and mini sizes |
| `scripts/make-icon.py` | Draws the app icon (`npm run icon`, needs Pillow) |
