
// ── exhibition mode: the whole walk plays by itself, start to end, again and again ──
// Opened with ?kiosk (or the small "exhibition" button on the title). It walks by the auto walk, picks a wall, blows the horn, lays the
// stone in silence, goes on to the sunrise, and at the end starts over (a fresh page, so nothing is carried over). It plays silent:
// a browser lets sound start only from a touch. A touch anywhere stops the loop and brings the first menu, with sound, for the visitor.
// If a visitor walks away mid-way, after a while with no touch the loop comes back by itself.
const KIOSK = { on: false, idle: 0, t: 0, last: 0, at: {} };
const KIOSK_IDLE = 150; // seconds without a touch before a visitor's game goes back to the loop
function kioskLabel() { return LANG === 'ko' ? '전시 모드 (자동 반복)' : 'Exhibition mode (loops)'; }
function kioskReady() {
  autoWaitStart();
  try { if (qs.has('kiosk')) sessionStorage.setItem('jericho:kiosk', '1'); } catch { /* private mode */ }
  let armed = false; try { armed = sessionStorage.getItem('jericho:kiosk') === '1'; } catch { /* fine */ }
  if (false) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost small'; b.id = 'kioskBtn'; b.textContent = kioskLabel(); b.style.cssText = 'margin-top:14px;opacity:.55;font-size:12px';
    b.addEventListener('click', (e) => { e.stopPropagation(); try { sessionStorage.setItem('jericho:kiosk', '1'); } catch { /* fine */ } location.href = location.pathname + '?kiosk'; }); $('#startRow').append(b); }
  if (armed) { // a visitor's own game: back to the loop when no one has touched it for a while
    const poke = () => { KIOSK.last = performance.now(); }; poke(); ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => addEventListener(ev, poke, { passive: true, capture: true }));
    setInterval(() => { if (!KIOSK.on && performance.now() - KIOSK.last > KIOSK_IDLE * 1000 && !(MG.on || RUN.on)) location.href = location.pathname + '?kiosk'; }, 5000); }
  if (qs.has('kiosk')) kioskStart();
}
function kioskStart() {
  KIOSK.on = true; document.body.classList.add('kiosk'); SET.voice = false; stat && stat('전시 모드 시작');
  begin('easy'); setAuto(true, true);
  const stop = (e) => { if (!KIOSK.on) return; e.preventDefault(); e.stopPropagation(); KIOSK.on = false; location.href = location.pathname; }; // the visitor's turn: a fresh start at the first menu
  setTimeout(() => ['pointerdown', 'keydown'].forEach((ev) => addEventListener(ev, stop, { capture: true })), 800);
  setInterval(kioskTick, 500);
}
function kioskWait(key, sec) { const n = performance.now() / 1000; if (KIOSK.at[key] == null) KIOSK.at[key] = n; if (n - KIOSK.at[key] >= sec) { KIOSK.at[key] = null; return true; } return false; }
function kioskTick() {
  if (!KIOSK.on) return; const vis = (id) => { const e = $(id); return e && !e.hidden; };
  if (G.phase === 'intro') { if (kioskWait('intro', 14) && typeof endIntro === 'function') endIntro(); } else KIOSK.at.intro = null;
  if (vis('#choose')) { if (kioskWait('fear', 3.5)) pickFear(FEARS[Math.floor(Math.random() * FEARS.length)]); } else KIOSK.at.fear = null;
  if (ACT.on && !ACT.going && G.phase === 'play') { if (kioskWait('horn', 3)) pressAction(); } else KIOSK.at.horn = null;
  if (vis('#write')) { if (kioskWait('write', 5)) closeWrite(''); } else KIOSK.at.write = null;
  if (vis('#card') && !G.ended) { if (kioskWait('card', 8)) goOn(); } else KIOSK.at.card = null;
  if (G.phase === 'play' && !AUTO.on && G.target) { if (kioskWait('auto', 2)) setAuto(true, true); } else KIOSK.at.auto = null;
  if (G.ended) { if (kioskWait('end', 16)) location.href = location.pathname + '?kiosk'; }
  if (G.paused) togglePause();
}

// the last page: left alone for a while, it goes back to the first menu for the next person (any touch keeps it)
const ENDIDLE = { last: 0, on: false };
function endIdleWatch() {
  if (ENDIDLE.on) return; ENDIDLE.on = true; ENDIDLE.last = performance.now();
  ['pointerdown', 'keydown', 'touchstart', 'input'].forEach((ev) => addEventListener(ev, () => { ENDIDLE.last = performance.now(); }, { passive: true, capture: true }));
  setInterval(() => { if (G.ended && !(MG.on || RUN.on) && $('#end') && !$('#end').hidden && performance.now() - ENDIDLE.last > 75000) { drop('jericho:save'); location.href = location.pathname; } }, 3000);
}

// in the auto walk, nothing waits for ever: the question of the wall, the line for the stone and the card each go on by themselves after a while,
// with the seconds shown quietly under them; a touch on the screen starts the count again, and typing in the stone's line holds it
const AUTOWAIT = { at: {}, on: false };
function autoWaitStart() {
  if (AUTOWAIT.on) return; AUTOWAIT.on = true;
  if (!$('#autoNoteCss')) { const st = document.createElement('style'); st.id = 'autoNoteCss'; st.textContent = '.autoNote{font:400 12px/1.4 var(--sans);opacity:.55;margin:12px 0 0;text-align:center}'; document.head.append(st); }
  addEventListener('pointerdown', () => { AUTOWAIT.at = {}; }, { capture: true, passive: true });
  setInterval(autoWaitTick, 250);
}
function autoWaitTick() {
  const ko = LANG === 'ko', now = performance.now() / 1000, on = AUTO.easy && !KIOSK.on && !G.ended;
  const handle = (id, sec, fn, hold, word) => { const box = $(id), vis = box && !box.hidden; let note = box && box.querySelector('.autoNote');
    if (!vis || !on) { AUTOWAIT.at[id] = null; if (note) note.hidden = true; return; }
    if (hold && hold()) { AUTOWAIT.at[id] = null; if (note) note.hidden = true; return; }
    if (AUTOWAIT.at[id] == null) AUTOWAIT.at[id] = now; const left = Math.ceil(sec - (now - AUTOWAIT.at[id]));
    if (!note) { note = document.createElement('p'); note.className = 'autoNote'; (box.querySelector('.panel') || box).append(note); }
    note.hidden = false; note.textContent = word(Math.max(0, left));
    if (left <= 0) { AUTOWAIT.at[id] = null; note.hidden = true; fn(); } };
  handle('#choose', 20, () => { stat('자동 선택:여리고'); pickFear(FEARS[Math.floor(Math.random() * FEARS.length)]); }, null, (n) => (ko ? `고르지 않으면 ${n}초 뒤 자동으로 골라 넘어갑니다` : `If you do not choose, one is chosen for you in ${n}s`));
  handle('#write', 25, () => { stat('자동 넘김:돌'); closeWrite(''); }, () => { const t = $('#note'); return t && (document.activeElement === t || t.value.trim()); }, (n) => (ko ? `${n}초 뒤 말없이 돌을 놓습니다` : `The stone is laid in silence in ${n}s`));
  handle('#card', 30, () => { stat('자동 넘김:카드'); goOn(); }, null, (n) => (ko ? `${n}초 뒤 다시 나아갑니다` : `Going on again in ${n}s`));
}
