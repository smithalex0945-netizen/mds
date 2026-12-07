import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { createMemoryRepositories } from "../src/repositories/memory";

async function setup() {
  const env = loadEnv({ NODE_ENV: "test", JWT_SECRET: "test-secret-at-least-16-chars" });
  const repos = await createMemoryRepositories({ seedDemo: true });
  const app = await buildApp(env, repos);
  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "owner@demo.mds", password: "demo-owner-password" },
  });
  const token = (login.json() as { accessToken: string }).accessToken;
  const managerLogin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "manager@demo.mds", password: "demo-manager-password" },
  });
  const managerToken = (managerLogin.json() as { accessToken: string }).accessToken;
  return {
    app,
    headers: { authorization: `Bearer ${token}` },
    managerHeaders: { authorization: `Bearer ${managerToken}` },
  };
}

test("branch Form 11 licence + premises fields round-trip, profile reports complete", async () => {
  const { app, headers } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/api/branches",
    headers,
    payload: {
      name: "RTO Branch",
      city: "Belagavi",
      schoolLicenceNo: "KA51/DL/2024/0009",
      schoolLicenceIssuingAuthority: "RTO Belagavi",
      schoolLicenceIssuedAt: "2024-04-01T00:00:00.000Z",
      schoolLicenceExpiry: "2029-03-31T00:00:00.000Z",
      premisesOwnership: "LEASED",
      premisesAreaSqFt: 2400,
      classroomCapacity: 30,
    },
  });
  assert.equal(created.statusCode, 201);
  const branch = created.json().data;
  assert.equal(branch.schoolLicenceNo, "KA51/DL/2024/0009");
  assert.equal(branch.premisesOwnership, "LEASED");
  assert.equal(branch.classroomCapacity, 30);

  const profile = await app.inject({ method: "GET", url: `/api/branches/${branch.id}/rto-profile`, headers });
  assert.equal(profile.statusCode, 200);
  assert.equal(profile.json().data.complete, true);
  assert.deepEqual(profile.json().data.missingFields, []);
  await app.close();
});

test("branch RTO profile lists missing fields instead of defaulting them", async () => {
  const { app, headers } = await setup();

  // Demo branch 2 has no RTO data recorded at all.
  const empty = await app.inject({ method: "GET", url: "/api/branches/branch-demo-2/rto-profile", headers });
  assert.equal(empty.statusCode, 200);
  assert.equal(empty.json().data.complete, false);
  assert.deepEqual(empty.json().data.missingFields, [
    "schoolLicenceNo",
    "schoolLicenceIssuingAuthority",
    "schoolLicenceIssuedAt",
    "schoolLicenceExpiry",
    "premisesOwnership",
    "premisesAreaSqFt",
    "classroomCapacity",
  ]);
  assert.equal(empty.json().data.branch.schoolLicenceNo, null);

  // Demo branch 1 has a partially recorded licence: only the rest is missing.
  const partial = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/rto-profile", headers });
  assert.equal(partial.statusCode, 200);
  assert.deepEqual(partial.json().data.missingFields, [
    "schoolLicenceExpiry",
    "premisesOwnership",
    "premisesAreaSqFt",
    "classroomCapacity",
  ]);
  assert.equal(partial.json().data.branch.schoolLicenceNo, "KA51/DL/2024/0001");

  const missing = await app.inject({ method: "GET", url: "/api/branches/branch-nope/rto-profile", headers });
  assert.equal(missing.statusCode, 404);
  await app.close();
});

test("branch RTO profile is branch-scoped", async () => {
  const { app, managerHeaders } = await setup();
  // Manager belongs to branch-demo-1 and cannot read branch-demo-2's profile.
  const res = await app.inject({
    method: "GET",
    url: "/api/branches/branch-demo-2/rto-profile",
    headers: managerHeaders,
  });
  assert.equal(res.statusCode, 403);
  await app.close();
});

test("branch RTO validation rejects bad ownership, dates, and area", async () => {
  const { app, headers } = await setup();
  const base = { name: "Bad Branch", city: "Belagavi" };
  const badOwnership = await app.inject({
    method: "POST",
    url: "/api/branches",
    headers,
    payload: { ...base, premisesOwnership: "BORROWED" },
  });
  assert.equal(badOwnership.statusCode, 400);
  const badDates = await app.inject({
    method: "POST",
    url: "/api/branches",
    headers,
    payload: {
      ...base,
      schoolLicenceIssuedAt: "2029-03-31T00:00:00.000Z",
      schoolLicenceExpiry: "2024-04-01T00:00:00.000Z",
    },
  });
  assert.equal(badDates.statusCode, 400);
  const badArea = await app.inject({
    method: "POST",
    url: "/api/branches",
    headers,
    payload: { ...base, premisesAreaSqFt: -10 },
  });
  assert.equal(badArea.statusCode, 400);
  await app.close();
});

