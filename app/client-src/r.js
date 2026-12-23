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
  if (!inZone) RUN.armed = true; else if (RUN.armed !== false) runEnter(inZone);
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
