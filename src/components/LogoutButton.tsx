"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/lib/auth-client";

/**
 * Signs the current user out via BetterAuth, then refreshes server components
 * so the header returns to its logged-out ("ログイン") state.
 */
export function LogoutButton() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function handleLogout() {
    setLoading(true);
    try {
      await signOut();
      // Return to the top page and re-fetch server components (header, etc.).
      router.push("/");
      router.refresh();
    } catch (err) {
      console.error("Sign-out failed:", err);
      setLoading(false);
    }
  }

  return (
    <button
      type="button"
      className="button button--secondary"
      onClick={handleLogout}
      disabled={loading}
    >
      {loading ? "ログアウト中…" : "ログアウト"}
    </button>
  );
}
