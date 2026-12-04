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

Run shared GPS tests:

```bash
npm test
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

- Auth: scrypt password hashing, HS256 JWT access tokens, rotating opaque refresh tokens (only SHA-256 hashes stored), RBAC roles `OWNER`, `BRANCH_MANAGER`, `FRONT_DESK`, `INSTRUCTOR`, `STUDENT`, with branch scoping for branch-bound roles. `JWT_SECRET` is required in production; demo seed users exist only when `SEED_DEMO_USERS=true` outside production.
- Core CRUD with pagination/filtering for branches, instructors, students, vehicles, and courses, plus enrolments.
- Repositories: Prisma/Postgres when `DATABASE_URL` is set (run `prisma generate` and migrations first), in-memory otherwise for local development and tests.

Endpoints:

- `GET /api/health`
- `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`
- `GET|POST /api/branches`, `GET|PATCH /api/branches/:id`
- `GET|POST /api/instructors`, `GET|PATCH /api/instructors/:id`
- `GET|POST /api/students`, `GET|PATCH /api/students/:id`
- `GET|POST /api/vehicles`, `GET|PATCH /api/vehicles/:id`
- `GET|POST /api/courses`, `GET|PATCH /api/courses/:id`
- `GET|POST /api/enrolments`
- `GET|POST /api/lessons`, `GET|PATCH /api/lessons/:id` (Stage 3: scheduling with instructor/vehicle overlap conflicts, lifecycle `SCHEDULED → IN_PROGRESS → COMPLETED`, `CANCELLED`, `NO_SHOW`)
- `POST /api/lesson-sessions/start` (student check-in code required), `POST /api/lesson-sessions/gps-points` (batch ingestion with session+seq dedupe), `POST /api/lesson-sessions/end` (skills, notes, odometer)
- `POST /api/lesson-sessions/confirm`, `POST /api/lesson-sessions/dispute`
- `GET /api/lesson-sessions/live` (active sessions with last location, elapsed time, distance so far, data freshness), `GET /api/lesson-sessions/:id`, `GET /api/lessons/:id/session`

**Stage 3** persists lessons, sessions, and GPS points through the repository layer (Prisma/PostGIS schema extended with lesson check-in codes and session summary fields; in-memory implementation used by tests). GPS summaries use the shared processor: accuracy filtering, impossible-speed rejection, stationary-drift suppression, haversine distance, and a trust score with exception flags (`MOCK_LOCATION`, `GPS_GAP`, `SHORT_LESSON`, `ODOMETER_MISMATCH`, missing check-in/confirmation, and more). Prisma live-database behaviour remains unverified until migrations run against a real Postgres/PostGIS instance.

**Stage 4** integrates the Next.js owner dashboard against the Stage 2/3 APIs. The dashboard remains an API client only (no API logic in Next.js): login with access-token refresh and logout, protected role-aware routes, a branch selector, an overview with live lessons (polled from `GET /api/lesson-sessions/live`), today's schedule, and sessions needing review; management pages for branches, instructors, students, vehicles, and courses/enrolments; a lessons schedule with conflict errors surfaced from the API; a lesson detail view with session distance, duration, trust score, exceptions, skills, and confirm/dispute actions; and reports computed client-side from lesson/session lists until the API grows aggregate endpoints. Set `NEXT_PUBLIC_API_BASE_URL` (see `apps/web/.env.example`) to the Fastify API base URL.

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

1. Stage 5: instructor mobile integration (lesson flow, GPS upload sync, SQLite offline queue).
2. Add Prisma migrations and run the API against a real Postgres/PostGIS database.
3. Integrate MapLibre for live routes and replay.
4. Test background GPS on actual pilot instructor phones.
