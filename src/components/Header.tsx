import Link from "next/link";
import { getCurrentUser } from "@/lib/session";
import { LoginButton } from "@/components/LoginButton";
import { LogoutButton } from "@/components/LogoutButton";

/**
 * Global site header. Server component: it reads the current user (and DB-backed
 * role) on every request, so the auth state and the admin link always reflect
 * the real session.
 *
 * - Logged out  -> "ログイン" button (starts Google OAuth).
 * - Logged in   -> user name + avatar + "ログアウト".
 * - admin role  -> additionally shows the "管理画面" link.
 */
export async function Header() {
  const user = await getCurrentUser();

  return (
    <header className="site-header">
      <div className="container site-header__inner">
        <Link href="/" className="site-header__brand">
          <span className="brand-caret" aria-hidden="true" />
          <span className="site-header__brand-name">動画講座プラットフォーム</span>
        </Link>

        <nav className="site-header__nav">
          <Link href="/courses" className="nav-link" data-testid="nav-catalog">
            <span>講座一覧</span>
          </Link>

          {user ? (
            <>
              {user.role === "admin" ? (
                <Link href="/admin" className="nav-link nav-link--admin">
                  <span>管理画面</span>
                </Link>
              ) : null}

              <span className="site-header__user">
                {user.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={user.image}
                    alt={user.name ?? user.email}
                    className="site-header__avatar"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="site-header__avatar" aria-hidden="true" />
                )}
                <span className="site-header__username">
                  {user.name ?? user.email}
                </span>
              </span>

              <LogoutButton />
            </>
          ) : (
            <LoginButton callbackURL="/" label="ログイン" />
          )}
        </nav>
      </div>
    </header>
  );
}
