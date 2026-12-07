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

type App = Awaited<ReturnType<typeof setup>>["app"];

/** 61 points, one minute apart — a 60-minute session with ~6.7 GPS km. */
function routePoints(startIso: string) {
  const start = Date.parse(startIso);
  return Array.from({ length: 61 }, (_, i) => ({
    seq: i,
    timestamp: new Date(start + i * 60_000).toISOString(),
    latitude: 15.85 + i * 0.001,
    longitude: 74.5,
    accuracyMeters: 5,
    speedMps: 2,
    isMock: false,
  }));
}

async function createVehicle(app: App, headers: Record<string, string>, registrationNo: string) {
  const res = await app.inject({
    method: "POST",
    url: "/api/vehicles",
    headers,
    payload: { branchId: "branch-demo-1", registrationNo, label: `Car ${registrationNo}`, vehicleClass: "LMV", dualControl: true },
  });
  assert.equal(res.statusCode, 201, res.body);
  return res.json().data;
}

async function completeLesson(
  app: App,
  owner: Record<string, string>,
  actor: Record<string, string>,
  input: { instructorId: string; vehicleId: string; studentId: string; startsAt: string; endsAt: string; lessonKind: "PRACTICAL" | "THEORY"; odometerStartKm: number; odometerEndKm: number },
) {
  const created = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: owner,
    payload: {
      branchId: "branch-demo-1",
      instructorId: input.instructorId,
      studentId: input.studentId,
      vehicleId: input.vehicleId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      plannedKm: 8,
      lessonKind: input.lessonKind,
    },
  });
  assert.equal(created.statusCode, 201, created.body);
  const lesson = created.json().data;

  const marked = await app.inject({
    method: "PATCH",
    url: `/api/lessons/${lesson.id}`,
    headers: owner,
    payload: { attendanceStatus: "PRESENT" },
  });
  assert.equal(marked.statusCode, 200, marked.body);

  const started = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/start",
    headers: actor,
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, odometerStartKm: input.odometerStartKm },
  });
  assert.equal(started.statusCode, 201, started.body);
  const sessionId = started.json().data.id as string;

  const batch = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: actor,
    payload: { sessionId, points: routePoints(input.startsAt) },
  });
  assert.equal(batch.statusCode, 200, batch.body);
  assert.equal(batch.json().data.insertedCount, 61, batch.body);

  const ended = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/end",
    headers: actor,
    payload: {
      sessionId,
      skills: ["clutch control"],
      odometerEndKm: input.odometerEndKm,
      endedAt: new Date(Date.parse(input.startsAt) + 55 * 60_000).toISOString(),
    },
  });
  assert.equal(ended.statusCode, 200, ended.body);
  return lesson;
}

