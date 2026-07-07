import { randomUUID } from "node:crypto";
import { getDb } from "@/lib/db";

/**
 * Lesson watch-progress (Sprint 5).
 *
 * One row per (user, lesson) records how far — in whole seconds — a viewer has
 * watched a lesson, so the learn page can resume "続きから". The `lesson_progress`
 * table has UNIQUE(user_id, lesson_id) and every write is an idempotent UPSERT
 * (`ON CONFLICT ... DO UPDATE`), so repeated saves from the player only ever
 * update the single row — they never create duplicates or race into two rows.
 *
 * Progress is inherently per-viewer, so it is always scoped by `user_id`. The
 * access check (is this viewer allowed to watch this lesson?) lives in
 * lib/playback + the API routes; this module is the pure data layer.
 *
 * Server-only module (hits the DB). Never import from a client component.
 */

/** Clamps an incoming position to a sane, non-negative integer number of seconds. */
export function normalizePosition(value: unknown): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseFloat(value)
        : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return 0;
  // Store whole seconds; cap at a week to reject absurd values.
  return Math.min(Math.floor(n), 60 * 60 * 24 * 7);
}

/**
 * Reads the saved watch position (seconds) for one (user, lesson), or 0 when
 * there is no saved progress yet.
 */
export async function getLessonProgress(
  userId: string,
  lessonId: string,
): Promise<number> {
  if (!userId || !lessonId) return 0;
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT "position_seconds" FROM "lesson_progress"
          WHERE "user_id" = ? AND "lesson_id" = ? LIMIT 1`,
    args: [userId, lessonId],
  });
  if (res.rows.length === 0) return 0;
  const raw = res.rows[0].position_seconds;
  return typeof raw === "bigint" ? Number(raw) : Number(raw ?? 0);
}

/**
 * Batch-reads saved positions for a set of lessons belonging to one user. Used
 * by the learn page to annotate the whole curriculum in a single query.
 * Returns a Map lessonId -> seconds (only lessons with saved progress appear).
 */
export async function getProgressForLessons(
  userId: string,
  lessonIds: string[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!userId || lessonIds.length === 0) return out;
  const db = getDb();
  const placeholders = lessonIds.map(() => "?").join(",");
  const res = await db.execute({
    sql: `SELECT "lesson_id", "position_seconds" FROM "lesson_progress"
          WHERE "user_id" = ? AND "lesson_id" IN (${placeholders})`,
    args: [userId, ...lessonIds],
  });
  for (const row of res.rows) {
    const seconds =
      typeof row.position_seconds === "bigint"
        ? Number(row.position_seconds)
        : Number(row.position_seconds ?? 0);
    out.set(String(row.lesson_id), seconds);
  }
  return out;
}

/**
 * Idempotently records the watch position for (user, lesson). Safe to call as
 * often as the player fires: the UNIQUE(user_id, lesson_id) constraint plus
 * `ON CONFLICT DO UPDATE` means concurrent/repeat saves converge on one row.
 * Returns the stored (normalized) position.
 */
export async function saveLessonProgress(
  userId: string,
  lessonId: string,
  positionSeconds: number,
): Promise<number> {
  if (!userId || !lessonId) {
    throw new Error("saveLessonProgress requires both userId and lessonId.");
  }
  const position = normalizePosition(positionSeconds);
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO "lesson_progress"
            ("id","user_id","lesson_id","position_seconds","updated_at")
          VALUES (?,?,?,?,?)
          ON CONFLICT ("user_id","lesson_id")
          DO UPDATE SET
            "position_seconds" = excluded."position_seconds",
            "updated_at" = excluded."updated_at"`,
    args: [randomUUID(), userId, lessonId, position, now],
  });
  return position;
}
