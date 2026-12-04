import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app";
import { hashPassword } from "../src/auth/passwords";
import { loadEnv } from "../src/config/env";
import { createMemoryRepositories } from "../src/repositories/memory";

async function setup(envOverrides: Record<string, string> = {}) {
  const env = loadEnv({ NODE_ENV: "test", JWT_SECRET: "test-secret-at-least-16-chars", ...envOverrides });
  const repos = await createMemoryRepositories({ seedDemo: true });
  const app = await buildApp(env, repos);
  const login = async (email: string, password: string) => {
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
    assert.equal(res.statusCode, 200, res.body);
    return res.json() as { accessToken: string; refreshToken: string; user: { id: string; role: string } };
  };
  const owner = await login("owner@demo.mds", "demo-owner-password");
  const manager = await login("manager@demo.mds", "demo-manager-password");
  const instructor = await login("instructor@demo.mds", "demo-instructor-password");
  const headers = (t: { accessToken: string }) => ({ authorization: `Bearer ${t.accessToken}` });
  return { app, repos, env, login, owner, manager, instructor, headers };
}

const LESSON_START_MS = Date.now() - 2 * 60_000;
const LESSON = {
  branchId: "branch-demo-1",
  instructorId: "instructor-demo-1",
  studentId: "student-demo-1",
  vehicleId: "vehicle-demo-1",
  startsAt: new Date(LESSON_START_MS).toISOString(),
  endsAt: new Date(LESSON_START_MS + 60 * 60_000).toISOString(),
  plannedKm: 8,
};

test("H1: core reads are branch-scoped (list + get-by-id IDOR)", async () => {
  const { app, owner, manager, headers } = await setup();
  const branch2Student = await app.inject({
    method: "POST",
    url: "/api/students",
    headers: headers(owner),
    payload: { name: "Branch Two Student", branchId: "branch-demo-2" },
  });
  assert.equal(branch2Student.statusCode, 201, branch2Student.body);
  const studentId = branch2Student.json().data.id as string;

  const list = await app.inject({ method: "GET", url: "/api/students?pageSize=100", headers: headers(manager) });
  assert.equal(list.statusCode, 200);
  assert.ok(list.json().data.every((s: { branchId: string }) => s.branchId === "branch-demo-1"));

  const explicit = await app.inject({
    method: "GET",
    url: "/api/students?branchId=branch-demo-2",
    headers: headers(manager),
  });
  assert.equal(explicit.statusCode, 403);

  const get = await app.inject({ method: "GET", url: `/api/students/${studentId}`, headers: headers(manager) });
  assert.equal(get.statusCode, 403);

  const branches = await app.inject({ method: "GET", url: "/api/branches", headers: headers(manager) });
  assert.deepEqual(
    branches.json().data.map((b: { id: string }) => b.id),
    ["branch-demo-1"],
  );

  const vehicles = await app.inject({ method: "GET", url: "/api/vehicles/vehicle-demo-2", headers: headers(manager) });
  assert.equal(vehicles.statusCode, 403);

  const enrolments = await app.inject({
    method: "GET",
    url: `/api/enrolments?studentId=${studentId}`,
    headers: headers(manager),
  });
  assert.equal(enrolments.statusCode, 403);
  await app.close();
});

test("H2: check-in code is staff-only and locks after repeated failures", async () => {
  const { app, owner, instructor, headers } = await setup();
  const created = await app.inject({ method: "POST", url: "/api/lessons", headers: headers(owner), payload: LESSON });
  assert.equal(created.statusCode, 201, created.body);
  const lesson = created.json().data;
  assert.equal(typeof lesson.checkInCode, "string");

  const instructorRead = await app.inject({ method: "GET", url: `/api/lessons/${lesson.id}`, headers: headers(instructor) });
  assert.equal(instructorRead.statusCode, 200);
  assert.equal(instructorRead.json().data.checkInCode, null);

  for (let i = 0; i < 5; i += 1) {
    const wrong = await app.inject({
      method: "POST",
      url: "/api/lesson-sessions/start",
      headers: headers(instructor),
      payload: { lessonId: lesson.id, studentCheckInCode: "000000", startedAt: lesson.startsAt },
    });
    assert.equal(wrong.statusCode, 400);
  }
  const locked = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: headers(instructor),
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, startedAt: lesson.startsAt },
  });
  assert.equal(locked.statusCode, 429);
  await app.close();
});

