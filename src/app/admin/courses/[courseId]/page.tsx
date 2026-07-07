import Link from "next/link";
import { notFound } from "next/navigation";
import { CourseForm } from "@/components/admin/CourseForm";
import { InlineTextForm } from "@/components/admin/InlineTextForm";
import { VideoUpload } from "@/components/admin/VideoUpload";
import { getCourseWithContent } from "@/lib/courses";
import { describeBunnyStatus, isBunnyConfigured } from "@/lib/bunny";
import {
  addLessonAction,
  addSectionAction,
  deleteCourseAction,
  deleteLessonAction,
  deleteSectionAction,
  moveLessonAction,
  moveSectionAction,
  renameLessonAction,
  renameSectionAction,
  toggleCoursePublishAction,
  toggleLessonFreePreviewAction,
  updateCourseAction,
} from "../actions";

/**
 * Per-course editor. Single screen that manages everything for one course:
 *
 *  - course details (title / description / price / published) via CourseForm
 *  - a quick publish toggle + delete
 *  - sections: add, rename, reorder (up/down), delete
 *  - lessons: add, rename, reorder (up/down), delete, free-preview toggle
 *  - per-lesson video upload + preview (bunny.net)
 *
 * All ordering changes persist `position` through moveSection/moveLesson, so the
 * order is stable across reloads.
 */
export const dynamic = "force-dynamic";

