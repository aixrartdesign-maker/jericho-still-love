/**
 * The Worker entry — everything that is not a static file lands here.
 *
 * Its whole job is routing a WebSocket upgrade to the right room. Static files
 * (`dist/client`) are served by the platform BEFORE this runs, so `/`,
 * `/client.js` and friends never reach this code.
 *
 * The `Room` re-export is required: a Durable Object class must be exported from
 * the Worker's entry module or the class does not ship and the deploy fails.
 */

import type { Env } from "./env";
import { Room } from "./room";
import { DAYS, LOG } from "./updates";

export { Room };

/** `/ws` and `/ws/<room>` — the only server-side route a game has by default. */
const WS_PREFIX = "/ws";

/**
 * A room name comes from the URL, so it is untrusted: it is used as a Durable
 * Object name, and an unbounded or exotic value would let anyone mint unlimited
 * rooms with unreadable ids. Restrict it to a short, boring label.
 */
const ROOM_RE = /^[A-Za-z0-9_-]{1,64}$/;
const DEFAULT_ROOM = "main";

/**
 * Digital Asset Links for the Android app (a Trusted Web Activity). It lets the app open
 * this site full screen, without a browser bar. The first fingerprint is the app's upload
 * key; when the app is published with Play App Signing, add the fingerprint Play Console
 * shows under "App signing key certificate".
 */
const ASSET_LINKS = JSON.stringify([
  {
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "app.higgsfield.jericho_still_love.twa",
      sha256_cert_fingerprints: [
        "16:1F:58:ED:3D:AB:39:73:47:E0:1E:CC:59:03:59:56:9D:1B:EE:7D:80:0D:4A:87:9E:32:7C:BC:93:18:F1:EE",
      ],
    },
  },
]);


/**
 * The visitor survey. Answers are anonymous (no name, no account) and live in this
 * site's D1 database. `/api/survey.csv?key=…` hands them to a Google Sheet via
 * =IMPORTDATA(); the key keeps the list away from anyone who only has the site URL.
 */
const SURVEY_KEY = "REPLACE_WITH_YOUR_OWN_KEY";
const SURVEY_SQL = "CREATE TABLE IF NOT EXISTS survey (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, lang TEXT, device TEXT, fear TEXT, minutes REAL, q1 INTEGER, q2 INTEGER, q3 INTEGER, q4 INTEGER, comment TEXT)";
const csvCell = (v: unknown) => { const t = v == null ? "" : String(v); return /[",\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
const score = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null; };
const word = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : null);

