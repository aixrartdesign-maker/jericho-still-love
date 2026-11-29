/**
 * 그럼에도, 사랑하시기에 — a six-scene 3D walk around Jericho.
 * Rendering, input, audio and scene flow run here; src/logic.js keeps the
 * authoritative progress record on the server (one private room per player).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';

const $ = (s) => document.querySelector(s);
const qs = new URLSearchParams(location.search);
const DEBUG = qs.has('debug');
const LAB = qs.has('lab');
const TS = Math.max(1, Math.min(60, Math.round(Number(qs.get("ts")) || 1)));
const COARSE = matchMedia('(pointer: coarse)').matches;
const CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
function lerpAngle(a, b, t) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return a + d * t; }
function easeOutBack(t) { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const R = rng(20261207), R2 = rng(5871); // R2: shape and colour variation only, so the layout drawn from R stays put
const GLSL_NOISE = `float h31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const load = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
const drop = (k) => { try { localStorage.removeItem(k); } catch { /* ignore */ } };
const SET = Object.assign({ sound: true, voice: true, haptics: true, big: false, fp: false, quality: 'auto' }, load('jericho:set') || {});
if (qs.get('q')) SET.quality = qs.get('q');
const buzz = (p) => { if (SET.haptics && navigator.vibrate) { try { navigator.vibrate(p); } catch { /* ignore */ } } };

