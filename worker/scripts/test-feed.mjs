// Integration tests for image posts / carousels against the BUILT worker bundle
// (npx wrangler deploy --dry-run --outdir /tmp/wbundle), with an in-memory D1 and a fake Instagram API.
// Nothing here talks to Meta or production. Run: node scripts/test-feed.mjs /tmp/wbundle/index.js
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const bundle = process.argv[2] || "/tmp/wbundle/index.js";
const here = new URL("..", import.meta.url).pathname;

// ---------------------------------------------------------------- D1 shim
function makeD1() {
  const db = new DatabaseSync(":memory:");
  const exec = (sql) => { for (const st of sql.split(/;\s*\n/)) { const t = st.trim(); if (!t || /^--/.test(t) && !t.includes("\n")) continue; try { db.exec(t); } catch (e) { if (!/duplicate column|already exists/.test(e.message)) throw new Error(e.message + "\n" + t.slice(0, 200)); } } };
  exec(readFileSync(here + "schema.sql", "utf8"));
  for (const m of ["002_posts.sql", "003_tests.sql", "004_event_detail.sql", "005_feed_posts.sql"]) exec(readFileSync(here + "migrations/" + m, "utf8"));
  const norm = (v) => v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v;
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    run: async () => { const r = db.prepare(sql).run(...args.map(norm)); return { meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } }; },
    first: async () => { const s = db.prepare(sql); return (/RETURNING/i.test(sql) || /^\s*select/i.test(sql)) ? (s.get(...args.map(norm)) ?? null) : (s.run(...args.map(norm)), null); },
    all: async () => ({ results: db.prepare(sql).all(...args.map(norm)) }),
  });
  return { prepare: (sql) => stmt(sql), batch: async (list) => { db.exec("BEGIN"); try { const out = []; for (const s of list) out.push(await s.run()); db.exec("COMMIT"); return out; } catch (e) { db.exec("ROLLBACK"); throw e; } }, raw: db };
}

