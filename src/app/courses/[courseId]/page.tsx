import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCourseWithContent, type Lesson } from "@/lib/courses";
import { getCurrentUser } from "@/lib/session";
import { canViewLesson, hasPurchasedCourse } from "@/lib/entitlements";
import { buildPlayback, describeBunnyStatus } from "@/lib/bunny";
import { excerpt, formatPriceJPY } from "@/lib/format";
import { startCheckout } from "./actions";

/**
 * Public course detail page. Viewable by anyone (not under /admin).
 *
 * Shows the course description, price, a "購入する" button, and the full
 * curriculum (sections -> lessons). Each lesson is marked as a free preview
 * ("無料") or locked ("🔒 有料"). The player area on the left shows the currently
 * selected lesson:
 *
 *   - free preview / purchased lesson with a playable bunny.net video -> iframe
 *   - free preview / purchased lesson without a playable video yet -> a graceful
 *     "プレビュー準備中" panel (bunny.net not configured in this environment)
 *   - locked (paid, not purchased) lesson -> a lock panel + purchase prompt; the
 *     video is never rendered and no embed URL is ever emitted for it.
 *
 * Purchase is a placeholder link in Sprint 3 — real Stripe Checkout lands in
 * Sprint 4. Nothing here fakes a purchased state (see lib/entitlements).
 *
 * The selected lesson is driven by the `?lesson=<id>` query param so the whole
 * page stays server-rendered and works without client JS.
 */
export const dynamic = "force-dynamic";

interface LessonView {
  id: string;
  title: string;
  index: string;
  sectionTitle: string;
  isFreePreview: boolean;
  accessible: boolean;
  embedUrl: string | null;
  status: "ready" | "preparing" | "locked";
}

interface SectionView {
  id: string;
  title: string;
  index: number;
  lessons: LessonView[];
}

/**
 * Builds the public iframe embed URL for a lesson, but ONLY when the visitor is
 * allowed to view it and the video has finished transcoding. Locked lessons and
 * not-yet-ready videos get `null` — an embed URL is never leaked for content the
 * visitor cannot access.
 */
function resolveEmbedUrl(lesson: Lesson, accessible: boolean): string | null {
  if (!accessible) return null;
  if (!lesson.bunnyVideoGuid || !lesson.bunnyLibraryId) return null;
  if (!describeBunnyStatus(lesson.videoStatus).playable) return null;
  return buildPlayback(lesson.bunnyLibraryId, lesson.bunnyVideoGuid).iframeUrl;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ courseId: string }>;
}): Promise<Metadata> {
  const { courseId } = await params;
  const course = await getCourseWithContent(courseId);
  if (!course || !course.published) {
    return { title: "講座が見つかりません | 動画講座プラットフォーム" };
  }
  return {
    title: `${course.title} | 動画講座プラットフォーム`,
    description: course.description
      ? excerpt(course.description, 150)
      : undefined,
  };
}

