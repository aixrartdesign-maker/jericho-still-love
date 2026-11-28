
// ── three more doorways in the fallen city, three small games drawn on a canvas ─────────────
// 기억의 돌 (Joshua 4:3–7): twelve stones from the dry bed of the Jordan, stacked one on another; say aloud what you thank God for and it is carved on the stone; then answer the child's question (4:6). A memorial, not a wishing cairn.
// 일곱 번의 나팔 (Joshua 6:4–16): blow with the priests in time, keep the silence you were told to keep, and on the seventh day the long blast and the shout.
// 라합의 붉은 줄 (Joshua 2:15–21): let the two men down the wall by the scarlet cord while the watchmen's torches pass, then tie the cord in the window.
const MG = { on: false, game: null, armed: true, door: null, cv: null, cx: null, w: 0, h: 0, dpr: 1, t: 0, down: false, S: null, glow: [] };
const MG_DOORS = [[3, 'stones'], [8, 'horn'], [4, 'cord'], [6, 'order']]; // which fallen house leads to which game
const MGT = {
  ko: {
    back: '돌아가기', start: '시작', again: '다시 하기',
    stones: { title: '기억의 돌', ref: '여호수아 4:3–7', verse: '“이 돌들은 이스라엘 자손에게\n영원한 기념이 되리라”', how: '요단을 건너게 하신 하나님을 기억하며 돌을 쌓습니다. 흔들리는 돌을 눌러 떨어뜨리세요. 놓기 전에 마이크를 누르고 감사한 일이나 건너온 일을 말하면, 그 말이 돌에 새겨집니다.', mic: '말하기', listening: '듣고 있어요…', type: '글로 쓰기', placeholder: '기억하고 싶은 은혜', ok: '새기기', nomic: '이 브라우저는 음성 입력을 지원하지 않아요. 글로 써 주세요', fell: '돌이 미끄러졌어요. 다시 놓아 보세요', perfect: '꼭 맞았어요', done: '열두 돌이 섰습니다', res: ['쌓은 돌', '꼭 맞은 돌', '새긴 기억'], note: '말한 내용은 이 화면에만 새겨지고 저장되지 않아요.', ask: '훗날 아이가 묻습니다.\n“이 돌들은 무슨 뜻이에요?”', askRef: '여호수아 4:6–7', answers: [['요단 물이 끊어져, 우리가 마른 땅으로 건넜단다', true], ['소원을 빌면 이루어지는 돌이란다', false], ['우리가 힘이 세서 쌓은 탑이란다', false]], right: '맞아요. 돌은 소원을 비는 것이 아니라, 하나님이 하신 일을 기억하고 다음 세대에 말해 주기 위한 것입니다.', wrong: '여호수아는 이렇게 답하라고 했어요. “요단 물이 언약궤 앞에서 끊어졌다.” 돌은 소원이 아니라 기억입니다.', tribes: ['르우벤', '시므온', '유다', '잇사갈', '스불론', '에브라임', '므낫세', '베냐민', '단', '아셀', '갓', '납달리'] },
    horn: { title: '일곱 번의 나팔', ref: '여호수아 6:4–16', verse: '“너희는 외치지 말며 …\n내가 너희에게 외치라 하는 날에 외칠지니라”', how: '원이 나팔에 닿을 때 누르세요. 긴 띠는 끝날 때까지 누르고 있으세요. 회색 ‘침묵’ 구간에서는 아무것도 누르지 마세요.', day: (n) => `${['첫째', '둘째', '셋째', '넷째', '다섯째', '여섯째', '일곱째'][n]} 날`, silence: '침묵', shout: '외치라!', shoutBtn: '외치기', res: ['맞춘 나팔', '지킨 침묵', '정확도'], done: '성벽이 무너져 내렸습니다', great: '좋아요', good: '맞아요', miss: '놓쳤어요', broke: '쉿 — 아직 외칠 때가 아니에요' },
    cord: { title: '라합의 붉은 줄', ref: '여호수아 2:15–21', verse: '“붉은 줄을 창문에 매고 …\n라합이 붉은 줄을 창문에 매니라”', how: '누르고 있는 동안 줄을 내려요. 파수꾼의 횃불이 다가오면 손을 떼고 기다리세요. 빛 속에서 움직이면 들킵니다.', caught: '들켰어요! 조금 끌어올려요', safe: '내려섰어요 — 산으로, 사흘 동안 숨으세요', tie: '창문을 눌러 붉은 줄을 매세요', res: ['내려보낸 사람', '들킨 횟수', '걸린 시간'], done: '붉은 줄이 창문에 매였습니다' },
    order: { title: '행렬을 세우라', ref: '여호수아 6:6–9', verse: '“무장한 자들은 나팔 부는 제사장들 앞에서 행진하며\n후군은 궤 뒤를 따르며”', how: '첫째, 성을 도는 행렬의 순서를 말씀대로 세우세요. 카드를 누르면 맨 앞자리부터 채워지고, 놓인 카드를 누르면 빠집니다. 둘째, 길 조각을 눌러 돌려 진영에서 성까지 길을 이으세요.', cards: ['무장한 선봉', '나팔 부는 제사장 일곱', '언약궤', '후군'], front: '앞', rear: '뒤', p1: '1. 행렬 순서', p2: '2. 길 잇기', wrong: '순서가 아직 달라요. 위의 말씀을 다시 읽어 보세요', hint: '궤 앞에 나팔, 나팔 앞에 무장한 자', right: '말씀대로 섰습니다', camp: '진영', city: '여리고', walk: '행렬이 걷습니다', done: '행렬이 성을 돌았습니다', res: ['순서 시도', '돌린 횟수', '걸린 시간'], sec: '초' },
  },
  en: {
    back: 'Back', start: 'Start', again: 'Again',
    stones: { title: 'Stones of Remembrance', ref: 'Joshua 4:3–7', verse: '“These stones shall be for a memorial\nunto the children of Israel for ever”', how: 'Stack stones to remember the God who brought you over the Jordan. Tap to drop the swinging stone. Before you drop it, press the mic and say something you are thankful for: your words are carved on the stone.', mic: 'Speak', listening: 'Listening…', type: 'Write', placeholder: 'A grace to remember', ok: 'Carve', nomic: 'This browser has no voice input. Please write it instead', fell: 'The stone slid off. Try again', perfect: 'A perfect fit', done: 'Twelve stones stand', res: ['Stones laid', 'Perfect fits', 'Memories carved'], note: 'What you say stays on this screen and is not saved.', ask: 'One day a child asks,\n“What do these stones mean?”', askRef: 'Joshua 4:6–7', answers: [['The waters of the Jordan were cut off, and we crossed on dry ground', true], ['They are lucky stones that grant wishes', false], ['We were strong, so we built a tower', false]], right: 'Yes. The stones are not for making wishes: they are for remembering what God did, and telling the next generation.', wrong: 'Joshua told them to answer: “The waters of Jordan were cut off before the ark.” The stones are a memory, not a wish.', tribes: ['Reuben', 'Simeon', 'Judah', 'Issachar', 'Zebulun', 'Ephraim', 'Manasseh', 'Benjamin', 'Dan', 'Asher', 'Gad', 'Naphtali'] },
    horn: { title: 'Seven Trumpets', ref: 'Joshua 6:4–16', verse: '“Ye shall not shout … until the day I bid you shout;\nthen shall ye shout”', how: 'Tap as each ring reaches the horn. Hold through the long bands. In the grey silence, press nothing.', day: (n) => `Day ${n + 1}`, silence: 'Silence', shout: 'Shout!', shoutBtn: 'Shout', res: ['Blasts in time', 'Silences kept', 'Accuracy'], done: 'The wall fell down flat', great: 'Great', good: 'Good', miss: 'Missed', broke: 'Hush — not yet the time to shout' },
    cord: { title: 'The Scarlet Cord', ref: 'Joshua 2:15–21', verse: '“Thou shalt bind this line of scarlet thread in the window …\nand she bound the scarlet line in the window”', how: 'Hold to let the cord down. When a watchman’s torch comes near, let go and wait. Moving in the light gives you away.', caught: 'Seen! Pull up a little', safe: 'Down safe — to the mountain, hide three days', tie: 'Tap the window to bind the scarlet cord', res: ['Men let down', 'Times seen', 'Time'], done: 'The scarlet cord is bound in the window' },
    order: { title: 'Set the Procession', ref: 'Joshua 6:6–9', verse: '“The armed men went before the priests that blew with the trumpets,\nand the rearward came after the ark”', how: 'First, put the procession round the city in the order the Word gives. Tap a card to fill the front place first; tap a placed card to take it back. Then tap the road pieces to turn them and join the camp to the city.', cards: ['Armed vanguard', 'Seven priests with horns', 'The ark', 'Rear guard'], front: 'Front', rear: 'Rear', p1: '1. The order', p2: '2. The road', wrong: 'Not yet the right order. Read the verse above again', hint: 'Horns before the ark, armed men before the horns', right: 'Set as the Word says', camp: 'Camp', city: 'Jericho', walk: 'The procession walks', done: 'The procession went round the city', res: ['Tries at the order', 'Turns', 'Time'], sec: 's' },
  },
};
const MS = () => MGT[LANG] || MGT.en;

