import { db } from "./db";
import { allow, type User } from "./auth";
import { batchAccess } from "./academy";
import { requireRule, today, AppError } from "./rules";
import { z } from "zod";
export async function list(
  user: User,
  resource: string,
  params: URLSearchParams,
) {
  const sql = db();
  const page = z.coerce
      .number()
      .int()
      .min(1)
      .max(100000)
      .parse(params.get("page") || 1),
    limit = z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .parse(params.get("limit") || 20),
    offset = (page - 1) * limit;
  const q = (params.get("q") || "").slice(0, 100),
    batch = params.get("batch") || null;
  if (batch) {
    z.uuid().parse(batch);
    await batchAccess(user, batch);
  }
  const from = z.iso.date().parse(params.get("from") || "2000-01-01"),
    to = z.iso.date().parse(params.get("to") || "2100-12-31");
  const scope =
    user.role === "ADMIN"
      ? sql`true`
      : sql`EXISTS(SELECT 1 FROM batch_members scope WHERE scope.batch_id=b.id AND scope.user_id=${user.id} AND scope.left_on IS NULL)`;
  let rows;
  switch (resource) {
    case "batches":
      rows =
        await sql`SELECT b.*,b.start_date::text,b.end_date::text,count(*) OVER() AS total,(SELECT count(*) FROM batch_members m JOIN users u ON u.id=m.user_id WHERE m.batch_id=b.id AND m.left_on IS NULL AND u.role='STUDENT' AND u.active=true)::int AS students,(SELECT string_agg(u.name,', ' ORDER BY m.is_primary DESC,u.name) FROM batch_members m JOIN users u ON u.id=m.user_id WHERE m.batch_id=b.id AND m.left_on IS NULL AND u.role='TRAINER') AS trainers,(SELECT count(*) FROM sessions s WHERE s.batch_id=b.id AND s.status='COMPLETED')::int AS completed,(SELECT count(*) FROM sessions s WHERE s.batch_id=b.id AND s.status<>'CANCELLED')::int AS planned FROM batches b WHERE ${scope} AND (${batch}::uuid IS NULL OR b.id=${batch}) AND (b.name ILIKE ${"%" + q + "%"} OR b.course ILIKE ${"%" + q + "%"}) ORDER BY b.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "users": {
      await allow(user, ["ADMIN"]);
      const role = params.get("role") || null;
      const active = params.get("active") || null;
      rows =
        await sql`SELECT u.id,u.name,u.email,u.role,u.code,u.phone,u.specialization,u.active,count(*) OVER() AS total FROM users u WHERE (${role}::text IS NULL OR u.role=${role}) AND (${active}::text IS NULL OR u.active=(${active}='true')) AND (${batch}::uuid IS NULL OR EXISTS(SELECT 1 FROM batch_members m WHERE m.user_id=u.id AND m.batch_id=${batch} AND m.left_on IS NULL)) AND (u.name ILIKE ${"%" + q + "%"} OR u.email ILIKE ${"%" + q + "%"} OR u.code ILIKE ${"%" + q + "%"}) ORDER BY u.name LIMIT ${limit} OFFSET ${offset}`;
      break;
    }
    case "members": {
      requireRule(batch, "Choose a batch.");
      const date = z.iso.date().parse(params.get("date") || today());
      rows =
        await sql`SELECT u.id,u.name,u.role,u.code,m.is_primary,m.joined_on::text,m.left_on::text,a.status AS attendance_status,EXISTS(SELECT 1 FROM leaves l WHERE l.user_id=u.id AND l.status='APPROVED' AND ${date} BETWEEN l.from_date AND l.to_date) AS on_leave,count(*) OVER() AS total FROM batch_members m JOIN users u ON u.id=m.user_id LEFT JOIN attendance a ON a.batch_id=m.batch_id AND a.student_id=u.id AND a.session_date=${date} WHERE m.batch_id=${batch} AND m.joined_on<=${date} AND (m.left_on IS NULL OR m.left_on>=${date}) AND (${user.role}<>'STUDENT' OR u.id=${user.id} OR u.role='TRAINER') AND u.name ILIKE ${"%" + q + "%"} ORDER BY u.role,u.name LIMIT ${limit} OFFSET ${offset}`;
      break;
    }
    case "sessions":
      rows =
        await sql`SELECT s.*,s.session_date::text,s.start_time::text,s.end_time::text,b.name AS batch_name,u.name AS trainer_name,(s.status='PLANNED' AND s.session_date<${today()}) AS overdue,count(*) OVER() AS total FROM sessions s JOIN batches b ON b.id=s.batch_id JOIN users u ON u.id=s.trainer_id WHERE ${scope} AND (${batch}::uuid IS NULL OR b.id=${batch}) AND s.session_date BETWEEN ${from} AND ${to} AND (s.topic ILIKE ${"%" + q + "%"} OR b.name ILIKE ${"%" + q + "%"}) ORDER BY s.session_date DESC,s.start_time LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "attendance":
      rows =
        await sql`SELECT a.id,a.session_date::text,a.status,u.name AS student_name,u.code,b.name AS batch_name,count(*) OVER() AS total FROM attendance a JOIN batches b ON b.id=a.batch_id JOIN users u ON u.id=a.student_id WHERE ${scope} AND (${user.role}<>'STUDENT' OR a.student_id=${user.id}) AND (${batch}::uuid IS NULL OR b.id=${batch}) AND a.session_date BETWEEN ${from} AND ${to} AND EXISTS(SELECT 1 FROM sessions s WHERE s.batch_id=a.batch_id AND s.session_date=a.session_date AND s.status<>'CANCELLED') AND u.name ILIKE ${"%" + q + "%"} ORDER BY a.session_date DESC,u.name LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "attendanceSummary":
      rows =
        await sql`SELECT u.id,u.name AS student_name,u.code,b.name AS batch_name,w.working_days,p.present_days,CASE WHEN w.working_days=0 THEN 0 ELSE round(p.present_days*100.0/w.working_days,2) END AS percentage,count(*) OVER() AS total FROM batch_members m JOIN users u ON u.id=m.user_id JOIN batches b ON b.id=m.batch_id CROSS JOIN LATERAL(SELECT count(DISTINCT s.session_date)::int AS working_days FROM sessions s WHERE s.batch_id=b.id AND s.status<>'CANCELLED' AND s.session_date BETWEEN greatest(${from}::date,m.joined_on) AND least(${to}::date,${today()}::date,COALESCE(m.left_on,'2100-12-31'::date))) w CROSS JOIN LATERAL(SELECT count(*)::int AS present_days FROM attendance a WHERE a.batch_id=b.id AND a.student_id=u.id AND a.status='PRESENT' AND a.session_date BETWEEN greatest(${from}::date,m.joined_on) AND least(${to}::date,${today()}::date,COALESCE(m.left_on,'2100-12-31'::date)) AND EXISTS(SELECT 1 FROM sessions s WHERE s.batch_id=b.id AND s.session_date=a.session_date AND s.status<>'CANCELLED')) p WHERE ${scope} AND u.role='STUDENT' AND (${user.role}<>'STUDENT' OR u.id=${user.id}) AND (${batch}::uuid IS NULL OR b.id=${batch}) AND u.name ILIKE ${"%" + q + "%"} ORDER BY b.name,u.name LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "leaves":
      rows =
        await sql`SELECT l.*,l.from_date::text,l.to_date::text,u.name AS applicant,u.role,count(*) OVER() AS total FROM leaves l JOIN users u ON u.id=l.user_id WHERE (${user.role}='ADMIN' OR l.user_id=${user.id} OR (${user.role}='TRAINER' AND l.status='APPROVED' AND u.role='STUDENT' AND EXISTS(SELECT 1 FROM batch_members m JOIN batch_members t ON t.batch_id=m.batch_id WHERE m.user_id=l.user_id AND t.user_id=${user.id} AND t.left_on IS NULL AND m.left_on IS NULL))) AND (${batch}::uuid IS NULL OR EXISTS(SELECT 1 FROM batch_members m WHERE m.user_id=l.user_id AND m.batch_id=${batch})) AND l.from_date<=${to} AND l.to_date>=${from} AND (u.name ILIKE ${"%" + q + "%"} OR l.reason ILIKE ${"%" + q + "%"}) ORDER BY l.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "feedback":
      rows =
        await sql`SELECT f.*,u.name AS author,COALESCE(t.name,s.topic) AS target_name,count(*) OVER() AS total FROM feedback f JOIN users u ON u.id=f.from_user_id LEFT JOIN users t ON t.id=f.target_id AND f.target_type<>'SESSION' LEFT JOIN sessions s ON s.id=f.target_id AND f.target_type='SESSION' WHERE (${user.role}='ADMIN' OR f.from_user_id=${user.id} OR (f.target_type<>'SESSION' AND f.target_id=${user.id}) OR (${user.role}='TRAINER' AND s.trainer_id=${user.id})) AND f.created_at::date BETWEEN ${from} AND ${to} AND (${batch}::uuid IS NULL OR s.batch_id=${batch} OR EXISTS(SELECT 1 FROM batch_members m WHERE m.user_id=f.from_user_id AND m.batch_id=${batch})) AND (f.comment ILIKE ${"%" + q + "%"} OR u.name ILIKE ${"%" + q + "%"}) ORDER BY f.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "announcements":
      rows =
        await sql`SELECT a.*,b.name AS batch_name,count(*) OVER() AS total FROM announcements a LEFT JOIN batches b ON b.id=a.batch_id WHERE (${user.role}='ADMIN' OR a.audience IN ('ALL',${user.role}) OR (a.audience='BATCH' AND ${scope})) AND a.title ILIKE ${"%" + q + "%"} ORDER BY a.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "problems":
      rows =
        await sql`SELECT p.*,b.name AS batch_name,count(*) OVER() AS total FROM problems p JOIN batches b ON b.id=p.batch_id WHERE ${scope} AND (${batch}::uuid IS NULL OR b.id=${batch}) AND p.title ILIKE ${"%" + q + "%"} ORDER BY p.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "submissions":
      rows =
        await sql`SELECT s.*,p.title,b.name AS batch_name,u.name AS student_name,count(*) OVER() AS total FROM submissions s JOIN problems p ON p.id=s.problem_id JOIN batches b ON b.id=p.batch_id JOIN users u ON u.id=s.student_id WHERE ${scope} AND (${user.role}<>'STUDENT' OR s.student_id=${user.id}) AND (${batch}::uuid IS NULL OR b.id=${batch}) AND (p.title ILIKE ${"%" + q + "%"} OR u.name ILIKE ${"%" + q + "%"}) ORDER BY s.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "stock":
      await allow(user, ["ADMIN"]);
      rows =
        await sql`SELECT *,count(*) OVER() AS total FROM stock_items WHERE name ILIKE ${"%" + q + "%"} ORDER BY name LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "stockTransactions":
      await allow(user, ["ADMIN"]);
      rows =
        await sql`SELECT t.*,t.txn_date::text,i.name AS item_name,count(*) OVER() AS total FROM stock_transactions t JOIN stock_items i ON i.id=t.item_id WHERE t.txn_date BETWEEN ${from} AND ${to} AND i.name ILIKE ${"%" + q + "%"} ORDER BY t.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      break;
    case "audit":
      await allow(user, ["ADMIN"]);
      rows =
        await sql`SELECT a.*,u.name AS actor,count(*) OVER() AS total FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id WHERE a.created_at::date BETWEEN ${from} AND ${to} AND (a.action ILIKE ${"%" + q + "%"} OR a.entity ILIKE ${"%" + q + "%"}) ORDER BY a.created_at DESC LIMIT ${limit} OFFSET ${offset}`;
      break;
    default:
      throw new AppError(404, "Unknown resource.");
  }
  return { rows, total: Number(rows[0]?.total || 0), page, limit };
}
export async function dashboard(user: User) {
  const sql = db();
  const scope =
    user.role === "ADMIN"
      ? sql`true`
      : sql`EXISTS(SELECT 1 FROM batch_members m WHERE m.batch_id=b.id AND m.user_id=${user.id} AND m.left_on IS NULL)`;
  const [counts] =
    await sql`SELECT (SELECT count(*)::int FROM batches b WHERE ${scope} AND b.status='ACTIVE') AS batches,(SELECT count(DISTINCT u.id)::int FROM users u JOIN batch_members bm ON bm.user_id=u.id JOIN batches b ON b.id=bm.batch_id WHERE ${scope} AND u.role='STUDENT' AND u.active=true AND bm.left_on IS NULL) AS students,(SELECT count(*)::int FROM sessions s JOIN batches b ON b.id=s.batch_id WHERE ${scope} AND s.status='COMPLETED') AS completed,(SELECT count(*)::int FROM sessions s JOIN batches b ON b.id=s.batch_id WHERE ${scope} AND s.status='PLANNED') AS planned,(SELECT count(*)::int FROM leaves l WHERE l.status='PENDING' AND (${user.role}='ADMIN' OR l.user_id=${user.id})) AS pending_leaves,(SELECT count(*)::int FROM stock_items WHERE available_qty<min_level AND ${user.role}='ADMIN') AS low_stock,(SELECT count(*)::int FROM users WHERE role='TRAINER' AND active=true AND ${user.role}='ADMIN') AS trainers`;
  const upcoming =
    await sql`SELECT s.id,s.topic,s.session_date::text,s.start_time::text,b.name AS batch_name,u.name AS trainer_name FROM sessions s JOIN batches b ON b.id=s.batch_id JOIN users u ON u.id=s.trainer_id WHERE ${scope} AND s.status='PLANNED' AND s.session_date>=${today()} ORDER BY s.session_date,s.start_time LIMIT 5`;
  const [attendanceTotals] =
    await sql`WITH days AS (SELECT DISTINCT b.id AS batch_id,u.id AS student_id,s.session_date FROM batch_members m JOIN users u ON u.id=m.user_id JOIN batches b ON b.id=m.batch_id JOIN sessions s ON s.batch_id=b.id WHERE ${scope} AND u.role='STUDENT' AND (${user.role}<>'STUDENT' OR u.id=${user.id}) AND s.status<>'CANCELLED' AND s.session_date BETWEEN m.joined_on AND least(${today()}::date,COALESCE(m.left_on,'2100-12-31'::date))) SELECT count(*)::int AS working_days,count(*) FILTER(WHERE a.status='PRESENT')::int AS present_days,count(*) FILTER(WHERE d.session_date=${today()})::int AS today_expected,count(*) FILTER(WHERE d.session_date=${today()} AND a.status='PRESENT')::int AS today_present,count(*) FILTER(WHERE d.session_date=${today()} AND a.status IS NOT NULL)::int AS today_marked FROM days d LEFT JOIN attendance a ON a.batch_id=d.batch_id AND a.student_id=d.student_id AND a.session_date=d.session_date`;
  const announcements = await list(
    user,
    "announcements",
    new URLSearchParams({ limit: "3" }),
  );
  return {
    counts,
    upcoming,
    summary: [attendanceTotals],
    announcements: announcements.rows,
    today: today(),
    summaryTotal: 1,
    attendanceTotals,
  };
}
