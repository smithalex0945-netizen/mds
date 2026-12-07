# MDS — Motor Driving School Operations Platform

MDS is a software-first operations platform for motor driving schools. The first foundation focuses on verified lessons: instructor-phone GPS during active lessons, student check-in, route and kilometre processing, trust scoring, owner visibility, and student progress.

This repository is an internal foundation. It contains demo data only and no real Bharat Motor Driving School records.

## Stack

- **Monorepo:** npm workspaces, TypeScript everywhere
- **Instructor app:** React Native + Expo, dev-build ready, with isolated location and offline-queue services
- **Owner dashboard:** Next.js App Router + Tailwind CSS
- **API:** Fastify + TypeScript on Node.js — a separate service with JWT auth/RBAC, core domain CRUD (branches, instructors, students, vehicles, courses, enrolments), lesson sessions, and GPS ingestion
- **Database:** Prisma schema for Postgres + PostGIS, behind a repository layer (Prisma in production, in-memory for local dev/tests)
- **Shared package:** Zod schemas, shared types, and pure GPS processing with unit tests
- **Infra:** Docker Compose for PostGIS and Redis

## Repository layout

```text
apps/
  api/       Fastify API and Prisma schema
  mobile/    Expo instructor app
  web/       Next.js owner dashboard
packages/
  shared/    Zod schemas, types, GPS processing, tests
```

## GPS design

Tracking is lesson-only. The instructor app starts tracking when a lesson starts and stops it when the lesson ends. The shared GPS processor:

- deduplicates points by sequence number
- rejects mock-location points from distance calculation
- rejects fixes worse than the accuracy threshold
- rejects impossible-speed jumps
- suppresses stationary drift
- calculates haversine distance
- flags GPS gaps and implausible duration/distance combinations
- produces a trust score from GPS quality, student check-in, and student confirmation

The mobile location implementation sits behind `LocationService`. If pilot testing on real instructor phones shows OEM background-kill problems, replace the Expo implementation with a native Kotlin foreground-service module without changing screens or API contracts.

## Run locally

Install dependencies:

```bash
npm install
```

Start local infrastructure:

```bash
docker compose up -d
```

Copy environment examples and adjust local values:

```bash
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/mobile/.env.example apps/mobile/.env
```

Run the API:

```bash
npm run dev:api
```

Run the owner dashboard:

```bash
npm run dev:web
```

Run the instructor app:

```bash
npm run dev:mobile
```

For Android background-location behaviour, use an Expo development build rather than relying only on Expo Go:

```bash
npm run android --workspace=@mds/mobile
```

## Verify

Run shared GPS and API tests:

```bash
npm test
```

Run mobile sampling tests:

```bash
npm run test --workspace=@mds/mobile
```

Typecheck workspaces after installing dependencies:

```bash
npm run typecheck
```

Validate the Prisma schema after installing API dependencies:

```bash
npm run db:validate
```

Generate the Prisma client:

```bash
npm run db:generate
```

## API

The API is a separate Fastify service (the Next.js dashboard and Expo app are clients of it).

**Stage 1** switched the API to Fastify and proved GPS processing. **Stage 2** adds real auth and core domain APIs:

- Auth: scrypt password hashing (N=2^17 for new hashes), HS256 JWT access tokens with issuer/audience/key-id and per-user token versioning, rotating opaque refresh tokens (only SHA-256 hashes stored; reuse revokes the token family), password change endpoint, RBAC roles `OWNER`, `BRANCH_MANAGER`, `FRONT_DESK`, `INSTRUCTOR`, `STUDENT`, with branch scoping on reads and writes for branch-bound roles. The web dashboard uses an httpOnly refresh cookie with CSRF checks and memory-only access tokens; mobile keeps tokens in SecureStore. `JWT_SECRET` is required in production; demo seed users exist only when `SEED_DEMO_USERS=true` outside production. OWNER MFA and password-reset delivery remain pre-production follow-ups.
- Core CRUD with pagination/filtering for branches, instructors, students, vehicles, and courses, plus enrolments.
- Repositories: Prisma/Postgres when `DATABASE_URL` is set (run `prisma generate` and migrations first), in-memory otherwise for local development and tests.

Endpoints:

