# MDS pilot runbook

Stage 6 hardening notes for running MDS in a controlled one-branch pilot. This document is an engineering runbook only. It does not contain pricing, outreach, or customer commitments.

## What Stage 6 hardened

- API production environment validation: production boot fails unless `JWT_SECRET` is at least 32 characters, `DATABASE_URL` is set, `CORS_ORIGINS` lists the dashboard origin(s), and `SEED_DEMO_USERS` is not true.
- Browser CORS is allow-listed through `CORS_ORIGINS`. Native mobile requests without an `Origin` header are not CORS-gated, but they still require API auth.
- Request bodies are bounded by `BODY_LIMIT_BYTES`.
- Auth and GPS ingestion have in-memory fixed-window rate limits. This is suitable for a single API instance pilot; move buckets to Redis before running multiple API instances.
- API errors share one shape: `{ error, message, requestId, issues? }`. Validation errors include Zod `issues`; unexpected errors do not leak stack traces.
- Responses include basic security headers (`x-content-type-options`, `x-frame-options`, `referrer-policy`, `cache-control: no-store`).
- `GET /api/health` is liveness only. `GET /api/ready` checks repository readiness; with Prisma it runs `SELECT 1` and checks `postgis_version()`.
- Demo seed data is dev/test only. Production uses the gated pilot seed described below.

## Local development

Install dependencies:

```bash
npm install
```

Start local Postgres/PostGIS:

```bash
docker compose up -d postgres
```

Docker Compose binds Postgres and Redis to localhost only. Redis is optional today; the API does not use it yet.

Copy environment examples:

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
cp apps/mobile/.env.example apps/mobile/.env
```

Run the API, dashboard, and instructor app in separate terminals:

```bash
npm run dev:api
npm run dev:web
npm run dev:mobile
```

For Android background-location behaviour, use an Expo development build rather than relying only on Expo Go:

```bash
npm run android --workspace=@mds/mobile
```

## Environment variables

### Root `.env`

Used by Docker Compose and as a local reference for the database URL.

| Variable | Purpose |
| --- | --- |
| `POSTGRES_DB` | Local Postgres database name |
| `POSTGRES_USER` | Local Postgres user |
| `POSTGRES_PASSWORD` | Local Postgres password; replace outside local dev |
| `DATABASE_URL` | Prisma connection string for the API/seed |

### API `apps/api/.env`

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` |
| `API_HOST` | Listen host, default `0.0.0.0` |
| `API_PORT` | Listen port, default `4000` |
| `TRUST_PROXY` | Set `true` only behind a trusted reverse proxy/load balancer |
| `DATABASE_URL` | Required in production. Remove it only for in-memory dev/tests |
| `JWT_SECRET` | Required in production, minimum 32 characters |
| `JWT_ACCESS_TTL_SECONDS` | Access-token lifetime |
| `JWT_REFRESH_TTL_DAYS` | Refresh-token lifetime |
| `CORS_ORIGINS` | Comma-separated browser origins allowed to call the API |
| `BODY_LIMIT_BYTES` | Maximum request body size |
| `RATE_LIMIT_WINDOW_MS` | Rate-limit window |
| `AUTH_RATE_LIMIT_PER_MINUTE` | Login/refresh attempts per IP+email bucket |
| `GPS_RATE_LIMIT_PER_MINUTE` | GPS batch uploads per user/session bucket |
| `SEED_DEMO_USERS` | Dev/test only; refused in production |
| `MFA_ENCRYPTION_KEY` | Base64 32-byte AES key for TOTP secrets. Required in production; dev fallback derives it from `JWT_SECRET` |
| `MFA_CHALLENGE_TTL_SECONDS` | MFA challenge lifetime, default 300s |
| `PASSWORD_RESET_TOKEN_TTL_MINUTES` | Password-reset token lifetime, default 60 |
| `PILOT_BRANCH_NAME` | Pilot seed branch name |
| `PILOT_BRANCH_CITY` | Pilot seed branch city |
| `PILOT_OWNER_NAME` | Pilot seed owner display name |
| `PILOT_OWNER_EMAIL` | Pilot seed owner login email |
| `PILOT_OWNER_PASSWORD` | Pilot seed owner password, minimum 12 characters |

### Dashboard `apps/web/.env.local`

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | Fastify API base URL, for example `http://localhost:4000/api` |

### Instructor app `apps/mobile/.env`

| Variable | Purpose |
| --- | --- |
| `EXPO_PUBLIC_API_URL` | Fastify API base URL. Use `http://10.0.2.2:4000/api` for the Android emulator or the computer LAN IP for a physical phone |

## Database, migrations, and seed

Validate and generate Prisma artifacts:

