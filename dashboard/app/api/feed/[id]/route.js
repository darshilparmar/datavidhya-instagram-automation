import { relay } from "@/lib/relay";
import { workerGet } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const { id } = await params;
  if (!/^\d+$/.test(id)) return Response.json({ error: "bad id" }, { status: 400 });
  return relay(() => workerGet(`/api/feed/${id}`));
}
