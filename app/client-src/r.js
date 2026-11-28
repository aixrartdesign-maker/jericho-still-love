// ── the race of faith: a one-minute run from a door in the fallen city (Hebrews 12:1–2) ──
// No lives and no game over: a fall is met by a companion's hand (Proverbs 24:16). The burdens you carry are laid down at the
// cairns by the road (Joshua 4), you gather the produce of the land (Joshua 5:11–12, Deuteronomy 8:8), and the last stretch
// runs into the sunrise faster, not slower (Isaiah 40:31).
const RUNSTR = {
  ko: { title: '믿음의 경주', verse: '“인내로써 우리 앞에 당한 경주를 경주하며\n믿음의 주요 또 온전하게 하시는 이인 예수를 바라보자”', ref: '히브리서 12:1–2', howT: '좌우로 밀어 길을 바꾸고, 눌러서 뛰어넘으세요', howK: '← → 길 바꾸기 · 스페이스 뛰기', start: '달리기 시작', back: '돌아가기', again: '다시 달리기', left: '남은 길', drop: '무거운 짐을 내려놓았습니다', fell: (n) => `${n}이(가) 손을 내밀어 일으켜 줍니다`, line: { priest: '괜찮아요. 함께 갑시다.', woman: '넘어져도 괜찮아요. 일어나요.', elder: '천천히, 다시 가면 됩니다.' }, horn: '나팔 소리 — 길이 열립니다', done: '해가 떠오릅니다', burdens: '내려놓은 짐', ran: '함께 달린 사람', fruit: '거둔 열매', nobody: '홀로 끝까지', names: { priest: '제사장', woman: '여인', elder: '노인' }, door: '문 안에서 빛이 새어 나옵니다' },
  en: { title: 'The Race of Faith', verse: '“Let us run with endurance the race that is set before us,\nlooking unto Jesus, the author and finisher of our faith”', ref: 'Hebrews 12:1–2', howT: 'Swipe to change path, tap to leap', howK: '← → change path · Space leap', start: 'Start running', back: 'Go back', again: 'Run again', left: 'To go', drop: 'You laid a burden down', fell: (n) => `The ${n} reaches out a hand and lifts you up`, line: { priest: 'It is all right. We go together.', woman: 'You fell — that is all right. Get up.', elder: 'Slowly now. Just go on again.' }, horn: 'The horn sounds — the way opens', done: 'The sun is rising', burdens: 'Burdens laid down', ran: 'Ran with you', fruit: 'Fruit gathered', nobody: 'Alone to the end', names: { priest: 'priest', woman: 'woman', elder: 'elder' }, door: 'Light spills from the doorway' },
};
const RS = RUNSTR[LANG] || RUNSTR.en;
const RUN = { on: false, scene: null, built: false, LEN: 520, lanes: [-1.9, 0, 1.9] };
const RUN_DOORS = [1, 6]; // the houses whose doors open onto the road
function runDoor(p) { const H = HOUSE_H * p[3], c = Math.cos(p[2]), s = Math.sin(p[2]), lx = 0.265 * H, hz = 0.51 * H; return { H, c, s, lx, hz, at: (x, z) => [p[0] + x * c + z * s, p[1] - x * s + z * c] }; }
function runBuild() {
  if (RUN.built) return; RUN.built = true;
  const S = (RUN.scene = new THREE.Scene()); S.background = new THREE.Color(0x6f7f9a); S.fog = new THREE.Fog(0x6f7f9a, 26, 150);
  RUN.hemi = new THREE.HemisphereLight(0xdfe6f0, 0x8a6f4c, 0.9); S.add(RUN.hemi);
  RUN.sun = new THREE.DirectionalLight(0xffe2b0, 1.2); RUN.sun.position.set(-20, 30, -60); S.add(RUN.sun); S.add(RUN.sun.target);
  const L = RUN.LEN + 200, sand = tex('sand', [28, 160]), ground = new THREE.Mesh(new THREE.PlaneGeometry(160, L).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: sand, color: 0xe2cfa8, roughness: 1 }));
  ground.position.set(0, 0, -L / 2 + 60); S.add(ground);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(6.6, L).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: tex('path', [2, 150]), color: 0xf3e2c0, roughness: 1 }));
  path.position.set(0, 0.02, -L / 2 + 60); S.add(path);
  const rnd = (() => { let a = 1234567; return () => ((a = (a * 16807) % 2147483647) / 2147483647); })();
  const side = (im, n, x0, x1, sc0, sc1, y = 0) => { if (!im) return; const m = new THREE.InstancedMesh(im.geometry, im.material, n), d = new THREE.Object3D(); for (let i = 0; i < n; i++) { const sg = rnd() < 0.5 ? -1 : 1; d.position.set(sg * (x0 + rnd() * (x1 - x0)), y, 40 - rnd() * (RUN.LEN + 120)); d.rotation.set(0, rnd() * TAU, 0); d.scale.setScalar(sc0 + rnd() * (sc1 - sc0)); d.updateMatrix(); m.setMatrixAt(i, d.matrix); } m.castShadow = false; S.add(m); };
  side(M.palm, 46, 7, 34, 0.8, 1.3, -1.1); side(M.acacia, 34, 8, 40, 0.7, 1.2); side(M.rock, 60, 4.6, 30, 0.4, 1.4, -0.15);
  { // the barley of Gilgal, ripe at Passover (Joshua 5:10–12): golden tufts beside the middle stretch
    const g = new THREE.ConeGeometry(0.22, 0.95, 5); g.translate(0, 0.47, 0); const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: 0xd9b25e, roughness: 1 }), 900), d = new THREE.Object3D();
    for (let i = 0; i < 900; i++) { const sg = rnd() < 0.5 ? -1 : 1; d.position.set(sg * (3.8 + rnd() * 26), 0, -150 - rnd() * 200); d.rotation.set((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3); d.scale.setScalar(0.7 + rnd() * 0.7); d.updateMatrix(); m.setMatrixAt(i, d.matrix); m.setColorAt(i, new THREE.Color().setHSL(0.11 + rnd() * 0.02, 0.55, 0.5 + rnd() * 0.12)); }
    S.add(m);
  }
  RUN.sunDisc = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,246,220,1)'); g.addColorStop(0.25, 'rgba(255,220,150,.9)'); g.addColorStop(1, 'rgba(255,190,110,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }), transparent: true, depthWrite: false, fog: false }));
  RUN.sunDisc.scale.set(60, 60, 1); S.add(RUN.sunDisc);
  RUN.icons = {};
  const draw = { // the produce of the land and the horn, drawn as small round tokens
    barley: (c) => { c.strokeStyle = '#b8892c'; c.lineWidth = 5; c.beginPath(); c.moveTo(64, 112); c.lineTo(64, 30); c.stroke(); c.fillStyle = '#e8c160'; for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { c.beginPath(); c.ellipse(64 + s * 11, 36 + i * 10, 9, 5, s * 0.6, 0, TAU); c.fill(); } },
    fig: (c) => { c.fillStyle = '#6b3a5a'; c.beginPath(); c.moveTo(64, 26); c.bezierCurveTo(98, 50, 104, 104, 64, 106); c.bezierCurveTo(24, 104, 30, 50, 64, 26); c.fill(); c.fillStyle = '#8c5876'; c.beginPath(); c.ellipse(52, 70, 10, 20, 0.3, 0, TAU); c.fill(); },
    pomegranate: (c) => { c.fillStyle = '#b8322a'; c.beginPath(); c.arc(64, 70, 36, 0, TAU); c.fill(); c.fillStyle = '#8f2119'; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(50 + i * 7, 38); c.lineTo(53 + i * 7, 24); c.lineTo(57 + i * 7, 38); c.fill(); } c.fillStyle = 'rgba(255,220,200,.35)'; c.beginPath(); c.ellipse(52, 58, 10, 7, -0.5, 0, TAU); c.fill(); },
    date: (c) => { c.fillStyle = '#7a4520'; for (const [x, y] of [[48, 52], [70, 46], [58, 74], [80, 70], [66, 96]]) { c.beginPath(); c.ellipse(x, y, 11, 17, 0.2, 0, TAU); c.fill(); } },
    horn: (c) => { c.strokeStyle = '#e9d8b0'; c.lineCap = 'round'; c.lineWidth = 18; c.beginPath(); c.moveTo(26, 96); c.quadraticCurveTo(70, 96, 96, 34); c.stroke(); c.strokeStyle = '#a8865a'; c.lineWidth = 7; c.beginPath(); c.moveTo(30, 96); c.quadraticCurveTo(70, 92, 94, 38); c.stroke(); },
  };
  for (const k in draw) RUN.icons[k] = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 20, 64, 64, 64); g.addColorStop(0, 'rgba(255,244,214,.95)'); g.addColorStop(0.7, 'rgba(255,236,190,.55)'); g.addColorStop(1, 'rgba(255,230,180,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); draw[k](c); });
  RUN.ui = document.createElement('div'); RUN.ui.id = 'runHud'; RUN.ui.innerHTML = '<div class="rb"></div><div class="rl"></div><div class="rf"></div><div class="rm"></div>'; document.body.append(RUN.ui);
  RUN.panel = document.createElement('div'); RUN.panel.id = 'runPanel'; RUN.panel.className = 'modal'; RUN.panel.hidden = true; RUN.panel.innerHTML = '<div class="panel"></div>'; document.body.append(RUN.panel);
  addEventListener('keydown', (e) => { if (!RUN.on) return; e.stopImmediatePropagation(); if (RUN.mode !== 'go') return; if (e.code === 'ArrowLeft' || e.code === 'KeyA') runLane(-1); else if (e.code === 'ArrowRight' || e.code === 'KeyD') runLane(1); else if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') { runJump(); e.preventDefault(); } }, true);
  addEventListener('keyup', (e) => { if (RUN.on) e.stopImmediatePropagation(); }, true);
  addEventListener('pointerdown', (e) => { if (!RUN.on || e.target.closest('#runPanel')) return; e.stopImmediatePropagation(); RUN.px = e.clientX; RUN.py = e.clientY; RUN.pt = performance.now(); RUN.swiped = false; }, true);
  addEventListener('pointermove', (e) => { if (!RUN.on || RUN.px == null || RUN.mode !== 'go') return; e.stopImmediatePropagation(); const dx = e.clientX - RUN.px; if (!RUN.swiped && Math.abs(dx) > 34) { RUN.swiped = true; runLane(dx > 0 ? 1 : -1); } }, true);
  addEventListener('pointerup', (e) => { if (!RUN.on || e.target.closest('#runPanel')) return; e.stopImmediatePropagation(); if (RUN.mode === 'go' && !RUN.swiped && RUN.px != null) runJump(); RUN.px = null; }, true);
}
function runCourse() { // the same road for everyone: stones to leap, thorns and a crossing flock to step round, fruit, three cairns and the horn
  for (const o of RUN.objs || []) RUN.scene.remove(o.m); RUN.objs = [];
  const add = (type, lane, z) => {
    let m;
    if (type === 'stone') { m = new THREE.Mesh(M.rock ? M.rock.geometry : new THREE.DodecahedronGeometry(0.5), M.rock ? M.rock.material : new THREE.MeshStandardMaterial({ color: 0x9a8a72 })); m.scale.set(0.42, 0.36, 0.42); }
    else if (type === 'thorn') { m = new THREE.Mesh(M.acacia ? M.acacia.geometry : new THREE.ConeGeometry(0.6, 1.4, 6), M.acacia ? M.acacia.material : new THREE.MeshStandardMaterial({ color: 0x6c6a3a })); m.scale.set(0.36, 0.24, 0.36); }
    else if (type === 'sheep') { m = new THREE.Mesh(M.sheep ? M.sheep.geometry : new THREE.BoxGeometry(0.6, 0.7, 1), M.sheep ? M.sheep.material : new THREE.MeshStandardMaterial({ color: 0xeeeeee })); m.scale.setScalar(1.05); }
    else if (type === 'cairn') { m = new THREE.Mesh(M.cairn ? M.cairn.geometry : new THREE.ConeGeometry(0.8, 1.2, 7), M.cairn ? M.cairn.material : new THREE.MeshStandardMaterial({ color: 0x9a8f80 })); m.scale.setScalar(0.85); }
    else { m = new THREE.Sprite(new THREE.SpriteMaterial({ map: RUN.icons[type], transparent: true, depthWrite: false })); m.scale.setScalar(type === 'horn' ? 1.3 : 0.95); }
    const x = type === 'cairn' ? 4.3 * (lane < 1 ? -1 : 1) : RUN.lanes[lane];
    m.position.set(x, type === 'stone' ? -0.05 : type === 'sheep' ? 0 : type === 'thorn' || type === 'cairn' ? 0 : 1.05, z); if (m.isMesh) m.rotation.y = (z * 7.3) % TAU;
    RUN.scene.add(m); RUN.objs.push({ type, lane, z, x, m, done: false, ph: (z * 3.1) % TAU });
  };
  const fruit = ['barley', 'fig', 'pomegranate', 'date'];
  let z = -26, i = 0;
  while (z > -RUN.LEN + 20) {
    const sec = -z < 170 ? 0 : -z < 350 ? 1 : 2, gap = sec === 0 ? 17 : sec === 1 ? 13 : 15, k = i % 7, lane = (i * 5 + Math.floor(i / 3)) % 3;
    if (sec === 1 && k === 3) { add('sheep', lane, z); add('sheep', (lane + 1) % 3, z - 1.4); }
    else if (k === 1 || k === 4 || k === 6) add('stone', lane, z);
    else if (k === 2 || k === 5) add('thorn', lane, z);
    else add('stone', lane, z);
    for (let f = 0; f < 3; f++) add(fruit[(i + f) % 4], (lane + 1 + (i % 2)) % 3, z - 4 - f * 2.2);
    z -= gap; i++;
  }
  for (const cz of [-120, -280, -430]) add('cairn', (cz / -10) % 2 ? 0 : 2, cz);
  add('horn', 1, -395);
  RUN.objs.sort((a, b) => b.z - a.z);
}
function runHud() {
  const u = RUN.ui; u.querySelector('.rb').innerHTML = [0, 1, 2].map((i) => `<i class="${i < RUN.burden ? 'on' : ''}"></i>`).join('');
  u.querySelector('.rl').textContent = `${RS.left} ${Math.max(0, Math.round(RUN.LEN + RUN.z))} m`; u.querySelector('.rf').textContent = RUN.fruit ? `${RS.fruit} ${RUN.fruit}` : '';
}
function runToast(t, sec = 2.4) { const m = RUN.ui.querySelector('.rm'); m.textContent = t; m.classList.add('on'); clearTimeout(RUN.tt); RUN.tt = setTimeout(() => m.classList.remove('on'), sec * 1000); }
function runPanel(html, buttons) {
  const p = RUN.panel.querySelector('.panel'); p.innerHTML = html; const row = document.createElement('div'); row.className = 'row';
  for (const [label, fn, ghost] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small' + (ghost ? ' ghost' : ''); b.textContent = label; b.addEventListener('click', fn); row.append(b); }
  p.append(row); RUN.panel.hidden = false;
}
function runEnter(door) { // through the doorway: the intro card, every time
  runBuild(); RUN.on = true; RUN.door = door; RUN.mode = 'intro'; G.phase = 'run'; dropInput(); if (AUTO.on) setAuto(false, true); stat('런게임 입장');
  document.body.classList.add('running'); RUN.ui.hidden = true; runReset(); runCamera(0);
  runPanel(`<small class="rcap">${RS.ref}</small><h2>${RS.title}</h2><p class="rverse">${RS.verse.replace('\n', '<br>')}</p><p>${COARSE ? RS.howT : RS.howK}</p>`, [[RS.back, runExit, true], [RS.start, runGo]]);
}
function runReset() {
  RUN.scene.add(hero); for (const c of COMP) if (c.holder) { RUN.scene.add(c.holder); c.holder.visible = false; c.run = false; }
  Object.assign(RUN, { z: 6, x: 0, lane: 1, jh: 0, jv: 0, sp: 0, burden: 3, fruit: 0, falls: 0, fallT: 0, safe: 0, helpers: [], t: 0, hornT: 0, endT: 0 });
  runCourse(); runHud(); P.jh = 0; P.jv = 0; HERO.kneelGoal = 0; hero.rotation.set(0, Math.PI, 0); hero.position.set(0, 0, RUN.z);
}
function runGo() { RUN.panel.hidden = true; RUN.ui.hidden = false; RUN.mode = 'go'; stat('런게임 시작'); play('chime', 0.4); }
function runLane(d) { if (RUN.fallT > 0) return; const l = clamp(RUN.lane + d, 0, 2); if (l !== RUN.lane) { RUN.lane = l; buzz(6); } }
function runJump() { if (RUN.fallT > 0 || RUN.jh > 0.02) return; RUN.jv = 6.2; buzz(10); }
function runJoin(role) { const c = COMP.find((q) => q.role === role); if (!c || c.run) return; c.run = true; c.holder.visible = true; c.rx = RUN.x + (RUN.helpers.length % 2 ? 1.5 : -1.5); c.rz = RUN.z + 1.2; RUN.helpers.push(role); }
function runUpdate(dt) {
  G.now += dt; for (let i = timers.length - 1; i >= 0; i--) if (timers[i].t <= G.now) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  const go = RUN.mode === 'go', end = RUN.mode === 'end';
  if (go) {
    RUN.t += dt; RUN.safe = Math.max(0, RUN.safe - dt);
    const sec = -RUN.z < 170 ? 0 : -RUN.z < 350 ? 1 : 2, want = RUN.fallT > 0 ? 0 : 7.2 + (3 - RUN.burden) * 0.75 + (sec === 2 ? 1.3 : 0);
    RUN.sp = damp(RUN.sp, want, RUN.fallT > 0 ? 9 : 2.2, dt); RUN.z -= RUN.sp * dt;
    if (RUN.fallT > 0) { RUN.fallT -= dt; if (RUN.fallT < 0.9) HERO.kneelGoal = 0; }
    if (RUN.jv || RUN.jh > 0) { RUN.jv -= 16 * dt; RUN.jh += RUN.jv * dt; if (RUN.jh <= 0) { RUN.jh = 0; RUN.jv = 0; } }
    for (const o of RUN.objs) {
      if (o.done || o.z < RUN.z - 3) continue; if (o.z > RUN.z + 2) { o.done = true; continue; }
      const dz = Math.abs(o.z - RUN.z), same = Math.abs(o.x - RUN.x) < 0.85;
      if (o.type === 'cairn') { if (o.z >= RUN.z) { o.done = true; if (RUN.burden > 0) { RUN.burden--; runToast(RS.drop); play('chime', 0.55); stat('런게임 짐 내려놓음'); } } continue; }
      if (dz > 0.8 || !same) continue;
      if (['barley', 'fig', 'pomegranate', 'date'].includes(o.type)) { o.done = true; o.m.visible = false; RUN.fruit++; play('chime', 0.12); continue; }
      if (o.type === 'horn') { o.done = true; o.m.visible = false; RUN.hornT = 4; runToast(RS.horn, 3); play('shofar', 0.8); stat('런게임 나팔'); for (const q of RUN.objs) if (!q.done && q.z < RUN.z && q.z > RUN.z - 48 && ['stone', 'thorn', 'sheep'].includes(q.type)) { q.done = true; q.m.visible = false; } continue; }
      if (o.type === 'stone' && RUN.jh > 0.45) continue;
      if (RUN.safe > 0 || RUN.fallT > 0) continue;
      o.done = true; RUN.falls++; RUN.fallT = 1.7; RUN.safe = 3; HERO.kneelGoal = HERO.kneelT; buzz([30, 30, 80]); stat('런게임 넘어짐');
      const role = ['priest', 'woman', 'elder'][(RUN.falls - 1) % 3]; runJoin(role); runToast(RS.fell(RS.names[role]) + ' — “' + RS.line[role] + '”', 3.2);
    }
    if (sec === 2) for (const r of ['priest', 'woman', 'elder']) runJoin(r); // the last stretch: everyone runs together
    if (RUN.z < -RUN.LEN) { RUN.mode = 'end'; RUN.endT = 0; runToast(RS.done, 3); play('shofar', 0.6); stat('런게임 완주'); later(2.6, runResult); }
    runHud();
  } else if (end) { RUN.endT += dt; RUN.sp = damp(RUN.sp, 0, 1.6, dt); RUN.z -= RUN.sp * dt; }
  RUN.x = damp(RUN.x, RUN.lanes[RUN.lane], 11, dt);
  P.jh = RUN.jh; P.jv = RUN.jv; P.heading = Math.PI;
  P.state = RUN.fallT > 0 ? 'Kneel' : RUN.jh > 0.02 ? 'Jump' : RUN.sp > 0.6 ? 'Run' : 'Idle'; G.kneel = RUN.fallT > 0;
  heroAnim(dt); hero.position.set(RUN.x, RUN.jh, RUN.z); hero.rotation.set(0, Math.PI + (RUN.lanes[RUN.lane] - RUN.x) * -0.12, 0);
  for (const c of COMP) { // companions who joined run beside you
    if (!c.run) continue; const side = RUN.helpers.indexOf(c.role), tx = [-2.6, 2.6, RUN.x < 0 ? 2.9 : -2.9][side % 3], tz = RUN.z + [-0.4, 0.3, -1.6][side % 3];
    c.rx = damp(c.rx, tx, 3, dt); c.rz = damp(c.rz, tz, 4, dt); c.holder.position.set(c.rx, 0, c.rz); c.holder.rotation.y = Math.PI;
    const want = RUN.sp > 0.6 ? (c.act.Run ? 'Run' : 'Walk') : 'Idle'; for (const k in c.act) { c.w[k] = damp(c.w[k] || 0, k === want ? 1 : 0, 7, dt); c.act[k].setEffectiveWeight(c.w[k]); } if (c.act.Walk) c.act.Walk.timeScale = c.stride * 1.6; c.mixer.update(dt);
  }
  for (const o of RUN.objs) { if (o.m.isSprite && !o.done) o.m.position.y = 1.05 + Math.sin(G.now * 3 + o.ph) * 0.12; if (o.type === 'sheep' && !o.done && o.z > RUN.z - 30) { o.x += Math.sin(G.now * 0.9 + o.ph) * 0.6 * dt; o.m.position.x = o.x; } }
  runCamera(dt);
}
function runCamera(dt) {
  const k = clamp(-RUN.z / RUN.LEN, 0, 1), S = RUN.scene, A = new THREE.Color(0x6f7f9a), B = new THREE.Color(0xe7b77a), C2 = new THREE.Color(0xf6cf96);
  const col = k < 0.5 ? A.lerp(B, k / 0.5) : B.lerp(C2, (k - 0.5) / 0.5); S.background.copy(col); S.fog.color.copy(col);
  RUN.sun.intensity = 0.7 + k * 1.3; RUN.hemi.intensity = 0.75 + k * 0.5; RUN.sun.position.set(-10, 6 + k * 30, RUN.z - 80); RUN.sun.target.position.set(0, 0, RUN.z);
  RUN.sunDisc.position.set(-6, 2 + k * 26, RUN.z - 140); RUN.sunDisc.material.opacity = 0.35 + k * 0.65;
  const fov = 58; if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
  camera.position.set(RUN.x * 0.55, 3.0 + RUN.jh * 0.3, RUN.z + 6.4); camera.lookAt(RUN.x * 0.8, 1.2, RUN.z - 7);
}
function runResult() {
  RUN.ui.hidden = true; const names = RUN.helpers.map((r) => RS.names[r]).join(' · ') || RS.nobody;
  runPanel(`<small class="rcap">${RS.ref}</small><h2>${RS.title}</h2><div class="rres"><span>${RS.burdens}</span><b>${3 - RUN.burden} / 3</b><span>${RS.ran}</span><b>${names}</b><span>${RS.fruit}</span><b>${RUN.fruit}</b></div><p class="rverse">${RS.verse.replace('\n', '<br>')}</p>`, [[RS.back, runExit, true], [RS.again, () => { runReset(); runGo(); }]]);
}
function runExit() { // back out of the same door, into the ruins
  RUN.panel.hidden = true; RUN.ui.hidden = true; RUN.on = false; RUN.mode = null; document.body.classList.remove('running'); G.kneel = false; HERO.kneelGoal = 0; P.jh = 0; P.jv = 0;
  scene.add(hero); for (const c of COMP) if (c.holder) { scene.add(c.holder); c.holder.visible = c.on; c.run = false; }
  const d = runDoor(RUN.door), [x, z] = d.at(d.lx, d.hz + 1.7); P.x = x; P.z = z; P.y = groundY(x, z); P.heading = RUN.door[2]; CAM.yaw = RUN.door[2] + Math.PI; CAM.pitch = 0.3;
  RUN.armed = false; G.phase = 'play'; camera.fov = 58; camera.updateProjectionMatrix();
}
const RUN_GLOW = [];
function runDoors() { // after the fall: a soft light inside two doorways; walk in to run
  if (!G.collapsed || G.phase !== 'play' || RUN.on || G.stage < 5) { RUN_GLOW.forEach((s) => { s.visible = false; }); return; }
  const spots = WORLD.houseSpots || [];
  if (!RUN_GLOW.length) RUN_DOORS.forEach((k) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(64, 128, (c) => { const g = c.createLinearGradient(0, 128, 0, 0); g.addColorStop(0, 'rgba(255,226,160,.85)'); g.addColorStop(1, 'rgba(255,226,160,0)'); c.fillStyle = g; c.fillRect(8, 0, 48, 128); }), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); s.scale.set(1.1, 2.2, 1); scene.add(s); RUN_GLOW.push(s); });
  let inZone = null;
  RUN_DOORS.forEach((k, i) => {
    const p = spots[k], s = RUN_GLOW[i]; if (!p) return; const d = runDoor(p), [x, z] = d.at(d.lx, d.hz - 0.35); s.position.set(x, groundY(x, z) + 1.1, z); s.visible = true; s.material.opacity = 0.55 + Math.sin(G.now * 2) * 0.2;
    const dx = P.x - p[0], dz = P.z - p[1], lx = dx * d.c - dz * d.s, lz = dx * d.s + dz * d.c; if (Math.abs(lx - d.lx) < 0.75 && lz > d.hz - 1.3 && lz < d.hz - 0.1) inZone = p;
  });
  if (!inZone) RUN.armed = true; else if (RUN.armed !== false) runEnter(inZone);
}
