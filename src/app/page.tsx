import Link from "next/link";
import { getCurrentUser } from "@/lib/session";
import { LoginButton } from "@/components/LoginButton";

/**
 * Top page. Publicly viewable (no login required). It reflects auth state so a
 * visitor can see whether they are signed in, but the primary auth controls live
 * in the header.
 */
export default async function HomePage() {
  const user = await getCurrentUser();

  return (
    <section className="hero">
      <div className="container hero__grid">
        <div className="hero__body">
          <p className="eyebrow eyebrow--brand">買い切り / 恒久視聴</p>
          <h1 className="hero__title">買い切りで、ずっと学べる動画講座。</h1>
          <p className="hero__lead">
            一度購入すれば恒久的に視聴できる動画講座プラットフォームです。まずは無料プレビューで内容を確認できます。
          </p>

          <div className="hero__cta">
            <Link
              href="/courses"
              className="button button--primary"
              data-testid="hero-catalog-link"
            >
              講座一覧を見る
            </Link>
          </div>

          {user ? (
            <div className="access-panel">
              <div className="access-panel__head">
                <span className="access-panel__label">アカウント</span>
                <span
                  className={`role-chip${
                    user.role === "admin" ? " role-chip--admin" : ""
                  }`}
                >
                  {user.role}
                </span>
              </div>
              <div className="access-panel__body">
                <h2>ようこそ、{user.name ?? user.email} さん</h2>
                <p className="muted">
                  現在ログイン中です（ロール: <strong>{user.role}</strong>）。
                  {user.role === "admin"
                    ? " ヘッダーの「管理画面」から講座を管理できます。"
                    : " 講座の閲覧・購入ができます。"}
                </p>
              </div>
            </div>
          ) : (
            <div className="access-panel">
              <div className="access-panel__head">
                <span className="access-panel__label">はじめる</span>
              </div>
              <div className="access-panel__body">
                <h2>学習を始めましょう</h2>
                <p className="muted">
                  Google アカウントでログインして、学習を始めましょう。
                </p>
                <div className="access-panel__cta">
                  <LoginButton
                    callbackURL="/"
                    label="Google でログイン"
                    variant="secondary"
                    showGoogleIcon
                    block
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <aside className="hero__visual" aria-hidden="true">
          <div className="player">
            <div className="player__screen">
              <span className="player__badge">無料プレビュー</span>
              <span className="player__play" />
            </div>
            <div className="player__bar">
              <span className="player__time">00:00</span>
              <span className="player__track">
                <span className="player__progress" />
              </span>
              <span className="player__time">12:40</span>
            </div>
          </div>
        </aside>
      </div>
    </section>
  );
}
