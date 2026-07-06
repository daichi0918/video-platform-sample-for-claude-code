import { redirect } from "next/navigation";
import { getCurrentUser, isAdmin } from "@/lib/session";

/**
 * Server-side guard for every /admin route. Enforcement is defence-in-depth:
 *
 *  1. `middleware.ts` already redirects visitors with NO session cookie to
 *     /login before this layout even renders.
 *  2. This layout re-checks on the server and is the authoritative gate:
 *       - no valid session   -> redirect to /login?redirect=/admin
 *       - valid but not admin -> redirect to /forbidden ("権限がありません").
 *
 * Non-admins are REDIRECTED (not shown an inline 403) on purpose: in the App
 * Router a layout that merely hides `children` still renders and serializes the
 * page's React tree into the RSC flight payload. Redirecting aborts that render
 * so protected admin content is never produced for unauthorized users.
 *
 * The admin decision is based ENTIRELY on the DB-backed `role` column
 * (via getCurrentUser), never on a hard-coded email list or client input.
 */
export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login?redirect=/admin");
  }

  if (!isAdmin(user)) {
    redirect("/forbidden");
  }

  return <>{children}</>;
}
