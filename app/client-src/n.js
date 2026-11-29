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
