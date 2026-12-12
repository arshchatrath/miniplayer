const $ = id => document.getElementById(id);
const card = $('card');
const root = document.documentElement.style; // --accent lives here
const LYRIC_LEAD = 0; // ms tuning knob: >0 shows lines earlier, <0 later (e.g. Bluetooth latency)

let state = null, trackKey = null, lastArt = null, lines = [], active = -1, zoom = 1;

/* ---------------- media ---------------- */
window.player.onHover(h => card.classList.toggle('hover', h));

window.player.onMedia(m => {
  card.classList.toggle('idle', !m.active);
  if (!m.active) { state = null; trackKey = null; return; }
  state = m;
  card.classList.toggle('playing', m.status === 'Playing');
  $('status').textContent = m.status === 'Playing' ? 'Now playing' : 'Paused';
  const key = m.title + '|' + m.artist;
  if (key !== trackKey) { trackKey = key; onTrack(m, key); }
  if (m.art && m.art !== lastArt) { lastArt = m.art; setArt(m.art); }
});

function onTrack(m, key) {
  splitReveal($('title'), m.title || 'Unknown');
  const a = $('artist');
  a.textContent = m.artist; a.style.animation = 'none'; a.offsetWidth; a.style.animation = '';
  burst($('ripple'), 'go');
  card.animate([{ transform: 'scale(1)' }, { transform: 'scale(.975)' }, { transform: 'scale(1.008)' }, { transform: 'none' }],
    { duration: 750, easing: 'cubic-bezier(.22,1,.36,1)' });
  setLyrics([]);
  window.player.lyrics({ title: m.title, artist: m.artist, album: m.album, duration: m.duration })
    .then(r => { if (key === trackKey) setLyrics(parseLrc(r?.syncedLyrics)); });
}

// Letters animate in one by one, grouped into words so the title can wrap between words.
function splitReveal(el, text) {
  el.textContent = '';
  let i = 0;
  text.split(' ').forEach((word, w) => {
    if (w) el.append(' ');
    const ws = document.createElement('span'); ws.className = 'w';
    for (const ch of word) {
      const s = document.createElement('span');
      s.textContent = ch;
      s.style.animationDelay = Math.min(i++ * 22, 600) + 'ms';
      ws.append(s);
    }
    el.append(ws); i++;
  });
}

function swapImg(box, src) {
  const img = new Image();
  img.src = src;
  img.onanimationend = () => { while (box.firstChild !== img) box.firstChild.remove(); };
  box.append(img);
}

function setArt(src) {
  ['thumb', 'sideArt', 'heroArt'].forEach(id => swapImg($(id), src));
  const img = new Image();
  img.onload = () => {
    // Accent = saturation-weighted average colour of the cover.
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    let r = 0, gg = 0, b = 0, w = 0;
    for (let i = 0; i < d.length; i += 4) {
      const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
      const wt = ((mx - mn) / 255) ** 2 * (mx / 255) + .001;
      r += d[i] * wt; gg += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
    }
    const lift = v => Math.round(Math.min(255, v / w * 1.25 + 20));
    accent = [lift(r), lift(gg), lift(b)];
    root.setProperty('--accent', `rgb(${accent})`);
  };
  img.src = src;
}

/* ---------------- lyrics ---------------- */
const lyricsOn = () => localStorage.getItem('lyrics') !== 'off';
function applyLyricsPref() {
  card.classList.toggle('show-lyrics', lyricsOn());
  card.classList.toggle('no-lyrics', !lyricsShown());
  $('lyricsToggle').setAttribute('aria-pressed', lyricsOn());
  if (lyricsOn() && active >= 0) requestAnimationFrame(() => setActive(active));
}
$('lyricsToggle').onclick = () => { localStorage.setItem('lyrics', lyricsOn() ? 'off' : 'on'); applyLyricsPref(); };
applyLyricsPref();

function parseLrc(lrc) {
  const out = [];
  for (const row of (lrc || '').split('\n')) {
    const m = row.match(/^\[(\d+):(\d+(?:\.\d+)?)\](.*)/);
    if (m) out.push({ t: (+m[1] * 60 + +m[2]) * 1000, text: m[3].trim() || '♪' });
  }
  return out;
}

