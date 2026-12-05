"use client";
import { useState, useTransition } from "react";
import { postAction } from "@/app/schedule/actions";

const STATUS = {
  scheduled: ["Scheduled", "blue"],
  processing: ["Instagram is processing", "amber"],
  published: ["Live", "green"],
  failed: ["Failed", "red"],
  cancelled: ["Cancelled", ""],
};
const ist = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function PostRow({ p }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState(null);
  const act = (a, body) => start(async () => { const r = await postAction(p.id, a, body); setErr(r?.error || null); });
  const [label, tone] = STATUS[p.status] || [p.status, ""];
  const reschedule = () => {
    const cur = new Date(Date.parse(p.publish_at) + 5.5 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
    const v = prompt("New time in IST (YYYY-MM-DD HH:MM)", cur);
    if (v) act("reschedule", { publish_at: new Date(v.trim().replace(" ", "T") + ":00+05:30").toISOString() });
  };
  return (
    <tr style={{ opacity: pending ? 0.5 : 1 }}>
      <td>{p.video_deleted ? <div className="thumb" /> : <video className="thumb" src={p.video_url + "#t=0.5"} preload="metadata" muted playsInline />}</td>
      <td>
        <div style={{ fontWeight: 600 }}>{p.title || "Untitled reel"}</div>
        <div className="cap" style={{ color: "var(--muted)", maxWidth: 380 }}>{p.caption || "(no caption)"}</div>
        {(p.error && p.status !== "published") && <div style={{ color: "#fca5a5", fontSize: 12, marginTop: 4, maxWidth: 380 }}>{p.error}</div>}
        {err && <div style={{ color: "#fca5a5", fontSize: 12, marginTop: 4 }}>{err}</div>}
      </td>
      <td>{p.keyword ? <span className="pill blue">{p.keyword}</span> : <span className="pill">from caption</span>}</td>
      <td>{p.role === "trial" ? <span className="pill amber">Trial · hook {p.hook}</span> : p.role === "winner" ? <span className="pill green">Winner · hook {p.hook}</span> : p.trial ? <span className="pill amber">Trial{p.trial === "MANUAL" ? " · manual" : " · auto"}</span> : <span style={{ color: "var(--dim)" }}>Reel</span>}</td>
      <td style={{ whiteSpace: "nowrap" }}>{ist(p.status === "published" && p.published_at ? p.published_at : p.publish_at)}</td>
      <td>{p.status === "published" && p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer"><span className={"pill " + tone}>{label} ↗</span></a> : <span className={"pill " + tone}>{label}</span>}</td>
      <td style={{ whiteSpace: "nowrap" }}>
        {p.status === "scheduled" && <>
          <button className="btn" disabled={pending} onClick={reschedule}>Change time</button>{" "}
          <button className="btn" disabled={pending} onClick={() => confirm("Cancel this reel?") && act("cancel")}>Cancel</button>
        </>}
        {p.status === "failed" && <button className="btn" disabled={pending} onClick={() => act("retry")}>Try again</button>}
      </td>
    </tr>
  );
}
