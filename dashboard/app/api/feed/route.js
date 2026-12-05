// Scheduler API for scripts/agents (e.g. Codex scheduling carousels it generated).
// Protected by the dashboard password (proxy.js, HTTP Basic). The worker key never leaves the server.
//   GET  /api/feed            → queue of image posts / carousels
//   POST /api/feed            → schedule one: { client_key, title, caption, keyword, publish_at, items:[{image_url,width,height,bytes}] }
import { NextResponse } from "next/server";
import { workerGet, workerPost } from "@/lib/api";
import { relay } from "@/lib/relay";

export const dynamic = "force-dynamic";

export async function GET() { return relay(() => workerGet("/api/feed")); }

export async function POST(req) {
  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "body must be JSON" }, { status: 400 }); }
  return relay(() => workerPost("/api/feed", body));
}
