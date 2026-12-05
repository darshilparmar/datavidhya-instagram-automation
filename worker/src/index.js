// DataVidhya Instagram automation — comment-to-DM bot + stats API (Cloudflare Worker)
//
// Comment-to-DM (per reel):
//   • Each reel/post gets a keyword from its caption ("Comment KAFKA …") or a manual rule set in the dashboard.
//   • ANY comment on that reel (🙌, "interested", "kafka") gets that reel's pack — never another reel's.
//   • Reels with no keyword / rule switched off never trigger. One DM per person per reel.
//   • DM flow: button "Send me the links" → follow check → links (ask to follow once more, then send anyway).
//
// Stats: hourly follower snapshots, daily account insights (views, reach, follows/unfollows),
// reel metrics, DM funnel. Exposed under /api/* (header x-api-key = STATS_KEY) for the Vercel dashboard.
//
// Instagram API with Unified Login (graph.facebook.com + system user token in IG_TOKEN).

import KEYWORDS from "./keywords.json";
import { feedApi, feedActive, runFeed } from "./feed-posts.js";

const PUBLIC_REPLIES = ["Sent 📩 check your DMs!", "Done! Check your inbox 🙌", "Sent it to your DMs 📩", "Check your DMs 🚀"];
const DAY = 24 * 3600 * 1000;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    const p = url.pathname;
    if (p === "/webhook" && req.method === "GET") return verifyWebhook(url, env);
    if (p === "/webhook" && req.method === "POST") {
      const body = await req.text();
      if (!(await validSignature(req, body, env))) return new Response("bad signature", { status: 401 });
      ctx.waitUntil(handleWebhook(JSON.parse(body), env).catch((e) => console.log("webhook error", e.message)));
      return new Response("EVENT_RECEIVED");
    }
    if (p === "/health") return new Response("ok");
    if (p.startsWith("/api/")) {
      if (req.headers.get("x-api-key") !== env.STATS_KEY && url.searchParams.get("key") !== env.STATS_KEY)
        return json({ error: "unauthorized" }, 401);
      try { return await api(req, url, env); }
      catch (e) { console.log("api error", p, e.message); return json({ error: e.message }, 500); }
    }
    return new Response("DataVidhya automation");
  },

  async scheduled(event, env, ctx) {
    const minute = new Date(event.scheduledTime || Date.now()).getUTCMinutes();
    // Each run has a subrequest cap, so per-reel insights get their own run every 30 minutes instead of sharing a busy one.
    const last = await env.DB.prepare("SELECT value FROM settings WHERE key='media_metrics'").first().catch(() => null);
    const lastAt = last ? (JSON.parse(last.value).at || 0) : 0;
    const metricsDue = Date.now() - lastAt > 30 * 60e3 && minute >= 2; // never on the hourly tick
    // Image posts / carousels near their time get a run of their own (every other tick, or every tick once one is due)
    const feed = await feedActive(env).catch(() => ({ active: false }));
    const feedTick = feed.active && (feed.urgent || (minute / 2) % 2 === 0);
    const jobs = feedTick ? [runFeed(env, feedDeps, minute < 2 ? 30 : 40)]
      : metricsDue
      ? [refreshMediaMetrics(env)]
      : [refreshMedia(env).then(() => pollComments(env)), publishDue(env).then(() => decideTests(env))];
    if (minute < 2) jobs.push(snapshotAccount(env), refreshDaily(env)); // hourly
    ctx.waitUntil(Promise.allSettled(jobs).then((r) => r.forEach((x) => x.status === "rejected" && console.log("job failed", x.reason?.message))));
  },
};

const json = (o, status = 200) => Response.json(o, { status });
const now = () => new Date().toISOString();

// ------------------------------------------------------------------ keywords

