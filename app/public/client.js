/**
 * 그럼에도, 사랑하시기에 — a six-scene 3D walk around Jericho.
 * Rendering, input and scene flow run here; src/logic.js keeps the
 * authoritative progress record on the server (one private room per player).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const DEBUG = qs.has('debug');
const COARSE = matchMedia('(pointer: coarse)').matches;

// ── strings: every player-visible line lives here ──────────────────────────
const STR = {
  lead: '여리고 앞에 선 순례자가 되어 여섯 장면을 걷습니다. 두려움을 마주하고, 그저 걷고, 나팔을 불어 보세요.',
  info: '전시 〈그럼에도, 사랑하시기에〉 · 2026.12.7 – 12.11 · 을지트윈타워 3F OOOH',
  loading: '불러오는 중…',
  start: '걷기 시작',
  hintTouch: '왼쪽을 끌어 걷기 · 오른쪽을 끌어 둘러보기',
  hintKeys: 'WASD · 방향키로 걷기 · 드래그로 둘러보기',
  stages: [null,
    { no: '01', name: '건너다', goal: '갈라진 물 사이, 빛나는 길로 요단강을 건너세요' },
    { no: '02', name: '마주하다', goal: '빛기둥까지 걸어가 여리고 성을 마주하세요' },
    { no: '03', name: '나아가다', goal: '빛을 따라 성 둘레를 걸으세요' },
    { no: '04', name: '무너지다', goal: COARSE ? '버튼을 길게 눌러 나팔을 부세요' : '스페이스 키(또는 버튼)를 길게 눌러 나팔을 부세요' },
    { no: '05', name: '돌아보다', goal: '무너진 성 한가운데, 빛으로 걸어가세요' },
    { no: '06', name: '다시, 나아가다', goal: '꽃이 핀 길을 자유롭게 걸어 보세요' }],
  intro: '강 앞에 섰습니다.\n물이 갈라진 길로, 한 걸음 내디뎌 보세요.',
  crossed: '건넜습니다.\n들어선 것만으로, 이미 두려움을 한 번 이겨낸 것입니다.',
  face: '높고 견고한 성이 앞을 막고 있습니다.\n피하지 말고, 가까이 가서 마주해 보세요.',
  chooseH: '당신 앞의 여리고는 무엇인가요?',
  chooseP: '지금 가장 높게 느껴지는 벽 하나를 골라 주세요. 성벽에 새겨집니다.',
  march: '무너뜨리려 애쓰지 않아도 됩니다.\n빛을 따라, 그저 성 둘레를 걸으세요.',
  days: [
    '첫째 날.\n아무 일도 일어나지 않았습니다.',
    '둘째 날.\n그래도 걸었습니다.',
    '셋째 날.\n성은 여전히 높습니다.',
    '넷째 날.\n돌아보니, 혼자 걷는 길이 아니었습니다.',
    '다섯째 날.\n침묵 속에서도 약속은 그대로입니다.',
    '여섯째 날.\n오늘도 한 걸음이면 충분합니다.',
    '일곱째 날.\n이제 나팔을 들 시간입니다.'],
  dayNames: ['첫째 날', '둘째 날', '셋째 날', '넷째 날', '다섯째 날', '여섯째 날', '일곱째 날'],
  blow: '나팔\n불기',
  fallen1: '여리고가 무너졌습니다.',
  fallen2: '두려움 그 자체였던 성.\n그 잔해 사이로, 꽃이 피어납니다.',
  reflect: '무너진 성 한가운데로 걸어가\n지나온 길을 돌아보세요.',
  writeH: '돌아보다',
  writeP: '나의 여리고 앞에서 느낀 마음을 한 줄 적어 보세요. 이 기기에만 남습니다.',
  notePh: '예) 무서웠지만, 그래도 한 걸음 걸었다.',
  skip: '건너뛰기',
  keep: '남기기',
  save: '카드 저장',
  roam: '계속 걷기',
  replay: '처음부터',
  again: '메시지 카드',
  free: '두려움을 마주한 것이 끝이 아닙니다.\n일상에서도, 함께 걷는 분이 계십니다.',
  cardTop: 'JERICHO  ·  STILL, HIS LOVE',
  cardTitle: ['그럼에도,', '사랑하시기에'],
  cardMine: '나의 여리고',
  cardCore: '그럼에도 우리를 사랑하시고, 선한 길로 이끄시는 하나님',
  cardWhen: '2026.12.7 – 12.11  ·  을지트윈타워 3F OOOH',
  cardWho: '광림교회 청년선교국 달레트팀 × 미술인선교회',
};
const FEARS = [
  { id: 'anxiety', label: '불안', msg: '염려가 가득한 날에도, 함께 걷는 분이 계십니다.', ref: '여호수아 1:9' },
  { id: 'loneliness', label: '외로움', msg: '혼자 도는 길이 아니었습니다. 처음부터 함께였습니다.', ref: '이사야 41:10' },
  { id: 'failure', label: '실패', msg: '무너진 자리는 끝이 아니라, 꽃이 피는 자리입니다.', ref: '예레미야애가 3:22–23' },
  { id: 'tomorrow', label: '내일', msg: '보이지 않는 내일도, 선한 길 위에 놓여 있습니다.', ref: '예레미야 29:11' },
];

// ── tuning numbers ─────────────────────────────────────────────────────────
const CFG = {
  speed: 6.2, cx: 0, cz: -20, wallR: 22, rows: 6, perRing: 46, blockH: 2, blockD: 2.6,
  beaconR: 36, reach: 3.2, riverZ0: 50, riverZ1: 66, pathHalf: 3.4, startZ: 80,
  blowSeconds: 2.6, gravity: -18, camDist: 7.5, camPitch: 0.3, flowers: 44, rubble: 12, palms: 14,
};
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
function lerpAngle(a, b, t) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * t; }
function easeOutBack(t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261207);

// ── state ──────────────────────────────────────────────────────────────────
const G = { phase: 'title', stage: 0, now: 0, collapsed: false, hope: 0, hopeStart: Infinity, day: 0, fear: null, note: '', target: null, shake: 0, camDist: CFG.camDist, lookY: 2.0 };
const P = { x: 0, z: CFG.startZ, heading: Math.PI, moving: false, walkW: 0 };
const CAM = { yaw: 0, pitch: CFG.camPitch };
const timers = [];
const later = (sec, fn) => timers.push({ t: G.now + sec, fn });

// ── renderer / scene ───────────────────────────────────────────────────────
const canvas = $('#c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('#nogl').hidden = false; $('#title').hidden = true; throw e; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.3, 700);
const MOOD = {
  fogA: new THREE.Color(0x8d8a86), fogB: new THREE.Color(0xf1d6a4),
  bgA: new THREE.Color(0x6e6f73), bgB: new THREE.Color(0xf3c58f),
  hemiSkyA: new THREE.Color(0xbfc3cc), hemiSkyB: new THREE.Color(0xffe8c2),
  hemiGndA: new THREE.Color(0x6b655c), hemiGndB: new THREE.Color(0x94703f),
  sunA: new THREE.Color(0xd4d7dd), sunB: new THREE.Color(0xffc56e),
};
scene.background = MOOD.bgA.clone();
scene.fog = new THREE.FogExp2(MOOD.fogA.getHex(), 0.0105);
const hemi = new THREE.HemisphereLight(0xbfc3cc, 0x6b655c, 1.7);
const sun = new THREE.DirectionalLight(0xd4d7dd, 1.5);
sun.position.set(-40, 60, 50);
scene.add(hemi, sun);
function applyMood(h) {
  scene.fog.color.lerpColors(MOOD.fogA, MOOD.fogB, h);
  scene.fog.density = lerp(0.0105, 0.0058, h);
  scene.background.lerpColors(MOOD.bgA, MOOD.bgB, h);
  hemi.color.lerpColors(MOOD.hemiSkyA, MOOD.hemiSkyB, h);
  hemi.groundColor.lerpColors(MOOD.hemiGndA, MOOD.hemiGndB, h);
  hemi.intensity = lerp(1.7, 2.1, h);
  sun.color.lerpColors(MOOD.sunA, MOOD.sunB, h);
  sun.intensity = lerp(1.5, 2.6, h);
  sun.position.set(lerp(-40, -45, h), lerp(60, 30, h), lerp(50, -70, h));
  if (skyHope) { skyHope.material.opacity = h; skyFear.visible = h < 1; }
}

// ── loading ────────────────────────────────────────────────────────────────
const manager = new THREE.LoadingManager();
manager.onProgress = (_u, done, total) => { $('#bar i').style.width = Math.round((done / total) * 100) + '%'; };
const texLoader = new THREE.TextureLoader(manager);
const gltfLoader = new GLTFLoader(manager);
function tex(name, repeat) {
  const t = texLoader.load(`/assets/tex/${name}.jpg`);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4;
  return t;
}
const glb = (name) => new Promise((res) => gltfLoader.load(`/assets/models/${name}.glb`, res, undefined, () => res(null)));
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function fixMat(m) { if (!m) return; m.metalness = 0; m.roughness = 0.95; m.side = THREE.DoubleSide; }

// ── world: ground, sky, river ──────────────────────────────────────────────
const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: tex('sand', [110, 110]), roughness: 1, metalness: 0 }));
ground.rotation.x = -Math.PI / 2; scene.add(ground);

let skyFear, skyHope;
function makeSky(name, h) {
  const t = tex(name); t.wrapS = THREE.MirroredRepeatWrapping; t.repeat.x = 2;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(200, 200, h, 48, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false, transparent: true }));
  m.position.y = h / 2 - 10; m.renderOrder = -10; m.frustumCulled = false; scene.add(m); return m;
}
skyFear = makeSky('sky_fear', 230); skyFear.renderOrder = -11;
skyHope = makeSky('sky_hope', 230); skyHope.material.opacity = 0; skyHope.rotation.y = 1.19;

{ // the Jordan, parted
  const zMid = (CFG.riverZ0 + CFG.riverZ1) / 2, len = CFG.riverZ1 - CFG.riverZ0, half = CFG.pathHalf + 0.6;
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x57798a, roughness: 0.22, metalness: 0.15, transparent: true, opacity: 0.92 });
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(340, len), waterMat);
    w.rotation.x = -Math.PI / 2; w.position.set(s * (170 + half), 0.07, zMid); scene.add(w);
    const wallW = new THREE.Mesh(new THREE.PlaneGeometry(len, 3.4), new THREE.MeshBasicMaterial({ color: 0xb4d8e6, transparent: true, opacity: 0.3, side: THREE.DoubleSide, depthWrite: false }));
    wallW.rotation.y = Math.PI / 2; wallW.position.set(s * half, 1.7, zMid); scene.add(wallW);
  }
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, len), new THREE.MeshStandardMaterial({ color: 0x7d6c55, roughness: 1 }));
  bed.rotation.x = -Math.PI / 2; bed.position.set(0, 0.03, zMid); scene.add(bed);
  const lat = canvasTex(256, 512, (c, w, h) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, w, h); const r2 = rng(7); const pts = [];
    for (let i = 0; i < 46; i++) pts.push([r2() * w, r2() * h]);
    c.strokeStyle = 'rgba(150,190,255,.5)'; c.lineWidth = 1.2;
    for (const a of pts) for (const b of pts) { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d > 0 && d < 62) { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); } }
    for (const a of pts) { const g = c.createRadialGradient(a[0], a[1], 0, a[0], a[1], 9); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(120,170,255,0)'); c.fillStyle = g; c.fillRect(a[0] - 9, a[1] - 9, 18, 18); }
  });
  const lattice = new THREE.Mesh(new THREE.PlaneGeometry(CFG.pathHalf * 2, len), new THREE.MeshBasicMaterial({ map: lat, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }));
  lattice.rotation.x = -Math.PI / 2; lattice.position.set(0, 0.06, zMid); scene.add(lattice);
  G.lattice = lattice;
}

// ── the wall of Jericho: instanced blocks that can fall ───────────────────
const dummy = new THREE.Object3D();
const W = { n: 0, active: false, t: 0 };
let wall, wordPlane;
{
  const N = CFG.perRing, rows = CFG.rows, bw = (TAU * CFG.wallR) / N + 0.08;
  const stone = tex('stone', [0.62, 0.46]);
  wall = new THREE.InstancedMesh(new THREE.BoxGeometry(bw, CFG.blockH, CFG.blockD), new THREE.MeshStandardMaterial({ map: stone, roughness: 1, metalness: 0 }), N * rows + N / 2);
  wall.frustumCulled = false;
  const n = wall.count; W.n = n;
  for (const k of ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'rx', 'ry', 'rz', 'ax', 'ay', 'az', 'sy', 'delay', 'rest']) W[k] = new Float32Array(n);
  W.state = new Uint8Array(n);
  const col = new THREE.Color(); let i = 0;
  for (let r = 0; r <= rows; r++) for (let j = 0; j < N; j++) {
    if (r === rows && j % 2) continue;
    const a = ((j + (r % 2 ? 0.5 : 0)) / N) * TAU, top = r === rows;
    W.px[i] = CFG.cx + Math.sin(a) * CFG.wallR; W.pz[i] = CFG.cz + Math.cos(a) * CFG.wallR;
    W.sy[i] = top ? 0.6 : 1; W.py[i] = r * CFG.blockH + (CFG.blockH * W.sy[i]) / 2; W.ry[i] = a;
    const out = R() < 0.68 ? 1 : -0.6, sp = (1.5 + R() * 5.5) * out;
    W.vx[i] = Math.sin(a) * sp + (R() - 0.5) * 2; W.vz[i] = Math.cos(a) * sp + (R() - 0.5) * 2; W.vy[i] = R() * 3.5;
    W.ax[i] = (R() - 0.5) * 4; W.ay[i] = (R() - 0.5) * 2; W.az[i] = (R() - 0.5) * 4;
    const fromSouth = Math.min(a, TAU - a) / Math.PI;
    W.delay[i] = (rows - r) * 0.13 + R() * 0.55 + fromSouth * 1.5;
    W.rest[i] = 0.45 + R() * R() * 2.4;
    setBlock(i); const v = 0.8 + R() * 0.22; wall.setColorAt(i, col.setRGB(v, v * 0.985, v * 0.96)); i++;
  }
  scene.add(wall);
  wordPlane = new THREE.Mesh(new THREE.PlaneGeometry(13, 3.25), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  wordPlane.position.set(CFG.cx, 6.4, CFG.cz + CFG.wallR + CFG.blockD / 2 + 0.06); wordPlane.visible = false; scene.add(wordPlane);
}
function setBlock(i) {
  dummy.position.set(W.px[i], W.py[i], W.pz[i]); dummy.rotation.set(W.rx[i], W.ry[i], W.rz[i]); dummy.scale.set(1, W.sy[i], 1);
  dummy.updateMatrix(); wall.setMatrixAt(i, dummy.matrix);
}
function updateWall(dt) {
  if (!W.active) return; W.t += dt; let busy = 0;
  for (let i = 0; i < W.n; i++) {
    if (W.state[i] === 2) continue; busy++;
    if (W.t < W.delay[i]) continue;
    W.vy[i] += CFG.gravity * dt; W.px[i] += W.vx[i] * dt; W.py[i] += W.vy[i] * dt; W.pz[i] += W.vz[i] * dt;
    W.rx[i] += W.ax[i] * dt; W.ry[i] += W.ay[i] * dt; W.rz[i] += W.az[i] * dt;
    if (W.py[i] <= W.rest[i]) { W.py[i] = W.rest[i]; W.state[i] = 2; }
    setBlock(i);
  }
  wall.instanceMatrix.needsUpdate = true; if (!busy) W.active = false;
}
function drawWord(label) {
  const t = canvasTex(1024, 256, (c, w, h) => { c.clearRect(0, 0, w, h); c.font = '700 170px "Noto Serif KR","AppleMyungjo","Batang",serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(38,28,18,.8)'; c.fillText(label, w / 2, h / 2 + 8); });
  wordPlane.material.map = t; wordPlane.material.needsUpdate = true; wordPlane.visible = !G.collapsed;
}

// ── beacon (the light the player follows) ─────────────────────────────────
const beacon = new THREE.Group(); beacon.visible = false; scene.add(beacon);
{
  const alpha = canvasTex(8, 128, (c, w, h) => { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#000'); g.addColorStop(1, '#fff'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.0, 70, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe3a3, alphaMap: alpha, transparent: true, opacity: 0.36, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  beam.position.y = 35; beacon.add(beam);
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.9, 48), new THREE.MeshBasicMaterial({ color: 0xffd97a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.09; beacon.add(ring); beacon.userData.ring = ring;
}
const beaconPos = (i) => { const a = (i * TAU) / 7; return { x: CFG.cx + Math.sin(a) * CFG.beaconR, z: CFG.cz + Math.cos(a) * CFG.beaconR }; };
function setTarget(t) { G.target = t; beacon.visible = !!t; $('#arrow').hidden = !t; if (t) beacon.position.set(t.x, 0, t.z); }

// ── hero ───────────────────────────────────────────────────────────────────
const hero = new THREE.Group(); scene.add(hero);
let mixer = null, walkA = null, standA = null;
{
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.45, map: canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }) }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.05; hero.add(blob);
}
function stripRootMotion(clip) {
  for (const tr of clip.tracks) {
    if (!tr.name.endsWith('.position')) continue;
    const v = tr.values; let a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], v[i + k]); b[k] = Math.max(b[k], v[i + k]); }
    const rx = b[0] - a[0], ry = b[1] - a[1], rz = b[2] - a[2], big = Math.max(rx, rz);
    if (big > 1e-4 && big > 4 * Math.max(ry, 1e-5)) for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
  }
  return clip;
}
function poseClip(clip, t) {
  const tracks = clip.tracks.map((tr) => { const v = Array.from(tr.createInterpolant().evaluate(t)); return new tr.constructor(tr.name, [0, 1], v.concat(v)); });
  return new THREE.AnimationClip('stand', 1, tracks);
}
function setupHero(g) {
  if (!g) { const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.05, 6, 12), new THREE.MeshStandardMaterial({ color: 0xe8dec8, roughness: 1 })); cap.position.y = 0.85; hero.add(cap); return; }
  const root = g.scene;
  root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; fixMat(o.material); } });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), h = box.max.y - box.min.y || 1, s = 1.75 / h;
  root.scale.multiplyScalar(s); root.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s, -((box.min.z + box.max.z) / 2) * s);
  hero.add(root);
  if (g.animations && g.animations.length) {
    mixer = new THREE.AnimationMixer(root);
    const clip = stripRootMotion(g.animations[0]);
    walkA = mixer.clipAction(clip); standA = mixer.clipAction(poseClip(clip, clip.duration * (Number(qs.get('pose')) || 0.25)));
    walkA.play(); standA.play(); walkA.setEffectiveWeight(0); standA.setEffectiveWeight(1);
    mixer.update(0);
    root.updateMatrixWorld(true);
    const b2 = new THREE.Box3().setFromObject(root); if (isFinite(b2.min.y)) root.position.y -= b2.min.y;
  }
}

// ── instanced props from generated models ─────────────────────────────────
function instanced(g, count, size, byHeight) {
  if (!g) return null; let mesh = null; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return null;
  const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox();
  const bb = geo.boundingBox, dim = byHeight ? bb.max.y - bb.min.y : Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), s = size / (dim || 1);
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); geo.scale(s, s, s);
  fixMat(mesh.material);
  const im = new THREE.InstancedMesh(geo, mesh.material, count); im.frustumCulled = false; scene.add(im); return im;
}
function bloomSet(n) { return { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), ry: new Float32Array(n), s: new Float32Array(n), start: new Float32Array(n).fill(Infinity), done: new Uint8Array(n) }; }
const FL = bloomSet(CFG.flowers), RB = bloomSet(CFG.rubble);
let flowerIM = null, rubbleIM = null, horn = null;
function writeBloom(im, D, i, k) { dummy.position.set(D.x[i], D.y[i], D.z[i]); dummy.rotation.set(0, D.ry[i], 0); dummy.scale.setScalar(Math.max(D.s[i] * k, 1e-4)); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }
function updateBloom(im, D) {
  if (!im) return; let dirty = false;
  for (let i = 0; i < D.n; i++) { if (D.done[i]) continue; const t = (G.now - D.start[i]) / 1.5; if (!(t > 0)) continue; writeBloom(im, D, i, t >= 1 ? 1 : easeOutBack(t)); if (t >= 1) D.done[i] = 1; dirty = true; }
  if (dirty) im.instanceMatrix.needsUpdate = true;
}
function layoutProps() {
  const ring = (r) => { const a = R() * TAU; return [CFG.cx + Math.sin(a) * r, CFG.cz + Math.cos(a) * r]; };
  for (let i = 0; i < FL.n; i++) {
    let x, z;
    if (i < 7) { const b = beaconPos(i + 1); x = b.x + 2.4; z = b.z + 1.2; }
    else if (i < 22) [x, z] = ring(CFG.wallR - 5 + R() * 12);
    else if (i < 32) [x, z] = ring(2 + R() * (CFG.wallR - 8));
    else if (i < 40) { x = (R() < 0.5 ? -1 : 1) * (2 + R() * 2.2); z = CFG.cz + 2 + R() * 32; }
    else [x, z] = ring(CFG.wallR + 9 + R() * 12);
    FL.x[i] = x; FL.z[i] = z; FL.y[i] = -0.05; FL.ry[i] = R() * TAU; FL.s[i] = 0.75 + R() * 0.7;
  }
  for (let i = 0; i < RB.n; i++) {
    const a = 0.32 + (i / RB.n) * (TAU - 0.64) + (R() - 0.5) * 0.2, r = CFG.wallR - 2.5 + R() * 6;
    RB.x[i] = CFG.cx + Math.sin(a) * r; RB.z[i] = CFG.cz + Math.cos(a) * r; RB.y[i] = -0.25; RB.ry[i] = R() * TAU; RB.s[i] = 0.8 + R() * 0.6;
  }
  for (const [im, D] of [[flowerIM, FL], [rubbleIM, RB]]) if (im) { for (let i = 0; i < D.n; i++) writeBloom(im, D, i, 0); im.instanceMatrix.needsUpdate = true; }
}
function placePalms(im) {
  if (!im) return; let i = 0, guard = 0;
  while (i < im.count && guard++ < 400) {
    let x, z;
    if (i < 6) { x = (i % 2 ? -1 : 1) * (9 + R() * 26); z = i < 3 ? CFG.riverZ0 - 4 - R() * 5 : CFG.riverZ1 + 4 + R() * 6; }
    else { const a = R() * TAU, r = 47 + R() * 34; x = CFG.cx + Math.sin(a) * r; z = CFG.cz + Math.cos(a) * r; if (Math.abs(x) < 9 && z > 0) continue; if (z > CFG.riverZ0 - 3 && z < CFG.riverZ1 + 3) continue; }
    dummy.position.set(x, -0.1, z); dummy.rotation.set(0, R() * TAU, 0); dummy.scale.setScalar(0.8 + R() * 0.5); dummy.updateMatrix(); im.setMatrixAt(i++, dummy.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
}

// ── dust ───────────────────────────────────────────────────────────────────
const DUST = { n: 420, on: false, t: 0 };
{
  DUST.pos = new Float32Array(DUST.n * 3); DUST.vel = new Float32Array(DUST.n * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(DUST.pos, 3));
  const map = canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  DUST.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 9, map, transparent: true, opacity: 0, depthWrite: false, color: 0xd6c7a4, sizeAttenuation: true }));
  DUST.pts.frustumCulled = false; DUST.pts.visible = false; scene.add(DUST.pts);
}
function startDust() {
  for (let i = 0; i < DUST.n; i++) { const a = R() * TAU, r = CFG.wallR + (R() - 0.5) * 5, k = i * 3; DUST.pos[k] = CFG.cx + Math.sin(a) * r; DUST.pos[k + 1] = R() * 9; DUST.pos[k + 2] = CFG.cz + Math.cos(a) * r; DUST.vel[k] = Math.sin(a) * (1 + R() * 3); DUST.vel[k + 1] = 0.6 + R() * 2.2; DUST.vel[k + 2] = Math.cos(a) * (1 + R() * 3); }
  DUST.on = true; DUST.t = 0; DUST.pts.visible = true;
}
function updateDust(dt) {
  if (!DUST.on) return; DUST.t += dt; const p = DUST.pos, v = DUST.vel;
  for (let k = 0; k < p.length; k++) p[k] += v[k] * dt;
  DUST.pts.geometry.attributes.position.needsUpdate = true;
  DUST.pts.material.opacity = DUST.t < 2.5 ? (DUST.t / 2.5) * 0.5 : Math.max(0, 0.5 * (1 - (DUST.t - 2.5) / 9));
  if (DUST.t > 11.5) { DUST.on = false; DUST.pts.visible = false; }
}

// ── audio ──────────────────────────────────────────────────────────────────
const SND = { ctx: null, master: null, raw: {}, buf: {}, wait: {}, muted: false };
const LOOPS = {};
['m_fear', 'm_hope', 'shofar', 'collapse', 'steps', 'river', 'chime'].forEach((n) => {
  fetch(`/assets/audio/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => { SND.raw[n] = b; if (SND.ctx) decode(n); }).catch(() => {});
});
function decode(n) {
  const raw = SND.raw[n]; if (!raw) return; delete SND.raw[n];
  SND.ctx.decodeAudioData(raw, (b) => { SND.buf[n] = b; (SND.wait[n] || []).forEach((f) => f()); SND.wait[n] = []; }, () => {});
}
function startAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC || SND.ctx) return;
  try { SND.ctx = new AC(); } catch { return; }
  SND.master = SND.ctx.createGain(); SND.master.gain.value = 0.9; SND.master.connect(SND.ctx.destination);
  Object.keys(SND.raw).forEach(decode);
}
function mkLoop(n, vol) {
  if (!SND.ctx) return null; const g = SND.ctx.createGain(); g.gain.value = vol; g.connect(SND.master);
  const go = () => { const s = SND.ctx.createBufferSource(); s.buffer = SND.buf[n]; s.loop = true; s.connect(g); s.start(); };
  if (SND.buf[n]) go(); else (SND.wait[n] = SND.wait[n] || []).push(go);
  return g;
}
function play(n, vol = 1) {
  if (!SND.ctx || !SND.buf[n]) return null; const s = SND.ctx.createBufferSource(), g = SND.ctx.createGain();
  s.buffer = SND.buf[n]; g.gain.value = vol; s.connect(g); g.connect(SND.master); s.start(); return { s, g };
}
function fade(g, v, sec) { if (!g || !SND.ctx) return; const t = SND.ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(v, t + sec); }
function setMuted(m) { SND.muted = m; $('#mute').textContent = m ? '🔇' : '🔊'; if (SND.master) SND.master.gain.value = m ? 0 : 0.9; }
$('#mute').addEventListener('click', () => setMuted(!SND.muted));
document.addEventListener('visibilitychange', () => { if (!SND.ctx) return; if (document.hidden) SND.ctx.suspend(); else SND.ctx.resume(); });

// ── net: a private room per browser keeps the progress record ─────────────
const NET = { ws: null, tries: 0 };
function pid() { try { let id = localStorage.getItem('hf:game:playerId'); if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('hf:game:playerId', id); } return id; } catch { return 'guest' + Math.floor(performance.now()); } }
function netConnect() {
  try {
    const id = pid(), proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${location.host}/ws/p-${encodeURIComponent(id)}`); NET.ws = ws;
    ws.addEventListener('open', () => { NET.tries = 0; ws.send(JSON.stringify({ type: 'join', playerId: id })); ws.send(JSON.stringify({ type: 'reset' })); });
    ws.addEventListener('close', () => { if (NET.tries++ < 4) setTimeout(netConnect, 1500 * NET.tries); });
    ws.addEventListener('error', () => {});
  } catch { /* offline play is fine */ }
}
function netSend(action) { try { if (NET.ws && NET.ws.readyState === 1) NET.ws.send(JSON.stringify({ type: 'action', action })); } catch { /* ignore */ } }
setInterval(() => { try { if (NET.ws && NET.ws.readyState === 1) NET.ws.send('__ping'); } catch { /* ignore */ } }, 30000);

