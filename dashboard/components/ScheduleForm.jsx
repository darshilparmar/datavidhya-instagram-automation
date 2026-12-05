"use client";
import { useMemo, useRef, useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import { createPost } from "@/app/schedule/actions";

// Times are entered and shown in IST
const istParts = (d) => {
  const s = new Date(d.getTime() + 5.5 * 3600e3).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
};
const nextSlot = () => {
  // next full hour, at least 15 minutes away
  const d = new Date(Date.now() + 15 * 60e3);
  d.setUTCMinutes(d.getUTCMinutes() >= 30 ? 90 : 30, 0, 0); // IST is :30 off UTC, so this lands on an IST hour
  return istParts(d);
};
const ctaLine = (kw) => `Comment “${kw}” and I’ll DM you the links 👇`;

export default function ScheduleForm({ keywords }) {
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [progress, setProgress] = useState(null);
  const [videoUrl, setVideoUrl] = useState(null);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [keyword, setKeyword] = useState("");
  const slot = useMemo(nextSlot, []);
  const [date, setDate] = useState(slot.date);
  const [time, setTime] = useState(slot.time);
  const [trial, setTrial] = useState("");
  const [shareToFeed, setShareToFeed] = useState(true);
  const [cover, setCover] = useState("");
  const [msg, setMsg] = useState(null);
  const [pending, start] = useTransition();

  const hashtags = (caption.match(/#[\p{L}\p{N}_]+/gu) || []).length;
  // Same rule the bot uses: "Comment" followed by the word, quoted or in caps
  const captionHasKw = keyword && new RegExp(`comment(?:\\s+the\\s+word)?\\s*[:\\-–—]?\\s*["“'‘«]?\\s*${keyword}s?\\b`, "i").test(caption);

  async function pick(f) {
    setMsg(null); setVideoUrl(null); setFile(f); setProgress(null);
    if (!f) return setPreview(null);
    setPreview(URL.createObjectURL(f));
    if (!["video/mp4", "video/quicktime"].includes(f.type)) return setMsg({ error: "Use an MP4 or MOV file." });
    if (f.size > 300 * 1024 * 1024) return setMsg({ error: "Instagram allows reels up to 300 MB." });
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
    try {
      setProgress(0);
      const blob = await upload(`reels/${f.name}`, f, {
        access: "public",
        handleUploadUrl: "/api/upload",
        multipart: f.size > 20 * 1024 * 1024,
        onUploadProgress: ({ percentage }) => setProgress(Math.round(percentage)),
      });
      setVideoUrl(blob.url);
      setProgress(100);
    } catch (e) {
      setProgress(null);
      setMsg({ error: "Upload failed: " + e.message });
    }
  }

  function addCta() {
    if (!keyword || captionHasKw) return;
    setCaption((c) => ctaLine(keyword) + (c ? "\n\n" + c : ""));
  }

  function submit(now) {
    setMsg(null);
    if (!videoUrl) return setMsg({ error: "Upload a video first." });
    const publishAt = now ? new Date().toISOString() : new Date(`${date}T${time}:00+05:30`).toISOString();
    if (!now && Date.parse(publishAt) < Date.now() - 60e3) return setMsg({ error: "That time is in the past." });
    start(async () => {
      const r = await createPost({
        video_url: videoUrl, title, caption, keyword: keyword || null, publish_at: publishAt,
        trial: trial || null, share_to_feed: shareToFeed, thumb_offset: cover === "" ? null : Math.round(Number(cover) * 1000),
      });
      if (r?.error) return setMsg({ error: r.error });
      setMsg({ ok: now ? "Queued. It goes live within about 5 minutes." : `Scheduled for ${date} ${time} IST.` });
      setFile(null); setPreview(null); setVideoUrl(null); setProgress(null); setTitle(""); setCaption(""); setKeyword(""); setTrial(""); setCover("");
      if (fileRef.current) fileRef.current.value = "";
    });
  }

  return (
    <div className="card">
      <div className="card-head"><h2>Schedule a reel</h2><div className="sub">Upload, write the caption, pick the DM pack and a time. It publishes to @datavidhya and switches on the comment-to-DM rule for that reel.</div></div>
      <div className="sched">
        <div className="drop">
          {preview ? <video src={preview} controls playsInline className="pv" /> : <div className="ph">9:16 MP4 or MOV<br />up to 300 MB</div>}
          <input ref={fileRef} type="file" accept="video/mp4,video/quicktime" onChange={(e) => pick(e.target.files?.[0] || null)} />
          {progress !== null && (
            <div className="bar"><div style={{ width: `${progress}%` }} /><span>{progress < 100 ? `Uploading ${progress}%` : "Uploaded ✓"}</span></div>
          )}
          {file && <div className="hint">{file.name} · {(file.size / 1048576).toFixed(1)} MB</div>}
        </div>

        <div className="fields">
          <label>Name (only you see this)<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Kafka is not a queue — hook B" /></label>

          <label>DM pack
            <div className="row">
              <select value={keyword} onChange={(e) => setKeyword(e.target.value)}>
                <option value="">None — caption decides</option>
                {keywords.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
              <button type="button" className="btn" disabled={!keyword || captionHasKw} onClick={addCta}>
                {captionHasKw ? "Caption has the “Comment” line ✓" : "Add “Comment” line"}
              </button>
            </div>
          </label>

          <label>Caption
            <textarea rows={7} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={2200} placeholder="Hook line…&#10;&#10;Comment “KAFKA” and I’ll DM you the links 👇&#10;&#10;#dataengineering #kafka" />
            <span className={"count" + (hashtags > 30 ? " bad" : "")}>{caption.length}/2200 · {hashtags}/30 hashtags</span>
          </label>

          <div className="row3">
            <label>Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
            <label>Time (IST)<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
            <label>Cover frame (sec)<input type="number" min="0" step="0.5" value={cover} onChange={(e) => setCover(e.target.value)} placeholder="auto" /></label>
          </div>

          <div className="row3">
            <label>Trial reel
              <select value={trial} onChange={(e) => setTrial(e.target.value)}>
                <option value="">No — normal reel</option>
                <option value="SS_PERFORMANCE">Yes — share to followers if it does well</option>
                <option value="MANUAL">Yes — I’ll decide in the app</option>
              </select>
            </label>
            <label className="check"><input type="checkbox" checked={shareToFeed && !trial} onChange={(e) => setShareToFeed(e.target.checked)} disabled={!!trial} /> Also show in the profile grid</label>
          </div>
          {trial && <div className="hint">Trial reels are shown to non-followers first. Use them to test hook variants of the same video.</div>}

          {msg && <div className={"note " + (msg.error ? "bad" : "good")}>{msg.error || msg.ok}</div>}

          <div className="row">
            <button className="btn primary" disabled={pending || !videoUrl} onClick={() => submit(false)}>{pending ? "Saving…" : "Schedule"}</button>
            <button className="btn" disabled={pending || !videoUrl} onClick={() => submit(true)}>Publish now</button>
          </div>
        </div>
      </div>
    </div>
  );
}
