import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";
import { today } from "../src/lib/rules";
const sql = db(),
  base = process.env.APP_URL || "http://localhost:3000";
const prefix = "tams-check-" + randomBytes(5).toString("hex");
const password = randomBytes(20).toString("base64") + "7!";
const ids = [
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
  randomUUID(),
];
const roles = ["ADMIN", "TRAINER", "STUDENT", "TRAINER", "STUDENT"];
const batchIds = [randomUUID(), randomUUID()];
const jars: Record<string, string>[] = [{}, {}, {}, {}, {}];
let checks = 0;
const passed = (s: string) => {
  checks++;
  console.log("PASS " + s);
};
async function request(
  who: number,
  path: string,
  data?: unknown,
  expected = 200,
) {
  const response = await fetch(base + path, {
    method: data === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: base,
      Cookie: Object.entries(jars[who])
        .map(([k, v]) => `${k}=${v}`)
        .join("; "),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  });
  for (const cookie of response.headers.getSetCookie()) {
    const [pair] = cookie.split(";");
    const split = pair.indexOf("=");
    jars[who][pair.slice(0, split)] = pair.slice(split + 1);
  }
  const result = await response.json();
  assert.equal(response.status, expected, `${path}: ${JSON.stringify(result)}`);
  return result;
}
try {
  const encrypted = await bcrypt.hash(password, 12);
  await sql.begin(async (tx) => {
    for (let i = 0; i < ids.length; i++)
      await tx`INSERT INTO users(id,email,name,password_hash,role,code,must_change_password) VALUES(${ids[i]},${prefix + i + "@example.invalid"},${prefix + " " + roles[i]},${encrypted},${roles[i]},${prefix + i},false)`;
    for (let i = 0; i < 2; i++)
      await tx`INSERT INTO batches(id,name,course,start_date,end_date) VALUES(${batchIds[i]},${prefix + " batch " + i},'Verification','2020-01-01','2099-12-31')`;
    for (const [batchIndex, userIndex] of [
      [0, 1],
      [0, 2],
      [1, 3],
      [1, 4],
    ])
      await tx`INSERT INTO batch_members(batch_id,user_id,joined_on,is_primary) VALUES(${batchIds[batchIndex]},${ids[userIndex]},'2020-01-01',${roles[userIndex] === "TRAINER"})`;
  });
  for (let i = 0; i < ids.length; i++)
    await request(i, "/api/auth/login", {
      email: prefix + i + "@example.invalid",
      password,
    });
  passed("TC-01 login succeeds for all three roles");
  for (let i = 0; i < 3; i++) await request(i, "/api/v1/dashboard");
  passed("All three dashboards load from Supabase");
  const studentBatches = await request(2, "/api/v1/batches");
  assert.equal(studentBatches.total, 1);
  assert.equal(studentBatches.rows[0].id, batchIds[0]);
  await request(1, "/api/v1/members?batch=" + batchIds[1], undefined, 403);
  await request(2, "/api/v1/users", undefined, 403);
  await request(2, "/api/v1/stock", undefined, 403);
  await request(
    2,
    "/api/v1/attendance",
    {
      batch_id: batchIds[0],
      date: today(),
      records: [{ student_id: ids[2], status: "PRESENT" }],
    },
    403,
  );
  passed("TC-03/04 student writes and cross-batch reads are denied");
  const session = await request(1, "/api/v1/session", {
    batch_id: batchIds[0],
    trainer_id: ids[1],
    topic: "Integration check",
    session_date: today(),
    start_time: "09:00",
    end_time: "10:00",
  });
  const mark = {
    batch_id: batchIds[0],
    date: today(),
    records: [{ student_id: ids[2], status: "PRESENT" }],
  };
  await request(1, "/api/v1/attendance", mark);
  await request(1, "/api/v1/attendance", mark);
  const history = await request(2, "/api/v1/attendance");
  assert.equal(history.total, 1);
  const summary = await request(2, "/api/v1/attendanceSummary");
  assert.equal(Number(summary.rows[0].percentage), 100);
  passed(
    "TC-05 attendance upserts without duplicates and calculates correctly",
  );
  await request(1, "/api/v1/attendance", { ...mark, date: "2099-01-01" }, 400);
  await request(
    1,
    "/api/v1/attendance",
    { ...mark, records: [{ student_id: ids[4], status: "PRESENT" }] },
    400,
  );
  passed("TC-06 future attendance and foreign students are rejected");
  await request(
    2,
    "/api/v1/leave",
    {
      leave_type: "Personal",
      from_date: "2026-12-16",
      to_date: "2026-12-15",
      reason: "Validation check",
    },
    400,
  );
  const leave = await request(2, "/api/v1/leave", {
    leave_type: "Personal",
    from_date: today(),
    to_date: today(),
    reason: "Integration check",
  });
  await request(
    2,
    "/api/v1/leave",
    {
      leave_type: "Personal",
      from_date: today(),
      to_date: today(),
      reason: "Overlap",
    },
    409,
  );
  await request(0, "/api/v1/leaveDecision", {
    id: leave.id,
    status: "APPROVED",
    comment: "Integration approval",
  });
  assert.equal(
    (await request(2, "/api/v1/attendance")).rows[0].status,
    "LEAVE",
  );
  await request(
    0,
    "/api/v1/leaveDecision",
    { id: leave.id, status: "REJECTED" },
    409,
  );
  await request(1, "/api/v1/attendance", mark, 400);
  passed(
    "TC-08/09/10 leave validation, premarking, final decisions and override protection",
  );
  await request(1, "/api/v1/sessionStatus", {
    id: session.id,
    status: "COMPLETED",
    covered_notes: "Tested workflows",
  });
  assert.equal(
    (await request(2, "/api/v1/sessions")).rows[0].status,
    "COMPLETED",
  );
  const feedback = {
    target_type: "SESSION",
    target_id: session.id,
    rating: 5,
    comment: "Verification feedback",
  };
  await request(2, "/api/v1/feedback", feedback);
  await request(2, "/api/v1/feedback", feedback, 409);
  passed("TC-11/12 session completion and duplicate feedback protection");
  const stock = await request(0, "/api/v1/stock", {
    name: prefix,
    category: "Verification",
    unit: "pieces",
    opening_qty: 2,
    min_level: 1,
  });
  const txn = {
    item_id: stock.id,
    type: "ISSUED",
    quantity: 3,
    txn_date: today(),
    party: prefix,
    remarks: "Verification",
  };
  await request(0, "/api/v1/stockTransaction", txn, 409);
  assert.equal(
    (await request(0, "/api/v1/stock?q=" + prefix)).rows[0].available_qty,
    2,
  );
  // Simultaneous issues serialize on the item row; only one can consume both units.
  const results = await Promise.allSettled([
    request(0, "/api/v1/stockTransaction", { ...txn, quantity: 2 }),
    request(0, "/api/v1/stockTransaction", { ...txn, quantity: 2 }),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    (await request(0, "/api/v1/stock?q=" + prefix)).rows[0].available_qty,
    0,
  );
  passed("TC-15 concurrent stock issues cannot make quantity negative");
  await request(0, "/api/v1/users?q=" + encodeURIComponent("' OR 1=1 --"));
  passed("TC-16 SQL-injection search remains parameterized");
  const oldRefresh = jars[2].tams_refresh;
  await request(2, "/api/auth/refresh", {});
  const nextRefresh = jars[2].tams_refresh;
  assert.notEqual(oldRefresh, nextRefresh);
  jars[2].tams_refresh = oldRefresh;
  await request(2, "/api/auth/refresh", {}, 401);
  jars[2].tams_refresh = nextRefresh;
  passed("TC-17 refresh rotates and replay is rejected");
  await request(2, "/api/auth/logout", {});
  await request(2, "/api/auth/me", undefined, 401);
  passed("Logout revokes the session");
  for (let i = 0; i < 5; i++)
    await request(
      4,
      "/api/auth/login",
      { email: prefix + 4 + "@example.invalid", password: "WrongPassword!" },
      401,
    );
  await request(
    4,
    "/api/auth/login",
    { email: prefix + 4 + "@example.invalid", password },
    429,
  );
  passed("TC-02 fifth failure enforces the account lock");
  console.log(`${checks} integration checks passed.`);
} finally {
  await sql.begin(async (tx) => {
    await tx`DELETE FROM password_resets WHERE user_id=ANY(${ids})`;
    await tx`DELETE FROM auth_sessions WHERE user_id=ANY(${ids})`;
    await tx`DELETE FROM audit_logs WHERE actor_id=ANY(${ids})`;
    await tx`DELETE FROM stock_transactions WHERE recorded_by=ANY(${ids})`;
    await tx`DELETE FROM stock_items WHERE name=${prefix}`;
    await tx`DELETE FROM submissions WHERE student_id=ANY(${ids})`;
    await tx`DELETE FROM test_cases WHERE problem_id IN (SELECT id FROM problems WHERE created_by=ANY(${ids}))`;
    await tx`DELETE FROM problems WHERE created_by=ANY(${ids})`;
    await tx`DELETE FROM announcements WHERE created_by=ANY(${ids})`;
    await tx`DELETE FROM feedback WHERE from_user_id=ANY(${ids})`;
    await tx`DELETE FROM attendance WHERE student_id=ANY(${ids})`;
    await tx`DELETE FROM leaves WHERE user_id=ANY(${ids})`;
    await tx`DELETE FROM sessions WHERE batch_id=ANY(${batchIds})`;
    await tx`DELETE FROM batch_members WHERE user_id=ANY(${ids})`;
    await tx`DELETE FROM batches WHERE id=ANY(${batchIds})`;
    await tx`DELETE FROM users WHERE id=ANY(${ids})`;
  });
  await sql.end();
  console.log("Temporary verification records removed.");
}
