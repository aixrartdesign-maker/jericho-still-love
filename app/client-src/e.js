
// ── quality tiers ──────────────────────────────────────────────────────────
const QL = { tier: 'high', acc: 0, n: 0 };
function pickTier() { if (SET.quality === 'high' || SET.quality === 'low') return SET.quality; const mem = navigator.deviceMemory || 4, cores = navigator.hardwareConcurrency || 4; return COARSE && (mem <= 3 || cores <= 4) ? 'low' : 'high'; }
function applyQuality(tier) {
  QL.tier = tier; const hi = tier === 'high';
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, hi ? (COARSE ? 1.6 : 2) : 1.25));
  if (renderer.shadowMap.enabled !== hi) { renderer.shadowMap.enabled = hi; sun.castShadow = hi; scene.traverse((o) => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); }); }
  for (const d of DENS) d.im.count = hi ? d.hi : d.lo;
  DUST.pts.geometry.setDrawRange(0, hi ? DUST.n : 190);
  if (COMP.some((c) => c.on)) showCompanions(false); if (PROC.on) showProcession(false);
  setPost(hi); if (SHD.ready) { SHD.halo.material.opacity = hi ? 0.4 : 0.58; shadowStatics(); }
  resize();
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 72 : 56; camera.updateProjectionMatrix(); postSize(); }
addEventListener('resize', resize);