- `GET /api/health` (liveness), `GET /api/ready` (repository/database readiness)
- `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET|POST /api/branches`, `GET|PATCH /api/branches/:id`, `GET /api/branches/:id/rto-profile` (Stage 7: Form 11 licence/premises completeness — missing fields listed, never defaulted)
- `GET|POST /api/instructors`, `GET|PATCH /api/instructors/:id`
- `GET|POST /api/students`, `GET|PATCH /api/students/:id`, `GET|POST /api/students/:id/licence-stages` (Stage 7: licence-stage history)
- `GET|POST /api/vehicles`, `GET|PATCH /api/vehicles/:id`
- `GET|POST /api/courses`, `GET|PATCH /api/courses/:id`
- `GET|POST /api/enrolments`
- `GET|POST /api/lessons`, `GET|PATCH /api/lessons/:id` (Stage 3: scheduling with instructor/vehicle overlap conflicts, lifecycle `SCHEDULED → IN_PROGRESS → COMPLETED`, `CANCELLED`, `NO_SHOW`)
- `POST /api/lesson-sessions/start` (student check-in code required), `POST /api/lesson-sessions/gps-points` (batch ingestion with session+seq dedupe), `POST /api/lesson-sessions/end` (skills, notes, odometer)
- `POST /api/lesson-sessions/confirm`, `POST /api/lesson-sessions/dispute`
- `GET /api/lesson-sessions/live` (active sessions with last location, elapsed time, distance so far, data freshness), `GET /api/lesson-sessions/:id`, `GET /api/lessons/:id/session`

**Stage 3** persists lessons, sessions, and GPS points through the repository layer (Prisma/PostGIS schema extended with lesson check-in codes and session summary fields; in-memory implementation used by tests). GPS summaries use the shared processor: accuracy filtering, impossible-speed rejection, stationary-drift suppression, haversine distance, and a trust score with exception flags (`MOCK_LOCATION`, `GPS_GAP`, `SHORT_LESSON`, `ODOMETER_MISMATCH`, missing check-in/confirmation, and more). Prisma live-database behaviour remains unverified until migrations run against a real Postgres/PostGIS instance.

**Stage 4** integrates the Next.js owner dashboard against the Stage 2/3 APIs. The dashboard remains an API client only (no API logic in Next.js): login with access-token refresh and logout, protected role-aware routes, a branch selector, an overview with live lessons (polled from `GET /api/lesson-sessions/live`), today's schedule, and sessions needing review; management pages for branches, instructors, students, vehicles, and courses/enrolments; a lessons schedule with conflict errors surfaced from the API; a lesson detail view with session distance, duration, trust score, exceptions, skills, and confirm/dispute actions; and reports computed client-side from lesson/session lists until the API grows aggregate endpoints. Set `NEXT_PUBLIC_API_BASE_URL` (see `apps/web/.env.example`) to the Fastify API base URL.

**Stage 5** integrates the Expo instructor app against the Stage 2/3 APIs. Instructors sign in with tokens stored in the phone secure store (non-instructor roles are rejected), see today's and upcoming lessons enriched with student/vehicle/branch names, open a lesson detail, enter the student's check-in code and optional odometer start, grant foreground/background location permission with an in-app rationale, and start tracking only after the API creates the lesson session. GPS runs through the isolated `LocationService` foreground-service implementation with speed- and battery-aware sampling; points are queued in SQLite with persistent sequence numbers and duplicate fingerprints, uploaded in batches with retry/backoff, and restored after app restarts. The live lesson screen shows elapsed time, client distance estimate, GPS quality, battery/sampling state, pending uploads, and pause/resume/end controls. Ending a lesson captures skills, notes, and optional odometer end; GPS flushes before the end request, and offline end requests stay queued until sync succeeds. Set `EXPO_PUBLIC_API_URL` (see `apps/mobile/.env.example`) to the Fastify API base URL; use `http://10.0.2.2:4000/api` for the Android emulator or the computer's LAN IP for a physical phone. Real-device background GPS, OEM battery-kill behaviour, and battery drain still require pilot-phone testing with an Expo development build.

**Stage 6** hardens the pilot path: production env validation (strong `JWT_SECRET`, required `DATABASE_URL` and `CORS_ORIGINS`, demo seed refused), allow-listed browser CORS, body limits, auth/GPS rate limiting, consistent API errors with request IDs, security headers, `GET /api/ready` readiness checks, a gated idempotent pilot seed (`npm run db:seed`) that creates only the first branch and owner from `PILOT_*` variables, migration scripts, and broader tests for env validation, health/readiness, CORS, rate limits, token rejection, lesson lifecycle guards, GPS trust exceptions, and shared schemas. See [docs/PILOT_RUNBOOK.md](docs/PILOT_RUNBOOK.md) for local setup, environment variables, migration/seed commands, the GPS odometer field-test protocol, security/privacy notes, and the deployment checklist.

**Stage 7** lays the RTO data foundation for audit-ready Forms 14/15 and Form 5: school licence (Form 11) + premises fields on branches, vehicle class / dual-control / fitness expiry on vehicles, licence authority / class / experience on instructors, address + learner-licence details on students, theory/practical syllabus hours on courses, lesson kind + server-stamped attendance on lessons, and a licence-stage history (with reference numbers) per student. New endpoints are `GET /branches/:id/rto-profile` (branch + missing RTO fields) and `GET|POST /api/students/:id/licence-stages`; the dashboard exposes the new fields on the existing management pages. Rule throughout: a missing RTO field is stored and shown as missing (null), never defaulted — except `vehicles.dualControl`, which is `false` unless recorded as fitted. The migration `apps/api/prisma/migrations/20261207_stage7_rto_data_foundation/migration.sql` was applied to a local Postgres 16 + PostGIS database in Stage 11, after the Stage 11 baseline migration was created (see Stage 11).

