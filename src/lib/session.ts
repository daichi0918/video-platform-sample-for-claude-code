import { headers } from "next/headers";
import { auth } from "@/lib/auth";

export type Role = "user" | "admin";

export interface CurrentUser {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: Role;
}

/**
 * Resolves the currently authenticated user (if any) from the request cookies.
 * The role is read straight from the DB-backed session — never inferred from a
 * hard-coded email list.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) {
    return null;
  }

  const user = session.user as typeof session.user & { role?: string | null };
  const role: Role = user.role === "admin" ? "admin" : "user";

  return {
    id: user.id,
    name: user.name ?? null,
    email: user.email,
    image: user.image ?? null,
    role,
  };
}

export function isAdmin(user: CurrentUser | null): boolean {
  return user?.role === "admin";
}