// ── scene flow ─────────────────────────────────────────────────────────────
const SAVE = (() => { const s = qs.get('stage') ? { stage: Number(qs.get('stage')), fear: qs.get('fear'), day: Number(qs.get('day')) || 0, easy: qs.has('easy') } : load('jericho:save'); return s && s.stage >= 2 && s.stage <= 5 ? s : null; })();
function resumePlay() { G.phase = 'play'; if (AUTO.want && G.target) setAuto(true); }
function begin(mode) {
  startAudio(); const save = mode === 'resume' ? SAVE : null;
  AUTO.easy = save ? !!save.easy : mode === 'easy'; AUTO.want = AUTO.easy;
  $('#title').style.opacity = 0; setTimeout(() => { $('#title').hidden = true; }, 1100);
  $('#hud').hidden = false; $('#auto').hidden = false;
  LOOPS.fear = mkLoop('m_fear', 0.8, SND.music); LOOPS.steps = mkLoop('steps', 0, null, HERO.steps ? clamp((HERO.steps * HERO.stride * 60) / 165, 0.75, 1.15) : 1); /* the recording steps about 165 times a minute */ LOOPS.river = mkLoop('river', 0); LOOPS.fire = mkLoop('fire', 0);
  if (save) resumeAt(save); else { drop('jericho:save'); G.phase = 'intro'; G.intro = 0; cine(true); $('#skipHint').hidden = false; later(1.3, () => { if (G.phase === 'intro') say('intro', 6); }); }
  netConnect();
}
function skipIntro() { if (G.phase === 'intro' && G.intro > 0.7) G.intro = 99; }
function endIntro() {
  cine(false); $('#skipHint').hidden = true; G.phase = 'play'; setStage(1); setTarget({ x: 0, z: CFG.riverZ0 - 6 });
  if (AUTO.easy) later(1.4, () => { setAuto(true); say('gauto', 5); showHint(COARSE ? STR.hintEasyTouch : STR.hintEasyKeys); later(12, hideHint); });
  else { showHint(COARSE ? STR.hintTouch : STR.hintKeys); later(4.5, () => { if (!G.movedOnce && G.phase === 'play') say('guide', 5); }); }
  later(13, () => warpHint(1));
}
function sayFace() { // the line before the walls, and when it will have been said
  say('face', 7); const b = SND.buf && SND.buf['vo_face'], vo = VO_DIR !== null && SND.ctx && SET.voice && b; G.faceEnd = G.now + (vo ? b.duration : 5.5);
}
function onReach() {
  if (G.stage === 1) { say('crossed', 6); setStage(2); setTarget({ x: CFG.cx, z: CFG.cz + CFG.beaconR }); later(7.4, () => { if (G.stage === 2 && G.phase === 'play' && !G.faceEnd) sayFace(); }); }
  else if (G.stage === 2) { // let the line 'do not turn away, go near and face it' be heard to the end before the question (the auto walk often arrives sooner)
    setTarget(null); G.phase = 'cine'; dropInput(); if (!G.faceEnd) sayFace();
    const wait = Math.max(0.6, G.faceEnd - G.now + 0.8); later(wait, () => { G.phase = 'modal'; dropInput(); $('#choose').hidden = false; say('choose', 4); }); }
  else if (G.stage === 3) reachDay();
  else if (G.stage === 5) atCairn();
  else if (G.stage === 6) ending();
}
// ── straight to the light: for anyone who would rather not walk the whole way ──
const JUMP = { busy: false };
function hitLight(sx, sy) { // is this tap on the pillar of light the player follows?
  if (!G.target || !beacon.visible || G.phase !== 'play') return false;
  const t = G.target, by = beacon.position.y, pad = Math.max(42, Math.min(innerWidth, innerHeight) * 0.075); let best = Infinity;
  for (let i = 0; i <= 14; i++) {
    V1.set(t.x, by + 0.3 + i * 2.2, t.z).project(camera); if (V1.z > 1 || V1.z < -1) continue;
    best = Math.min(best, Math.hypot((V1.x * 0.5 + 0.5) * innerWidth - sx, (-V1.y * 0.5 + 0.5) * innerHeight - sy));
  }
  return best < pad;
}
function jumpToLight() {
  const t = G.target; if (JUMP.busy || G.paused || G.phase !== 'play' || !t || ACT.on) return false;
  const reach = t.r || CFG.reach; if (Math.hypot(t.x - P.x, t.z - P.z) < reach + 1.5) return false; // already there
  JUMP.busy = true; dropInput(); buzz(20); stat('빛으로 이동'); hideHint(); const fx = $('#warpFx'); fx.classList.add('on');
  setTimeout(() => {
    if (G.phase === 'play' && G.target === t && !G.paused) {
      const rg = ringGuide(), r = reach - 0.5; // stand just inside the ring, on the side the walk would have come from
      if (rg) { const a = Math.atan2(t.x - CFG.cx, t.z - CFG.cz) - Math.sign(rg.d) * (r / CFG.beaconR); P.x = CFG.cx + Math.sin(a) * CFG.beaconR; P.z = CFG.cz + Math.cos(a) * CFG.beaconR; }
      else { const dx = t.x - P.x, dz = t.z - P.z, d = Math.hypot(dx, dz) || 1; P.x = t.x - (dx / d) * r; P.z = t.z - (dz / d) * r; }
      const ux = t.x - P.x, uz = t.z - P.z; P.heading = Math.atan2(ux, uz); CAM.yaw = Math.atan2(-ux, -uz); CAM.pitch = CFG.camPitch; input.lastLook = -9;
      P.y = groundY(P.x, P.z); P.step = 0; hero.position.set(P.x, P.y, P.z); hero.rotation.y = P.heading; TRAIL.length = 0; G.progT = G.now; G.progD = 1e9; G.jumps = (G.jumps || 0) + 1;
      if (COMP.some((c) => c.on)) showCompanions(true); if (PROC.on) showProcession(true);
    }
    fx.classList.remove('on'); JUMP.busy = false;
  }, 240);
  return true;
}
function warpHint(stage) { if (G.phase === 'play' && G.stage === stage && G.target && !G.jumps) { showHint(STR.hintWarp); later(9, hideHint); } } // the short cut, said once per stretch until it is used
function pickFear(f) {
  G.fear = f; netSend({ type: 'fear', value: f.id }); drawWord(f.label); $('#choose').hidden = true;
  G.day = 0; TRAIL.length = 0; hideProcession(); setStage(3); setLamps(); resumePlay(); setTarget(beaconPos(1)); say('march', 8); later(10, () => warpHint(3));
}
function reachDay() {
  G.day++; const d = G.day; netSend({ type: 'day', n: d }); setLamps(true); later(2.6, () => setLamps()); store('jericho:save', { stage: 3, fear: G.fear.id, day: d, easy: AUTO.easy });
  if (M.flower) FL.start[d - 1] = G.now + 0.5;
  setTarget(null); G.phase = 'beat'; dropInput(); drum(0.8); buzz(25);
  if (d === 7) {
    say('d7', 5); fade(LOOPS.fear, 0.1, 2.5);
    later(4.4, () => { setStage(4); resumePlay(); if (horn) { horn.visible = true; horn.position.set(P.x, P.y + 1.6, P.z - 1.5); } later(2.4, () => { if (G.stage === 4 && !G.collapsed) { showAction(startCollapse); say('blow', 6); } }); });
    return;
  }
  cine(true); $('#nightText').textContent = STR.dayNames[d - 1]; $('#night').classList.add('on'); play('chime', 0.45);
  later(0.6, () => say('d' + d, 4.4));
  later(3.7, () => $('#night').classList.remove('on'));
  if (d === 3) { // from the fourth day you do not walk alone: the armed men, the horns and the ark go before you, the people come behind
    later(3.75, () => { showCompanions(true); showProcession(true); }); // only once the third night has passed and the fourth day is named
    later(3.9, () => { G.ov = { yaw: P.heading + Math.PI + 0.42, pitch: 0.5, dist: 13.5, lookY: 2.6, back: CAM.yaw }; });
    later(7.7, () => { G.ov = { yaw: G.ov.back, pitch: CFG.camPitch, dist: CFG.camDist, lookY: 2 }; });
    later(9.0, () => { G.ov = null; cine(false); resumePlay(); setTarget(beaconPos(d + 1)); });
  } else if (d === 4) { // and looking back, they were there all along
    later(3.9, () => { G.ov = { yaw: P.heading, pitch: 0.2, dist: 8, lookY: 1.5, back: CAM.yaw }; });
    later(7.8, () => { G.ov = { yaw: G.ov.back, pitch: CFG.camPitch, dist: CFG.camDist, lookY: 2 }; });
    later(9.1, () => { G.ov = null; cine(false); resumePlay(); setTarget(beaconPos(d + 1)); });
  } else later(4.7, () => { cine(false); resumePlay(); setTarget(beaconPos(d + 1)); });
}
function openCity() { // what the fallen wall reveals
  if (M.house) M.house.visible = true; if (M.cairn) M.cairn.visible = true; if (HX.group) { HX.group.visible = true; COL.push(...HX.col); } for (const k of ['yardwall', 'tabun', 'hstair', 'hroof', 'hmat', 'hloom']) if (M[k]) M[k].visible = true; houseItems(); homeBuild();
  (WORLD.houseSpots || []).forEach(houseWalls); COL.push({ x: CFG.cx, z: CFG.cz, r: 1.45 });
}
function startCollapse() {
  if (G.collapsed) return; G.collapsed = true; G.phase = 'cine'; G.tCol = G.now; setTarget(null); dropInput(); cine(true); $('#goal').textContent = '';
  W.active = true; W.t = 0; GATE.t = 0; wordPlane.visible = false; G.shake = 1; startDust(); later(1.6, () => { WORLD.gateProps.visible = false; }); buzz([80, 40, 300, 60, 500]);
  if (!CALM) { G.slow = 0.4; later(0.55, () => { G.slow = 1; }); }
  const fl = $('#flash'); fl.style.transition = 'none'; fl.style.opacity = 0.7; requestAnimationFrame(() => requestAnimationFrame(() => { fl.style.transition = 'opacity 2.4s'; fl.style.opacity = 0; }));
  soundAlive(); cue('shofar', 0.9, 0.94); later(0.45, hostShout); cue('collapse', 1); /* the long blast of the seven horns, then the shout (Joshua 6:20) */ later(1.5, () => play('collapse', 0.9)); later(3.2, () => play('collapse', 0.55));
  G.hopeStart = G.now + 2; fade(LOOPS.fear, 0, 4); LOOPS.hope = mkLoop('m_hope', 0, SND.music); later(2.6, () => fade(LOOPS.hope, 0.85, 6));
  LOOPS.birds = mkLoop('birds', 0); later(7, () => fade(LOOPS.birds, 0.45, 5));
  for (let i = 0; i < RB.n; i++) RB.start[i] = G.now + 1.4 + R() * 2.8;
  for (let i = 17; i < FL.n; i++) FL.start[i] = G.now + 3.4 + R() * 6.5;
  G.cheer = true; later(8, () => { G.cheer = false; });
  G.ov = { yaw: Math.atan2(P.x - CFG.cx, P.z - CFG.cz), pitch: 0.17, dist: 26, lookY: 13.5 };
  later(5.6, () => { if (G.ov && G.phase === 'cine') G.ov = { yaw: G.ov.yaw, pitch: 0.2, dist: 13, lookY: 4.4 }; }); // as the dust settles, come back down to the people
  later(3.6, openCity); later(4, () => { play('chime', 0.6); if (horn) horn.visible = false; }); later(6.5, () => play('chime', 0.5)); later(8.5, flyBirds);
  later(3.2, () => say('fallen1', 4)); later(8, () => say('fallen2', 6));
  later(14, () => { G.ov = null; cine(false); setStage(5); resumePlay(); setTarget({ x: CFG.cx, z: CFG.cz + 2.15, r: 0.7 }); say('reflect', 7); });
}
function fastCollapse() { // resume after the fall: settle everything at once
  G.collapsed = true; wordPlane.visible = false; W.active = true; W.t = 0; GATE.t = 0; let guard = 0;
  while ((W.active || GATE.t < 2) && guard++ < 4000) updateWall(1 / 30);
  WORLD.gateDown = true;
  G.shake = 0; G.hope = 1; G.hopeStart = -100; WORLD.gateProps.visible = false; applyMood(1); openCity();
  for (let i = 0; i < RB.n; i++) RB.start[i] = -10; for (let i = 17; i < FL.n; i++) FL.start[i] = -10;
  if (WORLD.citadel) WORLD.citadel.visible = false;
  fade(LOOPS.fear, 0, 0.5); LOOPS.hope = mkLoop('m_hope', 0.85, SND.music); LOOPS.birds = mkLoop('birds', 0.45);
}
function resumeAt(s) {
  const st = clamp(s.stage | 0, 2, 5), f = FEARS.find((x) => x.id === s.fear) || FEARS[0], rp = (a) => NET.replay.push(a);
  NET.replay.length = 0; rp({ type: 'advance', to: 2 }); cine(false); G.phase = 'play'; G.movedOnce = true;
  if (st === 2) { P.x = 0; P.z = CFG.riverZ0 - 6; setStage(2, true); sceneCard(2); setTarget({ x: CFG.cx, z: CFG.cz + CFG.beaconR }); if (AUTO.want) setAuto(true); return; }
  G.fear = f; drawWord(f.label); rp({ type: 'fear', value: f.id }); rp({ type: 'advance', to: 3 });
  const day = st === 3 ? clamp(s.day | 0, 0, 6) : 7; G.day = day;
  for (let n = 1; n <= day; n++) { rp({ type: 'day', n }); if (M.flower) FL.start[n - 1] = -10; }
  const a1 = ((day % 7) * TAU) / 7 + (day === 7 ? TAU : 0), a0 = a1 - TAU / 7; TRAIL.length = 0;
  for (let i = 0; i <= 24; i++) { const a = a0 + ((a1 - a0) * i) / 24; TRAIL.push({ x: CFG.cx + Math.sin(a) * CFG.beaconR, z: CFG.cz + Math.cos(a) * CFG.beaconR }); }
  P.x = CFG.cx + Math.sin(a1) * CFG.beaconR; P.z = CFG.cz + Math.cos(a1) * CFG.beaconR; P.heading = a1 + Math.PI / 2; CAM.yaw = P.heading + Math.PI;
  if (day >= 3) showCompanions(true);
  if (st === 3) { setStage(3, true); sceneCard(3); setLamps(); setTarget(beaconPos(day + 1)); }
  else {
    rp({ type: 'advance', to: 4 }); P.heading = Math.PI; CAM.yaw = 0;
    if (st === 4) { setStage(4, true); sceneCard(4); fade(LOOPS.fear, 0.1, 1); if (horn) { horn.visible = true; horn.position.set(P.x, groundY(P.x, P.z) + 1.6, P.z - 1.5); } later(1.2, () => { showAction(startCollapse); say('blow', 6); }); }
    else { rp({ type: 'advance', to: 5 }); fastCollapse(); setStage(5, true); sceneCard(5); setTarget({ x: CFG.cx, z: CFG.cz + 2.15, r: 0.7 }); later(1.5, () => say('reflect', 7)); }
  }
  if (day >= 3) showProcession(true);
  if (AUTO.want) setAuto(true);
}
function atCairn() {
  setTarget(null); G.phase = 'cine'; dropInput(); cine(true); G.kneel = true; HERO.kneelGoal = HERO.kneelT;
  G.face = Math.atan2(CFG.cx - P.x, CFG.cz - P.z); G.ov = { yaw: G.face + Math.PI + 1.05, pitch: 0.4, dist: 4.4, lookY: 1.35 }; // from the right, so the stone, the pilgrim and the ark behind them all show
  say('cairn', 6); later(5, () => { G.phase = 'modal'; $('#write').hidden = false; });
}
function closeWrite(text) {
  G.note = (text || '').trim().slice(0, 60); if (G.note) netSend({ type: 'note' });
  $('#write').hidden = true; G.phase = 'cine'; { const st = WORLD.stone, B = HERO.bones || {}, f = new THREE.Vector3(P.x + Math.sin(G.face ?? P.heading) * 0.45, P.y + 0.7, P.z + Math.cos(G.face ?? P.heading) * 0.45); if (B.RightHand && B.LeftHand) { B.RightHand.getWorldPosition(V1); B.LeftHand.getWorldPosition(V2); f.copy(V1).add(V2).multiplyScalar(0.5); } st.userData.from = f; st.userData.knock = false; G.ov = { yaw: (G.face ?? P.heading) + Math.PI + 0.8, pitch: 0.3, dist: 5.4, lookY: 1.55, at: { x: CFG.cx, z: CFG.cz } }; /* stand back so both the hands and the top of the cairn are seen */ st.userData.glow = -99; st.position.copy(f); st.visible = true; st.userData.t = G.now; } play('chime', 0.7); buzz(30); /* the stone is in the pilgrim's hands; f.js carries it up onto the cairn */
  for (let i = 7; i < 17; i++) FL.start[i] = G.now + 0.7 + (i - 7) * 0.13;
  later(1.6, () => { HERO.kneelGoal = HERO.act.Kneel ? HERO.act.Kneel.getClip().duration : 0; });
  later(3.8, () => { G.kneel = false; setStage(6); drop('jericho:save'); const shot = snapshot(1080, 640); (document.fonts && document.fonts.load ? Promise.all([document.fonts.load('400 72px "JM"'), document.fonts.load('500 20px "Pretendard Variable"')]).catch(() => {}) : Promise.resolve()).then(() => { drawCard(shot); G.phase = 'modal'; $('#card').hidden = false; play('chime', 0.6); }); });
}
function hitStone(sx, sy) { // the stone you laid: tap it to hear it remembered
  const st = WORLD.stone; if (!st || !st.visible || (G.phase !== 'play' && G.phase !== 'beat') || Math.hypot(st.position.x - P.x, st.position.z - P.z) > 30) return false;
  V1.set(st.position.x, st.position.y + 0.2, st.position.z).project(camera); if (V1.z > 1) return false;
  return Math.hypot((V1.x * 0.5 + 0.5) * innerWidth - sx, (-V1.y * 0.5 + 0.5) * innerHeight - sy) < 60;
}
function tapStone() {
  const st = WORLD.stone; st.userData.glow = G.now; play('chime', 0.8); buzz([20, 30, 20]); stat('놓은 돌 탭');
  const ko = LANG === 'ko', verse = ko ? '“이 돌들이 영원한 기념이 되리라” — 여호수아 4:7' : '“These stones shall be for a memorial for ever” — Joshua 4:7';
  say(G.note ? (ko ? `이 돌이 당신의 마음을 기억합니다\n“${G.note}”` : `This stone remembers your heart\n“${G.note}”`) : verse, 6); if (G.note) later(6.2, () => say(verse, 5));
  for (let i = 7; i < 17; i++) FL.start[i] = Math.min(FL.start[i], G.now + (i - 7) * 0.08);
}
function stoneGlow(st) { // the light that rises from the stone when it is touched (and when it is first laid)
  const t = G.now - (st.userData.glow ?? -99); if (!st.userData.halo) { const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: alphaTex(128, (u, v) => Math.pow(Math.max(0, 1 - Math.hypot(u, v)), 2.2)), color: 0xffd27a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); h.visible = false; scene.add(h); st.userData.halo = h;
    const col = new THREE.Sprite(new THREE.SpriteMaterial({ map: alphaTex(64, (u, v) => Math.pow(Math.max(0, 1 - Math.abs(u)), 2) * Math.max(0, 1 - Math.abs(v)) ), color: 0xffe3a0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })); col.visible = false; scene.add(col); st.userData.col = col;
    const L = new THREE.PointLight(0xffc35a, 0, 9, 2); L.visible = false; scene.add(L); st.userData.lamp = L; }
  const h = st.userData.halo, col = st.userData.col, L = st.userData.lamp, on = t >= 0 && t < 4.5; h.visible = col.visible = L.visible = on; if (!on) return;
  const k = t < 0.3 ? t / 0.3 : Math.max(0, 1 - (t - 0.3) / 4.2), p = st.position;
  h.position.set(p.x, p.y + 0.3 + t * 0.15, p.z); h.scale.setScalar(2.2 + t * 1.1); h.material.opacity = k;
  col.position.set(p.x, p.y + 1.6 + t * 0.4, p.z); col.scale.set(0.9, 3.4 + t * 0.6, 1); col.material.opacity = k * 0.55; // a soft column of gold going up from it
  L.position.set(p.x, p.y + 0.6, p.z); L.intensity = k * 30;
  st.material.emissiveIntensity = Math.max(st.material.emissiveIntensity, 0.5 + k * 2.4);
}
function goOn() {
  $('#card').hidden = true; if (G.ended) return;
  cine(false); G.ov = null; resumePlay(); setTarget({ x: CFG.cx, z: CFG.endZ }); say('again', 7);
}
// the games of the fallen city in one list, so a pilgrim who walks by the auto walk (or cannot find the doors) can still play them
function gamesLabel() { return STR.games || ({ ko: '미니게임 하러 가기', ja: 'ミニゲームへ', zh: '去玩小游戏' }[LANG] || 'Play the mini-games'); }
const PICK_TXT = {
  ko: { cap: '무너진 성의 다섯 집', h: '어느 문으로 들어갈까요', back: '돌아가기', done: '다녀옴', sub: { cord: '지붕의 삼대, 창문의 붉은 줄', stones: '요단에서 가져온 열두 돌', order: '궤를 따라 행렬을 세우다', horn: '이레 동안, 나팔과 침묵', race: '길 위에서 거두며 달리다' } },
  en: { cap: 'Five houses of the fallen city', h: 'Which door will you enter?', back: 'Back', done: 'Visited', sub: { cord: 'Flax on the roof, a scarlet cord', stones: 'Twelve stones from the Jordan', order: 'Set the procession behind the ark', horn: 'Seven days of horns and silence', race: 'Run the road, gather as you go' } },
};
function markPlayed(g) { const d = load('jericho:played') || {}; d[g] = 1; store('jericho:played', d); }
function pickStyle() { if ($('#pickCss')) return; const st = document.createElement('style'); st.id = 'pickCss'; st.textContent = `
  #mgPick{position:fixed;inset:0;z-index:70;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:calc(18px + var(--sat,0px)) 16px calc(14px + var(--sab,0px));background:radial-gradient(120% 75% at 50% 32%,rgba(74,52,28,.5),rgba(10,8,6,.93));-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);opacity:0;transition:opacity .35s ease}
  #mgPick.on{opacity:1}
  #mgPick .cap{font:600 11px/1 var(--sans);letter-spacing:.3em;color:var(--gold);opacity:.85}
  #mgPick h2{font:400 25px/1.3 var(--serif);color:var(--cream);margin:10px 0 16px;text-align:center;word-break:keep-all}
  #mgPick .doors{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;width:min(100%,400px)}
  #mgPick .door{--tint:rgba(255,214,140,.9);position:relative;border:0;margin:0;padding:18px 10px 14px;border-radius:50% 50% 16px 16px / 92px 92px 16px 16px;background:rgba(30,23,16,.78);color:var(--cream);display:flex;flex-direction:column;align-items:center;gap:5px;cursor:pointer;overflow:hidden;box-shadow:0 12px 28px rgba(0,0,0,.38);opacity:0;transform:translateY(16px);transition:transform .55s cubic-bezier(.2,.8,.2,1) calc(var(--i)*70ms),opacity .55s ease calc(var(--i)*70ms);-webkit-tap-highlight-color:transparent}
  #mgPick.on .door{opacity:1;transform:none}
  #mgPick .door:last-child:nth-child(odd){grid-column:1 / -1;justify-self:center;width:calc(50% - 6px)}
  #mgPick .door:active,#mgPick .door.go{transform:scale(.96)}
  #mgPick .door.go .glow{opacity:.95}
  #mgPick .glow{position:absolute;left:50%;top:36%;width:160%;aspect-ratio:1;transform:translate(-50%,-50%);background:radial-gradient(closest-side,var(--tint),rgba(0,0,0,0) 72%);opacity:.34;animation:pickGlow 3.4s ease-in-out infinite;animation-delay:calc(var(--i)*-0.7s);pointer-events:none;transition:opacity .2s}
  @keyframes pickGlow{50%{opacity:.56;transform:translate(-50%,-50%) scale(1.07)}}
  #mgPick .em{position:relative;height:86px;width:auto;max-width:84%;object-fit:contain;filter:drop-shadow(0 7px 10px rgba(0,0,0,.5));animation:pickFloat 4.2s ease-in-out infinite;animation-delay:calc(var(--i)*-0.8s)}
  @keyframes pickFloat{50%{transform:translateY(-4px)}}
  #mgPick .t{position:relative;font:400 17px/1.25 var(--serif);margin-top:6px;text-align:center;word-break:keep-all}
  #mgPick .s{position:relative;font:400 11.5px/1.4 var(--sans);opacity:.66;text-align:center;word-break:keep-all;min-height:2.8em}
  #mgPick .r{position:relative;font:600 9.5px/1 var(--sans);letter-spacing:.14em;color:var(--gold);opacity:.82}
  #mgPick .seal{position:absolute;right:10px;bottom:10px;width:22px;height:22px;border-radius:50%;background:#8e2219;color:#f6e7c8;font:700 11px/22px var(--sans);text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.4)}
  #mgPick .back{margin-top:14px;background:none;border:0;color:var(--cream);opacity:.72;font:500 14px/1 var(--sans);padding:12px 22px;cursor:pointer}
  @media (max-height:720px){#mgPick .em{height:64px}#mgPick h2{font-size:21px;margin:8px 0 12px}#mgPick .door{padding:14px 8px 10px;gap:3px}#mgPick .s{min-height:0}}
  @media (max-height:620px){#mgPick .s{display:none}}`; document.head.append(st); }
