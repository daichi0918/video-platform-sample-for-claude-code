import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { LibsqlDialect } from "@libsql/kysely-libsql";

/**
 * Turso (libSQL) connection used by BetterAuth via the Kysely dialect.
 * Credentials come exclusively from environment variables (see .env.example).
 */
function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}. See .env.example.`,
    );
  }
  return value;
}

const dialect = new LibsqlDialect({
  url: requireEnv("TURSO_DATABASE_URL"),
  authToken: requireEnv("TURSO_AUTH_TOKEN"),
});

export const auth = betterAuth({
  database: {
    dialect,
    type: "sqlite",
  },
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  // Google is the ONLY sign-in method for this product. No email/password,
  // no dev login shortcut. Real credentials are injected from the environment.
  socialProviders: {
    google: {
      clientId: requireEnv("GOOGLE_CLIENT_ID"),
      clientSecret: requireEnv("GOOGLE_CLIENT_SECRET"),
    },
  },
  user: {
    // Every user carries an app-level role. Admin gating is driven entirely by
    // this DB column ('user' | 'admin'); the value cannot be set by the client
    // during sign-up (input: false), only via trusted server/DB operations.
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "user",
        input: false,
      },
    },
  },
  session: {
    // Cache the session in a short-lived signed cookie to avoid a DB hit on
    // every request, while still persisting the session server-side in Turso.
    cookieCache: {
      enabled: true,
      maxAge: 60,
    },
  },
  // Ensures Set-Cookie headers from server actions/route handlers are applied
  // correctly in the Next.js App Router.
  plugins: [nextCookies()],
});

export type AppSession = typeof auth.$Infer.Session;
