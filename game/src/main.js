// Petal Prix — Blossom Bay Karting
// An original top-down kart racer: 8 karts, 3 laps, drift boosts, pick-up items,
// rubber-banding AI rivals, a minimap, procedural art and WebAudio sound.
// Controls: WASD / arrows drive · Shift drift · Space use item · P pause · R restart · M mute
'use strict';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');           // start | play | drift | finish (screenshot staging)
let W = 1280, H = 800, DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}
addEventListener('resize', resize); resize();

// ---------- deterministic RNG (decorations, AI flavour) ----------
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = a - b; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }

// ---------- track: a closed Catmull-Rom loop through Blossom Bay ----------
const CTRL = [
  [0, -980], [520, -900], [880, -560], [760, -140], [1020, 240], [760, 620],
  [260, 520], [-60, 860], [-560, 760], [-880, 380], [-640, -40], [-920, -420], [-520, -760],
];
const TRACK_W = 210; // half-width of the asphalt
const SAMPLES = [];
(function buildTrack() {
  const n = CTRL.length, per = 60;
  for (let i = 0; i < n; i++) {
    const p0 = CTRL[(i - 1 + n) % n], p1 = CTRL[i], p2 = CTRL[(i + 1) % n], p3 = CTRL[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      SAMPLES.push({ x, y });
    }
  }
  let len = 0;
  for (let i = 0; i < SAMPLES.length; i++) {
    const a = SAMPLES[i], b = SAMPLES[(i + 1) % SAMPLES.length];
    a.ang = Math.atan2(b.y - a.y, b.x - a.x);
    a.seg = Math.hypot(b.x - a.x, b.y - a.y); a.at = len; len += a.seg;
  }
  SAMPLES.total = len;
})();
const NS = SAMPLES.length;
function sampleAt(s) { // s = arc-length position, wraps
  s = ((s % SAMPLES.total) + SAMPLES.total) % SAMPLES.total;
  let lo = 0, hi = NS - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (SAMPLES[mid].at <= s) lo = mid; else hi = mid - 1; }
  const a = SAMPLES[lo], b = SAMPLES[(lo + 1) % NS], f = a.seg ? (s - a.at) / a.seg : 0;
  return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), ang: a.ang, idx: lo };
}
function nearestIdx(x, y, hint) { // local search around last known index (karts move continuously)
  let best = hint, bd = Infinity;
  for (let d = -40; d <= 40; d++) {
    const i = ((hint + d) % NS + NS) % NS, p = SAMPLES[i];
    const dd = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (dd < bd) { bd = dd; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bd) };
}

// ---------- scenery (seeded, kept off the asphalt) ----------
const rng = mulberry(20261223);
const trees = [], flowers = [], tents = [], clouds = [];
function offTrack(x, y, pad) {
  for (let i = 0; i < NS; i += 6) { const p = SAMPLES[i]; if ((p.x - x) ** 2 + (p.y - y) ** 2 < (TRACK_W + pad) ** 2) return false; }
  return true;
}
for (let i = 0; i < 900 && trees.length < 150; i++) {
  const x = -1500 + rng() * 3000, y = -1400 + rng() * 2800;
  if (offTrack(x, y, 60)) trees.push({ x, y, r: 34 + rng() * 46, hue: rng(), blossom: rng() < 0.45 });
}
for (let i = 0; i < 1400 && flowers.length < 420; i++) {
  const x = -1500 + rng() * 3000, y = -1400 + rng() * 2800;
  if (offTrack(x, y, 14)) flowers.push({ x, y, c: ['#ffd6e8', '#fff3b0', '#ffffff', '#ffb3c7'][i % 4], r: 3 + rng() * 4 });
}
for (let i = 0; i < 10; i++) {
  const s = sampleAt(SAMPLES.total * (i / 10) + 120), side = i % 2 ? 1 : -1;
  const x = s.x + Math.cos(s.ang + Math.PI / 2) * side * (TRACK_W + 130);
  const y = s.y + Math.sin(s.ang + Math.PI / 2) * side * (TRACK_W + 130);
  if (offTrack(x, y, 40)) tents.push({ x, y, c: ['#ef476f', '#118ab2', '#ffd166', '#06d6a0'][i % 4], a: rng() * 6.28 });
}
for (let i = 0; i < 14; i++) clouds.push({ x: -1600 + rng() * 3200, y: -1500 + rng() * 3000, r: 120 + rng() * 160, v: 4 + rng() * 7 });

// ---------- items ----------
const ITEMS = [
  { id: 'pepper', name: 'Pepper Boost', icon: '🌶', blurb: 'a fiery burst of speed' },
  { id: 'bubble', name: 'Bubble Shield', icon: '🫧', blurb: 'blocks one mishap' },
  { id: 'honey', name: 'Honey Slick', icon: '🍯', blurb: 'dropped behind you' },
  { id: 'kite', name: 'Tailwind Kite', icon: '🪁', blurb: 'a long gentle tailwind' },
];
const itemBoxes = [];
for (const frac of [0.10, 0.34, 0.58, 0.82]) {
  for (const lat of [-110, 0, 110]) {
    const s = sampleAt(SAMPLES.total * frac);
    itemBoxes.push({
      x: s.x + Math.cos(s.ang + Math.PI / 2) * lat,
      y: s.y + Math.sin(s.ang + Math.PI / 2) * lat,
      cool: 0, phase: rng() * 6.28,
    });
  }
}