function setLyrics(list) {
  lines = list; active = -1;
  const box = $('lines');
  box.textContent = '';
  box.style.transform = '';
  for (const l of list) { const p = document.createElement('p'); p.textContent = l.text; box.append(p); }
  card.classList.toggle('has-lyrics', list.length > 0);
  card.classList.toggle('no-lyrics', !lyricsShown());
}

function setActive(i) {
  active = i;
  const ps = $('lines').children;
  for (let k = 0; k < ps.length; k++) {
    ps[k].classList.toggle('on', k === i);
    ps[k].classList.toggle('near', Math.abs(k - i) === 1);
  }
  const el = ps[Math.max(i, 0)];
  if (!el) return;
  const view = $('lyrics').clientHeight;
  $('lines').style.transform = `translateY(${view * .42 - el.offsetTop - el.offsetHeight / 2}px)`;
}

/* ---------------- audio: beat detection from system audio (loopback) ---------------- */
let analyser = null, freq = null, bassAvg = .2, bass = 0, lastBeat = 0, lastShock = 0, accent = [170, 160, 255];
const bands = [0, 0, 0];
// System audio needs Windows or macOS 14.2+; without it, keep the glass and skip the beat.
const capture = audio => navigator.mediaDevices.getDisplayMedia({ audio, video: { frameRate: { max: 30 } } });
capture(true).catch(() => capture(false)).then(stream => {
  try { startGlass(stream.getVideoTracks()[0]); } catch (e) { console.warn("Glass off:", e); }
  if (!stream.getAudioTracks().length) return console.warn('No audio capture; beat effects off.');
  const ctx = new AudioContext();
  analyser = ctx.createAnalyser();
  analyser.fftSize = 512;                         // 256 bins of ~94 Hz: plenty for a kick drum
  analyser.smoothingTimeConstant = .5;
  ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks())).connect(analyser);
  freq = new Uint8Array(analyser.frequencyBinCount);
}).catch(e => console.warn('No screen capture; glass and beat effects off.', e));

const avg = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += freq[i]; return s / ((b - a) * 255); };

function listen(t) {
  const playing = analyser && state?.status === 'Playing';
  if (playing) analyser.getByteFrequencyData(freq);
  const b = playing ? avg(1, 3) : 0;               // ~90-280 Hz: kick and bass
  bassAvg += (b - bassAvg) * .03;
  const hit = Math.min(1, Math.max(0, (b - bassAvg * .9) * 2.6));
  // Quick rise, slow release: things swell on the kick and melt away instead of flickering.
  bass += (hit - bass) * (hit > bass ? .35 : .07);
  const lv = playing ? [b, avg(4, 20), avg(20, 80)] : [0, 0, 0];
  for (let i = 0; i < 3; i++) bands[i] += (lv[i] - bands[i]) * (lv[i] > bands[i] ? .5 : .15);
  if (playing && b > bassAvg * 1.2 && b > .45 && t - lastBeat > 380) { lastBeat = t; onBeat(hit, t); }
}

// Only the few elements that react get touched, and only when the value really moved.
const eqBars = [...document.querySelectorAll('.eq b')], playBtn = document.querySelector('.btn.play');
let shown = -1;
function react() {
  if (Math.abs(bass - shown) < .004 && bass < .01 === shown < .01) return;
  shown = bass;
  $('pulse').style.opacity = (bass * .9).toFixed(3);
  const art = card.classList.contains('wide') ? $('sideArt') : $('heroArt');
  art.style.scale = 1 + bass * .025;
  playBtn.style.setProperty('--halo', (.35 + bass * .65).toFixed(3));
  playBtn.style.setProperty('--halo-s', (.94 + bass * .14).toFixed(3));
  eqBars.forEach((el, i) => { el.style.transform = `scaleY(${.2 + Math.min(1, bands[i] * 1.6) * .8})`; });
}

