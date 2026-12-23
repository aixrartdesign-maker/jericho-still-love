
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
      if (m > 0 && G.phase === 'play') { if (AUTO.sx == null || Math.hypot(P.x - AUTO.sx, P.z - AUTO.sz) > 0.7) { AUTO.sx = P.x; AUTO.sz = P.z; AUTO.st = G.now; } else if (G.now - AUTO.st > 1.5 && !(AUTO.dodge > G.now)) { AUTO.side = -(AUTO.side || -1); AUTO.dodge = G.now + 1.4 + (AUTO.tries = (AUTO.tries || 0) + 1) % 3 * 0.6; AUTO.st = G.now; }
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
  if (G.stage >= 5 && !G.ended) { const r = document.createElement('div'); r.className = 'opt'; const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small'; b.style.width = '100%'; b.textContent = gamesLabel(); b.addEventListener('click', () => { togglePause(); gamesPick(); }); r.append(b); box.append(r); } /* the games from the menu too, wherever one is in the city */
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
  window.__g = { AUTOWAIT, autoWaitTick, CIT, startCollapse, closeWrite, atCairn, COL, mgEnter, CLB, HXP, groundY, constrain, gamesPick, togglePause, HOME, hitHome, homeBuild, openCity, sitUpdate, SND, LOOPS, cue, audioOK, audioRebuild, hush, runJump, runUpdate, runCamera, PLAQ, housePlaques, SIT, WET, hitTentSit, hitPalm, sitBegin, ANIMALS: typeof ANIMALS !== 'undefined' ? ANIMALS : null, HOST, mgAsk, MGT, hitPortal, RUN_GLOW, update, heroAnim, MG, mgEnter, walkToPalm, DATES, hero, seatPose, RUN, runEnter, runExit, runGo, startCollapse, endIntro, RIDE, rideStart, inTent, PROC, drawCard, updateProcession, showProcession, inHouse, COL, atCairn, G, P, CAM, AUTO, HERO, COMP, W, SET, QL, FEARS, WORLD, CFG, begin, pickFear, pressAction, startCollapse, fastCollapse, closeWrite, goOn, jumpToLight, hitLight, renderer, camera, beacon, M, ANIMALS, FLOCK };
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
  if ($('#svGames')) return; const b = document.createElement('button'); b.id = 'svGames'; b.type = 'button'; b.className = 'btn small'; b.style.cssText = 'width:100%;margin-top:12px'; b.textContent = gamesLabel();
  b.addEventListener('click', () => { $('#survey').hidden = true; $('#end').classList.remove('on'); $('#end').hidden = true; $('#fade').classList.remove('on'); $('#hud').hidden = false; G.frozen = false; G.phase = 'play'; stat('설문 후 미니게임'); gamesPick(); });
  $('#svDone').after(b);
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
