"use client";
import { useState, useTransition } from "react";
import { testAction } from "@/app/schedule/actions";

const ist = (iso) => iso ? new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
const n = (v) => (v == null ? "—" : v >= 1e4 ? (v / 1e3).toFixed(1) + "K" : v.toLocaleString("en-IN"));
const sec = (ms) => (ms == null ? "—" : (ms / 1000).toFixed(1) + " s");
const STATUS = { running: ["Testing", "amber"], decided: ["Decided", "green"], failed: ["Failed", "red"], cancelled: ["Cancelled", ""] };

export default function TestCard({ t }) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState(null);
  const act = (a, body) => start(async () => { const r = await testAction(t.id, a, body); setErr(r?.error || null); });
  const best = Math.max(1, ...t.trials.map((x) => x.score || 0));
  const leader = t.trials.reduce((a, b) => ((b.score || 0) > (a?.score || 0) ? b : a), null);
  const [label, tone] = STATUS[t.status] || [t.status, ""];
  return (
    <div className="card" style={{ opacity: pending ? .6 : 1 }}>
      <div className="card-head" style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start" }}>
        <div>
          <h2>{t.title} {t.keyword && <span className="pill blue" style={{ marginLeft: 8 }}>{t.keyword}</span>} <span className={"pill " + tone} style={{ marginLeft: 4 }}>{label}</span></h2>
          <div className="sub">
            {t.status === "running" && (t.decide_at ? <>Decides {ist(t.decide_at)} · {t.auto_publish ? <>winner re-posts automatically{t.winner_at ? ` at ${ist(t.winner_at)}` : ""}</> : <>then you share the winning trial to everyone in the app</>}</> : "Waiting for the trials to go live")}
            {t.status === "decided" && <>{t.reason}{!t.winner_post && (() => { const w = t.trials.find((x) => x.id === t.winner_post_id); return w?.permalink ? <> · <a href={w.permalink} target="_blank" rel="noreferrer"><b>open hook {w.hook} → tap “Share to everyone” ↗</b></a></> : null; })()}{t.winner_post && <> · normal reel {t.winner_post.status === "published" && t.winner_post.permalink ? <a href={t.winner_post.permalink} target="_blank" rel="noreferrer">live ↗</a> : `${t.winner_post.status} for ${ist(t.winner_post.publish_at)}`}</>}</>}
            {t.status === "failed" && (t.reason || "No trial went live")}
          </div>
        </div>
        {t.status === "running" && <div className="row" style={{ gap: 8 }}>
          <button className="btn" disabled={pending || !t.trials.some((x) => x.status === "published")} onClick={() => confirm("Decide now with the numbers so far?") && act("decide-now")}>Decide now</button>
          <button className="btn" disabled={pending} onClick={() => confirm("Cancel this test? Scheduled trials won't post.") && act("cancel")}>Cancel</button>
        </div>}
      </div>
      {err && <div className="note bad">{err}</div>}
      <table>
        <thead><tr><th>Hook</th><th>Status</th><th className="num">Views</th><th className="num">Avg watch</th><th className="num">Total watch</th><th className="num">Shares</th><th className="num">Saves</th><th className="num">Comments</th><th style={{ width: 180 }}>Score</th><th></th></tr></thead>
        <tbody>{t.trials.map((x) => {
          const won = t.winner_post_id === x.id, lead = t.status === "running" && leader?.id === x.id && x.score > 0;
          return (
            <tr key={x.id}>
              <td><b>{x.hook}</b> {won && <span className="pill green">winner</span>}{lead && <span className="pill amber">leading</span>}</td>
              <td>{x.status === "published" && x.permalink ? <a href={x.permalink} target="_blank" rel="noreferrer">live ↗</a> : x.status}{x.error && x.status === "failed" ? <div style={{ color: "#fca5a5", fontSize: 12 }}>{x.error}</div> : null}</td>
              <td className="num">{n(x.views)}</td><td className="num">{sec(x.avg_watch_ms)}</td><td className="num">{x.total_watch_ms == null ? "—" : n(Math.round(x.total_watch_ms / 1000)) + " s"}</td>
              <td className="num">{n(x.shares)}</td><td className="num">{n(x.saves)}</td><td className="num">{n(x.comments)}</td>
              <td><div className="track" style={{ height: 10 }}><div className="bar" style={{ width: `${100 * (x.score || 0) / best}%`, background: won ? "var(--green)" : "var(--blue-bar)" }} /></div></td>
              <td>{t.status === "running" && x.status === "published" && <button className="btn" disabled={pending} onClick={() => confirm(t.auto_publish ? `Post hook ${x.hook} as the normal reel?` : `Pick hook ${x.hook} as the winner? (You then share it to everyone in the app.)`) && act("pick", { post_id: x.id })}>Pick</button>}</td>
            </tr>);
        })}</tbody>
      </table>
      <div className="hint" style={{ marginTop: 10 }}>Score = views + 10 × likes + 20 × comments. Numbers refresh every 30 minutes. Instagram's API can't share a trial reel to followers, so share the winner from the app.</div>
    </div>
  );
}
