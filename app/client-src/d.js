
// ── audio: music, ambience, effects, narration ────────────────────────────
const SND = { ctx: null, master: null, music: null, sfx: null, vo: null, raw: {}, buf: {}, wait: {}, voNow: null };
const LOOPS = {};
const VO_KEYS = ['intro', 'crossed', 'face', 'choose', 'march', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'fallen1', 'fallen2', 'reflect', 'cairn', 'again', 'ending', 'gauto', 'guide', 'lost', 'blow'];
function fetchAudio(n, file = n) { fetch(`/assets/audio/${file}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => { SND.raw[n] = b; if (SND.ctx) decode(n); }).catch(() => {}); }
const VO_LANGS = ['en', 'zh', 'ja', 'vi', 'tl', 'fr', 'de', 'es', 'ur', 'ar']; // recorded narration besides Korean (Higgsfield, ElevenLabs v4); the rest read the subtitle
const VO_DIR = LANG === 'ko' ? '' : VO_LANGS.includes(LANG) ? LANG + '/' : null;
if (!LAB) { ['m_fear', 'm_hope', 'shofar', 'collapse', 'steps', 'river', 'chime', 'shout', 'birds', 'fire'].forEach(fetchAudio); if (VO_DIR !== null) VO_KEYS.forEach((k) => fetchAudio('vo_' + k, VO_DIR + 'vo_' + k)); }
function decode(n) {
  const raw = SND.raw[n]; if (!raw) return; delete SND.raw[n];
  SND.ctx.decodeAudioData(raw, (b) => { SND.buf[n] = b; (SND.wait[n] || []).forEach((f) => f()); SND.wait[n] = []; }, () => {});
}
function startAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC || SND.ctx) return;
  try { SND.ctx = new AC(); } catch { return; }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older browsers */ }
  try { const el = new Audio('/assets/audio/silence.mp3'); el.loop = true; el.setAttribute('playsinline', ''); el.play().catch(() => {}); SND.keep = el; } catch { /* ignore */ }
  const c = SND.ctx, bus = (to) => { const g = c.createGain(); g.connect(to); return g; };
  SND.master = bus(c.destination); SND.master.gain.value = SET.sound ? 0.9 : 0;
  SND.music = bus(SND.master); SND.sfx = bus(SND.master); SND.vo = bus(SND.master); SND.vo.gain.value = 1.15;
  Object.keys(SND.raw).forEach(decode);
  // wind: filtered noise, always there, never loud
  const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
  const src = c.createBufferSource(); src.buffer = nb; src.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.5;
  LOOPS.wind = c.createGain(); LOOPS.wind.gain.value = 0; src.connect(f); f.connect(LOOPS.wind); LOOPS.wind.connect(SND.sfx); src.start();
}
function mkLoop(n, vol, bus, rate) {
  if (!SND.ctx) return null; const g = SND.ctx.createGain(); g.gain.value = vol; g.connect(bus || SND.sfx);
  const go = () => { const s = SND.ctx.createBufferSource(); s.buffer = SND.buf[n]; s.loop = true; if (rate) s.playbackRate.value = rate; s.connect(g); s.start(); };
  if (SND.buf[n]) go(); else (SND.wait[n] = SND.wait[n] || []).push(go);
  return g;
}
function play(n, vol = 1, bus) {
  if (!SND.ctx || !SND.buf[n]) return null; const s = SND.ctx.createBufferSource(), g = SND.ctx.createGain();
  s.buffer = SND.buf[n]; g.gain.value = vol; s.connect(g); g.connect(bus || SND.sfx); s.start(); return { s, g };
}
function fade(g, v, sec) { if (!g || !SND.ctx) return; const t = SND.ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(v, t + sec); }
function drum(vol = 0.7) { // a low frame-drum thump, synthesised
  if (!SND.ctx) return; const c = SND.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.32);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
  o.connect(g); g.connect(SND.sfx); o.start(t); o.stop(t + 1);
}
function speak(key) { // narration; ducks the music while it talks
  if (VO_DIR === null) return 0; // no recorded voice in this language: the subtitle is read
  if (!SND.ctx || !SET.voice) return 0; const b = SND.buf['vo_' + key]; if (!b) return 0;
  if (SND.voNow) { try { SND.voNow.stop(); } catch { /* already ended */ } }
  const s = SND.ctx.createBufferSource(); s.buffer = b; s.connect(SND.vo); s.start(); SND.voNow = s;
  fade(SND.music, 0.5, 0.3); s.onended = () => { if (SND.voNow === s) { SND.voNow = null; fade(SND.music, 1, 0.9); } };
  return b.duration;
}
document.addEventListener('visibilitychange', () => { if (!SND.ctx) return; if (document.hidden) SND.ctx.suspend(); else SND.ctx.resume(); });

// ── net: a private room per browser keeps the progress record ─────────────
const NET = { ws: null, tries: 0, replay: [] };
function pid() { try { let id = localStorage.getItem('hf:game:playerId'); if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('hf:game:playerId', id); } return id; } catch { return 'guest' + Math.floor(performance.now()); } }
function netConnect() {
  try {
    const id = pid(), proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws/p-${encodeURIComponent(id)}`); NET.ws = ws;
    ws.addEventListener('open', () => {
      NET.tries = 0; ws.send(JSON.stringify({ type: 'join', playerId: id })); ws.send(JSON.stringify({ type: 'reset' }));
      for (const action of NET.replay) ws.send(JSON.stringify({ type: 'action', action }));
    });
    ws.addEventListener('close', () => { if (NET.tries++ < 4) setTimeout(netConnect, 1500 * NET.tries); });
    ws.addEventListener('error', () => {});
  } catch { /* offline play is fine */ }
}
function netSend(action) { NET.replay.push(action); try { if (NET.ws && NET.ws.readyState === 1) NET.ws.send(JSON.stringify({ type: 'action', action })); } catch { /* ignore */ } }
setInterval(() => { try { if (NET.ws && NET.ws.readyState === 1) NET.ws.send('__ping'); } catch { /* ignore */ } }, 30000);

