import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { body, errorResponse, sameOrigin } from "@/lib/http";
import { list, dashboard } from "@/lib/queries";
import { mutate } from "@/lib/academy";
import { runCode } from "@/lib/judge";
import { requireRule } from "@/lib/rules";
export const runtime = "nodejs";
export const maxDuration = 60;
const hiddenReads = new Set([
  "problems",
  "submissions",
  "stock",
  "stockTransactions",
]);
const hiddenWrites = new Set([
  "problem",
  "review",
  "code",
  "stock",
  "stockTransaction",
]);
export async function GET(
  request: Request,
  { params }: { params: Promise<{ resource: string }> },
) {
  try {
    const user = await currentUser();
    requireRule(
      !user.must_change_password,
      "Please change your initial password first.",
      403,
    );
    const { resource } = await params;
    requireRule(
      !hiddenReads.has(resource),
      "Feature is currently unavailable.",
      404,
    );
    return NextResponse.json(
      resource === "dashboard"
        ? await dashboard(user)
        : await list(user, resource, new URL(request.url).searchParams),
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return errorResponse(e);
  }
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ resource: string }> },
) {
  try {
    sameOrigin(request);
    const user = await currentUser();
    requireRule(
      !user.must_change_password,
      "Please change your initial password first.",
      403,
    );
    const { resource } = await params;
    requireRule(
      !hiddenWrites.has(resource),
      "Feature is currently unavailable.",
      404,
    );
    const input = await body(request);
    return NextResponse.json(
      resource === "code"
        ? await runCode(user, input)
        : await mutate(user, resource, input),
    );
  } catch (e) {
    return errorResponse(e);
  }
}
