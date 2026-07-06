import { getCurrentUser } from "@/lib/session";

/**
 * Admin dashboard landing. Only reachable by admins — the /admin layout guard
 * guarantees `getCurrentUser()` here is a non-null admin. Course/section/lesson
 * management arrives in later sprints; this sprint establishes the protected
 * shell and confirms admin access works.
 */
export default async function AdminPage() {
  const user = await getCurrentUser();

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
          <h2>このスプリントの範囲</h2>
          <p className="muted">
            Sprint 1 では認証と管理画面の保護までを実装しています。コース・セクション・レッスンの管理機能は次のスプリントで追加されます。
          </p>

          <div className="admin-skeleton" aria-hidden="true">
            {["01", "02", "03"].map((n) => (
              <div key={n} className="admin-skeleton__row">
                <span className="admin-skeleton__idx">{n}</span>
                <span className="admin-skeleton__fill admin-skeleton__fill--wide" />
                <span className="admin-skeleton__fill admin-skeleton__fill--dot" />
              </div>
            ))}
          </div>
        </section>

        <aside className="admin-panel">
          <h2>ステータス</h2>
          <p className="muted">
            認証と管理画面の保護は有効です。次のスプリントで講座管理を追加します。
          </p>
          <div className="admin-skeleton" aria-hidden="true">
            <div className="admin-skeleton__row">
              <span className="admin-skeleton__idx">—</span>
              <span className="admin-skeleton__fill admin-skeleton__fill--wide" />
            </div>
            <div className="admin-skeleton__row">
              <span className="admin-skeleton__idx">—</span>
              <span className="admin-skeleton__fill admin-skeleton__fill--wide" />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
