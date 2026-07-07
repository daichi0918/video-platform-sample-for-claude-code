import Stripe from "stripe";

/**
 * Stripe integration (Checkout, test mode).
 *
 * Real flow, no mocks: a purchase creates a Stripe Checkout Session server-side
 * and the browser is redirected to Stripe's hosted payment page. When Stripe is
 * NOT configured (no secret key in the environment), every entry point throws
 * `StripeNotConfiguredError` so the caller can return a clear 503 /
 * "STRIPE_NOT_CONFIGURED" instead of ever faking a completed purchase.
 *
 * Server-only module (uses the secret key). Never import from a client
 * component. Credentials come exclusively from environment variables — see
 * `.env.example` (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET).
 */

export class StripeNotConfiguredError extends Error {
  readonly code = "STRIPE_NOT_CONFIGURED";
  readonly missing: string[];
  constructor(missing: string[]) {
    super(
      `Stripe が未設定です。未設定の環境変数: ${missing.join(", ")}。.env に設定してください。`,
    );
    this.name = "StripeNotConfiguredError";
    this.missing = missing;
  }
}

/**
 * An env value counts as "unset" if it is empty or still an `.env.example`
 * placeholder (starts with "your-"/"sk_test_your"/"whsec_your" or contains an
 * angle-bracket token).
 */
function isPlaceholder(value: string | undefined): boolean {
  if (!value) return true;
  const v = value.trim();
  if (v === "") return true;
  if (v.startsWith("your-")) return true;
  if (v.includes("your")) return true;
  if (v.includes("<") || v.includes(">")) return true;
  return false;
}

function cleanEnv(name: string): string | null {
  const value = process.env[name];
  return isPlaceholder(value) ? null : (value as string).trim();
}

/** The Stripe secret key, or `null` when unset/placeholder. */
export function getStripeSecretKey(): string | null {
  return cleanEnv("STRIPE_SECRET_KEY");
}

/** The webhook signing secret, or `null` when unset/placeholder. */
export function getStripeWebhookSecret(): string | null {
  return cleanEnv("STRIPE_WEBHOOK_SECRET");
}

/** Whether a Checkout Session can be created (secret key present). */
export function isStripeConfigured(): boolean {
  return getStripeSecretKey() !== null;
}

let cachedClient: Stripe | null = null;
let cachedKey: string | null = null;

/**
 * Returns a Stripe client, or throws `StripeNotConfiguredError` if the secret
 * key is missing. The client is cached per secret key.
 */
export function getStripeClient(): Stripe {
  const secretKey = getStripeSecretKey();
  if (!secretKey) {
    throw new StripeNotConfiguredError(["STRIPE_SECRET_KEY"]);
  }
  if (cachedClient && cachedKey === secretKey) {
    return cachedClient;
  }
  cachedClient = new Stripe(secretKey);
  cachedKey = secretKey;
  return cachedClient;
}

/**
 * Base URL used to build Checkout success/cancel return URLs. Prefers an
 * explicit `NEXT_PUBLIC_APP_URL`, then the BetterAuth base URL, then localhost.
 * Trailing slashes are trimmed so callers can safely append a path.
 */
export function getAppBaseUrl(): string {
  const candidate =
    cleanEnv("NEXT_PUBLIC_APP_URL") ??
    cleanEnv("BETTER_AUTH_URL") ??
    "http://localhost:3000";
  return candidate.replace(/\/+$/, "");
}
