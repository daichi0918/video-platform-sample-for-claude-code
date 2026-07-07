import Link from "next/link";
import { listCourses } from "@/lib/courses";
import { toggleCoursePublishAction } from "./actions";

/**
 * Admin course list. Entry point for content management: shows every course
 * (published and draft), a quick publish/unpublish toggle, and a link into the
 * per-course editor where sections, lessons and videos are managed.
 */
export const dynamic = "force-dynamic";

function formatPrice(price: number): string {
  if (price === 0) return "無料";
  return `¥${price.toLocaleString("ja-JP")}`;
}

export default async function AdminCoursesPage() {
  const courses = await listCourses();

  return (
    <div className="container page">
      <header className="admin-masthead admin-masthead--row">
        <div>
          <p className="eyebrow eyebrow--brand">コース管理</p>
          <h1>コース一覧</h1>
          <p className="admin-meta">
            コースの作成・編集、セクション / レッスンの管理、動画のアップロードを行います。
          </p>
        </div>
        <div className="admin-masthead__actions">
          <Link href="/admin" className="button button--secondary">
            ダッシュボード
          </Link>
          <Link
            href="/admin/courses/new"
            className="button button--primary"
            data-testid="new-course-link"
          >
            新規コース作成
          </Link>
        </div>
      </header>

      {courses.length === 0 ? (
        <div className="empty-state" data-testid="courses-empty">
          <p className="empty-state__title">まだコースがありません</p>
          <p className="muted">
            「新規コース作成」から最初のコースを追加してください。
          </p>
          <Link href="/admin/courses/new" className="button button--primary">
            新規コース作成
          </Link>
        </div>
      ) : (
        <ul className="course-list" data-testid="course-list">
          {courses.map((course) => (
            <li key={course.id} className="course-list__item">
              <div className="course-list__main">
                <div className="course-list__heading">
                  <Link
                    href={`/admin/courses/${course.id}`}
                    className="course-list__title"
                  >
                    {course.title}
                  </Link>
                  <span
                    className={`status-chip status-chip--${
                      course.published ? "published" : "draft"
                    }`}
                    data-testid={`course-status-${course.id}`}
                  >
                    {course.published ? "公開中" : "非公開"}
                  </span>
                </div>
                {course.description ? (
                  <p className="course-list__desc muted">{course.description}</p>
                ) : null}
                <p className="course-list__meta mono">
                  {formatPrice(course.price)}
                </p>
              </div>

              <div className="course-list__actions">
                <Link
                  href={`/admin/courses/${course.id}`}
                  className="button button--secondary button--sm"
                  data-testid={`course-edit-${course.id}`}
                >
                  編集
                </Link>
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
                    data-testid={`course-toggle-${course.id}`}
                  >
                    {course.published ? "非公開にする" : "公開する"}
                  </button>
                </form>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
