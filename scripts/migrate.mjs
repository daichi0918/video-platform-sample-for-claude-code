/**
 * Applies the database schema to the Turso (libSQL) database.
 *
 * Tables mirror BetterAuth's canonical SQLite schema (user / session / account /
 * verification) plus an app-level `role` column on `user` (values: 'user' | 'admin').
 *
 * Sprint 2 adds the course content model: `course` -> `section` -> `lesson`
 * (a 3-level hierarchy). Ordering is persisted via an integer `position` column;
 * children reference their parent with a foreign key (ON DELETE CASCADE).
 *
 * Date columns are TEXT (BetterAuth stores ISO strings on SQLite) and boolean
 * columns are INTEGER (0/1), matching BetterAuth's Kysely adapter behaviour for
 * `type: "sqlite"` (supportsDates=false, supportsBooleans=false).
 *
 * Run with:  npm run db:migrate   (uses --env-file=.env)
 * Idempotent: every statement uses IF NOT EXISTS.
 */
import { createClient } from "@libsql/client";

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required environment variable: ${name}. See .env.example.`);
    process.exit(1);
  }
  return value;
}

const db = createClient({
  url: requireEnv("TURSO_DATABASE_URL"),
  authToken: requireEnv("TURSO_AUTH_TOKEN"),
});

const statements = [
  `CREATE TABLE IF NOT EXISTS "user" (
    "id" TEXT PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL UNIQUE,
    "emailVerified" INTEGER NOT NULL DEFAULT 0,
    "image" TEXT,
    "createdAt" TEXT NOT NULL,
    "updatedAt" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'user'
  )`,

  `CREATE TABLE IF NOT EXISTS "session" (
    "id" TEXT PRIMARY KEY,
    "expiresAt" TEXT NOT NULL,
    "token" TEXT NOT NULL UNIQUE,
    "createdAt" TEXT NOT NULL,
    "updatedAt" TEXT NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_session_userId" ON "session" ("userId")`,
  `CREATE INDEX IF NOT EXISTS "idx_session_token" ON "session" ("token")`,

  `CREATE TABLE IF NOT EXISTS "account" (
    "id" TEXT PRIMARY KEY,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TEXT,
    "refreshTokenExpiresAt" TEXT,
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TEXT NOT NULL,
    "updatedAt" TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_account_userId" ON "account" ("userId")`,

  `CREATE TABLE IF NOT EXISTS "verification" (
    "id" TEXT PRIMARY KEY,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TEXT NOT NULL,
    "createdAt" TEXT,
    "updatedAt" TEXT
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_verification_identifier" ON "verification" ("identifier")`,

  // ----- Sprint 2: course content model (course -> section -> lesson) -----

  // A course carries an integer JPY `price`, a `published` flag (0/1) that gates
  // public visibility, and free-text title/description.
  `CREATE TABLE IF NOT EXISTS "course" (
    "id" TEXT PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "price" INTEGER NOT NULL DEFAULT 0,
    "published" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL
  )`,

  // Sections group lessons within a course. `position` (0-based) persists the
  // display order; deleting a course cascades to its sections.
  `CREATE TABLE IF NOT EXISTS "section" (
    "id" TEXT PRIMARY KEY,
    "course_id" TEXT NOT NULL REFERENCES "course"("id") ON DELETE CASCADE,
    "title" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_section_course" ON "section" ("course_id")`,

  // Lessons belong to a section. `position` persists order within the section;
  // `is_free_preview` (0/1) marks a lesson as a free preview. The bunny.net Stream
  // video is referenced by GUID + library id, with the last known transcode
  // `video_status` (bunny numeric status) and `video_length` (seconds) cached.
  `CREATE TABLE IF NOT EXISTS "lesson" (
    "id" TEXT PRIMARY KEY,
    "section_id" TEXT NOT NULL REFERENCES "section"("id") ON DELETE CASCADE,
    "title" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_free_preview" INTEGER NOT NULL DEFAULT 0,
    "bunny_video_guid" TEXT,
    "bunny_library_id" TEXT,
    "video_status" INTEGER,
    "video_length" INTEGER,
    "created_at" TEXT NOT NULL,
    "updated_at" TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_lesson_section" ON "lesson" ("section_id")`,

  // ----- Sprint 4: purchase entitlements -----

  // A row here means `user_id` owns lifetime access to `course_id`. Rows are
  // written ONLY by a verified Stripe payment (Checkout webhook / verified
  // return), never fabricated. `source` records how access was granted
  // ('stripe' for a paid Checkout, 'free' for a zero-price course). The Stripe
  // Checkout Session id is stored for traceability/audit. The UNIQUE constraint
  // on (user_id, course_id) makes grants idempotent — a duplicate purchase or a
  // webhook delivered twice can never create a second row or double-charge.
  `CREATE TABLE IF NOT EXISTS "entitlement" (
    "id" TEXT PRIMARY KEY,
    "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
    "course_id" TEXT NOT NULL REFERENCES "course"("id") ON DELETE CASCADE,
    "source" TEXT NOT NULL DEFAULT 'stripe',
    "stripe_session_id" TEXT,
    "created_at" TEXT NOT NULL,
    UNIQUE ("user_id", "course_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_entitlement_user" ON "entitlement" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_entitlement_course" ON "entitlement" ("course_id")`,

  // ----- Sprint 5: per-lesson watch progress (resume playback) -----

  // One row per (user, lesson) stores how far — in whole seconds — a viewer has
  // watched, so the learn screen can resume "続きから". The UNIQUE(user_id,
  // lesson_id) constraint makes saves idempotent: the progress API UPSERTs with
  // `ON CONFLICT DO UPDATE`, so the player can post frequently without ever
  // creating a second row. Deleting the user or the lesson cascades this away.
  `CREATE TABLE IF NOT EXISTS "lesson_progress" (
    "id" TEXT PRIMARY KEY,
    "user_id" TEXT NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
    "lesson_id" TEXT NOT NULL REFERENCES "lesson"("id") ON DELETE CASCADE,
    "position_seconds" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TEXT NOT NULL,
    UNIQUE ("user_id", "lesson_id")
  )`,
  `CREATE INDEX IF NOT EXISTS "idx_lesson_progress_user" ON "lesson_progress" ("user_id")`,
  `CREATE INDEX IF NOT EXISTS "idx_lesson_progress_lesson" ON "lesson_progress" ("lesson_id")`,
];

try {
  for (const sql of statements) {
    await db.execute(sql);
  }
  const objects = await db.execute(
    "SELECT name, type FROM sqlite_schema WHERE type IN ('table','index') AND name NOT LIKE 'sqlite_%' ORDER BY type, name",
  );
  console.log("Migration applied. Objects now in database:");
  for (const row of objects.rows) {
    console.log(`  - ${row.type.padEnd(6)} ${row.name}`);
  }
} catch (error) {
  console.error("Migration failed:", error);
  process.exit(1);
}
