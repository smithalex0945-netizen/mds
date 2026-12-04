import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { createMemoryRepositories } from "../src/repositories/memory";

async function setup() {
  const env = loadEnv({ NODE_ENV: "test", JWT_SECRET: "test-secret-at-least-16-chars" });
  const repos = await createMemoryRepositories({ seedDemo: true });
  const app = await buildApp(env, repos);
  const login = async (email: string, password: string) => {
    const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
    assert.equal(res.statusCode, 200, res.body);
    return { authorization: `Bearer ${(res.json() as { accessToken: string }).accessToken}` };
  };
  const owner = await login("owner@demo.mds", "demo-owner-password");
  const instructor = await login("instructor@demo.mds", "demo-instructor-password");
  const manager = await login("manager@demo.mds", "demo-manager-password");
  return { app, owner, instructor, manager };
}

const LESSON = {
  branchId: "branch-demo-1",
  instructorId: "instructor-demo-1",
  studentId: "student-demo-1",
  vehicleId: "vehicle-demo-1",
  startsAt: "2026-12-05T04:30:00.000Z",
  endsAt: "2026-12-05T05:30:00.000Z",
  plannedKm: 8,
};

async function createLesson(app: Awaited<ReturnType<typeof setup>>["app"], headers: Record<string, string>, overrides = {}) {
  const res = await app.inject({ method: "POST", url: "/api/lessons", headers, payload: { ...LESSON, ...overrides } });
  assert.equal(res.statusCode, 201, res.body);
  return res.json().data;
}

function routePoints(startIso: string, count = 11) {
  const start = Date.parse(startIso);
  return Array.from({ length: count }, (_, i) => ({
    seq: i,
    timestamp: new Date(start + i * 60_000).toISOString(),
    latitude: 15.85 + i * 0.001,
    longitude: 74.5,
    accuracyMeters: 5,
    speedMps: 2,
    isMock: false,
  }));
}

test("lesson scheduling rejects instructor and vehicle overlaps", async () => {
  const { app, owner } = await setup();
  await createLesson(app, owner);

  const instructorClash = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: owner,
    payload: { ...LESSON, studentId: "student-demo-2", startsAt: "2026-12-05T05:00:00.000Z", endsAt: "2026-12-05T06:00:00.000Z" },
  });
  assert.equal(instructorClash.statusCode, 409);

  const vehicleClash = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: owner,
    payload: { ...LESSON, instructorId: "instructor-demo-2", studentId: "student-demo-2", startsAt: "2026-12-05T05:15:00.000Z", endsAt: "2026-12-05T06:15:00.000Z" },
  });
  assert.equal(vehicleClash.statusCode, 409);

  const adjacent = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: owner,
    payload: { ...LESSON, startsAt: "2026-12-05T05:30:00.000Z", endsAt: "2026-12-05T06:30:00.000Z" },
  });
  assert.equal(adjacent.statusCode, 201, adjacent.body);
  await app.close();
});

test("lesson branch scoping and entity branch mismatch are enforced", async () => {
  const { app, owner, manager } = await setup();

  const mismatch = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: owner,
    payload: { ...LESSON, vehicleId: "vehicle-demo-2" },
  });
  assert.equal(mismatch.statusCode, 400);

  const crossBranch = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: manager,
    payload: { ...LESSON, branchId: "branch-demo-2" },
  });
  assert.equal(crossBranch.statusCode, 403);
  await app.close();
});