// ---------------------------------------------------------------- fake Instagram
function makeIG() {
  const ig = {
    calls: [], containers: {}, media: [], n: 1000,
    failNext: {},            // key → count: "child:<image_url>", "parent", "publish"
    childStatus: {},         // image_url → array of status codes to return on successive checks
    publishTimeoutButLive: 0,  // media_publish succeeds on the server but the client sees a timeout
    publishTimeoutNotLive: 0,  // media_publish times out and nothing happened
    published: 0,
  };
  ig.handle = async (url, init) => {
    const u = new URL(url);
    const path = u.pathname.replace(/^\/v\d+\.\d+\//, "");
    const q = Object.fromEntries(u.searchParams);
    const method = init?.method || "GET";
    ig.calls.push({ method, path, q });
    const ok = (o) => new Response(JSON.stringify(o), { status: 200, headers: { "content-type": "application/json" } });
    const err = (msg, code = 100) => new Response(JSON.stringify({ error: { message: msg, code } }), { status: 400 });
    const dec = (k) => { if (ig.failNext[k] > 0) { ig.failNext[k]--; return true; } return false; };
    if (path.endsWith("/media") && method === "POST") {
      if (q.media_type === "REELS") { const id = "R" + ig.n++; ig.containers[id] = { kind: "REEL", status: "FINISHED", q }; return ok({ id }); }
      if (q.media_type === "CAROUSEL") {
        if (dec("parent")) return err("temporary parent error", 2);
        for (const c of q.children.split(",")) if (ig.containers[c]?.status !== "FINISHED") return err("child not ready " + c, 9007);
        const id = "P" + ig.n++; ig.containers[id] = { kind: "CAROUSEL", status: "FINISHED", q }; return ok({ id });
      }
      if (q.is_carousel_item === "true") {
        if (dec("child:" + q.image_url)) return err("temporary child error", 2);
        const id = "C" + ig.n++; ig.containers[id] = { kind: "CHILD", status: "IN_PROGRESS", q, seq: [...(ig.childStatus[q.image_url] || ["IN_PROGRESS", "FINISHED"])] }; return ok({ id });
      }
      if (q.image_url) { const id = "I" + ig.n++; ig.containers[id] = { kind: "IMAGE", status: "FINISHED", q }; return ok({ id }); }
      return err("bad request");
    }
    if (path.endsWith("/media_publish") && method === "POST") {
      const c = ig.containers[q.creation_id];
      if (!c) return err("no container");
      if (c.status === "PUBLISHED") return err("This media has already been published", 9007);
      if (c.status !== "FINISHED") return err("Media ID is not available", 9007);
      const live = () => { c.status = "PUBLISHED"; ig.published++; const id = "M" + ig.n++; ig.media.unshift({ id, caption: c.q.caption, media_type: c.kind === "CAROUSEL" ? "CAROUSEL_ALBUM" : c.kind === "IMAGE" ? "IMAGE" : "VIDEO", media_product_type: c.kind === "REEL" ? "REELS" : "FEED", timestamp: new Date().toISOString().replace("Z", "+0000"), permalink: "https://instagram.com/p/" + id }); return id; };
      if (ig.publishTimeoutButLive > 0) { ig.publishTimeoutButLive--; live(); throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }); }
      if (ig.publishTimeoutNotLive > 0) { ig.publishTimeoutNotLive--; throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }); }
      return ok({ id: live() });
    }
    if (path.endsWith("/media") && method === "GET") return ok({ data: ig.media.slice(0, Number(q.limit || 25)) });
    if (path.endsWith("/content_publishing_limit")) return ok({ data: [{ quota_usage: ig.published, config: { quota_total: 100, quota_duration: 86400 } }] });
    if (path.endsWith("/comments")) return ok({ data: [] });
    const id = path.split("/")[0];
    if (ig.containers[id]) {
      const c = ig.containers[id];
      if (c.kind === "CHILD" && c.status !== "PUBLISHED" && c.seq?.length) c.status = c.seq.shift();
      return ok({ id, status_code: c.status, status: c.status === "ERROR" ? "image fetch failed" : undefined });
    }
    const m = ig.media.find((x) => x.id === id);
    if (m) return ok(m);
    return ok({ data: [] });
  };
  return ig;
}