export default async function CourseEditorPage({
  params,
}: {
  params: Promise<{ courseId: string }>;
}) {
  const { courseId } = await params;
  const course = await getCourseWithContent(courseId);
  if (!course) {
    notFound();
  }

  const bunnyConfigured = isBunnyConfigured();

  return (
    <div className="container page">
      <nav className="breadcrumbs mono" aria-label="パンくず">
        <Link href="/admin/courses">コース一覧</Link>
        <span aria-hidden="true">/</span>
        <span>{course.title}</span>
      </nav>

      <header className="admin-masthead admin-masthead--row">
        <div>
          <p className="eyebrow eyebrow--brand">コース編集</p>
          <h1>{course.title}</h1>
          <div className="admin-meta admin-meta--inline">
            <span
              className={`status-chip status-chip--${
                course.published ? "published" : "draft"
              }`}
              data-testid="course-status"
            >
              {course.published ? "公開中" : "非公開"}
            </span>
            <span className="mono muted">
              {course.price === 0
                ? "無料"
                : `¥${course.price.toLocaleString("ja-JP")}`}
            </span>
          </div>
        </div>

        <div className="admin-masthead__actions">
          <form action={toggleCoursePublishAction}>
            <input type="hidden" name="courseId" value={course.id} />
            <input
              type="hidden"
              name="publish"
              value={course.published ? "false" : "true"}
            />
            <button
              type="submit"
              className="button button--secondary button--sm"
              data-testid="course-toggle-publish"
            >
              {course.published ? "非公開にする" : "公開する"}
            </button>
          </form>
          <form action={deleteCourseAction}>
            <input type="hidden" name="courseId" value={course.id} />
            <button
              type="submit"
              className="button button--danger button--sm"
              data-testid="course-delete"
            >
              コースを削除
            </button>
          </form>
        </div>
      </header>

      <div className="editor-grid">
        {/* ---------- Course details ---------- */}
        <section className="panel">
          <h2 className="panel__title">コース情報</h2>
          <CourseForm
            mode="edit"
            action={updateCourseAction}
            courseId={course.id}
            initial={{
              title: course.title,
              description: course.description,
              price: String(course.price),
              published: course.published,
            }}
          />
        </section>

        {/* ---------- Sections & lessons ---------- */}
        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">カリキュラム</h2>
            <span className="mono muted">
              {course.sections.length} セクション
            </span>
          </div>

          <div className="add-row">
            <InlineTextForm
              action={addSectionAction}
              hidden={{ courseId: course.id }}
              placeholder="新しいセクション名"
              submitLabel="セクション追加"
              resetOnSuccess
              ariaLabel="新しいセクション名"
            />
          </div>

          {course.sections.length === 0 ? (
            <p className="muted section-empty">
              セクションがありません。上のフォームから追加してください。
            </p>
          ) : (
            <ol className="section-list" data-testid="section-list">
              {course.sections.map((section, sIndex) => (
                <li
                  key={section.id}
                  className="section-card"
                  data-testid={`section-${section.id}`}
                >
                  <div className="section-card__head">
                    <span className="section-card__index mono">
                      {String(sIndex + 1).padStart(2, "0")}
                    </span>
                    <div className="section-card__rename">
                      <InlineTextForm
                        action={renameSectionAction}
                        hidden={{ courseId: course.id, sectionId: section.id }}
                        defaultValue={section.title}
                        submitLabel="名称を保存"
                        ariaLabel="セクション名"
                      />
                    </div>
                    <div className="reorder">
                      <form action={moveSectionAction}>
                        <input type="hidden" name="courseId" value={course.id} />
                        <input
                          type="hidden"
                          name="sectionId"
                          value={section.id}
                        />
                        <input type="hidden" name="direction" value="up" />
                        <button
                          type="submit"
                          className="icon-button"
                          aria-label="セクションを上へ"
                          disabled={sIndex === 0}
                          data-testid={`section-up-${section.id}`}
                        >
                          ↑
                        </button>
                      </form>
                      <form action={moveSectionAction}>
                        <input type="hidden" name="courseId" value={course.id} />
                        <input
                          type="hidden"
                          name="sectionId"
                          value={section.id}
                        />
                        <input type="hidden" name="direction" value="down" />
                        <button
                          type="submit"
                          className="icon-button"
                          aria-label="セクションを下へ"
                          disabled={sIndex === course.sections.length - 1}
                          data-testid={`section-down-${section.id}`}
                        >
                          ↓
                        </button>
                      </form>
                      <form action={deleteSectionAction}>
                        <input type="hidden" name="courseId" value={course.id} />
                        <input
                          type="hidden"
                          name="sectionId"
                          value={section.id}
                        />
                        <button
                          type="submit"
                          className="icon-button icon-button--danger"
                          aria-label="セクションを削除"
                          data-testid={`section-delete-${section.id}`}
                        >
                          ✕
                        </button>
                      </form>
                    </div>
                  </div>

                  {/* lessons within the section */}
                  {section.lessons.length === 0 ? (
                    <p className="muted lesson-empty">
                      レッスンがありません。
                    </p>
                  ) : (
                    <ol className="lesson-list" data-testid={`lesson-list-${section.id}`}>
                      {section.lessons.map((lesson, lIndex) => {
                        const status = describeBunnyStatus(lesson.videoStatus);
                        return (
                          <li
                            key={lesson.id}
                            className="lesson-card"
                            data-testid={`lesson-${lesson.id}`}
                          >
                            <div className="lesson-card__head">
                              <span className="lesson-card__index mono">
                                {sIndex + 1}.{lIndex + 1}
                              </span>
                              <div className="lesson-card__rename">
                                <InlineTextForm
                                  action={renameLessonAction}
                                  hidden={{
                                    courseId: course.id,
                                    lessonId: lesson.id,
                                  }}
                                  defaultValue={lesson.title}
                                  submitLabel="タイトル保存"
                                  ariaLabel="レッスンタイトル"
                                />
                              </div>
                              <div className="reorder">
                                <form action={moveLessonAction}>
                                  <input
                                    type="hidden"
                                    name="courseId"
                                    value={course.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="lessonId"
                                    value={lesson.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="direction"
                                    value="up"
                                  />
                                  <button
                                    type="submit"
                                    className="icon-button"
                                    aria-label="レッスンを上へ"
                                    disabled={lIndex === 0}
                                    data-testid={`lesson-up-${lesson.id}`}
                                  >
                                    ↑
                                  </button>
                                </form>
                                <form action={moveLessonAction}>
                                  <input
                                    type="hidden"
                                    name="courseId"
                                    value={course.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="lessonId"
                                    value={lesson.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="direction"
                                    value="down"
                                  />
                                  <button
                                    type="submit"
                                    className="icon-button"
                                    aria-label="レッスンを下へ"
                                    disabled={
                                      lIndex === section.lessons.length - 1
                                    }
                                    data-testid={`lesson-down-${lesson.id}`}
                                  >
                                    ↓
                                  </button>
                                </form>
                                <form action={deleteLessonAction}>
                                  <input
                                    type="hidden"
                                    name="courseId"
                                    value={course.id}
                                  />
                                  <input
                                    type="hidden"
                                    name="lessonId"
                                    value={lesson.id}
                                  />
                                  <button
                                    type="submit"
                                    className="icon-button icon-button--danger"
                                    aria-label="レッスンを削除"
                                    data-testid={`lesson-delete-${lesson.id}`}
                                  >
                                    ✕
                                  </button>
                                </form>
                              </div>
                            </div>

                            <div className="lesson-card__meta">
                              {lesson.isFreePreview ? (
                                <span
                                  className="preview-chip preview-chip--on"
                                  data-testid={`lesson-preview-badge-${lesson.id}`}
                                >
                                  無料プレビュー
                                </span>
                              ) : (
                                <span className="preview-chip preview-chip--off">
                                  有料
                                </span>
                              )}
                              <span
                                className={`video-status video-status--${
                                  status.failed
                                    ? "error"
                                    : status.playable
                                      ? "ready"
                                      : lesson.bunnyVideoGuid
                                        ? "processing"
                                        : "empty"
                                }`}
                              >
                                {status.label}
                              </span>
                              <form action={toggleLessonFreePreviewAction}>
                                <input
                                  type="hidden"
                                  name="courseId"
                                  value={course.id}
                                />
                                <input
                                  type="hidden"
                                  name="lessonId"
                                  value={lesson.id}
                                />
                                <input
                                  type="hidden"
                                  name="free"
                                  value={lesson.isFreePreview ? "false" : "true"}
                                />
                                <button
                                  type="submit"
                                  className="button button--secondary button--sm"
                                  data-testid={`lesson-preview-toggle-${lesson.id}`}
                                >
                                  {lesson.isFreePreview
                                    ? "無料プレビューを解除"
                                    : "無料プレビューに指定"}
                                </button>
                              </form>
                            </div>

                            <VideoUpload
                              lessonId={lesson.id}
                              bunnyConfigured={bunnyConfigured}
                              initial={{
                                guid: lesson.bunnyVideoGuid,
                                libraryId: lesson.bunnyLibraryId,
                                status: lesson.videoStatus,
                                length: lesson.videoLength,
                              }}
                            />
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  <div className="add-row add-row--nested">
                    <InlineTextForm
                      action={addLessonAction}
                      hidden={{ courseId: course.id, sectionId: section.id }}
                      placeholder="新しいレッスンのタイトル"
                      submitLabel="レッスン追加"
                      resetOnSuccess
                      size="sm"
                      ariaLabel="新しいレッスンのタイトル"
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}
