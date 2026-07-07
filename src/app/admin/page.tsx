import Link from "next/link";
import { getCurrentUser } from "@/lib/session";
import { listCourses } from "@/lib/courses";

/**
 * Admin dashboard landing. Only reachable by admins — the /admin layout guard
 * guarantees `getCurrentUser()` here is a non-null admin. From here the admin
 * jumps into course/section/lesson management.
 */
export const dynamic = "force-dynamic";

export default async function AdminPage() {
  const [user, courses] = await Promise.all([getCurrentUser(), listCourses()]);
  const publishedCount = courses.filter((c) => c.published).length;

  return (
    <div className="container page">
      <header className="admin-masthead">
        <p className="eyebrow eyebrow--brand">管理画面</p>
        <h1>管理ダッシュボード</h1>
        <p className="admin-meta">
          管理者としてログイン中です（{user?.name ?? user?.email}）。ここから講座の管理を行います。
        </p>
      </header>

      <div className="admin-grid">
        <section className="admin-panel">
          <h2>コース管理</h2>
          <p className="muted">
            コースの作成・編集、セクションとレッスンの追加・並べ替え、動画のアップロード、無料プレビュー指定、公開 / 非公開の切り替えを行います。
          </p>
          <div className="admin-panel__cta">
            <Link href="/admin/courses" className="button button--primary">
              コース一覧へ
            </Link>
            <Link
              href="/admin/courses/new"
              className="button button--secondary"
            >
              新規コース作成
            </Link>
          </div>
        </section>

        <aside className="admin-panel">
          <h2>ステータス</h2>
          <dl className="stat-list">
            <div className="stat-list__row">
              <dt className="muted">登録コース数</dt>
              <dd className="mono">{courses.length}</dd>
            </div>
            <div className="stat-list__row">
              <dt className="muted">公開中</dt>
              <dd className="mono">{publishedCount}</dd>
            </div>
            <div className="stat-list__row">
              <dt className="muted">非公開（下書き）</dt>
              <dd className="mono">{courses.length - publishedCount}</dd>
            </div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