// ---------- racers ----------
const RACERS = [
  { name: 'YOU', body: '#e63946', suit: '#fff1d6', skill: 1.0 },
  { name: 'Momo', body: '#ffb703', suit: '#5a3d00', skill: 0.965 },
  { name: 'Pip', body: '#06d6a0', suit: '#06372a', skill: 0.95 },
  { name: 'Suki', body: '#ef476f', suit: '#ffffff', skill: 0.975 },
  { name: 'Bruno', body: '#118ab2', suit: '#eaf6ff', skill: 0.94 },
  { name: 'Wren', body: '#9b5de5', suit: '#f3e8ff', skill: 0.955 },
  { name: 'Tako', body: '#f15bb5', suit: '#ffffff', skill: 0.93 },
  { name: 'Gus', body: '#00bbf9', suit: '#083344', skill: 0.945 },
];
const LAPS = 3;
let karts = [], slicks = [], particles = [], skids = [];
let state = 'title'; // title | countdown | race | finished
let countT = 0, raceT = 0, finishOrder = [], message = '', messageT = 0;
let cam = { x: 0, y: -980, zoom: 0.62 };
let muted = false, paused = false;

function gridSlot(i) { // two columns behind the start line (s = 0)
  const row = Math.floor(i / 2), col = i % 2;
  const s = sampleAt(-70 - row * 92);
  const lat = col ? 78 : -78;
  return { x: s.x + Math.cos(s.ang + Math.PI / 2) * lat, y: s.y + Math.sin(s.ang + Math.PI / 2) * lat, ang: s.ang };
}
function resetRace() {
  karts = RACERS.map((r, i) => {
    const g = gridSlot(i);
    return {
      ...r, i, x: g.x, y: g.y, ang: g.ang, vx: 0, vy: 0, speed: 0,
      idx: nearestIdx(g.x, g.y, 0).idx, prog: -70 - Math.floor(i / 2) * 92,
      lap: 1, item: null, boost: 0, shield: 0, spin: 0, drift: 0, driftDir: 0,
      finished: false, finishT: 0, place: i + 1, lat: (i % 2 ? 60 : -60), wob: rng() * 6.28,
      offroad: false, aiItemT: 2 + rng() * 5,
    };
  });
  slicks = []; particles = []; skids = []; finishOrder = [];
  raceT = 0; message = ''; messageT = 0; paused = false;
  for (const b of itemBoxes) b.cool = 0;
}
resetRace();

// ---------- sound: tiny procedural WebAudio ----------
let AC = null, engineOsc = null, engineGain = null;
function audio() {
  if (AC || muted) return;
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = AC.createOscillator(); engineOsc.type = 'sawtooth';
    const filt = AC.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 700;
    engineGain = AC.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(filt).connect(engineGain).connect(AC.destination); engineOsc.start();
  } catch (e) { AC = null; }
}
function beep(freq, dur, type = 'sine', vol = 0.12, slide = 0) {
  if (!AC || muted) return;
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur + 0.02);
}
const sfx = {
  count: (go) => beep(go ? 880 : 440, go ? 0.5 : 0.18, 'square', 0.1),
  pickup: () => { beep(660, 0.1, 'sine', 0.12); setTimeout(() => beep(990, 0.14, 'sine', 0.12), 70); },
  boost: () => beep(300, 0.45, 'sawtooth', 0.08, 700),
  spin: () => beep(700, 0.5, 'triangle', 0.12, -520),
  lap: () => { beep(784, 0.14, 'sine', 0.12); setTimeout(() => beep(1047, 0.22, 'sine', 0.12), 120); },
  fanfare: () => [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => beep(f, 0.32, 'triangle', 0.14), i * 150)),
};

// ---------- input ----------
const keys = {};
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (e.repeat) return;
  keys[e.key.toLowerCase()] = true; audio();
  if (e.key.toLowerCase() === 'm') { muted = !muted; if (engineGain) engineGain.gain.value = 0; }
  if (e.key.toLowerCase() === 'p' && state === 'race') paused = !paused;
  if (e.key.toLowerCase() === 'r') startCountdown();
  if ((e.key === ' ' || e.key === 'Enter') && (state === 'title' || state === 'finished')) startCountdown();
  if (e.key === ' ' && state === 'race' && !paused) useItem(karts[0]);
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('pointerdown', () => { audio(); if (state === 'title' || state === 'finished') startCountdown(); });
const down = (...ks) => ks.some((k) => keys[k]);

function startCountdown() {
  resetRace(); state = 'countdown'; countT = 3.6; audio();
  statusEl.textContent = 'Race starting. Three laps of Blossom Bay.';
}
function say(text) { message = text; messageT = 2.4; statusEl.textContent = text; }

// ---------- items in play ----------
function grantItem(k) {
  // trailing karts draw stronger items — the classic catch-up lottery
  const pool = k.place <= 2 ? [0, 1, 2] : k.place <= 5 ? [0, 0, 1, 2, 3] : [0, 3, 3, 1];
  k.item = ITEMS[pool[Math.floor(Math.random() * pool.length)]];
  if (k.i === 0) { sfx.pickup(); say(`${k.item.icon} ${k.item.name} — ${k.item.blurb}  (Space)`); }
}
function useItem(k) {
  if (!k.item || k.finished) return;
  const it = k.item; k.item = null;
  if (it.id === 'pepper') { k.boost = Math.max(k.boost, 1.6); if (k.i === 0) sfx.boost(); }
  if (it.id === 'kite') { k.boost = Math.max(k.boost, 3.2); k.kite = 3.2; if (k.i === 0) sfx.boost(); }
  if (it.id === 'bubble') { k.shield = 9; if (k.i === 0) beep(520, 0.25, 'sine', 0.1, 300); }
  if (it.id === 'honey') {
    slicks.push({ x: k.x - Math.cos(k.ang) * 46, y: k.y - Math.sin(k.ang) * 46, r: 34, life: 22, owner: k.i, grace: 1.2 });
    if (k.i === 0) beep(240, 0.2, 'triangle', 0.1, -80);
  }
}
function hitSlick(k) {
  if (k.shield > 0) { k.shield = 0; if (k.i === 0) { say('🫧 Bubble popped — saved!'); beep(900, 0.2, 'sine', 0.12, -400); } return; }
  k.spin = 1.15; k.boost = 0;
  if (k.i === 0) { sfx.spin(); say('🍯 Honey! You spun out!'); }
}

