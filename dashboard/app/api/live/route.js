import { workerGet } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return Response.json(await workerGet("/api/followers/live"));
  } catch (e) {
    return Response.json({ error: e.message }, { status: 502 });
  }
}
