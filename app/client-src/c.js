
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
  g.setAttribute('position', new THREE.Float32BufferAttribute([-hw, 0, 0, hw, 0, 0, hw, h, 0, -hw, h, 0, 0, 0, -hw, 0, 0, hw, 0, h, hw, 0, h, -hw], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const mat = new THREE.MeshStandardMaterial({ map: tex(name, null, 'png'), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, metalness: 0 }); mat.color.setRGB(tint, tint, tint * 0.94);
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'); }; // both faces take the light from above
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
const BUSH_TINT = [[1, 1, 1], [0.86, 0.93, 0.74], [0.9, 0.9, 0.86], [1.06, 0.9, 0.76], [1.1, 1.06, 0.94], [0.78, 0.8, 0.66]]; // straw, olive, sage, rust, bleached, shade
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
  meshes.forEach((im, m) => {
    for (let i = 0; i < im.count; i++) {
      let x, z, guard = 0;
      do { const a = R2() * TAU, r = R2() < 0.55 ? CFG.wallR - 8 + R2() * (CFG.beaconR - CFG.wallR + 26) : 3 + R2() * 112; x = CFG.cx + Math.sin(a) * r; z = CFG.cz + Math.cos(a) * r; }
      while (guard++ < 30 && (Math.hypot(x, z - CFG.wz) > CFG.wr - 3 || groundY(x, z) < RIV.level + 0.15));
      const s = m === 0 ? 0.24 + R2() * R2() * 0.55 : 0.05 + Math.pow(R2(), 2.0) * 0.22;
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
  for (let x = -hx; x <= hx + 0.01; x += 0.3) { add(x, -hz); if (x < d0 || x > d1) add(x, hz); }
  for (let z = -hz; z <= hz + 0.01; z += 0.3) { add(-hx, z); add(hx, z); }
}
function inHouse(x, z) {
  for (const p of WORLD.houseSpots || []) { const H = HOUSE_H * p[3], dx = x - p[0], dz = z - p[1], c = Math.cos(p[2]), s = Math.sin(p[2]), lx = dx * c - dz * s, lz = dx * s + dz * c; if (Math.abs(lx) < 0.64 * H && Math.abs(lz) < 0.5 * H) return true; }
  return false;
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
      const w = WANDER[a.kind], sp = w[1] * Math.max(0, Math.sin(t * w[2] + a.ph) * 1.3 - 0.3); a.u = (a.u || 0) + dt * sp;
      const u = a.u + a.ph, r = w[0]; x += Math.sin(u) * r; z += Math.cos(u * 0.77 + 1.3) * r * 0.8;
      if (sp > 0.004) a.ry = lerpAngle(a.ry, Math.atan2(Math.cos(u) * r, -0.616 * Math.sin(u * 0.77 + 1.3) * r), 1 - Math.exp(-4 * dt));
      const v = a.px === undefined || dt <= 0 ? 0 : Math.hypot(x - a.px, z - a.pz) / dt, leg = GAIT[a.kind][0] * a.s * (a.kind === 'sheep' ? 0.7 : a.kind === 'goat' ? 0.9 : 1.6);
      a.amp = damp(a.amp || 0, clamp(v / 0.18, 0, 1), 5, dt); a.gp = (a.gp || 0) + dt * (v / Math.max(leg * 1.5, 0.05)) * TAU * 0.5 + dt * a.amp * 0.5;
      y = groundY(x, z) - 0.03 + Math.abs(Math.sin(a.gp)) * w[4] * a.amp;
      if (a.look > t) a.ry = lerpAngle(a.ry, Math.atan2(P.x - x, P.z - z), 1 - Math.exp(-3 * dt));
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
  for (const [im, D] of [[M.flower, FL], [M.rubble, RB]]) if (im) { for (let i = 0; i < D.n; i++) writeBloom(im, D, i, 0); im.instanceMatrix.needsUpdate = true; }
  const palms = spots(CFG.n.palms[0] - 6, 52, 112, 2.2, awayFromCamp).map(([x, z]) => { const ry = R() * TAU, s = 0.8 + R() * 0.5; return [x, z, ry, s, -1.25 * s, 0.9]; });
  for (const [x, z] of [[-11, 45.6], [13, 46], [-23, 70.6], [20, 71], [-37, 45], [35, 70.4]]) { const ry = R() * TAU, s = 0.85 + R() * 0.4; palms.unshift([x, z, ry, s, -1.25 * s, 0.9]); }
  put(M.palm, palms); palms.forEach((p) => COL.push({ x: p[0], z: p[1], r: 0.7 }));
  const ac = spots(CFG.n.acacia[0], 56, 114, 4, awayFromCamp).map(([x, z]) => [x, z, R() * TAU, 0.8 + R() * 0.5, -0.1]);
  put(M.acacia, ac); ac.forEach((p) => COL.push({ x: p[0], z: p[1], r: 0.8 }));
  const big = spots(24, 51, 116, 1.4).map(([x, z]) => { const ry = R() * TAU, s = 0.6 + R() * 1.1; return [x, z, ry, s, -0.2 * s, 1.0 * s]; });
  big.forEach((p) => COL.push({ x: p[0], z: p[1], r: 1.15 * p[3] }));
  const bedStones = []; for (let i = 0; i < 16; i++) { const s = 0.1 + R() * 0.17, sd = i % 2 ? 1 : -1; bedStones.push([sd * (1.9 + R() * 1.9), CFG.riverZ0 + 0.6 + R() * (CFG.riverZ1 - CFG.riverZ0 - 1.2), R() * TAU, s, -0.5 * s]); }
  const rocks = []; for (let i = 0; i < 24; i++) { if (bedStones[i]) rocks.push(bedStones[i]); rocks.push(big[i] || bedStones[0]); }
  put(M.rock, rocks);
  const tents = [[-13.5, 90, 0], [14.5, 95, 0], [-11.5, 103, 0], [17, 81.5, 0]].map(([x, z]) => [x, z, Math.atan2(-x, 84 - z) + (WORLD.tentYaw || 0), 1, -0.04, 3.2]);
  put(M.tent, tents); tents.forEach((p) => COL.push({ x: p[0], z: p[1], r: 3.5 }));
  const jars = [[5.4, 88.6], [-7.6, 95.5], [10.6, 100.5]].map(([x, z]) => [x, z, R() * TAU, 1, -0.03, 1.1]);
  put(M.jars, jars); jars.forEach((p) => COL.push({ x: p[0], z: p[1], r: 1.25 }));
  WORLD.campfire = { x: jars[0][0], z: jars[0][1], y: lowY(jars[0][0], jars[0][1], 1.1) };
  const houses = [[32, 14], [112, 15.5], [205, 21], [292, 20], [70, 21], [248, 15], [148, 22], [330, 23], [20, 25.5], [226, 26]].map(([deg, r]) => { const a = (deg * Math.PI) / 180; const hx = CFG.cx + Math.sin(a) * r, hz = CFG.cz + Math.cos(a) * r; R(); return [hx, hz, Math.atan2(CFG.cx - hx, CFG.cz - hz) + (R() - 0.5) * 0.5, 0.9 + R() * 0.3, -0.1]; });
  put(M.house, houses); WORLD.houseSpots = houses; if (M.house) M.house.visible = false;
  put(M.cairn, [[CFG.cx, CFG.cz, 0.4, 1, 0]]); if (M.cairn) M.cairn.visible = false;
  const grass = spots(CFG.n.grass[0] - 26, 50, 118, 0.3).map(([x, z]) => [x, z, R() * TAU, 0.7 + R() * 0.9, 0]);
  for (let i = 0; i < 26; i++) { const [x, z] = ring(CFG.keepOut + 0.6 + R() * 3.2); if (Math.abs(x - CFG.cx) > 6) grass.unshift([x, z, R() * TAU, 0.6 + R() * 0.6, 0]); }
  putBushes(M.grass, grass, 0);
  const reeds = []; for (let i = 0; i < CFG.n.reeds[0]; i++) { const s = i % 2 ? 1 : -1, north = i % 4 < 2; reeds.push([s * (4.9 + R() * R() * 80), north ? CFG.riverZ0 - 0.2 - R() * 1.2 : CFG.riverZ1 + 0.2 + R() * 1.2, R() * TAU, 0.8 + R() * 0.7, 0]); }
  put(M.reeds, reeds);
  putBushes(M.shrub, spots(CFG.n.shrub[0], 46, 116, 0.8).map(([x, z]) => [x, z, R2() * TAU, 0.6 + R2() * R2() * 1.3, 0]), 1);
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
    L.toeOut = cnt ? sum / cnt : 0; if (o.toe !== undefined && cnt) L.turn = clamp(L.toeOut - o.toe, 0, 0.62);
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
  const raw = walkPace(rig, root); rig.tune = tuneClip(walk, root, { stride: raw.step ? clamp((0.49 * height) / raw.step, 1, 1.45) : 1, narrow: 0.86, toe: 0.14, shoulder });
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
    let want = 'Idle';
    if (G.cheer && c.act.Cheer) want = 'Cheer';
    else if (c.talk > G.now) c.heading = lerpAngle(c.heading, Math.atan2(P.x - c.x, P.z - c.z), 1 - Math.exp(-6 * dt));
    else {
      trailPoint(c.lag, c.side, WP); const dx = WP.x - c.x, dz = WP.z - c.z, d = Math.hypot(dx, dz);
      if (d > 0.35) { const sp = Math.min(CFG.speed * (AX.run ? CFG.run * 1.1 : 1.2), d * 2.2 + 0.4); c.pace = sp / CFG.speed; const k = Math.min(1, (sp * dt) / d); c.x += dx * k; c.z += dz * k; c.heading = lerpAngle(c.heading, Math.atan2(dx, dz), 1 - Math.exp(-8 * dt)); want = c.pace > 1.6 && c.act.Run && c.runNat ? 'Run' : 'Walk'; if (want === 'Run') c.act.Run.timeScale = clamp(sp / c.runNat, 0.8, 2.3); }
      else if (G.stage === 4 || G.cheer) c.heading = lerpAngle(c.heading, Math.atan2(CFG.cx - c.x, CFG.cz - c.z), 1 - Math.exp(-3 * dt));
      else c.heading = lerpAngle(c.heading, Math.atan2(P.x - c.x, P.z - c.z), 1 - Math.exp(-1.5 * dt));
    }
    if (G.cheer) c.heading = lerpAngle(c.heading, Math.atan2(CFG.cx - c.x, CFG.cz - c.z), 1 - Math.exp(-3 * dt));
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
  const hx = -SUNDIR.x, hz = -SUNDIR.z, hl = Math.hypot(hx, hz) || 1, cot = Math.min(2.6, hl / Math.max(0.2, SUNDIR.y)), L = h * cot * k, r = Math.max(len, wid);
  shadowPut(SHD.halo, i, x + (hx / hl) * L * 0.45, z + (hz / hl) * L * 0.45, Math.atan2(hx, hz), wid * 1.35 * k, (r + L) * 1.05);
}
function initShadows() {
  SHD.tex = canvasTex(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 63); for (let k = 0; k <= 12; k++) { const r = k / 12; g.addColorStop(r, `rgba(255,255,255,${Math.pow(1 - r, 1.5).toFixed(3)})`); } c.fillStyle = g; c.fillRect(0, 0, 128, 128); });
  SHD.core = shadowLayer(320, 0.72, 2); SHD.halo = shadowLayer(320, QL.tier === 'high' ? 0.4 : 0.58, 1);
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
  if (HERO.body && HERO.body.visible) { const f = 1 / (1 + Math.max(0, P.jh || 0) * 0.8); shadowPair(i++, P.x, P.z, P.heading, 0.6, 0.46, 1.75, f); }
  SHD.core.count = SHD.halo.count = i; SHD.core.instanceMatrix.needsUpdate = true; SHD.halo.instanceMatrix.needsUpdate = true;
}

// ── the people of Israel around Jericho (Joshua 6): armed men ahead, seven priests with shofars,
// the ark on its bearers' shoulders, then the people and a rear guard. They walk the ring with you,
// stop when you stop, face the city at the gate, and pour in through the fallen walls.
const CROWD = { list: [], on: 0, D: 0, th: null, built: false };
function buildCrowd(g, src) { // g: the baked crowd model (two walking poses per body); src: { priest, woman, elder } gltfs for their materials
  if (!g) return;
  const geos = {}; g.scene.traverse((o) => { if (o.isMesh) geos[o.name] = o.geometry; });
  const matOf = (gl) => { let m = null; gl && gl.scene.traverse((o) => { if (o.isMesh && !m) m = o.material; }); m = m ? m.clone() : new THREE.MeshStandardMaterial({ color: 0xcdbb9e }); fixMat(m); return m; };
  const hi = QL.tier === 'high', L = CROWD.list, col = new THREE.Color();
  const add = (role, body, s, l, tint) => L.push({ role, body, s, l, tint, ph: R2() * 0.8, sw: (R2() - 0.5) * 0.25, h: 0.94 + R2() * 0.1 });
  const ROBE = [[0.86, 0.74, 0.58], [0.72, 0.58, 0.44], [0.62, 0.52, 0.42], [0.8, 0.66, 0.5], [0.58, 0.46, 0.36], [0.9, 0.84, 0.72], [0.66, 0.42, 0.34]];
  const ARMS = [[0.7, 0.42, 0.32], [0.62, 0.46, 0.34], [0.74, 0.5, 0.36]];
  const pick = (a) => a[(R2() * a.length) | 0];
  for (let r = 0; r < (hi ? 10 : 6); r++) for (let k = 0; k < 4; k++) add('arms', R2() < 0.5 ? 'elder' : 'priest', 36 - r * 1.35 + (R2() - 0.5) * 0.9, (k - 1.5) * 1.15 + (R2() - 0.5) * 0.5, pick(ARMS));
  for (let k = 0; k < 7; k++) add('horn', 'priest', 21 - k * 1.05 + (R2() - 0.5) * 0.5, (k % 3 - 1) * 0.9 + (R2() - 0.5) * 0.3, [1, 1, 1]);
  for (const [ds, dl] of [[0.95, -0.72], [0.95, 0.72], [-0.95, -0.72], [-0.95, 0.72]]) add('bearer', 'priest', 12.5 + ds, dl, [1, 1, 1]);
  for (const s of [7.5, 6.2, 4.9]) for (const l of [-2.6, 2.6]) add('people', pick(['woman', 'elder', 'priest']), s, l + (R2() - 0.5) * 0.4, pick(ROBE));
  const rows = hi ? 30 : 14;
  for (let r = 0; r < rows; r++) { const w = 4 + ((R2() * 3) | 0); for (let k = 0; k < w; k++) add('people', pick(['woman', 'woman', 'elder', 'priest']), -12.5 - r * 1.25 + (R2() - 0.5) * 1.1, (k - (w - 1) / 2) * (1.05 + R2() * 0.3) + Math.sin(r * 0.7) * 0.9 + (R2() - 0.5) * 0.6, pick(ROBE)); }
  for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) add('arms', R2() < 0.5 ? 'elder' : 'priest', -12.5 - rows * 1.25 - 1.6 - r * 1.35, (k - 1.5) * 1.05, pick(ARMS));
  CROWD.mesh = {};
  for (const body of ['priest', 'woman', 'elder']) {
    const mat = matOf(src[body]), n = L.filter((p) => p.body === body).length;
    for (const pose of [0, 1]) {
      const geo = geos[`${body}_${pose}`]; if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, mat, Math.max(1, n)); im.frustumCulled = false; im.castShadow = hi; im.receiveShadow = true; im.visible = false; scene.add(im);
      CROWD.mesh[`${body}_${pose}`] = im;
    }
  }
  const idx = { priest: 0, woman: 0, elder: 0 };
  for (const p of L) { p.i = idx[p.body]++; for (const pose of [0, 1]) { const im = CROWD.mesh[`${p.body}_${pose}`]; if (im) im.setColorAt(p.i, col.setRGB(p.tint[0], p.tint[1], p.tint[2])); } }
  for (const k in CROWD.mesh) if (CROWD.mesh[k].instanceColor) CROWD.mesh[k].instanceColor.needsUpdate = true;
  // what they carry: spears and wicker shields for the armed men, shofars for the seven, the ark for its bearers
  const arms = L.filter((p) => p.role === 'arms'), horns = L.filter((p) => p.role === 'horn');
  const spearG = new THREE.CylinderGeometry(0.022, 0.026, 2.5, 5); spearG.translate(0, 1.25, 0);
  const tip = new THREE.ConeGeometry(0.05, 0.22, 5); tip.translate(0, 2.6, 0);
  CROWD.spear = new THREE.InstancedMesh(mergeGeos([spearG, tip]), new THREE.MeshStandardMaterial({ color: 0x6b5236, roughness: 0.8 }), arms.length);
  const shG = new THREE.CylinderGeometry(0.36, 0.36, 0.06, 18); shG.rotateX(Math.PI / 2);
  CROWD.shield = new THREE.InstancedMesh(shG, new THREE.MeshStandardMaterial({ color: 0x9c7a4a, roughness: 0.95 }), arms.length);
  let hornG = null; if (src.shofar) src.shofar.scene.traverse((o) => { if (o.isMesh && !hornG) { hornG = o.geometry.clone(); o.updateMatrixWorld(true); hornG.applyMatrix4(o.matrixWorld); CROWD.hornMat = o.material; } });
  if (hornG) { hornG.computeBoundingBox(); const b = hornG.boundingBox, sz = b.getSize(new THREE.Vector3()), m = Math.max(sz.x, sz.y, sz.z); hornG.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2); hornG.scale(0.62 / m, 0.62 / m, 0.62 / m); }
  CROWD.horn = new THREE.InstancedMesh(hornG || new THREE.ConeGeometry(0.06, 0.6, 8).rotateX(Math.PI / 2), CROWD.hornMat || new THREE.MeshStandardMaterial({ color: 0xc89a5a }), horns.length);
  arms.forEach((p, i) => { p.k = i; }); horns.forEach((p, i) => { p.k = i; });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd8a743, metalness: 0.85, roughness: 0.32, emissive: 0x3a2604, emissiveIntensity: 0.4 });
  const ark = new THREE.Group(); const box = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.68, 1.15), gold); box.position.y = 0.34; ark.add(box);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.07, 1.23), gold); lid.position.y = 0.7; ark.add(lid);
  for (const x of [-0.42, 0.42]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 3.1, 6), gold); pole.rotation.x = Math.PI / 2; pole.position.set(x, 0.12, 0); ark.add(pole); }
  ark.traverse((o) => { if (o.isMesh) o.castShadow = true; }); ark.visible = false; scene.add(ark); CROWD.ark = ark;
  for (const im of [CROWD.spear, CROWD.shield, CROWD.horn]) { im.frustumCulled = false; im.castShadow = hi; im.visible = false; scene.add(im); }
  CROWD.built = true;
}
function mergeGeos(list) { const out = new THREE.BufferGeometry(), pos = [], nor = []; for (const g0 of list) { const g1 = g0.index ? g0.toNonIndexed() : g0; g1.computeVertexNormals(); pos.push(...g1.attributes.position.array); nor.push(...g1.attributes.normal.array); } out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return out; }
const CD = new THREE.Object3D(), CD2 = new THREE.Object3D();
function updateCrowd(dt) {
  if (!CROWD.built) return;
  const t = G.now, march = G.stage === 3 && G.phase !== 'title', gate = G.stage === 4, after = G.collapsed && G.stage <= 5;
  const want = march || gate || after ? 1 : 0, show = want > 0 || CROWD.on > 0.01;
  CROWD.on = want; for (const k in CROWD.mesh) CROWD.mesh[k].visible = show; for (const im of [CROWD.spear, CROWD.shield, CROWD.horn]) im.visible = show; CROWD.ark.visible = show;
  if (!show) { CROWD.th = null; return; }
  const dx = P.x - CFG.cx, dz = P.z - CFG.cz, th = Math.atan2(dx, dz), rp = clamp(Math.hypot(dx, dz), CFG.keepOut + 2.5, 58);
  if (CROWD.th === null) { CROWD.th = th; CROWD.r = rp; }
  if (march) { let d = th - CROWD.th; d = Math.atan2(Math.sin(d), Math.cos(d)); CROWD.th = th; if (d > 0) CROWD.D += d * rp; CROWD.r = damp(CROWD.r, rp, 1.5, dt); }
  const moving = march && P.moving, inward = after ? clamp((t - G.tCol - 2.5) / 14, 0, 1) : 0;
  for (const p of CROWD.list) {
    let r = CROWD.r + p.l, a = CROWD.th + p.s / CROWD.r;
    if (inward > 0) r -= smooth(clamp(inward * 1.25 - (p.s + 40) / 160, 0, 1)) * (r - (CFG.wallR - 8 - (p.l + 2) * 1.4));
    const x = CFG.cx + Math.sin(a) * r, z = CFG.cz + Math.cos(a) * r, y = groundY(x, z);
    const ph = (CROWD.D + p.s) / 0.62 + p.ph, step = moving || (inward > 0 && inward < 1);
    const pose = step ? (Math.floor(ph + (inward > 0 ? t * 1.6 : 0)) & 1) : 0;
    const hd = gate || (after && inward <= 0) ? Math.atan2(CFG.cx - x, CFG.cz - z) : inward > 0 ? Math.atan2(CFG.cx - x, CFG.cz - z) : a + Math.PI / 2;
    const bob = step ? Math.abs(Math.sin(ph * Math.PI)) * 0.04 : 0;
    CD.position.set(x, y + bob, z); CD.rotation.set(0, hd + p.sw * 0.3, 0); CD.scale.setScalar(p.h); CD.updateMatrix();
    for (const ps of [0, 1]) { const im = CROWD.mesh[`${p.body}_${ps}`]; if (!im) continue; if (ps === pose) im.setMatrixAt(p.i, CD.matrix); else { CD2.position.set(0, -80, 0); CD2.scale.setScalar(1e-4); CD2.updateMatrix(); im.setMatrixAt(p.i, CD2.matrix); } }
    const fx = Math.sin(hd), fz = Math.cos(hd), rx = Math.cos(hd), rz = -Math.sin(hd);
    if (p.role === 'arms') {
      CD2.position.set(x - rx * 0.32 + fx * 0.12, y + 0.05, z - rz * 0.32 + fz * 0.12); CD2.rotation.set(0.12, hd, 0); CD2.scale.setScalar(p.h); CD2.updateMatrix(); CROWD.spear.setMatrixAt(p.k, CD2.matrix);
      CD2.position.set(x + rx * 0.33 + fx * 0.05, y + 1.05 * p.h, z + rz * 0.33 + fz * 0.05); CD2.rotation.set(0, hd + Math.PI / 2 - 0.25, 0); CD2.scale.setScalar(p.h); CD2.updateMatrix(); CROWD.shield.setMatrixAt(p.k, CD2.matrix);
    } else if (p.role === 'horn') {
      const blow = G.stage === 4 || after || (march && Math.sin(t * 0.9 + p.k) > 0.2);
      CD2.position.set(x + fx * 0.42, y + (blow ? 1.62 : 1.2) * p.h, z + fz * 0.42); CD2.rotation.set(blow ? -0.45 : 0.6, hd, 0); CD2.scale.setScalar(1); CD2.updateMatrix(); CROWD.horn.setMatrixAt(p.k, CD2.matrix);
    }
  }
  { const a = CROWD.th + 12.5 / CROWD.r, r = CROWD.r - (inward > 0 ? Math.min(1, inward) * 6 : 0), x = CFG.cx + Math.sin(a) * r, z = CFG.cz + Math.cos(a) * r; CROWD.ark.position.set(x, groundY(x, z) + 1.42 + (moving ? Math.abs(Math.sin(CROWD.D * 2.5)) * 0.03 : 0), z); CROWD.ark.rotation.y = gate ? Math.atan2(CFG.cx - x, CFG.cz - z) : a + Math.PI / 2; }
  for (const k in CROWD.mesh) CROWD.mesh[k].instanceMatrix.needsUpdate = true; for (const im of [CROWD.spear, CROWD.shield, CROWD.horn]) im.instanceMatrix.needsUpdate = true;
}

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
    WH.list.push({ x: CFG.cx + Math.sin(a) * r, z: CFG.cz + Math.cos(a) * r, y: top, ry: a + (R() - 0.5) * 0.1, w, d, h, fall: 0.3 + R() * 1.6, sx: (R() - 0.5) * 2, sz: (R() - 0.5) * 2 });
    const g = 0.88 + R() * 0.22; im.setColorAt(n, col.setRGB(g, g * (0.96 + R() * 0.06), g * (0.9 + R() * 0.1))); n++;
  }
  im.count = WH.list.length; if (im.instanceColor) im.instanceColor.needsUpdate = true; updateWallHouses(true);
}
function updateWallHouses(force) {
  if (!WH.im) return; const t = G.now, col = G.collapsed, since = col ? t - (G.tCol || 0) : -1;
  if (!force && !col && !WH.dirty) return;
  if (col && since > 8) { if (WH.im.visible) WH.im.visible = false; return; }
  WH.list.forEach((h, i) => {
    const k = col ? clamp((since - h.fall) / 2.2, 0, 1) : 0, drop = k * k * (h.y + 2);
    CD.position.set(h.x + h.sx * k * 3, h.y - drop, h.z + h.sz * k * 3); CD.rotation.set(k * h.sx * 0.9, h.ry, k * h.sz * 0.9); CD.scale.set(h.w, h.h * (1 - k * 0.5), h.d); CD.updateMatrix(); WH.im.setMatrixAt(i, CD.matrix);
  });
  WH.im.instanceMatrix.needsUpdate = true; WH.dirty = col;
}
