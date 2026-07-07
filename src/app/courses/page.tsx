import type { Metadata } from "next";
import Link from "next/link";
import { listPublishedCourses } from "@/lib/courses";
import { excerpt, formatPriceJPY } from "@/lib/format";

/**
 * Public course catalog. Viewable by anyone — this route is NOT under /admin, so
 * the middleware auth gate never touches it.
 *
 * Only published courses are shown (`listPublishedCourses` filters at the DB),
 * so drafts / unpublished courses never leak into the catalog. When there are no
 * published courses the page renders an empty state instead of erroring.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "講座カタログ | 動画講座プラットフォーム",
  description: "公開中の動画講座の一覧。無料プレビューで内容を確認できます。",
};

export default async function CoursesPage() {
  const courses = await listPublishedCourses();

  return (
    <div className="container page">
      <header className="catalog-masthead">
        <p className="eyebrow eyebrow--brand">講座カタログ</p>
        <h1>公開中の講座</h1>
        <p className="muted catalog-masthead__lead">
          気になる講座を選んで、無料プレビューから内容を確認できます。
        </p>
      </header>

      {courses.length === 0 ? (
        <div className="empty-state" data-testid="catalog-empty">
          <p className="empty-state__title">講座がありません</p>
          <p className="muted">
            現在公開中の講座はありません。近日中に公開予定です。
          </p>
        </div>
      ) : (
        <ul className="catalog-grid" data-testid="catalog-grid">
          {courses.map((course) => (
            <li key={course.id} className="catalog-card">
              <Link
                href={`/courses/${course.id}`}
                className="catalog-card__link"
                data-testid={`catalog-card-${course.id}`}
              >
                <div className="catalog-card__thumb" aria-hidden="true">
                  <span className="catalog-card__thumb-caret" />
                </div>
                <div className="catalog-card__body">
                  <h2 className="catalog-card__title">{course.title}</h2>
                  <p className="catalog-card__desc muted">
                    {course.description
                      ? excerpt(course.description)
                      : "説明はまだ登録されていません。"}
                  </p>
                  <p
                    className="catalog-card__price mono"
                    data-testid={`catalog-price-${course.id}`}
                  >
                    {formatPriceJPY(course.price)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
