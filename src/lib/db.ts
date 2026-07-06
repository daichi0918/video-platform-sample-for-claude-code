import { createClient, type Client } from "@libsql/client";

/**
 * Shared libSQL (Turso) client for application data access (courses, sections,
 * lessons). BetterAuth manages its own connection via the Kysely dialect in
 * `auth.ts`; this client is for the app's own tables.
 *
 * `@libsql/client` is listed in `serverExternalPackages` (next.config.ts) so it
 * is required at runtime on the server rather than bundled. This module must only
 * be imported from server code (server components, server actions, route
 * handlers) — never from a client component.
 */
let client: Client | null = null;

export function getDb(): Client {
  if (client) {
    return client;
  }

  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;

  if (!url || !authToken) {
    throw new Error(
      "Missing TURSO_DATABASE_URL / TURSO_AUTH_TOKEN. See .env.example.",
    );
  }

  client = createClient({ url, authToken });
  return client;
}