test("H3: web login uses an httpOnly refresh cookie with CSRF checks", async () => {
  const { app } = await setup();
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { "x-mds-client": "web", origin: "http://localhost:3000" },
    payload: { email: "owner@demo.mds", password: "demo-owner-password" },
  });
  assert.equal(login.statusCode, 200, login.body);
  assert.equal(login.json().refreshToken, undefined);
  const cookie = String(login.headers["set-cookie"] ?? "");
  assert.ok(cookie.includes("mds_refresh="));
  assert.ok(cookie.includes("HttpOnly"));

  const refresh = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    headers: { "x-mds-client": "web", origin: "http://localhost:3000", cookie },
    payload: {},
  });
  assert.equal(refresh.statusCode, 200, refresh.body);
  assert.equal(refresh.json().refreshToken, undefined);

  const csrf = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    headers: { cookie },
    payload: {},
  });
  assert.equal(csrf.statusCode, 403);
  await app.close();
});

test("M1/L3: refresh reuse revokes the family; password change invalidates tokens", async () => {
  const { app, login, headers } = await setup();
  const first = await login("owner@demo.mds", "demo-owner-password");
  const refreshed = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    payload: { refreshToken: first.refreshToken },
  });
  assert.equal(refreshed.statusCode, 200);
  const second = refreshed.json() as { refreshToken: string };

  const reuse = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    payload: { refreshToken: first.refreshToken },
  });
  assert.equal(reuse.statusCode, 401);
  const familyDead = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    payload: { refreshToken: second.refreshToken },
  });
  assert.equal(familyDead.statusCode, 401);

  const session = await login("owner@demo.mds", "demo-owner-password");
  const changed = await app.inject({
    method: "POST",
    url: "/api/auth/change-password",
    headers: headers(session),
    payload: { currentPassword: "demo-owner-password", newPassword: "NewOwnerPass123" },
  });
  assert.equal(changed.statusCode, 200, changed.body);

  const staleAccess = await app.inject({ method: "GET", url: "/api/auth/me", headers: headers(session) });
  assert.equal(staleAccess.statusCode, 401);
  const staleRefresh = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    payload: { refreshToken: session.refreshToken },
  });
  assert.equal(staleRefresh.statusCode, 401);
  const relogin = await login("owner@demo.mds", "NewOwnerPass123");
  assert.ok(relogin.accessToken);
  await app.close();
});

test("M4/M5: session ownership and linked-student confirm rules", async () => {
  const { app, repos, owner, instructor, headers } = await setup();
  const created = await app.inject({ method: "POST", url: "/api/lessons", headers: headers(owner), payload: LESSON });
  const lesson = created.json().data;
  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: headers(instructor),
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, startedAt: lesson.startsAt },
  });
  assert.equal(started.statusCode, 201, started.body);
  const sessionId = started.json().data.id as string;
  await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/end",
    headers: headers(instructor),
    payload: { sessionId, skills: [], endedAt: new Date(LESSON_START_MS + 10 * 60_000).toISOString() },
  });

  const other = await app.inject({
    method: "POST",
    url: "/api/instructors",
    headers: headers(owner),
    payload: { name: "Other Instructor", email: "other2@demo.mds", password: "OtherInstructor123", branchId: "branch-demo-1" },
  });
  assert.equal(other.statusCode, 201, other.body);
  const otherLogin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "other2@demo.mds", password: "OtherInstructor123" },
  });
  const otherHeaders = { authorization: `Bearer ${otherLogin.json().accessToken}` };
  const crossRead = await app.inject({ method: "GET", url: `/api/lessons/${lesson.id}/session`, headers: otherHeaders });
  assert.equal(crossRead.statusCode, 403);

  // Unlinked STUDENT account must not confirm someone else's session.
  await repos.users.create({
    branchId: "branch-demo-1",
    name: "Unlinked Student",
    email: "student@demo.mds",
    passwordHash: await hashPassword("StudentPass123"),
    role: "STUDENT",
  });
  const studentLogin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "student@demo.mds", password: "StudentPass123" },
  });
  const confirm = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/confirm",
    headers: { authorization: `Bearer ${studentLogin.json().accessToken}` },
    payload: { sessionId },
  });
  assert.equal(confirm.statusCode, 403);
  await app.close();
});

