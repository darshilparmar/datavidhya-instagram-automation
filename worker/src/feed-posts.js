// Image posts and carousels — queue + publisher.
//
// Meta flow (Instagram API, graph.facebook.com v25.0, content publishing docs checked 5 Dec 2026):
//   single image : POST /<IG_ID>/media {image_url, caption[, alt_text]} → container → wait FINISHED → POST /<IG_ID>/media_publish {creation_id}
//   carousel     : one child per image, in slide order: POST /<IG_ID>/media {image_url, is_carousel_item:true[, alt_text]}
//                  → every child FINISHED → POST /<IG_ID>/media {media_type:CAROUSEL, children:"id1,id2,…", caption}
//                  → parent FINISHED → media_publish {creation_id: parent}
//   Images must be JPEG, ≤ 8 MB, aspect ratio between 4:5 and 1.91:1 (width 320–1440 is rescaled by Instagram, not rejected).
//   Carousels hold up to 10 items; Instagram crops every slide to the first slide's ratio, so the app insists they all match.
//   No reel-only parameters (media_type=REELS, share_to_feed, trial_params, thumb_offset) are sent here.
//
// Safety rules:
//   • a lease (lock_token/lock_until) means two overlapping cron runs never work on the same post;
//   • container ids are saved the moment Instagram returns them and kept across transient failures;
//   • publish_attempted_at is written BEFORE media_publish is called. Once set, the post is only ever
//     "reconciled": we look for the published media and check the container's status_code. media_publish is
//     re-sent only for the SAME container and only when Instagram says that container is still FINISHED
//     (i.e. not published) — a container can never become two posts. Unknown outcomes become 'uncertain'.

export const FEED_LIMITS = {
  maxItems: 10,              // carousel limit (Meta) — also the app limit
  maxBytes: 8 * 1024 * 1024, // per image (Meta)
  minRatio: 4 / 5,           // width / height (Meta)
  maxRatio: 1.91,
  ratioTolerance: 0.01,      // slides must share the first slide's ratio
  minWidth: 320,
  maxWidth: 1440,
};
const PREP_LEAD_MS = 30 * 60e3;   // start making containers up to 30 min early (they live 24 h) so it goes out on time
const LEASE_MS = 5 * 60e3;
const STUCK_MS = 20 * 60e3;       // IN_PROGRESS longer than this → treat as failed for that container
const RECONCILE_WAIT_MS = 90e3;   // give Instagram a moment before deciding what an unanswered publish did
const MAX_PUBLISH_ATTEMPTS = 4;
const PUBLISH_TIMEOUT_MS = 30e3;

export class BudgetOut extends Error {}

const nowIso = () => new Date().toISOString();
const isTimeout = (e) => e?.name === "TimeoutError" || e?.name === "AbortError" || /timed? ?out|network|fetch failed|connection/i.test(e?.message || "");

// ------------------------------------------------------------------ validation (used by the API)