// ── input: keyboard + touch stick + drag look + gamepad ───────────────────
const input = { jx: 0, jy: 0, jrun: false, joyId: null, lookId: null, jox: 0, joy: 0, lx: 0, ly: 0, lastLook: -9, padA: false, padY: false, padX: false };
const keys = new Set();
const typing = () => document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName);
const joyEl = $('#joy'), knobEl = $('#knob');
function endJoy() { input.joyId = null; input.jx = input.jy = 0; input.jrun = false; joyEl.hidden = true; joyEl.classList.remove('run'); }
function dropInput() { keys.clear(); endJoy(); input.lookId = null; }
addEventListener('blur', dropInput);
addEventListener('keydown', (e) => {
  if (typing()) return;
  if (e.code === 'Escape' || e.code === 'KeyP') { togglePause(); return; }
  if (G.paused) return;
  keys.add(e.code);
  if (G.phase === 'intro') { skipIntro(); return; }
  if (e.code === 'Space' && !ACT.on) { if (!e.repeat) jump(); e.preventDefault(); }
  else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') { pressAction(); e.preventDefault(); }
  if (e.code === 'KeyF' && !e.repeat) setAuto(!AUTO.on, true);
  if (e.code === 'KeyG' && !e.repeat) jumpToLight();
  if (e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', (e) => {
  if (G.phase === 'intro') { skipIntro(); return; }
  if (ACT.on && horn && horn.visible) { V1.copy(horn.position).project(camera); const sx = (V1.x * 0.5 + 0.5) * innerWidth, sy = (-V1.y * 0.5 + 0.5) * innerHeight; if (V1.z < 1 && Math.hypot(sx - e.clientX, sy - e.clientY) < 96) { pressAction(); return; } }
  TAP.id = e.pointerId; TAP.x = e.clientX; TAP.y = e.clientY; TAP.t = performance.now();
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.5 && input.joyId === null) {
    input.joyId = e.pointerId; input.jox = e.clientX; input.joy = e.clientY; joyEl.hidden = false; joyEl.style.left = e.clientX + 'px'; joyEl.style.top = e.clientY + 'px'; knobEl.style.transform = 'translate(0px,0px)';
  } else if (input.lookId === null) { input.lookId = e.pointerId; input.lx = e.clientX; input.ly = e.clientY; }
  try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === input.joyId) {
    let dx = e.clientX - input.jox, dy = e.clientY - input.joy; const d = Math.hypot(dx, dy), m = 54; input.jrun = d > m * 1.45; joyEl.classList.toggle('run', input.jrun); if (d > m) { dx *= m / d; dy *= m / d; }
    input.jx = dx / m; input.jy = -dy / m; knobEl.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (e.pointerId === input.lookId) {
    CAM.yaw -= (e.clientX - input.lx) * 0.0056; CAM.pitch = clamp(CAM.pitch + (e.clientY - input.ly) * 0.004, SET.fp ? -0.6 : 0.06, 0.95); input.lx = e.clientX; input.ly = e.clientY; input.lastLook = G.now;
  }
});
const TAP = { id: null, x: 0, y: 0, t: 0 };
function pointerEnd(e) { if (e.pointerId === input.joyId) endJoy(); if (e.pointerId === input.lookId) input.lookId = null; }
canvas.addEventListener('pointerup', (e) => { // a short tap on the light itself goes straight there
  const tap = e.pointerId === TAP.id && performance.now() - TAP.t < 650 && Math.hypot(e.clientX - TAP.x, e.clientY - TAP.y) < 26; TAP.id = null;
  pointerEnd(e); if (!tap) return; { const now = performance.now(), dbl = now - (TAP.lastUp || 0) < 320 && Math.hypot(e.clientX - (TAP.lx || 0), e.clientY - (TAP.ly || 0)) < 60; TAP.lastUp = dbl ? 0 : now; TAP.lx = e.clientX; TAP.ly = e.clientY; if (dbl && G.phase === 'play') { jump(); return; } } const c = hitNpc(e.clientX, e.clientY); if (c) { stat('인물 탭:' + (c.role || 'npc')); if (c.role === 'horn') hornCall(c); else npcTalk(c); } else if (hitHero(e.clientX, e.clientY)) { stat('주인공 탭'); heroTalk(); } else if (tapAnimal(e.clientX, e.clientY)) { /* it answered */ } else if (hitStone(e.clientX, e.clientY)) tapStone(); else if (hitHouseItem(e.clientX, e.clientY)) lookItem(hitHouseItem(e.clientX, e.clientY)); else if (hitPortal(e.clientX, e.clientY)) hitPortal(e.clientX, e.clientY)(); else if (hitPalm(e.clientX, e.clientY)) walkToPalm(hitPalm(e.clientX, e.clientY)); else if (hitLight(e.clientX, e.clientY)) jumpToLight();
});
canvas.addEventListener('pointercancel', (e) => { TAP.id = null; pointerEnd(e); });
const AX = { x: 0, y: 0, run: false };
function readAxes() {
  let x = input.jx, y = input.jy;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1; if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1; if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  const pads = navigator.getGamepads ? navigator.getGamepads() : []; let a = false, yb = false, xb = false, run = input.jrun || keys.has('ShiftLeft') || keys.has('ShiftRight');
  for (const gp of pads) {
    if (!gp) continue; const dz = (v) => (Math.abs(v) > 0.18 ? v : 0); x += dz(gp.axes[0] || 0); y -= dz(gp.axes[1] || 0);
    const lx = dz(gp.axes[2] || 0); if (lx) { CAM.yaw -= lx * 0.04; input.lastLook = G.now; }
    if (gp.buttons[0] && gp.buttons[0].pressed) a = true; if (gp.buttons[3] && gp.buttons[3].pressed) yb = true;
    if ((gp.buttons[1] && gp.buttons[1].pressed) || (gp.buttons[10] && gp.buttons[10].pressed)) run = true; if (gp.buttons[2] && gp.buttons[2].pressed) xb = true;
  }
  if (a && !input.padA) pressAction(); input.padA = a; if (yb && !input.padY) setAuto(!AUTO.on, true); input.padY = yb;
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  if (xb && !input.padX) jump(); input.padX = xb;
  AX.x = x; AX.y = y; AX.run = run;
}

