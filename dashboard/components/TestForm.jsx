"use client";
import { useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import { createTest } from "@/app/schedule/actions";

// Times are entered in IST
const ist = (d) => { const s = new Date(d.getTime() + 5.5 * 3600e3).toISOString(); return { date: s.slice(0, 10), time: s.slice(11, 16) }; };
const toIso = (date, time) => new Date(`${date}T${time}:00+05:30`).toISOString();
const tomorrow = (h, m) => { const d = new Date(Date.now() + 5.5 * 3600e3); d.setUTCDate(d.getUTCDate() + 1); return { date: d.toISOString().slice(0, 10), time: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}` }; };
const LETTERS = ["A", "B", "C", "D", "E"];

function Slot({ i, slot, setSlot }) {
  async function pick(f) {
    setSlot({ ...slot, file: f, url: null, progress: null, err: null });
    if (!f) return;
    if (!["video/mp4", "video/quicktime"].includes(f.type)) return setSlot({ file: f, err: "MP4 or MOV only" });
    try {
      setSlot({ file: f, progress: 0 });
      const b = await upload(`reels/${f.name}`, f, { access: "public", handleUploadUrl: "/api/upload", multipart: f.size > 20 * 1024 * 1024,
        onUploadProgress: ({ percentage }) => setSlot({ file: f, progress: Math.round(percentage) }) });
      setSlot({ file: f, url: b.url, progress: 100 });
    } catch (e) { setSlot({ file: f, err: "Upload failed: " + e.message }); }
  }
  return (
    <div className="slot">
      <div className="slothead"><b>Hook {LETTERS[i]}</b>{slot.file && <span className="hint">{slot.file.name}</span>}</div>
      <input type="file" accept="video/mp4,video/quicktime" onChange={(e) => pick(e.target.files?.[0] || null)} />
      {slot.progress != null && <div className="bar"><div style={{ width: `${slot.progress}%` }} /><span>{slot.progress < 100 ? `Uploading ${slot.progress}%` : "Uploaded ✓"}</span></div>}
      {slot.err && <div className="note bad">{slot.err}</div>}
    </div>
  );
}

export default function TestForm({ keywords }) {
  const [slots, setSlots] = useState([{}, {}, {}]);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [keyword, setKeyword] = useState("");
  const t0 = tomorrow(10, 0), w0 = tomorrow(19, 30);
  const [tDate, setTDate] = useState(t0.date); const [tTime, setTTime] = useState(t0.time);
  const [hours, setHours] = useState(24);
  const [wTime, setWTime] = useState("19:30");
  const [auto, setAuto] = useState(true);
  const [msg, setMsg] = useState(null);
  const [pending, start] = useTransition();
  const setSlot = (i) => (v) => setSlots((s) => s.map((x, j) => (j === i ? v : x)));
  const ready = slots.filter((s) => s.url);

  function submit() {
    setMsg(null);
    if (ready.length < 2) return setMsg({ error: "Upload at least 2 hook videos." });
    if (!keyword) return setMsg({ error: "Pick the DM pack." });
    const trialAt = toIso(tDate, tTime);
    if (Date.parse(trialAt) < Date.now() - 60e3) return setMsg({ error: "Trial time is in the past." });
    // winner goes out at wTime on the day the test is decided (trial time + hours)
    const decide = new Date(Date.parse(trialAt) + hours * 3600e3);
    const d = ist(decide).date; let winnerAt = toIso(d, wTime);
    if (Date.parse(winnerAt) < decide.getTime()) winnerAt = null; // decided after that time → publish right after deciding
    start(async () => {
      const r = await createTest({
        title: title || "Hook test", keyword, caption, decide_after_hours: Number(hours), winner_at: winnerAt, auto_publish: auto, trial_strategy: "MANUAL",
        trials: slots.map((s, i) => s.url ? { hook: LETTERS[i], video_url: s.url, publish_at: trialAt } : null).filter(Boolean),
      });
      if (r?.error) return setMsg({ error: r.error });
      setMsg({ ok: `Test created: ${ready.length} trial reels at ${tDate} ${tTime} IST, winner picked ${hours} h after they go live.` });
      setSlots([{}, {}, {}]); setTitle(""); setCaption(""); setKeyword("");
    });
  }

  return (
    <div className="card">
      <div className="card-head"><h2>Start a hook test</h2><div className="sub">Same reel, 2–3 hooks. Each goes out as a trial reel (non-followers only). After {hours} h the one with the most total watch time is posted as a normal reel{auto ? " automatically" : " once you pick it"}.</div></div>
      <div className="slots">{slots.map((s, i) => <Slot key={i} i={i} slot={s} setSlot={setSlot(i)} />)}</div>
      <div className="fields" style={{ marginTop: 18 }}>
        <label>Name<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Parquet makes data tiny" /></label>
        <label>DM pack
          <select value={keyword} onChange={(e) => setKeyword(e.target.value)}><option value="">Pick one</option>{keywords.map((k) => <option key={k} value={k}>{k}</option>)}</select>
        </label>
        <label>Caption (trials and winner)
          <textarea rows={5} value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={2200} placeholder={"Hook line…\n\nComment “SPARK” and I’ll DM you the links 👇"} />
        </label>
        <div className="row3">
          <label>Trials go live (date)<input type="date" value={tDate} onChange={(e) => setTDate(e.target.value)} /></label>
          <label>Time (IST)<input type="time" value={tTime} onChange={(e) => setTTime(e.target.value)} /></label>
          <label>Decide after (hours)<input type="number" min="6" max="72" value={hours} onChange={(e) => setHours(e.target.value)} /></label>
        </div>
        <div className="row3">
          <label>Winner goes live at (IST)<input type="time" value={wTime} onChange={(e) => setWTime(e.target.value)} /></label>
          <label className="check" style={{ gridColumn: "span 2" }}><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Publish the winner automatically</label>
        </div>
        {msg && <div className={"note " + (msg.error ? "bad" : "good")}>{msg.error || msg.ok}</div>}
        <div className="row"><button className="btn primary" disabled={pending || ready.length < 2} onClick={submit}>{pending ? "Creating…" : `Start test with ${ready.length} hooks`}</button></div>
      </div>
    </div>
  );
}