// ── strings: every player-visible line lives here ──────────────────────────
const STR = {
  lead: '여리고 앞에 선 순례자가 되어 여섯 장면을 걷습니다. 두려움을 마주하고, 그저 걷고, 나팔을 불어 보세요.',
  verse0: '여호와께서 여호수아에게 이르시되\n보라 내가 여리고와 그 왕과 용사들을 네 손에 붙였으니', ref0: '여호수아 6:2 · 개역한글',
  verse1: '내가 네게 명한 것이 아니냐 마음을 강하게 하고 담대히 하라\n두려워 말며 놀라지 말라\n네가 어디로 가든지 네 하나님 여호와가 너와 함께 하느니라 하시니라', ref1: '여호수아 1:9 · 개역한글',
  tips: ['이어폰을 끼면 더 깊이 들립니다', '자동 걷기 버튼으로 한 손으로도 걸을 수 있어요', '멀리 있는 빛을 누르면 그 자리로 바로 갈 수 있어요', '끝까지 걷는 데 6분쯤 걸립니다'],
  easy: '편하게 걷기', easySub: '자동으로 길을 따라 걷습니다', manual: '직접 걷기', manualSub: '손가락으로 방향을 정합니다', resume: '이어서 걷기',
  skip: '화면을 누르면 건너뜁니다',
  hintTouch: '왼쪽 끌기 걷기 · 끝까지 밀면 달리기 · 두 번 톡 점프 · 오른쪽 끌기 둘러보기', hintKeys: 'WASD 걷기 · Shift 달리기 · Space 점프 · 드래그로 둘러보기',
  npcName: { priest: '제사장', woman: '함께 걷는 여인', elder: '노인', self: '나', soldier: '군사' }, npcHint: '함께 걷는 사람이나 나를 누르면, 이야기를 들을 수 있어요.', jump: '점프',
  npc: {"march_soldier_1": "앞길은 저희가 살피겠습니다. 걱정 말고 걸으세요.", "march_soldier_2": "창은 들었지만, 싸움은 그분께 속했습니다.", "gate_soldier_1": "명령이 떨어지면, 힘껏 외치겠습니다.", "fallen_soldier_1": "창 한 번 쓰지 않았는데… 성이 무너졌습니다.", "ruins_soldier_1": "이 돌무더기를 볼 때마다, 오늘을 기억하겠습니다.", "again_soldier_1": "다음 길도 앞서 걷겠습니다. 함께 가시지요.", "hello_soldier_1": "평안하십니까. 길은 저희가 지키겠습니다.", "hello_self_1": "여기가 여리고구나. 숨을 고르고, 한 걸음씩.", "hello_self_2": "두렵지만… 빛이 가리키는 쪽으로 가 보자.", "march_self_1": "오늘도 아무 말 없이 걷는다. 그래도 마음은 기도하고 있어.", "march_self_2": "저 벽이 정말 무너질까. 주님, 믿음을 더해 주세요.", "gate_self_1": "떨리는 손이지만, 이 나팔을 들어 봅니다.", "gate_self_2": "일곱 바퀴를 돌았어요. 이제 외칠 차례예요.", "fallen_self_1": "정말… 무너졌어. 내 힘이 아니었어.", "fallen_self_2": "그렇게 높던 두려움이, 먼지가 되었구나.", "ruins_self_1": "이 돌 위에 오늘을 새겨 두고 싶어.", "ruins_self_2": "돌아보니, 한 번도 혼자 걸은 적이 없었네.", "again_self_1": "내일의 여리고 앞에서도, 오늘처럼 걸을게요.", "again_self_2": "그럼에도, 사랑하시기에. 다시 걸어갑니다.", "march_priest_1": "말없이 걸어도 괜찮습니다. 언약궤가 앞서 가고 있으니까요.", "march_priest_2": "나팔은 아직입니다. 오늘은 그저, 함께 걷는 날이에요.", "march_woman_1": "저도 처음엔 무서웠어요. 그래도 같이 걸으니 발이 가벼워요.", "march_woman_2": "성벽만 보지 말고, 옆에서 걷는 사람들도 한번 보세요.", "march_elder_1": "광야 사십 년을 걸었다네. 일곱 날쯤이야, 금방이지.", "march_elder_2": "약속은 더디 오는 것 같아도, 늦는 법이 없다네.", "gate_priest_1": "이제 나팔을 들 시간입니다. 힘껏 불어 보세요.", "gate_woman_1": "숨을 크게 들이쉬어요. 우리도 함께 외칠게요.", "gate_elder_1": "칠 일 동안 걸어온 그 발이면, 충분하다네.", "fallen_priest_1": "보셨지요? 우리가 무너뜨린 것이 아닙니다.", "fallen_woman_1": "그렇게 높던 벽이, 정말 무너졌어요!", "fallen_elder_1": "오래 살다 보니, 이런 날도 오는구먼.", "ruins_priest_1": "돌 하나를 남겨 두세요. 오늘을 기억하도록.", "ruins_woman_1": "잔해 사이로 꽃이 피었어요. 꼭 우리 이야기 같아요.", "ruins_elder_1": "지나온 길을 돌아보게. 혼자가 아니었지?", "again_priest_1": "성 밖에서도, 그분은 함께 걸으십니다.", "again_woman_1": "내일도 무서울지 몰라요. 그래도 오늘처럼 걸으면 돼요.", "again_elder_1": "자, 가세. 해가 뜨는 쪽으로.", "hello_priest_1": "평안하십니까. 빛을 따라가면 됩니다.", "hello_woman_1": "반가워요. 천천히, 같이 가요.", "hello_elder_1": "허허, 젊은이. 걸음이 참 좋구먼."},
  hintEasyTouch: '화면을 끌어 둘러보기', hintEasyKeys: '자동으로 걷는 중 · 드래그로 둘러보기 · F 키로 끄기',
  turn: '이쪽으로', close: '닫기', optView: '시점', v3: '3인칭', v1: '1인칭',
  auto: '자동', warp: '빛으로', hintWarp: '빛을 누르면 바로 갑니다',
  stages: [null,
    { no: '01', name: '건너다', goal: '물이 멈춘 요단강, 마른 강바닥을 걸어 건너세요' },
    { no: '02', name: '마주하다', goal: '빛기둥까지 걸어가 여리고 성을 마주하세요' },
    { no: '03', name: '나아가다', goal: '빛을 따라 성 둘레를 걸으세요' },
    { no: '04', name: '무너지다', goal: COARSE ? '화면의 나팔을 눌러 불어 주세요' : '나팔을 누르거나 스페이스 키를 눌러 불어 주세요' },
    { no: '05', name: '돌아보다', goal: '무너진 성 한가운데, 돌무더기까지 걸어가세요' },
    { no: '06', name: '다시, 나아가다', goal: '해가 뜨는 쪽으로, 다시 걸어 나가세요' }],
  lines: {
    intro: '강 앞에 섰습니다.\n물이 갈라진 길로, 한 걸음 내디뎌 보세요.',
    crossed: '건넜습니다.\n들어선 것만으로, 이미 두려움을 한 번 이겨낸 것입니다.',
    face: '높고 견고한 성이 앞을 막고 있습니다.\n피하지 말고, 가까이 가서 마주해 보세요.',
    choose: '당신 앞의 여리고는, 무엇인가요?',
    march: '무너뜨리려 애쓰지 않아도 됩니다.\n빛을 따라, 그저 성 둘레를 걸으세요.',
    d1: '첫째 날.\n아무 일도 일어나지 않았습니다.',
    d2: '둘째 날.\n그래도, 걸었습니다.',
    d3: '셋째 날.\n성은 여전히 높습니다.',
    d4: '넷째 날.\n돌아보니, 혼자 걷는 길이 아니었습니다.',
    d5: '다섯째 날.\n침묵 속에서도, 약속은 그대로입니다.',
    d6: '여섯째 날.\n오늘도, 한 걸음이면 충분합니다.',
    d7: '일곱째 날.\n이제, 나팔을 들 시간입니다.',
    fallen1: '여리고가, 무너졌습니다.',
    fallen2: '두려움 그 자체였던 성.\n그 잔해 사이로, 꽃이 피어납니다.',
    reflect: '무너진 성 한가운데로 걸어가,\n지나온 길을 돌아보세요.',
    cairn: '이 자리에, 오늘의 마음을\n돌 하나로 남겨 두세요.',
    again: '이제 다시, 일상으로 걸어갈 시간입니다.\n해가 뜨는 쪽으로 나아가세요.',
    ending: '두려움을 마주한 것이 끝이 아닙니다.\n일상에서도, 함께 걷는 분이 계십니다.',
    gauto: '자동으로 길을 따라 걷습니다.\n화면을 끌면, 주변을 둘러볼 수 있어요.',
    guide: '바닥의 금색 화살표를 따라,\n빛기둥까지 걸어가 보세요.',
    lost: '길을 찾기 어려우시면,\n아래의 자동 걷기 버튼을 눌러 주세요.',
    blow: '화면의 나팔을 눌러, 힘껏 불어 주세요.',
  },
  dayNames: ['첫째 날', '둘째 날', '셋째 날', '넷째 날', '다섯째 날', '여섯째 날', '일곱째 날'],
  chooseH: '당신 앞의 여리고는 무엇인가요?',
  chooseP: '지금 가장 높게 느껴지는 벽 하나를 골라 주세요. 성문 위에 새겨집니다.',
  blow: '나팔\n불기',
  writeH: '돌 하나를 남기다',
  writeP: '나의 여리고 앞에서 느낀 마음을 한 줄 적어 보세요. 이 기기에만 남습니다.',
  notePh: '예) 무서웠지만, 그래도 한 걸음 걸었다.',
  skipWrite: '말없이 놓기', keep: '돌 놓기',
  save: '카드 저장', roam: '다시, 나아가기', again: '메시지 카드', replay: '처음부터 다시',
  pauseH: '잠시 멈춤', cont: '계속 걷기', restart: '처음부터',
  optSound: '소리', optVoice: '내레이션 음성', optHaptic: '진동', optBig: '큰 글씨', optQuality: '화질', optFull: '전체 화면',
  on: '켬', off: '끔', qauto: '자동', qhigh: '높음', qlow: '낮음', open: '열기',
  lost: '화면 연결이 끊겼습니다.', reload: '다시 불러오기',
  cardTop: 'JERICHO  ·  STILL, HIS LOVE',
  cardTitle: ['그럼에도,', '사랑하시기에'],
  cardMine: '나의 여리고',
  cardCore: '그럼에도 우리를 사랑하시고, 선한 길로 이끄시는 하나님',
  cardWho: '광림교회 청년선교국 달레트팀 × 미술인선교회',
  survey: { open: '만족도 조사 참여하기', h: '잠시, 마음을 들려주세요', p: '익명으로, 전시를 더 낫게 하는 데만 쓰입니다.',
    q: ['전체적으로 만족하셨나요?', '위로나 의미를 느끼셨나요?', '조작은 쉬웠나요?', '추천하고 싶나요?'],
    lo: '전혀 아니다', hi: '매우 그렇다', ph: '한 줄 소감 (선택)', send: '보내기', skip: '다음에', done: '감사합니다. 마음이 잘 전해졌습니다.', fail: '지금은 보내지 못했습니다. 잠시 후 다시 눌러 주세요.' },
};
const FEARS = [
  { id: 'anxiety', label: '불안', msg: '염려가 가득한 날에도, 함께 걷는 분이 계십니다.', ref: '여호수아 1:9' },
  { id: 'loneliness', label: '외로움', msg: '혼자 도는 길이 아니었습니다. 처음부터 함께였습니다.', ref: '이사야 41:10' },
  { id: 'failure', label: '실패', msg: '무너진 자리는 끝이 아니라, 꽃이 피는 자리입니다.', ref: '예레미야애가 3:22–23' },
  { id: 'tomorrow', label: '내일', msg: '보이지 않는 내일도, 선한 길 위에 놓여 있습니다.', ref: '예레미야 29:11' },
];