test("M6: zero-elapsed GPS teleports do not accumulate distance", async () => {
  const { app, owner, instructor, headers } = await setup();
  const created = await app.inject({ method: "POST", url: "/api/lessons", headers: headers(owner), payload: LESSON });
  const lesson = created.json().data;
  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: headers(instructor),
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, startedAt: lesson.startsAt },
  });
  const sessionId = started.json().data.id as string;
  const batch = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: headers(instructor),
    payload: {
      sessionId,
      points: [
        { seq: 0, timestamp: lesson.startsAt, latitude: 15.85, longitude: 74.5, accuracyMeters: 5, speedMps: 0 },
        { seq: 1, timestamp: lesson.startsAt, latitude: 15.95, longitude: 74.5, accuracyMeters: 5, speedMps: 0 },
        { seq: 2, timestamp: new Date(LESSON_START_MS + 10 * 24 * 60 * 60_000).toISOString(), latitude: 15.86, longitude: 74.5, accuracyMeters: 5, speedMps: 2 },
      ],
    },
  });
  assert.equal(batch.statusCode, 200, batch.body);
  assert.ok(batch.json().data.distanceKm < 0.05, batch.body);
  assert.ok(batch.json().data.exceptions.includes("IMPOSSIBLE_SPEED"), batch.body);
  assert.ok(batch.json().data.exceptions.includes("TIMESTAMP_OUT_OF_WINDOW"), batch.body);
  await app.close();
});

test("M8: audit log records auth and write events", async () => {
  const { app, repos, owner, headers } = await setup();
  await app.inject({
    method: "POST",
    url: "/api/students",
    headers: headers(owner),
    payload: { name: "Audited Student", branchId: "branch-demo-1" },
  });
  const logs = await repos.auditLogs.list(100);
  const actions = logs.map((l) => l.action);
  assert.ok(actions.includes("AUTH_LOGIN"));
  assert.ok(actions.includes("STUDENT_CREATED"));
  await app.close();
});

test("N1/N2: server-time lock cannot be bypassed; staff unlock restores start", async () => {
  const { app, owner, manager, instructor, headers } = await setup();
  const created = await app.inject({ method: "POST", url: "/api/lessons", headers: headers(owner), payload: LESSON });
  const lesson = created.json().data;
  for (let i = 0; i < 5; i += 1) {
    const wrong = await app.inject({
      method: "POST",
      url: "/api/lesson-sessions/start",
      headers: headers(instructor),
      payload: { lessonId: lesson.id, studentCheckInCode: "000000", startedAt: new Date().toISOString() },
    });
    assert.equal(wrong.statusCode, 400, wrong.body);
  }
  const bypass = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: headers(instructor),
    payload: {
      lessonId: lesson.id,
      studentCheckInCode: lesson.checkInCode,
      startedAt: new Date(Date.now() + 20 * 60_000).toISOString(),
    },
  });
  assert.notEqual(bypass.statusCode, 201, bypass.body);

  const lockedNow = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: headers(instructor),
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, startedAt: new Date().toISOString() },
  });
  assert.equal(lockedNow.statusCode, 429, lockedNow.body);

  const instructorUnlock = await app.inject({
    method: "POST",
    url: `/api/lessons/${lesson.id}/check-in/unlock`,
    headers: headers(instructor),
    payload: {},
  });
  assert.equal(instructorUnlock.statusCode, 403);

  const unlocked = await app.inject({
    method: "POST",
    url: `/api/lessons/${lesson.id}/check-in/unlock`,
    headers: headers(manager),
    payload: {},
  });
  assert.equal(unlocked.statusCode, 200, unlocked.body);
  assert.equal(unlocked.json().data.checkInLockedUntil, null);

  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: headers(instructor),
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, startedAt: new Date().toISOString() },
  });
  assert.equal(started.statusCode, 201, started.body);
  await app.close();
});

