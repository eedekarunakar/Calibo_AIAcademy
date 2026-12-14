import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { db } from "./db";
import { AppError, requireRule } from "./rules";
export type User = {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "TRAINER" | "STUDENT";
  must_change_password: boolean;
  phone: string;
  photo_url: string;
  code: string;
  specialization: string;
};
export const hash = (s: string) => createHash("sha256").update(s).digest("hex");
function secret() {
  requireRule(
    (process.env.JWT_SECRET?.length || 0) >= 32,
    "Authentication is not configured.",
    503,
  );
  return new TextEncoder().encode(process.env.JWT_SECRET!);
}
const cookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
};
export async function audit(
  actor: string | null,
  action: string,
  entity: string,
  entityId: string | null = null,
) {
  await db()`INSERT INTO audit_logs(actor_id,action,entity,entity_id) VALUES(${actor},${action},${entity},${entityId})`;
}
export async function rateLimit(key: string, max: number, seconds: number) {
  const [row] =
    await db()`INSERT INTO rate_limits(key,count,reset_at) VALUES(${key},1,now()+${seconds}*interval '1 second') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN rate_limits.reset_at<=now() THEN 1 ELSE rate_limits.count+1 END,reset_at=CASE WHEN rate_limits.reset_at<=now() THEN now()+${seconds}*interval '1 second' ELSE rate_limits.reset_at END RETURNING count`;
  requireRule(
    row.count <= max,
    "Too many attempts. Please try again later.",
    429,
  );
}
async function setAccess(user: User, sessionId: string) {
  const jwt = await new SignJWT({ role: user.role, sid: sessionId })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(secret());
  (await cookies()).set("tams_access", jwt, { ...cookieOptions, maxAge: 900 });
}
export async function createSession(user: User) {
  const token = randomBytes(48).toString("hex");
  const [s] =
    await db()`INSERT INTO auth_sessions(user_id,token_hash,expires_at) VALUES(${user.id},${hash(token)},now()+interval '7 days') RETURNING id`;
  await setAccess(user, s.id);
  (await cookies()).set("tams_refresh", token, {
    ...cookieOptions,
    maxAge: 604800,
  });
}
export async function currentUser(): Promise<User> {
  const token = (await cookies()).get("tams_access")?.value;
  if (!token) throw new AppError(401, "Please sign in.", "UNAUTHENTICATED");
  let payload;
  try {
    payload = (await jwtVerify(token, secret(), { algorithms: ["HS256"] }))
      .payload;
  } catch {
    throw new AppError(401, "Your session has expired.", "UNAUTHENTICATED");
  }
  const [user] =
    await db()`SELECT u.id,u.name,u.email,u.role,u.must_change_password,u.phone,u.photo_url,u.code,u.specialization FROM users u JOIN auth_sessions s ON s.user_id=u.id WHERE u.id=${payload.sub!} AND s.id=${String(payload.sid)} AND s.expires_at>now() AND u.active=true`;
  if (!user)
    throw new AppError(401, "Please sign in again.", "UNAUTHENTICATED");
  return user as User;
}
export async function refresh() {
  const token = (await cookies()).get("tams_refresh")?.value;
  requireRule(token, "Please sign in again.", 401);
  const next = randomBytes(48).toString("hex");
  const user = await db().begin(async (tx) => {
    const [session] =
      await tx`DELETE FROM auth_sessions WHERE token_hash=${hash(token)} AND expires_at>now() RETURNING user_id,expires_at`;
    requireRule(session, "Please sign in again.", 401);
    const [u] =
      await tx`SELECT id,name,email,role,must_change_password FROM users WHERE id=${session.user_id} AND active=true`;
    requireRule(u, "Please sign in again.", 401);
    const [s] =
      await tx`INSERT INTO auth_sessions(user_id,token_hash,expires_at) VALUES(${u.id},${hash(next)},${session.expires_at}) RETURNING id`;
    return { ...u, sid: s.id } as User & { sid: string };
  });
  await setAccess(user, user.sid);
  (await cookies()).set("tams_refresh", next, {
    ...cookieOptions,
    maxAge: 604800,
  });
}
export async function logout() {
  const jar = await cookies();
  const token = jar.get("tams_refresh")?.value;
  if (token)
    await db()`DELETE FROM auth_sessions WHERE token_hash=${hash(token)}`;
  jar.delete("tams_access");
  jar.delete("tams_refresh");
}
export async function login(email: string, password: string, ip: string) {
  await rateLimit("login:ip:" + hash(ip), 25, 900);
  await rateLimit("login:email:" + hash(email), 5, 900);
  const [u] = await db()`SELECT * FROM users WHERE email=${email}`;
  const good = await bcrypt.compare(
    password,
    u?.password_hash ||
      "$2b$12$C6UzMDM.H6dfI/f/IKcEe.2tvOM8T1QnkD.a5CgkX3kqQYhl8vP9K",
  );
  if (!u || !good || !u.active) {
    await audit(u?.id || null, "LOGIN_FAILED", "auth");
    throw new AppError(401, "Email or password is incorrect.");
  }
  await db()`DELETE FROM rate_limits WHERE key=${"login:email:" + hash(email)}`;
  await createSession(u as User);
  await audit(u.id, "LOGIN", "auth");
}
export async function allow(user: User, roles: User["role"][]) {
  if (!roles.includes(user.role)) {
    await audit(user.id, "PERMISSION_DENIED", "authorization");
    throw new AppError(
      403,
      "You do not have permission for this action.",
      "FORBIDDEN",
    );
  }
}
