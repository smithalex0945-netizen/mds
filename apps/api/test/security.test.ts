import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app";
import { hashPassword } from "../src/auth/passwords";
import { loadEnv } from "../src/config/env";
import { createMemoryRepositories } from "../src/repositories/memory";

async function setup() {
  const env = loadEnv({ NODE_ENV: "test", JWT_SECRET: "test-secret-at-least-16-chars" });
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
  return { app, repos, login, owner, manager, instructor, headers };
}

const LESSON = {
  branchId: "branch-demo-1",
  instructorId: "instructor-demo-1",
  studentId: "student-demo-1",
  vehicleId: "vehicle-demo-1",
  startsAt: "2026-12-10T04:30:00.000Z",
  endsAt: "2026-12-10T05:30:00.000Z",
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
    payload: { sessionId, skills: [], endedAt: "2026-12-10T04:40:00.000Z" },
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
        { seq: 2, timestamp: "2026-12-20T04:30:00.000Z", latitude: 15.86, longitude: 74.5, accuracyMeters: 5, speedMps: 2 },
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
