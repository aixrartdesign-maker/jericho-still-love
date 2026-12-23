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
  G.target = t; beacon.visible = !!t; $('#compass').hidden = !t; G.progT = G.now; G.progD = 1e9;
  if (t) { beacon.position.set(t.x, Math.max(groundY(t.x, t.z), 0), t.z); if (AUTO.want && G.phase === 'play') setAuto(true); } else { $('#turn').hidden = true; $('#warp').hidden = true; if (AUTO.on) setAuto(false); }
}
