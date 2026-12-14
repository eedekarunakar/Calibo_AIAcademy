export class AppError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "VALIDATION_ERROR",
  ) {
    super(message);
  }
}
export function requireRule(
  ok: unknown,
  message: string,
  status = 400,
): asserts ok {
  if (!ok) throw new AppError(status, message);
}
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.ACADEMY_TIMEZONE || "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function percentage(present: number, working: number) {
  return working ? Math.round((present / working) * 10000) / 100 : 0;
}
export function validateAttendanceDate(
  date: string,
  start: string,
  end: string,
  role: string,
  reason?: string,
) {
  requireRule(
    date <= today(),
    "Attendance cannot be marked for a future date.",
  );
  requireRule(
    date >= start && date <= end,
    "Date must be within the batch dates.",
  );
  requireRule(
    role === "ADMIN" || date === today(),
    "Only an administrator can correct a previous day.",
  );
  requireRule(
    role !== "ADMIN" || date === today() || !!reason?.trim(),
    "A correction reason is required.",
  );
}
export function validateTransition(
  current: string,
  next: string,
  kind: "leave" | "session",
) {
  const allowed =
    kind === "leave"
      ? current === "PENDING" &&
        ["APPROVED", "REJECTED", "CANCELLED"].includes(next)
      : current === "PLANNED" && ["COMPLETED", "CANCELLED"].includes(next);
  requireRule(allowed, "This record already has a final status.", 409);
}
export function csvCell(value: unknown) {
  const s = String(value ?? "");
  return (
    '"' + (/^[=+@\-\t\r]/.test(s) ? "'" : "") + s.replaceAll('"', '""') + '"'
  );
}
