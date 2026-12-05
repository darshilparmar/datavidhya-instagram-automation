#!/usr/bin/env node
// Schedule an Instagram image post or carousel on @datavidhya through the DataVidhya dashboard.
//
//   DASHBOARD_PASSWORD=… node schedule_carousel.mjs --at "2026-12-06 18:00" --keyword PROJECT \
//       --title "5 AI skills for Data Engineers" --caption caption.txt slides/01.png slides/02.png …
//
// • Slide order = order on the command line. Slide 1 is the cover. 1 image = single post, 2–10 = carousel.
// • --at is IST ("YYYY-MM-DD HH:MM"). Never in the past. The post goes live at that time (±2 min).
// • PNG/JPEG → Instagram JPEG: transparency flattened on white, sRGB, never cropped, only scaled down if wider than 1440 px.
// • Checks Instagram's rules before uploading: ratio 4:5 … 1.91:1, all slides the same shape as slide 1, ≤ 8 MB, ≤ 10 slides.
// • Safe to re-run: the queue entry is keyed on --key (default: derived from title + time + slide hashes).
// • Prints the verified queue record. Exit code 0 only when the record matches what was asked.
// Only the dashboard password is needed; the worker key and storage token stay on the server.
import { readFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename } from "node:path";
import sharp from "sharp";
import { upload } from "@vercel/blob/client";

const BASE = process.env.DASHBOARD_URL || "https://datavidhya-dashboard.vercel.app";
const PASS = process.env.DASHBOARD_PASSWORD;
const MAX_W = 1440, MAX_BYTES = 8 * 1024 * 1024, MIN_R = 0.8, MAX_R = 1.91, TOL = 0.01;

