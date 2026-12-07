import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { hashRefreshToken } from "../src/auth/tokens";
import { createMemoryRepositories } from "../src/repositories/memory";

async function setup(envOverrides: Record<string, string> = {}) {
  const env = loadEnv({ NODE_ENV: "test", JWT_SECRET: "test-secret-at-least-16-chars", ...envOverrides });
  const repos = await createMemoryRepositories({ seedDemo: true });
  const app = await buildApp(env, repos);
  const login = async (email: string, password: string) => {
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
    assert.equal(res.statusCode, 200, res.body);
    return res.json() as { accessToken: string; refreshToken: string };
  };
  return { app, repos, login };
}

const LESSON = {
  branchId: "branch-demo-1",
  instructorId: "instructor-demo-1",
  studentId: "student-demo-1",
  vehicleId: "vehicle-demo-1",
  startsAt: "2026-12-07T04:30:00.000Z",
  endsAt: "2026-12-07T05:30:00.000Z",
  plannedKm: 8,
};

test("production env validation fails fast", () => {
  assert.throws(() => loadEnv({ NODE_ENV: "production" }), /JWT_SECRET/);
  assert.throws(
    () => loadEnv({ NODE_ENV: "production", JWT_SECRET: "x".repeat(40) }),
    /DATABASE_URL/,
  );
  assert.throws(
    () =>
      loadEnv({
        NODE_ENV: "production",
        JWT_SECRET: "x".repeat(40),
        DATABASE_URL: "postgresql://mds:mds@localhost:5432/mds",
      }),
    /CORS_ORIGINS/,
  );
  assert.throws(
    () =>
      loadEnv({
        NODE_ENV: "production",
        JWT_SECRET: "x".repeat(40),
        DATABASE_URL: "postgresql://mds:mds@localhost:5432/mds",
        CORS_ORIGINS: "https://dashboard.example.com",
        SEED_DEMO_USERS: "true",
      }),
    /SEED_DEMO_USERS/,
  );
  // Stage 11: production requires the MFA encryption key as well.
  assert.throws(
    () =>
      loadEnv({
        NODE_ENV: "production",
        JWT_SECRET: "x".repeat(40),
        DATABASE_URL: "postgresql://localhost:5432/mds",
        CORS_ORIGINS: "https://dashboard.example.com",
      }),
    /MFA_ENCRYPTION_KEY/,
  );
  const ok = loadEnv({
    NODE_ENV: "production",
    JWT_SECRET: "x".repeat(40),
    DATABASE_URL: "postgresql://mds:mds@localhost:5432/mds",
    CORS_ORIGINS: "https://dashboard.example.com",
    MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString("base64"),
  });
  assert.deepEqual(ok.corsOrigins, ["https://dashboard.example.com"]);
  // L5: non-production must never point at a remote database.
  assert.throws(
    () => loadEnv({ NODE_ENV: "development", DATABASE_URL: "postgresql://mds:mds@db.example.com:5432/mds" }),
    /non-local host/,
  );
  assert.throws(
    () =>
      loadEnv({
        NODE_ENV: "test",
        DATABASE_URL: "postgresql://mds:mds@db.example.com:5432/mds",
        SEED_DEMO_USERS: "true",
      }),
    /non-local host/,
  );
  assert.doesNotThrow(() =>
    loadEnv({ NODE_ENV: "development", DATABASE_URL: "postgresql://mds:mds@localhost:5432/mds" }),
  );
});

test("health is liveness-only and ready reports repository state", async () => {
  const { app } = await setup();
  const health = await app.inject({ method: "GET", url: "/api/health" });
  assert.equal(health.statusCode, 200);
  assert.equal(health.json().status, "ok");
  assert.equal(health.headers["x-content-type-options"], "nosniff");

  const ready = await app.inject({ method: "GET", url: "/api/ready" });
  assert.equal(ready.statusCode, 200, ready.body);
  assert.equal(ready.json().status, "ready");
  assert.equal(ready.json().repositories, undefined);
  assert.equal(ready.json().database, undefined);
  await app.close();
});