test("vehicle class, dual control, and fitness expiry round-trip; missing stays null", async () => {
  const { app, headers } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/api/vehicles",
    headers,
    payload: {
      branchId: "branch-demo-1",
      registrationNo: "KA51-RTO-01",
      label: "RTO Car 01",
      transmission: "MANUAL",
      vehicleClass: "LMV",
      dualControl: true,
      fitnessExpiry: "2027-06-30T00:00:00.000Z",
    },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().data.vehicleClass, "LMV");
  assert.equal(created.json().data.dualControl, true);
  assert.equal(created.json().data.fitnessExpiry, "2027-06-30T00:00:00.000Z");

  const minimal = await app.inject({
    method: "POST",
    url: "/api/vehicles",
    headers,
    payload: { branchId: "branch-demo-1", registrationNo: "KA51-RTO-02", label: "RTO Car 02" },
  });
  assert.equal(minimal.statusCode, 201);
  assert.equal(minimal.json().data.vehicleClass, null);
  assert.equal(minimal.json().data.fitnessExpiry, null);
  // Dual control defaults to false (safe value), never to "unknown".
  assert.equal(minimal.json().data.dualControl, false);

  const invalid = await app.inject({
    method: "POST",
    url: "/api/vehicles",
    headers,
    payload: { branchId: "branch-demo-1", registrationNo: "KA51-RTO-03", label: "Bad", vehicleClass: "JET" },
  });
  assert.equal(invalid.statusCode, 400);
  await app.close();
});

test("instructor licence authority, class, and experience round-trip with validation", async () => {
  const { app, headers } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/api/instructors",
    headers,
    payload: {
      name: "RTO Instructor",
      email: "rto-instructor@demo.mds",
      password: "RtoInstructor123",
      branchId: "branch-demo-1",
      licenceNumber: "KA51/INS/001",
      licenceExpiry: "2028-01-01T00:00:00.000Z",
      licenceIssuingAuthority: "RTO Belagavi",
      licenceClass: "LMV",
      experienceYears: 9,
    },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().data.licenceIssuingAuthority, "RTO Belagavi");
  assert.equal(created.json().data.licenceClass, "LMV");
  assert.equal(created.json().data.experienceYears, 9);

  const invalid = await app.inject({
    method: "POST",
    url: "/api/instructors",
    headers,
    payload: {
      name: "Bad Instructor",
      email: "bad-instructor@demo.mds",
      password: "BadInstructor123",
      branchId: "branch-demo-1",
      experienceYears: -1,
    },
  });
  assert.equal(invalid.statusCode, 400);

  const invalidClass = await app.inject({
    method: "POST",
    url: "/api/instructors",
    headers,
    payload: {
      name: "Bad Instructor 2",
      email: "bad-instructor-2@demo.mds",
      password: "BadInstructor123",
      branchId: "branch-demo-1",
      licenceClass: "JET",
    },
  });
  assert.equal(invalidClass.statusCode, 400);
  await app.close();
});

test("student address and learner licence fields round-trip; missing stays null", async () => {
  const { app, headers } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/api/students",
    headers,
    payload: {
      name: "RTO Student",
      branchId: "branch-demo-1",
      phone: "+91-9000000001",
      address: "12 Main Road, Belagavi",
      learnerLicenceNo: "KA5120260000009",
      learnerLicenceIssuedAt: "2026-12-01T00:00:00.000Z",
      learnerLicenceExpiry: "2027-06-01T00:00:00.000Z",
    },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().data.address, "12 Main Road, Belagavi");
  assert.equal(created.json().data.learnerLicenceNo, "KA5120260000009");
  assert.equal(created.json().data.drivingLicenceNo, null);

  const minimal = await app.inject({
    method: "POST",
    url: "/api/students",
    headers,
    payload: { name: "Bare Student", branchId: "branch-demo-1" },
  });
  assert.equal(minimal.statusCode, 201);
  assert.equal(minimal.json().data.address, null);
  assert.equal(minimal.json().data.learnerLicenceNo, null);

  const badDates = await app.inject({
    method: "POST",
    url: "/api/students",
    headers,
    payload: {
      name: "Bad Dates",
      branchId: "branch-demo-1",
      learnerLicenceIssuedAt: "2027-06-01T00:00:00.000Z",
      learnerLicenceExpiry: "2026-12-01T00:00:00.000Z",
    },
  });
  assert.equal(badDates.statusCode, 400);
  await app.close();
});