async function survey(request: Request, env: Env, url: URL): Promise<Response> {
  await env.DB.prepare(SURVEY_SQL).run();
  try { await env.DB.prepare("ALTER TABLE survey ADD COLUMN country TEXT").run(); } catch { /* already there */ }
  if (request.method === "POST") {
    let b: Record<string, unknown>;
    try { b = await request.json(); } catch { return new Response("bad json", { status: 400 }); }
    const q = [score(b.q1), score(b.q2), score(b.q3), score(b.q4)];
    if (q.every((x) => x === null)) return new Response("empty", { status: 400 });
    const min = Number(b.minutes);
    const country = word((request as unknown as { cf?: { country?: string } }).cf?.country, 4);
    await env.DB.prepare("INSERT INTO survey (at, lang, device, fear, minutes, q1, q2, q3, q4, comment, country) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .bind(new Date().toISOString(), word(b.lang, 8), word(b.device, 12), word(b.fear, 24), Number.isFinite(min) ? Math.round(Math.max(0, Math.min(600, min)) * 10) / 10 : null, q[0], q[1], q[2], q[3], word(b.comment, 300), country)
      .run();
    return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
  }
  if (request.method === "GET" && url.pathname === "/api/survey.csv") {
    if (url.searchParams.get("key") !== SURVEY_KEY) return new Response("forbidden", { status: 403 });
    const { results } = await env.DB.prepare("SELECT * FROM survey ORDER BY id").all();
    const head = ["번호", "응답 시각(UTC)", "언어", "기기", "선택한 여리고", "체험 시간(분)", "전체 만족", "위로·의미", "조작 쉬움", "추천 의향", "한 줄 소감"];
    const cols = ["id", "at", "lang", "country", "device", "fear", "minutes", "q1", "q2", "q3", "q4", "comment"];
    const body = [head.join(","), ...results.map((r) => cols.map((c) => csvCell((r as Record<string, unknown>)[c])).join(","))].join("\r\n");
    return new Response("\ufeff" + body, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store" } });
  }
  return new Response("not found", { status: 404 });
}

/**
 * Visit counts. One row per visit (a random id made in the page), updated while it plays:
 * the furthest scene and day, which buttons were pressed, which people and animals were
 * tapped, and what was written. The IP is never stored: only a salted hash, enough to tell
 * one device's network from another. `/api/stats?key=…` is the dashboard.
 */
const STATS_SQL = "CREATE TABLE IF NOT EXISTS stats (sid TEXT PRIMARY KEY, first_at TEXT, last_at TEXT, ip TEXT, country TEXT, lang TEXT, device TEXT, stage INTEGER, day INTEGER, fear TEXT, ended INTEGER, easy INTEGER, sec INTEGER, clicks TEXT, acts TEXT, note TEXT, comment TEXT)";
const STAGE_NAME = ["표지", "1 건너다", "2 마주하다", "3 나아가다", "4 무너지다", "5 돌아보다", "6 다시, 나아가다"];
async function ipHash(ip: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("jericho:" + ip));
  return [...new Uint8Array(d)].slice(0, 5).map((b) => b.toString(16).padStart(2, "0")).join("");
}
const counts = (v: unknown) => {
  const o: Record<string, number> = {};
  if (v && typeof v === "object") for (const [k, n] of Object.entries(v as Record<string, unknown>).slice(0, 80)) { const c = Number(n); if (Number.isFinite(c) && c > 0) o[k.replace(/[\u0000-\u001f]/g, " ").slice(0, 40)] = Math.min(100000, Math.round(c)); }
  return JSON.stringify(o);
};
const raceOf = (v: unknown) => { if (!v || typeof v !== "object") return null; const o: Record<string, number> = {}; for (const k of ["plays", "done", "best", "fruit", "burdens", "falls", "sec", "helpers"]) { const n = Math.round(Number((v as Record<string, unknown>)[k])); if (Number.isFinite(n)) o[k] = Math.max(0, Math.min(100000, n)); } return JSON.stringify(o); };
const esc = (v: unknown) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().replace("T", " ").slice(0, 16);

async function stats(request: Request, env: Env, url: URL): Promise<Response> {
  await env.DB.prepare(STATS_SQL).run();
  try { await env.DB.prepare("ALTER TABLE stats ADD COLUMN race TEXT").run(); } catch { /* already there */ }
  if (request.method === "POST" && url.pathname === "/api/stats") {
    let b: Record<string, unknown>;
    try { b = JSON.parse(await request.text()); } catch { return new Response("bad json", { status: 400 }); }
    const sid = word(b.sid, 24); if (!sid || !/^[a-z0-9]+$/.test(sid)) return new Response("bad id", { status: 400 });
    const now = new Date().toISOString(), ip = await ipHash(request.headers.get("cf-connecting-ip") || "?");
    const country = word((request as unknown as { cf?: { country?: string } }).cf?.country, 4);
    const int = (v: unknown, max: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(0, Math.min(max, n)) : 0; };
    await env.DB.prepare(`INSERT INTO stats (sid, first_at, last_at, ip, country, lang, device, stage, day, fear, ended, easy, sec, clicks, acts, note, comment, race) VALUES (?1,?2,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17)
      ON CONFLICT(sid) DO UPDATE SET last_at=?2, ip=?3, country=?4, lang=?5, device=?6, stage=MAX(stage,?7), day=MAX(day,?8), fear=COALESCE(NULLIF(?9,''),fear), ended=MAX(ended,?10), easy=?11, sec=MAX(sec,?12), clicks=?13, acts=?14, note=COALESCE(NULLIF(?15,''),note), comment=COALESCE(NULLIF(?16,''),comment), race=COALESCE(?17,race)`)
      .bind(sid, now, ip, country, word(b.lang, 8), word(b.device, 12), int(b.stage, 9), int(b.day, 9), word(b.fear, 24) || "", int(b.ended, 1), int(b.easy, 1), int(b.sec, 86400), counts(b.clicks), counts(b.acts), word(b.note, 120) || "", word(b.comment, 300) || "", raceOf(b.race))
      .run();
    return new Response(null, { status: 204 });
  }
  if (url.searchParams.get("key") !== SURVEY_KEY) return new Response("forbidden", { status: 403 });
  const del = url.searchParams.get("del");
  if (del) { await env.DB.prepare("DELETE FROM stats WHERE sid = ?").bind(del).run(); return new Response("deleted"); }
  const { results } = await env.DB.prepare("SELECT * FROM stats ORDER BY first_at").all();
  const rows = results as Record<string, any>[];
  const J = (t: string) => { try { return JSON.parse(t || "{}") as Record<string, number>; } catch { return {}; } };
  if (url.pathname === "/api/stats.csv") {
    const head = ["방문 시작(KST)", "마지막(KST)", "IP(해시)", "국가", "언어", "기기", "도달 장면", "도달 날(일차)", "선택한 여리고", "엔딩", "쉬운 모드", "체험(분)", "누른 버튼", "상호작용", "작성한 글", "설문 소감", "미니게임(시작/완주/최고 열매/넘어짐)"];
    const body = [head.join(","), ...rows.map((r) => [kst(r.first_at), kst(r.last_at), r.ip, r.country, r.lang, r.device, STAGE_NAME[r.stage] || r.stage, r.day, r.fear, r.ended ? "예" : "", r.easy ? "예" : "", Math.round(r.sec / 6) / 10,
      Object.entries(J(r.clicks)).map(([k, n]) => `${k}×${n}`).join(" "), Object.entries(J(r.acts)).map(([k, n]) => `${k}×${n}`).join(" "), r.note, r.comment, (() => { const g = J(r.race); return g.plays ? `${g.plays}/${g.done || 0}/${g.best || 0}/${g.falls || 0}` : ""; })()].map(csvCell).join(","))].join("\r\n");
    return new Response("﻿" + body, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store" } });
  }
  // the dashboard
  const n = rows.length, ips = new Set(rows.map((r) => r.ip)), ended = rows.filter((r) => r.ended).length;
  const played = rows.filter((r) => r.stage >= 1), avg = played.length ? played.reduce((a, r) => a + r.sec, 0) / played.length / 60 : 0;
  const surveyN = await env.DB.prepare("SELECT COUNT(*) AS c FROM survey").first<{ c: number }>().catch(() => ({ c: 0 }));
  const sv = ((await env.DB.prepare("SELECT * FROM survey").all().catch(() => ({ results: [] }))).results || []) as Record<string, any>[];
  const group = (key: (r: Record<string, any>) => string, skey: (r: Record<string, any>) => string) => { // how each language (or country) moved through the game, and how its people answered the survey
    const g: Record<string, { v: number; e: number; st: number; sec: number; n: number; q: number[]; qc: number[] }> = {}; const at = (k: string) => (g[k] ||= { v: 0, e: 0, st: 0, sec: 0, n: 0, q: [0, 0, 0, 0], qc: [0, 0, 0, 0] });
    for (const r of rows) { const k = key(r) || "?"; const o = at(k); o.v++; if (r.ended) o.e++; o.st += r.stage || 0; o.sec += r.sec || 0; }
    for (const r of sv) { const k = skey(r) || "?"; const o = at(k); o.n++; ["q1", "q2", "q3", "q4"].forEach((f, i) => { if (r[f]) { o.q[i] = (o.q[i] ?? 0) + r[f]; o.qc[i] = (o.qc[i] ?? 0) + 1; } }); }
    const avg = (o: { q: number[]; qc: number[] }, i: number) => { const c = o.qc[i] ?? 0; return c ? ((o.q[i] ?? 0) / c).toFixed(1) : "–"; };
    return Object.entries(g).sort((a, b) => b[1].v - a[1].v).map(([k, o]) => `<tr><td>${esc(k)}</td><td>${o.v}</td><td>${o.v ? Math.round((o.e / o.v) * 100) : 0}%</td><td>${o.v ? (o.st / o.v).toFixed(1) : "–"}</td><td>${o.v ? Math.round(o.sec / o.v / 60) : "–"}분</td><td>${o.n}</td><td>${avg(o, 0)}</td><td>${avg(o, 1)}</td><td>${avg(o, 2)}</td><td>${avg(o, 3)}</td></tr>`).join("") || `<tr><td colspan="10" class="none">아직 없음</td></tr>`;
  };
  const gHead = (first: string) => `<tr><th>${first}</th><th>방문</th><th>엔딩</th><th>평균 장면</th><th>평균 머문 시간</th><th>설문</th><th>만족</th><th>위로·의미</th><th>조작 쉬움</th><th>추천</th></tr>`;
  const sum = (field: string) => { const o: Record<string, number> = {}; for (const r of rows) for (const [k, c] of Object.entries(J(r[field]))) o[k] = (o[k] || 0) + c; return Object.entries(o).sort((a, b) => b[1] - a[1]); };
  const tally = (f: (r: Record<string, any>) => string) => { const o: Record<string, number> = {}; for (const r of rows) { const k = f(r); if (k) o[k] = (o[k] || 0) + 1; } return Object.entries(o).sort((a, b) => b[1] - a[1]); };
  const byDate: Record<string, { s: number; ip: Set<string>; e: number }> = {};
  for (const r of rows) { const d = kst(r.first_at).slice(0, 10); (byDate[d] ||= { s: 0, ip: new Set(), e: 0 }); byDate[d].s++; byDate[d].ip.add(r.ip); if (r.ended) byDate[d].e++; }
  const perIp: Record<string, { s: number; st: number; last: string; c: string }> = {};
  for (const r of rows) { const p = (perIp[r.ip] ||= { s: 0, st: 0, last: "", c: r.country || "" }); p.s++; p.st = Math.max(p.st, r.stage); if (r.last_at > p.last) p.last = r.last_at; }
  const bar = (v: number, max: number) => `<i style="width:${max ? Math.max(2, (v / max) * 100) : 0}%"></i>`;
  const list = (pairs: [string, number][], label = (k: string) => k) => { const m = pairs[0]?.[1] || 0; return pairs.length ? pairs.map(([k, v]) => `<div class="r"><span>${esc(label(k))}</span><b>${v}</b><em>${bar(v, m)}</em></div>`).join("") : `<p class="none">아직 없음</p>`; };
  const funnel: [string, number][] = STAGE_NAME.slice(1).map((nm, i) => [nm, rows.filter((r) => r.stage >= i + 1).length]);
  const days: [string, number][] = [1, 2, 3, 4, 5, 6, 7].map((d) => [`${d}일째`, rows.filter((r) => r.day >= d - 1 && r.stage >= 3).length]);
  const texts = rows.filter((r) => r.note || r.comment).reverse().slice(0, 80);
  const races = rows.map((r) => J(r.race)).filter((g) => g.plays), rsum = (k: string) => races.reduce((a, g) => a + (g[k] || 0), 0), rdone = rsum("done");
  const raceBox = races.length ? `<div class="k" style="margin-bottom:0"><div><b>${races.length}</b><span>미니게임 한 방문</span></div><div><b>${rsum("plays")}</b><span>시작 횟수</span></div><div><b>${rdone}</b><span>완주 횟수</span></div><div><b>${rdone ? (rsum("fruit") / rdone).toFixed(1) : 0}</b><span>완주당 평균 열매</span></div><div><b>${Math.max(0, ...races.map((g) => g.best || 0))}</b><span>최고 열매</span></div><div><b>${rdone ? (rsum("falls") / rdone).toFixed(1) : 0}</b><span>완주당 넘어짐</span></div><div><b>${rdone ? Math.round(rsum("sec") / rdone) : 0}초</b><span>평균 완주 시간</span></div></div>` : `<p class="none">아직 없음</p>`;
  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>그럼에도, 사랑하시기에 — 방문 기록</title>
<style>body{margin:0;background:#f6f1e7;color:#2d2620;font:15px/1.55 -apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}main{max-width:980px;margin:0 auto;padding:36px 22px 80px}
h1{font-size:24px;margin:0 0 4px}h2{font-size:16px;margin:0 0 12px}.sub{color:#8a7d6c;margin:0 0 26px}.k{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:28px}
.k div{background:#fffaf1;border-radius:16px;padding:16px 18px}.k b{display:block;font-size:30px;font-weight:700}.k span{color:#8a7d6c;font-size:13px}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:16px}section{background:#fffaf1;border-radius:18px;padding:20px 20px 16px;margin-bottom:16px}
.r{display:grid;grid-template-columns:1fr auto;gap:2px 10px;margin-bottom:9px}.r span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.r b{font-variant-numeric:tabular-nums}.r em{grid-column:1/3;height:6px;background:#efe6d6;border-radius:3px;overflow:hidden}.r i{display:block;height:100%;background:#b4874a;border-radius:3px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{text-align:left;padding:6px 8px 6px 0;font-variant-numeric:tabular-nums}th{color:#8a7d6c;font-weight:500}tr:nth-child(even) td{background:#f8f1e4}
.hero{display:grid;grid-template-columns:200px 1fr;gap:22px;align-items:start;margin-bottom:26px}.hero img{width:100%;border-radius:16px;display:block}.links a{display:block;background:#fffaf1;border-radius:14px;padding:12px 16px;margin-bottom:8px;text-decoration:none;color:#2d2620}.links a small{display:block;color:#8a7d6c;font-size:12px;word-break:break-all}.posters{display:flex;gap:10px;margin-top:4px}.posters a{flex:1;padding:0;background:none}.posters img{width:100%;border-radius:10px;display:block}nav{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 22px}nav a{background:#efe6d6;border-radius:999px;padding:6px 14px;text-decoration:none;color:#2d2620;font-size:14px}h3{font-size:15px;margin:18px 0 8px}h3 small{color:#8a7d6c;font-weight:400}.ul{margin:0;padding-left:18px}.ul li{margin-bottom:4px}.ul b{font-weight:600}.st{white-space:nowrap;color:#8a5a22}@media(max-width:620px){.hero{grid-template-columns:1fr}.hero img.c{max-width:240px}}.t{margin:0 0 12px}.t q{display:block;font-size:15px}.t small{color:#8a7d6c}.none{color:#a99a86;margin:0}a{color:#8a5a22}</style></head><body><main>
<h1>그럼에도, 사랑하시기에</h1><p class="sub">전시 2026.12.7–12.11 · 을지트윈타워 3F OOOH · ${esc(kst(new Date().toISOString()))} 기준 (한국 시간)</p><div class="hero"><img class="c" src="/dash/cover.jpg" alt="게임 표지"><div class="links"><a href="https://jericho-still-love.higgsfield.app" target="_blank">게임 접속<small>https://jericho-still-love.higgsfield.app</small></a><a href="https://docs.google.com/spreadsheets/d/1t9yQkZ_Xw9DqYiApEJZLQ1y2EruviDiX9JECunD-j18" target="_blank">설문 구글 시트<small>응답이 자동으로 들어오는 시트</small></a><a href="/api/stats.csv?key=${SURVEY_KEY}">방문 기록 CSV<small>방문 한 건마다 한 줄</small></a><a href="/api/survey.csv?key=${SURVEY_KEY}">설문 CSV<small>설문 응답 원본</small></a><div class="posters"><a href="/poster/poster_A3_v7.pdf" target="_blank"><img src="/poster/poster_web_v7.jpg" alt="포스터 v7"></a><a href="/poster/poster_A3_v6b.pdf" target="_blank"><img src="/poster/poster_web_v6b.jpg" alt="포스터 v6b"></a></div><small style="color:#8a7d6c">포스터를 누르면 A3 인쇄용 PDF</small></div></div><nav><a href="#visits">방문 기록</a><a href="#updates">업데이트 내역</a><a href="#log">요청·응답 로그</a></nav><h2 id="visits" style="font-size:19px">방문 기록</h2>
<div class="k"><div><b>${n}</b><span>방문(세션)</span></div><div><b>${ips.size}</b><span>서로 다른 IP</span></div><div><b>${played.length}</b><span>시작한 방문</span></div><div><b>${ended}</b><span>엔딩까지 간 방문</span></div><div><b>${avg.toFixed(1)}분</b><span>평균 체험 시간</span></div><div><b>${surveyN?.c ?? 0}</b><span>설문 응답</span></div></div>
<section><h2>날짜별</h2><table><tr><th>날짜</th><th>방문</th><th>서로 다른 IP</th><th>엔딩</th></tr>${Object.entries(byDate).sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, v]) => `<tr><td>${d}</td><td>${v.s}</td><td>${v.ip.size}</td><td>${v.e}</td></tr>`).join("") || `<tr><td colspan="4" class="none">아직 없음</td></tr>`}</table></section>
<div class="g"><section><h2>어디까지 갔나 (장면)</h2>${list(funnel)}</section><section><h2>행진 며칠째까지</h2>${list(days)}</section>
<section><h2>누른 메뉴·버튼</h2>${list(sum("clicks").slice(0, 30))}</section><section><h2>상호작용</h2>${list(sum("acts").slice(0, 30))}</section>
<section><h2>선택한 여리고</h2>${list(tally((r) => r.fear))}</section><section><h2>언어 · 기기 · 국가</h2>${list(tally((r) => r.lang))}${list(tally((r) => r.device))}${list(tally((r) => r.country))}</section></div>
<section><h2>언어별로 어떻게 느꼈나</h2><table>${gHead("언어")}${group((r) => r.lang, (r) => r.lang)}</table><small style="color:#8a7d6c">설문 점수는 5점 만점 평균</small></section>
<section><h2>접속 국가별로 어떻게 느꼈나</h2><table>${gHead("국가")}${group((r) => r.country, (r) => r.country)}</table><small style="color:#8a7d6c">국가는 접속 위치 기준(오늘 이후 설문부터 국가가 함께 기록됨). 인종·국적은 묻거나 추정하지 않음</small></section>
<section><h2>미니게임 믿음의 경주</h2>${raceBox}</section>
<section><h2>작성한 글 · 설문 소감</h2>${texts.map((r) => `${r.note ? `<div class="t"><q>${esc(r.note)}</q><small>돌무더기 글 · ${esc(kst(r.last_at))}</small></div>` : ""}${r.comment ? `<div class="t"><q>${esc(r.comment)}</q><small>설문 소감 · ${esc(kst(r.last_at))}</small></div>` : ""}`).join("") || `<p class="none">아직 없음</p>`}</section>
<section><h2>IP별 (해시, 원래 IP는 저장하지 않음)</h2><table><tr><th>IP</th><th>국가</th><th>방문</th><th>가장 멀리</th><th>마지막(KST)</th></tr>${Object.entries(perIp).sort((a, b) => (a[1].last < b[1].last ? 1 : -1)).slice(0, 200).map(([ip, p]) => `<tr><td>${esc(ip)}</td><td>${esc(p.c)}</td><td>${p.s}</td><td>${esc(STAGE_NAME[p.st] || p.st)}</td><td>${esc(kst(p.last))}</td></tr>`).join("")}</table></section>
<h2 id="updates" style="font-size:19px;margin-top:30px">업데이트 내역</h2>${[...DAYS].reverse().map(([d, t, items]) => `<section><h3 style="margin-top:0">${esc(d)} <small>${esc(t)}</small></h3><ul class="ul">${items.map(([k, v]) => `<li><b>${esc(k)}</b> · ${esc(v)}</li>`).join("")}</ul></section>`).join("")}<h2 id="log" style="font-size:19px;margin-top:30px">요청·응답 로그</h2><section><table><tr><th>날짜</th><th>요청</th><th>응답</th><th>상태</th></tr>${[...LOG].reverse().map(([d, q, a, st]) => `<tr><td class="st" style="color:#2d2620">${esc(d)}</td><td>${esc(q)}</td><td>${esc(a)}</td><td class="st">${esc(st)}</td></tr>`).join("")}</table></section></main></body></html>`;
  return new Response(html, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/.well-known/assetlinks.json") {
      return new Response(ASSET_LINKS, { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" } });
    }

    if (url.pathname === "/api/survey" || url.pathname === "/api/survey.csv") return survey(request, env, url);
    if (url.pathname === "/api/stats" || url.pathname === "/api/stats.csv") return stats(request, env, url);

    if (url.pathname === WS_PREFIX || url.pathname.startsWith(WS_PREFIX + "/")) {
      // Reject non-upgrade traffic here rather than paying for a DO wake-up.
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("expected a websocket upgrade", { status: 426 });
      }
      const raw = url.pathname.slice(WS_PREFIX.length).replace(/^\/+/, "");
      // Trailing-slash and bare `/ws` both mean the default room, matching the
      // previous engine's shard naming.
      const room = raw === "" ? DEFAULT_ROOM : raw;
      if (!ROOM_RE.test(room)) {
        return new Response("invalid room name", { status: 400 });
      }
      // One DO instance per room name. Same name anywhere in the world = same
      // room, so all its players share one authoritative state.
      const id = env.ROOMS.idFromName(room);
      return env.ROOMS.get(id).fetch(request);
    }

    // A path that is neither a static file nor /ws. `not_found_handling: "none"`
    // means the platform already tried the assets, so this is a real 404 —
    // except for client-side routes, which want the app shell back.
    if (request.method === "GET" && request.headers.get("Accept")?.includes("text/html")) {
      return env.ASSETS.fetch(new Request(new URL("/", url), request));
    }
    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