// ── tuning numbers ─────────────────────────────────────────────────────────
const CFG = {
  speed: 2.25, run: 1.9, jumpV: 4.7, grav: 13, cx: 0, cz: -30, wallR: 32, keepOut: 40.6, blockH: 2, blockD: 2.6, beaconR: 47, reach: 3.0, wz: 3, wr: 112,
  riverZ0: 50, riverZ1: 66, pathHalf: 3.4, startZ: 84, blowSeconds: 1.3, gravity: -18,
  camDist: 6.8, camPitch: 0.3, endZ: -92,
  // instance counts: [high, low]
  n: { flowers: [150, 90], rubble: [12, 8], palms: [20, 11], acacia: [9, 5], rocks: [40, 22], grass: [260, 120], shrub: [36, 16], shrub2: [26, 12], shrub3: [26, 12], pebbles: [3200, 1000], sheep: [16, 9], goat: [9, 5], donkey: [3, 2], ox: [6, 6], dog: [8, 8], hen: [12, 12], chick: [18, 18], reeds: [46, 22], houses: [10, 6], comp: [6, 3] },
};

// ── state ──────────────────────────────────────────────────────────────────
const G = { phase: 'title', stage: 0, now: 0, slow: 1, paused: false, collapsed: false, hope: 0, hopeStart: Infinity, day: 0, fear: null, note: '', target: null, shake: 0, camDist: CFG.camDist, lookY: 2, ov: null, intro: 0, kneel: false, ended: false, frames: 0 };
const ST = { sid: Math.random().toString(36).slice(2, 9) + Date.now().toString(36), t0: Date.now(), c: {}, i: {}, ms: 0, md: 0, sent: 0, dirty: true }; // how far each visit gets and what it touched, counted anonymously
function stat(k, n = 1) { ST.i[k] = (ST.i[k] || 0) + n; ST.dirty = true; }
const P = { x: 0, y: 0, z: CFG.startZ, heading: Math.PI, moving: false, state: 'Idle', step: 0, foot: 1 };
const CAM = { yaw: 0, pitch: CFG.camPitch };
const AUTO = { on: false };
const COL = [];
const timers = [];
const later = (sec, fn) => timers.push({ t: G.now + sec, fn });

