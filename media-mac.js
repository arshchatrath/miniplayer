// macOS counterpart of media.ps1: same JSON lines on stdout, same commands (toggle/next/prev) on stdin.
// Run by main.js with ELECTRON_RUN_AS_NODE=1. Reads Spotify, then Apple Music, through osascript (JXA).
// ponytail: one osascript spawn per poll (~400 ms); a native helper if that ever shows up in Activity Monitor.
const { execFile } = require('child_process');

const READ = `(() => {
  for (const name of ['Spotify', 'Music']) {
    try {
      const a = Application(name);
      if (!a.running()) continue;
      const st = a.playerState();
      if (st === 'stopped') continue;
      const t = a.currentTrack, spotify = name === 'Spotify';
      return JSON.stringify({ app: name, title: t.name(), artist: t.artist(), album: t.album(),
        status: st === 'playing' ? 'Playing' : 'Paused',
        position: Math.round(a.playerPosition() * 1000),
        duration: Math.round(spotify ? t.duration() : t.duration() * 1000),
        artUrl: spotify ? t.artworkUrl() : null });
    } catch (e) {}
  }
  return '{}';
})()`;

const osa = src => new Promise(res =>
  execFile('osascript', ['-l', 'JavaScript', '-e', src], { timeout: 5000 }, (err, out) => res(err ? null : out.trim())));

let app = null, lastUrl = null, art = null;

// The page's CSP only allows data: images, so the cover is fetched here, like media.ps1 does on Windows.
async function cover(url) {
  if (url === lastUrl) return art;
  lastUrl = url; art = null;
  if (!url) return null; // ponytail: Apple Music covers aren't read; JXA can't hand out artwork bytes cleanly
  try {
    const r = await fetch(url);
    art = `data:${r.headers.get('content-type') || 'image/jpeg'};base64,` + Buffer.from(await r.arrayBuffer()).toString('base64');
  } catch {}
  return art;
}

async function poll() {
  const raw = await osa(READ);
  let m = {};
  try { m = JSON.parse(raw || '{}'); } catch {}
  if (!m.app) { app = null; process.stdout.write('{"active":false}\n'); return setTimeout(poll, 600); }
  app = m.app;
  const out = { active: true, title: m.title, artist: m.artist, album: m.album, status: m.status,
    position: m.position, duration: m.duration, updated: Date.now(), art: await cover(m.artUrl) };
  process.stdout.write(JSON.stringify(out) + '\n');
  setTimeout(poll, 400);
}

const CMDS = { toggle: 'playpause', next: 'nextTrack', prev: 'previousTrack' };
let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => {
  buf += d;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const cmd = CMDS[buf.slice(0, i).trim()];
    buf = buf.slice(i + 1);
    if (cmd && app) osa(`Application(${JSON.stringify(app)}).${cmd}()`);
  }
});
process.stdin.on('end', () => process.exit()); // parent gone
process.stdout.on('error', () => process.exit());

poll();