function mgSetup() {
  if (MG.cv) return;
  const wrap = document.createElement('div'); wrap.id = 'mg'; wrap.hidden = true;
  wrap.innerHTML = '<canvas></canvas><div class="mgTop"><span class="a"></span><span class="b"></span></div><div class="mgToast"></div><div class="mgBar"></div><button class="gback" type="button"></button><div id="mgPanel" class="modal" hidden><div class="panel"></div></div>';
  document.body.append(wrap); MG.wrap = wrap; MG.cv = wrap.querySelector('canvas'); MG.cx = MG.cv.getContext('2d'); MG.panel = wrap.querySelector('#mgPanel'); MG.bar = wrap.querySelector('.mgBar'); MG.top = wrap.querySelector('.mgTop'); MG.toastEl = wrap.querySelector('.mgToast');
  { const b = wrap.querySelector('.gback'); b.textContent = '‹ ' + MS().back; b.addEventListener('click', (e) => { e.stopPropagation(); stat('미니게임 중간에 나감:' + MG.game); mgExit(); }); }
  const size = () => { MG.dpr = Math.min(2, window.devicePixelRatio || 1); MG.w = innerWidth; MG.h = innerHeight; MG.cv.width = MG.w * MG.dpr; MG.cv.height = MG.h * MG.dpr; }; size(); addEventListener('resize', size);
  const down = (e) => { if (!MG.on || !MG.panel.hidden) return; e.preventDefault(); MG.down = true; MG.S && MG.S.press && MG.S.press(e.clientX, e.clientY); };
  const up = () => { if (!MG.on) return; MG.down = false; MG.S && MG.S.release && MG.S.release(); };
  MG.cv.addEventListener('pointerdown', down); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('keydown', (e) => { if (!MG.on) return; e.stopImmediatePropagation(); if (e.code === 'Escape') { mgExit(); return; } if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat && MG.panel.hidden && document.activeElement?.tagName !== 'INPUT') { e.preventDefault(); MG.down = true; MG.S && MG.S.press && MG.S.press(MG.w / 2, MG.h / 2); } }, true);
  addEventListener('keyup', (e) => { if (!MG.on) return; if (e.code === 'Space' || e.code === 'Enter') { MG.down = false; MG.S && MG.S.release && MG.S.release(); } }, true);
}
function mgPanel(html, buttons) {
  const p = MG.panel.querySelector('.panel'); p.innerHTML = html; const row = document.createElement('div'); row.className = 'row';
  for (const [label, fn, ghost] of buttons) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small' + (ghost ? ' ghost' : ''); b.textContent = label; b.addEventListener('click', fn); row.append(b); }
  p.append(row); MG.panel.hidden = false;
}
function mgToast(t, sec = 1.8) { const m = MG.toastEl; m.textContent = t; m.classList.add('on'); clearTimeout(MG.tt); MG.tt = setTimeout(() => m.classList.remove('on'), sec * 1000); }
function mgTop(a, b) { MG.top.querySelector('.a').textContent = a || ''; MG.top.querySelector('.b').textContent = b || ''; }
function mgEnter(game, door) {
  mgSetup(); MG.on = true; MG.game = game; MG.door = door; MG.armed = false; G.phase = 'mini'; dropInput(); if (AUTO.on) setAuto(false, true);
  document.body.classList.add('running'); MG.wrap.hidden = false; MG.bar.innerHTML = ''; mgTop('', ''); stat('미니게임 입장:' + game);
  ({ stones: ['bg_stones.jpg', 'st1.webp', 'st2.webp', 'st3.webp'], horn: ['bg_horn.jpg'], cord: ['bg_cord.jpg', 'spy.webp'], order: ['bg_order.jpg', 'pc0.webp', 'pc1.webp', 'pc2.webp', 'pc3.webp'] }[game] || []).forEach(mgImg);
  const T = MS()[game]; MG.S = MG_GAMES[game](); MG.S.intro = true;
  mgPanel(`<small class="rcap">${T.ref}</small><h2>${T.title}</h2><p class="rverse">${T.verse.replace('\n', '<br>')}</p><p>${T.how}</p>`, [[MS().back, mgExit, true], [MS().start, () => { MG.panel.hidden = true; MG.S.intro = false; MG.S.start && MG.S.start(); stat('미니게임 시작:' + game); play('chime', 0.35); }]]);
}
function mgExit() {
  if (MG.rec) { try { MG.rec.abort(); } catch { /* fine */ } MG.rec = null; }
  MG.on = false; MG.S = null; MG.wrap.hidden = true; MG.panel.hidden = true; document.body.classList.remove('running'); G.phase = 'play';
}
function mgEnd(stats, msg) {
  const T = MS()[MG.game]; stat('미니게임 완료:' + MG.game);
  mgPanel(`<small class="rcap">${T.ref}</small><h2>${msg}</h2><div class="rres">${stats.map(([k, v]) => `<span>${k}</span><b>${v}</b>`).join('')}</div>${MG.game === 'stones' ? `<p style="font-size:13px;opacity:.7">${T.note}</p>` : ''}`, [[MS().back, mgExit, true], [MS().again, () => { MG.panel.hidden = true; MG.S = MG_GAMES[MG.game](); MG.S.start && MG.S.start(); }]]);
}
function mgUpdate(dt) {
  MG.t += dt; const c = MG.cx; c.setTransform(MG.dpr, 0, 0, MG.dpr, 0, 0);
  if (MG.S) { if (!MG.S.intro && MG.panel.hidden) MG.S.step(dt); MG.S.draw(c, MG.w, MG.h); }
}
function mgDoors() { // the portals for these three doors: drawn and entered like the race's
  if (!G.collapsed || G.phase !== 'play' || RUN.on || MG.on || G.stage < 5) { MG.glow.forEach((s) => { s.visible = false; }); return; }
  const spots = WORLD.houseSpots || []; if (!MG.glow.length) MG_DOORS.forEach(([, game]) => MG.glow.push(makePortal(game)));
  let hit = null;
  MG_DOORS.forEach(([k, game], i) => {
    const p = spots[k], s = MG.glow[i]; if (!p) return; const d = runDoor(p), [x, z] = d.at(d.lx, d.hz + 0.45); s.position.set(x, groundY(x, z) + 1.35, z); s.rotation.y = p[2]; s.visible = true; animPortal(s, G.now + i * 2 + 7);
    const dx = P.x - p[0], dz = P.z - p[1], lx = dx * d.c - dz * d.s, lz = dx * d.s + dz * d.c; if (Math.abs(lx - d.lx) < 1.0 && lz > d.hz - 1.2 && lz < d.hz + 0.75) hit = [game, k];
  });
  if (!hit) MG.armed = true; else if (MG.armed) mgEnter(hit[0], hit[1]);
}

