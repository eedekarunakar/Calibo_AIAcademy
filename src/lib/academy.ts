import { db } from "./db";
import { allow, audit, type User } from "./auth";
import {
  AppError,
  requireRule,
  today,
  validateAttendanceDate,
  validateTransition,
} from "./rules";
import { schemas } from "./validation";
import bcrypt from "bcryptjs";
import { mailConfigured, sendMail } from "./mail";
import type postgres from "postgres";
import { parseCSV } from "./csv";
import { z } from "zod";
import { passwordSchema } from "./validation";
type Sql = ReturnType<typeof db>;
type Tx = postgres.TransactionSql;
export async function batchAccess(
  user: User,
  batchId: string,
  write = false,
  reason?: string,
  sql: Sql | Tx = db(),
) {
  const [b] =
    await sql`SELECT id,name,start_date::text,end_date::text,status FROM batches WHERE id=${batchId}`;
  requireRule(b, "Batch not found.", 404);
  if (user.role !== "ADMIN") {
    const member =
      await sql`SELECT 1 FROM batch_members WHERE batch_id=${batchId} AND user_id=${user.id} AND left_on IS NULL`;
    if (!member.length) {
      await audit(user.id, "PERMISSION_DENIED", "batches", batchId);
      throw new AppError(403, "This batch is not assigned to you.");
    }
  }
  if (write)
    requireRule(
      b.status === "ACTIVE" || (user.role === "ADMIN" && reason?.trim()),
      "Closed batches require an administrator correction with a reason.",
      409,
    );
  return b;
}
async function log(
  tx: Tx,
  u: User,
  action: string,
  entity: string,
  entityId: string,
  oldValue: unknown,
  newValue: unknown,
) {
  await tx`INSERT INTO audit_logs(actor_id,action,entity,entity_id,old_value,new_value) VALUES(${u.id},${action},${entity},${entityId},${tx.json((oldValue ?? null) as never)},${tx.json((newValue ?? null) as never)})`;
}
export async function mutate(
  user: User,
  action: string,
  input: unknown,
): Promise<unknown> {
  const sql = db();
  switch (action) {
    case "importUsers": {
      await allow(user, ["ADMIN"]);
      const v = z
        .object({ csv: z.string().max(2000000), password: passwordSchema })
        .strict()
        .parse(input);
      const records = parseCSV(v.csv.replace(/^\uFEFF/, ""));
      requireRule(
        records.length > 1 && records.length <= 21,
        "Import 1–20 learners at a time.",
      );
      const headers = records[0].map((s) => s.trim().toLowerCase());
      requireRule(
        ["name", "email", "phone"].every((s) => headers.includes(s)),
        "CSV requires name,email,phone headers. Optional header: code.",
      );
      requireRule(
        headers.every((s) => ["name", "email", "code", "phone"].includes(s)),
        "Unknown CSV column. Use name,email,code,phone.",
      );
      const results = [];
      for (let i = 1; i < records.length; i++) {
        try {
          requireRule(
            records[i].length === headers.length,
            "Column count does not match the header.",
          );
          const row = Object.fromEntries(
            headers.map((h, n) => [h, records[i][n]]),
          );
          await mutate(user, "user", {
            ...row,
            role: "STUDENT",
            password: v.password,
          });
          results.push({ row: i + 1, status: "created" });
        } catch (e) {
          results.push({
            row: i + 1,
            status: "error",
            message:
              e instanceof z.ZodError
                ? e.issues
                    .map((x) => x.path.join(".") + ": " + x.message)
                    .join("; ")
                : e instanceof AppError
                  ? e.message
                  : (e as { code?: string })?.code === "23505"
                    ? "Email or ID already exists."
                    : "Could not import this row.",
          });
        }
      }
      return { results };
    }
    case "user": {
      await allow(user, ["ADMIN"]);
      const v = schemas.user.parse(input);
      requireRule(v.id || v.password, "An initial password is required.");
      const encrypted = v.password ? await bcrypt.hash(v.password, 12) : null;
      return sql.begin(async (tx) => {
        let row;
        if (v.id) {
          const [old] =
            await tx`SELECT id,name,email,role,code,active FROM users WHERE id=${v.id} FOR UPDATE`;
          requireRule(
            old && old.role !== "ADMIN",
            "Only learner and trainer records can be edited.",
          );
          requireRule(
            old.role === v.role,
            "A user role cannot change after creation.",
          );
          [row] =
            await tx`UPDATE users SET name=${v.name},email=${v.email},code=${v.code || null},phone=${v.phone},specialization=${v.specialization},active=${v.active},password_hash=COALESCE(${encrypted},password_hash),must_change_password=CASE WHEN ${encrypted}::text IS NOT NULL THEN true ELSE must_change_password END,updated_at=now() WHERE id=${v.id} RETURNING id`;
          if (!v.active || encrypted)
            await tx`DELETE FROM auth_sessions WHERE user_id=${v.id}`;
          await log(tx, user, "UPDATE", "users", row.id, old, {
            name: v.name,
            email: v.email,
            active: v.active,
          });
        } else {
          [row] =
            await tx`INSERT INTO users(name,email,password_hash,role,code,phone,specialization) VALUES(${v.name},${v.email},${encrypted!},${v.role},${v.code || null},${v.phone},${v.specialization}) RETURNING id`;
          await log(tx, user, "CREATE", "users", row.id, null, {
            name: v.name,
            role: v.role,
          });
        }
        return row;
      });
    }
    case "batch": {
      await allow(user, ["ADMIN"]);
      const v = schemas.batch.parse(input);
      requireRule(
        v.end_date >= v.start_date,
        "End date must follow start date.",
      );
      return sql.begin(async (tx) => {
        let row;
        if (v.id) {
          const old = await batchAccess(user, v.id, true, v.reason, tx);
          requireRule(
            old.status !== "CLOSED" || v.status === "CLOSED",
            "Closed batches cannot be reopened.",
          );
          const outside =
            await tx`SELECT 1 FROM sessions WHERE batch_id=${v.id} AND (session_date<${v.start_date} OR session_date>${v.end_date}) LIMIT 1`;
          requireRule(
            !outside.length,
            "Existing sessions fall outside these dates.",
          );
          [row] =
            await tx`UPDATE batches SET name=${v.name},course=${v.course},start_date=${v.start_date},end_date=${v.end_date},status=${v.status} WHERE id=${v.id} RETURNING id`;
          await log(tx, user, "UPDATE", "batches", row.id, old, v);
        } else {
          [row] =
            await tx`INSERT INTO batches(name,course,start_date,end_date) VALUES(${v.name},${v.course},${v.start_date},${v.end_date}) RETURNING id`;
          await log(tx, user, "CREATE", "batches", row.id, null, v);
        }
        return row;
      });
    }
    case "member": {
      await allow(user, ["ADMIN"]);
      const v = schemas.member.parse(input);
      return sql.begin(async (tx) => {
        await batchAccess(user, v.batch_id, true, v.reason, tx);
        const [u] =
          await tx`SELECT role FROM users WHERE id=${v.user_id} AND active=true FOR UPDATE`;
        requireRule(
          u && u.role !== "ADMIN",
          "Choose an active learner or trainer.",
        );
        if (v.remove) {
          await tx`UPDATE batch_members SET left_on=${today()},is_primary=false WHERE batch_id=${v.batch_id} AND user_id=${v.user_id}`;
        } else {
          if (u.role === "STUDENT") {
            const existing =
              await tx`SELECT 1 FROM batch_members m JOIN batches b ON b.id=m.batch_id WHERE m.user_id=${v.user_id} AND m.left_on IS NULL AND b.status='ACTIVE' AND b.id<>${v.batch_id}`;
            requireRule(
              !existing.length,
              "Learner already belongs to an active batch.",
            );
          }
          requireRule(
            !v.is_primary || u.role === "TRAINER",
            "Only a trainer can be primary.",
          );
          if (v.is_primary)
            await tx`UPDATE batch_members SET is_primary=false WHERE batch_id=${v.batch_id}`;
          await tx`INSERT INTO batch_members(batch_id,user_id,is_primary,joined_on) VALUES(${v.batch_id},${v.user_id},${v.is_primary},${today()}) ON CONFLICT(batch_id,user_id) DO UPDATE SET left_on=NULL,is_primary=excluded.is_primary`;
        }
        await log(
          tx,
          user,
          v.remove ? "REMOVE_MEMBER" : "ASSIGN_MEMBER",
          "batches",
          v.batch_id,
          null,
          v,
        );
        return { ok: true };
      });
    }
    case "session": {
      await allow(user, ["ADMIN", "TRAINER"]);
      const v = schemas.session.parse(input);
      return sql.begin(async (tx) => {
        const b = await batchAccess(user, v.batch_id, true, v.reason, tx);
        requireRule(
          v.session_date >= b.start_date && v.session_date <= b.end_date,
          "Session must be within batch dates.",
        );
        requireRule(
          v.end_time > v.start_time,
          "End time must be after start time.",
        );
        const assigned =
          await tx`SELECT 1 FROM batch_members m JOIN users u ON u.id=m.user_id WHERE m.batch_id=${v.batch_id} AND m.user_id=${v.trainer_id} AND u.role='TRAINER' AND u.active=true AND m.left_on IS NULL`;
        requireRule(
          assigned.length,
          "Choose a trainer assigned to this batch.",
        );
        let row;
        if (v.id) {
          const [old] =
            await tx`SELECT * FROM sessions WHERE id=${v.id} FOR UPDATE`;
          requireRule(old, "Session not found.", 404);
          await batchAccess(user, old.batch_id, true, v.reason, tx);
          requireRule(
            old.status === "PLANNED",
            "Only planned sessions may be edited.",
          );
          requireRule(
            old.batch_id === v.batch_id,
            "A session cannot move to a different batch.",
          );
          [row] =
            await tx`UPDATE sessions SET topic=${v.topic},description=${v.description},session_date=${v.session_date},start_time=${v.start_time},end_time=${v.end_time},trainer_id=${v.trainer_id} WHERE id=${v.id} RETURNING id`;
          await log(tx, user, "UPDATE", "sessions", row.id, old, v);
        } else {
          [row] =
            await tx`INSERT INTO sessions(batch_id,trainer_id,topic,description,session_date,start_time,end_time) VALUES(${v.batch_id},${v.trainer_id},${v.topic},${v.description},${v.session_date},${v.start_time},${v.end_time}) RETURNING id`;
          await log(tx, user, "CREATE", "sessions", row.id, null, v);
        }
        await tx`INSERT INTO attendance(batch_id,student_id,session_date,status,marked_by) SELECT ${v.batch_id},m.user_id,${v.session_date},'LEAVE',${user.id} FROM batch_members m JOIN users u ON u.id=m.user_id WHERE m.batch_id=${v.batch_id} AND u.role='STUDENT' AND m.joined_on<=${v.session_date} AND (m.left_on IS NULL OR m.left_on>=${v.session_date}) AND EXISTS(SELECT 1 FROM leaves l WHERE l.user_id=m.user_id AND l.status='APPROVED' AND ${v.session_date} BETWEEN l.from_date AND l.to_date) ON CONFLICT(batch_id,student_id,session_date) DO UPDATE SET status='LEAVE'`;
        return row;
      });
    }
    case "sessionStatus": {
      await allow(user, ["ADMIN", "TRAINER"]);
      const v = schemas.sessionStatus.parse(input);
      return sql.begin(async (tx) => {
        const [old] =
          await tx`SELECT *,session_date::text AS date FROM sessions WHERE id=${v.id} FOR UPDATE`;
        requireRule(old, "Session not found.", 404);
        await batchAccess(user, old.batch_id, true, v.reason, tx);
        validateTransition(old.status, v.status, "session");
        requireRule(
          v.status !== "COMPLETED" || old.date <= today(),
          "Future sessions cannot be completed.",
        );
        requireRule(
          v.status !== "COMPLETED" || v.covered_notes.trim(),
          "Record the topics covered.",
        );
        await tx`UPDATE sessions SET status=${v.status},covered_notes=${v.covered_notes} WHERE id=${v.id}`;
        await log(tx, user, "STATUS", "sessions", v.id, old, v);
        return { ok: true };
      });
    }
    case "attendance": {
      await allow(user, ["ADMIN", "TRAINER"]);
      const v = schemas.attendance.parse(input);
      return sql.begin(async (tx) => {
        const b = await batchAccess(user, v.batch_id, true, v.reason, tx);
        validateAttendanceDate(
          v.date,
          b.start_date,
          b.end_date,
          user.role,
          v.reason,
        );
        const sessions =
          await tx`SELECT id FROM sessions WHERE batch_id=${v.batch_id} AND session_date=${v.date} AND status<>'CANCELLED' FOR SHARE`;
        requireRule(
          sessions.length,
          "Attendance requires a scheduled session on this date.",
        );
        const members =
          await tx`SELECT m.user_id FROM batch_members m JOIN users u ON u.id=m.user_id WHERE m.batch_id=${v.batch_id} AND u.role='STUDENT' AND m.joined_on<=${v.date} AND (m.left_on IS NULL OR m.left_on>=${v.date})`;
        requireRule(
          new Set(v.records.map((r) => r.student_id)).size === v.records.length,
          "Duplicate learners in request.",
        );
        requireRule(
          v.records.every((r) =>
            members.some((m) => m.user_id === r.student_id),
          ),
          "A learner does not belong to this batch.",
        );
        const old =
          await tx`SELECT * FROM attendance WHERE batch_id=${v.batch_id} AND session_date=${v.date}`;
        for (const r of v.records) {
          const leave =
            await tx`SELECT 1 FROM leaves WHERE user_id=${r.student_id} AND status='APPROVED' AND ${v.date} BETWEEN from_date AND to_date`;
          requireRule(
            !leave.length || r.status === "LEAVE",
            "Approved leave must remain marked Leave.",
          );
          await tx`INSERT INTO attendance(batch_id,student_id,session_date,status,marked_by) VALUES(${v.batch_id},${r.student_id},${v.date},${r.status},${user.id}) ON CONFLICT(batch_id,student_id,session_date) DO UPDATE SET status=excluded.status,marked_by=excluded.marked_by,marked_at=now()`;
        }
        await log(tx, user, "MARK", "attendance", v.batch_id, old, v);
        return { saved: v.records.length };
      });
    }
    case "leave": {
      await allow(user, ["TRAINER", "STUDENT"]);
      const v = schemas.leave.parse(input);
      requireRule(v.to_date >= v.from_date, "End date must follow start date.");
      return sql.begin(async (tx) => {
        await tx`SELECT id FROM users WHERE id=${user.id} FOR UPDATE`;
        const overlaps =
          await tx`SELECT 1 FROM leaves WHERE user_id=${user.id} AND status IN ('PENDING','APPROVED') AND from_date<=${v.to_date} AND to_date>=${v.from_date}`;
        requireRule(
          !overlaps.length,
          "This overlaps an existing pending or approved leave.",
          409,
        );
        const [row] =
          await tx`INSERT INTO leaves(user_id,leave_type,from_date,to_date,reason) VALUES(${user.id},${v.leave_type},${v.from_date},${v.to_date},${v.reason}) RETURNING id`;
        await log(tx, user, "CREATE", "leaves", row.id, null, v);
        return row;
      });
    }
    case "leaveDecision": {
      const v = schemas.leaveDecision.parse(input);
      if (v.status !== "CANCELLED") await allow(user, ["ADMIN"]);
      const result = await sql.begin(async (tx) => {
        const [old] =
          await tx`SELECT *,from_date::text AS start,to_date::text AS finish FROM leaves WHERE id=${v.id} FOR UPDATE`;
        requireRule(old, "Leave not found.", 404);
        requireRule(
          v.status !== "CANCELLED" || old.user_id === user.id,
          "You can only cancel your own leave.",
          403,
        );
        validateTransition(old.status, v.status, "leave");
        if (v.status === "APPROVED") {
          const closed =
            await tx`SELECT 1 FROM batch_members m JOIN batches b ON b.id=m.batch_id WHERE m.user_id=${old.user_id} AND b.status='CLOSED' AND b.start_date<=${old.finish} AND b.end_date>=${old.start}`;
          requireRule(
            !closed.length || v.comment.trim(),
            "Approval affecting a closed batch requires a correction comment.",
          );
          await tx`INSERT INTO attendance(batch_id,student_id,session_date,status,marked_by) SELECT DISTINCT s.batch_id,${old.user_id}::uuid,s.session_date,'LEAVE',${user.id}::uuid FROM sessions s JOIN batch_members m ON m.batch_id=s.batch_id JOIN users u ON u.id=m.user_id WHERE m.user_id=${old.user_id} AND u.role='STUDENT' AND s.status<>'CANCELLED' AND s.session_date BETWEEN ${old.start} AND ${old.finish} AND s.session_date>=m.joined_on AND (m.left_on IS NULL OR s.session_date<=m.left_on) ON CONFLICT(batch_id,student_id,session_date) DO UPDATE SET status='LEAVE',marked_by=excluded.marked_by,marked_at=now()`;
        }
        await tx`UPDATE leaves SET status=${v.status},decided_by=${user.id},decided_at=now(),decision_comment=${v.comment} WHERE id=${v.id}`;
        await log(tx, user, "DECIDE", "leaves", v.id, old, v);
        const [u] = await tx`SELECT email FROM users WHERE id=${old.user_id}`;
        return { email: u.email };
      });
      let notification = "not_configured";
      if (mailConfigured()) {
        try {
          await sendMail(
            result.email,
            "TAMS leave update",
            `Your leave request is ${v.status.toLowerCase()}. ${v.comment}`,
          );
          notification = "sent";
        } catch {
          notification = "failed";
        }
      }
      return { ok: true, notification };
    }
    case "feedback": {
      await allow(user, ["STUDENT", "TRAINER"]);
      const v = schemas.feedback.parse(input);
      if (v.target_type === "SESSION") {
        requireRule(
          user.role === "STUDENT",
          "Only learners may rate sessions.",
          403,
        );
        const [s] =
          await sql`SELECT batch_id,status FROM sessions WHERE id=${v.target_id}`;
        requireRule(
          s && s.status === "COMPLETED",
          "Choose a completed session.",
        );
        await batchAccess(user, s.batch_id);
      } else {
        requireRule(
          (user.role === "STUDENT" && v.target_type === "TRAINER") ||
            (user.role === "TRAINER" && v.target_type === "STUDENT"),
          "Invalid feedback target.",
          403,
        );
        const shared =
          await sql`SELECT 1 FROM batch_members a JOIN batch_members b ON a.batch_id=b.batch_id JOIN users u ON u.id=b.user_id WHERE a.user_id=${user.id} AND b.user_id=${v.target_id} AND u.role=${v.target_type} AND a.left_on IS NULL AND b.left_on IS NULL`;
        requireRule(
          shared.length,
          "Feedback is limited to your assigned batches.",
          403,
        );
      }
      return sql.begin(async (tx) => {
        const [r] =
          await tx`INSERT INTO feedback(from_user_id,target_type,target_id,rating,comment) VALUES(${user.id},${v.target_type},${v.target_id},${v.rating},${v.comment}) RETURNING id`;
        await log(tx, user, "CREATE", "feedback", r.id, null, v);
        return r;
      });
    }
    case "announcement": {
      await allow(user, ["ADMIN"]);
      const v = schemas.announcement.parse(input);
      requireRule(
        (v.audience === "BATCH") === !!v.batch_id,
        "Batch audience requires a batch.",
      );
      return sql.begin(async (tx) => {
        const [r] =
          await tx`INSERT INTO announcements(title,body,audience,batch_id,created_by) VALUES(${v.title},${v.body},${v.audience},${v.batch_id},${user.id}) RETURNING id`;
        await log(tx, user, "CREATE", "announcements", r.id, null, v);
        return r;
      });
    }
    case "problem": {
      await allow(user, ["ADMIN", "TRAINER"]);
      const v = schemas.problem.parse(input);
      await batchAccess(user, v.batch_id, true);
      return sql.begin(async (tx) => {
        const [r] =
          await tx`INSERT INTO problems(batch_id,created_by,title,statement,sample_input,sample_output,languages,due_at) VALUES(${v.batch_id},${user.id},${v.title},${v.statement},${v.sample_input},${v.sample_output},${v.languages},${v.due_at}) RETURNING id`;
        for (const t of v.test_cases)
          await tx`INSERT INTO test_cases(problem_id,input,expected_output) VALUES(${r.id},${t.input},${t.expected_output})`;
        await log(tx, user, "CREATE", "problems", r.id, null, {
          title: v.title,
          batch_id: v.batch_id,
        });
        return r;
      });
    }
    case "review": {
      await allow(user, ["ADMIN", "TRAINER"]);
      const v = schemas.review.parse(input);
      return sql.begin(async (tx) => {
        const [r] =
          await tx`SELECT s.*,p.batch_id FROM submissions s JOIN problems p ON p.id=s.problem_id WHERE s.id=${v.id} FOR UPDATE OF s`;
        requireRule(r, "Submission not found.", 404);
        await batchAccess(user, r.batch_id, true, undefined, tx);
        await tx`UPDATE submissions SET score=${v.score},reviewer_comment=${v.comment},reviewed_by=${user.id} WHERE id=${v.id}`;
        await log(
          tx,
          user,
          "REVIEW",
          "submissions",
          v.id,
          { score: r.score, reviewer_comment: r.reviewer_comment },
          v,
        );
        return { ok: true };
      });
    }
    case "stock": {
      await allow(user, ["ADMIN"]);
      const v = schemas.stock.parse(input);
      return sql.begin(async (tx) => {
        let r;
        if (v.id) {
          const [old] =
            await tx`SELECT * FROM stock_items WHERE id=${v.id} FOR UPDATE`;
          requireRule(old, "Item not found.", 404);
          [r] =
            await tx`UPDATE stock_items SET name=${v.name},category=${v.category},unit=${v.unit},min_level=${v.min_level} WHERE id=${v.id} RETURNING id`;
          await log(tx, user, "UPDATE", "stock_items", r.id, old, v);
        } else {
          [r] =
            await tx`INSERT INTO stock_items(name,category,unit,opening_qty,available_qty,min_level) VALUES(${v.name},${v.category},${v.unit},${v.opening_qty},${v.opening_qty},${v.min_level}) RETURNING id`;
          await log(tx, user, "CREATE", "stock_items", r.id, null, v);
        }
        return r;
      });
    }
    case "stockTransaction": {
      await allow(user, ["ADMIN"]);
      const v = schemas.stockTransaction.parse(input);
      return sql.begin(async (tx) => {
        const [old] =
          await tx`SELECT * FROM stock_items WHERE id=${v.item_id} FOR UPDATE`;
        requireRule(old, "Item not found.", 404);
        requireRule(
          v.type !== "ISSUED" || old.available_qty >= v.quantity,
          "Issued quantity exceeds available stock.",
          409,
        );
        await tx`UPDATE stock_items SET available_qty=available_qty+${v.type === "RECEIVED" ? v.quantity : -v.quantity} WHERE id=${v.item_id}`;
        const [r] =
          await tx`INSERT INTO stock_transactions(item_id,type,quantity,txn_date,party,remarks,recorded_by) VALUES(${v.item_id},${v.type},${v.quantity},${v.txn_date},${v.party},${v.remarks},${user.id}) RETURNING id`;
        await log(tx, user, "TRANSACT", "stock_items", v.item_id, old, v);
        return r;
      });
    }
    case "profile": {
      const v = schemas.profile.parse(input);
      return sql.begin(async (tx) => {
        await tx`UPDATE users SET phone=${v.phone},photo_url=${v.photo_url},updated_at=now() WHERE id=${user.id}`;
        await log(tx, user, "UPDATE_PROFILE", "users", user.id, null, v);
        return { ok: true };
      });
    }
    default:
      throw new AppError(404, "Unknown action.");
  }
}
