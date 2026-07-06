import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Optimistic gate for /admin: if there is no session cookie at all, the visitor
 * is unauthenticated, so we send them to the login page (preserving where they
 * were headed). Role enforcement for authenticated-but-not-admin users happens
 * server-side in the /admin layout, which reads the DB-backed role.
 */
export function middleware(request: NextRequest) {
  const sessionCookie = getSessionCookie(request);

  if (!sessionCookie) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirect", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*"],
};