// small drawing helpers; the paintings and sprites were made with Higgsfield
const MGI = {}; function mgImg(n) { if (!MGI[n]) { const im = new Image(); im.src = `/assets/mg/${n}`; MGI[n] = im; } return MGI[n]; }
function mgCover(c, n, W, H) { // a painted background filling the screen like CSS cover; returns where it was drawn so things can sit on it
  const im = mgImg(n), iw = im.naturalWidth || 864, ih = im.naturalHeight || 1536, k = Math.max(W / iw, H / ih), w = iw * k, h = ih * k, x = (W - w) / 2, y = (H - h) / 2;
  if (im.complete && im.naturalWidth) c.drawImage(im, x, y, w, h); else { c.fillStyle = '#2a2420'; c.fillRect(0, 0, W, H); }
  return { x, y, w, h, at: (u, v) => [x + u * w, y + v * h] };
}
const mgR = (a, b) => a + Math.random() * (b - a);
function mgSky(c, w, h, top, mid, bot) { const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(0.55, mid); g.addColorStop(1, bot); c.fillStyle = g; c.fillRect(0, 0, w, h); }
function mgStoneShape(seed, w, h) { // an irregular river stone as a closed path of points
  const pts = [], n = 11; let q = seed * 9301 + 49297; const r = () => { q = (q * 9301 + 49297) % 233280; return q / 233280; };
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = 0.86 + r() * 0.16; pts.push([Math.cos(a) * w * 0.5 * k, Math.sin(a) * h * 0.5 * (0.9 + r() * 0.12)]); }
  return pts;
}
function mgDrawStone(c, x, y, s, label, glow) {
  c.save(); c.translate(x, y); c.rotate(s.rot || 0);
  const im = mgImg(s.img); c.shadowColor = glow ? 'rgba(255,214,140,.85)' : 'rgba(0,0,0,.45)'; c.shadowBlur = glow ? 24 : 10; c.shadowOffsetY = glow ? 0 : 4;
  if (im.complete && im.naturalWidth) c.drawImage(im, -s.w / 2, -s.h / 2, s.w, s.h); c.shadowColor = 'transparent';
  if (label) { c.font = `600 ${Math.max(13, Math.min(18, s.h * 0.32))}px var(--serif), serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; const t = label.length > 16 ? label.slice(0, 15) + '…' : label; c.fillStyle = 'rgba(255,250,238,.45)'; c.fillText(t, 0, 1.3); c.fillStyle = 'rgba(46,34,24,.88)'; c.fillText(t, 0, 0); } // carved: a dark cut with a light lip under it
  c.restore();
}

// ── 1. 기억의 돌 ─────────────────────────────────────────
function mgStones() {
  const T = MS().stones, S = { stack: [], cur: null, fall: null, n: 0, perfect: 0, carved: 0, camY: 0, done: false, words: [] };
  const mk = (i) => { const w = mgR(122, 156), h = w * mgR(0.5, 0.6), tone = mgR(0, 1); return { w, h, img: ['st1.webp', 'st2.webp', 'st3.webp'][i % 3], rot: 0, c1: `hsl(${32 + tone * 10},${14 + tone * 10}%,${70 - tone * 8}%)`, c2: `hsl(${28 + tone * 8},${16 + tone * 8}%,${46 - tone * 8}%)`, flecks: Array.from({ length: 26 }, () => [mgR(-w / 2, w / 2), mgR(-h / 2, h / 2), mgR(-1.6, 1.6)]), label: T.tribes[i], own: false }; };
  const bar = () => { MG.bar.innerHTML = ''; const b1 = document.createElement('button'), b2 = document.createElement('button'); b1.className = 'mgb'; b2.className = 'mgb ghost'; b1.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.9V21h2v-2.1A7 7 0 0 0 19 12h-2Z" fill="currentColor"/></svg><span>${T.mic}</span>`; b2.textContent = T.type; b1.addEventListener('click', listen); b2.addEventListener('click', write); MG.bar.append(b1, b2); };
  const carve = (t) => { t = (t || '').trim(); if (!t || !S.cur) return; S.cur.label = t.slice(0, 40); S.cur.own = true; S.words.push(t); stat('기억의 돌 감사 새김'); mgToast('“' + t.slice(0, 40) + '”', 2.6); };
  const listen = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) { mgToast(T.nomic, 3); write(); return; }
    if (MG.rec) { try { MG.rec.stop(); } catch { /* fine */ } return; }
    const r = new SR(); MG.rec = r; r.lang = { ko: 'ko-KR', en: 'en-US', zh: 'zh-CN', ja: 'ja-JP', vi: 'vi-VN', tl: 'fil-PH', fr: 'fr-FR', de: 'de-DE', es: 'es-ES', ur: 'ur-PK', ar: 'ar-SA' }[LANG] || 'en-US'; r.interimResults = true; r.maxAlternatives = 1;
    const b = MG.bar.querySelector('.mgb'); b.classList.add('rec'); b.querySelector('span').textContent = T.listening; stat('기억의 돌 음성 사용');
    let last = ''; r.onresult = (e) => { last = Array.from(e.results).map((x) => x[0].transcript).join(' '); if (S.cur) S.cur.label = last.slice(0, 40); };
    r.onerror = () => { mgToast(T.nomic, 3); }; r.onend = () => { MG.rec = null; b.classList.remove('rec'); b.querySelector('span').textContent = T.mic; if (last) carve(last); };
    try { r.start(); } catch { MG.rec = null; mgToast(T.nomic, 3); write(); }
  };
  const write = () => { MG.bar.innerHTML = ''; const f = document.createElement('form'); f.className = 'mgw'; f.innerHTML = `<input maxlength="40" placeholder="${T.placeholder}"><button class="mgb" type="submit">${T.ok}</button>`; f.addEventListener('submit', (e) => { e.preventDefault(); carve(f.querySelector('input').value); bar(); }); MG.bar.append(f); setTimeout(() => f.querySelector('input').focus(), 30); };
  S.start = () => { S.stack = []; S.n = 0; S.perfect = 0; S.carved = 0; S.words = []; S.done = false; S.cur = mk(0); S.camY = 0; S.hx = MG.w / 2; S.hy = MG.h * 0.84 - 150; bar(); mgTop(`${T.title}`, `1 / 12`); };
  S.press = () => { if (!S.cur || S.fall || S.done || !Number.isFinite(S.hx)) return; S.fall = { s: S.cur, x: S.hx, y: S.hy, vy: 0 }; S.cur = null; buzz(6); };
  S.step = (dt) => {
    const W = MG.w, H = MG.h, ground = H * 0.84, top = S.stack.length ? S.stack[S.stack.length - 1] : null, topY = top ? top.y - top.s.h / 2 : ground;
    S.camY = damp(S.camY, Math.max(0, H * 0.62 - topY + 0), 4, dt); // the view rises with the pile
    if (S.cur) { const sp = 1.3 + S.n * 0.07; S.hx = W / 2 + Math.sin(MG.t * sp) * Math.min(W * 0.32, 170); S.hy = topY - 150 - S.camY * 0; }
    const f = S.fall; if (f) { f.vy += 1800 * dt; f.y += f.vy * dt; const land = topY - f.s.h / 2;
      if (f.y >= land) { const tx = top ? top.x : W / 2, half = (f.s.w + (top ? top.s.w : f.s.w * 2)) / 2, ov = 1 - Math.abs(f.x - tx) / half;
        if (top && ov < 0.42) { f.slide = (f.slide || 0) + dt; f.x += Math.sign(f.x - tx) * 260 * dt; f.s.rot += Math.sign(f.x - tx) * 2.4 * dt; if (f.y > H + 200 - S.camY) { S.fall = null; S.cur = f.s; f.s.rot = 0; mgToast(T.fell); stat('기억의 돌 미끄러짐'); } }
        else { f.y = land; const off = top ? f.x - tx : 0; if (Math.abs(off) < 9) { S.perfect++; mgToast(T.perfect, 1.2); sfxPick(); } else drum(0.5); f.s.rot = (top ? Math.max(-0.08, Math.min(0.08, off / 600)) : 0); S.stack.push({ s: f.s, x: f.x, y: f.y }); if (f.s.own) S.carved++; S.fall = null; S.n++; buzz(12);
          if (S.n >= 12) { S.done = true; MG.bar.innerHTML = ''; play('chime', 0.6); setTimeout(() => mgAsk(T, () => mgEnd([[T.res[0], 12], [T.res[1], S.perfect], [T.res[2], S.carved]], T.done)), 1400); } else { S.cur = mk(S.n); mgTop(T.title, `${S.n + 1} / 12`); } } }
    }
  };
  S.draw = (c, W, H) => {
    c.save(); c.translate(0, S.camY * 0.35); mgCover(c, 'bg_stones.jpg', W, H + 2); c.restore(); // the painted riverbed drifts down a little as the pile rises
    if (S.camY > 0) { c.fillStyle = `rgba(30,24,30,${Math.min(0.3, S.camY / 1200)})`; c.fillRect(0, 0, W, H); }
    for (const st of S.stack) mgDrawStone(c, st.x, st.y + S.camY, st.s, st.s.label, false);
    if (S.fall) mgDrawStone(c, S.fall.x, S.fall.y + S.camY, S.fall.s, S.fall.s.label, true);
    if (S.cur && !S.done) { c.strokeStyle = 'rgba(255,240,210,.18)'; c.lineWidth = 1; c.setLineDash([3, 6]); c.beginPath(); c.moveTo(S.hx, S.hy + S.camY + 30); c.lineTo(S.hx, H); c.stroke(); c.setLineDash([]); mgDrawStone(c, S.hx, S.hy + S.camY, S.cur, S.cur.label, true); }
  };
  return S;
}

