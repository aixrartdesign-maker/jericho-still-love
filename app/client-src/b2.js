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
  DUST.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 10, map, transparent: true, opacity: 0, depthWrite: false, color: 0xd6c7a4, sizeAttenuation: true }));
  DUST.pts.frustumCulled = false; DUST.pts.visible = false; DUST.pts.renderOrder = 6; scene.add(DUST.pts);
  DUST.wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 72), new THREE.MeshBasicMaterial({ color: 0xe8d9b4, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  DUST.wave.rotation.x = -Math.PI / 2; DUST.wave.position.set(CFG.cx, 1.25, CFG.cz); DUST.wave.visible = false; scene.add(DUST.wave);
}
const GD = { n: 110, on: false, t: 0, list: [] }; // dust that rolls out along the ground from the foot of the falling wall
{
  const map = canvasTex(128, 128, (c) => { for (let i = 0; i < 7; i++) { const x = 34 + Math.random() * 60, y = 40 + Math.random() * 50, r = 26 + Math.random() * 30, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.55)'); g.addColorStop(0.6, 'rgba(255,255,255,.18)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); } });
  for (let i = 0; i < GD.n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: 0xcdb892, transparent: true, opacity: 0, depthWrite: false, fog: true })); s.visible = false; s.renderOrder = 5; scene.add(s); GD.list.push({ s, a: 0, r: 0, v: 0, y: 0, k: 0, d: 0, rot: 0 }); }
}
function startGroundDust() {
  GD.list.forEach((q, i) => { q.a = (i / GD.n) * TAU + (R() - 0.5) * 0.12; q.r = CFG.wallR + (R() - 0.3) * 3; q.v = 3.5 + R() * 5.5; q.y = 0.3 + R() * 0.9; q.k = 2.6 + R() * 2.4; q.d = R() * 1.6; q.rot = (R() - 0.5) * 0.4; q.s.material.rotation = R() * TAU; q.s.visible = true; q.s.material.opacity = 0; });
  GD.on = true; GD.t = 0;
}
function updateGroundDust(dt) {
  if (!GD.on) return; GD.t += dt; let live = false;
  for (const q of GD.list) {
    const t = GD.t - q.d; if (t < 0) { live = true; continue; }
    q.v *= Math.exp(-0.55 * dt); q.r += q.v * dt; const x = CFG.cx + Math.sin(q.a) * q.r, z = CFG.cz + Math.cos(q.a) * q.r, size = q.k * (1 + t * 0.85);
    q.s.position.set(x, groundY(x, z) + q.y + size * 0.28 + t * 0.12, z); q.s.scale.set(size * 1.5, size, 1); q.s.material.rotation += q.rot * dt;
    const o = t < 0.6 ? t / 0.6 : Math.max(0, 1 - (t - 0.6) / 8.5); q.s.material.opacity = o * 0.62; if (o > 0) live = true; else q.s.visible = false;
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