function gamesPick() { // the five doors of the fallen city, each under its own plaque as it hangs over the house: pick one and go in
  pickStyle(); const X = PICK_TXT[LANG] || PICK_TXT.en, played = load('jericho:played') || {};
  let box = $('#mgPick'); if (box) box.remove(); box = document.createElement('div'); box.id = 'mgPick'; box.setAttribute('role', 'dialog');
  const was = G.phase; G.phase = 'modal'; dropInput();
  const close = (fn) => { box.classList.remove('on'); setTimeout(() => box.remove(), 300); G.phase = was === 'modal' ? 'play' : was; removeEventListener('keydown', esc); if (fn) fn(); };
  const esc = (e) => { if (e.key === 'Escape') close(); }; addEventListener('keydown', esc);
  box.innerHTML = `<div class="cap">${X.cap}</div><h2>${X.h}</h2><div class="doors"></div><button class="back" type="button">${X.back}</button>`;
  const doors = box.querySelector('.doors'), hex = (n) => '#' + n.toString(16).padStart(6, '0');
  ['cord', 'stones', 'order', 'horn', 'race'].forEach((g, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'door'; b.style.setProperty('--i', i); const tint = (PORTAL_TINT[g] || [0xffd58a])[0]; b.style.setProperty('--tint', hex(tint) + 'e6');
    const title = g === 'race' ? RS.title : MS()[g].title, ref = g === 'race' ? RS.ref : MS()[g].ref;
    b.innerHTML = `<span class="glow"></span><img class="em" src="/assets/mg/em_${g}.webp?v=2" alt=""><span class="t">${title}</span><span class="s">${X.sub[g]}</span><span class="r">${ref}</span>${played[g] ? `<span class="seal" title="${X.done}">✓</span>` : ''}`;
    b.setAttribute('aria-label', title); if (!jmHas(title)) b.querySelector('.t').style.fontFamily = SERIF_NO_JM;
    b.addEventListener('click', () => { if (b.classList.contains('go')) return; b.classList.add('go'); buzz(10); try { play('chime', 0.35); } catch { /* quiet */ }
      setTimeout(() => close(() => { stat('메뉴 게임:' + g); if (g === 'race') { const p = (WORLD.houseSpots || [])[RUN_DOORS[0]]; if (p) runEnter(p); } else { const d = MG_DOORS.find(([, q]) => q === g); mgEnter(g, d ? d[0] : -1); } }), 220); });
    doors.append(b); });
  box.querySelector('.back').addEventListener('click', () => close());
  document.body.append(box); requestAnimationFrame(() => requestAnimationFrame(() => box.classList.add('on')));
}
function ending() {
  if (G.ended) return; G.ended = true; endIdleWatch(); setTarget(null); G.phase = 'end'; dropInput(); AUTO.want = false; setAuto(false);
  $('#fade').classList.add('on'); $('#roam').textContent = STR.close;
  later(2.9, () => { $('#endCredit').textContent = LANG === 'ko' ? '기획·디자인·개발 안지아 (Jia Ahn)' : 'Concept, design & development by Jia Ahn'; $('#end').hidden = false; requestAnimationFrame(() => requestAnimationFrame(() => $('#end').classList.add('on'))); $('#hud').hidden = true; speak('ending'); fade(LOOPS.steps, 0, 0.5); G.frozen = true; });
}
function togglePause() {
  if (G.phase === 'title' || G.phase === 'end' || G.phase === 'modal') return;
  G.paused = !G.paused; if (G.paused) buildOptions(); $('#pause').hidden = !G.paused; dropInput(); hush(G.paused); if (!G.paused) soundAlive();
}

