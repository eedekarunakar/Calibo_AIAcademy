import { db } from "./db";
import { allow, rateLimit, type User } from "./auth";
import { batchAccess } from "./academy";
import { schemas } from "./validation";
import { requireRule, AppError } from "./rules";
const languages = { python: 71, javascript: 63, c: 50, cpp: 54, java: 62 };
async function execute(
  language: keyof typeof languages,
  code: string,
  input: string,
) {
  const base = process.env.JUDGE0_URL;
  requireRule(
    base,
    "Code execution is not configured. Ask your administrator to connect Judge0.",
    503,
  );
  requireRule(
    new URL(base).protocol === "https:",
    "Judge0 requires HTTPS.",
    503,
  );
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (process.env.JUDGE0_API_KEY)
    headers["X-RapidAPI-Key"] = process.env.JUDGE0_API_KEY;
  if (process.env.JUDGE0_API_HOST)
    headers["X-RapidAPI-Host"] = process.env.JUDGE0_API_HOST;
  const response = await fetch(
    `${base.replace(/\/$/, "")}/submissions?base64_encoded=true&wait=true`,
    {
      method: "POST",
      headers,
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        language_id: languages[language],
        source_code: Buffer.from(code).toString("base64"),
        stdin: Buffer.from(input).toString("base64"),
        cpu_time_limit: 5,
        wall_time_limit: 8,
        memory_limit: 262144,
        max_processes_and_or_threads: 30,
        max_file_size: 64,
        enable_network: false,
      }),
    },
  );
  requireRule(response.ok, "The code execution service is unavailable.", 503);
  const r = await response.json();
  requireRule(
    r.status?.id >= 3,
    "The sandbox did not finish in time. Try again.",
    503,
  );
  const decode = (s: string | null) =>
    s ? Buffer.from(s, "base64").toString("utf8").slice(0, 64000) : "";
  return {
    status: r.status.description,
    status_id: r.status.id,
    stdout: decode(r.stdout),
    stderr: decode(r.stderr) || decode(r.compile_output),
    time: r.time,
  };
}
export async function runCode(user: User, input: unknown) {
  await allow(user, ["STUDENT"]);
  const v = schemas.code.parse(input);
  await rateLimit("code:" + user.id, 20, 60);
  const [p] = await db()`SELECT * FROM problems WHERE id=${v.problem_id}`;
  requireRule(p, "Problem not found.", 404);
  await batchAccess(user, p.batch_id, true);
  requireRule(
    p.languages.includes(v.language),
    "This language is not allowed for this problem.",
  );
  if (!v.submit) return execute(v.language, v.source_code, v.input);
  const tests =
    await db()`SELECT input,expected_output FROM test_cases WHERE problem_id=${p.id}`;
  requireRule(tests.length, "This assignment has no test cases.", 409);
  let passed = 0,
    verdict = "ACCEPTED";
  // Bounded parallel executions keep ten cases within a Vercel request budget.
  const results = await Promise.all(
    tests.map((t) => execute(v.language, v.source_code, t.input)),
  );
  for (let i = 0; i < tests.length; i++) {
    const r = results[i];
    if (
      r.status_id === 3 &&
      r.stdout.trimEnd() === tests[i].expected_output.trimEnd()
    )
      passed++;
    else if (verdict === "ACCEPTED")
      verdict =
        r.status_id === 3
          ? "WRONG_ANSWER"
          : r.status.toUpperCase().replaceAll(" ", "_");
  }
  const score = Math.round((passed / tests.length) * 10000) / 100;
  const [result] =
    await db()`INSERT INTO submissions(problem_id,student_id,language,source_code,verdict,passed_count,score,is_late) VALUES(${p.id},${user.id},${v.language},${v.source_code},${verdict},${passed},${score},${new Date() > new Date(p.due_at)}) RETURNING id,verdict,passed_count,score,is_late`;
  return { ...result, total_tests: tests.length };
}
