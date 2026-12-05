import "server-only";
import { NextResponse } from "next/server";

export const relay = async (fn) => {
  try { return NextResponse.json(await fn()); }
  catch (e) {
    // workerGet/Post throw "<path> → <status> <body>"
    const m = String(e.message).match(/→ (\d{3}) ([\s\S]*)$/);
    let body = { error: e.message };
    if (m) { try { body = JSON.parse(m[2]); } catch { body = { error: m[2] }; } }
    return NextResponse.json(body, { status: m ? Number(m[1]) : 500 });
  }
};

