"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import { createFeedPost } from "@/app/schedule/actions";

// Instagram image rules (content publishing API, v25.0): JPEG, ≤ 8 MB, aspect ratio 4:5 … 1.91:1,
// width 320–1440 (Instagram rescales outside that). Carousels: up to 10 slides, all cropped to slide 1's ratio,
// so the app requires every slide to match slide 1.
const MAX_ITEMS = 10, MAX_BYTES = 8 * 1024 * 1024, MIN_RATIO = 0.8, MAX_RATIO = 1.91, MAX_W = 1440, TOL = 0.01;

const istParts = (d) => { const s = new Date(d.getTime() + 5.5 * 3600e3).toISOString(); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };
const nextSlot = () => { const d = new Date(Date.now() + 15 * 60e3); d.setUTCMinutes(d.getUTCMinutes() >= 30 ? 90 : 30, 0, 0); return istParts(d); };
const ctaLine = (kw) => `Comment “${kw}” and I’ll DM you the links 👇`;
const mb = (b) => (b / 1048576).toFixed(1) + " MB";
const ratioLabel = (w, h) => { const r = w / h; return Math.abs(r - 0.8) < 0.01 ? "4:5" : Math.abs(r - 1) < 0.01 ? "1:1" : Math.abs(r - 1.91) < 0.02 ? "1.91:1" : r.toFixed(2) + ":1"; };

// Keep the design as it is: no cropping. A JPEG that already fits is uploaded untouched; anything else
// (PNG, or wider than 1440 px, or over 8 MB) is redrawn at the same aspect ratio and saved as JPEG.
async function toInstagramJpeg(file) {
  const bmp = await createImageBitmap(file);
  const w = bmp.width, h = bmp.height;
  if (file.type === "image/jpeg" && w <= MAX_W && file.size <= MAX_BYTES) { bmp.close?.(); return { blob: file, width: w, height: h, converted: false }; }
  const scale = Math.min(1, MAX_W / w);
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H); // JPEG has no transparency
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, 0, 0, W, H);
  bmp.close?.();
  for (const q of [0.95, 0.9, 0.85, 0.8]) {
    const blob = await new Promise((res) => canvas.toBlob(res, "image/jpeg", q));
    if (blob && blob.size <= MAX_BYTES) return { blob, width: W, height: H, converted: true, quality: q };
  }
  throw new Error("couldn’t get it under 8 MB as a JPEG");
}

