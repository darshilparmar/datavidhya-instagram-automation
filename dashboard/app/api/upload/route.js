// Issues short-lived tokens so the browser can upload a reel or JPEG slides straight to Vercel Blob
// (no 4.5 MB serverless body limit). Protected by the dashboard password (proxy.js).
import { handleUpload } from "@vercel/blob/client";
import { NextResponse } from "next/server";

export async function POST(request) {
  const body = await request.json();
  try {
    const result = await handleUpload({
      body,
      request,
      // Reels: MP4/MOV up to 300 MB. Image posts/carousels: JPEG only (the browser converts PNGs first), 8 MB each.
      onBeforeGenerateToken: async (pathname) => pathname.startsWith("images/")
        ? { allowedContentTypes: ["image/jpeg"], maximumSizeInBytes: 8 * 1024 * 1024, addRandomSuffix: true }
        : { allowedContentTypes: ["video/mp4", "video/quicktime"], maximumSizeInBytes: 300 * 1024 * 1024, addRandomSuffix: true },
    });
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