// ── renderer / scene / light ───────────────────────────────────────────────
const canvas = $('#c');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
catch (e) { $('#nogl').hidden = false; $('#title').hidden = true; throw e; }
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping; // highlights roll off instead of clipping; the post pass uses the same curve
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); $('#lost').hidden = false; });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, 1, 0.3, 700);
const MOOD = {
  fogA: new THREE.Color(0x8d8a86), fogB: new THREE.Color(0xf1d6a4),
  bgA: new THREE.Color(0x6e6f73), bgB: new THREE.Color(0xf3c58f),
  hemiSkyA: new THREE.Color(0xbfc3cc), hemiSkyB: new THREE.Color(0xffe8c2),
  hemiGndA: new THREE.Color(0x6b655c), hemiGndB: new THREE.Color(0x94703f),
  sunA: new THREE.Color(0xd4d7dd), sunB: new THREE.Color(0xffc56e),
  wA1: new THREE.Color(0x2b423c), wA2: new THREE.Color(0x4d4a2d), wB1: new THREE.Color(0x8a917a), wB2: new THREE.Color(0xc9a468), // the river: deep, then shallow
  moteA: new THREE.Color(0xc9bea6), moteB: new THREE.Color(0xfff0c4),
  ridgeFarA: new THREE.Color(0x7f8187), ridgeFarB: new THREE.Color(0xe0b48a), ridgeNearA: new THREE.Color(0x6c6c70), ridgeNearB: new THREE.Color(0xc79368),
  fogDA: 0.0105, hemiIA: 0.85, sunIA: 2.5, tintA: new THREE.Color(1, 1, 1),
  dirA: new THREE.Vector3(-0.62, 0.52, 0.58).normalize(), dirB: new THREE.Vector3(-0.14, 0.3, -0.94).normalize(),
};
const SUNDIR = MOOD.dirA.clone(), WHITE = new THREE.Color(0xffffff);
scene.background = MOOD.bgA.clone();
scene.fog = new THREE.FogExp2(MOOD.fogA.getHex(), 0.0105);
const hemi = new THREE.HemisphereLight(0xbfc3cc, 0x6b655c, 0.85);
const sun = new THREE.DirectionalLight(0xd4d7dd, 2.5);
sun.shadow.mapSize.set(2048, 2048);
{ const sc = sun.shadow.camera; sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 260; }
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.6;
scene.add(hemi, sun, sun.target);
// sky light for every material: a soft gradient dome with its sun, baked once for the grey days and once for the dawn
const ENV = { maps: [], pick: -1 };
function bakeEnv(zen, hor, gnd, dir, sunCol) {
  const s = new THREE.Scene(), m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
    uniforms: { zen: { value: new THREE.Color(zen) }, hor: { value: new THREE.Color(hor) }, gnd: { value: new THREE.Color(gnd) }, sd: { value: dir.clone() }, sc: { value: new THREE.Color(sunCol) } },
    vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 zen, hor, gnd, sd, sc; varying vec3 vD; void main() { float y = vD.y; vec3 c = y > 0.0 ? mix(hor, zen, pow(y, 0.55)) : mix(hor, gnd, pow(-y, 0.35)); float k = max(dot(vD, sd), 0.0); c += sc * (pow(k, 64.0) * 5.0 + pow(k, 5.0) * 0.4); gl_FragColor = vec4(c, 1.0); }' });
  s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), m));
  const pm = new THREE.PMREMGenerator(renderer), rt = pm.fromScene(s, 0); pm.dispose(); m.dispose(); return rt.texture;
}
ENV.maps = [bakeEnv(0x7c8494, 0xa29d95, 0x6e655a, MOOD.dirA, 0xd9dce2), bakeEnv(0x86a3c6, 0xf4c995, 0xa07d55, MOOD.dirB, 0xffc77a)];
scene.environmentIntensity = 0.45;
const WORLD = { mouth: [0.75, 0.45, 0.03, -0.03], citadelYaw: 0, tentYaw: 0, fireOff: [0, 0] }; // things applyMood and the frame loop reach into once built
function applyMood(h) {
  scene.fog.color.lerpColors(MOOD.fogA, MOOD.fogB, h);
  scene.fog.density = lerp(MOOD.fogDA, 0.0052, h);
  scene.background.lerpColors(MOOD.bgA, MOOD.bgB, h);
  hemi.color.lerpColors(MOOD.hemiSkyA, MOOD.hemiSkyB, h);
  hemi.groundColor.lerpColors(MOOD.hemiGndA, MOOD.hemiGndB, h);
  hemi.intensity = lerp(MOOD.hemiIA, 1.1, h);
  sun.color.lerpColors(MOOD.sunA, MOOD.sunB, h);
  sun.intensity = lerp(MOOD.sunIA, 3.6, h);
  { const k = h < 0.5 ? 0 : 1; if (ENV.pick !== k && ENV.maps[k]) { ENV.pick = k; scene.environment = ENV.maps[k]; } }
  sun.shadow.intensity = lerp(0.68, 0.85, h);
  SUNDIR.lerpVectors(MOOD.dirA, MOOD.dirB, h).normalize();
  if (WORLD.skyHope) {
    WORLD.skyHope.material.opacity = h; WORLD.skyFear.visible = h < 1; WORLD.skyFear.material.color.copy(MOOD.tintA);
    if (h >= 1 && WORLD.skyHope.material.transparent) { WORLD.skyHope.material.transparent = false; WORLD.skyHope.material.needsUpdate = true; WORLD.skyHope.renderOrder = -11; }
  }
  if (WORLD.waterU) { WORLD.waterU.cA.value.lerpColors(MOOD.wA1, MOOD.wA2, h); WORLD.waterU.cB.value.lerpColors(MOOD.wB1, MOOD.wB2, h); }
  if (WORLD.sunSprite) WORLD.sunSprite.material.opacity = h * 0.95;
  if (WORLD.ridges) for (const r of WORLD.ridges) { r.material.color.lerpColors(r.userData.near ? MOOD.ridgeNearA : MOOD.ridgeFarA, r.userData.near ? MOOD.ridgeNearB : MOOD.ridgeFarB, h); if (r.userData.haze) r.userData.haze.value.copy(scene.fog.color); }
  if (WORLD.fires) for (const f of WORLD.fires) if (f.userData.wall) f.visible = !G.collapsed;
  if (WORLD.motes) { const m = WORLD.motes.material; m.color.lerpColors(MOOD.moteA, MOOD.moteB, h); m.opacity = lerp(0.28, 0.9, h); m.size = lerp(0.2, 0.34, h); }
}