function artEl() {
  if (card.classList.contains('wide') || card.classList.contains('mini')) return $('sideArt');
  return lyricsShown() ? $('thumb') : $('heroArt');
}
function lyricsShown() { return card.classList.contains('show-lyrics') && card.classList.contains('has-lyrics'); }
function posIn(el) { // offset of el inside the card, in design px
  let x = 0, y = 0;
  for (let n = el; n && n !== card; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}
function burst(el, cls) {
  const r = posIn(artEl());
  Object.assign(el.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  el.classList.remove(cls); el.offsetWidth; el.classList.add(cls);
}

function onBeat(strength, t) {
  if (strength > .6 && t - lastShock > 1100) {
    lastShock = t;
    const s = document.createElement('i');
    s.className = 'shock';
    card.append(s);
    burst(s, 'shock');
    s.onanimationend = () => s.remove();
  }
  const r = posIn(artEl());
  emit(r.x + r.w / 2, r.y + r.h / 2, 4 + Math.round(strength * 7), .5 + strength * .9);
}

/* ---------------- particles (beats only) + spectrum wave on one canvas ---------------- */
const fx = document.createElement('canvas');
fx.id = 'fx';
card.insertBefore(fx, card.querySelector('.grain'));
const g = fx.getContext('2d');
let parts = [], wave = new Array(17).fill(0), canvasDirty = false, wavePeak = 160;

function emit(x, y, n, speed) {
  for (let i = 0; i < n && parts.length < 120; i++) {
    const a = Math.random() * Math.PI * 2, v = speed * (.4 + Math.random());
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - .15, life: 1, size: .8 + Math.random() * 1.8, tw: Math.random() * 6 });
  }
}

function sizeCanvas() {
  const dpr = .6; // soft glows don't need full resolution: ~1/6 of the pixels to fill and upload
  fx.width = innerWidth * dpr; fx.height = innerHeight * dpr;
  fx.style.width = card.style.width; fx.style.height = card.style.height;
  g.setTransform(zoom * dpr, 0, 0, zoom * dpr, 0, 0);
  fx.dataset.scale = zoom * dpr;
}

