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
    const s1 = stool(0.68, 0.5, 0.4); if (rh) { s1.taken = true; home.fatherSeat = s1; stool(-0.82, 0.78, -0.5); }
    // baskets for the produce, and a tall water jar by the door
    for (const [bx, bz] of [[-1.85, 0.95], [1.8, 0.3]]) { const b = homeLathe([[0, 0], [0.17, 0.01], [0.23, 0.08], [0.25, 0.15], [0.235, 0.16]], 12); b.computeVertexNormals(); at(b, bx, 0.0, bz, BASK); at(new THREE.TorusGeometry(0.245, 0.018, 5, 16).rotateX(Math.PI / 2), bx, 0.155, bz, 0x8a7246); }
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
    const n = 3 + (k % 2), on = [[0.05, -1.45], [0.62, -1.45], [-1.85, 0.95], [1.8, 0.3]];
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