// ── jump, and the people walking with you ─────────────────────────────────
function jump() {
  if (G.phase !== 'play' || G.paused || G.kneel || RIDE.on || ACT.going || P.jh > 0.001 || P.jv > 0) return;
  P.jv = CFG.jumpV; buzz(12); stat('점프');
}
function hitNpc(sx, sy) { // is this tap on one of the companions? anywhere on the body counts
  if (G.phase !== 'play' && G.phase !== 'beat') return null; let best = null, bd = Infinity;
  for (const c of PROC.on ? COMP.concat(PROC.people) : COMP) {
    if (!c.on || Math.hypot(c.x - P.x, c.z - P.z) > 40) continue;
    V1.set(c.x, (c.y || 0) + 0.1, c.z).project(camera); V2.set(c.x, (c.y || 0) + 1.75, c.z).project(camera); if (V1.z > 1 || V2.z > 1) continue;
    const ax = (V1.x * 0.5 + 0.5) * innerWidth, ay = (-V1.y * 0.5 + 0.5) * innerHeight, bx = (V2.x * 0.5 + 0.5) * innerWidth, by = (-V2.y * 0.5 + 0.5) * innerHeight;
    const L = Math.hypot(bx - ax, by - ay) || 1, t = clamp(((sx - ax) * (bx - ax) + (sy - ay) * (by - ay)) / (L * L), 0, 1), d = Math.hypot(ax + (bx - ax) * t - sx, ay + (by - ay) * t - sy);
    if (d < Math.max(34, L * 0.34) && d < bd) { bd = d; best = c; }
  }
  return best;
}
canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && input.lookId === null) canvas.style.cursor = hitNpc(e.clientX, e.clientY) || hitHero(e.clientX, e.clientY) ? 'pointer' : ''; });
const BUBBLE = canvasTex(128, 128, (c) => { // a soft speech mark: a filled bubble with three dots, no outline
  c.clearRect(0, 0, 128, 128); c.fillStyle = 'rgba(246,238,220,.94)'; c.beginPath(); if (c.roundRect) c.roundRect(14, 22, 100, 64, 30); else { const x = 14, y = 22, w = 100, h = 64, r = 30; c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); } c.fill();
  c.beginPath(); c.moveTo(48, 80); c.lineTo(40, 104); c.lineTo(66, 82); c.closePath(); c.fill();
  c.fillStyle = 'rgba(60,46,26,.85)'; for (const x of [44, 64, 84]) { c.beginPath(); c.arc(x, 54, 6.5, 0, TAU); c.fill(); }
});
function npcBubbles(dt) {
  { const el = $('#npcSay'); if (el.classList.contains('on')) el.classList.remove('on'); return; }
  const say = $('#npcSay'), c = NPC.cur; let show = false;
  if (c === HERO_TALK) { c.x = P.x; c.z = P.z; c.y = (P.y || 0) - 0.15; }
  if (c && G.now < NPC.until && G.phase === 'play') { V1.set(c.x, (c.y || 0) + 2.05, c.z).project(camera); if (V1.z < 1 && Math.abs(V1.x) < 1.1 && Math.abs(V1.y) < 1.1) { show = true; say.style.left = clamp((V1.x * 0.5 + 0.5) * innerWidth, 150, innerWidth - 150) + 'px'; say.style.top = Math.max(90, (-V1.y * 0.5 + 0.5) * innerHeight) + 'px'; } }
  say.classList.toggle('on', show);
  for (const c of COMP) {
    if (!c.on) continue;
    if (!c.bub) { c.bub = new THREE.Sprite(new THREE.SpriteMaterial({ map: BUBBLE, transparent: true, depthWrite: false, opacity: 0, fog: false })); c.bub.scale.setScalar(0.42); c.holder.add(c.bub); }
    const near = G.phase === 'play' && c.talk < G.now && Math.hypot(c.x - P.x, c.z - P.z) < 12;
    c.bub.material.opacity = damp(c.bub.material.opacity, near ? 0.9 : 0, 5, dt); c.bub.visible = c.bub.material.opacity > 0.02;
    c.bub.position.y = 2.02 + Math.sin(G.now * 2.2 + c.lag) * 0.04;
  }
}
const NPC = { n: {}, buf: {}, busy: false };
function npcScene() { return G.stage === 3 ? 'march' : G.stage === 4 ? (G.collapsed ? 'fallen' : 'gate') : G.stage === 5 ? (G.now - (G.tCol || 0) < 30 ? 'fallen' : 'ruins') : G.stage >= 6 ? 'again' : 'hello'; }
function hitHero(sx, sy) { // the pilgrim you walk as: tap anywhere on the body
  if ((G.phase !== 'play' && G.phase !== 'beat') || !HERO.body || !HERO.body.visible) return false;
  const y = P.y || 0; V1.set(P.x, y + 0.1, P.z).project(camera); V2.set(P.x, y + 1.7, P.z).project(camera); if (V1.z > 1 || V2.z > 1) return false;
  const ax = (V1.x * 0.5 + 0.5) * innerWidth, ay = (-V1.y * 0.5 + 0.5) * innerHeight, bx = (V2.x * 0.5 + 0.5) * innerWidth, by = (-V2.y * 0.5 + 0.5) * innerHeight;
  const L = Math.hypot(bx - ax, by - ay) || 1, t = clamp(((sx - ax) * (bx - ax) + (sy - ay) * (by - ay)) / (L * L), 0, 1), dd = Math.hypot(ax + (bx - ax) * t - sx, ay + (by - ay) * t - sy);
  return dd < Math.max(34, L * 0.34);
}
const ANIMAL_H = { dog: 0.62, sheep: 0.85, goat: 0.95, donkey: 1.55, ox: 1.6, hen: 0.42, chick: 0.14 }, ANIMAL_N = { dog: 2 }, ANIMAL_BUF = {};
const RIDE = { on: false, a: null, t: 0, k: 0, lift: 0 }; // up on the donkey, sit a while, and down again
function rideStart(a) {
  if (RIDE.on || G.phase !== 'play' || G.kneel || ACT.going) return; if (AUTO.on) setAuto(false, true); dropInput();
  a.look = 0; Object.assign(RIDE, { on: true, a, t: 0, x0: P.x, z0: P.z }); stat('나귀 타기'); buzz(14);
}
function rideUpdate(dt) {
  if (!RIDE.on) { RIDE.k = 0; RIDE.lift = 0; return; }
  const a = RIDE.a, ax = a.px ?? a.x, az = a.pz ?? a.z, ry = a.ryNow ?? a.ry, T = (RIDE.t += dt), up = 0.9, stay = 5.2, down = 0.9;
  const back = groundY(ax, az) + 1.36 * a.s, hips = HERO.hipsH || 0.95, L = Math.max(0, back - groundY(ax, az) - hips + 0.07); // the top of the pack saddle, not the donkey's spine: the rider sits on the load, legs down outside the saddlebags
  const lx = Math.cos(ry), lz = -Math.sin(ry), sx = ax + lx * 1.05, sz = az + lz * 1.05; let e;
  if (T < up) { e = smooth(T / up); P.x = lerp(RIDE.x0, ax, e); P.z = lerp(RIDE.z0, az, e); RIDE.k = e; RIDE.lift = L * Math.min(1, e * 1.3); P.heading = lerpAngle(P.heading, ry, e); }
  else if (T < up + stay) { P.x = ax; P.z = az; P.heading = ry; RIDE.k = 1; RIDE.lift = L + Math.sin((T - up) * 5.2) * 0.012; }
  else if (T < up + stay + down) { e = smooth((T - up - stay) / down); P.x = lerp(ax, sx, e); P.z = lerp(az, sz, e); RIDE.k = 1 - e; RIDE.lift = L * Math.max(0, 1 - e * 1.3); P.heading = ry; }
  else { RIDE.on = false; RIDE.k = 0; RIDE.lift = 0; P.x = sx; P.z = sz; }
}
function tapAnimal(sx, sy) { // the nearest animal under the finger calls out, and turns to look
  if ((G.phase !== 'play' && G.phase !== 'beat') || typeof ANIMALS === 'undefined') return false;
  let best = null, bd = 1e9;
  for (const a of ANIMALS) {
    const x = a.px ?? a.x, z = a.pz ?? a.z, dist = Math.hypot(x - P.x, z - P.z); if (dist > 30) continue;
    const h = (ANIMAL_H[a.kind] || 0.8) * a.s, y = a.y; V1.set(x, y + h * 0.1, z).project(camera); V2.set(x, y + h, z).project(camera); if (V1.z > 1 || V2.z > 1) continue;
    const ax = (V1.x * 0.5 + 0.5) * innerWidth, ay = (-V1.y * 0.5 + 0.5) * innerHeight, by = (-V2.y * 0.5 + 0.5) * innerHeight, r = Math.max(30, Math.abs(ay - by) * 0.75);
    const d = Math.hypot(sx - ax, sy - (ay + by) / 2); if (d < r && d < bd) { bd = d; best = a; }
  }
  if (!best) return false;
  if (!RIDE.on) best.look = G.now + 2.6; buzz(8); stat('동물 탭:' + best.kind);
  if (SND.ctx && SET.sound) {
    if (SND.ctx.state !== 'running') SND.ctx.resume().catch(() => {});
    const key = best.kind + '_' + (1 + Math.floor(Math.random() * (ANIMAL_N[best.kind] || 1))), dist = Math.hypot((best.px ?? best.x) - P.x, (best.pz ?? best.z) - P.z);
    const go = (b) => { const s = SND.ctx.createBufferSource(), g = SND.ctx.createGain(); s.buffer = b; s.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = 1.1 / (1 + dist / 7); s.connect(g); g.connect(SND.sfx); s.start(); };
    if (ANIMAL_BUF[key]) go(ANIMAL_BUF[key]);
    else fetch(`/assets/audio/animal_${key}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((ab) => SND.ctx.decodeAudioData(ab)).then((b) => { ANIMAL_BUF[key] = b; go(b); }).catch(() => {});
  }
  if (best.kind === 'donkey' && Math.hypot((best.px ?? best.x) - P.x, (best.pz ?? best.z) - P.z) < 7) rideStart(best);
  return true;
}
const HERO_TALK = { x: 0, y: 0, z: 0, holder: null, role: 'self' };
function heroTalk() {
  const sc = npcScene(), k = sc + '_self'; let n = (NPC.n[k] || 0) + 1; if (!STR.npc[k + '_' + n]) n = 1; NPC.n[k] = n;
  const key = k + '_' + n, line = STR.npc[key] || STR.npc['hello_self_1'];
  const c = HERO_TALK; c.x = P.x; c.z = P.z; c.y = (P.y || 0) - 0.15; c.talk = G.now + 4.5; buzz(8); NPC.cur = c; NPC.until = G.now + 4.5;
  const el = $('#npcSay'); el.innerHTML = ''; const who = document.createElement('small'); who.textContent = STR.npcName.self; el.append(who, document.createTextNode(line));
  if (LANG !== 'ko' || !SND.ctx || !SET.voice) { say(line, 4.5); return; }
  if (SND.ctx.state !== 'running') SND.ctx.resume().catch(() => {});
  const go = (b) => { if (SND.voNow) { try { SND.voNow.stop(); } catch { /* ended */ } } const s = SND.ctx.createBufferSource(); s.buffer = b; s.connect(SND.vo); s.start(); SND.voNow = s; NPC.until = G.now + Math.max(4.5, b.duration + 1.2); fade(SND.music, 0.5, 0.3); s.onended = () => { if (SND.voNow === s) { SND.voNow = null; fade(SND.music, 1, 0.9); } }; };
  if (NPC.buf[key]) { go(NPC.buf[key]); return; }
  fetch(`/assets/audio/npc_${key}.mp3?v=3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((a) => SND.ctx.decodeAudioData(a)).then((b) => { NPC.buf[key] = b; if (NPC.cur === c && NPC.until > G.now) go(b); }).catch(() => {});
}
function npcTalk(c) {
  const sc = npcScene(), role = c.role || 'priest', k = sc + '_' + role; let n = (NPC.n[k] || 0) + 1; if (!STR.npc[k + '_' + n]) n = 1; NPC.n[k] = n;
  const key = k + '_' + n, line = STR.npc[key] || STR.npc['hello_' + role + '_1'];
  c.talk = G.now + 4.5; buzz(8); NPC.cur = c; NPC.until = G.now + 4.5;
  const el = $('#npcSay'); el.innerHTML = ''; const who = document.createElement('small'); who.textContent = STR.npcName[role] || ''; el.append(who, document.createTextNode(line));
  if (LANG !== 'ko' || !SND.ctx || !SET.voice) { say(line, 4.5); return; }
  if (SND.ctx.state !== 'running') SND.ctx.resume().catch(() => {});
  const go = (b) => { if (SND.voNow) { try { SND.voNow.stop(); } catch { /* ended */ } } const s = SND.ctx.createBufferSource(); s.buffer = b; s.connect(SND.vo); s.start(); SND.voNow = s; c.talk = G.now + b.duration + 0.6; NPC.until = G.now + Math.max(4.5, b.duration + 1.2); fade(SND.music, 0.5, 0.3); s.onended = () => { if (SND.voNow === s) { SND.voNow = null; fade(SND.music, 1, 0.9); } }; };
  if (NPC.buf[key]) { go(NPC.buf[key]); return; }
  fetch(`/assets/audio/npc_${key}.mp3?v=3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((a) => SND.ctx.decodeAudioData(a)).then((b) => { NPC.buf[key] = b; if (c.talk > G.now) go(b); }).catch(() => {});
}

$('#jumpBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); jump(); });

// ── HUD helpers ────────────────────────────────────────────────────────────
const subsEl = $('#subs'); let subsOff = 0;
function say(key, sec = 5.5) { // subtitle + narration; key is a line id (or raw text)
  const dur = STR.lines[key] ? speak(key) : 0;
  subsEl.textContent = STR.lines[key] || key; subsEl.classList.add('on'); $('#subBand').classList.add('on'); subsOff = G.now + Math.max(sec, dur + 1.3);
}
const dots = [...document.querySelectorAll('#dots i')], lamps = [...document.querySelectorAll('#days i')];
function sceneCard(n) {
  const s = STR.stages[n], el = $('#scard'); $('#scardNo').textContent = s.no; $('#scardName').textContent = s.name; el.classList.add('on');
  clearTimeout(sceneCard.t); sceneCard.t = setTimeout(() => el.classList.remove('on'), 2900);
}
function setStage(n, quiet) {
  G.stage = n; const s = STR.stages[n]; $('#chipNo').textContent = s.no; $('#chipName').textContent = s.name; $('#goal').textContent = s.goal;
  dots.forEach((d, i) => d.classList.toggle('on', i < n));
  $('#days').hidden = n !== 3; document.body.classList.toggle('march', n === 3);
  if (!quiet) { sceneCard(n); if (n > 1) netSend({ type: 'advance', to: n }); }
  if (n >= 2 && n <= 5) store('jericho:save', { stage: n, fear: G.fear ? G.fear.id : null, day: G.day, easy: AUTO.easy });
}
function setLamps(hold) { // lit: the days walked; glowing softly: the day you are walking now. `hold` keeps the old name up while its night card shows
  lamps.forEach((l, i) => { l.classList.toggle('on', i < G.day); l.classList.toggle('now', !hold && i === G.day); }); if (!hold) $('#days b').textContent = STR.dayNames[Math.min(G.day, 6)];
}
function setAuto(on, byUser) {
  if (on && (!G.target || G.phase !== 'play')) on = false;
  AUTO.on = on; if (byUser) AUTO.want = on; $('#auto').classList.toggle('on', on); $('#auto').classList.remove('nudge');
  if (on && byUser) { hideHint(); buzz(15); }
}
function cine(on) { document.body.classList.toggle('cine', on); }
const ACT = { on: false, t: 0, going: false, done: null };
function showAction(done) { ACT.on = true; ACT.t = 0; ACT.going = false; ACT.done = done; ACT.nag = G.now + 15; $('#act').hidden = false; $('#auto').hidden = true; $('#act').style.setProperty('--p', 0); document.body.classList.add('acting'); }
function hideAction() { ACT.on = false; ACT.going = false; $('#act').hidden = true; document.body.classList.remove('acting'); }
function pressAction() { if (!ACT.on || ACT.going || G.phase !== 'play') return; ACT.going = true; ACT.snd = play('shofar', 1); $('#act').classList.add('held'); buzz([40, 30, 200]); }
function updateAction(dt) {
  if (ACT.on && !ACT.going && G.phase === 'play' && G.now > ACT.nag) { ACT.nag = G.now + 15; say('blow', 6); } // a gentle reminder if the horn waits
  if (!ACT.on || !ACT.going) return; ACT.t += dt;
  $('#act').style.setProperty('--p', clamp(ACT.t / CFG.blowSeconds, 0, 1));
  if (ACT.t >= CFG.blowSeconds) { const f = ACT.done; hideAction(); $('#act').classList.remove('held'); f(); }
}
function showHint(text) { $('#hintText').textContent = text; $('#hint').classList.remove('off'); }
function hideHint() { $('#hint').classList.add('off'); }
// what the phone shows while the sound plays (the Dynamic Island, the lock screen): the red seal, not the browser's guess
if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') { try { navigator.mediaSession.metadata = new MediaMetadata({ title: document.title, artist: LANG === 'ko' ? '여호수아 6장' : 'Joshua 6', artwork: [192, 512].map((n) => ({ src: `/icons/icon-${n}.png?v=seal`, sizes: `${n}x${n}`, type: 'image/png' })) }); } catch (e) { /* not on this browser */ } }