// ---------- simulation ----------
function driveKart(k, ctl, dt) {
  // grass is forgiving but slow; a boost still punches through it
  const maxSpeed = (k.offroad ? 248 : 430) * (k.i === 0 ? 1 : k.skill) * (k.boost > 0 ? 1.42 : 1);
  if (k.spin > 0) { k.spin -= dt; k.ang += dt * 11; ctl.throttle = 0; }
  const fwd = Math.cos(k.ang), fwdY = Math.sin(k.ang);
  k.speed = k.vx * fwd + k.vy * fwdY;
  // steering sharpens with speed, fades at a standstill
  const steerAuthority = clamp(Math.abs(k.speed) / 160, 0, 1) * (k.speed < 0 ? -1 : 1);
  const drifting = ctl.drift && Math.abs(k.speed) > 240 && ctl.steer !== 0;
  if (drifting && k.driftDir === 0) k.driftDir = ctl.steer;
  if (!ctl.drift || Math.abs(k.speed) < 180) {
    if (k.drift > 0.55) { k.boost = Math.max(k.boost, 0.5 + k.drift * 0.45); if (k.i === 0) sfx.boost(); }
    k.drift = 0; k.driftDir = 0;
  }
  if (k.driftDir !== 0) {
    k.drift += dt;
    k.ang += k.driftDir * 2.55 * steerAuthority * dt;
    if (Math.random() < 0.75) particles.push({ x: k.x - fwd * 22, y: k.y - fwdY * 22, vx: -k.vx * 0.12 + (Math.random() - 0.5) * 60, vy: -k.vy * 0.12 + (Math.random() - 0.5) * 60, life: 0.5, r: 5 + Math.random() * 7, c: k.drift > 1.1 ? '#ffd166' : '#e8f6ff' });
    if (k.i === 0 || Math.random() < 0.4) skids.push({ x: k.x - fwd * 20, y: k.y - fwdY * 20, life: 6 });
  } else {
    k.ang += ctl.steer * 2.35 * steerAuthority * dt;
  }
  const accel = ctl.throttle > 0 ? 355 : ctl.throttle < 0 ? -300 : 0;
  k.vx += Math.cos(k.ang) * accel * dt;
  k.vy += Math.sin(k.ang) * accel * dt;
  // grip: kill sideways velocity (less while drifting, so the kart slides)
  const nf = { x: Math.cos(k.ang), y: Math.sin(k.ang) };
  const along = k.vx * nf.x + k.vy * nf.y;
  const sideX = k.vx - nf.x * along, sideY = k.vy - nf.y * along;
  const grip = Math.exp(-(k.driftDir ? 2.1 : 9.5) * dt);
  k.vx = nf.x * along + sideX * grip;
  k.vy = nf.y * along + sideY * grip;
  // drag toward the speed cap
  const sp = Math.hypot(k.vx, k.vy);
  const drag = Math.exp(-(sp > maxSpeed ? 1.6 : 0.28) * dt);
  k.vx *= drag; k.vy *= drag;
  if (ctl.throttle === 0 && sp < 14) { k.vx = 0; k.vy = 0; }
  k.x += k.vx * dt; k.y += k.vy * dt;
  if (k.boost > 0) {
    k.boost -= dt;
    particles.push({ x: k.x - nf.x * 30, y: k.y - nf.y * 30, vx: -nf.x * 190 + (Math.random() - 0.5) * 70, vy: -nf.y * 190 + (Math.random() - 0.5) * 70, life: 0.34, r: 7 + Math.random() * 9, c: Math.random() < 0.5 ? '#ff9f1c' : '#ffd166' });
  }
  if (k.shield > 0) k.shield -= dt;
  if (k.kite > 0) k.kite -= dt;
  // progress along the loop (unwrap laps)
  const near = nearestIdx(k.x, k.y, k.idx);
  const prevAt = SAMPLES[k.idx].at, newAt = SAMPLES[near.idx].at;
  let delta = newAt - prevAt;
  if (delta > SAMPLES.total / 2) delta -= SAMPLES.total;
  if (delta < -SAMPLES.total / 2) delta += SAMPLES.total;
  k.prog += delta; k.idx = near.idx;
  k.offroad = near.dist > TRACK_W - 6;
  const lapNow = Math.floor(k.prog / SAMPLES.total) + 1;
  if (lapNow > k.lap && !k.finished) {
    k.lap = lapNow;
    if (k.i === 0 && lapNow <= LAPS) { sfx.lap(); say(lapNow === LAPS ? '🏁 Final lap!' : `Lap ${lapNow} of ${LAPS}`); }
  }
  if (!k.finished && k.prog >= SAMPLES.total * LAPS) {
    k.finished = true; k.finishT = raceT; finishOrder.push(k);
    if (k.i === 0) {
      state = 'finished'; sfx.fanfare();
      statusEl.textContent = `Finished in place ${finishOrder.length}.`;
    }
  }
}
function aiControl(k, dt) {
  // aim at a point up the road; racing line wanders, rivals avoid each other a little
  const look = 150 + Math.abs(k.speed) * 0.55;
  k.wob += dt * 0.35;
  let lat = Math.sin(k.wob + k.i * 1.7) * 72;
  for (const o of karts) {
    if (o === k) continue;
    const dx = o.x - k.x, dy = o.y - k.y, d2 = dx * dx + dy * dy;
    if (d2 < 130 * 130 && dx * Math.cos(k.ang) + dy * Math.sin(k.ang) > 0) lat += (k.lat >= o.lat ? 95 : -95);
  }
  k.lat = lerp(k.lat, clamp(lat, -TRACK_W + 55, TRACK_W - 55), dt * 1.6);
  const t = sampleAt(k.prog + look);
  const tx = t.x + Math.cos(t.ang + Math.PI / 2) * k.lat;
  const ty = t.y + Math.sin(t.ang + Math.PI / 2) * k.lat;
  const want = Math.atan2(ty - k.y, tx - k.x);
  const diff = angDiff(want, k.ang);
  // rubber band: keep the pack honest but beatable
  const gap = karts[0].prog - k.prog;
  const pace = clamp(1 + gap / 9000, 0.94, 1.045);
  const corner = clamp(1 - Math.abs(diff) * 0.55, 0.45, 1);
  const target = 430 * k.skill * pace * corner * (k.boost > 0 ? 1.4 : 1);
  k.aiItemT -= dt;
  if (k.item && k.aiItemT <= 0) { useItem(k); k.aiItemT = 3 + Math.random() * 6; }
  // detour to an item box when empty-handed and one is near the line
  if (!k.item) {
    for (const b of itemBoxes) {
      if (b.cool > 0) continue;
      const dx = b.x - k.x, dy = b.y - k.y;
      if (dx * dx + dy * dy < 340 * 340 && dx * Math.cos(k.ang) + dy * Math.sin(k.ang) > 40) {
        const bd = angDiff(Math.atan2(dy, dx), k.ang);
        return { steer: clamp(bd * 2.2, -1, 1), throttle: 1, drift: Math.abs(bd) > 0.62 && Math.abs(k.speed) > 300 };
      }
    }
  }
  return {
    steer: clamp(diff * 2.4, -1, 1),
    throttle: k.speed < target ? 1 : (k.speed > target + 90 ? -0.6 : 0),
    drift: Math.abs(diff) > 0.58 && Math.abs(k.speed) > 300,
  };
}
function step(dt) {
  if (state === 'countdown') {
    const before = Math.ceil(countT);
    countT -= dt;
    const after = Math.ceil(countT);
    if (after !== before && after >= 0) sfx.count(after === 0);
    if (countT <= 0) { state = 'race'; say('GO! 🏁'); }
    return;
  }
  if (state !== 'race' && state !== 'finished') return;
  if (paused) return;
  raceT += dt;
  if (messageT > 0) messageT -= dt;
  for (const b of itemBoxes) if (b.cool > 0) b.cool -= dt;
  for (const s of slicks) { s.life -= dt; if (s.grace > 0) s.grace -= dt; }
  slicks = slicks.filter((s) => s.life > 0);
  const me = karts[0];
  const ctl = state === 'finished'
    ? aiControl(me, dt) // victory lap on autopilot behind the results card
    : {
        steer: (down('arrowleft', 'a') ? -1 : 0) + (down('arrowright', 'd') ? 1 : 0),
        throttle: down('arrowup', 'w') ? 1 : down('arrowdown', 's') ? -1 : 0,
        drift: down('shift'),
      };
  driveKart(me, ctl, dt);
  for (let i = 1; i < karts.length; i++) driveKart(karts[i], aiControl(karts[i], dt), dt);
  // kart-vs-kart bumps: soft circles, momentum shared
  for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
    const a = karts[i], b = karts[j];
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0 && d < 52) {
      const push = (52 - d) / 2, ux = dx / d, uy = dy / d;
      a.x -= ux * push; a.y -= uy * push; b.x += ux * push; b.y += uy * push;
      const rvx = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
      if (rvx > 0) { a.vx -= ux * rvx * 0.55; a.vy -= uy * rvx * 0.55; b.vx += ux * rvx * 0.55; b.vy += uy * rvx * 0.55; if (i === 0) beep(160, 0.12, 'triangle', 0.1); }
    }
  }
  // pickups & slicks
  for (const k of karts) {
    if (!k.item) for (const b of itemBoxes) {
      if (b.cool <= 0 && (b.x - k.x) ** 2 + (b.y - k.y) ** 2 < 46 * 46) { b.cool = 6; grantItem(k); break; }
    }
    if (k.spin <= 0) for (const s of slicks) {
      if (s.owner === k.i && s.grace > 0) continue;
      if ((s.x - k.x) ** 2 + (s.y - k.y) ** 2 < (s.r + 16) ** 2) { s.life = 0; hitSlick(k); break; }
    }
  }
  // places by progress (finishers keep their order)
  const ranked = [...karts].sort((a, b) => (b.finished - a.finished) || (a.finished ? a.finishT - b.finishT : b.prog - a.prog));
  ranked.forEach((k, i) => { k.place = i + 1; });
  for (const p of particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  particles = particles.filter((p) => p.life > 0);
  for (const s of skids) s.life -= dt;
  skids = skids.filter((s) => s.life > 0);
  for (const c of clouds) { c.x += c.v * dt; if (c.x > 1900) c.x = -1900; }
  if (engineOsc && !muted) {
    engineOsc.frequency.value = 55 + Math.abs(me.speed) * 0.42 + (me.boost > 0 ? 40 : 0);
    engineGain.gain.value = state === 'race' ? 0.028 : 0;
  }
}