// ── time of day: each day of the march has its own hour and light ──
const TOD = { key: null, on: false, t0: -100, dur: 6, from: null, to: null };
const todP = (fog, fd, bg, hs, hi, hg, sun, si, dir, tint, ei = 0.45) => ({ ei, fog: new THREE.Color(fog), fd, bg: new THREE.Color(bg), hs: new THREE.Color(hs), hi, hg: new THREE.Color(hg), sun: new THREE.Color(sun), si, dir: new THREE.Vector3(...dir).normalize(), tint: new THREE.Color().setRGB(...tint) });
const todSnap = () => ({ ei: scene.environmentIntensity, fog: MOOD.fogA.clone(), fd: MOOD.fogDA, bg: MOOD.bgA.clone(), hs: MOOD.hemiSkyA.clone(), hi: MOOD.hemiIA, hg: MOOD.hemiGndA.clone(), sun: MOOD.sunA.clone(), si: MOOD.sunIA, dir: MOOD.dirA.clone(), tint: MOOD.tintA.clone() });
TOD.base = todSnap();
TOD.days = [
  todP(0xb7b0a4, 0.0085, 0xa6a8ac, 0xd6d6d4, 0.9, 0x7a6c58, 0xffe2bf, 2.8, [0.75, 0.38, 0.25], [0.92, 0.92, 0.9]),   // 1: morning, eight o'clock
  todP(0xe2dccd, 0.0055, 0xbccfdc, 0xeaf1f8, 1.15, 0xb09468, 0xfff6e6, 3.9, [0.18, 0.95, 0.2], [1.25, 1.32, 1.42], 0.62),   // 2: noon, the sun straight overhead
  todP(0x3a3845, 0.012, 0x2e3040, 0x666c90, 0.42, 0x33291f, 0xff7a3a, 1.25, [-0.85, 0.08, 0.52], [0.4, 0.4, 0.52], 0.22),     // 3: dark evening
  todP(0xd8c5a2, 0.0065, 0xd0bc99, 0xeee0c8, 1.0, 0x98764c, 0xffd496, 3.3, [-0.72, 0.38, 0.35], [1.15, 1.02, 0.85]),  // 4: four in the afternoon
  todP(0x9d9a95, 0.0095, 0x85878c, 0xc8ccd3, 0.9, 0x70695f, 0xdcdfe4, 2.6, [0.5, 0.55, 0.5], [1.0, 1.0, 1.02]),       // 5: overcast forenoon
  todP(0xc79a72, 0.008, 0xb2805e, 0xe2b48c, 0.85, 0x7a5638, 0xff9a52, 2.7, [-0.86, 0.18, 0.45], [1.05, 0.78, 0.6], 0.38),   // 6: just before sunset
  todP(0x5e6478, 0.011, 0x4d5468, 0x8890b0, 0.65, 0x4a4238, 0xb9c4e0, 1.4, [0.6, 0.16, -0.7], [0.62, 0.66, 0.8], 0.26),     // 7: before dawn
];
const TODC = new THREE.Color();
function todDeriveRidges() { // the hills take the colour of the air in front of them, darker where nearer
  MOOD.ridgeFarA.copy(MOOD.fogA).lerp(MOOD.bgA, 0.5).multiplyScalar(0.86); // far hills sit in the haze, only a little darker than the air
  MOOD.ridgeNearA.copy(MOOD.ridgeFarA).multiplyScalar(0.86).lerp(TODC.copy(MOOD.hemiGndA).multiplyScalar(0.8), 0.18);
}
todDeriveRidges();
function tickTOD(now, h) {
  const k = G.stage === 3 ? clamp(G.day | 0, 0, 6) : -1;
  if (k !== TOD.key) { const first = TOD.key === null || (TOD.key === -1 && k > 0); TOD.key = k; TOD.from = todSnap(); TOD.to = k < 0 ? TOD.base : TOD.days[k]; TOD.t0 = first ? now - 100 : now; TOD.on = true; }
  if (!TOD.on) return;
  const u = clamp((now - TOD.t0) / TOD.dur, 0, 1), s = u * u * (3 - 2 * u), a = TOD.from, b = TOD.to;
  MOOD.fogA.lerpColors(a.fog, b.fog, s); MOOD.bgA.lerpColors(a.bg, b.bg, s); MOOD.hemiSkyA.lerpColors(a.hs, b.hs, s); MOOD.hemiGndA.lerpColors(a.hg, b.hg, s);
  MOOD.sunA.lerpColors(a.sun, b.sun, s); MOOD.tintA.lerpColors(a.tint, b.tint, s); MOOD.dirA.lerpVectors(a.dir, b.dir, s).normalize();
  scene.environmentIntensity = lerp(a.ei, b.ei, s); MOOD.fogDA = lerp(a.fd, b.fd, s); MOOD.hemiIA = lerp(a.hi, b.hi, s); MOOD.sunIA = lerp(a.si, b.si, s);
  todDeriveRidges(); applyMood(h); if (u >= 1) TOD.on = false;
}

