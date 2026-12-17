# TAMS · Calibo AI Academy

Next.js frontend and backend, Supabase PostgreSQL, and Vercel deployment. This implementation follows the PDFs' academy workflows while using the user's requested stack instead of a separate Express service.

## Local setup

Use Node.js 24 LTS and npm.

```sh
npm ci
cp .env.example .env.local
# Configure DATABASE_URL, JWT_SECRET and APP_URL.
npm run db:migrate
# Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD for a new installation.
npm run db:admin
npm run dev
```

Open http://localhost:3000 for the branded public landing page and http://localhost:3000/workspace for academy sign-in. For production mode, run `npm run build` then `npm start`.

The public page uses the supplied Calibo AI Academy logo and program descriptions from the official academy website. It includes program foundations, audience pathways, FAQs and a workspace link. No student project team names or submission details from the source PDFs appear in the application.

**This workspace is already connected to Supabase and migrated.** The initial administrator email and generated temporary password are `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the ignored `.env.local` file. First sign-in requires changing the password. Remove the bootstrap password from that file afterward. No credentials are committed.

## Deploy to Vercel

1. Push the application to GitHub.
2. Open [Vercel New Project](https://vercel.com/new), import `eedekarunakar/Calibo_AIAcademy`, and select the branch containing the application. Framework: **Next.js**. Root: `./`. Node: **24**. Install: `npm ci`. Build: `npm run build`.
3. Add the following server environment variables:

| Variable           | Value                                                                                                                                            |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DATABASE_URL`     | Supabase **transaction pooler** URI, port 6543. Copy from local `.env.local`; special password characters must be percent-encoded (`@` → `%40`). |
| `JWT_SECRET`       | At least 32 cryptographically random characters. A generated value is already in local `.env.local`.                                             |
| `APP_URL`          | Exact HTTPS deployment origin, e.g. `https://your-project.vercel.app`.                                                                           |
| `ACADEMY_TIMEZONE` | `Asia/Kolkata`                                                                                                                                   |

4. Deploy. If the assigned hostname differs, correct `APP_URL` and redeploy before signing in: cross-origin mutations are rejected.
5. Sign in and change the temporary admin password. Add people, create a batch, assign students/trainers, and schedule a session before marking attendance.

`vercel.json` selects London functions near the supplied EU West 2 database and allows 60-second API requests. Do not run migrations on every build. Do not add `ADMIN_PASSWORD` to Vercel or put secrets in `NEXT_PUBLIC_*` variables.

