import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { passwordSchema } from "../src/lib/validation";
const sql = db();
try {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!email || !email.includes("@"))
    throw Error("Set ADMIN_EMAIL in .env.local.");
  const password = passwordSchema.parse(process.env.ADMIN_PASSWORD);
  const hash = await bcrypt.hash(password, 12);
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(728412)`;
    if ((await tx`SELECT 1 FROM users WHERE role='ADMIN'`).length)
      throw Error("An administrator already exists. Use user management.");
    await tx`INSERT INTO users(email,name,password_hash,role) VALUES(${email},${process.env.ADMIN_NAME || "Academy Administrator"},${hash},'ADMIN')`;
  });
  console.log("Administrator created. Change the password on first login.");
} catch (e) {
  console.error(
    e instanceof Error && !("code" in e)
      ? e.message
      : "Administrator creation failed.",
  );
  process.exitCode = 1;
} finally {
  await sql.end();
}