// ---------------------------------------------------------------- harness
const worker = (await import(bundle)).default;
let env, ig;
const KEY = "test-key";
function fresh() {
  ig = makeIG();
  env = { DB: makeD1(), STATS_KEY: KEY, IG_TOKEN: "x", IG_USER_ID: "17841461553145579", GRAPH_VERSION: "v25.0", GRAPH_HOST: "graph.facebook.com", MEDIA_TO_WATCH: "25", START_AFTER: "2026-12-04T09:00:00Z" };
}
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u.includes("graph.facebook.com")) return ig.handle(u, init);
  if (u.includes("blob.vercel-storage.com")) {
    const big = u.includes("huge"); const png = u.endsWith(".png");
    return new Response(null, { status: 200, headers: { "content-type": png ? "image/png" : "image/jpeg", "content-length": String(big ? 9e6 : 500000) } });
  }
  throw new Error("unexpected fetch " + u);
};
const api = async (path, body, method = body ? "POST" : "GET") => {
  const res = await worker.fetch(new Request("https://w.test" + path, { method, headers: { "x-api-key": KEY, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env, { waitUntil() {} });
  return { status: res.status, body: await res.json() };
};
const tick = async (minute = 4) => {
  const waits = [];
  const t = new Date(); t.setUTCMinutes(minute);
  await worker.scheduled({ scheduledTime: t.getTime() }, env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
};
const q = (sql, ...a) => env.DB.raw.prepare(sql).all(...a);
const row = (sql, ...a) => env.DB.raw.prepare(sql).get(...a);
const BLOB = "https://u5vilbfxrwrylrv4.public.blob.vercel-storage.com/images/";
const slides = (n, w = 1080, h = 1350) => Array.from({ length: n }, (_, i) => ({ image_url: `${BLOB}s${i + 1}.jpg`, width: w, height: h, bytes: 400000 }));
const inMin = (m) => new Date(Date.now() + m * 60e3).toISOString();
const ageAttempt = (id) => env.DB.raw.prepare("UPDATE feed_posts SET publish_attempted_at=? WHERE id=?").run(new Date(Date.now() - 5 * 60e3).toISOString(), id);
const until = async (id, status, max = 12) => { for (let i = 0; i < max; i++) { if (row("SELECT status FROM feed_posts WHERE id=?", id).status === status) return; await tick(4); } assert.equal(row("SELECT status FROM feed_posts WHERE id=?", id).status, status); };

const results = [];
async function test(name, fn) {
  fresh();
  try { await fn(); results.push(["PASS", name]); }
  catch (e) { results.push(["FAIL", name, e.stack.split("\n").slice(0, 3).join(" ")]); }
}

// ---------------------------------------------------------------- tests
await test("single image: correct container request, one publish, PROJECT pack on", async () => {
  const r = await api("/api/feed", { items: slides(1), caption: "Comment “PROJECT” x", keyword: "PROJECT", title: "one", publish_at: inMin(-1), client_key: "k1" });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.kind, "IMAGE");
  await until(r.body.id, "published");
  const creates = ig.calls.filter((c) => c.method === "POST" && c.path.endsWith("/media"));
  assert.equal(creates.length, 1);
  assert.deepEqual(Object.keys(creates[0].q).sort(), ["caption", "image_url"]);
  assert.equal(ig.published, 1);
  const p = row("SELECT * FROM feed_posts WHERE id=?", r.body.id);
  assert.ok(p.media_id && p.permalink);
  const m = row("SELECT keyword, rule_source, enabled FROM media WHERE media_id=?", p.media_id);
  assert.deepEqual({ ...m }, { keyword: "PROJECT", rule_source: "manual", enabled: 1 });
});

await test("carousel of 7: children in slide order, waits for processing, caption only on parent", async () => {
  const r = await api("/api/feed", { items: slides(7), caption: "cap", keyword: "PROJECT", publish_at: inMin(-1), client_key: "k2" });
  assert.equal(r.body.kind, "CAROUSEL");
  await tick(4);
  assert.equal(row("SELECT status FROM feed_posts WHERE id=?", r.body.id).status, "preparing", "children were IN_PROGRESS on first check, so it must wait");
  await until(r.body.id, "published");
  const children = ig.calls.filter((c) => c.method === "POST" && c.q.is_carousel_item === "true");
  assert.deepEqual(children.map((c) => c.q.image_url), slides(7).map((s) => s.image_url));
  assert.ok(children.every((c) => !c.q.caption && !c.q.media_type));
  const parent = ig.calls.filter((c) => c.q.media_type === "CAROUSEL");
  assert.equal(parent.length, 1);
  const items = q("SELECT container_id FROM feed_items WHERE post_id=? ORDER BY position", r.body.id).map((x) => x.container_id);
  assert.equal(parent[0].q.children, items.join(","));
  assert.equal(parent[0].q.caption, "cap");
  assert.equal(ig.published, 1);
  assert.ok(!ig.calls.some((c) => c.q.share_to_feed || c.q.trial_params || c.q.thumb_offset), "no reel-only params");
});

await test("partial failure: slide 3 container fails once → resumes without recreating 1–2", async () => {
  ig.failNext["child:" + BLOB + "s3.jpg"] = 1;
  const r = await api("/api/feed", { items: slides(5), caption: "c", publish_at: inMin(-1) });
  await tick(4);
  const after1 = q("SELECT position, container_id FROM feed_items WHERE post_id=? ORDER BY position", r.body.id);
  assert.ok(after1[0].container_id && after1[1].container_id && !after1[2].container_id);
  const saved = after1.slice(0, 2).map((x) => x.container_id);
  await until(r.body.id, "published");
  const now = q("SELECT container_id FROM feed_items WHERE post_id=? ORDER BY position", r.body.id).map((x) => x.container_id);
  assert.deepEqual(now.slice(0, 2), saved, "saved container ids kept");
  const s1creates = ig.calls.filter((c) => c.q.image_url === BLOB + "s1.jpg").length;
  assert.equal(s1creates, 1);
  assert.equal(ig.published, 1);
});

await test("child ERROR → only that slide is recreated; parent error is retried", async () => {
  ig.childStatus[BLOB + "s2.jpg"] = ["ERROR"];
  ig.failNext.parent = 1;
  const r = await api("/api/feed", { items: slides(3), caption: "c", publish_at: inMin(-1) });
  // after the first ERROR the new s2 child should behave normally
  const orig = ig.handle; let replaced = false;
  ig.handle = async (u, init) => { const res = await orig(u, init); if (!replaced && ig.childStatus[BLOB + "s2.jpg"]) { /* only first child of s2 errors */ } return res; };
  await tick(4); delete ig.childStatus[BLOB + "s2.jpg"];
  await until(r.body.id, "published");
  assert.equal(ig.calls.filter((c) => c.q.image_url === BLOB + "s2.jpg").length, 2);
  assert.equal(ig.calls.filter((c) => c.q.image_url === BLOB + "s1.jpg").length, 1);
  assert.equal(ig.published, 1);
});

await test("duplicate submission returns the same queue entry", async () => {
  const body = { items: slides(2), caption: "c", publish_at: inMin(60), client_key: "same" };
  const [a, b] = await Promise.all([api("/api/feed", body), api("/api/feed", body)]);
  assert.equal(a.body.id, b.body.id);
  assert.equal(row("SELECT COUNT(*) n FROM feed_posts").n, 1);
  assert.equal(row("SELECT COUNT(*) n FROM feed_items").n, 2);
});

await test("overlapping cron runs publish once", async () => {
  const r = await api("/api/feed", { items: slides(3), caption: "c", publish_at: inMin(-1) });
  for (let i = 0; i < 6; i++) await Promise.all([tick(4), tick(4), api("/api/feed/run", {})]);
  assert.equal(row("SELECT status FROM feed_posts WHERE id=?", r.body.id).status, "published");
  assert.equal(ig.published, 1);
  assert.equal(ig.calls.filter((c) => c.q.media_type === "CAROUSEL").length, 1);
  assert.equal(ig.calls.filter((c) => c.path.endsWith("media_publish")).length, 1);
});

await test("publish timeout but actually live → reconciled, never re-sent", async () => {
  ig.publishTimeoutButLive = 1;
  const r = await api("/api/feed", { items: slides(2), caption: "timeout live", keyword: "PROJECT", publish_at: inMin(-1) });
  await until(r.body.id, "publishing");
  await tick(4); await tick(4); // too soon to reconcile: must not re-send
  assert.equal(ig.calls.filter((c) => c.path.endsWith("media_publish")).length, 1);
  ageAttempt(r.body.id);
  await tick(4);
  const p = row("SELECT * FROM feed_posts WHERE id=?", r.body.id);
  assert.equal(p.status, "published"); assert.ok(p.media_id);
  assert.equal(ig.published, 1);
  assert.equal(ig.calls.filter((c) => c.path.endsWith("media_publish")).length, 1);
  assert.equal(row("SELECT keyword FROM media WHERE media_id=?", p.media_id).keyword, "PROJECT");
});

await test("publish timeout and NOT live → same container re-published once after Instagram confirms FINISHED", async () => {
  ig.publishTimeoutNotLive = 1;
  const r = await api("/api/feed", { items: slides(2), caption: "timeout not live", publish_at: inMin(-1) });
  await until(r.body.id, "publishing");
  ageAttempt(r.body.id);
  await tick(4);
  assert.equal(row("SELECT status FROM feed_posts WHERE id=?", r.body.id).status, "published");
  const pubs = ig.calls.filter((c) => c.path.endsWith("media_publish"));
  assert.equal(pubs.length, 2); assert.equal(pubs[0].q.creation_id, pubs[1].q.creation_id);
  assert.equal(ig.published, 1);
  assert.equal(ig.calls.filter((c) => c.q.media_type === "CAROUSEL").length, 1, "parent not rebuilt");
});

await test("prepares early but publishes only at publish_at; cancel/reschedule stop it", async () => {
  const r = await api("/api/feed", { items: slides(2), caption: "c", publish_at: inMin(20) });
  await until(r.body.id, "ready");
  await tick(4);
  assert.equal(ig.published, 0);
  assert.equal((await api(`/api/feed/${r.body.id}/reschedule`, { publish_at: inMin(120) })).status, 200);
  env.DB.raw.prepare("UPDATE feed_posts SET publish_at=? WHERE id=?").run(inMin(-1), r.body.id);
  assert.equal((await api(`/api/feed/${r.body.id}/cancel`, {})).status, 200);
  await tick(4); await tick(4);
  assert.equal(ig.published, 0);
  assert.equal(row("SELECT status FROM feed_posts WHERE id=?", r.body.id).status, "cancelled");
});

await test("validation: ratio, mismatch, size, count, PNG, past time, unknown pack", async () => {
  const bad = async (body, re) => { const r = await api("/api/feed", { caption: "c", publish_at: inMin(30), ...body }); assert.equal(r.status, 400, JSON.stringify(r.body)); assert.match(r.body.error, re); };
  await bad({ items: slides(1, 1024, 1536) }, /outside Instagram's 4:5/);
  await bad({ items: [...slides(1), ...slides(1, 1080, 1080)] }, /differs from slide 1/);
  await bad({ items: [{ ...slides(1)[0], bytes: 9e6 }] }, /8 MB/);
  await bad({ items: slides(11) }, /at most 10/);
  await bad({ items: [{ ...slides(1)[0], image_url: BLOB + "x.png" }] }, /JPEG/);
  await bad({ items: [{ ...slides(1)[0], image_url: BLOB + "huge.jpg" }] }, /8 MB/);
  await bad({ items: slides(2), publish_at: inMin(-60) }, /past/);
  await bad({ items: slides(2), keyword: "NOPE" }, /unknown keyword/);
  assert.equal(row("SELECT COUNT(*) n FROM feed_posts").n, 0);
});

await test("failed post retry is refused if Instagram says it is already published", async () => {
  const r = await api("/api/feed", { items: slides(1), caption: "c", publish_at: inMin(-1) });
  await until(r.body.id, "published");
  env.DB.raw.prepare("UPDATE feed_posts SET status='failed' WHERE id=?").run(r.body.id); // pretend bookkeeping went wrong
  const t = await api(`/api/feed/${r.body.id}/retry`, {});
  assert.equal(t.status, 409); assert.match(t.body.error, /already published/);
});

await test("existing reels + hook tests still schedule and publish (feed queue idle)", async () => {
  const v = "https://u5vilbfxrwrylrv4.public.blob.vercel-storage.com/reels/a.mp4";
  const p = await api("/api/posts", { video_url: v, caption: "reel", keyword: "SQL", publish_at: inMin(-1), share_to_feed: true });
  assert.equal(p.status, 200);
  const t = await api("/api/tests", { title: "T", keyword: "SQL", caption: "c", trials: ["A", "B", "C"].map((h) => ({ hook: h, video_url: v, publish_at: inMin(-1) })) });
  assert.equal(t.status, 200);
  for (let i = 0; i < 6; i++) await tick(6);
  const posts = q("SELECT status, trial, role FROM posts");
  assert.equal(posts.filter((x) => x.status === "published").length, 4, JSON.stringify(posts));
  const reelCreates = ig.calls.filter((c) => c.q.media_type === "REELS");
  assert.equal(reelCreates.filter((c) => c.q.trial_params).length, 3);
  assert.equal((await api("/api/tests")).body.tests[0].trials.length, 3);
  assert.equal((await api("/api/posts")).status, 200);
});

for (const r of results) console.log(r.join("  "));
const failed = results.filter((r) => r[0] === "FAIL").length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
