import type Stripe from "stripe";
import { NextResponse } from "next/server";
import {
  getStripeClient,
  getStripeWebhookSecret,
  isStripeConfigured,
} from "@/lib/stripe";
import { grantEntitlement } from "@/lib/entitlements";

/**
 * POST /api/stripe/webhook
 *
 * Receives Stripe webhook events, verifies the signature, and grants the
 * purchaser their course entitlement on `checkout.session.completed`.
 *
 * Security / correctness:
 *   - The RAW request body is read with `request.text()` (App Router does NOT
 *     parse it), because signature verification must run over the exact bytes
 *     Stripe signed. Any re-serialization would break `constructEvent`.
 *   - The `stripe-signature` header is verified against STRIPE_WEBHOOK_SECRET;
 *     an invalid/missing signature is rejected 400 and NOTHING is granted.
 *   - Grants are idempotent (UNIQUE + ON CONFLICT DO NOTHING), so Stripe's
 *     at-least-once delivery (retries / duplicates) never double-grants.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  // Never pretend to accept events when Stripe isn't configured.
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { ok: false, code: "STRIPE_NOT_CONFIGURED", error: "Stripe が未設定です。" },
      { status: 503 },
    );
  }

  const webhookSecret = getStripeWebhookSecret();
  if (!webhookSecret) {
    return NextResponse.json(
      {
        ok: false,
        code: "STRIPE_WEBHOOK_NOT_CONFIGURED",
        error: "STRIPE_WEBHOOK_SECRET が未設定です。",
      },
      { status: 503 },
    );
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { ok: false, error: "Missing stripe-signature header." },
      { status: 400 },
    );
  }

  // RAW body — required for signature verification.
  const rawBody = await request.text();

  let event: Stripe.Event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error("Stripe webhook signature verification failed:", err);
    return NextResponse.json(
      { ok: false, error: "Signature verification failed." },
      { status: 400 },
    );
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      await fulfillCheckout(session);
    }
    // Other event types are acknowledged but ignored.
    return NextResponse.json({ ok: true, received: true });
  } catch (err) {
    console.error(`Failed to process Stripe event ${event.id}:`, err);
    // 500 asks Stripe to retry; the idempotent grant makes retries safe.
    return NextResponse.json(
      { ok: false, error: "Failed to process event." },
      { status: 500 },
    );
  }
}

/**
 * Grants access for a completed Checkout Session. Only grants when the payment
 * actually succeeded (`payment_status === 'paid'`) and both ids are present in
 * metadata. Idempotent, so duplicate deliveries are harmless.
 */
async function fulfillCheckout(session: Stripe.Checkout.Session): Promise<void> {
  if (session.payment_status !== "paid") {
    // e.g. an async/pending payment method — do not grant yet.
    return;
  }
  const userId = session.metadata?.user_id;
  const courseId = session.metadata?.course_id;
  if (!userId || !courseId) {
    console.error(
      `checkout.session.completed ${session.id} missing user_id/course_id metadata`,
    );
    return;
  }
  await grantEntitlement(userId, courseId, {
    source: "stripe",
    stripeSessionId: session.id,
  });
}