**Stage 8** generates Form 14 (student register) and Form 15 (daily driving log) read-only from lesson/GPS records, as JSON, printable HTML, and CSV, per branch or per student, with instructor scoping to students they taught.

**Stage 9** adds Form 5 (completion certificate, CMVR Rule 27) with syllabus/test-readiness gating: a readiness score (hours 40, attendance 20, trust 20, confirmation 10, skills 10) is computed from Form 14/15 evidence; an instructor who taught the student signs off readiness, and only then can an OWNER/BRANCH_MANAGER issue the certificate — issuance re-validates the hard gates (prescribed theory/practical hours, ≥85% attendance, no disputed sessions) and stamps a unique certificate number with a frozen evidence snapshot. Revocation is a status change with a reason, never a delete. A Form 5 does not exempt the holder from the RTO driving test. The migration `apps/api/prisma/migrations/20261207_stage9_form5/migration.sql` was applied to a local Postgres 16 + PostGIS database in Stage 11 (see Stage 11).

**Stage 10** adds the Sarathi workflow and the RTO export pack. Sarathi application numbers are stored only with the student's explicit consent (consent timestamp + consenting staff user recorded); the app links out to the public Sarathi portal (parivahan.gov.in/sarathi) for status checks and slot booking — it never fetches Sarathi, never scrapes, never auto-books, and never stores Sarathi credentials (the create schema is strict and rejects credential-like fields). Reminders are computed from recorded data: driving-test eligibility 30 days after the learner licence is issued, learner-licence validity 180 days with a 14-day expiry warning, retest due when a RETEST_REQUIRED stage has no later TEST_BOOKED stage, plus missing-document and missing-fee-receipt reminders for the current LL/DL stage. The RTO export pack (`GET /branches/:id/rto-export-pack`, JSON/printable HTML/multi-section CSV, per branch or per student) bundles Forms 14/15/5, per-session GPS evidence, Sarathi records, reminders, and the branch audit log. The migration `apps/api/prisma/migrations/20261207_stage10_sarathi_export_pack/migration.sql` was applied to a local Postgres 16 + PostGIS database in Stage 11 (see Stage 11).

**Stage 11** is RTO-grade hardening. It creates the missing baseline migration (`apps/api/prisma/migrations/20261204_baseline/migration.sql`, generated from the pre-Stage-7 schema at commit `bc88ecc`) and verifies the full chain — baseline → Stage 7 → Stage 9 → Stage 10 → Stage 11 — with `prisma migrate deploy` + `prisma migrate status` against a local Postgres 16 + PostGIS 3.4 database, followed by the pilot seed and a live-API smoke test (login, MFA enrol/verify, password reset, audit verify all exercised against the real database). It also fixes a real defect found while doing that: the Stage 9/10 schema shipped without opposite relation fields on `Student`, so `prisma validate` failed (P1012) and no migration could be generated or applied until Stage 11 added them. OWNER MFA (TOTP, RFC 6238, encrypted secret, 10 one-time backup codes) is enforced in production — an OWNER without enrolled MFA gets `403 MFA_SETUP_REQUIRED` instead of tokens; password reset is token-based (single-use, 60 minutes, hash stored only; the token is returned in the response only outside production — production must deliver it out-of-band). DPDP consent records, per-student data export, and OWNER-only erasure (anonymise + delete identifiers; lessons/sessions/Form 5/payments and the audit log are retained as ID-keyed records) are in `docs/DPDP_CONSENT_RETENTION.md`. Audit rows are hash-chained (`prevHash`/`entryHash`) with `GET /api/audit/export` and `GET /api/audit/verify`; pre-Stage-11 rows can be backfilled once with `npx tsx prisma/backfill-audit-chain.ts`. Security reaudit: see the Stage 11 reaudit file in the goals workspace (`mds-security-reaudit-stage11-2026-12-07.md`).

## Pilot gates

Before expanding beyond a one-branch pilot:

- At least 90% of pilot lessons produce complete session records.
- GPS distance is within 5% of odometer distance on sampled normal routes.
- No more than 10% of sessions have signal loss longer than 10 minutes.
- Battery drain is measured on real instructor phones and acceptable for a full lesson day.
- Student check-in completion is above 90%.
- Instructors can start and end lessons in under 30 seconds.
- The owner can identify short, missing, or disputed lessons without calling instructors.

## Next engineering steps

1. Run Prisma migrations and the API against the real Postgres/PostGIS database in the target environment (the migration chain is verified locally in Stage 11, but the deployment target still needs its own run).
2. Test background GPS, OEM battery-kill behaviour, and battery drain on actual pilot instructor phones (checklist: `docs/DEVICE_TEST_CHECKLIST.md`).
3. Integrate MapLibre for live routes and replay.
4. Move rate-limit buckets to Redis before running multiple API instances.
