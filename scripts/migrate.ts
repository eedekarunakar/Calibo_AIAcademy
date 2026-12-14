import { readFile } from "node:fs/promises";
import { db } from "../src/lib/db";
const sql = db();
try {
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(728411)`;
    await tx`CREATE SCHEMA IF NOT EXISTS tams`;
    await tx`CREATE TABLE IF NOT EXISTS tams.migrations(name text PRIMARY KEY,applied_at timestamptz NOT NULL DEFAULT now())`;
    const done =
      await tx`SELECT 1 FROM tams.migrations WHERE name='001_initial'`;
    if (!done.length) {
      await tx.unsafe(await readFile("db/001_initial.sql", "utf8"));
      await tx`INSERT INTO tams.migrations(name) VALUES('001_initial')`;
    }
  });
  console.log("TAMS migration complete.");
} catch (e) {
  console.error(
    "Migration failed:",
    (e as { code?: string }).code || "connection error",
  );
  process.exitCode = 1;
} finally {
  await sql.end();
}