// ── input: keyboard + touch stick + drag look + gamepad ───────────────────
const input = { jx: 0, jy: 0, act: false, joyId: null, lookId: null, jox: 0, joy: 0, lx: 0, ly: 0, lastLook: -9, padAct: false, keyAct: false, btnAct: false };
const keys = new Set();
const typing = () => document.activeElement && /TEXTAREA|INPUT/.test(document.activeElement.tagName);
addEventListener('keydown', (e) => { if (typing()) return; keys.add(e.code); if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') { input.keyAct = true; e.preventDefault(); } if (e.code.startsWith('Arrow')) e.preventDefault(); });
addEventListener('keyup', (e) => { keys.delete(e.code); if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyE') input.keyAct = false; });
function dropInput() { keys.clear(); input.keyAct = input.btnAct = false; endJoy(); input.lookId = null; }
addEventListener('blur', dropInput);
const joyEl = $('#joy'), knobEl = $('#knob');
function endJoy() { input.joyId = null; input.jx = input.jy = 0; joyEl.hidden = true; }
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.5 && input.joyId === null) {
    input.joyId = e.pointerId; input.jox = e.clientX; input.joy = e.clientY; joyEl.hidden = false; joyEl.style.left = e.clientX + 'px'; joyEl.style.top = e.clientY + 'px'; knobEl.style.transform = 'translate(0px,0px)';
  } else if (input.lookId === null) { input.lookId = e.pointerId; input.lx = e.clientX; input.ly = e.clientY; }
  try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === input.joyId) {
    let dx = e.clientX - input.jox, dy = e.clientY - input.joy; const d = Math.hypot(dx, dy), m = 52; if (d > m) { dx *= m / d; dy *= m / d; }
    input.jx = dx / m; input.jy = -dy / m; knobEl.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (e.pointerId === input.lookId) {
    CAM.yaw -= (e.clientX - input.lx) * 0.0058; CAM.pitch = clamp(CAM.pitch + (e.clientY - input.ly) * 0.004, 0.06, 0.95); input.lx = e.clientX; input.ly = e.clientY; input.lastLook = G.now;
  }
});
function pointerEnd(e) { if (e.pointerId === input.joyId) endJoy(); if (e.pointerId === input.lookId) input.lookId = null; }
canvas.addEventListener('pointerup', pointerEnd); canvas.addEventListener('pointercancel', pointerEnd);
const actEl = $('#act');
actEl.addEventListener('pointerdown', (e) => { input.btnAct = true; e.preventDefault(); try { actEl.setPointerCapture(e.pointerId); } catch { /* ignore */ } });
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) actEl.addEventListener(ev, () => { input.btnAct = false; });
actEl.addEventListener('contextmenu', (e) => e.preventDefault());
const AX = { x: 0, y: 0 };
function readAxes() {
  let x = input.jx, y = input.jy;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1; if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y += 1; if (keys.has('KeyS') || keys.has('ArrowDown')) y -= 1;
  input.padAct = false;
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of pads) { if (!gp) continue; const dz = (v) => (Math.abs(v) > 0.18 ? v : 0); x += dz(gp.axes[0] || 0); y -= dz(gp.axes[1] || 0); const lx = dz(gp.axes[2] || 0); if (lx) { CAM.yaw -= lx * 0.04; input.lastLook = G.now; } if (gp.buttons[0] && gp.buttons[0].pressed) input.padAct = true; }
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  AX.x = x; AX.y = y; input.act = input.keyAct || input.btnAct || input.padAct;
}

