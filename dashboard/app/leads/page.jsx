import { workerGet } from "@/lib/api";

export const dynamic = "force-dynamic";

const STAGES = {
  dm_sent: ["DM sent, no tap yet", ""],
  asked_follow: ["Asked to follow", "amber"],
  links_sent: ["Got links · following", "green"],
  links_sent_not_following: ["Got links · not following", "blue"],
  dm_failed: ["DM failed", "red"],
};

export default async function LeadsPage() {
  let data, err;
  try { data = await workerGet("/api/leads?limit=500"); } catch (e) { err = e.message; }
  if (err) return <div className="card err">Couldn’t load leads: {err}</div>;
  const leads = data.leads;
  const count = (s) => leads.filter((l) => l.stage === s).length;
  return (
    <div className="grid">
      <div className="grid grid-4">
        <div className="card kpi"><div className="top">Leads</div><div className="val">{leads.length}</div><div className="note">people who commented on a reel with a rule</div></div>
        <div className="card kpi"><div className="top">Got the links</div><div className="val">{count("links_sent") + count("links_sent_not_following")}</div></div>
        <div className="card kpi"><div className="top">Waiting on follow</div><div className="val">{count("asked_follow")}</div></div>
        <div className="card kpi"><div className="top">Never tapped</div><div className="val">{count("dm_sent")}</div></div>
      </div>
      <div className="card">
        <div className="card-head"><h2>Leads</h2><div className="sub">Everyone the bot DMed, newest first.</div></div>
        {leads.length === 0 ? <div className="empty">No leads yet. They appear as soon as someone comments on a reel with a rule.</div> : (
          <table>
            <thead><tr><th>Person</th><th>Commented</th><th>Reel</th><th>Pack</th><th>Status</th><th>When</th></tr></thead>
            <tbody>
              {leads.map((l) => {
                const [label, tone] = STAGES[l.stage] || [l.stage, ""];
                return (
                  <tr key={l.media_id + l.commenter_id}>
                    <td>{l.username ? <a href={`https://www.instagram.com/${l.username}/`} target="_blank" rel="noreferrer">@{l.username}</a> : l.commenter_id}</td>
                    <td style={{ color: "var(--muted)", maxWidth: 260 }}>{l.comment_text}</td>
                    <td><a href={l.permalink} target="_blank" rel="noreferrer"><div className="cap" style={{ maxWidth: 260 }}>{l.caption || l.media_id}</div></a></td>
                    <td><span className="pill blue">{l.keyword}</span></td>
                    <td><span className={"pill " + tone}>{label}</span></td>
                    <td style={{ color: "var(--dim)", whiteSpace: "nowrap" }}>{new Date(l.created_at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