function args() {
  const a = process.argv.slice(2), o = { files: [] };
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith("--")) { const k = a[i].slice(2); if (["dry", "replace"].includes(k)) o[k] = true; else o[k] = a[++i]; }
    else o.files.push(a[i]);
  }
  return o;
}
const die = (m) => { console.error("✗ " + m); process.exit(1); };
const o = args();
if (!PASS && !o.dry) die("set DASHBOARD_PASSWORD in the environment (never pass it as an argument)");
if (!o.at || !o.title || !o.caption || !o.files.length) die("usage: --at 'YYYY-MM-DD HH:MM' (IST) --title … --caption caption.txt [--keyword PROJECT] [--key …] [--dry] slide1.png …");
if (o.files.length > 10) die("at most 10 slides");
const m = o.at.trim().match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})$/);
if (!m) die("--at must be IST like '2026-12-06 18:00'");
const publishAt = new Date(`${m[1]}T${m[2]}:${m[3]}:00+05:30`);
if (publishAt.getTime() < Date.now() + 5 * 60e3) die(`${o.at} IST is in the past or under 5 minutes away — pick another slot`);
const caption = existsSync(o.caption) ? readFileSync(o.caption, "utf8").trim() : die("caption file not found");
if (caption.length > 2200) die("caption over 2200 characters");
if ((caption.match(/#[\p{L}\p{N}_]+/gu) || []).length > 30) die("more than 30 hashtags");
const auth = { authorization: "Basic " + Buffer.from("codex:" + (PASS || "")).toString("base64") };

// 1. convert + check
const slides = [];
for (const [i, f] of o.files.entries()) {
  if (!existsSync(f)) die(`slide ${i + 1}: ${f} not found`);
  const src = readFileSync(f);
  const meta = await sharp(src).metadata();
  if (!["png", "jpeg"].includes(meta.format)) die(`slide ${i + 1}: ${meta.format} — use PNG or JPEG`);
  const r = meta.width / meta.height;
  if (r < MIN_R - 1e-3 || r > MAX_R + 1e-3) die(`slide ${i + 1}: ${meta.width}×${meta.height} (ratio ${r.toFixed(3)}) is outside Instagram's 4:5–1.91:1. Make slides 1080×1350 (4:5) or 1080×1080. Not cropping automatically.`);
  if (slides.length && Math.abs(r - slides[0].ratio) / slides[0].ratio > TOL) die(`slide ${i + 1}: shape ${meta.width}×${meta.height} differs from slide 1 (${slides[0].srcW}×${slides[0].srcH}); Instagram would crop it`);
  let img = sharp(src).flatten({ background: "#ffffff" }).toColorspace("srgb");
  if (meta.width > MAX_W) img = img.resize({ width: MAX_W, kernel: "lanczos3" });
  let jpg, q;
  for (q of [95, 92, 90, 85, 80]) { jpg = await img.clone().jpeg({ quality: q, chromaSubsampling: "4:4:4", mozjpeg: true }).toBuffer(); if (jpg.length <= MAX_BYTES) break; }
  if (jpg.length > MAX_BYTES) die(`slide ${i + 1}: still over 8 MB as JPEG`);
  const out = await sharp(jpg).metadata();
  slides.push({ file: f, srcW: meta.width, srcH: meta.height, ratio: r, jpg, width: out.width, height: out.height, bytes: jpg.length, q, sha: createHash("sha256").update(src).digest("hex").slice(0, 12) });
  console.log(`slide ${i + 1}: ${basename(f)} ${meta.width}×${meta.height} → JPEG ${out.width}×${out.height} ${(jpg.length / 1048576).toFixed(2)} MB q${q}`);
}
const key = o.key || "cx-" + createHash("sha256").update([o.title, publishAt.toISOString(), ...slides.map((s) => s.sha)].join("|")).digest("hex").slice(0, 24);
const istStr = (d) => new Date(d.getTime() + 5.5 * 3600e3).toISOString().slice(0, 16).replace("T", " ") + " IST";
console.log(`\n${slides.length === 1 ? "image post" : slides.length + "-slide carousel"} · ${istStr(publishAt)} (${publishAt.toISOString()}) · pack ${o.keyword || "(from caption)"} · key ${key}`);
if (o.dry) { console.log("dry run: nothing uploaded or scheduled"); process.exit(0); }

// 2. already queued? (re-running is safe: no second upload, no second post)
const list = await fetch(BASE + "/api/feed", { headers: auth }).catch((e) => die("can't reach the dashboard: " + e.message));
if (list.status === 401) die("dashboard password rejected");
if (!list.ok) die(`dashboard /api/feed returned ${list.status}`);
const existing = ((await list.json()).posts || []).find((p) => p.client_key === key);
const urls = existing ? existing.items.map((it) => it.image_url) : [];
if (existing) console.log(`already in the queue as #${existing.id} — verifying it instead of uploading again`);

// 3. upload (through the dashboard's authenticated upload route)
if (!existing) for (const [i, s] of slides.entries()) {
  const name = `images/${key}-${String(i + 1).padStart(2, "0")}.jpg`;
  const b = await upload(name, new Blob([s.jpg], { type: "image/jpeg" }), { access: "public", handleUploadUrl: BASE + "/api/upload", contentType: "image/jpeg", headers: auth })
    .catch((e) => die(`slide ${i + 1}: upload failed: ${e.message}`));
  urls.push(b.url);
}

// 4. schedule (idempotent on client_key)
const body = { client_key: key, title: o.title, caption, keyword: o.keyword ? o.keyword.toUpperCase() : null, publish_at: publishAt.toISOString(),
  items: slides.map((s, i) => ({ image_url: urls[i], width: s.width, height: s.height, bytes: s.bytes })) };
let res, out;
if (existing) { res = { ok: true, status: 200 }; out = { id: existing.id, duplicate: true }; }
else for (let attempt = 1; attempt <= 3; attempt++) {
  try {
    res = await fetch(BASE + "/api/feed", { method: "POST", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(60e3) });
    out = await res.json().catch(() => ({}));
    break;
  } catch (e) { if (attempt === 3) die("couldn't reach the scheduler: " + e.message); console.log(`  retrying (${e.message}) — same key, can't double-book`); }
}
if (res.status === 401) die("dashboard password rejected");
if (!res.ok || !out.id) die(`scheduler refused: ${out.error || res.status}`);

// 5. verify the stored record
const rec = await (await fetch(`${BASE}/api/feed/${out.id}`, { headers: auth })).json();
const checks = [
  ["status scheduled", rec.status === "scheduled"],
  ["kind", rec.kind === (slides.length === 1 ? "IMAGE" : "CAROUSEL")],
  ["time", Date.parse(rec.publish_at) === publishAt.getTime()],
  ["caption exact", rec.caption === caption],
  ["DM pack", (rec.keyword || null) === body.keyword],
  ["slide count", rec.items?.length === slides.length],
  ["slide order", (rec.items || []).every((it, i) => it.position === i + 1 && it.image_url === urls[i])],
];
console.log(`\nqueue #${rec.id}${out.duplicate ? " (already existed — not duplicated)" : ""} · ${rec.status} · ${istStr(new Date(rec.publish_at))} · ${rec.keyword || "pack from caption"}`);
rec.items?.forEach((it) => console.log(`  ${it.position}. ${basename(slides[it.position - 1]?.file || "?")} → ${it.width}×${it.height} ${it.image_url}`));
for (const [n, ok] of checks) console.log(`  ${ok ? "✓" : "✗"} ${n}`);
if (checks.some(([, ok]) => !ok)) { console.log("\nNOT VERIFIED — check the record above"); process.exit(2); }
console.log(`\nVERIFIED: scheduled as queue #${rec.id}`);
console.log(JSON.stringify({ queue_id: rec.id, status: rec.status, publish_at: rec.publish_at, keyword: rec.keyword, slides: urls }));
