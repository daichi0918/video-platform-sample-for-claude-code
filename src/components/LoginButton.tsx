"use client";

import { useState } from "react";
import { signInWithGoogle } from "@/lib/auth-client";

/**
 * Starts the Google OAuth sign-in flow. This is the ONLY sign-in entry point —
 * there is no email/password or dev-login shortcut. On click the browser is
 * redirected to Google's consent screen (via BetterAuth's social sign-in).
 */
/** Official Google "G" mark — presentational only. */
function GoogleGlyph() {
  return (
    <svg
      className="button__gicon"
      viewBox="0 0 18 18"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.5.45 3.44 1.34l2.58-2.58C13.47.9 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

export function LoginButton({
  callbackURL = "/",
  label = "ログイン",
  variant = "primary",
  showGoogleIcon = false,
  block = false,
}: {
  callbackURL?: string;
  label?: string;
  variant?: "primary" | "secondary";
  showGoogleIcon?: boolean;
  block?: boolean;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleLogin() {
    setLoading(true);
    setError(null);
    try {
      await signInWithGoogle(callbackURL);
      // On success BetterAuth redirects the browser to Google, so control
      // normally does not return here.
    } catch (err) {
      console.error("Google sign-in failed to start:", err);
      setError("ログインを開始できませんでした。時間をおいて再度お試しください。");
      setLoading(false);
    }
  }

  return (
    <span className="stack" style={{ gap: "var(--space-xs)" }}>
      <button
        type="button"
        className={`button button--${variant}${block ? " button--block" : ""}`}
        onClick={handleLogin}
        disabled={loading}
      >
        {loading ? (
          "リダイレクト中…"
        ) : (
          <>
            {showGoogleIcon ? <GoogleGlyph /> : null}
            {label}
          </>
        )}
      </button>
      {error ? <span className="error-text">{error}</span> : null}
    </span>
  );
}
