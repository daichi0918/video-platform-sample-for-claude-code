"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getCurrentUser, isAdmin } from "@/lib/session";
import {
  addLesson,
  addSection,
  createCourse,
  deleteCourse,
  deleteLesson,
  deleteSection,
  moveLesson,
  moveSection,
  setCoursePublished,
  setLessonFreePreview,
  updateCourse,
  updateLessonTitle,
  updateSectionTitle,
  validateCourseInput,
  type CourseFieldErrors,
} from "@/lib/courses";

/**
 * Server actions for admin course/section/lesson management.
 *
 * Every mutation re-verifies the admin role (defence-in-depth): the /admin
 * layout gates page rendering, but these actions are independently-callable POST
 * endpoints, so they must not trust that gate alone.
 */
async function requireAdmin(): Promise<void> {
  const user = await getCurrentUser();
  if (!isAdmin(user)) {
    // Non-admins never legitimately reach here (the /admin layout redirects
    // them). Fail loudly rather than mutate on their behalf.
    throw new Error("この操作には管理者権限が必要です。");
  }
}

export interface CourseFormState {
  ok: boolean;
  errors: CourseFieldErrors;
  values: { title: string; description: string; price: string; published: boolean };
  message?: string;
}

export interface SimpleFormState {
  ok: boolean;
  error?: string;
}

function readCourseFields(formData: FormData) {
  return {
    title: (formData.get("title") as string) ?? "",
    description: (formData.get("description") as string) ?? "",
    price: (formData.get("price") as string) ?? "",
    published: formData.get("published"),
  };
}

// ---------- course ----------

export async function createCourseAction(
  _prev: CourseFormState,
  formData: FormData,
): Promise<CourseFormState> {
  await requireAdmin();

  const raw = readCourseFields(formData);
  const { errors, value } = validateCourseInput(raw);

  if (!value) {
    return {
      ok: false,
      errors,
      values: {
        title: raw.title,
        description: raw.description,
        price: raw.price,
        published: raw.published === "on",
      },
    };
  }

  const id = await createCourse(value);
  revalidatePath("/admin/courses");
  revalidatePath("/courses");
  redirect(`/admin/courses/${id}`);
}

export async function updateCourseAction(
  _prev: CourseFormState,
  formData: FormData,
): Promise<CourseFormState> {
  await requireAdmin();

  const id = (formData.get("courseId") as string) ?? "";
  const raw = readCourseFields(formData);
  const { errors, value } = validateCourseInput(raw);

  if (!id) {
    return {
      ok: false,
      errors: { title: "コースが見つかりませんでした。" },
      values: {
        title: raw.title,
        description: raw.description,
        price: raw.price,
        published: raw.published === "on",
      },
    };
  }

  if (!value) {
    return {
      ok: false,
      errors,
      values: {
        title: raw.title,
        description: raw.description,
        price: raw.price,
        published: raw.published === "on",
      },
    };
  }

  await updateCourse(id, value);
  revalidatePath(`/admin/courses/${id}`);
  revalidatePath("/admin/courses");
  revalidatePath("/courses");

  return {
    ok: true,
    errors: {},
    values: {
      title: value.title,
      description: value.description,
      price: String(value.price),
      published: value.published,
    },
    message: "コースを保存しました。",
  };
}

export async function toggleCoursePublishAction(
  formData: FormData,
): Promise<void> {
  await requireAdmin();
  const id = (formData.get("courseId") as string) ?? "";
  const publish = formData.get("publish") === "true";
  if (!id) return;
  await setCoursePublished(id, publish);
  revalidatePath(`/admin/courses/${id}`);
  revalidatePath("/admin/courses");
  revalidatePath("/courses");
}

export async function deleteCourseAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = (formData.get("courseId") as string) ?? "";
  if (!id) return;
  await deleteCourse(id);
  revalidatePath("/admin/courses");
  revalidatePath("/courses");
  redirect("/admin/courses");
}

// ---------- section ----------

export async function addSectionAction(
  _prev: SimpleFormState,
  formData: FormData,
): Promise<SimpleFormState> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const title = ((formData.get("title") as string) ?? "").trim();
  if (!courseId) return { ok: false, error: "コースが見つかりませんでした。" };
  if (!title) return { ok: false, error: "セクション名を入力してください。" };
  await addSection(courseId, title);
  revalidatePath(`/admin/courses/${courseId}`);
  return { ok: true };
}

export async function renameSectionAction(
  _prev: SimpleFormState,
  formData: FormData,
): Promise<SimpleFormState> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const sectionId = (formData.get("sectionId") as string) ?? "";
  const title = ((formData.get("title") as string) ?? "").trim();
  if (!sectionId) return { ok: false, error: "セクションが見つかりませんでした。" };
  if (!title) return { ok: false, error: "セクション名を入力してください。" };
  await updateSectionTitle(sectionId, title);
  revalidatePath(`/admin/courses/${courseId}`);
  return { ok: true };
}

export async function deleteSectionAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const sectionId = (formData.get("sectionId") as string) ?? "";
  if (!sectionId) return;
  await deleteSection(sectionId);
  revalidatePath(`/admin/courses/${courseId}`);
}

export async function moveSectionAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const sectionId = (formData.get("sectionId") as string) ?? "";
  const direction = formData.get("direction") === "up" ? "up" : "down";
  if (!sectionId) return;
  await moveSection(sectionId, direction);
  revalidatePath(`/admin/courses/${courseId}`);
}

// ---------- lesson ----------

export async function addLessonAction(
  _prev: SimpleFormState,
  formData: FormData,
): Promise<SimpleFormState> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const sectionId = (formData.get("sectionId") as string) ?? "";
  const title = ((formData.get("title") as string) ?? "").trim();
  if (!sectionId) return { ok: false, error: "セクションが見つかりませんでした。" };
  if (!title) return { ok: false, error: "レッスンのタイトルを入力してください。" };
  await addLesson(sectionId, title);
  revalidatePath(`/admin/courses/${courseId}`);
  return { ok: true };
}

export async function renameLessonAction(
  _prev: SimpleFormState,
  formData: FormData,
): Promise<SimpleFormState> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const lessonId = (formData.get("lessonId") as string) ?? "";
  const title = ((formData.get("title") as string) ?? "").trim();
  if (!lessonId) return { ok: false, error: "レッスンが見つかりませんでした。" };
  if (!title) return { ok: false, error: "レッスンのタイトルを入力してください。" };
  await updateLessonTitle(lessonId, title);
  revalidatePath(`/admin/courses/${courseId}`);
  return { ok: true };
}

export async function deleteLessonAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const lessonId = (formData.get("lessonId") as string) ?? "";
  if (!lessonId) return;
  await deleteLesson(lessonId);
  revalidatePath(`/admin/courses/${courseId}`);
}

export async function moveLessonAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const lessonId = (formData.get("lessonId") as string) ?? "";
  const direction = formData.get("direction") === "up" ? "up" : "down";
  if (!lessonId) return;
  await moveLesson(lessonId, direction);
  revalidatePath(`/admin/courses/${courseId}`);
}

export async function toggleLessonFreePreviewAction(
  formData: FormData,
): Promise<void> {
  await requireAdmin();
  const courseId = (formData.get("courseId") as string) ?? "";
  const lessonId = (formData.get("lessonId") as string) ?? "";
  const free = formData.get("free") === "true";
  if (!lessonId) return;
  await setLessonFreePreview(lessonId, free);
  revalidatePath(`/admin/courses/${courseId}`);
}