// ── loading helpers ────────────────────────────────────────────────────────
const manager = new THREE.LoadingManager();
manager.onProgress = (_u, done, total) => { $('#bar i').style.width = Math.round((done / total) * 100) + '%'; };
const texLoader = new THREE.TextureLoader(manager);
const gltfLoader = new GLTFLoader(manager);
function tex(name, repeat, ext = 'jpg') {
  const t = texLoader.load(`/assets/tex/${name}.${ext}`);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
const glb = (name) => new Promise((res) => gltfLoader.load(`/assets/models/${name}.glb`, res, undefined, () => res(null)));
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); draw(x, w, h); cleanFringe(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
// Safari dithers canvas gradients, and in nearly transparent pixels the dithered colour, once un-premultiplied, turns into
// loud coloured speckle (seen as rainbow grain over glows and dust). Re-derive the colour of see-through pixels from an
// alpha-weighted blur of their neighbours; opaque pixels, and so text, are left exactly as drawn.
function cleanFringe(x, w, h) {
  if (w * h > 512 * 512) return; const im = x.getImageData(0, 0, w, h), d = im.data, n = w * h, P = [new Float32Array(n), new Float32Array(n), new Float32Array(n)], A = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = d[i * 4 + 3] / 255; A[i] = a; for (let k = 0; k < 3; k++) P[k][i] = d[i * 4 + k] * a; }
  const box = (src) => { const t = new Float32Array(n), o = new Float32Array(n), r = 2; for (let y = 0; y < h; y++) { let s = 0; for (let i = -r; i <= r; i++) s += src[y * w + Math.min(w - 1, Math.max(0, i))]; for (let X = 0; X < w; X++) { t[y * w + X] = s; s += src[y * w + Math.min(w - 1, X + r + 1)] - src[y * w + Math.max(0, X - r)]; } } for (let X = 0; X < w; X++) { let s = 0; for (let i = -r; i <= r; i++) s += t[Math.min(h - 1, Math.max(0, i)) * w + X]; for (let y = 0; y < h; y++) { o[y * w + X] = s; s += t[Math.min(h - 1, y + r + 1) * w + X] - t[Math.max(0, y - r) * w + X]; } } return o; };
  const BA = box(A), BP = P.map(box);
  for (let i = 0; i < n; i++) { if (d[i * 4 + 3] >= 230 || BA[i] < 1e-4) continue; for (let k = 0; k < 3; k++) d[i * 4 + k] = Math.round(Math.min(255, BP[k][i] / BA[i])); }
  x.putImageData(im, 0, 0);
}
function fixMat(m) { if (!m) return; m.metalness = 0; m.roughness = 0.95; m.side = THREE.DoubleSide; }
const dummy = new THREE.Object3D();
const V1 = new THREE.Vector3(), V2 = new THREE.Vector3(), V3 = new THREE.Vector3();