test("Form 14: completed lessons count as evidenced hours; incomplete syllabus shown; missing fields listed, not defaulted", async () => {
  const { app, owner, instructor } = await setup();
  const now = Date.now();
  const vehicle2 = await createVehicle(app, owner, "KA51-RTO-08");

  // Lesson A: 60-min PRACTICAL, instructor-demo-1 / vehicle-demo-1.
  await completeLesson(app, owner, instructor, {
    instructorId: "instructor-demo-1",
    vehicleId: "vehicle-demo-1",
    studentId: "student-demo-1",
    startsAt: new Date(now - 2 * 60_000).toISOString(),
    endsAt: new Date(now + 58 * 60_000).toISOString(),
    lessonKind: "PRACTICAL",
    odometerStartKm: 100,
    odometerEndKm: 106.7,
  });
  // Lesson B: 60-min THEORY, instructor-demo-2 / second car (no overlap).
  await completeLesson(app, owner, owner, {
    instructorId: "instructor-demo-2",
    vehicleId: vehicle2.id,
    studentId: "student-demo-1",
    startsAt: new Date(now + 30 * 60_000).toISOString(),
    endsAt: new Date(now + 90 * 60_000).toISOString(),
    lessonKind: "THEORY",
    odometerStartKm: 200,
    odometerEndKm: 206.7,
  });

  const res = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/form-14", headers: owner });
  assert.equal(res.statusCode, 200, res.body);
  const doc = res.json().data;
  assert.equal(doc.form, "FORM_14");
  assert.equal(doc.branch.id, "branch-demo-1");

  const studentA = doc.entries.find((e: { studentId: string }) => e.studentId === "student-demo-1");
  assert.ok(studentA, "student-demo-1 must be in the register");
  assert.equal(studentA.completedLessons, 2);
  assert.equal(studentA.completedPracticalHours, 1);
  assert.equal(studentA.completedTheoryHours, 1);
  assert.equal(studentA.presentCount, 2);
  assert.equal(studentA.prescribedTheoryHours, 8);
  assert.equal(studentA.prescribedPracticalHours, 20);
  // 1h of 8h theory and 1h of 20h practical: syllabus is incomplete.
  assert.equal(studentA.syllabusComplete, false);
  assert.ok(studentA.totalGpsKm > 10, `expected >10 GPS km, got ${studentA.totalGpsKm}`);
  assert.deepEqual(studentA.missingFields, []);

  // student-demo-2 has no enrolment and no RTO fields recorded.
  const studentB = doc.entries.find((e: { studentId: string }) => e.studentId === "student-demo-2");
  assert.ok(studentB, "student-demo-2 must be in the register");
  assert.equal(studentB.courseName, null);
  assert.equal(studentB.completedLessons, 0);
  // No enrolment, so no course exists to flag syllabus hours for; the
  // register already shows courseName null for this student.
  assert.deepEqual(studentB.missingFields, [
    "address",
    "learnerLicenceNo",
    "learnerLicenceIssuedAt",
    "learnerLicenceExpiry",
  ]);

  // Per-student view returns only that student.
  const single = await app.inject({ method: "GET", url: "/api/students/student-demo-1/form-14", headers: owner });
  assert.equal(single.statusCode, 200);
  assert.equal(single.json().data.entries.length, 1);
  assert.equal(single.json().data.entries[0].studentId, "student-demo-1");
  await app.close();
});

test("Form 15: daily log matches lesson/GPS records; scheduled lessons are not counted as done", async () => {
  const { app, owner, instructor } = await setup();
  const now = Date.now();
  const today = new Date(now).toISOString().slice(0, 10);

  await completeLesson(app, owner, instructor, {
    instructorId: "instructor-demo-1",
    vehicleId: "vehicle-demo-1",
    studentId: "student-demo-1",
    startsAt: new Date(now - 2 * 60_000).toISOString(),
    endsAt: new Date(now + 58 * 60_000).toISOString(),
    lessonKind: "PRACTICAL",
    odometerStartKm: 100,
    odometerEndKm: 106.7,
  });

  // A SCHEDULED lesson tomorrow must appear in its day's log but with no
  // GPS evidence and must not add to Form 14 completed hours.
  const tomorrow = new Date(now + 24 * 60 * 60_000);
  const scheduled = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: owner,
    payload: {
      branchId: "branch-demo-1",
      instructorId: "instructor-demo-1",
      studentId: "student-demo-1",
      vehicleId: "vehicle-demo-1",
      startsAt: new Date(tomorrow.setUTCHours(4, 30, 0, 0)).toISOString(),
      endsAt: new Date(tomorrow.setUTCHours(5, 30, 0, 0)).toISOString(),
      lessonKind: "PRACTICAL",
    },
  });
  assert.equal(scheduled.statusCode, 201, scheduled.body);

  const res = await app.inject({ method: "GET", url: `/api/rto/form-15?branchId=branch-demo-1&date=${today}`, headers: owner });
  assert.equal(res.statusCode, 200, res.body);
  const doc = res.json().data;
  assert.equal(doc.form, "FORM_15");
  assert.equal(doc.entries.length, 1);
  const entry = doc.entries[0];
  assert.equal(entry.studentName, "Demo Student A");
  assert.equal(entry.instructorName, "Demo Instructor A");
  assert.equal(entry.vehicleRegistrationNo, "DEMO-01");
  assert.equal(entry.lessonKind, "PRACTICAL");
  assert.equal(entry.attendanceStatus, "PRESENT");
  assert.equal(entry.durationMinutes, 60);
  assert.equal(entry.durationSource, "SESSION");
  assert.ok(entry.gpsDistanceKm > 6 && entry.gpsDistanceKm < 7, `gps km ${entry.gpsDistanceKm}`);
  assert.equal(entry.odometerDistanceKm, 6.7);
  assert.equal(entry.studentCheckedIn, true);
  assert.equal(entry.status, "COMPLETED");
  assert.ok(entry.trustScore !== null);

  // Tomorrow's log shows the scheduled lesson with no GPS evidence.
  const tomorrowDate = new Date(now + 24 * 60 * 60_000).toISOString().slice(0, 10);
  const next = await app.inject({ method: "GET", url: `/api/rto/form-15?branchId=branch-demo-1&date=${tomorrowDate}`, headers: owner });
  assert.equal(next.json().data.entries.length, 1);
  assert.equal(next.json().data.entries[0].status, "SCHEDULED");
  assert.equal(next.json().data.entries[0].gpsDistanceKm, null);
  assert.equal(next.json().data.entries[0].durationMinutes, null);

  // Form 14 counts only the completed lesson.
  const form14 = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/form-14", headers: owner });
  const studentA = form14.json().data.entries.find((e: { studentId: string }) => e.studentId === "student-demo-1");
  assert.equal(studentA.completedLessons, 1);
  await app.close();
});

