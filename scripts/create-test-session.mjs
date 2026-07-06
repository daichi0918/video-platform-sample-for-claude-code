/**
 * Creates (or reuses) a user with a chosen role and mints a valid, signed
 * BetterAuth session cookie for it — WITHOUT going through Google OAuth.
 *
 * Why this exists
 * ---------------
 * Real Google login cannot be completed in this environment (no real OAuth
 * credentials). To still verify the admin / non-admin behaviour end-to-end, this
 * script produces a genuine session that the running app accepts: it writes a
 * real row into the `session` table and signs the cookie with the SAME
 * BETTER_AUTH_SECRET the app uses (HMAC-SHA256, exactly like BetterAuth). This is
 * a TEST/QA helper — it is a standalone script, NOT an in-app login backdoor, and
 * it is never imported by the Next.js app.
 *
 * Usage:
 *   npm run auth:test-session -- --role admin --email admin@example.com --name "Admin User"
 *   npm run auth:test-session -- --role user  --email user@example.com  --name "Normal User"
 *
 * Then inject the printed cookie into the browser (see the printed snippet and
 * README "動作確認（Evaluator 向け）").
 */
import { createClient } from "@libsql/client";
import { subtle } from "node:crypto";
import { randomBytes } from "node:crypto";

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        args[key] = next;
        i++;
      } else {
        args[key] = "true";
      }
    }
  }
  return args;
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`Missing required environment variable: ${name}. See .env.example.`);
    process.exit(1);
  }
  return value;
}

/**
 * Byte-for-byte identical to BetterAuth's `makeSignature`:
 * HMAC-SHA256(value, secret) -> standard base64 (btoa of the raw bytes).
 */
async function makeSignature(value, secret) {
  const key = await subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

function randomId(byteLength = 16) {
  // URL/cookie-safe token, matching the character space BetterAuth uses.
  return randomBytes(byteLength).toString("hex");
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const role = args.role === "admin" ? "admin" : "user";
  const email = args.email || (role === "admin" ? "admin@example.com" : "user@example.com");
  const name = args.name || (role === "admin" ? "Admin User" : "Normal User");

  const secret = requireEnv("BETTER_AUTH_SECRET");
  const cookieName = "better-auth.session_token"; // baseURL is http://localhost -> no __Secure- prefix

  const db = createClient({
    url: requireEnv("TURSO_DATABASE_URL"),
    authToken: requireEnv("TURSO_AUTH_TOKEN"),
  });

  const nowIso = new Date().toISOString();
  const expiresIso = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30).toISOString(); // 30 days

  // 1. Upsert the user (idempotent by email) and force the requested role.
  const existing = await db.execute({
    sql: `SELECT "id" FROM "user" WHERE "email" = ?`,
    args: [email],
  });

  let userId;
  if (existing.rows.length > 0) {
    userId = existing.rows[0].id;
    await db.execute({
      sql: `UPDATE "user" SET "name" = ?, "role" = ?, "emailVerified" = 1, "updatedAt" = ? WHERE "id" = ?`,
      args: [name, role, nowIso, userId],
    });
  } else {
    userId = randomId(16);
    await db.execute({
      sql: `INSERT INTO "user" ("id","name","email","emailVerified","image","createdAt","updatedAt","role")
            VALUES (?,?,?,?,?,?,?,?)`,
      args: [userId, name, email, 1, null, nowIso, nowIso, role],
    });
  }

  // 2. Create a fresh session row for this user.
  const sessionId = randomId(16);
  const token = randomId(24);
  await db.execute({
    sql: `INSERT INTO "session" ("id","expiresAt","token","createdAt","updatedAt","ipAddress","userAgent","userId")
          VALUES (?,?,?,?,?,?,?,?)`,
    args: [sessionId, expiresIso, token, nowIso, nowIso, "", "create-test-session.mjs", userId],
  });

  // 3. Sign the cookie the same way BetterAuth does. better-call's
  //    `signCookieValue` = HMAC-SHA256 -> standard base64 (makeSignature above),
  //    then `encodeURIComponent(token + "." + signature)`. We reproduce that byte
  //    for byte so the value is EXACTLY what a real browser cookie jar holds after
  //    a genuine login (the base64 signature can contain '+', '/', '=' which the
  //    server url-decodes on read).
  const signature = await makeSignature(token, secret);
  const cookieValue = encodeURIComponent(`${token}.${signature}`);

  console.log("\n=== Test session created ===");
  console.log(`  role       : ${role}`);
  console.log(`  email      : ${email}`);
  console.log(`  name       : ${name}`);
  console.log(`  userId     : ${userId}`);
  console.log(`  expiresAt  : ${expiresIso}`);
  console.log("\n--- Cookie to inject into the browser ---");
  console.log(`  name : ${cookieName}`);
  console.log(`  value: ${cookieValue}`);
  console.log("\n--- Playwright / DevTools snippet (document.cookie is fine; httpOnly only blocks JS reads) ---");
  console.log(
    `  document.cookie = "${cookieName}=${cookieValue}; path=/; SameSite=Lax";`,
  );
  console.log("\n--- curl example (top page as this user) ---");
  console.log(
    `  curl -s -H 'Cookie: ${cookieName}=${cookieValue}' http://localhost:3000/`,
  );
  console.log("\nAfter injecting the cookie, reload the page. Sign out with the header button to clear it.\n");
}

main().catch((err) => {
  console.error("Failed to create test session:", err);
  process.exit(1);
});
