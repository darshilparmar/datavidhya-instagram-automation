import { workerGet, fmt } from "@/lib/api";
import LiveFollowers from "@/components/LiveFollowers";
import DayBars from "@/components/Charts";

export const dynamic = "force-dynamic";

const Icon = ({ d }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);
const EYE = "M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6";
const USER_PLUS = "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M22 11h-6";
const CLAP = "M4 11v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8H4Zm0 0 2-6 14 3-1 3M8 6l2 4m3-3 2 4";
const BARS = "M4 20V10m6 10V4m6 16v-7m4 7H2";

export default async function StatsPage() {
  let stats, live, reels, err;
  try {
    [stats, live, reels] = await Promise.all([
      workerGet("/api/stats?days=30"),
      workerGet("/api/followers/live").catch(() => null),
      workerGet("/api/reels"),
    ]);
  } catch (e) { err = e.message; }
  if (err) return <div className="card err">Couldn’t load stats: {err}</div>;

  const t = stats.totals;
  const f = Object.fromEntries(stats.funnel.map((x) => [x.event, x.n]));
  const dmSent = f.private_reply || 0;
  const tapped = (f.tapped_following || 0) + (f.tapped_not_following || 0);
  const asked = f.asked_follow || 0;
  const followedViaDm = f.followed_after_ask || 0;
  const linksSent = (f.links_sent || 0) + (f.links_sent_after_retry || 0);
  const pct = (a, b) => (b ? Math.round((a / b) * 100) + "%" : "—");

  // DMs per day
  const byDay = {};
  for (const r of stats.funnelDaily) {
    byDay[r.day] ||= { day: r.day, dms: 0, links: 0, follows: 0 };
    if (r.event === "private_reply") byDay[r.day].dms += r.n;
    if (r.event.startsWith("links_sent")) byDay[r.day].links += r.n;
    if (r.event === "followed_after_ask") byDay[r.day].follows += r.n;
  }
  const dmDaily = Object.values(byDay).sort((a, b) => a.day.localeCompare(b.day));

  const top = [...reels.reels].filter((r) => r.views != null).sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 8);

  return (
    <div className="grid">
      <LiveFollowers initial={live} />

      <div className="grid grid-4">
        <div className="card kpi"><div className="top">Views, last 30 days <Icon d={EYE} /></div><div className="val">{fmt(t.views)}</div></div>
        <div className="card kpi"><div className="top">New followers, last 30 days <Icon d={USER_PLUS} /></div><div className="val">{fmt(t.follows)}</div><div className="note">{fmt(t.unfollows)} unfollowed · net {fmt(t.follows - t.unfollows)}</div></div>
        <div className="card kpi"><div className="top">Reels posted, last 30 days <Icon d={CLAP} /></div><div className="val">{t.reels}</div><div className="note">{t.posts} posts in total</div></div>
        <div className="card kpi"><div className="top">Reach, last 30 days <Icon d={BARS} /></div><div className="val">{fmt(t.reach)}</div></div>
      </div>

      <div className="card">
        <div className="card-head"><h2>Views per day</h2><div className="sub">Every view of the account’s reels, posts and stories, as Instagram counts them. Today is still counting.</div></div>
        <DayBars data={stats.daily} series={[{ key: "views", label: "Views", color: "#3b78ff" }]} />
      </div>

      <div className="grid grid-2">
        <div className="card">
          <div className="card-head"><h2>Followers gained vs lost</h2><div className="sub">Daily follows and unfollows from Instagram insights.</div></div>
          <DayBars data={stats.daily} height={240} series={[{ key: "follows", label: "Followed", color: "#22c55e" }, { key: "unfollows", label: "Unfollowed", color: "#f87171" }]} />
        </div>
        <div className="card">
          <div className="card-head"><h2>Reach per day</h2><div className="sub">Unique accounts that saw anything from @datavidhya.</div></div>
          <DayBars data={stats.daily} height={240} series={[{ key: "reach", label: "Reach", color: "#8b5cf6" }]} />
        </div>
      </div>

      <div className="section-title">Comment-to-DM funnel · last 30 days</div>
      <div className="card">
        <div className="funnel">
          <div className="step"><div className="l">DMs sent from comments</div><div className="n">{fmt(dmSent)}</div></div>
          <div className="step"><div className="l">Tapped “Send me the links”</div><div className="n">{fmt(tapped)}</div><div className="r">{pct(tapped, dmSent)} of DMs</div></div>
          <div className="step"><div className="l">Asked to follow</div><div className="n">{fmt(asked)}</div><div className="r">weren’t following yet</div></div>
          <div className="step"><div className="l">Followed because of the DM</div><div className="n up">{fmt(followedViaDm)}</div><div className="r">{pct(followedViaDm, asked)} of those asked</div></div>
          <div className="step"><div className="l">Got the links</div><div className="n">{fmt(linksSent)}</div><div className="r">{pct(linksSent, dmSent)} of DMs</div></div>
        </div>
        <div style={{ marginTop: 22 }}>
          <DayBars data={dmDaily} height={220} series={[{ key: "dms", label: "DMs sent", color: "#3b78ff" }, { key: "links", label: "Links sent", color: "#22c55e" }, { key: "follows", label: "Follows from DM", color: "#f59e0b" }]} />
        </div>
      </div>

      <div className="section-title">Top reels · last 30 days</div>
      <div className="card">
        {top.length === 0 ? <div className="empty">Reel metrics arrive with the first hourly snapshot.</div> : (
          <table>
            <thead><tr><th></th><th>Reel</th><th>Rule</th><th className="num">Views</th><th className="num">Reach</th><th className="num">Likes</th><th className="num">Comments</th><th className="num">Saves</th><th className="num">Shares</th><th className="num">DMs</th><th className="num">Follows from DM</th></tr></thead>
            <tbody>
              {top.map((r) => (
                <tr key={r.media_id}>
                  <td>{r.thumbnail_url ? <img className="thumb" src={r.thumbnail_url} alt="" /> : <div className="thumb" />}</td>
                  <td><a href={r.permalink} target="_blank" rel="noreferrer"><div className="cap">{r.caption || "(no caption)"}</div></a></td>
                  <td>{r.keyword ? <span className="pill blue">{r.keyword}</span> : <span className="pill">none</span>}</td>
                  <td className="num">{fmt(r.views)}</td><td className="num">{fmt(r.reach)}</td><td className="num">{fmt(r.likes)}</td>
                  <td className="num">{fmt(r.comments)}</td><td className="num">{fmt(r.saves)}</td><td className="num">{fmt(r.shares)}</td>
                  <td className="num">{fmt(r.dms)}</td><td className="num">{fmt(r.follows_from_dm)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