// ── 2. 일곱 번의 나팔 ─────────────────────────────────────
function mgHorn() {
  const T = MS().horn, BEAT = 60 / 88, S = { notes: [], t: -2, hit: 0, total: 0, kept: 0, quiet: 0, acc: [], fx: [], day: 0, end: 0, shout: false, walls: 1, cur: null };
  const build = () => { // seven days: a few blasts and then a stretch of silence; the seventh, seven rounds, then the long blast
    let at = 0; S.notes = []; S.days = [];
    for (let d = 0; d < 7; d++) {
      S.days.push(at); const n = d < 6 ? 4 + d : 12;
      for (let i = 0; i < n; i++) { const long = i % 4 === 3 || (d === 6 && i === n - 1); S.notes.push({ t: at, len: long ? (d === 6 && i === n - 1 ? 3.2 : 1.6) * BEAT : 0, done: false, ok: null }); at += (long ? 2.2 : 1) * BEAT; }
      if (d < 6) { S.notes.push({ t: at + BEAT * 0.5, quiet: true, len: BEAT * 3, broke: false }); at += BEAT * 4.5; }
    }
    S.endAt = at + BEAT; S.total = S.notes.filter((n) => !n.quiet).length; S.quiet = S.notes.filter((n) => n.quiet).length;
  };
  const blast = (long) => { const h = play('shofar', long ? 0.55 : 0.4); if (h) { h.s.playbackRate.value = long ? 1 : 1.12 + Math.random() * 0.06; if (!long) h.g.gain.setTargetAtTime(0, SND.ctx.currentTime + 0.22, 0.05); } return h; };
  S.start = () => { build(); S.t = -2.2; S.hit = 0; S.kept = 0; S.acc = []; S.fx = []; S.end = 0; S.shout = false; S.walls = 1; MG.bar.innerHTML = ''; mgTop(T.day(0), ''); };
  S.press = () => {
    if (S.shout) return; const n = S.notes.find((x) => !x.done && !x.quiet && Math.abs(x.t - S.t) < 0.26);
    const q = S.notes.find((x) => x.quiet && S.t > x.t && S.t < x.t + x.len); if (q && !q.broke) { q.broke = true; mgToast(T.broke, 1.6); buzz([20, 30, 20]); return; }
    if (!n) return; const e = Math.abs(n.t - S.t); n.done = true; n.ok = e < 0.11 ? 2 : 1; S.acc.push(e); S.hit++; S.fx.push({ t: 0, txt: n.ok === 2 ? T.great : T.good }); buzz(8);
    if (n.len) { S.cur = n; S.curH = blast(true); } else blast(false);
  };
  S.release = () => { if (S.cur) { const n = S.cur; S.cur = null; if (S.curH) S.curH.g.gain.setTargetAtTime(0, SND.ctx.currentTime, 0.06); if (S.t < n.t + n.len - 0.25) { n.ok = 1; } } };
  S.step = (dt) => {
    if (S.end) { S.end += dt; S.walls = Math.max(0, 1 - S.end / 2.2); return; }
    S.t += dt; for (const n of S.notes) { if (!n.done && !n.quiet && S.t - n.t > 0.26) { n.done = true; n.ok = 0; S.fx.push({ t: 0, txt: T.miss }); } if (n.quiet && !n.counted && S.t > n.t + n.len) { n.counted = true; if (!n.broke) S.kept++; } }
    const d = S.days.filter((x) => S.t >= x - 0.5).length - 1; if (d !== S.day && d >= 0) { S.day = d; mgTop(T.day(d), ''); }
    if (S.cur && S.t > S.cur.t + S.cur.len && S.curH) { S.curH.g.gain.setTargetAtTime(0, SND.ctx.currentTime, 0.1); S.cur = null; }
    S.fx = S.fx.filter((f) => (f.t += dt) < 0.8);
    if (S.t > S.endAt && !S.shout) { S.shout = true; MG.bar.innerHTML = ''; const b = document.createElement('button'); b.className = 'mgb big'; b.textContent = T.shoutBtn; b.addEventListener('click', () => { MG.bar.innerHTML = ''; play('shout', 0.9); play('collapse', 1); buzz([80, 40, 300]); S.end = 0.001; stat('나팔 게임 외침'); const acc = S.acc.length ? Math.round((S.acc.filter((e) => e < 0.11).length * 100 + S.acc.filter((e) => e >= 0.11).length * 60) / S.total) : 0; setTimeout(() => mgEnd([[T.res[0], `${S.hit} / ${S.total}`], [T.res[1], `${S.kept} / ${S.quiet}`], [T.res[2], `${acc}%`]], T.done), 2600); }); MG.bar.append(b); mgToast(T.shout, 3); }
  };
  S.draw = (c, W, H) => {
    const sh = S.end ? Math.sin(S.end * 60) * 5 * S.walls : 0; c.save(); c.translate(sh, 0); const R = mgCover(c, 'bg_horn.jpg', W, H); c.restore();
    if (S.end) { const [wx, wy] = R.at(0.5, 0.44), k = Math.min(1, S.end / 1.6); // the wall goes down in a rolling cloud of dust
      for (let i = 0; i < 7; i++) { const x = wx + (i - 3) * W * 0.17, r = (60 + i * 7) * (0.6 + k * 1.4), gr = c.createRadialGradient(x, wy, 4, x, wy, r); gr.addColorStop(0, `rgba(214,182,140,${0.85 * k})`); gr.addColorStop(1, 'rgba(214,182,140,0)'); c.fillStyle = gr; c.beginPath(); c.arc(x, wy - k * 20, r, 0, 7); c.fill(); } }
    const ly = H * 0.72, hx = 70, pxs = Math.min(190, W * 0.38); // the lane: rings fly in from the right to the horn on the left
    c.fillStyle = 'rgba(20,16,12,.32)'; c.fillRect(0, ly - 34, W, 68);
    for (const n of S.notes) { const x = hx + (n.t - S.t) * pxs; if (x > W + 80 || x + (n.len || 0) * pxs < -40) continue;
      if (n.quiet) { c.fillStyle = n.broke ? 'rgba(190,90,70,.35)' : 'rgba(230,224,214,.22)'; c.fillRect(x, ly - 30, n.len * pxs, 60); c.fillStyle = 'rgba(255,250,240,.7)'; c.font = '600 13px var(--sans), sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(T.silence, x + 10, ly); continue; }
      if (n.len) { c.fillStyle = n.ok === 0 ? 'rgba(120,100,80,.35)' : 'rgba(241,211,156,.45)'; c.fillRect(x, ly - 9, n.len * pxs, 18); }
      if (!n.done || n.len) { c.beginPath(); c.arc(x, ly, 17, 0, 7); c.fillStyle = n.done ? (n.ok ? 'rgba(255,236,190,.35)' : 'rgba(120,100,80,.4)') : '#f1d39c'; c.fill(); c.beginPath(); c.arc(x, ly, 9, 0, 7); c.fillStyle = 'rgba(120,80,30,.55)'; c.fill(); } }
    const pulse = MG.down ? 1.12 : 1; c.save(); c.translate(hx, ly); c.scale(pulse, pulse); c.beginPath(); c.arc(0, 0, 26, 0, 7); c.fillStyle = 'rgba(255,240,205,.22)'; c.fill(); c.restore();
    if (!MG.hornImg) { MG.hornImg = new Image(); MG.hornImg.src = '/assets/run/horn.png'; } if (MG.hornImg.complete) c.drawImage(MG.hornImg, hx - 30, ly - 30, 60, 60);
    for (const f of S.fx) { c.globalAlpha = 1 - f.t / 0.8; c.fillStyle = '#fff3da'; c.font = '700 16px var(--sans), sans-serif'; c.textAlign = 'center'; c.fillText(f.txt, hx, ly - 48 - f.t * 30); c.globalAlpha = 1; }
    const pr = Math.max(0, Math.min(1, S.t / S.endAt)); c.fillStyle = 'rgba(255,240,210,.18)'; c.fillRect(20, H - 26, W - 40, 4); c.fillStyle = '#f1d39c'; c.fillRect(20, H - 26, (W - 40) * pr, 4);
  };
  return S;
}

// ── 3. 라합의 붉은 줄 ─────────────────────────────────────
function mgCord() {
  const T = MS().cord, S = { men: 0, y: 0, seen: 0, t: 0, held: false, freeze: 0, done: false, tie: false, tied: 0, torches: [], stars: Array.from({ length: 70 }, () => [Math.random(), Math.random() * 0.5, Math.random()]) };
  S.start = () => { S.men = 0; S.y = 0; S.seen = 0; S.t = 0; S.done = false; S.tie = false; S.tied = 0; S.freeze = 0; S.torches = [{ ph: 0, sp: 0.42, amp: 0.38 }, { ph: 2.4, sp: 0.31, amp: 0.3 }]; mgTop(T.title, '0 / 2'); MG.bar.innerHTML = ''; };
  const geo = (W, H) => { const im = mgImg('bg_cord.jpg'), iw = im.naturalWidth || 864, ih = im.naturalHeight || 1536, k = Math.max(W / iw, H / ih), ox = (W - iw * k) / 2, oy = (H - ih * k) / 2; return { x: ox + 0.553 * iw * k, top: oy + 0.29 * ih * k, bot: oy + 0.9 * ih * k }; }; // the window sill in the painting, and the foot of the wall
  const torchAt = (tr, W, H) => { const g = geo(W, H); return [g.x + Math.sin(MG.t * tr.sp + tr.ph) * W * tr.amp, g.top + 40 + (0.5 + 0.5 * Math.sin(MG.t * tr.sp * 1.7 + tr.ph * 2)) * (g.bot - g.top - 60)]; };
  S.press = (x, y) => { if (S.tie) { const g = geo(MG.w, MG.h); if (Math.hypot(x - g.x, y - (g.top - 20)) < 110) { S.tie = false; S.tied = 0.001; play('chime', 0.6); buzz(20); stat('라합 붉은 줄 맴'); setTimeout(() => mgEnd([[T.res[0], 2], [T.res[1], S.seen], [T.res[2], Math.round(S.t) + 's']], T.done), 1800); } } };
  S.step = (dt) => {
    const W = MG.w, H = MG.h, g = geo(W, H); if (S.tied) { S.tied += dt; return; } if (S.done) return; S.t += dt;
    if (S.freeze > 0) { S.freeze -= dt; return; }
    const moving = MG.down && !S.tie; if (moving) S.y = Math.min(1, S.y + dt * 0.16);
    const py = g.top + 30 + S.y * (g.bot - g.top - 30);
    for (const tr of S.torches) { const [tx, ty] = torchAt(tr, W, H), r = Math.min(W, H) * 0.13; if (moving && Math.hypot(tx - g.x, ty - py) < r) { S.seen++; S.y = Math.max(0, S.y - 0.18); S.freeze = 1.1; mgToast(T.caught, 1.5); buzz([30, 30, 60]); stat('라합 게임 들킴'); break; } }
    if (S.y >= 1) { S.men++; mgTop(T.title, `${S.men} / 2`); mgToast(T.safe, 2.4); sfxPick(); S.y = 0; S.freeze = 1.4; if (S.men >= 2) { S.done = true; setTimeout(() => { S.tie = true; mgToast(T.tie, 4); }, 1500); } }
  };
  S.draw = (c, W, H) => {
    const g = geo(W, H); mgCover(c, 'bg_cord.jpg', W, H);
    for (const tr of S.torches) { const [tx, ty] = torchAt(tr, W, H), r = Math.min(W, H) * 0.13, gr = c.createRadialGradient(tx, ty, 4, tx, ty, r); gr.addColorStop(0, 'rgba(255,196,120,.5)'); gr.addColorStop(0.6, 'rgba(255,170,80,.16)'); gr.addColorStop(1, 'rgba(255,170,80,0)'); c.fillStyle = gr; c.beginPath(); c.arc(tx, ty, r, 0, 7); c.fill(); c.fillStyle = '#ffe2a8'; c.beginPath(); c.arc(tx, ty, 3.5 + Math.sin(MG.t * 20) * 0.6, 0, 7); c.fill(); }
    const py = g.top + 30 + S.y * (g.bot - g.top - 30), cordTo = S.tied ? g.top + 70 : S.done ? g.top + 4 : py - 10;
    c.strokeStyle = S.tied ? `rgba(220,40,40,${0.8 + 0.2 * Math.sin(MG.t * 4)})` : '#b8262a'; c.lineWidth = S.tied ? 5 : 3; c.beginPath(); c.moveTo(g.x + 14, g.top); c.lineTo(g.x + 14, cordTo); c.stroke();
    if (S.tied) { const gr = c.createRadialGradient(g.x, g.top - 20, 6, g.x, g.top - 20, 90 + S.tied * 30); gr.addColorStop(0, 'rgba(240,70,60,.35)'); gr.addColorStop(1, 'rgba(240,70,60,0)'); c.fillStyle = gr; c.beginPath(); c.arc(g.x, g.top - 20, 90 + S.tied * 30, 0, 7); c.fill(); }
    const spy = mgImg('spy.webp'), sh2 = Math.min(110, H * 0.13), sw = sh2 * 0.67;
    if (!S.done && S.men < 2 && spy.complete) c.drawImage(spy, g.x + 14 - sw * 0.553, py - sh2 * 0.45, sw, sh2);
    for (let i = 0; i < S.men; i++) { if (!spy.complete) break; c.globalAlpha = 0.85; c.drawImage(spy, W * 0.06 + i * sw * 0.7, g.bot - sh2 * 0.95, sw * 0.8, sh2 * 0.8); c.globalAlpha = 1; }
    if (S.tie) { const a = 0.35 + 0.3 * Math.sin(MG.t * 5), gr = c.createRadialGradient(g.x, g.top - 20, 10, g.x, g.top - 20, 70); gr.addColorStop(0, `rgba(255,226,170,${a})`); gr.addColorStop(1, 'rgba(255,226,170,0)'); c.fillStyle = gr; c.beginPath(); c.arc(g.x, g.top - 20, 70, 0, 7); c.fill(); }
  };
  return S;
}


// the child's question (Joshua 4:6–7): what the stones mean, answered before the result
function mgAsk(T, next) {
  const opts = T.answers.map((a, i) => [a, i]).sort(() => Math.random() - 0.5);
  mgPanel(`<small class="rcap">${T.askRef}</small><h2 style="font-size:20px">${T.ask.replace('\n', '<br>')}</h2>`, []);
  const row = MG.panel.querySelector('.row'); row.style.flexDirection = 'column'; row.style.gap = '8px';
  for (const [[text, ok]] of opts) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small ghost'; b.style.whiteSpace = 'normal'; b.style.lineHeight = '1.35'; b.textContent = text;
    b.addEventListener('click', () => { stat('기억의 돌 아이 질문:' + (ok ? '맞음' : '다름')); if (ok) { play('chime', 0.5); sfxPick(); } else drum(0.4);
      mgPanel(`<small class="rcap">${T.askRef}</small><h2 style="font-size:19px">${ok ? '✓' : ''} ${T.answers[0][0]}</h2><p>${ok ? T.right : T.wrong}</p>`, [['→', next]]); });
    row.append(b); }
}

