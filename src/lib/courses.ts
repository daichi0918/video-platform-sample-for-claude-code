import { randomUUID } from "node:crypto";
import type { Row } from "@libsql/client";
import { getDb } from "@/lib/db";

/**
 * Data-access + validation layer for the course content model
 * (course -> section -> lesson). All functions here run on the server only.
 *
 * Booleans are stored as INTEGER 0/1 and dates as ISO TEXT, matching the schema
 * created in scripts/migrate.mjs.
 */

export interface Course {
  id: string;
  title: string;
  description: string;
  /** JPY, integer. */
  price: number;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Section {
  id: string;
  courseId: string;
  title: string;
  position: number;
}

export interface Lesson {
  id: string;
  sectionId: string;
  title: string;
  position: number;
  isFreePreview: boolean;
  bunnyVideoGuid: string | null;
  bunnyLibraryId: string | null;
  /** bunny.net numeric transcode status (0..8), or null if no video yet. */
  videoStatus: number | null;
  /** Video length in seconds, or null. */
  videoLength: number | null;
}

export interface SectionWithLessons extends Section {
  lessons: Lesson[];
}

export interface CourseWithContent extends Course {
  sections: SectionWithLessons[];
}

// ---------- row mappers ----------

function str(value: unknown): string {
  return value == null ? "" : String(value);
}

function num(value: unknown): number {
  if (value == null) return 0;
  return typeof value === "bigint" ? Number(value) : Number(value);
}

function numOrNull(value: unknown): number | null {
  if (value == null) return null;
  return typeof value === "bigint" ? Number(value) : Number(value);
}

function strOrNull(value: unknown): string | null {
  return value == null ? null : String(value);
}

function mapCourse(row: Row): Course {
  return {
    id: str(row.id),
    title: str(row.title),
    description: str(row.description),
    price: num(row.price),
    published: num(row.published) === 1,
    createdAt: str(row.created_at),
    updatedAt: str(row.updated_at),
  };
}

function mapSection(row: Row): Section {
  return {
    id: str(row.id),
    courseId: str(row.course_id),
    title: str(row.title),
    position: num(row.position),
  };
}

function mapLesson(row: Row): Lesson {
  return {
    id: str(row.id),
    sectionId: str(row.section_id),
    title: str(row.title),
    position: num(row.position),
    isFreePreview: num(row.is_free_preview) === 1,
    bunnyVideoGuid: strOrNull(row.bunny_video_guid),
    bunnyLibraryId: strOrNull(row.bunny_library_id),
    videoStatus: numOrNull(row.video_status),
    videoLength: numOrNull(row.video_length),
  };
}

// ---------- validation ----------

export interface CourseFieldErrors {
  title?: string;
  price?: string;
  description?: string;
}

export interface ValidatedCourse {
  title: string;
  description: string;
  price: number;
  published: boolean;
}

/**
 * Server-side validation for course create/update. This is authoritative — the
 * client may add hints, but a save must never succeed with an invalid title or
 * a non-numeric price.
 */
export function validateCourseInput(raw: {
  title: unknown;
  description: unknown;
  price: unknown;
  published?: unknown;
}): { errors: CourseFieldErrors; value: ValidatedCourse | null } {
  const errors: CourseFieldErrors = {};

  const title = typeof raw.title === "string" ? raw.title.trim() : "";
  if (title.length === 0) {
    errors.title = "タイトルを入力してください。";
  } else if (title.length > 200) {
    errors.title = "タイトルは200文字以内で入力してください。";
  }

  const description =
    typeof raw.description === "string" ? raw.description.trim() : "";
  if (description.length > 5000) {
    errors.description = "説明は5000文字以内で入力してください。";
  }

  const priceRaw = typeof raw.price === "string" ? raw.price.trim() : "";
  let price = 0;
  if (priceRaw.length === 0) {
    errors.price = "価格を入力してください。";
  } else if (!/^\d+$/.test(priceRaw)) {
    errors.price = "価格は0以上の半角数字（整数）で入力してください。";
  } else {
    price = Number.parseInt(priceRaw, 10);
    if (!Number.isSafeInteger(price) || price < 0) {
      errors.price = "価格は0以上の整数で入力してください。";
    }
  }

  const published = raw.published === "on" || raw.published === true;

  if (Object.keys(errors).length > 0) {
    return { errors, value: null };
  }

  return { errors, value: { title, description, price, published } };
}

// ---------- course queries ----------

export async function listCourses(): Promise<Course[]> {
  const db = getDb();
  const res = await db.execute(
    `SELECT * FROM "course" ORDER BY "created_at" DESC`,
  );
  return res.rows.map(mapCourse);
}

export async function listPublishedCourses(): Promise<Course[]> {
  const db = getDb();
  const res = await db.execute(
    `SELECT * FROM "course" WHERE "published" = 1 ORDER BY "created_at" DESC`,
  );
  return res.rows.map(mapCourse);
}

export async function getCourse(id: string): Promise<Course | null> {
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM "course" WHERE "id" = ?`,
    args: [id],
  });
  return res.rows.length ? mapCourse(res.rows[0]) : null;
}

export async function createCourse(input: ValidatedCourse): Promise<string> {
  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  await db.execute({
    sql: `INSERT INTO "course"
            ("id","title","description","price","published","created_at","updated_at")
          VALUES (?,?,?,?,?,?,?)`,
    args: [
      id,
      input.title,
      input.description,
      input.price,
      input.published ? 1 : 0,
      now,
      now,
    ],
  });
  return id;
}

export async function updateCourse(
  id: string,
  input: ValidatedCourse,
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `UPDATE "course"
            SET "title" = ?, "description" = ?, "price" = ?, "published" = ?, "updated_at" = ?
          WHERE "id" = ?`,
    args: [
      input.title,
      input.description,
      input.price,
      input.published ? 1 : 0,
      now,
      id,
    ],
  });
}

export async function setCoursePublished(
  id: string,
  published: boolean,
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `UPDATE "course" SET "published" = ?, "updated_at" = ? WHERE "id" = ?`,
    args: [published ? 1 : 0, now, id],
  });
}

export async function deleteCourse(id: string): Promise<void> {
  const db = getDb();
  // Explicit cascade so deletion is correct even if FK enforcement is off on a
  // given connection: lessons -> sections -> course.
  await db.execute({
    sql: `DELETE FROM "lesson" WHERE "section_id" IN
            (SELECT "id" FROM "section" WHERE "course_id" = ?)`,
    args: [id],
  });
  await db.execute({
    sql: `DELETE FROM "section" WHERE "course_id" = ?`,
    args: [id],
  });
  await db.execute({ sql: `DELETE FROM "course" WHERE "id" = ?`, args: [id] });
}

// ---------- section queries ----------

export async function listSections(courseId: string): Promise<Section[]> {
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM "section" WHERE "course_id" = ? ORDER BY "position" ASC`,
    args: [courseId],
  });
  return res.rows.map(mapSection);
}

