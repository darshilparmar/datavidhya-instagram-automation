import { workerGet } from "@/lib/api";
import RuleRow from "@/components/RuleRow";
import RefreshButton from "@/components/RefreshButton";

export const dynamic = "force-dynamic";

export default async function RulesPage() {
  let data, err;
  try { data = await workerGet("/api/reels"); } catch (e) { err = e.message; }
  if (err) return <div className="card err">Couldn’t load reels: {err}</div>;
  const active = data.reels.filter((r) => r.keyword && r.enabled).length;
  return (
    <div className="card">
      <div className="card-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16 }}>
        <div>
          <h2>Comment-to-DM rules</h2>
          <div className="sub">
            Each reel sends one pack. The keyword is read from the caption (“Comment KAFKA”) and you can change it here.
            Any comment on a reel with a rule gets that reel’s pack — one DM per person per reel. {active} reels active.
          </div>
        </div>
        <RefreshButton />
      </div>
      {data.reels.length === 0 ? <div className="empty">No posts yet. Click “Refresh now”.</div> : (
        <table>
          <thead><tr><th></th><th>Post</th><th>Sends</th><th>Active</th><th className="num">Comments</th><th className="num">DMs</th><th className="num">Links sent</th><th className="num">Follows from DM</th></tr></thead>
          <tbody>{data.reels.map((r) => <RuleRow key={r.media_id} r={r} keywords={data.keywords} />)}</tbody>
        </table>
      )}
    </div>
  );
}
