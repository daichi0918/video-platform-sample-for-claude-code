import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/**
 * Optimistic auth gate. If there is no session cookie at all, the visitor is
 * unauthenticated, so we send them to the login page (preserving where they were
 * headed):
 *   - /admin paths                 : then role is enforced server-side in the /admin layout.
 *   - /courses/:courseId/learn     : then purchase ownership is enforced server-side in the
 *                                    learn page (a logged-in non-owner is redirected to the
 *                                    course/purchase page).
 * The cookie check here is only a fast first pass — the authoritative checks
 * (DB-backed role / entitlement) always run in the page.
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
  matcher: ["/admin/:path*", "/courses/:courseId/learn"],
};
