"use client";
import { useEffect, useRef, useState } from "react";

// Polls Instagram's exact follower count every 30 s (through the worker, which caches for 25 s).
export default function LiveFollowers({ initial }) {
  const [data, setData] = useState(initial);
  const [error, setError] = useState(null);
  const start = useRef(initial?.followers ?? null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch("/api/live", { cache: "no-store" });
        const j = await r.json();
        if (j.error) throw new Error(j.error);
        if (!stop) { setData(j); setError(null); if (start.current === null) start.current = j.followers; }
      } catch (e) { if (!stop) setError(e.message); }
    };
    const id = setInterval(tick, 30000);
    if (!initial) tick();
    return () => { stop = true; clearInterval(id); };
  }, [initial]);

  const diff = data && start.current !== null ? data.followers - start.current : 0;
  const at = data?.at ? new Date(data.at).toLocaleTimeString("en-IN", { hour12: false }) : "—";

  return (
    <div className="card hero">
      <div className="label"><span className="dot" /> Followers, live</div>
      <div className="big">{data?.followers?.toLocaleString("en-IN") ?? "—"}</div>
      <div className="foot">
        <span className={diff > 0 ? "up" : diff < 0 ? "down" : ""}>
          {diff >= 0 ? "+" : ""}{diff} since you opened this page
        </span>
        &nbsp; Instagram's exact count, checked every 30 seconds, last at {at}.
        {error && <span className="down"> · {error}</span>}
      </div>
    </div>
  );
}