test("errors share one shape with requestId (404, validation, oversized body)", async () => {
  const { app } = await setup({ BODY_LIMIT_BYTES: "2048" });

  const missing = await app.inject({ method: "GET", url: "/api/nope" });
  assert.equal(missing.statusCode, 404);
  assert.equal(missing.json().error, "NOT_FOUND");
  assert.ok(missing.json().requestId);

  const invalid = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "not-an-email", password: "x" },
  });
  assert.equal(invalid.statusCode, 400);
  assert.equal(invalid.json().error, "VALIDATION_ERROR");
  assert.ok(Array.isArray(invalid.json().issues));
  assert.ok(invalid.json().requestId);

  const oversized = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "owner@demo.mds", password: "x".repeat(4096) },
  });
  assert.equal(oversized.statusCode, 413);
  assert.equal(oversized.json().error, "PAYLOAD_TOO_LARGE");
  await app.close();
});

test("CORS allows listed origins and withholds headers from others", async () => {
  const { app } = await setup({ CORS_ORIGINS: "https://dashboard.example.com" });

  const allowed = await app.inject({
    method: "GET",
    url: "/api/health",
    headers: { origin: "https://dashboard.example.com" },
  });
  assert.equal(allowed.headers["access-control-allow-origin"], "https://dashboard.example.com");

  const denied = await app.inject({
    method: "GET",
    url: "/api/health",
    headers: { origin: "https://evil.example.com" },
  });
  assert.equal(denied.headers["access-control-allow-origin"], undefined);
  await app.close();
});

test("auth rate limit returns 429 after the configured burst", async () => {
  const { app } = await setup({ AUTH_RATE_LIMIT_PER_MINUTE: "2" });
  const attempt = () =>
    app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email: "owner@demo.mds", password: "wrong-password" },
    });
  assert.equal((await attempt()).statusCode, 401);
  assert.equal((await attempt()).statusCode, 401);
  const limited = await attempt();
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.json().error, "RATE_LIMITED");
  assert.ok(Number(limited.headers["retry-after"]) >= 1);
  await app.close();
});

test("expired refresh token and tampered access token are rejected", async () => {
  const { app, repos, login } = await setup();
  const owner = await repos.users.findByEmail("owner@demo.mds");
  assert.ok(owner);
  await repos.refreshTokens.create({
    userId: owner.id,
    tokenHash: hashRefreshToken("expired-refresh-token"),
    expiresAt: new Date(Date.now() - 1000),
  });
  const expired = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    payload: { refreshToken: "expired-refresh-token" },
  });
  assert.equal(expired.statusCode, 401);
  assert.equal(expired.json().error, "INVALID_REFRESH_TOKEN");

  const tokens = await login("owner@demo.mds", "demo-owner-password");
  const [header, payload] = tokens.accessToken.split(".");
  const tampered = await app.inject({
    method: "GET",
    url: "/api/auth/me",
    headers: { authorization: `Bearer ${header}.${payload}.invalidsignature` },
  });
  assert.equal(tampered.statusCode, 401);
  await app.close();
});

test("lesson lifecycle rejects terminal and skipped transitions", async () => {
  const { app, login } = await setup();
  const owner = await login("owner@demo.mds", "demo-owner-password");
  const headers = { authorization: `Bearer ${owner.accessToken}` };
  const created = await app.inject({ method: "POST", url: "/api/lessons", headers, payload: LESSON });
  assert.equal(created.statusCode, 201, created.body);
  const lessonId = created.json().data.id as string;

  const skipToCompleted = await app.inject({
    method: "PATCH",
    url: `/api/lessons/${lessonId}`,
    headers,
    payload: { status: "COMPLETED" },
  });
  assert.equal(skipToCompleted.statusCode, 409);

  const cancelled = await app.inject({
    method: "PATCH",
    url: `/api/lessons/${lessonId}`,
    headers,
    payload: { status: "CANCELLED" },
  });
  assert.equal(cancelled.statusCode, 200, cancelled.body);

  const revive = await app.inject({
    method: "PATCH",
    url: `/api/lessons/${lessonId}`,
    headers,
    payload: { status: "SCHEDULED" },
  });
  assert.equal(revive.statusCode, 409);
  assert.equal(revive.json().error, "CONFLICT");
  await app.close();
});

