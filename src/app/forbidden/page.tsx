import Link from "next/link";

/**
 * "権限がありません" (403) page. Authenticated users who lack the admin role are
 * redirected here from the /admin guard, so the protected admin tree is never
 * rendered or serialized for them. Publicly reachable (it reveals nothing
 * sensitive) and intentionally simple.
 */
export const metadata = {
  title: "権限がありません | 動画講座プラットフォーム",
};

export default function ForbiddenPage() {
  return (
    <div className="centered-panel">
      <div className="card auth-card forbidden-card">
        <span className="forbidden-card__watermark" aria-hidden="true">
          403
        </span>
        <p className="eyebrow eyebrow--error">アクセス制限 · 403</p>
        <h1>権限がありません</h1>
        <p className="muted">
          このページは管理者（admin）のみがアクセスできます。あなたのアカウントには管理者権限がありません。
        </p>
        <div className="auth-card__cta">
          <Link href="/" className="button button--secondary">
            トップへ戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
