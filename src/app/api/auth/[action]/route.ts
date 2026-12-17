import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import {
  currentUser,
  login,
  logout,
  refresh,
  hash,
  rateLimit,
  audit,
} from "@/lib/auth";
import { body, errorResponse, sameOrigin } from "@/lib/http";
import { db } from "@/lib/db";
import { requireRule, AppError } from "@/lib/rules";
import { passwordSchema } from "@/lib/validation";
import { mailConfigured, sendMail } from "@/lib/mail";
export const runtime = "nodejs";
export async function GET() {
  try {
    return NextResponse.json({ user: await currentUser() });
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ action: string }> },
) {
  try {
    sameOrigin(request);
    const { action } = await params;
    if (action === "refresh") {
      await refresh();
      return NextResponse.json({ ok: true });
    }
    if (action === "logout") {
      await logout();
      return NextResponse.json({ ok: true });
    }
    const input = await body(request);
    if (action === "login") {
      const v = z
        .object({
          email: z.email().transform((v) => v.toLowerCase().trim()),
          password: z.string().min(1).max(72),
        })
        .strict()
        .parse(input);
      await login(
        v.email,
        v.password,
        request.headers.get("x-vercel-forwarded-for") ||
          request.headers.get("x-forwarded-for")?.split(",")[0] ||
          "local",
      );
    } else if (action === "password") {
      const u = await currentUser();
      const v = z
        .object({ current: z.string().max(72), password: passwordSchema })
        .strict()
        .parse(input);
      const [row] =
        await db()`SELECT password_hash FROM users WHERE id=${u.id}`;
      await rateLimit("password:" + u.id, 5, 900);
      requireRule(
        await bcrypt.compare(v.current, row.password_hash),
        "Current password is incorrect.",
      );
      const encrypted = await bcrypt.hash(v.password, 12);
      await db().begin(async (tx) => {
        await tx`UPDATE users SET password_hash=${encrypted},must_change_password=false,updated_at=now() WHERE id=${u.id}`;
        await tx`DELETE FROM auth_sessions WHERE user_id=${u.id}`;
      });
      await logout();
      await audit(u.id, "PASSWORD_CHANGED", "users", u.id);
    } else if (action === "forgot") {
      const v = z
        .object({ email: z.email().transform((s) => s.toLowerCase()) })
        .strict()
        .parse(input);
      const resetKey = "reset:" + hash(v.email);
      try {
        await rateLimit(resetKey, 3, 1800);
      } catch (error) {
        if (error instanceof AppError && error.status === 429) {
          const [limit] =
            await db()`SELECT reset_at FROM rate_limits WHERE key=${resetKey}`;
          const retryAt = new Date(limit.reset_at).toLocaleTimeString("en-IN", {
            hour: "numeric",
            minute: "2-digit",
            timeZone: process.env.ACADEMY_TIMEZONE || "Asia/Kolkata",
          });
          throw new AppError(
            429,
            `Too many reset emails were requested. Try again after ${retryAt}.`,
          );
        }
        throw error;
      }
      requireRule(
        mailConfigured(),
        "Password reset email is not configured. Contact your administrator.",
        503,
      );
      const [u] =
        await db()`SELECT id FROM users WHERE email=${v.email} AND active=true`;
      if (u) {
        const token = randomBytes(32).toString("hex");
        await db().begin(async (tx) => {
          await tx`DELETE FROM password_resets WHERE user_id=${u.id}`;
          await tx`INSERT INTO password_resets(token_hash,user_id,expires_at) VALUES(${hash(token)},${u.id},now()+interval '30 minutes')`;
        });
        await sendMail(
          v.email,
          "Reset your Calibo AI Academy password",
          `Reset your Calibo AI Academy password within 30 minutes: ${process.env.APP_URL}/workspace?reset=${token}`,
        );
      }
    } else if (action === "reset") {
      const v = z
        .object({ token: z.string().length(64), password: passwordSchema })
        .strict()
        .parse(input);
      const encrypted = await bcrypt.hash(v.password, 12);
      await db().begin(async (tx) => {
        const [r] =
          await tx`DELETE FROM password_resets WHERE token_hash=${hash(v.token)} AND expires_at>now() RETURNING user_id`;
        requireRule(r, "Reset link is invalid or expired.");
        await tx`UPDATE users SET password_hash=${encrypted},must_change_password=false WHERE id=${r.user_id}`;
        await tx`DELETE FROM auth_sessions WHERE user_id=${r.user_id}`;
      });
    } else throw new AppError(404, "Unknown action.");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}
