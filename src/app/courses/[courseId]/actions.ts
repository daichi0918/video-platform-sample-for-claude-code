"use server";

import { redirect } from "next/navigation";
import { getCourse } from "@/lib/courses";
import { getCurrentUser } from "@/lib/session";
import { grantEntitlement, hasPurchasedCourse } from "@/lib/entitlements";
import {
  getAppBaseUrl,
  getStripeClient,
  isStripeConfigured,
} from "@/lib/stripe";

/**
 * Server action behind every "購入する" / "決済ページへ進む" button.
 *
 * It is the single entry point for buying a course and enforces, in order:
 *   1. Login gate — a logged-out visitor is sent to Google login first, with a
 *      `redirect` back into the purchase flow.
 *   2. Already-owned — an existing entitlement short-circuits to the course; NO
 *      Checkout Session is created, so there is never a double charge.
 *   3. Free course (price <= 0) — grant access directly (no Stripe).
 *   4. Stripe not configured — bounce back to the purchase page with an error so
 *      the UI can show an honest "決済を準備できません" message. Never fakes success.
 *   5. Otherwise — create a real Stripe Checkout Session (JPY, course price) and
 *      redirect the browser to Stripe's hosted payment page.
 */
export async function startCheckout(formData: FormData): Promise<void> {
  const courseId = String(formData.get("courseId") ?? "").trim();
  if (!courseId) {
    redirect("/courses");
  }

  const course = await getCourse(courseId);
  // Only published courses can be purchased from the public site.
  if (!course || !course.published) {
    redirect("/courses");
  }

  const user = await getCurrentUser();
  if (!user) {
    // Login gate: guide to Google login, then return to the purchase page.
    const target = `/courses/${courseId}/purchase`;
    redirect(`/login?redirect=${encodeURIComponent(target)}`);
  }

  // Already owned -> do NOT create another Checkout Session (no double charge).
  if (await hasPurchasedCourse(user.id, courseId)) {
    redirect(`/courses/${courseId}`);
  }

  // Free course: grant directly, no payment.
  if (course.price <= 0) {
    await grantEntitlement(user.id, courseId, { source: "free" });
    redirect(`/courses/${courseId}`);
  }

  // Stripe must be configured to charge. Never fake a purchase.
  if (!isStripeConfigured()) {
    redirect(`/courses/${courseId}/purchase?error=stripe`);
  }

  const baseUrl = getAppBaseUrl();
  let checkoutUrl: string | null = null;
  try {
    const stripe = getStripeClient();
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      // JPY is a zero-decimal currency: unit_amount is the price as-is (no *100).
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "jpy",
            unit_amount: course.price,
            product_data: {
              name: course.title,
              description: course.description
                ? course.description.slice(0, 300)
                : undefined,
            },
          },
        },
      ],
      // Read back by the webhook AND the verified return page to grant access.
      metadata: { user_id: user.id, course_id: courseId },
      client_reference_id: user.id,
      success_url: `${baseUrl}/courses/${courseId}/purchase/complete?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/courses/${courseId}?canceled=1`,
    });
    checkoutUrl = session.url;
  } catch (err) {
    console.error("Failed to create Stripe Checkout Session:", err);
    redirect(`/courses/${courseId}/purchase?error=checkout`);
  }

  if (!checkoutUrl) {
    redirect(`/courses/${courseId}/purchase?error=checkout`);
  }

  // Redirect the browser to Stripe's hosted Checkout page.
  redirect(checkoutUrl);
}