test("course syllabus hours round-trip; negative hours rejected", async () => {
  const { app, headers } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/api/courses",
    headers,
    payload: {
      name: "RTO LMV Course",
      totalLessons: 30,
      theoryHours: 8,
      practicalHours: 20,
      syllabusVersion: "CMVR-2024",
    },
  });
  assert.equal(created.statusCode, 201);
  assert.equal(created.json().data.theoryHours, 8);
  assert.equal(created.json().data.practicalHours, 20);
  assert.equal(created.json().data.syllabusVersion, "CMVR-2024");

  const invalid = await app.inject({
    method: "POST",
    url: "/api/courses",
    headers,
    payload: { name: "Bad Course", totalLessons: 10, theoryHours: -2 },
  });
  assert.equal(invalid.statusCode, 400);
  await app.close();
});

test("lesson kind and attendance: kind stored, attendance stamped server-side", async () => {
  const { app, headers } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers,
    payload: {
      branchId: "branch-demo-1",
      instructorId: "instructor-demo-1",
      studentId: "student-demo-1",
      vehicleId: "vehicle-demo-1",
      startsAt: "2026-12-08T04:30:00.000Z",
      endsAt: "2026-12-08T05:30:00.000Z",
      lessonKind: "THEORY",
    },
  });
  assert.equal(created.statusCode, 201);
  const lesson = created.json().data;
  assert.equal(lesson.lessonKind, "THEORY");
  assert.equal(lesson.attendanceStatus, null);
  assert.equal(lesson.attendanceMarkedAt, null);

  const marked = await app.inject({
    method: "PATCH",
    url: `/api/lessons/${lesson.id}`,
    headers,
    payload: { attendanceStatus: "PRESENT" },
  });
  assert.equal(marked.statusCode, 200);
  assert.equal(marked.json().data.attendanceStatus, "PRESENT");
  assert.ok(marked.json().data.attendanceMarkedAt);

  const cleared = await app.inject({
    method: "PATCH",
    url: `/api/lessons/${lesson.id}`,
    headers,
    payload: { attendanceStatus: null },
  });
  assert.equal(cleared.statusCode, 200);
  assert.equal(cleared.json().data.attendanceStatus, null);
  assert.equal(cleared.json().data.attendanceMarkedAt, null);

  const invalid = await app.inject({
    method: "PATCH",
    url: `/api/lessons/${lesson.id}`,
    headers,
    payload: { attendanceStatus: "MAYBE" },
  });
  assert.equal(invalid.statusCode, 400);
  await app.close();
});

test("licence stages: seeded history, record, list in order, branch-scoped", async () => {
  const { app, headers, managerHeaders } = await setup();

  const seeded = await app.inject({
    method: "GET",
    url: "/api/students/student-demo-1/licence-stages",
    headers,
  });
  assert.equal(seeded.statusCode, 200);
  assert.equal(seeded.json().data.length, 1);
  assert.equal(seeded.json().data[0].stage, "LL_ISSUED");
  assert.equal(seeded.json().data[0].referenceNo, "KA5120240000001");

  const recorded = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/licence-stages",
    headers,
    payload: { stage: "TEST_BOOKED", occurredAt: "2026-12-05T00:00:00.000Z", referenceNo: "APP-12345" },
  });
  assert.equal(recorded.statusCode, 201);
  assert.equal(recorded.json().data.stage, "TEST_BOOKED");

  const listed = await app.inject({
    method: "GET",
    url: "/api/students/student-demo-1/licence-stages",
    headers,
  });
  assert.equal(listed.json().data.length, 2);
  assert.equal(listed.json().data[0].stage, "LL_ISSUED");
  assert.equal(listed.json().data[1].stage, "TEST_BOOKED");

  const invalid = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/licence-stages",
    headers,
    payload: { stage: "PASSED", occurredAt: "2026-12-05T00:00:00.000Z" },
  });
  assert.equal(invalid.statusCode, 400);

  const missing = await app.inject({
    method: "POST",
    url: "/api/students/student-nope/licence-stages",
    headers,
    payload: { stage: "LL_APPLIED", occurredAt: "2026-12-05T00:00:00.000Z" },
  });
  assert.equal(missing.statusCode, 404);

  // A student in branch-demo-2 is outside the demo manager's branch.
  const otherBranch = await app.inject({
    method: "POST",
    url: "/api/students",
    headers,
    payload: { name: "Other Branch Student", branchId: "branch-demo-2" },
  });
  const otherId = otherBranch.json().data.id as string;
  const forbidden = await app.inject({
    method: "GET",
    url: `/api/students/${otherId}/licence-stages`,
    headers: managerHeaders,
  });
  assert.equal(forbidden.statusCode, 403);
  await app.close();
});