export async function getSection(id: string): Promise<Section | null> {
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM "section" WHERE "id" = ?`,
    args: [id],
  });
  return res.rows.length ? mapSection(res.rows[0]) : null;
}

export async function addSection(
  courseId: string,
  title: string,
): Promise<string> {
  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  const posRes = await db.execute({
    sql: `SELECT COALESCE(MAX("position"), -1) + 1 AS "next" FROM "section" WHERE "course_id" = ?`,
    args: [courseId],
  });
  const position = num(posRes.rows[0]?.next);
  await db.execute({
    sql: `INSERT INTO "section" ("id","course_id","title","position","created_at","updated_at")
          VALUES (?,?,?,?,?,?)`,
    args: [id, courseId, title, position, now, now],
  });
  return id;
}

export async function updateSectionTitle(
  id: string,
  title: string,
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `UPDATE "section" SET "title" = ?, "updated_at" = ? WHERE "id" = ?`,
    args: [title, now, id],
  });
}

export async function deleteSection(id: string): Promise<void> {
  const db = getDb();
  await db.execute({
    sql: `DELETE FROM "lesson" WHERE "section_id" = ?`,
    args: [id],
  });
  await db.execute({ sql: `DELETE FROM "section" WHERE "id" = ?`, args: [id] });
}

/**
 * Moves a section one step up ("up") or down ("down") within its course by
 * swapping `position` with the adjacent sibling. No-op at a boundary.
 */
export async function moveSection(
  id: string,
  direction: "up" | "down",
): Promise<void> {
  const section = await getSection(id);
  if (!section) return;
  const siblings = await listSections(section.courseId);
  const index = siblings.findIndex((s) => s.id === id);
  if (index === -1) return;
  const swapIndex = direction === "up" ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= siblings.length) return;
  await swapPositions("section", section, siblings[swapIndex]);
}

// ---------- lesson queries ----------

export async function listLessons(sectionId: string): Promise<Lesson[]> {
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM "lesson" WHERE "section_id" = ? ORDER BY "position" ASC`,
    args: [sectionId],
  });
  return res.rows.map(mapLesson);
}