export default function ImagePostForm({ keywords }) {
  const fileRef = useRef(null);
  const [slides, setSlides] = useState([]); // {key, name, preview, width, height, bytes, url, progress, error, converted}
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [keyword, setKeyword] = useState("");
  const slot = useMemo(nextSlot, []);
  const [date, setDate] = useState(slot.date);
  const [time, setTime] = useState(slot.time);
  const [clientKey, setClientKey] = useState(() => crypto.randomUUID());
  const [msg, setMsg] = useState(null);
  const [pending, start] = useTransition();

  const hashtags = (caption.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  const captionHasKw = keyword && new RegExp(`comment(?:\\s+the\\s+word)?\\s*[:\\-–—]?\\s*["“'‘«]?\\s*${keyword}s?\\b`, "i").test(caption);
  const patch = (key, p) => setSlides((s) => s.map((x) => (x.key === key ? { ...x, ...p } : x)));

  // problems that block scheduling, checked against slide 1
  const problems = [];
  const first = slides[0];
  slides.forEach((s, i) => {
    if (s.error) problems.push(`Slide ${i + 1}: ${s.error}`);
    if (!s.width) return;
    const r = s.width / s.height;
    if (r < MIN_RATIO - 1e-3 || r > MAX_RATIO + 1e-3) problems.push(`Slide ${i + 1}: ${s.width}×${s.height} is outside Instagram’s 4:5 to 1.91:1 — it would be cropped, so it’s not allowed.`);
    else if (i > 0 && first?.width && Math.abs(r - first.width / first.height) / (first.width / first.height) > TOL) problems.push(`Slide ${i + 1}: shape differs from slide 1 (${ratioLabel(s.width, s.height)} vs ${ratioLabel(first.width, first.height)}). Instagram would crop it.`);
    if (s.bytes > MAX_BYTES) problems.push(`Slide ${i + 1}: ${mb(s.bytes)} is over 8 MB.`);
  });
  const uploading = slides.some((s) => !s.url && !s.error);
  const ready = slides.length > 0 && !uploading && problems.length === 0;

  async function addFiles(list) {
    setMsg(null);
    const files = [...(list || [])];
    if (slides.length + files.length > MAX_ITEMS) { setMsg({ error: `A carousel holds up to ${MAX_ITEMS} images.` }); return; }
    for (const f of files) {
      const key = crypto.randomUUID();
      const s = { key, name: f.name, preview: URL.createObjectURL(f), progress: null };
      setSlides((cur) => [...cur, s]);
      if (!["image/png", "image/jpeg"].includes(f.type)) { patch(key, { error: "use PNG or JPEG" }); continue; }
      try {
        const out = await toInstagramJpeg(f);
        patch(key, { width: out.width, height: out.height, bytes: out.blob.size, converted: out.converted, progress: 0 });
        const blob = await upload(`images/${f.name.replace(/\.[^.]+$/, "")}.jpg`, out.blob, {
          access: "public", handleUploadUrl: "/api/upload", contentType: "image/jpeg",
          onUploadProgress: ({ percentage }) => patch(key, { progress: Math.round(percentage) }),
        });
        patch(key, { url: blob.url, progress: 100 });
      } catch (e) {
        patch(key, { error: "upload failed: " + e.message, progress: null });
      }
    }
    if (fileRef.current) fileRef.current.value = "";
  }

  const move = (i, d) => setSlides((s) => { const n = [...s]; const j = i + d; if (j < 0 || j >= n.length) return s; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const remove = (i) => setSlides((s) => s.filter((_, k) => k !== i));
  const addCta = () => { if (keyword && !captionHasKw) setCaption((c) => ctaLine(keyword) + (c ? "\n\n" + c : "")); };

  function submit() {
    setMsg(null);
    if (!ready) return setMsg({ error: problems[0] || "Add images first." });
    const publishAt = new Date(`${date}T${time}:00+05:30`).toISOString();
    if (Date.parse(publishAt) < Date.now() - 60e3) return setMsg({ error: "That time is in the past." });
    start(async () => {
      const r = await createFeedPost({
        client_key: clientKey, title: title || null, caption, keyword: keyword || null, publish_at: publishAt,
        items: slides.map((s) => ({ image_url: s.url, width: s.width, height: s.height, bytes: s.bytes })),
      });
      if (r?.error) return setMsg({ error: r.error });
      setMsg({ ok: `${r.duplicate ? "Already queued" : "Scheduled"} (queue #${r.id}) for ${date} ${time} IST — ${slides.length === 1 ? "single image" : slides.length + "-slide carousel"}.` });
      setSlides([]); setTitle(""); setCaption(""); setKeyword(""); setClientKey(crypto.randomUUID());
    });
  }

  return (
    <div className="card">
      <div className="card-head"><h2>Schedule an image post or carousel</h2>
        <div className="sub">1 image = single post, 2–10 = carousel. PNG or JPEG; PNGs are converted to JPEG without cropping. Slide 1 is the cover. It publishes to @datavidhya and switches on the DM pack for that post.</div></div>

      <div className="slides">
        {slides.map((s, i) => (
          <div key={s.key} className={"slide" + (s.error ? " bad" : "")}>
            <div className="slide-img" style={first?.width ? { aspectRatio: `${first.width} / ${first.height}` } : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.preview} alt={`Slide ${i + 1}`} />
              <span className="slide-n">{i + 1}</span>
              {i === 0 && <span className="slide-cover">Cover</span>}
            </div>
            <div className="slide-meta">
              {s.width ? `${s.width}×${s.height} · ${ratioLabel(s.width, s.height)} · ${mb(s.bytes)}${s.converted ? " · JPEG" : ""}` : s.error ? "" : "Reading…"}
            </div>
            <div className="slide-meta">{s.error ? <span style={{ color: "#fca5a5" }}>{s.error}</span> : s.url ? "Uploaded ✓" : s.progress != null ? `Uploading ${s.progress}%` : ""}</div>
            <div className="slide-btns">
              <button className="btn" disabled={i === 0} onClick={() => move(i, -1)} title="Move earlier">←</button>
              <button className="btn" disabled={i === slides.length - 1} onClick={() => move(i, 1)} title="Move later">→</button>
              <button className="btn" onClick={() => remove(i)} title="Remove">✕</button>
            </div>
          </div>
        ))}
        {slides.length < MAX_ITEMS && (
          <label className="slide add">
            <span>+ Add images<br /><small>{slides.length}/{MAX_ITEMS} · PNG or JPEG</small></span>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg" multiple onChange={(e) => addFiles(e.target.files)} hidden />
          </label>
        )}
      </div>
      {problems.length > 0 && <div className="note bad" style={{ marginTop: 12 }}>{problems.map((p) => <div key={p}>{p}</div>)}</div>}

      <div className="fields" style={{ marginTop: 16 }}>
        <label>Name (only you see this)<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="5 AI skills for Data Engineers" /></label>
        <label>DM pack
          <div className="row">
            <select value={keyword} onChange={(e) => setKeyword(e.target.value)}>
              <option value="">None — caption decides</option>
              {keywords.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <button type="button" className="btn" disabled={!keyword || captionHasKw} onClick={addCta}>{captionHasKw ? "Caption has the “Comment” line ✓" : "Add “Comment” line"}</button>
          </div>
        </label>
        <label>Caption
          <textarea rows={9} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={2200} />
          <span className={"count" + (hashtags > 30 ? " bad" : "")}>{caption.length}/2200 · {hashtags}/30 hashtags</span>
        </label>
        <div className="row3">
          <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
          <label>Time (IST)<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
          <div />
        </div>
        {msg && <div className={"note " + (msg.error ? "bad" : "good")}>{msg.error || msg.ok}</div>}
        <div className="row">
          <button className="btn primary" disabled={pending || !ready} onClick={submit}>{pending ? "Saving…" : uploading ? "Uploading…" : slides.length > 1 ? `Schedule ${slides.length}-slide carousel` : "Schedule image post"}</button>
        </div>
      </div>
    </div>
  );
}