// ── message card ───────────────────────────────────────────────────────────
function snapshot(w, h) { // a still of this moment for the card
  const cam = new THREE.PerspectiveCamera(46, w / h, 0.3, 700), fx = Math.sin(G.face || Math.PI), fz = Math.cos(G.face || Math.PI);
  cam.position.set(P.x - fx * 7.5 + fz * 2.6, P.y + 2.3, P.z - fz * 7.5 - fx * 2.6); cam.lookAt(P.x + fx * 14, P.y + 2.6, P.z + fz * 14);
  const pr = renderer.getPixelRatio(), size = renderer.getSize(new THREE.Vector2()), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  try { renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.render(scene, cam); cv.getContext('2d').drawImage(renderer.domElement, 0, 0, w, h); } catch { /* card works without it */ }
  renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false); renderer.render(scene, camera); return cv;
}
function wrap(c, text, maxW) {
  const out = []; let line = '';
  for (const word of text.split(' ')) {
    const tryLine = line ? line + ' ' + word : word;
    if (c.measureText(tryLine).width <= maxW) { line = tryLine; continue; }
    if (line) out.push(line); line = '';
    for (const ch of word) { if (c.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch; }
  }
  if (line) out.push(line); return out;
}
const CARD_WIN = {
  ko: { anxiety: ['나의 여리고, 불안을 넘어', '평안으로'], loneliness: ['나의 여리고, 외로움을 넘어', '함께 걷습니다'], failure: ['나의 여리고, 실패를 넘어', '다시 일어섭니다'], tomorrow: ['나의 여리고, 막막한 내일을 넘어', '소망으로'] },
  en: { anxiety: ['My Jericho: beyond anxiety', 'Into peace'], loneliness: ['My Jericho: beyond loneliness', 'Walking together'], failure: ['My Jericho: beyond failure', 'Rising again'], tomorrow: ['My Jericho: beyond an unseen tomorrow', 'Into hope'] },
};
function drawCard(shot) {
  const cv = $('#cardCanvas'), c = cv.getContext('2d'), w = cv.width, h = cv.height, f = G.fear || FEARS[0];
  const serif = '"JM","Noto Serif KR","AppleMyungjo","Batang",serif', sans = '"Pretendard Variable","Pretendard","Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif';
  const spaced = (t, x, y, sp) => { const ws = [...t].map((ch) => c.measureText(ch).width), tot = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1); let cx = x - tot / 2; c.textAlign = 'left'; [...t].forEach((ch, i) => { c.fillText(ch, cx, y); cx += ws[i] + sp; }); c.textAlign = 'center'; };
  const TH = { // each fear its own card: paper, ink accent and a small sign from the land (anemone, olive, a bloom from the stones, the rising sun)
    anxiety: { a: '#eef0ea', b: '#dfe3d8', acc: '#6f7f4a', sign: 'olive' },
    loneliness: { a: '#f6ead8', b: '#ecd6b8', acc: '#a4642e', sign: 'lamp' },
    failure: { a: '#f5e6e0', b: '#e9d0c6', acc: '#a4433a', sign: 'stones' },
    tomorrow: { a: '#f7efd6', b: '#efdcae', acc: '#b07a14', sign: 'sun' },
  }[f.id] || { a: '#f4ecdc', b: '#eadfc8', acc: '#9a7b2f', sign: 'flower' };
  const bg = c.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, TH.a); bg.addColorStop(1, TH.b); c.fillStyle = bg; c.fillRect(0, 0, w, h);
  const gr = rng(7); for (let i = 0; i < 9000; i++) { c.fillStyle = gr() < 0.5 ? 'rgba(90,70,40,.035)' : 'rgba(255,255,255,.06)'; c.fillRect(gr() * w, gr() * h, 1.6, 1.6); } // paper tooth
  const PH = 640; if (shot) { const sh = shot.height * (w / shot.width); c.drawImage(shot, 0, 0, w, Math.max(PH, sh)); }
  else { const g0 = c.createLinearGradient(0, 0, 0, PH); g0.addColorStop(0, TH.b); g0.addColorStop(1, TH.a); c.fillStyle = g0; c.fillRect(0, 0, w, PH); }
  const fade = c.createLinearGradient(0, PH - 260, 0, PH + 2); { const k = new THREE.Color(TH.a), rgb = `${Math.round(k.r * 255)},${Math.round(k.g * 255)},${Math.round(k.b * 255)}`; fade.addColorStop(0, `rgba(${rgb},0)`); fade.addColorStop(0.7, `rgba(${rgb},.85)`); fade.addColorStop(1, TH.a); } c.fillStyle = fade; c.fillRect(0, PH - 260, w, 262);
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#3a3126'; c.font = `400 44px ${serif}`; c.fillText(STR.cardTitle.join(' '), w / 2, 712); // the title alone: no small sign, no second line in English
  const ov = (CARD_WIN[LANG] || {})[f.id]; // not the fear itself in large type, but what it is turned into: the wall named small above, the way through it large
  c.fillStyle = '#8a7f70'; c.font = `500 22px ${sans}`; spaced(ov ? ov[0] : STR.cardMine, w / 2, 790, 3);
  { const big = ov ? ov[1] : f.label, ff = jmHas(big) ? serif : SERIF_NO_JM; let fs = 128; c.font = `400 ${fs}px ${ff}`; while (fs > 72 && c.measureText(big).width > w - 160) { fs -= 6; c.font = `400 ${fs}px ${ff}`; } c.fillStyle = '#231d16'; c.fillText(big, w / 2, 920); }
  c.fillStyle = '#3a3126'; c.font = `400 36px ${jmHas(f.msg) ? serif : SERIF_NO_JM}`; let y = 1004; for (const ln of wrap(c, f.msg, w - 240)) { c.fillText(ln, w / 2, y); y += 56; }
  c.fillStyle = TH.acc; c.font = `500 21px ${sans}`; spaced(f.ref, w / 2, y + 2, 3); y += 56;
  if (G.note) { c.fillStyle = '#5a5045'; c.font = `400 27px ${sans}`; for (const ln of wrap(c, `“${G.note}”`, w - 260).slice(0, 2)) { c.fillText(ln, w / 2, y); y += 40; } }
  c.fillStyle = '#3a3126'; c.font = `400 25px ${serif}`; c.fillText(STR.cardCore, w / 2, h - 104);
  c.fillStyle = '#9a8f80'; c.font = `400 18px ${sans}`; spaced(LANG === 'ko' ? '기획·디자인·개발  안지아 (Jia Ahn)' : 'Concept, design & development  Jia Ahn', w / 2, h - 60, 1.5); // no team line on the card either
}
function saveCard() {
  $('#cardCanvas').toBlob(async (blob) => {
    if (!blob) return; const file = new File([blob], 'jericho-card.png', { type: 'image/png' });
    try { if (COARSE && navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: document.title }); return; } } catch { /* fall through to download */ }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jericho-card.png'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }, 'image/png');
}
