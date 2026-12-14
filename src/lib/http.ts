import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, requireRule } from "./rules";
export async function body(request: Request) {
  const raw = await request.text();
  requireRule(Buffer.byteLength(raw) <= 2100000, "Request is too large.", 413);
  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError(400, "Invalid JSON.");
  }
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const expected = process.env.APP_URL || new URL(request.url).origin;
  requireRule(
    origin === new URL(expected).origin,
    "Request origin is not allowed.",
    403,
  );
}
export function errorResponse(error: unknown) {
  if (error instanceof ZodError)
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: error.issues
            .map((x) => `${x.path.join(".")}: ${x.message}`)
            .join("; "),
        },
      },
      { status: 400 },
    );
  if (error instanceof AppError)
    return NextResponse.json(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  const code = (error as { code?: string })?.code;
  if (code === "23505")
    return NextResponse.json(
      { error: { code: "CONFLICT", message: "This record already exists." } },
      { status: 409 },
    );
  if (code === "23503" || code === "23514")
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "The record conflicts with related data. Check your input.",
        },
      },
      { status: 400 },
    );
  console.error("TAMS request failed", code || "INTERNAL_ERROR");
  return NextResponse.json(
    {
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "The service is temporarily unavailable. Please try again.",
      },
    },
    { status: 503 },
  );
}