// ── 4. 행렬을 세우라 (Joshua 6:6–9): set the procession in order, then turn road pieces to join the camp to the city ──
function mgOrder() {
  const T = MS().order, N = 5, S = { phase: 1, slots: [null, null, null, null], deck: [], tries: 0, turns: 0, t0: 0, shake: 0, grid: [], lit: new Set(), walk: -1, path: [], done: false, pop: [] };
  const R = (m) => ((m << 1) | (m >> 3)) & 15, DIR = [[-1, 0, 1, 4], [0, 1, 2, 8], [1, 0, 4, 1], [0, -1, 8, 2]]; // N E S W: row step, col step, my bit, its bit
  const makeGrid = () => { // a winding road from the camp (below the bottom-left piece) to the city (above the top-right), the rest random pieces, all turned at random
    let path = null; for (let tries = 0; tries < 200 && !path; tries++) { const seen = new Set(), st = [[N - 1, 0]]; const go = (r, c) => { if (r === 0 && c === N - 1) return true; for (const d of DIR.slice().sort(() => Math.random() - 0.5)) { const nr = r + d[0], nc = c + d[1], k = nr * N + nc; if (nr < 0 || nc < 0 || nr >= N || nc >= N || seen.has(k)) continue; seen.add(k); st.push([nr, nc]); if (go(nr, nc)) return true; st.pop(); } return false; }; seen.add((N - 1) * N); if (go(N - 1, 0) && st.length >= N * 2 + 1 && st.length <= 15) path = st; }
    if (!path) path = [[4, 0], [3, 0], [2, 0], [1, 0], [0, 0], [0, 1], [0, 2], [0, 3], [0, 4]];
    const m = Array(N * N).fill(0), on = new Set();
    path.forEach(([r, c], i) => { let b = 0; const nb = (q) => { const [qr, qc] = q; DIR.forEach((d) => { if (r + d[0] === qr && c + d[1] === qc) b |= d[2]; }); }; if (i === 0) b |= 4; else nb(path[i - 1]); if (i === path.length - 1) b |= 1; else nb(path[i + 1]); m[r * N + c] = b; on.add(r * N + c); });
    for (let k = 0; k < N * N; k++) if (!on.has(k)) m[k] = Math.random() < 0.5 ? 5 : 3;
    S.grid = m.map((b) => { let x = b; const n = 1 + Math.floor(Math.random() * 3); for (let i = 0; i < n; i++) x = R(x); return { b: x, rot: 0, ang: 0 }; }); S.sol = path; light();
  };
  const light = () => { // which pieces the road reaches from the camp
    S.lit = new Set(); const st = []; if (S.grid[(N - 1) * N].b & 4) { st.push((N - 1) * N); S.lit.add((N - 1) * N); }
    while (st.length) { const k = st.pop(), r = Math.floor(k / N), c = k % N, b = S.grid[k].b; for (const d of DIR) { if (!(b & d[2])) continue; const nr = r + d[0], nc = c + d[1]; if (nr < 0 || nc < 0 || nr >= N || nc >= N) continue; const q = nr * N + nc; if (S.lit.has(q) || !(S.grid[q].b & d[3])) continue; S.lit.add(q); st.push(q); } }
    S.won = S.lit.has(N - 1) && (S.grid[N - 1].b & 1);
  };
  const lay = (W, H) => { // where things sit on this screen
    const top = 112, slotW = Math.min(W * 0.21, 110), gap = Math.min(10, W * 0.02), x0 = (W - (slotW * 4 + gap * 3)) / 2;
    const cardW = Math.min(W * 0.4, 190), cy = top + slotW + 120;
    const gs = Math.min(W * 0.88, H - 260, 460), gx = (W - gs) / 2, gy = Math.max(150, (H - gs) / 2 + 20);
    return { slotW, gap, x0, top, cardW, cy, gs, gx, gy, ts: gs / N };
  };
  S.start = () => { S.phase = 1; S.slots = [null, null, null, null]; S.deck = [0, 1, 2, 3].sort(() => Math.random() - 0.5); if (S.deck.join() === '0,1,2,3') S.deck.reverse(); S.tries = 0; S.turns = 0; S.t0 = MG.t; S.done = false; S.walk = -1; mgTop(T.title, T.p1); MG.bar.innerHTML = ''; };
  const check = () => { S.tries++; if (S.slots.every((v, i) => v === i)) { play('chime', 0.5); sfxPick(); mgToast(T.right, 1.6); stat('행렬 순서 맞춤:' + S.tries); setTimeout(() => { S.phase = 2; makeGrid(); mgTop(T.title, T.p2); }, 1300); }
    else { S.shake = 0.5; drum(0.4); buzz(30); mgToast(S.tries >= 2 ? T.hint : T.wrong, 2.4); setTimeout(() => { S.slots.forEach((v, i) => { if (v !== i && v != null) { S.deck.push(v); S.slots[i] = null; } }); }, 600); } };
  S.press = (x, y) => {
    const L = lay(MG.w, MG.h);
    if (S.phase === 1) {
      for (let i = 0; i < 4; i++) { const sx = L.x0 + i * (L.slotW + L.gap); if (x > sx && x < sx + L.slotW && y > L.top && y < L.top + L.slotW && S.slots[i] != null) { S.deck.push(S.slots[i]); S.slots[i] = null; buzz(6); return; } }
      S.deck.forEach((v, j) => { const [cx, cy] = cardAt(L, j); if (Math.abs(x - cx) < L.cardW / 2 && Math.abs(y - cy) < L.cardW / 2) { const e = S.slots.indexOf(null); if (e < 0) return; S.slots[e] = v; S.deck.splice(j, 1); drum(0.3); buzz(8); if (S.slots.every((q) => q != null)) setTimeout(check, 350); } });
      return;
    }
    if (S.phase === 2 && S.walk < 0) { const c = Math.floor((x - L.gx) / L.ts), r = Math.floor((y - L.gy) / L.ts); if (c < 0 || r < 0 || c >= N || r >= N) return; const g = S.grid[r * N + c]; g.b = R(g.b); g.rot += Math.PI / 2; S.turns++; buzz(5); drum(0.18); light();
      if (S.won) { S.walk = 0; S.path = trace(); play('shofar', 0.45); mgToast(T.walk, 2); stat('행렬 길 이음:' + S.turns); } }
  };
  const trace = () => { // the road from the camp to the city, piece by piece, for the procession to walk
    const out = [], seen = new Set(); let k = (N - 1) * N, from = 4; while (k != null && !seen.has(k)) { seen.add(k); out.push(k); const r = Math.floor(k / N), c = k % N, b = S.grid[k].b; let nx = null; for (const d of DIR) { if (d[2] === from || !(b & d[2])) continue; const nr = r + d[0], nc = c + d[1]; if (nr < 0 || nc < 0 || nr >= N || nc >= N) continue; const q = nr * N + nc; if (S.lit.has(q) && !seen.has(q) && (S.grid[q].b & d[3])) { nx = q; from = d[3]; break; } } k = nx; } return out; };
  const cardAt = (L, j) => { const col = j % 2, row = Math.floor(j / 2); return [MG.w / 2 + (col - 0.5) * (L.cardW + 14), L.cy + row * (L.cardW + 34)]; };
  S.step = (dt) => { if (S.shake > 0) S.shake -= dt; S.grid.forEach((g) => { g.ang = damp(g.ang, g.rot, 14, dt); }); if (S.walk >= 0 && !S.done) { S.walk += dt * 2.2; if (S.walk > S.path.length + 1.5) { S.done = true; play('chime', 0.6); mgEnd([[T.res[0], S.tries], [T.res[1], S.turns], [T.res[2], Math.round(MG.t - S.t0) + T.sec]], T.done); } } };
  const card = (c, v, x, y, w, alpha = 1) => { const im = mgImg('pc' + v + '.webp'); c.save(); c.globalAlpha = alpha; c.shadowColor = 'rgba(0,0,0,.4)'; c.shadowBlur = 12; c.shadowOffsetY = 4; c.fillStyle = '#efe2c6'; c.beginPath(); if (c.roundRect) c.roundRect(x - w / 2, y - w / 2, w, w, 12); else c.rect(x - w / 2, y - w / 2, w, w); c.fill(); c.shadowColor = 'transparent'; c.clip(); if (im.complete && im.naturalWidth) c.drawImage(im, x - w / 2, y - w / 2, w, w);
    c.fillStyle = 'rgba(30,22,14,.62)'; c.fillRect(x - w / 2, y + w / 2 - Math.max(22, w * 0.2), w, Math.max(22, w * 0.2)); c.fillStyle = '#f6e7c8'; c.font = `600 ${Math.max(11, Math.min(15, w * 0.085))}px Pretendard, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(T.cards[v], x, y + w / 2 - Math.max(11, w * 0.1)); c.restore(); };
  S.draw = (c, W, H) => {
    mgCover(c, 'bg_order.jpg', W, H); c.fillStyle = 'rgba(24,18,14,.38)'; c.fillRect(0, 0, W, H); const L = lay(W, H);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(246,231,200,.9)'; c.font = '500 13px Pretendard, sans-serif';
    if (S.phase === 1) {
      c.fillText(T.verse.replace('\n', ' ').replace(/[“”]/g, ''), W / 2, L.top - 26, W - 30);
      const sh = S.shake > 0 ? Math.sin(S.shake * 60) * 6 : 0;
      for (let i = 0; i < 4; i++) { const sx = L.x0 + i * (L.slotW + L.gap) + (S.slots[i] != null && S.slots[i] !== i ? sh : 0); c.fillStyle = 'rgba(246,231,200,.12)'; c.beginPath(); if (c.roundRect) c.roundRect(sx, L.top, L.slotW, L.slotW, 12); else c.rect(sx, L.top, L.slotW, L.slotW); c.fill();
        if (S.slots[i] != null) card(c, S.slots[i], sx + L.slotW / 2, L.top + L.slotW / 2, L.slotW); else { c.fillStyle = 'rgba(246,231,200,.5)'; c.font = '700 22px Pretendard, sans-serif'; c.fillText(String(i + 1), sx + L.slotW / 2, L.top + L.slotW / 2); } }
      c.font = '600 12px Pretendard, sans-serif'; c.fillStyle = 'rgba(246,231,200,.8)'; c.fillText('← ' + T.front, L.x0 + 22, L.top + L.slotW + 16); c.fillText(T.rear + ' →', L.x0 + L.slotW * 4 + L.gap * 3 - 22, L.top + L.slotW + 16);
      S.deck.forEach((v, j) => { const [x, y] = cardAt(L, j); card(c, v, x, y, L.cardW); });
      return;
    }
    // phase 2: the road pieces
    const { gx, gy, ts, gs } = L; c.fillStyle = 'rgba(20,16,12,.35)'; c.beginPath(); if (c.roundRect) c.roundRect(gx - 8, gy - 8, gs + 16, gs + 16, 16); else c.rect(gx - 8, gy - 8, gs + 16, gs + 16); c.fill();
    const lab = (t, x, y) => { c.font = '700 14px Pretendard, sans-serif'; c.fillStyle = '#f6e7c8'; c.fillText(t, x, y); };
    lab('⛺ ' + T.camp, gx + ts / 2, gy + gs + 26); lab('🏰 ' + T.city, gx + gs - ts / 2, gy - 26);
    for (let k = 0; k < N * N; k++) { const r = Math.floor(k / N), cc = k % N, g = S.grid[k], x = gx + cc * ts + ts / 2, y = gy + r * ts + ts / 2, on = S.lit.has(k);
      c.save(); c.translate(x, y); c.fillStyle = on ? 'rgba(232,206,150,.92)' : 'rgba(214,190,150,.78)'; c.beginPath(); if (c.roundRect) c.roundRect(-ts / 2 + 3, -ts / 2 + 3, ts - 6, ts - 6, 9); else c.rect(-ts / 2 + 3, -ts / 2 + 3, ts - 6, ts - 6); c.fill();
      c.rotate(g.ang - g.rot); // ease the turn
      const b = g.b; c.lineCap = 'round'; c.strokeStyle = on ? '#8a5a22' : '#7a6650'; c.lineWidth = ts * 0.26; c.beginPath(); for (const [dx, dy, bit] of [[0, -1, 1], [1, 0, 2], [0, 1, 4], [-1, 0, 8]]) if (b & bit) { c.moveTo(0, 0); c.lineTo(dx * ts / 2, dy * ts / 2); } c.stroke();
      if (on) { c.strokeStyle = 'rgba(255,226,150,.55)'; c.lineWidth = ts * 0.08; c.stroke(); }
      c.restore(); }
    if (S.walk >= 0) { // the procession: four small figures walking the road in order
      for (let j = 0; j < 4; j++) { const f = S.walk - j * 0.55; if (f < 0 || f > S.path.length - 0.01) continue; const i = Math.floor(f), u = f - i, a = S.path[i], b2 = S.path[Math.min(S.path.length - 1, i + 1)], ax = gx + (a % N) * ts + ts / 2, ay = gy + Math.floor(a / N) * ts + ts / 2, bx = gx + (b2 % N) * ts + ts / 2, by = gy + Math.floor(b2 / N) * ts + ts / 2;
        c.fillStyle = ['#c9a36a', '#f4efe2', '#3b5f9e', '#a88a5e'][j]; c.beginPath(); c.arc(ax + (bx - ax) * u, ay + (by - ay) * u, ts * 0.13, 0, 7); c.fill(); c.strokeStyle = 'rgba(40,28,16,.7)'; c.lineWidth = 2; c.stroke(); } }
  };
  return S;
}
const MG_GAMES = { stones: mgStones, horn: mgHorn, cord: mgCord, order: mgOrder };

// tap a glowing doorway anywhere on screen and you go straight in: no need to walk up to it
function hitPortal(sx, sy) {
  if (G.phase !== 'play' || !G.collapsed || G.stage < 5) return null; let best = null, bd = 80;
  const test = (s, fn) => { if (!s || !s.visible) return; const d3 = Math.hypot(s.position.x - P.x, s.position.z - P.z); if (d3 > 45) return; V1.copy(s.position).project(camera); if (V1.z > 1) return; const d = Math.hypot((V1.x * 0.5 + 0.5) * innerWidth - sx, (-V1.y * 0.5 + 0.5) * innerHeight - sy); if (d < bd) { bd = d; best = fn; } };
  RUN_GLOW.forEach((s, i) => test(s, () => { const p = (WORLD.houseSpots || [])[RUN_DOORS[i]]; if (p) { stat('포탈 탭:race'); runEnter(p); } }));
  MG.glow.forEach((s, i) => test(s, () => { const [k, game] = MG_DOORS[i]; stat('포탈 탭:' + game); mgEnter(game, k); }));
  return best;
}

// a painted clay plaque over each game's doorway, with the game's name under it, so the houses can be told apart
const PLAQ = { made: false, list: [] }, PLAQ_SIZE = { race: [1.0, 1.04], stones: [0.64, 1.15], horn: [0.42, 1.3], cord: [1.38, 0.96], order: [1.14, 1.03] };
function housePlaques() {
  const show = !!G.collapsed && G.phase !== 'title'; if (!PLAQ.made) { if (!show || !WORLD.houseSpots) return; PLAQ.made = true;
    const names = { race: RS.title, stones: MS().stones.title, horn: MS().horn.title, cord: MS().cord.title, order: MS().order.title };
    const doors = RUN_DOORS.map((k) => [k, 'race']).concat(MG_DOORS);
    for (const [k, game] of doors) { const p = WORLD.houseSpots[k]; if (!p) continue; const d = runDoor(p), [x, z] = d.at(d.lx, d.hz + 0.16), gy = groundY(x, z), g = new THREE.Group();
      const t = texLoader.load(`/assets/mg/em_${game}.webp?v=2`); t.colorSpace = THREE.SRGBColorSpace;
      const [ew, eh] = PLAQ_SIZE[game] || [1, 1]; // each plaque its own shape: a round gold medallion, an arched stele, a tall ivory pennant, a wide clay lintel, a faience triangle
      const em = new THREE.Mesh(new THREE.PlaneGeometry(ew, eh), new THREE.MeshStandardMaterial({ map: t, transparent: true, alphaTest: 0.4, roughness: 0.9, side: THREE.DoubleSide })); em.position.y = 0.04 + eh / 2; g.add(em);
      const lt = canvasTex(512, 112, (c, w, h) => { c.font = '700 54px Pretendard, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = 'rgba(20,16,12,.55)'; c.beginPath(); if (c.roundRect) c.roundRect(16, 10, w - 32, h - 20, 46); else c.rect(16, 10, w - 32, h - 20); c.fill(); c.fillStyle = '#f6e7c8'; c.fillText(names[game], w / 2, h / 2 + 2); });
      const lb = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.37), new THREE.MeshBasicMaterial({ map: lt, transparent: true, depthWrite: false, side: THREE.DoubleSide })); lb.position.y = -0.18; g.add(lb);
      g.position.set(x, gy + Math.max(2.75, 0.6 * d.H), z); g.rotation.y = p[2]; g.visible = false; scene.add(g); PLAQ.list.push(g); } }
  for (const g of PLAQ.list) g.visible = show;
}