test("Form 14/15 HTML and CSV exports render; bad dates rejected", async () => {
  const { app, owner } = await setup();
  const html = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/form-14?format=html", headers: owner });
  assert.equal(html.statusCode, 200);
  assert.match(html.headers["content-type"] as string, /text\/html/);
  assert.match(html.body, /Form 14/);
  assert.match(html.body, /Demo Student A/);
  assert.match(html.body, /Not recorded/);

  const csv = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/form-15?format=csv", headers: owner });
  assert.equal(csv.statusCode, 200);
  assert.match(csv.headers["content-type"] as string, /text\/csv/);
  assert.match(csv.body, /^date,lesson_id,student,/);

  const badDate = await app.inject({ method: "GET", url: "/api/rto/form-15?branchId=branch-demo-1&date=08-12-2026", headers: owner });
  assert.equal(badDate.statusCode, 400);
  const badRange = await app.inject({
    method: "GET",
    url: "/api/rto/form-15?branchId=branch-demo-1&from=2026-12-09T00:00:00.000Z&to=2026-12-08T00:00:00.000Z",
    headers: owner,
  });
  assert.equal(badRange.statusCode, 400);
  const missingBranch = await app.inject({ method: "GET", url: "/api/rto/form-14", headers: owner });
  assert.equal(missingBranch.statusCode, 400);
  await app.close();
});

test("Form 14/15 are branch-scoped and instructor-scoped; unauthenticated is rejected", async () => {
  const { app, owner, instructor, manager } = await setup();
  const noAuth = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/form-14" });
  assert.equal(noAuth.statusCode, 401);

  // Manager of branch-demo-1 cannot read branch-demo-2's register.
  const cross = await app.inject({ method: "GET", url: "/api/branches/branch-demo-2/form-14", headers: manager });
  assert.equal(cross.statusCode, 403);
  const cross15 = await app.inject({ method: "GET", url: "/api/branches/branch-demo-2/form-15", headers: manager });
  assert.equal(cross15.statusCode, 403);

  // Instructor sees only students they taught (demo-1 has no lessons yet,
  // so the register is empty for them; demo-2's per-student form is denied).
  const own = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/form-14", headers: instructor });
  assert.equal(own.statusCode, 200);
  assert.deepEqual(own.json().data.entries, []);
  const denied = await app.inject({ method: "GET", url: "/api/students/student-demo-2/form-14", headers: instructor });
  assert.equal(denied.statusCode, 403);

  // Owner sees everything.
  const all = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/form-14", headers: owner });
  assert.equal(all.json().data.entries.length, 2);
  await app.close();
});
