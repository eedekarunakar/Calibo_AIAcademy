import { chromium } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import bcrypt from "bcryptjs";
import assert from "node:assert/strict";
import { db } from "../src/lib/db";
const sql = db(),
  id = randomUUID(),
  prefix = "ui-check-" + randomBytes(5).toString("hex"),
  email = prefix + "@example.invalid",
  password = randomBytes(18).toString("base64") + "7!";
const browser = await chromium.launch({ headless: true });
await mkdir("tmp/screenshots", { recursive: true });
try {
  await sql`INSERT INTO users(id,email,name,password_hash,role,code,must_change_password) VALUES(${id},${email},'Verification Admin',${await bcrypt.hash(password, 12)},'ADMIN',${prefix},false)`;
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://localhost:3000");
  await page.getByRole("heading", { name: /Build your future/ }).waitFor();
  await page.screenshot({
    path: "tmp/screenshots/landing-desktop.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.setViewportSize({ width: 360, height: 800 });
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
    "Landing page overflows at 360px",
  );
  await page
    .getByText("Do I need prior AI experience?", { exact: true })
    .click();
  await page
    .getByText(/The program welcomes engineering learners/)
    .waitFor({ state: "visible" });
  await page.screenshot({
    path: "tmp/screenshots/landing-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await page
    .getByRole("link", { name: "Academy login", exact: true })
    .first()
    .click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  console.log(
    "PASS branded landing page, FAQ and workspace link at desktop and 360px",
  );
  await page
    .getByRole("heading", { name: "Welcome back.", exact: true })
    .waitFor();
  await page.screenshot({
    path: "tmp/screenshots/login-desktop.png",
    fullPage: true,
  });
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("heading", { name: /Welcome back, Verification/ })
    .waitFor({ timeout: 30000 });
  await page.getByText("Active learners").waitFor({ timeout: 30000 });
  await page
    .getByText("More time for what matters.")
    .waitFor({ state: "hidden" });
  await page.screenshot({
    path: "tmp/screenshots/dashboard-desktop.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "People", exact: true }).click();
  await page.getByRole("button", { name: "Add person" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Full name").fill("UI verification learner");
  await dialog
    .getByLabel("Email address")
    .fill(prefix + "-student@example.invalid");
  await dialog.getByLabel("Role", { exact: false }).selectOption("STUDENT");
  await dialog.getByLabel("Phone number").fill("9876543210");
  assert.equal(
    await dialog.getByLabel("Temporary password").getAttribute("type"),
    "password",
  );
  await dialog.getByRole("button", { name: "Show password" }).click();
  assert.equal(
    await dialog.getByLabel("Temporary password").getAttribute("type"),
    "text",
  );
  await dialog.getByLabel("Temporary password").fill(password);
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await dialog.waitFor({ state: "hidden", timeout: 30000 });
  await page
    .getByRole("textbox", { name: "Search records" })
    .fill("UI verification learner");
  await page
    .getByRole("cell", { name: "UI verification learner", exact: true })
    .waitFor({ timeout: 30000 });
  const learnerRow = page.getByRole("row", { name: /UI verification learner/ });
  assert.equal(
    await page.getByRole("columnheader", { name: "User ID" }).count(),
    0,
  );
  const [created] =
    await sql`SELECT id,code,phone FROM users WHERE email=${prefix + "-student@example.invalid"}`;
  assert.match(created.id, /^[0-9a-f-]{36}$/i);
  assert.equal(created.code, null);
  assert.equal(created.phone, "9876543210");
  console.log("PASS create user through the browser form");
  await page.getByRole("button", { name: "Import learners from CSV" }).click();
  await dialog.getByLabel("CSV file").setInputFiles({
    name: "students.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      `name,email,phone\nImported learner,${prefix}-import@example.invalid,9876543211\nInvalid learner,not-an-email,9876543212`,
    ),
  });
  await dialog.getByLabel("Temporary password").fill(password);
  await dialog
    .getByRole("button", { name: "Import learners", exact: true })
    .click();
  await dialog.getByText("Row 2: created").waitFor({ timeout: 30000 });
  await dialog.getByText(/Row 3: error/).waitFor();
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await dialog.waitFor({ state: "hidden" });
  console.log("PASS CSV import creates valid rows and reports invalid rows");
  await page.setViewportSize({ width: 360, height: 800 });
  for (const view of [
    "Overview",
    "People",
    "Batches",
    "Attendance",
    "Sessions",
    "Leave requests",
    "Feedback",
    "Reports",
    "Announcements",
    "Audit trail",
  ]) {
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page
      .locator("nav")
      .getByRole("button", { name: view, exact: true })
      .click();
    await page.waitForTimeout(350);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    );
    assert.equal(overflow, false, view + " overflows at 360px");
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page
    .locator("nav")
    .getByRole("button", { name: "Overview", exact: true })
    .click();
  await page
    .getByText("More time for what matters.")
    .waitFor({ state: "hidden" });
  await page.getByText("Active learners").waitFor({ timeout: 30000 });
  await page.screenshot({
    path: "tmp/screenshots/dashboard-mobile.png",
    fullPage: true,
    animations: "disabled",
  });
  await page.waitForLoadState("networkidle");
  const logoutResponse = page.waitForResponse((r) =>
    r.url().endsWith("/api/auth/logout"),
  );
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  const logoutResult = await logoutResponse;
  assert.equal(logoutResult.status(), 200, await logoutResult.text());
  await page
    .getByRole("heading", { name: "Welcome back.", exact: true })
    .waitFor();
  await page.screenshot({
    path: "tmp/screenshots/login-mobile.png",
    fullPage: true,
  });
  assert.deepEqual(errors, []);
  console.log(
    "PASS desktop login, dashboard, logout and visible screens at 360px without page overflow or browser errors",
  );
} finally {
  await browser.close();
  const testUsers =
    await sql`SELECT id FROM users WHERE id=${id} OR email LIKE ${prefix + "%"}`;
  const ids = testUsers.map((u) => u.id);
  await sql.begin(async (tx) => {
    await tx`DELETE FROM auth_sessions WHERE user_id=ANY(${ids})`;
    await tx`DELETE FROM audit_logs WHERE actor_id=ANY(${ids})`;
    await tx`DELETE FROM users WHERE id=ANY(${ids})`;
  });
  await sql.end();
  console.log("Browser verification accounts removed.");
}
