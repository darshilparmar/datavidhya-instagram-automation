"use client";
import { useState, useTransition } from "react";
import { feedAction } from "@/app/schedule/actions";

const STATUS = {
  scheduled: ["Scheduled", "blue"],
  preparing: ["Preparing on Instagram", "amber"],
  ready: ["Ready — waits for its time", "blue"],
  publishing: ["Publishing…", "amber"],
  published: ["Live", "green"],
  failed: ["Failed", "red"],
  cancelled: ["Cancelled", ""],
  uncertain: ["Check Instagram", "red"],
};
const ist = (iso) => new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function FeedRow({ p }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState(null);
  const act = (a, body) => start(async () => { const r = await feedAction(p.id, a, body); setErr(r?.error || null); });
  const [label, tone] = STATUS[p.status] || [p.status, ""];
  const editable = ["scheduled", "preparing", "ready"].includes(p.status) && !p.publish_attempted_at;
  const reschedule = () => {
    const cur = new Date(Date.parse(p.publish_at) + 5.5 * 3600e3).toISOString().slice(0, 16).replace("T", " ");
    const v = prompt("New time in IST (YYYY-MM-DD HH:MM)", cur);
    if (v) act("reschedule", { publish_at: new Date(v.trim().replace(" ", "T") + ":00+05:30").toISOString() });
  };
  const items = p.items || [];
  return (
    <tr style={{ opacity: pending ? 0.5 : 1 }}>
      <td>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {items[0] ? <img className="thumb" src={items[0].image_url} alt="" /> : <div className="thumb" />}
      </td>
      <td>
        <div style={{ fontWeight: 600 }}>{p.title || (p.kind === "CAROUSEL" ? "Untitled carousel" : "Untitled image")} <span style={{ color: "var(--dim)", fontWeight: 400 }}>#{p.id}</span></div>
        {items.length > 1 && <div className="strip" style={{ margin: "4px 0" }}>{items.map((i) => <img key={i.position} src={i.image_url} alt={`Slide ${i.position}`} title={`Slide ${i.position}`} />)}</div>}
        <div className="cap" style={{ color: "var(--muted)", maxWidth: 380 }}>{p.caption || "(no caption)"}</div>
        {(p.error && p.status !== "published") && <div style={{ color: "#fca5a5", fontSize: 12, marginTop: 4, maxWidth: 380 }}>{p.error}</div>}
        {err && <div style={{ color: "#fca5a5", fontSize: 12, marginTop: 4 }}>{err}</div>}
      </td>
      <td>{p.keyword ? <span className="pill blue">{p.keyword}</span> : <span className="pill">from caption</span>}</td>
      <td>{p.kind === "CAROUSEL" ? <span className="pill">Carousel · {items.length}</span> : <span className="pill">Image</span>}</td>
      <td style={{ whiteSpace: "nowrap" }}>{ist(p.status === "published" && p.published_at ? p.published_at : p.publish_at)}</td>
      <td>{p.status === "published" && p.permalink ? <a href={p.permalink} target="_blank" rel="noreferrer"><span className={"pill " + tone}>{label} ↗</span></a> : <span className={"pill " + tone}>{label}</span>}</td>
      <td style={{ whiteSpace: "nowrap" }}>
        {editable && <>
          <button className="btn" disabled={pending} onClick={reschedule}>Change time</button>{" "}
          <button className="btn" disabled={pending} onClick={() => confirm("Cancel this post?") && act("cancel")}>Cancel</button>
        </>}
        {p.status === "failed" && <button className="btn" disabled={pending} onClick={() => act("retry")}>Try again</button>}
      </td>
    </tr>
  );
}
