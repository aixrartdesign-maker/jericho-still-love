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
  if (request.method === "POST") {
    let b: Record<string, unknown>;
    try { b = await request.json(); } catch { return new Response("bad json", { status: 400 }); }
    const q = [score(b.q1), score(b.q2), score(b.q3), score(b.q4)];
    if (q.every((x) => x === null)) return new Response("empty", { status: 400 });
    const min = Number(b.minutes);
    await env.DB.prepare("INSERT INTO survey (at, lang, device, fear, minutes, q1, q2, q3, q4, comment) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(new Date().toISOString(), word(b.lang, 8), word(b.device, 12), word(b.fear, 24), Number.isFinite(min) ? Math.round(Math.max(0, Math.min(600, min)) * 10) / 10 : null, q[0], q[1], q[2], q[3], word(b.comment, 300))
      .run();
    return new Response(JSON.stringify({ ok: true }), { headers: { "content-type": "application/json" } });
  }
  if (request.method === "GET" && url.pathname === "/api/survey.csv") {
    if (url.searchParams.get("key") !== SURVEY_KEY) return new Response("forbidden", { status: 403 });
    const { results } = await env.DB.prepare("SELECT * FROM survey ORDER BY id").all();
    const head = ["번호", "응답 시각(UTC)", "언어", "기기", "선택한 여리고", "체험 시간(분)", "전체 만족", "위로·의미", "조작 쉬움", "추천 의향", "한 줄 소감"];
    const cols = ["id", "at", "lang", "device", "fear", "minutes", "q1", "q2", "q3", "q4", "comment"];
    const body = [head.join(","), ...results.map((r) => cols.map((c) => csvCell((r as Record<string, unknown>)[c])).join(","))].join("\r\n");
    return new Response("\ufeff" + body, { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store" } });
  }
  return new Response("not found", { status: 404 });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/.well-known/assetlinks.json") {
      return new Response(ASSET_LINKS, { headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" } });
    }

    if (url.pathname === "/api/survey" || url.pathname === "/api/survey.csv") return survey(request, env, url);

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
