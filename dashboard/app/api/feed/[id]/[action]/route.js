// POST /api/feed/:id/cancel | /reschedule {publish_at} | /retry
import { relay } from "@/lib/relay";
import { workerPost } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function POST(req, { params }) {
  const { id, action } = await params;
  if (!/^\d+$/.test(id) || !["cancel", "reschedule", "retry"].includes(action)) return Response.json({ error: "not found" }, { status: 404 });
  const body = action === "reschedule" ? await req.json().catch(() => ({})) : {};
  return relay(() => workerPost(`/api/feed/${id}/${action}`, body));
}