The [Supabase connection guide](https://supabase.com/docs/guides/database/connecting-to-postgres) recommends the transaction pooler for serverless deployments. SSL certificate verification stays enabled; prepared statements are disabled for pooler compatibility.

## Features and permissions

| Area          | Admin                                                          | Trainer                                                 | Student                                       |
| ------------- | -------------------------------------------------------------- | ------------------------------------------------------- | --------------------------------------------- |
| People        | Create/edit/deactivate; temporary passwords; CSV import/export | Permitted roster                                        | Own profile and trainers                      |
| Batches       | Create/edit/close; assign/remove members                       | Assigned batches                                        | Own batches                                   |
| Attendance    | Reports and corrections with reasons                           | Same-day marking in assigned batches                    | Own history and percentage                    |
| Sessions      | Plan/edit/complete/cancel                                      | Assigned batch sessions                                 | Read schedule                                 |
| Leave         | Approve/reject pending requests                                | Apply/cancel own; approved student leave in own batches | Apply/cancel own                              |
| Feedback      | Read all                                                       | Give student feedback; read own/session feedback        | Rate assigned trainers and completed sessions |
| Coding        | Assignments and review                                         | Assigned batch problems and reviews                     | Write/run/submit assigned work                |
| Stock         | Items, receipt/issue, history and low-stock alerts             | —                                                       | —                                             |
| Announcements | Publish to all, role or batch                                  | Matching audience                                       | Matching audience                             |
| Reports       | Date/batch filters, CSV, print/PDF                             | Scoped records                                          | Own records                                   |
| Audit         | Read application audit trail                                   | —                                                       | —                                             |

Attendance = present days / distinct scheduled working days to date, rounded to two decimals. Approved leave and unmarked days remain in the denominator. Cancelled session dates are excluded when no other active session exists that day. Membership dates delimit applicable days. Approved leave is premarked both on approval and when a session is subsequently created.

Students may belong to one active batch. Closed batches cannot reopen; core corrections require admin reasons. Leave decisions and completed/cancelled session states are final. Stock changes lock the item row and save quantity, movement and audit entry in one transaction. User deactivation preserves history and revokes sessions.

Student CSV import uses `name,email,code,phone` headers (`phone` optional), at most 20 rows and a 2 MB CSV. Results identify errors per row; successful rows remain saved. Imported students change their temporary password at first login. CSV exports neutralize spreadsheet formulas.

## Optional service configuration

### Judge0

Set a trusted HTTPS `JUDGE0_URL`. For RapidAPI, also set `JUDGE0_API_KEY` and `JUDGE0_API_HOST`. Check provider language IDs in `src/lib/judge.ts`: Python 71, JavaScript 63, C 50, C++ 54, Java 62.

Requests specify 5-second CPU, 8-second wall time, 256 MB memory, 30 processes/threads, 64 KB file/output limit and disabled networking. The external provider must enforce these limits. PostgreSQL-backed throttling allows 20 run/submit requests per student per minute. Up to 10 hidden tests determine score/verdict; source, late flag and trainer reviews are saved. Hidden test inputs/outputs are never returned to students.

Without configuration, the app clearly reports execution unavailable. **Student code never executes on the Next.js/Vercel server.** Live Judge0 credentials are required to verify compilation, timeout and hidden-test execution end to end.

### Email

For Gmail, set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER` to the full Gmail address, `SMTP_PASSWORD` to a Google app password, and `SMTP_FROM` to `Calibo AI Academy <your-account@gmail.com>`. Add these as sensitive production environment variables in Vercel and redeploy. Google app passwords require 2-Step Verification. Port 465 uses implicit TLS. Reset tokens are hashed, single-use and expire in 30 minutes. Leave status is committed even if email delivery fails; the response identifies a delivery failure. Without complete SMTP settings, leave status remains visible in-app and password reset reports unavailable. Admins can issue replacement temporary passwords in People.

## Checks

```sh
npm run typecheck
npm test
npm run format:check
npm run build
npm audit --audit-level=high
```

With the app running and `.env.local` configured:

```sh
npm run test:integration
npx playwright install chromium
npm run test:browser
```

Integration tests create uniquely named records and remove only those records in `finally`. They check roles/batch ownership, attendance, leave, duplicate feedback, concurrent stock changes, injection-safe search, refresh-token replay and login lockouts. Prefer a dedicated test database for future development. Repeated full runs share the IP login limit; wait 15 minutes if throttled.

Browser checks cover login, user creation, logout and 12 screens at 360 px. Screenshots are stored in ignored `tmp/screenshots/`. CI runs the build, types, unit tests and dependency scan without cloud credentials.

## Acceptance limits

- Judge0 execution and SMTP delivery still require live provider configuration.
- A 200-concurrent-user load test, full accessibility audit, 99% availability verification and 70% service coverage have not been established by the included checks.
- Enable and verify daily backups with seven-day retention in Supabase; this repository does not configure account-level backups.
- PDF export uses browser Print / Save PDF for the visible report page; CSV exports all filtered rows up to 10,000.
- Profiles support HTTPS photo URLs; direct image upload/storage is not included.
- Managed Vercel/Supabase hosting replaces the documents' Docker/Express deployment topology.

## Structure and security

`src/app` contains UI entry points and API route handlers; `src/components` the role-aware interface; `src/lib` authentication, validation, queries, business services and external integrations; `db` migrations; `scripts` bootstrap and live checks; `tests` business-rule tests.

Passwords use bcrypt cost 12. Access JWTs expire in 15 minutes. Refresh sessions rotate and have an absolute seven-day lifetime. Every request checks the current active user and unrevoked database session. Cookies are HttpOnly, SameSite=Strict and Secure in production. Login limits are shared across server instances through PostgreSQL. Strict Zod schemas reject unknown fields; SQL is parameterized; React encodes user content.

All application tables use the private `tams` schema, with RLS enabled and public privileges revoked. It is not exposed via Supabase's public Data API. Database credentials remain server-only. Application APIs do not allow deleting audit history or historical core records.
