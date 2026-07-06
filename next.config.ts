import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The libSQL/Turso driver ships native bindings (the `libsql` package) and
  // non-JS files (README.md, .node binaries) that webpack cannot bundle. Mark
  // the DB packages as server-external so Next.js `require()`s them at runtime
  // instead of trying to bundle them into the server output.
  serverExternalPackages: [
    "@libsql/client",
    "@libsql/kysely-libsql",
    "libsql",
  ],
};

export default nextConfig;