// ── HUD helpers ────────────────────────────────────────────────────────────
const sayEl = $('#say'); let sayOff = 0;
function say(text, sec = 6) { sayEl.textContent = text; sayEl.classList.add('on'); sayOff = G.now + sec; }
const dots = [...document.querySelectorAll('#dots i')];
function setStage(n) {
  G.stage = n; const s = STR.stages[n]; $('#stageNo').textContent = s.no; $('#stageName').textContent = s.name; $('#goal').textContent = s.goal;
  dots.forEach((d, i) => d.classList.toggle('on', i < n)); if (n > 1) netSend({ type: 'advance', to: n });
}
const ACT = { on: false, t: 0, need: 1, done: null, snd: null };
function showAction(label, need, done) { ACT.on = true; ACT.t = 0; ACT.need = need; ACT.done = done; $('#actLabel').textContent = label; actEl.hidden = false; actEl.style.setProperty('--p', 0); }
function hideAction() { ACT.on = false; actEl.hidden = true; input.btnAct = false; }
function updateAction(dt) {
  if (!ACT.on) return;
  if (input.act) { if (!ACT.snd) ACT.snd = play('shofar', 1); ACT.t += dt; }
  else { if (ACT.snd) { fade(ACT.snd.g, 0, 0.25); const s = ACT.snd.s; setTimeout(() => { try { s.stop(); } catch { /* ignore */ } }, 300); ACT.snd = null; } ACT.t = Math.max(0, ACT.t - dt * 2); }
  actEl.style.setProperty('--p', clamp(ACT.t / ACT.need, 0, 1)); actEl.classList.toggle('held', input.act);
  if (ACT.t >= ACT.need) { const f = ACT.done; ACT.snd = null; hideAction(); f(); }
}

