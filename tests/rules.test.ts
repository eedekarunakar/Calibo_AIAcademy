import { test } from "node:test";
import assert from "node:assert/strict";
import {
  percentage,
  validateAttendanceDate,
  validateTransition,
  today,
  csvCell,
} from "../src/lib/rules";
import { schemas, passwordSchema } from "../src/lib/validation";
import { parseCSV } from "../src/lib/csv";

test("CSV supports quoted commas, embedded newlines and escaped quotes", () => {
  assert.deepEqual(
    parseCSV(
      'name,email\r\n"Last, First",test@example.com\r\n"A ""quoted""\nname",other@example.com',
    ),
    [
      ["name", "email"],
      ["Last, First", "test@example.com"],
      ['A "quoted"\nname', "other@example.com"],
    ],
  );
  assert.throws(() => parseCSV('name\n"unfinished'));
});
test("TC-07 attendance includes leave and absent days in the denominator", () => {
  assert.equal(percentage(18, 24), 75);
  assert.equal(percentage(0, 0), 0);
  assert.equal(percentage(1, 3), 33.33);
});
test("TC-06 future attendance is rejected", () => {
  assert.throws(() =>
    validateAttendanceDate("2099-01-01", "2000-01-01", "2100-01-01", "TRAINER"),
  );
});
test("previous-day correction needs admin role and reason", () => {
  assert.throws(() =>
    validateAttendanceDate("2020-01-01", "2019-01-01", "2100-01-01", "TRAINER"),
  );
  assert.throws(() =>
    validateAttendanceDate("2020-01-01", "2019-01-01", "2100-01-01", "ADMIN"),
  );
  assert.doesNotThrow(() =>
    validateAttendanceDate(
      "2020-01-01",
      "2019-01-01",
      "2100-01-01",
      "ADMIN",
      "Correcting register",
    ),
  );
});
test("today is a valid marking day within the batch", () => {
  assert.doesNotThrow(() =>
    validateAttendanceDate(today(), "2000-01-01", "2100-01-01", "TRAINER"),
  );
});
test("TC-10 leave decisions are final", () => {
  assert.doesNotThrow(() => validateTransition("PENDING", "APPROVED", "leave"));
  for (const status of ["APPROVED", "REJECTED", "CANCELLED"])
    assert.throws(() => validateTransition(status, "APPROVED", "leave"));
});
test("session completion cannot be repeated", () => {
  assert.doesNotThrow(() =>
    validateTransition("PLANNED", "COMPLETED", "session"),
  );
  assert.throws(() => validateTransition("COMPLETED", "CANCELLED", "session"));
});
test("strict schemas reject role escalation fields", () => {
  assert.equal(
    schemas.leave.safeParse({
      leave_type: "Sick",
      from_date: "2026-12-15",
      to_date: "2026-12-16",
      reason: "Unwell",
      status: "APPROVED",
    }).success,
    false,
  );
});
test("password policy and bounded code", () => {
  assert.equal(passwordSchema.safeParse("short").success, false);
  assert.equal(passwordSchema.safeParse("Training!2026").success, true);
  assert.equal(passwordSchema.safeParse("a".repeat(73) + "1!").success, false);
});
test("CSV protects spreadsheet formulas and escapes quotes", () => {
  assert.equal(csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell("Hello"), '"Hello"');
});
test("feedback rating and stock quantities are constrained", () => {
  assert.equal(
    schemas.feedback.safeParse({
      target_type: "SESSION",
      target_id: crypto.randomUUID(),
      rating: 6,
      comment: "test",
    }).success,
    false,
  );
  assert.equal(
    schemas.stockTransaction.safeParse({
      item_id: crypto.randomUUID(),
      type: "ISSUED",
      quantity: -1,
      txn_date: "2026-12-15",
      party: "Test",
      remarks: "Test",
    }).success,
    false,
  );
});
