import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCourseWithContent, type Lesson } from "@/lib/courses";
import { getCurrentUser } from "@/lib/session";
import { hasPurchasedCourse } from "@/lib/entitlements";
import { resolvePlaybackState } from "@/lib/playback";
import { getProgressForLessons } from "@/lib/progress";
import LessonPlayer from "@/components/LessonPlayer";

/**
 * Protected learn ("受講") screen — purchaser-only (Sprint 5).
 *
 * Access control (server-side, authoritative):
 *   1. Logged out -> redirect to /login (preserving the return path).
 *   2. Course missing -> 404.
 *   3. Logged in but NOT a purchaser -> redirect to the course detail/purchase
 *      page. Free previews live on the public detail page; this screen is for
 *      owners only, so no signed URL is ever minted for a non-owner here.
 *
 * Layout: a two-column screen — the signed-URL player on the left and the
 * section -> lesson navigation (目次) on the right. The active lesson is driven
 * by `?lesson=<id>` so switching lessons stays server-rendered; a fresh signed
 * URL is minted per request for the selected lesson only.
 */
export const dynamic = "force-dynamic";

interface LessonNav {
  id: string;
  title: string;
  index: string;
  isFreePreview: boolean;
  positionSeconds: number;
  completed: boolean;
}

interface SectionNav {
  id: string;
  title: string;
  index: number;
  lessons: LessonNav[];
}

function isMostlyComplete(position: number, length: number | null): boolean {
  if (!length || length <= 0) return false;
  // Treat "within 15s of the end" (or >=95%) as watched.
  return position >= length - 15 || position / length >= 0.95;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ courseId: string }>;
}): Promise<Metadata> {
  const { courseId } = await params;
  const course = await getCourseWithContent(courseId);
  return {
    title: course
      ? `受講中: ${course.title} | 動画講座プラットフォーム`
      : "受講画面 | 動画講座プラットフォーム",
  };
}

