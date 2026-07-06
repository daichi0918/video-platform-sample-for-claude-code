import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/session";
import { LoginButton } from "@/components/LoginButton";

/**
 * Login page. Reached directly, or when middleware redirects an unauthenticated
 * visitor away from a protected route (e.g. /admin) with `?redirect=`.
 *
 * If the visitor is already signed in, they are sent straight to their intended
 * destination. Otherwise they get a single "Google でログイン" button.
 */
function safeRedirect(target: string | undefined): string {
  // Only allow same-app relative paths to avoid open-redirect issues.
  if (target && target.startsWith("/") && !target.startsWith("//")) {
    return target;
  }
  return "/";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ redirect?: string }>;
}) {
  const { redirect: redirectParam } = await searchParams;
  const destination = safeRedirect(redirectParam);

  const user = await getCurrentUser();
  if (user) {
    redirect(destination);
  }

  return (
    <div className="centered-panel">
      <div className="card auth-card">
        <p className="eyebrow eyebrow--brand">サインイン</p>
        <h1>ログイン</h1>
        <p className="muted">
          Google アカウントでログインしてください。ログインは Google のみに対応しています。
        </p>
        <div className="auth-card__cta">
          <LoginButton
            callbackURL={destination}
            label="Google でログイン"
            variant="secondary"
            showGoogleIcon
            block
          />
        </div>
        <p className="auth-card__foot">買い切り動画講座プラットフォーム</p>
      </div>
    </div>
  );
}
