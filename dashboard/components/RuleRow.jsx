"use client";
import { useTransition } from "react";
import { saveRule } from "@/app/rules/actions";

const fmt = (n) => (n === null || n === undefined ? "—" : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n >= 1e4 ? (n / 1e3).toFixed(1) + "K" : n.toLocaleString("en-IN"));

export default function RuleRow({ r, keywords }) {
  const [pending, start] = useTransition();
  const set = (body) => start(() => saveRule(r.media_id, body));
  const unknown = r.keyword_raw && !keywords.includes(r.keyword_raw) && !r.keyword;
  return (
    <tr style={{ opacity: pending ? 0.5 : 1 }}>
      <td>{r.thumbnail_url ? <img className="thumb" src={r.thumbnail_url} alt="" /> : <div className="thumb" />}</td>
      <td>
        <a href={r.permalink} target="_blank" rel="noreferrer"><div className="cap">{r.caption || "(no caption)"}</div></a>
        <div style={{ color: "var(--dim)", fontSize: 12, marginTop: 4 }}>
          {r.posted_at ? new Date(r.posted_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""} · {r.product_type || r.media_type}
          {unknown && <> · <span className="pill amber">caption says “{r.keyword_raw}”, not in DM keywords</span></>}
        </div>
      </td>
      <td>
        <select value={r.keyword || ""} onChange={(e) => set({ keyword: e.target.value || null })} disabled={pending}>
          <option value="">No DM</option>
          {keywords.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <div style={{ fontSize: 12, color: "var(--dim)", marginTop: 4 }}>
          {r.rule_source === "manual" ? <>set by you · <a href="#" onClick={(e) => { e.preventDefault(); set({ reset: true }); }} style={{ textDecoration: "underline" }}>use caption</a></> : "from caption"}
        </div>
      </td>
      <td>
        <button className={"btn" + (r.enabled && r.keyword ? " primary" : "")} disabled={pending || !r.keyword} onClick={() => set({ enabled: !r.enabled })}>
          {!r.keyword ? "—" : r.enabled ? "On" : "Off"}
        </button>
      </td>
      <td className="num">{fmt(r.comments)}</td>
      <td className="num">{fmt(r.dms)}</td>
      <td className="num">{fmt(r.links_sent)}</td>
      <td className="num">{fmt(r.follows_from_dm)}</td>
    </tr>
  );
}