// "Comment KAFKA", "comment 'SQL' below", "Comment “ROADMAP” and I'll send…", "comment the word SPARK"
function keywordFromCaption(caption) {
  if (!caption) return { keyword: null, raw: null };
  const re = /comment(?:\s+the\s+word)?\s*[:\-–—]?\s*(["“'‘«]?)\s*([A-Za-z][A-Za-z0-9]{1,20})/gi;
  let m, raw = null;
  while ((m = re.exec(caption))) {
    // Only a quoted word ("Projects") or an ALL-CAPS word (SQL) is a keyword,
    // so "comment your answer below" is ignored.
    if (!m[1] && m[2] !== m[2].toUpperCase()) continue;
    const w = m[2].toUpperCase();
    raw = raw || w;
    if (KEYWORDS[w]) return { keyword: w, raw: w };
    // Plurals: PROJECTS → PROJECT
    if (w.endsWith("S") && KEYWORDS[w.slice(0, -1)]) return { keyword: w.slice(0, -1), raw: w };
  }
  return { keyword: null, raw };
}

// For DMs sent straight to the inbox ("SQL"), not comments
function matchKeyword(text) {
  if (!text) return null;
  const tokens = text.toUpperCase().replace(/[^A-Z0-9 ]+/g, " ").split(/\s+/).filter(Boolean);
  if (tokens.length === 0 || tokens.length > 5) return null;
  for (const t of tokens) {
    const k = KEYWORDS[t];
    if (k && !(k.strict && tokens.length !== 1)) return t;
  }
  return null;
}

function linksButtons(kw) {
  const k = KEYWORDS[kw];
  const b = [];
  if (k.guide) b.push({ type: "web_url", url: k.guide, title: "📘 Free guide" });
  if (k.video) b.push({ type: "web_url", url: k.video, title: "▶️ Watch the video" });
  if (k.course) b.push({ type: "web_url", url: k.course, title: "🎓 Course" });
  else if (k.practice) b.push({ type: "web_url", url: k.practice, title: "💻 Practice" });
  return buttonTemplate(`Here you go 🎁 ${k.title}. Tap a link below 👇`, b.slice(0, 3));
}

function linksMessage(kw) {
  const k = KEYWORDS[kw];
  const lines = [`Here you go 🎁 ${k.title}`, ""];
  if (k.guide) lines.push(`📘 Free guide: ${k.guide}`);
  if (k.video) lines.push(`▶️ Watch: ${k.video}`);
  if (k.course) lines.push(`🎓 Course: ${k.course}`);
  if (k.practice) lines.push(`💻 Practice: ${k.practice}`);
  lines.push("", "More free videos: https://www.youtube.com/@DarshilParmar/videos");
  return lines.join("\n").slice(0, 1000);
}

// ------------------------------------------------------------------ graph helpers

async function graph(env, path, { method = "GET", params = {}, body, timeoutMs } = {}) {
  const u = new URL(`https://${env.GRAPH_HOST || "graph.facebook.com"}/${env.GRAPH_VERSION}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const res = await fetch(u, {
    method,
    headers: { Authorization: `Bearer ${env.IG_TOKEN}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(out.error || out).slice(0, 300)}`);
  return out;
}

const sendMessage = (env, recipient, message) =>
  graph(env, `${env.IG_USER_ID}/messages`, { method: "POST", body: { recipient, message } });

const buttonTemplate = (text, buttons) => ({ attachment: { type: "template", payload: { template_type: "button", text, buttons } } });

// ------------------------------------------------------------------ media + rules

const MEDIA_FIELDS = "id,caption,media_type,media_product_type,permalink,timestamp,thumbnail_url,media_url,like_count,comments_count";

async function refreshMedia(env) {
  const res = await graph(env, `${env.IG_USER_ID}/media`, { params: { fields: MEDIA_FIELDS, limit: env.MEDIA_TO_WATCH || "25" } });
  for (const m of res.data || []) await upsertMedia(env, m);
  return res.data || [];
}

async function upsertMedia(env, m) {
  const { keyword, raw } = keywordFromCaption(m.caption);
  await env.DB.prepare(
    `INSERT INTO media (media_id, caption, keyword, keyword_raw, rule_source, enabled, permalink, media_type, product_type, thumbnail_url, posted_at, likes, comments, updated_at)
     VALUES (?,?,?,?,'caption',1,?,?,?,?,?,?,?,?)
     ON CONFLICT(media_id) DO UPDATE SET caption=excluded.caption, keyword_raw=excluded.keyword_raw,
       keyword = CASE WHEN media.rule_source='manual' THEN media.keyword ELSE excluded.keyword END,
       permalink=excluded.permalink, thumbnail_url=excluded.thumbnail_url, likes=excluded.likes,
       comments=excluded.comments, updated_at=excluded.updated_at`
  ).bind(m.id, m.caption || null, keyword, raw, m.permalink || null, m.media_type || null, m.media_product_type || null,
    m.thumbnail_url || m.media_url || null, m.timestamp || null, m.like_count ?? null, m.comments_count ?? null, now()).run();
}

async function ruleFor(env, mediaId) {
  let row = await env.DB.prepare("SELECT keyword, enabled FROM media WHERE media_id=?").bind(mediaId).first();
  if (!row) { // webhook for a post we haven't seen yet
    const m = await graph(env, mediaId, { params: { fields: MEDIA_FIELDS } }).catch(() => null);
    if (m) { await upsertMedia(env, m); row = await env.DB.prepare("SELECT keyword, enabled FROM media WHERE media_id=?").bind(mediaId).first(); }
  }
  return row && row.enabled && row.keyword && KEYWORDS[row.keyword] ? row.keyword : null;
}

// ------------------------------------------------------------------ comments → DM

async function pollComments(env) {
  const startAfter = Date.parse(env.START_AFTER || "1970-01-01");
  const weekAgo = Date.now() - 7 * DAY; // private replies only allowed within 7 days
  const { results } = await env.DB.prepare(
    "SELECT media_id FROM media WHERE enabled=1 AND keyword IS NOT NULL AND posted_at > ? ORDER BY posted_at DESC LIMIT 25"
  ).bind(new Date(Date.now() - 30 * DAY).toISOString()).all();
  let sent = 0;
  const max = Number(env.MAX_DMS_PER_RUN || 25);
  for (const { media_id } of results) {
    const res = await graph(env, `${media_id}/comments`, { params: { fields: "id,text,timestamp,from{id,username}", limit: "50" } });
    for (const c of res.data || []) {
      const t = Date.parse(c.timestamp);
      if (t < startAfter || t < weekAgo) continue;
      if (sent >= max) return;
      if (await handleComment(env, { id: c.id, text: c.text, mediaId: media_id, from: c.from })) sent++;
    }
  }
}

// returns true if a DM was sent
async function handleComment(env, c) {
  if (!c.mediaId || !c.from?.id) return false;
  if (c.from.id === env.IG_USER_ID || c.from.username === env.IG_USERNAME) return false;
  const seen = await env.DB.prepare("INSERT OR IGNORE INTO comments (comment_id, media_id, commenter_id, username, text, created_at) VALUES (?,?,?,?,?,?)")
    .bind(c.id, c.mediaId, c.from.id, c.from.username || null, (c.text || "").slice(0, 300), now()).run();
  if (!seen.meta.changes) return false; // comment already processed

  const kw = await ruleFor(env, c.mediaId);
  if (!kw) return false; // this reel has no rule → no DM

  // one DM per person per reel
  const lead = await env.DB.prepare(
    "INSERT OR IGNORE INTO leads (media_id, commenter_id, username, keyword, comment_id, comment_text, stage, created_at, updated_at) VALUES (?,?,?,?,?,?,'dm_sent',?,?)"
  ).bind(c.mediaId, c.from.id, c.from.username || null, kw, c.id, (c.text || "").slice(0, 300), now(), now()).run();
  if (!lead.meta.changes) return false;

  try {
    await graph(env, `${c.id}/replies`, { method: "POST", body: { message: PUBLIC_REPLIES[Math.floor(Math.random() * PUBLIC_REPLIES.length)] } });
  } catch (e) { console.log("public reply failed", e.message); }

  const text = `Hey${c.from.username ? " @" + c.from.username : ""}! 👋 Your ${KEYWORDS[kw].title} is ready. Tap below and I'll send everything.`;
  const payload = `GET:${kw}:${c.mediaId}`;
  try {
    await sendMessage(env, { comment_id: c.id }, buttonTemplate(text, [{ type: "postback", title: "Send me the links", payload }]));
  } catch (e) {
    console.log("button private reply failed, falling back to text", e.message);
    try {
      await sendMessage(env, { comment_id: c.id }, { text: text.replace("Tap below", "Reply " + kw) });
    } catch (e2) {
      console.log("private reply failed", e2.message);
      await env.DB.prepare("UPDATE leads SET stage='dm_failed', updated_at=? WHERE media_id=? AND commenter_id=?").bind(now(), c.mediaId, c.from.id).run();
      await log(env, { kw, mediaId: c.mediaId, username: c.from.username, event: "dm_failed" });
      return false;
    }
  }
  await log(env, { kw, mediaId: c.mediaId, username: c.from.username, event: "private_reply" });
  return true;
}

// ------------------------------------------------------------------ webhook

async function handleWebhook(payload, env) {
  for (const entry of payload.entry || []) {
    for (const ch of entry.changes || []) {
      if (ch.field === "comments" && ch.value?.id) {
        await handleComment(env, { id: ch.value.id, text: ch.value.text, mediaId: ch.value.media?.id, from: ch.value.from })
          .catch((e) => console.log("comment webhook error", e.message));
      }
    }
    for (const ev of entry.messaging || []) {
      const igsid = ev.sender?.id;
      if (!igsid || igsid === env.IG_USER_ID || ev.message?.is_echo) continue;
      const payloadStr = ev.postback?.payload || ev.message?.quick_reply?.payload;
      try {
        if (payloadStr) await handlePayload(env, igsid, payloadStr);
        else if (ev.message?.text) {
          const kw = matchKeyword(ev.message.text);
          if (kw) await handlePayload(env, igsid, `GET:${kw}:dm`);
        }
      } catch (e) {
        console.log("messaging error", e.message);
        await log(env, { kw: (payloadStr || "").split(":")[1] || null, igsid, event: "messaging_error", detail: e.message }).catch(() => {});
      }
    }
  }
}

async function handlePayload(env, igsid, payload) {
  const [action, kw, mediaId = null] = payload.split(":");
  if (!KEYWORDS[kw]) return;
  const profile = await graph(env, igsid, { params: { fields: "username,is_user_follow_business" } }).catch(() => ({}));
  const following = profile.is_user_follow_business === true;
  const username = profile.username || null;

  const sess = await env.DB.prepare("SELECT attempts FROM sessions WHERE igsid=? AND keyword=?").bind(igsid, kw).first();
  const attempts = sess?.attempts || 0;
  const tapped = { kw, mediaId, username, igsid };

  if (action === "GET") await log(env, { ...tapped, event: following ? "tapped_following" : "tapped_not_following" });
  if (action === "FOLLOWED" && following) await log(env, { ...tapped, event: "followed_after_ask" });

  if (following || (action === "FOLLOWED" && attempts >= 2)) {
    let how = "buttons";
    try {
      await sendMessage(env, { id: igsid }, linksButtons(kw));
    } catch (e) {
      await log(env, { ...tapped, event: "links_buttons_failed", detail: e.message });
      how = "text";
      try {
        await sendMessage(env, { id: igsid }, { text: linksMessage(kw) });
      } catch (e2) {
        await log(env, { ...tapped, event: "links_failed", detail: e2.message });
        throw e2;
      }
    }
    await upsertSession(env, igsid, kw, mediaId, "links_sent", attempts);
    await updateLead(env, mediaId, username, following ? "links_sent" : "links_sent_not_following", following);
    await log(env, { ...tapped, event: (following ? "links_sent" : "links_sent_after_retry") + (how === "buttons" ? "_buttons" : "") });
    return;
  }

  const firstAsk = action === "GET";
  const text = firstAsk
    ? "Almost there! 🙌 Follow @datavidhya for daily data engineering tips, then tap \"I followed ✅\" and I'll send all the links."
    : "Hmm, I can't see the follow yet 👀 Follow @datavidhya, then tap \"I followed ✅\" again.";
  await sendMessage(env, { id: igsid }, buttonTemplate(text, [
    { type: "web_url", url: `https://www.instagram.com/${env.IG_USERNAME}/`, title: "Open @" + env.IG_USERNAME },
    { type: "postback", title: "I followed ✅", payload: `FOLLOWED:${kw}:${mediaId || ""}` },
  ]));
  await upsertSession(env, igsid, kw, mediaId, "asked_follow", firstAsk ? 1 : attempts + 1);
  await updateLead(env, mediaId, username, "asked_follow", false);
  await log(env, { ...tapped, event: firstAsk ? "asked_follow" : "asked_follow_again" });
}

async function upsertSession(env, igsid, kw, mediaId, stage, attempts) {
  await env.DB.prepare(
    `INSERT INTO sessions (igsid, keyword, media_id, stage, attempts, updated_at) VALUES (?,?,?,?,?,?)
     ON CONFLICT(igsid, keyword) DO UPDATE SET media_id=excluded.media_id, stage=excluded.stage, attempts=excluded.attempts, updated_at=excluded.updated_at`
  ).bind(igsid, kw, mediaId, stage, attempts, now()).run();
}

// Leads are keyed by commenter id; the DM side only knows the IGSID + username, so match on username.
async function updateLead(env, mediaId, username, stage, following) {
  if (!mediaId || mediaId === "dm" || !username) return;
  await env.DB.prepare("UPDATE leads SET stage=?, following=?, updated_at=? WHERE media_id=? AND username=?")
    .bind(stage, following ? 1 : 0, now(), mediaId, username).run();
}

const log = (env, { kw, mediaId = null, username = null, igsid = null, event, detail = null }) =>
  env.DB.prepare("INSERT INTO events (ts, igsid, keyword, media_id, event, username, detail) VALUES (?,?,?,?,?,?,?)")
    .bind(now(), igsid, kw, mediaId && mediaId !== "dm" ? mediaId : null, event, username, detail ? String(detail).slice(0, 500) : null).run();

// ------------------------------------------------------------------ stats collection

async function snapshotAccount(env) {
  const a = await graph(env, env.IG_USER_ID, { params: { fields: "username,followers_count,follows_count,media_count" } });
  await env.DB.prepare("INSERT OR REPLACE INTO account_snapshots (ts, followers, follows, media_count) VALUES (?,?,?,?)")
    .bind(now(), a.followers_count ?? null, a.follows_count ?? null, a.media_count ?? null).run();
  return a;
}

// One day of account insights (Instagram day boundaries are in the account's time zone; we use UTC days).
async function fetchDay(env, day) {
  const since = Math.floor(Date.parse(day + "T00:00:00Z") / 1000), until = since + 86400;
  const base = { period: "day", metric_type: "total_value", since: String(since), until: String(until) };
  const out = { day, views: null, reach: null, follows: null, unfollows: null };
  try {
    const r = await graph(env, `${env.IG_USER_ID}/insights`, { params: { ...base, metric: "views,reach" } });
    for (const d of r.data || []) out[d.name] = d.total_value?.value ?? null;
  } catch (e) { console.log("views/reach insights", day, e.message); }
  try {
    const r = await graph(env, `${env.IG_USER_ID}/insights`, { params: { ...base, metric: "follows_and_unfollows", breakdown: "follow_type" } });
    const res = r.data?.[0]?.total_value?.breakdowns?.[0]?.results || [];
    for (const x of res) {
      if (x.dimension_values?.[0] === "FOLLOWER") out.follows = x.value;
      if (x.dimension_values?.[0] === "NON_FOLLOWER") out.unfollows = x.value;
    }
  } catch (e) { console.log("follows insights", day, e.message); }
  return out;
}

// Backfills the last 30 days once, then refreshes today and yesterday every hour.
async function refreshDaily(env, force = false) {
  const days = [];
  for (let i = 0; i < 30; i++) days.push(new Date(Date.now() - i * DAY).toISOString().slice(0, 10));
  const { results } = await env.DB.prepare("SELECT day FROM account_daily").all();
  const have = new Set(results.map((r) => r.day));
  const todo = days.filter((d, i) => force || i < 2 || !have.has(d)).slice(0, 12); // stay well under rate limits per run
  for (const d of todo) {
    const v = await fetchDay(env, d);
    await env.DB.prepare("INSERT OR REPLACE INTO account_daily (day, views, reach, follows, unfollows, updated_at) VALUES (?,?,?,?,?,?)")
      .bind(v.day, v.views, v.reach, v.follows, v.unfollows, now()).run();
  }
}

async function refreshMediaMetrics(env) {
  // trial/winner posts from the scheduler first, then the newest reels; max 18 reels per run (≤ 36 subrequests)
  const { results } = await env.DB.prepare(
    `SELECT media_id FROM media WHERE posted_at > ?
     ORDER BY (media_id IN (SELECT media_id FROM posts WHERE media_id IS NOT NULL AND published_at > ?)) DESC, posted_at DESC LIMIT 18`
  ).bind(new Date(Date.now() - 30 * DAY).toISOString(), new Date(Date.now() - 3 * DAY).toISOString()).all();
  let ok = 0, last = null;
  for (const m of results) {
    try { await fetchInsights(env, m.media_id); ok++; } catch (e) { last = `${m.media_id}: ${e.message}`; console.log("media insights", last); }
  }
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('media_metrics', ?)")
    .bind(JSON.stringify({ at: Date.now(), ok, tried: results.length, last_error: last })).run();
}

// Views, reach, shares, saves, likes, comments and, for reels, total + average watch time (ms)
async function fetchInsights(env, mediaId) {
  const base = "views,reach,saved,shares,total_interactions,likes,comments";
  const reel = base + ",ig_reels_video_view_total_time,ig_reels_avg_watch_time";
  let r;
  try { r = await graph(env, `${mediaId}/insights`, { params: { metric: reel } }); }
  catch { r = await graph(env, `${mediaId}/insights`, { params: { metric: base } }); }
  const v = {};
  for (const d of r.data || []) v[d.name] = d.values?.[0]?.value ?? d.total_value?.value ?? null;
  await env.DB.prepare(`UPDATE media SET views=?, reach=?, saves=?, shares=?, interactions=?, likes_i=?, comments_i=?,
      total_watch_ms=?, avg_watch_ms=?, metrics_at=? WHERE media_id=?`)
    .bind(v.views ?? null, v.reach ?? null, v.saved ?? null, v.shares ?? null, v.total_interactions ?? null, v.likes ?? null, v.comments ?? null,
      v.ig_reels_video_view_total_time ?? null, v.ig_reels_avg_watch_time ?? null, now(), mediaId).run();
  return v;
}

// ------------------------------------------------------------------ API for the dashboard


// ------------------------------------------------------------------ publisher (Schedule tab)
// Each cron tick: start containers for reels that are due, then publish the ones Instagram has finished processing.
const TRIALS = ["MANUAL", "SS_PERFORMANCE"];

async function publishDue(env) {
  await checkPublishAccess(env);
  const processing = (await env.DB.prepare("SELECT * FROM posts WHERE status='processing' ORDER BY publish_at LIMIT 10").all()).results;
  for (const post of processing) {
    await checkContainer(env, post).catch(async (e) => {
      // Network or API hiccup: try again next tick, give up after 5
      const attempts = (post.attempts || 0) + 1;
      if (attempts >= 5) return failPost(env, post, e.message);
      await env.DB.prepare("UPDATE posts SET attempts=?, error=?, updated_at=? WHERE id=?").bind(attempts, e.message.slice(0, 500), now(), post.id).run();
    });
  }

  const due = (await env.DB.prepare("SELECT * FROM posts WHERE status='scheduled' AND publish_at <= ? ORDER BY publish_at LIMIT 3").bind(now()).all()).results;
  for (const post of due) await startContainer(env, post);
}

// Every 6 h, record whether the token can publish (and the 24 h quota), so problems show up before a reel is due
async function checkPublishAccess(env, force = false) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key='publish_access'").first();
  const prev = row ? JSON.parse(row.value) : null;
  if (!force && prev && Date.now() - prev.at < 6 * 3600e3) return prev;
  let out;
  try {
    const r = await graph(env, `${env.IG_USER_ID}/content_publishing_limit`, { params: { fields: "config,quota_usage" } });
    const d = r.data?.[0] || {};
    out = { ok: true, at: Date.now(), used: d.quota_usage ?? null, total: d.config?.quota_total ?? null, window_hours: d.config?.quota_duration ? d.config.quota_duration / 3600 : null };
  } catch (e) {
    out = { ok: false, at: Date.now(), error: e.message.slice(0, 400) };
  }
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('publish_access', ?)").bind(JSON.stringify(out)).run();
  console.log("publish access", JSON.stringify(out));
  return out;
}

async function startContainer(env, post) {
  const params = { media_type: "REELS", video_url: post.video_url };
  // Trial reels never go to followers' feeds, so share_to_feed only applies to normal reels
  if (!post.trial) params.share_to_feed = post.share_to_feed ? "true" : "false";
  if (post.caption) params.caption = post.caption;
  if (post.thumb_offset != null) params.thumb_offset = String(post.thumb_offset);
  if (post.trial) params.trial_params = JSON.stringify({ graduation_strategy: post.trial });
  try {
    const c = await graph(env, `${env.IG_USER_ID}/media`, { method: "POST", params });
    await env.DB.prepare("UPDATE posts SET status='processing', container_id=?, started_at=?, error=NULL, updated_at=? WHERE id=?")
      .bind(c.id, now(), now(), post.id).run();
    console.log("publish: container", post.id, c.id);
  } catch (e) {
    const attempts = (post.attempts || 0) + 1;
    // Retry on the next ticks, give up after 3 tries
    await env.DB.prepare("UPDATE posts SET attempts=?, error=?, status=?, updated_at=? WHERE id=?")
      .bind(attempts, e.message.slice(0, 500), attempts >= 3 ? "failed" : "scheduled", now(), post.id).run();
    console.log("publish: container failed", post.id, e.message);
  }
}

async function checkContainer(env, post) {
  const c = await graph(env, post.container_id, { params: { fields: "status_code,status" } });
  if (c.status_code === "IN_PROGRESS") {
    if (Date.now() - Date.parse(post.started_at) > 30 * 60000) return failPost(env, post, "Instagram was still processing the video after 30 minutes");
    return;
  }
  if (c.status_code === "ERROR" || c.status_code === "EXPIRED") return failPost(env, post, `Instagram: ${c.status_code} ${c.status || ""}`.trim());
  // FINISHED (or PUBLISHED by an earlier tick that died half-way)
  let mediaId = post.media_id;
  if (c.status_code !== "PUBLISHED") {
    const r = await graph(env, `${env.IG_USER_ID}/media_publish`, { method: "POST", params: { creation_id: post.container_id } });
    mediaId = r.id;
    // Save straight away so a crash below can never lead to a second publish
    await env.DB.prepare("UPDATE posts SET media_id=?, attempts=0, updated_at=? WHERE id=?").bind(mediaId, now(), post.id).run();
  } else if (!mediaId) {
    // Published by a tick that died before saving the id: find it by caption among the latest posts
    const latest = await graph(env, `${env.IG_USER_ID}/media`, { params: { fields: "id,caption,timestamp", limit: "10" } });
    mediaId = (latest.data || []).find((x) => (x.caption || "") === (post.caption || "") && Date.parse(x.timestamp) >= Date.parse(post.started_at) - 60000)?.id || null;
  }
  const m = mediaId ? await graph(env, mediaId, { params: { fields: MEDIA_FIELDS } }).catch(() => ({ id: mediaId })) : null;
  if (m) {
    await upsertMedia(env, { ...m, id: mediaId });
    // The keyword picked in the Schedule tab wins over whatever the caption says
    if (post.keyword) await env.DB.prepare("UPDATE media SET keyword=?, rule_source='manual', enabled=1, updated_at=? WHERE media_id=?").bind(post.keyword, now(), mediaId).run();
  }
  await env.DB.prepare("UPDATE posts SET status='published', media_id=?, permalink=?, published_at=?, error=NULL, updated_at=? WHERE id=?")
    .bind(mediaId || null, m?.permalink || null, now(), now(), post.id).run();
  console.log("publish: published", post.id, mediaId);
}

async function failPost(env, post, msg) {
  await env.DB.prepare("UPDATE posts SET status='failed', error=?, updated_at=? WHERE id=?").bind(String(msg).slice(0, 500), now(), post.id).run();
  console.log("publish: failed", post.id, msg);
}

async function postsApi(req, url, env) {
  const p = url.pathname;
  if (p === "/api/posts" && req.method === "GET") {
    const { results } = await env.DB.prepare(`SELECT p.*, t.status AS test_status, t.title AS test_title FROM posts p LEFT JOIN tests t ON t.id = p.test_id
      ORDER BY CASE WHEN p.status IN ('scheduled','processing') THEN 0 ELSE 1 END, p.publish_at DESC LIMIT 200`).all();
    return json({ posts: results, keywords: Object.keys(KEYWORDS) });
  }
  if (p === "/api/posts" && req.method === "POST") {
    const b = await req.json();
    const video = String(b.video_url || "");
    if (!/^https:\/\/\S+$/.test(video)) return json({ error: "video_url must be a public https URL" }, 400);
    const at = Date.parse(b.publish_at);
    if (!Number.isFinite(at)) return json({ error: "publish_at must be a date" }, 400);
    const kw = b.keyword ? String(b.keyword).toUpperCase() : null;
    if (kw && !KEYWORDS[kw]) return json({ error: `unknown keyword ${kw}` }, 400);
    const trial = b.trial ? String(b.trial).toUpperCase() : null;
    if (trial && !TRIALS.includes(trial)) return json({ error: "trial must be MANUAL or SS_PERFORMANCE" }, 400);
    const caption = b.caption ? String(b.caption).slice(0, 2200) : null;
    const thumb = b.thumb_offset === "" || b.thumb_offset == null ? null : Math.max(0, Math.round(Number(b.thumb_offset)));
    const r = await env.DB.prepare(
      `INSERT INTO posts (video_url, caption, keyword, publish_at, trial, share_to_feed, thumb_offset, title, status, role, created_at, updated_at)
       VALUES (?,?,?,?,?,?,?,?,'scheduled','single',?,?) RETURNING id`)
      .bind(video, caption, kw, new Date(at).toISOString(), trial, b.share_to_feed === false ? 0 : 1, Number.isFinite(thumb) ? thumb : null,
        b.title ? String(b.title).slice(0, 120) : null, now(), now()).first();
    return json({ ok: true, id: r.id });
  }
  const one = p.match(/^\/api\/posts\/(\d+)\/(cancel|retry|reschedule|video-deleted)$/);
  if (one && req.method === "POST") {
    const id = Number(one[1]);
    if (one[2] === "cancel") await env.DB.prepare("UPDATE posts SET status='cancelled', updated_at=? WHERE id=? AND status='scheduled'").bind(now(), id).run();
    if (one[2] === "video-deleted") await env.DB.prepare("UPDATE posts SET video_deleted=1, updated_at=? WHERE id=?").bind(now(), id).run();
    if (one[2] === "retry") await env.DB.prepare("UPDATE posts SET status='scheduled', attempts=0, container_id=NULL, error=NULL, updated_at=? WHERE id=? AND status='failed'").bind(now(), id).run();
    if (one[2] === "reschedule") {
      const b = await req.json(); const at = Date.parse(b.publish_at);
      if (!Number.isFinite(at)) return json({ error: "publish_at must be a date" }, 400);
      await env.DB.prepare("UPDATE posts SET publish_at=?, updated_at=? WHERE id=? AND status='scheduled'").bind(new Date(at).toISOString(), now(), id).run();
    }
    return json({ ok: true });
  }
  if (p === "/api/publish/limit") {
    const r = await checkPublishAccess(env, url.searchParams.get("fresh") === "1");
    return r.ok ? json(r) : json({ error: r.error }, 502);
  }
  return null;
}

// ------------------------------------------------------------------ hook tests
// 2-3 trial reels (same video, different hooks) go to non-followers. decide_after_hours after the last one is live,
// the best views + likes + comments score wins and is re-posted as a normal reel (the API cannot graduate trial reels).
const score = (m) => {
  if (!m) return 0;
  // Darshil (5 Dec): pick the winner on views, likes and comments.
  // score = views + 10 × likes + 20 × comments; without insights access, views are unknown → likes + 2 × comments.
  const likes = m.likes ?? m.like_count ?? 0, comments = m.comments ?? m.comment_count ?? 0;
  if (m.views != null) return m.views + 10 * likes + 20 * comments;
  return likes + 2 * comments;
};
const scoreBasis = (m) => m.views != null ? "views" : "engagement";

async function testTrials(env, testId) {
  return (await env.DB.prepare(
    `SELECT p.id, p.hook, p.status, p.media_id, p.permalink, p.published_at, p.publish_at, p.video_url, p.caption, p.thumb_offset, p.error,
            m.views, m.reach, m.likes_i AS likes, m.comments_i AS comments, m.shares, m.saves, m.total_watch_ms, m.avg_watch_ms, m.metrics_at,
            m.likes AS like_count, m.comments AS comment_count
       FROM posts p LEFT JOIN media m ON m.media_id = p.media_id
      WHERE p.test_id = ? AND p.role = 'trial' ORDER BY p.hook`).bind(testId).all()).results;
}

async function decideTests(env) {
  const running = (await env.DB.prepare("SELECT * FROM tests WHERE status='running'").all()).results;
  for (const t of running) {
    try { await maybeDecide(env, t, null); } catch (e) { console.log("test decide", t.id, e.message); }
  }
}

async function maybeDecide(env, t, forcedPostId, force = false) {
  const trials = await testTrials(env, t.id);
  if (!trials.length) return { error: "no trials" };
  const open = trials.filter((p) => ["scheduled", "processing"].includes(p.status));
  const live = trials.filter((p) => p.status === "published" && p.media_id);
  if (!forcedPostId && open.length && !force) return { waiting: "trials still publishing" };
  if (!live.length) {
    if (!open.length) await env.DB.prepare("UPDATE tests SET status='failed', reason='no trial went live', updated_at=? WHERE id=?").bind(now(), t.id).run();
    return { error: "no live trial" };
  }
  const lastLive = Math.max(...live.map((p) => Date.parse(p.published_at)));
  const due = lastLive + (t.decide_after_hours ?? 24) * 3600e3;
  if (!forcedPostId && !force && Date.now() < due) return { waiting: "until " + new Date(due).toISOString() };

  // fresh numbers for the decision
  for (const p of live) { try { await fetchInsights(env, p.media_id); } catch (e) { console.log("insights", p.media_id, e.message); } }
  const fresh = (await testTrials(env, t.id)).filter((p) => p.status === "published" && p.media_id);
  const ranked = fresh.map((p) => ({ post_id: p.id, hook: p.hook, media_id: p.media_id, views: p.views, reach: p.reach, avg_watch_ms: p.avg_watch_ms,
      total_watch_ms: p.total_watch_ms, shares: p.shares, saves: p.saves, comments: p.comments ?? p.comment_count, likes: p.likes ?? p.like_count, score: score(p), basis: scoreBasis(p) }))
    .sort((a, b) => b.score - a.score || (b.shares || 0) - (a.shares || 0));
  const win = forcedPostId ? ranked.find((r) => r.post_id === Number(forcedPostId)) : ranked[0];
  if (!win) return { error: "that post is not a live trial of this test" };
  // Trial reels can't be shared to followers through the API (Meta exposes graduation only in the Instagram app),
  // so by default the winner is just marked here and Darshil taps "Share to everyone" on it. auto_publish=1 re-posts (old behaviour).
  const share = t.auto_publish ? "" : ` — share trial ${win.hook} to everyone in the Instagram app`;
  const reason = (forcedPostId ? `picked by hand: hook ${win.hook}` :
    win.basis === "views" ? `hook ${win.hook}: best score (${win.views} views, ${win.likes ?? 0} likes, ${win.comments ?? 0} comments)`
    : `hook ${win.hook}: most engagement (${win.likes ?? 0} likes, ${win.comments ?? 0} comments) — no insights access, watch time unavailable`) + share;
  let publishId = null;
  if (t.auto_publish) {
    const src = fresh.find((p) => p.id === win.post_id);
    const at = new Date(Math.max(Date.now(), t.winner_at ? Date.parse(t.winner_at) : 0)).toISOString();
    const r = await env.DB.prepare(
      `INSERT INTO posts (video_url, caption, keyword, publish_at, trial, share_to_feed, thumb_offset, title, status, test_id, hook, role, created_at, updated_at)
       VALUES (?,?,?,?,NULL,1,?,?,'scheduled',?,?,'winner',?,?) RETURNING id`)
      .bind(src.video_url, t.caption || src.caption, t.keyword, at, src.thumb_offset, `${t.title} — winner (hook ${win.hook})`, t.id, win.hook, now(), now()).first();
    publishId = r.id;
  }
  await env.DB.prepare("UPDATE tests SET status='decided', decided_at=?, winner_post_id=?, winner_publish_id=?, reason=?, scores=?, updated_at=? WHERE id=?")
    .bind(now(), win.post_id, publishId, reason, JSON.stringify(ranked), now(), t.id).run();
  console.log("test decided", t.id, reason);
  return { ok: true, winner: win, reason, publish_post_id: publishId };
}

async function testsApi(req, url, env) {
  const p = url.pathname;
  if (p === "/api/tests" && req.method === "GET") {
    const tests = (await env.DB.prepare("SELECT * FROM tests ORDER BY id DESC LIMIT 60").all()).results;
    for (const t of tests) {
      t.trials = (await testTrials(env, t.id)).map((x) => ({ ...x, score: score(x) }));
      t.winner_post = t.winner_publish_id ? await env.DB.prepare("SELECT id,status,publish_at,published_at,permalink,error FROM posts WHERE id=?").bind(t.winner_publish_id).first() : null;
      const lastLive = Math.max(0, ...t.trials.filter((x) => x.published_at).map((x) => Date.parse(x.published_at)));
      t.decide_at = lastLive ? new Date(lastLive + (t.decide_after_hours ?? 24) * 3600e3).toISOString() : null;
    }
    return json({ tests, keywords: Object.keys(KEYWORDS) });
  }
  if (p === "/api/tests" && req.method === "POST") {
    const b = await req.json();
    const kw = b.keyword ? String(b.keyword).toUpperCase() : null;
    if (kw && !KEYWORDS[kw]) return json({ error: `unknown keyword ${kw}` }, 400);
    const trials = Array.isArray(b.trials) ? b.trials : [];
    if (trials.length < 2 || trials.length > 5) return json({ error: "a hook test needs 2 to 5 trials" }, 400);
    for (const tr of trials) {
      if (!/^https:\/\/\S+$/.test(String(tr.video_url || ""))) return json({ error: "each trial needs a public https video_url" }, 400);
      if (!Number.isFinite(Date.parse(tr.publish_at))) return json({ error: "each trial needs publish_at" }, 400);
    }
    const hours = Math.min(Math.max(Number(b.decide_after_hours ?? 24), 1), 168);
    const winnerAt = b.winner_at && Number.isFinite(Date.parse(b.winner_at)) ? new Date(Date.parse(b.winner_at)).toISOString() : null;
    const caption = b.caption ? String(b.caption).slice(0, 2200) : null;
    const t = await env.DB.prepare(`INSERT INTO tests (title, slug, keyword, caption, decide_after_hours, winner_at, auto_publish, status, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,'running',?,?) RETURNING id`)
      .bind(String(b.title || "Hook test").slice(0, 120), b.slug || null, kw, caption, hours, winnerAt, b.auto_publish === true ? 1 : 0, now(), now()).first();
    const strategy = ["MANUAL", "SS_PERFORMANCE"].includes(String(b.trial_strategy || "").toUpperCase()) ? String(b.trial_strategy).toUpperCase() : "MANUAL";
    let i = 0;
    for (const tr of trials) {
      const hook = String(tr.hook || String.fromCharCode(65 + i++)).slice(0, 8);
      await env.DB.prepare(`INSERT INTO posts (video_url, caption, keyword, publish_at, trial, share_to_feed, thumb_offset, title, status, test_id, hook, role, created_at, updated_at)
          VALUES (?,?,?,?,?,0,?,?,'scheduled',?,?,'trial',?,?)`)
        .bind(tr.video_url, (tr.caption ? String(tr.caption).slice(0, 2200) : caption), kw, new Date(Date.parse(tr.publish_at)).toISOString(), strategy,
          tr.thumb_offset == null || tr.thumb_offset === "" ? null : Math.round(Number(tr.thumb_offset)), `${b.title || "Hook test"} — trial ${hook}`, t.id, hook, now(), now()).run();
    }
    return json({ ok: true, id: t.id });
  }
  const one = p.match(/^\/api\/tests\/(\d+)\/(pick|decide-now|cancel)$/);
  if (one && req.method === "POST") {
    const t = await env.DB.prepare("SELECT * FROM tests WHERE id=?").bind(Number(one[1])).first();
    if (!t) return json({ error: "no such test" }, 404);
    if (one[2] === "cancel") {
      await env.DB.prepare("UPDATE tests SET status='cancelled', updated_at=? WHERE id=?").bind(now(), t.id).run();
      await env.DB.prepare("UPDATE posts SET status='cancelled', updated_at=? WHERE test_id=? AND status='scheduled'").bind(now(), t.id).run();
      return json({ ok: true });
    }
    if (t.status !== "running") return json({ error: `test is ${t.status}` }, 400);
    const b = one[2] === "pick" ? await req.json() : {};
    const r = await maybeDecide(env, t, b.post_id || null, true);
    return json(r, r.error ? 400 : 200);
  }
  return null;
}

const feedDeps = { graph: (...a) => graph(...a), upsertMedia: (...a) => upsertMedia(...a), get MEDIA_FIELDS() { return MEDIA_FIELDS; }, KEYWORDS, json };

async function api(req, url, env) {
  const p = url.pathname;
  const feed = await feedApi(req, url, env, feedDeps);
  if (feed) return feed;
  if (p === "/api/feed/run" && req.method === "POST") return json({ log: await runFeed(env, feedDeps, 40) });
  const posts = await postsApi(req, url, env);
  if (posts) return posts;
  const tests = await testsApi(req, url, env);
  if (tests) return tests;

  if (p === "/api/followers/live") {
    // Cached for 25 s so several open dashboards don't hammer the API
    const c = await env.DB.prepare("SELECT value FROM settings WHERE key='live_followers'").first();
    const cached = c ? JSON.parse(c.value) : null;
    if (cached && Date.now() - cached.at < 25000) return json(cached);
    const a = await graph(env, env.IG_USER_ID, { params: { fields: "username,followers_count,follows_count,media_count" } });
    const out = { at: Date.now(), username: a.username, followers: a.followers_count, follows: a.follows_count, media: a.media_count };
    await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('live_followers', ?)").bind(JSON.stringify(out)).run();
    return json(out);
  }

  if (p === "/api/stats") {
    const days = Math.min(Number(url.searchParams.get("days") || 30), 90);
    const since = new Date(Date.now() - days * DAY).toISOString();
    const daily = (await env.DB.prepare("SELECT day, views, reach, follows, unfollows FROM account_daily WHERE day >= ? ORDER BY day").bind(since.slice(0, 10)).all()).results;
    const posted = await env.DB.prepare("SELECT COUNT(*) AS n, SUM(CASE WHEN product_type='REELS' THEN 1 ELSE 0 END) AS reels FROM media WHERE posted_at >= ?").bind(since).first();
    const funnel = (await env.DB.prepare("SELECT event, COUNT(*) AS n FROM events WHERE ts >= ? GROUP BY event").bind(since).all()).results;
    const funnelDaily = (await env.DB.prepare("SELECT substr(ts,1,10) AS day, event, COUNT(*) AS n FROM events WHERE ts >= ? GROUP BY day, event ORDER BY day").bind(since).all()).results;
    const followersSeries = (await env.DB.prepare(
      "SELECT substr(ts,1,10) AS day, MAX(followers) AS followers FROM account_snapshots WHERE ts >= ? GROUP BY day ORDER BY day").bind(since).all()).results;
    const sum = (k) => daily.reduce((s, d) => s + (d[k] || 0), 0);
    return json({
      days, daily, followersSeries, funnel, funnelDaily,
      totals: { views: sum("views"), reach: sum("reach"), follows: sum("follows"), unfollows: sum("unfollows"), posts: posted?.n || 0, reels: posted?.reels || 0 },
    });
  }

  if (p === "/api/reels") {
    const { results } = await env.DB.prepare(
      `SELECT m.*,
         (SELECT COUNT(*) FROM leads l WHERE l.media_id=m.media_id) AS dms,
         (SELECT COUNT(*) FROM leads l WHERE l.media_id=m.media_id AND l.stage LIKE 'links_sent%') AS links_sent,
         (SELECT COUNT(*) FROM events e WHERE e.media_id=m.media_id AND e.event='followed_after_ask') AS follows_from_dm
       FROM media m ORDER BY posted_at DESC LIMIT 60`).all();
    return json({ reels: results, keywords: Object.keys(KEYWORDS) });
  }

  if (p === "/api/leads") {
    const limit = Math.min(Number(url.searchParams.get("limit") || 200), 1000);
    const { results } = await env.DB.prepare(
      `SELECT l.*, m.permalink, m.caption FROM leads l LEFT JOIN media m ON m.media_id=l.media_id ORDER BY l.created_at DESC LIMIT ?`).bind(limit).all();
    return json({ leads: results });
  }

  // POST /api/rules/:media_id  { keyword: "KAFKA" | null, enabled: true|false }
  const rule = p.match(/^\/api\/rules\/([\w]+)$/);
  if (rule && req.method === "POST") {
    const body = await req.json();
    const kw = body.keyword ? String(body.keyword).toUpperCase() : null;
    if (kw && !KEYWORDS[kw]) return json({ error: `unknown keyword ${kw}` }, 400);
    if ("keyword" in body) await env.DB.prepare("UPDATE media SET keyword=?, rule_source='manual', updated_at=? WHERE media_id=?").bind(kw, now(), rule[1]).run();
    if ("enabled" in body) await env.DB.prepare("UPDATE media SET enabled=?, updated_at=? WHERE media_id=?").bind(body.enabled ? 1 : 0, now(), rule[1]).run();
    if (body.reset) await env.DB.prepare("UPDATE media SET rule_source='caption', updated_at=? WHERE media_id=?").bind(now(), rule[1]).run();
    return json({ ok: true });
  }

  if (p === "/api/refresh" && req.method === "POST") {
    await refreshMedia(env);
    await snapshotAccount(env);
    await refreshDaily(env);
    await refreshMediaMetrics(env);
    return json({ ok: true });
  }

  return json({ error: "not found" }, 404);
}

// ------------------------------------------------------------------ webhook security

function verifyWebhook(url, env) {
  if (url.searchParams.get("hub.mode") === "subscribe" && url.searchParams.get("hub.verify_token") === env.VERIFY_TOKEN)
    return new Response(url.searchParams.get("hub.challenge"));
  return new Response("forbidden", { status: 403 });
}

async function validSignature(req, body, env) {
  const sig = req.headers.get("x-hub-signature-256") || "";
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.APP_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return sig === `sha256=${hex}`;
}

export { keywordFromCaption, matchKeyword }; // for tests
