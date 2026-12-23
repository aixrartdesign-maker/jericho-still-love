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
// ── languages: Korean is the source (STR above); the others are merged over it at start ──
const LANGS = [['ko', '한국어'], ['en', 'English'], ['zh', '中文'], ['ja', '日本語'], ['vi', 'Tiếng Việt'], ['tl', 'Filipino'], ['my', 'မြန်မာ'], ['ln', 'Lingála'], ['fr', 'Français'], ['de', 'Deutsch'], ['es', 'Español'], ['ur', 'اردو'], ['lo', 'ລາວ'], ['ar', 'العربية']];
const I18N = {
en: {
  title: 'Still,<br />His Love', titleCard: ['Still,', 'His Love'],
  lead: 'Become a pilgrim before Jericho and walk through six scenes. Face your fear, simply walk, and blow the shofar.',
  verse0: 'And the LORD said unto Joshua, See, I have given into thine hand Jericho,\nand the king thereof, and the mighty men of valour.', ref0: 'Joshua 6:2 · KJV',
  verse1: 'Have not I commanded thee? Be strong and of a good courage;\nbe not afraid, neither be thou dismayed:\nfor the LORD thy God is with thee whithersoever thou goest.', ref1: 'Joshua 1:9 · KJV',
  tips: ['Earphones make it deeper', 'Auto walk lets you walk with one hand', 'Tap a distant light to go there at once', 'The whole walk takes about 6 minutes'],
  easy: 'Walk with ease', easySub: 'Follows the path for you', manual: 'Walk yourself', manualSub: 'Steer with your finger', resume: 'Continue walking',
  skip: 'Tap to skip', hintTouch: 'Drag left to walk · push to the edge to run · double-tap to jump · drag right to look', hintKeys: 'WASD walk · Shift run · Space jump · drag to look',
  npcName: { priest: 'Priest', woman: 'Woman', elder: 'Elder', self: 'Me', soldier: 'Soldier' }, npcHint: 'Tap a fellow walker, or yourself, to hear them.', jump: 'Jump',
  hintEasyTouch: 'Drag to look around', hintEasyKeys: 'Walking by itself · drag to look · F to stop',
  turn: 'This way', close: 'Close', optView: 'View', v3: '3rd person', v1: '1st person', auto: 'Auto', warp: 'To light', hintWarp: 'Tap the light to go there',
  stages: [['Cross', 'The Jordan has stopped. Walk across the dry riverbed'], ['Face', 'Walk to the light and face the city of Jericho'], ['Go forward', 'Follow the light around the city'], ['Fall', 'Tap the shofar on screen to blow it'], ['Look back', 'Walk to the pile of stones at the heart of the fallen city'], ['Again, go forward', 'Walk out again, toward the rising sun']],
  goal4k: 'Tap the shofar or press Space to blow it',
  lines: {
    intro: 'You stand before the river.\nTake a step onto the path where the water parted.',
    crossed: 'You crossed.\nJust by stepping in, you have already overcome fear once.',
    face: 'A high, strong city blocks the way.\nDo not turn away; go close and face it.',
    choose: 'What is the Jericho before you?',
    march: 'You do not have to tear it down.\nFollow the light, and simply walk around the city.',
    d1: 'The first day.\nNothing happened.', d2: 'The second day.\nStill, you walked.', d3: 'The third day.\nThe city is as high as ever.',
    d4: 'The fourth day.\nLooking back, you were not walking alone.', d5: 'The fifth day.\nEven in silence, the promise stands.', d6: 'The sixth day.\nToday too, one step is enough.', d7: 'The seventh day.\nNow it is time to lift the shofar.',
    fallen1: 'Jericho has fallen.', fallen2: 'The city that was fear itself.\nAmong its ruins, flowers bloom.',
    reflect: 'Walk into the heart of the fallen city,\nand look back on the road you came.',
    cairn: 'Here, leave what is in your heart today\nas a single stone.',
    again: 'Now it is time to walk back into everyday life.\nGo toward the rising sun.',
    ending: 'Facing your fear is not the end.\nIn everyday life too, Someone walks with you.',
    gauto: 'You walk the path automatically.\nDrag the screen to look around.',
    guide: 'Follow the golden arrows on the ground\nto the pillar of light.',
    lost: 'If the way is hard to find,\ntap Auto below.',
    blow: 'Tap the shofar on screen and blow with all your might.',
  },
  dayNames: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5', 'Day 6', 'Day 7'],
  chooseH: 'What is the Jericho before you?', chooseP: 'Choose the wall that feels highest right now. It will be carved above the gate.',
  blow: 'Blow the shofar', writeH: 'Leave a stone', writeP: 'Write one line about what you felt before your Jericho. It stays only on this device.', notePh: 'e.g. I was afraid, but I still took a step.',
  skipWrite: 'Lay it in silence', keep: 'Lay the stone', save: 'Save card', roam: 'Go forward again', again: 'Message card', replay: 'Start over',
  pauseH: 'Paused', cont: 'Keep walking', restart: 'Start over', optSound: 'Sound', optVoice: 'Narration voice', optHaptic: 'Vibration', optBig: 'Large text', optQuality: 'Quality', optFull: 'Full screen',
  on: 'On', off: 'Off', qauto: 'Auto', qhigh: 'High', qlow: 'Low', open: 'Open', lost: 'The screen connection was lost.', reload: 'Reload',
  cardMine: 'My Jericho', cardCore: 'God, who still loves us and leads us on a good path', cardWho: 'Gwanglim Church Young Adults Dalet Team × Christian Artists Mission',
  fears: [['Anxiety', 'Even on anxious days, Someone walks with you.', 'Joshua 1:9'], ['Loneliness', 'It was never a road walked alone. He was with you from the start.', 'Isaiah 41:10'], ['Failure', 'Where things fell apart is not the end, but where flowers bloom.', 'Lamentations 3:22–23'], ['Tomorrow', 'Even an unseen tomorrow lies on a good path.', 'Jeremiah 29:11']],
  npc: {
    march_soldier_1: 'We will watch the road ahead. Walk on without worry.', march_soldier_2: 'I carry a spear, but the battle belongs to Him.', gate_soldier_1: 'When the order comes, I will shout with all my strength.', fallen_soldier_1: 'I never once used my spear… and the city fell.', ruins_soldier_1: 'Whenever I see this heap of stones, I will remember today.', again_soldier_1: 'On the next road too, I will walk ahead. Let us go together.', hello_soldier_1: 'Peace to you. We will guard the road.',
    march_priest_1: 'It is fine to walk in silence. The ark goes before us.', march_priest_2: 'Not the trumpet yet. Today we simply walk together.',
    march_woman_1: 'I was scared at first too. Walking together, my feet feel lighter.', march_woman_2: 'Do not look only at the wall. Look at the people walking beside you.',
    march_elder_1: 'I walked forty years in the wilderness. Seven days will pass quickly.', march_elder_2: 'The promise may seem slow, but it is never late.',
    gate_priest_1: 'Now it is time to lift the shofar. Blow with all your strength.', gate_woman_1: 'Take a deep breath. We will shout with you.', gate_elder_1: 'Feet that walked seven days are enough.',
    fallen_priest_1: 'Did you see? It was not we who brought it down.', fallen_woman_1: 'That wall, so high, it really fell!', fallen_elder_1: 'Live long enough, and you see a day like this.',
    ruins_priest_1: 'Leave a stone, so that you remember today.', ruins_woman_1: 'Flowers bloomed among the ruins. Just like our story.', ruins_elder_1: 'Look back on the road. You were not alone, were you?',
    again_priest_1: 'Beyond the city too, He walks with us.', again_woman_1: 'Tomorrow may be frightening too. Still, walk as you did today.', again_elder_1: 'Come, let us go. Toward the rising sun.',
    hello_priest_1: 'Peace be with you. Just follow the light.', hello_woman_1: 'Good to see you. Slowly, let us go together.', hello_elder_1: 'Ha, young one. You walk well.',
    hello_self_1: 'So this is Jericho. Catch my breath, one step at a time.', hello_self_2: 'I am afraid… but let me go where the light points.',
    march_self_1: 'Another day of walking without a word. But my heart is praying.', march_self_2: 'Will that wall really fall? Lord, add to my faith.',
    gate_self_1: 'My hands are shaking, but I lift this shofar.', gate_self_2: 'We have gone around seven times. Now it is time to shout.',
    fallen_self_1: 'It really… fell. It was not my strength.', fallen_self_2: 'The fear that stood so high has turned to dust.',
    ruins_self_1: 'I want to carve today into this stone.', ruins_self_2: 'Looking back, I never once walked alone.',
    again_self_1: 'Before tomorrow’s Jericho too, I will walk as today.', again_self_2: 'Still, because You love. I walk on again.',
  },
},
zh: {
  title: '即便如此，<br />因祂爱我们', titleCard: ['即便如此，', '因祂爱我们'],
  lead: '化身为站在耶利哥城前的朝圣者，走过六个场景。面对恐惧，只管行走，然后吹响羊角号。',
  verse0: '耶和华晓谕约书亚说：看哪，我已经把耶利哥\n和耶利哥的王，并大能的勇士，都交在你手中。', ref0: '约书亚记 6:2 · 和合本',
  verse1: '我岂没有吩咐你吗？你当刚强壮胆！\n不要惧怕，也不要惊惶；\n因为你无论往哪里去，耶和华你的神必与你同在。', ref1: '约书亚记 1:9 · 和合本',
  tips: ['戴上耳机，感受更深', '自动行走可以单手体验', '点击远处的光，可直接到达', '全程约需6分钟'],
  easy: '轻松行走', easySub: '自动沿路前行', manual: '自己行走', manualSub: '用手指控制方向', resume: '继续行走',
  skip: '点击屏幕跳过', hintTouch: '左侧拖动行走 · 右侧拖动环顾', hintKeys: 'WASD 行走 · Shift 奔跑 · 空格 跳跃 · 拖动环顾',
  npcName: { priest: '祭司', woman: '同行的妇人', elder: '老人', self: '我', soldier: '士兵' }, npcHint: '点击同行的人或自己，可以听到他们说话。', jump: '跳跃',
  hintEasyTouch: '拖动屏幕环顾四周', hintEasyKeys: '自动行走中 · 拖动环顾 · 按 F 停止',
  turn: '这边', close: '关闭', optView: '视角', v3: '第三人称', v1: '第一人称', auto: '自动', warp: '到光处', hintWarp: '点击光，即可直接到达',
  stages: [['渡过', '约旦河水已停住，走过干涸的河床'], ['面对', '走向光柱，面对耶利哥城'], ['前行', '跟随光，绕城而行'], ['倒塌', '点击屏幕上的羊角号吹响它'], ['回望', '走到倒塌之城中央的石堆'], ['再次前行', '朝着日出的方向，再次走出去']],
  goal4k: '点击羊角号或按空格键吹响',
  lines: {
    intro: '你站在河前。\n踏上河水分开的路，迈出一步吧。', crossed: '你渡过了。\n仅仅踏入，就已经战胜了一次恐惧。',
    face: '高大坚固的城挡在前面。\n不要躲避，走近它，面对它。', choose: '你面前的耶利哥是什么？',
    march: '你不必努力去推倒它。\n跟随光，只管绕城而行。',
    d1: '第一日。\n什么也没有发生。', d2: '第二日。\n即便如此，仍然走了。', d3: '第三日。\n城依然高耸。', d4: '第四日。\n回头看，这不是独自走的路。',
    d5: '第五日。\n即使在沉默中，应许依然不变。', d6: '第六日。\n今天，一步就足够。', d7: '第七日。\n现在，是举起羊角号的时候了。',
    fallen1: '耶利哥倒塌了。', fallen2: '那座曾是恐惧本身的城。\n在它的废墟中，花儿绽放。',
    reflect: '走进倒塌之城的中央，\n回望走过的路。', cairn: '在这里，把今天的心意\n留成一块石头。',
    again: '现在，是回到日常生活的时候了。\n朝着日出的方向前行。', ending: '面对恐惧并不是终点。\n在日常中，也有一位与你同行。',
    gauto: '自动沿路行走。\n拖动屏幕可以环顾四周。', guide: '跟随地上的金色箭头，\n走向光柱。',
    lost: '如果找不到路，\n请点击下方的“自动”。', blow: '点击屏幕上的羊角号，用力吹响。',
  },
  dayNames: ['第一日', '第二日', '第三日', '第四日', '第五日', '第六日', '第七日'],
  chooseH: '你面前的耶利哥是什么？', chooseP: '选出此刻感觉最高的一堵墙，它将刻在城门之上。',
  blow: '吹号', writeH: '留下一块石头', writeP: '写下一行你在自己的耶利哥前的感受。只保存在本设备上。', notePh: '例：虽然害怕，我还是迈出了一步。',
  skipWrite: '静静放下', keep: '放下石头', save: '保存卡片', roam: '再次前行', again: '信息卡片', replay: '从头开始',
  pauseH: '暂停', cont: '继续行走', restart: '从头开始', optSound: '声音', optVoice: '旁白语音', optHaptic: '振动', optBig: '大字', optQuality: '画质', optFull: '全屏',
  on: '开', off: '关', qauto: '自动', qhigh: '高', qlow: '低', open: '打开', lost: '画面连接已中断。', reload: '重新加载',
  cardMine: '我的耶利哥', cardCore: '即便如此，仍爱我们、引导我们走善路的神', cardWho: '光林教会青年宣教局 Dalet 团队 × 美术人宣教会',
  fears: [['不安', '即使在忧虑的日子，也有一位与你同行。', '约书亚记 1:9'], ['孤独', '这从不是独自走的路，祂从一开始就同在。', '以赛亚书 41:10'], ['失败', '倒塌之处不是终点，而是花开的地方。', '耶利米哀歌 3:22–23'], ['明天', '看不见的明天，也在善的道路上。', '耶利米书 29:11']],
  npc: {
    march_soldier_1: '前面的路由我们来察看。请放心走吧。', march_soldier_2: '我手里握着长矛，但争战属于祂。', gate_soldier_1: '命令一下，我就尽力呼喊。', fallen_soldier_1: '长矛一次也没用上……城就倒塌了。', ruins_soldier_1: '每次看见这堆石头，我都会记得今天。', again_soldier_1: '下一段路，我也走在前面。我们一起走吧。', hello_soldier_1: '愿你平安。路由我们来守护。',
    march_priest_1: '默默地走也没关系，约柜在前面引领。', march_priest_2: '还不到吹号的时候。今天只是一起行走。',
    march_woman_1: '我一开始也很害怕。一起走，脚步就轻了。', march_woman_2: '不要只看城墙，也看看身边一起走的人。',
    march_elder_1: '我在旷野走了四十年。七天，很快就过去。', march_elder_2: '应许看似迟延，却从不迟到。',
    gate_priest_1: '现在是举起羊角号的时候了，用力吹吧。', gate_woman_1: '深吸一口气，我们也会一起呼喊。', gate_elder_1: '走了七天的这双脚，已经足够了。',
    fallen_priest_1: '看见了吗？不是我们推倒的。', fallen_woman_1: '那么高的墙，真的倒了！', fallen_elder_1: '活得久了，也会遇见这样的日子。',
    ruins_priest_1: '留下一块石头，好记住今天。', ruins_woman_1: '废墟间开出了花，就像我们的故事。', ruins_elder_1: '回头看看走过的路，你并不孤单，对吧？',
    again_priest_1: '在城外，祂也与我们同行。', again_woman_1: '明天也许还会害怕，但像今天这样走就好。', again_elder_1: '来，走吧，朝着日出的方向。',
    hello_priest_1: '愿你平安。跟着光走就好。', hello_woman_1: '很高兴见到你。慢慢地，一起走吧。', hello_elder_1: '呵呵，年轻人，你走得真好。',
    hello_self_1: '这就是耶利哥。喘口气，一步一步来。', hello_self_2: '虽然害怕……还是朝着光指的方向走吧。',
    march_self_1: '今天也默默地走。但我的心在祷告。', march_self_2: '那堵墙真的会倒吗？主啊，加添我的信心。',
    gate_self_1: '手在颤抖，但我举起这羊角号。', gate_self_2: '已经绕了七圈，现在该呼喊了。',
    fallen_self_1: '真的……倒了。不是靠我的力量。', fallen_self_2: '那么高的恐惧，化作了尘土。',
    ruins_self_1: '想把今天刻在这块石头上。', ruins_self_2: '回头看，我从未独自走过。',
    again_self_1: '在明天的耶利哥前，我也会像今天这样走。', again_self_2: '即便如此，因祢爱我。我再次前行。',
  },
},
ja: {
  title: 'それでも、<br />愛してくださるから', titleCard: ['それでも、', '愛してくださるから'],
  lead: 'エリコの前に立つ巡礼者となり、六つの場面を歩きます。恐れと向き合い、ただ歩き、角笛を吹いてください。',
  verse0: '主はヨシュアに言われた、「見よ、わたしはエリコと、\nその王および大勇士を、あなたの手にわたしている。', ref0: 'ヨシュア記 6:2 · 口語訳',
  verse1: 'わたしはあなたに命じたではないか。強く、また雄々しくあれ。\nあなたがどこへ行くにも、あなたの神、主が共におられるゆえ、\n恐れてはならない、おののいてはならない」。', ref1: 'ヨシュア記 1:9 · 口語訳',
  tips: ['イヤホンをつけると、より深く聞こえます', '自動歩行なら片手でも歩けます', '遠くの光をタップすると、すぐに移動できます', '最後まで歩くのに約6分かかります'],
  easy: '楽に歩く', easySub: '道に沿って自動で歩きます', manual: '自分で歩く', manualSub: '指で方向を決めます', resume: '続きから歩く',
  skip: 'タップでスキップ', hintTouch: '左をドラッグで歩く · 右をドラッグで見回す', hintKeys: 'WASD 歩く · Shift 走る · Space ジャンプ · ドラッグで見回す',
  npcName: { priest: '祭司', woman: '共に歩く女性', elder: '老人', self: 'わたし', soldier: '兵士' }, npcHint: '共に歩く人や自分をタップすると、声が聞こえます。', jump: 'ジャンプ',
  hintEasyTouch: 'ドラッグで見回す', hintEasyKeys: '自動で歩いています · ドラッグで見回す · F で停止',
  turn: 'こちらへ', close: '閉じる', optView: '視点', v3: '三人称', v1: '一人称', auto: '自動', warp: '光へ', hintWarp: '光をタップするとすぐに行けます',
  stages: [['渡る', '流れが止まったヨルダン川、乾いた川床を歩いて渡ってください'], ['向き合う', '光の柱まで歩き、エリコの町と向き合ってください'], ['進む', '光に従って町の周りを歩いてください'], ['崩れる', '画面の角笛をタップして吹いてください'], ['振り返る', '崩れた町の真ん中、石積みまで歩いてください'], ['再び、進む', '日の昇る方へ、もう一度歩き出してください']],
  goal4k: '角笛をタップするか、スペースキーで吹いてください',
  lines: {
    intro: '川の前に立ちました。\n水が分かれた道へ、一歩踏み出してみてください。', crossed: '渡りました。\n踏み入れただけで、もう一度恐れに打ち勝ったのです。',
    face: '高く堅固な町が行く手をふさいでいます。\n避けずに、近づいて向き合ってください。', choose: 'あなたの前のエリコは、何ですか？',
    march: '崩そうと頑張らなくていいのです。\n光に従って、ただ町の周りを歩いてください。',
    d1: '一日目。\n何も起こりませんでした。', d2: '二日目。\nそれでも、歩きました。', d3: '三日目。\n町は変わらず高いままです。', d4: '四日目。\n振り返ると、ひとりで歩く道ではありませんでした。',
    d5: '五日目。\n沈黙の中でも、約束は変わりません。', d6: '六日目。\n今日も、一歩で十分です。', d7: '七日目。\nいよいよ、角笛を手に取る時です。',
    fallen1: 'エリコが、崩れました。', fallen2: '恐れそのものだった町。\nその瓦礫の間から、花が咲きます。',
    reflect: '崩れた町の真ん中へ歩き、\n歩いてきた道を振り返ってください。', cairn: 'この場所に、今日の思いを\n石ひとつにして残してください。',
    again: '今、もう一度日常へ歩いていく時です。\n日の昇る方へ進んでください。', ending: '恐れと向き合ったことが終わりではありません。\n日常の中でも、共に歩んでくださる方がいます。',
    gauto: '道に沿って自動で歩きます。\n画面をドラッグすると見回せます。', guide: '地面の金色の矢印に従って、\n光の柱まで歩いてください。',
    lost: '道が分かりにくいときは、\n下の「自動」をタップしてください。', blow: '画面の角笛をタップして、力いっぱい吹いてください。',
  },
  dayNames: ['一日目', '二日目', '三日目', '四日目', '五日目', '六日目', '七日目'],
  chooseH: 'あなたの前のエリコは何ですか？', chooseP: '今いちばん高く感じる壁をひとつ選んでください。城門の上に刻まれます。',
  blow: '角笛を吹く', writeH: '石をひとつ残す', writeP: '自分のエリコの前で感じた思いを一行書いてください。この端末にだけ残ります。', notePh: '例）怖かったけれど、それでも一歩歩いた。',
  skipWrite: '黙って置く', keep: '石を置く', save: 'カードを保存', roam: 'もう一度、進む', again: 'メッセージカード', replay: '最初から',
  pauseH: '一時停止', cont: '歩き続ける', restart: '最初から', optSound: 'サウンド', optVoice: 'ナレーション音声', optHaptic: '振動', optBig: '大きな文字', optQuality: '画質', optFull: '全画面',
  on: 'オン', off: 'オフ', qauto: '自動', qhigh: '高', qlow: '低', open: '開く', lost: '画面の接続が切れました。', reload: '再読み込み',
  cardMine: 'わたしのエリコ', cardCore: 'それでもわたしたちを愛し、善い道へ導かれる神', cardWho: '光林教会 青年宣教局 ダレットチーム × 美術人宣教会',
  fears: [['不安', '思い煩いの多い日にも、共に歩んでくださる方がいます。', 'ヨシュア記 1:9'], ['孤独', 'ひとりで回る道ではありませんでした。初めから共におられました。', 'イザヤ書 41:10'], ['失敗', '崩れた場所は終わりではなく、花が咲く場所です。', '哀歌 3:22–23'], ['明日', '見えない明日も、善い道の上に置かれています。', 'エレミヤ書 29:11']],
  npc: {
    march_soldier_1: '行く手は私たちが見張ります。安心して歩いてください。', march_soldier_2: '槍は持っていますが、戦いはあの方のものです。', gate_soldier_1: '命令が下れば、力のかぎり叫びます。', fallen_soldier_1: '槍を一度も使わなかったのに…城が崩れました。', ruins_soldier_1: 'この石の山を見るたびに、今日を思い出します。', again_soldier_1: '次の道も先に立って歩きます。ともに行きましょう。', hello_soldier_1: '平安がありますように。道は私たちが守ります。',
    march_priest_1: '黙って歩いても大丈夫です。契約の箱が先を行っていますから。', march_priest_2: '角笛はまだです。今日はただ、共に歩く日です。',
    march_woman_1: 'わたしも最初は怖かった。一緒に歩くと足が軽くなります。', march_woman_2: '城壁ばかり見ないで、隣を歩く人たちも見てください。',
    march_elder_1: '荒野を四十年歩いたのじゃ。七日など、すぐじゃよ。', march_elder_2: '約束は遅く思えても、遅れることはないのじゃ。',
    gate_priest_1: '角笛を手に取る時です。力いっぱい吹いてください。', gate_woman_1: '大きく息を吸って。わたしたちも一緒に叫びます。', gate_elder_1: '七日歩いてきたその足なら、十分じゃ。',
    fallen_priest_1: '見ましたか？わたしたちが崩したのではありません。', fallen_woman_1: 'あんなに高かった壁が、本当に崩れました！', fallen_elder_1: '長く生きていると、こんな日も来るものじゃ。',
    ruins_priest_1: '石をひとつ残してください。今日を忘れないように。', ruins_woman_1: '瓦礫の間に花が咲きました。わたしたちの物語みたい。', ruins_elder_1: '来た道を振り返ってごらん。ひとりではなかったじゃろう？',
    again_priest_1: '町の外でも、あの方は共に歩まれます。', again_woman_1: '明日も怖いかもしれない。でも今日のように歩けばいいの。', again_elder_1: 'さあ、行こう。日の昇る方へ。',
    hello_priest_1: '平安がありますように。光に従えば大丈夫です。', hello_woman_1: 'お会いできてうれしい。ゆっくり、一緒に行きましょう。', hello_elder_1: 'ほほう、若いの。いい歩きっぷりじゃ。',
    hello_self_1: 'ここがエリコか。息を整えて、一歩ずつ。', hello_self_2: '怖いけれど……光が指す方へ行ってみよう。',
    march_self_1: '今日も黙って歩く。それでも心は祈っている。', march_self_2: 'あの壁は本当に崩れるのだろうか。主よ、信仰を増してください。',
    gate_self_1: '手は震えているけれど、この角笛を掲げます。', gate_self_2: '七周回りました。今こそ叫ぶ時です。',
    fallen_self_1: '本当に……崩れた。わたしの力ではなかった。', fallen_self_2: 'あれほど高かった恐れが、ちりになった。',
    ruins_self_1: 'この石に、今日を刻んでおきたい。', ruins_self_2: '振り返れば、一度もひとりで歩いたことはなかった。',
    again_self_1: '明日のエリコの前でも、今日のように歩きます。', again_self_2: 'それでも、愛してくださるから。もう一度歩き出します。',
  },
},
vi: {
  title: 'Dù vậy,<br />vì Ngài yêu thương', titleCard: ['Dù vậy,', 'vì Ngài yêu thương'],
  lead: 'Hãy trở thành người hành hương đứng trước Giê-ri-cô và bước qua sáu cảnh. Đối diện nỗi sợ, cứ bước đi, và thổi kèn sừng.',
  verse0: 'Đức Giê-hô-va phán cùng Giô-suê rằng: Kìa, ta đã phó vào tay ngươi\nthành Giê-ri-cô, vua, và những người mạnh dạn của nó.', ref0: 'Giô-suê 6:2 · Bản Truyền Thống 1926',
  verse1: 'Ta há không có phán dặn ngươi sao? Hãy vững lòng bền chí,\nchớ run sợ, chớ kinh khủng;\nvì Giê-hô-va Đức Chúa Trời ngươi vẫn ở cùng ngươi trong mọi nơi ngươi đi.', ref1: 'Giô-suê 1:9 · Bản Truyền Thống 1926',
  tips: ['Đeo tai nghe để nghe sâu hơn', 'Nút Tự động giúp bạn đi chỉ với một tay', 'Chạm vào ánh sáng ở xa để đến ngay', 'Đi hết hành trình mất khoảng 6 phút'],
  easy: 'Đi nhẹ nhàng', easySub: 'Tự động đi theo con đường', manual: 'Tự đi', manualSub: 'Dùng ngón tay chọn hướng', resume: 'Đi tiếp',
  skip: 'Chạm để bỏ qua', hintTouch: 'Kéo bên trái để đi · kéo bên phải để nhìn', hintKeys: 'WASD đi · Shift chạy · Space nhảy · kéo để nhìn',
  npcName: { priest: 'Thầy tế lễ', woman: 'Người phụ nữ', elder: 'Cụ già', self: 'Tôi', soldier: 'Người lính' }, npcHint: 'Chạm vào người cùng đi hoặc chính bạn để nghe họ nói.', jump: 'Nhảy',
  hintEasyTouch: 'Kéo màn hình để nhìn quanh', hintEasyKeys: 'Đang tự đi · kéo để nhìn · F để dừng',
  turn: 'Lối này', close: 'Đóng', optView: 'Góc nhìn', v3: 'Ngôi thứ ba', v1: 'Ngôi thứ nhất', auto: 'Tự động', warp: 'Đến ánh sáng', hintWarp: 'Chạm vào ánh sáng để đến ngay',
  stages: [['Băng qua', 'Sông Giô-đanh đã ngừng chảy, hãy đi qua lòng sông khô'], ['Đối diện', 'Đi đến cột ánh sáng và đối diện thành Giê-ri-cô'], ['Tiến bước', 'Theo ánh sáng, đi quanh thành'], ['Sụp đổ', 'Chạm vào kèn sừng trên màn hình để thổi'], ['Nhìn lại', 'Đi đến đống đá giữa thành đã sụp đổ'], ['Lại tiến bước', 'Hướng về phía mặt trời mọc, hãy bước đi lần nữa']],
  goal4k: 'Chạm vào kèn sừng hoặc nhấn Space để thổi',
  lines: {
    intro: 'Bạn đứng trước dòng sông.\nHãy bước một bước lên con đường nơi nước rẽ ra.', crossed: 'Bạn đã băng qua.\nChỉ cần bước vào, bạn đã một lần chiến thắng nỗi sợ.',
    face: 'Một thành cao và kiên cố chắn lối.\nĐừng tránh né, hãy đến gần và đối diện.', choose: 'Giê-ri-cô trước mặt bạn là gì?',
    march: 'Bạn không cần cố gắng phá đổ nó.\nHãy theo ánh sáng, chỉ cần đi quanh thành.',
    d1: 'Ngày thứ nhất.\nChẳng có gì xảy ra.', d2: 'Ngày thứ hai.\nDù vậy, vẫn bước đi.', d3: 'Ngày thứ ba.\nThành vẫn cao như cũ.', d4: 'Ngày thứ tư.\nNhìn lại, đó không phải con đường đi một mình.',
    d5: 'Ngày thứ năm.\nDù trong im lặng, lời hứa vẫn còn đó.', d6: 'Ngày thứ sáu.\nHôm nay, một bước là đủ.', d7: 'Ngày thứ bảy.\nGiờ là lúc cầm lấy kèn sừng.',
    fallen1: 'Giê-ri-cô đã sụp đổ.', fallen2: 'Thành từng là chính nỗi sợ.\nGiữa đống đổ nát ấy, hoa đã nở.',
    reflect: 'Hãy đi vào giữa thành đã đổ,\nvà nhìn lại con đường đã qua.', cairn: 'Tại nơi này, hãy để lại tấm lòng hôm nay\nbằng một hòn đá.',
    again: 'Giờ là lúc trở lại đời sống thường ngày.\nHãy tiến về phía mặt trời mọc.', ending: 'Đối diện nỗi sợ không phải là kết thúc.\nTrong đời thường, vẫn có Đấng đồng hành cùng bạn.',
    gauto: 'Bạn tự động đi theo con đường.\nKéo màn hình để nhìn quanh.', guide: 'Hãy theo những mũi tên vàng trên mặt đất\nđến cột ánh sáng.',
    lost: 'Nếu khó tìm đường,\nhãy chạm nút Tự động bên dưới.', blow: 'Chạm vào kèn sừng trên màn hình và thổi thật mạnh.',
  },
  dayNames: ['Ngày 1', 'Ngày 2', 'Ngày 3', 'Ngày 4', 'Ngày 5', 'Ngày 6', 'Ngày 7'],
  chooseH: 'Giê-ri-cô trước mặt bạn là gì?', chooseP: 'Hãy chọn bức tường bạn thấy cao nhất lúc này. Nó sẽ được khắc trên cổng thành.',
  blow: 'Thổi kèn', writeH: 'Để lại một hòn đá', writeP: 'Viết một dòng về cảm xúc của bạn trước Giê-ri-cô của mình. Chỉ lưu trên thiết bị này.', notePh: 'VD: Tôi đã sợ, nhưng vẫn bước một bước.',
  skipWrite: 'Đặt trong im lặng', keep: 'Đặt hòn đá', save: 'Lưu thẻ', roam: 'Lại tiến bước', again: 'Thẻ thông điệp', replay: 'Bắt đầu lại',
  pauseH: 'Tạm dừng', cont: 'Tiếp tục đi', restart: 'Bắt đầu lại', optSound: 'Âm thanh', optVoice: 'Giọng dẫn truyện', optHaptic: 'Rung', optBig: 'Chữ lớn', optQuality: 'Chất lượng', optFull: 'Toàn màn hình',
  on: 'Bật', off: 'Tắt', qauto: 'Tự động', qhigh: 'Cao', qlow: 'Thấp', open: 'Mở', lost: 'Mất kết nối màn hình.', reload: 'Tải lại',
  cardMine: 'Giê-ri-cô của tôi', cardCore: 'Đức Chúa Trời vẫn yêu thương và dẫn chúng ta trên con đường tốt lành', cardWho: 'Nhóm Dalet, Ban Thanh niên Hội thánh Gwanglim × Hội Truyền giáo Nghệ sĩ',
  fears: [['Lo âu', 'Ngay cả trong những ngày lo lắng, vẫn có Đấng đồng hành.', 'Giô-suê 1:9'], ['Cô đơn', 'Đó chưa bao giờ là con đường đi một mình. Ngài đã ở cùng từ đầu.', 'Ê-sai 41:10'], ['Thất bại', 'Nơi sụp đổ không phải là kết thúc, mà là nơi hoa nở.', 'Ca-thương 3:22–23'], ['Ngày mai', 'Ngày mai chưa thấy cũng nằm trên con đường tốt lành.', 'Giê-rê-mi 29:11']],
  npc: {
    march_soldier_1: 'Đường phía trước đã có chúng tôi canh. Bạn cứ yên tâm bước đi.', march_soldier_2: 'Tôi cầm giáo, nhưng trận chiến thuộc về Ngài.', gate_soldier_1: 'Khi có lệnh, tôi sẽ hô lên hết sức mình.', fallen_soldier_1: 'Chưa một lần dùng đến ngọn giáo… vậy mà thành đã sụp đổ.', ruins_soldier_1: 'Mỗi lần nhìn đống đá này, tôi sẽ nhớ đến hôm nay.', again_soldier_1: 'Chặng đường tới tôi cũng sẽ đi trước. Chúng ta cùng đi nhé.', hello_soldier_1: 'Bình an cho bạn. Chúng tôi sẽ canh giữ con đường.',
    march_priest_1: 'Im lặng mà đi cũng được. Hòm giao ước đang đi trước.', march_priest_2: 'Chưa đến lúc thổi kèn. Hôm nay chỉ cùng nhau bước đi.',
    march_woman_1: 'Lúc đầu tôi cũng sợ. Đi cùng nhau, bước chân nhẹ hơn.', march_woman_2: 'Đừng chỉ nhìn tường thành, hãy nhìn những người đi bên cạnh.',
    march_elder_1: 'Ta đã đi bốn mươi năm trong đồng vắng. Bảy ngày qua nhanh thôi.', march_elder_2: 'Lời hứa có vẻ chậm, nhưng chẳng bao giờ trễ.',
    gate_priest_1: 'Giờ là lúc cầm kèn lên. Hãy thổi hết sức.', gate_woman_1: 'Hít một hơi thật sâu. Chúng tôi cũng sẽ cùng reo hò.', gate_elder_1: 'Đôi chân đã đi bảy ngày, thế là đủ rồi.',
    fallen_priest_1: 'Thấy chưa? Không phải chúng ta đã đánh đổ nó.', fallen_woman_1: 'Bức tường cao như thế, thật sự đã đổ rồi!', fallen_elder_1: 'Sống lâu, rồi cũng gặp được ngày như thế này.',
    ruins_priest_1: 'Hãy để lại một hòn đá, để nhớ ngày hôm nay.', ruins_woman_1: 'Hoa nở giữa đống đổ nát, giống như câu chuyện của chúng ta.', ruins_elder_1: 'Hãy nhìn lại con đường đã qua. Không phải một mình, đúng không?',
    again_priest_1: 'Ngoài thành, Ngài vẫn đồng hành cùng chúng ta.', again_woman_1: 'Ngày mai có thể vẫn sợ. Nhưng cứ bước như hôm nay.', again_elder_1: 'Nào, đi thôi. Về phía mặt trời mọc.',
    hello_priest_1: 'Bình an cho bạn. Cứ theo ánh sáng là được.', hello_woman_1: 'Rất vui được gặp bạn. Từ từ, cùng đi nhé.', hello_elder_1: 'Hà hà, người trẻ. Bước đi khá lắm.',
    hello_self_1: 'Đây là Giê-ri-cô. Thở chậm lại, từng bước một.', hello_self_2: 'Tôi sợ… nhưng hãy đi theo hướng ánh sáng chỉ.',
    march_self_1: 'Hôm nay lại lặng lẽ bước đi. Nhưng lòng tôi đang cầu nguyện.', march_self_2: 'Bức tường kia thật sự sẽ đổ sao? Chúa ơi, thêm đức tin cho con.',
    gate_self_1: 'Tay tôi run, nhưng tôi vẫn nâng chiếc kèn này.', gate_self_2: 'Đã đi bảy vòng. Giờ là lúc reo lên.',
    fallen_self_1: 'Thật sự… đã đổ. Không phải nhờ sức của tôi.', fallen_self_2: 'Nỗi sợ cao ngất ấy đã thành bụi đất.',
    ruins_self_1: 'Tôi muốn khắc ngày hôm nay lên hòn đá này.', ruins_self_2: 'Nhìn lại, tôi chưa bao giờ bước đi một mình.',
    again_self_1: 'Trước Giê-ri-cô của ngày mai, con cũng sẽ bước như hôm nay.', again_self_2: 'Dù vậy, vì Ngài yêu thương. Con lại bước đi.',
  },
},
tl: {
  title: 'Gayunpaman,<br />dahil Siya ay umiibig', titleCard: ['Gayunpaman,', 'dahil Siya ay umiibig'],
  lead: 'Maging isang manlalakbay sa harap ng Jerico at lakarin ang anim na tagpo. Harapin ang takot, lumakad lamang, at hipan ang tambuli.',
  verse0: 'At sinabi ng Panginoon kay Josue, Tingnan mo, aking ibinigay sa iyong kamay ang Jerico,\nat ang hari niyaon, at ang mga makapangyarihang lalaking matapang.', ref0: 'Josue 6:2 · Ang Biblia 1905',
  verse1: 'Hindi ba kita inutusan? Ikaw ay magpakalakas at magpakatapang na mabuti;\nhuwag kang matakot, o manglupaypay man:\nsapagka’t ang Panginoon mong Dios ay sumasaiyo saan ka man pumaroon.', ref1: 'Josue 1:9 · Ang Biblia 1905',
  tips: ['Mas malalim ang tunog kung may earphones', 'Sa Auto, makalalakad ka gamit ang isang kamay', 'Pindutin ang malayong liwanag para agad makarating', 'Mga 6 na minuto ang buong paglalakad'],
  easy: 'Madaling lakad', easySub: 'Kusang sinusundan ang daan', manual: 'Sariling lakad', manualSub: 'Daliri ang magtuturo ng direksiyon', resume: 'Ituloy ang lakad',
  skip: 'Pindutin para laktawan', hintTouch: 'Hilahin sa kaliwa para lumakad · sa kanan para tumingin', hintKeys: 'WASD lakad · Shift takbo · Space talon · hilahin para tumingin',
  npcName: { priest: 'Saserdote', woman: 'Babaeng kasama', elder: 'Matanda', self: 'Ako', soldier: 'Kawal' }, npcHint: 'Pindutin ang kasama o ang sarili para marinig sila.', jump: 'Talon',
  hintEasyTouch: 'Hilahin ang screen para tumingin', hintEasyKeys: 'Kusang naglalakad · hilahin para tumingin · F para huminto',
  turn: 'Dito', close: 'Isara', optView: 'Tanaw', v3: 'Ikatlong panauhan', v1: 'Unang panauhan', auto: 'Auto', warp: 'Sa liwanag', hintWarp: 'Pindutin ang liwanag para agad pumunta',
  stages: [['Tumawid', 'Tumigil ang Ilog Jordan. Lakarin ang tuyong ilog'], ['Harapin', 'Lumakad sa liwanag at harapin ang lungsod ng Jerico'], ['Sumulong', 'Sundan ang liwanag paikot sa lungsod'], ['Gumuho', 'Pindutin ang tambuli sa screen para hipan'], ['Lumingon', 'Lumakad sa bunton ng bato sa gitna ng gumuhong lungsod'], ['Muling sumulong', 'Patungo sa sikat ng araw, lumakad muli']],
  goal4k: 'Pindutin ang tambuli o ang Space para hipan',
  lines: {
    intro: 'Nakatayo ka sa harap ng ilog.\nHumakbang sa daang nahawi ng tubig.', crossed: 'Nakatawid ka.\nSa paghakbang pa lamang, napagtagumpayan mo na ang takot.',
    face: 'Isang mataas at matibay na lungsod ang humaharang.\nHuwag umiwas; lumapit at harapin ito.', choose: 'Ano ang Jerico sa harap mo?',
    march: 'Hindi mo kailangang pilitin itong gibain.\nSundan ang liwanag at lumakad lamang paikot sa lungsod.',
    d1: 'Unang araw.\nWalang nangyari.', d2: 'Ikalawang araw.\nGayunpaman, lumakad ka.', d3: 'Ikatlong araw.\nMataas pa rin ang lungsod.', d4: 'Ikaapat na araw.\nSa paglingon, hindi pala ito daang nilakad nang mag-isa.',
    d5: 'Ikalimang araw.\nKahit sa katahimikan, nananatili ang pangako.', d6: 'Ikaanim na araw.\nNgayon din, sapat na ang isang hakbang.', d7: 'Ikapitong araw.\nOras na para itaas ang tambuli.',
    fallen1: 'Gumuho ang Jerico.', fallen2: 'Ang lungsod na mismong takot.\nSa pagitan ng mga guho, namumukadkad ang mga bulaklak.',
    reflect: 'Lumakad sa gitna ng gumuhong lungsod\nat lingunin ang daang tinahak.', cairn: 'Dito, iwan ang laman ng iyong puso ngayon\nbilang isang bato.',
    again: 'Oras na para bumalik sa araw-araw na buhay.\nSumulong patungo sa sikat ng araw.', ending: 'Hindi katapusan ang pagharap sa takot.\nSa araw-araw na buhay, may Kasama kang lumalakad.',
    gauto: 'Kusang sinusundan ang daan.\nHilahin ang screen para tumingin sa paligid.', guide: 'Sundan ang gintong mga palaso sa lupa\npatungo sa haligi ng liwanag.',
    lost: 'Kung mahirap hanapin ang daan,\npindutin ang Auto sa ibaba.', blow: 'Pindutin ang tambuli sa screen at hipan nang buong lakas.',
  },
  dayNames: ['Araw 1', 'Araw 2', 'Araw 3', 'Araw 4', 'Araw 5', 'Araw 6', 'Araw 7'],
  chooseH: 'Ano ang Jerico sa harap mo?', chooseP: 'Piliin ang pader na pinakamataas sa pakiramdam mo ngayon. Iuukit ito sa itaas ng pintuang-bayan.',
  blow: 'Hipan ang tambuli', writeH: 'Mag-iwan ng bato', writeP: 'Sumulat ng isang linya tungkol sa naramdaman mo sa harap ng iyong Jerico. Sa device na ito lamang ito mananatili.', notePh: 'hal. Natakot ako, pero humakbang pa rin.',
  skipWrite: 'Ilagay nang tahimik', keep: 'Ilagay ang bato', save: 'I-save ang card', roam: 'Muling sumulong', again: 'Message card', replay: 'Magsimula muli',
  pauseH: 'Nakahinto', cont: 'Ituloy ang lakad', restart: 'Magsimula muli', optSound: 'Tunog', optVoice: 'Boses ng tagapagsalaysay', optHaptic: 'Panginginig', optBig: 'Malaking titik', optQuality: 'Kalidad', optFull: 'Buong screen',
  on: 'On', off: 'Off', qauto: 'Auto', qhigh: 'Mataas', qlow: 'Mababa', open: 'Buksan', lost: 'Naputol ang koneksiyon ng screen.', reload: 'I-reload',
  cardMine: 'Ang aking Jerico', cardCore: 'Ang Diyos na patuloy na umiibig sa atin at umaakay sa mabuting daan', cardWho: 'Dalet Team, Young Adults ng Gwanglim Church × Christian Artists Mission',
  fears: [['Pagkabalisa', 'Kahit sa mga araw ng pag-aalala, may Kasama kang lumalakad.', 'Josue 1:9'], ['Pag-iisa', 'Hindi ito kailanman daang nilakad nang mag-isa. Kasama Siya mula sa simula.', 'Isaias 41:10'], ['Kabiguan', 'Ang lugar ng pagguho ay hindi wakas, kundi lugar kung saan namumukadkad ang bulaklak.', 'Panaghoy 3:22–23'], ['Bukas', 'Pati ang bukas na di pa nakikita ay nasa mabuting daan.', 'Jeremias 29:11']],
  npc: {
    march_soldier_1: 'Kami ang magbabantay sa daan sa unahan. Lumakad ka nang walang alala.', march_soldier_2: 'May hawak akong sibat, ngunit sa Kanya ang labanan.', gate_soldier_1: 'Pagdating ng utos, sisigaw ako nang buong lakas.', fallen_soldier_1: 'Ni minsan ay hindi ko ginamit ang sibat… ngunit gumuho ang lungsod.', ruins_soldier_1: 'Tuwing makikita ko ang buntong ito ng mga bato, maaalala ko ang araw na ito.', again_soldier_1: 'Sa susunod na daan, mauuna pa rin ako. Sabay tayong lumakad.', hello_soldier_1: 'Kapayapaan sa iyo. Kami ang magbabantay sa daan.',
    march_priest_1: 'Ayos lang lumakad nang tahimik. Nauuna sa atin ang kaban.', march_priest_2: 'Hindi pa oras ng tambuli. Ngayon, sabay lang tayong lalakad.',
    march_woman_1: 'Natakot din ako noong una. Kapag sabay-sabay, gumagaan ang paa.', march_woman_2: 'Huwag lang pader ang tingnan. Tingnan din ang mga kasabay mo.',
    march_elder_1: 'Apatnapung taon akong lumakad sa ilang. Mabilis lang ang pitong araw.', march_elder_2: 'Mukhang mabagal ang pangako, pero hindi ito nahuhuli.',
    gate_priest_1: 'Oras na para itaas ang tambuli. Hipan mo nang buong lakas.', gate_woman_1: 'Huminga nang malalim. Sisigaw rin kami kasama mo.', gate_elder_1: 'Sapat na ang mga paang lumakad nang pitong araw.',
    fallen_priest_1: 'Nakita mo ba? Hindi tayo ang nagpabagsak nito.', fallen_woman_1: 'Ang pader na kay taas, talagang gumuho!', fallen_elder_1: 'Kapag matagal kang nabuhay, darating din ang ganitong araw.',
    ruins_priest_1: 'Mag-iwan ka ng isang bato, para maalala ang araw na ito.', ruins_woman_1: 'May bulaklak sa pagitan ng mga guho. Parang kuwento natin.', ruins_elder_1: 'Lingunin ang daang nilakad. Hindi ka nag-iisa, hindi ba?',
    again_priest_1: 'Kahit sa labas ng lungsod, kasama natin Siya.', again_woman_1: 'Baka matakot pa rin bukas. Pero lumakad lang tulad ngayon.', again_elder_1: 'Halika, tayo na. Patungo sa sikat ng araw.',
    hello_priest_1: 'Kapayapaan sa iyo. Sundan lang ang liwanag.', hello_woman_1: 'Masaya akong makita ka. Dahan-dahan, sabay tayo.', hello_elder_1: 'Hehe, binata. Ang ganda ng lakad mo.',
    hello_self_1: 'Ito pala ang Jerico. Huminga muna, isa-isang hakbang.', hello_self_2: 'Natatakot ako… pero pupunta ako kung saan tumuturo ang liwanag.',
    march_self_1: 'Tahimik na naman akong lumalakad. Pero nananalangin ang puso ko.', march_self_2: 'Guguho kaya talaga ang pader na iyon? Panginoon, dagdagan Mo ang aking pananampalataya.',
    gate_self_1: 'Nanginginig ang kamay ko, pero itinataas ko ang tambuling ito.', gate_self_2: 'Pitong ikot na. Oras na para sumigaw.',
    fallen_self_1: 'Talagang… gumuho. Hindi dahil sa lakas ko.', fallen_self_2: 'Ang napakataas na takot ay naging alabok.',
    ruins_self_1: 'Gusto kong iukit ang araw na ito sa batong ito.', ruins_self_2: 'Sa paglingon, hindi ako kailanman lumakad nang mag-isa.',
    again_self_1: 'Sa harap ng Jerico ng bukas, lalakad din ako tulad ngayon.', again_self_2: 'Gayunpaman, dahil Ikaw ay umiibig. Lalakad akong muli.',
  },
},
my: {
  title: 'သို့သော်လည်း၊<br />ချစ်တော်မူသောကြောင့်', titleCard: ['သို့သော်လည်း၊', 'ချစ်တော်မူသောကြောင့်'],
  lead: 'ယေရိခေါမြို့ရှေ့တွင် ရပ်နေသော ခရီးသည်တစ်ဦး ဖြစ်လာပြီး မြင်ကွင်းခြောက်ခုကို လျှောက်သွားပါ။ ကြောက်ရွံ့မှုကို ရင်ဆိုင်ပြီး လျှောက်သွားကာ ဦးချိုတံပိုးကို မှုတ်ပါ။',
  verse0: 'ထာဝရဘုရားက ယောရှုအား မိန့်တော်မူသည်မှာ၊ ကြည့်လော့၊ ယေရိခေါမြို့နှင့်\nထိုမြို့၏ ရှင်ဘုရင်၊ ခွန်အားကြီးသော စစ်သူရဲတို့ကို သင့်လက်သို့ ငါအပ်ပြီ။', ref0: 'ယောရှု ၆:၂',
  verse1: 'ငါမှာထားသည်မဟုတ်လော။ အားယူ၍ ရဲရင့်ခြင်းရှိလော့။\nမကြောက်နှင့်၊ စိတ်မပျက်နှင့်။\nသင်သွားလေရာရာ၌ သင်၏ဘုရားသခင် ထာဝရဘုရားသည် သင်နှင့်အတူရှိတော်မူ၏။', ref1: 'ယောရှု ၁:၉',
  tips: ['နားကြပ်တပ်လျှင် ပိုနက်ရှိုင်းစွာ ကြားရပါမည်', 'အလိုအလျောက် ခလုတ်ဖြင့် လက်တစ်ဖက်တည်းဖြင့် လျှောက်နိုင်သည်', 'အဝေးရှိ အလင်းကို နှိပ်လျှင် ချက်ချင်းရောက်နိုင်သည်', 'အဆုံးထိ လျှောက်ရန် ၆ မိနစ်ခန့် ကြာသည်'],
  easy: 'အလွယ်တကူ လျှောက်ရန်', easySub: 'လမ်းအတိုင်း အလိုအလျောက် လျှောက်သည်', manual: 'ကိုယ်တိုင် လျှောက်ရန်', manualSub: 'လက်ချောင်းဖြင့် ဦးတည်ရာ ရွေးသည်', resume: 'ဆက်လျှောက်ရန်',
  skip: 'ကျော်ရန် နှိပ်ပါ', hintTouch: 'ဘယ်ဘက်ဆွဲ၍ လျှောက် · ညာဘက်ဆွဲ၍ ကြည့်', hintKeys: 'WASD လျှောက် · Shift ပြေး · Space ခုန် · ဆွဲ၍ ကြည့်',
  npcName: { priest: 'ယဇ်ပုရောဟိတ်', woman: 'အတူလျှောက်သော အမျိုးသမီး', elder: 'အဘိုးအို', self: 'ကျွန်ုပ်', soldier: 'စစ်သား' }, npcHint: 'အတူလျှောက်သူ သို့မဟုတ် ကိုယ့်ကိုယ်ကို နှိပ်လျှင် စကားသံ ကြားရပါမည်။', jump: 'ခုန်',
  hintEasyTouch: 'ပတ်ဝန်းကျင်ကြည့်ရန် ဆွဲပါ', hintEasyKeys: 'အလိုအလျောက် လျှောက်နေသည် · ဆွဲ၍ ကြည့် · F ဖြင့် ရပ်',
  turn: 'ဤဘက်', close: 'ပိတ်ရန်', optView: 'မြင်ကွင်း', v3: 'တတိယပုဂ္ဂိုလ်', v1: 'ပထမပုဂ္ဂိုလ်', auto: 'အလိုအလျောက်', warp: 'အလင်းဆီ', hintWarp: 'အလင်းကို နှိပ်လျှင် ချက်ချင်း ရောက်သည်',
  stages: [['ဖြတ်ကူး', 'ယော်ဒန်မြစ်ရေ ရပ်တန့်ပြီ၊ ခြောက်သွေ့သော မြစ်ကြမ်းပြင်ကို ဖြတ်လျှောက်ပါ'], ['ရင်ဆိုင်', 'အလင်းတိုင်ဆီ လျှောက်ပြီး ယေရိခေါမြို့ကို ရင်ဆိုင်ပါ'], ['ရှေ့သို့', 'အလင်းနောက်လိုက်၍ မြို့ပတ်လည် လျှောက်ပါ'], ['ပြိုကျ', 'မျက်နှာပြင်ပေါ်ရှိ ဦးချိုတံပိုးကို နှိပ်၍ မှုတ်ပါ'], ['နောက်ပြန်ကြည့်', 'ပြိုကျသောမြို့ အလယ်ရှိ ကျောက်ပုံဆီ လျှောက်ပါ'], ['တဖန် ရှေ့သို့', 'နေထွက်ရာဘက်သို့ တဖန် လျှောက်ထွက်ပါ']],
  goal4k: 'ဦးချိုတံပိုးကို နှိပ်ပါ သို့မဟုတ် Space ကို နှိပ်၍ မှုတ်ပါ',
  lines: {
    intro: 'မြစ်ရှေ့တွင် ရပ်နေပါပြီ။\nရေကွဲသွားသော လမ်းပေါ်သို့ ခြေတစ်လှမ်း လှမ်းကြည့်ပါ။', crossed: 'ဖြတ်ကူးပြီးပါပြီ။\nဝင်ရောက်ရုံဖြင့် ကြောက်ရွံ့မှုကို တစ်ကြိမ် အနိုင်ယူပြီးပါပြီ။',
    face: 'မြင့်မားခိုင်ခံ့သော မြို့က လမ်းကို ပိတ်ထားသည်။\nရှောင်မနေဘဲ နီးကပ်စွာသွား၍ ရင်ဆိုင်ပါ။', choose: 'သင့်ရှေ့ရှိ ယေရိခေါသည် အဘယ်နည်း။',
    march: 'ဖြိုချရန် ကြိုးစားစရာ မလိုပါ။\nအလင်းနောက်လိုက်၍ မြို့ပတ်လည်ကို လျှောက်ရုံသာ။',
    d1: 'ပထမနေ့။\nဘာမျှ မဖြစ်ခဲ့ပါ။', d2: 'ဒုတိယနေ့။\nသို့သော် လျှောက်ခဲ့သည်။', d3: 'တတိယနေ့။\nမြို့သည် မြင့်မားဆဲ။', d4: 'စတုတ္ထနေ့။\nနောက်ပြန်ကြည့်လျှင် တစ်ယောက်တည်း လျှောက်သောလမ်း မဟုတ်ခဲ့။',
    d5: 'ပဉ္စမနေ့။\nတိတ်ဆိတ်မှုထဲတွင်ပင် ကတိတော်သည် တည်နေသည်။', d6: 'ဆဋ္ဌမနေ့။\nယနေ့လည်း ခြေတစ်လှမ်းဖြင့် လုံလောက်သည်။', d7: 'သတ္တမနေ့။\nယခု ဦးချိုတံပိုးကို မြှောက်ရမည့်အချိန်။',
    fallen1: 'ယေရိခေါ ပြိုကျသွားပြီ။', fallen2: 'ကြောက်ရွံ့မှု ကိုယ်တိုင်ဖြစ်ခဲ့သော မြို့။\nထိုအပျက်အစီးကြားမှ ပန်းများ ပွင့်လာသည်။',
    reflect: 'ပြိုကျသောမြို့ အလယ်သို့ လျှောက်သွားပြီး\nလာခဲ့သောလမ်းကို ပြန်ကြည့်ပါ။', cairn: 'ဤနေရာတွင် ယနေ့ စိတ်နှလုံးကို\nကျောက်တုံးတစ်လုံးအဖြစ် ထားခဲ့ပါ။',
    again: 'ယခု နေ့စဉ်ဘဝသို့ ပြန်လျှောက်ရမည့်အချိန်။\nနေထွက်ရာဘက်သို့ ရှေ့ဆက်ပါ။', ending: 'ကြောက်ရွံ့မှုကို ရင်ဆိုင်ခြင်းသည် အဆုံးမဟုတ်ပါ။\nနေ့စဉ်ဘဝတွင်လည်း အတူလျှောက်သော အရှင်ရှိတော်မူသည်။',
    gauto: 'လမ်းအတိုင်း အလိုအလျောက် လျှောက်နေသည်။\nမျက်နှာပြင်ကို ဆွဲ၍ ပတ်ဝန်းကျင်ကို ကြည့်နိုင်သည်။', guide: 'မြေပြင်ပေါ်ရှိ ရွှေရောင်မြားများနောက်လိုက်၍\nအလင်းတိုင်ဆီ လျှောက်ပါ။',
    lost: 'လမ်းရှာရ ခက်လျှင်\nအောက်ရှိ အလိုအလျောက် ခလုတ်ကို နှိပ်ပါ။', blow: 'မျက်နှာပြင်ပေါ်ရှိ ဦးချိုတံပိုးကို နှိပ်၍ အားကုန် မှုတ်ပါ။',
  },
  dayNames: ['ပထမနေ့', 'ဒုတိယနေ့', 'တတိယနေ့', 'စတုတ္ထနေ့', 'ပဉ္စမနေ့', 'ဆဋ္ဌမနေ့', 'သတ္တမနေ့'],
  chooseH: 'သင့်ရှေ့ရှိ ယေရိခေါသည် အဘယ်နည်း။', chooseP: 'ယခု အမြင့်ဆုံးဟု ခံစားရသော နံရံတစ်ခုကို ရွေးပါ။ မြို့တံခါးပေါ်တွင် ထွင်းထားပါမည်။',
  blow: 'တံပိုးမှုတ်', writeH: 'ကျောက်တစ်လုံး ထားခဲ့ရန်', writeP: 'သင့်ယေရိခေါရှေ့တွင် ခံစားရသည်ကို တစ်ကြောင်း ရေးပါ။ ဤစက်ပေါ်တွင်သာ ကျန်ရှိမည်။', notePh: 'ဥပမာ - ကြောက်ခဲ့သော်လည်း ခြေတစ်လှမ်း လှမ်းခဲ့သည်။',
  skipWrite: 'တိတ်ဆိတ်စွာ ထား', keep: 'ကျောက်ထား', save: 'ကတ်သိမ်း', roam: 'တဖန် ရှေ့သို့', again: 'သတင်းစကားကတ်', replay: 'အစမှ ပြန်စ',
  pauseH: 'ခဏရပ်', cont: 'ဆက်လျှောက်', restart: 'အစမှ', optSound: 'အသံ', optVoice: 'ဇာတ်ကြောင်းပြော အသံ', optHaptic: 'တုန်ခါမှု', optBig: 'စာလုံးကြီး', optQuality: 'အရည်အသွေး', optFull: 'မျက်နှာပြင်အပြည့်',
  on: 'ဖွင့်', off: 'ပိတ်', qauto: 'အလိုအလျောက်', qhigh: 'မြင့်', qlow: 'နိမ့်', open: 'ဖွင့်', lost: 'မျက်နှာပြင် ချိတ်ဆက်မှု ပြတ်သွားသည်။', reload: 'ပြန်ဖွင့်',
  cardMine: 'ကျွန်ုပ်၏ ယေရိခေါ', cardCore: 'ကျွန်ုပ်တို့ကို ချစ်၍ ကောင်းသောလမ်းသို့ ပို့ဆောင်တော်မူသော ဘုရားသခင်', cardWho: 'ဂွမ်လင်းအသင်းတော် လူငယ် Dalet အဖွဲ့ × ခရစ်ယာန်အနုပညာရှင် သာသနာအဖွဲ့',
  fears: [['စိုးရိမ်ပူပန်မှု', 'စိုးရိမ်ပူပန်သော နေ့ရက်များတွင်ပင် အတူလျှောက်သော အရှင်ရှိတော်မူသည်။', 'ယောရှု ၁:၉'], ['အထီးကျန်မှု', 'တစ်ယောက်တည်း လျှောက်သောလမ်း မဟုတ်ခဲ့ပါ။ အစကတည်းက အတူရှိခဲ့သည်။', 'ဟေရှာယ ၄၁:၁၀'], ['ရှုံးနိမ့်မှု', 'ပြိုကျသောနေရာသည် အဆုံးမဟုတ်ဘဲ ပန်းပွင့်ရာနေရာ ဖြစ်သည်။', 'ယေရမိ မြည်တမ်းစကား ၃:၂၂–၂၃'], ['မနက်ဖြန်', 'မမြင်ရသေးသော မနက်ဖြန်လည်း ကောင်းသောလမ်းပေါ်တွင် ရှိသည်။', 'ယေရမိ ၂၉:၁၁']],
  npc: {
    march_soldier_1: 'ရှေ့လမ်းကို ကျွန်ုပ်တို့ စောင့်ကြည့်ပါမည်။ စိတ်မပူဘဲ လျှောက်ပါ။', march_soldier_2: 'လှံကို ကိုင်ထားသော်လည်း စစ်ပွဲသည် ကိုယ်တော်နှင့် ဆိုင်ပါသည်။', gate_soldier_1: 'အမိန့်ရသည်နှင့် အားကုန် ကြွေးကြော်ပါမည်။', fallen_soldier_1: 'လှံကို တစ်ခါမျှ မသုံးခဲ့ရ… မြို့ကတော့ ပြိုကျသွားပြီ။', ruins_soldier_1: 'ဤကျောက်ပုံကို မြင်တိုင်း ယနေ့ကို သတိရပါမည်။', again_soldier_1: 'နောက်လမ်းတွင်လည်း ရှေ့က လျှောက်ပါမည်။ အတူသွားကြစို့။', hello_soldier_1: 'ငြိမ်သက်ခြင်း ရှိပါစေ။ လမ်းကို ကျွန်ုပ်တို့ စောင့်ရှောက်ပါမည်။',
    march_priest_1: 'တိတ်ဆိတ်စွာ လျှောက်လည်း ရပါသည်။ ပဋိညာဉ်သေတ္တာ ရှေ့ကသွားနေပါပြီ။', march_priest_2: 'တံပိုးမှုတ်ချိန် မရောက်သေးပါ။ ယနေ့ အတူလျှောက်ရုံသာ။',
    march_woman_1: 'ကျွန်မလည်း အစက ကြောက်ခဲ့သည်။ အတူလျှောက်တော့ ခြေလှမ်း ပေါ့သွားသည်။', march_woman_2: 'မြို့ရိုးကိုသာ မကြည့်ပါနှင့်။ ဘေးမှ အတူလျှောက်သူများကိုလည်း ကြည့်ပါ။',
    march_elder_1: 'တောကန္တာရတွင် အနှစ်လေးဆယ် လျှောက်ခဲ့သည်။ ခုနစ်ရက်ဆိုတာ ခဏလေးပါ။', march_elder_2: 'ကတိတော်သည် နှေးသည်ဟု ထင်ရသော်လည်း ဘယ်တော့မျှ နောက်မကျပါ။',
    gate_priest_1: 'ယခု ဦးချိုတံပိုး မြှောက်ရမည့်အချိန်။ အားကုန် မှုတ်ပါ။', gate_woman_1: 'အသက်ကို ဝဝ ရှူပါ။ ကျွန်မတို့လည်း အတူ ကြွေးကြော်ပါမည်။', gate_elder_1: 'ခုနစ်ရက် လျှောက်ခဲ့သော ထိုခြေထောက်ဖြင့် လုံလောက်ပါပြီ။',
    fallen_priest_1: 'မြင်ပါသလား။ ကျွန်ုပ်တို့ ဖြိုချခဲ့ခြင်း မဟုတ်ပါ။', fallen_woman_1: 'ထိုမျှမြင့်သော နံရံ တကယ် ပြိုကျသွားပြီ။', fallen_elder_1: 'ကြာကြာ အသက်ရှင်လျှင် ဤကဲ့သို့သော နေ့လည်း ရောက်လာသည်။',
    ruins_priest_1: 'ယနေ့ကို အမှတ်ရရန် ကျောက်တစ်လုံး ထားခဲ့ပါ။', ruins_woman_1: 'အပျက်အစီးကြားမှ ပန်းပွင့်လာပြီ။ ကျွန်ုပ်တို့ ဇာတ်လမ်းနှင့် တူသည်။', ruins_elder_1: 'လာခဲ့သောလမ်းကို ပြန်ကြည့်ပါ။ တစ်ယောက်တည်း မဟုတ်ခဲ့ဘူးမဟုတ်လား။',
    again_priest_1: 'မြို့အပြင်ဘက်တွင်လည်း ကိုယ်တော်သည် ကျွန်ုပ်တို့နှင့်အတူ လျှောက်တော်မူသည်။', again_woman_1: 'မနက်ဖြန်လည်း ကြောက်နိုင်သည်။ သို့သော် ယနေ့ကဲ့သို့ လျှောက်ရုံပါပဲ။', again_elder_1: 'လာ၊ သွားကြစို့။ နေထွက်ရာဘက်သို့။',
    hello_priest_1: 'ငြိမ်သက်ခြင်း ရှိပါစေ။ အလင်းနောက်သာ လိုက်ပါ။', hello_woman_1: 'တွေ့ရတာ ဝမ်းသာပါသည်။ ဖြည်းဖြည်း အတူသွားကြစို့။', hello_elder_1: 'ဟဲဟဲ၊ လူငယ်။ လျှောက်ပုံ ကောင်းလှပါသည်။',
    hello_self_1: 'ဒါ ယေရိခေါပဲ။ အသက်ရှူပြီး တစ်လှမ်းချင်း။', hello_self_2: 'ကြောက်ပေမဲ့… အလင်းညွှန်ရာဘက် သွားကြည့်မယ်။',
    march_self_1: 'ယနေ့လည်း တိတ်ဆိတ်စွာ လျှောက်သည်။ သို့သော် စိတ်နှလုံးက ဆုတောင်းနေသည်။', march_self_2: 'ထိုနံရံ တကယ် ပြိုမှာလား။ သခင်၊ ယုံကြည်ခြင်းကို တိုးပွားစေတော်မူပါ။',
    gate_self_1: 'လက်တုန်နေသော်လည်း ဤတံပိုးကို မြှောက်ပါသည်။', gate_self_2: 'ခုနစ်ပတ် ပတ်ပြီးပြီ။ ယခု ကြွေးကြော်ရမည့်အချိန်။',
    fallen_self_1: 'တကယ်… ပြိုသွားပြီ။ ကျွန်ုပ်၏ အားကြောင့် မဟုတ်ခဲ့။', fallen_self_2: 'ထိုမျှမြင့်ခဲ့သော ကြောက်ရွံ့မှု မြေမှုန့် ဖြစ်သွားပြီ။',
    ruins_self_1: 'ယနေ့ကို ဤကျောက်ပေါ်တွင် ထွင်းထားချင်သည်။', ruins_self_2: 'နောက်ပြန်ကြည့်လျှင် တစ်ခါမျှ တစ်ယောက်တည်း မလျှောက်ခဲ့ပါ။',
    again_self_1: 'မနက်ဖြန်၏ ယေရိခေါရှေ့တွင်လည်း ယနေ့ကဲ့သို့ လျှောက်ပါမည်။', again_self_2: 'သို့သော်လည်း ချစ်တော်မူသောကြောင့်။ တဖန် လျှောက်သွားပါမည်။',
  },
},
ln: {
  title: 'Atako bongo,<br />mpo alingaka biso', titleCard: ['Atako bongo,', 'mpo alingaka biso'],
  lead: 'Zala mobembo oyo atelemi liboso ya Yeriko mpe tambola na bisika motoba. Kutana na bobangi, tambola kaka, mpe beta kelelo.',
  verse0: 'Yawe alobaki na Yosua: Tala, napesi Yeriko na maboko na yo,\nelongo na mokonzi na yango mpe basoda na yango ya makasi.', ref0: 'Yosua 6:2',
  verse1: 'Napesaki yo mitindo te? Zala makasi mpe na mpiko;\nkobanga te, kolemba te,\nmpo Yawe Nzambe na yo azali elongo na yo epai nyonso okokende.', ref1: 'Yosua 1:9',
  tips: ['Na écouteurs, okoyoka malamu koleka', 'Na Auto, okoki kotambola na loboko moko', 'Simba pole ya mosika mpo na kokoma kuna noki', 'Mobembo mobimba ezali pene na miniti 6'],
  easy: 'Kotambola malembe', easySub: 'Elandi nzela yango moko', manual: 'Kotambola yo moko', manualSub: 'Mosapi na yo emonisi nzela', resume: 'Kokoba kotambola',
  skip: 'Simba mpo na koleka', hintTouch: 'Benda na loboko ya mwasi mpo na kotambola · na ya mobali mpo na kotala', hintKeys: 'WASD kotambola · Shift kopota mbangu · Space kopumbwa · benda mpo na kotala',
  npcName: { priest: 'Nganga-Nzambe', woman: 'Mwasi moninga', elder: 'Mobange', self: 'Ngai', soldier: 'Soda' }, npcHint: 'Simba moninga ya mobembo to yo moko mpo na koyoka bango.', jump: 'Kopumbwa',
  hintEasyTouch: 'Benda mpo na kotala zingazinga', hintEasyKeys: 'Ezali kotambola yango moko · benda mpo na kotala · F mpo na kotelema',
  turn: 'Awa', close: 'Kokanga', optView: 'Botali', v3: 'Moto ya misato', v1: 'Moto ya liboso', auto: 'Auto', warp: 'Na pole', hintWarp: 'Simba pole mpo na kokende kuna noki',
  stages: [['Kokatisa', 'Ebale Yordani etelemi. Tambola na nse ya ebale oyo ekauki'], ['Kokutana', 'Tambola tii na likonzi ya pole mpe kutana na engumba Yeriko'], ['Kokende liboso', 'Landa pole, zinga engumba'], ['Kokweya', 'Simba kelelo na ekrani mpo na kobeta yango'], ['Kotala nsima', 'Tambola tii na liboke ya mabanga na kati ya engumba oyo ekweyi'], ['Lisusu, kokende liboso', 'Kende lisusu epai moi ebimaka']],
  goal4k: 'Simba kelelo to finá Space mpo na kobeta yango',
  lines: {
    intro: 'Otelemi liboso ya ebale.\nTia litambe moko na nzela epai mai ekabwani.', crossed: 'Okatisi.\nKaka na kokota, olongi bobangi mbala moko.',
    face: 'Engumba moko ya molai mpe ya makasi ekangi nzela.\nKokima te; pusana mpe kutana na yango.', choose: 'Yeriko oyo ezali liboso na yo ezali nini?',
    march: 'Osengeli te kosala makasi mpo na kobuka yango.\nLanda pole, tambola kaka zingazinga ya engumba.',
    d1: 'Mokolo ya liboso.\nEloko moko te esalemaki.', d2: 'Mokolo ya mibale.\nAtako bongo, otambolaki.', d3: 'Mokolo ya misato.\nEngumba ezali kaka molai.', d4: 'Mokolo ya minei.\nNa kotala nsima, ezalaki nzela ya kotambola yo moko te.',
    d5: 'Mokolo ya mitano.\nAtako na kimya, elaka ezali kaka.', d6: 'Mokolo ya motoba.\nLelo lisusu, litambe moko ekoki.', d7: 'Mokolo ya nsambo.\nSikoyo, ntango ya kotombola kelelo.',
    fallen1: 'Yeriko ekweyi.', fallen2: 'Engumba oyo ezalaki bobangi yango moko.\nKati na bitikala na yango, bafololo ebimi.',
    reflect: 'Tambola na kati ya engumba oyo ekweyi,\nmpe tala nzela oyo outi.', cairn: 'Awa, tika makanisi ya motema na yo ya lelo\nlokola libanga moko.',
    again: 'Sikoyo, ntango ya kozonga na bomoi ya mikolo nyonso.\nKende epai moi ebimaka.', ending: 'Kokutana na bobangi ezali nsuka te.\nNa bomoi ya mikolo nyonso, Moto moko atambolaka na yo.',
    gauto: 'Ozali kotambola na nzela yango moko.\nBenda ekrani mpo na kotala zingazinga.', guide: 'Landa bilembo ya wolo na mabele\ntii na likonzi ya pole.',
    lost: 'Soki nzela ezali pasi,\nsimba Auto na nse.', blow: 'Simba kelelo na ekrani mpe beta yango na makasi nyonso.',
  },
  dayNames: ['Mokolo 1', 'Mokolo 2', 'Mokolo 3', 'Mokolo 4', 'Mokolo 5', 'Mokolo 6', 'Mokolo 7'],
  chooseH: 'Yeriko oyo ezali liboso na yo ezali nini?', chooseP: 'Pona efelo oyo omoni ete eleki molai sikoyo. Ekokomama likolo ya ekuke.',
  blow: 'Beta kelelo', writeH: 'Kotika libanga', writeP: 'Koma molongo moko na oyo oyokaki liboso ya Yeriko na yo. Ekotikala kaka na esaleli oyo.', notePh: 'Ndakisa: Nabangaki, kasi natiaki kaka litambe.',
  skipWrite: 'Tia na kimya', keep: 'Tia libanga', save: 'Bomba karte', roam: 'Kende liboso lisusu', again: 'Karte ya nsango', replay: 'Banda lisusu',
  pauseH: 'Kotelema', cont: 'Kokoba kotambola', restart: 'Banda lisusu', optSound: 'Makelele', optVoice: 'Mongongo ya molobeli', optHaptic: 'Koningana', optBig: 'Makomi minene', optQuality: 'Bolamu', optFull: 'Ekrani mobimba',
  on: 'Ya', off: 'Te', qauto: 'Auto', qhigh: 'Likolo', qlow: 'Nse', open: 'Fungola', lost: 'Boyokani ya ekrani ekatani.', reload: 'Zongisa',
  cardMine: 'Yeriko na ngai', cardCore: 'Nzambe oyo alingaka biso kaka mpe atambwisaka biso na nzela ya malamu', cardWho: 'Ekipi Dalet ya bilenge, Lingomba Gwanglim × Misio ya Bayekoli ya Mayele',
  fears: [['Mitungisi', 'Ata na mikolo ya mitungisi, Moto moko atambolaka na yo.', 'Yosua 1:9'], ['Bomoko', 'Ezalaki ata mokolo moko te nzela ya kotambola yo moko. Azalaki elongo na yo uta ebandeli.', 'Yisaya 41:10'], ['Kozanga kolonga', 'Esika oyo ekweyaki ezali nsuka te, kasi esika bafololo ebimaka.', 'Bileli 3:22–23'], ['Lobi', 'Ata lobi oyo emonani naino te ezali na nzela ya malamu.', 'Yilimia 29:11']],
  npc: {
    march_soldier_1: 'Biso tokokengela nzela ya liboso. Tambola na kimia.', march_soldier_2: 'Nasimbi likonga, kasi etumba ezali ya Ye.', gate_soldier_1: 'Soki mitindo epesami, nakoganga na makasi na ngai nyonso.', fallen_soldier_1: 'Nasaleli likonga ata mbala moko te… kasi engumba ekwei.', ruins_soldier_1: 'Mbala nyonso nakomona liboke oyo ya mabanga, nakokanisa mokolo ya lelo.', again_soldier_1: 'Na nzela ekoya mpe, nakotambola liboso. Tokende elongo.', hello_soldier_1: 'Kimia ezala na yo. Biso tokobatela nzela.',
    march_priest_1: 'Ezali malamu kotambola na kimya. Sanduku ya kondimana ezali liboso.', march_priest_2: 'Ntango ya kelelo ekoki naino te. Lelo totambola kaka elongo.',
    march_woman_1: 'Ngai mpe nabangaki na ebandeli. Na kotambola elongo, makolo ekomi pepele.', march_woman_2: 'Tala kaka efelo te. Tala mpe bato oyo bazali kotambola pembeni na yo.',
    march_elder_1: 'Natambolaki mibu ntuku minei na esobe. Mikolo nsambo ekoleka noki.', march_elder_2: 'Elaka ekoki komonana malembe, kasi ekoumelaka te.',
    gate_priest_1: 'Sikoyo ntango ya kotombola kelelo. Beta na makasi nyonso.', gate_woman_1: 'Pema makasi. Biso mpe tokoganga elongo na yo.', gate_elder_1: 'Makolo oyo etambolaki mikolo nsambo ekoki.',
    fallen_priest_1: 'Omoni? Ezali biso te tobukaki yango.', fallen_woman_1: 'Efelo oyo ya molai boye, ekweyi solo!', fallen_elder_1: 'Soki ozali na bomoi mibu ebele, mokolo lokola oyo ekoya.',
    ruins_priest_1: 'Tika libanga moko, mpo okanisa lelo.', ruins_woman_1: 'Bafololo ebimi na kati ya bitikala. Lokola lisolo na biso.', ruins_elder_1: 'Tala nzela oyo outi. Ozalaki yo moko te, boye te?',
    again_priest_1: 'Ata libanda ya engumba, Ye atambolaka elongo na biso.', again_woman_1: 'Lobi ekoki mpe kobangisa. Kasi tambola kaka lokola lelo.', again_elder_1: 'Yaka, tokende. Epai moi ebimaka.',
    hello_priest_1: 'Kimya ezala na yo. Landa kaka pole.', hello_woman_1: 'Nasepeli komona yo. Malembe, tokende elongo.', hello_elder_1: 'Hehe, elenge. Otambolaka malamu mingi.',
    hello_self_1: 'Oyo nde Yeriko. Pema, litambe na litambe.', hello_self_2: 'Nabangi… kasi tika nakende epai pole ezali kolakisa.',
    march_self_1: 'Lelo lisusu natamboli na kimya. Kasi motema na ngai ezali kobondela.', march_self_2: 'Efelo wana ekokweya solo? Nkolo, bakisa kondima na ngai.',
    gate_self_1: 'Maboko na ngai ezali koningana, kasi natomboli kelelo oyo.', gate_self_2: 'Tozingi mbala nsambo. Sikoyo ntango ya koganga.',
    fallen_self_1: 'Ekweyi… solo. Ezalaki makasi na ngai te.', fallen_self_2: 'Bobangi oyo ezalaki molai boye ekomi putulu.',
    ruins_self_1: 'Nalingi kokoma lelo na libanga oyo.', ruins_self_2: 'Na kotala nsima, natambolaki ata mbala moko te ngai moko.',
    again_self_1: 'Liboso ya Yeriko ya lobi mpe, nakotambola lokola lelo.', again_self_2: 'Atako bongo, mpo olingaka ngai. Nakotambola lisusu.',
  },
},
fr: {
  title: 'Et pourtant,<br />parce qu’Il aime', titleCard: ['Et pourtant,', 'parce qu’Il aime'],
  lead: 'Devenez un pèlerin devant Jéricho et traversez six scènes. Affrontez votre peur, marchez simplement, et sonnez du shofar.',
  verse0: 'L’Éternel dit à Josué: Vois, je livre entre tes mains Jéricho\net son roi, ses vaillants soldats.', ref0: 'Josué 6:2 · Louis Segond 1910',
  verse1: 'Ne t’ai-je pas donné cet ordre: Fortifie-toi et prends courage?\nNe t’effraie point et ne t’épouvante point,\ncar l’Éternel, ton Dieu, est avec toi dans tout ce que tu entreprendras.', ref1: 'Josué 1:9 · Louis Segond 1910',
  tips: ['Avec des écouteurs, c’est plus profond', 'Le mode Auto permet de marcher d’une main', 'Touchez une lumière lointaine pour y aller aussitôt', 'Le parcours complet dure environ 6 minutes'],
  easy: 'Marcher en douceur', easySub: 'Suit le chemin pour vous', manual: 'Marcher soi-même', manualSub: 'Votre doigt choisit la direction', resume: 'Reprendre la marche',
  skip: 'Touchez pour passer', hintTouch: 'Glissez à gauche pour marcher · à droite pour regarder', hintKeys: 'WASD marcher · Maj courir · Espace sauter · glisser pour regarder',
  npcName: { priest: 'Prêtre', woman: 'Compagne de route', elder: 'Ancien', self: 'Moi', soldier: 'Soldat' }, npcHint: 'Touchez un compagnon, ou vous-même, pour l’entendre.', jump: 'Sauter',
  hintEasyTouch: 'Glissez pour regarder autour', hintEasyKeys: 'Marche automatique · glisser pour regarder · F pour arrêter',
  turn: 'Par ici', close: 'Fermer', optView: 'Vue', v3: '3e personne', v1: '1re personne', auto: 'Auto', warp: 'Vers la lumière', hintWarp: 'Touchez la lumière pour y aller',
  stages: [['Traverser', 'Le Jourdain s’est arrêté. Traversez le lit asséché'], ['Faire face', 'Marchez jusqu’à la lumière et faites face à Jéricho'], ['Avancer', 'Suivez la lumière autour de la ville'], ['Tomber', 'Touchez le shofar à l’écran pour en sonner'], ['Regarder en arrière', 'Marchez jusqu’au tas de pierres au cœur de la ville tombée'], ['Avancer de nouveau', 'Repartez vers le soleil levant']],
  goal4k: 'Touchez le shofar ou appuyez sur Espace pour en sonner',
  lines: {
    intro: 'Vous voici devant le fleuve.\nFaites un pas sur le chemin où l’eau s’est ouverte.', crossed: 'Vous avez traversé.\nRien qu’en avançant, vous avez déjà vaincu la peur une fois.',
    face: 'Une ville haute et forte barre la route.\nNe l’évitez pas ; approchez et faites-lui face.', choose: 'Quel est le Jéricho devant vous ?',
    march: 'Vous n’avez pas à la faire tomber.\nSuivez la lumière, et marchez simplement autour de la ville.',
    d1: 'Premier jour.\nRien ne s’est passé.', d2: 'Deuxième jour.\nEt pourtant, vous avez marché.', d3: 'Troisième jour.\nLa ville est toujours aussi haute.', d4: 'Quatrième jour.\nEn regardant en arrière, vous ne marchiez pas seul.',
    d5: 'Cinquième jour.\nMême dans le silence, la promesse demeure.', d6: 'Sixième jour.\nAujourd’hui encore, un pas suffit.', d7: 'Septième jour.\nIl est temps de lever le shofar.',
    fallen1: 'Jéricho est tombée.', fallen2: 'La ville qui était la peur elle-même.\nParmi ses ruines, des fleurs éclosent.',
    reflect: 'Marchez jusqu’au cœur de la ville tombée,\net regardez le chemin parcouru.', cairn: 'Ici, laissez ce qui est dans votre cœur aujourd’hui\nsous la forme d’une pierre.',
    again: 'Il est temps de retourner à la vie de tous les jours.\nAvancez vers le soleil levant.', ending: 'Affronter sa peur n’est pas la fin.\nAu quotidien aussi, Quelqu’un marche avec vous.',
    gauto: 'Vous suivez le chemin automatiquement.\nGlissez l’écran pour regarder autour.', guide: 'Suivez les flèches dorées au sol\njusqu’à la colonne de lumière.',
    lost: 'Si le chemin est difficile à trouver,\ntouchez Auto en bas.', blow: 'Touchez le shofar à l’écran et soufflez de toutes vos forces.',
  },
  dayNames: ['1er jour', '2e jour', '3e jour', '4e jour', '5e jour', '6e jour', '7e jour'],
  chooseH: 'Quel est le Jéricho devant vous ?', chooseP: 'Choisissez le mur qui vous paraît le plus haut en ce moment. Il sera gravé au-dessus de la porte.',
  blow: 'Sonner', writeH: 'Laisser une pierre', writeP: 'Écrivez une ligne sur ce que vous avez ressenti devant votre Jéricho. Elle reste uniquement sur cet appareil.', notePh: 'ex. J’avais peur, mais j’ai quand même fait un pas.',
  skipWrite: 'Poser en silence', keep: 'Poser la pierre', save: 'Enregistrer la carte', roam: 'Avancer de nouveau', again: 'Carte message', replay: 'Recommencer',
  pauseH: 'Pause', cont: 'Continuer', restart: 'Recommencer', optSound: 'Son', optVoice: 'Voix narrative', optHaptic: 'Vibration', optBig: 'Grand texte', optQuality: 'Qualité', optFull: 'Plein écran',
  on: 'Oui', off: 'Non', qauto: 'Auto', qhigh: 'Haute', qlow: 'Basse', open: 'Ouvrir', lost: 'La connexion de l’écran a été perdue.', reload: 'Recharger',
  cardMine: 'Mon Jéricho', cardCore: 'Dieu qui nous aime malgré tout et nous conduit sur un bon chemin', cardWho: 'Équipe Dalet des jeunes adultes, Église Gwanglim × Mission des artistes chrétiens',
  fears: [['Anxiété', 'Même les jours d’inquiétude, Quelqu’un marche avec vous.', 'Josué 1:9'], ['Solitude', 'Ce n’était jamais un chemin solitaire. Il était là dès le début.', 'Ésaïe 41:10'], ['Échec', 'Là où tout s’est effondré n’est pas la fin, mais le lieu où fleurissent les fleurs.', 'Lamentations 3:22–23'], ['Demain', 'Même un demain invisible repose sur un bon chemin.', 'Jérémie 29:11']],
  npc: {
    march_soldier_1: 'Nous veillons sur la route devant vous. Marchez sans crainte.', march_soldier_2: 'Je porte une lance, mais le combat Lui appartient.', gate_soldier_1: 'Quand l’ordre viendra, je crierai de toutes mes forces.', fallen_soldier_1: 'Je n’ai pas utilisé ma lance une seule fois… et la ville est tombée.', ruins_soldier_1: 'Chaque fois que je verrai ce tas de pierres, je me souviendrai d’aujourd’hui.', again_soldier_1: 'Sur la prochaine route aussi, je marcherai devant. Allons-y ensemble.', hello_soldier_1: 'La paix soit avec vous. Nous gardons la route.',
    march_priest_1: 'On peut marcher en silence. L’arche va devant nous.', march_priest_2: 'Pas encore le shofar. Aujourd’hui, on marche simplement ensemble.',
    march_woman_1: 'Moi aussi, j’avais peur au début. Ensemble, mes pas sont plus légers.', march_woman_2: 'Ne regardez pas que le mur. Regardez aussi ceux qui marchent à côté.',
    march_elder_1: 'J’ai marché quarante ans au désert. Sept jours, ça passe vite.', march_elder_2: 'La promesse semble lente, mais elle n’est jamais en retard.',
    gate_priest_1: 'Il est temps de lever le shofar. Soufflez de toutes vos forces.', gate_woman_1: 'Respirez profondément. Nous crierons avec vous.', gate_elder_1: 'Des pieds qui ont marché sept jours, cela suffit.',
    fallen_priest_1: 'Vous avez vu ? Ce n’est pas nous qui l’avons abattu.', fallen_woman_1: 'Ce mur si haut est vraiment tombé !', fallen_elder_1: 'À vivre longtemps, on finit par voir un jour pareil.',
    ruins_priest_1: 'Laissez une pierre, pour vous souvenir d’aujourd’hui.', ruins_woman_1: 'Des fleurs ont poussé entre les ruines. Comme notre histoire.', ruins_elder_1: 'Regarde le chemin parcouru. Tu n’étais pas seul, n’est-ce pas ?',
    again_priest_1: 'Hors de la ville aussi, Il marche avec nous.', again_woman_1: 'Demain fera peut-être peur aussi. Marchez simplement comme aujourd’hui.', again_elder_1: 'Allons-y. Vers le soleil levant.',
    hello_priest_1: 'La paix soit avec vous. Suivez simplement la lumière.', hello_woman_1: 'Contente de vous voir. Doucement, allons-y ensemble.', hello_elder_1: 'Ha, jeune homme. Tu marches bien.',
    hello_self_1: 'Voici donc Jéricho. Reprendre mon souffle, pas à pas.', hello_self_2: 'J’ai peur… mais allons là où la lumière montre.',
    march_self_1: 'Encore un jour à marcher sans un mot. Mais mon cœur prie.', march_self_2: 'Ce mur tombera-t-il vraiment ? Seigneur, augmente ma foi.',
    gate_self_1: 'Mes mains tremblent, mais je lève ce shofar.', gate_self_2: 'Sept tours sont faits. Il est temps de crier.',
    fallen_self_1: 'Il est vraiment… tombé. Ce n’était pas ma force.', fallen_self_2: 'La peur qui se dressait si haut est devenue poussière.',
    ruins_self_1: 'Je veux graver ce jour dans cette pierre.', ruins_self_2: 'En regardant en arrière, je n’ai jamais marché seul.',
    again_self_1: 'Devant le Jéricho de demain aussi, je marcherai comme aujourd’hui.', again_self_2: 'Et pourtant, parce que Tu aimes. Je repars.',
  },
},
de: {
  title: 'Dennoch,<br />weil Er liebt', titleCard: ['Dennoch,', 'weil Er liebt'],
  lead: 'Werde ein Pilger vor Jericho und gehe durch sechs Szenen. Stell dich deiner Angst, geh einfach, und blase das Schofar.',
  verse0: 'Aber der HERR sprach zu Josua: Siehe da, ich habe Jericho\nsamt ihrem König und Kriegsleuten in deine Hand gegeben.', ref0: 'Josua 6:2 · Luther 1912',
  verse1: 'Siehe, ich habe dir geboten, daß du getrost und freudig seiest.\nLaß dir nicht grauen und entsetze dich nicht;\ndenn der HERR, dein Gott, ist mit dir in allem, was du tun wirst.', ref1: 'Josua 1:9 · Luther 1912',
  tips: ['Mit Kopfhörern klingt es tiefer', 'Mit Auto gehst du mit einer Hand', 'Tippe auf ein fernes Licht, um sofort dorthin zu gelangen', 'Der ganze Weg dauert etwa 6 Minuten'],
  easy: 'Entspannt gehen', easySub: 'Folgt dem Weg von selbst', manual: 'Selbst gehen', manualSub: 'Der Finger bestimmt die Richtung', resume: 'Weitergehen',
  skip: 'Tippen zum Überspringen', hintTouch: 'Links ziehen zum Gehen · rechts ziehen zum Umsehen', hintKeys: 'WASD gehen · Shift rennen · Leertaste springen · ziehen zum Umsehen',
  npcName: { priest: 'Priester', woman: 'Weggefährtin', elder: 'Alter Mann', self: 'Ich', soldier: 'Soldat' }, npcHint: 'Tippe auf einen Weggefährten oder dich selbst, um sie zu hören.', jump: 'Springen',
  hintEasyTouch: 'Ziehen zum Umsehen', hintEasyKeys: 'Geht von selbst · ziehen zum Umsehen · F zum Anhalten',
  turn: 'Hierhin', close: 'Schließen', optView: 'Ansicht', v3: '3. Person', v1: '1. Person', auto: 'Auto', warp: 'Zum Licht', hintWarp: 'Tippe aufs Licht, um hinzugehen',
  stages: [['Durchqueren', 'Der Jordan steht still. Geh durch das trockene Flussbett'], ['Begegnen', 'Geh zum Licht und stell dich der Stadt Jericho'], ['Vorangehen', 'Folge dem Licht rund um die Stadt'], ['Fallen', 'Tippe auf das Schofar, um es zu blasen'], ['Zurückblicken', 'Geh zum Steinhaufen in der Mitte der gefallenen Stadt'], ['Wieder vorangehen', 'Geh wieder hinaus, der aufgehenden Sonne entgegen']],
  goal4k: 'Tippe auf das Schofar oder drücke die Leertaste',
  lines: {
    intro: 'Du stehst vor dem Fluss.\nSetz einen Schritt auf den Weg, wo sich das Wasser geteilt hat.', crossed: 'Du bist hinübergegangen.\nSchon durch das Hineingehen hast du die Angst einmal besiegt.',
    face: 'Eine hohe, feste Stadt versperrt den Weg.\nWeich nicht aus; geh nah heran und stell dich ihr.', choose: 'Was ist das Jericho vor dir?',
    march: 'Du musst sie nicht niederreißen.\nFolge dem Licht und geh einfach um die Stadt.',
    d1: 'Erster Tag.\nNichts geschah.', d2: 'Zweiter Tag.\nDennoch bist du gegangen.', d3: 'Dritter Tag.\nDie Stadt ist so hoch wie zuvor.', d4: 'Vierter Tag.\nIm Rückblick warst du nicht allein unterwegs.',
    d5: 'Fünfter Tag.\nAuch in der Stille bleibt die Verheißung.', d6: 'Sechster Tag.\nAuch heute genügt ein Schritt.', d7: 'Siebter Tag.\nJetzt ist es Zeit, das Schofar zu erheben.',
    fallen1: 'Jericho ist gefallen.', fallen2: 'Die Stadt, die die Angst selbst war.\nZwischen ihren Trümmern blühen Blumen.',
    reflect: 'Geh in die Mitte der gefallenen Stadt\nund blick auf den Weg zurück.', cairn: 'Lass hier, was heute in deinem Herzen ist,\nals einen Stein zurück.',
    again: 'Jetzt ist es Zeit, in den Alltag zurückzugehen.\nGeh der aufgehenden Sonne entgegen.', ending: 'Der Angst zu begegnen ist nicht das Ende.\nAuch im Alltag geht Einer mit dir.',
    gauto: 'Du folgst dem Weg automatisch.\nZiehe den Bildschirm, um dich umzusehen.', guide: 'Folge den goldenen Pfeilen am Boden\nbis zur Lichtsäule.',
    lost: 'Wenn der Weg schwer zu finden ist,\ntippe unten auf Auto.', blow: 'Tippe auf das Schofar und blase mit aller Kraft.',
  },
  dayNames: ['Tag 1', 'Tag 2', 'Tag 3', 'Tag 4', 'Tag 5', 'Tag 6', 'Tag 7'],
  chooseH: 'Was ist das Jericho vor dir?', chooseP: 'Wähle die Mauer, die sich gerade am höchsten anfühlt. Sie wird über dem Tor eingraviert.',
  blow: 'Schofar blasen', writeH: 'Einen Stein hinterlassen', writeP: 'Schreib eine Zeile über das, was du vor deinem Jericho gefühlt hast. Sie bleibt nur auf diesem Gerät.', notePh: 'z. B. Ich hatte Angst, aber ich ging trotzdem einen Schritt.',
  skipWrite: 'Still hinlegen', keep: 'Stein hinlegen', save: 'Karte speichern', roam: 'Wieder vorangehen', again: 'Botschaftskarte', replay: 'Von vorn',
  pauseH: 'Pause', cont: 'Weitergehen', restart: 'Von vorn', optSound: 'Ton', optVoice: 'Erzählstimme', optHaptic: 'Vibration', optBig: 'Große Schrift', optQuality: 'Qualität', optFull: 'Vollbild',
  on: 'An', off: 'Aus', qauto: 'Auto', qhigh: 'Hoch', qlow: 'Niedrig', open: 'Öffnen', lost: 'Die Bildschirmverbindung wurde unterbrochen.', reload: 'Neu laden',
  cardMine: 'Mein Jericho', cardCore: 'Gott, der uns dennoch liebt und auf einen guten Weg führt', cardWho: 'Dalet-Team der jungen Erwachsenen, Gwanglim-Kirche × Mission christlicher Künstler',
  fears: [['Angst', 'Auch an sorgenvollen Tagen geht Einer mit dir.', 'Josua 1:9'], ['Einsamkeit', 'Es war nie ein Weg allein. Er war von Anfang an da.', 'Jesaja 41:10'], ['Scheitern', 'Wo etwas zerbrach, ist nicht das Ende, sondern der Ort, an dem Blumen blühen.', 'Klagelieder 3:22–23'], ['Morgen', 'Auch ein unsichtbares Morgen liegt auf einem guten Weg.', 'Jeremia 29:11']],
  npc: {
    march_soldier_1: 'Den Weg vor dir behalten wir im Blick. Geh ohne Sorge.', march_soldier_2: 'Ich trage einen Speer, doch der Kampf gehört Ihm.', gate_soldier_1: 'Wenn der Befehl kommt, rufe ich mit aller Kraft.', fallen_soldier_1: 'Nicht ein einziges Mal habe ich den Speer gebraucht … und die Stadt ist gefallen.', ruins_soldier_1: 'Immer wenn ich diesen Steinhaufen sehe, werde ich an heute denken.', again_soldier_1: 'Auch auf dem nächsten Weg gehe ich voran. Lass uns gemeinsam gehen.', hello_soldier_1: 'Friede sei mit dir. Wir bewachen den Weg.',
    march_priest_1: 'Du darfst schweigend gehen. Die Lade geht uns voran.', march_priest_2: 'Noch nicht das Schofar. Heute gehen wir einfach zusammen.',
    march_woman_1: 'Ich hatte am Anfang auch Angst. Zusammen werden die Füße leichter.', march_woman_2: 'Schau nicht nur auf die Mauer. Schau auch auf die, die neben dir gehen.',
    march_elder_1: 'Vierzig Jahre bin ich durch die Wüste gegangen. Sieben Tage vergehen schnell.', march_elder_2: 'Die Verheißung scheint langsam, aber sie kommt nie zu spät.',
    gate_priest_1: 'Jetzt ist es Zeit, das Schofar zu erheben. Blas mit aller Kraft.', gate_woman_1: 'Atme tief ein. Wir rufen mit dir.', gate_elder_1: 'Füße, die sieben Tage gegangen sind, genügen.',
    fallen_priest_1: 'Hast du es gesehen? Nicht wir haben sie gestürzt.', fallen_woman_1: 'Die Mauer, so hoch, ist wirklich gefallen!', fallen_elder_1: 'Wer lange lebt, erlebt auch so einen Tag.',
    ruins_priest_1: 'Lass einen Stein zurück, damit du dich an heute erinnerst.', ruins_woman_1: 'Zwischen den Trümmern blühen Blumen. Wie unsere Geschichte.', ruins_elder_1: 'Blick auf den Weg zurück. Du warst nicht allein, oder?',
    again_priest_1: 'Auch außerhalb der Stadt geht Er mit uns.', again_woman_1: 'Morgen macht vielleicht auch Angst. Geh einfach wie heute.', again_elder_1: 'Komm, lass uns gehen. Der aufgehenden Sonne entgegen.',
    hello_priest_1: 'Friede sei mit dir. Folge einfach dem Licht.', hello_woman_1: 'Schön, dich zu sehen. Langsam, gehen wir zusammen.', hello_elder_1: 'Ha, junger Mann. Du gehst gut.',
    hello_self_1: 'Das also ist Jericho. Durchatmen, Schritt für Schritt.', hello_self_2: 'Ich habe Angst … aber ich gehe dorthin, wohin das Licht zeigt.',
    march_self_1: 'Wieder ein Tag schweigend unterwegs. Aber mein Herz betet.', march_self_2: 'Wird diese Mauer wirklich fallen? Herr, stärke meinen Glauben.',
    gate_self_1: 'Meine Hände zittern, aber ich erhebe dieses Schofar.', gate_self_2: 'Siebenmal sind wir herumgegangen. Jetzt ist es Zeit zu rufen.',
    fallen_self_1: 'Sie ist wirklich … gefallen. Es war nicht meine Kraft.', fallen_self_2: 'Die Angst, die so hoch stand, ist zu Staub geworden.',
    ruins_self_1: 'Ich möchte diesen Tag in diesen Stein ritzen.', ruins_self_2: 'Im Rückblick bin ich nie allein gegangen.',
    again_self_1: 'Auch vor dem Jericho von morgen gehe ich wie heute.', again_self_2: 'Dennoch, weil Du liebst. Ich gehe wieder los.',
  },
},
es: {
  title: 'Aun así,<br />porque Él ama', titleCard: ['Aun así,', 'porque Él ama'],
  lead: 'Conviértete en un peregrino ante Jericó y recorre seis escenas. Enfrenta tu miedo, simplemente camina y toca el shofar.',
  verse0: 'Mas Jehová dijo á Josué: Mira, yo he entregado en tu mano á Jericó\ny á su rey, con sus varones de guerra.', ref0: 'Josué 6:2 · Reina-Valera 1909',
  verse1: 'Mira que te mando que te esfuerces y seas valiente:\nno temas ni desmayes,\nporque Jehová tu Dios será contigo en donde quiera que fueres.', ref1: 'Josué 1:9 · Reina-Valera 1909',
  tips: ['Con auriculares se escucha más profundo', 'Con Auto puedes caminar con una mano', 'Toca una luz lejana para ir allí al instante', 'El recorrido completo dura unos 6 minutos'],
  easy: 'Caminar con calma', easySub: 'Sigue el camino por ti', manual: 'Caminar tú mismo', manualSub: 'Tu dedo elige la dirección', resume: 'Seguir caminando',
  skip: 'Toca para saltar', hintTouch: 'Arrastra a la izquierda para caminar · a la derecha para mirar', hintKeys: 'WASD caminar · Mayús correr · Espacio saltar · arrastra para mirar',
  npcName: { priest: 'Sacerdote', woman: 'Compañera de camino', elder: 'Anciano', self: 'Yo', soldier: 'Soldado' }, npcHint: 'Toca a un compañero, o a ti mismo, para escucharlo.', jump: 'Saltar',
  hintEasyTouch: 'Arrastra para mirar alrededor', hintEasyKeys: 'Caminando solo · arrastra para mirar · F para parar',
  turn: 'Por aquí', close: 'Cerrar', optView: 'Vista', v3: '3.ª persona', v1: '1.ª persona', auto: 'Auto', warp: 'A la luz', hintWarp: 'Toca la luz para ir allí',
  stages: [['Cruzar', 'El Jordán se ha detenido. Cruza el lecho seco del río'], ['Enfrentar', 'Camina hasta la luz y enfrenta la ciudad de Jericó'], ['Avanzar', 'Sigue la luz alrededor de la ciudad'], ['Caer', 'Toca el shofar en la pantalla para hacerlo sonar'], ['Mirar atrás', 'Camina hasta el montón de piedras en el centro de la ciudad caída'], ['Avanzar otra vez', 'Sal de nuevo, hacia el sol que nace']],
  goal4k: 'Toca el shofar o pulsa Espacio para hacerlo sonar',
  lines: {
    intro: 'Estás ante el río.\nDa un paso en el camino donde el agua se abrió.', crossed: 'Has cruzado.\nCon solo entrar, ya venciste al miedo una vez.',
    face: 'Una ciudad alta y firme cierra el paso.\nNo la evites; acércate y enfréntala.', choose: '¿Cuál es el Jericó que tienes delante?',
    march: 'No tienes que derribarla.\nSigue la luz y simplemente camina alrededor de la ciudad.',
    d1: 'El primer día.\nNo pasó nada.', d2: 'El segundo día.\nAun así, caminaste.', d3: 'El tercer día.\nLa ciudad sigue igual de alta.', d4: 'El cuarto día.\nAl mirar atrás, no caminabas solo.',
    d5: 'El quinto día.\nAun en el silencio, la promesa sigue en pie.', d6: 'El sexto día.\nHoy también, un paso basta.', d7: 'El séptimo día.\nAhora es tiempo de alzar el shofar.',
    fallen1: 'Jericó ha caído.', fallen2: 'La ciudad que era el miedo mismo.\nEntre sus ruinas, florecen las flores.',
    reflect: 'Camina hacia el centro de la ciudad caída\ny mira el camino recorrido.', cairn: 'Aquí, deja lo que hay hoy en tu corazón\ncomo una piedra.',
    again: 'Ahora es tiempo de volver a la vida diaria.\nAvanza hacia el sol que nace.', ending: 'Enfrentar el miedo no es el final.\nTambién en lo cotidiano, Alguien camina contigo.',
    gauto: 'Sigues el camino automáticamente.\nArrastra la pantalla para mirar alrededor.', guide: 'Sigue las flechas doradas del suelo\nhasta la columna de luz.',
    lost: 'Si cuesta encontrar el camino,\ntoca Auto abajo.', blow: 'Toca el shofar en la pantalla y sóplalo con todas tus fuerzas.',
  },
  dayNames: ['Día 1', 'Día 2', 'Día 3', 'Día 4', 'Día 5', 'Día 6', 'Día 7'],
  chooseH: '¿Cuál es el Jericó que tienes delante?', chooseP: 'Elige el muro que ahora sientes más alto. Quedará grabado sobre la puerta.',
  blow: 'Tocar el shofar', writeH: 'Dejar una piedra', writeP: 'Escribe una línea sobre lo que sentiste ante tu Jericó. Solo queda en este dispositivo.', notePh: 'p. ej. Tenía miedo, pero aun así di un paso.',
  skipWrite: 'Dejarla en silencio', keep: 'Dejar la piedra', save: 'Guardar tarjeta', roam: 'Avanzar otra vez', again: 'Tarjeta de mensaje', replay: 'Empezar de nuevo',
  pauseH: 'Pausa', cont: 'Seguir caminando', restart: 'Empezar de nuevo', optSound: 'Sonido', optVoice: 'Voz del narrador', optHaptic: 'Vibración', optBig: 'Texto grande', optQuality: 'Calidad', optFull: 'Pantalla completa',
  on: 'Sí', off: 'No', qauto: 'Auto', qhigh: 'Alta', qlow: 'Baja', open: 'Abrir', lost: 'Se perdió la conexión de la pantalla.', reload: 'Recargar',
  cardMine: 'Mi Jericó', cardCore: 'Dios, que aun así nos ama y nos guía por un buen camino', cardWho: 'Equipo Dalet de jóvenes adultos, Iglesia Gwanglim × Misión de Artistas Cristianos',
  fears: [['Ansiedad', 'Aun en los días de inquietud, Alguien camina contigo.', 'Josué 1:9'], ['Soledad', 'Nunca fue un camino solitario. Él estuvo contigo desde el principio.', 'Isaías 41:10'], ['Fracaso', 'Donde todo se derrumbó no es el final, sino el lugar donde florecen las flores.', 'Lamentaciones 3:22–23'], ['Mañana', 'Aun un mañana que no se ve está sobre un buen camino.', 'Jeremías 29:11']],
  npc: {
    march_soldier_1: 'Nosotros vigilamos el camino. Camina sin temor.', march_soldier_2: 'Llevo una lanza, pero la batalla es de Él.', gate_soldier_1: 'Cuando llegue la orden, gritaré con todas mis fuerzas.', fallen_soldier_1: 'No usé la lanza ni una sola vez… y la ciudad cayó.', ruins_soldier_1: 'Cada vez que vea este montón de piedras, recordaré este día.', again_soldier_1: 'En el próximo camino también iré delante. Vayamos juntos.', hello_soldier_1: 'La paz sea contigo. Nosotros guardamos el camino.',
    march_priest_1: 'Está bien caminar en silencio. El arca va delante de nosotros.', march_priest_2: 'Aún no es el shofar. Hoy solo caminamos juntos.',
    march_woman_1: 'Yo también tenía miedo al principio. Juntos, los pies pesan menos.', march_woman_2: 'No mires solo el muro. Mira también a quienes caminan a tu lado.',
    march_elder_1: 'Caminé cuarenta años por el desierto. Siete días pasan rápido.', march_elder_2: 'La promesa parece lenta, pero nunca llega tarde.',
    gate_priest_1: 'Es hora de alzar el shofar. Sopla con todas tus fuerzas.', gate_woman_1: 'Respira hondo. Nosotros gritaremos contigo.', gate_elder_1: 'Unos pies que caminaron siete días bastan.',
    fallen_priest_1: '¿Lo viste? No fuimos nosotros quienes lo derribamos.', fallen_woman_1: '¡Ese muro tan alto de verdad cayó!', fallen_elder_1: 'Viviendo mucho, uno llega a ver un día así.',
    ruins_priest_1: 'Deja una piedra, para recordar el día de hoy.', ruins_woman_1: 'Brotaron flores entre las ruinas. Como nuestra historia.', ruins_elder_1: 'Mira el camino recorrido. No estabas solo, ¿verdad?',
    again_priest_1: 'Fuera de la ciudad también, Él camina con nosotros.', again_woman_1: 'Mañana quizá también dé miedo. Aun así, camina como hoy.', again_elder_1: 'Ven, vamos. Hacia el sol que nace.',
    hello_priest_1: 'La paz sea contigo. Solo sigue la luz.', hello_woman_1: 'Qué gusto verte. Despacio, vamos juntos.', hello_elder_1: 'Je, muchacho. Caminas muy bien.',
    hello_self_1: 'Así que esto es Jericó. Respirar, paso a paso.', hello_self_2: 'Tengo miedo… pero iré hacia donde señala la luz.',
    march_self_1: 'Otro día caminando sin decir nada. Pero mi corazón ora.', march_self_2: '¿De verdad caerá ese muro? Señor, aumenta mi fe.',
    gate_self_1: 'Me tiemblan las manos, pero alzo este shofar.', gate_self_2: 'Dimos siete vueltas. Ahora es tiempo de gritar.',
    fallen_self_1: 'De verdad… cayó. No fue por mi fuerza.', fallen_self_2: 'El miedo que se alzaba tan alto se hizo polvo.',
    ruins_self_1: 'Quiero grabar este día en esta piedra.', ruins_self_2: 'Al mirar atrás, nunca caminé solo.',
    again_self_1: 'Ante el Jericó de mañana también, caminaré como hoy.', again_self_2: 'Aun así, porque Tú amas. Vuelvo a caminar.',
  },
},
ur: {
  title: 'پھر بھی،<br />کیونکہ وہ محبت کرتا ہے', titleCard: ['پھر بھی،', 'کیونکہ وہ محبت کرتا ہے'],
  lead: 'یریحو کے سامنے کھڑے ایک زائر بنیں اور چھ مناظر سے گزریں۔ اپنے خوف کا سامنا کریں، بس چلتے رہیں، اور نرسنگا پھونکیں۔',
  verse0: 'اور خداوند نے یشوع سے کہا، دیکھ، میں نے یریحو کو\nاور اُس کے بادشاہ اور زبردست سورماؤں کو تیرے ہاتھ میں کر دیا ہے۔', ref0: 'یشوع 6:2',
  verse1: 'کیا میں نے تجھ کو حکم نہیں دیا؟ مضبوط ہو جا اور حوصلہ رکھ؛\nخوف نہ کھا اور بے دل نہ ہو،\nکیونکہ خداوند تیرا خدا جہاں جہاں تو جائے تیرے ساتھ رہے گا۔', ref1: 'یشوع 1:9',
  tips: ['ہیڈفون لگائیں تو آواز گہری سنائی دے گی', 'خودکار چلنے سے ایک ہاتھ سے بھی چل سکتے ہیں', 'دور کی روشنی کو چھوئیں تو فوراً وہاں پہنچ جائیں گے', 'پورا سفر تقریباً 6 منٹ کا ہے'],
  easy: 'آسانی سے چلیں', easySub: 'راستے پر خود بخود چلتا ہے', manual: 'خود چلیں', manualSub: 'انگلی سے سمت چنیں', resume: 'چلنا جاری رکھیں',
  skip: 'آگے بڑھنے کے لیے چھوئیں', hintTouch: 'بائیں گھسیٹ کر چلیں · دائیں گھسیٹ کر دیکھیں', hintKeys: 'WASD چلنا · Shift دوڑنا · Space چھلانگ · گھسیٹ کر دیکھیں',
  npcName: { priest: 'کاہن', woman: 'ہم سفر عورت', elder: 'بزرگ', self: 'میں', soldier: 'سپاہی' }, npcHint: 'کسی ہم سفر کو یا خود کو چھوئیں تو اُن کی بات سنائی دے گی۔', jump: 'چھلانگ',
  hintEasyTouch: 'گھسیٹ کر چاروں طرف دیکھیں', hintEasyKeys: 'خود بخود چل رہا ہے · گھسیٹ کر دیکھیں · F سے روکیں',
  turn: 'اِدھر', close: 'بند کریں', optView: 'منظر', v3: 'تیسرا شخص', v1: 'پہلا شخص', auto: 'خودکار', warp: 'روشنی تک', hintWarp: 'روشنی کو چھوئیں تو فوراً وہاں پہنچیں',
  stages: [['پار کرنا', 'یردن کا پانی رک گیا ہے، خشک تہ پر چل کر پار کریں'], ['سامنا', 'روشنی کے ستون تک چلیں اور یریحو شہر کا سامنا کریں'], ['آگے بڑھنا', 'روشنی کے پیچھے شہر کے گرد چلیں'], ['گرنا', 'اسکرین پر نرسنگا چھو کر پھونکیں'], ['پیچھے دیکھنا', 'گرے ہوئے شہر کے بیچ پتھروں کے ڈھیر تک چلیں'], ['پھر آگے بڑھنا', 'طلوعِ آفتاب کی سمت دوبارہ چل پڑیں']],
  goal4k: 'نرسنگا چھوئیں یا Space دبا کر پھونکیں',
  lines: {
    intro: 'آپ دریا کے سامنے کھڑے ہیں۔\nجہاں پانی ہٹ گیا ہے، اُس راہ پر ایک قدم رکھیں۔', crossed: 'آپ پار ہو گئے۔\nصرف قدم رکھنے سے آپ ایک بار خوف پر غالب آ چکے ہیں۔',
    face: 'ایک اونچا اور مضبوط شہر راستہ روکے کھڑا ہے۔\nمنہ نہ موڑیں، قریب جا کر اُس کا سامنا کریں۔', choose: 'آپ کے سامنے کا یریحو کیا ہے؟',
    march: 'اسے گرانے کی کوشش کی ضرورت نہیں۔\nروشنی کے پیچھے، بس شہر کے گرد چلتے رہیں۔',
    d1: 'پہلا دن۔\nکچھ بھی نہیں ہوا۔', d2: 'دوسرا دن۔\nپھر بھی، آپ چلے۔', d3: 'تیسرا دن۔\nشہر اب بھی اونچا ہے۔', d4: 'چوتھا دن۔\nپیچھے دیکھا تو یہ اکیلے کا راستہ نہ تھا۔',
    d5: 'پانچواں دن۔\nخاموشی میں بھی وعدہ قائم ہے۔', d6: 'چھٹا دن۔\nآج بھی ایک قدم کافی ہے۔', d7: 'ساتواں دن۔\nاب نرسنگا اٹھانے کا وقت ہے۔',
    fallen1: 'یریحو گر گیا۔', fallen2: 'وہ شہر جو خود خوف تھا۔\nاُس کے ملبے کے بیچ پھول کھل رہے ہیں۔',
    reflect: 'گرے ہوئے شہر کے بیچ میں جائیں\nاور گزرے ہوئے راستے کو پیچھے مڑ کر دیکھیں۔', cairn: 'یہاں، آج کے دل کی بات\nایک پتھر کی صورت چھوڑ دیں۔',
    again: 'اب پھر روزمرہ زندگی کی طرف چلنے کا وقت ہے۔\nطلوعِ آفتاب کی سمت بڑھیں۔', ending: 'خوف کا سامنا کرنا انجام نہیں۔\nروزمرہ زندگی میں بھی، کوئی آپ کے ساتھ چلتا ہے۔',
    gauto: 'آپ خود بخود راستے پر چل رہے ہیں۔\nاسکرین گھسیٹ کر چاروں طرف دیکھیں۔', guide: 'زمین پر سنہری تیروں کے پیچھے\nروشنی کے ستون تک چلیں۔',
    lost: 'اگر راستہ ڈھونڈنا مشکل ہو تو\nنیچے خودکار کو چھوئیں۔', blow: 'اسکرین پر نرسنگا چھوئیں اور پوری قوت سے پھونکیں۔',
  },
  dayNames: ['پہلا دن', 'دوسرا دن', 'تیسرا دن', 'چوتھا دن', 'پانچواں دن', 'چھٹا دن', 'ساتواں دن'],
  chooseH: 'آپ کے سامنے کا یریحو کیا ہے؟', chooseP: 'وہ دیوار چنیں جو اس وقت سب سے اونچی لگتی ہے۔ وہ دروازے کے اوپر کندہ ہو گی۔',
  blow: 'نرسنگا پھونکیں', writeH: 'ایک پتھر چھوڑیں', writeP: 'اپنے یریحو کے سامنے جو محسوس کیا، ایک سطر میں لکھیں۔ یہ صرف اسی آلے پر رہے گا۔', notePh: 'مثلاً: ڈر لگا، پھر بھی ایک قدم اٹھایا۔',
  skipWrite: 'خاموشی سے رکھیں', keep: 'پتھر رکھیں', save: 'کارڈ محفوظ کریں', roam: 'پھر آگے بڑھیں', again: 'پیغام کارڈ', replay: 'شروع سے',
  pauseH: 'وقفہ', cont: 'چلتے رہیں', restart: 'شروع سے', optSound: 'آواز', optVoice: 'راوی کی آواز', optHaptic: 'تھرتھراہٹ', optBig: 'بڑا متن', optQuality: 'معیار', optFull: 'پوری اسکرین',
  on: 'آن', off: 'آف', qauto: 'خودکار', qhigh: 'اعلیٰ', qlow: 'کم', open: 'کھولیں', lost: 'اسکرین کا رابطہ ٹوٹ گیا۔', reload: 'دوبارہ لوڈ کریں',
  cardMine: 'میرا یریحو', cardCore: 'وہ خدا جو پھر بھی ہم سے محبت کرتا اور نیک راہ پر لے چلتا ہے', cardWho: 'گوانگلم چرچ نوجوانان، دالت ٹیم × مسیحی فنکاروں کا مشن',
  fears: [['بے چینی', 'فکر کے دنوں میں بھی کوئی آپ کے ساتھ چلتا ہے۔', 'یشوع 1:9'], ['تنہائی', 'یہ کبھی اکیلے کا راستہ نہ تھا۔ وہ شروع سے ساتھ تھا۔', 'یسعیاہ 41:10'], ['ناکامی', 'جہاں سب کچھ ٹوٹا، وہ انجام نہیں بلکہ پھول کھلنے کی جگہ ہے۔', 'نوحہ 3:22–23'], ['کل', 'ان دیکھا کل بھی نیک راہ پر ہے۔', 'یرمیاہ 29:11']],
  npc: {
    march_soldier_1: 'آگے کے راستے پر ہماری نظر ہے۔ بے فکر ہو کر چلیں۔', march_soldier_2: 'میرے ہاتھ میں نیزہ ہے، مگر جنگ اُسی کی ہے۔', gate_soldier_1: 'حکم ملتے ہی میں پوری قوت سے للکاروں گا۔', fallen_soldier_1: 'نیزہ ایک بار بھی نہ چلایا… اور شہر گر گیا۔', ruins_soldier_1: 'جب بھی پتھروں کا یہ ڈھیر دیکھوں گا، آج کا دن یاد کروں گا۔', again_soldier_1: 'اگلی راہ پر بھی میں آگے چلوں گا۔ آئیے، ساتھ چلیں۔', hello_soldier_1: 'آپ پر سلامتی ہو۔ راستے کی نگہبانی ہم کریں گے۔',
    march_priest_1: 'خاموشی سے چلنا ٹھیک ہے۔ عہد کا صندوق آگے آگے ہے۔', march_priest_2: 'ابھی نرسنگے کا وقت نہیں۔ آج ہم بس مل کر چلتے ہیں۔',
    march_woman_1: 'شروع میں مجھے بھی ڈر لگا تھا۔ ساتھ چلیں تو قدم ہلکے ہو جاتے ہیں۔', march_woman_2: 'صرف دیوار کو نہ دیکھیں۔ ساتھ چلنے والوں کو بھی دیکھیں۔',
    march_elder_1: 'میں نے بیابان میں چالیس برس سفر کیا۔ سات دن جلد گزر جائیں گے۔', march_elder_2: 'وعدہ سست لگتا ہے، مگر کبھی دیر نہیں کرتا۔',
    gate_priest_1: 'اب نرسنگا اٹھانے کا وقت ہے۔ پوری قوت سے پھونکیں۔', gate_woman_1: 'گہری سانس لیں۔ ہم بھی آپ کے ساتھ نعرہ لگائیں گے۔', gate_elder_1: 'سات دن چلنے والے یہ قدم کافی ہیں۔',
    fallen_priest_1: 'دیکھا؟ اسے ہم نے نہیں گرایا۔', fallen_woman_1: 'اتنی اونچی دیوار، سچ مچ گر گئی!', fallen_elder_1: 'لمبی عمر پاؤ تو ایسا دن بھی دیکھ لیتے ہو۔',
    ruins_priest_1: 'ایک پتھر چھوڑیں تاکہ آج کا دن یاد رہے۔', ruins_woman_1: 'ملبے کے بیچ پھول کھلے ہیں، بالکل ہماری کہانی کی طرح۔', ruins_elder_1: 'گزرا ہوا راستہ دیکھو۔ تم اکیلے نہیں تھے، ہے نا؟',
    again_priest_1: 'شہر کے باہر بھی وہ ہمارے ساتھ چلتا ہے۔', again_woman_1: 'کل بھی شاید ڈر لگے۔ پھر بھی آج کی طرح چلتے رہیں۔', again_elder_1: 'آؤ، چلیں۔ طلوعِ آفتاب کی طرف۔',
    hello_priest_1: 'آپ پر سلامتی ہو۔ بس روشنی کے پیچھے چلیں۔', hello_woman_1: 'آپ سے مل کر خوشی ہوئی۔ آہستہ آہستہ، ساتھ چلیں۔', hello_elder_1: 'ہاہا، نوجوان۔ تم خوب چلتے ہو۔',
    hello_self_1: 'تو یہ ہے یریحو۔ سانس سنبھالوں، ایک ایک قدم۔', hello_self_2: 'ڈر لگتا ہے… پھر بھی جدھر روشنی اشارہ کرے، اُدھر چلوں۔',
    march_self_1: 'آج بھی خاموشی سے چل رہا ہوں۔ مگر دل دعا کر رہا ہے۔', march_self_2: 'کیا وہ دیوار سچ مچ گرے گی؟ خداوند، میرا ایمان بڑھا۔',
    gate_self_1: 'ہاتھ کانپ رہے ہیں، پھر بھی یہ نرسنگا اٹھاتا ہوں۔', gate_self_2: 'سات چکر پورے ہوئے۔ اب نعرہ لگانے کا وقت ہے۔',
    fallen_self_1: 'سچ مچ… گر گئی۔ یہ میری طاقت سے نہیں تھا۔', fallen_self_2: 'جو خوف اتنا اونچا تھا، خاک ہو گیا۔',
    ruins_self_1: 'آج کا دن اس پتھر پر کندہ کرنا چاہتا ہوں۔', ruins_self_2: 'پیچھے دیکھوں تو میں کبھی اکیلا نہیں چلا۔',
    again_self_1: 'کل کے یریحو کے سامنے بھی آج کی طرح چلوں گا۔', again_self_2: 'پھر بھی، کیونکہ تُو محبت کرتا ہے۔ میں پھر چل پڑتا ہوں۔',
  },
},
lo: {
  title: 'ເຖິງຢ່າງນັ້ນ,<br />ເພາະພຣະອົງຊົງຮັກ', titleCard: ['ເຖິງຢ່າງນັ້ນ,', 'ເພາະພຣະອົງຊົງຮັກ'],
  lead: 'ຈົ່ງເປັນຜູ້ຈາລິກທີ່ຢືນຢູ່ໜ້າເມືອງເຢລິໂກ ແລະຍ່າງຜ່ານຫົກສາກ. ປະເຊີນໜ້າກັບຄວາມຢ້ານ, ພຽງແຕ່ຍ່າງໄປ, ແລ້ວເປົ່າແກ.',
  verse0: 'ພຣະຢາເວໄດ້ກ່າວແກ່ໂຢຊວຍວ່າ ເບິ່ງແມ, ເຮົາໄດ້ມອບເມືອງເຢລິໂກ\nພ້ອມທັງກະສັດ ແລະນັກຮົບຜູ້ເກັ່ງກ້າ ໄວ້ໃນມືຂອງເຈົ້າແລ້ວ.', ref0: 'ໂຢຊວຍ 6:2',
  verse1: 'ເຮົາບໍ່ໄດ້ສັ່ງເຈົ້າແລ້ວບໍ? ຈົ່ງເຂັ້ມແຂງ ແລະກ້າຫານເຖີດ;\nຢ່າຢ້ານ ແລະຢ່າທໍ້ຖອຍ,\nເພາະພຣະຢາເວພຣະເຈົ້າຂອງເຈົ້າສະຖິດຢູ່ກັບເຈົ້າ ທຸກບ່ອນທີ່ເຈົ້າໄປ.', ref1: 'ໂຢຊວຍ 1:9',
  tips: ['ໃສ່ຫູຟັງ ຈະໄດ້ຍິນເລິກເຊິ່ງຂຶ້ນ', 'ການຍ່າງອັດຕະໂນມັດ ເຮັດໃຫ້ຍ່າງໄດ້ດ້ວຍມືດຽວ', 'ແຕະແສງທີ່ຢູ່ໄກ ເພື່ອໄປເຖິງທັນທີ', 'ການຍ່າງທັງໝົດໃຊ້ເວລາປະມານ 6 ນາທີ'],
  easy: 'ຍ່າງສະບາຍ', easySub: 'ຍ່າງຕາມທາງໃຫ້ເອງ', manual: 'ຍ່າງເອງ', manualSub: 'ໃຊ້ນິ້ວເລືອກທິດທາງ', resume: 'ຍ່າງຕໍ່',
  skip: 'ແຕະເພື່ອຂ້າມ', hintTouch: 'ລາກຊ້າຍເພື່ອຍ່າງ · ລາກຂວາເພື່ອເບິ່ງ', hintKeys: 'WASD ຍ່າງ · Shift ແລ່ນ · Space ກະໂດດ · ລາກເພື່ອເບິ່ງ',
  npcName: { priest: 'ປະໂລຫິດ', woman: 'ຍິງຜູ້ຮ່ວມທາງ', elder: 'ຜູ້ເຖົ້າ', self: 'ຂ້ອຍ', soldier: 'ທະຫານ' }, npcHint: 'ແຕະຜູ້ຮ່ວມທາງ ຫຼືຕົວເອງ ເພື່ອຟັງເຂົາເວົ້າ.', jump: 'ກະໂດດ',
  hintEasyTouch: 'ລາກເພື່ອເບິ່ງອ້ອມຂ້າງ', hintEasyKeys: 'ກຳລັງຍ່າງເອງ · ລາກເພື່ອເບິ່ງ · F ເພື່ອຢຸດ',
  turn: 'ທາງນີ້', close: 'ປິດ', optView: 'ມຸມມອງ', v3: 'ບຸລຸດທີສາມ', v1: 'ບຸລຸດທີໜຶ່ງ', auto: 'ອັດຕະໂນມັດ', warp: 'ໄປຫາແສງ', hintWarp: 'ແຕະແສງເພື່ອໄປເຖິງທັນທີ',
  stages: [['ຂ້າມ', 'ແມ່ນ້ຳຈໍແດນຢຸດໄຫຼແລ້ວ, ຍ່າງຂ້າມພື້ນແມ່ນ້ຳທີ່ແຫ້ງ'], ['ປະເຊີນໜ້າ', 'ຍ່າງໄປຫາເສົາແສງ ແລະປະເຊີນໜ້າກັບເມືອງເຢລິໂກ'], ['ກ້າວໄປ', 'ຕາມແສງ ຍ່າງອ້ອມເມືອງ'], ['ພັງລົງ', 'ແຕະແກເທິງໜ້າຈໍເພື່ອເປົ່າ'], ['ຫຼຽວຫຼັງ', 'ຍ່າງໄປຫາກອງຫີນກາງເມືອງທີ່ພັງລົງ'], ['ກ້າວໄປອີກ', 'ຍ່າງອອກໄປອີກ ສູ່ທິດຕາເວັນຂຶ້ນ']],
  goal4k: 'ແຕະແກ ຫຼືກົດ Space ເພື່ອເປົ່າ',
  lines: {
    intro: 'ເຈົ້າຢືນຢູ່ໜ້າແມ່ນ້ຳ.\nກ້າວໜຶ່ງກ້າວ ສູ່ທາງທີ່ນ້ຳແຍກອອກ.', crossed: 'ເຈົ້າຂ້າມແລ້ວ.\nພຽງແຕ່ກ້າວເຂົ້າໄປ ເຈົ້າກໍຊະນະຄວາມຢ້ານໄດ້ໜຶ່ງຄັ້ງແລ້ວ.',
    face: 'ເມືອງທີ່ສູງ ແລະແຂງແຮງກີດຂວາງທາງຢູ່.\nຢ່າຫຼົບໜີ, ເຂົ້າໄປໃກ້ ແລະປະເຊີນໜ້າ.', choose: 'ເຢລິໂກທີ່ຢູ່ຕໍ່ໜ້າເຈົ້າແມ່ນຫຍັງ?',
    march: 'ເຈົ້າບໍ່ຈຳເປັນຕ້ອງພະຍາຍາມທຳລາຍມັນ.\nຕາມແສງໄປ, ພຽງແຕ່ຍ່າງອ້ອມເມືອງ.',
    d1: 'ວັນທີໜຶ່ງ.\nບໍ່ມີຫຍັງເກີດຂຶ້ນ.', d2: 'ວັນທີສອງ.\nເຖິງຢ່າງນັ້ນ ກໍຍັງຍ່າງ.', d3: 'ວັນທີສາມ.\nເມືອງຍັງສູງຄືເກົ່າ.', d4: 'ວັນທີສີ່.\nຫຼຽວຫຼັງເບິ່ງ ມັນບໍ່ແມ່ນທາງທີ່ຍ່າງຄົນດຽວ.',
    d5: 'ວັນທີຫ້າ.\nແມ່ນແຕ່ໃນຄວາມງຽບ ພຣະສັນຍາຍັງຄົງຢູ່.', d6: 'ວັນທີຫົກ.\nມື້ນີ້ກໍເຊັ່ນກັນ ກ້າວດຽວກໍພໍ.', d7: 'ວັນທີເຈັດ.\nບັດນີ້ ເຖິງເວລາຍົກແກຂຶ້ນແລ້ວ.',
    fallen1: 'ເຢລິໂກພັງລົງແລ້ວ.', fallen2: 'ເມືອງທີ່ເຄີຍເປັນຄວາມຢ້ານເອງ.\nທ່າມກາງຊາກຫັກພັງ ດອກໄມ້ກຳລັງບານ.',
    reflect: 'ຍ່າງເຂົ້າໄປກາງເມືອງທີ່ພັງລົງ,\nແລະຫຼຽວເບິ່ງທາງທີ່ຜ່ານມາ.', cairn: 'ທີ່ນີ້, ຈົ່ງວາງໃຈຂອງມື້ນີ້\nໄວ້ເປັນຫີນກ້ອນໜຶ່ງ.',
    again: 'ບັດນີ້ ເຖິງເວລາກັບຄືນສູ່ຊີວິດປະຈຳວັນ.\nກ້າວໄປສູ່ທິດຕາເວັນຂຶ້ນ.', ending: 'ການປະເຊີນໜ້າກັບຄວາມຢ້ານ ບໍ່ແມ່ນຈຸດຈົບ.\nໃນຊີວິດປະຈຳວັນ ກໍມີຜູ້ໜຶ່ງຍ່າງໄປກັບເຈົ້າ.',
    gauto: 'ເຈົ້າກຳລັງຍ່າງຕາມທາງເອງ.\nລາກໜ້າຈໍເພື່ອເບິ່ງອ້ອມຂ້າງ.', guide: 'ຕາມລູກສອນສີທອງເທິງພື້ນ\nໄປຫາເສົາແສງ.',
    lost: 'ຖ້າຫາທາງຍາກ,\nແຕະປຸ່ມອັດຕະໂນມັດຂ້າງລຸ່ມ.', blow: 'ແຕະແກເທິງໜ້າຈໍ ແລະເປົ່າໃຫ້ສຸດແຮງ.',
  },
  dayNames: ['ວັນທີ 1', 'ວັນທີ 2', 'ວັນທີ 3', 'ວັນທີ 4', 'ວັນທີ 5', 'ວັນທີ 6', 'ວັນທີ 7'],
  chooseH: 'ເຢລິໂກທີ່ຢູ່ຕໍ່ໜ້າເຈົ້າແມ່ນຫຍັງ?', chooseP: 'ເລືອກກຳແພງທີ່ເຈົ້າຮູ້ສຶກວ່າສູງທີ່ສຸດຕອນນີ້. ມັນຈະຖືກສະຫຼັກໄວ້ເທິງປະຕູເມືອງ.',
  blow: 'ເປົ່າແກ', writeH: 'ວາງຫີນກ້ອນໜຶ່ງ', writeP: 'ຂຽນໜຶ່ງແຖວກ່ຽວກັບສິ່ງທີ່ເຈົ້າຮູ້ສຶກຕໍ່ໜ້າເຢລິໂກຂອງເຈົ້າ. ມັນຈະຢູ່ໃນອຸປະກອນນີ້ເທົ່ານັ້ນ.', notePh: 'ຕົວຢ່າງ: ຂ້ອຍຢ້ານ, ແຕ່ກໍຍັງກ້າວໄປໜຶ່ງກ້າວ.',
  skipWrite: 'ວາງຢ່າງງຽບໆ', keep: 'ວາງຫີນ', save: 'ບັນທຶກບັດ', roam: 'ກ້າວໄປອີກ', again: 'ບັດຂໍ້ຄວາມ', replay: 'ເລີ່ມໃໝ່',
  pauseH: 'ຢຸດຊົ່ວຄາວ', cont: 'ຍ່າງຕໍ່', restart: 'ເລີ່ມໃໝ່', optSound: 'ສຽງ', optVoice: 'ສຽງບັນຍາຍ', optHaptic: 'ການສັ່ນ', optBig: 'ຕົວອັກສອນໃຫຍ່', optQuality: 'ຄຸນນະພາບ', optFull: 'ເຕັມຈໍ',
  on: 'ເປີດ', off: 'ປິດ', qauto: 'ອັດຕະໂນມັດ', qhigh: 'ສູງ', qlow: 'ຕ່ຳ', open: 'ເປີດ', lost: 'ການເຊື່ອມຕໍ່ໜ້າຈໍຂາດ.', reload: 'ໂຫຼດໃໝ່',
  cardMine: 'ເຢລິໂກຂອງຂ້ອຍ', cardCore: 'ພຣະເຈົ້າຜູ້ຍັງຊົງຮັກພວກເຮົາ ແລະນຳພາໄປໃນທາງທີ່ດີ', cardWho: 'ທີມດາເລັດ ຊາວໜຸ່ມໂບດກວາງລິມ × ພັນທະກິດສິລະປິນຄຣິດສະຕຽນ',
  fears: [['ຄວາມກັງວົນ', 'ແມ່ນແຕ່ໃນມື້ທີ່ກັງວົນ ກໍມີຜູ້ໜຶ່ງຍ່າງໄປກັບເຈົ້າ.', 'ໂຢຊວຍ 1:9'], ['ຄວາມໂດດດ່ຽວ', 'ມັນບໍ່ເຄີຍເປັນທາງທີ່ຍ່າງຄົນດຽວ. ພຣະອົງຢູ່ນຳຕັ້ງແຕ່ຕົ້ນ.', 'ເອຊາຢາ 41:10'], ['ຄວາມລົ້ມເຫຼວ', 'ບ່ອນທີ່ພັງລົງບໍ່ແມ່ນຈຸດຈົບ ແຕ່ເປັນບ່ອນທີ່ດອກໄມ້ບານ.', 'ເພງຄ່ຳຄວນ 3:22–23'], ['ມື້ອື່ນ', 'ມື້ອື່ນທີ່ຍັງບໍ່ເຫັນ ກໍຢູ່ເທິງທາງທີ່ດີ.', 'ເຢເຣມີຢາ 29:11']],
  npc: {
    march_soldier_1: 'ທາງຂ້າງໜ້າ ພວກເຮົາຈະເຝົ້າເບິ່ງເອງ. ຍ່າງໄປໂດຍບໍ່ຕ້ອງກັງວົນ.', march_soldier_2: 'ຂ້ອຍຖືຫອກຢູ່ ແຕ່ການສູ້ຮົບເປັນຂອງພຣະອົງ.', gate_soldier_1: 'ເມື່ອມີຄຳສັ່ງ ຂ້ອຍຈະໂຮ່ຮ້ອງສຸດກຳລັງ.', fallen_soldier_1: 'ບໍ່ໄດ້ໃຊ້ຫອກຈັກເທື່ອ… ແຕ່ເມືອງກໍພັງລົງແລ້ວ.', ruins_soldier_1: 'ທຸກຄັ້ງທີ່ເຫັນກອງຫີນນີ້ ຂ້ອຍຈະລະນຶກເຖິງມື້ນີ້.', again_soldier_1: 'ທາງຕໍ່ໄປ ຂ້ອຍກໍຈະຍ່າງນຳໜ້າ. ໄປນຳກັນເທາະ.', hello_soldier_1: 'ຂໍໃຫ້ມີສັນຕິສຸກ. ພວກເຮົາຈະເຝົ້າຮັກສາເສັ້ນທາງ.',
    march_priest_1: 'ຍ່າງຢ່າງງຽບໆກໍບໍ່ເປັນຫຍັງ. ຫີບພັນທະສັນຍາໄປກ່ອນພວກເຮົາ.', march_priest_2: 'ຍັງບໍ່ເຖິງເວລາເປົ່າແກ. ມື້ນີ້ພວກເຮົາພຽງແຕ່ຍ່າງນຳກັນ.',
    march_woman_1: 'ຕອນທຳອິດຂ້ອຍກໍຢ້ານ. ຍ່າງນຳກັນແລ້ວ ຕີນກໍເບົາລົງ.', march_woman_2: 'ຢ່າເບິ່ງແຕ່ກຳແພງ. ເບິ່ງຄົນທີ່ຍ່າງຢູ່ຂ້າງໆນຳ.',
    march_elder_1: 'ຂ້ອຍຍ່າງໃນຖິ່ນແຫ້ງແລ້ງສີ່ສິບປີ. ເຈັດມື້ຈະຜ່ານໄປໄວ.', march_elder_2: 'ພຣະສັນຍາອາດເບິ່ງຊ້າ ແຕ່ບໍ່ເຄີຍມາຊ້າ.',
    gate_priest_1: 'ບັດນີ້ເຖິງເວລາຍົກແກແລ້ວ. ເປົ່າໃຫ້ສຸດແຮງ.', gate_woman_1: 'ຫາຍໃຈເລິກໆ. ພວກເຮົາຈະໂຫ່ຮ້ອງນຳເຈົ້າ.', gate_elder_1: 'ຕີນທີ່ຍ່າງມາເຈັດມື້ ພໍແລ້ວ.',
    fallen_priest_1: 'ເຫັນບໍ? ບໍ່ແມ່ນພວກເຮົາທີ່ທຳລາຍມັນ.', fallen_woman_1: 'ກຳແພງສູງຂະໜາດນັ້ນ ພັງລົງແທ້ໆ!', fallen_elder_1: 'ຢູ່ດົນພໍ ກໍຈະໄດ້ເຫັນມື້ແບບນີ້.',
    ruins_priest_1: 'ວາງຫີນກ້ອນໜຶ່ງໄວ້ ເພື່ອຈື່ຈຳມື້ນີ້.', ruins_woman_1: 'ດອກໄມ້ບານທ່າມກາງຊາກ ຄືກັບເລື່ອງຂອງພວກເຮົາ.', ruins_elder_1: 'ຫຼຽວເບິ່ງທາງທີ່ຜ່ານມາ. ເຈົ້າບໍ່ໄດ້ຢູ່ຄົນດຽວ ແມ່ນບໍ?',
    again_priest_1: 'ນອກເມືອງ ພຣະອົງກໍຍ່າງໄປກັບພວກເຮົາ.', again_woman_1: 'ມື້ອື່ນອາດຢ້ານອີກ. ແຕ່ຍ່າງໄປຄືມື້ນີ້ກໍພໍ.', again_elder_1: 'ມາ, ໄປກັນເຖີດ. ສູ່ທິດຕາເວັນຂຶ້ນ.',
    hello_priest_1: 'ຂໍສັນຕິສຸກຢູ່ກັບເຈົ້າ. ພຽງແຕ່ຕາມແສງໄປ.', hello_woman_1: 'ດີໃຈທີ່ໄດ້ພົບ. ຄ່ອຍໆ ໄປນຳກັນເຖີດ.', hello_elder_1: 'ຮ່າໆ ໜຸ່ມນ້ອຍ. ຍ່າງເກັ່ງແທ້.',
    hello_self_1: 'ນີ້ແມ່ນເຢລິໂກ. ຫາຍໃຈ ແລ້ວກ້າວໄປເທື່ອລະກ້າວ.', hello_self_2: 'ຢ້ານ… ແຕ່ຈະໄປທາງທີ່ແສງຊີ້.',
    march_self_1: 'ມື້ນີ້ກໍຍ່າງຢ່າງງຽບໆ. ແຕ່ໃຈກຳລັງອະທິຖານ.', march_self_2: 'ກຳແພງນັ້ນຈະພັງແທ້ບໍ? ອົງພຣະຜູ້ເປັນເຈົ້າ ຂໍເພີ່ມຄວາມເຊື່ອໃຫ້ຂ້ານ້ອຍ.',
    gate_self_1: 'ມືສັ່ນ ແຕ່ຂ້ອຍຍົກແກນີ້ຂຶ້ນ.', gate_self_2: 'ອ້ອມຄົບເຈັດຮອບແລ້ວ. ບັດນີ້ເຖິງເວລາໂຫ່ຮ້ອງ.',
    fallen_self_1: 'ພັງ… ແທ້ໆ. ບໍ່ແມ່ນດ້ວຍກຳລັງຂອງຂ້ອຍ.', fallen_self_2: 'ຄວາມຢ້ານທີ່ເຄີຍສູງ ກາຍເປັນຂີ້ຝຸ່ນ.',
    ruins_self_1: 'ຢາກສະຫຼັກມື້ນີ້ໄວ້ເທິງຫີນກ້ອນນີ້.', ruins_self_2: 'ຫຼຽວຫຼັງເບິ່ງ ຂ້ອຍບໍ່ເຄີຍຍ່າງຄົນດຽວ.',
    again_self_1: 'ຕໍ່ໜ້າເຢລິໂກຂອງມື້ອື່ນ ຂ້ອຍກໍຈະຍ່າງຄືມື້ນີ້.', again_self_2: 'ເຖິງຢ່າງນັ້ນ ເພາະພຣະອົງຊົງຮັກ. ຂ້ອຍຍ່າງຕໍ່ໄປອີກ.',
  },
},
ar: {
  title: 'ومع ذلك،<br />لأنه يحبّ', titleCard: ['ومع ذلك،', 'لأنه يحبّ'],
  lead: 'كن حاجًّا واقفًا أمام أريحا، وامشِ عبر ستة مشاهد. واجه خوفك، وامشِ فقط، ثم انفخ في البوق.',
  verse0: 'فقال الرب ليشوع: انظر. قد دفعت بيدك أريحا\nوملكها، جبابرة البأس.', ref0: 'يشوع 6:2 · ترجمة فان دايك',
  verse1: 'أما أمرتك؟ تشدّد وتشجّع!\nلا ترهب ولا ترتعب\nلأن الرب إلهك معك حيثما تذهب.', ref1: 'يشوع 1:9 · ترجمة فان دايك',
  tips: ['بالسماعات تسمع بعمق أكبر', 'المشي التلقائي يتيح لك المشي بيد واحدة', 'المس ضوءًا بعيدًا لتصل إليه فورًا', 'تستغرق الرحلة كلها نحو 6 دقائق'],
  easy: 'امشِ براحة', easySub: 'يتبع الطريق عنك', manual: 'امشِ بنفسك', manualSub: 'إصبعك يحدد الاتجاه', resume: 'تابع المشي',
  skip: 'المس للتخطي', hintTouch: 'اسحب يسارًا للمشي · يمينًا للنظر', hintKeys: 'WASD مشي · Shift جري · Space قفز · اسحب للنظر',
  npcName: { priest: 'الكاهن', woman: 'رفيقة الطريق', elder: 'الشيخ', self: 'أنا', soldier: 'الجندي' }, npcHint: 'المس أحد رفاق الطريق أو نفسك لتسمع كلامه.', jump: 'قفز',
  hintEasyTouch: 'اسحب لتنظر حولك', hintEasyKeys: 'يمشي تلقائيًا · اسحب للنظر · F للإيقاف',
  turn: 'من هنا', close: 'إغلاق', optView: 'المنظور', v3: 'الشخص الثالث', v1: 'الشخص الأول', auto: 'تلقائي', warp: 'إلى النور', hintWarp: 'المس النور لتصل إليه',
  stages: [['العبور', 'توقف نهر الأردن، اعبر قاعه اليابس'], ['المواجهة', 'امشِ إلى عمود النور وواجه مدينة أريحا'], ['التقدّم', 'اتبع النور حول المدينة'], ['السقوط', 'المس البوق على الشاشة لتنفخ فيه'], ['النظر إلى الوراء', 'امشِ إلى كومة الحجارة في وسط المدينة الساقطة'], ['التقدّم من جديد', 'انطلق مرة أخرى نحو الشمس المشرقة']],
  goal4k: 'المس البوق أو اضغط Space لتنفخ فيه',
  lines: {
    intro: 'أنت واقف أمام النهر.\nخطُ خطوة على الطريق حيث انشقّ الماء.', crossed: 'لقد عبرت.\nبمجرد أن دخلت، غلبت الخوف مرة.',
    face: 'مدينة عالية وحصينة تسدّ الطريق.\nلا تهرب، اقترب وواجهها.', choose: 'ما هي أريحا التي أمامك؟',
    march: 'لست مضطرًا أن تهدمها.\nاتبع النور، وامشِ حول المدينة فقط.',
    d1: 'اليوم الأول.\nلم يحدث شيء.', d2: 'اليوم الثاني.\nومع ذلك، مشيت.', d3: 'اليوم الثالث.\nما زالت المدينة عالية.', d4: 'اليوم الرابع.\nحين نظرت إلى الوراء، لم تكن تمشي وحدك.',
    d5: 'اليوم الخامس.\nحتى في الصمت، يبقى الوعد قائمًا.', d6: 'اليوم السادس.\nاليوم أيضًا، تكفي خطوة واحدة.', d7: 'اليوم السابع.\nالآن حان وقت رفع البوق.',
    fallen1: 'سقطت أريحا.', fallen2: 'المدينة التي كانت الخوف نفسه.\nبين أنقاضها تتفتح الزهور.',
    reflect: 'امشِ إلى قلب المدينة الساقطة،\nوانظر إلى الطريق الذي قطعته.', cairn: 'هنا، اترك ما في قلبك اليوم\nحجرًا واحدًا.',
    again: 'الآن حان وقت العودة إلى الحياة اليومية.\nتقدّم نحو الشمس المشرقة.', ending: 'مواجهة الخوف ليست النهاية.\nفي الحياة اليومية أيضًا، هناك من يمشي معك.',
    gauto: 'تمشي على الطريق تلقائيًا.\nاسحب الشاشة لتنظر حولك.', guide: 'اتبع الأسهم الذهبية على الأرض\nحتى عمود النور.',
    lost: 'إن صعب عليك إيجاد الطريق،\nالمس «تلقائي» في الأسفل.', blow: 'المس البوق على الشاشة وانفخ بكل قوتك.',
  },
  dayNames: ['اليوم 1', 'اليوم 2', 'اليوم 3', 'اليوم 4', 'اليوم 5', 'اليوم 6', 'اليوم 7'],
  chooseH: 'ما هي أريحا التي أمامك؟', chooseP: 'اختر الجدار الذي تشعر الآن أنه الأعلى. سيُنقش فوق البوابة.',
  blow: 'انفخ في البوق', writeH: 'اترك حجرًا', writeP: 'اكتب سطرًا واحدًا عمّا شعرت به أمام أريحاك. يبقى على هذا الجهاز فقط.', notePh: 'مثال: كنت خائفًا، لكني خطوت خطوة.',
  skipWrite: 'ضعه بصمت', keep: 'ضع الحجر', save: 'احفظ البطاقة', roam: 'تقدّم من جديد', again: 'بطاقة رسالة', replay: 'ابدأ من جديد',
  pauseH: 'إيقاف مؤقت', cont: 'تابع المشي', restart: 'من البداية', optSound: 'الصوت', optVoice: 'صوت الراوي', optHaptic: 'الاهتزاز', optBig: 'خط كبير', optQuality: 'الجودة', optFull: 'ملء الشاشة',
  on: 'تشغيل', off: 'إيقاف', qauto: 'تلقائي', qhigh: 'عالية', qlow: 'منخفضة', open: 'فتح', lost: 'انقطع اتصال الشاشة.', reload: 'إعادة التحميل',
  cardMine: 'أريحا الخاصة بي', cardCore: 'الله الذي ما زال يحبنا ويقودنا في طريق صالح', cardWho: 'فريق داليت لشباب كنيسة كوانغليم × إرسالية الفنانين المسيحيين',
  fears: [['القلق', 'حتى في أيام القلق، هناك من يمشي معك.', 'يشوع 1:9'], ['الوحدة', 'لم يكن أبدًا طريقًا تمشيه وحدك. كان معك منذ البداية.', 'إشعياء 41:10'], ['الفشل', 'حيث انهار كل شيء ليس النهاية، بل المكان الذي تتفتح فيه الزهور.', 'مراثي إرميا 3:22–23'], ['الغد', 'حتى الغد الذي لا تراه هو على طريق صالح.', 'إرميا 29:11']],
  npc: {
    march_soldier_1: 'نحن نراقب الطريق أمامك. امشِ مطمئنًّا.', march_soldier_2: 'أحمل رمحًا، لكنّ الحرب له.', gate_soldier_1: 'حين يصدر الأمر، سأهتف بكل قوّتي.', fallen_soldier_1: 'لم أستعمل رمحي مرّة واحدة… وسقطت المدينة.', ruins_soldier_1: 'كلّما رأيت كومة الحجارة هذه، سأتذكّر هذا اليوم.', again_soldier_1: 'في الطريق القادم أيضًا سأسير في المقدّمة. لنمضِ معًا.', hello_soldier_1: 'السلام عليك. نحن نحرس الطريق.',
    march_priest_1: 'لا بأس أن تمشي بصمت. التابوت يسير أمامنا.', march_priest_2: 'لم يحن وقت البوق بعد. اليوم نمشي معًا فقط.',
    march_woman_1: 'خفت أنا أيضًا في البداية. حين نمشي معًا تخفّ الخطى.', march_woman_2: 'لا تنظر إلى السور فقط. انظر إلى من يمشون بجانبك.',
    march_elder_1: 'مشيت أربعين سنة في البرية. سبعة أيام تمرّ سريعًا.', march_elder_2: 'قد يبدو الوعد بطيئًا، لكنه لا يتأخر أبدًا.',
    gate_priest_1: 'الآن حان وقت رفع البوق. انفخ بكل قوتك.', gate_woman_1: 'خذ نفسًا عميقًا. سنهتف معك.', gate_elder_1: 'أقدام مشت سبعة أيام، هذا يكفي.',
    fallen_priest_1: 'هل رأيت؟ لسنا نحن من أسقطه.', fallen_woman_1: 'ذلك السور العالي سقط حقًا!', fallen_elder_1: 'من يعش طويلًا يرَ يومًا كهذا.',
    ruins_priest_1: 'اترك حجرًا لتتذكر هذا اليوم.', ruins_woman_1: 'تفتحت الزهور بين الأنقاض، مثل قصتنا.', ruins_elder_1: 'انظر إلى الطريق الذي قطعته. لم تكن وحدك، أليس كذلك؟',
    again_priest_1: 'خارج المدينة أيضًا، هو يمشي معنا.', again_woman_1: 'قد يكون الغد مخيفًا أيضًا. لكن امشِ كما مشيت اليوم.', again_elder_1: 'تعال، لنذهب. نحو الشمس المشرقة.',
    hello_priest_1: 'السلام لك. اتبع النور فقط.', hello_woman_1: 'سعيدة برؤيتك. على مهل، لنمشِ معًا.', hello_elder_1: 'ها، يا بني. مشيتك جميلة.',
    hello_self_1: 'إذن هذه أريحا. ألتقط أنفاسي، خطوة خطوة.', hello_self_2: 'أنا خائف… لكن سأمضي حيث يشير النور.',
    march_self_1: 'يوم آخر من المشي بلا كلام. لكن قلبي يصلّي.', march_self_2: 'هل سيسقط ذلك السور حقًا؟ يا رب، زد إيماني.',
    gate_self_1: 'يداي ترتجفان، لكني أرفع هذا البوق.', gate_self_2: 'دُرنا سبع مرات. الآن وقت الهتاف.',
    fallen_self_1: 'سقط… حقًا. لم يكن بقوتي.', fallen_self_2: 'الخوف الذي كان عاليًا صار ترابًا.',
    ruins_self_1: 'أريد أن أنقش هذا اليوم على هذا الحجر.', ruins_self_2: 'حين أنظر إلى الوراء، لم أمشِ وحدي قط.',
    again_self_1: 'أمام أريحا الغد أيضًا، سأمشي كما اليوم.', again_self_2: 'ومع ذلك، لأنك تحبّ. أمضي من جديد.',
  },
},
};
const LANG = (() => {
  const ok = (l) => LANGS.some((x) => x[0] === l), q = qs.get('lang'); if (q && ok(q)) return q;
  const s = load('jericho:lang'); if (s && ok(s)) return s;
  const n = (navigator.language || 'ko').toLowerCase(), c = n.startsWith('fil') ? 'tl' : n.slice(0, 2); return ok(c) ? c : 'en';
})();
STR.title = '그럼에도,<br />사랑하시기에';
if (LANG !== 'ko') {
  const L = I18N[LANG];
  for (const k in L) {
    if (k === 'stages') L.stages.forEach((s, i) => { STR.stages[i + 1] = { ...STR.stages[i + 1], name: s[0], goal: i === 3 && !COARSE ? L.goal4k : s[1] }; });
    else if (k === 'fears') L.fears.forEach((f, i) => Object.assign(FEARS[i], { label: f[0], msg: f[1], ref: f[2] }));
    else if (k === 'titleCard') STR.cardTitle = L.titleCard;
    else if (k === 'goal4k') continue;
    else if (L[k] && typeof L[k] === 'object' && !Array.isArray(L[k]) && STR[k]) Object.assign(STR[k], L[k]);
    else STR[k] = L[k];
  }
}
if (LANG !== 'ko') STR.survey = { open: 'Take the short survey', h: 'A moment, please', p: 'Answers are anonymous. We never ask your name or contact. They help us make the exhibition better.',
  q: ['Overall, how satisfied were you?', 'Did facing your fear bring comfort or meaning?', 'Were walking and tapping easy?', 'Would you recommend it to others?'],
  lo: 'Not at all', hi: 'Very much', ph: 'One line about it (optional)', send: 'Send', skip: 'Later', done: 'Thank you. Your answer has arrived.', fail: 'Could not send right now. Please try again in a moment.' };
document.documentElement.lang = LANG; if (LANG === 'ar' || LANG === 'ur') document.documentElement.dir = 'rtl'; document.body.classList.add('lang-' + LANG);
document.querySelectorAll('#title h1, #end h1').forEach((h) => { h.innerHTML = STR.title; });
{ // the language row on the title page: plain words, the current one in gold
  const row = document.getElementById('langRow');
  if (row) { // one word for the language in use; the others open beneath it when it is tapped
    const now = document.createElement('button'); now.type = 'button'; now.id = 'langNow'; now.textContent = (LANGS.find((l) => l[0] === LANG) || LANGS[0])[1];
    const ic = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); ic.setAttribute('viewBox', '0 0 24 24'); ic.setAttribute('width', '13'); ic.setAttribute('height', '13'); ic.innerHTML = '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 6h-3a15.7 15.7 0 0 0-1.4-3.6A8 8 0 0 1 18.9 8ZM12 4.1c.8 1.1 1.5 2.4 1.9 3.9h-3.8c.4-1.5 1.1-2.8 1.9-3.9ZM4.3 14a8.2 8.2 0 0 1 0-4h3.4a16.5 16.5 0 0 0 0 4H4.3Zm.8 2h3a15.7 15.7 0 0 0 1.4 3.6A8 8 0 0 1 5.1 16Zm3-8h-3a8 8 0 0 1 4.4-3.6A15.7 15.7 0 0 0 8.1 8ZM12 19.9c-.8-1.1-1.5-2.4-1.9-3.9h3.8c-.4 1.5-1.1 2.8-1.9 3.9Zm2.3-5.9H9.7a14.7 14.7 0 0 1 0-4h4.6a14.7 14.7 0 0 1 0 4Zm.2 5.6c.6-1.1 1.1-2.3 1.4-3.6h3a8 8 0 0 1-4.4 3.6Zm1.8-5.6a16.5 16.5 0 0 0 0-4h3.4a8.2 8.2 0 0 1 0 4h-3.4Z" fill="currentColor"/>'; now.prepend(ic);
    const list = document.createElement('div'); list.id = 'langList'; list.hidden = true;
    now.addEventListener('click', () => { list.hidden = !list.hidden; });
    row.append(now, list);
  }
  if (row) for (const [code, name] of LANGS) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.lang = code; if (code === LANG) b.className = 'on';
    b.addEventListener('click', () => { store('jericho:lang', code); const u = new URL(location.href); u.searchParams.delete('lang'); location.replace(u.toString()); });
    document.getElementById('langList').append(b);
  }
}

// ── terrain: one height field for the ground mesh and everything standing on it ──
const TER = { n: 210, cell: 1.6, x0: -168, z0: CFG.wz - 168 }; // a 336 m square centred on the middle of the world
const RIV = { z0: 48.2, z1: 67.8, slope: 3.2, bar: 0.95, deep: 1.95, level: -1.3 }; // the dry bar you cross lies higher than the pools left on either side
function hash2(ix, iz) { let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz), c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const riverBend = (x) => { const k = smooth((Math.abs(x) - 9) / 22); return [k * (Math.sin(x * 0.036 + 0.6) * 1.5 + Math.sin(x * 0.083 + 2.1) * 0.7), k * (Math.sin(x * 0.031 - 1.2) * 1.6 + Math.sin(x * 0.097 + 0.3) * 0.6)]; }; // each bank wanders in its own way; where you cross, the river runs straight
const riverMask = (z, x = 0) => { const b = riverBend(x); return smooth((z - RIV.z0 - b[0]) / RIV.slope) * smooth((RIV.z1 + b[1] - z) / RIV.slope); };
function terrainH(x, z) {
  const dC = Math.hypot(x - CFG.cx, z - CFG.cz), dW = Math.hypot(x, z - CFG.wz), dR = Math.abs(z - 58);
  const flat = smooth((dC - (CFG.wallR + 6.8)) / 6.5);                              // the fortress stands on a level pad
  const camp = 0.3 + 0.7 * smooth((Math.hypot(x - 2, z - 92) - 20) / 12); // the camp is pitched on calmer ground
  const road = 0.5 + 0.5 * smooth((Math.abs(x) - 5) / 14);           // the trodden way is gentler than the open sand
  const micro = vnoise(x * 0.11 + 7.3, z * 0.11 - 2.1) * 0.6 + vnoise(x * 0.19 - 11, z * 0.19 + 5.5) * 0.4;
  const meso = vnoise(x * 0.034 + 3.7, z * 0.034 + 9.2);
  const dune = vnoise(x * 0.018 - 4.2, z * 0.018 + 1.1) * 0.7 + vnoise(x * 0.041 + 8.8, z * 0.041 - 6.3) * 0.3;
  const far = smooth((dC - (CFG.beaconR + 10)) / 45) * smooth((dR - 11) / 16);
  let h = ((micro * 0.52 + meso * 1.15 * road * (0.45 + 0.55 * smooth((dR - 10) / 10))) + dune * far * road * 6.4) * camp * flat;
  const rm = riverMask(z, x); if (rm > 0) { const wob = (vnoise(z * 0.21 + (x > 0 ? 3.1 : 8.7), 1.7) - 0.5) * 3.2 + (vnoise(z * 0.63 + (x > 0 ? 5.3 : 1.9), 4.2) - 0.5) * 1.1; h = lerp(h, -RIV.bar - (RIV.deep - RIV.bar) * smooth((Math.abs(x) - 4.6 - Math.max(-0.9, wob)) / 6) + micro * 0.2, rm); } // the edge of the dry way wanders, so the water's line is never ruled straight
  return lerp(h, -5, smooth((dW - 134) / 22));                          // slips under the far dunes
}
{
  const s = TER.n + 1; TER.h = new Float32Array(s * s);
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) TER.h[j * s + i] = terrainH(TER.x0 + i * TER.cell, TER.z0 + j * TER.cell);
}
function groundY(x, z) { // the surface you stand on: the ground mesh, or the fallen gate lying on it
  const b = groundY0(x, z), r = WORLD.gateDown && WORLD.gateRect; if (!r || x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1) return b;
  const e = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z), k = Math.min(1, e / 0.25); return Math.max(b, b + (r.top - b) * k);
}
function groundY0(x, z) { // exactly the surface of the mesh below
  const fx = (x - TER.x0) / TER.cell, fz = (z - TER.z0) / TER.cell, n = TER.n;
  if (!(fx >= 0 && fz >= 0 && fx < n && fz < n)) return -5;
  const i = fx | 0, j = fz | 0, u = fx - i, v = fz - j, s = n + 1, a = TER.h[j * s + i], b = TER.h[j * s + i + 1], c = TER.h[(j + 1) * s + i], d = TER.h[(j + 1) * s + i + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
function lowY(x, z, r) { return Math.min(groundY(x, z), groundY(x + r, z), groundY(x - r, z), groundY(x, z + r), groundY(x, z - r)); }
// fire: a living flame drawn by a shader (tongues that lick upward and sway), glowing coals and charred sticks in the bowl, sparks, a thread of smoke and a warm pool of light on the ground
const FIRE = { t: { value: 0 }, px: { value: 300 }, list: [] };
const FIRE_NOISE = `
float fh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(fh(i), fh(i + vec2(1., 0.)), f.x), mix(fh(i + vec2(0., 1.)), fh(i + vec2(1., 1.)), f.x), f.y); }
float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < 4; i++) { s += a * fn(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return s; }`;
const FLAME_VS = `uniform vec2 uSize; varying vec2 vUv;
void main() {
  vUv = uv; vec3 c = (modelMatrix * vec4(0., 0., 0., 1.)).xyz; float sc = length(modelMatrix[0].xyz);
  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  r = normalize(vec3(r.x, 0., r.z) + vec3(1e-5, 0., 0.)); vec3 up = normalize(mix(vec3(0., 1., 0.), u, .3));
  gl_Position = projectionMatrix * viewMatrix * vec4(c + (r * position.x * uSize.x + up * position.y * uSize.y) * sc, 1.);
}`;
const FLAME_FS = `uniform float uT, uSeed; varying vec2 vUv;${FIRE_NOISE}
void main() {
  float y = vUv.y, x = (vUv.x - .5) * 2., t = uT + uSeed * 7.;
  float n1 = fbm(vec2(x * 1.3 + uSeed * 3., y * 2.2 - t * 1.9)), n2 = fbm(vec2(x * 3.1 - uSeed, y * 4.4 - t * 3.3));
  x += (n1 - .5) * 1.1 * y * y + sin(t * 2.3 + y * 3.) * .06 * y;
  float w = .92 * pow(max(1. - y, 0.), .7) * (.72 + .28 * smoothstep(0., .25, y));
  float I = 1. - abs(x) / max(w, .001); I += (n2 - .5) * 1.25 * (.25 + y) - y * .3; I *= smoothstep(0., .07, y);
  if (I < -.3) discard;
  float a = smoothstep(0., .22, I);
  vec3 c = mix(vec3(.62, .1, .02), vec3(1., .45, .07), smoothstep(.05, .38, I));
  c = mix(c, vec3(1., .78, .3), smoothstep(.38, .66, I)); c = mix(c, vec3(1., .96, .82), smoothstep(.68, .95, I) * (1. - y * .6));
  float glow = smoothstep(-.3, .05, I) * (1. - a) * .5;
  gl_FragColor = vec4(c * a + vec3(1., .42, .1) * glow, a * .94);
}`;
const COAL_FS = `uniform float uT, uSeed; varying vec2 vP;${FIRE_NOISE}
void main() {
  float n = fbm(vP * 7. + vec2(uSeed * 5., 0.)), f = fbm(vP * 3. + vec2(uT * .5, -uT * .35)), r = length(vP);
  float hot = smoothstep(.42, .78, n * .7 + f * .6);
  vec3 ember = mix(vec3(.5, .07, .01), vec3(1., .58, .14), hot) * (.65 + .6 * f);
  gl_FragColor = vec4(mix(ember, vec3(.12, .095, .08), clamp(smoothstep(.55, 1., r) * .8 + (1. - hot) * .4, 0., 1.)), 1.);
}`;
const EMBER_VS = `uniform float uT, uH, uPx; attribute vec3 seed; varying float vA;
void main() {
  float life = fract(uT * (.32 + seed.x * .3) + seed.y);
  vec3 p = vec3((seed.z - .5) * .5, 0., (seed.x - .5) * .5) * (1. - life * .3);
  p.x += sin(uT * 2. + seed.y * 20.) * .3 * life; p.z += cos(uT * 1.7 + seed.z * 20.) * .3 * life; p.y = life * uH * (1.1 + seed.z);
  vec4 mv = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
  gl_PointSize = uPx * (1. + seed.x) / -mv.z; vA = (1. - life) * smoothstep(0., .08, life);
}`;
const EMBER_FS = `varying float vA; void main() { float d = length(gl_PointCoord - .5); if (d > .5) discard; gl_FragColor = vec4(vec3(1., .55, .16) * vA * (1. - d * 2.), 1.); }`;
let FIRE_TEX = null;
function fireTex() { if (!FIRE_TEX) FIRE_TEX = { soft: alphaTex(64, (u, v) => Math.pow(Math.max(0, 1 - Math.hypot(u, v)), 2)), puff: alphaTex(64, (u, v) => { const d = Math.hypot(u, v); return Math.max(0, 1 - d) * (0.75 + 0.25 * Math.sin(u * 7 + v * 5) * Math.cos(v * 6 - u * 3)) * Math.max(0, 1 - d * d); }) }; return FIRE_TEX; }
function makeFire(x, y, z, o = {}) { // y: the floor of the fire (top of the coals). o: h flame height, w width, coal radius, pool radius on the ground (gy), embers, smoke, wall
  const T = fireTex(), g = new THREE.Group(), seed = Math.random() * 10, h = o.h || 1.2, w = o.w || 0.9; g.position.set(x, y, z);
  const fl = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({ uniforms: { uT: FIRE.t, uSeed: { value: seed }, uSize: { value: new THREE.Vector2(w, h) } }, vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, premultipliedAlpha: true }));
  fl.position.y = -0.06; fl.frustumCulled = false; fl.renderOrder = 4; g.add(fl);
  const fl2 = new THREE.Mesh(fl.geometry, fl.material.clone()); fl2.material.uniforms.uT = FIRE.t; fl2.material.uniforms.uSeed = { value: seed + 3.7 }; fl2.material.uniforms.uSize = { value: new THREE.Vector2(w * 0.7, h * 0.78) }; fl2.position.set(w * 0.12, -0.06, 0.05); fl2.frustumCulled = false; fl2.renderOrder = 5; g.add(fl2); // a second, smaller tongue so the fire is never one flat shape
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.soft, color: 0xff8a3a, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true, opacity: 0.32 })); halo.position.y = h * 0.42; halo.scale.setScalar(w * 3); halo.renderOrder = 3; g.add(halo);
  if (o.coal) {
    const cm = new THREE.ShaderMaterial({ uniforms: { uT: FIRE.t, uSeed: { value: seed } }, vertexShader: 'varying vec2 vP; void main() { vP = position.xy / ' + o.coal.toFixed(3) + '; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: COAL_FS });
    const coal = new THREE.Mesh(new THREE.CircleGeometry(o.coal, 22), cm); coal.rotation.x = -Math.PI / 2; coal.position.y = -0.05; g.add(coal);
    const wood = new THREE.MeshStandardMaterial({ color: 0x17100b, roughness: 1, emissive: 0x2a0800, emissiveIntensity: 0.5 }), len = o.coal * 1.05, up = new THREE.Vector3(0, 1, 0), d = new THREE.Vector3(); // charred sticks leaning in toward the heart of the fire
    for (let i = 0; i < (o.sticks ?? 5); i++) { const a = (i * TAU) / 5 + seed + Math.random() * 0.4, t = 0.32 + Math.random() * 0.2, r0 = o.coal * 0.82, st = new THREE.Mesh(new THREE.CylinderGeometry(0.022 + Math.random() * 0.012, 0.034, len, 5), wood);
      d.set(-Math.cos(a) * Math.cos(t), Math.sin(t), -Math.sin(a) * Math.cos(t)); st.quaternion.setFromUnitVectors(up, d); st.position.set(Math.cos(a) * r0 + d.x * len * 0.5, -0.07 + d.y * len * 0.5, Math.sin(a) * r0 + d.z * len * 0.5); g.add(st); }
  }
  if (o.pool) { const pl = new THREE.Mesh(new THREE.CircleGeometry(o.pool, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: T.soft, color: 0xff7a2a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.2 })); pl.position.y = (o.gy ?? y) - y + 0.05; pl.renderOrder = 2; g.add(pl); g.userData.pool = pl; }
  if (o.embers) { const n = o.embers, sd = new Float32Array(n * 3); for (let i = 0; i < n * 3; i++) sd[i] = Math.random(); const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3)); eg.setAttribute('seed', new THREE.Float32BufferAttribute(sd, 3));
    const em = new THREE.Points(eg, new THREE.ShaderMaterial({ uniforms: { uT: FIRE.t, uH: { value: h * 1.6 }, uPx: FIRE.px }, vertexShader: EMBER_VS, fragmentShader: EMBER_FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); em.frustumCulled = false; em.position.y = h * 0.25; g.add(em); }
  g.userData.smoke = []; for (let i = 0; i < (o.smoke || 0); i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.puff, color: 0x5e5650, depthWrite: false, transparent: true, opacity: 0 })); s.userData.p = i / o.smoke; s.userData.r = Math.random() * TAU; g.add(s); g.userData.smoke.push(s); }
  Object.assign(g.userData, { s: 1, h, w, halo, seed, wall: !!o.wall }); FIRE.list.push(g); return g;
}
function updateFires(dt) {
  FIRE.t.value = G.now; FIRE.px.value = (renderer.domElement.height * 0.5) / Math.tan(((camera.fov || 50) * Math.PI) / 360) * 0.03;
  for (const g of FIRE.list) {
    if (!g.visible) continue; const u = g.userData, fk = 0.9 + 0.12 * Math.sin(G.now * 11 + u.seed) + 0.06 * Math.sin(G.now * 27 + u.seed * 2);
    u.halo.material.opacity = 0.3 * fk; u.halo.scale.setScalar(u.w * 3 * (0.94 + 0.08 * fk)); if (u.pool) u.pool.material.opacity = 0.17 * fk;
    for (const s of u.smoke) { const p = (s.userData.p = (s.userData.p + dt * 0.09) % 1); s.position.set(Math.sin(s.userData.r + p * 2.2) * 0.35 * p + p * 0.9, u.h * 0.8 + p * 3.6, Math.cos(s.userData.r + p * 1.7) * 0.3 * p); s.scale.setScalar(u.w * (0.55 + p * 2.4)); s.material.opacity = 0.2 * Math.sin(Math.PI * p) * Math.min(1, p * 5); s.material.rotation = s.userData.r + p; }
  }
}

// ── ground, far dunes, sky ─────────────────────────────────────────────────
{
  const n = TER.n, s = n + 1, pos = new Float32Array(s * s * 3), uv = new Float32Array(s * s * 2), idx = new Uint16Array(n * n * 6);
  for (let j = 0, k = 0; j < s; j++) for (let i = 0; i < s; i++, k++) { const x = TER.x0 + i * TER.cell, z = TER.z0 + j * TER.cell; pos[k * 3] = x; pos[k * 3 + 1] = TER.h[k]; pos[k * 3 + 2] = z; uv[k * 2] = x / 6.33; uv[k * 2 + 1] = z / 6.33; }
  for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * s + i, b = a + 1, c = a + s, d = c + 1; idx[q++] = a; idx[q++] = c; idx[q++] = b; idx[q++] = b; idx[q++] = c; idx[q++] = d; }
  const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); tg.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); tg.setIndex(new THREE.BufferAttribute(idx, 1)); tg.computeVertexNormals();
  const sandN = texLoader.load('/assets/tex/sand_n.jpg'); sandN.wrapS = sandN.wrapT = THREE.RepeatWrapping;
  const pathT = tex('path', [1, 1]);
  const groundMat = new THREE.MeshStandardMaterial({ map: tex('sand', [1, 1]), normalMap: sandN, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 1, metalness: 0 });
  groundMat.onBeforeCompile = (sh) => { // slow colour drift, the trodden ways, and the wet river bed — all painted into the sand
    sh.uniforms.pathMap = { value: pathT };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nuniform sampler2D pathMap;\nfloat gPath = 0.0;\nfloat gWet = 0.0;')
      .replace('#include <map_fragment>', [
        '#include <map_fragment>',
        'float mv = sin(vWp.x * 0.043 + 1.7) * sin(vWp.z * 0.037) + 0.6 * sin(vWp.x * 0.011 - vWp.z * 0.017 + 0.5) + 0.35 * sin(vWp.x * 0.19 + vWp.z * 0.23);',
        'diffuseColor.rgb *= 0.9 + 0.085 * mv;',
        'float wob = 0.55 * sin(vWp.x * 0.61 + vWp.z * 0.27) + 0.45 * sin(vWp.z * 0.83 - vWp.x * 0.33 + 1.9);',
        'float road = (1.0 - smoothstep(1.3, 3.3, abs(vWp.x) + wob * 0.6)) * step(' + (CFG.endZ - 10).toFixed(1) + ', vWp.z) * step(vWp.z, 106.0);',
        `float ringD = abs(length(vWp.xz - vec2(${CFG.cx.toFixed(1)}, ${CFG.cz.toFixed(1)})) - ${CFG.beaconR.toFixed(1)});`,
        'float ring = 1.0 - smoothstep(1.2, 3.1, ringD + wob * 0.55);',
        'gPath = max(road, ring);',
        'gWet = 1.0 - smoothstep(-0.8, -0.1, vWp.y);',
        'vec3 pcol = texture2D(pathMap, vWp.xz * 0.21).rgb;',
        'diffuseColor.rgb = mix(diffuseColor.rgb, pcol * vec3(1.6, 1.47, 1.28), gPath * 0.55 * (1.0 - gWet));',
        // mottled, not bleached: damp silt, darker grit and pale salt in uneven patches at several sizes, and fine speckle
        'vec2 bq = vWp.xz;',
        'float b1 = sin(bq.x * 0.31 + sin(bq.y * 0.23) * 2.1) * sin(bq.y * 0.27 + sin(bq.x * 0.19) * 1.7);',
        'float b2 = sin(bq.x * 0.93 + bq.y * 0.41 + sin(bq.y * 0.7) * 1.3) * sin(bq.y * 1.07 - bq.x * 0.37);',
        'float b3 = fract(sin(dot(floor(bq * 6.0), vec2(12.9898, 78.233))) * 43758.5453);',
        'float b0 = sin(bq.x * 0.083 + sin(bq.y * 0.061) * 2.3) * sin(bq.y * 0.071 - bq.x * 0.029 + 1.1);',
        'float blot = smoothstep(0.0, 0.8, 0.45 * b0 + 0.35 * b1 + 0.25 * b2);',
        'float pale = smoothstep(0.55, 0.95, -0.55 * b1 + 0.45 * b2);',
        'vec3 mott = diffuseColor.rgb * mix(vec3(0.97, 0.95, 0.92), vec3(0.66, 0.6, 0.52), blot);',
        'mott = mix(mott, mott * vec3(1.05, 1.04, 1.0), pale * 0.35);',
        'mott *= 0.9 + 0.14 * b3;',
        'diffuseColor.rgb = mix(diffuseColor.rgb, mott, 1.0 - gWet * 0.6);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, pcol * vec3(0.8, 0.74, 0.66), gWet * 0.92);',
      ].join('\n'))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.4, gWet);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, gPath * 0.5));');
  };
  const ground = new THREE.Mesh(tg, groundMat); ground.receiveShadow = true; ground.frustumCulled = false; scene.add(ground);
  const under = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), new THREE.MeshStandardMaterial({ map: tex('sand', [140, 140]), roughness: 1, metalness: 0, color: 0xd9cbb0 }));
  under.rotation.x = -Math.PI / 2; under.position.set(0, -5.3, CFG.wz); scene.add(under);
  const seg = 120, rings = [128, 150, 174, 202], hs = [0, 0.8, 1.3, 0.5], dp = [], du = [], di = [];
  for (let r = 0; r < rings.length; r++) for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * TAU, nn = (Math.sin(a * 3 + 1.3) * 0.5 + Math.sin(a * 7 + 0.4) * 0.3 + Math.sin(a * 13 + 2.1) * 0.2) * 0.5 + 0.5;
    dp.push(Math.sin(a) * rings[r], hs[r] * (4 + nn * 15) - 0.4, CFG.wz + Math.cos(a) * rings[r]); du.push((i / seg) * 46, r * 4);
  }
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < seg; i++) { const a = r * (seg + 1) + i, b = a + 1, c = a + seg + 1, d = c + 1; di.push(a, c, b, b, c, d); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setAttribute('uv', new THREE.Float32BufferAttribute(du, 2)); dg.setIndex(di); dg.computeVertexNormals();
  scene.add(new THREE.Mesh(dg, new THREE.MeshStandardMaterial({ map: tex('sand', [1, 1]), roughness: 1, metalness: 0, color: 0xe2d2b0, side: THREE.DoubleSide })));
  WORLD.ridges = [];
  for (const [rad, hMin, hMax, seed] of [[300, 26, 74, 3.1], [232, 14, 46, 7.7]]) {
    const rp = [], ri = [], nr = 150;
    for (let i = 0; i <= nr; i++) { const a = (i / nr) * TAU, k = Math.abs(Math.sin(a * 2.5 + seed)) * 0.5 + Math.abs(Math.sin(a * 6.3 + seed * 2)) * 0.3 + Math.abs(Math.sin(a * 17 + seed * 3)) * 0.2; rp.push(Math.sin(a) * rad, -6, CFG.wz + Math.cos(a) * rad, Math.sin(a) * rad, hMin + k * (hMax - hMin), CFG.wz + Math.cos(a) * rad); if (i < nr) { const v = i * 2; ri.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); } }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setIndex(ri);
    const rmat = new THREE.MeshBasicMaterial({ color: 0x777777, side: THREE.DoubleSide, fog: false }), haze = { value: new THREE.Color(0x8d8a86) }, top = hMax;
    rmat.onBeforeCompile = (sh) => {
      sh.uniforms.haze = haze;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vRh; varying vec2 vRp;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvRh = clamp((position.y + 6.0) / ${top.toFixed(1)}, 0.0, 1.0); vRp = position.xz;`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 haze; varying float vRh; varying vec2 vRp;')
        .replace('#include <opaque_fragment>', `float rn = fract(sin(dot(floor(vRp * 0.06), vec2(12.9898, 78.233))) * 43758.5453);\nfloat rn2 = fract(sin(dot(floor(vRp * 0.21 + vec2(vRh * 9.0, 0.0)), vec2(39.3468, 11.135))) * 24634.6345);\noutgoingLight *= (0.86 + 0.12 * rn + 0.08 * rn2) * mix(0.9, 1.0, vRh);\noutgoingLight = mix(haze * 0.97, outgoingLight, smoothstep(0.0, 0.7, vRh) * 0.5 + 0.25);\n#include <opaque_fragment>`);
    };
    const m = new THREE.Mesh(rg, rmat); m.userData.haze = haze; m.userData.near = rad < 260; m.renderOrder = -9; scene.add(m); WORLD.ridges.push(m);
  }
  const makeSky = (name, opaque) => {
    const t = tex(name); t.wrapS = THREE.MirroredRepeatWrapping; t.repeat.x = 2;
    const m = new THREE.Mesh(new THREE.CylinderGeometry(520, 520, 600, 48, 1, true), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false, transparent: !opaque }));
    m.position.y = 274; m.renderOrder = opaque ? -11 : -10; m.frustumCulled = false; scene.add(m); return m;
  };
  WORLD.skyFear = makeSky('sky_fear', true); WORLD.skyHope = makeSky('sky_hope', false);
  WORLD.skyHope.material.opacity = 0; WORLD.skyHope.rotation.y = 1.19;
}

// ── the Jordan, stopped: a dry gravel bar across the bed, still pools lying lower on both sides ──
// The water knows how deep it is (from the terrain), so it thins to clear over the sand at its edges, darkens where the
// bed drops away, mirrors the sky at a low angle and carries small ripples that catch the sun.
{
  const rnd = rng(77), waves = [], size = 256, nd = new Uint8Array(size * size * 4); // a tiling map of ripple slopes: whole wave numbers only, so it repeats without a seam
  for (let i = 0; i < 24; i++) { const k = 1 + Math.floor(rnd() * rnd() * 15), a = rnd() * TAU; let kx = Math.round(Math.cos(a) * k), kz = Math.round(Math.sin(a) * k); if (!kx && !kz) kx = 1; waves.push([kx, kz, rnd() * TAU, 1 / Math.pow(Math.hypot(kx, kz), 1.1)]); }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const u = i / size, v = j / size; let dx = 0, dz = 0;
    for (const [kx, kz, ph, amp] of waves) { const c = Math.cos(TAU * (kx * u + kz * v) + ph) * amp; dx += c * kx; dz += c * kz; }
    const nx = -dx * 0.15, nz = -dz * 0.15, l = Math.hypot(nx, 1, nz), o = (j * size + i) * 4;
    nd[o] = (nx / l * 0.5 + 0.5) * 255; nd[o + 1] = (nz / l * 0.5 + 0.5) * 255; nd[o + 2] = (1 / l) * 255; nd[o + 3] = 255;
  }
  const nmap = new THREE.DataTexture(nd, size, size, THREE.RGBAFormat); nmap.wrapS = nmap.wrapT = THREE.RepeatWrapping; nmap.magFilter = THREE.LinearFilter; nmap.minFilter = THREE.LinearMipmapLinearFilter; nmap.generateMipmaps = true; nmap.needsUpdate = true;
  const ts = TER.n + 1, dd = new Uint8Array(ts * ts * 4); // how far the bed lies under the surface, one sample per terrain vertex
  for (let i = 0; i < ts * ts; i++) { dd[i * 4] = clamp((RIV.level - TER.h[i] + 0.25) / 1.25, 0, 1) * 255; dd[i * 4 + 3] = 255; }
  const dmap = new THREE.DataTexture(dd, ts, ts, THREE.RGBAFormat); dmap.magFilter = dmap.minFilter = THREE.LinearFilter; dmap.needsUpdate = true;
  const waterMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { t: { value: 0 }, glint: { value: 0.4 }, cA: { value: MOOD.wA1.clone() }, cB: { value: MOOD.wB1.clone() }, cHor: { value: MOOD.fogA.clone() }, cZen: { value: MOOD.hemiSkyA.clone() }, cSun: { value: MOOD.sunA.clone() }, sunDir: { value: MOOD.dirA.clone() },
      ter: { value: new THREE.Vector4(TER.x0, TER.z0, 1 / TER.cell, 1 / ts) }, nmap: { value: null }, dmap: { value: null } }]),
    fog: true, transparent: true, depthWrite: false,
    vertexShader: ['#include <common>', '#include <fog_pars_vertex>', 'varying vec3 vWp;', 'void main() {', '  vec4 wp = modelMatrix * vec4(position, 1.0);', '  vWp = wp.xyz;', '  vec4 mvPosition = viewMatrix * wp;', '  gl_Position = projectionMatrix * mvPosition;', '  #include <fog_vertex>', '}'].join('\n'),
    fragmentShader: ['#include <common>', '#include <fog_pars_fragment>', 'uniform float t, glint;', 'uniform vec3 cA, cB, cHor, cZen, cSun, sunDir;', 'uniform vec4 ter;', 'uniform sampler2D nmap, dmap;', 'varying vec3 vWp;', 'void main() {',
      '  vec2 p = vWp.xz;',
      '  float depth = texture2D(dmap, ((p - ter.xy) * ter.z + 0.5) * ter.w).r * 1.25 - 0.25;',
      '  if (depth < -0.03) discard;',
      '  vec2 n1 = texture2D(nmap, p * 0.043 + vec2(t * 0.010, t * 0.006)).xy * 2.0 - 1.0;',
      '  vec2 n2 = texture2D(nmap, p * 0.127 + vec2(-t * 0.017, t * 0.011)).xy * 2.0 - 1.0;',
      '  vec2 n3 = texture2D(nmap, p * 0.37 + vec2(t * 0.021, -t * 0.024)).xy * 2.0 - 1.0;',
      '  float calm = smoothstep(0.0, 0.3, depth);', // the ripples die away in the shallows
      '  vec2 nn = (n1 * 0.9 + n2 * 0.6 + n3 * 0.34) * (0.3 + 0.7 * calm);',
      '  vec3 n = normalize(vec3(nn.x * 0.5, 1.0, nn.y * 0.5));',
      '  vec3 V = normalize(cameraPosition - vWp);',
      '  float fres = 0.03 + 0.97 * pow(clamp(1.0 - dot(n, V), 0.0, 1.0), 5.0);',
      '  float dk = 1.0 - exp(-max(depth, 0.0) * 4.2);',
      '  vec3 body = mix(cB, cA, dk);',
      '  vec3 R = reflect(-V, n); R.y = abs(R.y);',
      '  vec3 sky = mix(cHor, cZen, pow(clamp(R.y, 0.0, 1.0), 0.6));',
      '  float sd = max(dot(R, sunDir), 0.0);',
      '  vec3 col = mix(body, sky, fres * 0.88) + cSun * (pow(sd, 240.0) * 1.5 + pow(sd, 16.0) * 0.06) * glint;',
      '  float lip = 1.0 - smoothstep(0.0, 0.09, depth);', // a pale rim where the water thins out over the sand
      '  col = mix(col, cHor * 1.06 + 0.04, lip * 0.3 * texture2D(nmap, p * 0.55 + t * 0.008).z);',
      '  float alpha = smoothstep(-0.03, 0.05, depth) * mix(0.4, 0.97, max(dk, fres));',
      '  gl_FragColor = vec4(col, alpha);', '  #include <tonemapping_fragment>', '  #include <colorspace_fragment>', '  #include <fog_fragment>', '}'].join('\n'),
  });
  waterMat.uniforms.nmap.value = nmap; waterMat.uniforms.dmap.value = dmap;
  WORLD.waterU = waterMat.uniforms;
  const w = new THREE.Mesh(new THREE.PlaneGeometry(880, RIV.z1 - RIV.z0 + 8), waterMat);
  w.rotation.x = -Math.PI / 2; w.position.set(0, RIV.level, (RIV.z0 + RIV.z1) / 2); w.renderOrder = 1; scene.add(w);
}

// ── the fortress of Jericho: an octagon of blocks, towers, buttresses, a gatehouse ──
const W = { n: 0, active: false, t: 0, settled: false };
const GATE = { t: -1 };
let wall, wordPlane;
function setBlock(i) {
  dummy.position.set(W.px[i], W.py[i], W.pz[i]); dummy.rotation.set(W.rx[i], W.ry[i], W.rz[i]); dummy.scale.set(W.sx[i], W.sy[i], W.sz[i]);
  dummy.updateMatrix(); wall.setMatrixAt(i, dummy.matrix);
}
function planFall(i) { // steer each block so the two roads and the plaza stay walkable
  const g = -CFG.gravity, h = Math.max(W.py[i] - W.rest[i], 0), tAir = (W.vy[i] + Math.sqrt(W.vy[i] * W.vy[i] + 2 * g * h)) / g;
  let lx = W.px[i] + W.vx[i] * tAir, lz = W.pz[i] + W.vz[i] * tAir;
  const dx = lx - CFG.cx, dz = lz - CFG.cz, rad = Math.hypot(dx, dz);
  if (Math.abs(dx) < 5.2 && Math.abs(dz) > 5 && Math.abs(dz) < CFG.wallR + 22) lx = CFG.cx + (dx >= 0 ? 1 : -1) * (5.8 + R() * 3.2);
  else if (rad < 10.5) { const k = (11.2 + R() * 3) / (rad || 1); lx = CFG.cx + dx * k; lz = CFG.cz + dz * k; }
  W.vx[i] = (lx - W.px[i]) / tAir; W.vz[i] = (lz - W.pz[i]) / tAir; W.lx[i] = lx; W.lz[i] = lz; W.rest[i] += Math.max(0, groundY(lx, lz));
}
{
  const SIDE = 2 * CFG.wallR * Math.tan(Math.PI / 8), COLS = 9, bw = SIDE / COLS, ROWS = 13, TOWER = 18, GROWS = 7, GT = 20, BD = CFG.blockD;
  const specs = []; // x, z, rotY, row, sx, sy, sz, outX, outZ, outSpeed
  for (let f = 0; f < 8; f++) {
    const phi = f * (Math.PI / 4), nx = Math.sin(phi), nz = Math.cos(phi), tx = Math.cos(phi), tz = -Math.sin(phi);
    const at = (off, rad) => [CFG.cx + nx * rad + tx * off * bw, CFG.cz + nz * rad + tz * off * bw];
    for (let r = 0; r <= ROWS; r++) for (let k = 0; k < COLS; k++) {
      const top = r === ROWS; if (top && k % 2) continue;
      let off = k - (COLS - 1) / 2 + (!top && r % 2 ? 0.5 : 0), sx = 1;
      if (f === 0 && r < GROWS && Math.abs(off) < 1.75) { if (Math.abs(off) <= 1.01) continue; off = Math.sign(off) * 1.75; sx = 0.5; }
      const cor = r === ROWS - 1, [x, z] = at(off, CFG.wallR + (cor ? 0.24 : 0)); // the last course steps out as a cornice
      specs.push([x, z, phi, r, sx, top ? 0.6 : 1, cor ? 1.18 : 1, nx, nz, 4.4]);
    }
    if (f !== 0) for (const off of [-2.5, 0, 2.5]) for (let r = 0; r <= 10; r++) { // buttresses give the long faces a rhythm
      const cap = r === 10, [x, z] = at(off, CFG.wallR + BD / 2 + (cap ? 0.36 : 0.6));
      specs.push([x, z, phi, r, 0.52, cap ? 0.5 : 1, cap ? 0.28 : 0.46, nx, nz, 3.4]);
    }
    if (f === 0) for (const side of [-1, 1]) for (let r = 0; r <= GT; r++) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { // the gatehouse
      const top = r === GT, hh = top ? 0.74 : 0.5, sc = top ? 0.5 : 1, [x, z] = at(side * 2.75 + a * hh, CFG.wallR + 0.6 * bw + b * hh * bw);
      specs.push([x, z, phi, r, sc, top ? 0.6 : 1, (sc * bw) / BD, nx, nz, 3]);
    }
    const psi = phi + Math.PI / 8, cr = CFG.wallR / Math.cos(Math.PI / 8) + 0.6, ox = Math.sin(psi), oz = Math.cos(psi), qx = Math.cos(psi), qz = -Math.sin(psi);
    for (let r = 0; r <= TOWER; r++) for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const top = r === TOWER, hh = top ? 0.74 : 0.5, sc = top ? 0.5 : 1;
      specs.push([CFG.cx + ox * (cr + b * hh * bw) + qx * a * hh * bw, CFG.cz + oz * (cr + b * hh * bw) + qz * a * hh * bw, psi, r, sc, top ? 0.6 : 1, (sc * bw) / BD, ox, oz, 3]);
    }
  }
  const n = specs.length; W.n = n;
  const stone = tex('stone2', [1.15, 0.8]), stoneN = texLoader.load('/assets/tex/stone2_n.jpg'); stoneN.wrapS = stoneN.wrapT = THREE.RepeatWrapping; stoneN.repeat.set(1.15, 0.8);
  stoneN.anisotropy = stone.anisotropy;
  const wallMat = new THREE.MeshStandardMaterial({ map: stone, normalMap: stoneN, normalScale: new THREE.Vector2(1.25, 1.25), roughness: 0.93, metalness: 0 });
  const HS = `vec3(${((bw + 0.05) / 2).toFixed(3)}, ${(CFG.blockH / 2).toFixed(3)}, ${(BD / 2).toFixed(3)})`;
  wallMat.onBeforeCompile = (sh) => { // each block its own patch of stone, chiselled edges, dark joints, dust toward the foot
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying float vWy;\nvarying vec2 vFace;\nvarying vec2 vWxz;\n' + GLSL_NOISE)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvFace = uv;\n#ifdef USE_INSTANCING\nfloat hI = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453);\nvec2 oI = vec2(hI, fract(hI * 31.7));\nvMapUv += oI; vNormalMapUv += oI;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>' + `
#ifdef USE_INSTANCING
{ // hand-dressed field stone: every block its own outline, rounded toward the faces, the wall's core left solid
  vec3 hs = HSV, c = transformed / hs, a = abs(c), sd = vec3(hI * 17.0, fract(hI * 3.7) * 29.0, fract(hI * 9.1) * 41.0);
  float face = smoothstep(0.35, 1.0, a.z);
  float corner = face * (a.x * a.y + 0.45 * (a.x + a.y));
  transformed.xy *= 1.0 - corner * (0.045 + 0.05 * fract(hI * 7.3));
  transformed.z *= 1.0 - a.x * a.y * (0.03 + 0.04 * fract(hI * 5.9));
  vec3 q = transformed * 0.85 + sd;
  vec3 nz = vec3(vnoise(q), vnoise(q + 7.1), vnoise(q * 1.9 + 13.3)) - 0.5;
  transformed += nz * vec3(0.32, 0.24, 0.22) * (0.25 + 0.75 * face);
  transformed.x *= 1.0 + (fract(hI * 3.1) - 0.5) * 0.14 * c.y * face;
}
#endif`.replace('HSV', HS) + '\nvec4 wq = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwq = instanceMatrix * wq;\n#endif\nvWy = (modelMatrix * wq).y;\nvWxz = (modelMatrix * wq).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vWy;\nvarying vec2 vFace;\nvarying vec2 vWxz;\nfloat gh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat gn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1.0, 0.0)), f.x), mix(gh(i + vec2(0.0, 1.0)), gh(i + vec2(1.0, 1.0)), f.x), f.y); }')
      .replace('#include <map_fragment>', [
        '#include <map_fragment>',
        // Bronze Age build: dressed stone for the lowest courses, sun-dried mud brick above. No drawn joints or edge lines.
        'float mudW = smoothstep(5.4, 6.6, vWy);',
        'vec2 bq = vec2(vFace.x * 7.0 + 0.5 * step(0.5, fract(vFace.y * 3.0)), vFace.y * 6.0);',
        'vec2 bf = fract(bq); float bed = smoothstep(0.0, 0.09, min(bf.y, 1.0 - bf.y)) * smoothstep(0.0, 0.05, min(bf.x, 1.0 - bf.x));',
        'float bn = fract(sin(dot(floor(bq), vec2(12.9898, 78.233))) * 43758.5453);',
        'vec3 mud = vec3(0.74, 0.58, 0.42) * (0.88 + 0.16 * bn) * mix(0.93, 1.0, bed);',
        'diffuseColor.rgb = mix(diffuseColor.rgb, mud * (0.78 + 0.3 * diffuseColor.g), mudW * 0.82);',
        'diffuseColor.rgb *= mix(0.62, 1.04, smoothstep(0.0, 9.0, vWy));',
        // centuries of weather: rain runoff streaks under every course, grime and soot in patches, salt bloom from the salty ground at the foot, pitting and wind-scoured mud brick
        '{ float u = atan(vWxz.x - ' + CFG.cx.toFixed(1) + ', vWxz.y - (' + CFG.cz.toFixed(1) + ')) * ' + CFG.wallR.toFixed(1) + ';',
        '  float streak = pow(gn(vec2(u * 2.6, vWy * 0.22)), 3.0) * smoothstep(0.15, 0.9, gn(vec2(u * 0.45, 3.1))) * (0.55 + 0.45 * fract(vWy / ' + CFG.blockH.toFixed(2) + '));',
        '  float grime = smoothstep(0.45, 0.85, gn(vec2(u * 0.35, vWy * 0.35) + 7.7)) * 0.6 + smoothstep(0.55, 0.9, gn(vec2(u * 1.3, vWy * 1.1) + 2.3)) * 0.4;',
        '  float salt = smoothstep(0.5, 0.85, gn(vec2(u * 0.9, vWy * 1.6) + 11.0)) * smoothstep(2.6, 0.3, vWy);',
        '  float pits = smoothstep(0.62, 0.9, gn(vec2(u, vWy) * 9.0)) * 0.5 + smoothstep(0.7, 0.95, gn(vec2(u, vWy) * 23.0)) * 0.5;',
        '  vec3 c = diffuseColor.rgb;',
        '  c = mix(c, c * vec3(0.62, 0.58, 0.54), streak * 0.55);',
        '  c = mix(c, c * vec3(0.7, 0.64, 0.56), grime * 0.42);',
        '  c = mix(c, vec3(0.86, 0.84, 0.78), salt * 0.38);',
        '  c *= 1.0 - pits * 0.16;',
        '  c = mix(c, c * vec3(1.06, 1.03, 0.98), mudW * smoothstep(0.4, 0.8, gn(vec2(u * 0.7, vWy * 0.5) + 5.0)) * 0.6);',
        '  diffuseColor.rgb = c; }',
      ].join('\n'))
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale;\nmapN.xy *= 1.0 - 0.6 * smoothstep(5.4, 6.6, vWy);'));
  };
  wall = new THREE.InstancedMesh(new THREE.BoxGeometry(bw + 0.05, CFG.blockH, BD, 5, 3, 3), wallMat, n);
  wall.frustumCulled = false; wall.castShadow = true; wall.receiveShadow = true;
  for (const k of ['px', 'py', 'pz', 'vx', 'vy', 'vz', 'rx', 'ry', 'rz', 'ax', 'ay', 'az', 'sx', 'sy', 'sz', 'delay', 'rest', 'lx', 'lz', 'rx0', 'rz0', 'rxT', 'rzT', 'py0', 'pyT', 'st']) W[k] = new Float32Array(n);
  W.state = new Uint8Array(n); W.bw = bw + 0.05; W.bd = BD;
  const col = new THREE.Color(), MUD = new THREE.Color();
  const STONES = [[0.9, 0.84, 0.72], [0.84, 0.76, 0.62], [0.93, 0.88, 0.78], [0.76, 0.72, 0.66], [0.86, 0.72, 0.55], [0.66, 0.6, 0.52], [0.74, 0.62, 0.5]]; // limestone, honey, chalk, grey, ochre, weathered, iron-stained
  specs.forEach(([x, z, ry, r, sx, sy, sz, ox, oz, spd], i) => {
    W.px[i] = x; W.pz[i] = z; W.ry[i] = ry; W.sx[i] = sx; W.sy[i] = sy; W.sz[i] = sz; W.py[i] = r * CFG.blockH + (CFG.blockH * sy) / 2;
    W.sx[i] *= 0.99 + R2() * 0.2; W.sy[i] *= 0.97 + R2() * 0.14; W.sz[i] *= 0.92 + R2() * 0.18; // no two stones cut alike
    W.rx[i] = (R2() - 0.5) * 0.05; W.rz[i] = (R2() - 0.5) * 0.06; W.ry[i] += (R2() - 0.5) * 0.06; W.py[i] += (R2() - 0.5) * 0.12;
    const sp = (1.2 + R() * spd) * (R() < 0.7 ? 1 : -0.55);
    W.vx[i] = ox * sp + (R() - 0.5) * 2; W.vz[i] = oz * sp + (R() - 0.5) * 2; W.vy[i] = R() * 3.5;
    W.ax[i] = (R() - 0.5) * 4; W.ay[i] = (R() - 0.5) * 2; W.az[i] = (R() - 0.5) * 4;
    W.delay[i] = (GT - r) * 0.085 + R() * 0.5 + (Math.abs(Math.atan2(x - CFG.cx, z - CFG.cz)) / Math.PI) * 1.7;
    W.rest[i] = 0.45 * sy + R() * R() * 2.4;
    planFall(i); setBlock(i);
    const v = 0.74 + R() * 0.26, w = (R() - 0.5) * 0.09; R2();
    const pc = STONES[Math.min(STONES.length - 1, (R2() * R2() * STONES.length * 1.6) | 0)], g = 0.84 + R2() * 0.26, mud = r >= 3 ? 0.7 : 0; // stone footing, mud brick above (the Bronze Age way of building)
    col.setRGB(pc[0] * g, pc[1] * g, pc[2] * g).lerp(MUD.setRGB(0.86 * g, 0.66 * g, 0.5 * g), mud * (0.6 + R2() * 0.4)); col.multiplyScalar(v / 0.87); col.r *= 1 + w; col.b *= 1 - w * 1.4; wall.setColorAt(i, col);
  });
  W.m0 = wall.instanceMatrix.array.slice(); scene.add(wall); /* the standing wall kept, for the horn game */
  // battered stone base: stays after the fall, open where the gatehouse stands and where the north road leaves
  const gp = [], gu = [], gi = []; let vi = 0;
  const arc = (a0, a1) => {
    const steps = Math.round((a1 - a0) / 0.045);
    for (let s = 0; s <= steps; s++) {
      const a = a0 + ((a1 - a0) * s) / steps, loc = ((((a + Math.PI / 8) % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4)) - Math.PI / 8, k = 1 / Math.cos(loc);
      const e = 1, rb = (CFG.wallR + 5.0) * k, rt = (CFG.wallR + 1.36) * k;
      gp.push(CFG.cx + Math.sin(a) * rt, 5.2, CFG.cz + Math.cos(a) * rt, CFG.cx + Math.sin(a) * rb, -0.05, CFG.cz + Math.cos(a) * rb); gu.push(a * 8.8, 1.6, a * 8.8, 0);
      if (s < steps) gi.push(vi, vi + 1, vi + 2, vi + 2, vi + 1, vi + 3); vi += 2;
    }
  };
  arc(0.36, Math.PI - 0.2); arc(Math.PI + 0.2, TAU - 0.36);
  for (const a of [0.36, Math.PI - 0.2, Math.PI + 0.2, TAU - 0.36]) { // close each open end with a solid face of stone, so it has depth instead of showing a thin sheet
    const loc = ((((a + Math.PI / 8) % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4)) - Math.PI / 8, k = 1 / Math.cos(loc), rt = (CFG.wallR + 1.36) * k, rb = (CFG.wallR + 5.0) * k, sx = Math.sin(a), sz = Math.cos(a);
    gp.push(CFG.cx + sx * (rt - 0.6), 5.2, CFG.cz + sz * (rt - 0.6), CFG.cx + sx * rb, -0.05, CFG.cz + sz * rb, CFG.cx + sx * (rt - 0.6), -0.05, CFG.cz + sz * (rt - 0.6)); gu.push(0, 1.6, 1.6, 0, 0, 0);
    gi.push(vi, vi + 1, vi + 2); vi += 3;
  }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); gg.setAttribute('uv', new THREE.Float32BufferAttribute(gu, 2)); gg.setIndex(gi); gg.computeVertexNormals();
  const glN = texLoader.load('/assets/tex/stone_n.jpg'); glN.wrapS = glN.wrapT = THREE.RepeatWrapping;
  const glacis = new THREE.Mesh(gg, new THREE.MeshStandardMaterial({ map: tex('stone', [1, 1]), normalMap: glN, roughness: 1, metalness: 0, color: 0xa39a8c, side: THREE.DoubleSide }));
  glacis.receiveShadow = true; scene.add(glacis); WORLD.glacis = glacis;
  const gw = bw * 3 + 0.3, gh = GROWS * CFG.blockH;
  WORLD.gatePivot = new THREE.Group(); WORLD.gatePivot.position.set(CFG.cx, 0.02, CFG.cz + CFG.wallR - 0.45);
  const gFace = new THREE.MeshStandardMaterial({ map: tex('gate'), roughness: 0.9, metalness: 0 }), gEdge = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.95, metalness: 0 });
  const gate = new THREE.Mesh(new THREE.BoxGeometry(gw, gh, 0.75), [gEdge, gEdge, gEdge, gEdge, gFace, gFace]);
  WORLD.gateRect = { x0: CFG.cx - gw / 2, x1: CFG.cx + gw / 2, z0: CFG.cz + CFG.wallR - 0.45, z1: CFG.cz + CFG.wallR - 0.45 + gh, top: 0.395 };
  gate.position.y = gh / 2; gate.castShadow = true; gate.receiveShadow = true; WORLD.gatePivot.add(gate); scene.add(WORLD.gatePivot);
  wordPlane = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 3.9), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  wordPlane.position.set(CFG.cx, gh + 5.2, CFG.cz + CFG.wallR + BD / 2 + 1.1); wordPlane.renderOrder = 3; wordPlane.visible = false; scene.add(wordPlane);
  // watch-fires: on the gatehouse towers, and two braziers before the gate
  WORLD.fires = []; WORLD.gateProps = new THREE.Group(); scene.add(WORLD.gateProps);
  const standMat = new THREE.MeshStandardMaterial({ map: tex('stone', [1, 1]), roughness: 1, metalness: 0, color: 0x8f8678 });
  const brazier = (bx, by, bz, k, wall) => { // a stone stand with a wide bowl; the fire sits in the bowl
    const g = makeFire(bx, by + 1.79 * k, bz, { h: 1.3 * k, w: 0.95 * k, coal: 0.66 * k, pool: wall ? 0 : 3.4, gy: by, embers: wall ? 22 : 18, smoke: wall ? 4 : 5, wall });
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.42 * k, 0.62 * k, 1.5 * k, 10), standMat); stand.position.y = -1.09 * k; stand.castShadow = true; g.add(stand);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.78 * k, 0.4 * k, 0.42 * k, 12, 1, true), standMat); bowl.material.side = THREE.DoubleSide; bowl.position.y = -0.17 * k; bowl.castShadow = true; g.add(bowl);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(0.42 * k, 12).rotateX(-Math.PI / 2), standMat); floor.position.y = -0.37 * k; g.add(floor);
    scene.add(g); WORLD.fires.push(g); if (!wall) WORLD.gateProps.add(g); return g;
  };
  for (const sd of [-1, 1]) {
    brazier(CFG.cx + sd * 2.75 * bw, GT * CFG.blockH, CFG.cz + CFG.wallR + 0.6 * bw, 1.25, true);
    const bx = CFG.cx + sd * 5.7, bz = CFG.cz + CFG.wallR + 6.9; brazier(bx, groundY(bx, bz), bz, 1, false);
  }
}
function updateWall(dt) {
  if (GATE.t >= 0 && GATE.t < 2) { GATE.t += dt; const k = clamp((GATE.t - 0.3) / 1.2, 0, 1); WORLD.gatePivot.rotation.x = k * k * (Math.PI / 2); if (k >= 1 && !GATE.thud) { GATE.thud = true; WORLD.gateDown = true; G.shake = Math.max(G.shake, 0.7); buzz(60); } }
  if (!W.active) return; W.t += dt; let busy = 0;
  for (let i = 0; i < W.n; i++) {
    if (W.state[i] === 2) continue; busy++;
    if (W.t < W.delay[i]) continue;
    W.vy[i] += CFG.gravity * dt; W.px[i] += W.vx[i] * dt; W.py[i] += W.vy[i] * dt; W.pz[i] += W.vz[i] * dt;
    W.rx[i] += W.ax[i] * dt; W.ry[i] += W.ay[i] * dt; W.rz[i] += W.az[i] * dt;
    if (W.state[i] === 3) { // settling: tip over onto the nearest face and sit on it
      W.st[i] += dt; const k = Math.min(1, W.st[i] / 0.45), e = k * k * (3 - 2 * k);
      W.rx[i] = W.rx0[i] + (W.rxT[i] - W.rx0[i]) * e; W.rz[i] = W.rz0[i] + (W.rzT[i] - W.rz0[i]) * e; W.py[i] = W.py0[i] + (W.pyT[i] - W.py0[i]) * e; W.vy[i] = 0; W.vx[i] = 0; W.vz[i] = 0;
      if (k >= 1) W.state[i] = 2; setBlock(i); continue;
    }
    if (W.py[i] <= W.rest[i]) {
      W.px[i] = W.lx[i]; W.pz[i] = W.lz[i]; const q = Math.PI / 2, rxT = Math.round(W.rx[i] / q) * q, rzT = Math.round(W.rz[i] / q) * q, ox = Math.abs(Math.round(W.rx[i] / q)) % 2, oz = Math.abs(Math.round(W.rz[i] / q)) % 2;
      const up = oz ? W.bw * W.sx[i] / 2 : ox ? W.bd * W.sz[i] / 2 : CFG.blockH * W.sy[i] / 2, ground = groundY(W.px[i], W.pz[i]), pile = Math.max(0, W.rest[i] - ground - 0.45 * W.sy[i]);
      W.rx0[i] = W.rx[i]; W.rz0[i] = W.rz[i]; W.rxT[i] = rxT + (R2() - 0.5) * 0.12; W.rzT[i] = rzT + (R2() - 0.5) * 0.12; W.py0[i] = W.rest[i]; W.pyT[i] = ground + pile * 0.6 + up * 0.92; W.st[i] = 0; W.state[i] = 3; W.py[i] = W.rest[i];
    }
    setBlock(i);
  }
  wall.instanceMatrix.needsUpdate = true;
  if (!busy) { W.active = false; if (!W.settled) { W.settled = true; for (let i = 0; i < W.n; i++) COL.push({ x: W.px[i], z: W.pz[i], r: 1.5 * Math.max(W.sx[i], 0.6) }); } }
}
function drawWord(label) {
  const t = canvasTex(1024, 256, (c, w, h) => { c.clearRect(0, 0, w, h); c.font = '800 176px "JM","AppleMyungjo","Batang",serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(20,12,4,.85)'; c.shadowBlur = 18; c.shadowOffsetY = 6; c.fillStyle = 'rgba(244,226,182,.95)'; c.fillText(label, w / 2, h / 2 + 8); });
  wordPlane.material.map = t; wordPlane.material.needsUpdate = true; wordPlane.visible = !G.collapsed;
}

// ── beacon (the light the player follows) ─────────────────────────────────
const beacon = new THREE.Group(); beacon.visible = false; scene.add(beacon);
{ // a column of light that breathes: soft core, a wider haze, motes rising with their own after-glow, ripples on the ground
  const H = 64, U = { t: { value: 0 } }; beacon.userData.U = U; beacon.userData.ops = [];
  const beamShader = (r0, r1, sharp, op, col) => {
    const u = { t: U.t, op: { value: op }, sharp: { value: sharp }, col: { value: new THREE.Color(col) } }; beacon.userData.ops.push({ u: u.op, base: op });
    const m = new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: ['uniform float t;', 'varying vec3 vN; varying vec3 vV; varying float vY; varying float vA;', 'void main() {',
        '  vec3 p = position; float y = clamp(p.y / ' + H.toFixed(1) + ' + 0.5, 0.0, 1.0); vY = y; vA = uv.x * 6.2831853;',
        '  p.xz *= (1.0 + 1.6 * pow(y, 1.3)) * (1.0 + 0.16 * sin(y * 31.0 - t * 1.6) + 0.12 * sin(uv.x * 12.566 + y * 17.0 + t));',
        '  p.x += sin(t * 0.6 + y * 3.1) * y * y * 2.2; p.z += cos(t * 0.47 + y * 2.3) * y * y * 1.8;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0); vV = mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }'].join('\n'),
      fragmentShader: ['uniform float t; uniform float op; uniform float sharp; uniform vec3 col;', 'varying vec3 vN; varying vec3 vV; varying float vY; varying float vA;', GLSL_NOISE, 'void main() {',
        '  float f = abs(dot(normalize(vN), normalize(-vV))); float core = pow(f, sharp);',
        '  float vert = smoothstep(0.0, 0.05, vY) * pow(1.0 - vY, 1.7) + exp(-vY * 18.0) * 0.9;',
        '  float n = vnoise(vec3(cos(vA) * 2.0, sin(vA) * 2.0, vY * 9.0 - t * 0.8)) * 0.7 + vnoise(vec3(cos(vA) * 5.0, sin(vA) * 5.0, vY * 23.0 - t * 1.7)) * 0.3;',
        '  float a = op * core * vert * (0.55 + 0.9 * n);',
        '  gl_FragColor = vec4(col * (1.0 + exp(-vY * 10.0) * 0.6), a);', '  #include <tonemapping_fragment>', '  #include <colorspace_fragment>', '}'].join('\n') });
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, H, 32, 24, true), m); b.position.y = H / 2 - 0.4; b.frustumCulled = false; beacon.add(b); return b;
  };
  beacon.userData.beam = beamShader(0.6, 0.42, 1.7, 0.62, 0xfff0c8);
  beamShader(1.6, 1.2, 1.2, 0.3, 0xffd98f);
  beamShader(3.4, 2.6, 1.0, 0.14, 0xffc773);
  const glowTex = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,246,220,1)'); g.addColorStop(0.18, 'rgba(255,226,160,.7)'); g.addColorStop(0.5, 'rgba(255,190,100,.18)'); g.addColorStop(1, 'rgba(255,160,60,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false, opacity: 0.8 }));
  glow.position.y = 1.4; glow.scale.setScalar(7); beacon.add(glow); beacon.userData.glow = glow; beacon.userData.ops.push({ u: glow.material, base: 0.8, key: 'opacity' });
  const MN = 70, seed = new Float32Array(MN * 3); for (let i = 0; i < MN * 3; i++) seed[i] = R2();
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(MN * 3), 3)); mg.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 3));
  const mu = { t: U.t, op: { value: 1 }, px: { value: Math.min(devicePixelRatio || 1, 2) } }; beacon.userData.ops.push({ u: mu.op, base: 1 });
  const motes = new THREE.Points(mg, new THREE.ShaderMaterial({ uniforms: mu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: ['uniform float t; uniform float px; attribute vec3 seed; varying float vA;', 'void main() {',
      '  float ph = fract(seed.x + t * (0.035 + 0.05 * seed.y)); float y = ph * 30.0 + 0.3;',
      '  float ang = seed.z * 6.2831853 + t * (0.4 + seed.y * 0.5) + y * 0.12; float r = 0.35 + seed.y * 1.6 + y * 0.05;',
      '  vec4 mv = modelViewMatrix * vec4(cos(ang) * r, y, sin(ang) * r, 1.0); gl_Position = projectionMatrix * mv;',
      '  vA = sin(ph * 3.14159) * (0.5 + 0.5 * seed.x); gl_PointSize = px * (70.0 + 60.0 * seed.z) / max(-mv.z, 1.0); }'].join('\n'),
    fragmentShader: ['uniform float op; varying float vA;', 'void main() {', '  vec2 q = gl_PointCoord * 2.0 - 1.0; float u = gl_PointCoord.y;',
      '  float tail = exp(-q.x * q.x * 55.0) * smoothstep(0.08, 0.22, u) * exp(-(u - 0.22) * 3.2);',
      '  float head = exp(-(q.x * q.x + (u - 0.2) * (u - 0.2) * 4.0) * 26.0);',
      '  float a = (tail * 0.55 + head) * vA * op; if (a < 0.003) discard;', '  gl_FragColor = vec4(1.0, 0.9, 0.68, a);', '  #include <colorspace_fragment>', '}'].join('\n') }));
  motes.frustumCulled = false; beacon.add(motes);
  const ru = { t: U.t, op: { value: 0.9 } }; beacon.userData.ops.push({ u: ru.op, base: 0.9 });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShaderMaterial({ uniforms: ru, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: ['uniform float t; uniform float op; varying vec2 vU;', 'float sq(float x) { return x * x; }', 'void main() {', '  float r = length(vU - 0.5) * 12.0;', // squares written out: pow() of a negative number is undefined and some GPUs return NaN
      '  float a = exp(-sq((r - 2.5) / 0.32)) * 0.75 + exp(-r * r * 0.22) * 0.35;',
      '  for (int k = 0; k < 3; k++) { float f = fract(t * 0.28 + float(k) / 3.0); a += exp(-sq((r - (2.3 + f * 3.4)) / (0.2 + f * 0.35))) * (1.0 - f) * (1.0 - f) * 0.55; }',
      '  a *= op * (1.0 - smoothstep(5.0, 6.0, r)); gl_FragColor = vec4(1.0, 0.86, 0.55, a);', '  #include <colorspace_fragment>', '}'].join('\n') }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.32; beacon.add(ring); beacon.userData.ring = ring;
}
const beaconPos = (i) => { const a = (i * TAU) / 7; return { x: CFG.cx + Math.sin(a) * CFG.beaconR, z: CFG.cz + Math.cos(a) * CFG.beaconR }; };
function setTarget(t) {
  G.target = t; beacon.visible = !!t; $('#compass').hidden = !t; G.progT = G.now; G.progD = 1e9; AUTO.sx = null; AUTO.dodge = 0; AUTO.lastT = null; // a new light: the held-up count starts again
  if (t) { beacon.position.set(t.x, Math.max(groundY(t.x, t.z), 0), t.z); if (AUTO.want && G.phase === 'play') setAuto(true); } else { $('#turn').hidden = true; $('#warp').hidden = true; if (AUTO.on) setAuto(false); }
}
// ── sunrise: sun disc, light shafts, drifting motes, birds ────────────────
{
  const glow = canvasTex(256, 256, (c) => { const g = c.createRadialGradient(128, 128, 0, 128, 128, 128); g.addColorStop(0, 'rgba(255,250,235,1)'); g.addColorStop(0.16, 'rgba(255,228,165,.85)'); g.addColorStop(0.5, 'rgba(255,190,110,.24)'); g.addColorStop(1, 'rgba(255,170,90,0)'); c.fillStyle = g; c.fillRect(0, 0, 256, 256); });
  WORLD.sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0, transparent: true }));
  WORLD.sunSprite.scale.setScalar(170); scene.add(WORLD.sunSprite);
  const shaftTex = canvasTex(64, 256, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'destination-in'; const v = c.createLinearGradient(0, 0, 0, h); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.25, 'rgba(0,0,0,1)'); v.addColorStop(0.8, 'rgba(0,0,0,.7)'); v.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = v; c.fillRect(0, 0, w, h); });
  WORLD.shafts = [];
  for (let i = 0; i < 6; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(5 + R() * 5, 52), new THREE.MeshBasicMaterial({ map: shaftTex, color: 0xffe2a8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    m.rotation.x = -1.02; m.position.set(CFG.cx - 22 + i * 8.6 + R() * 3, 13.4, CFG.cz - 16 + R() * 14); m.userData.ph = R() * TAU; m.renderOrder = 4; scene.add(m); WORLD.shafts.push(m);
  }
  const MN = 260, box = 46, mp = new Float32Array(MN * 3), ms = new Float32Array(MN);
  for (let i = 0; i < MN; i++) { mp[i * 3] = (R() - 0.5) * box; mp[i * 3 + 1] = 0.3 + R() * 12; mp[i * 3 + 2] = CFG.startZ + (R() - 0.5) * box; ms[i] = R() * TAU; }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(mp, 3));
  const dot = canvasTex(32, 32, (c) => { const g = c.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.5, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 32, 32); });
  WORLD.motes = new THREE.Points(mg, new THREE.PointsMaterial({ size: 0.2, map: dot, transparent: true, opacity: 0.28, depthWrite: false, color: MOOD.moteA.clone(), sizeAttenuation: true }));
  WORLD.motes.frustumCulled = false; WORLD.motes.userData = { n: MN, box, seed: ms }; WORLD.motes.renderOrder = 5; scene.add(WORLD.motes);
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, 0, 0, -0.3, -1.2, 0.42, 0, 0, 0, 0.3, 1.2, 0.42, 0, 0, 0, -0.3], 3));
  WORLD.birds = new THREE.InstancedMesh(bg, new THREE.MeshBasicMaterial({ color: 0x2c241d, side: THREE.DoubleSide }), 9);
  WORLD.birds.frustumCulled = false; WORLD.birds.visible = false; WORLD.birds.userData = { t: -1, off: [] };
  for (let i = 0; i < 9; i++) WORLD.birds.userData.off.push([(i % 2 ? 1 : -1) * Math.ceil(i / 2) * 2.6 + R(), R() * 2.4, Math.ceil(i / 2) * 2.2 + R(), R() * TAU, 0.8 + R() * 0.5]);
  scene.add(WORLD.birds);
}
function updateSky(dt) {
  const h = G.hope, t = G.now;
  { const u = WORLD.waterU; u.t.value = t; u.cHor.value.copy(scene.fog.color); u.cZen.value.copy(scene.fog.color).lerp(hemi.color, 0.3).multiplyScalar(0.9); u.cSun.value.copy(sun.color); u.sunDir.value.copy(SUNDIR); u.glint.value = 0.4 + 0.6 * h; }
  WORLD.skyFear.position.x = WORLD.skyHope.position.x = P.x; WORLD.skyFear.position.z = WORLD.skyHope.position.z = P.z;
  WORLD.skyFear.rotation.y = t * 0.0035;
  WORLD.sunSprite.position.set(P.x - 28, 24, P.z - 190);
  for (const s of WORLD.shafts) s.material.opacity = h * 0.13 * (0.75 + 0.25 * Math.sin(t * 0.5 + s.userData.ph));
  const m = WORLD.motes, a = m.geometry.attributes.position, p = a.array, { n, box, seed } = m.userData, hb = box / 2, fall = lerp(0.04, 0.42, h);
  for (let i = 0; i < n; i++) {
    const k = i * 3; p[k] += (0.5 + Math.sin(t * 0.6 + seed[i]) * 0.5) * dt; p[k + 1] -= fall * dt * (0.6 + (i % 5) * 0.2); p[k + 2] += Math.cos(t * 0.45 + seed[i] * 1.7) * 0.35 * dt;
    if (p[k] - P.x > hb) p[k] -= box; else if (p[k] - P.x < -hb) p[k] += box;
    if (p[k + 2] - P.z > hb) p[k + 2] -= box; else if (p[k + 2] - P.z < -hb) p[k + 2] += box;
    if (p[k + 1] < 0.1) p[k + 1] = 12 + (i % 7) * 0.2;
  }
  a.needsUpdate = true; updateFlocks(dt);
  const b = WORLD.birds, bu = b.userData;
  if (bu.t >= 0) {
    bu.t += dt; const bx = 150 - bu.t * 10;
    for (let i = 0; i < 9; i++) { const o = bu.off[i]; dummy.position.set(CFG.cx + bx + o[0] + o[2], 30 + o[1] + Math.sin(t + o[3]) * 0.6, CFG.cz - 46 + o[2] * 0.4 - o[0] * 0.5); dummy.rotation.set(0, -Math.PI / 2, 0); dummy.scale.set(o[4], Math.sin(t * 7 + o[3]) * 0.9 + 0.2, o[4]); dummy.updateMatrix(); b.setMatrixAt(i, dummy.matrix); }
    b.instanceMatrix.needsUpdate = true; if (bx < -170) { bu.t = -1; b.visible = false; later(38, flyBirds); }
  }
}
// ── the birds of the valley, and butterflies ─────────────────────────────
const FLOCK = {};
{
  const bird = new THREE.BufferGeometry(); // a raven-shaped silhouette with some body: head and beak, a full body, broad wings bent at the wrist with fingered tips, a wedge tail
  { const v = [], T = (...p) => v.push(...p);
    const B = [[0, 0.02, 0.34], [0, 0.045, 0.2], [0.05, 0.0, 0.12], [-0.05, 0.0, 0.12], [0, -0.04, 0.08], [0.045, 0, -0.1], [-0.045, 0, -0.1], [0, 0.03, -0.12], [0, -0.03, -0.12], [0, 0, -0.18]];
    const f = (a, b, c) => T(...B[a], ...B[b], ...B[c]);
    f(0, 1, 2); f(0, 3, 1); f(0, 2, 4); f(0, 4, 3); f(1, 3, 6); f(1, 6, 7); f(1, 7, 5); f(1, 5, 2); f(4, 2, 5); f(4, 5, 8); f(4, 8, 6); f(4, 6, 3); f(7, 6, 9); f(7, 9, 5); f(8, 5, 9); f(8, 9, 6); // body
    for (const sx of [-1, 1]) { // wing: root, wrist raised a little, fingered tip swept back
      const r0 = [0.04 * sx, 0.01, 0.12], r1 = [0.04 * sx, 0.01, -0.06], w0 = [0.26 * sx, 0.07, 0.1], w1 = [0.25 * sx, 0.07, -0.08];
      T(...r0, ...w0, ...r1); T(...r1, ...w0, ...w1);
      const tips = [[0.52, 0.05, 0.02], [0.53, 0.04, -0.04], [0.5, 0.03, -0.1], [0.45, 0.03, -0.15]];
      let prev = w0; for (const tp of tips) { const q = [tp[0] * sx, tp[1], tp[2]]; T(...prev, ...q, ...w1); prev = q; } // a fan of feathers from the wrist (no flat triangles: a zero-area face gives a NaN normal and blacks out the bloom)
    }
    T(0, 0.01, -0.14, -0.09, 0.005, -0.34, 0.09, 0.005, -0.34); // tail
    bird.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); }
  bird.computeVertexNormals(); { const nn = bird.attributes.normal; for (let i = 0; i < nn.count; i++) { const l = Math.hypot(nn.getX(i), nn.getY(i), nn.getZ(i)); if (!(l > 1e-6)) nn.setXYZ(i, 0, 1, 0); } }
  bird.computeVertexNormals();
  const fly = new THREE.BufferGeometry();
  fly.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.05, -0.5, 0.25, 0.2, -0.45, 0.25, -0.25, 0, 0, 0.05, 0.5, 0.25, 0.2, 0.45, 0.25, -0.25, 0, 0, 0.05, -0.45, 0.25, -0.25, 0, 0, -0.1, 0, 0, 0.05, 0.45, 0.25, -0.25, 0, 0, -0.1], 3));
  fly.computeVertexNormals();
  const mk = (name, geo, n, color, size) => {
    const im = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }), n); im.frustumCulled = false; im.castShadow = false; scene.add(im);
    const s = []; for (let i = 0; i < n; i++) s.push({ ph: R2() * 100, k: R2(), x: 0, y: -50, z: 0, h: R2() * TAU, rest: 0, tx: 0, tz: 0, t0: 0, sz: size * (0.85 + R2() * 0.3), on: 0 });
    FLOCK[name] = { im, s };
  };
  mk('raven', bird, 6, 0x2b2621, 1.25); mk('dove', bird, 16, 0xfbf8f1, 1.05); mk('sparrow', bird, 9, 0x6e5a42, 0.42); mk('fly', fly, 12, 0xffffff, 0.24);
  const c = new THREE.Color(); FLOCK.fly.s.forEach((b, i) => FLOCK.fly.im.setColorAt(i, c.set([0xfff7e6, 0xf4d35e, 0xf6efe0, 0xe9b44c][i % 4])));
}
const BD = new THREE.Object3D(); BD.rotation.order = 'YXZ';
function placeBird(im, i, b, flap, roll, pitch) {
  BD.position.set(b.x, b.y, b.z); BD.rotation.set(pitch || 0, b.h, roll || 0); BD.scale.set(b.sz, b.sz * flap || 1e-4, b.sz); if (b.y < -10) BD.scale.setScalar(1e-4); BD.updateMatrix(); im.setMatrixAt(i, BD.matrix);
}
function clearLens(b, R) { // a bird never passes right in front of the lens: one that would come closer than R is drawn on the edge of that space instead
  const c = camera.position, dx = b.x - c.x, dy = b.y - c.y, dz = b.z - c.z, d = Math.hypot(dx, dy, dz);
  if (d >= R) return; if (d < 1e-3) { b.y = c.y + R; return; } const k = R / d; b.x = c.x + dx * k; b.y = c.y + dy * k; b.z = c.z + dz * k;
}
function updateFlocks(dt) {
  const t = G.now, hope = G.hope || 0, col = G.collapsed;
  // ravens: high, slow circles over the shut city while it stands; they leave when it falls
  { const F = FLOCK.raven, want = !col && G.stage <= 4 ? 1 : 0;
    F.s.forEach((b, i) => { if (!b.seen) { b.seen = 1; b.on = want; } b.on = damp(b.on, want, 1.6, dt); const r = 10 + b.k * 12 + (1 - b.on) * 120, a = t * (0.09 + b.k * 0.05) * (i % 2 ? 1 : -1) + b.ph, ox = CFG.cx, oz = CFG.cz; // high over the shut city, soaring more than flapping
      b.x = ox + Math.cos(a) * r; b.z = oz + Math.sin(a) * r; b.y = 30 + b.k * 12 + Math.sin(t * 0.3 + b.ph) * 1.5 + (1 - b.on) * 40; b.h = Math.atan2(-Math.sin(a), Math.cos(a)) * (i % 2 ? 1 : -1) + (i % 2 ? 0 : Math.PI);
      clearLens(b, 8); const flap = Math.sin(t * 0.45 + b.ph) > 0.7; placeBird(F.im, i, b, flap ? 0.55 + Math.sin(t * 14 + b.ph) * 0.45 : 0.85, (i % 2 ? -1 : 1) * 0.28); });
    F.im.visible = F.s.some((b) => b.on > 0.02); F.im.instanceMatrix.needsUpdate = true; }
  // doves: a small flock over the camp; after the fall, all of them rise out of the ruins and wheel above
  { const F = FLOCK.dove, burst = col ? clamp((t - (G.tCol || -100) - 3) / 6, 0, 1) : 0;
    F.s.forEach((b, i) => { const ruins = col && (i >= 5 || G.stage >= 5), cx = ruins ? lerp(CFG.cx, P.x, 0.45) : -11, cz = ruins ? lerp(CFG.cz, P.z, 0.45) : 97, r = ruins ? 6 + b.k * 8 : 5 + b.k * 5;
      const vis = ruins ? burst : i < 5 && G.stage <= 2 ? 1 : 0; b.on = damp(b.on, vis, 1.2, dt);
      const a = t * (0.45 + b.k * 0.25) + b.ph, rise = ruins ? (1 - burst) * -14 : 0;
      b.x = cx + Math.cos(a) * r; b.z = cz + Math.sin(a) * r; b.y = (ruins ? 6 : 10) + b.k * 5 + Math.sin(t * 0.9 + b.ph) * 1.2 + rise; b.h = Math.atan2(-Math.sin(a), Math.cos(a));
      if (b.on < 0.02) b.y = -50; else clearLens(b, 5); placeBird(F.im, i, b, 0.15 + Math.abs(Math.sin(t * 11 + b.ph)) * 0.95, -0.4); });
    F.im.visible = F.s.some((b) => b.on > 0.02); F.im.instanceMatrix.needsUpdate = true; }
  // sparrows: flit from spot to spot around your feet, rest on the ground, fly on when you come close
  { const F = FLOCK.sparrow, live = G.phase !== 'intro' && (G.stage === 1 || G.stage >= 4);
    F.s.forEach((b, i) => {
      if (!live) { b.y = -50; placeBird(F.im, i, b, 0.1); return; }
      const near = Math.hypot(b.x - P.x, b.z - P.z);
      if (b.y < -10 || near > 22) { const a = R2() * TAU, d = 6 + R2() * 9; b.x = P.x + Math.sin(a) * d; b.z = P.z + Math.cos(a) * d; b.y = groundY(b.x, b.z) + 0.05; b.rest = t + R2() * 3; b.fly = 0; }
      if (!b.fly && (t > b.rest || near < 2.4)) { const a = R2() * TAU, d = 2.5 + R2() * 5; b.sx = b.x; b.sz2 = b.z; b.sy = b.y; b.tx = P.x + Math.sin(a) * (4 + d); b.tz = P.z + Math.cos(a) * (4 + d); b.t0 = t; b.fly = 1; b.h = Math.atan2(b.tx - b.x, b.tz - b.z); }
      if (b.fly) { const k = clamp((t - b.t0) / 1.1, 0, 1), gy = groundY(b.tx, b.tz) + 0.05; b.x = lerp(b.sx, b.tx, k); b.z = lerp(b.sz2, b.tz, k); b.y = lerp(b.sy, gy, k) + Math.sin(k * Math.PI) * 1.6; clearLens(b, 1.6);
        placeBird(F.im, i, b, 0.2 + Math.abs(Math.sin(t * 26 + b.ph)), 0, -0.15); if (k >= 1) { b.fly = 0; b.rest = t + 1 + R2() * 3.5; } }
      else { if (Math.sin(t * 3 + b.ph) > 0.92) b.h += (R2() - 0.5) * 1.2; placeBird(F.im, i, b, 0.12, 0, 0.1 + Math.max(0, Math.sin(t * 5 + b.ph)) * 0.35); } });
    F.im.visible = live; F.im.instanceMatrix.needsUpdate = true; }
  // butterflies: by the horn, and among the flowers at the cairn
  { const F = FLOCK.fly, live = G.stage >= 4;
    F.s.forEach((b, i) => {
      if (!live) { b.y = -50; placeBird(F.im, i, b, 0.1); return; }
      const ax = G.stage >= 5 && i % 2 ? CFG.cx : P.x, az = G.stage >= 5 && i % 2 ? CFG.cz : P.z;
      if (b.y < -10 || Math.hypot(b.ax - ax, b.az - az) > 30 || b.ax === undefined) { const a = R2() * TAU, d = 2 + R2() * 5; b.ax = ax + Math.sin(a) * d; b.az = az + Math.cos(a) * d; }
      b.x = b.ax + Math.sin(t * (0.7 + b.k * 0.5) + b.ph) * 1.8 + Math.sin(t * 2.3 + b.ph) * 0.3; b.z = b.az + Math.cos(t * (0.6 + b.k * 0.4) + b.ph * 1.3) * 1.8;
      b.y = groundY(b.x, b.z) + 0.6 + Math.sin(t * 1.7 + b.ph) * 0.45 + Math.abs(Math.sin(t * 5 + b.ph)) * 0.15; b.h = t * 0.5 + b.ph; clearLens(b, 0.9);
      placeBird(F.im, i, b, 0.1 + Math.abs(Math.sin(t * 24 + b.ph)) * 1.1, 0, -0.5); });
    F.im.visible = live; F.im.instanceMatrix.needsUpdate = true; if (F.im.instanceColor) F.im.instanceColor.needsUpdate = true; }
}
function flyBirds() { if (G.ended) return; WORLD.birds.userData.t = 0; WORLD.birds.visible = true; }

// ── footprints: the way you came stays on the ground ──────────────────────
{
  const ft = canvasTex(32, 64, (c) => { c.clearRect(0, 0, 32, 64); c.fillStyle = 'rgba(40,28,16,.5)'; c.beginPath(); c.ellipse(16, 22, 9, 16, 0, 0, TAU); c.fill(); c.beginPath(); c.ellipse(16, 50, 7.5, 9, 0, 0, TAU); c.fill(); });
  const fg = new THREE.PlaneGeometry(0.17, 0.36); fg.rotateX(-Math.PI / 2);
  WORLD.feet = new THREE.InstancedMesh(fg, new THREE.MeshBasicMaterial({ map: ft, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), 260);
  WORLD.feet.frustumCulled = false; WORLD.feet.count = 0; WORLD.feet.userData.i = 0; WORLD.feet.renderOrder = 1; scene.add(WORLD.feet);
}
function stampFoot() {
  const f = WORLD.feet, i = f.userData.i % 260, s = P.foot; P.foot = -s;
  const fx = P.x + Math.cos(P.heading) * 0.13 * s, fz = P.z - Math.sin(P.heading) * 0.13 * s; dummy.position.set(fx, groundY(fx, fz) + 0.04, fz); dummy.rotation.set(0, P.heading + Math.PI, 0); dummy.scale.setScalar(1); dummy.updateMatrix();
  f.setMatrixAt(i, dummy.matrix); f.userData.i++; f.count = Math.min(f.userData.i, 260); f.instanceMatrix.needsUpdate = true;
}

// ── dust + shockwave for the fall ──────────────────────────────────────────
const DUST = { n: 460, on: false, t: 0 };
{
  DUST.pos = new Float32Array(DUST.n * 3); DUST.vel = new Float32Array(DUST.n * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(DUST.pos, 3));
  const map = canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); });
  DUST.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 3.6, map, transparent: true, opacity: 0, depthWrite: false, color: 0xab8f68, sizeAttenuation: true }));
  DUST.pts.frustumCulled = false; DUST.pts.visible = false; DUST.pts.renderOrder = 6; scene.add(DUST.pts);
  DUST.wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 72), new THREE.MeshBasicMaterial({ color: 0xe8d9b4, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  DUST.wave.rotation.x = -Math.PI / 2; DUST.wave.position.set(CFG.cx, 1.25, CFG.cz); DUST.wave.visible = false; scene.add(DUST.wave);
}
const GD = { n: 170, on: false, t: 0, list: [] }; // dust that rolls out along the ground from the foot of the falling wall
{
  const map = canvasTex(128, 128, (c) => { for (let i = 0; i < 7; i++) { const x = 34 + Math.random() * 60, y = 40 + Math.random() * 50, r = 26 + Math.random() * 30, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.6, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); } });
  for (let i = 0; i < GD.n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0x9d7f58, transparent: true, opacity: 0, depthWrite: false, fog: true })); s.visible = false; s.renderOrder = 5; scene.add(s); GD.list.push({ s, a: 0, r: 0, v: 0, y: 0, k: 0, d: 0, rot: 0 }); }
}
function startGroundDust() {
  GD.list.forEach((q, i) => { q.a = (i / GD.n) * TAU + (R() - 0.5) * 0.12; q.r = CFG.wallR + (R() - 0.3) * 3; q.v = 3 + R() * 5; q.y = 0.05 + R() * 0.35; q.k = 0.9 + R() * 1.1; q.d = R() * 1.6; q.rot = (R() - 0.5) * 0.4; q.s.material.rotation = R() * TAU; q.s.visible = true; q.s.material.opacity = 0; });
  GD.on = true; GD.t = 0;
}
function updateGroundDust(dt) {
  if (!GD.on) return; GD.t += dt; let live = false;
  for (const q of GD.list) {
    const t = GD.t - q.d; if (t < 0) { live = true; continue; }
    q.v *= Math.exp(-0.55 * dt); q.r += q.v * dt; const x = CFG.cx + Math.sin(q.a) * q.r, z = CFG.cz + Math.cos(q.a) * q.r, size = q.k * (1 + t * 0.32);
    q.s.position.set(x, groundY(x, z) + q.y + size * 0.32 + t * 0.04, z); q.s.scale.set(size * 1.6, size, 1); q.s.material.rotation += q.rot * dt;
    const o = t < 0.6 ? t / 0.6 : Math.max(0, 1 - (t - 0.6) / 8.5); q.s.material.opacity = o * 0.5; if (o > 0) live = true; else q.s.visible = false;
  }
  if (!live || GD.t > 12) { GD.on = false; GD.list.forEach((q) => { q.s.visible = false; }); }
}
function startDust() {
  startGroundDust();
  for (let i = 0; i < DUST.n; i++) { const a = R() * TAU, r = CFG.wallR + (R() - 0.5) * 5, k = i * 3; DUST.pos[k] = CFG.cx + Math.sin(a) * r; DUST.pos[k + 1] = R() * 10; DUST.pos[k + 2] = CFG.cz + Math.cos(a) * r; DUST.vel[k] = Math.sin(a) * (1 + R() * 3.4); DUST.vel[k + 1] = 0.6 + R() * 2.2; DUST.vel[k + 2] = Math.cos(a) * (1 + R() * 3.4); }
  DUST.on = true; DUST.t = 0; DUST.pts.visible = true; DUST.wave.visible = true;
}
function updateDust(dt) {
  updateGroundDust(dt);
  if (!DUST.on) return; DUST.t += dt; const p = DUST.pos, v = DUST.vel;
  for (let k = 0; k < p.length; k++) p[k] += v[k] * dt;
  DUST.pts.geometry.attributes.position.needsUpdate = true;
  DUST.pts.material.opacity = DUST.t < 2.5 ? (DUST.t / 2.5) * 0.5 : Math.max(0, 0.5 * (1 - (DUST.t - 2.5) / 9));
  const wk = clamp((DUST.t - 0.5) / 3.2, 0, 1), ws = CFG.wallR + wk * 34; DUST.wave.scale.set(ws, ws, 1); DUST.wave.material.opacity = wk > 0 ? (1 - wk) * 0.5 : 0;
  if (DUST.t > 11.5) { DUST.on = false; DUST.pts.visible = false; DUST.wave.visible = false; }
}

// ── instanced props from generated models ─────────────────────────────────
const DENS = [];
function trimBase(geo, H) { // the generated palm stands on a little diorama base with a tiny figure: keep the trunk, drop the rest
  const p = geo.attributes.position; let ax = 0, az = 0, n = 0;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.27 * H && y < 0.4 * H) { ax += p.getX(i); az += p.getZ(i); n++; } }
  if (!n) return; ax /= n; az /= n;
  if (!geo.index) { const all = []; for (let i = 0; i < p.count; i++) all.push(i); geo.setIndex(all); }
  const src = geo.index.array, keep = [];
  for (let i = 0; i < src.length; i += 3) {
    const a = src[i], b = src[i + 1], c = src[i + 2], y = (p.getY(a) + p.getY(b) + p.getY(c)) / 3;
    if (y < 0.25 * H && Math.hypot((p.getX(a) + p.getX(b) + p.getX(c)) / 3 - ax, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 - az) > 0.05 * H) continue;
    keep.push(a, b, c);
  }
  geo.setIndex(keep);
}
function instanced(g, counts, size, byHeight, shadow = true, trim = null) {
  if (!g) return null; let mesh = null; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; });
  if (!mesh) return null;
  const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox();
  const bb = geo.boundingBox, dim = byHeight ? bb.max.y - bb.min.y : Math.max(bb.max.x - bb.min.x, bb.max.z - bb.min.z), s = size / (dim || 1);
  geo.translate(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2); geo.scale(s, s, s);
  if (trim) trim(geo, size);
  fixMat(mesh.material);
  const hi = Array.isArray(counts) ? counts[0] : counts, lo = Array.isArray(counts) ? counts[1] : counts;
  const im = new THREE.InstancedMesh(geo, mesh.material, hi); im.frustumCulled = false; im.castShadow = shadow; im.receiveShadow = true; scene.add(im);
  DENS.push({ im, hi, lo }); return im;
}
function billboards(name, counts, w, h, tint = 1) {
  const hw = w / 2, g = new THREE.BufferGeometry();
  { // three leaning cards at 60° to each other (not a plain cross), each offset a little from the centre, so the clump reads round from every side
    const pos = [], uv = [], nor = [], idx = [];
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI + 0.25, ca = Math.cos(a) * hw, sa = Math.sin(a) * hw, ox = Math.cos(a + 1.7) * hw * 0.12, oz = Math.sin(a + 1.7) * hw * 0.12, lean = (k - 1) * 0.08 * h, b = k * 4;
      pos.push(-ca + ox, 0, -sa + oz, ca + ox, 0, sa + oz, ca + ox + lean, h, sa + oz, -ca + ox + lean, h, -sa + oz); uv.push(0, 0, 1, 0, 1, 1, 0, 1); for (let q = 0; q < 4; q++) nor.push(0, 1, 0); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx);
  }
  const mat = new THREE.MeshStandardMaterial({ map: tex(name, null, 'png?v=3'), alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 1, metalness: 0 }); /* soft-edged blades rather than a stair-stepped cut-out */ mat.color.setRGB(tint, tint, tint * 0.94);
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
    .replace('#include <alphatest_fragment>', '{ float vd = length(vViewPosition); float near = smoothstep(0.9, 2.4, vd); float dz = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); if (dz > near) discard; }\n#include <alphatest_fragment>'); }; // both faces take the light from above; right in front of the camera a clump thins away rather than filling the screen
  const im = new THREE.InstancedMesh(g, mat, counts[0]);
  im.frustumCulled = false; scene.add(im); DENS.push({ im, hi: counts[0], lo: counts[1] }); return im;
}
function put(im, list) { // list rows: [x, z, rotY, scale, y]
  if (!im) return;
  for (let i = 0; i < im.count; i++) { const p = list[i]; if (p) { dummy.position.set(p[0], (p[5] ? lowY(p[0], p[1], p[5]) : groundY(p[0], p[1])) + (p[4] || 0), p[1]); dummy.rotation.set(0, p[2], 0); dummy.scale.setScalar(p[3]); } else { dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.0001); } dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }
  im.instanceMatrix.needsUpdate = true;
}
function okSpot(x, z, pad) {
  if (Math.hypot(x - CFG.cx, z - CFG.cz) < CFG.beaconR + 4 + pad) return false;
  if (Math.abs(x) < 7 + pad) return false;
  if (z > CFG.riverZ0 - 2.5 - pad && z < CFG.riverZ1 + 2.5 + pad) return false;
  return Math.hypot(x, z - CFG.wz) < CFG.wr - 4;
}
function spots(n, rMin, rMax, pad, extra) {
  const out = []; let guard = 0;
  while (out.length < n && guard++ < n * 60) {
    const a = R() * TAU, r = rMin + R() * (rMax - rMin), x = CFG.cx + Math.sin(a) * r, z = CFG.cz + Math.cos(a) * r;
    if (!okSpot(x, z, pad) || (extra && !extra(x, z)) || out.some((o) => Math.hypot(o[0] - x, o[1] - z) < pad * 2 + 1.5)) continue;
    out.push([x, z]);
  }
  return out;
}
function bloomSet(n) { return { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), ry: new Float32Array(n), s: new Float32Array(n), start: new Float32Array(n).fill(Infinity), done: new Uint8Array(n) }; }
const FL = bloomSet(CFG.n.flowers[0]), RB = bloomSet(CFG.n.rubble[0]);
const M = {}; // instanced meshes by name
function writeBloom(im, D, i, k) { dummy.position.set(D.x[i], D.y[i], D.z[i]); dummy.rotation.set(0, D.ry[i], 0); dummy.scale.setScalar(Math.max(D.s[i] * k, 1e-4)); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }
function updateBloom(im, D) {
  if (!im) return; let dirty = false;
  for (let i = 0; i < D.n; i++) { if (D.done[i]) continue; const t = (G.now - D.start[i]) / 1.5; if (!(t > 0)) continue; writeBloom(im, D, i, t >= 1 ? 1 : easeOutBack(t)); if (t >= 1) D.done[i] = 1; dirty = true; }
  if (dirty) im.instanceMatrix.needsUpdate = true;
}
// ── flowers of the Jordan valley: six kinds, each a small clump with real petals, centres, stalks and leaves ──
// (anemone, crown daisy, blue lupine, pink flax, chamomile, poppy — seen from above they are rosettes, not crossed cards)
const FLOWERS = { meshes: [], map: [], t: { value: 0 }, instanceMatrix: {} };
FLOWERS.setMatrixAt = (i, m) => { const e = FLOWERS.map[i]; if (!e) return; const im = FLOWERS.meshes[e[0]]; im.setMatrixAt(e[1], m); im.instanceMatrix.needsUpdate = true; };
function flowerGeo(kind, seed) {
  let s = seed >>> 0; const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const P = [], C = [], N = [], V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), n = V(), e = V(), lin = (v) => Math.pow(v, 2.2);
  const tri = (a, b, c, ca, cb, cc) => {
    n.subVectors(b, a).cross(e.subVectors(c, a)); if (n.lengthSq() < 1e-16) return; n.normalize(); if (n.y < 0) n.negate(); n.multiplyScalar(0.4).addScaledVector(UP, 0.6).normalize();
    P.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z); for (const col of [ca, cb || ca, cc || ca]) C.push(lin(col[0]), lin(col[1]), lin(col[2])); for (let i = 0; i < 3; i++) N.push(n.x, n.y, n.z);
  };
  const kite = (base, dir, up, len, hw, lift, tipLift, cb, ct) => { // a petal or a leaf
    const side = V().crossVectors(up, dir).normalize(), mid = base.clone().addScaledVector(dir, len * 0.55).addScaledVector(up, lift * 0.6);
    const l = mid.clone().addScaledVector(side, hw), r = mid.clone().addScaledVector(side, -hw), tip = base.clone().addScaledVector(dir, len).addScaledVector(up, tipLift);
    tri(base, l, r, cb, ct, ct); tri(l, tip, r, ct, ct, ct);
  };
  const frame = (axis) => { const ref = Math.abs(axis.y) > 0.92 ? V(1, 0, 0) : UP, ex = V().crossVectors(ref, axis).normalize(); return [ex, V().crossVectors(axis, ex)]; };
  const head = (c, axis, R, o) => { // a flower head facing along its axis
    const [ex, ez] = frame(axis), a0 = rnd() * TAU;
    for (let i = 0; i < o.petals; i++) {
      const a = a0 + (i / o.petals) * TAU + (rnd() - 0.5) * 0.1, dir = ex.clone().multiplyScalar(Math.cos(a)).addScaledVector(ez, Math.sin(a)), len = R * (0.88 + rnd() * 0.24), up = len * Math.sin(o.cup);
      kite(c.clone().addScaledVector(dir, R * o.core * 0.5), dir, axis, len, len * o.hw, up, up * o.tip, o.base, o.col);
    }
    const top = c.clone().addScaledVector(axis, R * o.dome), k = o.core * R;
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, b = ((i + 1) / 6) * TAU; tri(top, c.clone().addScaledVector(ex, Math.cos(a) * k).addScaledVector(ez, Math.sin(a) * k), c.clone().addScaledVector(ex, Math.cos(b) * k).addScaledVector(ez, Math.sin(b) * k), o.eye); }
  };
  const stem = (a, b, w, col) => { // a thin three-sided stalk with a slight bow
    const m = a.clone().lerp(b, 0.5).add(V((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.04)); let p0 = a;
    for (const p1 of [m, b]) {
      const d = p1.clone().sub(p0).normalize(), [e1, e2] = frame(d);
      for (let i = 0; i < 3; i++) { const u0 = (i / 3) * TAU, u1 = ((i + 1) / 3) * TAU, o0 = e1.clone().multiplyScalar(Math.cos(u0) * w).addScaledVector(e2, Math.sin(u0) * w), o1 = e1.clone().multiplyScalar(Math.cos(u1) * w).addScaledVector(e2, Math.sin(u1) * w);
        tri(p0.clone().add(o0), p0.clone().add(o1), p1.clone().add(o1), col); tri(p0.clone().add(o0), p1.clone().add(o1), p1.clone().add(o0), col); }
      p0 = p1;
    }
  };
  const G1 = [0.2, 0.36, 0.13], G2 = [0.3, 0.46, 0.18], G3 = [0.37, 0.5, 0.27];
  const clump = (count, spread) => { const out = []; for (let i = 0; i < count; i++) { const a = (i / count) * TAU + rnd() * 0.9, r = spread * (0.25 + 0.75 * Math.sqrt(rnd())); out.push([Math.sin(a) * r, Math.cos(a) * r, a]); } return out; };
  const leaves = (cnt, len, hw, c0, c1) => { for (let i = 0; i < cnt; i++) { const a = (i / cnt) * TAU + rnd(), dir = V(Math.sin(a), 0, Math.cos(a)), l = len * (0.7 + rnd() * 0.6); kite(V(dir.x * 0.02, 0.012, dir.z * 0.02), dir, UP, l, l * hw, l * 0.75, l * 0.3, c0, c1); } };
  const bloom = (x, z, a, h, R, lean, o, sw, sc) => { // one stalk and its flower, leaning out of the clump
    const top = V(x + Math.sin(a) * h * lean * 0.5, h, z + Math.cos(a) * h * lean * 0.5), axis = V(Math.sin(a) * lean, 1, Math.cos(a) * lean).normalize();
    stem(V(x * 0.35, 0, z * 0.35), top, sw, sc); head(top, axis, R, o);
  };
  if (kind === 0) { // red anemone
    leaves(7, 0.13, 0.3, G1, G2);
    for (const [x, z, a] of clump(5, 0.2)) bloom(x, z, a, 0.2 + rnd() * 0.17, 0.068 + rnd() * 0.02, 0.3, { petals: 6, hw: 0.42, cup: 0.5, tip: 1.3, core: 0.3, dome: 0.14, col: [0.86, 0.08, 0.06], base: [0.98, 0.9, 0.86], eye: [0.07, 0.04, 0.09] }, 0.006, G2);
  } else if (kind === 1) { // crown daisy, cream and gold
    leaves(6, 0.12, 0.22, G1, G3);
    for (const [x, z, a] of clump(7, 0.24)) bloom(x, z, a, 0.26 + rnd() * 0.22, 0.05 + rnd() * 0.014, 0.28, { petals: 13, hw: 0.17, cup: 0.14, tip: 0.6, core: 0.42, dome: 0.34, col: rnd() < 0.5 ? [1, 0.96, 0.72] : [0.99, 0.83, 0.13], base: [0.98, 0.78, 0.1], eye: [0.9, 0.55, 0.05] }, 0.0055, G3);
  } else if (kind === 2) { // blue lupine: spikes of small florets over hand-shaped leaves
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + rnd(), h = 0.1 + rnd() * 0.06, c = V(Math.sin(a) * 0.1, h, Math.cos(a) * 0.1); stem(V(0, 0, 0), c, 0.004, G1); for (let k = 0; k < 7; k++) { const b = (k / 7) * TAU, dir = V(Math.sin(b), 0, Math.cos(b)); kite(c.clone(), dir, UP, 0.075, 0.016, 0.012, -0.004, G1, G2); } }
    for (const [x, z, a] of clump(4, 0.16)) {
      const h0 = 0.16 + rnd() * 0.1, hs = 0.2 + rnd() * 0.1, bx = x + Math.sin(a) * 0.03, bz = z + Math.cos(a) * 0.03, base = V(bx, h0, bz), tip = V(bx + Math.sin(a) * 0.03, h0 + hs, bz + Math.cos(a) * 0.03);
      stem(V(x * 0.3, 0, z * 0.3), tip, 0.005, G2);
      for (let j = 0; j < 7; j++) { const f = j / 7, c = base.clone().lerp(tip, f), sz = 0.036 * (1 - f * 0.55), cb = [0.3 + f * 0.25, 0.27 + f * 0.25, 0.82 + f * 0.1], ct = j % 3 === 0 ? [0.86, 0.84, 0.98] : [0.4 + f * 0.2, 0.36 + f * 0.2, 0.92];
        for (let k = 0; k < 5; k++) { const b = (k / 5) * TAU + j * 0.63, dir = V(Math.sin(b), 0, Math.cos(b)); kite(c.clone().addScaledVector(dir, 0.004), dir, UP, sz, sz * 0.55, sz * 0.5, sz * 0.75, cb, ct); } }
    }
  } else if (kind === 3) { // pink flax
    leaves(8, 0.09, 0.14, G2, G3);
    for (const [x, z, a] of clump(6, 0.2)) bloom(x, z, a, 0.14 + rnd() * 0.16, 0.046 + rnd() * 0.012, 0.4, { petals: 5, hw: 0.46, cup: 0.32, tip: 0.9, core: 0.2, dome: 0.1, col: [0.96, 0.54, 0.68], base: [0.74, 0.22, 0.4], eye: [0.96, 0.82, 0.25] }, 0.0045, G3);
  } else if (kind === 4) { // chamomile: many small white heads
    leaves(9, 0.1, 0.1, G2, G3);
    for (const [x, z, a] of clump(8, 0.27)) bloom(x, z, a, 0.1 + rnd() * 0.17, 0.042 + rnd() * 0.012, 0.45, { petals: 10, hw: 0.3, cup: -0.12, tip: 1.6, core: 0.46, dome: 0.5, col: [0.99, 0.99, 0.95], base: [0.97, 0.97, 0.9], eye: [0.97, 0.8, 0.1] }, 0.0035, G3);
  } else { // poppy, with one nodding bud
    leaves(6, 0.14, 0.2, G1, G2);
    for (const [x, z, a] of clump(4, 0.2)) bloom(x, z, a, 0.28 + rnd() * 0.2, 0.07 + rnd() * 0.018, 0.25, { petals: 4, hw: 0.62, cup: 0.42, tip: 1.2, core: 0.22, dome: 0.16, col: [0.97, 0.34, 0.07], base: [0.12, 0.02, 0.03], eye: [0.1, 0.12, 0.06] }, 0.0045, G2);
    const a = rnd() * TAU, top = V(Math.sin(a) * 0.12, 0.3, Math.cos(a) * 0.12); stem(V(0, 0, 0), top, 0.004, G2); for (let k = 0; k < 4; k++) { const b = (k / 4) * TAU, dir = V(Math.sin(b), 0, Math.cos(b)); kite(top.clone(), dir, V(0, -1, 0), 0.03, 0.012, 0.03, 0.045, G2, G1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.scale(1.5, 1.5, 1.5); return g;
}
function buildFlowers(n) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => { // a light breeze through the stalks, and petals that keep a little glow of their own
    sh.uniforms.uFT = FLOWERS.t;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFT;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
      { float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23, k = smoothstep(0.04, 0.6, transformed.y); transformed.x += sin(uFT * 1.7 + ph + transformed.y * 4.0) * 0.03 * k; transformed.z += cos(uFT * 1.3 + ph * 1.3) * 0.022 * k; }
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * 0.1;');
  };
  for (let k = 0; k < 6; k++) { const im = new THREE.InstancedMesh(flowerGeo(k, 1234 + k * 977), mat, n); im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.count = 0; scene.add(im); FLOWERS.meshes.push(im); }
  return FLOWERS;
}
function assignFlowers() { // which kind grows where: a different flower for each day, then loose patches of one kind with others mixed in
  const n = FL.n, lo = CFG.n.flowers[1], cnt = [0, 0, 0, 0, 0, 0], cntLo = [0, 0, 0, 0, 0, 0], DAY = [0, 1, 3, 2, 4, 5, 0], RING = [1, 4, 0, 3, 2, 5, 4, 1, 0, 3], col = new THREE.Color();
  const patch = (x, z) => { const u = Math.sin(x * 0.11 + 1.7) + Math.sin(z * 0.13 + 0.4) + Math.sin((x + z) * 0.07); return Math.floor(((u + 3) / 6) * 5.999); };
  FLOWERS.map.length = 0;
  for (let i = 0; i < n; i++) {
    const k = i < 7 ? DAY[i] : i < 17 ? RING[i - 7] : R2() < 0.62 ? patch(FL.x[i], FL.z[i]) : (R2() * 6) | 0;
    FLOWERS.map.push([k, cnt[k]]); const g = 0.9 + R2() * 0.2; FLOWERS.meshes[k].setColorAt(cnt[k], col.setRGB(g, g * (0.97 + R2() * 0.06), g * (0.94 + R2() * 0.1))); cnt[k]++; if (i < lo) cntLo[k]++;
  }
  FLOWERS.meshes.forEach((im, k) => { im.count = cnt[k]; if (im.instanceColor) im.instanceColor.needsUpdate = true; DENS.push({ im, hi: cnt[k], lo: cntLo[k] }); });
}
const BUSH_TINT = [[1, 1, 1], [0.93, 0.95, 0.84], [0.96, 0.94, 0.9], [1.05, 0.95, 0.84], [1.1, 1.06, 0.97], [0.84, 0.84, 0.77], [1.08, 1.0, 0.86]]; // straw, olive, sage, rust, bleached, shade
function putBushes(im, list, kind) { // grow each spot into a clump: one plant of its own height and spread, smaller ones leaning in around it
  if (!im) return; const rows = [];
  for (const [x, z, ry, s0] of list) {
    const s = kind ? s0 : s0 * (0.75 + R2() * R2() * 1.6); // a few grown into real thickets
    const n = kind ? 1 + (R2() < 0.35) : 1 + ((R2() * 3) | 0);
    for (let k = 0; k < n && rows.length < im.count; k++) {
      const a = R2() * TAU, d = k ? 0.4 + R2() * 0.9 * s : 0, ks = k ? 0.45 + R2() * 0.4 : 1, wide = 0.65 + R2() * 0.8;
      rows.push([x + Math.sin(a) * d, z + Math.cos(a) * d, ry + R2() * TAU, s * ks * wide * (R2() < 0.5 ? -1 : 1), s * ks * (0.55 + R2() * 0.85), (R2() - 0.5) * 0.24, (R2() - 0.5) * 0.24]);
    }
  }
  const c = new THREE.Color();
  for (let i = 0; i < im.count; i++) {
    const p = rows[i];
    if (p) { dummy.position.set(p[0], groundY(p[0], p[1]) - 0.04, p[1]); dummy.rotation.set(p[5], p[2], p[6]); dummy.scale.set(p[3], p[4], Math.abs(p[3])); }
    else { dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.0001); }
    dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
    const t = BUSH_TINT[(R2() * BUSH_TINT.length) | 0], g = 0.82 + R2() * 0.3; im.setColorAt(i, c.setRGB(t[0] * g, t[1] * g, t[2] * g));
  }
  im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; im.material.needsUpdate = true;
}
function makePebbles() { // grit and stones of every size: most a thumbnail, a few a fist, now and then one you would step around
  const geo = new THREE.IcosahedronGeometry(1, 1), mat = new THREE.MeshStandardMaterial({ map: tex('stone2', [0.35, 0.35]), roughness: 0.95, metalness: 0, flatShading: true });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + GLSL_NOISE).replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n{ float h = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453); vec3 q = transformed * 1.3 + h * 37.0; transformed *= 0.7 + 0.6 * vnoise(q); transformed.y *= 0.5 + 0.25 * fract(h * 7.0); }\n#endif');
  };
  const N = CFG.n.pebbles, big = Math.round(N[0] * 0.09), BIG = [big, Math.round(big * 0.6)], SMALL = [N[0] - big, N[1] - BIG[1]];
  const meshes = [[BIG, true], [SMALL, false]].map(([cnt, sh]) => { const im = new THREE.InstancedMesh(geo, mat, cnt[0]); im.castShadow = sh; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); DENS.push({ im, hi: cnt[0], lo: cnt[1] }); return im; });
  const c = new THREE.Color(), cols = [[0.86, 0.8, 0.68], [0.72, 0.68, 0.62], [0.8, 0.7, 0.56], [0.6, 0.55, 0.5], [0.92, 0.88, 0.8]];
  const cnt0 = [BIG[1], SMALL[1]]; // the counts every phone draws
  meshes.forEach((im, m) => {
    for (let i = 0; i < im.count; i++) {
      let x, z, guard = 0;
      do { const a = R2() * TAU, r = R2() < 0.55 ? CFG.wallR - 8 + R2() * (CFG.beaconR - CFG.wallR + 26) : 3 + R2() * 112; x = CFG.cx + Math.sin(a) * r; z = CFG.cz + Math.cos(a) * r; }
      while (guard++ < 30 && (Math.hypot(x, z - CFG.wz) > CFG.wr - 3 || groundY(x, z) < RIV.level + 0.15));
      const s = m === 0 ? 0.24 + R2() * R2() * 0.55 : 0.05 + Math.pow(R2(), 2.0) * 0.22;
      if (m === 0) { // the larger stones lie beside the ways that are walked, not on them: off the ring of the lights round the city and off the road up to the gate (moved aside, not re-drawn, so nothing else in the world moves)
        let dx = x - CFG.cx, dz = z - CFG.cz; const r = Math.hypot(dx, dz) || 1, d = r - CFG.beaconR; if (Math.abs(d) < 3.6) { const r2 = CFG.beaconR + (d < 0 ? -3.6 : 3.6); x = CFG.cx + (dx / r) * r2; z = CFG.cz + (dz / r) * r2; dx = x - CFG.cx; dz = z - CFG.cz; }
        if (Math.abs(dx) < 4.6 && dz > CFG.wallR - 3) x = CFG.cx + (dx < 0 ? -4.6 : 4.6);
        if (i < cnt0[m] && s > 0.36) COL.push({ x, z, r: s * 0.85 }); } // and the big ones are solid: you go round them
      dummy.position.set(x, groundY(x, z) - s * 0.18, z); dummy.rotation.set((R2() - 0.5) * 0.5, R2() * TAU, (R2() - 0.5) * 0.5); dummy.scale.set(s * (0.8 + R2() * 0.5), s, s * (0.8 + R2() * 0.5)); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      const k = cols[(R2() * cols.length) | 0], g = 0.8 + R2() * 0.3; im.setColorAt(i, c.setRGB(k[0] * g, k[1] * g, k[2] * g));
    }
    im.instanceMatrix.needsUpdate = true;
  });
}
// ── animals: flocks grazing by the camp and outside the walls ─────────────
// The animal models are single still meshes, so legs and tails move in the vertex shader:
// legs below the belly swing in diagonal pairs (a walk), the tail sways from its root.
const GAIT_T = { value: 0 };
const GAIT = { // leg height (share of height), tail starts (share of half-length from the middle), tail sway (share of height), legs walk?, turn the model to face +z
  sheep: [0.36, 0.84, 0.05, 1, 0], goat: [0.42, 0.84, 0.07, 1, 0], donkey: [0.45, 0.84, 0.08, 1, 1], ox: [0.42, 0.86, 0.07, 1, 0], dog: [0.3, 0.48, 0.2, 0, 1] };
function gaitify(im, kind) {
  const k = GAIT[kind]; if (!im || !k) return; const geo = im.geometry;
  if (k[4]) geo.rotateY(Math.PI);
  geo.computeBoundingBox(); const b = geo.boundingBox, H = b.max.y, half = (b.max.z - b.min.z) / 2;
  geo.setAttribute('aGait', new THREE.InstancedBufferAttribute(new Float32Array(im.count * 3), 3));
  const mat = im.material; mat.customProgramCacheKey = () => 'gait-' + kind;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uGaitT = GAIT_T; sh.uniforms.uG = { value: new THREE.Vector4(k[0] * H, half, H, k[3]) }; sh.uniforms.uTail = { value: new THREE.Vector3(k[1], k[2] * H, kind === 'dog' ? 0.04 * H : k[0] * H) };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aGait; uniform float uGaitT; uniform vec4 uG; uniform vec3 uTail;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        float zn = transformed.z / uG.y;
        float leg = (1.0 - smoothstep(uG.x * 0.2, uG.x, transformed.y)) * smoothstep(0.08, 0.3, abs(zn)) * (1.0 - smoothstep(0.62, 0.8, zn)) * (1.0 - smoothstep(0.8, 0.95, -zn));
        float a = aGait.x + abs(step(0.0, zn) - step(0.0, transformed.x)) * 3.14159;
        float w = leg * aGait.y * uG.w;
        transformed.z += w * uG.x * 0.36 * sin(a);
        transformed.y += w * uG.x * 0.12 * max(0.0, cos(a));
        float tl = clamp((-zn - uTail.x) / (1.0 - uTail.x), 0.0, 1.0) * step(uTail.z, transformed.y);
        transformed.x += tl * aGait.z * uTail.y * sin(uGaitT * 13.0 + float(gl_InstanceID) * 2.3);
      }`);
  };
  mat.needsUpdate = true;
}
function setGait(a) { const at = a.im.geometry.attributes.aGait; if (!at) return; at.setXYZ(a.i, a.gp || 0, a.amp || 0, a.wag || 0); at.needsUpdate = true; }
const HOUSE_H = 6.2 / 1.342; // the house model's height once it is 6.2 m across
function houseWalls(p) { // the four walls as a fence of small posts, open at the doorway (local +z, toward the city's heart)
  const H = HOUSE_H * p[3], c = Math.cos(p[2]), s = Math.sin(p[2]), add = (lx, lz) => COL.push({ x: p[0] + lx * c + lz * s, z: p[1] - lx * s + lz * c, r: 0.12, house: true });
  const hx = 0.645 * H, hz = 0.51 * H, d0 = 0.1 * H - 0.25, d1 = 0.43 * H + 0.25;
  for (const t of [0, 0.5]) { // both faces of the thick mud-brick wall: from outside, and from inside the room, so no body passes into it
    const ax = hx - t, az = hz - t;
    for (let x = -ax; x <= ax + 0.01; x += 0.3) { add(x, -az); if (x < d0 || x > d1) add(x, az); }
    for (let z = -az; z <= az + 0.01; z += 0.3) { add(-ax, z); add(ax, z); }
  }
}
// each house of the city its own: Bronze Age Canaanite homes were mud brick on stone footings, flat roofs of beams, reeds and packed clay,
// a stair or ladder to the roof, a walled yard with a bread oven, storage jars, a grinding stone, sometimes an upper room
const HX = { group: null, col: [] }, YARD = { walls: [], ovens: [] }, HXP = { stair: [], roof: [], mat: [], loom: [] };
const HFLOOR = { rc: new THREE.Raycaster(), o: new THREE.Vector3(), d: new THREE.Vector3(0, -1, 0) };
function houseFloorY(x, z) { // the top of the house's own floor, not the sand under it, so nothing sits half sunk in it
  const g = groundY(x, z); if (!M.house) return g; M.house.updateMatrixWorld(true); HFLOOR.rc.set(HFLOOR.o.set(x, g + 1.2, z), HFLOOR.d); HFLOOR.rc.far = 2.4;
  let best = g; for (const h of HFLOOR.rc.intersectObject(M.house, false)) if (h.point.y < g + 0.9 && h.point.y > best) best = h.point.y; return best;
}
function buildHouseExtras(spots) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }), parts = [], cols = [], C = new THREE.Color();
  const MUD = [0xd6c3a1, 0xcdb894, 0xdccaa8, 0xc8b28c], WOOD = 0x6e5236, REED = 0xb9a476, CLAY = 0xb08a62, STONE = 0x8d8478;
  spots.forEach((p, k) => {
    const H = HOUSE_H * p[3], hx = 0.645 * H, hz = 0.51 * H, top = 0.72 * H, c = Math.cos(p[2]), s = Math.sin(p[2]), mud = MUD[k % 4];
    const at = (geo, lx, y, lz, col, ry = 0) => { geo.rotateY(ry + p[2]); geo.translate(p[0] + lx * c + lz * s, groundY(p[0], p[1]) - 0.05 + y, p[1] - lx * s + lz * c); parts.push([geo, col]); };
    const block = (w, h, d, lx, y, lz, col, ry) => at(new THREE.BoxGeometry(w, h, d), lx, y + h / 2, lz, col, ry);
    const solid = (lx, lz, r) => cols.push({ x: p[0] + lx * c + lz * s, z: p[1] - lx * s + lz * c, r });
    const v = k % 6;
    const place = (kind, lx, y, lz, ry, dims, uniform) => HXP[kind].push({ x: p[0] + lx * c + lz * s, z: p[1] - lx * s + lz * c, y: houseFloorY(p[0] + lx * c + lz * s, p[1] - lx * s + lz * c) + 0.01 + y, ry: p[2] + ry, dims, uniform });
    // inside every room: a mat with bedding, a lamp and a jug in one corner; a loom for flax in another (Joshua 2:6)
    if (M.hmat) place('mat', -hx * 0.45, 0, hz * 0.12, (k % 2) * Math.PI, [1.9, 0, 1.6], true);
    if (M.hloom && k % 3 !== 2) { place('loom', hx - 1.05, 0, -hz + 0.95, 0, [0, 1.75, 0], true); solid(hx - 1.05, -hz + 0.95, 0.5); }
    if (v === 0 || v === 4) { const side = v ? -1 : 1, n = 7; if (M.hstair) place('stair', side * (hx + 0.48), 0, -hz + 1.56, 0, [0.95, top, 2.95]); else for (let i = 0; i < n; i++) block(0.85, (top * (i + 1)) / n, 0.42, side * (hx + 0.45), 0, -hz + 0.3 + i * 0.42, mud); for (let i = 0; i < 5; i++) solid(side * (hx + 0.45), -hz + 0.25 + i * 0.66, 0.5); } /* the stair is solid: walked round, not into */ // a mud-brick stair up the side to the roof
    if (v === 1 || v === 5 || v === 3) { // a walled yard in front: mud brick on a stone footing, a wide gate in the middle, a clay bread oven (tabun)
      const d = 3.4, gate = 1.3, ox = -hx * 0.55, wall = (lx0, lz0, lx1, lz1) => { const len = Math.hypot(lx1 - lx0, lz1 - lz0), n = Math.max(2, Math.round(len / 0.45)); YARD.walls.push({ x: p[0] + ((lx0 + lx1) / 2) * c + ((lz0 + lz1) / 2) * s, z: p[1] - ((lx0 + lx1) / 2) * s + ((lz0 + lz1) / 2) * c, ry: p[2] + Math.atan2(lz1 - lz0, lx1 - lx0) * -1, len }); for (let i = 0; i <= n; i++) solid(lx0 + ((lx1 - lx0) * i) / n, lz0 + ((lz1 - lz0) * i) / n, 0.22); };
      for (const sx of [-1, 1]) { wall(sx * (hx + 0.25), hz + 0.1, sx * (hx + 0.25), hz + d); wall(sx * gate, hz + d, sx * (hx + 0.25), hz + d); }
      YARD.ovens.push([p[0] + ox * c + (hz + 1.3) * s, p[1] - ox * s + (hz + 1.3) * c, p[2] + k]); solid(ox, hz + 1.3, 0.5);
    }
    if (v === 2 || v === 4 || v === 5) { // the flat roof that was: beam ends through the wall top, and the back half still roofed with reeds and clay
      if (M.hroof) place('roof', 0, top - 0.32, -hz * 0.47, 0, [2 * hx + 0.35, 0.55, hz * 1.08]);
      else { for (let i = 0; i < 6; i++) at(new THREE.CylinderGeometry(0.07, 0.08, 2 * hx + 0.9, 6).rotateZ(Math.PI / 2), 0, top - 0.12, -hz + 0.25 + i * (hz * 0.9) / 5, WOOD); block(2 * hx + 0.1, 0.22, hz * 1.05, 0, top, -hz * 0.47, REED); }
    }
    if (v === 3) { block(hx * 1.0, H * 0.42, hz * 0.95, -hx * 0.48, top, -hz * 0.5, mud); block(0.5, 0.7, 0.06, -hx * 0.48, top + 0.6, -hz * 0.02, 0x2e2216); } // an upper room on the roof, its little window toward the city
    if (v === 3 || v === 0) { for (let i = 0; i < 4; i++) { const lz = -hz + 0.6 + i * 0.62, lx = -(hx + 0.42); at(new THREE.SphereGeometry(0.3, 10, 8).scale(1, 1.5, 1), lx, 0.42, lz, i % 2 ? 0xa0704a : 0x8f6440); at(new THREE.CylinderGeometry(0.1, 0.14, 0.16, 8), lx, 0.88, lz, 0x8f6440); } solid(-(hx + 0.42), -hz + 1.5, 1.05); } // storage jars along the wall (the side away from the stair)
    if (v === 1 || v === 2) { block(0.75, 0.22, 0.42, hx * 0.5, 0, hz + 0.55, STONE); at(new THREE.SphereGeometry(0.16, 8, 6).scale(1.4, 0.45, 0.8), hx * 0.5, 0.25, hz + 0.55, 0x9a9184); solid(hx * 0.5, hz + 0.55, 0.42); } // a grinding stone by the door
  });
  const pos = [], nor = [], col = [];
  for (const [g0, hex] of parts) { const g1 = g0.index ? g0.toNonIndexed() : g0; g1.computeVertexNormals(); pos.push(...g1.attributes.position.array); nor.push(...g1.attributes.normal.array); C.set(hex).convertSRGBToLinear(); const jit = 0.94 + R2() * 0.1; for (let i = 0; i < g1.attributes.position.count; i++) col.push(C.r * jit, C.g * jit, C.b * jit); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; m.visible = false; scene.add(m); HX.group = m; HX.col = cols;
  if (M.yardwall) { // generated wall segments, stretched to each run of the yard wall
    const im = M.yardwall; im.geometry.computeBoundingBox(); const bb = im.geometry.boundingBox, alongZ = bb.max.z - bb.min.z > bb.max.x - bb.min.x, L0 = alongZ ? bb.max.z - bb.min.z : bb.max.x - bb.min.x;
    YARD.walls.forEach((w, i) => { if (i >= im.count) return; dummy.position.set(w.x, groundY(w.x, w.z) - 0.06, w.z); dummy.rotation.set(0, w.ry + (alongZ ? Math.PI / 2 : 0), 0); const k = w.len / L0; dummy.scale.set(alongZ ? 1 : k, 0.92 + (i % 3) * 0.05, alongZ ? k : 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    for (let i = YARD.walls.length; i < im.count; i++) { dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }
    im.instanceMatrix.needsUpdate = true; im.visible = false;
  }
  if (M.tabun) { put(M.tabun, YARD.ovens.map(([x, z, ry]) => [x, z, ry, 1, -0.04])); M.tabun.visible = false; }
  for (const [kind, im] of [['stair', M.hstair], ['roof', M.hroof], ['mat', M.hmat], ['loom', M.hloom]]) if (im) { placeFit(im, HXP[kind], kind === 'stair'); im.visible = false; }
  if (M.house) { const t = new THREE.Color(); spots.forEach((p, k) => M.house.setColorAt(k, t.setHex([0xffffff, 0xe8dccb, 0xf4e6d0, 0xdccfba, 0xfff4e4][k % 5]))); if (M.house.instanceColor) M.house.instanceColor.needsUpdate = true; }
}
function placeFit(im, list, rising) { // stretch a generated model to the measured place: dims are [across, height, along] in the house's frame (0 = keep proportion)
  im.geometry.computeBoundingBox(); const bb = im.geometry.boundingBox, gx = bb.max.x - bb.min.x, gy = bb.max.y - bb.min.y, gz = bb.max.z - bb.min.z;
  let flipRise = 0; if (rising) { const p = im.geometry.attributes.position, alongZ0 = gz >= gx; let a = 0, na = 0, b = 0, nb = 0; for (let i = 0; i < p.count; i++) { const t = alongZ0 ? p.getZ(i) : p.getX(i); if (t > 0) { a += p.getY(i); na++; } else { b += p.getY(i); nb++; } } flipRise = a / (na || 1) > b / (nb || 1) ? 0 : 1; im.userData.alongZ = alongZ0; }
  list.forEach((w, i) => {
    if (i >= im.count) return; const [tx, ty, tz] = w.dims; let rot = 0, sx, sy, sz;
    if (w.uniform) { const k = ty ? ty / gy : Math.max(tx, tz) / Math.max(gx, gz); sx = sy = sz = k; }
    else { const swap = (gx > gz) !== (tx > tz); rot = swap ? Math.PI / 2 : 0; sx = (swap ? tz : tx) / gx; sz = (swap ? tx : tz) / gz; sy = ty / gy; }
    if (rising) { const alongZ = gz >= gx; let r = alongZ ? 0 : -Math.PI / 2; if (flipRise) r += Math.PI; rot = r; sx = (alongZ ? tx : tz) / gx; sz = (alongZ ? tz : tx) / gz; } // the high end toward the front, where the roof is reached
    dummy.position.set(w.x, w.y, w.z); dummy.rotation.set(0, w.ry + rot, 0); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
  });
  for (let i = list.length; i < im.count; i++) { dummy.position.set(0, -50, 0); dummy.scale.setScalar(0.0001); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }
  im.instanceMatrix.needsUpdate = true;
}
function inTent(x, z) { // standing under one of the camp's tents? returns that tent
  for (const t of WORLD.tents || []) { const dx = x - t.x, dz = z - t.z, c = Math.cos(t.a), s = Math.sin(t.a); if (Math.abs(dx * c - dz * s) < 3.3 && Math.abs(dx * s + dz * c) < 3.3) return t; }
  return null;
}
const BIGCOL = { n: -1, list: [] };
function rockOut(o, pad) { // nobody walks through a boulder, a palm or a jar: pushed to its rim, they slide round it
  if (BIGCOL.n !== COL.length) { BIGCOL.n = COL.length; BIGCOL.list = COL.filter((c) => !c.house && c.r >= 0.5 && c.r < 3); }
  for (const c of BIGCOL.list) { const ex = o.x - c.x, ez = o.z - c.z, d = Math.hypot(ex, ez), m = c.r + pad; if (d < m && d > 1e-4) { o.x = c.x + (ex / d) * m; o.z = c.z + (ez / d) * m; } }
}
function houseOut(o, pad) { // keep a walker out of the houses (and their walled yards) of the fallen city: pushed to the nearest face, it slides along the wall
  if (!G.collapsed) return; const spots = WORLD.houseSpots || [];
  for (let k = 0; k < spots.length; k++) {
    const p = spots[k], H = HOUSE_H * p[3], c = Math.cos(p[2]), s = Math.sin(p[2]), dx = o.x - p[0], dz = o.z - p[1], lx = dx * c - dz * s, lz = dx * s + dz * c;
    const hx = 0.645 * H + 0.3 + pad, back = -0.51 * H - pad, front = 0.51 * H + ([1, 3, 5].includes(k % 6) ? 3.55 : 0.1) + pad;
    if (Math.abs(lx) >= hx || lz <= back || lz >= front) continue;
    const e = [hx - lx, lx + hx, lz - back, front - lz], m = Math.min(...e); let nx = lx, nz = lz;
    if (m === e[0]) nx = hx; else if (m === e[1]) nx = -hx; else if (m === e[2]) nz = back; else nz = front;
    o.x = p[0] + nx * c + nz * s; o.z = p[1] - nx * s + nz * c;
  }
}
function inHouse(x, z) {
  for (const p of WORLD.houseSpots || []) { const H = HOUSE_H * p[3], dx = x - p[0], dz = z - p[1], c = Math.cos(p[2]), s = Math.sin(p[2]), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < 0.64 * H && Math.abs(lz) < 0.5 * H) return p; }
  return null;
}
const ANIMALS = [];
const WANDER = { sheep: [0.75, 0.16, 0.13, 3, 0.015], goat: [0.95, 0.22, 0.17, 3.4, 0.02], donkey: [0.55, 0.08, 0.09, 2.5, 0.012], ox: [0.5, 0.06, 0.07, 2.2, 0.01] }; // radius, speed, rhythm, bob per radian, bob height
function layoutAnimals() {
  const herds = [ // centre, radius
    { x: -14, z: 75, r: 4.5, sheep: 4, goat: 2, dog: 1 }, { x: 15, z: 30, r: 5, sheep: 5, goat: 3, dog: 1 },
    { x: CFG.cx + Math.sin(1.25) * 57, z: CFG.cz + Math.cos(1.25) * 57, r: 4.5, sheep: 4, goat: 2, dog: 1 }, { x: CFG.cx + Math.sin(-2.1) * 57, z: CFG.cz + Math.cos(-2.1) * 57, r: 4.5, sheep: 3, goat: 2, dog: 1 }];
  const rows = { sheep: [], goat: [], donkey: [], ox: [], dog: [], hen: [], chick: [] };
  const spot = (cx, cz, r) => { for (let k = 0; k < 20; k++) { const a = R2() * TAU, d = Math.sqrt(R2()) * r, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d; if (!COL.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.9) && ![...rows.sheep, ...rows.goat].some((p) => Math.hypot(p[0] - x, p[1] - z) < 1.3)) return [x, z]; } return [cx + (R2() - 0.5) * r, cz + (R2() - 0.5) * r]; };
  for (const h of herds) for (const kind of ['sheep', 'goat', 'dog']) for (let i = 0; i < h[kind]; i++) { const [x, z] = kind === 'dog' ? [h.x + h.r + 1.2, h.z + (R2() - 0.5) * 3] : spot(h.x, h.z, h.r); rows[kind].push([x, z, R2() * TAU, 0.85 + R2() * 0.3]); }
  for (const [x, z] of [[9.5, 79], [-11, 42], [-9.5, 108.5]]) rows.donkey.push([x, z, R2() * TAU, 0.92 + R2() * 0.16]);
  for (const [x, z] of [[12, 71], [-16, 24], [29, 79.5]]) rows.ox.push([x, z, R2() * TAU, 0.9 + R2() * 0.2]);
  { // the days of the march: hens and chicks by the path, a dog or an ox further on
    const U = TAU / 7, ring = (u, r) => [CFG.cx + Math.sin(u * U) * r, CFG.cz + Math.cos(u * U) * r];
    for (const u of [1.5, 3.5, 5.5]) {
      const [hx, hz] = ring(u, 52.5);
      for (let i = 0; i < 4; i++) { const a = R2() * TAU, d = 0.4 + R2() * 1.6; rows.hen.push([hx + Math.sin(a) * d, hz + Math.cos(a) * d, R2() * TAU, 0.9 + R2() * 0.25]); }
      for (let i = 0; i < 6; i++) { const a = R2() * TAU, d = 0.3 + R2() * 1.4; rows.chick.push([hx + Math.sin(a) * d, hz + Math.cos(a) * d, R2() * TAU, 0.85 + R2() * 0.3]); }
    }
    for (const u of [1.5, 2.5, 4.5, 6.5]) { const [x, z] = ring(u + 0.12, 54); rows.dog.push([x, z, R2() * TAU, 0.95 + R2() * 0.15]); }
    for (const u of [2.5, 3.5, 5.5]) { const [x, z] = ring(u - 0.15, 55.5); rows.ox.push([x, z, R2() * TAU, 0.9 + R2() * 0.2]); }
  }
  const tint = new THREE.Color();
  for (const kind in rows) {
    const im = M[kind]; if (!im) continue;
    rows[kind].forEach((p, i) => { if (i >= im.count) return; const y = groundY(p[0], p[1]); ANIMALS.push({ im, i, kind, x: p[0], z: p[1], y, ry: p[2], ry0: p[2], s: p[3], ph: R2() * 100, wag: kind === 'dog' ? 0.4 : 0.2 }); if (kind !== 'hen' && kind !== 'chick') COL.push({ x: p[0], z: p[1], r: kind === 'ox' || kind === 'donkey' ? 0.9 : 0.45 }); const v = 0.86 + R2() * 0.2; im.setColorAt(i, tint.setRGB(v, v, v * 0.98)); });
    for (let i = rows[kind].length; i < im.count; i++) { dummy.position.set(0, -60, 0); dummy.scale.setScalar(1e-4); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }
    if (im.instanceColor) im.instanceColor.needsUpdate = true; im.material.needsUpdate = true;
  }
  updateAnimals(0, true); initShadows();
}
function updateAnimals(dt, all) { // grazing life: slow turns and breathing
  const t = G.now, dirty = new Set(); GAIT_T.value = t;
  for (const a of ANIMALS) {
    if (!all && Math.abs(a.x - P.x) + Math.abs(a.z - P.z) > 70) continue;
    const grazer = a.kind === 'sheep' || a.kind === 'goat', bird = a.kind === 'hen' || a.kind === 'chick'; let x = a.x, z = a.z, y = a.y - 0.03, sq = 1;
    if (bird) { // scratching about: little loops, a peck now and then; chicks quicker, with tiny hops
      const ch = a.kind === 'chick', w = ch ? 0.55 : 0.7, f = ch ? 1.3 : 0.45, u = t * f + a.ph, v = t * f * 0.8 + a.ph * 1.7;
      x += Math.sin(u) * w; z += Math.cos(v) * w; a.ry = Math.atan2(Math.cos(u), -Math.sin(v) * 0.8);
      y = groundY(x, z) - 0.01 + (ch ? Math.abs(Math.sin(t * 9 + a.ph)) * 0.025 : 0); if (!ch && Math.sin(t * 2.1 + a.ph) > 0.55) sq = 0.88;
    } else if (WANDER[a.kind]) { // drift about home: dogs trot in bursts, flocks shuffle while grazing, cattle take a step now and then
      const w = WANDER[a.kind], sp = a.riding ? 0 : w[1] * Math.max(0, Math.sin(t * w[2] + a.ph) * 1.3 - 0.3); a.u = (a.u || 0) + dt * sp; if (a.rox) { x += a.rox; z += a.roz; }
      const u = a.u + a.ph, r = w[0]; x += Math.sin(u) * r; z += Math.cos(u * 0.77 + 1.3) * r * 0.8;
      if (sp > 0.004) a.ry = lerpAngle(a.ry, Math.atan2(Math.cos(u) * r, -0.616 * Math.sin(u * 0.77 + 1.3) * r), 1 - Math.exp(-4 * dt));
      const v = a.px === undefined || dt <= 0 ? 0 : Math.hypot(x - a.px, z - a.pz) / dt, leg = GAIT[a.kind][0] * a.s * (a.kind === 'sheep' ? 0.7 : a.kind === 'goat' ? 0.9 : 1.6);
      a.amp = damp(a.amp || 0, clamp(v / 0.18, 0, 1), 5, dt); a.gp = (a.gp || 0) + dt * (v / Math.max(leg * 1.5, 0.05)) * TAU * 0.5 + dt * a.amp * 0.5;
      y = groundY(x, z) - 0.03 + Math.abs(Math.sin(a.gp)) * w[4] * a.amp;
      if (a.look > t && !a.riding) a.ry = lerpAngle(a.ry, Math.atan2(P.x - x, P.z - z), 1 - Math.exp(-3 * dt));
      a.wag = damp(a.wag, a.look > t ? 0.9 : 0.2 + 0.25 * Math.max(0, Math.sin(t * 0.7 + a.ph)), 4, dt); setGait(a);
    } else if (a.kind === 'dog') { // a sitting dog: it watches you come, wags, and barks back when you tap it
      const d = Math.hypot(P.x - x, P.z - z), near = d < 11 && G.phase !== 'title';
      a.ry = lerpAngle(a.ry, near ? Math.atan2(P.x - x, P.z - z) : a.ry0 + Math.sin(t * 0.17 + a.ph) * 0.7, 1 - Math.exp(-(near ? 2.4 : 0.6) * dt));
      a.wag = damp(a.wag, a.look > t ? 1.25 : near ? 0.85 : 0.3 + 0.3 * Math.max(0, Math.sin(t * 0.4 + a.ph)), 5, dt); setGait(a);
    } else a.ry += Math.sin(t * 0.11 + a.ph) * dt * (grazer ? 0.16 : 0.06);
    const br = 1 + 0.014 * Math.sin(t * (a.kind === 'dog' ? 3.2 : 1.5) + a.ph);
    a.px = x; a.pz = z; dummy.position.set(x, y, z); dummy.rotation.set(0, a.ry, 0); dummy.scale.set(a.s, a.s * br * sq, a.s); dummy.updateMatrix(); a.im.setMatrixAt(a.i, dummy.matrix); dirty.add(a.im);
  }
  for (const im of dirty) im.instanceMatrix.needsUpdate = true;
}
function layoutScenery() {
  const awayFromCamp = (x, z) => !(Math.abs(x) < 26 && z > 70);
  const ring = (r) => { const a = R() * TAU; return [CFG.cx + Math.sin(a) * r, CFG.cz + Math.cos(a) * r]; };
  // flowers: 0-6 at the seven days, 7-16 around the cairn, the rest across the ruins
  for (let i = 0; i < FL.n; i++) {
    let x, z; const f = (i - 17) / Math.max(1, FL.n - 17);
    if (i < 7) { const b = beaconPos(i + 1), a = Math.atan2(b.x - CFG.cx, b.z - CFG.cz); x = b.x + Math.sin(a) * 3.6; z = b.z + Math.cos(a) * 3.6; }
    else if (i < 17) { const a = ((i - 7) / 10) * TAU + 0.3; x = CFG.cx + Math.sin(a) * 3.5; z = CFG.cz + Math.cos(a) * 3.5; }
    else if (f < 0.34) [x, z] = ring(CFG.wallR - 4 + R() * 13);
    else if (f < 0.62) [x, z] = ring(5.5 + R() * (CFG.wallR - 10));
    else if (f < 0.8) { x = CFG.cx + (R() < 0.5 ? -1 : 1) * (3.1 + R() * 1.6); z = CFG.cz - (CFG.wallR + 18) + R() * (2 * CFG.wallR + 34); }
    else [x, z] = ring(CFG.keepOut + 2 + R() * 14);
    FL.x[i] = x; FL.z[i] = z; FL.y[i] = groundY(x, z) - 0.05; FL.ry[i] = R() * TAU; FL.s[i] = i < 17 ? 0.8 + R() * 0.3 : 0.7 + R() * 0.75;
  }
  for (let i = 0; i < RB.n; i++) {
    let a = 0.42 + (i / RB.n) * (TAU - 0.84) + (R() - 0.5) * 0.2; if (Math.abs(a - Math.PI) < 0.32) a += 0.5;
    const r = CFG.wallR - 2 + R() * 7; RB.x[i] = CFG.cx + Math.sin(a) * r; RB.z[i] = CFG.cz + Math.cos(a) * r; RB.y[i] = groundY(RB.x[i], RB.z[i]) - 0.25; RB.ry[i] = R() * TAU; RB.s[i] = 0.8 + R() * 0.6;
  }
  if (M.flower) assignFlowers();
  for (const [im, D] of [[M.flower, FL], [M.rubble, RB]]) if (im) { for (let i = 0; i < D.n; i++) writeBloom(im, D, i, 0); im.instanceMatrix.needsUpdate = true; }
  const palms = spots(CFG.n.palms[0] - 6, 52, 112, 2.2, awayFromCamp).map(([x, z]) => { const ry = R() * TAU, s = 0.8 + R() * 0.5; return [x, z, ry, s, -1.62 * s, 0.9]; });
  for (const [x, z] of [[-11, 45.6], [13, 46], [-23, 70.6], [20, 71], [-37, 45], [35, 70.4]]) { const ry = R() * TAU, s = 0.85 + R() * 0.4; palms.unshift([x, z, ry, s, -1.62 * s, 0.9]); }
  { const keep = palms.filter(([x, z]) => !(z < 52 && Math.abs(x) < 42)); palms.length = 0; palms.push(...keep); } // the bare plain between the river and the gate: no palms in the view of the city
  put(M.palm, palms); WORLD.palms = palms;
  if (M.palm) { // the generated trunk ends in a ragged hollow shell: a solid foot of trunk and a little heap of blown sand close it at the ground
    const n = M.palm.count, foot = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.3, 1.7, 9).translate(0, 0.62, 0), new THREE.MeshStandardMaterial({ map: tex('stone2', [1, 2]), color: 0x7a6a56, roughness: 1 }), n), heap = new THREE.InstancedMesh(new THREE.SphereGeometry(0.62, 12, 6, 0, TAU, 0, Math.PI / 2).scale(1, 0.32, 1), new THREE.MeshStandardMaterial({ map: tex('sand', [1, 1]), color: 0xe2cfa8, roughness: 1 }), n);
    for (let i = 0; i < n; i++) { const p = palms[i]; if (p) { dummy.position.set(p[0], lowY(p[0], p[1], 0.6) - 0.15, p[1]); dummy.rotation.set(0, p[2], 0); dummy.scale.setScalar(p[3]); } else { dummy.position.set(0, -60, 0); dummy.scale.setScalar(1e-4); } dummy.updateMatrix(); foot.setMatrixAt(i, dummy.matrix); heap.setMatrixAt(i, dummy.matrix); }
    foot.castShadow = true; foot.receiveShadow = heap.receiveShadow = true; foot.frustumCulled = heap.frustumCulled = false; scene.add(foot, heap);
    const d = DENS.find((e) => e.im === M.palm); if (d) DENS.push({ im: foot, hi: d.hi, lo: d.lo }, { im: heap, hi: d.hi, lo: d.lo }); // fewer palms on the lighter tier, fewer feet
  } palms.forEach((p) => COL.push({ x: p[0], z: p[1], r: 0.7 }));
  const ac = spots(CFG.n.acacia[0], 56, 114, 4, awayFromCamp).map(([x, z]) => [x, z, R() * TAU, 0.8 + R() * 0.5, -0.1]);
  put(M.acacia, ac); ac.forEach((p) => COL.push({ x: p[0], z: p[1], r: 0.8 }));
  const big = spots(24, 51, 116, 1.4).map(([x, z]) => { const ry = R() * TAU, s = 0.6 + R() * 1.1; return [x, z, ry, s, -0.2 * s, 1.0 * s]; });
  big.forEach((p) => COL.push({ x: p[0], z: p[1], r: 1.3 * p[3] }));
  const bedStones = []; for (let i = 0; i < 16; i++) { const s = 0.1 + R() * 0.17, sd = i % 2 ? 1 : -1; bedStones.push([sd * (1.9 + R() * 1.9), CFG.riverZ0 + 0.6 + R() * (CFG.riverZ1 - CFG.riverZ0 - 1.2), R() * TAU, s, -0.5 * s]); }
  bedStones.forEach((p) => COL.push({ x: p[0], z: p[1], r: 0.25 + 1.35 * p[3] })); // the stones in the dry bed are solid too: you go round them
  const rocks = []; for (let i = 0; i < 24; i++) { if (bedStones[i]) rocks.push(bedStones[i]); rocks.push(big[i] || bedStones[0]); }
  put(M.rock, rocks);
  const tents = [[-13.5, 90, 0], [14.5, 95, 0], [-11.5, 103, 0], [17, 81.5, 0]].map(([x, z]) => [x, z, Math.atan2(-x, 84 - z) + (WORLD.tentYaw || 0), 1, -0.04, 3.2]);
  put(M.tent, tents); WORLD.tents = tents.map((p) => ({ x: p[0], z: p[1], a: p[2] }));
  tents.forEach((p) => { // a goat-hair tent open on the side that faces the camp: walk in under it. Its back and sides hold you, the front does not.
    const c = Math.cos(p[2]), s = Math.sin(p[2]), add = (lx, lz) => COL.push({ x: p[0] + lx * c + lz * s, z: p[1] - lx * s + lz * c, r: 0.42 });
    for (let v = -3.5; v <= 3.51; v += 0.6) { add(v, -3.45); add(-3.6, v); add(3.6, v); }
    for (const v of [2.5, 3.1]) { add(v, 3.5); add(-v, 3.5); }
    const pole = (lx, lz, r) => COL.push({ x: p[0] + lx * c + lz * s, z: p[1] - lx * s + lz * c, r }); pole(3.55, 3.5, 0.62); pole(-3.55, 3.5, 0.62); pole(3.55, -3.4, 0.6); pole(-3.55, -3.4, 0.6); // the poles: room for a swinging arm, so no hand passes through them
  });
  const jars = [[5.4, 88.6], [-7.6, 95.5], [10.6, 100.5]].map(([x, z]) => [x, z, R() * TAU, 1, -0.03, 1.1]);
  put(M.jars, jars); jars.forEach((p) => COL.push({ x: p[0], z: p[1], r: 1.25 }));
  WORLD.campfire = { x: jars[0][0], z: jars[0][1], y: lowY(jars[0][0], jars[0][1], 1.1), ry: jars[0][2] };
  const houses = [[32, 14], [112, 15.5], [205, 21], [292, 20], [70, 21], [248, 15], [148, 22], [330, 23], [20, 25.5], [226, 26]].map(([deg, r]) => { const a = (deg * Math.PI) / 180; const hx = CFG.cx + Math.sin(a) * r, hz = CFG.cz + Math.cos(a) * r; R(); return [hx, hz, Math.atan2(CFG.cx - hx, CFG.cz - hz) + (R() - 0.5) * 0.5, 0.9 + R() * 0.3, -0.1]; });
  put(M.house, houses); WORLD.houseSpots = houses; if (M.house) M.house.visible = false; buildHouseExtras(houses);
  put(M.cairn, [[CFG.cx, CFG.cz, 0.4, 1, 0]]); if (M.cairn) M.cairn.visible = false;
  const grass = spots(CFG.n.grass[0] - 26, 50, 118, 0.3).map(([x, z]) => [x, z, R() * TAU, 0.7 + R() * 0.9, 0]);
  for (let i = 0; i < 26; i++) { const [x, z] = ring(CFG.keepOut + 0.6 + R() * 3.2); if (Math.abs(x - CFG.cx) > 6) grass.unshift([x, z, R() * TAU, 0.6 + R() * 0.6, 0]); }
  putBushes(M.grass, grass.filter(([x, z]) => !(z < 52 && z > 6 && Math.abs(x) < 46)), 0);
  const reeds = []; for (let i = 0; i < CFG.n.reeds[0]; i++) { const s = i % 2 ? 1 : -1, north = i % 4 < 2; const rx = s * (4.9 + R() * R() * 80), rb = riverBend(rx); reeds.push([rx, north ? CFG.riverZ0 - 0.2 - R() * 1.2 + rb[0] : CFG.riverZ1 + 0.2 + R() * 1.2 + rb[1], R() * TAU, 0.8 + R() * 0.7, 0]); }
  putBushes(M.reeds, reeds.filter(([x, z]) => !(z < CFG.riverZ0 + 1 && Math.abs(x) < 46)), 1); // the far bank, facing the city, left bare; each clump its own height and shade (green at the water, straw and grey-green among them)
  { // three shrubs of the Jordan valley in spring, each its own size and shade: silver-grey saltbush, feathery tamarisk by the water, low thorn (nothing round and bright green)
    const all = spots(CFG.n.shrub[0] + CFG.n.shrub2[0] + CFG.n.shrub3[0], 46, 116, 0.8).filter(([x, z]) => !(z < 52 && Math.abs(x) < 46)), sb = [], tm = [], th = []; // nor shrubs there: dry ground up to the wall
    for (const [x, z] of all) { const wet = Math.abs(z - (CFG.riverZ0 + CFG.riverZ1) / 2) < 22, r = R2(); (wet ? (r < 0.5 ? tm : r < 0.8 ? sb : th) : (r < 0.5 ? sb : r < 0.75 ? th : tm)).push([x, z, R2() * TAU, 0.45 + R2() * R2() * 1.5, 0]); }
    putBushes(M.shrub, sb, 1); putBushes(M.shrub2, tm, 1); putBushes(M.shrub3, th, 1);
  }
  makePebbles();
}

// ── guidance: flowing chevrons on the ground toward the next light ────────
{
  const ct = canvasTex(64, 64, (c) => { c.clearRect(0, 0, 64, 64); c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); c.moveTo(12, 44); c.lineTo(32, 20); c.lineTo(52, 44); c.strokeStyle = 'rgba(60,40,10,.6)'; c.lineWidth = 14; c.stroke(); c.strokeStyle = '#ffd35e'; c.lineWidth = 8; c.stroke(); });
  const cg = new THREE.PlaneGeometry(1.5, 1.5); cg.rotateX(-Math.PI / 2);
  WORLD.chev = new THREE.InstancedMesh(cg, new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }), 12);
  WORLD.chev.frustumCulled = false; WORLD.chev.visible = false; WORLD.chev.renderOrder = 2; scene.add(WORLD.chev);
}
const WP = { x: 0, z: 0 }, GP = { x: 0, z: 0 };
const tilt = new THREE.Object3D(); tilt.rotation.order = 'YXZ';
function ringGuide() { // during the march the way bends with the wall
  const t = G.target; if (!t || G.stage !== 3 || G.collapsed) return null;
  const aP = Math.atan2(P.x - CFG.cx, P.z - CFG.cz), aT = Math.atan2(t.x - CFG.cx, t.z - CFG.cz);
  let d = aT - aP; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU;
  return Math.abs(d) > 0.09 ? { aP, d, rP: Math.hypot(P.x - CFG.cx, P.z - CFG.cz) } : null;
}
function guidePoint(s, rg, out) { // the spot `s` metres ahead along the suggested way
  if (rg) { const a = rg.aP + Math.sign(rg.d) * Math.min(s / CFG.beaconR, Math.abs(rg.d)), r = lerp(rg.rP, CFG.beaconR, smooth(s / 7)); out.x = CFG.cx + Math.sin(a) * r; out.z = CFG.cz + Math.cos(a) * r; }
  else { const wp = waypoint(), dx = wp.x - P.x, dz = wp.z - P.z, d = Math.hypot(dx, dz) || 1; out.x = P.x + (dx / d) * s; out.z = P.z + (dz / d) * s; }
  return out;
}
function waypoint() { // where to walk next on the way to the target (roads first)
  const t = G.target; WP.x = t.x; WP.z = t.z;
  const rg = ringGuide(); if (rg) return guidePoint(3.4, rg, WP);
  if (!G.collapsed) { // the straight line would run into the wall: follow the ring round instead, the short way
    const ax = P.x - CFG.cx, az = P.z - CFG.cz, bx = t.x - CFG.cx, bz = t.z - CFG.cz, ex = bx - ax, ez = bz - az, L2 = ex * ex + ez * ez || 1, u = clamp(-(ax * ex + az * ez) / L2, 0, 1), dmin = Math.hypot(ax + ex * u, az + ez * u);
    if (dmin < CFG.keepOut + 1.2 && u > 0.02 && u < 0.98) { const aP = Math.atan2(ax, az), aT = Math.atan2(bx, bz); let d = aT - aP; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; return guidePoint(3.4, { aP, d, rP: Math.hypot(ax, az) }, WP); }
  }
  if (t.z < CFG.riverZ0 && P.z > CFG.riverZ0 - 0.5) { WP.x = 0; WP.z = Math.abs(P.x) > 1.2 && P.z > CFG.riverZ1 ? CFG.riverZ1 + 1.2 : CFG.riverZ0 - 2; return WP; }
  if (G.collapsed) {
    const rP = Math.hypot(P.x - CFG.cx, P.z - CFG.cz), rT = Math.hypot(t.x - CFG.cx, t.z - CFG.cz), off = Math.abs(P.x - CFG.cx) > 1.6;
    const pOut = rP > CFG.wallR - 2, tOut = rT > CFG.wallR - 2;
    if (off && (pOut !== tOut || (pOut && tOut && (P.z - CFG.cz) * (t.z - CFG.cz) < 0))) { WP.x = CFG.cx; WP.z = pOut ? CFG.cz + Math.sign(P.z - CFG.cz || 1) * Math.max(Math.abs(P.z - CFG.cz), CFG.keepOut + 2) : P.z + Math.sign(t.z - P.z) * 3; }
    else if (Math.abs(t.x - CFG.cx) < 0.5 && Math.abs(P.x - CFG.cx) < 2.2 && (P.z - CFG.cz) * (t.z - CFG.cz) < 0 && Math.abs(P.z - CFG.cz) < 9) { WP.x = CFG.cx + (P.x >= CFG.cx ? 2.6 : -2.6); WP.z = CFG.cz; } // step around the cairn
  }
  return WP;
}
function updateChevrons() {
  const c = WORLD.chev, show = !!G.target && G.phase === 'play'; c.visible = show; if (!show) return;
  const rg = ringGuide(), wp = waypoint(), total = rg ? Math.abs(rg.d) * CFG.beaconR : Math.hypot(wp.x - P.x, wp.z - P.z), flow = (G.now * 2.6) % 2.2;
  for (let i = 0; i < 12; i++) {
    const s = 2 + i * 2.2 + flow, k = s > total - 1.2 ? 0 : Math.min(1, (s - 1.6) / 1.4) * Math.min(1, (27.5 - s) / 3);
    guidePoint(s, rg, GP); const qx = GP.x, qz = GP.z; guidePoint(s + 0.7, rg, GP);
    const ux = GP.x - qx, uz = GP.z - qz, ul = Math.hypot(ux, uz) || 1, vx = ux / ul, vz = uz / ul;
    const g0 = groundY(qx - vx * 0.7, qz - vz * 0.7), g1 = groundY(qx + vx * 0.7, qz + vz * 0.7);
    tilt.position.set(qx, Math.max(groundY(qx, qz), (g0 + g1) / 2) + 0.1, qz); tilt.rotation.set(Math.atan2(g1 - g0, 1.4), Math.atan2(-vx, -vz), 0); tilt.scale.setScalar(Math.max(k, 1e-4)); tilt.updateMatrix(); c.setMatrixAt(i, tilt.matrix);
  }
  c.instanceMatrix.needsUpdate = true;
}

// ── hero: clips, calibration, horn ─────────────────────────────────────────
const hero = new THREE.Group(); scene.add(hero);
const HERO = { mixer: null, act: {}, w: {}, bones: {}, hornT: 0, hornK: 0, kneelT: 0, kneelAt: 0, kneelGoal: 0, stride: 1, body: null };
{
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.7, 24), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, opacity: 0.4, map: canvasTex(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 2, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }) }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.05; blob.renderOrder = 1; hero.add(blob); HERO.blob = blob;
}
function stripRootMotion(clip) {
  for (const tr of clip.tracks) {
    if (!tr.name.endsWith('.position')) continue;
    const v = tr.values, a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < v.length; i += 3) for (let k = 0; k < 3; k++) { a[k] = Math.min(a[k], v[i + k]); b[k] = Math.max(b[k], v[i + k]); }
    const big = Math.max(b[0] - a[0], b[2] - a[2]);
    if (big > 1e-4 && big > 4 * Math.max(b[1] - a[1], 1e-5)) for (let i = 0; i < v.length; i += 3) { v[i] = v[0]; v[i + 2] = v[2]; }
  }
  return clip;
}
function poseClip(clip, t, name) {
  const tracks = clip.tracks.map((tr) => { const v = Array.from(tr.createInterpolant().evaluate(t)); return new tr.constructor(tr.name, [0, 1], v.concat(v)); });
  return new THREE.AnimationClip(name, 1, tracks);
}
function fitHuman(root, height) { // scale to height, feet on the ground, centred
  root.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; fixMat(o.material); } });
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), s = height / (box.max.y - box.min.y || 1);
  root.scale.multiplyScalar(s); root.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s, -((box.min.z + box.max.z) / 2) * s);
}
// ── gait retouching: the clips come from a motion library; each walker's clips are fitted here, once, at load ──
const TOUCHED = new WeakSet(); // value arrays already retouched (clips in one file can share them)
const fresh = (t) => !!t && !TOUCHED.has(t.values) && !!TOUCHED.add(t.values);
function calmGait(clip, root, lim) { // keep the hips' sway, roll and twist within a calm walk; the legs and the spine keep their world pose
  let hips = null; root.traverse((o) => { if (o.isBone && o.name === 'Hips') hips = o; });
  const find = (n) => clip.tracks.find((t) => t.name === n), tq = hips && find('Hips.quaternion');
  if (!tq || !root.parent || tq.values.length !== tq.times.length * 4 || !fresh(tq)) return;
  root.updateMatrixWorld(true);
  const Q = () => new THREE.Quaternion(), n = tq.times.length, q = Q(), w = Q(), mean = Q(), rel = Q(), D = [], RV = [], W = [], rad = Math.PI / 180;
  const pr = root.parent.getWorldQuaternion(Q()).invert().multiply(hips.parent.getWorldQuaternion(Q())), pri = pr.clone().invert(); // bone parent, seen from the walker
  for (let i = 0; i < n; i++) { q.fromArray(tq.values, i * 4); const wi = pr.clone().multiply(q); if (i && wi.dot(W[0]) < 0) wi.set(-wi.x, -wi.y, -wi.z, -wi.w); W.push(wi); mean.x += wi.x; mean.y += wi.y; mean.z += wi.z; mean.w += wi.w; }
  mean.w -= 1; mean.normalize(); const meanI = mean.clone().invert(); // Q() starts at w = 1
  let y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < n; i++) { // each pose as a rotation vector away from the mean pose: x pitch, y twist, z roll
    rel.copy(W[i]).multiply(meanI); if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
    const sn = Math.hypot(rel.x, rel.y, rel.z), f = sn > 1e-9 ? (2 * Math.atan2(sn, rel.w)) / sn : 2, v = [rel.x * f, rel.y * f, rel.z * f];
    RV.push(v); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); z0 = Math.min(z0, v[2]); z1 = Math.max(z1, v[2]);
  }
  const kYaw = Math.min(1, (lim.yaw * rad) / Math.max(y1 - y0, 1e-6)), kRoll = Math.min(1, (lim.roll * rad) / Math.max(z1 - z0, 1e-6));
  for (let i = 0; i < n; i++) {
    const rx = RV[i][0], ry = RV[i][1] * kYaw, rz = RV[i][2] * kRoll, a2 = Math.hypot(rx, ry, rz), g = a2 > 1e-9 ? Math.sin(a2 / 2) / a2 : 0.5;
    w.set(rx * g, ry * g, rz * g, Math.cos(a2 / 2)).multiply(mean).premultiply(pri); // the calmer local rotation
    q.fromArray(tq.values, i * 4); D.push(w.clone().invert().multiply(q)); w.toArray(tq.values, i * 4);
  }
  const at = (t) => { let i = 0; while (i < n - 2 && tq.times[i + 1] < t) i++; const t0 = tq.times[i], t1 = tq.times[i + 1], k = t1 > t0 ? clamp((t - t0) / (t1 - t0), 0, 1) : 0; return rel.copy(D[i]).slerp(D[i + 1], k); };
  for (const c of hips.children) { // what was taken out of the pelvis goes back into its children
    const tc = c.isBone && find(c.name + '.quaternion'); if (!tc || tc.values.length !== tc.times.length * 4 || !fresh(tc)) continue;
    for (let j = 0; j < tc.times.length; j++) { q.fromArray(tc.values, j * 4); w.copy(tc.times.length === n ? D[j] : at(tc.times[j])).multiply(q).toArray(tc.values, j * 4); }
  }
  const tp = find('Hips.position');
  if (tp && tp.values.length === tp.times.length * 3 && fresh(tp)) { // sideways sway only
    const ax = new THREE.Vector3(1, 0, 0).applyQuaternion(pri), v = tp.values, m = tp.times.length, unit = hips.parent.getWorldScale(new THREE.Vector3()).x || 1; let mid = 0, lo = Infinity, hi = -Infinity;
    const side = (i) => v[i * 3] * ax.x + v[i * 3 + 1] * ax.y + v[i * 3 + 2] * ax.z;
    for (let i = 0; i < m; i++) { const sv = side(i); mid += sv / m; lo = Math.min(lo, sv); hi = Math.max(hi, sv); }
    const kSway = Math.min(1, lim.sway / Math.max((hi - lo) * unit, 1e-6));
    for (let i = 0; i < m; i++) { const k = (side(i) - mid) * (1 - kSway); v[i * 3] -= ax.x * k; v[i * 3 + 1] -= ax.y * k; v[i * 3 + 2] -= ax.z * k; }
  }
}
function tuneClip(clip, root, o) { // retouch a clip pose by pose: longer strides, feet pointing ahead, shoulders up
  const frame = root.parent, B = {}; root.traverse((b) => { if (b.isBone) B[b.name] = b; });
  for (const k of ['Hips', 'neck', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot', 'LeftShoulder', 'LeftArm', 'RightShoulder', 'RightArm']) if (!B[k]) return null;
  const binds = [], track = {}; let n = 0;
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.'), node = B[t.name.slice(0, dot)], prop = t.name.slice(dot + 1); if (!node || !node[prop] || !node[prop].fromArray) continue;
    const size = t.getValueSize(); if (!n) n = t.times.length; if (t.times.length !== n || t.values.length !== n * size) return null;
    binds.push({ t, node, prop, size }); track[t.name] = t;
  }
  const hq = track['Hips.quaternion']; if (!frame || n < 2 || !hq || TOUCHED.has(clip)) return null; TOUCHED.add(clip);
  const Q = () => new THREE.Quaternion(), V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), stride = o.stride || 1, narrow = o.narrow || 1;
  const pose = (i) => { for (const b of binds) b.node[b.prop].fromArray(b.t.values, i * b.size); };
  const keep = (b, prop, i) => { const t = track[b.name + '.' + prop]; if (t) b[prop].toArray(t.values, i * (prop === 'quaternion' ? 4 : 3)); };
  frame.updateWorldMatrix(true, false); const qF = frame.getWorldQuaternion(Q()), qFi = qF.clone().invert(), qa = Q();
  const at3 = (b) => frame.worldToLocal(b.getWorldPosition(V())); // a joint in the walker's own frame: metres, x to its left, y up, z ahead
  const rot = (b) => b.getWorldQuaternion(Q()).premultiply(qFi);
  const setRot = (b, wf) => { b.parent.getWorldQuaternion(qa).invert(); b.quaternion.copy(qa).multiply(qF).multiply(wf); };
  const legs = [['Left', 1], ['Right', -1]].map(([s, sign]) => ({ sign, up: B[s + 'UpLeg'], low: B[s + 'Leg'], foot: B[s + 'Foot'], toe: B[s + 'ToeBase'], sh: B[s + 'Shoulder'], arm: B[s + 'Arm'], A: [], H: [], head: [], elev: 0, dx: 0, toeOut: 0, turn: 0, lift: 0 }));
  let zc = 0, xc = 0; // pass 1: read the clip as it is
  for (let i = 0; i < n; i++) {
    pose(i); const nk = at3(B.neck);
    for (const L of legs) {
      const a = at3(L.foot), h = at3(L.up), sa = at3(L.arm); L.A.push(a); L.H.push(h); zc += a.z / (2 * n); xc += a.x / (2 * n);
      L.elev += Math.atan2(sa.y - nk.y, Math.abs(sa.x - nk.x)) / n; L.dx += Math.abs(sa.x - nk.x) / n;
      if (L.toe) { const t = at3(L.toe); L.head.push(L.sign * Math.atan2(t.x - a.x, t.z - a.z)); }
      if (!i) { const kn = at3(L.low); L.reach = (h.distanceTo(kn) + kn.distanceTo(a)) * 0.985; L.cl = sa.distanceTo(at3(L.sh)); }
    }
  }
  for (const L of legs) {
    let lo = Infinity, sum = 0, cnt = 0; for (const a of L.A) lo = Math.min(lo, a.y);
    for (let i = 0; i < n; i++) if (L.head.length && L.A[i].y < lo + 0.02) { sum += L.head[i]; cnt++; } // which way the foot points while it carries the weight
    L.toeOut = cnt ? sum / cnt : 0; if (o.toe !== undefined && cnt) L.turn = clamp(L.toeOut - o.toe, 0, 0.9);
    if (o.shoulder !== undefined) L.lift = Math.asin(clamp((L.dx * (Math.tan(o.shoulder) - Math.tan(L.elev))) / (L.cl || 1), 0, 0.58));
  }
  let zmin = Infinity, zmax = -Infinity; for (const a of legs[0].A) { zmin = Math.min(zmin, a.z); zmax = Math.max(zmax, a.z); }
  const back = (o.back === undefined ? 0.7 : o.back) * (stride - 1) * (zmax - zmin) * 0.5; // the longer step grows mostly behind: the hips ride ahead, the trailing leg pushes off
  const goal = (L, i, out) => out.set(xc + (L.A[i].x - xc) * narrow, L.A[i].y, zc + (L.A[i].z - zc) * stride - back); // where the ankle should be
  const drop = new Array(n).fill(0);
  if (stride !== 1) { // how far the hips must settle for the longer step to reach the ground
    const raw = [], T = V(), dq = hq.values, loop = n > 3 && Math.abs(dq[0] * dq[n * 4 - 4] + dq[1] * dq[n * 4 - 3] + dq[2] * dq[n * 4 - 2] + dq[3] * dq[n * 4 - 1]) > 0.99995, m = loop ? n - 1 : n; let lack = 0;
    for (let i = 0; i < n; i++) { // only the leading leg sets the height: the trailing one is rolling onto its toes anyway
      let d = 0; for (const L of legs) { goal(L, i, T); const h = L.H[i], flat = Math.hypot(T.x - h.x, T.z - h.z); if (T.z > h.z - 0.04) d = Math.max(d, flat < L.reach ? h.y - T.y - Math.sqrt(L.reach * L.reach - flat * flat) : 0.3); }
      raw.push(Math.max(d, 0));
    }
    for (let i = 0; i < n; i++) { let acc = 0, ws = 0; for (let k = -4; k <= 4; k++) { const j = loop ? (((i + k) % m) + m) % m : clamp(i + k, 0, n - 1), g = Math.exp((-k * k) / 6); acc += raw[j] * g; ws += g; } drop[i] = acc / ws; }
    for (let i = 0; i < n; i++) lack = Math.max(lack, raw[i] - drop[i]); for (let i = 0; i < n; i++) drop[i] += lack;
  }
  const R1 = Q(), R2 = Q(), Rt = Q(), Rs = Q(), Ry = Q(), w = Q(), pq = Q(), v1 = V(), v2 = V(), dir = V(), pole = V(), kv = V(), T = V(), u = V(), unit = B.Hips.parent.getWorldScale(V()).x || 1;
  for (let i = 0; i < n; i++) { // pass 2: write the retouched pose back, key by key
    pose(i); const foot0 = legs.map((L) => rot(L.foot)), arm0 = legs.map((L) => rot(L.arm));
    if (drop[i] > 1e-5) { B.Hips.parent.getWorldQuaternion(pq).invert(); B.Hips.position.add(u.set(0, -drop[i], 0).applyQuaternion(qF).applyQuaternion(pq).divideScalar(unit)); keep(B.Hips, 'position', i); }
    legs.forEach((L, li) => {
      if (stride !== 1 || narrow !== 1 || L.turn) { // two-bone reach to the new ankle spot, knee bending the way it did
        const h = at3(L.up), kn = at3(L.low), a = at3(L.foot), tv = L.toe ? at3(L.toe).sub(a) : null, wu = rot(L.up), wl = rot(L.low); goal(L, i, T);
        v1.subVectors(kn, h); v2.subVectors(a, kn); const l1 = v1.length(), l2 = v2.length(); dir.subVectors(T, h); const far = dir.length(), d = Math.min(far, (l1 + l2) * 0.9995), heel = clamp((far - d) / 0.1, 0, 1) * 0.5; dir.normalize(); // out of reach behind: the heel comes up
        u.subVectors(a, h).normalize(); pole.copy(v1).addScaledVector(u, -v1.dot(u)); if (pole.lengthSq() < 1e-8) pole.set(0, 0, 1);
        pole.addScaledVector(dir, -pole.dot(dir)).normalize();
        const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
        kv.copy(dir).multiplyScalar(along).addScaledVector(pole, out); // hip → knee
        R1.setFromUnitVectors(v1.normalize(), u.copy(kv).normalize());
        const shin = u.copy(dir).multiplyScalar(d).sub(kv).normalize().clone(); // knee → ankle
        R2.setFromUnitVectors(v2.normalize().applyQuaternion(R1), shin);
        Rt.setFromAxisAngle(dir, L.sign * L.turn * 0.42); // turn the whole leg in about the hip–ankle line: the ankle stays where it is
        Rs.setFromAxisAngle(shin.applyQuaternion(Rt), L.sign * L.turn * 0.28); Ry.setFromAxisAngle(UP, -L.sign * L.turn * 0.3); // then a little at the knee and at the ankle
        setRot(L.up, w.copy(Rt).multiply(R1).multiply(wu)); keep(L.up, 'quaternion', i);
        setRot(L.low, w.copy(Rs).multiply(Rt).multiply(R2).multiply(R1).multiply(wl)); keep(L.low, 'quaternion', i);
        w.copy(Ry).multiply(Rs).multiply(Rt).multiply(foot0[li]); // the sole keeps its angle to the ground
        if (heel > 1e-4 && tv) { u.copy(tv).applyQuaternion(Rt).applyQuaternion(Rs).applyQuaternion(Ry).setY(0); if (u.lengthSq() > 1e-8) w.premultiply(R1.setFromAxisAngle(u.crossVectors(UP, u).normalize(), heel)); }
        setRot(L.foot, w); keep(L.foot, 'quaternion', i);
      }
      if (L.lift > 1e-4) { // raise the collar bone; the arm keeps hanging the way it did
        const ws = rot(L.sh); u.subVectors(at3(L.arm), at3(L.sh)).cross(UP).normalize();
        setRot(L.sh, w.setFromAxisAngle(u, L.lift).multiply(ws)); keep(L.sh, 'quaternion', i); setRot(L.arm, arm0[li]); keep(L.arm, 'quaternion', i);
      }
    });
  }
  return { toeOut: legs.map((L) => L.toeOut), turn: legs.map((L) => L.turn), lift: legs.map((L) => L.lift), drop: Math.max(...drop), stride };
}
function runPace(rig, root) { // the Run clip measured the same way as the walk
  const r = rig.act.Run; if (!r) return null; const w = rig.act.Walk; delete rig.act.Run; rig.act.Walk = r; const p = walkPace(rig, root); rig.act.Walk = w; rig.act.Run = r; r.setEffectiveWeight(0);
  if (p.natural) p.natural *= 1.7; return p.natural ? p : null; // a running stride carries on through the air: about 1.7x what the planted foot sweeps
}
function jumpWindow(clip) { // when the hips leave and come back: play only that, and let the physics carry the height
  const tr = clip.tracks.find((t) => t.name === 'Hips.position'); if (!tr) return [0, clip.duration];
  const v = tr.values, t = tr.times, base = v[1]; let hi = -Infinity; for (let i = 1; i < v.length; i += 3) hi = Math.max(hi, v[i]);
  const cut = base + (hi - base) * 0.3; let a = -1, b = -1; for (let i = 0; i < t.length; i++) if (v[i * 3 + 1] > cut) { if (a < 0) a = t[i]; b = t[i]; }
  for (let i = 0; i < v.length; i += 3) v[i + 1] = base; // flat hips: the body rises only by the jump itself
  return a < 0 ? [0, clip.duration] : [Math.max(0, a - 0.04), Math.min(clip.duration, b + 0.04)];
}
function walkPace(rig, root) { // what the Walk clip really covers: metres per second, metres per step, steps per second
  const a = rig.act.Walk; let foot = null; root.traverse((o) => { if (o.isBone && o.name === 'LeftFoot') foot = o; });
  if (!a || !foot || !root.parent) return { natural: 0, step: 0, steps: 0 };
  const d = a.getClip().duration, N = 96, zs = []; let lo = Infinity, hi = -Infinity, cycles = 0;
  for (const k in rig.act) rig.act[k].setEffectiveWeight(k === 'Walk' ? 1 : 0);
  for (let i = 0; i < N; i++) { a.time = (d * i) / N; rig.mixer.update(0); root.updateMatrixWorld(true); const z = root.parent.worldToLocal(foot.getWorldPosition(V1)).z; zs.push(z); lo = Math.min(lo, z); hi = Math.max(hi, z); }
  const mid = (lo + hi) / 2; for (let i = 0; i < N; i++) if (zs[i] < mid && zs[(i + 1) % N] >= mid) cycles++; // a clip can hold several strides
  cycles = Math.max(cycles, 1); a.time = 0; return { natural: (2 * (hi - lo) * cycles) / d, step: hi - lo, steps: (2 * cycles) / d };
}
function fitWalk(rig, g, root, height, shoulder) { // fit this walker's clips to its body and to the pace of the walk; returns the playback rate
  const walk = rig.act.Walk && rig.act.Walk.getClip(), idle = rig.act.Idle && rig.act.Idle.getClip(); if (!walk) return 1;
  calmGait(walk, root, { sway: 0.045, roll: 8.5, yaw: 11 });
  const raw = walkPace(rig, root); rig.tune = tuneClip(walk, root, { stride: raw.step ? clamp((0.49 * height) / raw.step, 1, 1.45) : 1, narrow: 0.86, toe: -0.02, shoulder }); // feet straight ahead, not turned out
  if (idle && idle !== walk) tuneClip(idle, root, { shoulder });
  const pace = walkPace(rig, root); rig.natural = pace.natural; rig.steps = pace.steps;
  return clamp(CFG.speed / (pace.natural || CFG.speed) / 1.12, 0.8, 1.7); // a long, brisk stride — never a sped-up shuffle
}
function rigActions(g, root, names) { // one looping action per clip; driven clips stay paused
  const mixer = new THREE.AnimationMixer(root), act = {};
  for (const clip of g.animations) { stripRootMotion(clip); const a = mixer.clipAction(clip); a.play(); a.setEffectiveWeight(0); act[clip.name] = a; }
  if (!act.Walk) { const first = g.animations[0]; if (first) act.Walk = act[first.name]; }
  if (!act.Idle && act.Walk) { const c = act.Walk.getClip(); const a = mixer.clipAction(poseClip(c, c.duration * 0.25, 'Idle')); a.play(); a.setEffectiveWeight(0); act.Idle = a; }
  for (const k of names) if (act[k]) act[k].paused = true;
  return { mixer, act };
}
function scan(H, name, score) { // sample a clip and return the time where score() is smallest
  const a = H.act[name]; if (!a) return 0; const d = a.getClip().duration; let best = 0, bv = Infinity;
  for (const k in H.act) H.act[k].setEffectiveWeight(k === name ? 1 : 0);
  for (let i = 0; i <= 48; i++) { a.time = (d * i) / 48; H.mixer.update(0); H.root.updateMatrixWorld(true); const v = score(); if (v < bv) { bv = v; best = a.time; } }
  a.time = 0; return best;
}
function setupHero(g) {
  if (!g) { const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 1.05, 6, 12), new THREE.MeshStandardMaterial({ color: 0xe8dec8, roughness: 1 })); cap.position.y = 0.85; hero.add(cap); return; }
  const root = g.scene; fitHuman(root, 1.75); hero.add(root); HERO.root = root; HERO.body = root;
  root.traverse((o) => { if (o.isBone) HERO.bones[o.name] = o; });
  if (g.animations.find((c) => c.name === 'Jump')) HERO.jumpT = jumpWindow(g.animations.find((c) => c.name === 'Jump'));
  Object.assign(HERO, rigActions(g, root, ['Horn', 'Kneel', 'Jump']));
  { const A0 = HERO.act; for (const k of Object.keys(A0)) if (k.includes('|')) { A0[k].stop(); delete A0[k]; } } // the rig's own demo clip is not used
  const B = HERO.bones;
  if (HERO.act.Horn && B.Head && B.RightHand && B.LeftHand) HERO.hornT = scan(HERO, 'Horn', () => Math.min(B.RightHand.getWorldPosition(V1).distanceTo(B.Head.getWorldPosition(V2)), B.LeftHand.getWorldPosition(V3).distanceTo(V2)));
  if (HERO.act.Kneel && B.Hips) HERO.kneelT = scan(HERO, 'Kneel', () => B.Hips.getWorldPosition(V1).y);
  HERO.stride = fitWalk(HERO, g, root, 1.75, -0.28);
  { const rp = runPace(HERO, root); if (rp) { HERO.runNat = rp.natural; HERO.runSteps = rp.steps; CFG.run = clamp(rp.natural / CFG.speed, 2.3, 2.8); HERO.act.Run.timeScale = (CFG.run * CFG.speed) / rp.natural; } }
  for (const k in HERO.act) { HERO.w[k] = k === 'Idle' ? 1 : 0; HERO.act[k].setEffectiveWeight(HERO.w[k]); }
  HERO.mixer.update(0);
  if (B.Hips) { hero.updateMatrixWorld(true); HERO.hipsH = B.Hips.getWorldPosition(V1).y - hero.getWorldPosition(V2).y; }
}
function heroAnim(dt) {
  if (!HERO.mixer) return; const A = HERO.act; let want = P.state; if (!A[want]) want = 'Idle';
  const rate = want === 'Jump' || HERO.last === 'Jump' ? 16 : 8; HERO.last = want;
  for (const k in A) { HERO.w[k] = damp(HERO.w[k] || 0, k === want ? 1 : 0, rate, dt); A[k].setEffectiveWeight(HERO.w[k]); }
  if (A.Walk) A.Walk.timeScale = A.Run ? HERO.stride : P.jh > 0.02 ? HERO.stride * 0.25 : HERO.stride * (P.running ? 1.72 : 1);
  if (A.Jump && HERO.jumpT) A.Jump.time = lerp(HERO.jumpT[0], HERO.jumpT[1], clamp((CFG.jumpV - (P.jv || 0)) / (2 * CFG.jumpV), 0, 1));
  if (A.Horn) { HERO.hornK = damp(HERO.hornK, want === 'Horn' ? 1 : 0, 7, dt); A.Horn.time = HERO.hornT * HERO.hornK; }
  if (A.Kneel) { const d = HERO.kneelGoal - HERO.kneelAt; HERO.kneelAt += clamp(d, -dt * 1.1, dt * 1.1); A.Kneel.time = HERO.kneelAt; }
  HERO.mixer.update(dt);
  if (RIDE.k > 0.001) seatPose(RIDE.k); if (SIT.k > 0.001) { if (SIT.mode === 'stool') stoolPose(SIT.k); else if (SIT.mode !== 'lie') sitPose(SIT.k); if (SIT.mode === 'eat') eatPose(SIT.k); }
  HERO.armK = damp(HERO.armK || 0, P.jh > 0.05 && !RIDE.on ? 1 : 0, 12, 1 / 60); if (HERO.armK > 0.01) jumpArms(HERO.armK * 0.8); // the jump clip flings the right arm back: hold both arms low and a little out for balance
}
const SQ = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()], SV3 = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
function aimBone(b, child, dir, k) { // turn a bone so it points along dir (world), blended by k
  if (!b || !child || !b.parent) return; b.parent.updateMatrixWorld(true); b.updateMatrixWorld(true);
  const cur = SV3[2].subVectors(child.getWorldPosition(SV3[1]), b.getWorldPosition(SV3[0])).normalize();
  SQ[0].setFromUnitVectors(cur, SV3[3].copy(dir).normalize()); b.getWorldQuaternion(SQ[1]).premultiply(SQ[0]);
  b.parent.getWorldQuaternion(SQ[2]).invert().multiply(SQ[1]); b.quaternion.slerp(SQ[2], k); b.updateMatrixWorld(true);
}
function jumpArms(k) {
  const B = HERO.bones, h = P.heading, f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), l = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)), d = new THREE.Vector3(0, -1, 0), v = SV3[4];
  for (const [side, sg] of [['Left', 1], ['Right', -1]]) {
    aimBone(B[side + 'Arm'], B[side + 'ForeArm'], v.set(0, 0, 0).addScaledVector(d, 0.8).addScaledVector(l, sg * 0.5).addScaledVector(f, 0.12), k);
    aimBone(B[side + 'ForeArm'], B[side + 'Hand'], v.set(0, 0, 0).addScaledVector(d, 0.45).addScaledVector(l, sg * 0.35).addScaledVector(f, 0.55), k);
  }
}
function seatPose(k) { // astride a donkey: thighs forward and apart, shins hanging, hands low on the neck
  const B = HERO.bones, h = P.heading, f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), l = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)), d = new THREE.Vector3(0, -1, 0), v = SV3[4];
  for (const [side, sg] of [['Left', 1], ['Right', -1]]) {
    aimBone(B[side + 'UpLeg'], B[side + 'Leg'], v.set(0, 0, 0).addScaledVector(f, 0.42).addScaledVector(l, sg * 0.86).addScaledVector(d, 0.34), k); // knees wide, over the saddlebags
    aimBone(B[side + 'Leg'], B[side + 'Foot'], v.set(0, 0, 0).addScaledVector(d, 0.95).addScaledVector(l, sg * 0.24).addScaledVector(f, 0.02), k);
    aimBone(B[side + 'Arm'], B[side + 'ForeArm'], v.set(0, 0, 0).addScaledVector(f, 0.22).addScaledVector(d, 1).addScaledVector(l, sg * 0.14), k); // arms hang easy, hands resting on the thighs
    aimBone(B[side + 'ForeArm'], B[side + 'Hand'], v.set(0, 0, 0).addScaledVector(f, 0.78).addScaledVector(d, 0.62).addScaledVector(l, sg * 0.05), k);
  }
}
function sitPose(k) { // cross-legged on a cushion: thighs out and forward, shins folded in, hands resting on the knees
  const B = HERO.bones, h = P.heading, f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), l = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)), d = new THREE.Vector3(0, -1, 0), v = SV3[4];
  for (const [side, sg] of [['Left', 1], ['Right', -1]]) {
    aimBone(B[side + 'UpLeg'], B[side + 'Leg'], v.set(0, 0, 0).addScaledVector(f, 0.8).addScaledVector(l, sg * 0.62).addScaledVector(d, 0.12), k);
    aimBone(B[side + 'Leg'], B[side + 'Foot'], v.set(0, 0, 0).addScaledVector(l, -sg * 0.9).addScaledVector(f, 0.25).addScaledVector(d, 0.12), k);
    aimBone(B[side + 'Arm'], B[side + 'ForeArm'], v.set(0, 0, 0).addScaledVector(f, 0.3).addScaledVector(d, 1).addScaledVector(l, sg * 0.18), k);
    aimBone(B[side + 'ForeArm'], B[side + 'Hand'], v.set(0, 0, 0).addScaledVector(f, 0.85).addScaledVector(d, 0.45).addScaledVector(l, sg * 0.12), k);
  }
}
let horn = null;
function setupHorn(g) {
  if (!g) return; let mesh = null; g.scene.updateMatrixWorld(true); g.scene.traverse((o) => { if (o.isMesh && !mesh) mesh = o; }); if (!mesh) return;
  fixMat(mesh.material); const geo = mesh.geometry.clone(); geo.applyMatrix4(mesh.matrixWorld); geo.computeBoundingBox();
  const p = geo.attributes.position, bb = geo.boundingBox, size = bb.getSize(new THREE.Vector3()), ax = size.x > size.y && size.x > size.z ? 'x' : size.y > size.z ? 'y' : 'z';
  const lo = bb.min[ax], len = size[ax], ends = [[new THREE.Vector3(), 0, 0], [new THREE.Vector3(), 0, 0]], mid = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { V1.fromBufferAttribute(p, i); mid.add(V1); const f = (V1[ax] - lo) / len, e = f < 0.16 ? ends[0] : f > 0.84 ? ends[1] : null; if (e) { e[0].add(V1); e[1]++; } }
  mid.divideScalar(p.count); for (const e of ends) e[0].divideScalar(e[1] || 1);
  for (let i = 0; i < p.count; i++) { V1.fromBufferAttribute(p, i); const f = (V1[ax] - lo) / len, e = f < 0.16 ? ends[0] : f > 0.84 ? ends[1] : null; if (e) e[2] += V1.distanceTo(e[0]); }
  const narrow = ends[0][2] / (ends[0][1] || 1) < ends[1][2] / (ends[1][1] || 1) ? 0 : 1, mouth = ends[narrow][0], bell = ends[1 - narrow][0];
  const dir = bell.clone().sub(mouth), L = dir.length(); dir.normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(dir, new THREE.Vector3(0, 0, 1));
  geo.translate(-mouth.x, -mouth.y, -mouth.z); geo.applyQuaternion(q); geo.scale(0.62 / L, 0.62 / L, 0.62 / L);
  const belly = mid.sub(mouth).applyQuaternion(q); geo.rotateZ(-Math.PI / 2 - Math.atan2(belly.y, belly.x)); // the curve hangs down
  horn = new THREE.Mesh(geo, mesh.material); horn.castShadow = true; horn.visible = false; scene.add(horn);
}

// ── companions: the ones who were walking with you all along ──────────────
const COMP = [];
const TRAIL = [];
function addCompanions(list) { // list of [gltf, height]
  let idx = 0;
  for (let round = 0; round < 2; round++) for (const [g, height] of list) {
    if (!g) continue;
    const root = round === 0 ? g.scene : cloneSkinned(g.scene);
    if (round === 0) fitHuman(root, height); // the clone copies the fitted transform
    const holder = new THREE.Group(); holder.add(root); holder.visible = false; scene.add(holder);
    const { mixer, act } = rigActions(g, root, []);
    if (act.Cheer) act.Cheer.setLoop(THREE.LoopRepeat);
    const rig = { mixer, act }, rate = round === 0 ? (g.userData.rate = fitWalk(rig, g, root, height, -0.33)) : g.userData.rate || 1;
    for (const k in act) act[k].time = R() * 2;
    const runNat = round === 0 ? (g.userData.runNat = (runPace(rig, root) || {}).natural || 0) : g.userData.runNat || 0;
    COMP.push({ role: ['priest', 'woman', 'elder'][idx % 3], talk: 0, runNat, holder, mixer, act, w: {}, x: 0, z: 0, heading: 0, lag: 2.6 + idx * 1.5, side: (idx % 2 ? 1 : -1) * (0.75 + R() * 0.85), state: 'Idle', on: false, tune: rig.tune, stride: rate * (0.97 + R() * 0.06) });
    idx++;
  }
}
function trailPoint(lag, side, out) { // a spot `lag` metres back along the player's path
  let acc = 0, ax = P.x, az = P.z;
  for (let i = TRAIL.length - 1; i >= 0; i--) {
    const t = TRAIL[i], d = Math.hypot(ax - t.x, az - t.z);
    if (acc + d >= lag) { const k = (lag - acc) / (d || 1), nx = (az - t.z) / (d || 1), nz = -(ax - t.x) / (d || 1); out.x = ax + (t.x - ax) * k + nx * side; out.z = az + (t.z - az) * k + nz * side; return out; }
    acc += d; ax = t.x; az = t.z;
  }
  out.x = ax - Math.sin(P.heading) * (lag - acc) + Math.cos(P.heading) * side; out.z = az - Math.cos(P.heading) * (lag - acc) - Math.sin(P.heading) * side; return out;
}
function showCompanions(snap) {
  if (snap && !NPC.hinted) { NPC.hinted = true; later(9, () => { if (!subsOff && G.phase === 'play') say(STR.npcHint, 5); }); }
  const n = QL.tier === 'high' ? CFG.n.comp[0] : CFG.n.comp[1];
  COMP.forEach((c, i) => { c.on = i < n; c.holder.visible = c.on; if (c.on && snap) { trailPoint(c.lag, c.side, WP); c.x = WP.x; c.z = WP.z; c.y = groundY(c.x, c.z); c.heading = P.heading; } });
}
function updateCompanions(dt) {
  if (P.moving && (!TRAIL.length || Math.hypot(P.x - TRAIL[TRAIL.length - 1].x, P.z - TRAIL[TRAIL.length - 1].z) > 0.6)) { TRAIL.push({ x: P.x, z: P.z }); if (TRAIL.length > 260) TRAIL.shift(); }
  for (const c of COMP) {
    if (!c.on) continue;
    { const mv = dt > 0 && c.lx !== undefined ? Math.hypot(c.x - c.lx, c.z - c.lz) / dt : 1; c.mv = damp(c.mv ?? 1, mv, 5, dt); c.lx = c.x; c.lz = c.z; } // how fast it really moved (others may have nudged it back)
    let want = 'Idle';
    if (G.cheer && c.act.Cheer) want = 'Cheer';
    else if (c.talk > G.now) c.heading = lerpAngle(c.heading, Math.atan2(P.x - c.x, P.z - c.z), 1 - Math.exp(-6 * dt));
    else {
      trailPoint(c.lag + (G.stage >= 4 ? 1.6 : 0), c.side * (G.stage >= 4 ? 2 : 1), WP); const dx = WP.x - c.x, dz = WP.z - c.z, d = Math.hypot(dx, dz);
      if (d > (c.going ? 0.35 : 0.9)) { const sp = Math.min(CFG.speed * (AX.run ? CFG.run * 1.1 : 1.2), d * 2.2 + 0.4); c.pace = sp / CFG.speed; const k = Math.min(1, (sp * dt) / d); c.x += dx * k; c.z += dz * k; c.heading = lerpAngle(c.heading, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt)); want = c.pace > 1.6 && c.act.Run && c.runNat ? 'Run' : 'Walk'; if (want === 'Run') c.act.Run.timeScale = clamp(sp / c.runNat, 0.8, 2.3); }
      else if (G.stage === 4 || G.cheer) c.heading = lerpAngle(c.heading, Math.atan2(CFG.cx - c.x, CFG.cz - c.z), 1 - Math.exp(-3 * dt));
      else c.heading = lerpAngle(c.heading, Math.atan2(P.x - c.x, P.z - c.z), 1 - Math.exp(-1.5 * dt));
    }
    if (G.cheer) c.heading = lerpAngle(c.heading, Math.atan2(CFG.cx - c.x, CFG.cz - c.z), 1 - Math.exp(-3 * dt));
    houseOut(c, 0.35); rockOut(c, 0.32); c.going = want === 'Walk' || want === 'Run';
    if ((want === 'Walk' || want === 'Run') && c.mv < 0.6) want = 'Idle'; // held back: stand rather than walk on the spot
    for (const k in c.act) { c.w[k] = damp(c.w[k] || 0, k === want ? 1 : 0, 7, dt); c.act[k].setEffectiveWeight(c.w[k]); }
    if (c.act.Walk) c.act.Walk.timeScale = c.stride * clamp(c.pace || 1, 1, c.act.Run ? 1.3 : 1.8);
    c.mixer.update(dt); c.y = damp(c.y || 0, groundY(c.x, c.z), 14, dt); c.holder.position.set(c.x, c.y, c.z); c.holder.rotation.y = c.heading;
  }
}

// ── grounding shadows: soft occlusion under everything that stands on the ground ──
// high tier: real sun shadows plus a soft contact/ambient pool; low tier: a pool cast away from the sun
const SHD = { ready: false, core: null, halo: null, stat: [], nStat: 0, t: 0 };
const SHD_UP = new THREE.Vector3(0, 1, 0), SHD_N = new THREE.Vector3(), SHD_QA = new THREE.Quaternion(), SHD_QB = new THREE.Quaternion(), SHD_M = new THREE.Matrix4(), SHD_S = new THREE.Vector3(), SHD_P = new THREE.Vector3();
const SHD_KIND = { sheep: [1.15, 0.62, 0.85], goat: [1.0, 0.48, 0.85], donkey: [1.75, 0.62, 1.35], ox: [2.1, 0.9, 1.45], dog: [0.85, 0.36, 0.55], hen: [0.42, 0.32, 0.4], chick: [0.15, 0.13, 0.12] };
function shadowLayer(n, opacity, order) {
  const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ color: 0x140c05, map: SHD.tex, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const im = new THREE.InstancedMesh(geo, mat, n); im.frustumCulled = false; im.renderOrder = order; im.count = 0; scene.add(im); return im;
}
function shadowPut(im, i, x, z, ry, wid, len) { // a soft ellipse lying on the slope of the ground
  const e = 0.4, y = groundY(x, z);
  SHD_N.set(groundY(x - e, z) - groundY(x + e, z), 2 * e, groundY(x, z - e) - groundY(x, z + e)).normalize();
  SHD_QA.setFromUnitVectors(SHD_UP, SHD_N); SHD_QB.setFromAxisAngle(SHD_UP, ry); SHD_QA.multiply(SHD_QB);
  SHD_P.set(x, y + 0.03, z); SHD_S.set(wid, 1, len); SHD_M.compose(SHD_P, SHD_QA, SHD_S); im.setMatrixAt(i, SHD_M);
}
function shadowPair(i, x, z, ry, len, wid, h, k = 1) { // core: tight contact; halo: wide pool (thrown away from the sun when there are no real shadows)
  shadowPut(SHD.core, i, x, z, ry, wid * 1.15 * k, len * 1.05 * k);
  if (QL.tier === 'high') { shadowPut(SHD.halo, i, x, z, ry, wid * 1.75 * k, len * 1.45 * k); return; }
  const hx = -SUNDIR.x, hz = -SUNDIR.z, hl = Math.hypot(hx, hz) || 1, cot = Math.min(0.75, hl / Math.max(0.2, SUNDIR.y)), L = h * cot * k * 0.6, r = Math.max(len, wid); // a short soft pool that leans a little away from the sun and stays under the feet, never a long streak off on its own
  shadowPut(SHD.halo, i, x + (hx / hl) * L * 0.35, z + (hz / hl) * L * 0.35, Math.atan2(hx, hz), wid * 1.5 * k, (r + L) * 1.05);
}
function initShadows() {
  SHD.tex = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 63); for (let k = 0; k <= 12; k++) { const r = k / 12; g.addColorStop(r, `rgba(255,255,255,${Math.pow(1 - r, 1.5).toFixed(3)})`); } c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  SHD.core = shadowLayer(480, 0.72, 2); SHD.halo = shadowLayer(480, QL.tier === 'high' ? 0.4 : 0.58, 1);
  const kinds = [['rubble', 0.62, 0.35, 'rock'], ['rock', 0.8, 0.5, 'rock'], ['tent', 0.92, 0.6, 'rock'], ['jars', 0.7, 0.6, 'rock'], ['house', 0.95, 0.5, 'rock'], ['cairn', 0.9, 0.7, 'rock'], ['palm', 0.2, 1, 'tree'], ['acacia', 0.22, 1, 'tree']];
  for (const [name, foot, hk, type] of kinds) { const im = M[name]; if (im) { im.geometry.computeBoundingBox(); SHD.stat.push({ im, foot, hk, type, bb: im.geometry.boundingBox }); } }
  SHD.ready = true; shadowStatics(); updateShadows();
}
function shadowStatics() { // trees, rocks, tents and houses: placed once (and again when the sun or the quality changes)
  let i = 0; const q = new THREE.Quaternion();
  for (const s of SHD.stat) {
    const bx = s.bb.max.x - s.bb.min.x, bz = s.bb.max.z - s.bb.min.z, by = s.bb.max.y - s.bb.min.y;
    for (let j = 0; j < s.im.count && i < 150; j++) {
      s.im.getMatrixAt(j, SHD_M); SHD_M.decompose(SHD_P, q, SHD_S); if (SHD_P.y < -20 || SHD_S.x < 0.01) continue;
      const ry = new THREE.Euler().setFromQuaternion(q, 'YXZ').y, w = bx * SHD_S.x, l = bz * SHD_S.z, h = by * SHD_S.y;
      if (s.type === 'tree') { // a narrow trunk on the ground, a broad canopy pool around it
        const cw = Math.max(w, l); shadowPut(SHD.core, i, SHD_P.x, SHD_P.z, ry, cw * s.foot, cw * s.foot);
        if (QL.tier === 'high') shadowPut(SHD.halo, i, SHD_P.x, SHD_P.z, ry, cw * 0.95, cw * 0.95);
        else { const hx = -SUNDIR.x, hz = -SUNDIR.z, hl = Math.hypot(hx, hz) || 1, off = Math.min(2.2, hl / Math.max(0.25, SUNDIR.y)) * h * 0.55; shadowPut(SHD.halo, i, SHD_P.x + (hx / hl) * off, SHD_P.z + (hz / hl) * off, Math.atan2(hx, hz), cw * 0.9, cw * 1.15); }
      } else shadowPair(i, SHD_P.x, SHD_P.z, ry, l * s.foot / 0.95, w * s.foot / 0.95, h * s.hk);
      i++;
    }
  }
  SHD.nStat = i;
}
function updateShadows() {
  if (!SHD.ready) return; let i = SHD.nStat;
  if (++SHD.t % 240 === 0 && QL.tier !== 'high') shadowStatics();
  for (const a of ANIMALS) { const k = SHD_KIND[a.kind]; if (!k) continue; shadowPair(i++, a.px ?? a.x, a.pz ?? a.z, a.ry, k[0] * a.s, k[1] * a.s, k[2] * a.s); }
  for (const c of COMP) if (c.on && c.holder.visible) shadowPair(i++, c.x, c.z, c.heading, 0.58, 0.44, 1.7);
  if (PROC.on) { for (const c of PROC.people) if (c.on) shadowPair(i++, c.x, c.z, c.heading, 0.58, 0.44, 1.7); const a = PROC.ark; if (a && a.on) shadowPair(i++, a.x, a.z, a.heading, 1.5, 0.95, 2); }
  if (HERO.body && HERO.body.visible) { const f = 1 / (1 + Math.max(0, P.jh || 0) * 0.8); shadowPair(i++, P.x, P.z, P.heading, 0.6, 0.46, 1.75, f); }
  SHD.core.count = SHD.halo.count = i; SHD.core.instanceMatrix.needsUpdate = true; SHD.halo.instanceMatrix.needsUpdate = true;
}

// ── the host of Israel around Jericho (Joshua 6:8–9, 13): the armed men go first, then the priests with their horns,
// then the ark on its bearers' shoulders, and the rear guard after it — and then you, and those who walk with you.
// Every one of them is a rigged walker like your companions: they walk when you walk and wait when you wait,
// take their places before the gate, and go in over the fallen wall to stand by the stones.
const PROC = { walkers: [], people: [], ark: null, on: false, ready: false, want: null, pa: 0, th: 0, call: 0 };
const PROC_PLAN = [ // role, metres ahead of you on the ring, metres out from it, place before the gate [x, r] (back from where the wall will fall), lane into the city, seconds it waits before going in, place by the stones [x, z] from the cairn, kept on the lighter tier
  ['soldier', 21.6, -0.9, [10.9, 50.5], 2.6, 2.0, [8.6, 4.4], true],
  ['soldier', 20.4, 0.9, [9.4, 49.7], 1.8, 1.0, [9.6, 0.6], true],
  ['soldier', 19.0, 0, [7.9, 50.4], 1.0, 0, [9.0, -2.8], false],
  ['soldier', 25.4, 0, [15.6, 50.6], 3.4, 2.6, [10.8, 2.6], false],
  ['soldier', 24.2, -0.9, [14.1, 51.4], 3.0, 1.6, [11.0, -0.8], false],
  ['soldier', 23.0, 0.9, [12.6, 50.8], 2.2, 0.6, [10.4, -4.4], false],
  ['horn', 15.6, 0.85, [6.2, 51.2], 2.6, 8.0, [5.7, 3.8], true],
  ['horn', 14.6, -0.85, [4.7, 51.9], 2.3, 7.0, [6.9, 1.5], true],
  ['horn', 13.4, 0.05, [3.2, 51.2], 2.0, 6.0, [7.4, -1.2], false],
  ['ark', 9.4, 0, [-2.6, 51.8], -2.1, 3.4, [-6.0, 0.4], true],
  ['soldier', 5.4, -1.5, [-5.6, 51.0], -1.7, 11, [-7.4, 3.6], true],
  ['soldier', 5.0, 1.5, [-7.2, 51.7], -2.4, 12.2, [-5.2, 5.4], false],
  // behind you and those who walk with you: the people of Israel, and the last of the rear guard (Joshua 6:9, 6:20)
  ['woman', -12.5, -1.3, [-9.6, 54.4], -2.6, 14, [-3.4, -7.4], false],
  ['elder', -13.4, 1.2, [-5.4, 55.0], -1.6, 14.6, [-0.4, -8.2], false],
  ['woman', -15.6, 0.3, [-1.2, 55.4], 1.4, 15.2, [2.8, -7.6], false],
  ['elder', -17.4, -1.4, [3.2, 55.2], 2.2, 15.8, [-8.0, -5.2], false],
  ['woman', -18.2, 1.4, [7.4, 54.6], 1.8, 16.4, [8.4, -6.2], false],
  ['elder', -20.4, -0.2, [11.2, 53.8], 2.6, 17, [-1.8, 7.8], false],
  ['soldier', -23.4, -1.1, [-12.6, 53.0], -2.2, 18, [-9.8, -1.6], false],
  ['soldier', -23.9, 1.1, [14.6, 52.4], 2.2, 18.6, [6.4, -7.0], false],
  ['soldier', -25.2, -1.1, [-15.6, 52.2], -3.0, 19.4, [-10.6, 1.6], false],
  ['soldier', -25.7, 1.1, [17.4, 51.6], 3.2, 20, [-9.0, 5.6], false],
];
function procExtra() { // the rest of the host, about 150 in all: ranks of armed men ahead, the seven priests with their horns, then the people and the rear guard behind (Joshua 6:4–9, 13). The forty thousand armed men of 4:13 can only be hinted at; this many keeps a phone walking
  let q = 7; const rnd = () => { q = (q * 16807) % 2147483647; return (q - 1) / 2147483646; }, rows = [], L4 = [-2.4, -0.8, 0.8, 2.4]; // four abreast with room between, a stride and more between ranks
  for (let i = 0; i < 12; i++) for (let k = 0; k < 4; k++) rows.push(['soldier', 28 + i * 1.75 + rnd() * 0.3, L4[k] + (rnd() - 0.5) * 0.2, (i + k) % 2 === 0]); // the armed men go first (6:9)
  for (const [s, l, lo] of [[16.9, 0.85, true], [16.9, -0.85, false], [18.1, 0.05, true], [12.5, -0.3, false]]) rows.push(['horn', s, l, lo]); // seven priests, seven horns (6:4)
  for (let i = 0; i < 13; i++) for (let k = 0; k < 4; k++) rows.push([(i + k) % 3 === 0 ? 'elder' : (i + k) % 3 === 1 ? 'woman' : 'soldier', -11 - i * 1.6 - rnd() * 0.3, L4[k] + (rnd() - 0.5) * 0.25, (i + k) % 2 === 0]); // the people, with men among them
  for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) rows.push(['soldier', -33 - i * 1.7, L4[k] + (rnd() - 0.5) * 0.2, (i + k) % 2 === 0]); // the rear guard comes after (6:9)
  const spots = []; for (let r = 56.4; r < 74; r += 1.7) for (let x = -27; x <= 27; x += 1.5) if (Math.abs(x) > 2.8) spots.push([x + (rnd() - 0.5) * 0.5, r + (rnd() - 0.5) * 0.5]);
  spots.sort((a, b) => a[1] - b[1] + (Math.abs(a[0]) - Math.abs(b[0])) * 0.05);
  return rows.map(([role, s, l, lo], i) => { const g = spots[i % spots.length], a = (i * 2.399) % TAU, rr = 9 + (i % 9) * 1.15 + rnd(); let ang = a; if (Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) < 0.4) ang += 0.8; // in the city they gather round the stones, leaving the road to the cairn clear
    return [role, s, l, g, clamp(g[0] * 0.12 + (rnd() - 0.5) * 1.6, -3.2, 3.2), 4 + i * 0.45, [Math.sin(ang) * rr, Math.cos(ang) * rr], lo, true]; });
}
const PROC_ARM = (side) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((b) => side + b);
function mergeGeos(list, colors) { // plain merged geometry: positions and normals, and one flat colour per part when colours are given
  const out = new THREE.BufferGeometry(), pos = [], nor = [], col = [], c = new THREE.Color();
  list.forEach((g0, i) => { const g1 = g0.index ? g0.toNonIndexed() : g0; g1.computeVertexNormals(); pos.push(...g1.attributes.position.array); nor.push(...g1.attributes.normal.array); if (colors) { c.set(colors[i]); for (let k = 0; k < g1.attributes.position.count; k++) col.push(c.r, c.g, c.b); } });
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); if (colors) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return out;
}
function dyeCloth(root, kind, hex) { // the same weave in another dye: only the garment's own colour is changed (1: the red tunic, 2: the purple sash)
  root.traverse((o) => {
    if (!o.isMesh || !o.material || !o.material.map) return;
    const m = o.material.clone(), tint = new THREE.Color(hex);
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uDye = { value: tint }; sh.uniforms.uKind = { value: kind };
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uDye; uniform float uKind;').replace('#include <map_fragment>', ['#include <map_fragment>', '{', '  vec3 c0 = diffuseColor.rgb; float dm, dl;',
        '  if (uKind < 1.5) { dm = (1.0 - smoothstep(0.12, 0.22, c0.g / max(c0.r, 1e-4))) * step(0.012, c0.r); dl = c0.r / 0.3; }',
        '  else { dm = smoothstep(2.0, 3.4, min(c0.r, c0.b) / max(c0.g, 1e-4)) * step(0.012, c0.b); dl = max(c0.r, c0.b) / 0.2; }',
        '  diffuseColor.rgb = mix(c0, uDye * dl, dm);', '}'].join('\n'));
    };
    m.customProgramCacheKey = () => 'dye'; o.material = m;
  });
}
function procBone(root, name) { let b = null; root.traverse((o) => { if (o.isBone && o.name === name) b = o; }); return b; }
function holdPose(base, src, t, bones, name) { // `base`, with the named bones held the way `src` has them at time t
  const tracks = base.tracks.filter((tr) => !bones.includes(tr.name.split('.')[0]));
  for (const tr of src.tracks) { const [bone, prop] = tr.name.split('.'); if (!bones.includes(bone) || prop !== 'quaternion') continue; const v = Array.from(tr.createInterpolant().evaluate(t)); tracks.push(new tr.constructor(tr.name, [0, base.duration], v.concat(v))); }
  return new THREE.AnimationClip(name, base.duration, tracks);
}
function procModel(g, height, shoulder) { // one generated walker, fitted once: its size, its gait, its clips
  const root = g.scene, holder = new THREE.Group(); fitHuman(root, height); holder.add(root); holder.visible = false; scene.add(holder);
  const rig = rigActions(g, root, []); rig.root = root;
  const rate = fitWalk(rig, g, root, height, shoulder);
  return { root, holder, rig, rate, used: false, clip: (n) => g.animations.find((c) => c.name === n) };
}
function procBody(M, clips, mirror) { // one more walker from a fitted model: its own skeleton, mixer and actions
  const first = !M.used, root = first ? M.root : cloneSkinned(M.root), holder = first ? M.holder : new THREE.Group(); M.used = true;
  if (!first) { holder.add(root); holder.visible = false; scene.add(holder); }
  if (mirror) holder.scale.x = -1;
  const mixer = new THREE.AnimationMixer(root), act = {}, t0 = R2() * 3;
  for (const k in clips) { const a = mixer.clipAction(clips[k]); a.play(); a.setEffectiveWeight(0); a.time = t0 % clips[k].duration; act[k] = a; }
  return { root, holder, mixer, act, wt: {}, stride: M.rate * (0.97 + R2() * 0.06), x: 0, y: 0, z: 0, heading: 0, on: false, talk: 0 };
}
function procKin(g) { // another of the people from a companion's model, already fitted: its own skeleton and clips
  if (!g) return null; const root = cloneSkinned(g.scene), holder = new THREE.Group(); holder.add(root); holder.visible = false; scene.add(holder);
  const clips = {}; for (const k of ['Walk', 'Idle', 'Cheer']) { const c = g.animations.find((a) => a.name === k); if (c) clips[k] = c; }
  return { M: { root, holder, rate: g.userData.rate || 1, used: false }, clips };
}
function buildProcession(sol, lev, kin = {}) {
  if (!sol || !lev || PROC.ready) return;
  const S = procModel(sol, 1.78, -0.3), L = procModel(lev, 1.74, -0.33);
  // the soldier: the spear arm is held where the hand passes the hip, so the spear rides upright beside him
  const sHand = procBone(S.root, 'RightHand'), sArm = procBone(S.root, 'RightArm');
  const tG = sHand && sArm ? scan(S.rig, 'Walk', () => Math.abs(sHand.getWorldPosition(V1).z - sArm.getWorldPosition(V2).z - 0.12)) : 0;
  const sw = S.clip('Walk'), si = S.clip('Idle') || poseClip(sw, 0, 'Idle'), sc = S.clip('Cheer');
  const solClips = { Walk: holdPose(sw, sw, tG, PROC_ARM('Right'), 'SpearWalk'), Idle: holdPose(si, sw, tG, PROC_ARM('Right'), 'SpearIdle') }; if (sc) solClips.Cheer = sc;
  // the Levite: one arm lifts the horn to the lips, or steadies the pole of the ark on the shoulder
  const face = procBone(L.root, 'headfront') || procBone(L.root, 'Head'), head = procBone(L.root, 'Head');
  const reach = (clip, to) => { // which hand comes nearest, and when
    let side = 'Right', t = 0, best = Infinity;
    for (const s of ['Right', 'Left']) { const hand = procBone(L.root, s + 'Hand'); if (!hand || !to) continue; let lo = Infinity; const tt = scan(L.rig, clip, () => { const d = hand.getWorldPosition(V1).distanceTo(to.getWorldPosition(V2)); lo = Math.min(lo, d); return d; }); if (lo < best) { best = lo; side = s; t = tt; } }
    return { side, t, d: best };
  };
  const lw = L.clip('Walk'), li = L.clip('Idle') || poseClip(lw, 0, 'Idle'), drink = L.clip('Drink'), phone = L.clip('Phone');
  const dr = reach('Drink', face), ph = reach('Phone', head), still = poseClip(li, 0, 'Still');
  const hornClips = { Walk: lw, Idle: li, HornWalk: drink ? holdPose(lw, drink, dr.t, PROC_ARM(dr.side), 'HornWalk') : lw, HornIdle: drink ? holdPose(li, drink, dr.t, PROC_ARM(dr.side), 'HornIdle') : li };
  const bearClips = { Walk: phone ? holdPose(lw, phone, ph.t, PROC_ARM(ph.side), 'CarryWalk') : lw, Idle: phone ? holdPose(still, phone, ph.t, PROC_ARM(ph.side), 'CarryIdle') : still };
  PROC.info = { tG, dr, ph };
  // what they carry
  const hi = QL.tier === 'high', kit = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const spearG = mergeGeos([new THREE.CylinderGeometry(0.019, 0.023, 2.2, 6).translate(0, 1.1, 0), new THREE.ConeGeometry(0.046, 0.25, 6).translate(0, 2.32, 0)], [0x6b5236, 0xb89052]);
  const shieldG = mergeGeos([new THREE.CylinderGeometry(0.3, 0.3, 0.04, 22).rotateX(Math.PI / 2), new THREE.TorusGeometry(0.3, 0.024, 6, 24), new THREE.SphereGeometry(0.085, 12, 8).scale(1, 1, 0.55).translate(0, 0, -0.03)], [0x96754a, 0x5e4428, 0xb08c4c]);
  const gold = new THREE.MeshStandardMaterial({ color: 0xd4a43c, metalness: 0.4, roughness: 0.42, emissive: 0x5a3a08, emissiveIntensity: 0.38 }), pale = gold.clone(); pale.color.set(0xedc968);
  const ark = new THREE.Group(), part = (geo, x, y, z, rx, mat, ry) => { const m = new THREE.Mesh(geo, mat || gold); m.position.set(x, y, z); if (rx) m.rotation.x = rx; if (ry) m.rotation.y = ry; m.castShadow = true; ark.add(m); };
  part(new THREE.BoxGeometry(0.72, 0.68, 1.15), 0, 0.34, 0); part(new THREE.BoxGeometry(0.77, 0.045, 1.2), 0, 0.6, 0, 0, pale); part(new THREE.BoxGeometry(0.8, 0.07, 1.23), 0, 0.715, 0, 0, pale); // the chest, its moulding and its cover
  for (const x of [-0.42, 0.42]) { part(new THREE.CylinderGeometry(0.03, 0.03, 3.1, 8), x, 0.12, 0, Math.PI / 2); for (const z of [-0.45, 0.45]) part(new THREE.TorusGeometry(0.055, 0.016, 6, 12), x, 0.12, z, 0, pale); } // the two poles in their rings
  for (const e of [-1, 1]) { // the two cherubim face each other, wings lifted over the cover
    part(new THREE.SphereGeometry(0.1, 12, 9).scale(0.9, 1.55, 0.8), 0, 0.9, e * 0.5, 0, pale); part(new THREE.SphereGeometry(0.058, 12, 9), 0, 1.1, e * 0.47, 0, pale);
    const wing = new THREE.BoxGeometry(0.2, 0.02, 0.46), wp = wing.attributes.position; for (let i = 0; i < wp.count; i++) if (wp.getZ(i) * -e > 0) wp.setX(i, wp.getX(i) * 0.28); wing.computeVertexNormals();
    for (const sx of [-1, 1]) part(wing, sx * 0.2, 1.13, e * 0.27, e * 0.44, pale, sx * e * -0.16);
  }
  ark.visible = false; scene.add(ark);
  glb('ark').then((g) => { // the ark made with Higgsfield (Exodus 25:10–22): it replaces the block model once it arrives
    if (!g) return; const root = g.scene; root.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (o.material) { o.material.metalness = 0.55; o.material.roughness = 0.38; o.material.side = THREE.FrontSide; } } }); root.updateMatrixWorld(true);
    let b = new THREE.Box3().setFromObject(root), sz = b.getSize(new THREE.Vector3()); if (sz.x > sz.z) { root.rotation.y = Math.PI / 2; root.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(root); sz = b.getSize(new THREE.Vector3()); }
    const k = 2.35 / sz.z; root.scale.multiplyScalar(k); root.updateMatrixWorld(true); b = new THREE.Box3().setFromObject(root); const c = b.getCenter(new THREE.Vector3());
    root.position.x -= c.x; root.position.z -= c.z; root.position.y -= b.min.y + 0.2 * (b.max.y - b.min.y) - 0.12; // the poles, a fifth of the way up, rest where the bearers' shoulders are
    while (ark.children.length) ark.remove(ark.children[0]); ark.add(root);
  });
  const cs = 0.61; let nSol = 0, nHorn = 0;
  for (const [role, s, l, gate, lane, wait, spot, lo, extra] of PROC_PLAN.concat(procExtra())) {
    const w = { role, s, l, gate, lane, wait, spot, lo, extra: !!extra, x: 0, y: 0, z: 0, heading: 0, leg: 0, moving: false, pace: 1, on: false, talk: 0, ease: role === 'ark' ? 9 : 7, turn: role === 'ark' ? 5 : 8 };
    if (role === 'ark') {
      w.mesh = ark; PROC.ark = w;
      w.bearers = [[cs, 1.15], [-cs, 1.15], [cs, -1.15], [-cs, -1.15]].map(([ox, oz]) => { const b = procBody(L, bearClips, (ox < 0) === (ph.side === 'Right')); if (oz < 0) dyeCloth(b.root, 2, 0x2f4f9a); b.role = 'priest'; b.ox = ox; b.oz = oz; PROC.people.push(b); return b; });
    } else if (role === 'woman' || role === 'elder') {
      const K = procKin(kin[role]); if (!K) continue;
      Object.assign(w, procBody(K.M, K.clips)); w.kind = 'people'; w.holder.scale.multiplyScalar(0.95 + R2() * 0.08); PROC.people.push(w);
    } else if (role === 'soldier') {
      Object.assign(w, procBody(S, solClips)); { const dye = [0, 0xb0843a, 0x77703f, 0xa65a38, 0][nSol++ % 5]; if (dye) dyeCloth(w.root, 1, dye); w.holder.scale.multiplyScalar(0.96 + R2() * 0.08); } w.hand = procBone(w.root, 'RightHand'); w.ls = procBone(w.root, 'LeftShoulder'); w.rs = procBone(w.root, 'RightShoulder'); w.lfa = procBone(w.root, 'LeftForeArm'); w.lh = procBone(w.root, 'LeftHand');
      w.spear = new THREE.Mesh(spearG, kit); w.shield = new THREE.Mesh(shieldG, kit);
      for (const m of [w.spear, w.shield]) { m.castShadow = hi; m.visible = false; m.frustumCulled = false; scene.add(m); }
      PROC.people.push(w);
    } else {
      Object.assign(w, procBody(L, hornClips)); { const dye = [0, 0x2f4f9a, 0xa8322a][nHorn++ % 3]; if (dye) dyeCloth(w.root, 2, dye); w.holder.scale.multiplyScalar(0.97 + R2() * 0.06); } w.hand = procBone(w.root, dr.side + 'Hand'); w.head = procBone(w.root, 'Head'); w.face = procBone(w.root, 'headfront') || w.head;
      w.horn = horn ? new THREE.Mesh(horn.geometry, horn.material) : new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.6, 8).rotateX(-Math.PI / 2).translate(0, 0, 0.3), kit);
      w.horn.castShadow = hi; w.horn.visible = false; w.horn.frustumCulled = false; scene.add(w.horn); w.hk = 0; w.ph = R2() * TAU; w.blow = 0;
      PROC.people.push(w);
    }
    PROC.walkers.push(w);
  }
  HOST.src = { sol: S, sc: solClips, lev: L, bear: bearClips, arkMesh: ark, hornC: hornClips, hornSide: dr.side, sw: solClips.Walk, woman: procKin(kin.woman), elder: procKin(kin.elder), spearG, shieldG, kit }; // for the wider host, baked when it is first needed
  PROC.ready = true; if (PROC.want) showProcession(true);
}
function procSlot(w, o) { // where this walker belongs right now; returns the way it faces once it stands there (null: as it is)
  const cx = CFG.cx, cz = CFG.cz, R0 = CFG.beaconR, ga = w.gate[0] / w.gate[1]; o.through = false;
  if (G.collapsed && w.leg === 0 && G.now - (G.tCol === undefined ? -1e9 : G.tCol) > 9.5 + w.wait) w.leg = 1;
  if (w.leg > 0) { // in over the fallen wall: along the outside of the rubble to the road, down it through the gap, up the street, then to its place by the stones
    if (w.leg === 5 && !w.placed) { w.placed = true; let [x, z] = w.spot; if (Math.abs(x) < 3.4 && z > 3) x = (x < 0 ? -1 : 1) * (3.6 + Math.abs(x) * 0.4); for (let i = 0; i < 14 && inHouse(cx + x, cz + z); i++) { x *= 0.92; z *= 0.92; } w.spot = [x, z]; } // nobody stops on the street itself, so the ones behind can come up it
    if (w.leg === 1) { // round the outside of the fallen stones on the path ring, not across them, until level with the road
      const R1 = CFG.beaconR + 0.6, aT = Math.atan2(w.lane, CFG.beaconR + 0.3), aW = Math.atan2(w.x - cx, w.z - cz), da = Math.atan2(Math.sin(aT - aW), Math.cos(aT - aW));
      if (Math.abs(da) > 0.07) { const a = aW + clamp(da, -0.09, 0.09); o.x = cx + Math.sin(a) * R1; o.z = cz + Math.cos(a) * R1; o.through = true; return Math.atan2(cx - w.x, cz - w.z); }
    }
    const p = [[w.lane, CFG.beaconR + 0.3], [w.lane, CFG.keepOut + 0.3], [w.lane, CFG.wallR - 3.4], [w.lane, 6.5], w.spot][w.leg - 1]; o.x = cx + p[0]; o.z = cz + p[1];
    if (w.leg < 5) { o.through = true; if (Math.hypot(o.x - w.x, o.z - w.z) < 0.9) w.leg++; }
    return Math.atan2(cx - w.x, cz - w.z);
  }
  if (G.stage >= 4) { o.x = cx + Math.sin(ga) * w.gate[1]; o.z = cz + Math.cos(ga) * w.gate[1]; return Math.atan2(cx - w.x, cz - w.z); }
  const a0 = PROC.th + w.s / R0, A = TAU + ga, a = Math.min(a0, A), r = lerp(w.gate[1], R0 + w.l, clamp(((A - a0) * R0) / w.ease, 0, 1)); // on the seventh round each one stops at its place before the gate
  o.x = cx + Math.sin(a) * r; o.z = cz + Math.cos(a) * r; return a0 >= A ? Math.atan2(cx - w.x, cz - w.z) : null;
}
function showProcession(snap) {
  if (!PROC.ready) { PROC.want = true; return; }
  const hi = QL.tier === 'high'; PROC.on = true; PROC.want = null;
  if (snap) { const raw = Math.atan2(P.x - CFG.cx, P.z - CFG.cz), goal = G.stage >= 4 ? TAU : (G.day * TAU) / 7; PROC.pa = raw + Math.round((goal - raw) / TAU) * TAU; PROC.th = G.stage >= 4 ? TAU : PROC.pa; PROC.call = G.now + 7; }
  for (const w of PROC.walkers) {
    w.on = hi || w.lo || w.extra; // the whole host on every phone: far walkers are posed less often instead
    if (w.role === 'ark') { w.mesh.visible = w.on; for (const b of w.bearers) { b.on = w.on; b.holder.visible = w.on; } }
    else { w.holder.visible = w.on; if (w.spear) { w.spear.visible = w.on; w.shield.visible = w.on; } if (w.horn) w.horn.visible = w.on; }
    if (!w.on || (!snap && w.set)) continue; // (one that only now comes into view is set in its place too)
    w.set = true; w.leg = G.collapsed ? 5 : 0; const rest = procSlot(w, WP); w.x = WP.x; w.z = WP.z; w.y = groundY(w.x, w.z); w.moving = false;
    w.heading = rest === null ? Math.atan2(w.x - CFG.cx, w.z - CFG.cz) + Math.PI / 2 : Math.atan2(CFG.cx - w.x, CFG.cz - w.z);
    for (const m of w.bearers || [w]) { m.y = w.y; for (const k in m.act) { m.wt[k] = k === 'Idle' ? 1 : 0; m.act[k].setEffectiveWeight(m.wt[k]); } }
  }
}
function hideProcession() {
  PROC.on = false; PROC.want = null;
  for (const w of PROC.walkers) { w.on = false; if (w.role === 'ark') { w.mesh.visible = false; for (const b of w.bearers) { b.on = false; b.holder.visible = false; } } else { w.holder.visible = false; if (w.spear) { w.spear.visible = false; w.shield.visible = false; } if (w.horn) w.horn.visible = false; } }
}
const PROC_FR = new THREE.Frustum(), PROC_M4 = new THREE.Matrix4(), V4 = new THREE.Vector3();
function procAnim(m, want, dt, pace) {
  for (const k in m.act) { const to = k === want ? 1 : 0; let v = damp(m.wt[k] || 0, to, 7, dt); if (!to && v < 0.004) v = 0; m.wt[k] = v; m.act[k].setEffectiveWeight(v); }
  const ts = m.stride * clamp(pace || 1, 0.8, 2); if (m.act.Walk) m.act.Walk.timeScale = ts; if (m.act.HornWalk) m.act.HornWalk.timeScale = ts;
  m.acc = (m.acc || 0) + dt; m.fc = (m.fc || 0) + 1; // far or out of sight, the pose is worked out less often
  const hp = m.holder.position, d2 = (hp.x - camera.position.x) ** 2 + (hp.z - camera.position.z) ** 2, seen = PROC_FR.containsPoint(V4.set(hp.x, hp.y + 0.9, hp.z)) || d2 < 9, every = !seen ? 4 : d2 > 900 ? 3 : d2 > 324 ? 2 : 1;
  if (m.fc % every) return; m.mixer.update(m.acc); m.acc = 0;
}
function hornCall(c) { // tap a priest and he answers with his horn
  c.blow = G.now + 3.4; buzz(8); if (!SND.ctx || !SET.sound) return; if (SND.ctx.state !== 'running') SND.ctx.resume().catch(() => {});
  const h = play('shofar', 0.5 / (1 + Math.hypot(c.x - P.x, c.z - P.z) / 16)); if (h) h.s.playbackRate.value = 1.1 + Math.random() * 0.14;
}
function arkOut(o, a) { // the ark with its four bearers fills a box about 1.9 m by 3.3 m: push a walker or companion out to its nearest side
  const fx = Math.sin(a.heading), fz = Math.cos(a.heading), dx = o.x - a.x, dz = o.z - a.z, lf = dx * fx + dz * fz, ls = dx * fz - dz * fx, HF = 1.95, HS = 1.25;
  if (Math.abs(lf) >= HF || Math.abs(ls) >= HS) return; if (HF - Math.abs(lf) < HS - Math.abs(ls)) { const t = Math.sign(lf || 1) * HF - lf; o.x += fx * t; o.z += fz * t; } else { const t = Math.sign(ls || 1) * HS - ls; o.x += fz * t; o.z -= fx * t; }
}
function updateProcession(dt) {
  if (!PROC.ready || !PROC.on) return;
  PROC_FR.setFromProjectionMatrix(PROC_M4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  let da = Math.atan2(P.x - CFG.cx, P.z - CFG.cz) - PROC.pa; da = Math.atan2(Math.sin(da), Math.cos(da)); PROC.pa += da; if (G.stage === 3) { // the host walks at its own steady pace and stops short of the next light, so you can walk up among them and see their faces
    const R0 = CFG.beaconR, cap = ((G.day + 1) * TAU) / 7 - 22 / R0, lead = PROC.th - PROC.pa;
    if (P.moving && lead > -8 / R0 && lead < 6 / R0) PROC.th += (CFG.speed * 0.72 * dt) / R0; // they move on only while you walk behind or among them
    PROC.th = Math.max(Math.min(PROC.th, cap), PROC.pa - 24 / R0); // and never fall far behind you
  }
  const march = G.stage === 3 && !G.collapsed, vmax = CFG.speed * (march && AX.run && P.moving ? CFG.run * 1.08 : 1.25), now = G.now;
  if (march && P.moving && !subsOff && G.phase === 'play' && now > PROC.call) { PROC.call = now + 18 + Math.random() * 10; const h = play('shofar', 0.07); if (h) h.s.playbackRate.value = 1.12 + Math.random() * 0.1; } // the horns, faintly, now and then (Joshua 6:13)
  const ark = PROC.ark;
  for (const w of PROC.walkers) {
    if (!w.on) continue;
    const rest = procSlot(w, WP), dx = WP.x - w.x, dz = WP.z - w.z, dist = Math.hypot(dx, dz);
    if (w.bestD === undefined || dist < w.bestD - 0.12 || dist > w.bestD + 2.5) { w.bestD = dist; w.bestT = now; } // getting no nearer for a while (a wall, a house, a crowd): stop and stand instead of treading on the spot
    const parked = !WP.through && dist < 6 && now - w.bestT > 2.5, hold = G.stage === 4 && !G.collapsed && (ACT.on || ACT.going) && dist < 4; // when the horns are about to sound, everyone stands still and faces the wall
    let go = (w.moving ? dist > 0.18 : dist > 0.5) && !parked && !hold;
    const x0 = w.x, z0 = w.z;
    if (go) { let sp = WP.through ? vmax : Math.min(vmax, dist * 2.2 + 0.4), ux = dx / dist, uz = dz / dist;
      if (w.dodge && w.dodgeT > now) { ux += -uz * w.dodge * 0.9; uz += (dx / dist) * w.dodge * 0.9; const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L; } // blocked a while: try a step to the side of the line
      const steer = (ox0, oz0, R, look, k) => { const hx = ox0 - w.x, hz = oz0 - w.z, along = hx * ux + hz * uz, side = hx * uz - hz * ux; // someone stands in the way: step to one side and walk on past, keeping to the side chosen (no dithering left and right)
        if (along > 0 && along < look + R && Math.abs(side) < R + 0.35) { if (!w.sd) w.sd = {}; const m = w.sd[k]; const sg = m && m.t > now ? m.s : side >= 0 ? 1 : -1; w.sd[k] = { s: sg, t: now + 1.4 }; const k2 = Math.max(0.35, 1 - (sg * side) / (R + 0.35)) * 1.4, ox = ux; ux -= sg * uz * k2; uz += sg * ox * k2; const L = Math.hypot(ux, uz) || 1; ux /= L; uz /= L; } };
      if (!WP.through) steer(P.x, P.z, w.role === 'ark' ? 1.9 : 0.95, 3.2, 'p'); // on the way in they keep their line; the pilgrim is eased aside instead (no circling)
      if (BIGCOL.n === COL.length) for (let i = 0; i < BIGCOL.list.length; i++) { const c = BIGCOL.list[i]; if (Math.abs(c.x - w.x) < c.r + 3 && Math.abs(c.z - w.z) < c.r + 3) steer(c.x, c.z, c.r + (w.role === 'ark' ? 1.2 : 0.32) - 0.2, 1.6, i); } // a boulder or a palm in the line: go round it rather than lean on it
      if (w.role !== 'ark' && ark && ark.on && ark !== w) steer(ark.x, ark.z, 1.75, 2.4, 'a'); // and round the ark and its bearers, never through them
      if (w.role !== 'ark') { let slow = 1; for (const o of PROC.people) { if (o === w || !o.on) continue; const hx = o.x - w.x, hz = o.z - w.z, along = hx * ux + hz * uz; if (along <= 0 || along > 1.3) continue; const side = Math.abs(hx * uz - hz * ux); if (side < 0.5) slow = Math.min(slow, clamp((along - 0.62) / 0.6, 0, 1)); }
        { const hx = P.x - w.x, hz = P.z - w.z, along = hx * ux + hz * uz; if (along > 0 && along < 1.5 && Math.abs(hx * uz - hz * ux) < 0.55) slow = Math.min(slow, clamp((along - 0.8) / 0.6, 0, 1)); } // and behind the pilgrim, or the ark, too
        if (ark && ark.on && ark !== w) { const hx = ark.x - w.x, hz = ark.z - w.z, along = hx * ux + hz * uz; if (along > 0 && along < 2.6 && Math.abs(hx * uz - hz * ux) < 1.1) slow = Math.min(slow, clamp((along - 2.05) / 0.5, 0, 1)); }
        sp *= slow; }
      else { const hx = P.x - w.x, hz = P.z - w.z, along = hx * ux + hz * uz; if (along > 0 && along < 3.4 && Math.abs(hx * uz - hz * ux) < 1.55) sp *= clamp((along - 2.45) / 0.8, 0, 1); } // the ark stops short of the pilgrim and waits; it never pushes him along // wait behind the one in front rather than push into him
      const mv = Math.min(dist, sp * dt); w.x += ux * mv; w.z += uz * mv; w.pace = Math.max(sp, 0.5) / CFG.speed; w.heading = lerpAngle(w.heading, Math.atan2(dx, dz), 1 - Math.exp(-w.turn * dt)); }
    else { const to = w.talk > now && w.role !== 'ark' ? Math.atan2(P.x - w.x, P.z - w.z) : rest; if (to !== null) w.heading = lerpAngle(w.heading, to, 1 - Math.exp(-3 * dt)); }
    if (!WP.through) { const R = w.role === 'ark' ? 1.7 : 0.75, ex = w.x - P.x, ez = w.z - P.z, d = Math.hypot(ex, ez); if (d < R && d > 1e-3) { w.x = P.x + (ex / d) * R; w.z = P.z + (ez / d) * R; } } // they step round the pilgrim, never through
    houseOut(w, w.role === 'ark' ? 1.3 : 0.35); rockOut(w, w.role === 'ark' ? 1.2 : 0.32);
    if (w.role !== 'ark' && ark && ark.on) arkOut(w, ark);
    { const v = dt > 0 ? Math.max(0, (w.x - x0) * Math.sin(w.heading) + (w.z - z0) * Math.cos(w.heading)) / dt : 0; w.spd = damp(w.spd || 0, v, 6, dt); /* only headway counts: being pushed back or sideways by a block is standing, not walking */ // a walker that is held up stands still instead of treading on the spot
      if (go && WP.through && w.spd < 0.15) w.stuck = (w.stuck || 0) + dt; else w.stuck = Math.max(0, (w.stuck || 0) - dt * 2);
      if (w.stuck > 2.2 && !(w.dodgeT > now)) { w.dodge = Math.random() < 0.5 ? -1 : 1; w.dodgeT = now + 1.6; w.stuck = 1.2; }
      w.held = go && WP.through && w.spd < 0.2 ? (w.held || 0) + dt : Math.max(0, (w.held || 0) - dt * 0.5); // held up for long near a turning point: take the turn from where it stands
      if (w.leg > 0 && w.leg < 5 && ((w.held > 3 && dist < 3) || w.held > 12)) { w.leg++; w.held = 0; w.stuck = 0; } }
    const walk = go && w.spd > 0.22;
    w.moving = go; w.y = damp(w.y, groundY(w.x, w.z), 14, dt);
    const fx = Math.sin(w.heading), fz = Math.cos(w.heading);
    if (w.role === 'ark') { // the bearers keep their places at the poles
      w.mesh.position.set(w.x, w.y + 1.36 + (go ? Math.abs(Math.sin(now * 5.2)) * 0.012 : 0), w.z); w.mesh.rotation.y = w.heading;
      for (const b of w.bearers) { b.x = w.x + b.ox * fz + b.oz * fx; b.z = w.z - b.ox * fx + b.oz * fz; b.y = damp(b.y, groundY(b.x, b.z), 14, dt); b.heading = w.heading; b.holder.position.set(b.x, b.y, b.z); b.holder.rotation.y = w.heading; procAnim(b, walk ? 'Walk' : 'Idle', dt, w.pace); }
      continue;
    }
    w.rx = w.rx === undefined ? w.x : damp(w.rx, w.x, 16, dt); w.rz = w.rz === undefined ? w.z : damp(w.rz, w.z, 16, dt); if (Math.hypot(w.rx - w.x, w.rz - w.z) > 1) { w.rx = w.x; w.rz = w.z; } // drawn a touch behind the solver, so a nudge never shows as a twitch
    w.holder.position.set(w.rx, w.y, w.rz); w.holder.rotation.y = w.heading;
    if (w.kind === 'people') { procAnim(w, G.cheer && w.act.Cheer && w.leg === 0 ? 'Cheer' : walk ? 'Walk' : 'Idle', dt, w.pace); continue; }
    if (w.role === 'soldier') {
      procAnim(w, G.cheer && w.act.Cheer && w.leg === 0 ? 'Cheer' : walk ? 'Walk' : 'Idle', dt, w.pace);
      const hp = w.hand.getWorldPosition(V1); V2.set(fx * 0.1, 1, fz * 0.1).normalize(); // the spear stands in the hand, leaning a little forward
      w.spear.quaternion.setFromUnitVectors(SHD_UP, V2); w.spear.position.set(hp.x - V2.x * 0.95, hp.y - V2.y * 0.95, hp.z - V2.z * 0.95);
      const a = w.ls.getWorldPosition(V2), b = w.rs.getWorldPosition(V3), lx = a.x - b.x, lz = a.z - b.z, ll = Math.hypot(lx, lz) || 1; // the round shield rides on the left forearm, facing out, so the arm holds it instead of passing through it
      const f0 = w.lfa.getWorldPosition(V2), h0 = w.lh.getWorldPosition(V3), sx = (f0.x + h0.x) / 2 + (lx / ll) * 0.13, sy = (f0.y + h0.y) / 2 + 0.04, sz = (f0.z + h0.z) / 2 + (lz / ll) * 0.13;
      w.shield.position.set(sx, sy, sz); w.shield.lookAt(sx - lx / ll, sy, sz - lz / ll);
    } else {
      const blow = w.blow > now || (G.stage === 4 && (ACT.going || G.cheer)) || (march && go && Math.sin(now * 0.55 + w.ph) > -0.25);
      procAnim(w, walk ? (blow ? 'HornWalk' : 'Walk') : blow ? 'HornIdle' : 'Idle', dt, w.pace); w.hk = damp(w.hk, blow ? 1 : 0, 6, dt);
      const hd = w.head.getWorldPosition(V1), ff = w.face.getWorldPosition(V2), hand = w.hand.getWorldPosition(V3), k = w.hk;
      const mx = lerp(hd.x, ff.x, 0.75) + fx * 0.03, my = lerp(hd.y, ff.y, 0.45) - 0.03, mz = lerp(hd.z, ff.z, 0.75) + fz * 0.03; // the lips
      const ux = hand.x - mx, uy = hand.y - my, uz = hand.z - mz, ul = Math.hypot(ux, uy, uz) || 1;
      const px = lerp(hand.x, mx, k), py = lerp(hand.y - 0.04, my, k), pz = lerp(hand.z, mz, k); // blowing: mouthpiece at the lips, the horn lying along the lifted hand; else it hangs from the hand
      w.horn.position.set(px, py, pz); w.horn.lookAt(px + lerp(fx * 0.55, fx + (ux / ul) * 0.6, k), py + lerp(-0.8, 0.42 + (uy / ul) * 0.6, k), pz + lerp(fz * 0.55, fz + (uz / ul) * 0.6, k));
    }
  }
  { const L = PROC.walkers.filter((w) => w.on && w.role !== 'ark'); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j], ex = b.x - a.x, ez = b.z - a.z, d = Math.hypot(ex, ez); if (d < 0.62 && d > 1e-3) { const k = (0.62 - d) / d * 0.3; a.x -= ex * k; a.z -= ez * k; b.x += ex * k; b.z += ez * k; } } } // and not through each other
  const apart = (c, x, z, min) => { const ex = c.x - x, ez = c.z - z, d = Math.hypot(ex, ez); if (d < min && d > 1e-3) { const k = ((min - d) / d) * 0.6; c.x += ex * k; c.z += ez * k; } };
  if (!RIDE.on && !G.kneel) procBlock(); // standing still, the pilgrim is eased aside too, so nobody walks through anybody
  for (const c of COMP) { if (!c.on) continue; for (const p of PROC.people) if (p.on) apart(c, p.x, p.z, 0.85); if (ark && ark.on) arkOut(c, ark); } // those who walk with you make room for the host
}
function procBlock() { // you cannot walk through them either
  if (!PROC.on) return; const bx = P.x, bz = P.z;
  const out = (x, z, min) => { const ex = P.x - x, ez = P.z - z, d = Math.hypot(ex, ez); if (d < min && d > 1e-4) { const k = min / d; P.x = x + ex * k; P.z = z + ez * k; } };
  for (const p of PROC.people) if (p.on) out(p.x, p.z, 0.6); const a = PROC.ark; if (a && a.on) arkOut(P, a);
  const mx = P.x - bx, mz = P.z - bz; if (Math.hypot(mx, mz) > 0.004 && !P.moving) { P.pushT = G.now; P.heading = lerpAngle(P.heading, Math.atan2(mx, mz), 0.25); } // nudged aside: he takes the step himself (walks), not slides
}

const CD = new THREE.Object3D(), CD2 = new THREE.Object3D();
// ── houses built on top of the wall (cf. Joshua 2:15): small mud-brick rooms that show above the parapet
const WH = { im: null, list: [] };
function buildWallHouses() {
  const t = canvasTex(128, 128, (c) => {
    c.fillStyle = '#b99572'; c.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 900; i++) { const v = 150 + Math.random() * 60; c.fillStyle = `rgba(${v},${v * 0.8},${v * 0.6},.18)`; c.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 5, 1 + Math.random() * 3); }
    c.fillStyle = '#2b1f16'; c.fillRect(28, 46, 14, 18); c.fillRect(82, 46, 14, 18); c.fillRect(56, 84, 16, 44);
  });
  const geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
  const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.96, metalness: 0 }), 34); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); WH.im = im;
  const top = 13 * CFG.blockH, col = new THREE.Color(); let n = 0;
  for (let k = 0; k < 40 && n < im.count; k++) {
    const a = (k / 40) * TAU + (R() - 0.5) * 0.05; if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.32) continue; // keep the gate clear
    if (R() < 0.18) continue;
    const loc = ((((a + Math.PI / 8) % (Math.PI / 4)) + Math.PI / 4) % (Math.PI / 4)) - Math.PI / 8, r = (CFG.wallR - 1.6) / Math.cos(loc);
    const w = 2.6 + R() * 1.8, d = 2.4 + R() * 1.2, h = 2.6 + R() * 2.2;
    WH.list.push({ x: CFG.cx + Math.sin(a) * r, z: CFG.cz + Math.cos(a) * r, y: top, ry: a + (R() - 0.5) * 0.1, w, d, h, fall: 0.05 + (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) / Math.PI) * 1.7 + R() * 0.35, sx: Math.sin(a) * (R() < 0.5 ? 1 : -0.6) + (R() - 0.5) * 0.6, sz: Math.cos(a) * (R() < 0.5 ? 1 : -0.6) + (R() - 0.5) * 0.6 });
    const g = 0.88 + R() * 0.22; im.setColorAt(n, col.setRGB(g, g * (0.96 + R() * 0.06), g * (0.9 + R() * 0.1))); n++;
  }
  im.count = WH.list.length; if (im.instanceColor) im.instanceColor.needsUpdate = true; updateWallHouses(true);
}
function updateWallHouses(force) {
  if (!WH.im) return; const t = G.now, col = G.collapsed, since = col ? t - (G.tCol || 0) : -1;
  if (!force && !col && !WH.dirty) return;
  if (col && since > 8) { if (WH.im.visible) WH.im.visible = false; return; }
  WH.list.forEach((h, i) => {
    const t1 = col ? Math.max(0, since - h.fall) : 0, T = Math.sqrt((2 * (h.y + 1)) / 26), k = Math.min(1, t1 / T), drop = k * k * (h.y + 1), gone = clamp((t1 - T - 0.5) / 1.6, 0, 1); // falling as a stone falls, then sunk into the rubble and the dust
    CD.position.set(h.x + h.sx * k * 2.4, h.y - drop - gone * h.h * 0.9, h.z + h.sz * k * 2.4); CD.rotation.set(k * h.sz * 1.1, h.ry + k * 0.3, -k * h.sx * 1.1); CD.scale.set(h.w * (1 - gone * 0.4), Math.max(0.01, h.h * (1 - k * 0.45) * (1 - gone)), h.d * (1 - gone * 0.4)); CD.updateMatrix(); WH.im.setMatrixAt(i, CD.matrix);
  });
  WH.im.instanceMatrix.needsUpdate = true; WH.dirty = col;
}

// ── the wider host (Joshua 6:3, 9, 13): from the fourth day on, more of Israel walks with you beyond the near walkers.
// The same soldiers, women and elders as the near procession, each baked once into two walking poses and drawn as instances, so a phone keeps up.
const HOST = { kinds: null, list: [], beat: 0, loop: null, loop2: null, src: null };
function bakeBody(M, clip, t) { // one walker frozen at time t of its walk: plain geometry in the walker's own frame, plus where its right hand is
  const b = procBody(M, { W: clip }); const a = b.act.W; a.setEffectiveWeight(1); a.time = t * clip.duration; b.mixer.update(0);
  b.holder.position.set(0, 0, 0); b.holder.rotation.set(0, 0, 0); b.holder.scale.set(1, 1, 1); b.holder.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(b.holder.matrixWorld).invert(), parts = [], v = new THREE.Vector3(), m = new THREE.Matrix4();
  b.root.traverse((o) => {
    if (!o.isSkinnedMesh) return; o.skeleton.update(); m.multiplyMatrices(inv, o.matrixWorld);
    const g0 = o.geometry, pos = g0.attributes.position, out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); o.applyBoneTransform(i, v); v.applyMatrix4(m); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); for (const k of ['uv', 'color']) if (g0.attributes[k]) g.setAttribute(k, g0.attributes[k]); if (g0.index) g.setIndex(g0.index); g.computeVertexNormals();
    parts.push({ g, mat: o.material });
  });
  const hand = procBone(b.root, 'RightHand'), hp = hand ? hand.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv) : new THREE.Vector3(0.3, 0.95, 0.1);
  scene.remove(b.holder); return { parts, hp };
}
function hostSetup() {
  if (HOST.kinds || !HOST.src) return; const S = HOST.src, kinds = [];
  const add = (name, M, clip) => { if (!M || !clip) return; const poses = [0.12, 0.62].map((t) => bakeBody(M, clip, t)), meshes = poses.map((p) => p.parts.map((pt) => { const im = new THREE.InstancedMesh(pt.g, pt.mat, 300); im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; scene.add(im); return im; })); kinds.push({ name, poses, meshes }); };
  add('soldier', S.sol, S.sw); if (S.woman) add('woman', S.woman.M, S.woman.clips.Walk); if (S.elder) add('elder', S.elder.M, S.elder.clips.Walk);
  HOST.kinds = kinds; const k = (n) => Math.max(0, kinds.findIndex((x) => x.name === n));
  HOST.spear = new THREE.InstancedMesh(S.spearG, S.kit, 300); HOST.shield = new THREE.InstancedMesh(S.shieldG, S.kit, 300); for (const im of [HOST.spear, HOST.shield]) { im.count = 0; im.frustumCulled = false; scene.add(im); }
  let q = 11; const rnd = () => { q = (q * 16807) % 2147483647; return (q - 1) / 2147483646; }, P6 = [-3, -1.8, -0.6, 0.6, 1.8, 3.0];
  for (let i = 0; i < 300; i++) { // alternate ranks: armed men ahead of the vanguard (6:9), the people and a rear guard behind
    const ahead = i % 5 < 2, n = Math.floor(i / 5) * (ahead ? 2 : 3) + (ahead ? i % 5 : (i % 5) - 2), row = Math.floor(n / 6), lane = P6[n % 6], r = rnd();
    const kind = ahead || r < 0.55 ? k('soldier') : r < 0.78 ? k('woman') : k('elder');
    HOST.list.push({ s: ahead ? 50 + row * 1.7 + rnd() * 0.4 : -46 - row * 1.65 - rnd() * 0.4, l: lane + (rnd() - 0.5) * 0.3, ph: rnd() * 6.3, sc: 0.94 + rnd() * 0.1, kind, tint: 0.86 + rnd() * 0.2, gx: (rnd() - 0.5) * 88, gz: 75 + rnd() * 6.5 });
  }
}
const HOST_M = new THREE.Matrix4(), HOST_M2 = new THREE.Matrix4(), HOST_Q = new THREE.Quaternion(), HOST_V = new THREE.Vector3(), HOST_S = new THREE.Vector3(), HOST_UP = new THREE.Vector3(0, 1, 0), HOST_C = new THREE.Color(), HOST_SPH = new THREE.Sphere(new THREE.Vector3(), 1.4);
function hostCount() { const k = QL.tier === 'high' ? 1 : 0.6; if (G.stage === 4 && !G.collapsed) return Math.round(160 * k); /* lighter at the gate, where the horns, the fall and the shout all play at once */ if (G.stage !== 3 || !PROC.on) return 0; return Math.round((G.day >= 5 ? 220 : G.day === 4 ? 160 : G.day === 3 ? 80 : 0) * k); }
function updateHost(dt) {
  const want = hostCount(); if (want && !HOST.kinds) hostSetup(); if (!HOST.kinds) return;
  hostSound(want > 0 && G.stage === 3, dt);
  const all = HOST.kinds.flatMap((k) => k.meshes.flat()).concat([HOST.spear, HOST.shield]);
  if (!want) { for (const im of all) im.count = 0; return; }
  if (QL.tier !== 'high' && (G.frames & 1)) return; // half rate on the lighter tier
  const cx = CFG.cx, cz = CFG.cz, R0 = CFG.beaconR, t = G.now, moving = G.stage === 3 && P.moving, cnt = HOST.kinds.map(() => [0, 0]); let ns = 0, nh = 0;
  for (let i = 0; i < want; i++) {
    const h = HOST.list[i]; let x, z, yaw;
    if (G.stage === 4) { x = cx + h.gx; z = cz + h.gz; yaw = Math.atan2(cx - x, cz - z); } else { const a = PROC.th + h.s / R0, r = R0 + h.l; x = cx + Math.sin(a) * r; z = cz + Math.cos(a) * r; yaw = a + Math.PI / 2; }
    if (Math.abs(x - P.x) + Math.abs(z - P.z) > 150) continue;
    const y = groundY(x, z); HOST_SPH.center.set(x, y + 0.9, z); if (!PROC_FR.intersectsSphere(HOST_SPH)) continue; // only those in view are drawn
    const pose = moving ? (Math.sin(t * 2.9 + h.ph) > 0 ? 1 : 0) : 0, K = HOST.kinds[h.kind], slot = cnt[h.kind][pose]++;
    HOST_Q.setFromAxisAngle(HOST_UP, yaw); HOST_V.set(x, y, z); HOST_S.setScalar(h.sc); HOST_M.compose(HOST_V, HOST_Q, HOST_S); HOST_C.setScalar(h.tint);
    for (const im of K.meshes[pose]) { if (slot < im.instanceMatrix.count) { im.setMatrixAt(slot, HOST_M); im.setColorAt(slot, HOST_C); } }
    if (K.name === 'soldier') {
      const hp = K.poses[pose].hp; HOST_M2.makeTranslation(hp.x, hp.y - 1.05, hp.z + 0.04).premultiply(HOST_M); HOST.spear.setMatrixAt(ns++, HOST_M2); // the spear upright in the right hand
      if (h.s > 0) { HOST_M2.makeRotationY(Math.PI / 2).setPosition(-0.3, 1.02, 0.02).premultiply(HOST_M); HOST.shield.setMatrixAt(nh++, HOST_M2); } // and the shield on the left arm of the armed men ahead
    }
  }
  HOST.kinds.forEach((K, ki) => K.meshes.forEach((ms, p) => ms.forEach((im) => { im.count = Math.min(cnt[ki][p], 300); im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; })));
  HOST.spear.count = ns; HOST.shield.count = nh; HOST.spear.instanceMatrix.needsUpdate = true; HOST.shield.instanceMatrix.needsUpdate = true;
}
function hostSound(on, dt) { // the tramp of the host grows day by day: more feet, heavier, and on the fifth day a low thud under every step (still no shout: 6:10)
  if (!SND.ctx) return; if (!HOST.loop) { HOST.loop = mkLoop('steps', 0, null, 0.86); HOST.loop2 = mkLoop('steps', 0, null, 0.71); }
  const d = G.day, walk = on && P.moving && G.phase === 'play', v1 = walk ? [0, 0, 0, 0.18, 0.28, 0.38, 0.45][Math.min(6, d)] : 0, v2 = walk && d >= 4 ? (d >= 5 ? 0.34 : 0.18) : 0;
  HOST.loop.gain.value = damp(HOST.loop.gain.value, v1, 3, dt); HOST.loop2.gain.value = damp(HOST.loop2.gain.value, v2, 3, dt);
  if (walk && d >= 4) { HOST.beat += dt; const period = 60 / 104; if (HOST.beat > period) { HOST.beat -= period; drum(d >= 5 ? 0.22 : 0.12); } } else HOST.beat = 0;
}
function hostShout() { // the great shout of the seventh day (6:20): thousands of voices, so the one recording laid over itself, lower and higher, a breath apart
  cue('shout', 0.95); const a = play('shout', 0.7); if (a) a.s.playbackRate.value = 0.84; setTimeout(() => { const b = play('shout', 0.55); if (b) b.s.playbackRate.value = 1.12; }, 90); setTimeout(() => { const c = play('shout', 0.5); if (c) c.s.playbackRate.value = 0.93; }, 220);
}

// ── audio: music, ambience, effects, narration ────────────────────────────
const SND = { ctx: null, master: null, music: null, sfx: null, vo: null, raw: {}, buf: {}, wait: {}, voNow: null, dec: {}, el: {}, loops: [], hush: false };
const LOOPS = {};
const VO_KEYS = ['intro', 'crossed', 'face', 'choose', 'march', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'fallen1', 'fallen2', 'reflect', 'cairn', 'again', 'ending', 'gauto', 'guide', 'lost', 'blow'];
function fetchAudio(n, file = n) { fetch(`/assets/audio/${file}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => { SND.raw[n] = b; if (SND.ctx) decode(n); }).catch(() => {}); }
const VO_LANGS = ['en', 'zh', 'ja', 'vi', 'tl', 'fr', 'de', 'es', 'ur', 'ar']; // recorded narration besides Korean (Higgsfield, ElevenLabs v4); the rest read the subtitle
const VO_DIR = LANG === 'ko' ? '' : VO_LANGS.includes(LANG) ? LANG + '/' : null;
if (!LAB) { ['m_fear', 'm_hope', 'shofar', 'collapse', 'steps', 'river', 'chime', 'shout', 'birds', 'fire'].forEach((n) => fetchAudio(n)); /* one name each: forEach would hand the index over as the file name */ if (VO_DIR !== null) VO_KEYS.forEach((k) => fetchAudio('vo_' + k, VO_DIR + 'vo_' + k)); }
function decode(n) { // the fetched bytes are kept until they have really been decoded, so a second context can decode what the first never finished
  const raw = SND.raw[n], c = SND.ctx; if (!raw || !c || SND.dec[n] === c) return; SND.dec[n] = c;
  const ok = (b) => { SND.buf[n] = b; delete SND.raw[n]; (SND.wait[n] || []).forEach((f) => f()); SND.wait[n] = []; };
  try { const p = c.decodeAudioData(raw.slice(0), ok, () => {}); if (p && p.catch) p.catch(() => {}); } catch { /* a closed context */ }
}
const CUES = ['shofar', 'collapse', 'shout']; // the three sounds the whole walk leads up to: also kept as plain <audio>, which a phone still plays when it has taken the Web Audio context away
function startAudio() {
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC || SND.ctx) return;
  try { SND.ctx = new AC(); } catch { return; }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older browsers */ }
  try { const el = new Audio('/assets/audio/silence.mp3'); el.loop = true; el.setAttribute('playsinline', ''); el.play().catch(() => {}); SND.keep = el; } catch { /* ignore */ }
  for (const n of CUES) { try { const el = new Audio(`/assets/audio/${n}.mp3`); el.preload = 'auto'; el.setAttribute('playsinline', ''); el.muted = true; const done = () => { try { el.pause(); el.currentTime = 0; } catch { /* not loaded yet */ } el.muted = false; }, p = el.play(); if (p && p.then) p.then(done, () => { el.muted = false; }); else done(); SND.el[n] = el; } catch { /* no <audio> here */ } } // started once inside this first tap, so they may be started later without one
  audioGraph(); Object.keys(SND.raw).forEach(decode);
}
function audioGraph() { // the buses and the wind; built again from here if the first context is lost
  const c = SND.ctx, bus = (to) => { const g = c.createGain(); g.connect(to); return g; };
  SND.master = bus(c.destination); masterVol();
  SND.music = bus(SND.master); SND.sfx = bus(SND.master); SND.vo = bus(SND.master); SND.vo.gain.value = 1.15;
  // wind: filtered noise, always there, never loud
  const nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = nb.getChannelData(0); let last = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; }
  const src = c.createBufferSource(); src.buffer = nb; src.loop = true; const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.5;
  const g = c.createGain(); g.gain.value = 0; src.connect(f); f.connect(g); g.connect(SND.sfx); src.start();
  if (LOOPS.wind) LOOPS.wind.node = g; else LOOPS.wind = { node: g, get gain() { return this.node.gain; } };
}
function masterVol() { if (SND.master) SND.master.gain.value = SET.sound && !SND.hush ? 0.9 : 0; }
function hush(on) { SND.hush = !!on; masterVol(); } // paused, or in the background: turned down, never suspended (a suspended context does not always come back on a phone)
function loopNode(L) { // the gain and the looping source of a standing loop, in whichever context is alive
  const c = SND.ctx, g = c.createGain(); g.gain.value = L.v; g.connect(L.music ? SND.music : SND.sfx); L.node = g;
  const go = () => { if (L.node !== g) return; const s = c.createBufferSource(); s.buffer = SND.buf[L.n]; s.loop = true; if (L.rate) s.playbackRate.value = L.rate; s.connect(g); s.start(); };
  if (SND.buf[L.n]) go(); else (SND.wait[L.n] = SND.wait[L.n] || []).push(go);
}
function mkLoop(n, vol, bus, rate) {
  if (!SND.ctx) return null; const L = { n, v: vol, music: !!bus && bus === SND.music, rate, node: null, get gain() { return this.node.gain; } };
  loopNode(L); SND.loops.push(L); return L;
}
function play(n, vol = 1, bus) {
  if (!SND.ctx || !SND.buf[n]) return null; const s = SND.ctx.createBufferSource(), g = SND.ctx.createGain();
  s.buffer = SND.buf[n]; g.gain.value = vol; s.connect(g); g.connect(bus || SND.sfx); s.start(); return { s, g };
}
function audioOK() { const c = SND.ctx; return !!c && c.state === 'running' && !SND.stuck; }
function cue(n, vol = 1, rate = 1, cut = 0) { // a sound that must be heard: through Web Audio, and through the plain <audio> as well whenever the context is not plainly alive
  const h = play(n, vol); if (h && rate !== 1) h.s.playbackRate.value = rate;
  if (SET.sound && !SND.hush && SND.ctx && (!h || !audioOK())) { const el = SND.el[n]; if (el) { try { el.muted = false; el.currentTime = 0; el.playbackRate = rate; const p = el.play(); if (p && p.catch) p.catch(() => {}); if (cut) setTimeout(() => { try { el.pause(); } catch { /* gone */ } }, cut * 1000); } catch { /* not ready */ } } }
  return h;
}
function fade(g, v, sec) { if (!g || !SND.ctx) return; if ('v' in g) g.v = v; const t = SND.ctx.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(v, t + sec); }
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
document.addEventListener('visibilitychange', () => { if (!SND.ctx) return; hush(document.hidden || G.paused); if (!document.hidden) soundAlive(); });
function soundAlive() { // iOS can drop the audio to 'interrupted' or 'suspended' (a call, a notification, another app): ask for it back, and keep asking
  const c = SND.ctx; if (!c || document.hidden) return; if (c.state !== 'running' && c.state !== 'closed') { try { const p = c.resume(); if (p && p.catch) p.catch(() => {}); } catch { /* not now */ } } if (SND.keep && SND.keep.paused) SND.keep.play().catch(() => {});
}
function audioRebuild() { // the phone will not give the sound back: a new context (this runs inside a tap), with every bus and standing loop hung on it again
  const AC = window.AudioContext || window.webkitAudioContext, old = SND.ctx; if (!AC || !old) return; let c; try { c = new AC(); } catch { return; }
  SND.ctx = c; SND.voNow = null; SND.bad = 0; SND.tapBad = 0; SND.stuck = false; SND.remade = performance.now(); SND.lastT = -1;
  audioGraph(); SND.loops.forEach(loopNode); Object.keys(SND.raw).forEach(decode); try { old.close(); } catch { /* already gone */ } stat('소리 다시 켬');
}
function soundTap(e) { // a real tap is the one moment a phone lets sound be started again
  soundAlive(); const c = SND.ctx; if (!c || document.hidden || (c.state === 'running' && !SND.stuck) || e.type === 'pointerdown') return; const now = performance.now();
  if (!SND.tapBad) { SND.tapBad = now; return; } // the first tap only asks for the sound back; if a later tap still finds it gone, it is made again
  if (now - SND.tapBad > 1200 && now - (SND.remade || 0) > 8000) audioRebuild();
}
function soundWatch() { // once a second: is the clock of the context really moving?
  const c = SND.ctx; if (!c || document.hidden) { SND.lastT = -1; return; } soundAlive(); const now = performance.now();
  if (c.state === 'running') { SND.stuck = SND.lastT >= 0 && c.currentTime === SND.lastT; SND.lastT = c.currentTime; } else SND.lastT = -1;
  if (audioOK()) { SND.bad = 0; SND.tapBad = 0; } else if (!SND.bad) SND.bad = now;
  const chip = $('#sndFix'); if (chip) chip.hidden = !(SET.sound && !SND.hush && SND.bad && now - SND.bad > 3500 && G.phase !== 'title');
}
for (const ev of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(ev, soundTap, true);
addEventListener('DOMContentLoaded', () => { const b = $('#sndFix'); if (b) b.addEventListener('click', () => { if (!audioOK()) audioRebuild(); b.hidden = true; }); });
setInterval(soundWatch, 1000);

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
  pointerEnd(e); if (!tap) return; { const now = performance.now(), dbl = now - (TAP.lastUp || 0) < 320 && Math.hypot(e.clientX - (TAP.lx || 0), e.clientY - (TAP.ly || 0)) < 60; TAP.lastUp = dbl ? 0 : now; TAP.lx = e.clientX; TAP.ly = e.clientY; if (dbl && G.phase === 'play') { jump(); return; } } const c = hitNpc(e.clientX, e.clientY); if (c) { stat('인물 탭:' + (c.role || 'npc')); if (c.role === 'horn') hornCall(c); else npcTalk(c); } else if (hitHero(e.clientX, e.clientY)) { stat('주인공 탭'); heroTalk(); } else if (tapAnimal(e.clientX, e.clientY)) { /* it answered */ } else if (hitStone(e.clientX, e.clientY)) tapStone(); else if (hitHome(e.clientX, e.clientY)) hitHome(e.clientX, e.clientY)(); else if (hitHouseItem(e.clientX, e.clientY)) lookItem(hitHouseItem(e.clientX, e.clientY)); else if (hitPortal(e.clientX, e.clientY)) hitPortal(e.clientX, e.clientY)(); else if (hitTentSit(e.clientX, e.clientY)) hitTentSit(e.clientX, e.clientY)(); else if (hitPalm(e.clientX, e.clientY)) walkToPalm(hitPalm(e.clientX, e.clientY)); else if (hitLight(e.clientX, e.clientY)) jumpToLight();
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
  const a = RIDE.a, T = (RIDE.t += dt), up = 0.9, stay = 7.4, down = 0.9;
  if (T > up + 0.8 && T < up + stay - 0.6) { // a few steps forward with you on its back, unless a rock, a tent or the water is in the way
    const ry0 = a.ry, fx = Math.sin(ry0), fz = Math.cos(ry0), ramp = smooth(Math.min(1, (T - up - 0.8) / 0.8)) * smooth(Math.min(1, (up + stay - 0.6 - T) / 0.8)), sp = 0.8 * ramp;
    const nx = (a.px ?? a.x) + fx * 1.4, nz = (a.pz ?? a.z) + fz * 1.4, cx0 = a.px ?? a.x, cz0 = a.pz ?? a.z, blocked = groundY(nx, nz) < RIV.level + 0.1 || inTent(nx, nz) || COL.some((c) => c.r < 3 && Math.hypot(c.x - nx, c.z - nz) < c.r + 0.5 && Math.hypot(c.x - nx, c.z - nz) < Math.hypot(c.x - cx0, c.z - cz0) - 0.15); // only what it would walk into
    if (!blocked) { a.rox = (a.rox || 0) + fx * sp * dt; a.roz = (a.roz || 0) + fz * sp * dt; } a.riding = true;
  } else a.riding = T < up + stay;
  const ax = a.px ?? a.x, az = a.pz ?? a.z, ry = a.ryNow ?? a.ry;
  const back = groundY(ax, az) + 1.36 * a.s, hips = HERO.hipsH || 0.95, L = Math.max(0, back - groundY(ax, az) - hips + 0.07); // the top of the pack saddle, not the donkey's spine: the rider sits on the load, legs down outside the saddlebags
  const lx = Math.cos(ry), lz = -Math.sin(ry), sx = ax + lx * 1.05, sz = az + lz * 1.05; let e;
  if (T < up) { e = smooth(T / up); P.x = lerp(RIDE.x0, ax, e); P.z = lerp(RIDE.z0, az, e); RIDE.k = e; RIDE.lift = L * Math.min(1, e * 1.3); P.heading = lerpAngle(P.heading, ry, e); }
  else if (T < up + stay) { P.x = ax; P.z = az; P.heading = ry; RIDE.k = 1; RIDE.lift = L + Math.sin((T - up) * 5.2) * 0.012 + (a.amp || 0) * Math.abs(Math.sin((a.gp || 0) * 2)) * 0.05; } // the rider rocks with the donkey's step
  else if (T < up + stay + down) { e = smooth((T - up - stay) / down); P.x = lerp(ax, sx, e); P.z = lerp(az, sz, e); RIDE.k = 1 - e; RIDE.lift = L * Math.max(0, 1 - e * 1.3); P.heading = ry; }
  else { RIDE.on = false; RIDE.k = 0; RIDE.lift = 0; P.x = sx; P.z = sz; a.riding = false; }
}
// ── sit on a cushion in a tent: tap the floor of a tent, walk over, sit down cross-legged; move the stick (or tap again) to stand ──
const SIT = { on: false, go: null, t: 0, k: 0, lift: 0, x: 0, z: 0, h: 0, x0: 0, z0: 0, up: false, mode: 'floor', y: 0, roll: 0 };
const SIT_RC = new THREE.Raycaster(), SIT_V2 = new THREE.Vector2(), SIT_PL = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), SIT_P = new THREE.Vector3();
function hitTentSit(sx, sy) {
  if (G.phase !== 'play' || G.stage > 2 || RIDE.on || G.kneel || ACT.going || !WORLD.tents) return null;
  if (SIT.on) return () => { SIT.up = true; };
  SIT_V2.set((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1); SIT_RC.setFromCamera(SIT_V2, camera);
  SIT_PL.constant = -(groundY(P.x, P.z) + 0.15); if (!SIT_RC.ray.intersectPlane(SIT_PL, SIT_P)) return null;
  const t = inTent(SIT_P.x, SIT_P.z); if (!t || Math.hypot(SIT_P.x - P.x, SIT_P.z - P.z) > 14) return null;
  const c = Math.cos(t.a), s = Math.sin(t.a), dx = SIT_P.x - t.x, dz = SIT_P.z - t.z; let lx = clamp(dx * c - dz * s, -2.4, 2.4), lz = clamp(dx * s + dz * c, -2.5, 1.6); // keep off the walls and the poles
  const x = t.x + lx * c + lz * s, z = t.z - lx * s + lz * c;
  return () => { stat('움막 쿠션 탭'); SIT.go = { x, z, h: t.a, until: G.now + 9 }; if (AUTO.on) setAuto(false, true); buzz(8); };
}
function sitBegin() { const g = SIT.go; SIT.go = null; if (!g) return; Object.assign(SIT, { on: true, t: 0, x: g.x, z: g.z, h: g.h, x0: P.x, z0: P.z, up: false, mode: g.mode || 'floor', y: g.y || 0, y0: P.y }); dropInput(); stat(g.mode ? '집 안 ' + g.mode : '움막에 앉기'); }
function sitUpdate(dt) {
  if (!SIT.on) { SIT.k = damp(SIT.k, 0, 8, dt); SIT.lift = 0; SIT.roll = 0; return; }
  const T = (SIT.t += dt), down = 0.9, hips = HERO.hipsH || 0.95, base = SIT.y ? SIT.y - groundY(SIT.x, SIT.z) : 0, L = SIT.mode === 'stool' ? base + 0.48 - hips : SIT.mode === 'lie' ? base + 0.17 : base - (hips - 0.3); // on the floor, on a stool, or lying on the mat
  if (T > down + 0.4 && (Math.hypot(AX.x, AX.y) > 0.3 || keys.size)) SIT.up = true; // push to walk: stand up first
  if (!SIT.up) { const e = smooth(Math.min(1, T / down)); P.x = lerp(SIT.x0, SIT.x, e); P.z = lerp(SIT.z0, SIT.z, e); P.heading = lerpAngle(P.heading, SIT.h, e); SIT.k = e; SIT.lift = L * e + (e >= 1 ? Math.sin(T * 1.4) * 0.006 : 0); SIT.roll = SIT.mode === 'lie' ? -1.5708 * e : 0; }
  else { SIT.k = damp(SIT.k, 0, 7, dt); SIT.lift = L * SIT.k; SIT.roll = SIT.mode === 'lie' ? -1.5708 * SIT.k : 0; if (SIT.k < 0.02) { SIT.on = false; SIT.k = 0; SIT.lift = 0; SIT.roll = 0; SIT.mode = 'floor'; SIT.y = 0; } }
}

// ── wading in the Jordan's pools: slower, splashes, rings on the water, and a tunic wet to where the water came, drying over a minute ──
const WET = { depth: 0, k: 0, line: 0, acc: 0, told: false, mats: [], rings: [], ri: 0, foot: { value: 0 }, u: { value: 0 }, h: { value: 0 } };
function splash(vol = 0.5) {
  if (!SND.ctx || !SET.sound) return; const c = SND.ctx, t = c.currentTime, n = c.createBuffer(1, c.sampleRate * 0.35, c.sampleRate), d = n.getChannelData(0);
  for (let i = 0; i < d.length; i++) { const k = i / d.length; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - k, 2.2) * (0.6 + 0.4 * Math.sin(k * 90)); }
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = n; f.type = 'bandpass'; f.frequency.value = 700 + Math.random() * 600; f.Q.value = 0.8; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(SND.sfx); s.start(t);
}
function wetPatch(m) { // darker, glossier cloth and skin below the water line
  if (m.userData.wet) return; m.userData.wet = true; const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); sh.uniforms.uWet = WET.u; sh.uniforms.uWetH = WET.h; sh.uniforms.uFoot = WET.foot;
    sh.vertexShader = 'varying float vWY;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWY = (modelMatrix * vec4(transformed, 1.0)).y;');
    sh.fragmentShader = 'varying float vWY; uniform float uWet, uWetH, uFoot;\n' + sh.fragmentShader.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  float wetK = uWet * smoothstep(uWetH + 0.06, uWetH - 0.06, vWY - uFoot);\n  diffuseColor.rgb *= 1.0 - 0.38 * wetK; roughnessFactor *= 1.0 - 0.45 * wetK;'); };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => ''; m.customProgramCacheKey = () => key() + '-wet'; m.needsUpdate = true;
}
function wetUpdate(dt) {
  if (!WET.mats.length && HERO.root) { HERO.root.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) { wetPatch(m); WET.mats.push(m); } }); }
  const d = Math.max(0, RIV.level - P.y - (P.jh || 0)); WET.depth = damp(WET.depth, d, 10, dt); WET.foot.value = P.y + (P.jh || 0) + RIDE.lift;
  if (d > 0.02) { WET.k = Math.min(1, WET.k + dt * 1.5); WET.line = Math.max(WET.line, d + 0.12); if (!WET.told && G.phase === 'play') { WET.told = true; stat('요단 물에 들어감'); say(LANG === 'ko' ? '앗, 차가워! 발이 다 젖었네.' : 'Oh, it’s cold! My feet are soaked.', 3.6); later(4.2, () => { if (G.phase === 'play') say(LANG === 'ko' ? '축축해… 그래도 물이 멈춰서\n마른 땅으로 건널 수 있어서 다행이야.' : 'All wet… but I’m glad the waters stopped,\nso we can cross on dry ground.', 5); }); } }
  else { WET.k = Math.max(0, WET.k - dt / 55); if (WET.k <= 0) WET.line = 0; }
  WET.u.value = WET.k; WET.h.value = WET.line;
  if (d > 0.02 && P.moving) { WET.acc += CFG.speed * dt; if (WET.acc > 0.62) { WET.acc = 0; splash(0.25 + Math.min(0.35, d)); waterRing(P.x, P.z, 0.6 + d); buzz(5); } }
  else if (d > 0.02 && Math.random() < dt * 0.6) waterRing(P.x, P.z, 0.35);
  for (const r of WET.rings) { if (!r.visible) continue; r.userData.t += dt; const k = r.userData.t / 1.4; if (k >= 1) { r.visible = false; continue; } r.scale.setScalar(r.userData.s * (0.3 + k * 1.7)); r.material.opacity = 0.45 * (1 - k); }
}
function waterRing(x, z, s) {
  if (!WET.rings.length) { const tx = alphaTex(128, (u, v) => { const r = Math.hypot(u, v); return Math.exp(-Math.pow((r - 0.8) / 0.07, 2)); }); for (let i = 0; i < 8; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tx, color: 0xe8f2f0, transparent: true, depthWrite: false, opacity: 0 })); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; m.visible = false; scene.add(m); WET.rings.push(m); } }
  const r = WET.rings[WET.ri++ % WET.rings.length]; r.position.set(x, RIV.level + 0.015, z); r.userData.t = 0; r.userData.s = s; r.visible = true;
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
function showAction(done) { ACT.on = true; ACT.t = 0; ACT.going = false; ACT.done = done; ACT.nag = G.now + 15; ACT.auto = G.now + (AUTO.want ? 12 : 25); $('#act').hidden = false; $('#auto').hidden = true; $('#act').style.setProperty('--p', 0); document.body.classList.add('acting'); }
function hideAction() { ACT.on = false; ACT.going = false; $('#act').hidden = true; document.body.classList.remove('acting'); }
function pressAction() { if (!ACT.on || ACT.going || G.phase !== 'play') return; soundAlive(); ACT.going = true; ACT.snd = cue('shofar', 1); $('#act').classList.add('held'); buzz([40, 30, 200]); }
function updateAction(dt) {
  if (ACT.on && !ACT.going && G.phase === 'play' && G.now > ACT.nag) { ACT.nag = G.now + 15; say('blow', 6); } // a gentle reminder if the horn waits
  if (ACT.on && !ACT.going && G.phase === 'play' && G.now > ACT.auto) pressAction(); // no one blows it: after a while the horn sounds by itself and the walls fall
  if (!ACT.on || !ACT.going) return; ACT.t += dt;
  $('#act').style.setProperty('--p', clamp(ACT.t / CFG.blowSeconds, 0, 1));
  if (ACT.t >= CFG.blowSeconds) { const f = ACT.done; hideAction(); $('#act').classList.remove('held'); f(); }
}
function showHint(text) { $('#hintText').textContent = text; $('#hint').classList.remove('off'); }
function hideHint() { $('#hint').classList.add('off'); }
// what the phone shows while the sound plays (the Dynamic Island, the lock screen): the red seal, not the browser's guess
if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') { try { navigator.mediaSession.metadata = new MediaMetadata({ title: document.title, artist: LANG === 'ko' ? '여호수아 6장' : 'Joshua 6', artwork: [192, 512].map((n) => ({ src: `/icons/icon-${n}.png?v=seal`, sizes: `${n}x${n}`, type: 'image/png' })) }); } catch (e) { /* not on this browser */ } }

// ── quality tiers ──────────────────────────────────────────────────────────
const QL = { tier: 'high', acc: 0, n: 0 };
function pickTier() { if (SET.quality === 'high' || SET.quality === 'low') return SET.quality; const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4; return COARSE && (mem <= 3 || cores <= 4) ? 'low' : 'high'; }
function applyQuality(tier) {
  QL.tier = tier; const hi = tier === 'high';
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, hi ? (COARSE ? 1.6 : 2) : 1.25));
  if (renderer.shadowMap.enabled !== hi) { renderer.shadowMap.enabled = hi; sun.castShadow = hi; scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); }); }
  for (const d of DENS) d.im.count = hi ? d.hi : d.lo;
  DUST.pts.geometry.setDrawRange(0, hi ? DUST.n : 190);
  if (COMP.some((c) => c.on)) showCompanions(false); if (PROC.on) showProcession(false);
  setPost(hi); if (SHD.ready) { SHD.halo.material.opacity = hi ? 0.4 : 0.58; shadowStatics(); }
  resize();
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 72 : 56; camera.updateProjectionMatrix(); postSize(); }
addEventListener('resize', resize);

// ── scene flow ─────────────────────────────────────────────────────────────
const SAVE = (() => { const s = qs.get('stage') ? { stage: Number(qs.get('stage')), fear: qs.get('fear'), day: Number(qs.get('day')) || 0, easy: qs.has('easy') } : load('jericho:save'); return s && s.stage >= 2 && s.stage <= 5 ? s : null; })();
function resumePlay() { G.phase = 'play'; if (AUTO.want && G.target) setAuto(true); }
function begin(mode) {
  startAudio(); const save = mode === 'resume' ? SAVE : null;
  AUTO.easy = save ? !!save.easy : mode === 'easy'; AUTO.want = AUTO.easy;
  $('#title').style.opacity = 0; setTimeout(() => { $('#title').hidden = true; }, 1100);
  $('#hud').hidden = false; $('#auto').hidden = false;
  LOOPS.fear = mkLoop('m_fear', 0.8, SND.music); LOOPS.steps = mkLoop('steps', 0, null, HERO.steps ? clamp((HERO.steps * HERO.stride * 60) / 165, 0.75, 1.15) : 1); /* the recording steps about 165 times a minute */ LOOPS.river = mkLoop('river', 0); LOOPS.fire = mkLoop('fire', 0);
  if (save) resumeAt(save); else { drop('jericho:save'); G.phase = 'intro'; G.intro = 0; cine(true); $('#skipHint').hidden = false; later(1.3, () => { if (G.phase === 'intro') say('intro', 6); }); }
  netConnect();
}
function skipIntro() { if (G.phase === 'intro' && G.intro > 0.7) G.intro = 99; }
function endIntro() {
  cine(false); $('#skipHint').hidden = true; G.phase = 'play'; setStage(1); setTarget({ x: 0, z: CFG.riverZ0 - 6 });
  if (AUTO.easy) later(1.4, () => { setAuto(true); say('gauto', 5); showHint(COARSE ? STR.hintEasyTouch : STR.hintEasyKeys); later(12, hideHint); });
  else { showHint(COARSE ? STR.hintTouch : STR.hintKeys); later(4.5, () => { if (!G.movedOnce && G.phase === 'play') say('guide', 5); }); }
  later(13, () => warpHint(1));
}
function sayFace() { // the line before the walls, and when it will have been said
  say('face', 7); const b = SND.buf && SND.buf['vo_face'], vo = VO_DIR !== null && SND.ctx && SET.voice && b; G.faceEnd = G.now + (vo ? b.duration : 5.5);
}
function onReach() {
  if (G.stage === 1) { say('crossed', 6); setStage(2); setTarget({ x: CFG.cx, z: CFG.cz + CFG.beaconR }); later(7.4, () => { if (G.stage === 2 && G.phase === 'play' && !G.faceEnd) sayFace(); }); }
  else if (G.stage === 2) { // let the line 'do not turn away, go near and face it' be heard to the end before the question (the auto walk often arrives sooner)
    setTarget(null); G.phase = 'cine'; dropInput(); if (!G.faceEnd) sayFace();
    const wait = Math.max(0.6, G.faceEnd - G.now + 0.8); later(wait, () => { G.phase = 'modal'; dropInput(); $('#choose').hidden = false; say('choose', 4); }); }
  else if (G.stage === 3) reachDay();
  else if (G.stage === 5) atCairn();
  else if (G.stage === 6) { const t = G.target; if (t && t.tourHub) { const o = TOUR.list[TOUR.i]; setTarget({ x: o.f.ax, z: o.f.az, r: 1.6, tourVia: o.g }); if (AUTO.want) setAuto(true); } else if (t && t.tourVia) { const o = TOUR.list[TOUR.i]; setTarget({ x: o.f.x, z: o.f.z, r: 1.1, tour: o.g }); if (AUTO.want) setAuto(true); } else if (t && t.tour) tourArrive(); else ending(); }
}
// ── straight to the light: for anyone who would rather not walk the whole way ──
const JUMP = { busy: false };
function hitLight(sx, sy) { // is this tap on the pillar of light the player follows?
  if (!G.target || !beacon.visible || G.phase !== 'play') return false;
  const t = G.target, by = beacon.position.y, pad = Math.max(42, Math.min(innerWidth, innerHeight) * 0.075); let best = Infinity;
  for (let i = 0; i <= 14; i++) {
    V1.set(t.x, by + 0.3 + i * 2.2, t.z).project(camera); if (V1.z > 1 || V1.z < -1) continue;
    best = Math.min(best, Math.hypot((V1.x * 0.5 + 0.5) * innerWidth - sx, (-V1.y * 0.5 + 0.5) * innerHeight - sy));
  }
  return best < pad;
}
function jumpToLight() {
  const t = G.target; if (JUMP.busy || G.paused || G.phase !== 'play' || !t || ACT.on) return false;
  const reach = t.r || CFG.reach; if (Math.hypot(t.x - P.x, t.z - P.z) < reach + 1.5) return false; // already there
  JUMP.busy = true; dropInput(); buzz(20); stat('빛으로 이동'); hideHint(); const fx = $('#warpFx'); fx.classList.add('on');
  setTimeout(() => {
    if (G.phase === 'play' && G.target === t && !G.paused) {
      const rg = ringGuide(), r = reach - 0.5; // stand just inside the ring, on the side the walk would have come from
      if (rg) { const a = Math.atan2(t.x - CFG.cx, t.z - CFG.cz) - Math.sign(rg.d) * (r / CFG.beaconR); P.x = CFG.cx + Math.sin(a) * CFG.beaconR; P.z = CFG.cz + Math.cos(a) * CFG.beaconR; }
      else { const dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz) || 1; P.x = t.x - (dx / d) * r; P.z = t.z - (dz / d) * r; }
      const ux = t.x - P.x, uz = t.z - P.z; P.heading = Math.atan2(ux, uz); CAM.yaw = Math.atan2(-ux, -uz); CAM.pitch = CFG.camPitch; input.lastLook = -9;
      P.y = groundY(P.x, P.z); P.step = 0; hero.position.set(P.x, P.y, P.z); hero.rotation.y = P.heading; TRAIL.length = 0; G.progT = G.now; G.progD = 1e9; G.jumps = (G.jumps || 0) + 1;
      if (COMP.some((c) => c.on)) showCompanions(true); if (PROC.on) showProcession(true);
    }
    fx.classList.remove('on'); JUMP.busy = false;
  }, 240);
  return true;
}
function warpHint(stage) { if (G.phase === 'play' && G.stage === stage && G.target && !G.jumps) { showHint(STR.hintWarp); later(9, hideHint); } } // the short cut, said once per stretch until it is used
function pickFear(f) {
  G.fear = f; netSend({ type: 'fear', value: f.id }); drawWord(f.label); $('#choose').hidden = true;
  G.day = 0; TRAIL.length = 0; hideProcession(); setStage(3); setLamps(); resumePlay(); setTarget(beaconPos(1)); say('march', 8); later(10, () => warpHint(3));
}
function reachDay() {
  G.day++; const d = G.day; netSend({ type: 'day', n: d }); setLamps(true); later(2.6, () => setLamps()); store('jericho:save', { stage: 3, fear: G.fear.id, day: d, easy: AUTO.easy });
  if (M.flower) FL.start[d - 1] = G.now + 0.5;
  setTarget(null); G.phase = 'beat'; dropInput(); drum(0.8); buzz(25);
  if (d === 7) {
    say('d7', 5); fade(LOOPS.fear, 0.1, 2.5);
    later(4.4, () => { setStage(4); resumePlay(); if (horn) { horn.visible = true; horn.position.set(P.x, P.y + 1.6, P.z - 1.5); } later(2.4, () => { if (G.stage === 4 && !G.collapsed) { showAction(startCollapse); say('blow', 6); } }); });
    return;
  }
  cine(true); $('#nightText').textContent = STR.dayNames[d - 1]; $('#night').classList.add('on'); play('chime', 0.45);
  later(0.6, () => say('d' + d, 4.4));
  later(3.7, () => $('#night').classList.remove('on'));
  if (d === 3) { // from the fourth day you do not walk alone: the armed men, the horns and the ark go before you, the people come behind
    later(3.75, () => { showCompanions(true); showProcession(true); }); // only once the third night has passed and the fourth day is named
    later(3.9, () => { G.ov = { yaw: P.heading + Math.PI + 0.42, pitch: 0.5, dist: 13.5, lookY: 2.6, back: CAM.yaw }; });
    later(7.7, () => { G.ov = { yaw: G.ov.back, pitch: CFG.camPitch, dist: CFG.camDist, lookY: 2 }; });
    later(9.0, () => { G.ov = null; cine(false); resumePlay(); setTarget(beaconPos(d + 1)); });
  } else if (d === 4) { // and looking back, they were there all along
    later(3.9, () => { G.ov = { yaw: P.heading, pitch: 0.2, dist: 8, lookY: 1.5, back: CAM.yaw }; });
    later(7.8, () => { G.ov = { yaw: G.ov.back, pitch: CFG.camPitch, dist: CFG.camDist, lookY: 2 }; });
    later(9.1, () => { G.ov = null; cine(false); resumePlay(); setTarget(beaconPos(d + 1)); });
  } else later(4.7, () => { cine(false); resumePlay(); setTarget(beaconPos(d + 1)); });
}
function openCity() { // what the fallen wall reveals
  if (M.house) M.house.visible = true; if (M.cairn) M.cairn.visible = true; if (HX.group) { HX.group.visible = true; COL.push(...HX.col); } for (const k of ['yardwall', 'tabun', 'hstair', 'hroof', 'hmat', 'hloom']) if (M[k]) M[k].visible = true; houseItems(); homeBuild();
  (WORLD.houseSpots || []).forEach(houseWalls); COL.push({ x: CFG.cx, z: CFG.cz, r: 1.45 });
}
function startCollapse() {
  if (G.collapsed) return; G.collapsed = true; G.phase = 'cine'; G.tCol = G.now; setTarget(null); dropInput(); cine(true); $('#goal').textContent = '';
  W.active = true; W.t = 0; GATE.t = 0; wordPlane.visible = false; G.shake = 1; startDust(); later(1.6, () => { WORLD.gateProps.visible = false; }); buzz([80, 40, 300, 60, 500]);
  if (!CALM) { G.slow = 0.4; later(0.55, () => { G.slow = 1; }); }
  const fl = $('#flash'); fl.style.transition = 'none'; fl.style.opacity = 0.7; requestAnimationFrame(() => requestAnimationFrame(() => { fl.style.transition = 'opacity 2.4s'; fl.style.opacity = 0; }));
  soundAlive(); cue('shofar', 0.9, 0.94); later(0.45, hostShout); cue('collapse', 1); /* the long blast of the seven horns, then the shout (Joshua 6:20) */ later(1.5, () => play('collapse', 0.9)); later(3.2, () => play('collapse', 0.55));
  G.hopeStart = G.now + 2; fade(LOOPS.fear, 0, 4); LOOPS.hope = mkLoop('m_hope', 0, SND.music); later(2.6, () => fade(LOOPS.hope, 0.85, 6));
  LOOPS.birds = mkLoop('birds', 0); later(7, () => fade(LOOPS.birds, 0.45, 5));
  for (let i = 0; i < RB.n; i++) RB.start[i] = G.now + 1.4 + R() * 2.8;
  for (let i = 17; i < FL.n; i++) FL.start[i] = G.now + 3.4 + R() * 6.5;
  G.cheer = true; later(8, () => { G.cheer = false; });
  G.ov = { yaw: Math.atan2(P.x - CFG.cx, P.z - CFG.cz), pitch: 0.17, dist: 26, lookY: 13.5 };
  later(5.6, () => { if (G.ov && G.phase === 'cine') G.ov = { yaw: G.ov.yaw, pitch: 0.2, dist: 13, lookY: 4.4 }; }); // as the dust settles, come back down to the people
  later(3.6, openCity); later(4, () => { play('chime', 0.6); if (horn) horn.visible = false; }); later(6.5, () => play('chime', 0.5)); later(8.5, flyBirds);
  later(3.2, () => say('fallen1', 4)); later(8, () => say('fallen2', 6));
  later(14, () => { G.ov = null; cine(false); setStage(5); resumePlay(); setTarget({ x: CFG.cx, z: CFG.cz + 2.15, r: 0.7 }); say('reflect', 7); });
}
function fastCollapse() { // resume after the fall: settle everything at once
  G.collapsed = true; wordPlane.visible = false; W.active = true; W.t = 0; GATE.t = 0; let guard = 0;
  while ((W.active || GATE.t < 2) && guard++ < 4000) updateWall(1 / 30);
  WORLD.gateDown = true;
  G.shake = 0; G.hope = 1; G.hopeStart = -100; WORLD.gateProps.visible = false; applyMood(1); openCity();
  for (let i = 0; i < RB.n; i++) RB.start[i] = -10; for (let i = 17; i < FL.n; i++) FL.start[i] = -10;
  if (WORLD.citadel) WORLD.citadel.visible = false;
  fade(LOOPS.fear, 0, 0.5); LOOPS.hope = mkLoop('m_hope', 0.85, SND.music); LOOPS.birds = mkLoop('birds', 0.45);
}
function resumeAt(s) {
  const st = clamp(s.stage | 0, 2, 5), f = FEARS.find((x) => x.id === s.fear) || FEARS[0], rp = (a) => NET.replay.push(a);
  NET.replay.length = 0; rp({ type: 'advance', to: 2 }); cine(false); G.phase = 'play'; G.movedOnce = true;
  if (st === 2) { P.x = 0; P.z = CFG.riverZ0 - 6; setStage(2, true); sceneCard(2); setTarget({ x: CFG.cx, z: CFG.cz + CFG.beaconR }); if (AUTO.want) setAuto(true); return; }
  G.fear = f; drawWord(f.label); rp({ type: 'fear', value: f.id }); rp({ type: 'advance', to: 3 });
  const day = st === 3 ? clamp(s.day | 0, 0, 6) : 7; G.day = day;
  for (let n = 1; n <= day; n++) { rp({ type: 'day', n }); if (M.flower) FL.start[n - 1] = -10; }
  const a1 = ((day % 7) * TAU) / 7 + (day === 7 ? TAU : 0), a0 = a1 - TAU / 7; TRAIL.length = 0;
  for (let i = 0; i <= 24; i++) { const a = a0 + ((a1 - a0) * i) / 24; TRAIL.push({ x: CFG.cx + Math.sin(a) * CFG.beaconR, z: CFG.cz + Math.cos(a) * CFG.beaconR }); }
  P.x = CFG.cx + Math.sin(a1) * CFG.beaconR; P.z = CFG.cz + Math.cos(a1) * CFG.beaconR; P.heading = a1 + Math.PI / 2; CAM.yaw = P.heading + Math.PI;
  if (day >= 3) showCompanions(true);
  if (st === 3) { setStage(3, true); sceneCard(3); setLamps(); setTarget(beaconPos(day + 1)); }
  else {
    rp({ type: 'advance', to: 4 }); P.heading = Math.PI; CAM.yaw = 0;
    if (st === 4) { setStage(4, true); sceneCard(4); fade(LOOPS.fear, 0.1, 1); if (horn) { horn.visible = true; horn.position.set(P.x, groundY(P.x, P.z) + 1.6, P.z - 1.5); } later(1.2, () => { showAction(startCollapse); say('blow', 6); }); }
    else { rp({ type: 'advance', to: 5 }); fastCollapse(); setStage(5, true); sceneCard(5); setTarget({ x: CFG.cx, z: CFG.cz + 2.15, r: 0.7 }); later(1.5, () => say('reflect', 7)); }
  }
  if (day >= 3) showProcession(true);
  if (AUTO.want) setAuto(true);
}
function atCairn() {
  setTarget(null); G.phase = 'cine'; dropInput(); cine(true); G.kneel = true; HERO.kneelGoal = HERO.kneelT;
  G.face = Math.atan2(CFG.cx - P.x, CFG.cz - P.z); G.ov = { yaw: G.face + Math.PI + 1.05, pitch: 0.4, dist: 4.4, lookY: 1.35 }; // from the right, so the stone, the pilgrim and the ark behind them all show
  say('cairn', 6); later(5, () => { G.phase = 'modal'; $('#write').hidden = false; });
}
function closeWrite(text) {
  G.note = (text || '').trim().slice(0, 60); if (G.note) netSend({ type: 'note' });
  $('#write').hidden = true; G.phase = 'cine'; { const st = WORLD.stone, B = HERO.bones || {}, f = new THREE.Vector3(P.x + Math.sin(G.face ?? P.heading) * 0.45, P.y + 0.7, P.z + Math.cos(G.face ?? P.heading) * 0.45); if (B.RightHand && B.LeftHand) { B.RightHand.getWorldPosition(V1); B.LeftHand.getWorldPosition(V2); f.copy(V1).add(V2).multiplyScalar(0.5); } st.userData.from = f; st.userData.knock = false; G.ov = { yaw: (G.face ?? P.heading) + Math.PI + 0.8, pitch: 0.3, dist: 5.4, lookY: 1.55, at: { x: CFG.cx, z: CFG.cz } }; /* stand back so both the hands and the top of the cairn are seen */ st.userData.glow = -99; st.position.copy(f); st.visible = true; st.userData.t = G.now; } play('chime', 0.7); buzz(30); /* the stone is in the pilgrim's hands; f.js carries it up onto the cairn */
  for (let i = 7; i < 17; i++) FL.start[i] = G.now + 0.7 + (i - 7) * 0.13;
  later(1.6, () => { HERO.kneelGoal = HERO.act.Kneel ? HERO.act.Kneel.getClip().duration : 0; });
  later(3.8, () => { G.kneel = false; setStage(6); drop('jericho:save'); const shot = snapshot(1080, 640); (document.fonts && document.fonts.load ? Promise.all([document.fonts.load('400 72px "JM"'), document.fonts.load('500 20px "Pretendard Variable"')]).catch(() => {}) : Promise.resolve()).then(() => { drawCard(shot); G.phase = 'modal'; $('#card').hidden = false; play('chime', 0.6); }); });
}
function hitStone(sx, sy) { // the stone you laid: tap it to hear it remembered
  const st = WORLD.stone; if (!st || !st.visible || (G.phase !== 'play' && G.phase !== 'beat') || Math.hypot(st.position.x - P.x, st.position.z - P.z) > 30) return false;
  V1.set(st.position.x, st.position.y + 0.2, st.position.z).project(camera); if (V1.z > 1) return false;
  return Math.hypot((V1.x * 0.5 + 0.5) * innerWidth - sx, (-V1.y * 0.5 + 0.5) * innerHeight - sy) < 60;
}
function tapStone() {
  const st = WORLD.stone; st.userData.glow = G.now; play('chime', 0.8); buzz([20, 30, 20]); stat('놓은 돌 탭');
  const ko = LANG === 'ko', verse = ko ? '“이 돌들이 영원한 기념이 되리라” — 여호수아 4:7' : '“These stones shall be for a memorial for ever” — Joshua 4:7';
  say(G.note ? (ko ? `이 돌이 당신의 마음을 기억합니다\n“${G.note}”` : `This stone remembers your heart\n“${G.note}”`) : verse, 6); if (G.note) later(6.2, () => say(verse, 5));
  for (let i = 7; i < 17; i++) FL.start[i] = Math.min(FL.start[i], G.now + (i - 7) * 0.08);
}
function stoneGlow(st) { // the light that rises from the stone when it is touched (and when it is first laid)
  const t = G.now - (st.userData.glow ?? -99); if (!st.userData.halo) { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: alphaTex(128, (u, v) => Math.pow(Math.max(0, 1 - Math.hypot(u, v)), 2.2)), color: 0xffd27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); h.visible = false; scene.add(h); st.userData.halo = h;
    const col = new THREE.Sprite(new THREE.SpriteMaterial({ map: alphaTex(64, (u, v) => Math.pow(Math.max(0, 1 - Math.abs(u)), 2) * Math.max(0, 1 - Math.abs(v)) ), color: 0xffe3a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); col.visible = false; scene.add(col); st.userData.col = col;
    const L = new THREE.PointLight(0xffc35a, 0, 9, 2); L.visible = false; scene.add(L); st.userData.lamp = L; }
  const h = st.userData.halo, col = st.userData.col, L = st.userData.lamp, on = t >= 0 && t < 4.5; h.visible = col.visible = L.visible = on; if (!on) return;
  const k = t < 0.3 ? t / 0.3 : Math.max(0, 1 - (t - 0.3) / 4.2), p = st.position;
  h.position.set(p.x, p.y + 0.3 + t * 0.15, p.z); h.scale.setScalar(2.2 + t * 1.1); h.material.opacity = k;
  col.position.set(p.x, p.y + 1.6 + t * 0.4, p.z); col.scale.set(0.9, 3.4 + t * 0.6, 1); col.material.opacity = k * 0.55; // a soft column of gold going up from it
  L.position.set(p.x, p.y + 0.6, p.z); L.intensity = k * 30;
  st.material.emissiveIntensity = Math.max(st.material.emissiveIntensity, 0.5 + k * 2.4);
}
function goOn() {
  $('#card').hidden = true; if (G.ended) return;
  cine(false); G.ov = null; resumePlay(); doorChip(true);
  if (AUTO.easy && !KIOSK.on && !TOUR.done) { tourStart(); return; } // the auto walk takes the pilgrim past each door before the sunrise
  setTarget({ x: CFG.cx, z: CFG.endZ }); say(KIOSK.on ? 'again' : (LANG === 'ko' ? '무너진 성을 둘러보세요.\n빛이 새는 다섯 문에 이야기가 있습니다.' : 'Look around the fallen city.\nFive glowing doors each hold a story.'), 7);
  if (!KIOSK.on) later(8, () => { if (G.stage === 6 && G.phase === 'play' && !G.ended) say(LANG === 'ko' ? '다 둘러보면, 해가 뜨는 쪽 빛기둥으로 걸어가세요.' : 'When you are ready, walk to the light where the sun rises.', 6); });
}
// ── the tour of the doors: in the auto walk, stop before each door a moment and offer it; a tap goes in, waiting walks on ──
const TOUR = { on: false, done: false, list: [], i: -1, t: null };
const TOUR_TXT = { ko: { go: '들어가 보기', pass: (n) => `${n}초 뒤 다음 문으로`, last: '이제 해가 뜨는 쪽으로 걸어갑니다.' }, en: { go: 'Go in', pass: (n) => `On to the next door in ${n}s`, last: 'Now we walk on toward the sunrise.' } };
function doorFront(game) { // where to stand before a game's door, a little outside the gate of light (so standing there does not go in)
  const spots = WORLD.houseSpots || [], k = game === 'race' ? RUN_DOORS[0] : (MG_DOORS.find(([, g]) => g === game) || [])[0], p = spots[k]; if (!p) return null;
  const d = runDoor(p), [x, z] = d.at(d.lx, d.hz + 2.4), [ax, az] = d.at(d.lx, d.hz + 6.5); return { x, z, ax, az, k, p, face: Math.atan2(p[0] - x, p[1] - z) }; // ax, az: out in the open square before the door, so the way there goes round the houses, not into them
}
function tourStart() {
  if (TOUR.on) return;
  const played = load('jericho:played') || {}, all = ['cord', 'stones', 'order', 'horn', 'race'].map((g) => ({ g, f: doorFront(g) })).filter((o) => o.f);
  let fresh = all.filter((o) => !played[o.g]); if (!fresh.length) fresh = all; // first the doors not yet visited
  const list = []; let at = { x: P.x, z: P.z };
  while (fresh.length) { fresh.sort((a, b) => Math.hypot(a.f.x - at.x, a.f.z - at.z) - Math.hypot(b.f.x - at.x, b.f.z - at.z)); const o = fresh.shift(); list.push(o); at = o.f; }
  Object.assign(TOUR, { on: true, list, i: -1 }); stat('문 둘러보기 시작');
  say(LANG === 'ko' ? '무너진 성의 다섯 문을 지나가 봅니다.\n들어가고 싶은 문 앞에서 눌러 주세요.' : 'We pass the five doors of the fallen city.\nTap to go in at any door you like.', 7);
  tourNext();
}
function tourNext() {
  tourInvite(null); if (!TOUR.on) return; TOUR.i++;
  const o = TOUR.list[TOUR.i];
  if (!o) { TOUR.on = false; TOUR.done = true; setTarget({ x: CFG.cx, z: CFG.endZ }); say((TOUR_TXT[LANG] || TOUR_TXT.en).last + '\n' + (STR.lines.again || ''), 7); if (AUTO.want) setAuto(true); return; }
  // a house standing across the straight way? go by the open square in front of the cairn first
  const segNear = (ax, az, bx, bz, px, pz) => { const ex = bx - ax, ez = bz - az, L = ex * ex + ez * ez || 1, u = clamp(((px - ax) * ex + (pz - az) * ez) / L, 0, 1); return Math.hypot(ax + ex * u - px, az + ez * u - pz); };
  const hub = { x: CFG.cx, z: CFG.cz + 6.5 }, blocked = (WORLD.houseSpots || []).some((h) => h !== o.f.p && segNear(P.x, P.z, o.f.ax, o.f.az, h[0], h[1]) < 5.2);
  if ((blocked || TOUR.i > 0) && Math.hypot(P.x - hub.x, P.z - hub.z) > 2.5) setTarget({ x: hub.x, z: hub.z, r: 1.8, tourHub: o.g }); else setTarget({ x: o.f.ax, z: o.f.az, r: 1.6, tourVia: o.g });
  if (AUTO.want) setAuto(true);
  TOUR.log = (TOUR.log || []).concat([[TOUR.i, o.g, Math.round(G.now)]]); const mine = TOUR.i; later(40, () => { if (TOUR.on && TOUR.i === mine && G.target && (G.target.tour === o.g || G.target.tourVia === o.g || G.target.tourHub === o.g) && !MG.on && !RUN.on) tourNext(); }); // a door that cannot be reached is passed by
}
// held up on the way to a door (a fallen block, a yard wall): try the open square first, and if that does not help either, walk on to the next door
function tourWatch() { // called every frame in game time
  if (G.now - (TOUR.wt || 0) < 0.5) return; TOUR.wt = G.now;
  const t = G.target; if (!TOUR.on || !t || !(t.tour || t.tourVia || t.tourHub) || G.phase !== 'play' || !AUTO.on || MG.on || RUN.on) { TOUR.w = null; return; }
  const w = TOUR.w; if (!w || w.t !== t) { TOUR.w = { t, x: P.x, z: P.z, at: G.now }; return; }
  if (Math.hypot(P.x - w.x, P.z - w.z) > 0.6) { w.x = P.x; w.z = P.z; w.at = G.now; return; }
  if (G.now - w.at < 3) return;
  const o = TOUR.list[TOUR.i]; TOUR.w = null;
  if (o && !t.tourHub && !o.hubTried) { o.hubTried = true; setTarget({ x: CFG.cx, z: CFG.cz + 6.5, r: 1.8, tourHub: o.g }); if (AUTO.want) setAuto(true); stat('문 둘러보기 우회:' + o.g); }
  else { stat('문 둘러보기 건너뜀:' + (o && o.g)); tourNext(); }
}
function tourArrive() {
  const o = TOUR.list[TOUR.i]; if (!o) return tourNext();
  TOUR.log = (TOUR.log || []).concat([['arr', TOUR.i, Math.round(G.now)]]); setTarget(null); P.heading = o.f.face; stat('문 앞:' + o.g); tourInvite(o.g);
}
function tourEnter(g) {
  tourInvite(null); G.fromTour = true; stat('문 둘러보기 입장:' + g);
  if (g === 'race') { const p = (WORLD.houseSpots || [])[RUN_DOORS[0]]; if (p) runEnter(p); } else { const d = MG_DOORS.find(([, q]) => q === g); mgEnter(g, d ? d[0] : -1); }
}
function tourInvite(g) { // a quiet card above the bottom buttons: the door's name, its verse, one button; it walks on by itself
  let el = $('#tourInv'); if (TOUR.timer) { clearInterval(TOUR.timer); TOUR.timer = null; }
  if (!g) { if (el) el.classList.remove('on'); return; }
  if (!el) { el = document.createElement('div'); el.id = 'tourInv'; document.body.append(el);
    const st = document.createElement('style'); st.textContent = '#tourInv{position:fixed;left:50%;bottom:calc(112px + var(--sab,0px));transform:translate(-50%,12px);z-index:40;display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 18px 12px;border-radius:18px;background:rgba(24,20,16,.62);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);color:var(--cream);opacity:0;pointer-events:none;transition:opacity .35s,transform .35s;min-width:220px;text-align:center}#tourInv.on{opacity:1;transform:translate(-50%,0);pointer-events:auto}#tourInv .t{font:400 18px/1.25 var(--serif)}#tourInv .r{font:600 10px/1 var(--sans);letter-spacing:.14em;color:var(--gold)}#tourInv .btn{margin-top:4px;padding:11px 22px;font-size:14px}#tourInv .n{font:400 11px/1.3 var(--sans);opacity:.6}'; document.head.append(st); }
  const T = TOUR_TXT[LANG] || TOUR_TXT.en, title = g === 'race' ? RS.title : MS()[g].title, ref = g === 'race' ? RS.ref : MS()[g].ref; let left = 7;
  el.innerHTML = `<div class="t"></div><div class="r"></div><button class="btn small" type="button"></button><div class="n"></div>`;
  el.querySelector('.t').textContent = title; el.querySelector('.r').textContent = ref; el.querySelector('.btn').textContent = T.go; el.querySelector('.n').textContent = T.pass(left);
  if (!jmHas(title)) el.querySelector('.t').style.fontFamily = SERIF_NO_JM;
  el.querySelector('.btn').addEventListener('click', () => tourEnter(g)); requestAnimationFrame(() => el.classList.add('on')); play('chime', 0.3);
  subsEl.classList.remove('on'); $('#subBand').classList.remove('on'); subsOff = G.now; // the card takes the place of the subtitle
  TOUR.timer = setInterval(() => { if (G.paused || G.phase !== 'play') return; left -= 1; el.querySelector('.n').textContent = T.pass(Math.max(0, left)); if (left <= 0) tourNext(); }, 1000);
}
// the door counter: a small chip under the menu while the fallen city can be walked; it opens the five doors
function doorChip(on) {
  let el = $('#doorChip'); const played = load('jericho:played') || {}, n = ['cord', 'stones', 'order', 'horn', 'race'].filter((g) => played[g]).length;
  if (!el) { el = document.createElement('button'); el.id = 'doorChip'; el.type = 'button'; document.body.append(el);
    const st = document.createElement('style'); st.textContent = '#doorChip{position:fixed;right:calc(14px + var(--sar,0px));top:calc(64px + var(--sat,0px));z-index:30;border:0;border-radius:999px;padding:8px 12px;background:rgba(24,20,16,.5);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);color:var(--cream);font:500 12px/1 var(--sans);letter-spacing:.02em;cursor:pointer}#doorChip b{color:var(--gold);font-weight:600;margin-left:4px}#doorChip[hidden]{display:none}'; document.head.append(st);
    el.addEventListener('click', () => { if (G.phase === 'play' && !MG.on && !RUN.on) { stat('문 칩'); if (TOUR.on) tourInvite(null); gamesPick(); } }); }
  el.innerHTML = `${LANG === 'ko' ? '다섯 문' : 'Doors'}<b>${n}/5</b>`; el.hidden = !on;
}
// the games of the fallen city in one list, so a pilgrim who walks by the auto walk (or cannot find the doors) can still play them
function gamesLabel() { return STR.games || ({ ko: '미니게임 하러 가기', ja: 'ミニゲームへ', zh: '去玩小游戏' }[LANG] || 'Play the mini-games'); }
const PICK_TXT = {
  ko: { cap: '무너진 성의 다섯 집', h: '어느 문으로 들어갈까요', back: '돌아가기', done: '다녀옴', sub: { cord: '지붕의 삼대, 창문의 붉은 줄', stones: '요단에서 가져온 열두 돌', order: '궤를 따라 행렬을 세우다', horn: '이레 동안, 나팔과 침묵', race: '길 위에서 거두며 달리다' } },
  en: { cap: 'Five houses of the fallen city', h: 'Which door will you enter?', back: 'Back', done: 'Visited', sub: { cord: 'Flax on the roof, a scarlet cord', stones: 'Twelve stones from the Jordan', order: 'Set the procession behind the ark', horn: 'Seven days of horns and silence', race: 'Run the road, gather as you go' } },
};
function markPlayed(g) { const d = load('jericho:played') || {}; d[g] = 1; store('jericho:played', d); }
function pickStyle() { if ($('#pickCss')) return; const st = document.createElement('style'); st.id = 'pickCss'; st.textContent = `
  #mgPick{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:calc(18px + var(--sat,0px)) 16px calc(14px + var(--sab,0px));background:radial-gradient(120% 75% at 50% 32%,rgba(74,52,28,.5),rgba(10,8,6,.93));-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);opacity:0;transition:opacity .35s ease}
  #mgPick.on{opacity:1}
  #mgPick .cap{font:600 11px/1 var(--sans);letter-spacing:.3em;color:var(--gold);opacity:.85}
  #mgPick h2{font:400 25px/1.3 var(--serif);color:var(--cream);margin:10px 0 16px;text-align:center;word-break:keep-all}
  #mgPick .doors{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;width:min(100%,400px)}
  #mgPick .door{--tint:rgba(255,214,140,.9);position:relative;border:0;margin:0;padding:18px 10px 14px;border-radius:50% 50% 16px 16px / 92px 92px 16px 16px;background:none;color:var(--cream);display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;overflow:visible;box-shadow:none;opacity:0;transform:translateY(16px);transition:transform .55s cubic-bezier(.2,.8,.2,1) calc(var(--i)*70ms),opacity .55s ease calc(var(--i)*70ms);-webkit-tap-highlight-color:transparent}
  #mgPick.on .door{opacity:1;transform:none}
  #mgPick .door:last-child:nth-child(odd){grid-column:1 / -1;justify-self:center;width:calc(50% - 6px)}
  #mgPick .door:active,#mgPick .door.go{transform:scale(.96)}
  #mgPick .door.go .glow{opacity:.95}
  #mgPick .glow{position:absolute;left:50%;top:36%;width:160%;aspect-ratio:1;transform:translate(-50%,-50%);background:radial-gradient(closest-side,var(--tint),rgba(0,0,0,0) 72%);opacity:.34;animation:pickGlow 3.4s ease-in-out infinite;animation-delay:calc(var(--i)*-0.7s);pointer-events:none;transition:opacity .2s}
  @keyframes pickGlow{50%{opacity:.56;transform:translate(-50%,-50%) scale(1.07)}}
  #mgPick .em{position:relative;height:86px;width:auto;max-width:84%;object-fit:contain;filter:drop-shadow(0 7px 10px rgba(0,0,0,.5));animation:pickFloat 4.2s ease-in-out infinite;animation-delay:calc(var(--i)*-0.8s)}
  @keyframes pickFloat{50%{transform:translateY(-4px)}}
  #mgPick .t{position:relative;font:400 17px/1.25 var(--serif);margin-top:6px;text-align:center;word-break:keep-all}
  #mgPick .s{position:relative;font:400 11.5px/1.4 var(--sans);opacity:.66;text-align:center;word-break:keep-all;min-height:2.8em}
  #mgPick .r{position:relative;font:600 9.5px/1 var(--sans);letter-spacing:.14em;color:var(--gold);opacity:.82}
  #mgPick .seal{position:absolute;right:10px;bottom:10px;width:22px;height:22px;border-radius:50%;background:#8e2219;color:#f6e7c8;font:700 11px/22px var(--sans);text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.4)}
  #mgPick .back{margin-top:14px;background:none;border:0;color:var(--cream);opacity:.72;font:500 14px/1 var(--sans);padding:12px 22px;cursor:pointer}
  @media (max-height:720px){#mgPick .em{height:64px}#mgPick h2{font-size:21px;margin:8px 0 12px}#mgPick .door{padding:14px 8px 10px;gap:3px}#mgPick .s{min-height:0}}
  @media (max-height:620px){#mgPick .s{display:none}}`; document.head.append(st); }
function gamesPick() { // the five doors of the fallen city, each under its own plaque as it hangs over the house: pick one and go in
  pickStyle(); const X = PICK_TXT[LANG] || PICK_TXT.en, played = load('jericho:played') || {};
  let box = $('#mgPick'); if (box) box.remove(); box = document.createElement('div'); box.id = 'mgPick'; box.setAttribute('role', 'dialog');
  const was = G.phase; G.phase = 'modal'; dropInput();
  const close = (fn) => { box.classList.remove('on'); setTimeout(() => box.remove(), 300); G.phase = was === 'modal' ? 'play' : was; removeEventListener('keydown', esc); if (fn) fn(); else if (TOUR.on && !G.target) setTimeout(() => { if (TOUR.on && !G.target && G.phase === 'play') tourNext(); }, 400); };
  const esc = (e) => { if (e.key === 'Escape') close(); }; addEventListener('keydown', esc);
  box.innerHTML = `<div class="cap">${X.cap}</div><h2>${X.h}</h2><div class="doors"></div><button class="back" type="button">${X.back}</button>`;
  const doors = box.querySelector('.doors'), hex = (n) => '#' + n.toString(16).padStart(6, '0');
  ['cord', 'stones', 'order', 'horn', 'race'].forEach((g, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'door'; b.style.setProperty('--i', i); const tint = (PORTAL_TINT[g] || [0xffd58a])[0]; b.style.setProperty('--tint', hex(tint) + 'e6');
    const title = g === 'race' ? RS.title : MS()[g].title, ref = g === 'race' ? RS.ref : MS()[g].ref;
    b.innerHTML = `<span class="glow"></span><img class="em" src="/assets/mg/em_${g}.webp?v=2" alt=""><span class="t">${title}</span><span class="s">${X.sub[g]}</span><span class="r">${ref}</span>${played[g] ? `<span class="seal" title="${X.done}">✓</span>` : ''}`;
    b.setAttribute('aria-label', title); if (!jmHas(title)) b.querySelector('.t').style.fontFamily = SERIF_NO_JM;
    b.addEventListener('click', () => { if (b.classList.contains('go')) return; b.classList.add('go'); buzz(10); try { play('chime', 0.35); } catch { /* quiet */ }
      setTimeout(() => close(() => { stat('메뉴 게임:' + g); G.fromPick = true; if (g === 'race') { const p = (WORLD.houseSpots || [])[RUN_DOORS[0]]; if (p) runEnter(p); } else { const d = MG_DOORS.find(([, q]) => q === g); mgEnter(g, d ? d[0] : -1); } }), 220); });
    doors.append(b); });
  box.querySelector('.back').addEventListener('click', () => close());
  document.body.append(box); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('on')));
}
function ending() {
  if (G.ended) return; G.ended = true; doorChip(false); tourInvite(null); TOUR.on = false; endIdleWatch(); setTarget(null); G.phase = 'end'; dropInput(); AUTO.want = false; setAuto(false);
  $('#fade').classList.add('on'); $('#roam').textContent = STR.close;
  later(2.9, () => { $('#endCredit').textContent = LANG === 'ko' ? '기획·디자인·개발 안지아 (Jia Ahn)' : 'Concept, design & development by Jia Ahn'; $('#end').hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => $('#end').classList.add('on'))); $('#hud').hidden = true; speak('ending'); fade(LOOPS.steps, 0, 0.5); G.frozen = true; });
}
function togglePause() {
  if (G.phase === 'title' || G.phase === 'end' || G.phase === 'modal') return;
  G.paused = !G.paused; if (G.paused) buildOptions(); $('#pause').hidden = !G.paused; dropInput(); hush(G.paused); if (!G.paused) soundAlive();
}

// ── message card ───────────────────────────────────────────────────────────
function snapshot(w, h) { // a still of this moment for the card
  const cam = new THREE.PerspectiveCamera(46, w / h, 0.3, 700), fx = Math.sin(G.face || Math.PI), fz = Math.cos(G.face || Math.PI);
  cam.position.set(P.x - fx * 7.5 + fz * 2.6, P.y + 2.3, P.z - fz * 7.5 - fx * 2.6); cam.lookAt(P.x + fx * 14, P.y + 2.6, P.z + fz * 14);
  const pr = renderer.getPixelRatio(), size = renderer.getSize(new THREE.Vector2()), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  try { renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.render(scene, cam); cv.getContext('2d').drawImage(renderer.domElement, 0, 0, w, h); } catch { /* card works without it */ }
  renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false); renderer.render(scene, camera); return cv;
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
const CARD_WIN = {
  ko: { anxiety: ['나의 여리고, 불안을 넘어', '평안으로'], loneliness: ['나의 여리고, 외로움을 넘어', '함께 걷습니다'], failure: ['나의 여리고, 실패를 넘어', '다시 일어섭니다'], tomorrow: ['나의 여리고, 막막한 내일을 넘어', '소망으로'] },
  en: { anxiety: ['My Jericho: beyond anxiety', 'Into peace'], loneliness: ['My Jericho: beyond loneliness', 'Walking together'], failure: ['My Jericho: beyond failure', 'Rising again'], tomorrow: ['My Jericho: beyond an unseen tomorrow', 'Into hope'] },
};
function drawCard(shot) {
  const cv = $('#cardCanvas'), c = cv.getContext('2d'), w = cv.width, h = cv.height, f = G.fear || FEARS[0];
  const serif = '"JM","Noto Serif KR","AppleMyungjo","Batang",serif', sans = '"Pretendard Variable","Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
  const spaced = (t, x, y, sp) => { const ws = [...t].map((ch) => c.measureText(ch).width), tot = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1); let cx = x - tot / 2; c.textAlign = 'left'; [...t].forEach((ch, i) => { c.fillText(ch, cx, y); cx += ws[i] + sp; }); c.textAlign = 'center'; };
  const TH = { // each fear its own card: paper, ink accent and a small sign from the land (anemone, olive, a bloom from the stones, the rising sun)
    anxiety: { a: '#eef0ea', b: '#dfe3d8', acc: '#6f7f4a', sign: 'olive' },
    loneliness: { a: '#f6ead8', b: '#ecd6b8', acc: '#a4642e', sign: 'lamp' },
    failure: { a: '#f5e6e0', b: '#e9d0c6', acc: '#a4433a', sign: 'stones' },
    tomorrow: { a: '#f7efd6', b: '#efdcae', acc: '#b07a14', sign: 'sun' },
  }[f.id] || { a: '#f4ecdc', b: '#eadfc8', acc: '#9a7b2f', sign: 'flower' };
  const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, TH.a); bg.addColorStop(1, TH.b); c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const gr = rng(7); for (let i = 0; i < 9000; i++) { c.fillStyle = gr() < 0.5 ? 'rgba(90,70,40,.035)' : 'rgba(255,255,255,.06)'; c.fillRect(gr() * w, gr() * h, 1.6, 1.6); } // paper tooth
  const PH = 640; if (shot) { const sh = shot.height * (w / shot.width); c.drawImage(shot, 0, 0, w, Math.max(PH, sh)); }
  else { const g0 = c.createLinearGradient(0, 0, 0, PH); g0.addColorStop(0, TH.b); g0.addColorStop(1, TH.a); c.fillStyle = g0; c.fillRect(0, 0, w, PH); }
  const fade = c.createLinearGradient(0, PH - 260, 0, PH + 2); { const k = new THREE.Color(TH.a), rgb = `${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)}`; fade.addColorStop(0, `rgba(${rgb},0)`); fade.addColorStop(0.7, `rgba(${rgb},.85)`); fade.addColorStop(1, TH.a); } c.fillStyle = fade; c.fillRect(0, PH - 260, w, 262);
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#3a3126'; c.font = `400 44px ${serif}`; c.fillText(STR.cardTitle.join(' '), w / 2, 712); // the title alone: no small sign, no second line in English
  const ov = (CARD_WIN[LANG] || {})[f.id]; // not the fear itself in large type, but what it is turned into: the wall named small above, the way through it large
  c.fillStyle = '#8a7f70'; c.font = `500 22px ${sans}`; spaced(ov ? ov[0] : STR.cardMine, w / 2, 790, 3);
  { const big = ov ? ov[1] : f.label, ff = jmHas(big) ? serif : SERIF_NO_JM; let fs = 128; c.font = `400 ${fs}px ${ff}`; while (fs > 72 && c.measureText(big).width > w - 160) { fs -= 6; c.font = `400 ${fs}px ${ff}`; } c.fillStyle = '#231d16'; c.fillText(big, w / 2, 920); }
  c.fillStyle = '#3a3126'; c.font = `400 36px ${jmHas(f.msg) ? serif : SERIF_NO_JM}`; let y = 1004; for (const ln of wrap(c, f.msg, w - 240)) { c.fillText(ln, w / 2, y); y += 56; }
  c.fillStyle = TH.acc; c.font = `500 21px ${sans}`; spaced(f.ref, w / 2, y + 2, 3); y += 56;
  if (G.note) { c.fillStyle = '#5a5045'; c.font = `400 27px ${sans}`; for (const ln of wrap(c, `“${G.note}”`, w - 260).slice(0, 2)) { c.fillText(ln, w / 2, y); y += 40; } }
  c.fillStyle = '#3a3126'; c.font = `400 25px ${serif}`; c.fillText(STR.cardCore, w / 2, h - 104);
  c.fillStyle = '#9a8f80'; c.font = `400 18px ${sans}`; spaced(LANG === 'ko' ? '기획·디자인·개발  안지아 (Jia Ahn)' : 'Concept, design & development  Jia Ahn', w / 2, h - 60, 1.5); // no team line on the card either
}
function saveCard() {
  $('#cardCanvas').toBlob(async (blob) => {
    if (!blob) return; const file = new File([blob], 'jericho-card.png', { type: 'image/png' });
    try { if (COARSE && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: document.title }); return; } } catch { /* fall through to download */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jericho-card.png'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}
// ── the race of faith: a one-minute run from a door in the fallen city (Hebrews 12:1–2) ──
// No lives and no game over: a fall is met by a companion's hand (Proverbs 24:16). The burdens you carry are laid down at the
// cairns by the road (Joshua 4), you gather the produce of the land (Joshua 5:11–12, Deuteronomy 8:8), and the last stretch
// runs into the sunrise faster, not slower (Isaiah 40:31).
const RUNSTR = {
  ko: { title: '믿음의 경주', verse: '“인내로써 우리 앞에 당한 경주를 경주하며\n믿음의 주요 또 온전하게 하시는 이인 예수를 바라보자”', ref: '히브리서 12:1–2', howT: '좌우로 밀어 길을 바꾸고, 눌러서 뛰어넘으세요. 공중에서 한 번 더 누르면 더 높이 뜁니다', howK: '← → 길 바꾸기 · 스페이스 뛰기 · 공중에서 한 번 더 누르면 더 높이', start: '달리기 시작', back: '돌아가기', again: '다시 달리기', left: '남은 길', drop: '무거운 짐을 내려놓았습니다', fell: (n) => `${n}이 손을 내밀어 일으켜 줍니다`, line: { priest: '괜찮아요. 함께 갑시다.', woman: '넘어져도 괜찮아요. 일어나요.', elder: '천천히, 다시 가면 됩니다.' }, horn: '나팔 소리 — 길이 열립니다', ark: '언약궤가 앞서 갑니다 — 거리를 두고 따르세요 (수 3:3–4)', gear: '챙긴 채비', done: '해가 떠오릅니다', burdens: '내려놓은 짐', ran: '함께 달린 사람', fruit: '거둔 열매', nobody: '홀로 끝까지', names: { priest: '제사장', woman: '여인', elder: '노인' }, door: '문 안에서 빛이 새어 나옵니다' },
  en: { title: 'The Race of Faith', verse: '“Let us run with endurance the race that is set before us,\nlooking unto Jesus, the author and finisher of our faith”', ref: 'Hebrews 12:1–2', howT: 'Swipe to change path, tap to leap — tap again in the air to leap higher', howK: '← → change path · Space leap · press again in the air to leap higher', start: 'Start running', back: 'Go back', again: 'Run again', left: 'To go', drop: 'You laid a burden down', fell: (n) => `The ${n} reaches out a hand and lifts you up`, line: { priest: 'It is all right. We go together.', woman: 'You fell — that is all right. Get up.', elder: 'Slowly now. Just go on again.' }, horn: 'The horn sounds — the way opens', ark: 'The ark goes before you: follow at a distance (Josh 3:3–4)', gear: 'Gear found', done: 'The sun is rising', burdens: 'Burdens laid down', ran: 'Ran with you', fruit: 'Fruit gathered', nobody: 'Alone to the end', names: { priest: 'priest', woman: 'woman', elder: 'elder' }, door: 'Light spills from the doorway' },
};
const RS = RUNSTR[LANG] || RUNSTR.en;
const RUN = { on: false, scene: null, built: false, LEN: 520, lanes: [-1.9, 0, 1.9] };
const RUN_FRUIT = ['barley', 'fig', 'lamb', 'pomegranate', 'milk', 'date', 'rug', 'grapes', 'cheese', 'olive', 'lamp', 'honey', 'yogurt', 'bread']; // the produce of the land (Deuteronomy 8:8, Joshua 5:11–12, Numbers 13:23) and the good things of a home: lamb, milk, cheese, curds, a rug, a lamp with incense
const RUN_GEAR = ['sandals', 'spear', 'shield', 'waterskin', 'staff', 'sling'], RUN_PICK = new Set(RUN_FRUIT.concat(RUN_GEAR)); // what a people on the march carried: sandals (Deuteronomy 29:5), a javelin (Joshua 8:18), a hide shield, a waterskin, a staff (Exodus 12:11), a sling (Judges 20:16)
const GEAR_TXT = { ko: { sandals: '신 — 광야 사십 년에도 해어지지 않았습니다 (신 29:5)', spear: '단창 (수 8:18)', shield: '소가죽 방패', waterskin: '가죽 부대 — 길 위의 물', staff: '손에 든 지팡이 (출 12:11)', sling: '물매와 돌 (삿 20:16)' }, en: { sandals: 'Sandals that did not wear out in forty years (Deut 29:5)', spear: 'A javelin (Josh 8:18)', shield: 'An ox-hide shield', waterskin: 'A waterskin for the road', staff: 'A staff in the hand (Ex 12:11)', sling: 'A sling and stones (Judg 20:16)' } };
const RUN_SIZE = { sandals: 0.62, spear: 1.2, shield: 0.8, waterskin: 0.68, staff: 1.2, sling: 0.72, ark: 2.3, barley: 0.78, fig: 0.58, pomegranate: 0.5, date: 0.55, grapes: 0.7, olive: 0.5, honey: 0.6, bread: 0.68, rug: 0.85, lamp: 0.62, lamb: 0.74, milk: 0.66, cheese: 0.55, yogurt: 0.52, horn: 1.1 };
const RT = { // the road's line: it bends left and right and rises and falls, flat for the first few strides
  e: (z) => { const t = Math.min(1, Math.max(0, -z / 45)); return t * t * (3 - 2 * t); },
  x: (z) => RT.e(z) * (7.5 * Math.sin(-z * 0.0105) + 3.2 * Math.sin(-z * 0.028 + 0.9) * Math.sin(-z * 0.006)),
  y: (z) => RT.e(z) * (2.6 * Math.sin(-z * 0.016) + 1.1 * Math.sin(-z * 0.041 + 1.4) * Math.min(1, -z / 120)),
  h: (x, z) => { const d = Math.abs(x - RT.x(z)), k = Math.max(0, d - 5.2); return RT.y(z) + Math.min(7, 0.035 * Math.pow(k, 1.45)) * (0.75 + 0.25 * Math.sin(x * 0.09 + z * 0.05)); },
  yaw: (z) => Math.atan2(-(RT.x(z - 0.5) - RT.x(z + 0.5)), 1) + Math.PI, // facing down the road
};
const RUN_DOORS = [1]; // the house whose door opens onto the road (one door: the race is one game)
function runDoor(p) { const H = HOUSE_H * p[3], c = Math.cos(p[2]), s = Math.sin(p[2]), lx = 0.265 * H, hz = 0.51 * H; return { H, c, s, lx, hz, at: (x, z) => [p[0] + x * c + z * s, p[1] - x * s + z * c] }; }
function runBuild() {
  if (RUN.built) return; RUN.built = true;
  const S = (RUN.scene = new THREE.Scene()); S.background = new THREE.Color(0x6f7f9a); S.fog = new THREE.Fog(0x6f7f9a, 26, 150);
  RUN.hemi = new THREE.HemisphereLight(0xdfe6f0, 0x8a6f4c, 0.9); S.add(RUN.hemi);
  RUN.sun = new THREE.DirectionalLight(0xffe2b0, 1.2); RUN.sun.position.set(-20, 30, -60); S.add(RUN.sun); S.add(RUN.sun.target);
  const L = RUN.LEN + 200, Z0 = 60, rnd = (() => { let a = 1234567; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  { // the land: rolling with the road, which runs along the low ground between gentle dunes
    const g = new THREE.PlaneGeometry(240, L, 96, Math.round(L / 3)).rotateX(-Math.PI / 2); g.translate(0, 0, Z0 - L / 2); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, RT.h(p.getX(i), p.getZ(i))); g.computeVertexNormals();
    S.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex('sand', [36, 170]), color: 0xe2cfa8, roughness: 1 })));
  }
  { // a trodden earth road, not a strip: a little browner and smoother than the sand, its edges wandering and fading into it; it bends and climbs
    const W = 64, H = 512, a = new Uint8Array(W * H * 4), n1 = (v) => Math.sin(v * 0.11) * 0.5 + Math.sin(v * 0.037 + 1.7) * 0.35 + Math.sin(v * 0.23 + 0.4) * 0.15;
    for (let y = 0; y < H; y++) { const e = 0.36 + n1(y) * 0.06, e2 = 0.36 + n1(y + 997) * 0.06; for (let x = 0; x < W; x++) { const u = x / (W - 1), d = u < 0.5 ? (0.5 - u) / e : (u - 0.5) / e2, k = Math.max(0, Math.min(1, (1.25 - d) / 0.55)), v = Math.round(255 * k * k * (3 - 2 * k) * 0.78); const o = (y * W + x) * 4; a[o] = a[o + 1] = a[o + 2] = v; a[o + 3] = 255; } }
    const am = new THREE.DataTexture(a, W, H); am.wrapT = THREE.RepeatWrapping; am.repeat.set(1, 6); am.needsUpdate = true;
    const pos = [], uv = [], idx = [], COLS = 7, step = 1.5; let n = 0;
    for (let z = Z0; z > -L + Z0; z -= step, n++) { const c = RT.x(z); for (let k = 0; k < COLS; k++) { const u = k / (COLS - 1), x = c + (u - 0.5) * 9.5; pos.push(x, RT.h(x, z) + 0.04, z); uv.push(u, (Z0 - z) / L); } if (n) for (let k = 0; k < COLS - 1; k++) { const a0 = (n - 1) * COLS + k, b0 = n * COLS + k; idx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0); /* wound to face up */ } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    S.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex('sand', [1.4, 170]), color: 0xcdb08a, roughness: 1, alphaMap: am, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })));
  }
  const side = (im, n, x0, x1, sc0, sc1, y = 0, z0 = Z0 - 20, z1 = -RUN.LEN - 120, mat) => { if (!im) return; const m = new THREE.InstancedMesh(im.geometry, mat || im.material, n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { const sg = rnd() < 0.5 ? -1 : 1, z = z0 + rnd() * (z1 - z0), x = RT.x(z) + sg * (x0 + rnd() * (x1 - x0)); d.position.set(x, RT.h(x, z) + y, z); d.rotation.set(0, rnd() * TAU, 0); d.scale.setScalar(sc0 + rnd() * (sc1 - sc0)); d.updateMatrix(); m.setMatrixAt(i, d.matrix); } m.castShadow = false; S.add(m); return m; };
  side(M.palm, 54, 7, 34, 0.8, 1.3, -1.6); side(M.acacia, 36, 8, 40, 0.7, 1.2); side(M.rock, 70, 5, 30, 0.4, 1.4, -0.15);
  if (M.grass) { const gm = M.grass.material.clone(); gm.color.setRGB(1.25, 1.02, 0.62); side(M.grass, 1400, 4.6, 26, 0.8, 1.3, 0, -150, -360, gm); side(M.grass, 500, 5, 30, 0.7, 1.1, 0, Z0 - 20, -RUN.LEN - 80); } // the ripe barley of Gilgal (Joshua 5:10–12), and dry grass elsewhere
  if (M.shrub) side(M.shrub, 70, 5, 34, 0.6, 1.3); if (M.shrub2) side(M.shrub2, 40, 6, 34, 0.6, 1.2); if (M.shrub3) side(M.shrub3, 60, 5, 34, 0.6, 1.4);
  { // the rising sun: a soft disc drawn without canvas gradients, so it neither bands nor speckles
    const N = 256, a = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = Math.hypot(x - N / 2 + 0.5, y - N / 2 + 0.5) / (N / 2), core = Math.max(0, 1 - r / 0.18), halo = Math.max(0, 1 - r), v = Math.min(1, core * 1.4 + Math.pow(halo, 2.4) * 0.8), o = (y * N + x) * 4; a[o] = a[o + 1] = a[o + 2] = 255; a[o + 3] = Math.max(0, Math.min(255, Math.round(v * 255 + (Math.random() - 0.5) * 2.2))); }
    const t = new THREE.DataTexture(a, N, N); t.needsUpdate = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter;
    RUN.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, color: 0xffdca0, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, fog: false })); RUN.sunDisc.scale.set(150, 150, 1); RUN.sunDisc.renderOrder = 30; S.add(RUN.sunDisc); // the glare of the risen sun, over the land and the runners
  }
  { // the sky: from the colour of the horizon up to the colour overhead, with the sun drawn in it, so that the land hides the sun until it rises at the end of the road
    RUN.sky = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { hor: { value: new THREE.Color(0x7c869c) }, zen: { value: new THREE.Color(0x3f4c69) }, glow: { value: new THREE.Color(0xffd29a) }, sun: { value: new THREE.Vector3(0, 0, -1) }, amt: { value: 0.2 } },
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 hor, zen, glow, sun; uniform float amt; varying vec3 vD;
        void main() { vec3 d = normalize(vD); vec3 c = mix(hor, zen, pow(clamp(d.y, 0.0, 1.0), 0.5));
          float s = max(dot(d, sun), 0.0), up = smoothstep(-0.03, 0.06, d.y);
          c += glow * (pow(s, 5.0) * 0.26 + pow(s, 40.0) * 0.36 + pow(s, 420.0) * 0.3) * amt * (0.3 + 0.7 * up);
          c = mix(c, vec3(1.0, 0.975, 0.88), smoothstep(0.99955, 0.99975, s) * smoothstep(-0.006, 0.004, d.y));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }` }));
    RUN.sky.renderOrder = -20; RUN.sky.frustumCulled = false; S.add(RUN.sky);
  }
  RUN.icons = {};
  for (const k of RUN_FRUIT.concat(RUN_GEAR, 'horn', 'ark')) { const t = texLoader.load(`/assets/run/${k}.png`); t.colorSpace = THREE.SRGBColorSpace; RUN.icons[k] = t; } // the produce of the land and the horn, made with Higgsfield
  RUN.ui = document.createElement('div'); RUN.ui.id = 'runHud'; RUN.ui.innerHTML = '<div class="rb"></div><div class="rl"></div><div class="rf"></div><div class="rm"></div><button class="gback" type="button"></button>'; document.body.append(RUN.ui); { const b = RUN.ui.querySelector('.gback'); b.textContent = '‹ ' + RS.back; b.addEventListener('click', (e) => { e.stopPropagation(); stat('런게임 중간에 나감'); runExit(); }); }
  RUN.panel = document.createElement('div'); RUN.panel.id = 'runPanel'; RUN.panel.className = 'modal'; RUN.panel.hidden = true; RUN.panel.innerHTML = '<div class="panel"></div>'; document.body.append(RUN.panel);
  addEventListener('keydown', (e) => { if (!RUN.on) return; e.stopImmediatePropagation(); if (RUN.mode !== 'go') return; if (e.code === 'ArrowLeft' || e.code === 'KeyA') runLane(-1); else if (e.code === 'ArrowRight' || e.code === 'KeyD') runLane(1); else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { if (!e.repeat) runJump(); e.preventDefault(); } }, true);
  addEventListener('keyup', (e) => { if (RUN.on) e.stopImmediatePropagation(); }, true);
  addEventListener('pointerdown', (e) => { if (!RUN.on || e.target.closest('#runPanel')) return; e.stopImmediatePropagation(); RUN.px = e.clientX; RUN.py = e.clientY; RUN.pt = performance.now(); RUN.swiped = false; }, true);
  addEventListener('pointermove', (e) => { if (!RUN.on || RUN.px == null || RUN.mode !== 'go') return; e.stopImmediatePropagation(); const dx = e.clientX - RUN.px; if (!RUN.swiped && Math.abs(dx) > 34) { RUN.swiped = true; runLane(dx > 0 ? 1 : -1); } }, true);
  addEventListener('pointerup', (e) => { if (!RUN.on || e.target.closest('#runPanel')) return; e.stopImmediatePropagation(); if (RUN.mode === 'go' && !RUN.swiped && RUN.px != null) runJump(); RUN.px = null; }, true);
}
function runCourse() { // the same road for everyone: stones and low walls to leap, thorns and a crossing flock to step round, the produce of the land along the way, three cairns and the horn
  for (const o of RUN.objs || []) RUN.scene.remove(o.m); RUN.objs = [];
  const mesh = (im, fb) => new THREE.Mesh(im ? im.geometry : fb, im ? im.material : new THREE.MeshStandardMaterial({ color: 0x9a8a72 }));
  const add = (type, lane, z, h = 1.05) => {
    let m;
    if (type === 'stone') { m = mesh(M.rock, new THREE.DodecahedronGeometry(0.5)); m.scale.set(0.42, 0.36, 0.42); }
    else if (type === 'wall') { m = mesh(M.yardwall, new THREE.BoxGeometry(3, 1.2, 0.45)); m.scale.set(0.52, 0.5, 0.7); }
    else if (type === 'thorn') { m = mesh(M.acacia, new THREE.ConeGeometry(0.6, 1.4, 6)); m.scale.set(0.26, 0.26, 0.26); }
    else if (type === 'sheep' || type === 'goat') { m = mesh(M[type], new THREE.BoxGeometry(0.6, 0.7, 1)); m.scale.setScalar(1.05); }
    else if (type === 'cairn') { m = mesh(M.cairn, new THREE.ConeGeometry(0.8, 1.2, 7)); m.scale.setScalar(0.85); }
    else { m = new THREE.Sprite(new THREE.SpriteMaterial({ map: RUN.icons[type], transparent: true, alphaTest: 0.25, fog: false })); m.scale.setScalar(RUN_SIZE[type] || 0.6); } // no haze over the produce: always clear to see
    const lx = type === 'cairn' ? 4.3 * (lane < 1 ? -1 : 1) : RUN.lanes[lane], o = { type, lane, z, lx, h: m.isSprite ? h : 0, m, done: false, ph: (z * 3.1) % TAU };
    if (m.isMesh) m.rotation.y = type === 'wall' ? RT.yaw(z) : (z * 7.3) % TAU;
    RUN.scene.add(m); RUN.objs.push(o); runPlace(o);
  };
  let z = -24, i = 0;
  while (z > -RUN.LEN + 20) {
    const sec = -z < 170 ? 0 : -z < 350 ? 1 : 2, gap = sec === 0 ? 15 : sec === 1 ? 12 : 13, k = i % 9, lane = (i * 5 + Math.floor(i / 3)) % 3, f0 = (i * 3) % RUN_FRUIT.length, other = (lane + 1 + (i % 2)) % 3;
    if (sec >= 1 && (k === 3 || k === 7)) { const kind = k === 3 ? 'sheep' : 'goat'; add(kind, lane, z); add(kind, (lane + 1) % 3, z - 1.4); }
    else if (k === 1 || k === 6) { add('stone', lane, z); const hi = k === 6 || (k === 1 && i % 3 === 0); add(RUN_FRUIT[f0 % RUN_FRUIT.length], lane, z, hi ? 3.15 : 1.9); } // one gift over the stone: leap for it (tap twice in the air for the high ones)
    else if (k === 4 || k === 8) { add('wall', lane, z); if (i % 2 === 0) add(RUN_GEAR[(i >> 1) % RUN_GEAR.length], lane, z - 0.6, 3.25); } // high over the wall: only a second leap in the air reaches it
    else if (k === 2 || k === 5) add('thorn', lane, z);
    else add('stone', lane, z);
    if (i % 3 !== 2) { const n = sec === 0 ? 2 : 3; for (let f = 0; f < n; f++) add(f === 1 && i % 4 === 1 ? RUN_GEAR[((i >> 2) + 3) % RUN_GEAR.length] : RUN_FRUIT[(f0 + 3 + f) % RUN_FRUIT.length], other, z - 4 - f * 3.4); }
    z -= gap; i++;
  }
  for (const cz of [-120, -280, -430]) add('cairn', (cz / -10) % 2 ? 0 : 2, cz);
  add('horn', 1, -395); add('ark', 1, -215, 1.55); add('ark', 1, -462, 1.55); // the ark goes ahead twice: followed at a distance, never touched (Joshua 3:3–4)
  RUN.objs.sort((a, b) => b.z - a.z);
}
function runPlace(o) { const x = RT.x(o.z) + o.lx, y = RT.h(x, o.z); o.m.position.set(x, y + (o.type === 'stone' ? -0.05 : o.h), o.z); }
function runHud() {
  const u = RUN.ui, ko = LANG === 'ko'; // one quiet card: the burdens still carried, and the produce gathered with its own picture
  u.querySelector('.rb').innerHTML = `<span>${ko ? '짐' : 'Burdens'}</span>` + [0, 1, 2].map((i) => `<i class="${i < RUN.burden ? 'on' : ''}"></i>`).join('');
  u.querySelector('.rl').textContent = `${RS.left} ${Math.max(0, Math.round(RUN.LEN + RUN.z))} m`;
  const rf = u.querySelector('.rf'), tot = RUN.fruit + RUN.gear; if (tot !== rf.n) { rf.n = tot; rf.innerHTML = `<img src="/assets/run/fig.png" alt=""><b>${tot}</b><span>${ko ? '거둔 것' : 'gathered'}</span>`; rf.classList.remove('pop'); void rf.offsetWidth; if (tot) rf.classList.add('pop'); }
}
function runToast(t, sec = 2.4) { const m = RUN.ui.querySelector('.rm'); m.textContent = t; m.classList.add('on'); clearTimeout(RUN.tt); RUN.tt = setTimeout(() => m.classList.remove('on'), sec * 1000); }
function runPanel(html, buttons) {
  const p = RUN.panel.querySelector('.panel'); p.innerHTML = html; const row = document.createElement('div'); row.className = 'row';
  for (const [label, fn, ghost] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small' + (ghost ? ' ghost' : ''); b.textContent = label; b.addEventListener('click', fn); row.append(b); }
  p.append(row); RUN.panel.classList.toggle('res', RUN.mode === 'end'); RUN.panel.hidden = false;
}
function runEnter(door) { // through the doorway: the intro card, every time
  runBuild(); RUN.on = true; RUN.door = door; RUN.mode = 'intro'; G.phase = 'run'; dropInput(); if (AUTO.on) setAuto(false, true); stat('런게임 입장');
  document.body.classList.add('running'); RUN.ui.hidden = true; runReset(); runCamera(0);
  runPanel(`<small class="rcap">${RS.ref}</small><h2>${RS.title}</h2><p class="rverse">${RS.verse.replace('\n', '<br>')}</p><p>${COARSE ? RS.howT : RS.howK}</p>`, [[RS.back, runExit, true], [RS.start, runGo]]);
}
function runReset() {
  RUN.scene.add(hero); for (const c of COMP) if (c.holder) { RUN.scene.add(c.holder); c.holder.visible = false; c.run = false; }
  Object.assign(RUN, { z: 6, x: 0, lane: 1, jh: 0, jv: 0, sp: 0, burden: 3, fruit: 0, gear: 0, got: {}, ark: null, falls: 0, fallT: 0, safe: 0, helpers: [], t: 0, hornT: 0, endT: 0, cy: undefined });
  runCourse(); runHud(); P.jh = 0; P.jv = 0; HERO.kneelGoal = 0; hero.rotation.set(0, RT.yaw(RUN.z), 0); hero.position.set(RT.x(RUN.z), RT.y(RUN.z), RUN.z);
}
function runGo() { (ST.race ||= { plays: 0, done: 0, best: 0, fruit: 0, burdens: 0, falls: 0, sec: 0 }).plays++; RUN.panel.hidden = true; RUN.ui.hidden = false; RUN.mode = 'go'; stat('런게임 시작'); play('chime', 0.4); }
function runLane(d) { if (RUN.fallT > 0) return; const l = clamp(RUN.lane + d, 0, 2); if (l !== RUN.lane) { RUN.lane = l; buzz(6); } }
function runJump() { // tap once to leap; tap again in the air to leap once more, higher
  if (RUN.fallT > 0) return; if (RUN.jh <= 0.02) { RUN.jv = 5.5; /* a leap of about a metre */ RUN.dbl = false; buzz(10); sfxJump(false); } else if (!RUN.dbl) { RUN.dbl = true; RUN.jv = Math.sqrt(32 * Math.max(0.3, 1.8 - RUN.jh)); /* the second leap always tops out at the same height, whether it comes at once or at the top of the first */ buzz([8, 20, 12]); sfxJump(true); stat('런게임 두 번 뛰기'); }
}
function runJoin(role) { const c = COMP.find((q) => q.role === role); if (!c || c.run) return; c.run = true; c.holder.visible = true; c.rx = RUN.x + (RUN.helpers.length % 2 ? 1.5 : -1.5); c.rz = RUN.z + 1.2; RUN.helpers.push(role); }
function runUpdate(dt) {
  G.now += dt; for (let i = timers.length - 1; i >= 0; i--) if (timers[i].t <= G.now) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  const go = RUN.mode === 'go', end = RUN.mode === 'end';
  if (go) {
    RUN.t += dt; RUN.safe = Math.max(0, RUN.safe - dt);
    const sec = -RUN.z < 170 ? 0 : -RUN.z < 350 ? 1 : 2, want = RUN.fallT > 0 ? 0 : 7.2 + (3 - RUN.burden) * 0.75 + (sec === 2 ? 1.3 : 0);
    RUN.sp = damp(RUN.sp, want, RUN.fallT > 0 ? 9 : 2.2, dt); RUN.z -= RUN.sp * dt;
    if (RUN.fallT > 0) { RUN.fallT -= dt; if (RUN.fallT < 0.9) HERO.kneelGoal = 0; }
    if (RUN.jv || RUN.jh > 0) { RUN.jv -= 16 * dt; RUN.jh += RUN.jv * dt; if (RUN.jh <= 0) { RUN.jh = 0; RUN.jv = 0; RUN.dbl = false; } }
    for (const o of RUN.objs) {
      if (o.type === 'ark') { if (!o.done && !RUN.ark && o.z > RUN.z - 10) { RUN.ark = o; o.lead = 6.5; runToast(RS.ark, 3.6); play('chime', 0.55); buzz(12); stat('런게임 언약궤'); } continue; }
      if (o.done || o.z < RUN.z - 3) continue; if (o.z > RUN.z + 2) { o.done = true; continue; }
      const dz = Math.abs(o.z - RUN.z), same = Math.abs(o.lx - RUN.x) < 0.85;
      if (o.type === 'cairn') { if (o.z >= RUN.z) { o.done = true; if (RUN.burden > 0) { RUN.burden--; runToast(RS.drop); play('chime', 0.55); stat('런게임 짐 내려놓음'); } } continue; }
      if (dz > (o.h > 3 ? 1.4 : 0.8) || !same) continue;
      if (RUN_PICK.has(o.type)) { if (RUN.jh + 1.75 < o.h - 0.1) continue; /* taken when the head reaches it */ o.done = true; o.m.visible = false; sfxPick(); if (RUN_GEAR.includes(o.type)) { RUN.gear++; if (!RUN.got[o.type]) { RUN.got[o.type] = 1; runToast((GEAR_TXT[LANG] || GEAR_TXT.en)[o.type], 2.2); } } else RUN.fruit++; continue; }
      if (o.type === 'horn') { o.done = true; o.m.visible = false; RUN.hornT = 4; runToast(RS.horn, 3); cue('shofar', 0.8); stat('런게임 나팔'); for (const q of RUN.objs) if (!q.done && q.z < RUN.z && q.z > RUN.z - 48 && ['stone', 'wall', 'thorn', 'sheep', 'goat'].includes(q.type)) { q.done = true; q.m.visible = false; } continue; }
      if ((o.type === 'stone' && RUN.jh > 0.45) || (o.type === 'wall' && RUN.jh > 0.5)) continue;
      if (RUN.safe > 0 || RUN.fallT > 0) continue;
      o.done = true; RUN.falls++; RUN.fallT = 1.7; RUN.safe = 3; HERO.kneelGoal = HERO.kneelT; buzz([30, 30, 80]); stat('런게임 넘어짐');
      const role = ['priest', 'woman', 'elder'][(RUN.falls - 1) % 3]; runJoin(role); runToast(RS.fell(RS.names[role]) + ' — “' + RS.line[role] + '”', 3.2);
    }
    if (RUN.ark) { const a = RUN.ark; a.lead -= dt; a.z = RUN.z - 9.5; a.lx = damp(a.lx, 0, 3, dt); RUN.safe = Math.max(RUN.safe, 0.4); a.m.material.opacity = clamp(a.lead / 0.9, 0, 1); for (const q of RUN.objs) if (!q.done && q.z < RUN.z && q.z > RUN.z - 17 && ['stone', 'wall', 'thorn', 'sheep', 'goat'].includes(q.type)) { q.done = true; q.m.visible = false; } if (a.lead <= 0) { a.done = true; a.m.visible = false; RUN.ark = null; } } // while the ark leads, the road before you is clear
    if (sec === 2) for (const r of ['priest', 'woman', 'elder']) runJoin(r); // the last stretch: everyone runs together
    if (RUN.z < -RUN.LEN) { RUN.mode = 'end'; RUN.endT = 0; runToast(RS.done, 4.2); cue('shofar', 0.6); play('chime', 0.5); stat('런게임 완주'); later(5, runResult); }
    runHud();
  } else if (end) { RUN.endT += dt; RUN.sp = damp(RUN.sp, 0, 1.6, dt); RUN.z -= RUN.sp * dt; }
  RUN.x = damp(RUN.x, RUN.lanes[RUN.lane], 11, dt);
  P.jh = RUN.jh; P.jv = RUN.jv; const yaw = RT.yaw(RUN.z); P.heading = yaw;
  P.state = RUN.fallT > 0 ? 'Kneel' : RUN.jh > 0.02 ? 'Jump' : RUN.sp > 0.6 ? 'Run' : 'Idle'; G.kneel = RUN.fallT > 0;
  heroAnim(dt); { const hx = RT.x(RUN.z) + RUN.x; hero.position.set(hx, RT.h(hx, RUN.z) + RUN.jh, RUN.z); hero.rotation.set(0, yaw + (RUN.lanes[RUN.lane] - RUN.x) * -0.12, 0); }
  for (const c of COMP) { // companions who joined run beside you
    if (!c.run) continue; const side = RUN.helpers.indexOf(c.role), tx = [-2.6, 2.6, RUN.x < 0 ? 2.9 : -2.9][side % 3], tz = RUN.z + [-0.4, 0.3, -1.6][side % 3];
    c.rx = damp(c.rx, tx, 3, dt); c.rz = damp(c.rz, tz, 4, dt); { const wx = RT.x(c.rz) + c.rx; c.holder.position.set(wx, RT.h(wx, c.rz), c.rz); c.holder.rotation.y = RT.yaw(c.rz); }
    const want = RUN.sp > 0.6 ? (c.act.Run ? 'Run' : 'Walk') : 'Idle'; for (const k in c.act) { c.w[k] = damp(c.w[k] || 0, k === want ? 1 : 0, 7, dt); c.act[k].setEffectiveWeight(c.w[k]); } if (c.act.Walk) c.act.Walk.timeScale = c.stride * 1.6; c.mixer.update(dt);
  }
  for (const o of RUN.objs) { if (o.done || o.z < RUN.z - 60) continue; if (o.m.isSprite) { runPlace(o); o.m.position.y += Math.sin(G.now * 3 + o.ph) * 0.12; } else if ((o.type === 'sheep' || o.type === 'goat') && o.z > RUN.z - 30) { o.lx = clamp(o.lx + Math.sin(G.now * 0.9 + o.ph) * 0.6 * dt, -3, 3); runPlace(o); } }
  runCamera(dt);
}
function runCamera(dt) {
  const k = clamp(-RUN.z / RUN.LEN, 0, 1), S = RUN.scene, e = RUN.mode === 'end' ? clamp(RUN.endT / 3.8, 0, 1) : 0, rise = e * e * (3 - 2 * e), U = RUN.sky.material.uniforms;
  const three = (a, b, c) => (k < 0.5 ? RC1.set(a).lerp(RC2.set(b), k / 0.5) : RC1.set(b).lerp(RC2.set(c), (k - 0.5) / 0.5));
  U.hor.value.copy(three(0x7c869c, 0xdfa67c, 0xf0bf88)).lerp(RC2.set(0xf6b56a), rise * 0.9); U.zen.value.copy(three(0x3f4c69, 0x66799f, 0x8ea6cc)).lerp(RC2.set(0x7fa3d6), rise * 0.9); // grey-blue before dawn, rose and amber as the road goes on, gold when the sun is up
  const el = lerp(-0.075, -0.028, k) + rise * 0.15, az = -0.035; U.sun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize(); U.amt.value = 0.22 + k * 0.5 + rise * 0.38; // the sun waits under the horizon the whole road, and comes up at the end
  S.background.copy(U.hor.value); S.fog.color.copy(U.hor.value);
  RUN.sun.intensity = 0.7 + k * 1.3 + rise * 0.9; RUN.hemi.intensity = 0.75 + k * 0.5 + rise * 0.2; RUN.sun.color.set(0xffe2b0).lerp(RC2.set(0xffc67a), rise * 0.6);
  RUN.sun.position.set(RT.x(RUN.z) - 10, RT.y(RUN.z) + lerp(6 + k * 30, 11, rise), RUN.z - 80); RUN.sun.target.position.set(RT.x(RUN.z), RT.y(RUN.z), RUN.z); RUN.rise = rise; RUN.sunEl = el;
  const fov = 58; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  { const cz = RUN.z + 6.4 + rise * 2.4, lz = RUN.z - 7 - rise * 12, cx = RT.x(cz) + RUN.x * 0.55, lx = RT.x(lz) + RUN.x * 0.8; RUN.cy = damp(RUN.cy ?? RT.y(cz), Math.max(RT.y(cz), RT.h(cx, cz)) + 3.0 - rise * 1.35, 6, dt || 1); camera.position.set(cx, RUN.cy + RUN.jh * 0.3, cz); camera.lookAt(lx, RT.y(lz) + 1.2 + rise * 3.6, lz); } // at the end the eye sinks and lifts: the runners stand dark against the rising sun
  RUN.sky.position.copy(camera.position); RUN.sunDisc.position.copy(camera.position).addScaledVector(U.sun.value, 300); RUN.sunDisc.material.opacity = clamp((el + 0.012) / 0.07, 0, 1) * 0.3; RUN.sunDisc.scale.setScalar(70 + rise * 40);
}
function runResult() {
  { const R = (ST.race ||= { plays: 0, done: 0, best: 0, fruit: 0, burdens: 0, falls: 0, sec: 0 }); R.done++; R.best = Math.max(R.best, RUN.fruit); R.fruit += RUN.fruit; R.gear = (R.gear || 0) + RUN.gear; R.burdens += 3 - RUN.burden; R.falls += RUN.falls; R.sec += Math.round(RUN.t); R.helpers = RUN.helpers.length; ST.dirty = true; }
  RUN.ui.hidden = true; const names = RUN.helpers.map((r) => RS.names[r]).join(' · ') || RS.nobody;
  markPlayed('race');
  runPanel(`<small class="rcap">${RS.ref}</small><h2>${RS.title}</h2><div class="rres"><span>${RS.burdens}</span><b>${3 - RUN.burden} / 3</b><span>${RS.ran}</span><b>${names}</b><span>${RS.fruit}</span><b>${RUN.fruit}</b><span>${RS.gear}</span><b>${Object.keys(RUN.got).length} / ${RUN_GEAR.length}</b></div><p class="rverse">${RS.verse.replace('\n', '<br>')}</p>`, [[RS.back, runExit, true], [RS.again, () => { runReset(); runGo(); }]]);
}
function runExit() { // back out of the same door, into the ruins
  RUN.panel.hidden = true; RUN.ui.hidden = true; RUN.on = false; RUN.mode = null; document.body.classList.remove('running'); G.kneel = false; HERO.kneelGoal = 0; P.jh = 0; P.jv = 0;
  scene.add(hero); for (const c of COMP) if (c.holder) { scene.add(c.holder); c.holder.visible = c.on; c.run = false; }
  const d = runDoor(RUN.door), [x, z] = d.at(d.lx, d.hz + 1.7); P.x = x; P.z = z; P.y = groundY(x, z); P.heading = RUN.door[2]; CAM.yaw = RUN.door[2] + Math.PI; CAM.pitch = 0.3;
  RUN.armed = false; G.phase = 'play'; camera.fov = 58; camera.updateProjectionMatrix();
  backToPick();
}
const RUN_GLOW = [], RC1 = new THREE.Color(), RC2 = new THREE.Color();
function alphaTex(N, fn) { const a = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = (x + 0.5) / N * 2 - 1, v = (y + 0.5) / N * 2 - 1, o = (y * N + x) * 4; a[o] = a[o + 1] = a[o + 2] = 255; a[o + 3] = Math.max(0, Math.min(255, Math.round(fn(u, v) * 255 + (Math.random() - 0.5) * 2))); } const t = new THREE.DataTexture(a, N, N); t.needsUpdate = true; t.magFilter = t.minFilter = THREE.LinearFilter; return t; }
const PORTAL_TINT = { race: [0xffc978, 0xffe2a8, 0xfff1d2, 0xffd58a, 0xffe6b0], stones: [0xd99a52, 0xe8b884, 0xf2d4ae, 0xdc9a50, 0xeec08a], horn: [0xfff6e4, 0xfffbf2, 0xfffef9, 0xfff3d8, 0xfffaf0], cord: [0xf2a07a, 0xf6c0a0, 0xfad8c4, 0xee8c6a, 0xf6b898], order: [0xb8c48a, 0xd2dcae, 0xe8eed2, 0xb0be7c, 0xd6e0b2] }; // each game its own light: gold for the race, ochre for the stones, near white for the horns, a scarlet warmth for Rahab's cord
function makePortal(k = 'race') { // a round gate of light standing before the doorway: a glowing rim, a slow swirl inside, motes drifting round it
  const g = new THREE.Group(), add = (m) => { m.renderOrder = 7; g.add(m); return m; }, mat = (map, color, op) => new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
  if (!RUN.ptex) RUN.ptex = {
    halo: alphaTex(128, (u, v) => { const r = Math.hypot(u, v); return Math.pow(Math.max(0, 1 - r), 2) * 0.9; }),
    rim: alphaTex(256, (u, v) => { const r = Math.hypot(u, v); return Math.exp(-Math.pow((r - 0.8) / 0.045, 2)) + Math.exp(-Math.pow((r - 0.8) / 0.16, 2)) * 0.35; }),
    swirl: alphaTex(256, (u, v) => { const r = Math.hypot(u, v), a = Math.atan2(v, u), s = 0.5 + 0.5 * Math.sin(a * 3 + r * 9); return r > 0.8 ? 0 : (0.25 + 0.55 * s * s) * Math.pow(r / 0.8, 0.8) * (1 - Math.pow(r / 0.8, 6)) + Math.max(0, 1 - r / 0.35) * 0.25; }),
  };
  const T = RUN.ptex;
  g.userData.halo = add(new THREE.Mesh(new THREE.PlaneGeometry(3.1, 3.1), mat(T.halo, (PORTAL_TINT[k] || PORTAL_TINT.race)[0], 0.55)));
  g.userData.swirl = add(new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), mat(T.swirl, (PORTAL_TINT[k] || PORTAL_TINT.race)[1], 0.75))); g.userData.swirl.position.z = 0.02;
  g.userData.swirl2 = add(new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), mat(T.swirl, (PORTAL_TINT[k] || PORTAL_TINT.race)[2], 0.4))); g.userData.swirl2.position.z = 0.03;
  g.userData.rim = add(new THREE.Mesh(new THREE.PlaneGeometry(2.9, 2.9), mat(T.rim, (PORTAL_TINT[k] || PORTAL_TINT.race)[3], 1))); g.userData.rim.position.z = 0.04;
  const n = 20, pos = new Float32Array(n * 3); g.userData.mote = []; for (let i = 0; i < n; i++) g.userData.mote.push([Math.random() * TAU, 1.05 + Math.random() * 0.45, (Math.random() - 0.5) * 0.95, 0.3 + Math.random() * 0.6]);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.userData.pts = add(new THREE.Points(pg, new THREE.PointsMaterial({ map: T.halo, color: (PORTAL_TINT[k] || PORTAL_TINT.race)[4], size: 0.16, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  { // depth: a hoop of light with real thickness, a short tunnel of light behind the rim, and a core that always faces the eye, so that from the side the gate is a ring and not a sheet
    const tint = PORTAL_TINT[k] || PORTAL_TINT.race, basic = (color, op) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: op, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    if (!T.tube) T.tube = alphaTex(128, (u, v) => (0.3 + 0.7 * Math.pow(Math.sin((u + 1) * Math.PI * 7), 2)) * Math.pow(1 - Math.abs(v), 1.3) * 0.85);
    g.userData.hoop = add(new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.07, 10, 56), basic(tint[3], 0.9)));
    g.userData.hoop2 = add(new THREE.Mesh(new THREE.TorusGeometry(1.16, 0.19, 8, 56), basic(tint[0], 0.17)));
    g.userData.tube = add(new THREE.Mesh(new THREE.CylinderGeometry(1.14, 1.02, 0.56, 44, 1, true).rotateX(Math.PI / 2), mat(T.tube, tint[1], 0.55))); g.userData.tube.position.z = -0.2;
    g.userData.core = add(new THREE.Sprite(new THREE.SpriteMaterial({ map: T.halo, color: tint[2], transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); g.userData.core.scale.set(2.3, 2.3, 1);
  }
  const shape = { race: [1, 1], stones: [0.86, 1.22], horn: [1.12, 0.9], cord: [0.72, 1.3], order: [1.04, 1.04] }[k] || [1, 1]; g.scale.set(shape[0] * 0.82, shape[1] * 0.82, 1); g.userData.base = shape; // a round gate for the race, a tall arch for the stones, a wide one for the horns, a narrow one for the cord
  scene.add(g); return g;
}
function animPortal(g, t) {
  const u = g.userData; u.swirl.rotation.z = -t * 0.6; u.swirl2.rotation.z = t * 0.9; u.rim.scale.setScalar(1 + Math.sin(t * 2.2) * 0.02); u.halo.material.opacity = 0.45 + Math.sin(t * 1.7) * 0.1; if (u.tube) { u.tube.rotation.z = t * 0.35; u.hoop.material.opacity = 0.8 + Math.sin(t * 2.2) * 0.12; u.core.material.opacity = 0.36 + Math.sin(t * 1.3) * 0.08; }
  const p = u.pts.geometry.attributes.position; u.mote.forEach((m, i) => { const a = m[0] + t * m[3]; p.setXYZ(i, Math.cos(a) * m[1], Math.sin(a) * m[1] + Math.sin(t * 2 + i) * 0.05, m[2]); }); p.needsUpdate = true;
}
function runDoors() { // after the fall: a round gate of light before two doorways; walk into it to run
  if (!G.collapsed || G.phase !== 'play' || RUN.on || G.stage < 5) { RUN_GLOW.forEach((s) => { s.visible = false; }); return; }
  const spots = WORLD.houseSpots || [];
  if (!RUN_GLOW.length) RUN_DOORS.forEach(() => RUN_GLOW.push(makePortal('race')));
  let inZone = null;
  RUN_DOORS.forEach((k, i) => {
    const p = spots[k], s = RUN_GLOW[i]; if (!p) return; const d = runDoor(p), [x, z] = d.at(d.lx, d.hz + 0.45); s.position.set(x, groundY(x, z) + 1.35, z); s.rotation.y = p[2]; s.visible = true; animPortal(s, G.now + i * 3);
    const dx = P.x - p[0], dz = P.z - p[1], lx = dx * d.c - dz * d.s, lz = dx * d.s + dz * d.c; if (Math.abs(lx - d.lx) < 1.0 && lz > d.hz - 1.2 && lz < d.hz + 0.75) inZone = p;
  });
  if (!inZone) RUN.armed = true; else if (RUN.armed !== false && !AUTO.on) runEnter(inZone); // the auto walk passes by the gates; it goes in only when asked
}
// the good things of a home, left where they were in the fallen houses: tap one to look at it (Joshua 6:18 — looked at, not taken)
const HOUSE_ITEMS = { list: [], group: null };
const ITEM_TXT = {
  ko: { barley: ['보리', '유월절 무렵 익은 보리, 그 땅의 첫 소산 (수 5:11)'], fig: ['무화과', '그 땅의 일곱 소산 가운데 하나 (신 8:8)'], pomegranate: ['석류', '제사장 옷자락에도 수놓던 열매 (출 28:33)'], date: ['대추야자', '여리고는 종려나무 성읍 (신 34:3)'], grapes: ['포도', '두 사람이 메고 온 에스골의 포도송이 (민 13:23)'], olive: ['올리브', '등잔에 붓던 맑은 기름이 여기서 났습니다'], honey: ['꿀', '젖과 꿀이 흐르는 땅 (출 3:8)'], bread: ['무교병과 볶은 곡식', '만나가 그친 다음 날 먹은 그 땅의 소산 (수 5:11–12)'], rug: ['짠 깔개', '양털과 아마로 손수 짠 깔개'], lamp: ['등잔과 향', '저녁마다 불을 밝히던 작은 진흙 등잔'], lamb: ['양고기', '유월절 저녁에 함께 나누던 양 (수 5:10)'], milk: ['염소젖', '아침마다 짜던 염소의 젖'], cheese: ['치즈', '염소젖을 굳혀 만든 흰 치즈'], yogurt: ['엉긴 젖', '손님에게 내던 엉긴 젖 (창 18:8)'] },
  en: { barley: ['Barley', 'ripe at Passover, the first produce of the land (Josh 5:11)'], fig: ['Figs', 'one of the seven fruits of the land (Deut 8:8)'], pomegranate: ['Pomegranate', 'sewn on the hem of the priest\'s robe (Ex 28:33)'], date: ['Dates', 'Jericho, the city of palm trees (Deut 34:3)'], grapes: ['Grapes', 'the cluster of Eshcol, carried by two (Num 13:23)'], olive: ['Olives', 'the clear oil for the lamps came from these'], honey: ['Honey', 'a land flowing with milk and honey (Ex 3:8)'], bread: ['Unleavened bread', 'eaten the day the manna stopped (Josh 5:11–12)'], rug: ['Woven rug', 'wool and flax, woven by hand'], lamp: ['Lamp and incense', 'the small clay lamp lit every evening'], lamb: ['Lamb', 'shared on the evening of Passover (Josh 5:10)'], milk: ['Goat milk', 'milked every morning'], cheese: ['Cheese', 'soft white cheese of goat milk'], yogurt: ['Curds', 'set before guests (Gen 18:8)'] },
};
function houseItems() {
  if (HOUSE_ITEMS.group || !WORLD.houseSpots) return; const g = (HOUSE_ITEMS.group = new THREE.Group()); scene.add(g); const tex = {};
  const spots = [[-0.82, 0.62], [0.78, 0.15], [0.1, -0.78], [-0.2, 0.66]]; // fractions of the room's half width and depth, clear of the bedding and the loom
  WORLD.houseSpots.forEach((p, k) => {
    const H = HOUSE_H * p[3], hx = 0.645 * H - 0.75, hz = 0.51 * H - 0.75, c = Math.cos(p[2]), s = Math.sin(p[2]);
    for (let j = 0; j < 3 + (k % 2); j++) {
      const type = RUN_FRUIT[(k * 5 + j * 3) % RUN_FRUIT.length], [fx, fz] = spots[j], lx = fx * hx, lz = fz * hz, x = p[0] + lx * c + lz * s, z = p[1] - lx * s + lz * c;
      if (!tex[type]) { tex[type] = texLoader.load(`/assets/run/${type}.png`); tex[type].colorSpace = THREE.SRGBColorSpace; }
      const sz = (RUN_SIZE[type] || 0.6) * 0.62, m = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex[type], transparent: true, alphaTest: 0.08 }));
      m.scale.setScalar(sz * 0.8); m.position.set(x, houseFloorY(x, z) + sz * 0.8 * 0.5, z); g.add(m); HOUSE_ITEMS.list.push({ m, type });
    }
  });
}
function hitHouseItem(sx, sy) {
  if (!HOUSE_ITEMS.group || (G.phase !== 'play' && G.phase !== 'beat')) return null; let best = null, bd = 50;
  for (const it of HOUSE_ITEMS.list) { const p = it.m.position; if (Math.hypot(p.x - P.x, p.z - P.z) > 9) continue; V1.copy(p).project(camera); if (V1.z > 1) continue; const d = Math.hypot((V1.x * 0.5 + 0.5) * innerWidth - sx, (-V1.y * 0.5 + 0.5) * innerHeight - sy); if (d < bd) { bd = d; best = it; } }
  return best;
}
function lookItem(it) {
  const T = ITEM_TXT[LANG] || ITEM_TXT.en, [n, t] = T[it.type] || [it.type, '']; say(`${n}\n${t}`, 5); play('chime', 0.25); buzz(8); stat('살펴보기:' + it.type);
  it.t0 = G.now; const m = it.m, s0 = m.scale.x; let k = 0; const up = () => { k += 1; m.scale.setScalar(s0 * (1 + 0.25 * Math.sin((k / 18) * Math.PI))); if (k < 18) requestAnimationFrame(up); else m.scale.setScalar(s0); }; up();
}
// date palms: tap one near you and a ripe date drops into your hand (Joshua 5:12: that year they ate of the fruit of the land of Canaan)
const DATES = { t: 0, sp: null, a: null, go: null };
function walkToPalm(p) { // tap a palm: the pilgrim walks over to it, stops under the fronds, and a date drops into the hand
  if (G.phase !== 'play' || RIDE.on || G.kneel || ACT.going) return; if (AUTO.on) setAuto(false, true);
  const dx = P.x - p[0], dz = P.z - p[1], d = Math.hypot(dx, dz) || 1, r = 1.25;
  DATES.go = { p, x: p[0] + (dx / d) * r, z: p[1] + (dz / d) * r, until: G.now + 3 + d / CFG.speed * 1.6 }; buzz(6); stat('대추야자로 걸어가기');
  if (d < r + 0.35) { DATES.go = null; eatDate(p); }
}
function palmSteer() { // called from the movement step: returns the way to walk, or null
  const g = DATES.go; if (!g) return null; if (G.now > g.until) { DATES.go = null; eatDate(g.p); return null; }
  const dx = g.x - P.x, dz = g.z - P.z, d = Math.hypot(dx, dz); if (d < 0.3) { DATES.go = null; P.heading = Math.atan2(g.p[0] - P.x, g.p[1] - P.z); eatDate(g.p); return null; }
  return [dx / d, dz / d];
}
function ripenDates(im) { // the clusters ripen from yellow to the deep red of the dates of the plain of Jericho
  if (!im) return; const m = im.material, prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => { if (prev) prev(sh, r); sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { vec3 c = diffuseColor.rgb; float r = max(c.r, 1e-3), y = smoothstep(.3, .16, c.b / r) * smoothstep(.4, .55, c.g / r) * smoothstep(1.04, .9, c.g / r) * smoothstep(.1, .22, c.r);
    // every date its own ripeness: a few still yellow-amber, most red-brown to dark mahogany, each with a darker crease between them, so the bunch reads as many small fruits
    vec2 q = vMapUv * vec2(90.0, 140.0), id = floor(q), f = fract(q) - .5; float h = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453), h2 = fract(h * 17.31);
    vec3 amber = vec3(.66, .38, .12), red = vec3(.46, .14, .07), brown = vec3(.30, .11, .06), dark = vec3(.19, .07, .045);
    vec3 col = h < .12 ? mix(vec3(.72, .55, .2), amber, h2) : h < .45 ? mix(amber, red, h2) : h < .8 ? mix(red, brown, h2) : mix(brown, dark, h2);
    float lum = dot(c, vec3(.3, .59, .11)) / .55, crease = 1. - .35 * smoothstep(.28, .5, length(f * vec2(1.6, 1.)));
    diffuseColor.rgb = mix(c, col * clamp(lum, .55, 1.25) * crease, y); }`); };
  const key = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : () => ''; m.customProgramCacheKey = () => key() + '-dates'; m.needsUpdate = true;
}
function hitPalm(sx, sy) {
  if (!WORLD.palms || !M.palm || (G.phase !== 'play' && G.phase !== 'beat') || RUN.on) return null; let best = null, bd = 1e9;
  WORLD.palms.forEach((p, i) => {
    if (i >= M.palm.count) return; const d = Math.hypot(p[0] - P.x, p[1] - P.z); if (d > 26) return; const y0 = groundY(p[0], p[1]);
    for (let k = 0; k <= 6; k++) { V1.set(p[0], y0 + 0.6 + k * 1.1 * p[3], p[1]).project(camera); if (V1.z > 1) continue; const e = Math.hypot((V1.x * 0.5 + 0.5) * innerWidth - sx, (-V1.y * 0.5 + 0.5) * innerHeight - sy) - (k >= 5 ? 45 : 0); if (e < 42 && e + d * 2 < bd) { bd = e + d * 2; best = p; } }
  });
  return best;
}
function eatDate(p) {
  if (G.now < DATES.t) return; DATES.t = G.now + 1.8;
  if (!DATES.sp) { const t = texLoader.load('/assets/run/date.png'); t.colorSpace = THREE.SRGBColorSpace; DATES.sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false })); DATES.sp.renderOrder = 6; scene.add(DATES.sp); }
  const s = p[3], y0 = groundY(p[0], p[1]), from = new THREE.Vector3(p[0] + Math.sin(P.heading) * 0.3, y0 + 5.6 * s, p[1] + Math.cos(P.heading) * 0.3), sp = DATES.sp, t0 = G.now;
  P.heading = Math.atan2(p[0] - P.x, p[1] - P.z);
  sp.visible = true; sp.scale.setScalar(0.17); buzz(8); stat('대추야자 먹기');
  const T = LANG === 'ko' ? '대추야자 한 알, 달고 부드러워요.\n"그 해에 가나안 땅의 소출을 먹었더라" (수 5:12)' : 'A date, soft and sweet.\n"They did eat of the fruit of the land of Canaan that year." (Josh 5:12)';
  const step = () => {
    const k = (G.now - t0) / 0.85, hx = P.x + Math.sin(P.heading) * 0.32, hz = P.z + Math.cos(P.heading) * 0.32, hy = P.y + 1.15;
    if (k < 1) { const e = k * k; sp.position.set(lerp(from.x, hx, k), lerp(from.y, hy, e) + Math.sin(k * Math.PI) * 0.3, lerp(from.z, hz, k)); sp.material.rotation = k * 6; requestAnimationFrame(step); return; }
    const q = (G.now - t0 - 0.85) / 0.7; if (q < 1) { if (!DATES.said) { DATES.said = true; play('chime', 0.3); say(T, 5.5); } sp.position.set(hx - Math.sin(P.heading) * 0.15 * q, hy + 0.38 * Math.min(1, q * 1.6), hz - Math.cos(P.heading) * 0.15 * q); sp.scale.setScalar(0.17 * (1 - Math.max(0, q - 0.55) / 0.45)); requestAnimationFrame(step); return; }
    sp.visible = false; DATES.said = false;
  };
  step();
}

// little synthesised sounds for the race: a bright double pluck when produce is gathered, a breath of air on a jump (higher and with a glint on the second)
function sfxPick() {
  if (!SND.ctx || !SET.sound) return; const c = SND.ctx, t = c.currentTime;
  [[784, 0], [1175, 0.06]].forEach(([f, d]) => { const o = c.createOscillator(), g = c.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f, t + d); o.frequency.exponentialRampToValueAtTime(f * 1.02, t + d + 0.2);
    g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.22, t + d + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.28); o.connect(g); g.connect(SND.sfx); o.start(t + d); o.stop(t + d + 0.3); });
}
function sfxJump(high) {
  if (!SND.ctx || !SET.sound) return; const c = SND.ctx, t = c.currentTime, n = Math.round(c.sampleRate * 0.35), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'bandpass'; f.Q.value = 1.3; f.frequency.setValueAtTime(high ? 900 : 500, t); f.frequency.exponentialRampToValueAtTime(high ? 2600 : 1500, t + 0.25);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(high ? 0.32 : 0.26, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32); s.connect(f); f.connect(g); g.connect(SND.sfx); s.start(t); s.stop(t + 0.36);
  if (high) { const o = c.createOscillator(), h = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(1568, t + 0.05); h.gain.setValueAtTime(0.0001, t + 0.05); h.gain.exponentialRampToValueAtTime(0.1, t + 0.06); h.gain.exponentialRampToValueAtTime(0.0001, t + 0.4); o.connect(h); h.connect(SND.sfx); o.start(t + 0.05); o.stop(t + 0.42); }
}

// ── post: bloom, filmic tone curve, grade, vignette, grain (high tier only) ─
// The scene renders into a multisampled half-float target; a short bloom chain
// (13-tap downsample, tent upsample) adds glow to what is brighter than white, and
// one final pass applies the Khronos PBR Neutral curve, a gentle grade, a vignette
// and a little grain against banding. On the low tier the renderer tone-maps directly.
const POST = { on: false, ok: false, w: 0, h: 0, rt: null, mips: [], bloom: 0.22, vig: 0.26 };
{
  const gl = renderer.getContext();
  POST.ok = !!(renderer.extensions.has('EXT_color_buffer_half_float') || renderer.extensions.has('EXT_color_buffer_float')) && gl.getParameter(gl.MAX_SAMPLES) > 0;
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  POST.quad = new THREE.Mesh(tri); POST.quad.frustumCulled = false;
  POST.scene = new THREE.Scene(); POST.scene.add(POST.quad); POST.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const vs = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  const flat = { vertexShader: vs, depthTest: false, depthWrite: false, toneMapped: false };
  POST.down = new THREE.ShaderMaterial({ ...flat,
    uniforms: { t: { value: null }, px: { value: new THREE.Vector2() }, pre: { value: 0 }, thr: { value: 1.05 }, knee: { value: 0.45 } },
    fragmentShader: `uniform sampler2D t; uniform vec2 px; uniform float pre, thr, knee; varying vec2 vUv;
      bool bad(vec3 v) { return any(equal(floatBitsToUint(v) & uvec3(0x7f800000u), uvec3(0x7f800000u))); } // NaN or Inf, read from the bits so no compiler can fold it away
      vec3 s(vec2 o) { vec3 v = texture2D(t, vUv + o * px).rgb; return pre > 0.5 ? (bad(v) ? vec3(0.0) : clamp(v, 0.0, 64.0)) : v; } // one bad pixel must never spread through the glow
      void main() {
        vec3 c = (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))) * 0.125
               + (s(vec2(-2.0, -2.0)) + s(vec2(2.0, -2.0)) + s(vec2(-2.0, 2.0)) + s(vec2(2.0, 2.0))) * 0.03125
               + (s(vec2(0.0, -2.0)) + s(vec2(-2.0, 0.0)) + s(vec2(2.0, 0.0)) + s(vec2(0.0, 2.0))) * 0.0625 + s(vec2(0.0)) * 0.125;
        if (pre > 0.5) { // keep only what is brighter than white, with a soft knee
          float br = max(c.r, max(c.g, c.b)), q = clamp(br - thr + knee, 0.0, 2.0 * knee);
          c *= max(q * q / (4.0 * knee + 1e-4), br - thr) / max(br, 1e-4);
        }
        gl_FragColor = vec4(c, 1.0);
      }` });
  POST.up = new THREE.ShaderMaterial({ ...flat, transparent: true, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: null }, px: { value: new THREE.Vector2() } },
    fragmentShader: `uniform sampler2D t; uniform vec2 px; varying vec2 vUv;
      vec3 s(vec2 o) { return texture2D(t, vUv + o * px).rgb; }
      void main() {
        vec3 c = s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0))
               + 2.0 * (s(vec2(0.0, -1.0)) + s(vec2(0.0, 1.0)) + s(vec2(-1.0, 0.0)) + s(vec2(1.0, 0.0))) + 4.0 * s(vec2(0.0));
        gl_FragColor = vec4(c / 16.0, 1.0);
      }` });
  POST.fin = new THREE.ShaderMaterial({ ...flat,
    uniforms: { tS: { value: null }, tB: { value: null }, bloom: { value: POST.bloom }, expo: { value: 1 }, warm: { value: 0 }, vig: { value: POST.vig }, time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) } },
    fragmentShader: `uniform sampler2D tS, tB; uniform float bloom, expo, warm, vig, time; uniform vec2 res; varying vec2 vUv;
      bool bad(vec3 v) { return any(equal(floatBitsToUint(v) & uvec3(0x7f800000u), uvec3(0x7f800000u))); }
      vec3 neutral(vec3 c) { // Khronos PBR Neutral
        float x = min(c.r, min(c.g, c.b)), off = x < 0.08 ? x - 6.25 * x * x : 0.04; c -= off;
        float p = max(c.r, max(c.g, c.b)); if (p < 0.76) return c;
        float d = 0.24, np = 1.0 - d * d / (p + d - 0.76); c *= np / p;
        return mix(c, vec3(np), 1.0 - 1.0 / (0.15 * (p - np) + 1.0));
      }
      vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 cs = texture2D(tS, vUv).rgb, cb = texture2D(tB, vUv).rgb;
        if (bad(cs)) cs = vec3(0.0); if (bad(cb)) cb = vec3(0.0);
        vec3 c = (cs + cb * bloom) * expo;
        c = neutral(max(c, 0.0));
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, 1.07);                                                      // a touch more colour
        c += vec3(-0.010, 0.0, 0.016) * (1.0 - smoothstep(0.0, 0.4, l));                // cool shadows
        c += vec3(0.026, 0.010, -0.018) * smoothstep(0.35, 1.0, l) * (0.5 + warm);     // warm light, warmer at dawn
        c = srgb(clamp(c, 0.0, 1.0));
        vec2 q = vUv - 0.5; q.x *= res.x / res.y;
        c *= 1.0 - vig * smoothstep(0.38, 1.1, length(q));
        c += (hash(vUv * res + fract(time) * 91.7) - 0.5) / 180.0;                     // grain, also hides banding
        gl_FragColor = vec4(c, 1.0);
      }` });
}
function postSize() {
  if (!POST.on) return;
  const v = renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, v.x), h = Math.max(2, v.y);
  if (w === POST.w && h === POST.h && POST.rt) return;
  POST.w = w; POST.h = h; POST.fin.uniforms.res.value.set(w, h);
  const opt = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
  if (POST.rt) POST.rt.setSize(w, h); else POST.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
  let mw = w, mh = h;
  for (let i = 0; i < 5; i++) {
    mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1);
    if (POST.mips[i]) POST.mips[i].setSize(mw, mh); else POST.mips[i] = new THREE.WebGLRenderTarget(mw, mh, opt);
  }
}
function setPost(on) {
  POST.on = on && POST.ok;
  if (!POST.on && POST.rt) { POST.rt.dispose(); POST.rt = null; for (const m of POST.mips) m.dispose(); POST.mips = []; POST.w = POST.h = 0; }
  postSize();
}
function renderFrame() {
  const sc = RUN.on ? RUN.scene : MG.on && MG.S && MG.S.scene ? MG.S.scene : scene;
  if (!POST.on) { renderer.render(sc, camera); return; }
  renderer.setRenderTarget(POST.rt); renderer.render(sc, camera);
  const q = POST.quad, ac = renderer.autoClear;
  q.material = POST.down; let src = POST.rt.texture, sw = POST.w, sh = POST.h;
  POST.mips.forEach((m, i) => {
    POST.down.uniforms.t.value = src; POST.down.uniforms.px.value.set(1 / sw, 1 / sh); POST.down.uniforms.pre.value = i === 0 ? 1 : 0;
    renderer.setRenderTarget(m); renderer.render(POST.scene, POST.cam); src = m.texture; sw = m.width; sh = m.height;
  });
  q.material = POST.up; renderer.autoClear = false;
  for (let i = POST.mips.length - 1; i > 0; i--) {
    const m = POST.mips[i]; POST.up.uniforms.t.value = m.texture; POST.up.uniforms.px.value.set(1 / m.width, 1 / m.height);
    renderer.setRenderTarget(POST.mips[i - 1]); renderer.render(POST.scene, POST.cam);
  }
  renderer.autoClear = ac;
  const u = POST.fin.uniforms; u.tS.value = POST.rt.texture; u.tB.value = POST.mips[0].texture; u.time.value = G.now; u.warm.value = G.hope;
  q.material = POST.fin; renderer.setRenderTarget(null); renderer.render(POST.scene, POST.cam);
}

// ── three more doorways in the fallen city, three small games drawn on a canvas ─────────────
// 기억의 돌 (Joshua 4:3–7): twelve stones from the dry bed of the Jordan, stacked one on another; say aloud what you thank God for and it is carved on the stone; then answer the child's question (4:6). A memorial, not a wishing cairn.
// 일곱 번의 나팔 (Joshua 6:4–16): blow with the priests in time, keep the silence you were told to keep, and on the seventh day the long blast and the shout.
// 라합의 붉은 줄 (Joshua 2:15–21): let the two men down the wall by the scarlet cord while the watchmen's torches pass, then tie the cord in the window.
const MG = { on: false, game: null, armed: true, door: null, cv: null, cx: null, w: 0, h: 0, dpr: 1, t: 0, down: false, S: null, glow: [] };
const MG_DOORS = [[3, 'stones'], [0, 'horn'], [4, 'cord'], [5, 'order']]; // all among the first six houses, the ones every phone draws (the lighter tier has only six) // which fallen house leads to which game
const MGT = {
  ko: {
    back: '돌아가기', start: '시작', again: '다시 하기',
    stones: { title: '기억의 돌', ref: '여호수아 4:3–7', verse: '“이 돌들은 이스라엘 자손에게\n영원한 기념이 되리라”', how: '요단을 건너게 하신 하나님을 기억하며 돌을 쌓습니다. 흔들리는 돌을 눌러 떨어뜨리세요. 놓기 전에 마이크를 누르고 감사한 일이나 건너온 일을 말하면, 그 말이 돌에 새겨집니다.', mic: '말하기', listening: '듣고 있어요…', type: '글로 쓰기', placeholder: '기억하고 싶은 은혜', ok: '새기기', nomic: '이 브라우저는 음성 입력을 지원하지 않아요. 글로 써 주세요', fell: '돌이 미끄러졌어요. 다시 놓아 보세요', perfect: '꼭 맞았어요', done: '열두 돌이 섰습니다', res: ['쌓은 돌', '꼭 맞은 돌', '새긴 기억'], note: '말한 내용은 이 화면에만 새겨지고 저장되지 않아요.', ask: '훗날 아이가 묻습니다.\n“이 돌들은 무슨 뜻이에요?”', askRef: '여호수아 4:6–7', answers: [['요단 물이 끊어져, 우리가 마른 땅으로 건넜단다', true], ['소원을 빌면 이루어지는 돌이란다', false], ['우리가 힘이 세서 쌓은 탑이란다', false]], right: '맞아요. 돌은 소원을 비는 것이 아니라, 하나님이 하신 일을 기억하고 다음 세대에 말해 주기 위한 것입니다.', wrong: '여호수아는 이렇게 답하라고 했어요. “요단 물이 언약궤 앞에서 끊어졌다.” 돌은 소원이 아니라 기억입니다.', tribes: ['르우벤', '시므온', '유다', '잇사갈', '스불론', '에브라임', '므낫세', '베냐민', '단', '아셀', '갓', '납달리'] },
    horn: { best: '최고 콤보', title: '일곱 번의 나팔', ref: '여호수아 6:4–16', verse: '“너희는 외치지 말며 …\n내가 너희에게 외치라 하는 날에 외칠지니라”', how: '원이 나팔에 닿을 때 누르세요. 긴 띠는 끝날 때까지 누르고 있으세요. 회색 ‘침묵’ 구간에서는 아무것도 누르지 마세요.', day: (n) => `${['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째'][n]} 날`, silence: '침묵', shout: '외치라!', shoutBtn: '외치기', res: ['맞춘 나팔', '지킨 침묵', '정확도'], done: '성벽이 무너져 내렸습니다', great: '좋아요', good: '맞아요', miss: '놓쳤어요', broke: '쉿 — 아직 외칠 때가 아니에요' },
    cord: { title: '라합의 붉은 줄', ref: '여호수아 2:15–21', verse: '“붉은 줄을 창문에 매고 …\n라합이 붉은 줄을 창문에 매니라”', how: '누르고 있는 동안 줄을 내려요. 파수꾼의 횃불이 다가오면 손을 떼고 기다리세요. 빛 속에서 움직이면 들킵니다.', caught: '들켰어요! 조금 끌어올려요', safe: '내려섰어요 — 산으로, 사흘 동안 숨으세요', tie: '창문을 눌러 붉은 줄을 매세요', res: ['내려보낸 사람', '들킨 횟수', '걸린 시간'], done: '붉은 줄이 창문에 매였습니다' },
    order: { title: '행렬을 세우라', ref: '여호수아 6:6–9', verse: '“무장한 자들은 나팔 부는 제사장들 앞에서 행진하며\n후군은 궤 뒤를 따르며”', how: '첫째, 성을 도는 행렬의 순서를 말씀대로 세우세요. 카드를 누르면 맨 앞자리부터 채워지고, 놓인 카드를 누르면 빠집니다. 둘째, 길 조각을 눌러 돌려 진영에서 성까지 길을 이으세요.', cards: ['무장한 선봉', '나팔 부는 제사장 일곱', '언약궤', '후군'], front: '앞', rear: '뒤', p1: '1. 행렬 순서', p2: '2. 길 잇기', hint2: '힌트', wrong: '순서가 아직 달라요. 위의 말씀을 다시 읽어 보세요', hint: '궤 앞에 나팔, 나팔 앞에 무장한 자', right: '말씀대로 섰습니다', camp: '진영', city: '여리고', walk: '행렬이 걷습니다', joined: '길이 이어졌습니다', solve: '정답 보기', solveTip: '어렵다면 정답을 볼 수 있어요', done: '행렬이 성을 돌았습니다', res: ['순서 시도', '돌린 횟수', '걸린 시간', '힌트'], sec: '초' },
  },
  en: {
    back: 'Back', start: 'Start', again: 'Again',
    stones: { title: 'Stones of Remembrance', ref: 'Joshua 4:3–7', verse: '“These stones shall be for a memorial\nunto the children of Israel for ever”', how: 'Stack stones to remember the God who brought you over the Jordan. Tap to drop the swinging stone. Before you drop it, press the mic and say something you are thankful for: your words are carved on the stone.', mic: 'Speak', listening: 'Listening…', type: 'Write', placeholder: 'A grace to remember', ok: 'Carve', nomic: 'This browser has no voice input. Please write it instead', fell: 'The stone slid off. Try again', perfect: 'A perfect fit', done: 'Twelve stones stand', res: ['Stones laid', 'Perfect fits', 'Memories carved'], note: 'What you say stays on this screen and is not saved.', ask: 'One day a child asks,\n“What do these stones mean?”', askRef: 'Joshua 4:6–7', answers: [['The waters of the Jordan were cut off, and we crossed on dry ground', true], ['They are lucky stones that grant wishes', false], ['We were strong, so we built a tower', false]], right: 'Yes. The stones are not for making wishes: they are for remembering what God did, and telling the next generation.', wrong: 'Joshua told them to answer: “The waters of Jordan were cut off before the ark.” The stones are a memory, not a wish.', tribes: ['Reuben', 'Simeon', 'Judah', 'Issachar', 'Zebulun', 'Ephraim', 'Manasseh', 'Benjamin', 'Dan', 'Asher', 'Gad', 'Naphtali'] },
    horn: { title: 'Seven Trumpets', ref: 'Joshua 6:4–16', verse: '“Ye shall not shout … until the day I bid you shout;\nthen shall ye shout”', how: 'Tap as each ring reaches the horn. Hold through the long bands. In the grey silence, press nothing.', day: (n) => `Day ${n + 1}`, silence: 'Silence', shout: 'Shout!', shoutBtn: 'Shout', res: ['Blasts in time', 'Silences kept', 'Accuracy'], done: 'The wall fell down flat', great: 'Great', good: 'Good', miss: 'Missed', broke: 'Hush — not yet the time to shout' },
    cord: { title: 'The Scarlet Cord', ref: 'Joshua 2:15–21', verse: '“Thou shalt bind this line of scarlet thread in the window …\nand she bound the scarlet line in the window”', how: 'Hold to let the cord down. When a watchman’s torch comes near, let go and wait. Moving in the light gives you away.', caught: 'Seen! Pull up a little', safe: 'Down safe — to the mountain, hide three days', tie: 'Tap the window to bind the scarlet cord', res: ['Men let down', 'Times seen', 'Time'], done: 'The scarlet cord is bound in the window' },
    order: { title: 'Set the Procession', ref: 'Joshua 6:6–9', verse: '“The armed men went before the priests that blew with the trumpets,\nand the rearward came after the ark”', how: 'First, put the procession round the city in the order the Word gives. Tap a card to fill the front place first; tap a placed card to take it back. Then tap the road pieces to turn them and join the camp to the city.', cards: ['Armed vanguard', 'Seven priests with horns', 'The ark', 'Rear guard'], front: 'Front', rear: 'Rear', p1: '1. The order', p2: '2. The road', hint2: 'Hint', wrong: 'Not yet the right order. Read the verse above again', hint: 'Horns before the ark, armed men before the horns', right: 'Set as the Word says', camp: 'Camp', city: 'Jericho', walk: 'The procession walks', joined: 'The road is joined', solve: 'Show the way', solveTip: 'Too hard? You can see the way', done: 'The procession went round the city', res: ['Tries at the order', 'Turns', 'Time', 'Hints'], sec: 's' },
  },
};
const MS = () => MGT[LANG] || MGT.en;

function mgSetup() {
  if (MG.cv) return;
  const wrap = document.createElement('div'); wrap.id = 'mg'; wrap.hidden = true;
  wrap.innerHTML = '<canvas></canvas><div class="mgTop"><span class="a"></span><span class="b"></span></div><div class="mgToast"></div><div class="mgBar"></div><button class="gback" type="button"></button><div id="mgPanel" class="modal" hidden><div class="panel"></div></div>';
  document.body.append(wrap); MG.wrap = wrap; MG.cv = wrap.querySelector('canvas'); MG.cx = MG.cv.getContext('2d'); MG.panel = wrap.querySelector('#mgPanel'); MG.bar = wrap.querySelector('.mgBar'); MG.top = wrap.querySelector('.mgTop'); MG.toastEl = wrap.querySelector('.mgToast');
  { const b = wrap.querySelector('.gback'); b.textContent = '‹ ' + MS().back; b.addEventListener('click', (e) => { e.stopPropagation(); stat('미니게임 중간에 나감:' + MG.game); mgExit(); }); }
  const size = () => { MG.dpr = Math.min(2, window.devicePixelRatio || 1); MG.w = innerWidth; MG.h = innerHeight; MG.cv.width = MG.w * MG.dpr; MG.cv.height = MG.h * MG.dpr; }; size(); addEventListener('resize', size);
  const down = (e) => { if (!MG.on || !MG.panel.hidden) return; e.preventDefault(); MG.down = true; MG.S && MG.S.press && MG.S.press(e.clientX, e.clientY); };
  const up = () => { if (!MG.on) return; MG.down = false; MG.S && MG.S.release && MG.S.release(); };
  MG.cv.addEventListener('pointerdown', down); addEventListener('pointerup', up); addEventListener('pointercancel', up); MG.cv.addEventListener('pointermove', (e) => { if (MG.on && MG.panel.hidden && MG.S && MG.S.move) MG.S.move(e.clientX, e.clientY); });
  addEventListener('keydown', (e) => { if (!MG.on) return; e.stopImmediatePropagation(); if (e.code === 'Escape') { mgExit(); return; } if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && MG.panel.hidden && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); MG.down = true; MG.S && MG.S.press && MG.S.press(MG.w / 2, MG.h / 2); } }, true);
  addEventListener('keyup', (e) => { if (!MG.on) return; if (e.code === 'Space' || e.code === 'Enter') { MG.down = false; MG.S && MG.S.release && MG.S.release(); } }, true);
}
function mgPanel(html, buttons) {
  const p = MG.panel.querySelector('.panel'); p.innerHTML = html; const row = document.createElement('div'); row.className = 'row';
  for (const [label, fn, ghost] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small' + (ghost ? ' ghost' : ''); b.textContent = label; b.addEventListener('click', fn); row.append(b); }
  p.append(row); MG.panel.hidden = false;
}
function mgToast(t, sec = 1.8) { const m = MG.toastEl; m.textContent = t; m.classList.add('on'); clearTimeout(MG.tt); MG.tt = setTimeout(() => m.classList.remove('on'), sec * 1000); }
function mgTop(a, b) { MG.top.querySelector('.a').textContent = a || ''; MG.top.querySelector('.b').textContent = b || ''; }
function mgEnter(game, door) {
  mgSetup(); MG.on = true; MG.game = game; MG.door = door; MG.armed = false; G.phase = 'mini'; dropInput(); if (AUTO.on) setAuto(false, true);
  document.body.classList.add('running'); MG.wrap.hidden = false; MG.bar.innerHTML = ''; mgTop('', ''); stat('미니게임 입장:' + game);
  ({ stones: ['bg_stones.jpg', 'st1.webp', 'st2.webp', 'st3.webp'], horn: ['bg_horn.jpg'], cord: ['bg_cord.jpg', 'spy.webp'], order: ['bg_order2.jpg', 'pd0.webp', 'pd1.webp', 'pd2.webp', 'pd3.webp'] }[game] || []).forEach(mgImg);
  const T = MS()[game]; MG.S = MG_GAMES[game](); MG.S.intro = true; MG.wrap.style.background = MG.S.scene ? 'transparent' : ''; /* a game with a scene of its own is drawn by the renderer underneath */
  mgPanel(`<small class="rcap">${T.ref}</small><h2>${T.title}</h2><p class="rverse">${T.verse.replace('\n', '<br>')}</p><p>${T.how}</p>`, [[MS().back, mgExit, true], [MS().start, () => { MG.panel.hidden = true; MG.S.intro = false; MG.S.start && MG.S.start(); stat('미니게임 시작:' + game); play('chime', 0.35); }]]);
}
function mgExit() {
  if (MG.rec) { try { MG.rec.abort(); } catch { /* fine */ } MG.rec = null; }
  if (MG.S && MG.S.dispose) MG.S.dispose(); MG.on = false; MG.S = null; MG.wrap.hidden = true; MG.panel.hidden = true; document.body.classList.remove('running'); G.phase = 'play';
  backToPick();
}
function backToPick() { // came in from the five-door menu: back out to the same menu; came in on the tour: walk on to the next door
  doorChip(G.stage === 6 && !G.ended && !KIOSK.on);
  if (G.fromTour) { G.fromTour = false; if (AUTO.want) setAuto(true); setTimeout(() => { if (G.phase === 'play' && !MG.on && !RUN.on && TOUR.on) tourNext(); }, 700); return; }
  if (!G.fromPick) return; G.fromPick = false; setTimeout(() => { if (G.phase === 'play' && !MG.on && !RUN.on) gamesPick(); }, 450);
}
function mgEnd(stats, msg) {
  const T = MS()[MG.game]; stat('미니게임 완료:' + MG.game); markPlayed(MG.game);
  mgPanel(`<small class="rcap">${T.ref}</small><h2>${msg}</h2><div class="rres">${stats.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('')}</div>${MG.game === 'stones' ? `<p style="font-size:13px;opacity:.7">${T.note}</p>` : ''}`, [[MS().back, mgExit, true], [MS().again, () => { MG.panel.hidden = true; if (MG.S && MG.S.dispose) MG.S.dispose(); MG.S = MG_GAMES[MG.game](); MG.wrap.style.background = MG.S.scene ? 'transparent' : ''; MG.S.start && MG.S.start(); }]]);
}
function mgUpdate(dt) {
  MG.t += dt; MG.dt = dt; const c = MG.cx; c.setTransform(MG.dpr, 0, 0, MG.dpr, 0, 0);
  if (MG.S) { if (!MG.S.intro && MG.panel.hidden) MG.S.step(dt); MG.S.draw(c, MG.w, MG.h); }
}
function mgDoors() { // the portals for these three doors: drawn and entered like the race's
  if (!G.collapsed || G.phase !== 'play' || RUN.on || MG.on || G.stage < 5) { MG.glow.forEach((s) => { s.visible = false; }); return; }
  const spots = WORLD.houseSpots || []; if (!MG.glow.length) MG_DOORS.forEach(([, game]) => MG.glow.push(makePortal(game)));
  let hit = null;
  MG_DOORS.forEach(([k, game], i) => {
    const p = spots[k], s = MG.glow[i]; if (!p) return; const d = runDoor(p), [x, z] = d.at(d.lx, d.hz + 0.45); s.position.set(x, groundY(x, z) + 1.35, z); s.rotation.y = p[2]; s.visible = true; animPortal(s, G.now + i * 2 + 7);
    const dx = P.x - p[0], dz = P.z - p[1], lx = dx * d.c - dz * d.s, lz = dx * d.s + dz * d.c; if (Math.abs(lx - d.lx) < 1.0 && lz > d.hz - 1.2 && lz < d.hz + 0.75) hit = [game, k];
  });
  if (!hit) MG.armed = true; else if (MG.armed && !AUTO.on) mgEnter(hit[0], hit[1]);
}

// small drawing helpers; the paintings and sprites were made with Higgsfield
const MGI = {}; function mgImg(n) { if (!MGI[n]) { const im = new Image(); im.src = `/assets/mg/${n}`; MGI[n] = im; } return MGI[n]; }
function mgCover(c, n, W, H) { // a painted background filling the screen like CSS cover; returns where it was drawn so things can sit on it
  if (MG.noCover) { c.clearRect(0, 0, W, H); return { x: 0, y: 0, w: W, h: H, at: (u, v) => [u * W, v * H] }; } // a game drawn in 3D underneath: no painting over it
  const im = mgImg(n), iw = im.naturalWidth || 864, ih = im.naturalHeight || 1536, k = Math.max(W / iw, H / ih), w = iw * k, h = ih * k, x = (W - w) / 2, y = (H - h) / 2;
  if (im.complete && im.naturalWidth) c.drawImage(im, x, y, w, h); else { c.fillStyle = '#2a2420'; c.fillRect(0, 0, W, H); }
  return { x, y, w, h, at: (u, v) => [x + u * w, y + v * h] };
}
const mgR = (a, b) => a + Math.random() * (b - a);
function mgSky(c, w, h, top, mid, bot) { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot); c.fillStyle = g; c.fillRect(0, 0, w, h); }
function mgStoneShape(seed, w, h) { // an irregular river stone as a closed path of points
  const pts = [], n = 11; let q = seed * 9301 + 49297; const r = () => { q = (q * 9301 + 49297) % 233280; return q / 233280; };
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 0.86 + r() * 0.16; pts.push([Math.cos(a) * w * 0.5 * k, Math.sin(a) * h * 0.5 * (0.9 + r() * 0.12)]); }
  return pts;
}
function mgDrawStone(c, x, y, s, label, glow) {
  c.save(); c.translate(x, y); c.rotate(s.rot || 0);
  const im = mgImg(s.img); c.shadowColor = glow ? 'rgba(255,214,140,.85)' : 'rgba(0,0,0,.45)'; c.shadowBlur = glow ? 24 : 10; c.shadowOffsetY = glow ? 0 : 4;
  if (im.complete && im.naturalWidth) c.drawImage(im, -s.w / 2, -s.h / 2, s.w, s.h); c.shadowColor = 'transparent';
  if (label) { c.font = `600 ${Math.max(13, Math.min(18, s.h * 0.32))}px var(--serif), serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; const t = label.length > 16 ? label.slice(0, 15) + '…' : label; c.fillStyle = 'rgba(255,250,238,.45)'; c.fillText(t, 0, 1.3); c.fillStyle = 'rgba(46,34,24,.88)'; c.fillText(t, 0, 0); } // carved: a dark cut with a light lip under it
  c.restore();
}

// ── 1. 기억의 돌 ─────────────────────────────────────────
function mgStones() {
  const T = MS().stones, S = { stack: [], cur: null, fall: null, n: 0, perfect: 0, carved: 0, camY: 0, done: false, words: [] };
  const mk = (i) => { const w = mgR(122, 156), h = w * mgR(0.5, 0.6), tone = mgR(0, 1); return { w, h, img: ['st1.webp', 'st2.webp', 'st3.webp'][i % 3], rot: 0, c1: `hsl(${32 + tone * 10},${14 + tone * 10}%,${70 - tone * 8}%)`, c2: `hsl(${28 + tone * 8},${16 + tone * 8}%,${46 - tone * 8}%)`, flecks: Array.from({ length: 26 }, () => [mgR(-w / 2, w / 2), mgR(-h / 2, h / 2), mgR(-1.6, 1.6)]), label: T.tribes[i], own: false }; };
  const bar = () => { MG.bar.innerHTML = ''; const b1 = document.createElement('button'), b2 = document.createElement('button'); b1.className = 'mgb'; b2.className = 'mgb ghost'; b1.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12h-2Z" fill="currentColor"/></svg><span>${T.mic}</span>`; b2.textContent = T.type; b1.addEventListener('click', listen); b2.addEventListener('click', write); MG.bar.append(b1, b2); };
  const carve = (t) => { t = (t || '').trim(); if (!t || !S.cur) return; S.cur.label = t.slice(0, 40); S.cur.own = true; S.words.push(t); stat('기억의 돌 감사 새김'); mgToast('“' + t.slice(0, 40) + '”', 2.6); };
  const listen = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) { mgToast(T.nomic, 3); write(); return; }
    if (MG.rec) { try { MG.rec.stop(); } catch { /* fine */ } return; }
    const r = new SR(); MG.rec = r; r.lang = { ko: 'ko-KR', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP', vi: 'vi-VN', tl: 'fil-PH', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', ur: 'ur-PK', ar: 'ar-SA' }[LANG] || 'en-US'; r.interimResults = true; r.maxAlternatives = 1;
    const b = MG.bar.querySelector('.mgb'); b.classList.add('rec'); b.querySelector('span').textContent = T.listening; stat('기억의 돌 음성 사용');
    let last = ''; r.onresult = (e) => { last = Array.from(e.results).map((x) => x[0].transcript).join(' '); if (S.cur) S.cur.label = last.slice(0, 40); };
    r.onerror = () => { mgToast(T.nomic, 3); }; r.onend = () => { MG.rec = null; b.classList.remove('rec'); b.querySelector('span').textContent = T.mic; if (last) carve(last); };
    try { r.start(); } catch { MG.rec = null; mgToast(T.nomic, 3); write(); }
  };
  const write = () => { MG.bar.innerHTML = ''; const f = document.createElement('form'); f.className = 'mgw'; f.innerHTML = `<input maxlength="40" placeholder="${T.placeholder}"><button class="mgb" type="submit">${T.ok}</button>`; f.addEventListener('submit', (e) => { e.preventDefault(); carve(f.querySelector('input').value); bar(); }); MG.bar.append(f); setTimeout(() => f.querySelector('input').focus(), 30); };
  S.start = () => { S.stack = []; S.n = 0; S.perfect = 0; S.carved = 0; S.words = []; S.done = false; S.cur = mk(0); S.camY = 0; S.hx = MG.w / 2; S.hy = MG.h * 0.84 - 150; bar(); mgTop(`${T.title}`, `1 / 12`); };
  S.press = () => { if (!S.cur || S.fall || S.done || !Number.isFinite(S.hx)) return; S.fall = { s: S.cur, x: S.hx, y: S.hy, vy: 0 }; S.cur = null; buzz(6); };
  S.step = (dt) => {
    const W = MG.w, H = MG.h, ground = H * 0.84, top = S.stack.length ? S.stack[S.stack.length - 1] : null, topY = top ? top.y - top.s.h / 2 : ground;
    S.camY = damp(S.camY, Math.max(0, H * 0.62 - topY + 0), 4, dt); // the view rises with the pile
    if (S.cur) { const sp = 1.3 + S.n * 0.07; S.hx = W / 2 + Math.sin(MG.t * sp) * Math.min(W * 0.32, 170); S.hy = topY - 150 - S.camY * 0; }
    const f = S.fall; if (f) { f.vy += 1800 * dt; f.y += f.vy * dt; const land = topY - f.s.h / 2;
      if (f.y >= land) { const tx = top ? top.x : W / 2, half = (f.s.w + (top ? top.s.w : f.s.w * 2)) / 2, ov = 1 - Math.abs(f.x - tx) / half;
        if (top && ov < 0.42) { f.slide = (f.slide || 0) + dt; f.x += Math.sign(f.x - tx) * 260 * dt; f.s.rot += Math.sign(f.x - tx) * 2.4 * dt; if (f.y > H + 200 - S.camY) { S.fall = null; S.cur = f.s; f.s.rot = 0; mgToast(T.fell); stat('기억의 돌 미끄러짐'); } }
        else { f.y = land; const off = top ? f.x - tx : 0; if (Math.abs(off) < 9) { S.perfect++; mgToast(T.perfect, 1.2); sfxPick(); } else drum(0.5); f.s.rot = (top ? Math.max(-0.08, Math.min(0.08, off / 600)) : 0); S.stack.push({ s: f.s, x: f.x, y: f.y }); if (f.s.own) S.carved++; S.fall = null; S.n++; buzz(12);
          if (S.n >= 12) { S.done = true; MG.bar.innerHTML = ''; play('chime', 0.6); setTimeout(() => mgAsk(T, () => mgEnd([[T.res[0], 12], [T.res[1], S.perfect], [T.res[2], S.carved]], T.done)), 1400); } else { S.cur = mk(S.n); mgTop(T.title, `${S.n + 1} / 12`); } } }
    }
  };
  S.draw = (c, W, H) => {
    c.save(); c.translate(0, S.camY * 0.35); mgCover(c, 'bg_stones.jpg', W, H + 2); c.restore(); // the painted riverbed drifts down a little as the pile rises
    if (S.camY > 0) { c.fillStyle = `rgba(30,24,30,${Math.min(0.3, S.camY / 1200)})`; c.fillRect(0, 0, W, H); }
    for (const st of S.stack) mgDrawStone(c, st.x, st.y + S.camY, st.s, st.s.label, false);
    if (S.fall) mgDrawStone(c, S.fall.x, S.fall.y + S.camY, S.fall.s, S.fall.s.label, true);
    if (S.cur && !S.done) { c.strokeStyle = 'rgba(255,240,210,.18)'; c.lineWidth = 1; c.setLineDash([3, 6]); c.beginPath(); c.moveTo(S.hx, S.hy + S.camY + 30); c.lineTo(S.hx, H); c.stroke(); c.setLineDash([]); mgDrawStone(c, S.hx, S.hy + S.camY, S.cur, S.cur.label, true); }
  };
  return S;
}

// ── 2. 일곱 번의 나팔 ─────────────────────────────────────
function mgHorn() {
  const T = MS().horn, BEAT = 60 / 88, S = { notes: [], t: -2, hit: 0, total: 0, kept: 0, quiet: 0, acc: [], fx: [], day: 0, end: 0, shout: false, walls: 1, cur: null };
  const build = () => { // seven days: a few blasts and then a stretch of silence; the seventh, seven rounds, then the long blast
    let at = 0; S.notes = []; S.days = [];
    for (let d = 0; d < 7; d++) {
      S.days.push(at); const n = d < 6 ? 4 + d : 12;
      for (let i = 0; i < n; i++) { const long = i % 4 === 3 || (d === 6 && i === n - 1); S.notes.push({ t: at, len: long ? (d === 6 && i === n - 1 ? 3.2 : 1.6) * BEAT : 0, done: false, ok: null }); at += (long ? 2.2 : 1) * BEAT; }
      if (d < 6) { S.notes.push({ t: at + BEAT * 0.5, quiet: true, len: BEAT * 3, broke: false }); at += BEAT * 4.5; }
    }
    S.endAt = at + BEAT; S.total = S.notes.filter((n) => !n.quiet).length; S.quiet = S.notes.filter((n) => n.quiet).length;
  };
  const blast = (long) => { const h = cue('shofar', long ? 0.55 : 0.4, 1, long ? 0 : 0.32); if (h) { h.s.playbackRate.value = long ? 1 : 1.12 + Math.random() * 0.06; if (!long) h.g.gain.setTargetAtTime(0, SND.ctx.currentTime + 0.22, 0.05); } return h; };
  S.start = () => { build(); S.t = -2.2; S.hit = 0; S.kept = 0; S.acc = []; S.fx = []; S.end = 0; S.shout = false; S.walls = 1; MG.bar.innerHTML = ''; mgTop(T.day(0), ''); };
  S.press = () => {
    if (S.shout) return; const n = S.notes.find((x) => !x.done && !x.quiet && Math.abs(x.t - S.t) < 0.26);
    const q = S.notes.find((x) => x.quiet && S.t > x.t && S.t < x.t + x.len); if (q && !q.broke) { q.broke = true; mgToast(T.broke, 1.6); buzz([20, 30, 20]); return; }
    if (!n) return; const e = Math.abs(n.t - S.t); n.done = true; n.ok = e < 0.11 ? 2 : 1; S.acc.push(e); S.hit++; S.fx.push({ t: 0, txt: n.ok === 2 ? T.great : T.good }); buzz(8);
    if (n.len) { S.cur = n; S.curH = blast(true); } else blast(false);
  };
  S.release = () => { if (S.cur) { const n = S.cur; S.cur = null; if (S.curH) S.curH.g.gain.setTargetAtTime(0, SND.ctx.currentTime, 0.06); if (S.t < n.t + n.len - 0.25) { n.ok = 1; } } };
  S.step = (dt) => {
    if (S.end) { S.end += dt; S.walls = Math.max(0, 1 - S.end / 2.2); return; }
    S.t += dt; for (const n of S.notes) { if (!n.done && !n.quiet && S.t - n.t > 0.26) { n.done = true; n.ok = 0; S.fx.push({ t: 0, txt: T.miss }); } if (n.quiet && !n.counted && S.t > n.t + n.len) { n.counted = true; if (!n.broke) S.kept++; } }
    const d = S.days.filter((x) => S.t >= x - 0.5).length - 1; if (d !== S.day && d >= 0) { S.day = d; mgTop(T.day(d), ''); }
    if (S.cur && S.t > S.cur.t + S.cur.len && S.curH) { S.curH.g.gain.setTargetAtTime(0, SND.ctx.currentTime, 0.1); S.cur = null; }
    S.fx = S.fx.filter((f) => (f.t += dt) < 0.8);
    if (S.t > S.endAt && !S.shout) { S.shout = true; MG.bar.innerHTML = ''; const b = document.createElement('button'); b.className = 'mgb big'; b.textContent = T.shoutBtn; b.addEventListener('click', () => { MG.bar.innerHTML = ''; play('shout', 0.9); play('collapse', 1); buzz([80, 40, 300]); S.end = 0.001; stat('나팔 게임 외침'); const acc = S.acc.length ? Math.round((S.acc.filter((e) => e < 0.11).length * 100 + S.acc.filter((e) => e >= 0.11).length * 60) / S.total) : 0; const nn = S.notes.filter((x) => !x.quiet); setTimeout(() => mgEnd([[LANG === 'ko' ? '점수' : 'Score', (S.score || 0).toLocaleString()], ['EXCELLENT', nn.filter((x) => x.ok === 2).length], ['GOOD', nn.filter((x) => x.ok === 1).length], ['MISS', nn.filter((x) => x.ok === 0 || x.ok == null).length], [T.res[0], `${S.hit} / ${S.total}`], [T.res[1], `${S.kept} / ${S.quiet}`], [T.res[2], `${acc}%`], [MS().horn.best || 'Best combo', S.best || 0]], T.done), 2600); }); MG.bar.append(b); mgToast(T.shout, 3); }
  };
  S.draw = (c, W, H) => {
    const sh = S.end ? Math.sin(S.end * 60) * 5 * S.walls : 0; c.save(); c.translate(sh, 0); const R = mgCover(c, 'bg_horn.jpg', W, H); c.restore();
    if (S.end) { const [wx, wy] = R.at(0.5, 0.44), k = Math.min(1, S.end / 1.6); // the wall goes down in a rolling cloud of dust
      for (let i = 0; i < 7; i++) { const x = wx + (i - 3) * W * 0.17, r = (60 + i * 7) * (0.6 + k * 1.4), gr = c.createRadialGradient(x, wy, 4, x, wy, r); gr.addColorStop(0, `rgba(214,182,140,${0.85 * k})`); gr.addColorStop(1, 'rgba(214,182,140,0)'); c.fillStyle = gr; c.beginPath(); c.arc(x, wy - k * 20, r, 0, 7); c.fill(); } }
    const ly = H * 0.72, hx = 70, pxs = Math.min(190, W * 0.38); // the lane: rings fly in from the right to the horn on the left
    c.fillStyle = 'rgba(20,16,12,.32)'; c.fillRect(0, ly - 34, W, 68);
    for (const n of S.notes) { const x = hx + (n.t - S.t) * pxs; if (x > W + 80 || x + (n.len || 0) * pxs < -40) continue;
      if (n.quiet) { c.fillStyle = n.broke ? 'rgba(190,90,70,.35)' : 'rgba(230,224,214,.22)'; c.fillRect(x, ly - 30, n.len * pxs, 60); c.fillStyle = 'rgba(255,250,240,.7)'; c.font = '600 13px var(--sans), sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(T.silence, x + 10, ly); continue; }
      if (n.len) { c.fillStyle = n.ok === 0 ? 'rgba(120,100,80,.35)' : 'rgba(241,211,156,.45)'; c.fillRect(x, ly - 9, n.len * pxs, 18); }
      if (!n.done || n.len) { c.beginPath(); c.arc(x, ly, 17, 0, 7); c.fillStyle = n.done ? (n.ok ? 'rgba(255,236,190,.35)' : 'rgba(120,100,80,.4)') : '#f1d39c'; c.fill(); c.beginPath(); c.arc(x, ly, 9, 0, 7); c.fillStyle = 'rgba(120,80,30,.55)'; c.fill(); } }
    const pulse = MG.down ? 1.12 : 1; c.save(); c.translate(hx, ly); c.scale(pulse, pulse); c.beginPath(); c.arc(0, 0, 26, 0, 7); c.fillStyle = 'rgba(255,240,205,.22)'; c.fill(); c.restore();
    if (!MG.hornImg) { MG.hornImg = new Image(); MG.hornImg.src = '/assets/run/horn.png'; } if (MG.hornImg.complete) c.drawImage(MG.hornImg, hx - 30, ly - 30, 60, 60);
    for (const f of S.fx) { c.globalAlpha = 1 - f.t / 0.8; c.fillStyle = '#fff3da'; c.font = '700 16px var(--sans), sans-serif'; c.textAlign = 'center'; c.fillText(f.txt, hx, ly - 48 - f.t * 30); c.globalAlpha = 1; }
    const pr = Math.max(0, Math.min(1, S.t / S.endAt)); c.fillStyle = 'rgba(255,240,210,.18)'; c.fillRect(20, H - 26, W - 40, 4); c.fillStyle = '#f1d39c'; c.fillRect(20, H - 26, (W - 40) * pr, 4);
  };
  return S;
}

// ── 3. 라합의 붉은 줄 ─────────────────────────────────────
function mgCord() {
  const T = MS().cord, S = { men: 0, y: 0, seen: 0, t: 0, held: false, freeze: 0, done: false, tie: false, tied: 0, torches: [], stars: Array.from({ length: 70 }, () => [Math.random(), Math.random() * 0.5, Math.random()]) };
  S.start = () => { S.men = 0; S.y = 0; S.seen = 0; S.t = 0; S.done = false; S.tie = false; S.tied = 0; S.freeze = 0; S.torches = [{ ph: 0, sp: 0.42, amp: 0.38 }, { ph: 2.4, sp: 0.31, amp: 0.3 }]; mgTop(T.title, '0 / 2'); MG.bar.innerHTML = ''; };
  const geo = (W, H) => { const im = mgImg('bg_cord.jpg'), iw = im.naturalWidth || 864, ih = im.naturalHeight || 1536, k = Math.max(W / iw, H / ih), ox = (W - iw * k) / 2, oy = (H - ih * k) / 2; return { x: ox + 0.553 * iw * k, top: oy + 0.29 * ih * k, bot: oy + 0.9 * ih * k }; }; // the window sill in the painting, and the foot of the wall
  const torchAt = (tr, W, H) => { const g = geo(W, H); return [g.x + Math.sin(MG.t * tr.sp + tr.ph) * W * tr.amp, g.top + 40 + (0.5 + 0.5 * Math.sin(MG.t * tr.sp * 1.7 + tr.ph * 2)) * (g.bot - g.top - 60)]; };
  S.press = (x, y) => { if (S.tie) { const g = geo(MG.w, MG.h); if (Math.hypot(x - g.x, y - (g.top - 20)) < 110) { S.tie = false; S.tied = 0.001; play('chime', 0.6); buzz(20); stat('라합 붉은 줄 맴'); setTimeout(() => mgEnd([[T.res[0], 2], [T.res[1], S.seen], [T.res[2], Math.round(S.t) + 's']], T.done), 1800); } } };
  S.step = (dt) => {
    const W = MG.w, H = MG.h, g = geo(W, H); if (S.tied) { S.tied += dt; return; } if (S.done) return; S.t += dt;
    if (S.freeze > 0) { S.freeze -= dt; return; }
    const moving = MG.down && !S.tie; if (moving) S.y = Math.min(1, S.y + dt * 0.16);
    const py = g.top + 30 + S.y * (g.bot - g.top - 30);
    for (const tr of S.torches) { const [tx, ty] = torchAt(tr, W, H), r = Math.min(W, H) * 0.13; if (moving && Math.hypot(tx - g.x, ty - py) < r) { S.seen++; S.y = Math.max(0, S.y - 0.18); S.freeze = 1.1; mgToast(T.caught, 1.5); buzz([30, 30, 60]); stat('라합 게임 들킴'); break; } }
    if (S.y >= 1) { S.men++; mgTop(T.title, `${S.men} / 2`); mgToast(T.safe, 2.4); sfxPick(); S.y = 0; S.freeze = 1.4; if (S.men >= 2) { S.done = true; setTimeout(() => { S.tie = true; mgToast(T.tie, 4); }, 1500); } }
  };
  S.draw = (c, W, H) => {
    const g = geo(W, H); mgCover(c, 'bg_cord.jpg', W, H);
    for (const tr of S.torches) { const [tx, ty] = torchAt(tr, W, H), r = Math.min(W, H) * 0.13, gr = c.createRadialGradient(tx, ty, 4, tx, ty, r); gr.addColorStop(0, 'rgba(255,196,120,.5)'); gr.addColorStop(0.6, 'rgba(255,170,80,.16)'); gr.addColorStop(1, 'rgba(255,170,80,0)'); c.fillStyle = gr; c.beginPath(); c.arc(tx, ty, r, 0, 7); c.fill(); c.fillStyle = '#ffe2a8'; c.beginPath(); c.arc(tx, ty, 3.5 + Math.sin(MG.t * 20) * 0.6, 0, 7); c.fill(); }
    const py = g.top + 30 + S.y * (g.bot - g.top - 30), cordTo = S.tied ? g.top + 70 : S.done ? g.top + 4 : py - 10;
    c.strokeStyle = S.tied ? `rgba(220,40,40,${0.8 + 0.2 * Math.sin(MG.t * 4)})` : '#b8262a'; c.lineWidth = S.tied ? 5 : 3; c.beginPath(); c.moveTo(g.x + 14, g.top); c.lineTo(g.x + 14, cordTo); c.stroke();
    if (S.tied) { const gr = c.createRadialGradient(g.x, g.top - 20, 6, g.x, g.top - 20, 90 + S.tied * 30); gr.addColorStop(0, 'rgba(240,70,60,.35)'); gr.addColorStop(1, 'rgba(240,70,60,0)'); c.fillStyle = gr; c.beginPath(); c.arc(g.x, g.top - 20, 90 + S.tied * 30, 0, 7); c.fill(); }
    const spy = mgImg('spy.webp'), sh2 = Math.min(110, H * 0.13), sw = sh2 * 0.67;
    if (!S.done && S.men < 2 && spy.complete) c.drawImage(spy, g.x + 14 - sw * 0.553, py - sh2 * 0.45, sw, sh2);
    for (let i = 0; i < S.men; i++) { if (!spy.complete) break; c.globalAlpha = 0.85; c.drawImage(spy, W * 0.06 + i * sw * 0.7, g.bot - sh2 * 0.95, sw * 0.8, sh2 * 0.8); c.globalAlpha = 1; }
    if (S.tie) { const a = 0.35 + 0.3 * Math.sin(MG.t * 5), gr = c.createRadialGradient(g.x, g.top - 20, 10, g.x, g.top - 20, 70); gr.addColorStop(0, `rgba(255,226,170,${a})`); gr.addColorStop(1, 'rgba(255,226,170,0)'); c.fillStyle = gr; c.beginPath(); c.arc(g.x, g.top - 20, 70, 0, 7); c.fill(); }
  };
  return S;
}


// the child's question (Joshua 4:6–7): what the stones mean, answered before the result
function mgAsk(T, next) {
  const opts = T.answers.map((a, i) => [a, i]).sort(() => Math.random() - 0.5);
  mgPanel(`<small class="rcap">${T.askRef}</small><h2 style="font-size:20px">${T.ask.replace('\n', '<br>')}</h2>`, []);
  const row = MG.panel.querySelector('.row'); row.style.flexDirection = 'column'; row.style.gap = '8px';
  for (const [[text, ok]] of opts) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small ghost'; b.style.whiteSpace = 'normal'; b.style.lineHeight = '1.35'; b.textContent = text;
    b.addEventListener('click', () => { stat('기억의 돌 아이 질문:' + (ok ? '맞음' : '다름')); if (ok) { play('chime', 0.5); sfxPick(); } else drum(0.4);
      mgPanel(`<small class="rcap">${T.askRef}</small><h2 style="font-size:19px">${ok ? '✓' : ''} ${T.answers[0][0]}</h2><p>${ok ? T.right : T.wrong}</p>`, [['→', next]]); });
    row.append(b); }
}

// ── 4. 행렬을 세우라 (Joshua 6:6–9): set the procession in order, then turn road pieces to join the camp to the city ──
// the slabs of the road puzzle, each drawn once from a height map and lit from the upper left: limestone, a soft worn edge,
// a groove of trodden earth across it (with a pebble or two), and, once the road reaches it from the camp, warm light lying in the groove
const OTILE = { cache: new Map(), noise: null };
function orderNoise() {
  if (OTILE.noise) return OTILE.noise; const n = 128, cv = document.createElement('canvas'); cv.width = cv.height = n; const c = cv.getContext('2d'); c.fillStyle = '#808080'; c.fillRect(0, 0, n, n);
  for (const [k, a] of [[5, 0.55], [14, 0.4], [40, 0.25], [128, 0.16]]) { const s2 = document.createElement('canvas'); s2.width = s2.height = k; const x = s2.getContext('2d'), d = x.createImageData(k, k); for (let i = 0; i < k * k; i++) { const v = Math.random() * 255; d.data[i * 4] = d.data[i * 4 + 1] = d.data[i * 4 + 2] = v; d.data[i * 4 + 3] = 255; } x.putImageData(d, 0, 0); c.globalAlpha = a; c.imageSmoothingEnabled = true; c.drawImage(s2, 0, 0, n, n); }
  OTILE.noise = c.getImageData(0, 0, n, n).data; return OTILE.noise;
}
function orderTile(b, on, ts, vr = 0) {
  const key = `${b}|${on ? 1 : 0}|${Math.round(ts)}|${vr}`; if (OTILE.cache.has(key)) return OTILE.cache.get(key);
  const K = 2, P = Math.round(ts * K), M = 12 * K, ins = 3 * K, rad = 10 * K, mk = () => { const cv = document.createElement('canvas'); cv.width = P; cv.height = P; return cv; };
  const rrp = (c, x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
  const blurA = (cv, f) => { const small = document.createElement('canvas'), w = Math.max(4, Math.round(P / f)); small.width = small.height = w; const x = small.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(cv, 0, 0, w, w); const out = mk(), o = out.getContext('2d'); o.imageSmoothingEnabled = true; o.drawImage(small, 0, 0, P, P); return o.getImageData(0, 0, P, P).data; };
  const slab = mk(); { const x = slab.getContext('2d'); x.fillStyle = '#fff'; rrp(x, ins, ins, P - ins * 2, P - ins * 2, rad); x.fill(); }
  const road = mk(); { const x = road.getContext('2d'); x.strokeStyle = '#fff'; x.lineCap = 'round'; x.lineWidth = ts * 0.34 * K; x.beginPath(); for (const [dx, dy, bit] of [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]]) if (b & bit) { x.moveTo(P / 2, P / 2); x.lineTo(P / 2 + (dx * P) / 2, P / 2 + (dy * P) / 2); } x.stroke(); }
  const As = slab.getContext('2d').getImageData(0, 0, P, P).data, Ar = road.getContext('2d').getImageData(0, 0, P, P).data, Bs = blurA(slab, 5), Br = blurA(road, 5), N = orderNoise();
  const H = new Float32Array(P * P); for (let i = 0; i < P * P; i++) H[i] = (Bs[i * 4 + 3] / 255) * 0.8 - (Br[i * 4 + 3] / 255) * 0.3;
  const face = mk(), fx = face.getContext('2d'), img = fx.createImageData(P, P), D = img.data, L = [-0.45, -0.65, 0.62], ll = Math.hypot(...L); L[0] /= ll; L[1] /= ll; L[2] /= ll;
  const st = on ? [236, 220, 184] : [220, 204, 172], er = on ? [250, 214, 140] : [166, 138, 100], ox = vr * 37, oy = vr * 53;
  for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { const i = y * P + x, a = As[i * 4 + 3]; if (!a) continue;
    const hx = H[i + (x < P - 1 ? 1 : 0)] - H[i - (x > 0 ? 1 : 0)], hy = H[i + (y < P - 1 ? P : 0)] - H[i - (y > 0 ? P : 0)], s5 = 5, nx = -hx * s5, ny = -hy * s5, nl = Math.hypot(nx, ny, 1), dif = Math.max(0, (nx * L[0] + ny * L[1] + L[2]) / nl);
    const nz = (N[(((y + oy) & 127) * 128 + ((x + ox) & 127)) * 4] - 128) / 128, w = Math.min(1, Math.max(0, (Br[i * 4 + 3] / 255 - 0.2) / 0.55)), lit = 0.5 + 0.62 * dif;
    for (let ch = 0; ch < 3; ch++) { const base = st[ch] * (1 + nz * 0.14), earth = er[ch] * (1 + nz * (on ? 0.08 : 0.24)); let v = (base * (1 - w) + earth * w) * lit; if (on) v += w * [60, 40, 8][ch] * 0.6; D[i * 4 + ch] = Math.max(0, Math.min(255, v)); }
    D[i * 4 + 3] = a; }
  fx.putImageData(img, 0, 0);
  { let q = b * 131 + vr * 977 + 7; const rnd = () => ((q = (q * 9301 + 49297) % 233280) / 233280); fx.save(); fx.globalCompositeOperation = 'source-atop'; // a few pebbles and dark grains in the track, never on the clean stone
    for (let n = 0; n < 14; n++) { const px = Math.floor(rnd() * P), py = Math.floor(rnd() * P), i = py * P + px; if (Ar[i * 4 + 3] < 200) continue; const r0 = (0.6 + rnd() * (n < 3 ? 2.2 : 0.8)) * K; fx.fillStyle = on ? 'rgba(150,104,40,.55)' : 'rgba(92,72,48,.6)'; fx.beginPath(); fx.ellipse(px, py, r0 * 1.3, r0, rnd() * 3, 0, 7); fx.fill(); if (n < 3) { fx.fillStyle = 'rgba(255,248,230,.35)'; fx.beginPath(); fx.arc(px - r0 * 0.4, py - r0 * 0.4, r0 * 0.4, 0, 7); fx.fill(); } }
    fx.restore(); }
  const out = document.createElement('canvas'); out.width = P; out.height = P + M; const o = out.getContext('2d');
  o.save(); o.shadowColor = 'rgba(0,0,0,.5)'; o.shadowBlur = 10 * K; o.shadowOffsetY = 6 * K; o.fillStyle = on ? '#7e5e2e' : '#5e4b36'; rrp(o, ins, ins + 5 * K, P - ins * 2, P - ins * 2, rad); o.fill(); o.restore(); // its own shadow on the sand, and the side of the slab under its top
  { const g = o.createLinearGradient(0, P - ins * 2, 0, P + 5 * K); g.addColorStop(0, on ? '#9a7640' : '#76604a'); g.addColorStop(1, on ? '#6e5124' : '#4e3f2e'); o.fillStyle = g; rrp(o, ins, ins + 5 * K, P - ins * 2, P - ins * 2, rad); o.fill(); }
  o.drawImage(face, 0, 0);
  OTILE.cache.set(key, out); return out;
}
function mgOrder() {
  const T = MS().order, N = 5, S = { phase: 1, slots: [null, null, null, null], deck: [], tries: 0, turns: 0, t0: 0, shake: 0, grid: [], lit: new Set(), walk: -1, path: [], done: false, pop: [], pulse: {}, winT: null, okT: null };
  const R = (m) => ((m << 1) | (m >> 3)) & 15, DIR = [[-1, 0, 1, 4], [0, 1, 2, 8], [1, 0, 4, 1], [0, -1, 8, 2]]; // N E S W: row step, col step, my bit, its bit
  const makeGrid = () => { // a winding road from the camp (below the bottom-left piece) to the city (above the top-right), the rest random pieces, all turned at random
    let path = null; for (let tries = 0; tries < 200 && !path; tries++) { const seen = new Set(), st = [[N - 1, 0]]; const go = (r, c) => { if (r === 0 && c === N - 1) return true; for (const d of DIR.slice().sort(() => Math.random() - 0.5)) { const nr = r + d[0], nc = c + d[1], k = nr * N + nc; if (nr < 0 || nc < 0 || nr >= N || nc >= N || seen.has(k)) continue; seen.add(k); st.push([nr, nc]); if (go(nr, nc)) return true; st.pop(); } return false; }; seen.add((N - 1) * N); if (go(N - 1, 0) && st.length >= N * 2 + 1 && st.length <= 15) path = st; }
    if (!path) path = [[4, 0], [3, 0], [2, 0], [1, 0], [0, 0], [0, 1], [0, 2], [0, 3], [0, 4]];
    const m = Array(N * N).fill(0), on = new Set();
    path.forEach(([r, c], i) => { let b = 0; const nb = (q) => { const [qr, qc] = q; DIR.forEach((d) => { if (r + d[0] === qr && c + d[1] === qc) b |= d[2]; }); }; if (i === 0) b |= 4; else nb(path[i - 1]); if (i === path.length - 1) b |= 1; else nb(path[i + 1]); m[r * N + c] = b; on.add(r * N + c); });
    for (let k = 0; k < N * N; k++) if (!on.has(k)) m[k] = Math.random() < 0.5 ? 5 : 3;
    S.tgt = m.slice(); S.hints = 0;
    S.grid = m.map((b) => { let x = b; const n = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) x = R(x); return { b: x, rot: 0, ang: 0 }; }); S.sol = path; light();
  };
  const light = () => { // which pieces the road reaches from the camp
    S.lit = new Set(); const st = []; if (S.grid[(N - 1) * N].b & 4) { st.push((N - 1) * N); S.lit.add((N - 1) * N); }
    while (st.length) { const k = st.pop(), r = Math.floor(k / N), c = k % N, b = S.grid[k].b; for (const d of DIR) { if (!(b & d[2])) continue; const nr = r + d[0], nc = c + d[1]; if (nr < 0 || nc < 0 || nr >= N || nc >= N) continue; const q = nr * N + nc; if (S.lit.has(q) || !(S.grid[q].b & d[3])) continue; S.lit.add(q); st.push(q); } }
    S.won = S.lit.has(N - 1) && (S.grid[N - 1].b & 1);
  };
  const lay = (W, H) => { // where things sit on this screen
    const top = 112, slotW = Math.min(W * 0.21, 110), gap = Math.min(10, W * 0.02), x0 = (W - (slotW * 4 + gap * 3)) / 2;
    const cardW = Math.min(W * 0.4, 190), cy = top + slotW + 160;
    const gs = Math.min(W * 0.88, H - 260, 460), gx = (W - gs) / 2, gy = Math.max(150, (H - gs) / 2 + 20);
    return { slotW, gap, x0, top, cardW, cy, gs, gx, gy, ts: gs / N };
  };
  S.start = () => { S.phase = 1; S.slots = [null, null, null, null]; S.deck = [0, 1, 2, 3].sort(() => Math.random() - 0.5); if (S.deck.join() === '0,1,2,3') S.deck.reverse(); S.tries = 0; S.turns = 0; S.t0 = MG.t; S.done = false; S.walk = -1; S.winT = null; S.pulse = {}; mgTop(T.title, T.p1); MG.bar.innerHTML = ''; };
  const check = () => { S.tries++; if (S.slots.every((v, i) => v === i)) { play('chime', 0.5); sfxPick(); mgToast(T.right, 1.6); stat('행렬 순서 맞춤:' + S.tries); setTimeout(() => { S.phase = 2; makeGrid(); mgTop(T.title, T.p2); hintBar(); }, 1300); }
    else { S.shake = 0.5; drum(0.4); buzz(30); mgToast(S.tries >= 2 ? T.hint : T.wrong, 2.4); setTimeout(() => { S.slots.forEach((v, i) => { if (v !== i && v != null) { S.deck.push(v); S.slots[i] = null; } }); }, 600); } };
  S.press = (x, y) => {
    const L = lay(MG.w, MG.h);
    if (S.phase === 1) {
      for (let i = 0; i < 4; i++) { const sx = L.x0 + i * (L.slotW + L.gap); if (x > sx && x < sx + L.slotW && y > L.top && y < L.top + L.slotW && S.slots[i] != null) { S.deck.push(S.slots[i]); S.slots[i] = null; buzz(6); return; } }
      S.deck.forEach((v, j) => { const [cx, cy] = cardAt(L, j); if (Math.abs(x - cx) < L.cardW / 2 && Math.abs(y - cy) < L.cardW / 2) { const e = S.slots.indexOf(null); if (e < 0) return; S.slots[e] = v; S.deck.splice(j, 1); drum(0.3); buzz(8); if (S.slots.every((q) => q != null)) setTimeout(check, 350); } });
      return;
    }
    if (S.phase === 2 && S.walk < 0) { const c = Math.floor((x - L.gx) / L.ts), r = Math.floor((y - L.gy) / L.ts); if (c < 0 || r < 0 || c >= N || r >= N) return; const g = S.grid[r * N + c], was = new Set(S.lit); g.b = R(g.b); g.rot += Math.PI / 2; S.turns++; buzz(5); drum(0.18); light(); joined(was);
      if (S.won) { win(); stat('행렬 길 이음:' + S.turns); } }
  };
  const joined = (was) => { let n = 0; S.lit.forEach((k) => { if (!was.has(k)) { S.pulse[k] = MG.t + n * 0.05; n++; } }); if (n) { mgNote(S.lit.size - 1); buzz(12); } }; // each piece the road newly reaches lifts and sounds one note higher
  const win = () => { S.walk = 0; S.path = trace(); S.winT = MG.t; cue('shofar', 0.5); play('chime', 0.6); buzz([40, 40, 160]); mgToast(T.walk, 2.6); MG.bar.innerHTML = ''; };
  const trace = () => { // the road from the camp to the city, piece by piece, for the procession to walk
    const out = [], seen = new Set(); let k = (N - 1) * N, from = 4; while (k != null && !seen.has(k)) { seen.add(k); out.push(k); const r = Math.floor(k / N), c = k % N, b = S.grid[k].b; let nx = null; for (const d of DIR) { if (d[2] === from || !(b & d[2])) continue; const nr = r + d[0], nc = c + d[1]; if (nr < 0 || nc < 0 || nr >= N || nc >= N) continue; const q = nr * N + nc; if (S.lit.has(q) && !seen.has(q) && (S.grid[q].b & d[3])) { nx = q; from = d[3]; break; } } k = nx; } return out; };
  S.dbg = { check: () => check() }; // for the test harness
  const hintBar = () => { MG.bar.innerHTML = ''; const b = document.createElement('button'); b.className = 'mgb'; b.textContent = T.hint2; b.addEventListener('click', hint); MG.bar.append(b); S.p2 = MG.t; S.solveBtn = false; };
  const solveAll = () => { if (S.phase !== 2 || S.walk >= 0) return; const was = new Set(S.lit); for (const [r, cc] of S.sol) { const k = r * N + cc, g = S.grid[k]; let n = 0; while (g.b !== S.tgt[k] && n++ < 4) { g.b = R(g.b); g.rot += Math.PI / 2; } } S.shown = true; stat('행렬 정답 보기'); light(); joined(was); if (S.won) win(); }; // for anyone who would rather see it done
  const hint = () => { // turn the first wrong piece on the way into place, and show which one it was
    if (S.phase !== 2 || S.walk >= 0) return; for (const [r, cc] of S.sol) { const k = r * N + cc, g = S.grid[k]; if (g.b === S.tgt[k]) continue; let n = 0; while (g.b !== S.tgt[k] && n++ < 4) { g.b = R(g.b); g.rot += Math.PI / 2; } const was = new Set(S.lit); S.hk = k; S.hT = MG.t + 1.4; S.hints++; stat('행렬 힌트'); buzz(8); light(); joined(was); if (S.won) win(); return; }
  };
  const cardAt = (L, j) => { const col = j % 2, row = Math.floor(j / 2); return [MG.w / 2 + (col - 0.5) * (L.cardW + 14), L.cy + row * (L.cardW + 34)]; };
  S.step = (dt) => { if (S.phase === 2 && S.walk < 0 && !S.solveBtn && S.p2 != null && MG.t - S.p2 > 45) { S.solveBtn = true; const b = document.createElement('button'); b.className = 'mgb ghost'; b.textContent = T.solve; b.addEventListener('click', solveAll); MG.bar.append(b); mgToast(T.solveTip, 2.6); } if (S.shake > 0) S.shake -= dt; S.grid.forEach((g) => { g.ang = damp(g.ang, g.rot, 14, dt); }); if (S.walk >= 0 && !S.done) { S.walk += dt * (S.walk < 0.01 ? 0 : 1.9) + (S.walk < 0.01 && MG.t - S.winT > 1.1 ? 0.02 : 0); if (S.walk > S.path.length + 3.2) { S.done = true; play('chime', 0.6); mgEnd([[T.res[0], S.tries], [T.res[1], S.turns], [T.res[2], Math.round(MG.t - S.t0) + T.sec], [T.res[3], S.hints || 0]], T.done); } } };
  const card = (c, v, x, y, w, alpha = 1) => { const im = mgImg('pd' + v + '.webp'); c.save(); c.globalAlpha = alpha; c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 14; c.shadowOffsetY = 7; c.fillStyle = '#a8916a'; c.beginPath(); if (c.roundRect) c.roundRect(x - w / 2, y - w / 2 + 5, w, w, 12); else c.rect(x - w / 2, y - w / 2 + 5, w, w); c.fill(); c.shadowColor = 'transparent'; /* the card is a slab with an edge under it */ c.fillStyle = '#efe2c6'; c.beginPath(); if (c.roundRect) c.roundRect(x - w / 2, y - w / 2, w, w, 12); else c.rect(x - w / 2, y - w / 2, w, w); c.fill(); c.shadowColor = 'transparent'; c.clip(); if (im.complete && im.naturalWidth) c.drawImage(im, x - w / 2, y - w / 2, w, w);
    c.fillStyle = 'rgba(30,22,14,.62)'; c.fillRect(x - w / 2, y + w / 2 - Math.max(22, w * 0.2), w, Math.max(22, w * 0.2)); c.fillStyle = '#f6e7c8'; let fs = Math.max(10, Math.min(15, w * 0.085)); c.font = `600 ${fs}px Pretendard, sans-serif`; while (fs > 8 && c.measureText(T.cards[v]).width > w * 0.9) { fs -= 0.5; c.font = `600 ${fs}px Pretendard, sans-serif`; } c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(T.cards[v], x, y + w / 2 - Math.max(11, w * 0.1)); c.restore(); };
  S.draw = (c, W, H) => {
    mgCover(c, 'bg_order2.jpg', W, H); c.fillStyle = S.phase === 1 ? 'rgba(24,18,14,.34)' : 'rgba(24,18,14,.2)'; c.fillRect(0, 0, W, H); const L = lay(W, H);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(246,231,200,.9)'; c.font = '500 13px Pretendard, sans-serif';
    if (S.phase === 1) {
      { const vl = T.verse.replace(/[“”]/g, '').split('\n'); c.font = '500 13px Pretendard, sans-serif'; c.fillStyle = 'rgba(246,231,200,.85)'; vl.forEach((ln, k) => c.fillText(ln.trim(), W / 2, L.top + L.slotW + 44 + k * 19, W - 30)); } // the verse sits under the row, clear of the messages at the top
      const sh = S.shake > 0 ? Math.sin(S.shake * 60) * 6 : 0;
      for (let i = 0; i < 4; i++) { const sx = L.x0 + i * (L.slotW + L.gap) + (S.slots[i] != null && S.slots[i] !== i ? sh : 0); c.fillStyle = 'rgba(246,231,200,.12)'; c.beginPath(); if (c.roundRect) c.roundRect(sx, L.top, L.slotW, L.slotW, 12); else c.rect(sx, L.top, L.slotW, L.slotW); c.fill();
        if (S.slots[i] != null) card(c, S.slots[i], sx + L.slotW / 2, L.top + L.slotW / 2, L.slotW); else { c.fillStyle = 'rgba(246,231,200,.5)'; c.font = '700 22px Pretendard, sans-serif'; c.fillText(String(i + 1), sx + L.slotW / 2, L.top + L.slotW / 2); } }
      c.font = '600 12px Pretendard, sans-serif'; c.fillStyle = 'rgba(246,231,200,.8)'; c.fillText('← ' + T.front, L.x0 + 22, L.top + L.slotW + 16); c.fillText(T.rear + ' →', L.x0 + L.slotW * 4 + L.gap * 3 - 22, L.top + L.slotW + 16);
      S.deck.forEach((v, j) => { const [x, y] = cardAt(L, j); card(c, v, x, y, L.cardW); });
      return;
    }
    // phase 2: slabs of stone with a track cut in each; the track that the camp reaches shines, and light runs along it
    const { gx, gy, ts, gs } = L, now = MG.t, rr = (x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
    { const cxm = gx + gs / 2, cym = gy + gs / 2 + 6, pool = c.createRadialGradient(cxm, cym, gs * 0.2, cxm, cym, gs * 0.78); pool.addColorStop(0, 'rgba(18,12,6,.62)'); pool.addColorStop(1, 'rgba(18,12,6,0)'); c.fillStyle = pool; c.fillRect(gx - gs * 0.4, gy - gs * 0.4, gs * 1.8, gs * 1.8); } // the board the slabs lie on
    const stub = (x, y0, y1, on) => { c.save(); const w = ts * 0.3, top = Math.min(y0, y1), h = Math.abs(y1 - y0), g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, on ? 'rgba(255,214,130,0)' : 'rgba(150,124,90,0)'); g.addColorStop(0.45, on ? 'rgba(255,214,130,.95)' : 'rgba(150,124,90,.8)'); g.addColorStop(1, on ? '#ffe1a0' : '#9c8262'); if (on) { c.shadowColor = 'rgba(255,190,80,.85)'; c.shadowBlur = 18; } c.fillStyle = g; rr(x - w / 2, top, w, h, w / 2); c.fill(); c.restore(); };
    stub(gx + ts / 2, gy + gs + 34, gy + gs - 2, true); stub(gx + gs - ts / 2, gy + 2, gy - 34, S.won); // the road comes in from the camp, and leaves for the city once it is joined
    const lab = (t, x, y) => { c.save(); c.font = '400 17px "JM", "AppleMyungjo", serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(10,6,2,.85)'; c.shadowBlur = 10; c.fillStyle = '#f6e7c8'; c.fillText(t, x, y); c.restore(); };
    lab(T.camp, gx + ts / 2, gy + gs + 52); lab(T.city, gx + gs - ts / 2, gy - 50);
    for (let k = 0; k < N * N; k++) { const r = Math.floor(k / N), cc = k % N, g = S.grid[k], x = gx + cc * ts + ts / 2, y = gy + r * ts + ts / 2, on = S.lit.has(k), hl = S.hk === k && now < S.hT, pu = Math.max(0, 1 - (now - (S.pulse[k] || -9)) / 0.4), hs = ts / 2 - 3, dim = S.walk >= 0 && !on;
      c.save(); c.translate(x, y - (on ? 2 : 0)); if (pu > 0) c.scale(1 + pu * 0.07, 1 + pu * 0.07); if (dim) c.globalAlpha = 0.55;
      c.save(); c.rotate(g.ang - g.rot); c.drawImage(orderTile(g.b, on, ts, k % 3), -ts / 2, -ts / 2, ts, ts + 12); c.restore(); // ease the turn: the slab itself turns
      if (hl) { const a = 0.35 + 0.3 * Math.sin(now * 10); c.fillStyle = `rgba(255,236,170,${a})`; rr(-hs, -hs, hs * 2, hs * 2, 9); c.fill(); }
      c.restore(); }
    const cen = (k) => [gx + (k % N) * ts + ts / 2, gy + Math.floor(k / N) * ts + ts / 2 - 2], along = (pts, u) => { const i = Math.max(0, Math.min(pts.length - 2, Math.floor(u))), f = Math.max(0, Math.min(1, u - i)); return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]; };
    const way = (S.walk >= 0 ? S.path : trace()).map(cen); way.unshift([gx + ts / 2, gy + gs + 30]); if (S.won) way.push([gx + gs - ts / 2, gy - 30]);
    if (way.length > 1 && S.walk < 0) { c.save(); c.globalCompositeOperation = 'lighter'; const n = way.length - 1, u = (now * 1.1) % (n + 2); if (u <= n) { const [px, py] = along(way, u), g2 = c.createRadialGradient(px, py, 0, px, py, ts * 0.24); g2.addColorStop(0, 'rgba(255,246,220,.5)'); g2.addColorStop(1, 'rgba(255,214,120,0)'); c.fillStyle = g2; c.beginPath(); c.arc(px, py, ts * 0.24, 0, 7); c.fill(); } c.restore(); } // one soft light walks slowly from the camp as far as the road is joined // light running from the camp as far as the road is joined
    if (S.walk >= 0) { // the procession in its order, each company a round token cut from its card
      for (let j = 3; j >= 0; j--) { const f = S.walk - j * 0.62 + 1; if (f < 0 || f > way.length - 1) continue; const [px, py] = along(way, f), rad = ts * 0.27, im = mgImg('pd' + j + '.webp');
        c.save(); c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 10; c.shadowOffsetY = 4; c.fillStyle = '#f6e7c8'; c.beginPath(); c.arc(px, py, rad + 2.5, 0, 7); c.fill(); c.shadowColor = 'transparent'; c.beginPath(); c.arc(px, py, rad, 0, 7); c.clip(); if (im.complete && im.naturalWidth) c.drawImage(im, im.naturalWidth * 0.2, im.naturalHeight * 0.3, im.naturalWidth * 0.6, im.naturalHeight * 0.6, px - rad, py - rad, rad * 2, rad * 2); c.restore(); } }
    if (S.winT != null) { const e = now - S.winT; // the moment the road is joined: a wash of gold over everything, and the words
      if (e < 1.1) { c.save(); c.globalCompositeOperation = 'lighter'; c.fillStyle = `rgba(255,214,130,${0.5 * Math.max(0, 1 - e / 1.1)})`; c.fillRect(0, 0, W, H); c.restore(); }
      if (e < 2.4) { const a = Math.min(1, e / 0.25) * Math.min(1, (2.4 - e) / 0.5), sc = 1 + 0.25 * Math.max(0, 1 - e / 0.3); c.save(); c.globalAlpha = a; c.translate(W / 2, gy + gs / 2); c.scale(sc, sc); c.font = `700 ${Math.min(30, W * 0.075)}px Pretendard, sans-serif`; c.lineWidth = 7; c.strokeStyle = 'rgba(40,26,10,.85)'; c.strokeText(T.joined, 0, 0); c.fillStyle = '#ffe2a0'; c.fillText(T.joined, 0, 0); c.restore(); } }
  };
  return S;
}
function mgNote(i, vol = 0.2) { // one plucked note of a rising five-note scale, like a lyre string
  if (!SND.ctx || !SET.sound) return; const c = SND.ctx, t = c.currentTime, st = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31, 33, 36][Math.max(0, Math.min(15, i))], o = c.createOscillator(), g = c.createGain();
  o.type = 'triangle'; o.frequency.value = 261.6 * Math.pow(2, st / 12); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.6); o.connect(g); g.connect(SND.sfx); o.start(t); o.stop(t + 0.65);
}
const MG_GAMES = { stones: mgStones, horn: mgHorn, cord: mgCord, order: mgOrder };

// tap a glowing doorway anywhere on screen and you go straight in: no need to walk up to it
function hitPortal(sx, sy) {
  if (G.phase !== 'play' || !G.collapsed || G.stage < 5) return null; let best = null, bd = 96;
  const test = (s, fn) => { if (!s || !s.visible) return; const d3 = Math.hypot(s.position.x - P.x, s.position.z - P.z); if (d3 > 45) return; V1.copy(s.position).project(camera); if (V1.z > 1) return; const d = Math.hypot((V1.x * 0.5 + 0.5) * innerWidth - sx, (-V1.y * 0.5 + 0.5) * innerHeight - sy); if (d < bd) { bd = d; best = fn; } };
  RUN_GLOW.forEach((s, i) => test(s, () => { const p = (WORLD.houseSpots || [])[RUN_DOORS[i]]; if (p) { stat('포탈 탭:race'); runEnter(p); } }));
  MG.glow.forEach((s, i) => test(s, () => { const [k, game] = MG_DOORS[i]; stat('포탈 탭:' + game); mgEnter(game, k); }));
  if (!best && M.house && M.house.visible) { // or the house itself: tap its walls from anywhere it can be seen
    HPRC.v.set((sx / innerWidth) * 2 - 1, -(sy / innerHeight) * 2 + 1); HPRC.rc.setFromCamera(HPRC.v, camera); HPRC.rc.far = 60; const hit = HPRC.rc.intersectObject(M.house, false)[0];
    if (hit && hit.instanceId != null) { const k = hit.instanceId, p = (WORLD.houseSpots || [])[k]; if (RUN_DOORS.includes(k) && p) best = () => { stat('집 탭:race'); runEnter(p); }; else { const d = MG_DOORS.find(([q]) => q === k); if (d) best = () => { stat('집 탭:' + d[1]); mgEnter(d[1], k); }; } } }
  PLAQ.list.forEach((s, i) => test(s, () => { if (i < RUN_DOORS.length) { const p = (WORLD.houseSpots || [])[RUN_DOORS[i]]; if (p) { stat('문패 탭:race'); runEnter(p); } } else { const [k, game] = MG_DOORS[i - RUN_DOORS.length]; stat('문패 탭:' + game); mgEnter(game, k); } })); // the plaque and its name board over the door open the game as well
  return best;
}

// the outline of a cut-out picture, traced outward from its middle on a small copy, then pushed back into a solid slab with the picture on both faces
function plaqueSolid(mesh, im, tex, ew, eh) {
  const W = 96, H = Math.max(16, Math.round((96 * im.height) / im.width)), cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(im, 0, 0, W, H);
  const d = c.getImageData(0, 0, W, H).data, al = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[((y | 0) * W + (x | 0)) * 4 + 3]);
  let sx = 0, sy = 0, n = 0, cr = 0, cg = 0, cb = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W + x) * 4; if (d[o + 3] > 160) { sx += x; sy += y; n++; cr += d[o]; cg += d[o + 1]; cb += d[o + 2]; } }
  if (n < 40) return; const cx = sx / n + 0.5, cy = sy / n + 0.5, R = Math.hypot(W, H), pts = [], K = 72;
  for (let i = 0; i < K; i++) { const a = (i / K) * TAU, ux = Math.cos(a), uy = Math.sin(a); let r = R; while (r > 1 && al(cx + ux * r, cy + uy * r) < 160) r -= 0.5; r = Math.max(1, r - 1.2); pts.push([cx + ux * r, cy + uy * r]); } // from outside in, to the last solid cell on each ray, then a hair inside the soft edge
  const sm = pts.map((p, i) => { const a = pts[(i + K - 1) % K], b = pts[(i + 1) % K]; return [(a[0] + p[0] * 2 + b[0]) / 4, (a[1] + p[1] * 2 + b[1]) / 4]; });
  const sh = new THREE.Shape(sm.map(([x, y]) => new THREE.Vector2((x / W - 0.5) * ew, (0.5 - y / H) * eh))), depth = 0.07;
  const geo = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.012, bevelSegments: 2, curveSegments: 1 }); geo.translate(0, 0, -depth / 2);
  const p = geo.attributes.position, uv = geo.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / ew + 0.5, p.getY(i) / eh + 0.5); uv.needsUpdate = true;
  const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9 }), rim = new THREE.MeshStandardMaterial({ color: new THREE.Color().setRGB(cr / n / 255, cg / n / 255, cb / n / 255, THREE.SRGBColorSpace).multiplyScalar(0.62), roughness: 0.95 });
  mesh.geometry.dispose(); mesh.geometry = geo; mesh.material = [face, rim];
}
// a painted clay plaque over each game's doorway, with the game's name under it, so the houses can be told apart
const HPRC = { rc: new THREE.Raycaster(), v: new THREE.Vector2() }, PLAQ = { made: false, list: [] }, PLAQ_SIZE = { race: [1.0, 1.04], stones: [0.64, 1.15], horn: [0.42, 1.3], cord: [1.38, 0.96], order: [1.14, 1.03] };
function housePlaques() {
  const show = !!G.collapsed && G.phase !== 'title'; if (!PLAQ.made) { if (!show || !WORLD.houseSpots) return; PLAQ.made = true;
    const names = { race: RS.title, stones: MS().stones.title, horn: MS().horn.title, cord: MS().cord.title, order: MS().order.title };
    const doors = RUN_DOORS.map((k) => [k, 'race']).concat(MG_DOORS);
    for (const [k, game] of doors) { const p = WORLD.houseSpots[k]; if (!p) continue; const d = runDoor(p), [x, z] = d.at(d.lx, d.hz + 0.16), gy = groundY(x, z), g = new THREE.Group();
      const t = texLoader.load(`/assets/mg/em_${game}.webp?v=2`); t.colorSpace = THREE.SRGBColorSpace;
      const [ew, eh] = PLAQ_SIZE[game] || [1, 1]; // each plaque its own shape: a round gold medallion, an arched stele, a tall ivory pennant, a wide clay lintel, a faience triangle
      const em = new THREE.Mesh(new THREE.PlaneGeometry(ew, eh), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.4, roughness: 0.9, side: THREE.DoubleSide })); em.position.y = 0.04 + eh / 2; g.add(em);
      { const im = new Image(); im.onload = () => { try { plaqueSolid(em, im, t, ew, eh); } catch (e) { /* the flat one stays */ } }; im.src = `/assets/mg/em_${game}.webp?v=2`; } // a slab of fired clay or stone, not a sheet of paper: its outline is traced from the picture and given depth
      const lt = canvasTex(512, 112, (c, w, h) => { c.font = '700 54px Pretendard, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#f6e7c8'; c.fillText(names[game], w / 2, h / 2 + 2); });
      { const bw = 1.62, bh = 0.34, r = 0.15, sh = new THREE.Shape(); sh.moveTo(-bw / 2 + r, -bh / 2); sh.lineTo(bw / 2 - r, -bh / 2); sh.absarc(bw / 2 - r, -bh / 2 + r, r, -Math.PI / 2, 0, false); sh.lineTo(bw / 2, bh / 2 - r); sh.absarc(bw / 2 - r, bh / 2 - r, r, 0, Math.PI / 2, false); sh.lineTo(-bw / 2 + r, bh / 2); sh.absarc(-bw / 2 + r, bh / 2 - r, r, Math.PI / 2, Math.PI, false); sh.lineTo(-bw / 2, -bh / 2 + r); sh.absarc(-bw / 2 + r, -bh / 2 + r, r, Math.PI, Math.PI * 1.5, false);
        const bg = new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 6 }); bg.translate(0, 0, -0.025);
        const board = new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: 0x3a2c1f, roughness: 0.85 })); board.position.y = -0.18; g.add(board); // a dark wooden name board with rounded ends
        for (const sd of [1, -1]) { const lb = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.37), new THREE.MeshBasicMaterial({ map: lt, transparent: true, depthWrite: false })); lb.position.set(0, -0.18, sd * 0.04); if (sd < 0) lb.rotation.y = Math.PI; g.add(lb); } }
      g.position.set(x, gy + Math.max(2.75, 0.6 * d.H), z); g.rotation.y = p[2]; g.visible = false; scene.add(g); PLAQ.list.push(g); } }
  for (const g of PLAQ.list) g.visible = show;
}
// ── the house games in three dimensions ─────────────────────────────────────
// Small scenes of their own, drawn by the same renderer as the walk (the painted games in m.js remain for the others).
const N3 = { v: new THREE.Vector3(), v2: new THREE.Vector3(), ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), sfx: {}, plane: new THREE.Plane(), col: new THREE.Color(), dm: new THREE.Object3D() };
const P3 = (x, y, z) => new THREE.Vector3(x, y, z);
function n3Sfx(file, vol = 1, rate = 1) { // a recorded sound, fetched the first time it is wanted
  if (!SND.ctx || !SET.sound) return; const go = (b) => { const s = SND.ctx.createBufferSource(), g = SND.ctx.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g); g.connect(SND.sfx); s.start(); };
  const had = N3.sfx[file]; if (had) { if (had !== 1) go(had); return; } N3.sfx[file] = 1;
  fetch(`/assets/audio/${file}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((ab) => SND.ctx.decodeAudioData(ab)).then((b) => { N3.sfx[file] = b; go(b); }).catch(() => { N3.sfx[file] = 0; });
}
function n3Rustle(vol = 0.25, dur = 0.28, freq = 2600) { // dry stalks, cloth on a wall, a gust: a short breath of filtered noise
  if (!SND.ctx || !SET.sound) return; const c = SND.ctx, n = Math.floor(c.sampleRate * dur), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((i / n) * Math.PI);
  const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(SND.sfx); s.start();
}
function n3Actor(kind, dye, tint) { // one of the people for a small scene: 'sol', 'woman', 'elder', or 'hero' (the walker's own model, cloned). Returns null when the models are not there
  const H = HOST.src; let b = null;
  try {
    if (kind === 'hero') { if (!HERO.root || !HERO.act || !HERO.act.Idle) return null; const root = cloneSkinned(HERO.root), holder = new THREE.Group(); holder.add(root); const mixer = new THREE.AnimationMixer(root), act = {}; for (const k of ['Idle', 'Walk', 'Run']) if (HERO.act[k]) { const a = mixer.clipAction(HERO.act[k].getClip()); a.play(); a.setEffectiveWeight(k === 'Idle' ? 1 : 0); act[k] = a; } mixer.update(0); b = { root, holder, mixer, act }; }
    else { const src = kind === 'sol' ? (H && H.sol && H.sc ? { M: H.sol, clips: H.sc } : null) : H && H[kind]; if (!src || !src.M) return null; src.M.used = true; b = procBody(src.M, src.clips); /* always a copy: the original stays for the host */ for (const k in b.act) b.act[k].setEffectiveWeight(k === 'Idle' ? 1 : 0); b.mixer.update(0); }
  } catch (e) { return null; }
  b.bones = {}; b.w = {}; b.root.traverse((o) => { if (o.isBone) b.bones[o.name] = o; if (o.isMesh) o.frustumCulled = false; });
  if (dye) dyeCloth(b.root, dye[0], dye[1]);
  if (tint != null) { const col = new THREE.Color(tint); b.root.traverse((o) => { if (o.isMesh && o.material) { o.material = o.material.clone(); o.material.color.multiply(col); } }); }
  b.holder.visible = true; b.kind = kind; return b;
}
function n3Dummy(color = 0xcbb89a) { // a plain figure, if the people have not loaded
  const holder = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color, roughness: 1 }), body = new THREE.Mesh(new THREE.CapsuleGeometry(0.24, 1.0, 5, 10), m), head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 9), m); body.position.y = 0.75; head.position.y = 1.58; holder.add(body, head);
  return { holder, root: holder, bones: {}, act: {}, w: {}, mixer: null, kind: 'dummy' };
}
function n3Play(b, name, dt, rate = 8) { if (!b || !b.mixer) return; for (const k in b.act) { b.w[k] = damp(b.w[k] ?? (k === 'Idle' ? 1 : 0), k === name ? 1 : 0, rate, dt); b.act[k].setEffectiveWeight(b.w[k]); } b.mixer.update(dt); }
function n3Rope(mat, N = 30) { // a cord as a strip of rings that is laid again every frame through the points given, top to bottom
  const seg = 7, g = new THREE.BufferGeometry(), pos = new Float32Array((N + 1) * (seg + 1) * 3), nor = new Float32Array(pos.length), uv = new Float32Array((N + 1) * (seg + 1) * 2), idx = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.N = N;
  m.userData.lay = (at, r) => { let len = 0, px = 0, py = 0, pz = 0; for (let i = 0; i <= N; i++) { const p = at(i / N, N3.v); if (i) len += Math.hypot(p.x - px, p.y - py, p.z - pz); px = p.x; py = p.y; pz = p.z; for (let j = 0; j <= seg; j++) { const a = (j / seg) * TAU, cx = Math.cos(a), cz = Math.sin(a), o = i * (seg + 1) + j; pos[o * 3] = px + cx * r; pos[o * 3 + 1] = py; pos[o * 3 + 2] = pz + cz * r; nor[o * 3] = cx; nor[o * 3 + 1] = 0; nor[o * 3 + 2] = cz; uv[o * 2] = j / seg; uv[o * 2 + 1] = len * 3; } }
    g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; g.attributes.uv.needsUpdate = true; };
  return m;
}
function n3Below() { const e = MG.toastEl; if (!e || !e.classList.contains('on') || !e.textContent) return 0; const r = e.getBoundingClientRect(); return r.height ? r.bottom + 10 : 0; } // where a message at the top ends, so nothing drawn on the canvas sits under it
function n3Screen(p, W, H) { N3.v2.copy(p).project(camera); return [(N3.v2.x * 0.5 + 0.5) * W, (-N3.v2.y * 0.5 + 0.5) * H, N3.v2.z]; }
function n3Free(own, sc) { // throw away what a scene made for itself (the people's own meshes and textures are shared, and stay)
  for (const o of own) { try { if (o.isSkinnedMesh) o.skeleton.dispose(); else if (o.dispose) o.dispose(); } catch (e) { /* already gone */ } }
  sc.traverse((o) => { if (o.isSkinnedMesh && o.skeleton && o.skeleton.boneTexture) o.skeleton.boneTexture.dispose(); }); while (sc.children.length) sc.remove(sc.children[0]);
}

const C3T = {
  ko: { s1: '1. 지붕에 숨기기', s2: '2. 성벽으로 내리기', s3: '3. 붉은 줄 매기', how1: '삼대 묶음을 끌어다 두 사람을 덮으세요', steps: '왕의 사람들이 계단을 올라옵니다', part: ['머리가 보여요!', '몸이 보여요!', '발이 보여요!'], retry: '다시 덮어 주세요. 곧 또 올라옵니다', rahab: '“그 사람들이 어디로 갔는지 나는 알지 못합니다. 급히 따라가십시오” (수 2:5)', gone: '왕의 사람들이 요단 나루 쪽으로 쫓아갔습니다 (수 2:7)', how2: '누르고 있는 동안 줄을 내립니다. 횃불 빛이 닿으면 손을 떼세요', hold: '누르고 있기', caught: '빛 속에서 움직였어요! 줄을 끌어올립니다', still: '숨죽이고 있으면 빛이 지나갑니다', wind: '바람이 붑니다 — 잠깐 멈추세요', bump: '벽에 부딪혔어요. 횃불이 이쪽으로 옵니다', safe: '내려섰습니다 — 산으로 가서 사흘을 숨으세요 (수 2:16)', how3: '창틀 둘레로 원을 그려 붉은 줄을 감으세요', tied: '붉은 줄을 창문에 매었습니다 (수 2:21)', day7: '일곱째 날, 성벽이 무너져 내렸습니다', saved: '붉은 줄이 매인 집은 남았습니다. 라합과 그 집안이 살았습니다 (수 6:22–25)', how: '지붕에서 삼대 묶음으로 두 정탐꾼을 덮고, 횃불을 피해 붉은 줄로 성벽 아래로 내려보낸 뒤, 그 줄을 창문에 매세요.', ref: '여호수아 2:1–21', res: ['내려보낸 사람', '들킨 횟수', '걸린 시간'] },
  en: { s1: '1. Hide them on the roof', s2: '2. Down the wall', s3: '3. Tie the scarlet cord', how1: 'Drag the bundles of flax over the two men', steps: 'The king\'s men are coming up the stairs', part: ['A head is showing!', 'A body is showing!', 'Feet are showing!'], retry: 'Cover them again. They will be back soon', rahab: '“Where the men went I do not know. Pursue them quickly” (Josh 2:5)', gone: 'The king\'s men went after them toward the fords of the Jordan (Josh 2:7)', how2: 'Hold to let the cord down. Let go when a torch\'s light comes near', hold: 'Hold', caught: 'He moved in the light! The cord is drawn up', still: 'Keep still and the light passes', wind: 'The wind is rising: wait a moment', bump: 'He knocked against the wall. A torch is coming this way', safe: 'He is down. To the hills, and hide three days (Josh 2:16)', how3: 'Draw circles round the window to wind the scarlet cord', tied: 'The scarlet cord is bound in the window (Josh 2:21)', day7: 'On the seventh day the wall fell down flat', saved: 'The house with the scarlet cord still stands. Rahab and all her household lived (Josh 6:22–25)', how: 'Cover the two spies with flax on the roof, let them down the wall by the scarlet cord between the torches, then bind the cord in the window.', ref: 'Joshua 2:1–21', res: ['Men let down', 'Times seen', 'Time'] },
};
// Rahab's scarlet cord (Joshua 2; 6:22–25): one stretch of the city wall at night, with her house built on it.
// First the two men are covered with the flax laid out on the roof (2:6), then let down past the watchmen's torches by the cord (2:15),
// then the cord is bound in the window (2:21), and on the seventh day that window is still standing.
function mgCord3() {
  const X = C3T[LANG] || C3T.en, own = [], sc = new THREE.Scene(), WALL_H = 7.2, ROOF = 10.6, BAR = WALL_H + 0.88, Y0 = 5.75;
  const S = { scene: sc, stage: 0, t: 0, seen: 0, men: 0, clock: 32, fails: 0, drag: null, ins: null, y: Y0, sway: 0, swv: 0, alarm: 0, who: -1, sus: 0, gust: 0, gustAt: 10, lure: 0, bumpT: 0, turns: 0, ang: null, fin: -1, flash: 0, tip: 0, done: false, cp: P3(0, 19, 5.5), cl: P3(0, ROOF, -2.5), fov0: camera.fov };
  const keep = (o) => { own.push(o); return o; }, mat = (o) => keep(new THREE.MeshStandardMaterial(Object.assign({ roughness: 1 }, o)));
  const box = (w, h, d, m, x, y, z, parent = sc) => { const b = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), m); b.position.set(x, y, z); parent.add(b); return b; };
  sc.background = new THREE.Color(0x0a111f); sc.fog = new THREE.Fog(0x0a111f, 24, 85);
  const hemi = new THREE.HemisphereLight(0x687ca8, 0x1e1710, 0.7), moon = new THREE.DirectionalLight(0xa9bce6, 1.05); moon.position.set(-7, 16, 9); sc.add(hemi, moon);
  const wallM = mat({ map: keep(tex('stone2', [7, 2.6])), normalMap: keep(tex('stone2_n', [7, 2.6])), color: 0xb09a7c }), wallC = mat({ map: keep(tex('stone2', [1.9, 2.6])), color: 0xb09a7c }), mudM = mat({ map: keep(tex('stone2', [0.35, 0.35])), normalMap: keep(tex('stone2_n', [0.35, 0.35])), color: 0xd3b58a }), woodM = mat({ color: 0x4b3625, roughness: 0.9 }), floorM = mat({ map: keep(tex('sand', [3, 3])), color: 0xa48a66 });
  { const g = new THREE.Mesh(keep(new THREE.PlaneGeometry(110, 60).rotateX(-Math.PI / 2)), mat({ map: keep(tex('sand', [18, 10])), color: 0x9c8a6c })); g.position.set(0, 0, 24); sc.add(g); }
  const walls = [-1, 1].map((sg) => { const w = box(19.4, WALL_H, 3, wallM, sg * 12.3, WALL_H / 2, -1.5); box(19.4, 0.5, 0.4, wallM, 0, WALL_H / 2 + 0.25, 1.3, w); return w; }); box(5.2, WALL_H, 3, wallC, 0, WALL_H / 2, -1.5); // the wall on either side, and the part her house stands on
  { // her house on the wall (2:15): a front with the window cut through it, three more walls, a flat roof with a low parapet and its beam ends showing
    const sh = new THREE.Shape(); sh.moveTo(-2.6, 0); sh.lineTo(2.6, 0); sh.lineTo(2.6, 3.4); sh.lineTo(-2.6, 3.4); sh.closePath(); const hole = new THREE.Path(); hole.moveTo(-0.45, 0.85); hole.lineTo(-0.45, 1.95); hole.lineTo(0.45, 1.95); hole.lineTo(0.45, 0.85); hole.closePath(); sh.holes.push(hole);
    const front = new THREE.Mesh(keep(new THREE.ExtrudeGeometry(sh, { depth: 0.42, bevelEnabled: false })), mudM); front.position.set(0, WALL_H, -0.42); sc.add(front);
    box(5.2, 3.4, 0.4, mudM, 0, WALL_H + 1.7, -4.8); for (const sg of [-1, 1]) box(0.4, 3.4, 4.2, mudM, sg * 2.4, WALL_H + 1.7, -2.5);
    box(5.2, 0.3, 5, floorM, 0, ROOF - 0.15, -2.5); box(5.2, 0.42, 0.26, mudM, 0, ROOF + 0.21, -0.13); box(5.2, 0.42, 0.26, mudM, 0, ROOF + 0.21, -4.87); for (const sg of [-1, 1]) box(0.26, 0.42, 4.5, mudM, sg * 2.47, ROOF + 0.21, -2.5);
    for (let i = 0; i < 6; i++) { const b = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.085, 0.085, 0.55, 8).rotateX(Math.PI / 2)), woodM); b.position.set(-2.1 + i * 0.84, ROOF - 0.44, 0.2); sc.add(b); }
    box(1.3, 0.16, 0.5, woodM, 0, WALL_H + 2.03, -0.2); { const bar = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.055, 0.055, 1.25, 10).rotateZ(Math.PI / 2)), woodM); bar.position.set(0, BAR, 0.03); sc.add(bar); } // the lintel, and the sill bar the cord is bound to
    const glow = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.6, 1.8)), keep(new THREE.MeshBasicMaterial({ color: 0x7a4418 }))); glow.position.set(0, WALL_H + 1.4, -1.9); sc.add(glow);
    const lamp = new THREE.PointLight(0xffa24e, 7, 7, 1.6); lamp.position.set(0, WALL_H + 1.7, -1.0); sc.add(lamp);
    const hatch = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: 0x0a0705 }))); hatch.position.set(-1.85, ROOF + 0.012, -4.15); sc.add(hatch);
    for (const sg of [-1, 1]) box(0.07, 0.75, 0.07, woodM, -1.85 + sg * 0.34, ROOF + 0.3, -4.55); S.hatchL = new THREE.PointLight(0xffa24a, 0, 6, 1.5); S.hatchL.position.set(-1.85, ROOF + 0.25, -4.15); sc.add(S.hatchL);
  }
  { // stars, and the dark roofs of the city behind the wall
    const n = 260, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { const a = Math.random() * TAU, e = 0.08 + Math.random() * 1.3, r = 78; p[i * 3] = Math.cos(a) * Math.cos(e) * r; p[i * 3 + 1] = Math.sin(e) * r; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); S.stars = new THREE.Points(g, keep(new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.7, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }))); sc.add(S.stars);
    const dark = mat({ color: 0x3a3128 }); S.city = []; for (let i = 0; i < 9; i++) { const w = 3 + Math.random() * 3, h = 1.2 + Math.random() * 2.6, b = box(w, h, 4, dark, -19 + i * 4.6 + Math.random() * 1.5, WALL_H + h / 2 - 0.3, -8 - Math.random() * 5); b.userData.y0 = b.position.y; b.userData.h = h; if (Math.abs(b.position.x) > 3.4) S.city.push(b); }
    for (let i = 0; i < 7; i++) { const r = new THREE.Mesh(keep(new THREE.DodecahedronGeometry(0.35 + Math.random() * 0.5, 0)), mat({ color: 0x8b7b62 })); r.position.set(-9 + Math.random() * 18, 0.1, 1.2 + Math.random() * 7); r.scale.y = 0.6; r.rotation.y = Math.random() * 6; if (Math.abs(r.position.x) < 1.6 && r.position.z < 3) r.position.x += 3; sc.add(r); }
  }
  const glowT = keep(alphaTex(64, (u, v) => Math.pow(Math.max(0, 1 - Math.hypot(u, v)), 1.7)));
  const ropeT = keep(canvasTex(64, 64, (c, w, h) => { c.fillStyle = '#c62b2f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#7a1216'; c.lineWidth = 7; for (let i = -3; i < 6; i++) { c.beginPath(); c.moveTo(i * 21, 0); c.lineTo(i * 21 + 42, h); c.stroke(); } c.strokeStyle = 'rgba(255,160,140,.55)'; c.lineWidth = 2.5; for (let i = -3; i < 6; i++) { c.beginPath(); c.moveTo(i * 21 + 9, 0); c.lineTo(i * 21 + 51, h); c.stroke(); } })); ropeT.wrapS = ropeT.wrapT = THREE.RepeatWrapping;
  const ropeM = mat({ map: ropeT, roughness: 0.78, emissive: 0x7a0c10, emissiveIntensity: 0.55 }); // twisted strands of scarlet, bright enough to be the one strong colour of the night
  const rope = n3Rope(ropeM); keep(rope.geometry); rope.visible = false; sc.add(rope);
  // the people
  const person = (kind, dye, tint) => n3Actor(kind, dye, tint) || n3Dummy();
  const rahab = person('woman'); sc.add(rahab.holder); rahab.holder.position.set(-0.75, ROOF, -4.2); rahab.holder.rotation.y = 0.9;
  const spies = [0, 1].map((i) => { const a = person('hero', null, i ? 0xb9a58c : 0xa6adb6), lie = new THREE.Group(); lie.rotation.y = Math.PI / 2; a.holder.rotation.x = -Math.PI / 2; lie.add(a.holder); lie.position.set(0.9, ROOF + 0.14, i ? -3.05 : -1.5); sc.add(lie); a.lie = lie; return a; }); // on their backs, heads to the left
  const segs = []; spies.forEach((a) => { const z = a.lie.position.z; for (const [x, part] of [[-0.62, 0], [-0.02, 1], [0.58, 2]]) { const ring = new THREE.Mesh(keep(new THREE.RingGeometry(0.3, 0.43, 30).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: 0xff5a2a, transparent: true, opacity: 0, depthTest: false, blending: THREE.AdditiveBlending }))); ring.position.set(x, ROOF + 0.5, z); ring.renderOrder = 9; sc.add(ring); segs.push({ x, z, part, cov: false, ring }); } });
  // the flax, laid out in order on the roof: six sheaves of dry stalks, each tied round the middle
  const flaxM = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })), sheaf = () => { const parts = [], cols = []; for (let k = 0; k < 34; k++) { const len = 1.1 + Math.random() * 0.22; parts.push(new THREE.CylinderGeometry(0.011, 0.015, len, 4).rotateX(Math.PI / 2).rotateY((Math.random() - 0.5) * 0.16).translate((Math.random() - 0.5) * 0.56, 0.025 + Math.random() * 0.14, (Math.random() - 0.5) * 0.1)); cols.push([0xcdb878, 0xbba463, 0xd9c78c, 0xa8925a][k % 4]); } parts.push(new THREE.BoxGeometry(0.64, 0.035, 0.05).translate(0, 0.17, 0)); cols.push(0x7a6038); const g = keep(mergeGeos(parts, cols)); parts.forEach((p) => p.dispose()); return g; };
  const sg = [sheaf(), sheaf()], flax = [[-1.9, -0.75, 0.5], [1.95, -0.7, -0.4], [2.0, -2.3, 1.3], [-1.95, -2.35, 1.9], [0.75, -4.25, 1.4], [2.0, -3.9, 0.2]].map(([x, z, ry], i) => { const m = new THREE.Mesh(sg[i % 2], flaxM); m.position.set(x, ROOF + 0.02, z); m.rotation.y = ry; sc.add(m); return { m, x, z, y: ROOF + 0.02, ry, lock: null }; });
  // the watch on the wall: two men with torches, and the pools of light the torches throw down the wall
  const watch = [0, 1].map((i) => {
    const a = person('sol', [1, i ? 0x4a5d7c : 0x5f6a55]); sc.add(a.holder); const torch = new THREE.Group(); torch.add(new THREE.Mesh(keep(new THREE.CylinderGeometry(0.022, 0.03, 0.9, 6)), woodM));
    const fl = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowT, color: 0xffb055, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); fl.position.y = 0.58; fl.scale.set(0.75, 0.95, 1); torch.add(fl); const pl = new THREE.PointLight(0xffa550, 5, 7, 1.6); pl.position.y = 0.6; torch.add(pl); sc.add(torch);
    const spot = new THREE.SpotLight(0xffb86a, 0, 20, 0.2, 0.7, 1); sc.add(spot, spot.target);
    const pool = new THREE.Mesh(keep(new THREE.CircleGeometry(1, 40)), keep(new THREE.MeshBasicMaterial({ map: glowT, color: 0xffc070, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))); pool.position.z = 0.05; sc.add(pool);
    const bang = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(canvasTex(64, 64, (c) => { c.fillStyle = '#ff5a2a'; c.font = '900 58px Pretendard, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', 32, 34); })), transparent: true, depthTest: false, fog: false }))); bang.scale.set(0.9, 0.9, 1); bang.visible = false; bang.renderOrder = 12; sc.add(bang);
    return { a, torch, fl, spot, pool, bang, x: i ? 9 : -8, dir: i ? -1 : 1, px: 0, py: 3, ph: i * 2.3, sp: i ? 0.31 : 0.4, stop: 0, face: 0 };
  });
  const POOL_R = 1.35;
  const men = [0, 1].map(() => { const a = person('sol', [1, 0x6b4a86]); a.holder.visible = false; sc.add(a.holder); return a; }); // the king's messengers (2:3)
  const lamp = new THREE.Group(); { const b = new THREE.Mesh(keep(new THREE.SphereGeometry(0.075, 10, 8)), keep(new THREE.MeshBasicMaterial({ color: 0xffd08a }))); lamp.add(b); const l = new THREE.PointLight(0xffb060, 9, 8, 1.5); lamp.add(l); const s = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowT, color: 0xffb055, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); s.scale.set(0.8, 0.8, 1); lamp.add(s); lamp.visible = false; sc.add(lamp); }
  const q = [], at = (sec, fn) => q.push({ t: S.t + sec, fn }), ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  const hand = (a, side, out) => { const b = a.bones[side + 'Hand']; if (b) return b.getWorldPosition(out); return out.copy(a.holder.position).add(N3.v.set(side === 'Left' ? 0.2 : -0.2, 1.0, 0.1)); };
  const covered = () => segs.filter((s) => s.cov).length;
  const roofCam = () => { const d = Math.max(9.5, 3.3 / (Math.tan((56 * Math.PI) / 360) * (MG.w / MG.h))); S.cp.set(0, ROOF + d * 0.84, -2.5 + d * 0.54); S.cl.set(0, ROOF, -2.5); };
  const wallCam = () => { const d = clamp(3.9 / (Math.tan((56 * Math.PI) / 360) * (MG.w / MG.h)), 11.5, 17), ty = 3.3 + (S.y - 2.9) * 0.3; S.cp.set(2.6, ty - 0.9, d); S.cl.set(0, ty + 0.6, 0); };
  const roofPoint = (x, y) => { N3.ndc.set((x / MG.w) * 2 - 1, -(y / MG.h) * 2 + 1); N3.ray.setFromCamera(N3.ndc, camera); N3.plane.set(N3.v.set(0, 1, 0), -(ROOF + 0.3)); return N3.ray.ray.intersectPlane(N3.plane, N3.v2) ? [N3.v2.x, N3.v2.z] : null; };
  // ── 1: the roof
  const inspect = () => { // the lamp comes up the stairs: whatever is not under the flax is seen
    const bad = segs.filter((s) => !s.cov); S.ins = { t: 0, ok: !bad.length }; S.drag = null; men.forEach((m) => { m.holder.visible = true; m.face = null; }); lamp.visible = true; stat('라합 지붕 살핌');
    at(2.2, () => { if (S.ins.ok) { mgToast(X.rahab, 4.2); play('chime', 0.35); } else { S.seen++; S.fails++; S.flash = 1; bad.forEach((s) => { s.show = 2.6; }); mgToast(X.part[bad[0].part], 2.6); buzz([30, 30, 90]); drum(0.5); stat('라합 지붕 들킴'); } });
    at(S.ins.ok ? 5.6 : 4.8, () => { S.ins.back = S.t; });
    at(S.ins.ok ? 7.0 : 6.2, () => { const ok = S.ins.ok; S.ins = null; men.forEach((m) => { m.holder.visible = false; }); lamp.visible = false; if (ok) { mgToast(X.gone, 3); at(2.6, startB); } else { S.clock = S.fails >= 2 ? 24 : 16; mgToast(X.retry, 2.6); } });
  };
  const stepA = (dt) => {
    roofCam(); const n = covered(); mgTop(X.s1, `${n} / 6`);
    if (!S.ins) { S.clock -= dt; const k = 1 - clamp(S.clock / 32, 0, 1); S.hatchL.intensity = 0.5 + k * 5 + Math.sin(S.t * 11) * 0.3 * k; S.stepT = (S.stepT || 0) + dt; if (S.stepT > lerp(0.95, 0.36, k)) { S.stepT = 0; drum(0.05 + k * 0.12); } if (S.clock <= 0) inspect(); }
    else { const I = S.ins; I.t += dt; S.hatchL.intensity = 6; const back = I.back != null ? ease((S.t - I.back) / 1.3) : 0;
      men.forEach((m, i) => { const u = ease((I.t - i * 0.35) / 1.0), w = ease((I.t - 0.9 - i * 0.3) / 1.2) * (1 - back), tx = -0.95 + i * 0.75, tz = -3.45 - i * 0.55; m.holder.position.set(lerp(-1.85, tx, w), ROOF - 1.35 * (1 - u) - 1.35 * (back > 0.75 ? (back - 0.75) * 4 : 0), lerp(-4.15, tz, w)); const inA = Math.atan2(tx + 1.85, tz + 4.15), goA = back > 0.02 ? inA + Math.PI : w >= 0.97 ? 1.25 : inA; m.face = m.face == null ? inA : damp(m.face, goA, 5, dt); m.holder.rotation.y = m.face; /* they turn round and walk out the way they came */ n3Play(m, (w > 0.03 && w < 0.97) || (back > 0.02 && back < 1) || u < 0.98 ? 'Walk' : 'Idle', dt); });
      hand(men[0], 'Left', lamp.position); lamp.position.y += 0.05; }
    for (const s of segs) { const want = s.show > 0 ? 0.55 + 0.4 * Math.sin(S.t * 14) : S.drag && !s.cov ? 0.16 + 0.08 * Math.sin(S.t * 5) : 0; s.ring.material.opacity = damp(s.ring.material.opacity, want, 12, dt); if (s.show > 0) s.show -= dt; s.ring.scale.setScalar(s.show > 0 ? 1.15 : 1); }
    n3Play(rahab, 'Idle', dt);
  };
  const dropFlax = () => { const f = S.drag; if (!f) return; S.drag = null; let best = null, bd = 0.8; for (const s of segs) { if (s.cov) continue; const d = Math.hypot(s.x - f.x, s.z - f.z); if (d < bd) { bd = d; best = s; } }
    if (best) { best.cov = true; f.lock = best; f.x = best.x; f.z = best.z; f.y = ROOF + 0.36; f.ry = (Math.random() - 0.5) * 0.14; n3Rustle(0.32, 0.3, 2400); buzz(12); mgNote(covered() + 1, 0.16); stat('라합 삼대 덮음'); if (covered() === segs.length) S.clock = Math.min(S.clock, 1.6); } else { f.y = ROOF + 0.02; n3Rustle(0.14, 0.18, 2000); } };
  // ── 2: down the wall
  const F = P3(0, 0, -1), LF = P3(-1, 0, 0), UP = P3(0, 1, 0), dv = P3(0, 0, 0), dir = (f, u, l) => dv.set(0, 0, 0).addScaledVector(F, f).addScaledVector(UP, u).addScaledVector(LF, l);
  const hang = (a, ph, mv) => { const B = a.bones; if (!B.LeftArm || !B.LeftUpLeg) return; for (const [side, sg2] of [['Left', 1], ['Right', -1]]) { const w = mv ? Math.sin(ph + (sg2 > 0 ? 0 : Math.PI)) : 0, hi = sg2 > 0 ? 0.14 : -0.06; // both hands on the cord above the head, knees up, feet walking down the wall
      aimBone(B[side + 'Arm'], B[side + 'ForeArm'], dir(0.3, 1, sg2 * 0.24), 1); aimBone(B[side + 'ForeArm'], B[side + 'Hand'], dir(0.24, 1 + hi, -sg2 * 0.44), 1);
      aimBone(B[side + 'UpLeg'], B[side + 'Leg'], dir(0.9, -0.34 + w * 0.24, sg2 * 0.2), 1); aimBone(B[side + 'Leg'], B[side + 'Foot'], dir(0.42, -0.9 - w * 0.1, 0), 1); } };
  const nextMan = () => { const a = spies[S.men]; sc.add(a.holder); a.holder.rotation.set(0, Math.PI, 0); a.holder.position.set(0, Y0, 0.66); S.cur = a; S.y = Y0; S.sus = 0; S.sway = 0; S.swv = 0; S.landT = null; S.grace = 1.5; S.ph = 0; rope.visible = true; mgTop(X.s2, `${S.men} / 2`); };
  const startB = () => { S.stage = 1; segs.forEach((s) => { s.ring.visible = false; }); S.hatchL.intensity = 0; rahab.holder.position.set(0.28, WALL_H, -0.85); rahab.holder.rotation.y = -0.2; nextMan(); mgToast(X.how2, 5); S.gustAt = 11; stat('라합 내리기 시작'); };
  const caught = (i) => { S.alarm = 2.3; S.who = i; S.seen++; S.sus = 0; S.flash = 1; S.haul = Math.min(Y0, S.y + 1.9); watch[i].stop = 2.3; watch[i].bang.visible = true; mgToast(X.caught, 2.6); buzz([30, 30, 90]); n3Sfx('animal_dog_1', 0.9); drum(0.5); stat('라합 게임 들킴'); };
  const stepB = (dt) => {
    wallCam(); const a = S.cur, k = 1 + S.men * 0.24, L = BAR - (S.y + 2.05), landed = S.landT != null, moving = MG.down && S.alarm <= 0 && !landed && S.t > (S.lock || 0);
    if (S.grace > 0) S.grace -= dt; if (S.lure > 0) S.lure -= dt;
    let inLight = -1;
    watch.forEach((w, i) => {
      const side = i ? 1 : -1; if (w.stop > 0) w.stop -= dt; else w.ph += dt * w.sp * k; const u = 0.5 - 0.5 * Math.cos(w.ph), was = w.x; w.x = side * (3.05 + 2.7 * u);
      let px = side * (-0.7 + 4.1 * u), py = 3.25 + 2.35 * Math.sin(w.ph * 1.9 + i * 1.3); if ((S.alarm > 0 && S.who === i) || (S.lure > 0 && S.near === i)) { px = S.sway; py = S.y + 1.0; }
      const r = S.alarm > 0 && S.who === i ? 14 : S.lure > 0 && S.near === i ? 2.2 : 30; w.px = damp(w.px, px, r, dt); w.py = damp(w.py, py, r, dt);
      const mv = Math.abs(w.x - was) > 0.0004 && w.stop <= 0; w.a.holder.position.set(w.x, WALL_H, -0.7); w.face = damp(w.face, w.stop > 0 ? 0 : (w.x - was) * side > 0 ? side * 1.57 : -side * 1.57, 6, dt); w.a.holder.rotation.y = w.face; n3Play(w.a, mv ? 'Walk' : 'Idle', dt);
      hand(w.a, 'Right', w.torch.position); w.torch.position.y += 0.2; w.fl.scale.set(0.7 + Math.random() * 0.14, 0.9 + Math.random() * 0.2, 1);
      w.spot.position.copy(w.torch.position); w.spot.position.y += 0.6; w.spot.position.z = 0.9; w.spot.target.position.set(w.px, w.py, 0); const dist = w.spot.position.distanceTo(w.spot.target.position); w.spot.angle = Math.atan(POOL_R / Math.max(2, dist)); w.spot.intensity = 42; w.spot.penumbra = 1; const hot = S.alarm > 0 && S.who === i;
      w.spot.color.set(hot ? 0xff5a3a : 0xffb86a); w.pool.position.set(w.px, w.py, 0.05); w.pool.scale.setScalar(POOL_R * 1.25); w.pool.material.opacity = hot ? 0.55 + 0.25 * Math.sin(S.t * 18) : 0.3; w.pool.material.color.set(hot ? 0xff6a40 : 0xffc070);
      if (w.bang.visible) { w.bang.position.set(w.x, WALL_H + 2.35, -0.7); if (w.stop <= 0) w.bang.visible = false; }
      if (!landed && Math.hypot(w.px - S.sway, w.py - (S.y + 0.95)) < POOL_R) inLight = i;
    });
    if (S.alarm > 0) { S.alarm -= dt; S.y = damp(S.y, S.haul, 3, dt); if (S.alarm <= 0) { S.grace = 1.3; S.lock = S.t + 0.25; } }
    else if (!landed) {
      S.gustAt -= dt; if (S.gustAt < 0.9 && !S.warned) { S.warned = true; n3Rustle(0.32, 2.6, 380); if ((S.gusts = (S.gusts || 0) + 1) <= 3) mgToast(X.wind, 2.2); } if (S.gustAt <= 0) { S.gust = 2.3; S.gustAt = 9 + Math.random() * 5 - S.men * 2; S.warned = false; }
      if (S.gust > 0) { S.gust -= dt; S.swv += Math.sin(S.t * 4.2) * 3.2 * dt; if (moving) { S.bumpT = (S.bumpT || 0) + dt; if (S.bumpT > 0.5) { S.bumpT = -3; S.sus = Math.min(0.9, S.sus + 0.3); S.lure = 3.2; S.near = Math.abs(watch[0].px) < Math.abs(watch[1].px) ? 0 : 1; mgToast(X.bump, 2.4); drum(0.35); n3Rustle(0.4, 0.25, 900); buzz(25); stat('라합 벽에 부딪힘'); } } }
      if (S.bumpT < 0) S.bumpT = Math.min(0, S.bumpT + dt);
      if (moving) { S.y -= 0.8 * dt; S.ph += dt * 7; S.creak = (S.creak || 0) + dt; if (S.creak > 0.55) { S.creak = 0; n3Rustle(0.05, 0.14, 650); } }
      if (inLight >= 0 && moving && S.grace <= 0) { S.sus += dt / 0.5; if (S.sus >= 1) caught(inLight); } else if (inLight >= 0) { S.sus = Math.max(0, S.sus - dt * 0.3); if (!S.told && !moving) { S.told = true; mgToast(X.still, 2.4); } } else S.sus = Math.max(0, S.sus - dt * 1.6);
      if (S.y <= 0) { S.y = 0; S.landT = 0; S.men++; mgTop(X.s2, `${S.men} / 2`); mgToast(X.safe, 3); sfxPick(); play('chime', 0.4); buzz(15); stat('라합 한 사람 내림'); }
    }
    S.swv += (-S.sway * 5 - S.swv * 1.3) * dt; S.sway += S.swv * dt * clamp(L / 5, 0.25, 1.2); S.lit = inLight;
    if (!landed) { a.holder.position.set(S.sway, S.y, 0.66); a.holder.rotation.set(0, Math.PI + S.sway * 0.25, 0); n3Play(a, 'Idle', dt); hang(a, S.ph, moving); }
    else { S.landT += dt; const e = S.landT; if (e < 0.35) { a.holder.position.y = 0; n3Play(a, 'Idle', dt); } else { const tx = -13, tz = 11, d = Math.hypot(tx - a.holder.position.x, tz - a.holder.position.z); a.holder.rotation.y = Math.atan2(tx - a.holder.position.x, tz - a.holder.position.z); a.holder.position.x += ((tx - a.holder.position.x) / d) * 4.2 * dt; a.holder.position.z += ((tz - a.holder.position.z) / d) * 4.2 * dt; n3Play(a, a.act.Run ? 'Run' : 'Walk', dt); }
      if (e > 2.7) { a.holder.visible = false; if (S.men < 2) nextMan(); else startC(); } }
    // the cord: from the sill bar down the face of the wall to his hands, and a tail below him
    const hp = N3.v2; if (!landed && a.bones.LeftHand && a.bones.RightHand) { a.holder.updateMatrixWorld(true); a.bones.LeftHand.getWorldPosition(hp).add(a.bones.RightHand.getWorldPosition(N3.v)).multiplyScalar(0.5); } else hp.set(S.sway, (landed ? Math.min(2.2, S.landT * 3) : S.y + 2.0), 0.4);
    const hx = hp.x, hy = hp.y, hz = hp.z, ty = landed ? hy - 0.2 : S.y - 0.75;
    rope.userData.lay((u, o) => { if (u < 0.72) { const s = u / 0.72; return o.set(hx * s + Math.sin(s * Math.PI) * S.sway * 0.2, lerp(BAR - 0.05, hy, s), lerp(0.1, hz, Math.pow(s, 2.2))); } const s = (u - 0.72) / 0.28; return o.set(hx + Math.sin(S.t * 2 + s * 2) * 0.03 * s, lerp(hy, ty, s), lerp(hz, 0.34, s)); }, 0.034);
    n3Play(rahab, 'Idle', dt);
  };
  // ── 3: the cord bound in the window, and the seventh day
  const loops = [], loopG = keep(new THREE.TorusGeometry(0.085, 0.03, 8, 18).rotateY(Math.PI / 2)), fam = [], rs = [], dust = [], RUB = 110;
  const rubG = (() => { const g = new THREE.BoxGeometry(1, 0.55, 0.72, 5, 3, 4), p = g.attributes.position; // a hewn block knocked about: corners broken off, faces uneven
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), c = Math.abs(x / 0.5) * Math.abs(y / 0.275) * Math.abs(z / 0.36), n = 1 + 0.07 * Math.sin(x * 9.1 + y * 6.3) * Math.cos(z * 7.7) + 0.035 * Math.sin(x * 21 + z * 17 + y * 13), k = (1 - 0.22 * c * c) * n; p.setXYZ(i, x * k, y * k, z * k); }
    g.computeVertexNormals(); return keep(g); })();
  const rubM = mat({ map: keep(tex('stone', [1, 1])), normalMap: keep(tex('stone_n', [1, 1])), color: 0xd2bc98, roughness: 0.96 });
  const rub = new THREE.InstancedMesh(rubG, rubM, RUB); rub.visible = false; rub.frustumCulled = false; rub.castShadow = true; rub.receiveShadow = true; sc.add(rub);
  { const cc = new THREE.Color(); for (let i = 0; i < RUB; i++) rub.setColorAt(i, cc.setHSL(0.085 + Math.random() * 0.03, 0.2 + Math.random() * 0.12, 0.5 + Math.random() * 0.22)); rub.instanceColor.needsUpdate = true; } // no two stones the same shade
  const winC = (W, H) => n3Screen(N3.v.set(0, BAR + 0.5, 0.05), W, H);
  const startC = () => { S.stage = 2; rope.visible = false; S.turnAcc = 0; S.turns = 0; S.ang = null; watch.forEach((w) => { w.spot.intensity = 0; w.pool.material.opacity = 0; w.bang.visible = false; }); mgTop(X.s3, '0 / 3'); mgToast(X.how3, 5); stat('라합 줄 매기 시작'); };
  const addLoop = () => { const m = new THREE.Mesh(loopG, ropeM); m.position.set(-0.22 + loops.length * 0.2, BAR, 0.03); sc.add(m); loops.push(m); S.turns = loops.length; mgTop(X.s3, `${S.turns} / 3`); n3Rustle(0.25, 0.2, 1500); mgNote(S.turns + 3, 0.2); buzz(14); if (S.turns >= 3) tied(); };
  const tied = () => { S.stage = 3; S.fin = 0; const kn = new THREE.Mesh(keep(new THREE.SphereGeometry(0.075, 10, 8)), ropeM); kn.position.set(0.3, BAR - 0.07, 0.07); sc.add(kn); rope.visible = true; play('chime', 0.6); mgToast(X.tied, 3.2); buzz([20, 40, 60]); stat('라합 붉은 줄 맴');
    at(2.6, () => { S.wide = S.fin; }); at(5.6, collapse); at(9, family); at(15, () => { if (!S.done) { S.done = true; mgEnd([[X.res[0], 2], [X.res[1], S.seen], [X.res[2], Math.round(S.t) + (LANG === 'ko' ? '초' : 's')]], X.tied); } }); };
  const collapse = () => { S.fall = 0; mgTop((MGT[LANG] || MGT.en).cord.title, ''); mgToast(X.day7, 3.4); cue('collapse', 1); cue('shofar', 0.5, 0.94); buzz([80, 40, 300]); rub.visible = true; stat('라합 성벽 무너짐');
    for (let i = 0; i < RUB; i++) { const s2 = i % 2 ? 1 : -1; rs.push({ p: P3(s2 * (3.0 + Math.random() * 17), 0.6 + Math.random() * (WALL_H - 0.6), -0.9 + Math.random() * 1.1), v: P3((Math.random() - 0.5) * 2.4, 0.5 + Math.random() * 2.5, 1.2 + Math.random() * 4.5), r: P3(Math.random() * 6, Math.random() * 6, Math.random() * 6), w: P3((Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5), s: i % 6 === 0 ? 1.15 + Math.random() * 0.6 : 0.3 + Math.random() * 0.7, rest: 0.18 + Math.random() * 0.9, d: Math.random() * 1.2 }); }
    for (let i = 0; i < 18; i++) { const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: glowT, color: 0xcbb692, transparent: true, opacity: 0, depthWrite: false }))), s2 = i % 2 ? 1 : -1; sp.position.set(s2 * (3.5 + Math.random() * 15), 0.8, 0.5 + Math.random() * 2); sc.add(sp); dust.push({ sp, d: Math.random() * 1.4, r: 4 + Math.random() * 5 }); } };
  const family = () => { S.close = S.fin; mgToast(X.saved, 5.6); play('chime', 0.5); const add = (a, k, i) => { if (k !== 1) a.holder.scale.multiplyScalar(k); a.holder.visible = true; sc.add(a.holder); a.holder.position.set(0.9 + i * 0.8, 0, 0.9 + (i % 2) * 0.7); fam.push(a); }; add(person('hero'), 1, 0); add(rahab, 1, 1); add(person('elder'), 1, 2); add(person('woman', null, 0xd9c8b2), 0.96, 3); }; // one of the young men who had been spies brings out Rahab, her father and her mother (6:23)
  const stepC = (dt) => { S.cp.set(1.8, BAR + 0.75, 6.4); S.cl.set(0, BAR + 0.25, 0); watch.forEach((w) => { n3Play(w.a, 'Idle', dt); hand(w.a, 'Right', w.torch.position); w.torch.position.y += 0.2; }); n3Play(rahab, 'Idle', dt); };
  const stepD = (dt) => {
    S.fin += dt; const wide = S.wide != null ? ease((S.fin - S.wide) / 2.6) : 0, C = N3.col;
    if (S.wide == null) { S.cp.set(1.8, BAR + 0.75, 6.4); S.cl.set(0, BAR - 0.3, 0); } else if (S.close == null) { const d = clamp(8.5 / (Math.tan((56 * Math.PI) / 360) * (MG.w / MG.h)), 19, 36); S.cp.set(5, 5.2, d); S.cl.set(0, 4.4, 0); } else { S.cp.set(-1.2, 3.4, 15.5); S.cl.set(0.6, 2.6, 2.5); } // and then down to the family coming out of the house
    sc.background.set(0x0a111f).lerp(C.set(0xd9b48c), wide); sc.fog.color.copy(sc.background); sc.fog.far = 85 + wide * 70; hemi.intensity = 0.7 + wide * 0.5; hemi.color.set(0x687ca8).lerp(C.set(0xdfe4ee), wide); hemi.groundColor.set(0x1e1710).lerp(C.set(0x8a6f4c), wide); moon.color.set(0xa9bce6).lerp(C.set(0xffdcae), wide); moon.intensity = 1.05 + wide * 0.9; moon.position.set(lerp(-7, 9, wide), 16, 9); S.stars.material.opacity = 0.85 * (1 - wide); // the night gives way to the morning of the seventh day
    watch.forEach((w) => { const on = wide < 0.5; w.a.holder.visible = on; w.torch.visible = on; w.spot.intensity = 0; w.pool.material.opacity = 0; if (on) { n3Play(w.a, 'Idle', dt); hand(w.a, 'Right', w.torch.position); w.torch.position.y += 0.2; } });
    rope.userData.lay((u, o) => o.set(0.3 + Math.sin(S.t * 1.4 + u * 3) * 0.06 * u, BAR - 0.07 - u * 4.4, 0.12 + 0.05 * u), 0.036); ropeM.emissiveIntensity = 0.55 + 0.4 * (0.5 + 0.5 * Math.sin(S.t * 3)); // the cord hangs from the bar and stirs in the air
    if (S.fall != null) { S.fall += dt; const e = ease(S.fall / 2.6), sy = 1 - 0.86 * e, D = N3.dm; walls.forEach((w) => { w.scale.y = sy; w.position.y = (WALL_H * sy) / 2; }); S.city.forEach((b) => { b.position.y = lerp(b.userData.y0, b.userData.h * 0.18, e); b.scale.y = lerp(1, 0.4, e); }); S.shake = Math.max(0, 1 - S.fall / 1.9);
      rs.forEach((r, i) => { const t = S.fall - r.d; if (t > 0 && !r.done) { r.v.y -= 9.8 * dt; r.p.addScaledVector(r.v, dt); r.r.addScaledVector(r.w, dt); if (r.p.y < r.rest) { r.p.y = r.rest; r.done = true; } } D.position.copy(r.p); D.rotation.set(r.r.x, r.r.y, r.r.z); D.scale.setScalar(t > 0 ? r.s : 0.001); D.updateMatrix(); rub.setMatrixAt(i, D.matrix); }); rub.instanceMatrix.needsUpdate = true;
      dust.forEach((o) => { const t = S.fall - o.d; if (t < 0) return; o.sp.position.y = 0.8 + t * 1.1; o.sp.scale.setScalar(o.r * (0.5 + t * 0.45)); o.sp.material.opacity = Math.max(0, Math.min(0.5, t * 1.2) * (1 - t / 4.6)); }); }
    fam.forEach((a, i) => { const tx = -4.5 - i * 0.7, tz = 26, d = Math.hypot(tx - a.holder.position.x, tz - a.holder.position.z); a.holder.rotation.y = Math.atan2(tx - a.holder.position.x, tz - a.holder.position.z); if (d > 0.3) { a.holder.position.x += ((tx - a.holder.position.x) / d) * 1.05 * dt; a.holder.position.z += ((tz - a.holder.position.z) / d) * 1.05 * dt; } n3Play(a, 'Walk', dt); });
    if (!fam.length) n3Play(rahab, 'Idle', dt);
  };
  S.start = () => { roofCam(); camera.position.copy(S.cp); mgToast(X.how1, 4.5); mgTop(X.s1, '0 / 6'); MG.bar.innerHTML = ''; };
  S.step = (dt) => { S.t += dt; for (let i = q.length - 1; i >= 0; i--) if (q[i].t <= S.t) { const f = q[i].fn; q.splice(i, 1); f(); }
    if (S.stage === 0) stepA(dt); else if (S.stage === 1) stepB(dt); else if (S.stage === 2) stepC(dt); else stepD(dt);
    for (const f of flax) { const m = f.m; m.position.x = damp(m.position.x, f.x, 18, dt); m.position.z = damp(m.position.z, f.z, 18, dt); m.position.y = damp(m.position.y, f.y, 12, dt); m.rotation.y = damp(m.rotation.y, f.ry, 10, dt); }
    if (S.flash > 0) S.flash -= dt * 1.4; };
  S.press = (x, y) => { S.moved = 0; if (S.stage === 0 && !S.ins) { const p = roofPoint(x, y); if (!p) return; let best = null, bd = 0.95; for (const f of flax) { if (f.lock) continue; const d = Math.hypot(f.x - p[0], f.z - p[1]); if (d < bd) { bd = d; best = f; } } if (best) { S.drag = best; best.y = ROOF + 0.62; best.ox = best.x - p[0]; best.oz = best.z - p[1]; n3Rustle(0.16, 0.16, 2200); buzz(6); } } else if (S.stage === 2) S.ang = null; };
  S.move = (x, y) => { if (S.stage === 0 && S.drag) { const p = roofPoint(x, y); if (p) { S.drag.x = clamp(p[0] + S.drag.ox, -2.2, 2.2); S.drag.z = clamp(p[1] + S.drag.oz, -4.55, -0.35); } }
    else if (S.stage === 2 && MG.down) { const [cx, cy] = winC(MG.w, MG.h), r = Math.hypot(x - cx, y - cy); if (r < 24) { S.ang = null; return; } const a = Math.atan2(y - cy, x - cx); if (S.ang != null) { let d = a - S.ang; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; if (Math.abs(d) < 1) { S.turnAcc += Math.abs(d); S.moved += Math.abs(d); } while (S.stage === 2 && S.turnAcc >= TAU * 0.9) { S.turnAcc -= TAU * 0.9; addLoop(); } } S.ang = a; } };
  S.release = () => { if (S.stage === 0) dropFlax(); else if (S.stage === 2 && S.moved < 0.3) { S.turnAcc += TAU * 0.46; if (S.turnAcc >= TAU * 0.9) { S.turnAcc -= TAU * 0.9; addLoop(); } else { n3Rustle(0.12, 0.12, 1500); buzz(6); } } S.ang = null; }; // a plain tap winds it half a turn, for anyone who would rather not draw circles
  S.draw = (c, W, H) => {
    const dt = Math.min(0.05, MG.dt || 0.016); if (S.intro) roofCam(); if (camera.fov !== 56) { camera.fov = 56; camera.updateProjectionMatrix(); }
    if (!S.cam0) { S.cam0 = true; camera.position.copy(S.cp); S.look = S.cl.clone(); } camera.position.x = damp(camera.position.x, S.cp.x, 2.6, dt); camera.position.y = damp(camera.position.y, S.cp.y, 2.6, dt); camera.position.z = damp(camera.position.z, S.cp.z, 2.6, dt); S.look.x = damp(S.look.x, S.cl.x, 3, dt); S.look.y = damp(S.look.y, S.cl.y, 3, dt); S.look.z = damp(S.look.z, S.cl.z, 3, dt);
    if (S.shake > 0) { camera.position.x += (Math.random() - 0.5) * 0.3 * S.shake; camera.position.y += (Math.random() - 0.5) * 0.3 * S.shake; } camera.lookAt(S.look);
    c.clearRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
    if (S.flash > 0) { const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.75); g.addColorStop(0, 'rgba(255,60,30,0)'); g.addColorStop(1, `rgba(255,60,30,${0.55 * S.flash})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    if (S.intro) return;
    if (S.stage === 0) { const k = S.ins ? 1 : 1 - clamp(S.clock / 32, 0, 1), x = 34, y = Math.max(92, n3Below() + 14); c.fillStyle = 'rgba(20,16,12,.6)'; c.beginPath(); c.arc(x, y, 14, 0, TAU); c.fill(); c.fillStyle = k > 0.75 ? '#ff8a4a' : '#f0c070'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, 11, -Math.PI / 2, -Math.PI / 2 + k * TAU); c.closePath(); c.fill(); // how near the lamp on the stairs is
      c.textAlign = 'left'; c.font = '500 13px Pretendard, sans-serif'; c.fillStyle = 'rgba(246,231,200,.92)'; c.shadowColor = 'rgba(0,0,0,.8)'; c.shadowBlur = 6; c.fillText(X.steps, x + 22, y + 1); c.shadowBlur = 0; }
    else if (S.stage === 1 && S.cur && S.landT == null) { const [sx, sy] = n3Screen(N3.v.set(S.sway, S.y + 1.0, 0.6), W, H);
      if (S.sus > 0.02 || S.lit >= 0) { c.lineCap = 'round'; c.strokeStyle = 'rgba(10,8,6,.5)'; c.lineWidth = 7; c.beginPath(); c.arc(sx, sy, 36, 0, TAU); c.stroke(); c.strokeStyle = S.sus > 0.6 ? '#ff5a3a' : '#ffb04a'; c.beginPath(); c.arc(sx, sy, 36, -Math.PI / 2, -Math.PI / 2 + Math.max(0.03, S.sus) * TAU); c.stroke(); } // how nearly he has been seen: it fills only while he moves in the light
      if (!MG.down && S.alarm <= 0) { const a = 0.6 + 0.3 * Math.sin(MG.t * 4), tw = 150, y = H - 96; c.globalAlpha = a; c.fillStyle = 'rgba(20,16,12,.66)'; c.beginPath(); if (c.roundRect) c.roundRect(W / 2 - tw / 2, y - 19, tw, 38, 19); else c.rect(W / 2 - tw / 2, y - 19, tw, 38); c.fill(); c.fillStyle = '#f6e7c8'; c.font = '600 14px Pretendard, sans-serif'; c.fillText(X.hold, W / 2, y + 1); c.globalAlpha = 1; } }
    else if (S.stage === 2) { const [cx, cy] = winC(W, H), R = Math.min(W, H) * 0.2; for (let i = 0; i < 12; i++) { const a = MG.t * 2.4 - i * 0.24; c.fillStyle = `rgba(255,214,150,${0.85 * (1 - i / 12)})`; c.beginPath(); c.arc(cx + Math.cos(a) * R, cy + Math.sin(a) * R, 6 * (1 - i / 16), 0, TAU); c.fill(); } // a light running round the window: draw the same circle
      for (let i = 0; i < 3; i++) { c.fillStyle = i < S.turns ? '#e0383c' : 'rgba(246,231,200,.3)'; c.beginPath(); c.arc(W / 2 + (i - 1) * 22, cy + R + 34, 6.5, 0, TAU); c.fill(); } }
  };
  S.dispose = () => { camera.fov = S.fov0; camera.updateProjectionMatrix(); n3Free(own, sc); };
  S.dbg = { flax, segs, watch, spies, winC, ROOF }; // for the test harness
  return S;
}
for (const k of ['ko', 'en']) if (MGT[k] && MGT[k].cord) { MGT[k].cord.how = C3T[k].how; MGT[k].cord.ref = C3T[k].ref; }
MG_GAMES.cord = () => { try { return mgCord3(); } catch (e) { console.error('cord3', e); return mgCord(); } };

// The stones of remembrance (Joshua 4): twelve stones taken up from the dry bed of the Jordan where the priests stood with the ark,
// and laid one on another into a cairn. Each stone is chosen from the riverbed, held over the pile, and let go: a stone rests only if
// its weight falls within what holds it up, so flat slabs make the base and the round stones of the later tribes must be laid with care.
const S3T = {
  ko: { pick: '강바닥에서 돌 하나를 고르세요', aim: '좌우로 끌어 자리를 정하고, 손을 떼면 놓습니다', out: '돌무더기 둘레 안에 놓으세요', shaky: '흔들려요 — 겨우 섰습니다', two: '두 번째 단부터는 아래 두 돌에 걸쳐 놓아야 섭니다', slab: '넓적한 돌', block: '모난 돌', round: '둥근 돌', falls: '미끄러진 돌', how: '물이 멈춘 요단 강바닥에서 돌을 하나씩 골라 기념 돌무더기를 쌓습니다. 놓기 전에 아래 막대를 보세요. 흰 점(돌의 무게)이 초록 띠(받쳐 주는 자리) 안에 있어야 돌이 섭니다. 넓적한 돌은 쌓기 쉽고, 둥근 돌은 어렵습니다. 마이크를 누르거나 글로 쓰면 돌에 감사가 새겨집니다.' },
  en: { pick: 'Choose a stone from the riverbed', aim: 'Drag to place it, and let go to lay it down', out: 'Lay it within the ring of the cairn', shaky: 'It wobbles, but it stands', two: 'From the second course up, a stone must lie across two below', slab: 'flat stone', block: 'square stone', round: 'round stone', falls: 'Stones that slipped', how: 'Choose stones one by one from the dry bed of the Jordan and build the cairn of remembrance. Before you let go, look at the bar: the white dot (the stone\'s weight) must lie on the green band (what holds it up). Flat stones are easy to lay, round ones hard. Speak or write, and a thanksgiving is cut into the stone.' },
};
function mgStones3() {
  const T = MS().stones, X = S3T[LANG] || S3T.en, own = [], sc = new THREE.Scene(), RING = 2.1, SINK = 0.92;
  const S = { q: [], scene: sc, t: 0, phase: 'pick', n: 0, perfect: 0, carved: 0, falls: 0, pile: [], tray: [], hold: null, hx: 0, drop: null, tip: [], done: false, cp: P3(0, 3.6, 10.5), cl: P3(0, 1.3, 0), fov0: camera.fov, look: null, flash: 0 };
  const keep = (o) => { own.push(o); return o; }, ease = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
  // the world: a pale dawn over the riverbed, the water heaped up far upstream (3:16), the priests with the ark in the midst of the Jordan (3:17)
  sc.fog = new THREE.Fog(0xc9b9a0, 30, 120);
  { const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(200, 24, 12)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vD; void main() { vec3 d = normalize(vD); vec3 c = mix(vec3(0.86, 0.72, 0.60), vec3(0.30, 0.50, 0.62), pow(clamp(d.y, 0.0, 1.0), 0.5)); c += vec3(1.0, 0.78, 0.5) * pow(max(dot(d, normalize(vec3(-0.6, 0.12, -0.8))), 0.0), 18.0) * 0.5; gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}' }))); sky.renderOrder = -10; sc.add(sky); S.sky = sky; }
  const hemi = new THREE.HemisphereLight(0xd6e6ee, 0x7c6650, 0.95), sun = new THREE.DirectionalLight(0xffdcb0, 1.9); sun.position.set(-6, 9, 7); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 5, bottom: -1.5, near: 1, far: 30 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.02; sc.add(hemi, sun, sun.target); keep(sun.shadow.map);
  { const g = new THREE.Mesh(keep(new THREE.PlaneGeometry(120, 120).rotateX(-Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ map: keep(tex('sand', [26, 26])), normalMap: keep(tex('sand_n', [26, 26])), color: 0x8c8679, roughness: 1 }))); g.receiveShadow = true; g.position.z = -30; sc.add(g); }
  { // the dry bed: wet-dark sand toward the river, river cobbles everywhere
    const n = 340, peb = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(1, 9, 6)), keep(new THREE.MeshStandardMaterial({ roughness: 0.85 })), n), d = new THREE.Object3D(), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const z = 4 - Math.pow(Math.random(), 0.7) * 40, x = (Math.random() - 0.5) * (14 + -z * 0.9), s = 0.05 + Math.random() * 0.16; d.position.set(Math.abs(x) < 2.6 && z > -2.6 && z < 3.6 ? x + Math.sign(x || 1) * 3 : x, s * 0.25, z); d.scale.set(s * (1 + Math.random() * 0.6), s * 0.5, s); d.rotation.y = Math.random() * 6; d.updateMatrix(); peb.setMatrixAt(i, d.matrix); peb.setColorAt(i, c.setHSL(0.08 + Math.random() * 0.05, 0.12 + Math.random() * 0.12, 0.42 + Math.random() * 0.3)); }
    peb.receiveShadow = true; sc.add(peb); keep(peb);
    const wet = new THREE.Mesh(keep(new THREE.PlaneGeometry(70, 26).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({ color: 0x3e3226, transparent: true, opacity: 0.22, depthWrite: false }))); wet.position.set(0, 0.01, -25); sc.add(wet);
  }
  { // the water standing up in a heap far upstream: a wall of moving water with light through it
    const m = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 vU; void main() { vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float t; varying vec2 vU; float h(float x) { return fract(sin(x * 127.1) * 43758.5); } void main() { float col = floor(vU.x * 260.0), st = h(col), sp = 0.6 + h(col + 7.0), v = fract(vU.y * 1.3 - t * 0.22 * sp + st); float streak = smoothstep(0.0, 0.5, v) * (1.0 - smoothstep(0.5, 1.0, v)) * step(0.55, h(col + 3.0)); vec3 c = mix(vec3(0.14, 0.34, 0.37), vec3(0.42, 0.62, 0.62), pow(vU.y, 0.8)); c += vec3(0.10, 0.16, 0.16) * streak; float crest = smoothstep(0.35, 0.55, vU.y) * (1.0 - smoothstep(0.55, 0.8, vU.y)); c = mix(c, vec3(0.82, 0.88, 0.86), crest * 0.35 * (0.6 + 0.4 * sin(vU.x * 300.0 + t * 2.0))); c = mix(c, vec3(0.80, 0.76, 0.70), 0.55); float a = (1.0 - smoothstep(0.45, 1.0, vU.y)) * smoothstep(0.0, 0.18, vU.x) * (1.0 - smoothstep(0.82, 1.0, vU.x)) * (0.35 + 0.65 * smoothstep(0.0, 0.25, vU.y)); gl_FragColor = vec4(c, 0.78 * a);\n#include <colorspace_fragment>\n}', side: THREE.DoubleSide }));
    const g = keep(new THREE.CylinderGeometry(118, 118, 4.2, 64, 1, true, -0.36, 0.72)); const w = new THREE.Mesh(g, m); w.rotation.y = Math.PI; w.position.set(0, 1.9, 12); sc.add(w); S.water = m; // an arc across the valley, the near face toward us
  }
  { // the banks: tamarisk and reeds on both sides
    const side = (im, n, x0, x1, s0, s1) => { if (!im) return; const m = keep(new THREE.InstancedMesh(im.geometry, im.material, n)), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { const sg = i % 2 ? 1 : -1, z = 2 - Math.random() * 44; d.position.set(sg * (x0 + Math.random() * (x1 - x0) + Math.max(0, -z) * 0.25), 0, z); d.rotation.y = Math.random() * 6; d.scale.setScalar(s0 + Math.random() * (s1 - s0)); d.updateMatrix(); m.setMatrixAt(i, d.matrix); } sc.add(m); };
    side(M.shrub, 40, 7, 16, 0.8, 1.5); side(M.shrub2, 30, 8, 18, 0.8, 1.4); side(M.shrub3, 30, 6.5, 16, 0.8, 1.6); side(M.acacia, 8, 10, 22, 0.8, 1.2);
  }
  // the priests and the ark, standing on dry ground in the midst of the Jordan
  const people = [];
  { const H = HOST.src; if (H && H.lev && H.bear && H.arkMesh) { try { const hd = Math.PI / 2 + 0.25, fx = Math.sin(hd), fz = Math.cos(hd), x0 = 1.2, z0 = -13, ark = H.arkMesh.clone(true); ark.visible = true; ark.position.set(x0, 1.36, z0); ark.rotation.y = hd; ark.traverse((o) => { if (o.isMesh) o.castShadow = false; }); sc.add(ark);
      for (const [ox, oz] of [[0.61, 1.15], [-0.61, 1.15], [0.61, -1.15], [-0.61, -1.15]]) { const b = procBody(H.lev, H.bear, ox < 0); if (oz < 0) dyeCloth(b.root, 2, 0x2f4f9a); b.bones = {}; b.w = {}; for (const k in b.act) b.act[k].setEffectiveWeight(k === 'Idle' ? 1 : 0); b.holder.visible = true; b.holder.position.set(x0 + ox * fz + oz * fx, 0, z0 - ox * fx + oz * fz); b.holder.rotation.y = hd; sc.add(b.holder); people.push(b); } } catch (e) { /* the ark stays in the procession */ } } }
  // the ring of the cairn at Gilgal
  const stoneTex = keep(tex('stone', [1, 1])), stoneN = keep(tex('stone_n', [1, 1]));
  { const n = 16, m = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(1, 10, 7)), keep(new THREE.MeshStandardMaterial({ map: stoneTex, color: 0x9c8e78, roughness: 0.95 })), n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, r = RING + 0.32; d.position.set(Math.cos(a) * r, 0.04, Math.sin(a) * r * 0.55); d.scale.set(0.16 + Math.random() * 0.08, 0.1, 0.13); d.rotation.y = a; d.updateMatrix(); m.setMatrixAt(i, d.matrix); } m.receiveShadow = true; m.castShadow = true; sc.add(m); keep(m); }
  // stones
  const geoFor = (D) => { const g = new THREE.SphereGeometry(1, 30, 20), p = g.attributes.position; let q = D.seed % 233280; const rnd = () => (q = (q * 9301 + 49297) % 233280) / 233280, ph = [rnd() * 6, rnd() * 6, rnd() * 6, rnd() * 6];
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const sp = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), e); x = sp(x, D.e); z = sp(z, D.e); y = sp(y, D.e * 0.85); const n = 1 + 0.11 * Math.sin(x * 2.3 + ph[0]) * Math.sin(y * 1.9 + ph[1]) * Math.sin(z * 2.6 + ph[2]) + 0.04 * Math.sin(x * 7 + z * 5 + ph[3]) + 0.015 * Math.sin(x * 23 + y * 19 + z * 17), wide = 1 + 0.08 * y * Math.sin(ph[3]); p.setXYZ(i, x * n * wide * D.w / 2, y * n * D.h / 2, z * n * D.d / 2); } // lumpy, a little wider at one end, never a pillow
    g.computeVertexNormals(); return keep(g); };
  const mkDef = (n) => { const late = n / 11, r = Math.random(), kind = r < lerp(0.7, 0.35, late) ? 'slab' : r < lerp(0.95, 0.8, late) ? 'block' : 'round', B = { slab: [1.2, 0.34, 0.86, 0.86, 0.4], block: [0.92, 0.5, 0.78, 0.66, 0.6], round: [0.84, 0.6, 0.74, 0.38, 0.92] }[kind], s = lerp(1.05, 0.88, late) * (0.9 + Math.random() * 0.2);
    return { kind, w: B[0] * s, h: B[1] * s * (0.9 + Math.random() * 0.2), d: B[2] * s, f: B[3] * (0.92 + Math.random() * 0.12), e: B[4], seed: Math.floor(Math.random() * 1e5) + 1, hue: 0.085 + Math.random() * 0.035, lit: 0.62 + Math.random() * 0.16, label: T.tribes[n], own: false }; };
  const labelTex = (t) => keep(canvasTex(512, 150, (c, w, h) => { const s = t.length > 14 ? t.slice(0, 13) + '…' : t; let fs = 92; const f = (n) => (jmHas(s, 800) ? `800 ${n}px "JM","AppleMyungjo","Batang",serif` : `700 ${n}px ${SERIF_NO_JM}`); c.font = f(fs); while (fs > 34 && c.measureText(s).width > w * 0.94) { fs -= 2; c.font = f(fs); } c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(255,240,215,.35)'; c.fillText(s, w / 2, h / 2 + 3); c.fillStyle = 'rgba(30,18,8,.95)'; c.fillText(s, w / 2, h / 2); })); // cut into the stone: dark letters, a faint lit lower edge, no glow // dark letters with a pale bloom: they read on light stone and dark
  const mkStone = (D) => { const g = new THREE.Group(), m = new THREE.Mesh(geoFor(D), keep(new THREE.MeshStandardMaterial({ map: stoneTex, normalMap: stoneN, normalScale: new THREE.Vector2(0.8, 0.8), color: new THREE.Color().setHSL(D.hue, 0.22, D.lit), roughness: 0.92 }))); m.castShadow = true; m.receiveShadow = true; g.add(m);
    const lw = Math.min(D.w * 0.98, 1.3), lab = new THREE.Mesh(keep(new THREE.PlaneGeometry(lw, (lw * 150) / 512)), keep(new THREE.MeshBasicMaterial({ map: labelTex(D.label), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }))); lab.position.set(0, 0, D.d / 2 * 1.04 + 0.01); g.add(lab); g.userData = { m, lab }; D.g = g; sc.add(g); return g; };
  const relabel = (D) => { const l = D.g.userData.lab; l.material.map = labelTex(D.label); l.material.needsUpdate = true; };
  const ghost = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 12, 8)), keep(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }))); ghost.visible = false; sc.add(ghost);
  // where a stone held at x would come to rest, what would hold it, and whether it would stand
  const land = (D, x) => {
    const L = x - (D.w / 2) * 0.94, R = x + (D.w / 2) * 0.94; let top = 0; const over = [];
    for (const p of S.pile) { const pl = p.x - (p.D.w / 2) * 0.94, pr = p.x + (p.D.w / 2) * 0.94; if (pr <= L || pl >= R) continue; const t = p.y + (p.D.h / 2) * SINK; over.push([p, t]); top = Math.max(top, t); }
    const sup = over.filter(([, t]) => t > top - 0.2).map(([p]) => p), y = top + (D.h / 2) * SINK; // a stone settles onto all that comes within a hand's breadth of it
    if (!sup.length) { const out = Math.abs(x) > RING - D.w * 0.3; return { y, span: [-RING, RING], ok: !out, out, ground: true, sup }; }
    let a = Infinity, b = -Infinity; for (const p of sup) { const ft = p.D.f, pa = Math.max(L, p.x - (ft * p.D.w) / 2), pb = Math.min(R, p.x + (ft * p.D.w) / 2); if (pb > pa) { a = Math.min(a, pa); b = Math.max(b, pb); } else { const e = p.x < x ? Math.min(R, p.x + p.D.w * 0.3) : Math.max(L, p.x - p.D.w * 0.3); a = Math.min(a, e); b = Math.max(b, e); } }
    const c0 = x - (D.f * D.w) / 2 - 0.1, c1 = x + (D.f * D.w) / 2 + 0.1, span = [Math.max(a, c0), Math.min(b, c1)], bridge = sup.length >= 2 || top < 1.25 || S.relax || sup[0].D.f * sup[0].D.w >= D.w * 0.95;
    const ok = bridge && span[1] - span[0] > 0.02 && x > span[0] - 0.06 && x < span[1] + 0.06;
    return { y, span, ok, out: false, ground: false, sup, bridge }; // from the second course up a stone stands only lying across two below it, as in a real cairn
  };
  const floorAt = (x) => { let y = 0; for (const p of S.pile) { const a = (p.D.w / 2) * 0.96, u = (x - p.x) / a; if (u > -1 && u < 1) y = Math.max(y, p.y + (p.D.h / 2) * Math.sqrt(1 - u * u)); } return y; }; // the top of the pile (or the riverbed) under x, each stone a rounded lump
  const pileTop = () => S.pile.reduce((m, p) => Math.max(m, p.y + p.D.h / 2), 0);
  // the riverbed tray: four stones to choose from, laid at your feet
  const fillTray = () => { S.tray.forEach((D) => { if (D.g && !D.taken) { sc.remove(D.g); } }); S.tray = []; for (let k = 0; k < 4; k++) { const D = mkDef(S.n); mkStone(D); D.tx = -1.74 + k * 1.16; D.g.position.set(D.tx, D.h * 0.42, 3.3); D.g.rotation.set(0, (Math.random() - 0.5) * 0.5, 0); D.g.userData.lab.visible = false; S.tray.push(D); } S.phase = 'pick'; mgTop(T.title, `${S.n + 1} / 12`); mgToast(X.pick, 2.2); MG.bar.innerHTML = ''; };
  const canLay = (D) => { for (let x = -RING; x <= RING; x += 0.05) { const r = land(D, x); if (r.ok && !r.out) return true; } return false; };
  const take = (D) => { D.taken = true; S.tray.forEach((o) => { if (o !== D) { o.leave = 0; } }); S.hold = D; S.relax = false; if (!canLay(D)) S.relax = true; S.hx = clamp(D.tx * 0.4, -1.2, 1.2); D.fly = 0; D.from = D.g.position.clone(); D.g.userData.lab.visible = true; S.phase = 'aim'; mgToast(X.aim + ' · ' + X[D.kind], 2.4); bar(); n3Rustle(0.18, 0.12, 900); drum(0.15); buzz(8); };
  const after = (sec, fn) => S.q.push({ t: S.t + sec, fn });
  const clack = (v = 1) => { drum(0.3 * v); n3Rustle(0.55 * v, 0.05, 2300); };
  const drop = () => { const D = S.hold; if (!D || D.fly < 1) return; { const r0 = land(D, S.hx); if (!r0.ok && !r0.out) { for (let d = 0.02; d <= 0.36; d += 0.02) { if (land(D, S.hx - d).ok) { S.hx -= d; break; } if (land(D, S.hx + d).ok) { S.hx += d; break; } } } } /* a helping hand: a near miss slides to where it will stand */ const r = land(D, S.hx); if (r.out) { mgToast(X.out, 1.8); buzz(15); return; } S.hold = null; S.phase = 'fall'; S.drop = { D, x: S.hx, y: D.g.position.y, vy: 0, r }; ghost.visible = false; MG.bar.innerHTML = ''; if (MG.rec) { try { MG.rec.stop(); } catch (e) { /* fine */ } } };
  const settle = (f) => { const D = f.D, r = f.r, mid = (r.span[0] + r.span[1]) / 2, wid = Math.max(0.01, r.span[1] - r.span[0]), off = Math.abs(f.x - mid) / wid; const p = { D, x: f.x, y: r.y, wob: 0, tilt: r.sup.length ? clamp((f.x - mid) * -0.18, -0.06, 0.06) : 0 };
    D.g.position.set(p.x, p.y, (Math.random() - 0.5) * 0.18); S.pile.push(p); S.n++; if (D.own) S.carved++; clack(1); buzz(12); S.flash = 0.6;
    if (!r.ground && off < 0.16) { S.perfect++; mgToast(T.perfect, 1.3); sfxPick(); } else if (!r.ground && off > 0.36) { p.wob = 1; mgToast(X.shaky, 1.6); }
    stat('기억의 돌 쌓음:' + D.kind);
    if (S.n >= 12) { S.phase = 'end'; play('chime', 0.6); mgToast(T.done, 3); S.endT = S.t; } else after(0.7, fillTray); };
  const tipOff = (f) => { if (f.r.bridge === false) after(0.2, () => mgToast(X.two, 2.6)); const D = f.D, r = f.r, side = f.x < (r.span[0] + r.span[1]) / 2 ? -1 : 1, px = side < 0 ? r.span[0] : r.span[1]; S.tip.push({ D, px, py: r.y - (D.h / 2) * SINK, side, a: 0, w: 0, x: f.x, y: r.y, vx: 0, vy: 0, t: 0, free: false }); S.falls++; if (f.r.bridge !== false) mgToast(T.fell, 1.8); clack(0.7); buzz([20, 30, 40]); stat('기억의 돌 미끄러짐');
    after(1.3, () => { if (S.done) return; const nd = Object.assign({}, D, { g: null, taken: true, fly: 0 }); mkStone(nd); nd.g.position.copy(D.g.position); nd.g.position.y = pileTop() + 2.2; nd.from = nd.g.position.clone(); S.hold = nd; S.relax = false; if (!canLay(nd)) S.relax = true; S.phase = 'aim'; bar(); }); };
  // speaking or writing a thanksgiving into the stone held
  const carve = (t) => { t = (t || '').trim(); if (!t || !S.hold) return; S.hold.label = t.slice(0, 40); S.hold.own = true; relabel(S.hold); stat('기억의 돌 감사 새김'); mgToast('“' + t.slice(0, 40) + '”', 2.6); };
  const listen = () => { const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) { mgToast(T.nomic, 3); write(); return; } if (MG.rec) { try { MG.rec.stop(); } catch (e) { /* fine */ } return; }
    const r = new SR(); MG.rec = r; r.lang = { ko: 'ko-KR', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP', vi: 'vi-VN', tl: 'fil-PH', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', ur: 'ur-PK', ar: 'ar-SA' }[LANG] || 'en-US'; r.interimResults = true; r.maxAlternatives = 1;
    const b = MG.bar.querySelector('.mgb'); if (b) { b.classList.add('rec'); b.querySelector('span').textContent = T.listening; } stat('기억의 돌 음성 사용');
    let last = ''; r.onresult = (e) => { last = Array.from(e.results).map((x) => x[0].transcript).join(' '); }; r.onerror = () => mgToast(T.nomic, 3); r.onend = () => { MG.rec = null; if (b) { b.classList.remove('rec'); b.querySelector('span').textContent = T.mic; } if (last) carve(last); };
    try { r.start(); } catch (e) { MG.rec = null; mgToast(T.nomic, 3); write(); } };
  const write = () => { MG.bar.innerHTML = ''; const f = document.createElement('form'); f.className = 'mgw'; f.innerHTML = `<input maxlength="40" placeholder="${T.placeholder}"><button class="mgb" type="submit">${T.ok}</button>`; f.addEventListener('submit', (e) => { e.preventDefault(); carve(f.querySelector('input').value); bar(); }); MG.bar.append(f); setTimeout(() => f.querySelector('input').focus(), 30); };
  const bar = () => { MG.bar.innerHTML = ''; const b1 = document.createElement('button'), b2 = document.createElement('button'); b1.className = 'mgb'; b2.className = 'mgb ghost'; b1.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12h-2Z" fill="currentColor"/></svg><span>${T.mic}</span>`; b2.textContent = T.type; b1.addEventListener('click', listen); b2.addEventListener('click', write); MG.bar.append(b1, b2); };
  const planeX = (x, y, z0 = 0) => { N3.ndc.set((x / MG.w) * 2 - 1, -(y / MG.h) * 2 + 1); N3.ray.setFromCamera(N3.ndc, camera); N3.plane.set(N3.v.set(0, 0, 1), -z0); return N3.ray.ray.intersectPlane(N3.plane, N3.v2) ? N3.v2.x : null; };
  const frame = () => { const asp = MG.w / MG.h, tn = Math.tan((50 * Math.PI) / 360), top = pileTop(), D = clamp(2.55 / (tn * asp), 7, 13) + top * 0.45; S.cp.set(0.6, 2.7 + top * 0.6, D); S.cl.set(0, 0.55 + top * 0.55, 0.2); };
  S.start = () => { frame(); camera.position.copy(S.cp); fillTray(); };
  S.step = (dt) => { S.t += dt; for (let i = S.q.length - 1; i >= 0; i--) if (S.q[i].t <= S.t) { const f = S.q[i].fn; S.q.splice(i, 1); f(); } frame(); S.water.uniforms.t.value = S.t; for (const b of people) n3Play(b, 'Idle', dt);
    for (const D of S.tray) { if (D.taken) continue; if (D.leave != null) { D.leave += dt; D.g.position.y -= dt * 0.4; if (D.leave > 0.6) { sc.remove(D.g); D.taken = true; } } else if (S.phase === 'pick') { const k = 0.5 + 0.5 * Math.sin(S.t * 3 + D.tx * 2); D.g.userData.m.material.emissive.setRGB(0.16 * k, 0.11 * k, 0.04 * k); } }
    const H = S.hold; if (H) { H.g.userData.m.material.emissive.setRGB(0, 0, 0); const late = S.n / 11, hy = pileTop() + 0.85 + H.h / 2, tr = S.n >= 6 ? Math.sin(S.t * 1.7) * 0.02 * late : 0; // the hands holding the later stones tremble a little
      if (H.fly < 1) { H.fly = Math.min(1, H.fly + dt * 2.2); const e = ease(H.fly); H.g.position.set(lerp(H.from.x, S.hx, e), lerp(H.from.y, hy, e) + Math.sin(e * Math.PI) * 0.8, lerp(H.from.z, 0, e)); H.g.rotation.y = damp(H.g.rotation.y, 0, 6, dt); }
      else { H.g.position.set(S.hx + tr, hy + Math.sin(S.t * 2) * 0.03, 0); const r = land(H, S.hx + tr); ghost.visible = !r.out; ghost.position.set(S.hx + tr, r.y, 0); ghost.scale.set(H.w / 2, H.h / 2, H.d / 2); ghost.material.color.set(r.ok ? 0xbff5a8 : 0xff9a7a); if (r.bridge === false && !S.toldTwo) { S.toldTwo = true; mgToast(X.two, 2.6); } S.aimR = r; S.aimX = S.hx + tr; } }
    const f = S.drop; if (f) { f.vy -= 14 * dt; f.y += f.vy * dt; f.D.g.position.set(f.x, Math.max(f.y, f.r.y), 0); if (f.y <= f.r.y) { S.drop = null; if (f.r.ok) settle(f); else tipOff(f); S.phase = S.phase === 'fall' ? 'wait' : S.phase; } }
    for (const p of S.tip) { p.t += dt; const g = p.D.g; if (!p.free) { p.w += 9 * dt; p.a += p.w * dt; const ph = -p.side * p.a, ca = Math.cos(ph), sa = Math.sin(ph), rx = p.x - p.px, ry = p.y - p.py; g.position.set(p.px + rx * ca - ry * sa, p.py + rx * sa + ry * ca, 0); g.rotation.z = ph; /* it turns over the edge of what held it */ if (p.a > 0.9) { p.free = true; p.vx = p.side * (1.4 + p.w * 0.15); p.vy = 0.5; } }
      else { const D = p.D, hw = D.w * 0.32, lo = D.h * 0.42; for (let k = 0; k < 3; k++) { const h = dt / 3; p.vy -= 12 * h; // a few small steps so it never sinks into a stone below
          const nx = g.position.x + p.vx * h, cur = g.position.y - lo, need = Math.max(floorAt(nx - hw), floorAt(nx), floorAt(nx + hw)); if (need > cur + 0.22) { p.vx *= -0.3; if (Math.abs(p.vx) > 0.3) clack(0.25); } else g.position.x = nx; // a face of stone in the way turns it back
          g.position.y += p.vy * h; const fl = Math.max(floorAt(g.position.x - hw), floorAt(g.position.x), floorAt(g.position.x + hw)) + lo;
          if (g.position.y < fl) { g.position.y = fl; if (p.vy < -1.4) { p.vy *= -0.3; clack(0.45); buzz(6); } else p.vy = 0; const sl = (floorAt(g.position.x + hw) - floorAt(g.position.x - hw)) / (2 * hw); p.vx = (p.vx - sl * 9 * h) * (Math.abs(sl) < 0.35 ? 0.9 : 0.985); if (Math.abs(p.vx) < 0.04 && Math.abs(sl) < 0.35) { p.vx = 0; p.rest = (p.rest || 0) + h; } } }
        g.rotation.z -= (p.vx / Math.max(0.2, D.h * 0.45)) * dt; } // it rolls only as it moves, and comes to rest where it lodges
      const fade = clamp((p.t - 2.6) / 0.5, 0, 1); if (fade > 0) { const mm = g.userData.m.material; mm.transparent = true; mm.opacity = 1 - fade; g.userData.lab.material.opacity = 1 - fade; } if (p.t > 3.1) { g.visible = false; } }
    S.tip = S.tip.filter((p) => p.t <= 3.1);
    for (const p of S.pile) { if (p.wob > 0) p.wob = Math.max(0, p.wob - dt * 0.8); p.D.g.rotation.z = p.tilt + Math.sin(S.t * 14) * 0.05 * p.wob; }
    if (S.phase === 'end' && !S.done && S.t - S.endT > 1.2) { S.done = true; const dad = n3Actor('elder') || n3Dummy(); dad.holder.position.set(1.6, 0, 1.6); dad.holder.rotation.y = -1.0; sc.add(dad.holder); people.push(dad); n3Play(dad, 'Idle', 0); S.kids = true; /* an elder of the tribe stands by the stones; the child's question comes in the words */
      after(1.8, () => mgAsk(T, () => mgEnd([[T.res[0], 12], [T.res[1], S.perfect], [X.falls, S.falls], [T.res[2], S.carved]], T.done))); } // the child of a later day asks what these stones mean (4:6)
    if (S.flash > 0) S.flash -= dt * 1.6;
  };
  S.press = (x, y) => { S.downX = x;
    if (S.phase === 'pick') { N3.ndc.set((x / MG.w) * 2 - 1, -(y / MG.h) * 2 + 1); N3.ray.setFromCamera(N3.ndc, camera); let best = null, bd = 1.0; for (const D of S.tray) { if (D.taken || D.leave != null) continue; const d = N3.ray.ray.distanceToPoint(D.g.position); if (d < bd) { bd = d; best = D; } } if (best) take(best); return; }
    if (S.phase === 'aim' && S.hold) { S.drag = true; S.grab = planeX(x, y); S.hx0 = S.hx; } };
  S.move = (x, y) => { if (!S.drag || !S.hold || S.grab == null) return; const px = planeX(x, y); if (px == null) return; S.hx = clamp(S.hx0 + (px - S.grab), -RING - 0.4, RING + 0.4); };
  S.release = () => { if (S.drag) { S.drag = false; drop(); } };
  S.draw = (c, W, H) => {
    const dt = Math.min(0.05, MG.dt || 0.016); if (camera.fov !== 50) { camera.fov = 50; camera.updateProjectionMatrix(); } if (!S.look) { frame(); camera.position.copy(S.cp); S.look = S.cl.clone(); }
    if (S.kids) { S.cp.set(2.4, 2.1, 6.2); S.cl.set(0.6, 1.1, 0); } camera.position.x = damp(camera.position.x, S.cp.x, 2.4, dt); camera.position.y = damp(camera.position.y, S.cp.y, 2.4, dt); camera.position.z = damp(camera.position.z, S.cp.z, 2.4, dt); S.look.x = damp(S.look.x, S.cl.x, 3, dt); S.look.y = damp(S.look.y, S.cl.y, 3, dt); S.look.z = damp(S.look.z, S.cl.z, 3, dt); camera.lookAt(S.look);
    c.clearRect(0, 0, W, H); if (S.intro) return;
    if (S.flash > 0) { c.fillStyle = `rgba(255,236,190,${0.18 * S.flash})`; c.fillRect(0, 0, W, H); }
    const r = S.aimR; if (S.phase === 'aim' && S.hold && S.hold.fly >= 1 && r && !r.out) { // the balance bar: the green band is what holds the stone up, the white dot is its weight
      const y0 = r.y - (S.hold.h / 2) * SINK, [ax, ay] = n3Screen(N3.v.set(r.span[0], y0, 0.5), W, H), [bx] = n3Screen(N3.v.set(r.span[1], y0, 0.5), W, H), [dx, dy] = n3Screen(N3.v.set(S.aimX, y0, 0.5), W, H), [hx, hy] = n3Screen(N3.v.set(S.aimX, S.hold.g.position.y - S.hold.h / 2, 0), W, H), by = Math.max(ay, hy + 26) + 18;
      c.lineCap = 'round'; c.strokeStyle = 'rgba(255,250,235,.35)'; c.lineWidth = 1.5; c.setLineDash([4, 5]); c.beginPath(); c.moveTo(hx, hy + 4); c.lineTo(dx, by - 8); c.stroke(); c.setLineDash([]);
      if (!r.ground) { c.strokeStyle = 'rgba(20,16,12,.55)'; c.lineWidth = 11; c.beginPath(); c.moveTo(Math.min(ax, bx) - 1, by); c.lineTo(Math.max(ax, bx) + 1, by); c.stroke(); c.strokeStyle = r.ok ? '#7fdc6a' : '#ff7a5a'; c.lineWidth = 7; c.beginPath(); c.moveTo(ax, by); c.lineTo(Math.max(ax + 1, bx), by); c.stroke(); }
      c.fillStyle = r.ok ? '#ffffff' : '#ffd2c4'; c.strokeStyle = 'rgba(20,16,12,.8)'; c.lineWidth = 2.5; c.beginPath(); c.arc(dx, by, 7.5, 0, TAU); c.fill(); c.stroke(); }
  };
  S.dispose = () => { camera.fov = S.fov0; camera.updateProjectionMatrix(); if (MG.rec) { try { MG.rec.abort(); } catch (e) { /* fine */ } MG.rec = null; } n3Free(own, sc); };
  S.dbg = { land, get pile() { return S.pile; }, get tray() { return S.tray; }, pileTop }; // for the test harness
  return S;
}
for (const k of ['ko', 'en']) if (MGT[k] && MGT[k].stones) MGT[k].stones.how = S3T[k].how;
MG_GAMES.stones = () => { try { return mgStones3(); } catch (e) { console.error('stones3', e); return mgStones(); } };

// The seven days (Joshua 6:3–16) walked in the procession itself: armed men ahead, seven priests with rams' horns, the ark, the rearward,
// round the wall of the city. You are one of the priests; the lane at the bottom keeps the time of the horns and the silences (6:10).
function mgHorn3() {
  const S = mgHorn(), T = MS().horn, sc = new THREE.Scene(), own = [], keep = (o) => { own.push(o); return o; }, H = HOST.src, CX = CFG.cx, CZ = CFG.cz, RP = CFG.wallR + 14, SP = 1.15;
  if (!H || !H.lev || !H.hornC || !wall || !W.m0) throw new Error('no people or wall yet');
  S.scene = sc; S.fov0 = camera.fov; sc.fog = new THREE.Fog(0x9aa6b4, 50, 170);
  const sky = new THREE.Mesh(keep(new THREE.SphereGeometry(240, 24, 12)), keep(new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { hor: { value: new THREE.Color(0x9aa6b4) }, zen: { value: new THREE.Color(0x48607e) } }, vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 hor, zen; varying vec3 vD; void main() { vec3 d = normalize(vD); gl_FragColor = vec4(mix(hor, zen, pow(clamp(d.y, 0.0, 1.0), 0.55)), 1.0);\n#include <colorspace_fragment>\n}' }))); sc.add(sky);
  const hemi = new THREE.HemisphereLight(0xd6dfea, 0x8a7254, 1.05), sun = new THREE.DirectionalLight(0xffe0b8, 1.6); sun.position.set(CX + 60, 50, CZ + 40); sun.target.position.set(CX, 0, CZ); sc.add(hemi, sun, sun.target);
  { const g = new THREE.Mesh(keep(new THREE.PlaneGeometry(500, 500).rotateX(-Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ map: keep(tex('sand', [70, 70])), color: 0xbfae90, roughness: 1 }))); g.position.set(CX, -0.04, CZ); sc.add(g); }
  // the city of the walk itself: the same wall, every stone where it stood before the seventh day, its battered stone base and its gate
  const n = W.n, wl = keep(new THREE.InstancedMesh(wall.geometry, wall.material, n)); wl.instanceMatrix.array.set(W.m0); wl.instanceMatrix.needsUpdate = true; if (wall.instanceColor) wl.instanceColor = new THREE.InstancedBufferAttribute(wall.instanceColor.array.slice(), 3); wl.frustumCulled = false; sc.add(wl);
  if (WORLD.glacis) sc.add(new THREE.Mesh(WORLD.glacis.geometry, WORLD.glacis.material));
  if (WORLD.gatePivot) { const g = WORLD.gatePivot.clone(true); g.rotation.set(0, 0, 0); g.visible = true; sc.add(g); }
  const blk = []; { const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), sz = new THREE.Vector3(); for (let i = 0; i < n; i++) { m.fromArray(W.m0, i * 16); m.decompose(p, q, sz); blk.push({ p: p.clone(), q: q.clone(), s: sz.clone(), d: Math.random() * 1.6 + (p.y / 14), o: new THREE.Vector3(p.x - CX, 0, p.z - CZ).normalize(), tw: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize() }); } }
  const fallM = new THREE.Matrix4(), fq = new THREE.Quaternion(), fp = new THREE.Vector3();
  const dust = []; for (let i = 0; i < 18; i++) { const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: keep(alphaTex(64, (u, v) => Math.pow(Math.max(0, 1 - Math.hypot(u, v)), 1.6))), color: 0xd6c09a, transparent: true, opacity: 0, depthWrite: false }))); sc.add(sp); dust.push(sp); }
  // the procession in the order of 6:9, going round with the city on the left hand, as in the walk
  const order = [], add = (b, kind, gap) => { if (!b) return; b.bones = b.bones || {}; b.root.traverse((o) => { if (o.isBone) b.bones[o.name] = o; if (o.isMesh) o.frustumCulled = false; }); b.w = {}; b.kind = kind; b.gap = gap; b.holder.visible = true; sc.add(b.holder); order.push(b); return b; };
  const solB = () => { H.sol.used = true; const b = procBody(H.sol, H.sc); for (const k in b.act) b.act[k].setEffectiveWeight(k === 'Walk' ? 1 : 0); if (H.spearG) { b.spear = new THREE.Mesh(H.spearG, H.kit); b.shield = new THREE.Mesh(H.shieldG, H.kit); sc.add(b.spear, b.shield); } return b; };
  const priest = (dye) => { H.lev.used = true; const b = procBody(H.lev, H.hornC); if (dye) dyeCloth(b.root, 2, dye); for (const k in b.act) b.act[k].setEffectiveWeight(k === 'Walk' ? 1 : 0); b.horn = horn && horn.geometry ? new THREE.Mesh(horn.geometry, horn.material) : new THREE.Mesh(keep(new THREE.ConeGeometry(0.06, 0.6, 8).rotateX(-Math.PI / 2).translate(0, 0, 0.3)), keep(new THREE.MeshStandardMaterial({ color: 0xcaa774 }))); sc.add(b.horn); b.hk = 0; return b; };
  for (let i = 0; i < 4; i++) add(solB(), 'sol', i ? 1.7 : 0);
  let me = null; for (let i = 0; i < 7; i++) { const b = add(priest([0, 0x2f4f9a, 0xa8322a][i % 3]), 'priest', i ? 1.6 : 2.4); if (i === 3) me = b; }
  const ark = H.arkMesh.clone(true); ark.visible = true; sc.add(ark); const bearers = [[0.61, 1.15], [-0.61, 1.15], [0.61, -1.15], [-0.61, -1.15]].map(([ox, oz]) => { H.lev.used = true; const b = procBody(H.lev, H.bear, ox < 0); if (oz < 0) dyeCloth(b.root, 2, 0x2f4f9a); for (const k in b.act) b.act[k].setEffectiveWeight(k === 'Walk' ? 1 : 0); b.ox = ox; b.oz = oz; b.w = {}; b.holder.visible = true; sc.add(b.holder); return b; });
  order.push({ kind: 'ark', gap: 3.2 }); for (let i = 0; i < 3; i++) add(solB(), 'sol', i ? 1.7 : 3.0);
  let acc = 0; for (const b of order) { acc += b.gap; b.back = acc; }
  S.th = 2.6; let camK = 0;
  const pos = (back) => { const a = S.th - back / RP; return [CX + Math.sin(a) * RP, CZ + Math.cos(a) * RP, a + Math.PI / 2]; }; // the angle grows: walking with the city on the left
  const fwd = new THREE.Vector3(), V = new THREE.Vector3(), V2b = new THREE.Vector3(), V3b = new THREE.Vector3();
  const walkers = () => order.filter((b) => b.kind !== 'ark').concat(bearers);
  S.best = 0; S.combo = 0; let seen = 0;
  const step0 = S.step; S.step = (dt) => {
    step0(dt); const going = !S.end && S.t > -1.5, day = S.day || 0; if (going) S.th += (SP * dt) / RP;
    { const ns = S.notes.filter((x) => !x.quiet && x.done).sort((p, q) => p.t - q.t); if (ns.length !== seen) { for (let i = seen; i < ns.length; i++) { S.combo = ns[i].ok ? S.combo + 1 : 0; if (ns[i].ok) S.bonus = (S.bonus || 0) + Math.min(S.combo, 10) * 10; /* a run in time adds to the score */ S.best = Math.max(S.best, S.combo); } seen = ns.length; } }
    const c1 = [0x9aa6b4, 0xb2bcc6, 0xc6cbd0, 0xd2d2cc, 0xd8d0c0, 0xdccab0, 0xe6c08e][day], c2 = [0x48607e, 0x5a7896, 0x6a8cad, 0x7397b8, 0x7a9cba, 0x7f9db6, 0x8aa0b4][day]; sky.material.uniforms.hor.value.lerp(N3.col.set(c1), 1 - Math.exp(-dt)); sky.material.uniforms.zen.value.lerp(N3.col.set(c2), 1 - Math.exp(-dt)); sc.fog.color.copy(sky.material.uniforms.hor.value); hemi.intensity = 0.95 + day * 0.05; sun.intensity = 1.4 + day * 0.1;
    for (const b of order) { const [x, z, hd] = pos(b.back); if (b.kind === 'ark') { ark.position.set(x, 1.36, z); ark.rotation.y = hd; const fx = Math.sin(hd), fz = Math.cos(hd); for (const q of bearers) { q.holder.position.set(x + q.ox * fz + q.oz * fx, 0, z - q.ox * fx + q.oz * fz); q.holder.rotation.y = hd; } continue; } b.holder.position.set(x, 0, z); b.holder.rotation.y = hd; }
    for (const b of walkers()) { const blow = b.kind === 'priest' && (b === me ? MG.down && !S.end : S.notes.some((q) => !q.quiet && S.t > q.t - 0.05 && S.t < q.t + Math.max(0.35, q.len || 0))); b.blow = blow; const want = S.end ? 'Idle' : b.kind === 'priest' ? (blow ? 'HornWalk' : 'Walk') : 'Walk'; n3Play(b, b.act[want] ? want : 'Walk', dt); }
    for (const b of order) { if (b.kind === 'ark') continue; b.holder.updateMatrixWorld(true); const hd = b.holder.rotation.y, fx = Math.sin(hd), fz = Math.cos(hd);
      if (b.kind === 'priest') { const B = b.bones, head = B.Head, face = B.headfront || head, hand = B[(H.hornSide || 'Right') + 'Hand']; if (!head || !hand) continue; b.hk = damp(b.hk, b.blow ? 1 : 0, 7, dt); const hdp = head.getWorldPosition(V), ff = face.getWorldPosition(V2b), hp = hand.getWorldPosition(V3b), k = b.hk;
        const mx = lerp(hdp.x, ff.x, 0.75) + fx * 0.03, my = lerp(hdp.y, ff.y, 0.45) - 0.03, mz = lerp(hdp.z, ff.z, 0.75) + fz * 0.03, ux = hp.x - mx, uy = hp.y - my, uz = hp.z - mz, ul = Math.hypot(ux, uy, uz) || 1, px = lerp(hp.x, mx, k), py = lerp(hp.y - 0.04, my, k), pz = lerp(hp.z, mz, k);
        b.horn.position.set(px, py, pz); b.horn.lookAt(px + lerp(fx * 0.55, fx + (ux / ul) * 0.6, k), py + lerp(-0.8, 0.42 + (uy / ul) * 0.6, k), pz + lerp(fz * 0.55, fz + (uz / ul) * 0.6, k)); }
      else if (b.spear) { const B = b.bones, hand = B.RightHand; if (!hand) continue; const hp = hand.getWorldPosition(V); V2b.set(fx * 0.1, 1, fz * 0.1).normalize(); b.spear.quaternion.setFromUnitVectors(SHD_UP, V2b); b.spear.position.set(hp.x - V2b.x * 0.95, hp.y - V2b.y * 0.95, hp.z - V2b.z * 0.95);
        if (B.LeftForeArm && B.LeftHand) { const f0 = B.LeftForeArm.getWorldPosition(V2b), h0 = B.LeftHand.getWorldPosition(V3b), lx = Math.cos(hd), lz = -Math.sin(hd), sx = (f0.x + h0.x) / 2 + lx * 0.13, sy = (f0.y + h0.y) / 2 + 0.04, sz = (f0.z + h0.z) / 2 + lz * 0.13; b.shield.position.set(sx, sy, sz); b.shield.lookAt(sx + lx, sy, sz + lz); } } }
    if (S.end) { // the wall goes down flat (6:20): each stone tips outward and drops, the nearest first
      blk.forEach((g, i) => { const t = clamp((S.end * 1.6 - g.d) / 1.4, 0, 1), e = t * t; fq.setFromAxisAngle(g.tw, e * 1.4).multiply(g.q); fp.copy(g.p).addScaledVector(g.o, e * (1.5 + (i % 5) * 0.6)); fp.y = lerp(g.p.y, 0.4 + (i % 7) * 0.25, e); fallM.compose(fp, fq, g.s); wl.setMatrixAt(i, fallM); }); wl.instanceMatrix.needsUpdate = true;
      dust.forEach((sp, i) => { const a = S.th + (i - 9) * 0.07, t = Math.max(0, S.end - (i % 5) * 0.12), r = CFG.wallR + 1; sp.position.set(CX + Math.sin(a) * r, 3 + t * 1.4, CZ + Math.cos(a) * r); sp.scale.setScalar(7 + t * 6); sp.material.opacity = Math.min(0.75, t * 0.9) * Math.max(0, 1 - t / 4.5); }); camK = Math.min(1, camK + dt * 0.5); }
  };
  // the lane: rams' horns come in from the right to the ring of the horn on the left; the judgement and the tally stand above
  const hornIm = mgImg('../run/horn.png'), JUD = { 2: ['EXCELLENT', '#ffd36b'], 1: ['GOOD', '#f6efdf'], 0: ['MISS', '#e08a78'] };
  const rr = (c, x, y, w, h, r) => { c.beginPath(); if (c.roundRect) c.roundRect(x, y, w, h, r); else c.rect(x, y, w, h); };
  S.draw = (c, Wd, Hh) => {
    if (camera.fov !== 52) { camera.fov = 52; camera.updateProjectionMatrix(); }
    if (me) { const hd = me.holder.rotation.y, fx = Math.sin(hd), fz = Math.cos(hd), ox = Math.sin(S.th), oz = Math.cos(S.th), p = me.holder.position, day = S.day || 0, sh = S.end ? Math.sin(S.end * 40) * 0.12 * Math.max(0, 1 - S.end / 3) : Math.sin(S.t * 9.2) * 0.008 * day;
      const asp = clamp(MG.w / MG.h, 0.45, 1.6), wide = clamp((1 - asp) / 0.55, 0, 1); fwd.set(p.x - fx * (5.2 + wide * 1.5) + ox * (2.0 + wide * 1.4), 2.9 + wide * 0.5 + sh, p.z - fz * (5.2 + wide * 1.5) + oz * (2.0 + wide * 1.4)); V.set(p.x + fx * 10 - ox * (1.2 + wide * 1.6), 2.4 + wide * 0.6, p.z + fz * 10 - oz * (1.2 + wide * 1.6));
      if (camK > 0) { fwd.lerp(V2b.set(p.x + ox * 9, 3.6, p.z + oz * 9), camK); V.lerp(V3b.set(CX + Math.sin(S.th) * CFG.wallR, 5, CZ + Math.cos(S.th) * CFG.wallR), camK); }
      if (!S.cam0 && p.lengthSq() > 1) { S.cam0 = true; camera.position.copy(fwd); S.look = V.clone(); } if (!S.look) S.look = V.clone(); const dt = Math.min(0.05, MG.dt || 0.016); camera.position.lerp(fwd, 1 - Math.exp(-6 * dt)); S.look.lerp(V, 1 - Math.exp(-6 * dt)); camera.lookAt(S.look); }
    c.clearRect(0, 0, Wd, Hh); if (S.intro) return;
    const ly = Hh * 0.74, hx = 74, pxs = Math.min(200, Wd * 0.4), now = S.t;
    c.fillStyle = 'rgba(16,12,8,.42)'; rr(c, 10, ly - 36, Wd - 20, 72, 36); c.fill();
    for (const q of S.notes) { const x = hx + (q.t - now) * pxs, len = (q.len || 0) * pxs; if (x > Wd + 60 || x + len < -40) continue;
      if (q.quiet) { c.fillStyle = q.broke ? 'rgba(200,90,70,.35)' : 'rgba(236,230,220,.16)'; rr(c, x, ly - 26, len, 52, 26); c.fill(); c.fillStyle = 'rgba(255,250,240,.82)'; c.font = '600 13px Pretendard, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('· ' + T.silence + ' ·', Math.max(hx + 60, Math.min(x + len / 2, Wd - 50)), ly + 1); continue; }
      if (q.done && !q.len) continue; const miss = q.done && q.ok === 0;
      if (len) { const g = c.createLinearGradient(x, 0, x + len, 0); g.addColorStop(0, miss ? 'rgba(120,100,80,.5)' : 'rgba(255,214,140,.85)'); g.addColorStop(1, miss ? 'rgba(120,100,80,.15)' : 'rgba(255,214,140,.2)'); c.fillStyle = g; rr(c, x, ly - 10, len, 20, 10); c.fill(); }
      if (!q.done || q.len) { const r = 19, g = c.createRadialGradient(x - 5, ly - 6, 2, x, ly, r); g.addColorStop(0, miss ? '#9a8a78' : '#fff3cf'); g.addColorStop(1, miss ? '#5a4c3e' : '#c98f3a'); c.fillStyle = g; c.beginPath(); c.arc(x, ly, r, 0, TAU); c.fill(); c.lineWidth = 2; c.strokeStyle = 'rgba(60,40,18,.55)'; c.stroke(); if (hornIm.complete && hornIm.naturalWidth) c.drawImage(hornIm, x - 13, ly - 13, 26, 26); } } // each beat a gold coin with the ram's horn on it, a long blast trailing a band of light
    { const nx = S.notes.find((q) => !q.quiet && !q.done && q.t - now < 0.9 && q.t - now > -0.2); if (nx) { const k = clamp((nx.t - now) / 0.9, 0, 1); c.strokeStyle = `rgba(255,220,150,${0.9 - k * 0.6})`; c.lineWidth = 3; c.beginPath(); c.arc(hx, ly, 28 + k * 46, 0, TAU); c.stroke(); } } // a ring closing on the horn: blow when it meets it
    const pr = MG.down ? 1.1 : 1; c.save(); c.translate(hx, ly); c.scale(pr, pr); c.fillStyle = MG.down ? 'rgba(255,224,160,.35)' : 'rgba(255,240,205,.14)'; c.beginPath(); c.arc(0, 0, 30, 0, TAU); c.fill(); c.strokeStyle = '#f1d39c'; c.lineWidth = 3; c.beginPath(); c.arc(0, 0, 28, 0, TAU); c.stroke(); if (hornIm.complete && hornIm.naturalWidth) c.drawImage(hornIm, -24, -24, 48, 48); c.restore();
    for (const f of S.fx) { const k = f.t / 0.8, ok = f.txt === T.great ? 2 : f.txt === T.good ? 1 : 0, [lab, col] = JUD[ok], sc2 = 1 + 0.35 * Math.max(0, 1 - f.t / 0.15); c.save(); c.globalAlpha = 1 - k; c.translate(hx + 70, ly - 62 - f.t * 26); c.scale(sc2, sc2); c.font = '600 20px "JM", "AppleMyungjo", serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.shadowColor = 'rgba(10,6,2,.65)'; c.shadowBlur = 10; c.shadowOffsetY = 1; c.fillStyle = col; c.fillText(lab.charAt(0) + lab.slice(1).toLowerCase(), 0, 0); c.restore(); }
    if (S.combo >= 3) { c.save(); c.shadowColor = 'rgba(10,6,2,.6)'; c.shadowBlur = 12; c.textBaseline = 'alphabetic'; c.textAlign = 'left'; c.font = '600 30px "JM", "AppleMyungjo", serif'; c.fillStyle = '#ffe6b0'; const n = String(S.combo), w = c.measureText(n).width; c.fillText(n, hx + 44, ly + 66); c.font = '600 11px Pretendard, sans-serif'; if ('letterSpacing' in c) c.letterSpacing = '3px'; c.fillStyle = 'rgba(255,240,210,.8)'; c.fillText('COMBO', hx + 50 + w, ly + 64); c.restore(); }
    { const ns = S.notes.filter((q) => !q.quiet), e = ns.filter((q) => q.ok === 2).length, g = ns.filter((q) => q.ok === 1).length, m = ns.filter((q) => q.ok === 0).length, tot = e * 100 + g * 50 + (S.bonus || 0), by = Math.max(70, n3Below() + 6), rx = Wd - 22; // the score, under any message at the top
      S.shown = S.shown == null ? tot : S.shown + (tot - S.shown) * Math.min(1, (MG.dt || 0.016) * 10); const gl = c.createRadialGradient(rx - 60, by + 34, 6, rx - 60, by + 34, 120); gl.addColorStop(0, 'rgba(14,10,6,.42)'); gl.addColorStop(1, 'rgba(14,10,6,0)'); c.fillStyle = gl; c.fillRect(rx - 190, by - 30, 200, 130);
      c.save(); c.shadowColor = 'rgba(10,6,2,.55)'; c.shadowBlur = 10; c.textAlign = 'right'; c.textBaseline = 'alphabetic'; c.font = '600 10px Pretendard, sans-serif'; if ('letterSpacing' in c) c.letterSpacing = '3px'; c.fillStyle = 'rgba(255,240,210,.7)'; c.fillText(LANG === 'ko' ? '점수' : 'SCORE', rx, by + 6); if ('letterSpacing' in c) c.letterSpacing = '0px';
      c.font = '600 34px "JM", "AppleMyungjo", serif'; c.fillStyle = '#ffe6b0'; c.fillText(Math.round(S.shown).toLocaleString(), rx, by + 42);
      c.font = '500 11px Pretendard, sans-serif'; let x = rx; for (const [l, v, col] of [['Miss', m, '#e8a08e'], ['Good', g, '#f6efdf'], ['Excellent', e, '#ffd36b']]) { const t = `${l} ${v}`; c.fillStyle = col; c.fillText(t, x, by + 62); x -= c.measureText(t).width + 10; }
      c.restore(); S.score = tot; }
    if (S.end) { const k = Math.min(1, S.end / 1.6); c.fillStyle = `rgba(214,182,140,${0.25 * k * Math.max(0, 1 - S.end / 4)})`; c.fillRect(0, 0, Wd, Hh); }
  };
  S.dispose = () => { camera.fov = S.fov0; camera.updateProjectionMatrix(); n3Free(own, sc); };
  S.dbg = { order, me };
  return S;
}
MG_GAMES.horn = () => { try { return mgHorn3(); } catch (e) { console.error('horn3', e); return mgHorn(); } };
// ── inside the houses ─────────────────────────────────────────────────────
// Furnished as the Bronze Age tombs of Jericho kept a household's things (Kenyon's excavations): long narrow tables standing on three legs,
// two at one end and one at the other so they do not rock on an earth floor; low stools with seats of woven rush; baskets; wooden bowls and platters.
// The houses of the fallen city are left as they were: sat in, rested in, looked at, nothing taken (Joshua 6:18).
// One house has a scarlet cord hanging from it, Rahab's: her father and mother are there and a child asleep. That house alone was spared with all
// that was in it (6:22–25), and there a guest may sit by the fire and eat.
const HOME = { built: false, rh: -1, spots: [], seats: [], beds: [], pots: [], tables: [], people: [], kid: null, steam: [], n: {}, told: false, bowl: null, bread: null, v: new THREE.Vector3(), v2: new THREE.Vector3(), ph: 0 };
const HOME_T = {
  ko: { rahab: '라합의 집 — 붉은 줄이 매인 이 집 식구는 모두 살았습니다 (수 6:22–25)', father: ['그날 밤, 우리 딸이 정탐꾼들을 지붕의 삼대 속에 숨겼단다.', '붉은 줄을 창에 매고 이레를 기다렸지. 성벽이 무너질 때도 이 집은 서 있었다.', '딸이 말하더구나. “너희 하나님 여호와는 위로는 하늘에서도 아래로는 땅에서도 하나님이시라” (수 2:11)'], mother: ['렌틸콩 죽이 따뜻해요. 불 곁에 앉아 드세요.', '그 사람들이 약속을 지켰어요. 우리를 데리고 나가 준대요 (수 6:23)'], kid: '쉿 — 아이가 잠들었어요.', eat: '렌틸콩 죽에 빵을 적셔 먹습니다. 따뜻합니다.', not: '이 집의 것은 바친 것 — 손대지 않고 바라만 봅니다 (수 6:18)', table: '세 다리 탁자 — 여리고 무덤에서 나온 탁자처럼, 고르지 않은 흙바닥에서도 흔들리지 않습니다', rest: '깔개에 누워 쉽니다', sit: '걸상에 앉습니다', up: '움직이면 일어납니다', father_n: '라합의 아버지', mother_n: '라합의 어머니' },
  en: { rahab: 'Rahab\'s house: all who were in the house with the scarlet cord lived (Josh 6:22–25)', father: ['That night our daughter hid the spies under the flax on the roof.', 'We bound the scarlet cord in the window and waited seven days. When the wall fell, this house stood.', 'She told us: “The LORD your God, he is God in heaven above, and in earth beneath” (Josh 2:11)'], mother: ['The lentil stew is warm. Sit by the fire and eat.', 'They kept their word. They will bring us out (Josh 6:23)'], kid: 'Hush, the child is asleep.', eat: 'You dip bread in the lentil stew and eat. It is warm.', not: 'What is in this house is devoted: looked at, not touched (Josh 6:18)', table: 'A three-legged table, like those found in the tombs of Jericho: steady on an uneven earth floor', rest: 'You lie down on the mat to rest', sit: 'You sit on the stool', up: 'Move to get up', father_n: 'Rahab\'s father', mother_n: 'Rahab\'s mother' },
};
const HT = () => HOME_T[LANG] || HOME_T.en;
function homeLathe(pts, seg = 14) { return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg); }
function homeBuild() {
  if (HOME.built || !WORLD.houseSpots || !M.house) return; HOME.built = true;
  const spots = WORLD.houseSpots.slice(0, M.house.count), used = new Set(RUN_DOORS.concat(MG_DOORS.map(([k]) => k))); HOME.rh = spots.findIndex((p, k) => !used.has(k));
  const parts = [], hot = [], C = new THREE.Color(), WOOD = 0x6a4e33, DARK = 0x5a4330, RUSH = 0x8a7550, CLAY = 0x9a6a45, ASH = 0x6c655d, STONE = 0x8a8072, BASK = 0xa88f5c;
  spots.forEach((p, k) => {
    const H = HOUSE_H * p[3], s3 = p[3], c = Math.cos(p[2]), s = Math.sin(p[2]), W = (lx, lz) => [p[0] + lx * s3 * c + lz * s3 * s, p[1] - lx * s3 * s + lz * s3 * c];
    const at = (geo, lx, y, lz, col, ry = 0, list = parts) => { const [x, z] = W(lx, lz); geo.rotateY(ry + p[2]); geo.translate(x, houseFloorY(x, z) + y, z); list.push([geo, col]); };
    const rh = k === HOME.rh, home = { k, p, W, rh };
    // the hearth: a ring of field stones, ash, and the cooking pot on three stones
    const hx = -0.15, hz = 0.25; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; at(new THREE.SphereGeometry(0.075, 7, 5).scale(1.2, 0.7, 1), hx + Math.cos(a) * 0.3, 0.035, hz + Math.sin(a) * 0.3, STONE); }
    at(new THREE.CylinderGeometry(0.25, 0.27, 0.02, 14), hx, 0.01, hz, ASH);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.4; at(new THREE.SphereGeometry(0.06, 6, 5).scale(1, 0.9, 1), hx + Math.cos(a) * 0.13, 0.05, hz + Math.sin(a) * 0.13, STONE); }
    for (let i = 0; i < 4; i++) at(new THREE.CylinderGeometry(0.02, 0.024, 0.32, 5).rotateZ(Math.PI / 2), hx + (i - 1.5) * 0.04, 0.04, hz, i % 2 ? 0x2b211a : 0x3a2a1e, i * 0.7);
    if (rh) for (let i = 0; i < 7; i++) { const a = i * 2.4, r = 0.05 + (i % 3) * 0.045; at(new THREE.DodecahedronGeometry(0.03 + (i % 2) * 0.012, 0), hx + Math.cos(a) * r, 0.03, hz + Math.sin(a) * r, i % 3 ? 0xd2401a : 0xff8a2a, 0, hot); } // embers, alive only in this house
    const pot = homeLathe([[0, 0], [0.12, 0.02], [0.19, 0.09], [0.205, 0.17], [0.17, 0.25], [0.125, 0.28], [0.14, 0.31], [0.15, 0.315]]); pot.computeVertexNormals(); at(pot, hx, 0.09, hz, CLAY);
    { const [x, z] = W(hx, hz); HOME.pots.push({ k, x, z, y: houseFloorY(x, z) + 0.3, rh }); }
    if (rh) at(new THREE.CylinderGeometry(0.135, 0.135, 0.01, 14), hx, 0.37, hz, 0x6b3f1f); // the stew in it
    // the table on three legs, along the back wall
    const tx = 0.35, tz = -1.45; at(new THREE.BoxGeometry(1.3, 0.05, 0.42), tx, 0.5, tz, WOOD); at(new THREE.CylinderGeometry(0.026, 0.03, 0.48, 6), tx - 0.56, 0.24, tz - 0.14, DARK); at(new THREE.CylinderGeometry(0.026, 0.03, 0.48, 6), tx - 0.56, 0.24, tz + 0.14, DARK); at(new THREE.CylinderGeometry(0.026, 0.03, 0.48, 6), tx + 0.56, 0.24, tz, DARK);
    { const [x, z] = W(tx, tz); HOME.tables.push({ k, x, z, y: houseFloorY(x, z) + 0.53, lx: tx, lz: tz }); }
    // stools with rush seats, facing the fire
    const stool = (lx, lz, ry) => { at(new THREE.BoxGeometry(0.44, 0.045, 0.36), lx, 0.38, lz, RUSH, ry); for (const [ax, az] of [[-0.18, -0.14], [0.18, -0.14], [-0.18, 0.14], [0.18, 0.14]]) { const cr = Math.cos(ry), sr = Math.sin(ry); at(new THREE.CylinderGeometry(0.02, 0.024, 0.37, 5), lx + ax * cr + az * sr, 0.185, lz - ax * sr + az * cr, DARK); } const [x, z] = W(lx, lz), [fx, fz] = W(hx, hz); HOME.seats.push({ k, x, z, y: houseFloorY(x, z), h: Math.atan2(fx - x, fz - z), taken: false, rh }); return HOME.seats[HOME.seats.length - 1]; };
    const s1 = stool(0.68, 0.5, 0.4); if (rh) { s1.taken = true; home.fatherSeat = s1; stool(0.2, 1.15, 0.15); }
    // baskets for the produce, and a tall water jar by the door
    for (const [bx, bz] of [[-1.85, 1.75], [1.8, 0.3]]) { const b = homeLathe([[0, 0], [0.17, 0.01], [0.23, 0.08], [0.25, 0.15], [0.235, 0.16]], 12); b.computeVertexNormals(); at(b, bx, 0.0, bz, BASK); at(new THREE.TorusGeometry(0.245, 0.018, 5, 16).rotateX(Math.PI / 2), bx, 0.155, bz, 0x8a7246); }
    { const j = homeLathe([[0, 0], [0.1, 0.01], [0.19, 0.12], [0.21, 0.32], [0.17, 0.5], [0.08, 0.58], [0.07, 0.64], [0.095, 0.66]], 14); j.computeVertexNormals(); at(j, 1.95, 0, 1.55, 0xa9774c); }
    // the bed: the mat already lies there; its place is kept for lying down
    const mat = HXP.mat[k]; if (mat) HOME.beds.push({ k, x: mat.x, z: mat.z, y: mat.y, ry: mat.ry, rh });
    HOME.spots.push(home);
  });
  const geo = (list) => { const pos = [], nor = [], col = []; for (const [g0, hex] of list) { const g1 = g0.index ? g0.toNonIndexed() : g0; g1.computeVertexNormals(); pos.push(...g1.attributes.position.array); nor.push(...g1.attributes.normal.array); C.set(hex).convertSRGBToLinear(); const j = 0.93 + R2() * 0.12; for (let i = 0; i < g1.attributes.position.count; i++) col.push(C.r * j, C.g * j, C.b * j); g0.dispose(); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g; };
  const m = new THREE.Mesh(geo(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 })); m.castShadow = true; m.receiveShadow = true; scene.add(m); HOME.mesh = m;
  if (hot.length) { const e = new THREE.Mesh(geo(hot), new THREE.MeshBasicMaterial({ vertexColors: true })); scene.add(e); HOME.embers = e; }
  homeItems(); if (HOME.rh >= 0) homeFamily(HOME.spots[HOME.rh]);
}
function homeItems() { // the good things of each house: on the table, in the baskets, the rug spread on the floor; never floating, never sunk
  if (!HOUSE_ITEMS.list.length) return; let i = 0;
  HOME.spots.forEach(({ k, p, W }) => {
    const n = 3 + (k % 2), on = [[0.05, -1.45], [0.62, -1.45], [-1.85, 1.75], [1.8, 0.3]];
    for (let j = 0; j < n; j++) { const it = HOUSE_ITEMS.list[i++]; if (!it) return; const [lx, lz] = on[j], [x, z] = W(lx, lz), f = houseFloorY(x, z), sz = it.m.scale.x;
      if (it.type === 'rug') { const t = homeRugTex(), g = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.5).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.3, roughness: 1 })); const [rx, rz] = W(0.95, -0.5); g.position.set(rx, houseFloorY(rx, rz) + 0.012, rz); g.rotation.y = p[2] + 0.3; g.receiveShadow = true; HOUSE_ITEMS.group.add(g); it.m.visible = false; it.m = g; continue; }
      const top = j < 2 ? f + 0.53 : f + 0.1; it.m.position.set(x + (j < 2 ? 0 : 0), top + sz * 0.38, z); } // the picture's lower part sits in the basket or on the board
  });
}
function homeRugTex() { // a flat-woven rug of wool, banded in madder red, indigo and undyed cream, with knotted fringe at the ends
  if (HOME.rugT) return HOME.rugT; HOME.rugT = canvasTex(256, 384, (c, w, h) => { const f = 22; c.fillStyle = '#e8dcc4'; c.fillRect(0, f, w, h - f * 2); const band = [['#8e2b22', 18], ['#e8dcc4', 10], ['#2f3f6e', 12], ['#e8dcc4', 22], ['#8e2b22', 8], ['#c9a25a', 6]]; let y = f + 10;
    for (let r = 0; r < 2; r++) for (const [col, hh] of band) { c.fillStyle = col; c.fillRect(0, y, w, hh); c.fillRect(0, h - y - hh, w, hh); y += hh + 4; }
    c.fillStyle = '#8e2b22'; for (let i = 0; i < 5; i++) { const cy = h / 2 - 60 + i * 30; c.beginPath(); c.moveTo(w / 2, cy - 14); c.lineTo(w / 2 + 34, cy); c.lineTo(w / 2, cy + 14); c.lineTo(w / 2 - 34, cy); c.closePath(); c.fill(); } // the lozenges down the middle
    c.strokeStyle = 'rgba(60,40,20,.12)'; c.lineWidth = 1; for (let x = 0; x < w; x += 3) { c.beginPath(); c.moveTo(x, f); c.lineTo(x, h - f); c.stroke(); } // the warp showing through
    c.strokeStyle = '#d8ccb2'; c.lineWidth = 2; for (let x = 4; x < w; x += 7) { for (const [y0, y1] of [[f, 2], [h - f, h - 2]]) { c.beginPath(); c.moveTo(x, y0); c.lineTo(x + (Math.random() - 0.5) * 3, y1); c.stroke(); } } });
  return HOME.rugT;
}
function homeFamily(h) { // Rahab's father on his stool, her mother by the fire, a child asleep on the bed; the scarlet cord hanging down the front of the house
  const { p, W } = h, H = HOUSE_H * p[3], c = Math.cos(p[2]), s = Math.sin(p[2]);
  { const [x, z] = W(-0.55 * 0.645 * H / p[3], (0.51 * H) / p[3] + 0.06), top = groundY(x, z) + 0.72 * H - 0.1, pts = []; for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push(new THREE.Vector3(x + Math.sin(u * 5) * 0.03 * s, top - u * (0.72 * H - 1.3), z + Math.sin(u * 5) * 0.03 * c)); }
    const cord = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.03, 6), new THREE.MeshStandardMaterial({ color: 0xc8262c, emissive: 0x7a0a10, emissiveIntensity: 0.6, roughness: 0.7 })); cord.castShadow = true; scene.add(cord); HOME.cord = cord; }
  const seat = h.fatherSeat, dad = n3Actor('elder'), mom = n3Actor('woman'), kid = n3Actor('hero', null, 0xefe2d0);
  const rest = (b) => { if (!b.bones.Hips) return 0.93; b.holder.position.set(0, 0, 0); b.holder.rotation.set(0, 0, 0); b.holder.updateMatrixWorld(true); return b.bones.Hips.getWorldPosition(HOME.v).y; };
  if (dad && seat) { const hp = rest(dad); scene.add(dad.holder); dad.holder.position.set(seat.x, seat.y + 0.48 - hp, seat.z); dad.holder.rotation.y = seat.h; HOME.people.push({ b: dad, pose: 'stool', role: 'father', x: seat.x, z: seat.z, y: seat.y, n: 0 }); }
  if (mom) { const hp = rest(mom), [x, z] = W(-0.2, -0.42), [fx, fz] = W(-0.15, 0.25); scene.add(mom.holder); mom.holder.position.set(x, houseFloorY(x, z) + 0.3 - hp, z); mom.holder.rotation.y = Math.atan2(fx - x, fz - z); HOME.people.push({ b: mom, pose: 'floor', role: 'mother', x, z, y: houseFloorY(x, z), n: 0 }); }
  const bed = HOME.beds.find((b) => b.k === h.k); if (kid && bed) { kid.holder.scale.multiplyScalar(0.56); const lie = new THREE.Group(), ry = p[2] + Math.PI / 2; lie.rotation.y = ry; kid.holder.rotation.x = -Math.PI / 2; lie.add(kid.holder); lie.position.set(bed.x + Math.sin(ry) * 0.42, bed.y + 0.16, bed.z + Math.cos(ry) * 0.42); scene.add(lie);
    const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.66, 16, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).scale(1, 0.5, 1), new THREE.MeshStandardMaterial({ color: 0x8c5a3c, roughness: 1, side: THREE.DoubleSide })); bl.position.set(0, 0.02, -0.33); bl.castShadow = true; lie.add(bl); /* a wool blanket drawn over the child, from the feet to the chest */ HOME.kid = { b: kid, lie, bl, x: bed.x, z: bed.z, y: bed.y }; bed.taken = true; }
  const st = alphaTex(64, (u, v) => Math.pow(Math.max(0, 1 - Math.hypot(u, v)), 2)); for (let i = 0; i < 5; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, color: 0xf4efe6, transparent: true, opacity: 0, depthWrite: false })); scene.add(sp); HOME.steam.push({ sp, t: i * 0.7 }); }
}
function homePose(b, mode, k = 1) { // an actor of the house sat down: on a stool (thighs level, shins down, hands on the knees) or cross-legged on the floor
  const B = b.bones; if (!B.LeftUpLeg) return; const h = b.holder.rotation.y, f = HOME.v.set(Math.sin(h), 0, Math.cos(h)).clone(), l = HOME.v.set(Math.cos(h), 0, -Math.sin(h)).clone(), d = new THREE.Vector3(0, -1, 0), v = HOME.v2; b.holder.updateMatrixWorld(true);
  for (const [side, sg] of [['Left', 1], ['Right', -1]]) {
    if (mode === 'stool') { aimBone(B[side + 'UpLeg'], B[side + 'Leg'], v.set(0, 0, 0).addScaledVector(f, 1).addScaledVector(l, sg * 0.14).addScaledVector(d, 0.1), k); aimBone(B[side + 'Leg'], B[side + 'Foot'], v.set(0, 0, 0).addScaledVector(d, 1).addScaledVector(f, 0.14), k); }
    else { aimBone(B[side + 'UpLeg'], B[side + 'Leg'], v.set(0, 0, 0).addScaledVector(f, 0.8).addScaledVector(l, sg * 0.62).addScaledVector(d, 0.12), k); aimBone(B[side + 'Leg'], B[side + 'Foot'], v.set(0, 0, 0).addScaledVector(l, -sg * 0.9).addScaledVector(f, 0.25).addScaledVector(d, 0.12), k); }
    aimBone(B[side + 'Arm'], B[side + 'ForeArm'], v.set(0, 0, 0).addScaledVector(f, 0.3).addScaledVector(d, 1).addScaledVector(l, sg * 0.16), k); aimBone(B[side + 'ForeArm'], B[side + 'Hand'], v.set(0, 0, 0).addScaledVector(f, 0.88).addScaledVector(d, 0.4).addScaledVector(l, sg * 0.1), k);
  }
}
function stoolPose(k) { const B = HERO.bones, h = P.heading, f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), l = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)), d = new THREE.Vector3(0, -1, 0), v = SV3[4];
  for (const [side, sg] of [['Left', 1], ['Right', -1]]) { aimBone(B[side + 'UpLeg'], B[side + 'Leg'], v.set(0, 0, 0).addScaledVector(f, 1).addScaledVector(l, sg * 0.14).addScaledVector(d, 0.1), k); aimBone(B[side + 'Leg'], B[side + 'Foot'], v.set(0, 0, 0).addScaledVector(d, 1).addScaledVector(f, 0.14), k); aimBone(B[side + 'Arm'], B[side + 'ForeArm'], v.set(0, 0, 0).addScaledVector(f, 0.3).addScaledVector(d, 1).addScaledVector(l, sg * 0.16), k); aimBone(B[side + 'ForeArm'], B[side + 'Hand'], v.set(0, 0, 0).addScaledVector(f, 0.88).addScaledVector(d, 0.4).addScaledVector(l, sg * 0.1), k); } }
function eatPose(k) { // bread dipped in the bowl in the lap, and lifted to the mouth
  const B = HERO.bones; if (!B.RightArm || k < 0.6) return; const h = P.heading, f = new THREE.Vector3(Math.sin(h), 0, Math.cos(h)), l = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h)), u = new THREE.Vector3(0, 1, 0), v = SV3[4];
  const cyc = (HOME.ph % 2.4) / 2.4, up = cyc < 0.25 ? 0 : cyc < 0.45 ? (cyc - 0.25) / 0.2 : cyc < 0.7 ? 1 : cyc < 0.9 ? 1 - (cyc - 0.7) / 0.2 : 0, e = up * up * (3 - 2 * up);
  aimBone(B.LeftArm, B.LeftForeArm, v.set(0, 0, 0).addScaledVector(f, 0.35).addScaledVector(u, -1).addScaledVector(l, 0.12), k); aimBone(B.LeftForeArm, B.LeftHand, v.set(0, 0, 0).addScaledVector(f, 0.9).addScaledVector(u, -0.2).addScaledVector(l, -0.35), k); // the bowl held in the lap
  aimBone(B.RightArm, B.RightForeArm, v.set(0, 0, 0).addScaledVector(f, 0.35 + e * 0.25).addScaledVector(u, -1 + e * 0.55).addScaledVector(l, -0.14), k); aimBone(B.RightForeArm, B.RightHand, v.set(0, 0, 0).addScaledVector(f, 0.8 - e * 0.5).addScaledVector(u, -0.25 + e * 1.35).addScaledVector(l, 0.3 + e * 0.25), k);
}
function homeUpdate(dt) {
  if (!HOME.built || !G.collapsed) return; HOME.ph += dt; const near = (x, z, r) => Math.hypot(x - P.x, z - P.z) < r;
  for (const a of HOME.people) { if (!near(a.x, a.z, 28)) continue; n3Play(a.b, 'Idle', dt); homePose(a.b, a.pose); if (a.talk > G.now) { const hd = a.b.bones.Head; if (hd) hd.rotation.y += Math.sin(G.now * 7) * 0.04; } }
  if (HOME.kid && near(HOME.kid.x, HOME.kid.z, 28)) { n3Play(HOME.kid.b, 'Idle', dt); HOME.kid.bl.scale.y = 1 + Math.sin(G.now * 1.6) * 0.08; }
  const pot = HOME.pots.find((q) => q.rh); if (pot && near(pot.x, pot.z, 30)) for (const s of HOME.steam) { s.t += dt; const u = (s.t % 3.5) / 3.5; s.sp.position.set(pot.x + Math.sin(s.t * 1.3) * 0.06, pot.y + 0.1 + u * 1.1, pot.z + Math.cos(s.t) * 0.05); s.sp.scale.setScalar(0.18 + u * 0.5); s.sp.material.opacity = Math.sin(u * Math.PI) * 0.22; }
  if (HOME.embers) { const k2 = 0.75 + 0.25 * Math.sin(G.now * 5.3) * Math.sin(G.now * 2.1); HOME.embers.material.color.setRGB(k2, k2, k2); }
  if (HOME.rh >= 0 && !HOME.told) { const h = HOME.spots[HOME.rh]; if (near(h.p[0], h.p[1], 5.5 * h.p[3])) { HOME.told = true; say(HT().rahab, 6); stat('라합의 집 들어감'); } }
  // eating: a bowl in the lap, a piece of bread in the hand
  const eating = SIT.on && SIT.mode === 'eat' && SIT.k > 0.6;
  if (eating && !HOME.bowl) { const b = homeLathe([[0, 0], [0.05, 0.005], [0.085, 0.035], [0.095, 0.06]], 12); b.computeVertexNormals(); HOME.bowl = new THREE.Mesh(b, new THREE.MeshStandardMaterial({ color: 0x9a6a45, roughness: 0.9, side: THREE.DoubleSide })); const st = new THREE.Mesh(new THREE.CircleGeometry(0.08, 12).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b3f1f, roughness: 0.7 })); st.position.y = 0.045; HOME.bowl.add(st); HOME.bread = new THREE.Mesh(new THREE.SphereGeometry(0.035, 7, 5).scale(1.3, 0.6, 1), new THREE.MeshStandardMaterial({ color: 0xc89a5c, roughness: 1 })); scene.add(HOME.bowl, HOME.bread); }
  if (HOME.bowl) { HOME.bowl.visible = HOME.bread.visible = eating; if (eating) { const B = HERO.bones; if (B.LeftHand) { B.LeftHand.getWorldPosition(HOME.v); HOME.bowl.position.set(HOME.v.x, HOME.v.y - 0.06, HOME.v.z); } if (B.RightHand) { B.RightHand.getWorldPosition(HOME.v); HOME.bread.position.copy(HOME.v); } if (HOME.ph > (HOME.bite || 0)) { HOME.bite = HOME.ph + 2.4; if (HOME.ph > 3) { play('chime', 0.06); buzz(4); } } } }
}
function hitHome(sx, sy) { // tap a stool, a bed, a pot, the table, or one of the family
  if (!HOME.built || !G.collapsed || G.phase !== 'play' || RIDE.on || ACT.going) return null;
  if (SIT.on && (SIT.mode === 'stool' || SIT.mode === 'lie' || SIT.mode === 'eat')) return () => { SIT.up = true; };
  let best = null, bd = 58; const test = (x, y, z, fn, r = 0) => { if (Math.hypot(x - P.x, z - P.z) > 13) return; HOME.v.set(x, y, z).project(camera); if (HOME.v.z > 1) return; const d = Math.hypot((HOME.v.x * 0.5 + 0.5) * innerWidth - sx, (-HOME.v.y * 0.5 + 0.5) * innerHeight - sy) - r; if (d < bd) { bd = d; best = fn; } };
  const go = (x, z, h, mode, line, y = 0) => () => { if (AUTO.on) setAuto(false, true); SIT.go = { x, z, h, until: G.now + 10, mode, y }; buzz(8); if (line) say(line + ' · ' + HT().up, 3.5); stat('집 안:' + mode); };
  for (const st of HOME.seats) if (!st.taken) test(st.x, st.y + 0.4, st.z, go(st.x, st.z, st.h, 'stool', HT().sit, st.y), 6);
  for (const b of HOME.beds) if (!b.taken) { const ry = b.ry + Math.PI / 2, fx = Math.sin(ry), fz = Math.cos(ry); test(b.x, b.y + 0.2, b.z, go(b.x + fx * 0.86, b.z + fz * 0.86, ry, 'lie', HT().rest, b.y), 14); }
  for (const q of HOME.pots) test(q.x, q.y, q.z, q.rh ? (() => { const h = HOME.spots[q.k], [x, z] = h.W(0.25, 0.95), hd = Math.atan2(q.x - x, q.z - z); return go(x, z, hd, 'eat', HT().eat, houseFloorY(x, z)); })() : () => { say(HT().not, 4); buzz(6); stat('집 안: 바친 물건'); }, 8);
  for (const t of HOME.tables) test(t.x, t.y, t.z, () => { say(HT().table, 4.5); buzz(6); stat('집 안: 세 다리 탁자'); }, -6);
  for (const a of HOME.people) test(a.x, a.y + 1.1, a.z, () => { const T = HT(), lines = a.role === 'father' ? T.father : T.mother, line = lines[a.n++ % lines.length]; a.talk = G.now + 4.5; say((a.role === 'father' ? T.father_n : T.mother_n) + ' — ' + line, 5.5); buzz(8); stat('라합 가족 대화:' + a.role); }, 18);
  if (HOME.kid) test(HOME.kid.x, HOME.kid.y + 0.3, HOME.kid.z, () => { say(HT().kid, 3); buzz(4); }, 10);
  return best;
}

// ── exhibition mode: the whole walk plays by itself, start to end, again and again ──
// Opened with ?kiosk (or the small "exhibition" button on the title). It walks by the auto walk, picks a wall, blows the horn, lays the
// stone in silence, goes on to the sunrise, and at the end starts over (a fresh page, so nothing is carried over). It plays silent:
// a browser lets sound start only from a touch. A touch anywhere stops the loop and brings the first menu, with sound, for the visitor.
// If a visitor walks away mid-way, after a while with no touch the loop comes back by itself.
const KIOSK = { on: false, idle: 0, t: 0, last: 0, at: {} };
const KIOSK_IDLE = 150; // seconds without a touch before a visitor's game goes back to the loop
function kioskLabel() { return LANG === 'ko' ? '전시 모드 (자동 반복)' : 'Exhibition mode (loops)'; }
function kioskReady() {
  autoWaitStart();
  try { if (qs.has('kiosk')) sessionStorage.setItem('jericho:kiosk', '1'); } catch { /* private mode */ }
  let armed = false; try { armed = sessionStorage.getItem('jericho:kiosk') === '1'; } catch { /* fine */ }
  if (false) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.id = 'kioskBtn'; b.textContent = kioskLabel(); b.style.cssText = 'margin-top:14px;opacity:.55;font-size:12px';
    b.addEventListener('click', (e) => { e.stopPropagation(); try { sessionStorage.setItem('jericho:kiosk', '1'); } catch { /* fine */ } location.href = location.pathname + '?kiosk'; }); $('#startRow').append(b); }
  if (armed) { // a visitor's own game: back to the loop when no one has touched it for a while
    const poke = () => { KIOSK.last = performance.now(); }; poke(); ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => addEventListener(ev, poke, { passive: true, capture: true }));
    setInterval(() => { if (!KIOSK.on && performance.now() - KIOSK.last > KIOSK_IDLE * 1000 && !(MG.on || RUN.on)) location.href = location.pathname + '?kiosk'; }, 5000); }
  if (qs.has('kiosk')) kioskStart();
}
function kioskStart() {
  KIOSK.on = true; document.body.classList.add('kiosk'); SET.voice = false; stat && stat('전시 모드 시작');
  begin('easy'); setAuto(true, true);
  const stop = (e) => { if (!KIOSK.on) return; e.preventDefault(); e.stopPropagation(); KIOSK.on = false; location.href = location.pathname; }; // the visitor's turn: a fresh start at the first menu
  setTimeout(() => ['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, stop, { capture: true })), 800);
  setInterval(kioskTick, 500);
}
function kioskWait(key, sec) { const n = performance.now() / 1000; if (KIOSK.at[key] == null) KIOSK.at[key] = n; if (n - KIOSK.at[key] >= sec) { KIOSK.at[key] = null; return true; } return false; }
function kioskTick() {
  if (!KIOSK.on) return; const vis = (id) => { const e = $(id); return e && !e.hidden; };
  if (G.phase === 'intro') { if (kioskWait('intro', 14) && typeof endIntro === 'function') endIntro(); } else KIOSK.at.intro = null;
  if (vis('#choose')) { if (kioskWait('fear', 3.5)) pickFear(FEARS[Math.floor(Math.random() * FEARS.length)]); } else KIOSK.at.fear = null;
  if (ACT.on && !ACT.going && G.phase === 'play') { if (kioskWait('horn', 3)) pressAction(); } else KIOSK.at.horn = null;
  if (vis('#write')) { if (kioskWait('write', 5)) closeWrite(''); } else KIOSK.at.write = null;
  if (vis('#card') && !G.ended) { if (kioskWait('card', 8)) goOn(); } else KIOSK.at.card = null;
  if (G.phase === 'play' && !AUTO.on && G.target) { if (kioskWait('auto', 2)) setAuto(true, true); } else KIOSK.at.auto = null;
  if (G.ended) { if (kioskWait('end', 16)) location.href = location.pathname + '?kiosk'; }
  if (G.paused) togglePause();
}

// the last page: left alone for a while, it goes back to the first menu for the next person (any touch keeps it)
const ENDIDLE = { last: 0, on: false };
function endIdleWatch() {
  if (ENDIDLE.on) return; ENDIDLE.on = true; ENDIDLE.last = performance.now();
  ['pointerdown', 'keydown', 'touchstart', 'input'].forEach((ev) => addEventListener(ev, () => { ENDIDLE.last = performance.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (G.ended && !(MG.on || RUN.on) && $('#end') && !$('#end').hidden && performance.now() - ENDIDLE.last > 75000) { drop('jericho:save'); location.href = location.pathname; } }, 3000);
}

// in the auto walk, nothing waits for ever: the question of the wall, the line for the stone and the card each go on by themselves after a while,
// with the seconds shown quietly under them; a touch on the screen starts the count again, and typing in the stone's line holds it
const AUTOWAIT = { at: {}, on: false };
function autoWaitStart() {
  if (AUTOWAIT.on) return; AUTOWAIT.on = true;
  if (!$('#autoNoteCss')) { const st = document.createElement('style'); st.id = 'autoNoteCss'; st.textContent = '.autoNote{font:400 12px/1.4 var(--sans);opacity:.55;margin:12px 0 0;text-align:center}'; document.head.append(st); }
  addEventListener('pointerdown', () => { AUTOWAIT.at = {}; }, { capture: true, passive: true });
  setInterval(autoWaitTick, 250);
}
function autoWaitTick() {
  const ko = LANG === 'ko', now = performance.now() / 1000, on = AUTO.easy && !KIOSK.on && !G.ended;
  const handle = (id, sec, fn, hold, word) => { const box = $(id), vis = box && !box.hidden; let note = box && box.querySelector('.autoNote');
    if (!vis || !on) { AUTOWAIT.at[id] = null; if (note) note.hidden = true; return; }
    if (hold && hold()) { AUTOWAIT.at[id] = null; if (note) note.hidden = true; return; }
    if (AUTOWAIT.at[id] == null) AUTOWAIT.at[id] = now; const left = Math.ceil(sec - (now - AUTOWAIT.at[id]));
    if (!note) { note = document.createElement('p'); note.className = 'autoNote'; (box.querySelector('.panel') || box).append(note); }
    note.hidden = false; note.textContent = word(Math.max(0, left));
    if (left <= 0) { AUTOWAIT.at[id] = null; note.hidden = true; fn(); } };
  handle('#choose', 20, () => { stat('자동 선택:여리고'); pickFear(FEARS[Math.floor(Math.random() * FEARS.length)]); }, null, (n) => (ko ? `고르지 않으면 ${n}초 뒤 자동으로 골라 넘어갑니다` : `If you do not choose, one is chosen for you in ${n}s`));
  handle('#write', 25, () => { stat('자동 넘김:돌'); closeWrite(''); }, () => { const t = $('#note'); return t && (document.activeElement === t || t.value.trim()); }, (n) => (ko ? `${n}초 뒤 말없이 돌을 놓습니다` : `The stone is laid in silence in ${n}s`));
  handle('#card', 30, () => { stat('자동 넘김:카드'); goOn(); }, null, (n) => (ko ? `${n}초 뒤 다시 나아갑니다` : `Going on again in ${n}s`));
}

// ── per-frame simulation ───────────────────────────────────────────────────
const RUB = { ray: null, v: null, d: null, t: 0, x: 0, z: 0, y: null };
function rubbleTop(x, z) { // the height of the fallen wall's blocks right under a point (or null)
  if (typeof wall === 'undefined' || !wall || !G.collapsed) return null; if (Math.abs(x - RUB.x) < 0.05 && Math.abs(z - RUB.z) < 0.05 && G.now - RUB.t < 0.05) return RUB.y;
  if (!RUB.ray) { RUB.ray = new THREE.Raycaster(); RUB.v = new THREE.Vector3(); RUB.d = new THREE.Vector3(0, -1, 0); }
  RUB.ray.set(RUB.v.set(x, 40, z), RUB.d); RUB.ray.far = 60; const hit = RUB.ray.intersectObject(wall, false)[0];
  RUB.x = x; RUB.z = z; RUB.t = G.now; RUB.y = hit ? hit.point.y : null; return RUB.y;
}
const CLB = { ray: null, v: null, d: null };
function constrain(px, pz) {
  P.floor = null;
  const bx = P.x, bz = P.z - CFG.wz, bd = Math.hypot(bx, bz); if (bd > CFG.wr) { P.x = (bx / bd) * CFG.wr; P.z = CFG.wz + (bz / bd) * CFG.wr; }
  if (P.z > CFG.riverZ0 && P.z < CFG.riverZ1 && Math.abs(P.x) > 24) P.x = clamp(P.x, -24, 24); // the pools left either side of the dry way are shallow: wade in (only the far reaches stay out of bounds)
  const dx = P.x - CFG.cx, dz = P.z - CFG.cz, r = Math.hypot(dx, dz);
  if (!G.collapsed) { if (r < CFG.keepOut) { const k = CFG.keepOut / (r || 1); P.x = CFG.cx + dx * k; P.z = CFG.cz + dz * k; } }
  else if (r > CFG.wallR - 4 && r < CFG.keepOut + 1) { // the ruined ring: climb the fallen blocks — step up a little, leap up more (it hops for you when you walk into a block you can reach)
    const top = rubbleTop(P.x, P.z), feet = P.y + (P.jh || 0), floor = Math.max(groundY0(P.x, P.z), top ?? -99);
    if (floor > feet + 0.55) {
      const grounded = !(P.jh > 0.02) && !(P.jv > 0);
      if (grounded && floor <= P.y + 2.4) { P.jv = Math.sqrt(2 * CFG.grav * (floor - P.y + 0.35)); P.jh = 0.001; P.climb = true; }
      P.x = px; P.z = pz; // not yet high enough: wait here while the leap carries you up
    } else P.floor = floor;
  }
  if (false && G.collapsed && M.hstair && M.hstair.visible && HXP.stair.length) { /* climbing the stairs: off for now (one could sink into a tread) */ // up the mud-brick stair to the roof: each tread is a step, the side of the stair a wall
    const feet = P.y + (P.jh || 0), g0 = groundY(P.x, P.z); let near = false; for (let i = 0; i < Math.min(HXP.stair.length, M.hstair.count); i++) { const w = HXP.stair[i]; if (Math.abs(w.x - P.x) < 3.4 && Math.abs(w.z - P.z) < 3.4) { near = true; break; } }
    if (near || feet > g0 + 0.8) { if (!CLB.ray) { CLB.ray = new THREE.Raycaster(); CLB.v = new THREE.Vector3(); CLB.d = new THREE.Vector3(0, -1, 0); }
      CLB.ray.set(CLB.v.set(P.x, feet + 6, P.z), CLB.d); CLB.ray.far = 30; let top = null, step = null;
      for (const h of CLB.ray.intersectObjects([M.hstair, M.house, M.hroof].filter(Boolean), false)) { const y = h.point.y; if (y <= feet + 0.7) { if (top == null || y > top) top = y; } else if (h.object === M.hstair && (step == null || y > step)) step = y; }
      if (step != null && near) { // a tread higher than a stride: hop up onto it (as on the fallen blocks), or, if it is the stair's side, it is a wall
        const grounded = !(P.jh > 0.02) && !(P.jv > 0); if (grounded && step <= feet + 1.5) { P.jv = Math.sqrt(2 * CFG.grav * (step - P.y + 0.3)); P.jh = 0.001; } P.x = px; P.z = pz; }
      else if (top != null && top > g0 + 0.12) P.floor = Math.max(P.floor ?? -99, top); } }
  for (const c of COL) { const ex = P.x - c.x, ez = P.z - c.z, d = Math.hypot(ex, ez), min = c.r + 0.35; if (d < min && d > 1e-4) { const k = min / d; P.x = c.x + ex * k; P.z = c.z + ez * k; } }
  procBlock();
}
function updateCamera(dt) {
  const ov = G.ov, fp = SET.fp && G.phase === 'play' && !ov;
  if (G.stage === 4 && !G.collapsed && !ov && input.lookId === null && G.now - input.lastLook > 2.5) { // stand before the gate: turn to face what is about to fall
    CAM.yaw = lerpAngle(CAM.yaw, Math.atan2(P.x - CFG.cx, P.z - CFG.cz), 1 - Math.exp(-1.5 * dt)); CAM.pitch = damp(CAM.pitch, 0.1, 1.5, dt);
  }
  const inside = G.collapsed && !ov && !fp && inHouse(P.x, P.z); // a roofless house: look down over its walls
  if (inside) CAM.pitch = damp(CAM.pitch, Math.max(CAM.pitch, 0.72), 2.2, dt);
  const tent = !ov && !fp && G.stage <= 2 ? inTent(P.x, P.z) : null; // under the tent cloth: come in close and level
  if (tent && input.lookId === null) CAM.pitch = damp(CAM.pitch, Math.min(CAM.pitch, 0.16), 2.4, dt);
  G.camDist = damp(G.camDist, fp ? 0.01 : ov ? ov.dist : inside ? 3.6 : tent ? 2.3 : G.stage === 4 && !G.collapsed ? 11 : CFG.camDist, ov ? 1.6 : G.stage === 4 ? 1.4 : 4, dt);
  G.lookY = damp(G.lookY, ov ? ov.lookY : G.stage === 4 && !G.collapsed ? 4.3 : G.stage === 2 ? 3.6 : 2, 1.6, dt);
  if (ov) { CAM.yaw = lerpAngle(CAM.yaw, ov.yaw, 1 - Math.exp(-1.7 * dt)); CAM.pitch = damp(CAM.pitch, ov.pitch, 1.6, dt); }
  const cp = Math.cos(CAM.pitch), sh = CALM ? 0 : G.shake * G.shake * 0.5;
  G.side = damp(G.side || 0, G.stage === 4 && !G.collapsed && !ov && !fp ? 1.9 * clamp(camera.aspect / 1.6, 0.3, 1) : 0, 2.2, dt); // step aside so the gate, the pilgrim and the horn all show
  const sx = Math.cos(CAM.yaw) * G.side, sz = -Math.sin(CAM.yaw) * G.side;
  let x = P.x + Math.sin(CAM.yaw) * cp * G.camDist, y = P.y + Math.max(0.5, 1.6 + Math.sin(CAM.pitch) * G.camDist), z = P.z + Math.cos(CAM.yaw) * cp * G.camDist;
  if (!G.collapsed) { const dx = x - CFG.cx, dz = z - CFG.cz, r = Math.hypot(dx, dz), min = CFG.keepOut - 0.5; if (r < min) { x = CFG.cx + (dx / (r || 1)) * min; z = CFG.cz + (dz / (r || 1)) * min; } }
  if (inside) { const p = inside, H = HOUSE_H * p[3], c = Math.cos(p[2]), s = Math.sin(p[2]), dx = x - p[0], dz = z - p[1], lx = clamp(dx * c - dz * s, -0.645 * H + 0.45, 0.645 * H - 0.45), lz = clamp(dx * s + dz * c, -0.51 * H + 0.45, 0.51 * H - 0.45); x = p[0] + lx * c + lz * s; z = p[1] - lx * s + lz * c; }
  if (tent) { const c = Math.cos(tent.a), s = Math.sin(tent.a), dx = x - tent.x, dz = z - tent.z, lx = clamp(dx * c - dz * s, -3.1, 3.1), lz = clamp(dx * s + dz * c, -3.1, 9); x = tent.x + lx * c + lz * s; z = tent.z - lx * s + lz * c; y = Math.min(y, P.y + 2.15); }
  y = Math.max(y, groundY(x, z) + 0.75);
  if (G.shake > 0) G.shake = Math.max(0, G.shake - dt / 6);
  if (HERO.body) HERO.body.visible = G.camDist > 0.9; HERO.blob.visible = false;
  if (G.phase === 'intro') { // a slow descent from above the camp to the pilgrim's shoulder
    const k = smooth(G.intro / 8.2);
    camera.position.set(lerp(P.x + 27, x, k), lerp(23, y, k), lerp(P.z + 17, z, k)); camera.lookAt(lerp(CFG.cx, P.x, k), lerp(9, P.y + G.lookY, k), lerp(CFG.cz + 34, P.z, k)); return;
  }
  if (G.camDist < 0.9) { // first person
    const p = CAM.pitch - 0.22, ey = P.y + 1.62; camera.position.set(P.x, ey, P.z); camera.lookAt(P.x - Math.sin(CAM.yaw) * Math.cos(p), ey - Math.sin(p), P.z - Math.cos(CAM.yaw) * Math.cos(p)); return;
  }
  { const at = ov && ov.at, tx = at ? lerp(P.x, at.x, 0.55) : P.x + sx, tz = at ? lerp(P.z, at.z, 0.55) : P.z + sz, k = 1 - Math.exp(-3 * dt); G.lkx = G.lkx == null ? tx : G.lkx + (tx - G.lkx) * k; G.lkz = G.lkz == null ? tz : G.lkz + (tz - G.lkz) * k; } // a shot may look at a point between the pilgrim and something else (the cairn)
  camera.position.set(x + sx + (Math.random() - 0.5) * sh, y + (Math.random() - 0.5) * sh, z + sz); camera.lookAt(G.lkx, P.y + G.lookY, G.lkz);
}
// the citadel at the heart of the city does not sink like a ship: it comes apart where it stands. Its model is cut into blocks of space
// once, and each block falls with its own weight and turn, the upper ones first and outward, then lies in the dust and is gone under it
const CIT = { parts: null };
function citadelBreak() {
  const ct = WORLD.citadel; CIT.parts = []; ct.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(ct.matrixWorld).invert(), meshes = []; ct.traverse((o) => { if (o.isMesh && o.visible) meshes.push(o); });
  const box = new THREE.Box3(), v = new THREE.Vector3(), M4 = new THREE.Matrix4(), N3 = new THREE.Matrix3(), nv = new THREE.Vector3();
  for (const o of meshes) { M4.multiplyMatrices(inv, o.matrixWorld); const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i += 7) box.expandByPoint(v.fromBufferAttribute(p, i).applyMatrix4(M4)); }
  const sz = box.getSize(new THREE.Vector3()), NX = 5, NY = 4, NZ = 5, cell = (x, y, z) => { const a = Math.min(NX - 1, Math.max(0, Math.floor(((x - box.min.x) / sz.x) * NX))), b = Math.min(NY - 1, Math.max(0, Math.floor(((y - box.min.y) / sz.y) * NY))), c = Math.min(NZ - 1, Math.max(0, Math.floor(((z - box.min.z) / sz.z) * NZ))); return (b * NZ + c) * NX + a; };
  const groups = new Map();
  for (const o of meshes) {
    M4.multiplyMatrices(inv, o.matrixWorld); N3.getNormalMatrix(M4); const g0 = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, P = g0.attributes.position, Nn = g0.attributes.normal, U = g0.attributes.uv, mats = Array.isArray(o.material) ? o.material : [o.material], gr = g0.groups && g0.groups.length ? g0.groups : [{ start: 0, count: P.count, materialIndex: 0 }];
    for (const G0 of gr) { const mat = mats[G0.materialIndex || 0] || mats[0];
      for (let t = G0.start; t + 2 < G0.start + G0.count; t += 3) { let cx = 0, cy = 0, cz = 0; const tri = []; for (let q = 0; q < 3; q++) { v.fromBufferAttribute(P, t + q).applyMatrix4(M4); tri.push(v.x, v.y, v.z); cx += v.x; cy += v.y; cz += v.z; }
        const key = cell(cx / 3, cy / 3, cz / 3) + ':' + mat.uuid; let gp = groups.get(key); if (!gp) { gp = { mat, pos: [], nor: [], uv: [], key: cell(cx / 3, cy / 3, cz / 3) }; groups.set(key, gp); }
        gp.pos.push(...tri); for (let q = 0; q < 3; q++) { if (Nn) { nv.fromBufferAttribute(Nn, t + q).applyMatrix3(N3).normalize(); gp.nor.push(nv.x, nv.y, nv.z); } if (U) gp.uv.push(U.getX(t + q), U.getY(t + q)); } } }
    o.visible = false; }
  const cen = box.getCenter(new THREE.Vector3()), sc = ct.scale.x || 1;
  for (const gp of groups.values()) { if (gp.pos.length < 9) continue; let mx = 0, my = 0, mz = 0; const n = gp.pos.length / 3; for (let i = 0; i < gp.pos.length; i += 3) { mx += gp.pos[i]; my += gp.pos[i + 1]; mz += gp.pos[i + 2]; } mx /= n; my /= n; mz /= n;
    for (let i = 0; i < gp.pos.length; i += 3) { gp.pos[i] -= mx; gp.pos[i + 1] -= my; gp.pos[i + 2] -= mz; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(gp.pos, 3)); if (gp.nor.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(gp.nor, 3)); else g.computeVertexNormals(); if (gp.uv.length) g.setAttribute('uv', new THREE.Float32BufferAttribute(gp.uv, 2));
    const mat = gp.mat.clone(); mat.side = THREE.DoubleSide; const m = new THREE.Mesh(g, mat); m.position.set(mx, my, mz); m.castShadow = true; ct.add(m);
    const hy = (my - box.min.y) / sz.y, ox = mx - cen.x, oz = mz - cen.z, ol = Math.hypot(ox, oz) || 1, out = (2.5 + Math.random() * 4) / sc;
    CIT.parts.push({ m, vx: (ox / ol) * out * hy, vy: (Math.random() * 2) / sc, vz: (oz / ol) * out * hy, wx: (Math.random() - 0.5) * 1.6, wz: (Math.random() - 0.5) * 1.6, d: 0.35 + (1 - hy) * 0.9 + Math.random() * 0.35, floor: box.min.y + (sz.y / NY) * 0.25, land: -1, size: Math.max(sz.x / NX, sz.y / NY) });
  }
  CIT.g = 22 / sc; // a heavy fall, a little quicker than the earth would give, as the wall's own blocks fall
}
function citadelFall(dt, since) {
  const ct = WORLD.citadel; let left = 0;
  for (const p of CIT.parts) { const m = p.m; if (!m.visible) continue; left++; const t = since - 0.5 - p.d; if (t < 0) continue;
    if (p.land < 0) { p.vy -= CIT.g * dt; m.position.x += p.vx * dt; m.position.y += p.vy * dt; m.position.z += p.vz * dt; m.rotation.x += p.wx * dt; m.rotation.z += p.wz * dt; if (m.position.y <= p.floor) { m.position.y = p.floor; p.land = since; p.vx *= 0.2; p.vz *= 0.2; } }
    else { const u = since - p.land; m.position.x += p.vx * dt; m.position.z += p.vz * dt; p.vx *= 0.9; p.vz *= 0.9; m.position.y = p.floor - Math.max(0, u - 0.6) * p.size * 0.55; if (u > 2.6) m.visible = false; } } // lying a moment, then sinking into the heap and the dust
  if (!left) ct.visible = false;
}
function update(dt) {
  G.now += dt; G.frames++;
  for (let i = timers.length - 1; i >= 0; i--) if (timers[i].t <= G.now) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  readAxes();
  if (G.phase === 'intro') { G.intro += dt; if (G.intro >= 8.2) endIntro(); }
  const px = P.x, pz = P.z; P.moving = false; P.running = false;
  rideUpdate(dt); sitUpdate(dt); homeUpdate(dt);
  if (G.phase === 'play' && !RIDE.on && !SIT.on) {
    const fx = -Math.sin(CAM.yaw), fz = -Math.cos(CAM.yaw), rx = Math.cos(CAM.yaw), rz = -Math.sin(CAM.yaw);
    let mx = fx * AX.y + rx * AX.x, mz = fz * AX.y + rz * AX.x, m = Math.hypot(mx, mz);
    if (m > 0.25 && AUTO.on) setAuto(false, true); // steering by hand takes over
    if (SIT.go) { if (m > 0.25 || G.now > SIT.go.until) SIT.go = null; else { const dx = SIT.go.x - P.x, dz = SIT.go.z - P.z, d = Math.hypot(dx, dz); if (d < 0.35) { sitBegin(); mx = mz = m = 0; } else { mx = dx / d; mz = dz / d; m = Math.min(1, 0.4 + d); } } } // walking over to the cushion that was tapped
    if (DATES.go) { if (m > 0.25) DATES.go = null; else { const u = palmSteer(); if (u) { mx = u[0]; mz = u[1]; m = 1; } else { mx = mz = m = 0; } } } // walking over to a date palm that was tapped
    if (AUTO.on && G.target) { const wp = waypoint(); mx = wp.x - P.x; mz = wp.z - P.z; m = Math.hypot(mx, mz); if (m > 0.05) { mx /= m; mz /= m; m = 1; } else m = 0;
      // held up (behind the ark and its bearers, a companion, a stone): step aside for a moment, one side then the other, and go on
      if (m > 0 && G.phase === 'play') { const fresh = AUTO.lastT == null || G.now - AUTO.lastT > 0.3; AUTO.lastT = G.now; if (fresh) AUTO.dodge = 0; // first step after a card, a pause or a new light: start counting again, never dodge on the first step
        if (fresh || AUTO.sx == null || Math.hypot(P.x - AUTO.sx, P.z - AUTO.sz) > 0.7) { AUTO.sx = P.x; AUTO.sz = P.z; AUTO.st = G.now; } else if (G.now - AUTO.st > 1.5 && (P.flow ?? 1) < 0.6 && !(AUTO.dodge > G.now)) { AUTO.side = -(AUTO.side || -1); AUTO.dodge = G.now + 1.4 + (AUTO.tries = (AUTO.tries || 0) + 1) % 3 * 0.6; AUTO.st = G.now; }
        if (AUTO.dodge > G.now) { const a = AUTO.side * 1.25, c = Math.cos(a), sn = Math.sin(a), x = mx * c - mz * sn; mz = mx * sn + mz * c; mx = x; } } else AUTO.st = G.now; }
    if (m > 0.08) {
      P.running = AX.run && m > 0.5 && WET.depth < 0.25; const ux = mx / m, uz = mz / m, sp = CFG.speed * Math.min(1, m) * (P.running ? CFG.run : 1) * (1 - Math.min(0.45, WET.depth * 0.9)); P.moving = true;
      P.x += ux * sp * dt; P.z += uz * sp * dt; P.heading = lerpAngle(P.heading, Math.atan2(ux, uz), 1 - Math.exp(-10 * dt));
      if (G.now - input.lastLook > 1.4 && input.lookId === null) { if (AUTO.on) CAM.yaw = lerpAngle(CAM.yaw, Math.atan2(-ux, -uz), 1 - Math.exp(-1.2 * dt)); else if (Math.abs(AX.x) > 0.15) CAM.yaw -= AX.x * 1.2 * dt; }
      constrain(px, pz);
      { const got = Math.hypot(P.x - px, P.z - pz) / (sp * dt || 1); P.flow = damp(P.flow ?? 1, got, 10, dt); if (P.flow < 0.3) P.moving = false; } // held back by people or a wall: stand rather than walk on the spot
      P.step += Math.hypot(P.x - px, P.z - pz); if (P.step > (HERO.steps ? CFG.speed / (HERO.steps * HERO.stride) : 0.74) * (P.running ? (HERO.runSteps ? (CFG.run * CFG.speed) / (HERO.runSteps * HERO.act.Run.timeScale) / (CFG.speed / (HERO.steps * HERO.stride || 1)) : CFG.run / 1.72) : 1)) { P.step = 0; if (P.jh < 0.05) stampFoot(); } // one print per step of the clip
      if (!G.movedOnce) { G.movedOnce = true; later(5, hideHint); }
    }
    if (!Number.isFinite(P.x) || !Number.isFinite(P.z)) { P.x = px; P.z = pz; stat('위치 NaN 복구'); } // a bad number from a push or a path must never leave the pilgrim nowhere
    if (TOUR.on) tourWatch();
    if (G.target) {
      const dx = G.target.x - P.x, dz = G.target.z - P.z, d = Math.hypot(dx, dz);
      if (G.frames % 5 === 0) {
        const ang = Math.atan2(dx * rx + dz * rz, dx * fx + dz * fz), off = !AUTO.on && Math.abs(ang) > 1.05, tn = $('#turn');
        $('#dist').textContent = Math.round(d) + ' m'; $('#needle svg').style.transform = `rotate(${ang}rad)`;
        tn.hidden = !off; if (off) tn.className = ang > 0 ? 'right' : 'left'; $('#warp').hidden = d < (G.target.r || CFG.reach) + 0.5; // the 'to the light' button stays until you are there
      }
      if (d < (G.target.r || CFG.reach)) onReach();
      else if (!AUTO.on && !subsOff) { // gentle help when someone seems lost
        if (d < G.progD - 2) { G.progD = d; G.progT = G.now; }
        else if (G.now - G.progT > (G.nag ? 16 : 11)) { G.progT = G.now; G.progD = d; G.nag = (G.nag || 0) + 1; if (G.nag % 2) say('guide', 5); else { say('lost', 6); $('#auto').classList.add('nudge'); } }
      }
    }
  }
  if (G.stage === 4 && !G.collapsed && !P.moving) P.heading = lerpAngle(P.heading, Math.atan2(CFG.cx - P.x, CFG.cz - P.z), 1 - Math.exp(-4 * dt));
  if (G.kneel) P.heading = lerpAngle(P.heading, G.face, 1 - Math.exp(-5 * dt));
  P.state = G.kneel ? 'Kneel' : ACT.going ? 'Horn' : (P.jh > 0.02 || P.jv > 0) && HERO.act && HERO.act.Jump ? 'Jump' : P.moving ? (P.running && HERO.act && HERO.act.Run ? 'Run' : 'Walk') : G.now - (P.pushT ?? -9) < 0.25 ? 'Walk' : 'Idle';
  updateAction(dt); heroAnim(dt);
  if (!(P.jh > 0)) P.jh = 0;
  if (P.jv || P.jh > 0) { P.jv -= CFG.grav * dt; P.jh += P.jv * dt; if (P.jh <= 0) { P.jh = 0; P.jv = 0; drum(0.18); buzz(10); } }
  P.lean = damp(P.lean || 0, P.running && !(HERO.act && HERO.act.Run) ? 0.13 : 0, 6, dt);
  { const f = P.floor != null ? Math.max(groundY(P.x, P.z), P.floor) : groundY(P.x, P.z); if (P.jh > 0.001 && f > P.y) { const top = P.y + P.jh; P.y = Math.min(f, top); P.jh = Math.max(0, top - P.y); } else if (f < P.y - 0.35 && !(P.jh > 0.001)) { P.jh = P.y - f; P.y = f; P.jv = 0; } else P.y = damp(P.y, f, 16, dt); } // step off a block: fall
  hero.position.set(P.x, P.y + (P.jh || 0) + RIDE.lift + SIT.lift, P.z); wetUpdate(dt); hero.rotation.order = 'YXZ'; hero.rotation.set(P.lean + SIT.roll, P.heading, 0);
  updateCompanions(dt); updateProcession(dt); updateHost(dt); updateWallHouses(); npcBubbles(dt); if (G.frames % 2 === 0) updateAnimals(dt * 2); updateShadows();
  if (horn && horn.visible) {
    const fwx = Math.sin(P.heading), fwz = Math.cos(P.heading);
    if (ACT.going && HERO.bones.Head) {
      const hd = HERO.bones.Head.getWorldPosition(V1), ff = HERO.bones.headfront ? HERO.bones.headfront.getWorldPosition(V2) : V2.copy(hd);
      const mx = lerp(hd.x, ff.x, WORLD.mouth[0]) + fwx * WORLD.mouth[2], my = lerp(hd.y, ff.y, WORLD.mouth[1]) + WORLD.mouth[3], mz = lerp(hd.z, ff.z, WORLD.mouth[0]) + fwz * WORLD.mouth[2];
      horn.position.set(mx, my, mz); horn.lookAt(mx + fwx, my + 0.45, mz + fwz);
    } else {
      const k = 1 - Math.exp(-5 * dt); horn.position.x = lerp(horn.position.x, P.x + fwx * 1.5, k); horn.position.y = lerp(horn.position.y, P.y + 1.62 + Math.sin(G.now * 2) * 0.1, k); horn.position.z = lerp(horn.position.z, P.z + fwz * 1.5, k);
      horn.rotation.set(0.35, G.now * 1.1, 0);
    }
  }
  updateWall(dt); updateDust(dt); runDoors(); mgDoors(); housePlaques(); FLOWERS.t.value = G.now; updateBloom(M.flower, FL); updateBloom(M.rubble, RB); updateChevrons(); updateSky(dt);
  { const ct = WORLD.citadel; if (ct && ct.visible && G.collapsed) { const since = G.now - (G.tCol || 0); if (!CIT.parts && since > 0.5) { try { citadelBreak(); } catch (e) { console.warn('citadel', e); CIT.parts = []; } } if (CIT.parts && CIT.parts.length) citadelFall(dt * (G.slow || 1), since); else if (since > 0.9) { const k = clamp((since - 0.9) / 3, 0, 1); ct.position.y = -k * k * 48; if (k >= 1) ct.visible = false; } } } // the citadel in the middle breaks and falls with the wall
  const st = WORLD.stone; if (st && st.visible) { const u = G.now - st.userData.t, F = st.userData.from, top = WORLD.stoneY;
    if (F && u < 2.3) { const a = clamp(u / 0.35, 0, 1), b = clamp((u - 0.35) / 1.25, 0, 1), c = clamp((u - 1.6) / 0.55, 0, 1), eb = b * b * (3 - 2 * b), ec = 1 - (1 - c) * (1 - c);
      st.scale.setScalar(0.78 * (0.75 + 0.25 * a)); const hx = lerp(F.x, CFG.cx, eb), hz = lerp(F.z, CFG.cz, eb), hy = lerp(F.y, top + 0.55, eb) + Math.sin(eb * Math.PI) * 0.35; // lifted from the hands, carried up in an arc
      st.position.set(hx, c > 0 ? lerp(top + 0.55, top, ec) : hy, hz); st.rotation.set((1 - ec) * 0.25 * Math.sin(u * 3), (1 - eb) * 1.6, (1 - ec) * 0.18); st.material.emissiveIntensity = 0.02 + 0.25 * a;
      if (c >= 1 && !st.userData.knock) { st.userData.knock = true; drum(0.45); buzz(25); st.userData.glow = G.now; } } // then set down on the top with a knock, and the light comes from it
    else { st.position.set(CFG.cx, top, CFG.cz); st.rotation.set(0, 0, 0); st.scale.setScalar(0.78); if (!st.userData.knock) { st.userData.knock = true; st.userData.glow = G.now; } st.material.emissiveIntensity = lerp(1.2, 0.02, clamp((u - 2.3) / 3, 0, 1)); }
    stoneGlow(st); }
  updateFires(dt);
  if (WORLD.fireLight) WORLD.fireLight.intensity = 15 * (0.85 + 0.25 * Math.sin(G.now * 11) + 0.1 * Math.sin(G.now * 27));
  if (!(G.hope >= 1)) tickTOD(G.now, smooth(G.hope || 0));
  if (G.hope < 1 && G.now > G.hopeStart) { G.hope = Math.min(1, (G.now - G.hopeStart) / 8); applyMood(smooth(G.hope)); }
  if (subsOff && G.now > subsOff) { subsEl.classList.remove('on'); $('#subBand').classList.remove('on'); subsOff = 0; }
  const pulse = 1 + Math.sin(G.now * 3) * 0.08; beacon.userData.ring.scale.set(pulse, pulse, 1);
  beacon.userData.U.t.value = G.now; beacon.userData.glow.scale.setScalar(7 * (1 + Math.sin(G.now * 1.7) * 0.06 + Math.sin(G.now * 4.3) * 0.03));
  if (G.target) { const k = clamp((Math.hypot(G.target.x - P.x, G.target.z - P.z) - 3) / 14, 0.14, 1); for (const o of beacon.userData.ops) { if (o.key) o.u[o.key] = o.base * (0.55 + 0.45 * k); else o.u.value = o.base * (o.base > 0.9 ? k : 0.5 + 0.5 * k); } }
  if (G.frames % 10 === 0) { const jb = $('#jumpBtn'); if (jb) jb.hidden = !COARSE || $('#auto').hidden || G.phase !== 'play' || G.stage === 3 || G.stage === 4; }
  updateCamera(dt);
  sun.target.position.set(P.x, 0, P.z - 4); sun.position.copy(sun.target.position).addScaledVector(SUNDIR, 130);
  if (SND.ctx) {
    if (LOOPS.steps) LOOPS.steps.gain.value = damp(LOOPS.steps.gain.value, P.moving && WET.depth < 0.05 ? 0.5 : 0, 12, dt);
    if (LOOPS.river) LOOPS.river.gain.value = clamp(1 - Math.abs(P.z - 58) / 34, 0, 1) * 0.65;
    if (LOOPS.fire && WORLD.campfire) LOOPS.fire.gain.value = clamp(1 - Math.hypot(P.x - WORLD.campfire.x, P.z - WORLD.campfire.z) / 24, 0, 1) * 0.6;
    if (LOOPS.wind) LOOPS.wind.gain.value = (0.05 + 0.03 * Math.sin(G.now * 0.23) + 0.02 * Math.sin(G.now * 0.71)) * lerp(1.5, 0.6, G.hope);
  }
}
let last = performance.now(), fpsN = 0, fpsT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const raw = Math.min(0.05, (t - last) / 1000); last = t;
  if (G.frozen || document.hidden) return;
  if (RUN.on) { if (!G.paused) runUpdate(raw); renderFrame(); return; }
  if (MG.on) { if (!G.paused) mgUpdate(raw); if (MG.S && MG.S.scene) renderFrame(); return; } // a painted game covers the screen and the 3D world rests; a game with its own scene is drawn here
  if (!G.lab && !G.paused) for (let i = 0; i < TS; i++) update(raw * G.slow);
  renderFrame();
  if (SET.quality === 'auto' && QL.tier === 'high' && G.phase === 'play' && !G.paused) { QL.acc += raw; if (++QL.n >= 220) { if (QL.acc / QL.n > 1 / 26) applyQuality('low'); QL.acc = 0; QL.n = 0; } }
  if (DEBUG) { fpsN++; fpsT += raw; if (fpsT >= 0.5) { $('#fps').hidden = false; $('#fps').textContent = `${Math.round(fpsN / fpsT)} fps ${QL.tier}\n${renderer.info.render.calls} calls\n${renderer.info.render.triangles} tris\nstage ${G.stage} ${G.phase}${AUTO.on ? ' auto' : ''}`; fpsN = 0; fpsT = 0; } }
}

// ── model lab (?lab): every generated model on a grid with axes ───────────
function lab(g) {
  $('#title').hidden = true; scene.fog = null; scene.background = new THREE.Color(0x8f98a3); WORLD.skyFear.visible = false; WORLD.skyHope.visible = false;
  const Y = 400; let i = 0;
  for (const n of Object.keys(g)) {
    const m = g[n]; if (!m) continue; const root = m.scene; root.traverse((o) => { if (o.isMesh) { fixMat(o.material); o.frustumCulled = false; } }); root.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(root), s = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()), k = 2.3 / Math.max(s.x, s.y, s.z);
    const holder = new THREE.Group(); root.position.sub(c); root.position.y += s.y / 2; holder.add(root); holder.scale.setScalar(k); holder.position.set((i % 5) * 3.3, Y, Math.floor(i / 5) * 3.6); scene.add(holder);
    const ax = new THREE.AxesHelper(1.5); ax.position.copy(holder.position); ax.position.y += 0.01; scene.add(ax); i++;
  }
  resize(); camera.fov = 40; camera.updateProjectionMatrix();
  if (qs.get('v') === '1') camera.position.set(6.6 - 12, Y + 6, 3.6 + 14); else camera.position.set(6.6 + 9, Y + 9, 3.6 + 15);
  camera.lookAt(6.6, Y + 1, 3.6); G.lab = true;
}

// ── wire up UI, then load ──────────────────────────────────────────────────
function applyText() { document.documentElement.style.setProperty('--ts', SET.big ? 1.28 : 1); }
function buildOptions() {
  const box = $('#opts'); box.textContent = '';
  const row = (label, text, on, fn) => { const r = document.createElement('div'); r.className = 'opt'; const l = document.createElement('span'); l.textContent = label; const b = document.createElement('button'); b.type = 'button'; b.textContent = text; b.classList.toggle('on', on); b.addEventListener('click', () => { fn(); store('jericho:set', SET); buildOptions(); }); r.append(l, b); box.append(r); };
  const tog = (key, label, after) => row(STR[label], SET[key] ? STR.on : STR.off, !!SET[key], () => { SET[key] = !SET[key]; if (after) after(); });
  tog('sound', 'optSound', () => { if (SND.master) SND.master.gain.value = SET.sound ? 0.9 : 0; }); /* heard at once in the menu, so the switch can be judged by ear */
  tog('voice', 'optVoice', () => { if (!SET.voice && SND.voNow) { try { SND.voNow.stop(); } catch { /* ended */ } } });
  tog('big', 'optBig', applyText);
  row(STR.optView, SET.fp ? STR.v1 : STR.v3, !!SET.fp, () => { SET.fp = !SET.fp; });
  row(STR.optQuality, STR['q' + SET.quality], SET.quality !== 'auto', () => { SET.quality = SET.quality === 'auto' ? 'high' : SET.quality === 'high' ? 'low' : 'auto'; applyQuality(pickTier()); });
  if (navigator.vibrate) tog('haptics', 'optHaptic');
  if (G.stage >= 5 && !G.ended) { const r = document.createElement('div'); r.className = 'opt'; const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small'; b.style.cssText = 'width:100%;background:rgba(236,200,116,.16);color:#f3e6c4;box-shadow:none;font-weight:600'; b.textContent = gamesLabel(); b.addEventListener('click', () => { togglePause(); gamesPick(); }); /* a soft gold tint, so the label reads on the dark panel */ r.append(b); box.append(r); } /* the games from the menu too, wherever one is in the city */
  if (document.documentElement.requestFullscreen) row(STR.optFull, document.fullscreenElement ? STR.on : STR.off, !!document.fullscreenElement, () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); });
}
{
  const T = (id, s) => { $(id).textContent = s; };
  const V = (id, s) => { const e = $(id); e.textContent = ''; for (const ln of s.split('\n')) { const sp = document.createElement('span'); sp.textContent = ln; e.appendChild(sp); } };
  T('#titleLead', (STR.lead.split(/(?<=[.。။۔])\s*/).filter((x) => x.trim()).pop() || STR.lead)); /* one line on the cover: the invitation itself */ V('#titleVerse', STR.verse0); T('#titleRef', STR.ref0); T('#tip', STR.tips[Math.floor(Math.random() * STR.tips.length)]);
  T('#sndFix', LANG === 'ko' ? '소리 다시 켜기' : LANG === 'ja' ? '音をもう一度オンにする' : LANG === 'zh' ? '重新打开声音' : 'Turn the sound back on');
  T('#easyT', STR.easy); T('#easyS', STR.easySub); T('#manualT', STR.manual); T('#manualS', STR.manualSub); T('#resume', STR.resume);
  T('#chooseH', STR.chooseH); T('#chooseP', STR.chooseP); T('#writeH', STR.writeH); T('#writeP', STR.writeP); $('#note').placeholder = STR.notePh;
  T('#skipWrite', STR.skipWrite); T('#keep', STR.keep); T('#save', STR.save); T('#roam', STR.roam); T('#autoLabel', STR.auto); T('#warpT', STR.warp); T('#jumpT', STR.jump); T('#actLabel', STR.blow); T('#skipHint', STR.skip);
  T('#pauseH', STR.pauseH); T('#cont', STR.cont); T('#restart', STR.restart); T('#endLine', STR.lines.ending); V('#endMeet', STR.verse1); T('#endInfo', STR.ref1); $('#endWho').hidden = true;
  T('#endCard', STR.again); T('#endReplay', STR.replay); T('#lostText', STR.lost); T('#reload', STR.reload); T('#turnText', STR.turn);
  for (const f of FEARS) { const b = document.createElement('button'); b.type = 'button'; b.textContent = f.label; b.addEventListener('click', () => pickFear(f)); $('#fears').append(b); }
  $('#easy').addEventListener('click', () => begin('easy')); $('#manual').addEventListener('click', () => begin('manual')); $('#resume').addEventListener('click', () => begin('resume'));
  $('#skipWrite').addEventListener('click', () => closeWrite('')); $('#keep').addEventListener('click', () => closeWrite($('#note').value));
  $('#save').addEventListener('click', saveCard); $('#roam').addEventListener('click', goOn);
  $('#auto').addEventListener('click', () => setAuto(!AUTO.on, true)); $('#act').addEventListener('click', pressAction); $('#warp').addEventListener('click', jumpToLight);
  $('#menuBtn').addEventListener('click', togglePause); $('#cont').addEventListener('click', togglePause);
  const again = () => { drop('jericho:save'); location.href = location.pathname; };
  $('#restart').addEventListener('click', again); $('#endReplay').addEventListener('click', again); $('#reload').addEventListener('click', () => location.reload());
  $('#endCard').addEventListener('click', () => { $('#card').hidden = false; });
  applyText(); buildOptions();
}
const MODELS = ['hero', 'priest', 'woman', 'elder', 'shofar', 'rubble', 'palm', 'acacia', 'rock', 'tent', 'jars', 'house', 'cairn', 'citadel', 'sheep', 'goat', 'donkey', 'ox', 'dog', 'hen', 'chick', 'yardwall', 'tabun', 'hstair', 'hroof', 'hmat', 'hloom'];
Promise.all(MODELS.map(glb)).then((arr) => {
  const g = Object.fromEntries(MODELS.map((n, i) => [n, arr[i]]));
  if (LAB) { lab(g); return; }
  setupHero(g.hero); setupHorn(g.shofar); addCompanions([[g.priest, 1.76], [g.woman, 1.62], [g.elder, 1.7]]);
  M.flower = buildFlowers(CFG.n.flowers[0]); M.rubble = instanced(g.rubble, CFG.n.rubble, 5.2, false);
  M.palm = instanced(g.palm, CFG.n.palms, 9.6, true, true, trimBase); ripenDates(M.palm); M.acacia = instanced(g.acacia, CFG.n.acacia, 6.5, true); M.rock = instanced(g.rock, CFG.n.rocks, 2.6, false);
  M.tent = instanced(g.tent, 4, 8, false); M.jars = instanced(g.jars, 3, 2.7, false); M.house = instanced(g.house, CFG.n.houses, 6.2, false); M.cairn = instanced(g.cairn, 1, 1.7, true); M.yardwall = instanced(g.yardwall, 24, 3, false); M.tabun = instanced(g.tabun, 6, 0.85, true); M.hstair = instanced(g.hstair, 6, 3, false); M.hroof = instanced(g.hroof, 8, 5, false); M.hmat = instanced(g.hmat, 12, 2, false); M.hloom = instanced(g.hloom, 10, 1.75, true);
  M.grass = billboards('grass', CFG.n.grass, 0.95, 1.18, 1.05); M.shrub = billboards('shrub', CFG.n.shrub, 1.7, 1.42, 1.0); M.shrub2 = billboards('shrub2', CFG.n.shrub2, 2.0, 1.65, 1.0); M.shrub3 = billboards('shrub3', CFG.n.shrub3, 1.6, 1.09, 1.0); M.shrub2.castShadow = true; M.shrub3.castShadow = true; M.reeds = billboards('reeds', CFG.n.reeds, 2.3, 2.0, 1.45); M.shrub.castShadow = true; M.reeds.castShadow = true;
  M.sheep = instanced(g.sheep, CFG.n.sheep, 1.25, false); M.goat = instanced(g.goat, CFG.n.goat, 1.1, false); M.donkey = instanced(g.donkey, CFG.n.donkey, 1.9, false);
  M.ox = instanced(g.ox, CFG.n.ox, 2.2, false); M.dog = instanced(g.dog, CFG.n.dog, 0.6, true); M.hen = instanced(g.hen, CFG.n.hen, 0.42, true); M.chick = instanced(g.chick, CFG.n.chick, 0.12, true, false);
  for (const k in GAIT) gaitify(M[k], k);
  buildWallHouses();
  layoutScenery(); layoutAnimals();
  if (g.citadel) {
    const c = g.citadel.scene; c.traverse((o) => { if (o.isMesh) { fixMat(o.material); o.castShadow = true; } }); c.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(c), s = b.getSize(new THREE.Vector3()), holder = new THREE.Group();
    c.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); holder.add(c); holder.scale.setScalar(44 / Math.max(s.x, s.z)); holder.position.set(CFG.cx, 0, CFG.cz); holder.rotation.y = WORLD.citadelYaw; scene.add(holder); WORLD.citadel = holder;
  }
  const sg = new THREE.IcosahedronGeometry(0.2, 5); { const p = sg.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const n = 1 + 0.07 * Math.sin(v.x * 17 + 1.3) * Math.cos(v.z * 13) + 0.04 * Math.sin(v.y * 29 + v.x * 11); v.multiplyScalar(n); p.setXYZ(i, v.x * 1.45, v.y * 0.62 - Math.max(0, -v.y) * 0.18, v.z * 1.12); } sg.computeVertexNormals(); }
  WORLD.stone = new THREE.Mesh(sg, (() => { const cm = M.cairn && M.cairn.material; if (cm && !Array.isArray(cm) && cm.isMeshStandardMaterial) { const m = cm.clone(); m.emissive = new THREE.Color(0x9a6a14); m.emissiveIntensity = 0.02; return m; } return new THREE.MeshStandardMaterial({ map: tex('stone2', [0.6, 0.6]), color: 0xa8a297, roughness: 0.86, metalness: 0, emissive: 0x9a6a14, emissiveIntensity: 0.02 }); })()); /* the same stone as the cairn's own */ WORLD.stoneY = groundY(CFG.cx, CFG.cz) + 1.7 + 0.08; /* on the top of the cairn (this line had been lost inside a comment, so the stone was never seen) */
  WORLD.stone.position.set(CFG.cx, WORLD.stoneY, CFG.cz); WORLD.stone.visible = false; WORLD.stone.castShadow = true; scene.add(WORLD.stone);
  if (WORLD.campfire) { // the cooking fire in the camp, set in the ring of hearth stones that the jars model carries beside the jars
    const cf = WORLD.campfire, c = Math.cos(cf.ry || 0), sn = Math.sin(cf.ry || 0), lx = 0.4, lz = 0.75, cx = cf.x + lx * c + lz * sn + WORLD.fireOff[0], cz = cf.z - lx * sn + lz * c + WORLD.fireOff[1], cy = groundY(cx, cz);
    const f = makeFire(cx, cy + 0.1, cz, { h: 0.95, w: 0.72, coal: 0.32, sticks: 0, pool: 2.8, gy: cy, embers: 14, smoke: 5 }); scene.add(f); WORLD.fires.push(f); WORLD.campfire.fx = cx; WORLD.campfire.fz = cz;
    WORLD.fireLight = new THREE.PointLight(0xff9a4a, 15, 22, 2); WORLD.fireLight.position.set(cx, cy + 1.2, cz); scene.add(WORLD.fireLight);
  }
  for (const f of WORLD.fires) if (!f.userData.s) f.userData.s = f.scale.x;
  applyQuality(pickTier()); applyMood(0);
  $('#loadRow').hidden = true; $('#startRow').hidden = false; if (SAVE) $('#resume').hidden = false; kioskReady();
  window.__g = { doorFront, TOUR, tourNext, tourEnter, doorChip, AUTOWAIT, autoWaitTick, CIT, startCollapse, closeWrite, atCairn, COL, mgEnter, CLB, HXP, groundY, constrain, gamesPick, togglePause, HOME, hitHome, homeBuild, openCity, sitUpdate, SND, LOOPS, cue, audioOK, audioRebuild, hush, runJump, runUpdate, runCamera, PLAQ, housePlaques, SIT, WET, hitTentSit, hitPalm, sitBegin, ANIMALS: typeof ANIMALS !== 'undefined' ? ANIMALS : null, HOST, mgAsk, MGT, hitPortal, RUN_GLOW, update, heroAnim, MG, mgEnter, walkToPalm, DATES, hero, seatPose, RUN, runEnter, runExit, runGo, startCollapse, endIntro, RIDE, rideStart, inTent, PROC, drawCard, updateProcession, showProcession, inHouse, COL, atCairn, G, P, CAM, AUTO, HERO, COMP, W, SET, QL, FEARS, WORLD, CFG, begin, pickFear, pressAction, startCollapse, fastCollapse, closeWrite, goOn, jumpToLight, hitLight, renderer, camera, beacon, M, ANIMALS, FLOCK };
  Promise.all([glb('soldier'), glb('levite')]).then(([s, l]) => { try { buildProcession(s, l, { woman: g.woman, elder: g.elder }); } catch (e) { console.warn('procession', e); } }); // the host joins on the fourth day: its two models load after everything else
  if (qs.get('stage') && SAVE) begin('resume'); else if (qs.get('stage') === '1') begin(qs.has('easy') ? 'easy' : 'manual');
  $('#chip').addEventListener('click', () => { // the scene name, top left: back to the scene before
    if (G.phase === 'title' || G.phase === 'end' || G.stage < 2) return;
    const to = G.stage >= 6 ? 5 : G.stage - 1, u = new URL(location.href);
    ['stage', 'day', 'fear', 'easy'].forEach((k) => u.searchParams.delete(k)); u.searchParams.set('stage', to);
    if (to >= 3 && G.fear) u.searchParams.set('fear', G.fear.id); if (AUTO.easy) u.searchParams.set('easy', '');
    location.replace(u.toString());
  });
});
requestAnimationFrame(frame);

// ── the visitor survey: four 1–5 questions and one optional line, sent anonymously ──
const svT = (id, t) => { $(id).textContent = t; };
const SV = { a: [0, 0, 0, 0], t0: Date.now(), sent: false };
function buildSurvey() {
  const S = STR.survey; svT('#endSurvey', S.open); svT('#svH', S.h); svT('#svP', S.p); svT('#svSend', S.send); svT('#svSkip', S.skip); $('#svC').placeholder = S.ph;
  const box = $('#svQ'); box.innerHTML = '';
  S.q.forEach((txt, i) => {
    const q = document.createElement('div'); q.className = 'svq'; const b = document.createElement('b'); b.textContent = txt; const sc = document.createElement('div'); sc.className = 'sc';
    for (let v = 1; v <= 5; v++) { const k = document.createElement('button'); k.type = 'button'; k.textContent = v; k.addEventListener('click', () => { SV.a[i] = v; [...sc.children].forEach((x, j) => x.classList.toggle('on', j + 1 === v)); buzz(6); }); sc.append(k); }
    const ends = document.createElement('div'); ends.className = 'ends'; const lo = document.createElement('span'); lo.textContent = S.lo; const hi = document.createElement('span'); hi.textContent = S.hi; ends.append(lo, hi);
    q.append(b, sc, ends); box.append(q);
  });
}
function openSurvey() { // a fresh form every time: the same phone can answer again (one visitor after another at the exhibition)
  SV.sent = false; SV.a = [0, 0, 0, 0]; $('#svQ').querySelectorAll('.sc button').forEach((x) => x.classList.remove('on')); $('#svC').value = '';
  $('#svQ').hidden = $('#svC').hidden = false; const b = $('#svSend'); b.hidden = false; b.disabled = false; svT('#svSkip', STR.survey.skip); $('#svDone').hidden = true; $('#survey').hidden = false;
}
function sendSurvey() {
  if (SV.sent || SV.a.every((x) => !x)) return;
  const btn = $('#svSend'); btn.disabled = true;
  const body = { q1: SV.a[0] || null, q2: SV.a[1] || null, q3: SV.a[2] || null, q4: SV.a[3] || null, comment: $('#svC').value, lang: LANG, device: COARSE ? 'touch' : 'desktop', fear: G.fear ? G.fear.id : '', minutes: (Date.now() - SV.t0) / 60000 };
  fetch('/api/survey', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => { if (!r.ok) throw new Error(r.status); SV.sent = true; store('jericho:surveyed', Date.now()); $('#svQ').hidden = $('#svC').hidden = true; btn.hidden = true; svT('#svSkip', STR.close); $('#svDone').textContent = STR.survey.done; $('#svDone').hidden = false; svGames(); })
    .catch(() => { btn.disabled = false; $('#svDone').textContent = STR.survey.fail; $('#svDone').hidden = false; });
}
buildSurvey();
$('#endSurvey').addEventListener('click', openSurvey); $('#svSend').addEventListener('click', sendSurvey); $('#svSkip').addEventListener('click', () => { $('#survey').hidden = true; });
new MutationObserver(() => { if (!$('#end').hidden && !SV.auto) { SV.auto = true; setTimeout(() => { if (!$('#end').hidden && $('#card').hidden && $('#survey').hidden) openSurvey(); }, 3500); } }).observe($('#end'), { attributes: true, attributeFilter: ['hidden'] });

// Anonymous visit counts: furthest scene and day, buttons pressed, taps, and what was written. One row per visit, updated as it goes.
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('button,[role=button],a'); if (!b) return;
  const k = b.id || (b.textContent || '').trim().slice(0, 18) || b.title; if (!k) return; ST.c[k] = (ST.c[k] || 0) + 1; ST.dirty = true;
}, true);
function svGames() { // thanks for the survey, and the games of the fallen city from here
  // the thanks shows for a moment, then the leaf closes on the end page: the games came before the survey, not after it
  setTimeout(() => { if ($('#survey').hidden || !SV.sent) return; $('#survey').hidden = true; }, 1800);
}
function statSend(force) {
  if (!force && !ST.dirty) return; ST.dirty = false; ST.sent = Date.now();
  const body = { sid: ST.sid, lang: LANG, device: COARSE ? 'touch' : 'desktop', stage: ST.ms, day: ST.md, fear: G.fear ? G.fear.id : '', ended: G.ended ? 1 : 0, sec: Math.round((Date.now() - ST.t0) / 1000), clicks: ST.c, acts: ST.i, note: G.note || '', comment: SV.sent ? $('#svC').value : '', easy: AUTO.easy ? 1 : 0, race: ST.race || null };
  const data = JSON.stringify(body);
  try { if (navigator.sendBeacon && navigator.sendBeacon('/api/stats', new Blob([data], { type: 'application/json' }))) return; } catch (_) {}
  fetch('/api/stats', { method: 'POST', headers: { 'content-type': 'application/json' }, body: data, keepalive: true }).catch(() => {});
}
setInterval(() => {
  if (G.stage > ST.ms) { ST.ms = G.stage; ST.dirty = true; } if (G.day > ST.md) { ST.md = G.day; ST.dirty = true; }
  if (G.ended && !ST.end) { ST.end = 1; statSend(true); return; }
  if (Date.now() - ST.sent > 40000 && document.visibilityState === 'visible') statSend();
}, 3000);
setTimeout(() => statSend(true), 4000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') statSend(true); });
addEventListener('pagehide', () => statSend(true));