// ---------- drawing ----------
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function pathTrack(width, style, dash) {
  ctx.beginPath();
  for (let i = 0; i <= NS; i += 2) { const p = SAMPLES[i % NS]; if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); }
  ctx.closePath();
  ctx.lineWidth = width; ctx.strokeStyle = style; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.setLineDash(dash || []); ctx.stroke(); ctx.setLineDash([]);
}
function drawWorld(t) {
  // meadow with mowing stripes
  ctx.fillStyle = '#7ec850'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(cam.zoom, cam.zoom); ctx.translate(-cam.x, -cam.y);
  ctx.fillStyle = 'rgba(255,255,255,0.055)';
  const stripe = 260, x0 = Math.floor((cam.x - W / cam.zoom) / stripe) * stripe;
  for (let x = x0; x < cam.x + W / cam.zoom; x += stripe * 2) ctx.fillRect(x, cam.y - H / cam.zoom, stripe, (H / cam.zoom) * 2);
  // infield pond
  ctx.fillStyle = '#57b8d6';
  ctx.beginPath(); ctx.ellipse(60, -60, 330, 210, 0.4, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(-30, -110, 150, 60, 0.4, 0, 6.29); ctx.fill();
  // kerbs, asphalt, centre line
  pathTrack(TRACK_W * 2 + 34, '#f4f1de');
  for (let i = 0; i < NS; i += 10) { // red kerb blocks
    const a = SAMPLES[i], b = SAMPLES[(i + 5) % NS];
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
    ctx.lineWidth = TRACK_W * 2 + 34; ctx.strokeStyle = (i / 10) % 2 ? '#e63946' : '#f4f1de'; ctx.stroke();
  }
  pathTrack(TRACK_W * 2, '#4a4e69');
  pathTrack(TRACK_W * 2 - 26, '#565b7a');
  pathTrack(7, 'rgba(255,255,255,0.75)', [46, 54]);
  // start / finish checker band
  const s0 = sampleAt(0), nx = Math.cos(s0.ang + Math.PI / 2), ny = Math.sin(s0.ang + Math.PI / 2);
  const fx = Math.cos(s0.ang), fy = Math.sin(s0.ang);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 14; c++) {
    const lat = -TRACK_W + (c + 0.5) * (TRACK_W * 2 / 14), lon = (r - 1) * 26;
    ctx.fillStyle = (r + c) % 2 ? '#22223b' : '#ffffff';
    ctx.save(); ctx.translate(s0.x + nx * lat + fx * lon, s0.y + ny * lat + fy * lon); ctx.rotate(s0.ang);
    ctx.fillRect(-13, -(TRACK_W / 14), 26, TRACK_W * 2 / 14); ctx.restore();
  }
  // skid marks & honey
  ctx.fillStyle = 'rgba(30,30,40,0.35)';
  for (const s of skids) { ctx.globalAlpha = clamp(s.life / 6, 0, 1) * 0.5; ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, 6.29); ctx.fill(); }
  ctx.globalAlpha = 1;
  for (const s of slicks) {
    ctx.fillStyle = 'rgba(245,166,35,0.85)';
    ctx.beginPath(); ctx.ellipse(s.x, s.y, s.r, s.r * 0.72, 0.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,225,150,0.9)';
    ctx.beginPath(); ctx.ellipse(s.x - 8, s.y - 7, s.r * 0.42, s.r * 0.26, 0.5, 0, 6.29); ctx.fill();
  }
  // item boxes: spinning gift diamonds
  for (const b of itemBoxes) {
    if (b.cool > 0) continue;
    const bob = Math.sin(t * 3 + b.phase) * 6, r = 27;
    ctx.save(); ctx.translate(b.x, b.y + bob); ctx.rotate(t * 1.8 + b.phase);
    ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 8;
    const grad = ctx.createLinearGradient(-r, -r, r, r);
    grad.addColorStop(0, '#ffe29a'); grad.addColorStop(0.5, '#ffb703'); grad.addColorStop(1, '#fb8500');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(0, -r); ctx.lineTo(r, 0); ctx.lineTo(0, r); ctx.lineTo(-r, 0); ctx.closePath(); ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    ctx.strokeStyle = '#fff7e0'; ctx.lineWidth = 4; ctx.stroke();
    ctx.rotate(-(t * 1.8 + b.phase));
    ctx.font = 'bold 30px "Trebuchet MS",Verdana,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#7c3f00'; ctx.fillText('?', 0, 2);
    ctx.restore();
  }
  // flowers, tents, trees (painter order by y with karts handled below for trees only)
  for (const f of flowers) { ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.29); ctx.fill(); }
  for (const tn of tents) {
    ctx.save(); ctx.translate(tn.x, tn.y); ctx.rotate(tn.a);
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(8, 12, 62, 40, 0, 0, 6.29); ctx.fill();
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? '#ffffff' : tn.c;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.arc(0, 0, 58, (i / 8) * 6.283, ((i + 1) / 8) * 6.283); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, 6.29); ctx.fill();
    ctx.restore();
  }
  for (const p of particles) {
    ctx.globalAlpha = clamp(p.life * 2.4, 0, 1); ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const drawables = [
    ...trees.map((tr) => ({ y: tr.y, fn: () => drawTree(tr) })),
    ...karts.map((k) => ({ y: k.y, fn: () => drawKart(k, t) })),
  ].sort((a, b) => a.y - b.y);
  for (const d of drawables) d.fn();
  // drifting cloud shadows
  ctx.fillStyle = 'rgba(40,70,90,0.13)';
  for (const c of clouds) { ctx.beginPath(); ctx.ellipse(c.x, c.y, c.r, c.r * 0.45, 0, 0, 6.29); ctx.fill(); }
  ctx.restore();
}
function drawTree(tr) {
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath(); ctx.ellipse(tr.x + 10, tr.y + 14, tr.r * 0.95, tr.r * 0.6, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#7a4a21'; ctx.fillRect(tr.x - 5, tr.y - 4, 10, 16);
  const base = tr.blossom ? ['#f7a8c4', '#fbc2d6', '#f78fb3'] : ['#2d9d5f', '#3cb371', '#57cc7a'];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.256 + tr.hue * 3, rr = tr.r * (i === 0 ? 0.72 : 0.5);
    ctx.fillStyle = base[i % 3];
    ctx.beginPath(); ctx.arc(tr.x + Math.cos(a) * tr.r * 0.42, tr.y + Math.sin(a) * tr.r * 0.34 - 8, rr, 0, 6.29); ctx.fill();
  }
  if (tr.blossom) {
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    for (let i = 0; i < 6; i++) { const a = i * 1.05 + tr.hue * 9; ctx.beginPath(); ctx.arc(tr.x + Math.cos(a) * tr.r * 0.55, tr.y + Math.sin(a) * tr.r * 0.4 - 10, 4, 0, 6.29); ctx.fill(); }
  }
}
function drawKart(k, t) {
  ctx.save(); ctx.translate(k.x, k.y);
  // shadow + shield bubble
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(5, 10, 34, 24, k.ang, 0, 6.29); ctx.fill();
  if (k.shield > 0) {
    ctx.fillStyle = 'rgba(140,220,255,0.28)'; ctx.strokeStyle = 'rgba(200,245,255,0.9)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 46 + Math.sin(t * 6) * 3, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-16, -20, 13, 7, -0.7, 0, 6.29); ctx.fill();
  }
  ctx.rotate(k.ang);
  const lean = k.driftDir ? k.driftDir * 0.16 : clamp(angDiff(k.ang, Math.atan2(k.vy, k.vx) || k.ang), -0.2, 0.2) * 0.4;
  ctx.rotate(lean);
  // wheels
  ctx.fillStyle = '#22223b';
  for (const [wx, wy] of [[18, -24], [18, 24], [-20, -25], [-20, 25]]) { roundRect(wx - 11, wy - 7, 22, 14, 5); ctx.fill(); }
  ctx.fillStyle = '#9a8c98';
  for (const [wx, wy] of [[18, -24], [18, 24], [-20, -25], [-20, 25]]) { ctx.beginPath(); ctx.arc(wx, wy, 4.5, 0, 6.29); ctx.fill(); }
  // body: rounded nose, side pods, seat, spoiler
  ctx.fillStyle = k.body;
  roundRect(-30, -21, 62, 42, 16); ctx.fill();
  ctx.beginPath(); ctx.ellipse(30, 0, 16, 17, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; roundRect(-6, -21, 30, 9, 4); ctx.fill(); roundRect(-6, 12, 30, 9, 4); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; roundRect(-26, -15, 30, 30, 10); ctx.fill(); // cockpit
  ctx.fillStyle = k.body; roundRect(-38, -26, 10, 52, 4); ctx.fill();             // spoiler
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 17px "Trebuchet MS",Verdana,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(k.i + 1), 22, 1);
  // driver: suit shoulders + helmet with visor and stripe
  ctx.fillStyle = k.suit; ctx.beginPath(); ctx.ellipse(-8, 0, 15, 16, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = k.body; ctx.beginPath(); ctx.arc(-4, 0, 13.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-4, 0, 13.5, -0.5, 0.5); ctx.lineTo(-4, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#22223b'; roundRect(2, -9, 9, 18, 4); ctx.fill(); // visor
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; roundRect(4, -7, 3, 6, 2); ctx.fill();
  ctx.restore();
  // name tag + place pip
  ctx.font = 'bold 15px "Trebuchet MS",Verdana,sans-serif'; ctx.textAlign = 'center';
  const label = `${k.place} · ${k.name}`;
  const w = ctx.measureText(label).width + 16;
  ctx.fillStyle = k.i === 0 ? 'rgba(230,57,70,0.92)' : 'rgba(34,34,59,0.72)';
  roundRect(k.x - w / 2, k.y - 66, w, 22, 11); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.fillText(label, k.x, k.y - 54);
  if (k.kite > 0) { // tailwind kite fluttering above
    const kx = k.x - Math.cos(k.ang) * 70, ky = k.y - 78 + Math.sin(t * 7 + k.i) * 7;
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(k.x, k.y - 14); ctx.quadraticCurveTo((k.x + kx) / 2, ky + 34, kx, ky); ctx.stroke();
    ctx.save(); ctx.translate(kx, ky); ctx.rotate(Math.sin(t * 5) * 0.3);
    ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(16, 0); ctx.lineTo(0, 26); ctx.lineTo(-16, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ef476f'; ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(16, 0); ctx.lineTo(0, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}
function fmtTime(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60), cs = Math.floor((s % 1) * 100);
  return `${m}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(24,26,48,0.78)'; roundRect(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2; ctx.stroke();
}
function drawHUD(t) {
  const me = karts[0];
  // position + lap, top-left
  panel(18, 16, 238, 104);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffd166'; ctx.font = '900 54px "Trebuchet MS",Verdana,sans-serif';
  ctx.fillText(`${me.place}${['st', 'nd', 'rd'][me.place - 1] || 'th'}`, 34, 72);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px "Trebuchet MS",Verdana,sans-serif';
  ctx.fillText(`LAP ${Math.min(me.lap, LAPS)}/${LAPS}`, 150, 52);
  ctx.font = '17px "Trebuchet MS",Verdana,sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText(fmtTime(raceT), 150, 80);
  ctx.fillText(`${Math.round(Math.abs(me.speed) * 0.36)} km/h`, 150, 104);
  // item slot, top-right
  panel(W - 150, 16, 132, 104);
  ctx.textAlign = 'center'; ctx.fillStyle = '#cfe3ff'; ctx.font = 'bold 14px "Trebuchet MS",Verdana,sans-serif';
  ctx.fillText('ITEM · SPACE', W - 84, 40);
  if (me.item) {
    ctx.font = '46px "Trebuchet MS",Verdana,sans-serif'; ctx.fillText(me.item.icon, W - 84, 92);
    ctx.font = 'bold 13px "Trebuchet MS",Verdana,sans-serif'; ctx.fillStyle = '#ffd166';
    ctx.fillText(me.item.name, W - 84, 112);
  } else {
    ctx.font = '34px "Trebuchet MS",Verdana,sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillText('—', W - 84, 90);
  }
  // standings strip, left under the panel
  panel(18, 132, 196, 8 * 24 + 16);
  ctx.textAlign = 'left'; ctx.font = 'bold 16px "Trebuchet MS",Verdana,sans-serif';
  [...karts].sort((a, b) => a.place - b.place).forEach((k, i) => {
    const y = 158 + i * 24;
    ctx.fillStyle = k.body; ctx.beginPath(); ctx.arc(38, y - 5, 7, 0, 6.29); ctx.fill();
    ctx.fillStyle = k.i === 0 ? '#ffd166' : '#ffffff';
    ctx.fillText(`${k.place}. ${k.name}${k.finished ? ' 🏁' : ''}`, 54, y);
  });
  // minimap, bottom-right
  const mw = 218, mh = 196, mx = W - mw - 18, my = H - mh - 18;
  panel(mx, my, mw, mh);
  const sx = (x) => mx + mw / 2 + x * 0.082, sy = (y) => my + mh / 2 + y * 0.082;
  ctx.beginPath();
  for (let i = 0; i <= NS; i += 4) { const p = SAMPLES[i % NS]; if (i === 0) ctx.moveTo(sx(p.x), sy(p.y)); else ctx.lineTo(sx(p.x), sy(p.y)); }
  ctx.closePath(); ctx.lineWidth = 13; ctx.strokeStyle = '#565b7a'; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.stroke();
  const s0 = sampleAt(0);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(sx(s0.x) - 5, sy(s0.y) - 2, 10, 4);
  for (const k of [...karts].sort((a, b) => b.i - a.i)) {
    ctx.fillStyle = k.body; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = k.i === 0 ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(sx(k.x), sy(k.y), k.i === 0 ? 7 : 5, 0, 6.29); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = '#cfe3ff'; ctx.font = 'bold 13px "Trebuchet MS",Verdana,sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('BLOSSOM BAY', mx + mw / 2, my + 20);
  // centre message
  if (messageT > 0 && message) {
    ctx.font = '900 34px "Trebuchet MS",Verdana,sans-serif'; ctx.textAlign = 'center';
    const w = ctx.measureText(message).width + 44;
    panel(W / 2 - w / 2, 26, w, 58);
    ctx.fillStyle = '#ffd166'; ctx.fillText(message, W / 2, 66);
  }
  if (paused) {
    ctx.fillStyle = 'rgba(20,22,44,0.55)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 56px "Trebuchet MS",Verdana,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('PAUSED', W / 2, H / 2);
    ctx.font = '20px "Trebuchet MS",Verdana,sans-serif'; ctx.fillText('P to resume · R to restart', W / 2, H / 2 + 42);
  }
  // controls footer
  ctx.font = '15px "Trebuchet MS",Verdana,sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.shadowColor = 'rgba(0,0,0,0.6)'; ctx.shadowBlur = 4;
  ctx.fillText('WASD / arrows drive · Shift drift (hold through a corner, release for boost) · Space item · P pause · R restart · M mute', 20, H - 18);
  ctx.shadowBlur = 0;
}
function drawTitle(t) {
  ctx.fillStyle = 'rgba(24,26,48,0.42)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 92px "Trebuchet MS",Verdana,sans-serif';
  ctx.lineWidth = 14; ctx.strokeStyle = '#22223b'; ctx.strokeText('PETAL PRIX', W / 2, 168);
  const grad = ctx.createLinearGradient(0, 90, 0, 180);
  grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.55, '#ffd166'); grad.addColorStop(1, '#fb8500');
  ctx.fillStyle = grad; ctx.fillText('PETAL PRIX', W / 2, 168);
  ctx.font = 'bold 27px "Trebuchet MS",Verdana,sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 6;
  ctx.fillText('🌸  Blossom Bay Karting — 8 karts · 3 laps · first across the line wins  🌸', W / 2, 214);
  ctx.shadowBlur = 0;
  panel(W / 2 - 330, H - 252, 660, 196);
  ctx.fillStyle = '#ffffff'; ctx.font = 'bold 21px "Trebuchet MS",Verdana,sans-serif';
  const lines = [
    'Drive:  WASD or arrow keys        Drift:  hold Shift in corners',
    'Release a long drift for a boost · grab ? boxes for items',
    '🌶 Pepper Boost   🫧 Bubble Shield   🍯 Honey Slick   🪁 Tailwind Kite',
  ];
  lines.forEach((l, i) => ctx.fillText(l, W / 2, H - 198 + i * 36));
  const pulse = 1 + Math.sin(t * 4) * 0.045;
  ctx.save(); ctx.translate(W / 2, H - 92); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e63946'; roundRect(-190, -30, 380, 58, 29); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#ffffff'; ctx.font = '900 27px "Trebuchet MS",Verdana,sans-serif';
  ctx.fillText('▶  PRESS SPACE TO RACE', 0, 10);
  ctx.restore();
}
function drawCountdown() {
  const n = Math.ceil(countT);
  ctx.textAlign = 'center';
  ctx.font = '900 170px "Trebuchet MS",Verdana,sans-serif';
  ctx.lineWidth = 20; ctx.strokeStyle = '#22223b';
  const label = n > 0 ? String(n) : 'GO!';
  ctx.strokeText(label, W / 2, H / 2 + 30);
  ctx.fillStyle = n > 0 ? '#ffd166' : '#06d6a0';
  ctx.fillText(label, W / 2, H / 2 + 30);
  ctx.font = 'bold 24px "Trebuchet MS",Verdana,sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 6;
  ctx.fillText('On the grid at Blossom Bay — hold W / ↑ to launch!', W / 2, H / 2 + 92);
  ctx.shadowBlur = 0;
}
function drawResults() {
  const me = karts[0];
  const ranked = [...karts].sort((a, b) => a.place - b.place);
  ctx.fillStyle = 'rgba(24,26,48,0.45)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 300, 92, 600, 500);
  ctx.textAlign = 'center';
  ctx.font = '900 54px "Trebuchet MS",Verdana,sans-serif'; ctx.fillStyle = '#ffd166';
  ctx.fillText(me.place === 1 ? '🏆 YOU WIN!' : `🏁 ${me.place}${['st', 'nd', 'rd'][me.place - 1] || 'th'} PLACE`, W / 2, 168);
  ctx.font = 'bold 20px "Trebuchet MS",Verdana,sans-serif'; ctx.fillStyle = '#cfe3ff';
  ctx.fillText(`Blossom Bay · 3 laps · your time ${fmtTime(me.finishT || raceT)}`, W / 2, 202);
  ctx.textAlign = 'left'; ctx.font = 'bold 24px "Trebuchet MS",Verdana,sans-serif';
  ranked.forEach((k, i) => {
    const y = 252 + i * 40;
    if (k.i === 0) { ctx.fillStyle = 'rgba(255,209,102,0.2)'; roundRect(W / 2 - 268, y - 29, 536, 38, 10); ctx.fill(); }
    ctx.fillStyle = k.body; ctx.beginPath(); ctx.arc(W / 2 - 232, y - 8, 11, 0, 6.29); ctx.fill();
    ctx.fillStyle = k.i === 0 ? '#ffd166' : '#ffffff';
    ctx.fillText(`${k.place}.  ${k.name}`, W / 2 - 206, y);
    ctx.textAlign = 'right';
    ctx.fillText(k.finished ? fmtTime(k.finishT) : 'racing…', W / 2 + 252, y);
    ctx.textAlign = 'left';
  });
  ctx.textAlign = 'center'; ctx.font = 'bold 21px "Trebuchet MS",Verdana,sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('Press Space or R to race again', W / 2, 566);
}

// ---------- screenshot staging (?shot=…) : real game state, posed ----------
function stageShot() {
  if (!SHOT) return;
  if (SHOT === 'start') { state = 'countdown'; countT = 2.4; }
  if (SHOT === 'play' || SHOT === 'drift') {
    state = 'race'; raceT = 74.32;
    const base = SAMPLES.total * 0.36;
    const poses = [0, 130, -150, 260, -300, 420, -470, 560];
    karts.forEach((k, i) => {
      const s = sampleAt(base + poses[i]);
      const lat = [-60, 70, 40, -90, 95, -30, 60, -70][i];
      k.x = s.x + Math.cos(s.ang + Math.PI / 2) * lat;
      k.y = s.y + Math.sin(s.ang + Math.PI / 2) * lat;
      k.ang = s.ang + (i === 0 && SHOT === 'drift' ? 0.42 : 0.05);
      k.vx = Math.cos(s.ang) * 390; k.vy = Math.sin(s.ang) * 390; k.speed = 390;
      k.prog = SAMPLES.total + base + poses[i]; k.lap = 2;
      k.idx = nearestIdx(k.x, k.y, s.idx).idx;
    });
    karts[0].item = ITEMS[0]; karts[0].boost = 1.2;
    if (SHOT === 'drift') { karts[0].drift = 1.3; karts[0].driftDir = 1; }
    karts[3].shield = 5; karts[5].kite = 2.5;
    slicks.push({ x: karts[2].x - 90, y: karts[2].y + 40, r: 34, life: 20, owner: 4, grace: 0 });
    say('Lap 2 of 3 — chase Momo, mind the honey!');
    const ranked = [...karts].sort((a, b) => b.prog - a.prog);
    ranked.forEach((k, i) => { k.place = i + 1; });
  }
  if (SHOT === 'finish') {
    state = 'finished'; raceT = 58.42;
    const order = [0, 3, 1, 5, 2, 7, 4, 6];
    order.forEach((ki, place) => {
      const k = karts[ki];
      k.place = place + 1; k.finished = place < 5; k.finishT = 58.42 + place * 0.83; k.lap = 3;
      const s = sampleAt(300 - place * 130);
      k.x = s.x + Math.cos(s.ang + Math.PI / 2) * (place % 2 ? 70 : -70);
      k.y = s.y + Math.sin(s.ang + Math.PI / 2) * (place % 2 ? 70 : -70);
      k.ang = s.ang; k.prog = SAMPLES.total * 3 - place * 130;
      k.idx = nearestIdx(k.x, k.y, s.idx).idx;
    });
    finishOrder = order.slice(0, 5).map((i) => karts[i]);
  }
}
stageShot();

// ---------- main loop ----------
let last = performance.now(), simT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (SHOT) dt = 0; // staged screenshots hold still
  simT += dt;
  // fixed-ish substeps keep bumps and slicks stable at any refresh rate
  const steps = Math.max(1, Math.round(dt / (1 / 120)));
  for (let i = 0; i < steps; i++) step(dt / steps);
  const me = karts[0];
  const focus = state === 'title' || state === 'countdown'
    ? { x: me.x + 130, y: me.y - 40 }
    : { x: me.x + me.vx * 0.32, y: me.y + me.vy * 0.32 };
  const targetZoom = clamp(Math.min(W, H) / 1150, 0.5, 0.86) * (state === 'title' ? 0.82 : 1);
  if (SHOT || state === 'title') { cam.x = focus.x; cam.y = focus.y; cam.zoom = targetZoom; }
  else {
    cam.x = lerp(cam.x, focus.x, 1 - Math.exp(-5 * dt));
    cam.y = lerp(cam.y, focus.y, 1 - Math.exp(-5 * dt));
    cam.zoom = lerp(cam.zoom, targetZoom, 1 - Math.exp(-3 * dt));
  }
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  drawWorld(simT + (SHOT ? 2.2 : 0));
  if (state === 'title') { drawHUD(simT); drawTitle(simT); }
  else if (state === 'countdown') { drawHUD(simT); drawCountdown(); }
  else if (state === 'finished') { drawHUD(simT); drawResults(); }
  else drawHUD(simT);
}
requestAnimationFrame(frame);
// Small read-only hook for automated play-tests (and curious tinkerers in devtools).
window.PetalPrix = { get karts() { return karts; }, get state() { return state; }, get raceT() { return raceT; }, trackLength: SAMPLES.total, startCountdown };
