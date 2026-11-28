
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