function draw() {
  const n = wave.length - 1;
  let waveOn = false;
  if (freq) { let m = 0; for (let i = 1; i < 62; i++) m = Math.max(m, freq[i]); wavePeak = Math.max(m, wavePeak * .995); }
  for (let i = 0; i <= n; i++) {
    const k = Math.abs(i - n / 2) / (n / 2);      // centre = bass, edges = treble
    // Auto-gain: scale against the recent loudest bin, so quiet songs still move the wave.
    const raw = freq && state?.status === 'Playing' ? freq[Math.floor(1 + k * k * 60)] / Math.max(90, wavePeak) : 0;
    const v = Math.min(1, raw) ** 1.4 * 58;
    wave[i] += (v - wave[i]) * (v > wave[i] ? .5 : .18);
    if (wave[i] > .4) waveOn = true;
  }
  if (!parts.length && !waveOn) { if (canvasDirty) { g.clearRect(0, 0, 1e4, 1e4); canvasDirty = false; } return; }
  canvasDirty = true;
  const s = +fx.dataset.scale, W = fx.width / s, H = fx.height / s;
  g.clearRect(0, 0, W, H);
  const [r, gg, b] = accent;
  g.globalCompositeOperation = 'lighter';
  parts = parts.filter(p => (p.life -= .018) > 0);
  for (const p of parts) {
    p.x += p.vx + Math.sin(p.tw + p.life * 8) * .15; p.y += p.vy; p.vx *= .965; p.vy = p.vy * .965 - .006;
    const a = Math.sin(p.life * Math.PI) * .7;      // fade in and out, no pop
    g.fillStyle = `rgba(${r},${gg},${b},${a * .45})`;
    g.beginPath(); g.arc(p.x, p.y, p.size * 3, 0, 7); g.fill();
    g.fillStyle = `rgba(255,255,255,${a})`;
    g.beginPath(); g.arc(p.x, p.y, p.size * .7, 0, 7); g.fill();
  }
  if (waveOn) { // a soft wave of light along the bottom edge
    const grad = g.createLinearGradient(0, H, 0, H - 62);
    grad.addColorStop(0, `rgba(${r},${gg},${b},.42)`); grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    g.fillStyle = grad;
    g.beginPath(); g.moveTo(0, H);
    const step = W / n;
    for (let i = 0; i < n; i++) {
      const x0 = i * step, x1 = (i + 1) * step;
      g.quadraticCurveTo(x0, H - wave[i], (x0 + x1) / 2, H - (wave[i] + wave[i + 1]) / 2);
    }
    g.lineTo(W, H); g.closePath(); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
}

/* ---------------- frame loop: 30 fps while playing, 4 fps otherwise ---------------- */
const fmt = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let lastSec = -1;

// A plain timer instead of requestAnimationFrame: no per-vsync wakeups on 120/144 Hz screens.
let discAngle = 0;
const disc = $('disc');
(function frame() {
  const busy = state?.status === 'Playing' || bass > .01 || parts.length;
  // Every visible change repaints the whole glass window, so: 20 fps while music plays, 4 fps otherwise.
  setTimeout(frame, busy ? 50 : 250);
  const t = performance.now();
  listen(t);
  react();
  if (state?.status === 'Playing') { discAngle = (discAngle + 3.3 + bass * 6) % 360; disc.style.rotate = discAngle.toFixed(1) + 'deg'; }
  if (state) {
    const live = state.status === 'Playing' ? Date.now() - state.updated : 0;
    const pos = Math.min(state.duration || Infinity, state.position + live);
    const q = Math.floor(pos / 250);                 // progress bar + clock: 4 updates a second is plenty
    if (q !== lastSec) {
      lastSec = q;
      $('track').style.setProperty('--prog', (state.duration ? pos / state.duration : 0).toFixed(4));
      $('cur').textContent = fmt(pos); $('dur').textContent = fmt(state.duration);
    }
    if (lines.length && lyricsShown()) {
      let i = -1;
      while (i + 1 < lines.length && lines[i + 1].t <= pos + LYRIC_LEAD) i++;
      if (i !== active) setActive(i);
      if (i >= 0) {
        // Fill across the line's sung time, capped so long instrumental gaps don't drag it out.
        const l = lines[i], next = lines[i + 1]?.t ?? state.duration;
        const span = Math.min(next - l.t, l.text.length * 75 + 900);
        const p = Math.min(1, (pos + LYRIC_LEAD - l.t) / span);
        $('lines').children[i].style.setProperty('--p', (p * 112).toFixed(1) + '%');
      }
    }
  }
  draw();
})();

/* ---------------- controls, layout, resize ---------------- */
for (const btn of document.querySelectorAll('.btn')) {
  btn.onclick = () => {
    window.player.control(btn.dataset.cmd);
    btn.animate([{ scale: 1 }, { scale: .82 }, { scale: 1.08 }, { scale: 1 }], { duration: 650, easing: 'cubic-bezier(.22,1,.36,1)' });
  };
  btn.onpointermove = e => {
    const r = btn.getBoundingClientRect();
    btn.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * .3 / zoom}px, ${(e.clientY - r.top - r.height / 2) * .3 / zoom}px)`;
  };
  btn.onpointerleave = () => { btn.style.transform = ''; };
}
$('close').onclick = () => window.player.quit();

// The design's short side is 340px; the window can be any shape. Wide windows put the cover on
// the left, tall ones stack a big cover over the text.
// Under 170px tall it becomes a compact strip, designed 130px tall.
function fit() {
  const W = innerWidth, H = innerHeight, mini = H < 170;
  zoom = mini ? H / 130 : Math.min(W, H) / 340;
  Object.assign(card.style, { zoom, width: W / zoom + 'px', height: H / zoom + 'px' });
  card.classList.toggle('mini', mini);
  card.classList.toggle('wide', !mini && W / H > 1.45);
  card.classList.toggle('tall', H / W > 1.25);
  sizeCanvas();
  if (active >= 0) setActive(active);
}
addEventListener('resize', fit); fit();

const grip = $('grip');
grip.onpointerdown = e => {
  grip.setPointerCapture(e.pointerId);
  const x0 = e.screenX, y0 = e.screenY, w0 = innerWidth, h0 = innerHeight;
  grip.onpointermove = ev => window.player.resize(w0 + ev.screenX - x0, h0 + ev.screenY - y0);
};
grip.onpointerup = () => { grip.onpointermove = null; window.player.resizeDone(); };

/* ---------------- liquid glass: live desktop refracted on the GPU ---------------- */
// The screen feed becomes a texture; a fragment shader bends it through a rounded-rect lens (steep at
// the rim, flat in the middle), splits colours slightly at the edge, frosts it with a mip-level blur and
// tints it darker when what's behind is bright. The CPU only uploads frames; the GPU does the rest,
// and nothing is drawn unless the screen behind or the widget's position changed.
const GLASS_FS = `#version 300 es
precision highp float;
uniform sampler2D tex;
uniform vec2 res;          // canvas size, device px
uniform vec4 crop;         // window rect inside the screen feed, 0..1
uniform vec4 btnA, btnB;   // side buttons: centre x, y, radius (device px), unused
uniform float dpr;
out vec4 outColor;

float sdRound(vec2 p, vec2 h, float r) { vec2 q = abs(p) - h + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
vec3 feed(vec2 px, float lod) { return textureLod(tex, crop.xy + clamp(px / res, 0., 1.) * crop.zw, lod).rgb; }

// Inward pull near the edge of a lens: makes the rim look thick and curved.
vec2 lens(vec2 p, vec2 h, float r, float depth, float strength) {
  float d = sdRound(p, h, r);
  vec2 e = vec2(1., 0.);
  vec2 n = normalize(vec2(sdRound(p + e, h, r) - sdRound(p - e, h, r), sdRound(p + e.yx, h, r) - sdRound(p - e.yx, h, r)) + 1e-6);
  float rim = pow(1. - clamp(-d / depth, 0., 1.), 2.6) * step(d, 0.);
  return -n * rim * strength;
}
vec2 bubble(vec2 px, vec4 b) {
  vec2 p = px - b.xy;
  float d = length(p) - b.z;
  if (d > 0.) return vec2(0.);
  float rim = pow(1. - clamp(-d / (b.z * .7), 0., 1.), 2.);
  return -normalize(p + 1e-6) * rim * b.z * .55 - p * .12;
}

void main() {
  vec2 px = vec2(gl_FragCoord.x, res.y - gl_FragCoord.y);
  vec2 c = res * .5;
  vec2 off = lens(px - c, c, 26. * dpr, 34. * dpr, 34. * dpr) - (px - c) * .03;
  off += bubble(px, btnA) + bubble(px, btnB);
  float lod = 2.4;                                   // ~6px frost
  vec3 col = vec3(feed(px + off, lod).r, feed(px + off * 1.06, lod).g, feed(px + off * 1.12, lod).b);
  float l = dot(col, vec3(.2126, .7152, .0722));
  col = mix(vec3(l), col, 1.55);                      // richer colour, like real glass
  float bg = dot(textureLod(tex, crop.xy + crop.zw * .5, 8.).rgb, vec3(.2126, .7152, .0722));
  col = mix(col, vec3(.035, .04, .06), clamp((bg - .18) * 1.1, .08, .72)); // bright desktop -> deeper tint
  outColor = vec4(col, 1.);
}`;

// Window position can arrive before the screen feed is ready, so keep it from the start.
let winPos = null, glassRender = null;
window.player.onWinPos(p => { winPos = p; glassRender?.(); }); // moving changes what's behind, even on a still screen

function startGlass(track) {
  const canvas = $('glass');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl || !track) return;
  const video = document.createElement('video');
  video.muted = true; video.srcObject = new MediaStream([track]); video.play();

  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
in vec2 p; void main() { gl_Position = vec4(p, 0., 1.); }`));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, GLASS_FS));
  gl.linkProgram(prog); gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const u = n => gl.getUniformLocation(prog, n);

  let hasFrame = false;
  glassRender = render;
  const resize = () => {
    const dpr = devicePixelRatio || 1;
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(u('res'), canvas.width, canvas.height);
    gl.uniform1f(u('dpr'), dpr);
    const btn = (el, loc) => { const r = el.getBoundingClientRect();
      gl.uniform4f(u(loc), (r.left + r.width / 2) * dpr, (r.top + r.height / 2) * dpr, r.width / 2 * dpr, 1); };
    const [prev, , next] = document.querySelectorAll('.btn');
    btn(prev, 'btnA'); btn(next, 'btnB');
    render();
  };
  addEventListener('resize', () => requestAnimationFrame(resize));
  resize();

  function render() {
    if (!winPos || !hasFrame) return;
    const { win, display } = winPos;
    gl.uniform4f(u('crop'), (win.x - display.x) / display.width, (win.y - display.y) / display.height,
      win.width / display.width, win.height / display.height);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    canvas.classList.add('on');
  };
  // Upload only when the capture delivers a new frame (it doesn't when the screen is still).
  const onFrame = () => {
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.generateMipmap(gl.TEXTURE_2D);
    hasFrame = true;
    render();
    video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
}