test("session flow: check-in, GPS dedupe, live view, end, confirm", async () => {
  const { app, owner, instructor } = await setup();
  const startMs = Date.now() - 2 * 60_000;
  const lesson = await createLesson(app, owner, {
    startsAt: new Date(startMs).toISOString(),
    endsAt: new Date(startMs + 10 * 60_000).toISOString(),
    plannedKm: 1,
  });

  const wrongCode = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: instructor,
    payload: { lessonId: lesson.id, studentCheckInCode: "000000" },
  });
  assert.equal(wrongCode.statusCode, 400);

  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: instructor,
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, odometerStartKm: 100, startedAt: lesson.startsAt },
  });
  assert.equal(started.statusCode, 201, started.body);
  const sessionId = started.json().data.id as string;
  assert.equal(started.json().data.studentCheckedIn, true);

  const lessonAfterStart = await app.inject({ method: "GET", url: `/api/lessons/${lesson.id}`, headers: owner });
  assert.equal(lessonAfterStart.json().data.status, "IN_PROGRESS");

  const points = routePoints(lesson.startsAt);
  const batch = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: instructor,
    payload: { sessionId, points },
  });
  assert.equal(batch.statusCode, 200, batch.body);
  assert.equal(batch.json().data.insertedCount, points.length);
  assert.ok(batch.json().data.distanceKm > 1 && batch.json().data.distanceKm < 1.3);
  assert.ok(batch.json().data.trustScore >= 80);

  const duplicateBatch = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: instructor,
    payload: { sessionId, points },
  });
  assert.equal(duplicateBatch.json().data.insertedCount, 0);
  assert.equal(duplicateBatch.json().data.duplicateCount, points.length);

  const live = await app.inject({ method: "GET", url: "/api/lesson-sessions/live", headers: owner });
  assert.equal(live.statusCode, 200);
  assert.equal(live.json().data.length, 1);
  assert.ok(live.json().data[0].lastLocation.latitude > 15.85);

  const ended = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/end",
    headers: instructor,
    payload: { sessionId, skills: ["clutch control", "parking"], odometerEndKm: 101.1, endedAt: new Date(startMs + 9 * 60_000).toISOString() },
  });
  assert.equal(ended.statusCode, 200, ended.body);
  assert.equal(ended.json().data.status, "COMPLETED");
  assert.deepEqual(ended.json().data.skills, ["clutch control", "parking"]);
  const trustBeforeConfirm = ended.json().data.trustScore as number;
  assert.ok(ended.json().data.exceptions.includes("MISSING_STUDENT_CONFIRMATION"));

  const confirmed = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/confirm",
    headers: owner,
    payload: { sessionId },
  });
  assert.equal(confirmed.statusCode, 200, confirmed.body);
  assert.equal(confirmed.json().data.studentConfirmed, true);
  assert.ok(confirmed.json().data.trustScore > trustBeforeConfirm);
  assert.ok(!confirmed.json().data.exceptions.includes("MISSING_STUDENT_CONFIRMATION"));

  const invalidTransition = await app.inject({
    method: "PATCH",
    url: `/api/lessons/${lesson.id}`,
    headers: owner,
    payload: { status: "SCHEDULED" },
  });
  assert.equal(invalidTransition.statusCode, 409);
  await app.close();
});

test("mock GPS lowers trust and dispute marks the session disputed", async () => {
  const { app, owner, instructor } = await setup();
  const startMs = Date.now() - 2 * 60_000;
  const lesson = await createLesson(app, owner, {
    startsAt: new Date(startMs).toISOString(),
    endsAt: new Date(startMs + 60 * 60_000).toISOString(),
  });
  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: instructor,
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, startedAt: lesson.startsAt },
  });
  const sessionId = started.json().data.id as string;
  const points = routePoints(lesson.startsAt, 4).map((p, i) => ({ ...p, isMock: i === 2 }));
  const batch = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: instructor,
    payload: { sessionId, points },
  });
  assert.ok(batch.json().data.exceptions.includes("MOCK_LOCATION"));
  assert.ok(batch.json().data.trustScore < 80);

  await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/end",
    headers: instructor,
    payload: { sessionId, skills: [], endedAt: new Date(startMs + 5 * 60_000).toISOString() },
  });
  const disputed = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/dispute",
    headers: owner,
    payload: { sessionId, reason: "Student says lesson was shorter than recorded" },
  });
  assert.equal(disputed.statusCode, 200, disputed.body);
  assert.equal(disputed.json().data.status, "DISPUTED");
  assert.equal(disputed.json().data.disputeReason, "Student says lesson was shorter than recorded");
  await app.close();
});

test("another instructor cannot start someone else's lesson", async () => {
  const { app, owner } = await setup();
  const lesson = await createLesson(app, owner);
  const created = await app.inject({
    method: "POST",
    url: "/api/instructors",
    headers: owner,
    payload: { name: "Other Instructor", email: "other@demo.mds", password: "OtherInstructor123", branchId: "branch-demo-1" },
  });
  assert.equal(created.statusCode, 201, created.body);
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "other@demo.mds", password: "OtherInstructor123" },
  });
  const otherHeaders = { authorization: `Bearer ${login.json().accessToken}` };
  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: otherHeaders,
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode },
  });
  assert.equal(started.statusCode, 403);
  await app.close();
});
