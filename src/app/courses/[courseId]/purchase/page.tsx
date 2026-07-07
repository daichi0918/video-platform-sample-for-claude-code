import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCourse } from "@/lib/courses";
import { getCurrentUser } from "@/lib/session";
import { hasPurchasedCourse } from "@/lib/entitlements";
import { isStripeConfigured } from "@/lib/stripe";
import { formatPriceJPY } from "@/lib/format";
import { startCheckout } from "../actions";

/**
 * Purchase entry / confirmation page (Sprint 4).
 *
 * This page is the landing spot the login flow returns to, and the place that
 * kicks off a real Stripe Checkout Session (via the `startCheckout` server
 * action). It renders one of four honest states:
 *
 *   - logged out          -> redirected to Google login (return here after)
 *   - already purchased   -> "購入済み" + 視聴する (no re-purchase, no charge)
 *   - Stripe not configured / error -> a clear error panel (never a fake success)
 *   - ready to pay        -> price summary + "決済ページへ進む" -> Stripe
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ご購入手続き | 動画講座プラットフォーム",
};

export default async function PurchasePage({
  params,
  searchParams,
}: {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { courseId } = await params;
  const { error } = await searchParams;
  const course = await getCourse(courseId);

  // Only published courses can be purchased from the public site.
  if (!course || !course.published) {
    notFound();
  }

  // Login gate: guide to Google login first, then return to this page.
  const user = await getCurrentUser();
  if (!user) {
    redirect(`/login?redirect=${encodeURIComponent(`/courses/${courseId}/purchase`)}`);
  }

  const purchased = await hasPurchasedCourse(user.id, courseId);
  const stripeReady = isStripeConfigured() || course.price <= 0;

  const breadcrumbs = (
    <nav className="breadcrumbs mono" aria-label="パンくず">
      <Link href="/courses">講座カタログ</Link>
      <span aria-hidden="true">/</span>
      <Link href={`/courses/${course.id}`}>{course.title}</Link>
      <span aria-hidden="true">/</span>
      <span>ご購入手続き</span>
    </nav>
  );

  // --- Already purchased: never prompt to re-buy. ---
  if (purchased) {
    return (
      <div className="container page">
        {breadcrumbs}
        <div className="purchase-panel panel" data-testid="purchase-owned">
          <p className="eyebrow eyebrow--brand">購入済み</p>
          <h1 className="purchase-panel__title">{course.title}</h1>
          <p className="purchase-panel__notice">
            この講座はすでに購入済みです。すべてのレッスンを視聴できます。
          </p>
          <div className="purchase-panel__actions">
            <Link
              href={`/courses/${course.id}`}
              className="button button--primary"
              data-testid="purchase-view-button"
            >
              視聴する
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container page">
      {breadcrumbs}

      <div className="purchase-panel panel" data-testid="purchase-panel">
        <p className="eyebrow eyebrow--brand">ご購入手続き</p>
        <h1 className="purchase-panel__title">{course.title}</h1>
        <p className="price-tag" data-testid="purchase-price">
          {formatPriceJPY(course.price)}
        </p>

        {error ? (
          <p
            className="error-text"
            role="alert"
            data-testid="purchase-error"
          >
            {error === "stripe"
              ? "決済（Stripe）が現在利用できません（STRIPE_NOT_CONFIGURED）。サーバーに STRIPE_SECRET_KEY が設定されていません。時間をおいて再度お試しください。"
              : "決済ページの準備中にエラーが発生しました。時間をおいて再度お試しください。"}
          </p>
        ) : null}

        {stripeReady ? (
          <>
            <p className="purchase-panel__notice">
              「決済ページへ進む」を押すと、Stripe の安全な決済ページに移動します。買い切り・恒久視聴です。
            </p>
            <div className="purchase-panel__actions">
              <form action={startCheckout}>
                <input type="hidden" name="courseId" value={course.id} />
                <button
                  type="submit"
                  className="button button--primary"
                  data-testid="purchase-submit"
                >
                  決済ページへ進む
                </button>
              </form>
              <Link
                href={`/courses/${course.id}`}
                className="button button--secondary"
                data-testid="purchase-back"
              >
                講座ページに戻る
              </Link>
            </div>
          </>
        ) : (
          <>
            <p
              className="error-text"
              role="alert"
              data-testid="purchase-error"
            >
              決済（Stripe）が現在利用できません（STRIPE_NOT_CONFIGURED）。サーバーに STRIPE_SECRET_KEY が設定されていません。設定後にご購入いただけます。
            </p>
            <div className="purchase-panel__actions">
              <Link
                href={`/courses/${course.id}`}
                className="button button--secondary"
                data-testid="purchase-back"
              >
                講座ページに戻る
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
