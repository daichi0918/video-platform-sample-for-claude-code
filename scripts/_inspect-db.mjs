import { createClient } from "@libsql/client";
const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });
for (const t of ["course","section","lesson"]) {
  const r = await db.execute(`PRAGMA table_info("${t}")`);
  console.log(`\n== ${t} ==`);
  for (const row of r.rows) console.log(`  ${row.name} ${row.type} notnull=${row.notnull} dflt=${row.dflt_value}`);
}
const fk = await db.execute("PRAGMA foreign_keys");
console.log("\nforeign_keys pragma:", JSON.stringify(fk.rows));