export default async function CourseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { courseId } = await params;
  const sp = await searchParams;
  const requestedLessonId = typeof sp.lesson === "string" ? sp.lesson : null;
  const purchaseCanceled = sp.canceled === "1";

  const course = await getCourseWithContent(courseId);

  // Only PUBLISHED courses are public. Missing or unpublished (draft) courses
  // 404 for everyone on this route — the admin editor is the only place a draft
  // can be viewed.
  if (!course || !course.published) {
    notFound();
  }

  const user = await getCurrentUser();
  // Sprint 3: always false (honest stub). Sprint 4 wires the real entitlement.
  const purchased = await hasPurchasedCourse(user?.id ?? null, course.id);

  // Flatten sections -> lessons into view models, computing access + playback.
  const sections: SectionView[] = course.sections.map((section, sIndex) => ({
    id: section.id,
    title: section.title,
    index: sIndex + 1,
    lessons: section.lessons.map((lesson, lIndex) => {
      const accessible = canViewLesson(lesson, purchased);
      const embedUrl = resolveEmbedUrl(lesson, accessible);
      const status: LessonView["status"] = !accessible
        ? "locked"
        : embedUrl
          ? "ready"
          : "preparing";
      return {
        id: lesson.id,
        title: lesson.title,
        index: `${sIndex + 1}.${lIndex + 1}`,
        sectionTitle: section.title,
        isFreePreview: lesson.isFreePreview,
        accessible,
        embedUrl,
        status,
      };
    }),
  }));

  const allLessons = sections.flatMap((s) => s.lessons);
  const lessonCount = allLessons.length;
  const freeCount = allLessons.filter((l) => l.isFreePreview).length;

  // Pick the lesson to show in the player:
  //   1. the explicitly requested lesson (?lesson=), if it exists
  //   2. otherwise the first playable free preview
  //   3. otherwise the first accessible lesson (e.g. a preview still processing)
  //   4. otherwise the first lesson (will render locked -> purchase prompt)
  const selected: LessonView | null =
    (requestedLessonId &&
      allLessons.find((l) => l.id === requestedLessonId)) ||
    allLessons.find((l) => l.status === "ready") ||
    allLessons.find((l) => l.accessible) ||
    allLessons[0] ||
    null;

  const priceLabel = formatPriceJPY(course.price);
  // Where "視聴する" jumps to once the course is owned: the protected learn
  // screen, opened on the first lesson if any.
  const firstLessonHref = allLessons[0]
    ? `/courses/${course.id}/learn?lesson=${allLessons[0].id}`
    : `/courses/${course.id}/learn`;

  return (
    <div className="container page">
      <nav className="breadcrumbs mono" aria-label="パンくず">
        <Link href="/courses">講座カタログ</Link>
        <span aria-hidden="true">/</span>
        <span>{course.title}</span>
      </nav>

      <header className="course-detail__masthead">
        <div className="course-detail__headings">
          <p className="eyebrow eyebrow--brand">動画講座</p>
          <h1 className="course-detail__title">{course.title}</h1>
          <p className="course-detail__facts mono muted">
            {sections.length} セクション ・ {lessonCount} レッスン
            {freeCount > 0 ? ` ・ 無料プレビュー ${freeCount} 本` : ""}
          </p>
        </div>

        <div className="course-detail__buybox" data-testid="course-buybox">
          <p className="price-tag" data-testid="course-price">
            {priceLabel}
          </p>
          {purchaseCanceled && !purchased ? (
            <p
              className="course-detail__cancel-note muted"
              role="status"
              data-testid="purchase-canceled-note"
            >
              決済をキャンセルしました。ご購入は完了していません。
            </p>
          ) : null}
          {purchased ? (
            <>
              <p
                className="course-detail__owned mono"
                data-testid="course-owned-badge"
              >
                購入済み
              </p>
              <Link
                href={firstLessonHref}
                className="button button--primary button--block"
                data-testid="course-view-button"
              >
                視聴する
              </Link>
            </>
          ) : (
            <form action={startCheckout}>
              <input type="hidden" name="courseId" value={course.id} />
              <button
                type="submit"
                className="button button--primary button--block"
                data-testid="course-purchase-button"
              >
                購入する
              </button>
            </form>
          )}
          <p className="course-detail__buynote muted">
            買い切り・恒久視聴。まずは無料プレビューで確認できます。
          </p>
        </div>
      </header>

      {course.description ? (
        <p className="course-detail__desc">{course.description}</p>
      ) : (
        <p className="course-detail__desc muted">
          この講座の説明はまだ登録されていません。
        </p>
      )}

      <div className="course-detail__layout">
        {/* ---------- Player ---------- */}
        <section className="lesson-player" aria-label="レッスンプレビュー">
          {selected ? (
            <>
              <h2 className="lesson-player__title" data-testid="player-title">
                {selected.index} {selected.title}
              </h2>

              {selected.status === "ready" && selected.embedUrl ? (
                <div className="video-embed" data-testid="player-video">
                  <iframe
                    src={selected.embedUrl}
                    title={`${selected.title} の動画`}
                    loading="lazy"
                    allow="accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                  />
                </div>
              ) : selected.status === "preparing" ? (
                <div
                  className="lesson-state lesson-state--preview"
                  data-testid="player-preview-pending"
                >
                  {/* Only free previews carry the "無料プレビュー" badge. A paid
                      lesson the visitor already owns must NOT be mislabeled as a
                      free preview — it is simply awaiting its video. */}
                  {selected.isFreePreview ? (
                    <>
                      <span className="lesson-state__badge preview-chip preview-chip--on">
                        無料プレビュー
                      </span>
                      <p className="lesson-state__title">プレビュー準備中</p>
                      <p className="muted">
                        このレッスンは無料で視聴できますが、動画がまだアップロードされていません（この環境では bunny.net が未設定です）。動画が用意されるとここで再生できます。
                      </p>
                    </>
                  ) : (
                    <>
                      <span className="lesson-state__badge mono">動画準備中</span>
                      <p className="lesson-state__title">動画準備中</p>
                      <p className="muted">
                        このレッスンの動画はまだアップロードされていません（この環境では bunny.net が未設定です）。動画が用意されると、受講画面で再生できます。
                      </p>
                    </>
                  )}
                </div>
              ) : (
                <div
                  className="lesson-state lesson-state--locked"
                  data-testid="player-locked"
                >
                  <span className="lesson-state__lock" aria-hidden="true">
                    🔒
                  </span>
                  <p className="lesson-state__title">このレッスンは有料です</p>
                  <p className="muted">
                    このレッスンは無料プレビュー対象ではありません。講座を購入すると視聴できます。
                  </p>
                  <p className="price-tag price-tag--sm">{priceLabel}</p>
                  <form action={startCheckout}>
                    <input type="hidden" name="courseId" value={course.id} />
                    <button
                      type="submit"
                      className="button button--primary"
                      data-testid="player-purchase-button"
                    >
                      購入して視聴する
                    </button>
                  </form>
                </div>
              )}
            </>
          ) : (
            <div className="empty-state" data-testid="course-no-lessons">
              <p className="empty-state__title">レッスンがありません</p>
              <p className="muted">
                この講座にはまだレッスンが登録されていません。
              </p>
            </div>
          )}
        </section>

        {/* ---------- Curriculum (目次) ---------- */}
        <aside className="curriculum" aria-label="カリキュラム">
          <div className="curriculum__head">
            <h2 className="curriculum__title">カリキュラム</h2>
            <span className="mono muted">{lessonCount} レッスン</span>
          </div>

          {sections.length === 0 ? (
            <p className="muted curriculum__empty">
              カリキュラムはまだ登録されていません。
            </p>
          ) : (
            <ol className="curriculum__sections" data-testid="curriculum">
              {sections.map((section) => (
                <li key={section.id} className="curriculum__section">
                  <p className="curriculum__section-title">
                    <span className="curriculum__section-index mono">
                      {String(section.index).padStart(2, "0")}
                    </span>
                    {section.title}
                  </p>

                  {section.lessons.length === 0 ? (
                    <p className="muted curriculum__section-empty">
                      レッスンがありません。
                    </p>
                  ) : (
                    <ol className="curriculum__lessons">
                      {section.lessons.map((lesson) => {
                        const isActive = selected?.id === lesson.id;
                        return (
                          <li key={lesson.id}>
                            <Link
                              href={`/courses/${course.id}?lesson=${lesson.id}`}
                              scroll={false}
                              className={`curriculum__lesson${
                                isActive ? " curriculum__lesson--active" : ""
                              }`}
                              aria-current={isActive ? "true" : undefined}
                              data-testid={`curriculum-lesson-${lesson.id}`}
                            >
                              <span className="curriculum__lesson-index mono">
                                {lesson.index}
                              </span>
                              <span className="curriculum__lesson-title">
                                {lesson.title}
                              </span>
                              {lesson.isFreePreview ? (
                                <span
                                  className="preview-chip preview-chip--on curriculum__lesson-flag"
                                  data-testid={`lesson-free-badge-${lesson.id}`}
                                >
                                  無料
                                </span>
                              ) : (
                                <span
                                  className="lock-chip curriculum__lesson-flag"
                                  data-testid={`lesson-lock-badge-${lesson.id}`}
                                >
                                  <span aria-hidden="true">🔒</span>
                                  <span className="sr-only">ロック中</span>
                                  有料
                                </span>
                              )}
                            </Link>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </li>
              ))}
            </ol>
          )}
        </aside>
      </div>
    </div>
  );
}