// ── scene flow ─────────────────────────────────────────────────────────────
function begin() {
  startAudio(); netConnect();
  $('#title').style.opacity = 0; setTimeout(() => { $('#title').hidden = true; }, 1000);
  $('#hud').hidden = false; G.phase = 'play';
  LOOPS.fear = mkLoop('m_fear', 0.8); LOOPS.steps = mkLoop('steps', 0); LOOPS.river = mkLoop('river', 0);
  setStage(1); setTarget({ x: 0, z: CFG.riverZ0 - 6 }); say(STR.intro, 7);
  const hint = $('#hint'); hint.textContent = COARSE ? STR.hintTouch : STR.hintKeys; later(10, () => { hint.style.opacity = 0; });
}
function onReach() {
  if (G.stage === 1) { say(STR.crossed, 6); setStage(2); setTarget({ x: CFG.cx, z: CFG.cz + CFG.beaconR }); later(6.5, () => { if (G.stage === 2) say(STR.face, 7); }); }
  else if (G.stage === 2) openChoose();
  else if (G.stage === 3) reachDay();
  else if (G.stage === 5) openWrite();
}
function openChoose() { G.phase = 'modal'; dropInput(); setTarget(null); $('#choose').hidden = false; }
function pickFear(f) {
  G.fear = f; try { localStorage.setItem('jericho:fear', f.id); } catch { /* ignore */ }
  netSend({ type: 'fear', value: f.id }); drawWord(f.label); $('#choose').hidden = true; G.phase = 'play';
  G.day = 0; setStage(3); setTarget(beaconPos(1)); say(STR.march, 8);
}
function reachDay() {
  G.day++; netSend({ type: 'day', n: G.day }); play('chime', 0.7);
  if (flowerIM) FL.start[G.day - 1] = G.now;
  say(STR.days[G.day - 1], 6);
  if (G.day < 7) { $('#goal').textContent = `${STR.stages[3].goal} · ${STR.dayNames[G.day]}`; setTarget(beaconPos(G.day + 1)); }
  else { setTarget(null); setStage(4); if (horn) horn.visible = true; later(2.2, () => showAction(STR.blow, CFG.blowSeconds, startCollapse)); }
}
function startCollapse() {
  if (G.collapsed) return; hideAction(); $('#goal').textContent = ''; G.collapsed = true; G.phase = 'cine'; G.tCol = G.now; setTarget(null); dropInput();
  W.active = true; W.t = 0; wordPlane.visible = false; G.shake = 1; startDust();
  const fl = $('#flash'); fl.style.transition = 'none'; fl.style.opacity = 0.75; requestAnimationFrame(() => requestAnimationFrame(() => { fl.style.transition = 'opacity 2.2s'; fl.style.opacity = 0; }));
  play('collapse', 1); later(1.5, () => play('collapse', 0.9)); later(3.2, () => play('collapse', 0.55));
  G.hopeStart = G.now + 1.5; fade(LOOPS.fear, 0, 5); LOOPS.hope = mkLoop('m_hope', 0); later(2, () => fade(LOOPS.hope, 0.85, 6));
  for (let i = 0; i < RB.n; i++) RB.start[i] = G.now + 1.2 + R() * 2.8;
  for (let i = 7; i < FL.n; i++) FL.start[i] = G.now + 3 + R() * 6;
  later(4, () => play('chime', 0.6)); later(6.5, () => play('chime', 0.5));
  say(STR.fallen1, 5.5); later(6, () => say(STR.fallen2, 6.5));
  later(4, () => { if (horn) horn.visible = false; });
  later(10, () => { G.phase = 'play'; setStage(5); setTarget({ x: CFG.cx, z: CFG.cz }); say(STR.reflect, 7); });
}
function openWrite() { G.phase = 'modal'; dropInput(); setTarget(null); $('#write').hidden = false; }
function closeWrite(text) {
  G.note = (text || '').trim().slice(0, 90); try { localStorage.setItem('jericho:note', G.note); } catch { /* ignore */ }
  if (G.note) netSend({ type: 'note' }); $('#write').hidden = true; setStage(6); drawCard(); $('#card').hidden = false; play('chime', 0.6);
}
function wrap(c, text, maxW) {
  const out = []; let line = '';
  for (const word of text.split(' ')) {
    const tryLine = line ? line + ' ' + word : word;
    if (c.measureText(tryLine).width <= maxW) { line = tryLine; continue; }
    if (line) out.push(line); line = '';
    for (const ch of word) { if (c.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch; }
  }
  if (line) out.push(line); return out;
}
function drawCard() {
  const cv = $('#cardCanvas'), c = cv.getContext('2d'), w = cv.width, h = cv.height, f = G.fear || FEARS[0];
  const serif = '"Noto Serif KR","AppleMyungjo","Nanum Myeongjo","Batang",serif', sans = '"Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
  const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#efe6d2'); bg.addColorStop(1, '#e3d5b6'); c.fillStyle = bg; c.fillRect(0, 0, w, h);
  c.strokeStyle = '#c9a24a'; c.lineWidth = 3; c.strokeRect(44, 44, w - 88, h - 88);
  c.textAlign = 'center'; c.fillStyle = '#9a7b2f'; c.font = `600 26px ${sans}`; c.fillText(STR.cardTop, w / 2, 130);
  c.fillStyle = '#2a241c'; c.font = `700 92px ${serif}`; c.fillText(STR.cardTitle[0], w / 2, 270); c.fillText(STR.cardTitle[1], w / 2, 385);
  const rr = rng(f.id.length * 97 + 3);
  for (let i = 0; i < 26; i++) { const x = 110 + rr() * (w - 220), y = 440 + rr() * 60, r = 6 + rr() * 9; c.fillStyle = rr() < 0.5 ? '#e3b857' : '#fffaf0'; for (let p = 0; p < 5; p++) { const a = (p / 5) * TAU; c.beginPath(); c.arc(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.62, 0, TAU); c.fill(); } c.fillStyle = '#c98f2b'; c.beginPath(); c.arc(x, y, r * 0.45, 0, TAU); c.fill(); }
  c.fillStyle = '#7a756f'; c.font = `500 34px ${sans}`; c.fillText(STR.cardMine, w / 2, 600);
  c.fillStyle = '#2a241c'; c.font = `700 120px ${serif}`; c.fillText(f.label, w / 2, 730);
  c.strokeStyle = '#7a756f'; c.lineWidth = 5; const tw = c.measureText(f.label).width; c.beginPath(); c.moveTo(w / 2 - tw / 2 - 16, 690); c.lineTo(w / 2 + tw / 2 + 16, 690); c.stroke();
  c.fillStyle = '#2a241c'; c.font = `600 42px ${serif}`; let y = 840; for (const ln of wrap(c, f.msg, w - 240)) { c.fillText(ln, w / 2, y); y += 62; }
  c.fillStyle = '#9a7b2f'; c.font = `500 32px ${sans}`; c.fillText(f.ref, w / 2, y + 6); y += 76;
  if (G.note) { c.fillStyle = '#4a4238'; c.font = `500 34px ${serif}`; for (const ln of wrap(c, `“${G.note}”`, w - 260).slice(0, 3)) { c.fillText(ln, w / 2, y); y += 52; } }
  c.fillStyle = '#2a241c'; c.font = `600 33px ${serif}`; c.fillText(STR.cardCore, w / 2, h - 196);
  c.fillStyle = '#6b655c'; c.font = `500 28px ${sans}`; c.fillText(STR.cardWhen, w / 2, h - 132); c.fillText(STR.cardWho, w / 2, h - 92);
}
function saveCard() {
  $('#cardCanvas').toBlob(async (blob) => {
    if (!blob) return; const file = new File([blob], 'jericho-card.png', { type: 'image/png' });
    try { if (navigator.canShare && navigator.canShare({ files: [file] }) && COARSE) { await navigator.share({ files: [file], title: document.title }); return; } } catch { /* fall through to download */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jericho-card.png'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}

// ── per-frame simulation ───────────────────────────────────────────────────
let prevX = P.x, prevZ = P.z;
function constrain() {
  const bx = P.x, bz = P.z - 20, bd = Math.hypot(bx, bz); if (bd > 108) { P.x = (bx / bd) * 108; P.z = 20 + (bz / bd) * 108; }
  if (P.z > CFG.riverZ0 && P.z < CFG.riverZ1 && Math.abs(P.x) > CFG.pathHalf) {
    if (Math.abs(prevX) <= CFG.pathHalf + 0.001 && prevZ > CFG.riverZ0 && prevZ < CFG.riverZ1) P.x = clamp(P.x, -CFG.pathHalf, CFG.pathHalf);
    else P.z = prevZ >= CFG.riverZ1 ? CFG.riverZ1 : prevZ <= CFG.riverZ0 ? CFG.riverZ0 : P.z;
  }
  if (!G.collapsed) { const dx = P.x - CFG.cx, dz = P.z - CFG.cz, r = Math.hypot(dx, dz), min = CFG.wallR + 2.5; if (r < min) { const k = min / (r || 1); P.x = CFG.cx + dx * k; P.z = CFG.cz + dz * k; } }
}
function update(dt) {
  G.now += dt;
  for (let i = timers.length - 1; i >= 0; i--) if (timers[i].t <= G.now) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  readAxes();
  prevX = P.x; prevZ = P.z; P.moving = false;
  if (G.phase === 'play') {
    const fx = -Math.sin(CAM.yaw), fz = -Math.cos(CAM.yaw), rx = Math.cos(CAM.yaw), rz = -Math.sin(CAM.yaw);
    const mx = fx * AX.y + rx * AX.x, mz = fz * AX.y + rz * AX.x, m = Math.hypot(mx, mz);
    if (m > 0.08) {
      P.moving = true; P.x += mx * CFG.speed * dt; P.z += mz * CFG.speed * dt; P.heading = lerpAngle(P.heading, Math.atan2(mx, mz), 1 - Math.exp(-12 * dt));
      if (G.now - input.lastLook > 1.2 && input.lookId === null && Math.abs(AX.x) > 0.15) CAM.yaw -= AX.x * 1.5 * dt;
      constrain();
    }
    if (G.target) {
      const dx = G.target.x - P.x, dz = G.target.z - P.z, d = Math.hypot(dx, dz);
      $('#dist').textContent = Math.round(d) + ' m'; $('#arrowIn').style.transform = `rotate(${Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz)}rad)`;
      if (d < CFG.reach) onReach();
    }
  }
  if (G.stage === 4 && !G.collapsed) P.heading = lerpAngle(P.heading, Math.atan2(CFG.cx - P.x, CFG.cz - P.z), 1 - Math.exp(-4 * dt));
  updateAction(dt);
  P.walkW = damp(P.walkW, P.moving ? 1 : 0, 10, dt);
  if (mixer) { walkA.setEffectiveWeight(P.walkW); standA.setEffectiveWeight(1 - P.walkW); mixer.update(dt); }
  hero.position.set(P.x, 0, P.z); hero.rotation.y = P.heading;
  if (horn && horn.visible) {
    const blowing = ACT.on && input.act, k = 1 - Math.exp(-6 * dt), fwdX = Math.sin(P.heading), fwdZ = Math.cos(P.heading);
    const tx = P.x + fwdX * (blowing ? 0.45 : 1.6), ty = blowing ? 1.62 : 1.7 + Math.sin(G.now * 2) * 0.12, tz = P.z + fwdZ * (blowing ? 0.45 : 1.6);
    horn.position.x = lerp(horn.position.x, tx, k); horn.position.y = lerp(horn.position.y, ty, k); horn.position.z = lerp(horn.position.z, tz, k);
    horn.rotation.y = blowing ? P.heading + Math.PI / 2 : horn.rotation.y + dt * 1.2;
  }
  updateWall(dt); updateDust(dt); updateBloom(flowerIM, FL); updateBloom(rubbleIM, RB);
  if (G.hope < 1 && G.now > G.hopeStart) { G.hope = Math.min(1, (G.now - G.hopeStart) / 7); applyMood(G.hope * G.hope * (3 - 2 * G.hope)); }
  if (sayOff && G.now > sayOff) { sayEl.classList.remove('on'); sayOff = 0; }
  const pulse = 1 + Math.sin(G.now * 3) * 0.08; beacon.userData.ring.scale.set(pulse, pulse, 1);
  if (G.lattice) G.lattice.material.opacity = 0.75 + Math.sin(G.now * 2.2) * 0.25;
  // camera
  const cine = G.phase === 'cine';
  G.camDist = damp(G.camDist, cine ? 15 : CFG.camDist, 1.6, dt); G.lookY = damp(G.lookY, cine ? 5.5 : G.stage === 2 || G.stage === 4 ? 3.2 : 2.0, 1.6, dt);
  if (cine) { CAM.yaw = lerpAngle(CAM.yaw, Math.atan2(P.x - CFG.cx, P.z - CFG.cz), 1 - Math.exp(-1.5 * dt)); CAM.pitch = damp(CAM.pitch, 0.2, 1.5, dt); }
  const cp = Math.cos(CAM.pitch), sh = G.shake * G.shake * 0.5;
  camera.position.set(P.x + Math.sin(CAM.yaw) * cp * G.camDist + (Math.random() - 0.5) * sh, 1.6 + Math.sin(CAM.pitch) * G.camDist + (Math.random() - 0.5) * sh, P.z + Math.cos(CAM.yaw) * cp * G.camDist);
  camera.lookAt(P.x, G.lookY, P.z);
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt / 6);
  skyFear.position.x = skyHope.position.x = P.x; skyFear.position.z = skyHope.position.z = P.z;
  if (SND.ctx) { if (LOOPS.steps) LOOPS.steps.gain.value = damp(LOOPS.steps.gain.value, P.moving ? 0.55 : 0, 12, dt); if (LOOPS.river) LOOPS.river.gain.value = clamp(1 - Math.abs(P.z - 58) / 34, 0, 1) * 0.7; }
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 74 : 58; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = performance.now(), fpsN = 0, fpsT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  update(dt); renderer.render(scene, camera);
  if (DEBUG) { fpsN++; fpsT += dt; if (fpsT >= 0.5) { $('#fps').hidden = false; $('#fps').textContent = `${Math.round(fpsN / fpsT)} fps\n${renderer.info.render.calls} calls\n${renderer.info.render.triangles} tris\nstage ${G.stage} ${G.phase}`; fpsN = 0; fpsT = 0; } }
}

// ── wire up UI text + buttons, then load ───────────────────────────────────
$('#titleLead').textContent = STR.lead; $('#titleInfo').textContent = STR.info; $('#start').textContent = STR.loading;
$('#chooseH').textContent = STR.chooseH; $('#chooseP').textContent = STR.chooseP;
for (const f of FEARS) { const b = document.createElement('button'); b.type = 'button'; b.textContent = f.label; b.addEventListener('click', () => pickFear(f)); $('#fears').append(b); }
$('#writeH').textContent = STR.writeH; $('#writeP').textContent = STR.writeP; $('#note').placeholder = STR.notePh;
$('#skip').textContent = STR.skip; $('#keep').textContent = STR.keep; $('#save').textContent = STR.save; $('#roam').textContent = STR.roam; $('#replay').textContent = STR.replay; $('#again').textContent = STR.again;
$('#skip').addEventListener('click', () => closeWrite(''));
$('#keep').addEventListener('click', () => closeWrite($('#note').value));
$('#save').addEventListener('click', saveCard);
$('#roam').addEventListener('click', () => { $('#card').hidden = true; $('#again').hidden = false; G.phase = 'play'; say(STR.free, 9); });
$('#again').addEventListener('click', () => { G.phase = 'modal'; dropInput(); $('#card').hidden = false; });
$('#replay').addEventListener('click', () => location.reload());
$('#start').addEventListener('click', begin);

Promise.all([glb('hero'), glb('flower'), glb('rubble'), glb('palm'), glb('shofar')]).then(([h, f, r, p, s]) => {
  setupHero(h);
  flowerIM = instanced(f, CFG.flowers, 1.7, false); rubbleIM = instanced(r, CFG.rubble, 5.2, false); layoutProps();
  placePalms(instanced(p, CFG.palms, 8, true));
  if (s) { s.scene.traverse((o) => { if (o.isMesh) fixMat(o.material); }); const b = new THREE.Box3().setFromObject(s.scene), d = b.getSize(new THREE.Vector3()), k = 0.75 / Math.max(d.x, d.y, d.z); const c = b.getCenter(new THREE.Vector3()); s.scene.position.sub(c); horn = new THREE.Group(); horn.add(s.scene); horn.scale.setScalar(k); horn.visible = false; horn.position.set(CFG.cx, 1.7, CFG.cz + CFG.beaconR - 1.6); scene.add(horn); }
  applyMood(0);
  const b = $('#start'); b.disabled = false; b.textContent = STR.start; $('#bar').style.visibility = 'hidden';
  window.__g = { G, P, CAM, FEARS, pickFear, reachDay, startCollapse, openWrite, closeWrite, begin, setStage, setTarget, beaconPos, renderer };
});
requestAnimationFrame(frame);