export function validateFeedRequest(b, KEYWORDS) {
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length < 1) return "add at least one image";
  if (items.length > FEED_LIMITS.maxItems) return `a carousel holds at most ${FEED_LIMITS.maxItems} images`;
  const at = Date.parse(b.publish_at);
  if (!Number.isFinite(at)) return "publish_at must be a date";
  if (at < Date.now() - 5 * 60e3 && !b.publish_now) return "that time is in the past";
  const kw = b.keyword ? String(b.keyword).toUpperCase() : null;
  if (kw && !KEYWORDS[kw]) return `unknown keyword ${kw}`;
  if (b.caption && String(b.caption).length > 2200) return "caption is over 2200 characters";
  if ((String(b.caption || "").match(/#[\p{L}\p{N}_]+/gu) || []).length > 30) return "more than 30 hashtags";
  let first = null;
  for (const [i, it] of items.entries()) {
    const n = i + 1;
    if (!/^https:\/\/\S+$/.test(String(it.image_url || ""))) return `slide ${n}: image_url must be a public https URL`;
    const w = Number(it.width), h = Number(it.height), bytes = Number(it.bytes);
    if (!(w > 0 && h > 0)) return `slide ${n}: width and height are required`;
    const r = w / h;
    if (r < FEED_LIMITS.minRatio - 1e-3 || r > FEED_LIMITS.maxRatio + 1e-3) return `slide ${n}: aspect ratio ${w}×${h} is outside Instagram's 4:5 to 1.91:1`;
    if (bytes > FEED_LIMITS.maxBytes) return `slide ${n}: ${(bytes / 1048576).toFixed(1)} MB is over Instagram's 8 MB`;
    if (first == null) first = r;
    else if (Math.abs(r - first) / first > FEED_LIMITS.ratioTolerance) return `slide ${n}: aspect ratio differs from slide 1 (Instagram would crop it)`;
    if (it.alt_text && String(it.alt_text).length > 1000) return `slide ${n}: alt text is over 1000 characters`;
  }
  return null;
}

// Check each URL really serves a JPEG of the stated size (one HEAD per image, from the API request — not the cron)
export async function checkImageUrls(items) {
  for (const [i, it] of items.entries()) {
    let res;
    try { res = await fetch(it.image_url, { method: "HEAD" }); } catch (e) { return `slide ${i + 1}: image URL not reachable (${e.message})`; }
    if (!res.ok) return `slide ${i + 1}: image URL returned ${res.status}`;
    const type = (res.headers.get("content-type") || "").toLowerCase();
    if (!type.includes("image/jpeg")) return `slide ${i + 1}: Instagram needs JPEG, this URL serves ${type || "unknown type"}`;
    const len = Number(res.headers.get("content-length") || 0);
    if (len > FEED_LIMITS.maxBytes) return `slide ${i + 1}: ${(len / 1048576).toFixed(1)} MB is over Instagram's 8 MB`;
  }
  return null;
}

// ------------------------------------------------------------------ queue API

export async function feedApi(req, url, env, deps) {
  const p = url.pathname;
  const { KEYWORDS, json } = deps;

  if (p === "/api/feed" && req.method === "GET") {
    const posts = (await env.DB.prepare(`SELECT * FROM feed_posts
        ORDER BY CASE WHEN status IN ('scheduled','preparing','ready','publishing','uncertain') THEN 0 ELSE 1 END, publish_at DESC LIMIT 100`).all()).results;
    const items = posts.length ? (await env.DB.prepare(
      `SELECT post_id, position, image_url, width, height, bytes, alt_text, container_id, status_code, error FROM feed_items
        WHERE post_id IN (${posts.map(() => "?").join(",")}) ORDER BY post_id, position`).bind(...posts.map((x) => x.id)).all()).results : [];
    for (const x of posts) { x.items = items.filter((i) => i.post_id === x.id); delete x.lock_token; }
    return json({ posts, limits: FEED_LIMITS, keywords: Object.keys(KEYWORDS) });
  }

  const getOne = p.match(/^\/api\/feed\/(\d+)$/);
  if (getOne && req.method === "GET") {
    const post = await env.DB.prepare("SELECT * FROM feed_posts WHERE id=?").bind(Number(getOne[1])).first();
    if (!post) return json({ error: "no such post" }, 404);
    post.items = (await env.DB.prepare("SELECT * FROM feed_items WHERE post_id=? ORDER BY position").bind(post.id).all()).results;
    delete post.lock_token;
    return json(post);
  }

  if (p === "/api/feed" && req.method === "POST") {
    const b = await req.json();
    const bad = validateFeedRequest(b, KEYWORDS);
    if (bad) return json({ error: bad }, 400);
    const key = b.client_key ? String(b.client_key).slice(0, 80) : null;
    if (key) { // same form submitted twice → same queue entry
      const dup = await env.DB.prepare("SELECT id, status FROM feed_posts WHERE client_key=?").bind(key).first();
      if (dup) return json({ ok: true, id: dup.id, duplicate: true });
    }
    if (b.skip_url_check !== true) {
      const urlErr = await checkImageUrls(b.items);
      if (urlErr) return json({ error: urlErr }, 400);
    }
    const kind = b.items.length === 1 ? "IMAGE" : "CAROUSEL";
    const at = b.publish_now ? nowIso() : new Date(Date.parse(b.publish_at)).toISOString();
    const kw = b.keyword ? String(b.keyword).toUpperCase() : null;
    const stmts = [];
    let row;
    try {
      row = await env.DB.prepare(`INSERT INTO feed_posts (kind, title, caption, keyword, publish_at, status, client_key, created_at, updated_at)
          VALUES (?,?,?,?,?,'scheduled',?,?,?) RETURNING id`)
        .bind(kind, b.title ? String(b.title).slice(0, 120) : null, b.caption ? String(b.caption) : null, kw, at, key, nowIso(), nowIso()).first();
    } catch (e) {
      if (key && /UNIQUE/i.test(e.message)) { // two identical submissions raced
        const dup = await env.DB.prepare("SELECT id FROM feed_posts WHERE client_key=?").bind(key).first();
        return json({ ok: true, id: dup.id, duplicate: true });
      }
      throw e;
    }
    b.items.forEach((it, i) => stmts.push(env.DB.prepare(
      "INSERT INTO feed_items (post_id, position, image_url, width, height, bytes, alt_text) VALUES (?,?,?,?,?,?,?)")
      .bind(row.id, i + 1, String(it.image_url), Math.round(it.width), Math.round(it.height), it.bytes ? Math.round(it.bytes) : null, it.alt_text ? String(it.alt_text) : null)));
    try { await env.DB.batch(stmts); }
    catch (e) { // never leave a post without its slides
      await env.DB.batch([env.DB.prepare("DELETE FROM feed_items WHERE post_id=?").bind(row.id), env.DB.prepare("DELETE FROM feed_posts WHERE id=?").bind(row.id)]);
      throw e;
    }
    return json({ ok: true, id: row.id, kind, publish_at: at });
  }

  const one = p.match(/^\/api\/feed\/(\d+)\/(cancel|retry|reschedule)$/);
  if (one && req.method === "POST") {
    const id = Number(one[1]);
    const post = await env.DB.prepare("SELECT * FROM feed_posts WHERE id=?").bind(id).first();
    if (!post) return json({ error: "no such post" }, 404);
    const editable = "status IN ('scheduled','preparing','ready') AND publish_attempted_at IS NULL";
    if (one[2] === "cancel") {
      const r = await env.DB.prepare(`UPDATE feed_posts SET status='cancelled', updated_at=? WHERE id=? AND ${editable}`).bind(nowIso(), id).run();
      if (!r.meta.changes) return json({ error: `can't cancel: post is ${post.status}${post.publish_attempted_at ? " and publishing has started" : ""}` }, 409);
    }
    if (one[2] === "reschedule") {
      const b = await req.json(); const at = Date.parse(b.publish_at);
      if (!Number.isFinite(at)) return json({ error: "publish_at must be a date" }, 400);
      if (at < Date.now() - 60e3) return json({ error: "that time is in the past" }, 400);
      const r = await env.DB.prepare(`UPDATE feed_posts SET publish_at=?, updated_at=? WHERE id=? AND ${editable}`).bind(new Date(at).toISOString(), nowIso(), id).run();
      if (!r.meta.changes) return json({ error: `can't change the time: post is ${post.status}` }, 409);
    }
    if (one[2] === "retry") {
      if (post.status !== "failed") return json({ error: `only failed posts can be retried (this one is ${post.status})` }, 409);
      if (post.publish_attempted_at && post.parent_container_id) {
        // Never rebuild something Instagram may already have published
        const c = await deps.graph(env, post.parent_container_id, { params: { fields: "status_code" } }).catch((e) => ({ error: e.message }));
        if (c.status_code === "PUBLISHED") return json({ error: "Instagram says this post is already published — not retrying" }, 409);
        if (!c.status_code) return json({ error: `couldn't confirm with Instagram that it wasn't published (${c.error}); try again shortly` }, 409);
      }
      await env.DB.batch([
        env.DB.prepare(`UPDATE feed_posts SET status='scheduled', parent_container_id=NULL, parent_created_at=NULL, publish_attempted_at=NULL,
            publish_attempts=0, attempts=0, error=NULL, lock_token=NULL, lock_until=NULL, updated_at=? WHERE id=? AND status='failed'`).bind(nowIso(), id),
        env.DB.prepare("UPDATE feed_items SET container_id=NULL, status_code=NULL, attempts=0, error=NULL WHERE post_id=?").bind(id),
      ]);
    }
    return json({ ok: true });
  }
  return null;
}

// ------------------------------------------------------------------ cron

export async function feedActive(env) {
  const soon = new Date(Date.now() + PREP_LEAD_MS).toISOString(), t = nowIso();
  const r = await env.DB.prepare(`SELECT
      MAX(CASE WHEN status IN ('scheduled','preparing','ready') AND publish_at <= ?1 THEN 1 ELSE 0 END) AS soon,
      MAX(CASE WHEN status='publishing' OR (status='ready' AND publish_at <= ?2) THEN 1 ELSE 0 END) AS urgent
    FROM feed_posts WHERE status IN ('scheduled','preparing','ready','publishing')`).bind(soon, t).first();
  return { active: !!(r?.soon || r?.urgent), urgent: !!r?.urgent };
}

// deps: { graph, upsertMedia, MEDIA_FIELDS, KEYWORDS }
export async function runFeed(env, deps, budget = 35) {
  let left = budget;
  const g = (...a) => { if (left-- <= 0) throw new BudgetOut("subrequest budget used"); return deps.graph(...a); };
  const soon = new Date(Date.now() + PREP_LEAD_MS).toISOString();
  const posts = (await env.DB.prepare(`SELECT * FROM feed_posts
      WHERE (status IN ('scheduled','preparing','ready') AND publish_at <= ?) OR status='publishing'
      ORDER BY CASE status WHEN 'publishing' THEN 0 WHEN 'ready' THEN 1 ELSE 2 END, publish_at LIMIT 3`).bind(soon).all()).results;
  const log = [];
  for (const post of posts) {
    const token = crypto.randomUUID();
    const claimed = await env.DB.prepare("UPDATE feed_posts SET lock_token=?, lock_until=? WHERE id=? AND (lock_until IS NULL OR lock_until < ?)")
      .bind(token, Date.now() + LEASE_MS, post.id, Date.now()).run();
    if (!claimed.meta.changes) { log.push(`${post.id}: locked by another run`); continue; }
    try {
      log.push(`${post.id}: ${await step(env, deps, g, post.id)}`);
    } catch (e) {
      if (e instanceof BudgetOut) { log.push(`${post.id}: budget used, continue next tick`); break; }
      console.log("feed step error", post.id, e.message);
      log.push(`${post.id}: error ${e.message}`);
    } finally {
      await env.DB.prepare("UPDATE feed_posts SET lock_token=NULL, lock_until=NULL WHERE id=? AND lock_token=?").bind(post.id, token).run();
    }
  }
  if (log.length) console.log("feed", log.join(" | "));
  return log;
}

const reload = (env, id) => env.DB.prepare("SELECT * FROM feed_posts WHERE id=?").bind(id).first();
const setPost = (env, id, fields) => {
  const keys = Object.keys(fields);
  return env.DB.prepare(`UPDATE feed_posts SET ${keys.map((k) => `${k}=?`).join(", ")}, updated_at=? WHERE id=?`)
    .bind(...keys.map((k) => fields[k]), nowIso(), id).run();
};
const fail = (env, id, msg) => setPost(env, id, { status: "failed", error: String(msg).slice(0, 500) });

// Runs one post as far as it can go this tick. Returns a short description.
async function step(env, deps, g, id) {
  let post = await reload(env, id);
  if (!post) return "gone";

  if (post.status === "scheduled") {
    await setPost(env, id, { status: "preparing", started_at: nowIso() });
    post = await reload(env, id);
  }

  if (post.status === "preparing") {
    const r = await prepare(env, g, post);
    if (r !== "ready") return r;
    post = await reload(env, id);
  }

  if (post.status === "ready") {
    if (Date.parse(post.publish_at) > Date.now()) return "ready, waiting for publish time";
    // A container that has sat for a day (e.g. after a reschedule) may have expired: rebuild it before publishing
    const c = await g(env, post.parent_container_id, { params: { fields: "status_code" } });
    if (c.status_code === "EXPIRED") { await resetContainers(env, id); return "container expired before publishing → rebuilding"; }
    if (c.status_code !== "FINISHED") return `parent is ${c.status_code}, waiting`;
    return publish(env, deps, g, post);
  }

  if (post.status === "publishing") return reconcile(env, deps, g, post);
  return post.status;
}

async function resetContainers(env, id) {
  await env.DB.batch([
    env.DB.prepare("UPDATE feed_posts SET status='preparing', parent_container_id=NULL, parent_created_at=NULL, updated_at=? WHERE id=? AND publish_attempted_at IS NULL").bind(nowIso(), id),
    env.DB.prepare("UPDATE feed_items SET container_id=NULL, status_code=NULL WHERE post_id=?").bind(id),
  ]);
}

async function prepare(env, g, post) {
  const items = (await env.DB.prepare("SELECT * FROM feed_items WHERE post_id=? ORDER BY position").bind(post.id).all()).results;
  if (!items.length) { await fail(env, post.id, "post has no images"); return "failed: no images"; }

  if (post.kind === "CAROUSEL") {
    // 1. child containers, strictly in slide order; each id saved as soon as Instagram returns it
    for (const it of items) {
      if (it.container_id) continue;
      const params = { image_url: it.image_url, is_carousel_item: "true" };
      if (it.alt_text) params.alt_text = it.alt_text;
      try {
        const c = await g(env, `${env.IG_USER_ID}/media`, { method: "POST", params });
        await env.DB.prepare("UPDATE feed_items SET container_id=?, status_code='IN_PROGRESS', error=NULL WHERE post_id=? AND position=?").bind(c.id, post.id, it.position).run();
        it.container_id = c.id; it.status_code = "IN_PROGRESS";
      } catch (e) {
        if (e instanceof BudgetOut) throw e;
        const attempts = (it.attempts || 0) + 1;
        await env.DB.prepare("UPDATE feed_items SET attempts=?, error=? WHERE post_id=? AND position=?").bind(attempts, e.message.slice(0, 400), post.id, it.position).run();
        if (attempts >= 3) { await fail(env, post.id, `slide ${it.position}: ${e.message}`); return `failed at slide ${it.position}`; }
        await setPost(env, post.id, { error: `slide ${it.position}: ${e.message}`.slice(0, 500) });
        return `slide ${it.position} container failed (attempt ${attempts}), retry next tick`;
      }
    }
    // 2. wait until every child is FINISHED
    let pending = 0;
    for (const it of items) {
      if (it.status_code === "FINISHED") continue;
      const c = await g(env, it.container_id, { params: { fields: "status_code,status" } });
      await env.DB.prepare("UPDATE feed_items SET status_code=? WHERE post_id=? AND position=?").bind(c.status_code || null, post.id, it.position).run();
      if (c.status_code === "FINISHED") continue;
      if (c.status_code === "ERROR" || c.status_code === "EXPIRED") {
        const attempts = (it.attempts || 0) + 1;
        // make a fresh child for this slide (an unpublished child can't go live on its own)
        await env.DB.prepare("UPDATE feed_items SET container_id=NULL, status_code=NULL, attempts=?, error=? WHERE post_id=? AND position=?")
          .bind(attempts, `${c.status_code} ${c.status || ""}`.trim(), post.id, it.position).run();
        if (attempts >= 3) { await fail(env, post.id, `slide ${it.position}: Instagram ${c.status_code} ${c.status || ""}`); return `failed at slide ${it.position}`; }
        pending++;
        continue;
      }
      if (Date.now() - Date.parse(post.started_at || post.updated_at) > STUCK_MS) { await fail(env, post.id, `slide ${it.position} still processing after 20 minutes`); return "failed: stuck"; }
      pending++;
    }
    if (pending) return `${items.length - pending}/${items.length} slides processed`;
    // 3. the carousel container, children in slide order
    if (!post.parent_container_id) {
      const params = { media_type: "CAROUSEL", children: items.map((i) => i.container_id).join(",") };
      if (post.caption) params.caption = post.caption;
      try {
        const c = await g(env, `${env.IG_USER_ID}/media`, { method: "POST", params });
        await setPost(env, post.id, { parent_container_id: c.id, parent_created_at: nowIso(), error: null });
        post.parent_container_id = c.id; post.parent_created_at = nowIso();
      } catch (e) {
        if (e instanceof BudgetOut) throw e;
        return transient(env, post, `carousel container: ${e.message}`);
      }
    }
  } else if (!post.parent_container_id) {
    const it = items[0];
    const params = { image_url: it.image_url };
    if (post.caption) params.caption = post.caption;
    if (it.alt_text) params.alt_text = it.alt_text;
    try {
      const c = await g(env, `${env.IG_USER_ID}/media`, { method: "POST", params });
      await setPost(env, post.id, { parent_container_id: c.id, parent_created_at: nowIso(), error: null });
      post.parent_container_id = c.id; post.parent_created_at = nowIso();
    } catch (e) {
      if (e instanceof BudgetOut) throw e;
      return transient(env, post, `image container: ${e.message}`);
    }
  }

  // 4. parent processed?
  const c = await g(env, post.parent_container_id, { params: { fields: "status_code,status" } });
  if (c.status_code === "FINISHED") {
    await setPost(env, post.id, { status: "ready", error: null });
    return "ready";
  }
  if (c.status_code === "IN_PROGRESS") {
    if (Date.now() - Date.parse(post.parent_created_at) > STUCK_MS) { await fail(env, post.id, "post container still processing after 20 minutes"); return "failed: stuck"; }
    return "container processing";
  }
  if (c.status_code === "EXPIRED") { await resetContainers(env, post.id); return "container expired → rebuilding"; }
  // ERROR (or anything unexpected): drop the parent and try again a couple of times
  await setPost(env, post.id, { parent_container_id: null, parent_created_at: null });
  return transient(env, post, `Instagram ${c.status_code} ${c.status || ""}`.trim());
}

async function transient(env, post, msg) {
  const attempts = (post.attempts || 0) + 1;
  if (attempts >= 3) { await fail(env, post.id, msg); return "failed: " + msg; }
  await setPost(env, post.id, { attempts, error: msg.slice(0, 500) });
  return `${msg} (attempt ${attempts}), retry next tick`;
}

// Only ever called with a FINISHED container whose publish we haven't tried, or (from reconcile) whose
// container Instagram has just confirmed is still FINISHED, i.e. not published.
async function publish(env, deps, g, post) {
  const attempts = (post.publish_attempts || 0) + 1;
  const mark = await env.DB.prepare(`UPDATE feed_posts SET status='publishing', publish_attempted_at=?, publish_attempts=?, updated_at=?
      WHERE id=? AND status IN ('ready','publishing') AND publish_at <= ? AND media_id IS NULL`)
    .bind(nowIso(), attempts, nowIso(), post.id, nowIso()).run();
  if (!mark.meta.changes) return "not publishing: post changed (cancelled/rescheduled) just now";
  let r;
  try {
    r = await g(env, `${env.IG_USER_ID}/media_publish`, { method: "POST", params: { creation_id: post.parent_container_id }, timeoutMs: PUBLISH_TIMEOUT_MS });
  } catch (e) {
    if (e instanceof BudgetOut) throw e;
    // Outcome unknown (timeout) or refused: stay in 'publishing'. The next tick checks what really happened.
    await setPost(env, post.id, { error: `publish ${isTimeout(e) ? "timed out" : "error"} (attempt ${attempts}): ${e.message}`.slice(0, 500) });
    return `publish attempt ${attempts} unconfirmed (${isTimeout(e) ? "timeout" : "error"}) → reconcile next tick`;
  }
  await setPost(env, post.id, { media_id: r.id }); // saved first: nothing below can lead to a second publish
  await finishPublished(env, deps, g, post, r.id);
  return `published ${r.id}`;
}

async function reconcile(env, deps, g, post) {
  if (post.media_id) { await finishPublished(env, deps, g, post, post.media_id); return `published ${post.media_id} (finished bookkeeping)`; }
  const since = Date.parse(post.publish_attempted_at || post.updated_at);
  if (Date.now() - since < RECONCILE_WAIT_MS) return "waiting before checking the publish result";

  const found = await findPublished(env, g, post);
  if (found) { await setPost(env, post.id, { media_id: found }); await finishPublished(env, deps, g, post, found); return `reconciled: found live post ${found}`; }

  const c = await g(env, post.parent_container_id, { params: { fields: "status_code,status" } });
  if (c.status_code === "PUBLISHED") {
    // Live, but we can't see which media it is yet
    if (Date.now() - since > 15 * 60e3) {
      await setPost(env, post.id, { status: "uncertain", error: "Instagram says the container is published but the post wasn't found in the latest media. Check the profile." });
      return "uncertain";
    }
    return "container PUBLISHED, looking for the media next tick";
  }
  if (c.status_code === "FINISHED") {
    // Instagram confirms it was NOT published: the same container may be published again
    if ((post.publish_attempts || 0) >= MAX_PUBLISH_ATTEMPTS) { await fail(env, post.id, `not published after ${post.publish_attempts} attempts: ${post.error || ""}`); return "failed: publish attempts used"; }
    return publish(env, deps, g, post);
  }
  if (c.status_code === "IN_PROGRESS") return "container IN_PROGRESS, waiting";
  // ERROR / EXPIRED: definitely not live
  await fail(env, post.id, `not published: container ${c.status_code} ${c.status || ""}. ${post.error || ""}`.trim());
  return "failed: container " + c.status_code;
}

// The newest posts on the profile, matched on type, caption and time
async function findPublished(env, g, post) {
  const r = await g(env, `${env.IG_USER_ID}/media`, { params: { fields: "id,caption,media_type,timestamp", limit: "10" } });
  const want = post.kind === "CAROUSEL" ? "CAROUSEL_ALBUM" : "IMAGE";
  const after = Date.parse(post.started_at || post.publish_attempted_at) - 5 * 60e3;
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  return (r.data || []).find((m) => m.media_type === want && Date.parse(m.timestamp) >= after && norm(m.caption) === norm(post.caption))?.id || null;
}

async function finishPublished(env, deps, g, post, mediaId) {
  let m = null;
  try { m = await g(env, mediaId, { params: { fields: deps.MEDIA_FIELDS } }); } catch (e) { if (e instanceof BudgetOut) throw e; m = { id: mediaId }; }
  await deps.upsertMedia(env, { ...m, id: mediaId });
  // The DM pack picked in the Schedule tab wins over whatever the caption says
  if (post.keyword) await env.DB.prepare("UPDATE media SET keyword=?, rule_source='manual', enabled=1, updated_at=? WHERE media_id=?").bind(post.keyword, nowIso(), mediaId).run();
  await setPost(env, post.id, { status: "published", permalink: m?.permalink || null, published_at: nowIso(), error: null });
}
