// Password-protects the whole dashboard with HTTP Basic Auth.
// Set DASHBOARD_PASSWORD in Vercel (username can be anything).
import { NextResponse } from "next/server";

export function proxy(req) {
  const pass = process.env.DASHBOARD_PASSWORD;
  if (!pass) return new NextResponse("Set DASHBOARD_PASSWORD in Vercel", { status: 500 });
  const auth = req.headers.get("authorization") || "";
  if (auth.startsWith("Basic ")) {
    const decoded = atob(auth.slice(6));
    if (decoded.slice(decoded.indexOf(":") + 1) === pass) return NextResponse.next();
  }
  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="DataVidhya dashboard"' },
  });
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
