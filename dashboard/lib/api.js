// Server-only helpers: the dashboard talks to the Cloudflare Worker API with a secret key
// that never reaches the browser.
import "server-only";

const BASE = process.env.WORKER_URL; // e.g. https://datavidhya-autodm.<you>.workers.dev
const KEY = process.env.STATS_KEY;

export async function workerGet(path) {
  if (!BASE || !KEY) throw new Error("WORKER_URL / STATS_KEY are not set in Vercel");
  const res = await fetch(BASE + path, { headers: { "x-api-key": KEY }, cache: "no-store" });
  if (!res.ok) throw new Error(`${path} → ${res.status} ${await res.text()}`);
  return res.json();
}

export async function workerPost(path, body) {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { "x-api-key": KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`${path} → ${res.status} ${await res.text()}`);
  return res.json();
}

export const fmt = (n) => {
  if (n === null || n === undefined) return "—";
  if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, "") + "M";
  if (n >= 1e4) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return n.toLocaleString("en-IN");
};