export default async function LearnPage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { courseId } = await params;
  const sp = await searchParams;
  const requestedLessonId = typeof sp.lesson === "string" ? sp.lesson : null;

  const learnPath = `/courses/${courseId}/learn`;

  // 1. Login gate.
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?redirect=${encodeURIComponent(learnPath)}`);
  }

  // 2. Course must exist. (Ownership survives even if later unpublished, so we do
  //    NOT gate on `published` here — the entitlement check below is the gate.)
  const course = await getCourseWithContent(courseId);
  if (!course) {
    notFound();
  }

  // 3. Purchaser-only.
  const purchased = await hasPurchasedCourse(user.id, course.id);
  if (!purchased) {
    redirect(`/courses/${course.id}`);
  }

  // Flatten sections -> lessons and load this user's progress in one query.
  const allLessons: Lesson[] = course.sections.flatMap((s) => s.lessons);
  const progress = await getProgressForLessons(
    user.id,
    allLessons.map((l) => l.id),
  );

  const sections: SectionNav[] = course.sections.map((section, sIndex) => ({
    id: section.id,
    title: section.title,
    index: sIndex + 1,
    lessons: section.lessons.map((lesson, lIndex) => {
      const positionSeconds = progress.get(lesson.id) ?? 0;
      return {
        id: lesson.id,
        title: lesson.title,
        index: `${sIndex + 1}.${lIndex + 1}`,
        isFreePreview: lesson.isFreePreview,
        positionSeconds,
        completed: isMostlyComplete(positionSeconds, lesson.videoLength),
      };
    }),
  }));

  const flatNav = sections.flatMap((s) => s.lessons);
  const lessonCount = flatNav.length;

  // Pick the active lesson: requested (if valid) else the first lesson.
  const selectedLesson: Lesson | null =
    (requestedLessonId &&
      allLessons.find((l) => l.id === requestedLessonId)) ||
    allLessons[0] ||
    null;

  const selectedNav = selectedLesson
    ? flatNav.find((l) => l.id === selectedLesson.id) ?? null
    : null;

  // Mint the signed playback for the SELECTED lesson only (server-side, after the
  // purchase check above). Never throws — resolves to a graceful state on any gap.
  const playback = selectedLesson
    ? resolvePlaybackState(selectedLesson)
    : null;
  const selectedPosition = selectedLesson
    ? progress.get(selectedLesson.id) ?? 0
    : 0;

  return (
    <div className="container page learn-page">
      <nav className="breadcrumbs mono" aria-label="パンくず">
        <Link href="/courses">講座カタログ</Link>
        <span aria-hidden="true">/</span>
        <Link href={`/courses/${course.id}`}>{course.title}</Link>
        <span aria-hidden="true">/</span>
        <span>受講</span>
      </nav>

      <header className="learn-page__masthead">
        <div>
          <p className="eyebrow eyebrow--brand">受講画面</p>
          <h1 className="learn-page__title">{course.title}</h1>
          <p className="learn-page__facts mono muted">
            {sections.length} セクション ・ {lessonCount} レッスン
          </p>
        </div>
        <Link
          href={`/courses/${course.id}`}
          className="button button--secondary button--sm"
          data-testid="learn-back-to-course"
        >
          講座ページへ戻る
        </Link>
      </header>

      <div className="learn-layout">
        {/* ---------- Player (signed URL) ---------- */}
        <section
          className="learn-player"
          aria-label="レッスンプレイヤー"
          data-testid="learn-player-region"
        >
          {selectedLesson && selectedNav && playback ? (
            <>
              <div className="learn-player__heading">
                <p className="learn-player__eyebrow mono muted">
                  {selectedNav.index}
                </p>
                <h2
                  className="learn-player__lesson-title"
                  data-testid="learn-active-title"
                >
                  {selectedNav.title}
                </h2>
              </div>

              <LessonPlayer
                key={selectedLesson.id}
                lessonId={selectedLesson.id}
                lessonTitle={selectedLesson.title}
                initialPlayback={playback}
                initialPositionSeconds={selectedPosition}
                videoLength={selectedLesson.videoLength}
              />
            </>
          ) : (
            <div className="empty-state" data-testid="learn-no-lessons">
              <p className="empty-state__title">レッスンがありません</p>
              <p className="muted">
                この講座にはまだレッスンが登録されていません。
              </p>
            </div>
          )}
        </section>

        {/* ---------- Lesson navigation (目次) ---------- */}
        <aside
          className="learn-nav"
          aria-label="レッスン一覧"
          data-testid="learn-nav"
        >
          <div className="learn-nav__head">
            <h2 className="learn-nav__title">レッスン一覧</h2>
            <span className="mono muted">{lessonCount} 本</span>
          </div>

          {sections.length === 0 ? (
            <p className="muted learn-nav__empty">
              レッスンはまだ登録されていません。
            </p>
          ) : (
            <ol className="learn-nav__sections">
              {sections.map((section) => (
                <li key={section.id} className="learn-nav__section">
                  <p className="learn-nav__section-title">
                    <span className="learn-nav__section-index mono">
                      {String(section.index).padStart(2, "0")}
                    </span>
                    {section.title}
                  </p>

                  {section.lessons.length === 0 ? (
                    <p className="muted learn-nav__section-empty">
                      レッスンがありません。
                    </p>
                  ) : (
                    <ol className="learn-nav__lessons">
                      {section.lessons.map((lesson) => {
                        const isActive = selectedLesson?.id === lesson.id;
                        return (
                          <li key={lesson.id}>
                            <Link
                              href={`${learnPath}?lesson=${lesson.id}`}
                              scroll={false}
                              className={`learn-nav__lesson${
                                isActive ? " learn-nav__lesson--active" : ""
                              }`}
                              aria-current={isActive ? "true" : undefined}
                              data-testid={`learn-lesson-${lesson.id}`}
                              data-active={isActive ? "true" : "false"}
                            >
                              <span className="learn-nav__lesson-index mono">
                                {lesson.completed ? (
                                  <span
                                    className="learn-nav__check"
                                    aria-hidden="true"
                                    title="視聴済み"
                                  >
                                    ✓
                                  </span>
                                ) : (
                                  lesson.index
                                )}
                              </span>
                              <span className="learn-nav__lesson-body">
                                <span className="learn-nav__lesson-title">
                                  {lesson.title}
                                </span>
                                {lesson.positionSeconds > 0 &&
                                !lesson.completed ? (
                                  <span
                                    className="learn-nav__resume mono"
                                    data-testid={`learn-lesson-progress-${lesson.id}`}
                                    data-position-seconds={lesson.positionSeconds}
                                  >
                                    続き
                                  </span>
                                ) : null}
                                {lesson.completed ? (
                                  <span
                                    className="learn-nav__done mono"
                                    data-testid={`learn-lesson-done-${lesson.id}`}
                                  >
                                    視聴済み
                                  </span>
                                ) : null}
                              </span>
                              {lesson.isFreePreview ? (
                                <span className="learn-nav__free mono">無料</span>
                              ) : null}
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
