import { randomUUID } from "node:crypto";
import type { Lesson } from "@/lib/courses";
import { getDb } from "@/lib/db";

/**
 * Course purchase entitlements (Sprint 4).
 *
 * An entitlement row means a user owns lifetime access to a course. Rows are
 * written ONLY by a verified Stripe payment — the Checkout webhook
 * (`checkout.session.completed`) or the verified return page — never fabricated.
 * Granting is idempotent: the `entitlement` table has a UNIQUE(user_id,
 * course_id) constraint and `grantEntitlement` uses `ON CONFLICT DO NOTHING`, so
 * a duplicate purchase or a webhook delivered twice can never create a second
 * row.
 *
 * Server-only module (hits the DB). Never import from a client component.
 */

export type EntitlementSource = "stripe" | "free";

/**
 * Whether `userId` owns `courseId`.
 *
 * A `null` (logged-out) user never owns anything. Otherwise this is a direct
 * lookup against the `entitlement` table — the single source of truth for
 * purchase state. It never special-cases anything to fake access.
 */
export async function hasPurchasedCourse(
  userId: string | null,
  courseId: string,
): Promise<boolean> {
  if (!userId) return false;
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT 1 FROM "entitlement" WHERE "user_id" = ? AND "course_id" = ? LIMIT 1`,
    args: [userId, courseId],
  });
  return res.rows.length > 0;
}

/**
 * Grants `userId` access to `courseId`, idempotently.
 *
 * Safe to call multiple times for the same (user, course): the UNIQUE
 * constraint plus `ON CONFLICT DO NOTHING` means a repeat call is a no-op and
 * never duplicates the grant. Returns whether a NEW row was inserted (true) or
 * the grant already existed (false).
 */
export async function grantEntitlement(
  userId: string,
  courseId: string,
  options: { source?: EntitlementSource; stripeSessionId?: string | null } = {},
): Promise<{ granted: boolean }> {
  if (!userId || !courseId) {
    throw new Error("grantEntitlement requires both userId and courseId.");
  }
  const db = getDb();
  const res = await db.execute({
    sql: `INSERT INTO "entitlement"
            ("id","user_id","course_id","source","stripe_session_id","created_at")
          VALUES (?,?,?,?,?,?)
          ON CONFLICT ("user_id","course_id") DO NOTHING`,
    args: [
      randomUUID(),
      userId,
      courseId,
      options.source ?? "stripe",
      options.stripeSessionId ?? null,
      new Date().toISOString(),
    ],
  });
  // rowsAffected is 0 when the ON CONFLICT clause suppressed the insert.
  return { granted: res.rowsAffected > 0 };
}

/**
 * Whether a lesson may be viewed by the current visitor.
 *
 * Access rule: a lesson is viewable if it is a free preview OR the visitor has
 * purchased the course. Every other lesson is locked behind purchase. This is
 * the single source of truth for lock decisions on the public course pages.
 */
export function canViewLesson(
  lesson: Pick<Lesson, "isFreePreview">,
  purchased: boolean,
): boolean {
  return lesson.isFreePreview || purchased;
}
