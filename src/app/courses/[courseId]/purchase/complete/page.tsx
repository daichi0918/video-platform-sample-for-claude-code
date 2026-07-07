import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCourse } from "@/lib/courses";
import { getCurrentUser } from "@/lib/session";
import { grantEntitlement, hasPurchasedCourse } from "@/lib/entitlements";
import { getStripeClient, isStripeConfigured } from "@/lib/stripe";

/**
 * Purchase completion / return page (Sprint 4).
 *
 * Stripe redirects here (`success_url`) after a completed Checkout. Access is
 * ultimately granted by the webhook, but this page ALSO verifies the session
 * directly with Stripe and grants access as a fallback so the return flow works
 * even when webhook forwarding is not running locally. Both paths are idempotent
 * (UNIQUE + ON CONFLICT DO NOTHING), so they never double-grant.
 *
 * It never trusts the query string blindly: access is granted only when Stripe
 * itself reports the session as PAID and its metadata matches the logged-in user
 * and this course. A pasted/forged session_id cannot unlock anything.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ご購入ありがとうございます | 動画講座プラットフォーム",
};

type Outcome = "granted" | "pending" | "error";

export default async function PurchaseCompletePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ session_id?: string }>;
}) {
  const { courseId } = await params;
  const { session_id: sessionId } = await searchParams;
  const course = await getCourse(courseId);

  if (!course || !course.published) {
    notFound();
  }

  const user = await getCurrentUser();
  if (!user) {
    redirect(
      `/login?redirect=${encodeURIComponent(`/courses/${courseId}/purchase/complete${sessionId ? `?session_id=${sessionId}` : ""}`)}`,
    );
  }

  let outcome: Outcome = "pending";

  // Fast path: the webhook may already have granted access.
  if (await hasPurchasedCourse(user.id, courseId)) {
    outcome = "granted";
  } else if (sessionId && isStripeConfigured()) {
    // Verify the session with Stripe and grant as a fallback if it is paid.
    try {
      const stripe = getStripeClient();
      const session = await stripe.checkout.sessions.retrieve(sessionId);
      const paid = session.payment_status === "paid";
      const matchesUser = session.metadata?.user_id === user.id;
      const matchesCourse = session.metadata?.course_id === courseId;
      if (paid && matchesUser && matchesCourse) {
        await grantEntitlement(user.id, courseId, {
          source: "stripe",
          stripeSessionId: session.id,
        });
        outcome = "granted";
      } else {
        // Paid-but-mismatch, or not yet paid -> do not grant here.
        outcome = "pending";
      }
    } catch (err) {
      console.error("Failed to verify Stripe Checkout Session:", err);
      outcome = "error";
    }
  } else if (!isStripeConfigured()) {
    outcome = "error";
  }

  const breadcrumbs = (
    <nav className="breadcrumbs mono" aria-label="パンくず">
      <Link href="/courses">講座カタログ</Link>
      <span aria-hidden="true">/</span>
      <Link href={`/courses/${course.id}`}>{course.title}</Link>
      <span aria-hidden="true">/</span>
      <span>ご購入完了</span>
    </nav>
  );

  if (outcome === "granted") {
    return (
      <div className="container page">
        {breadcrumbs}
        <div className="purchase-panel panel" data-testid="purchase-complete-success">
          <p className="eyebrow eyebrow--brand">ご購入ありがとうございます</p>
          <h1 className="purchase-panel__title">{course.title}</h1>
          <p className="purchase-panel__notice">
            お支払いが完了しました。この講座のすべてのレッスンを視聴できます。
          </p>
          <div className="purchase-panel__actions">
            <Link
              href={`/courses/${course.id}`}
              className="button button--primary"
              data-testid="purchase-complete-view"
            >
              視聴する
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (outcome === "pending") {
    return (
      <div className="container page">
        {breadcrumbs}
        <div className="purchase-panel panel" data-testid="purchase-complete-pending">
          <p className="eyebrow eyebrow--brand">確認中</p>
          <h1 className="purchase-panel__title">{course.title}</h1>
          <p className="purchase-panel__notice">
            お支払いの確認を処理しています。まだ視聴が有効にならない場合は、数秒おいてページを再読み込みしてください。
          </p>
          <div className="purchase-panel__actions">
            <Link
              href={`/courses/${course.id}/purchase/complete${sessionId ? `?session_id=${sessionId}` : ""}`}
              className="button button--secondary"
              data-testid="purchase-complete-retry"
            >
              再読み込み
            </Link>
            <Link
              href={`/courses/${course.id}`}
              className="button button--secondary"
            >
              講座ページに戻る
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      {breadcrumbs}
      <div className="purchase-panel panel" data-testid="purchase-complete-error">
        <p className="eyebrow eyebrow--brand">エラー</p>
        <h1 className="purchase-panel__title">{course.title}</h1>
        <p className="error-text" role="alert">
          購入状態を確認できませんでした。決済が完了していれば、時間をおいて再度お試しください。問題が続く場合はサポートにお問い合わせください。
        </p>
        <div className="purchase-panel__actions">
          <Link
            href={`/courses/${course.id}`}
            className="button button--secondary"
          >
            講座ページに戻る
          </Link>
        </div>
      </div>
    </div>
  );
}