export async function getLesson(id: string): Promise<Lesson | null> {
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT * FROM "lesson" WHERE "id" = ?`,
    args: [id],
  });
  return res.rows.length ? mapLesson(res.rows[0]) : null;
}

/**
 * Resolves the owning course id for a lesson (lesson -> section -> course), or
 * null if the lesson does not exist. Used by the access-control layer to check
 * the viewer's entitlement before issuing a signed URL or saving progress.
 */
export async function getLessonCourseId(
  lessonId: string,
): Promise<string | null> {
  const db = getDb();
  const res = await db.execute({
    sql: `SELECT s."course_id" AS "course_id"
            FROM "lesson" l
            JOIN "section" s ON s."id" = l."section_id"
          WHERE l."id" = ?`,
    args: [lessonId],
  });
  return res.rows.length ? strOrNull(res.rows[0].course_id) : null;
}

export async function addLesson(
  sectionId: string,
  title: string,
): Promise<string> {
  const db = getDb();
  const id = randomUUID();
  const now = new Date().toISOString();
  const posRes = await db.execute({
    sql: `SELECT COALESCE(MAX("position"), -1) + 1 AS "next" FROM "lesson" WHERE "section_id" = ?`,
    args: [sectionId],
  });
  const position = num(posRes.rows[0]?.next);
  await db.execute({
    sql: `INSERT INTO "lesson"
            ("id","section_id","title","position","is_free_preview","created_at","updated_at")
          VALUES (?,?,?,?,?,?,?)`,
    args: [id, sectionId, title, position, 0, now, now],
  });
  return id;
}

export async function updateLessonTitle(
  id: string,
  title: string,
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `UPDATE "lesson" SET "title" = ?, "updated_at" = ? WHERE "id" = ?`,
    args: [title, now, id],
  });
}

export async function deleteLesson(id: string): Promise<void> {
  const db = getDb();
  await db.execute({ sql: `DELETE FROM "lesson" WHERE "id" = ?`, args: [id] });
}

export async function setLessonFreePreview(
  id: string,
  isFreePreview: boolean,
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `UPDATE "lesson" SET "is_free_preview" = ?, "updated_at" = ? WHERE "id" = ?`,
    args: [isFreePreview ? 1 : 0, now, id],
  });
}

export async function moveLesson(
  id: string,
  direction: "up" | "down",
): Promise<void> {
  const lesson = await getLesson(id);
  if (!lesson) return;
  const siblings = await listLessons(lesson.sectionId);
  const index = siblings.findIndex((l) => l.id === id);
  if (index === -1) return;
  const swapIndex = direction === "up" ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= siblings.length) return;
  await swapPositions("lesson", lesson, siblings[swapIndex]);
}

/**
 * Persists the bunny.net video reference on a lesson after a successful upload.
 */
export async function attachLessonVideo(
  lessonId: string,
  video: {
    guid: string;
    libraryId: string;
    status: number | null;
    length: number | null;
  },
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `UPDATE "lesson"
            SET "bunny_video_guid" = ?, "bunny_library_id" = ?,
                "video_status" = ?, "video_length" = ?, "updated_at" = ?
          WHERE "id" = ?`,
    args: [
      video.guid,
      video.libraryId,
      video.status,
      video.length,
      now,
      lessonId,
    ],
  });
}

export async function updateLessonVideoStatus(
  lessonId: string,
  status: number | null,
  length: number | null,
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.execute({
    sql: `UPDATE "lesson" SET "video_status" = ?, "video_length" = ?, "updated_at" = ? WHERE "id" = ?`,
    args: [status, length, now, lessonId],
  });
}

// ---------- composite read ----------

/**
 * Loads a course with all of its sections and their lessons, ordered by
 * `position`, in a small fixed number of queries.
 */
export async function getCourseWithContent(
  courseId: string,
): Promise<CourseWithContent | null> {
  const course = await getCourse(courseId);
  if (!course) return null;

  const db = getDb();
  const sectionRes = await db.execute({
    sql: `SELECT * FROM "section" WHERE "course_id" = ? ORDER BY "position" ASC`,
    args: [courseId],
  });
  const sections = sectionRes.rows.map(mapSection);

  const lessonRes = await db.execute({
    sql: `SELECT l.* FROM "lesson" l
            JOIN "section" s ON s."id" = l."section_id"
          WHERE s."course_id" = ?
          ORDER BY l."position" ASC`,
    args: [courseId],
  });
  const lessons = lessonRes.rows.map(mapLesson);

  const bySection = new Map<string, Lesson[]>();
  for (const lesson of lessons) {
    const list = bySection.get(lesson.sectionId) ?? [];
    list.push(lesson);
    bySection.set(lesson.sectionId, list);
  }

  return {
    ...course,
    sections: sections.map((s) => ({
      ...s,
      lessons: bySection.get(s.id) ?? [],
    })),
  };
}

// ---------- helpers ----------

async function swapPositions(
  table: "section" | "lesson",
  a: { id: string; position: number },
  b: { id: string; position: number },
): Promise<void> {
  const db = getDb();
  const now = new Date().toISOString();
  await db.batch([
    {
      sql: `UPDATE "${table}" SET "position" = ?, "updated_at" = ? WHERE "id" = ?`,
      args: [b.position, now, a.id],
    },
    {
      sql: `UPDATE "${table}" SET "position" = ?, "updated_at" = ? WHERE "id" = ?`,
      args: [a.position, now, b.id],
    },
  ]);
}
