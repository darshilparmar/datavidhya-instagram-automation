import { after } from "next/server";
import { del } from "@vercel/blob";
import { workerGet, workerPost } from "@/lib/api";
import ScheduleTabs from "@/components/ScheduleTabs";
import PostRow from "@/components/PostRow";
import FeedRow from "@/components/FeedRow";
import TestCard from "@/components/TestCard";

export const dynamic = "force-dynamic";

const DAY = 864e5;

export default async function SchedulePage() {
  let data, tests, limit = null, feed, err;
  try {
    [data, tests, limit, feed] = await Promise.all([
      workerGet("/api/posts"),
      workerGet("/api/tests"),
      workerGet("/api/publish/limit").catch((e) => ({ error: e.message })),
      workerGet("/api/feed").catch((e) => ({ posts: [], error: e.message })),
    ]);
  } catch (e) { err = e.message; }
  if (err) return <div className="card err">Couldn’t load the schedule: {err}</div>;

  const posts = data.posts;
  const upcoming = posts.filter((p) => ["scheduled", "processing"].includes(p.status)).sort((a, b) => a.publish_at.localeCompare(b.publish_at));
  const done = posts.filter((p) => !["scheduled", "processing"].includes(p.status));
  const feedOpen = ["scheduled", "preparing", "ready", "publishing", "uncertain"];
  const feedUpcoming = feed.posts.filter((p) => feedOpen.includes(p.status)).sort((a, b) => a.publish_at.localeCompare(b.publish_at));
  const feedDone = feed.posts.filter((p) => !feedOpen.includes(p.status));
  const running = tests.tests.filter((t) => t.status === "running");
  const finished = tests.tests.filter((t) => t.status !== "running").slice(0, 6);

  // Free Vercel Blob storage: a video file can go once nothing still needs it
  // (every post using it is finished, any test using it is no longer running, and the last publish was over a day ago).
  const byUrl = {};
  for (const p of posts) (byUrl[p.video_url] ||= []).push(p);
  const stale = Object.entries(byUrl).filter(([url, ps]) =>
    url.includes(".blob.vercel-storage.com") &&
    ps.every((p) => !p.video_deleted) &&
    ps.every((p) => ["published", "failed", "cancelled"].includes(p.status)) &&
    ps.every((p) => !p.test_id || p.test_status !== "running") &&
    ps.some((p) => p.status === "published") &&
    ps.every((p) => p.status !== "published" || (p.published_at && Date.now() - Date.parse(p.published_at) > DAY)));
  if (stale.length) after(async () => {
    for (const [url, ps] of stale) {
      try { await del(url); for (const p of ps) await workerPost(`/api/posts/${p.id}/video-deleted`); } catch (e) { console.log("blob cleanup", url, e.message); }
    }
  });

  const table = (rows) => (
    <table>
      <thead><tr><th></th><th>Reel</th><th>DM pack</th><th>Type</th><th>When (IST)</th><th>Status</th><th></th></tr></thead>
      <tbody>{rows.map((p) => <PostRow key={p.id} p={p} />)}</tbody>
    </table>
  );

  const feedTable = (rows) => (
    <table>
      <thead><tr><th></th><th>Post</th><th>DM pack</th><th>Type</th><th>When (IST)</th><th>Status</th><th></th></tr></thead>
      <tbody>{rows.map((p) => <FeedRow key={p.id} p={p} />)}</tbody>
    </table>
  );

  return (
    <div className="grid">
      <ScheduleTabs keywords={data.keywords} />

      {running.length > 0 && <>
        <div className="section-title">Hook tests running</div>
        {running.map((t) => <TestCard key={t.id} t={t} />)}
      </>}

      <div className="card">
        <div className="card-head" style={{ display: "flex", justifyContent: "space-between", gap: 16, alignItems: "flex-start" }}>
          <div><h2>Queue</h2><div className="sub">Checked every 2 minutes. A reel goes live a few minutes after its time, once Instagram has processed the video.</div></div>
          <div className="quota">
            {limit?.error ? <span className="pill red" title={limit.error}>Can’t read publishing quota</span>
              : <><b>{limit.used ?? "—"}</b> / {limit.total ?? 100} posts via API in the last {limit.window_hours ?? 24} h</>}
          </div>
        </div>
        {upcoming.length ? table(upcoming) : <div className="empty">No reels scheduled.</div>}
      </div>

      <div className="card">
        <div className="card-head"><h2>Image posts &amp; carousels</h2><div className="sub">Instagram containers are made up to 30 minutes early; the post goes live at its time (within ~2 minutes).</div></div>
        {feed.error && <div className="note bad">Couldn’t load image posts: {feed.error}</div>}
        {feedUpcoming.length ? feedTable(feedUpcoming) : <div className="empty">No image posts scheduled.</div>}
      </div>

      {finished.length > 0 && <>
        <div className="section-title">Finished hook tests</div>
        {finished.map((t) => <TestCard key={t.id} t={t} />)}
      </>}

      {done.length > 0 && <div className="card"><div className="card-head"><h2>History</h2></div>{table(done)}</div>}
      {feedDone.length > 0 && <div className="card"><div className="card-head"><h2>Image post history</h2></div>{feedTable(feedDone)}</div>}
    </div>
  );
}