```bash
npm run db:validate
npm run db:generate
```

Create a development migration after schema changes:

```bash
npm run db:migrate:dev -- --name <change_name>
```

Apply migrations in a deployed environment:

```bash
npm run db:migrate:deploy
```

Check migration status:

```bash
npm run prisma:migrate:status --workspace=@mds/api
```

Pilot seed creates only the first branch and owner account from `PILOT_*` variables. It is idempotent: if the branch or owner already exists, it reuses them and does not change the owner password.

Stage 11 migration status: the baseline migration `apps/api/prisma/migrations/20261204_baseline/migration.sql` (generated from the pre-Stage-7 schema at commit `bc88ecc`) plus the Stage 7/9/10 deltas and the Stage 11 hardening migration were all applied and verified against a local Postgres 16 + PostGIS 3.4 database in Stage 11 (`prisma migrate deploy`, then `prisma migrate status` = up to date; pilot seed + live-API smoke test — login, MFA enrol/verify, password reset, audit verify — all exercised against the real database; see the Stage 11 reaudit file). On a fresh database, `prisma migrate deploy` applies, in order: baseline → Stage 7 → Stage 9 → Stage 10 → Stage 11. On a database that already has the base tables but no `_prisma_migrations` rows (e.g. created by hand before Stage 11), mark the baseline as applied with `prisma migrate resolve --applied 20261204_baseline` before deploying the deltas; never apply the deltas to a database that does not already have the base tables.

```bash
npm run db:seed
```

Seed rules:

- Run migrations before `db:seed`.
- Set `PILOT_OWNER_PASSWORD` through the deployment secret store, not in git.
- Change the pilot owner password after first login if the deployment process shared it with operators.
- Do not use `SEED_DEMO_USERS=true` in production; the API refuses to boot with it there.

## API endpoint summary

Base path: `/api`.

- Health: `GET /health`, `GET /ready`
- Auth: `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me`
- Core records: `GET|POST /branches`, `GET|PATCH /branches/:id`; same pattern for `/instructors`, `/students`, `/vehicles`, and `/courses`
- RTO data (Stage 7): `GET /branches/:id/rto-profile` (Form 11 licence/premises completeness), `GET|POST /students/:id/licence-stages` (licence-stage history); lessons carry `lessonKind` and server-stamped `attendanceStatus`
- RTO forms (Stages 8–9): `GET /branches/:id/form-14`, `GET /branches/:id/form-15` (JSON/HTML/CSV); `GET /students/:id/readiness` and `GET /branches/:id/readiness` (Form 5 test-readiness score + blockers); `POST /students/:id/form-5/sign-off` (instructor who taught the student), `POST /students/:id/form-5/issue` and `POST /students/:id/form-5/revoke` (OWNER/BRANCH_MANAGER only); `GET /students/:id/form-5` (certificate + readiness, HTML when signed off/issued). Form 5 issues only after syllabus hours and ≥85% attendance, with no disputed sessions. A Form 5 does not exempt the holder from the RTO driving test.
- MFA + password reset (Stage 11): `POST /auth/mfa/setup`, `POST /auth/mfa/enable`, `POST /auth/mfa/disable` (password + current code), `POST /auth/mfa/verify` (TOTP code or one-time backup code); `POST /auth/password-reset/request` (always `{ ok: true }`; token returned only outside production) and `POST /auth/password-reset/confirm` (single-use, 60-minute token). OWNER accounts must enrol TOTP before they can hold a session in production; in dev/test an OWNER login without MFA still succeeds but flags `mfaSetupRequired: true`. Enrolment: login → `POST /auth/mfa/setup` (returns the secret + provisioning URI once) → scan into an authenticator app → `POST /auth/mfa/enable` with the current code (returns 10 one-time backup codes — store them safely, they are shown once).
- DPDP (Stage 11): `POST /privacy/consent`, `GET /privacy/consent/:subjectType/:subjectId` (consent records per subject + purpose); `GET /privacy/export?studentId=` (OWNER/BRANCH_MANAGER, branch-scoped, full student record as JSON); `POST /privacy/erase` (OWNER only, `confirm: true` required — anonymises the student, deletes raw GPS points, Sarathi numbers, checklist and fee receipts; lessons/sessions/Form 5/payments and the audit log are retained as ID-keyed records). See `docs/DPDP_CONSENT_RETENTION.md`.
- Audit export + verification (Stage 11): `GET /audit/export?format=json|csv` and `GET /audit/verify` (OWNER only). Audit rows are hash-chained (`prevHash`/`entryHash`, SHA-256 over the row fields + previous hash); verify recomputes the chain and reports the first broken link. Rows written before Stage 11 have no chain fields — backfill them once with `DATABASE_URL=... npx tsx prisma/backfill-audit-chain.ts` (refuses to run over a broken chain; investigate first).
- Sarathi workflow + export pack (Stage 10): `GET /students/:id/sarathi` (workflow: deep links, applications, document checklist, fee receipts, reminders); `POST /students/:id/sarathi-applications` (consent: true mandatory, strict schema — no credential fields accepted), `PATCH /sarathi-applications/:id` (status); `POST /students/:id/sarathi-documents` (checklist upsert), `PATCH /sarathi-documents/:id` (verify); `GET|POST /students/:id/fee-receipts`; `GET /branches/:id/reminders` (30-day test eligibility, 180-day LL validity with 14-day warning, retest, missing docs/fees; `asOf` query for a reference date); `GET /branches/:id/rto-export-pack` and `GET /students/:id/rto-export-pack` (JSON/HTML print-to-PDF/multi-section CSV: Forms 14/15/5 + GPS evidence + Sarathi records + reminders + audit log). No scraping, no auto-booking, no credential storage.
- Enrolments: `GET|POST /enrolments`
- Lessons: `GET|POST /lessons`, `GET|PATCH /lessons/:id`
- Lesson sessions: `POST /lesson-sessions/start`, `POST /lesson-sessions/gps-points`, `POST /lesson-sessions/end`, `POST /lesson-sessions/confirm`, `POST /lesson-sessions/dispute`
- Live/session reads: `GET /lesson-sessions/live`, `GET /lesson-sessions/:id`, `GET /lessons/:id/session`

