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
  const frontDesk = await login("frontdesk@demo.mds", "demo-frontdesk-password");
  return { app, owner, instructor, manager, frontDesk };
}

type App = Awaited<ReturnType<typeof setup>>["app"];
type Headers = Record<string, string>;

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

async function createVehicle(app: App, headers: Headers, registrationNo: string) {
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
  owner: Headers,
  actor: Headers,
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

/** A student enrolled in a 1h-theory / 1h-practical course, with both lessons completed. */
async function readyStudent(app: App, owner: Headers, instructor: Headers) {
  const courseRes = await app.inject({
    method: "POST",
    url: "/api/courses",
    headers: owner,
    payload: { name: "Form 5 Test LMV", totalLessons: 2, theoryHours: 1, practicalHours: 1, includesClassroom: true },
  });
  assert.equal(courseRes.statusCode, 201, courseRes.body);
  const course = courseRes.json().data;

  const studentRes = await app.inject({
    method: "POST",
    url: "/api/students",
    headers: owner,
    payload: {
      name: "Form 5 Student",
      branchId: "branch-demo-1",
      address: "Test Address, Nehru Nagar, Belagavi",
      learnerLicenceNo: "KA5120240000002",
      learnerLicenceIssuedAt: "2026-11-01T00:00:00.000Z",
      learnerLicenceExpiry: "2027-05-01T00:00:00.000Z",
    },
  });
  assert.equal(studentRes.statusCode, 201, studentRes.body);
  const student = studentRes.json().data;

  const enrolRes = await app.inject({
    method: "POST",
    url: "/api/enrolments",
    headers: owner,
    payload: { studentId: student.id, courseId: course.id },
  });
  assert.equal(enrolRes.statusCode, 201, enrolRes.body);

  const now = Date.now();
  const vehicle2 = await createVehicle(app, owner, "KA51-FORM5-02");
  await completeLesson(app, owner, instructor, {
    instructorId: "instructor-demo-1",
    vehicleId: "vehicle-demo-1",
    studentId: student.id,
    startsAt: new Date(now - 2 * 60_000).toISOString(),
    endsAt: new Date(now + 58 * 60_000).toISOString(),
    lessonKind: "PRACTICAL",
    odometerStartKm: 100,
    odometerEndKm: 106.7,
  });
  await completeLesson(app, owner, owner, {
    instructorId: "instructor-demo-2",
    vehicleId: vehicle2.id,
    studentId: student.id,
    startsAt: new Date(now + 30 * 60_000).toISOString(),
    endsAt: new Date(now + 90 * 60_000).toISOString(),
    lessonKind: "THEORY",
    odometerStartKm: 200,
    odometerEndKm: 206.7,
  });
  return student;
}

test("Form 5: incomplete syllabus cannot be signed off or issued", async () => {
  const { app, owner, instructor } = await setup();
  // One completed PRACTICAL lesson so instructor-demo-1 has taught the
  // student (sign-off reaches the syllabus gate instead of the 403
  // instructor-scope check), but 1h of 8h theory / 1h of 20h practical
  // leaves the syllabus incomplete.
  const now = Date.now();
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

  const readinessRes = await app.inject({ method: "GET", url: "/api/students/student-demo-1/readiness", headers: owner });
  assert.equal(readinessRes.statusCode, 200, readinessRes.body);
  const readiness = readinessRes.json().data;
  assert.equal(readiness.syllabusComplete, false);
  assert.equal(readiness.readyToSignOff, false);
  assert.ok(readiness.blockers.includes("theoryHoursIncomplete"));
  assert.ok(readiness.blockers.includes("practicalHoursIncomplete"));
  assert.equal(readiness.prescribedTheoryHours, 8);
  assert.equal(readiness.prescribedPracticalHours, 20);

  const signOff = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/form-5/sign-off",
    headers: instructor,
    payload: {},
  });
  assert.equal(signOff.statusCode, 409, signOff.body);
  assert.ok((signOff.json().blockers as string[]).includes("theoryHoursIncomplete"));

  const issue = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/form-5/issue",
    headers: owner,
    payload: {},
  });
  assert.equal(issue.statusCode, 409, issue.body);
  await app.close();
});