// the title typeface (JM) carries only the letters the page was first made with: a word it lacks letters for is set whole in the next serif,
// so no word shows two typefaces side by side. Each letter is tested once, by drawing it in JM-then-serif and in serif alone.
const JMC = { c: null, ok: {} };
function jmHas(t, w = 400) {
  if (!JMC.c) { const cv = document.createElement('canvas'); cv.width = cv.height = 48; JMC.c = cv.getContext('2d', { willReadFrequently: true }); }
  const c = JMC.c, px = (font, ch) => { c.clearRect(0, 0, 48, 48); c.font = font; c.fillStyle = '#000'; c.textBaseline = 'middle'; c.fillText(ch, 4, 24); return c.getImageData(0, 0, 48, 48).data; };
  for (const ch of String(t)) { if (ch.charCodeAt(0) < 0x1100 || ch === ' ') continue; const key = w + ch; if (JMC.ok[key] == null) { const a = px(`${w} 36px "JM", serif`, ch), b = px(`${w} 36px serif`, ch); let same = true; for (let i = 3; i < a.length; i += 16) if (a[i] !== b[i]) { same = false; break; } JMC.ok[key] = !same; } if (!JMC.ok[key]) return false; }
  return true;
}
const SERIF_NO_JM = '"Noto Serif KR","AppleMyungjo","Nanum Myeongjo","Batang",serif';