test("GPS trust exceptions surface poor accuracy, gaps, short lesson, odometer mismatch", async () => {
  const { app, login } = await setup();
  const owner = await login("owner@demo.mds", "demo-owner-password");
  const instructor = await login("instructor@demo.mds", "demo-instructor-password");
  const ownerHeaders = { authorization: `Bearer ${owner.accessToken}` };
  const instructorHeaders = { authorization: `Bearer ${instructor.accessToken}` };

  const created = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: ownerHeaders,
    payload: { ...LESSON, startsAt: new Date(Date.now() - 2 * 60_000).toISOString(), endsAt: new Date(Date.now() + 58 * 60_000).toISOString() },
  });
  const lesson = created.json().data;
  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: instructorHeaders,
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, odometerStartKm: 100, startedAt: lesson.startsAt },
  });
  assert.equal(started.statusCode, 201, started.body);
  const sessionId = started.json().data.id as string;
  const startMs = Date.parse(lesson.startsAt);

  // 12 minutes of movement with one poor-accuracy fix and a >3 minute gap,
  // covering far less than the 8 km odometer distance claimed at end.
  const points = [
    { seq: 0, timestamp: new Date(startMs).toISOString(), latitude: 15.85, longitude: 74.5, accuracyMeters: 5, speedMps: 2 },
    { seq: 1, timestamp: new Date(startMs + 60_000).toISOString(), latitude: 15.851, longitude: 74.5, accuracyMeters: 80, speedMps: 2 },
    { seq: 2, timestamp: new Date(startMs + 120_000).toISOString(), latitude: 15.852, longitude: 74.5, accuracyMeters: 5, speedMps: 2 },
    { seq: 3, timestamp: new Date(startMs + 600_000).toISOString(), latitude: 15.86, longitude: 74.5, accuracyMeters: 5, speedMps: 2 },
    { seq: 4, timestamp: new Date(startMs + 720_000).toISOString(), latitude: 15.862, longitude: 74.5, accuracyMeters: 5, speedMps: 2 },
  ];
  const batch = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: instructorHeaders,
    payload: { sessionId, points },
  });
  assert.equal(batch.statusCode, 200, batch.body);
  assert.ok(batch.json().data.exceptions.includes("POOR_ACCURACY"), batch.body);
  assert.ok(batch.json().data.exceptions.includes("GPS_GAP"), batch.body);

  const ended = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/end",
    headers: instructorHeaders,
    payload: { sessionId, skills: [], odometerEndKm: 108, endedAt: new Date(startMs + 720_000).toISOString() },
  });
  assert.equal(ended.statusCode, 200, ended.body);
  const exceptions = ended.json().data.exceptions as string[];
  assert.ok(exceptions.includes("SHORT_LESSON"), ended.body);
  assert.ok(exceptions.includes("ODOMETER_MISMATCH"), ended.body);
  assert.ok(ended.json().data.trustScore < 80);
  await app.close();
});

test("GPS ingestion rate limit returns 429 per user+session", async () => {
  const { app, login } = await setup({ GPS_RATE_LIMIT_PER_MINUTE: "1" });
  const owner = await login("owner@demo.mds", "demo-owner-password");
  const instructor = await login("instructor@demo.mds", "demo-instructor-password");
  const ownerHeaders = { authorization: `Bearer ${owner.accessToken}` };
  const instructorHeaders = { authorization: `Bearer ${instructor.accessToken}` };

  const created = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: ownerHeaders,
    payload: { ...LESSON, startsAt: new Date(Date.now() - 2 * 60_000).toISOString(), endsAt: new Date(Date.now() + 58 * 60_000).toISOString() },
  });
  const lesson = created.json().data;
  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: instructorHeaders,
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, startedAt: lesson.startsAt },
  });
  const sessionId = started.json().data.id as string;
  const point = {
    seq: 0,
    timestamp: lesson.startsAt,
    latitude: 15.85,
    longitude: 74.5,
    accuracyMeters: 5,
    speedMps: 0,
  };
  const first = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: instructorHeaders,
    payload: { sessionId, points: [point] },
  });
  assert.equal(first.statusCode, 200, first.body);
  const second = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: instructorHeaders,
    payload: { sessionId, points: [{ ...point, seq: 1 }] },
  });
  assert.equal(second.statusCode, 429);
  assert.equal(second.json().error, "RATE_LIMITED");
  await app.close();
});
