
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