## Verification commands

```bash
npm run typecheck
npm test
npm run test:mobile
npm run build --workspace=@mds/web
npm run db:validate
npm run db:generate
```

Expo checks:

```bash
npx expo config --type public --workspace=@mds/mobile
npx expo export --platform android --workspace=@mds/mobile
npx expo export --platform ios --workspace=@mds/mobile
```

If Expo export writes output folders, do not commit generated export output unless the repository intentionally tracks it.

## GPS field-test protocol

Goal: prove phone GPS distance is close enough to vehicle odometer distance on normal city training routes before relying on it for pilot review.

Target: GPS distance within 5% of odometer distance on sampled normal routes. Treat this as a pilot gate to measure, not a guarantee.

Method:

1. Pick normal city routes used in lessons. Include at least one route with traffic stops, one with turns/U-turns, and one with tree cover or tall buildings if those are common.
2. Use the actual instructor phone model and an Expo development build.
3. Record odometer start and end from the vehicle dashboard. Photograph both readings for the test log.
4. Start the lesson in the app only after student check-in. Keep the phone in the normal instructor position.
5. Drive the route at normal lesson speed. Note phone placement, battery saver state, network state, and any app/OS warnings.
6. End the lesson in the app. Record API GPS distance, duration, trust score, exceptions, and odometer distance.
7. Calculate error: `abs(gpsKm - odometerKm) / odometerKm * 100`.
8. Repeat each route at least three times. Investigate any run above 5% before widening the pilot.
9. Separately test screen-off behaviour, app backgrounding, low network, airplane-mode queue recovery, and phone restart during an active lesson.

Pass criteria for the pilot gate:

- Median error at or below 5% on normal routes.
- No unexplained missing session records.
- Signal gaps and exceptions are visible to the owner without calling the instructor.
- Battery drain is acceptable for a full lesson day on the pilot phone.

## Security and privacy notes

