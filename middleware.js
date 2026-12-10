import { NextResponse } from "next/server";

export function middleware(request) {
  const expected = process.env.ROULETTE_PASSWORD;
  if (!expected) {
    return new NextResponse("Site password is not configured. Set ROULETTE_PASSWORD in Vercel project settings.", { status: 503 });
  }

  const auth = request.headers.get("authorization");
  if (auth) {
    const [scheme, encoded] = auth.split(" ");
    if (scheme === "Basic" && encoded) {
      try {
        const decoded = atob(encoded);
        const separator = decoded.indexOf(":");
        const password = separator >= 0 ? decoded.slice(separator + 1) : "";
        if (password === expected) return NextResponse.next();
      } catch (_) {}
    }
  }

  return new NextResponse("Authentication required", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Roulette Analyzer Private", charset="UTF-8"' }
  });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};