test("N3: cookie refresh requires an allow-listed Origin", async () => {
  const { app } = await setup();
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: { "x-mds-client": "web", origin: "http://localhost:3000" },
    payload: { email: "owner@demo.mds", password: "demo-owner-password" },
  });
  const cookie = String(login.headers["set-cookie"] ?? "");
  const noOrigin = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    headers: { "x-mds-client": "web", cookie },
    payload: {},
  });
  assert.equal(noOrigin.statusCode, 403);
  const withOrigin = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    headers: { "x-mds-client": "web", origin: "http://localhost:3000", cookie },
    payload: {},
  });
  assert.equal(withOrigin.statusCode, 200, withOrigin.body);
  await app.close();
});

test("N4: global limiter runs before the auth user lookup", async () => {
  const { app, repos, owner, headers } = await setup({ GLOBAL_RATE_LIMIT_PER_MINUTE: "4" });
  let lookups = 0;
  const original = repos.users.findById.bind(repos.users);
  repos.users.findById = async (id: string) => {
    lookups += 1;
    return original(id);
  };
  const first = await app.inject({ method: "GET", url: "/api/auth/me", headers: headers(owner) });
  assert.equal(first.statusCode, 200, first.body);
  const afterFirst = lookups;
  assert.ok(afterFirst > 0);
  const limited = await app.inject({ method: "GET", url: "/api/auth/me", headers: headers(owner) });
  assert.equal(limited.statusCode, 429, limited.body);
  assert.equal(lookups, afterFirst);
  await app.close();
});

test("L3: concurrent refresh rotates exactly once", async () => {
  const { app, login } = await setup();
  const first = await login("owner@demo.mds", "demo-owner-password");
  const attempt = () =>
    app.inject({ method: "POST", url: "/api/auth/refresh", payload: { refreshToken: first.refreshToken } });
  const results = await Promise.all([attempt(), attempt()]);
  assert.deepEqual(
    results.map((r) => r.statusCode).sort(),
    [200, 401],
  );
  // Exactly one rotation succeeds; the loser is rejected (and strict reuse
  // handling may revoke the family, forcing a fresh login).
  await app.close();
});

test("N6: retention deletes old GPS points and audits; audit failures escalate", async () => {
  const { app, repos, env, owner, instructor, headers } = await setup();
  const { runGpsRetentionOnce } = await import("../src/services/retention");
  const { getAuditFailureCount } = await import("../src/services/audit");
  const created = await app.inject({ method: "POST", url: "/api/lessons", headers: headers(owner), payload: LESSON });
  const lesson = created.json().data;
  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: headers(instructor),
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, startedAt: new Date().toISOString() },
  });
  const sessionId = started.json().data.id as string;
  await repos.lessonSessions.addGpsPoints(sessionId, [
    {
      seq: 0,
      timestamp: new Date(Date.now() - 100 * 24 * 60 * 60_000).toISOString(),
      latitude: 15.85,
      longitude: 74.5,
      accuracyMeters: 5,
      speedMps: 0,
    },
  ]);
  const deleted = await runGpsRetentionOnce(repos, env, app.log);
  assert.ok(deleted >= 1);
  const actions = (await repos.auditLogs.list(100)).map((l) => l.action);
  assert.ok(actions.includes("GPS_RETENTION_DELETED"));

  const before = getAuditFailureCount();
  repos.auditLogs.create = async () => {
    throw new Error("audit store down");
  };
  const loginRes = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "owner@demo.mds", password: "demo-owner-password" },
  });
  assert.equal(loginRes.statusCode, 200, loginRes.body);
  assert.ok(getAuditFailureCount() > before);
  await app.close();
});