- GPS tracking is lesson-only. The instructor app starts tracking after API session creation and stops at lesson end.
- Student check-in is required before a session starts. Student confirmation/dispute state is stored with the session summary.
- Mock-location points are flagged and excluded from distance calculation by the shared GPS processor.
- Refresh tokens are stored only as hashes, rotate on refresh, and reuse of a rotated token revokes its whole family. Access tokens are short-lived JWTs checked against the current user record and token version on every request, so deactivation and password changes take effect immediately.
- The web dashboard keeps its refresh token in an httpOnly cookie (SameSite + custom-header/origin CSRF check) and its access token in memory only. The mobile app keeps tokens in SecureStore.
- Branch-bound roles are scoped to their branch on reads and writes; instructors can read/write only their own lessons and sessions.
- Student check-in codes are visible to staff roles only, expire with the lesson window, and lock after repeated failures. Window, expiry, and lockout are evaluated against server time (client start times are accepted only within `CHECK_IN_CLOCK_SKEW_SECONDS`). If a legitimate start is locked out, the owner or branch manager can unlock it from the lesson detail page in the dashboard (or `POST /api/lessons/:id/check-in/unlock`); unlocks are audit-logged.
- Auth events, writes, session start/end, confirmations, disputes, and GPS exceptions are written to the audit log.
- Do not put real student, instructor, vehicle, or location data into demo seeds, screenshots, or test fixtures.
- Retention: raw GPS points are kept for `GPS_RETENTION_DAYS` (default 90). The API runs the deletion job in-process when `GPS_RETENTION_JOB_ENABLED=true` (every `GPS_RETENTION_JOB_INTERVAL_MS`, default daily), keeping session summaries/trust scores for dispute history and recording deletions in the audit log. Run the job on a single API instance only; disable it on additional instances. Confirm the retention period with the school before a real pilot. GPS freshness in the live view counts accepted points only, with `GPS_CLOCK_SKEW_MINUTES` tolerance for phone clock skew.
- OWNER MFA (TOTP) is enforced in production: an OWNER without enrolled MFA gets `403 MFA_SETUP_REQUIRED` with a short-lived setup challenge instead of tokens. Backup codes are one-time, scrypt-hashed, and consumed on use. Password reset is token-based (single-use, 60 minutes, hash stored only); in production the token must be delivered out-of-band (email/SMS) — the API returns it in the response only outside production. Before opening owner access beyond the pilot team, wire the reset-token email/SMS delivery and confirm the OWNER enrolment flow on the real dashboard.
- DPDP: consent is recorded per (subject, purpose) with the latest row as current state; export and erasure are OWNER-gated and audited. Erasure keeps operational/RTO evidence (lessons, sessions, Form 5 certificates, payments) and the audit log as ID-keyed records — see `docs/DPDP_CONSENT_RETENTION.md` for the full retention/erasure table.
- Audit log is hash-chained (Stage 11). Verify it before handing an export to an RTO officer: `GET /api/audit/verify` must report `ok: true`. If it reports a broken link, stop and investigate — do not re-export or backfill over it.
- Production secrets belong in the deployment secret store. Rotate `JWT_SECRET` and database credentials if they are exposed.

## Deployment checklist

- Provision Postgres with PostGIS enabled.
- Set production API env: `NODE_ENV=production`, strong `JWT_SECRET`, `DATABASE_URL`, `CORS_ORIGINS`, `MFA_ENCRYPTION_KEY` (32 random bytes, base64), and `SEED_DEMO_USERS=false`.
- Run `npm run db:generate`, `npm run db:migrate:deploy`, then `npm run db:seed` with pilot seed variables set. After first deploy on a database with pre-Stage-11 audit rows, run the audit-chain backfill (see above).
- Enrol OWNER MFA immediately after seeding the pilot owner (login → setup → enable), and store the backup codes in the school's password manager. Test the password-reset flow end to end (request → out-of-band delivery → confirm) before the pilot starts.
- Confirm `GET /api/health` returns `status: ok` and `GET /api/ready` returns `status: ready`.
- Point dashboard `NEXT_PUBLIC_API_BASE_URL` and mobile `EXPO_PUBLIC_API_URL` at the deployed API.
- Put the API behind HTTPS. Production config rejects plain-HTTP requests and non-HTTPS CORS origins. Set `TRUST_PROXY=true` only when the proxy is trusted and forwards client IP and scheme correctly. Point dashboard/mobile API URLs at `https://` endpoints.
- Run the GPS field-test protocol on the actual pilot phone before expanding beyond shadow mode.
- Start with shadow mode: compare app records with the school's existing lesson records before using MDS as the source of truth.
- Keep a rollback plan: previous API build, database backup before migration, and a manual lesson-record fallback during the pilot.

## Known pilot blockers to verify on real infrastructure

- Prisma engines: in this workspace `prisma validate/generate/migrate diff` were blocked by `ECONNRESET` while Prisma's Node downloader fetched engine binaries from `binaries.prisma.sh`. The workaround that worked: download the engines with `curl` into `~/.cache/prisma/<version>/<binaryTarget>/` and set `PRISMA_QUERY_ENGINE_BINARY`, `PRISMA_SCHEMA_ENGINE_BINARY`, and `PRISMA_QUERY_ENGINE_LIBRARY` before running Prisma commands. Prefer an environment with working Prisma downloads for deployment; keep the cached-engine workaround documented for this workspace only.
- Real-device background GPS, OEM battery-kill behaviour, and battery drain still need pilot-phone testing (checklist: `docs/DEVICE_TEST_CHECKLIST.md`).
- Rate limiting and the retention job are still in-process/single-instance; Redis-backed limiting + a single scheduled retention job are required before horizontal scaling. The audit hash chain can fork under concurrent writers on multiple instances — verify with `GET /api/audit/verify` after any multi-instance trial.
- Live route maps/replay are not part of Stage 6.
- Multi-instance rate limiting needs Redis-backed buckets before horizontal API scaling.