test("Form 5: full flow — readiness → sign-off → issue → revoke → re-sign-off → re-issue", async () => {
  const { app, owner, instructor } = await setup();
  const student = await readyStudent(app, owner, instructor);

  const readinessRes = await app.inject({ method: "GET", url: `/api/students/${student.id}/readiness`, headers: owner });
  assert.equal(readinessRes.statusCode, 200, readinessRes.body);
  const readiness = readinessRes.json().data;
  assert.equal(readiness.syllabusComplete, true);
  assert.equal(readiness.completedTheoryHours, 1);
  assert.equal(readiness.completedPracticalHours, 1);
  assert.equal(readiness.attendancePct, 100);
  assert.deepEqual(readiness.blockers, []);
  assert.equal(readiness.readyToSignOff, true);
  assert.ok(readiness.readinessScore >= 70, `score ${readiness.readinessScore}`);
  assert.ok(readiness.avgTrustScore !== null);

  // Issue without sign-off is refused.
  const earlyIssue = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/issue`,
    headers: owner,
    payload: {},
  });
  assert.equal(earlyIssue.statusCode, 409, earlyIssue.body);

  // Sign-off by the instructor who taught the student.
  const signOff = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/sign-off`,
    headers: instructor,
    payload: { notes: "Ready for RTO test" },
  });
  assert.equal(signOff.statusCode, 201, signOff.body);
  assert.equal(signOff.json().data.status, "SIGNED_OFF");
  assert.equal(signOff.json().data.certificateNo, null);

  // A second sign-off while one is active is refused.
  const duplicateSignOff = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/sign-off`,
    headers: instructor,
    payload: {},
  });
  assert.equal(duplicateSignOff.statusCode, 409, duplicateSignOff.body);

  const issued = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/issue`,
    headers: owner,
    payload: {},
  });
  assert.equal(issued.statusCode, 201, issued.body);
  const cert = issued.json().data;
  assert.equal(cert.status, "ISSUED");
  assert.match(cert.certificateNo as string, /^F5-\d{4}-[0-9A-F]{6}$/);
  assert.ok(cert.issuedAt);
  assert.equal(cert.evidence.completedTheoryHours, 1);
  assert.equal(cert.evidence.completedPracticalHours, 1);
  assert.equal(cert.evidence.attendancePct, 100);

  // Readiness now reports the issued certificate and blocks further sign-off.
  const after = await app.inject({ method: "GET", url: `/api/students/${student.id}/readiness`, headers: owner });
  assert.ok((after.json().data.blockers as string[]).includes("alreadyIssued"));
  assert.equal(after.json().data.issuedCertificate.certificateNo, cert.certificateNo);

  // Printable Form 5 HTML renders the issued certificate.
  const html = await app.inject({ method: "GET", url: `/api/students/${student.id}/form-5?format=html`, headers: owner });
  assert.equal(html.statusCode, 200, html.body);
  assert.match(html.headers["content-type"] as string, /text\/html/);
  assert.match(html.body, /Form 5/);
  assert.match(html.body, new RegExp(cert.certificateNo as string));

  // A second issue is refused; revoke then re-sign-off and re-issue work.
  const secondIssue = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/issue`,
    headers: owner,
    payload: {},
  });
  assert.equal(secondIssue.statusCode, 409, secondIssue.body);

  const revoked = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/revoke`,
    headers: owner,
    payload: { reason: "Issued with wrong course version" },
  });
  assert.equal(revoked.statusCode, 200, revoked.body);
  assert.equal(revoked.json().data.status, "REVOKED");
  assert.equal(revoked.json().data.revokeReason, "Issued with wrong course version");

  const signOff2 = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/sign-off`,
    headers: instructor,
    payload: {},
  });
  assert.equal(signOff2.statusCode, 201, signOff2.body);

  const issued2 = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/issue`,
    headers: owner,
    payload: {},
  });
  assert.equal(issued2.statusCode, 201, issued2.body);
  assert.notEqual(issued2.json().data.certificateNo, cert.certificateNo);
  await app.close();
});

test("Form 5: sign-off requires an instructor who taught the student; issue requires admin role; branch scoping enforced", async () => {
  const { app, owner, instructor, manager, frontDesk } = await setup();

  // student-demo-2 has no lessons: no instructor taught them.
  const notTaught = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-2/form-5/sign-off",
    headers: instructor,
    payload: {},
  });
  assert.equal(notTaught.statusCode, 403, notTaught.body);

  const student = await readyStudent(app, owner, instructor);

  // Front desk cannot issue.
  const deskIssue = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/issue`,
    headers: frontDesk,
    payload: {},
  });
  assert.equal(deskIssue.statusCode, 403, deskIssue.body);

  // Front desk cannot sign off (instructor-only route).
  const deskSignOff = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/sign-off`,
    headers: frontDesk,
    payload: {},
  });
  assert.equal(deskSignOff.statusCode, 403, deskSignOff.body);

  // Unauthenticated readiness is rejected.
  const noAuth = await app.inject({ method: "GET", url: `/api/students/${student.id}/readiness` });
  assert.equal(noAuth.statusCode, 401);

  // Branch manager of branch-demo-1 cannot read branch-demo-2 readiness.
  const cross = await app.inject({ method: "GET", url: "/api/branches/branch-demo-2/readiness", headers: manager });
  assert.equal(cross.statusCode, 403);

  // Branch readiness list includes the ready student.
  const list = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/readiness", headers: owner });
  assert.equal(list.statusCode, 200, list.body);
  const entry = (list.json().data as Array<{ studentId: string; readyToSignOff: boolean }>).find(
    (r) => r.studentId === student.id,
  );
  assert.ok(entry);
  assert.equal(entry.readyToSignOff, true);

  // Revoke with nothing issued is refused.
  const noCert = await app.inject({
    method: "POST",
    url: `/api/students/${student.id}/form-5/revoke`,
    headers: owner,
    payload: { reason: "test" },
  });
  assert.equal(noCert.statusCode, 409, noCert.body);
  await app.close();
});
