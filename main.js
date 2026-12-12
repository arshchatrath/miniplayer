const { app, BrowserWindow, ipcMain, globalShortcut, screen, session, desktopCapturer } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

const BASE = 340, MIN_W = 200, MIN_H = 90, MAX = 1100;
const clampW = s => Math.round(Math.min(MAX, Math.max(MIN_W, s || BASE)));
const clampH = s => Math.round(Math.min(MAX, Math.max(MIN_H, s || BASE)));
const posFile = () => path.join(app.getPath('userData'), 'position.json');
let win, media, quitting = false;
const mac = process.platform === 'darwin';
// macOS 14.2+: lets screen capture carry system audio (beat effects).
if (mac) app.commandLine.appendSwitch('enable-features', 'MacLoopbackAudioForScreenShare');

function startBounds() {
  const area = screen.getPrimaryDisplay().workArea;
  let p = { x: Math.round(area.x + area.width / 2 - BASE / 2), y: area.y + 20 };
  try { p = { ...p, ...JSON.parse(fs.readFileSync(posFile(), 'utf8')) }; } catch {}
  const width = clampW(p.width ?? p.size), height = clampH(p.height ?? p.size);
  // Keep it on-screen if a monitor was unplugged since last run.
  const a = screen.getDisplayNearestPoint(p).workArea;
  return {
    width, height,
    x: Math.min(Math.max(p.x, a.x), a.x + a.width - width),
    y: Math.min(Math.max(p.y, a.y), a.y + a.height - height),
  };
}
const saveBounds = () => { const { x, y, width, height } = win.getBounds(); fs.writeFileSync(posFile(), JSON.stringify({ x, y, width, height })); };

function startMedia() {
  media = mac
    ? spawn(process.execPath, [path.join(__dirname, 'media-mac.js')], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })
    : spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'media.ps1')], { windowsHide: true });
  let buf = '';
  media.stdout.setEncoding('utf8');
  media.stdout.on('data', d => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      try { win?.webContents.send('media', JSON.parse(line)); } catch {}
    }
  });
  media.stderr.on('data', d => console.error('[media]', String(d).trim()));
  media.on('exit', () => { if (!quitting) setTimeout(startMedia, 2000); });
}

async function lyrics(_, { title, artist, album, duration }) {
  const headers = { 'User-Agent': 'miniplayer/1.0' };
  const q = new URLSearchParams({ track_name: title, artist_name: artist });
  try {
    const exact = new URLSearchParams(q);
    if (album) exact.set('album_name', album);
    if (duration) exact.set('duration', Math.round(duration / 1000));
    let r = await fetch('https://lrclib.net/api/get?' + exact, { headers });
    if (r.ok) { const j = await r.json(); if (j.syncedLyrics) return j; }
    r = await fetch('https://lrclib.net/api/search?' + q, { headers });
    const list = r.ok ? await r.json() : [];
    return list.find(x => x.syncedLyrics) || null;
  } catch { return null; }
}

if (!app.requestSingleInstanceLock()) app.quit(); // shortcut + login item must not open two widgets

app.whenReady().then(() => {
  win = new BrowserWindow({
    ...startBounds(), minWidth: MIN_W, minHeight: MIN_H, maxWidth: MAX, maxHeight: MAX,
    frame: false, resizable: true, maximizable: false, fullscreenable: false, alwaysOnTop: true, skipTaskbar: true,
    backgroundColor: '#00000000', backgroundMaterial: 'acrylic', // Windows
    vibrancy: 'hud', visualEffectState: 'active',                 // macOS
    icon: path.join(__dirname, 'assets', 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js') },
  });
  win.loadFile('index.html');
  // Liquid glass refracts a live feed of the screen behind the widget (GPU shader in app.js).
  // The widget hides itself from screen capture, or the glass would refract itself forever.
  // Side effect: screenshots and recordings don't show the widget.
  win.setContentProtection(true);
  const sendPos = () => win.webContents.send('winpos', { win: win.getBounds(), display: screen.getDisplayMatching(win.getBounds()).bounds });
  win.on('move', sendPos);
  win.on('resize', sendPos);
  win.on('moved', saveBounds);
  win.on('resized', saveBounds);
  win.webContents.on('did-finish-load', sendPos);
  // macOS would register bare Electron.app (args are ignored there), so start-at-login is Windows-only.
  if (!mac) app.setLoginItemSettings({ openAtLogin: true, name: 'MiniPlayer', path: process.execPath, args: [app.getAppPath()] });
  if (mac) app.dock?.hide(); // a widget, like skipTaskbar on Windows

  ipcMain.on('control', (_, cmd) => { if (['toggle', 'next', 'prev'].includes(cmd)) media?.stdin.write(cmd + '\n'); });
  ipcMain.on('quit', () => app.quit());
  ipcMain.on('resize', (_, w, h) => { const b = win.getBounds(); win.setBounds({ x: b.x, y: b.y, width: clampW(w), height: clampH(h) }); });
  // The page gets the system's audio output (beat effects) and the screen the widget sits on (glass).
  // Both are used locally only; nothing leaves this machine.
  session.defaultSession.setDisplayMediaRequestHandler((req, cb) => {
    const id = String(screen.getDisplayMatching(win.getBounds()).id);
    desktopCapturer.getSources({ types: ['screen'] })
      .then(s => cb({ video: s.find(x => x.display_id === id) || s[0], ...(req.audioRequested && { audio: 'loopback' }) }))
      .catch(() => cb({}));
  });
  ipcMain.on('resize-done', saveBounds);
  ipcMain.handle('lyrics', lyrics);
  globalShortcut.register('Control+Alt+M', () => win && (win.isVisible() ? win.hide() : win.showInactive()));
  startMedia();

  // Drag regions swallow mouse events, so hover is detected here from the cursor position.
  let hover = false;
  const hoverTimer = setInterval(() => {
    const c = screen.getCursorScreenPoint(), b = win.getBounds();
    const h = win.isVisible() && c.x >= b.x && c.x < b.x + b.width && c.y >= b.y && c.y < b.y + b.height;
    if (h !== hover) { hover = h; win.webContents.send('hover', h); }
  }, 120);
  win.on('closed', () => { clearInterval(hoverTimer); win = null; }); // timer outlived the window -> "Object has been destroyed"
});

app.on('window-all-closed', () => app.quit()); // macOS keeps apps alive otherwise; the dock is hidden
app.on('before-quit', () => { quitting = true; media?.kill(); });
