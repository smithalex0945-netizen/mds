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

async function completePracticalLesson(app: App, owner: Headers, instructor: Headers, studentId: string) {
  const now = Date.now();
  const created = await app.inject({
    method: "POST",
    url: "/api/lessons",
    headers: owner,
    payload: {
      branchId: "branch-demo-1",
      instructorId: "instructor-demo-1",
      studentId,
      vehicleId: "vehicle-demo-1",
      startsAt: new Date(now - 2 * 60_000).toISOString(),
      endsAt: new Date(now + 58 * 60_000).toISOString(),
      plannedKm: 8,
      lessonKind: "PRACTICAL",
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
    headers: instructor,
    payload: { lessonId: lesson.id, studentCheckInCode: lesson.checkInCode, odometerStartKm: 100 },
  });
  assert.equal(started.statusCode, 201, started.body);
  const sessionId = started.json().data.id as string;

  const batch = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/gps-points",
    headers: instructor,
    payload: { sessionId, points: routePoints(new Date(now - 2 * 60_000).toISOString()) },
  });
  assert.equal(batch.statusCode, 200, batch.body);

  const ended = await app.inject({
    method: "POST",
    url: "/api/lesson-sessions/end",
    headers: instructor,
    payload: {
      sessionId,
      skills: ["clutch control"],
      odometerEndKm: 106.7,
      endedAt: new Date(now + 55 * 60_000).toISOString(),
    },
  });
  assert.equal(ended.statusCode, 200, ended.body);
  return lesson;
}

const reminderTypes = (body: unknown): string[] =>
  (body as { data: Array<{ type: string }> }).data.map((r) => r.type);

/**
 * Seed demo student-1: LL issued 2026-11-01, expiry 2027-05-01.
 * 30-day test eligibility lands 2026-12-01; the 14-day expiry warning
 * opens 2027-04-17.
 */
test("Sarathi reminders: 30-day / 180-day date rules fire on the right dates", async () => {
  const { app, owner } = await setup();
  const base = "/api/branches/branch-demo-1/reminders?asOf=";

  // 2026-11-15: 14 days after LL issue — still inside the 30-day wait,
  // and months from expiry. No test-eligibility or expiry reminder yet.
  const early = await app.inject({ method: "GET", url: `${base}2026-11-15T00:00:00.000Z`, headers: owner });
  assert.equal(early.statusCode, 200, early.body);
  const earlyTypes = reminderTypes(early.json());
  assert.ok(!earlyTypes.includes("LL_TEST_ELIGIBLE"), early.body);
  assert.ok(!earlyTypes.includes("LL_EXPIRING"), early.body);
  assert.ok(!earlyTypes.includes("LL_EXPIRED"), early.body);

  // 2026-12-01: the 30-day wait ends today — eligible, DUE.
  const eligible = await app.inject({ method: "GET", url: `${base}2026-12-01T00:00:00.000Z`, headers: owner });
  assert.equal(eligible.statusCode, 200, eligible.body);
  const eligibleList = eligible.json().data as Array<{ type: string; dueDate: string; status: string }>;
  const testReminder = eligibleList.find((r) => r.type === "LL_TEST_ELIGIBLE");
  assert.ok(testReminder, eligible.body);
  assert.equal(testReminder.dueDate, "2026-12-01");
  assert.equal(testReminder.status, "DUE");

  // 2027-04-20: inside the 14-day expiry warning window — expiring, DUE.
  const expiring = await app.inject({ method: "GET", url: `${base}2027-04-20T00:00:00.000Z`, headers: owner });
  const expiringTypes = reminderTypes(expiring.json());
  assert.ok(expiringTypes.includes("LL_EXPIRING"), expiring.body);
  assert.ok(!expiringTypes.includes("LL_EXPIRED"), expiring.body);

  // 2027-05-02: past the 2027-05-01 expiry — expired, OVERDUE.
  const expired = await app.inject({ method: "GET", url: `${base}2027-05-02T00:00:00.000Z`, headers: owner });
  const expiredList = expired.json().data as Array<{ type: string; status: string }>;
  const expiredReminder = expiredList.find((r) => r.type === "LL_EXPIRED");
  assert.ok(expiredReminder, expired.body);
  assert.equal(expiredReminder.status, "OVERDUE");
  await app.close();
});

test("Sarathi reminders: retest fires on RETEST_REQUIRED and clears on TEST_BOOKED", async () => {
  const { app, owner } = await setup();
  const url = "/api/branches/branch-demo-1/reminders?asOf=2026-12-10T00:00:00.000Z";

  const before = await app.inject({ method: "GET", url, headers: owner });
  assert.ok(!reminderTypes(before.json()).includes("RETEST_DUE"));

  const retest = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/licence-stages",
    headers: owner,
    payload: { stage: "RETEST_REQUIRED", occurredAt: "2026-12-05T00:00:00.000Z", notes: "Failed reverse parking" },
  });
  assert.equal(retest.statusCode, 201, retest.body);

  const due = await app.inject({ method: "GET", url, headers: owner });
  assert.ok(reminderTypes(due.json()).includes("RETEST_DUE"), due.body);

  const booked = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/licence-stages",
    headers: owner,
    payload: { stage: "TEST_BOOKED", occurredAt: "2026-12-08T00:00:00.000Z" },
  });
  assert.equal(booked.statusCode, 201, booked.body);

  const after = await app.inject({ method: "GET", url, headers: owner });
  assert.ok(!reminderTypes(after.json()).includes("RETEST_DUE"), after.body);
  await app.close();
});

test("Sarathi application: consent is mandatory, duplicates refused, credentials rejected", async () => {
  const { app, owner, frontDesk } = await setup();

  // No consent flag at all — refused.
  const noConsent = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/sarathi-applications",
    headers: owner,
    payload: { kind: "DL", applicationNo: "DL-APP-0001" },
  });
  assert.equal(noConsent.statusCode, 400, noConsent.body);

  // consent: false — refused (literal true required).
  const falseConsent = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/sarathi-applications",
    headers: owner,
    payload: { kind: "DL", applicationNo: "DL-APP-0001", consent: false },
  });
  assert.equal(falseConsent.statusCode, 400, falseConsent.body);

  // A credential-like field is rejected outright by the strict schema —
  // the app never stores Sarathi passwords.
  const withPassword = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/sarathi-applications",
    headers: owner,
    payload: { kind: "DL", applicationNo: "DL-APP-0001", consent: true, sarathiPassword: "secret123" },
  });
  assert.equal(withPassword.statusCode, 400, withPassword.body);

  // Front desk may record with consent; consent metadata is server-stamped.
  const created = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/sarathi-applications",
    headers: frontDesk,
    payload: { kind: "DL", applicationNo: "DL-APP-0001", consent: true, status: "SUBMITTED" },
  });
  assert.equal(created.statusCode, 201, created.body);
  const application = created.json().data;
  assert.equal(application.applicationNo, "DL-APP-0001");
  assert.equal(application.status, "SUBMITTED");
  assert.ok(application.consentGivenAt, created.body);
  assert.ok(application.consentGivenByUserId, created.body);
  assert.equal(application.consentGivenByUserId.length > 0, true);
  // No credential field ever comes back in the record.
  assert.equal("sarathiPassword" in application, false);
  assert.equal("password" in application, false);

  // Same application number twice — refused.
  const duplicate = await app.inject({
    method: "POST",
    url: "/api/students/student-demo-1/sarathi-applications",
    headers: owner,
    payload: { kind: "DL", applicationNo: "DL-APP-0001", consent: true },
  });
  assert.equal(duplicate.statusCode, 409, duplicate.body);

  // Workflow links are static parivahan deep links carrying the number.
  const workflow = await app.inject({
    method: "GET",
    url: "/api/students/student-demo-1/sarathi?asOf=2026-12-01T00:00:00.000Z",
    headers: owner,
  });
  assert.equal(workflow.statusCode, 200, workflow.body);
  const links = workflow.json().data.links as Record<string, string>;
  assert.ok(Object.values(links).every((l) => l.startsWith("https://parivahan.gov.in/sarathi")), workflow.body);
  assert.ok(links.applicationStatus!.includes("DL-APP-0001"), workflow.body);
  // DL checklist: LL is issued, so the DL documents are required.
  const checklist = workflow.json().data.checklist as Array<{ type: string; required: boolean; status: string }>;
  assert.ok(checklist.some((c) => c.type === "FORM_5" && c.required), workflow.body);
  assert.ok(checklist.every((c) => c.status === "NOT_RECORDED"), workflow.body);
  await app.close();
});

test("Sarathi documents + fee receipts: checklist updates, missing-fee reminder clears", async () => {
  const { app, owner } = await setup();
  const studentId = "student-demo-1";

  // Missing DL fee receipt reminder is present before any receipt.
  const before = await app.inject({
    method: "GET",
    url: `/api/students/${studentId}/sarathi?asOf=2026-12-01T00:00:00.000Z`,
    headers: owner,
  });
  assert.ok(reminderTypes({ data: before.json().data.reminders }).includes("FEE_RECEIPT_MISSING"), before.body);
  assert.ok(reminderTypes({ data: before.json().data.reminders }).includes("DOC_MISSING"), before.body);

  // Record the DL fee receipt.
  const receipt = await app.inject({
    method: "POST",
    url: `/api/students/${studentId}/fee-receipts`,
    headers: owner,
    payload: {
      receiptNo: "RCP-2026-0001",
      amountPaise: 150000,
      paidAt: "2026-11-20T00:00:00.000Z",
      paymentFor: "DL_FEE",
      paymentMethod: "UPI",
    },
  });
  assert.equal(receipt.statusCode, 201, receipt.body);
  assert.equal(receipt.json().data.amountPaise, 150000);

  // Same receipt number twice — refused.
  const dup = await app.inject({
    method: "POST",
    url: `/api/students/${studentId}/fee-receipts`,
    headers: owner,
    payload: { receiptNo: "RCP-2026-0001", amountPaise: 100, paidAt: "2026-11-21T00:00:00.000Z", paymentFor: "DL_FEE" },
  });
  assert.equal(dup.statusCode, 409, dup.body);

  // Verify the required DL documents one by one (upsert keeps one row per type).
  for (const type of ["LL_COPY", "FORM_5", "PHOTOGRAPH", "FEE_RECEIPT"]) {
    const doc = await app.inject({
      method: "POST",
      url: `/api/students/${studentId}/sarathi-documents`,
      headers: owner,
      payload: { type, status: "VERIFIED" },
    });
    assert.equal(doc.statusCode, 201, doc.body);
  }
  const again = await app.inject({
    method: "POST",
    url: `/api/students/${studentId}/sarathi-documents`,
    headers: owner,
    payload: { type: "FORM_5", status: "VERIFIED", notes: "Re-checked" },
  });
  assert.equal(again.statusCode, 201, again.body);

  const workflow = await app.inject({
    method: "GET",
    url: `/api/students/${studentId}/sarathi?asOf=2026-12-01T00:00:00.000Z`,
    headers: owner,
  });
  const docs = workflow.json().data.documents as Array<{ type: string }>;
  assert.equal(docs.filter((d) => d.type === "FORM_5").length, 1, workflow.body);
  const reminders = workflow.json().data.reminders as Array<{ type: string }>;
  assert.ok(!reminders.some((r) => r.type === "FEE_RECEIPT_MISSING"), workflow.body);
  assert.ok(!reminders.some((r) => r.type === "DOC_MISSING"), workflow.body);
  await app.close();
});

test("RTO export pack: JSON/HTML/CSV contain Forms 14/15/5, GPS evidence and audit log", async () => {
  const { app, owner, instructor, manager } = await setup();
  await completePracticalLesson(app, owner, instructor, "student-demo-1");

  // Enrol the student on a zero-hour course so the pack's Form 14 entry
  // carries a current enrolment (no Form 5 is issued in this test; the
  // certificate section is asserted as an array, empty here).
  const courseRes = await app.inject({
    method: "POST",
    url: "/api/courses",
    headers: owner,
    payload: { name: "Pack Test LMV", totalLessons: 1, theoryHours: 0, practicalHours: 0, includesClassroom: false },
  });
  assert.equal(courseRes.statusCode, 201, courseRes.body);
  const course = courseRes.json().data;
  const enrolRes = await app.inject({
    method: "POST",
    url: "/api/enrolments",
    headers: owner,
    payload: { studentId: "student-demo-1", courseId: course.id },
  });
  assert.equal(enrolRes.statusCode, 201, enrolRes.body);

  // Generate Form 14 first: its FORM_14_GENERATED audit entry (entity
  // Branch, branch-demo-1) must flow into the pack's audit trail. The
  // pack's own RTO_EXPORT_PACK_GENERATED entry is written after assembly,
  // so it is not inside the pack itself.
  const f14 = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/form-14", headers: owner });
  assert.equal(f14.statusCode, 200, f14.body);

  const json = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/rto-export-pack", headers: owner });
  assert.equal(json.statusCode, 200, json.body);
  const pack = json.json().data;
  assert.equal(pack.pack, "RTO_EXPORT_PACK");
  assert.ok(pack.form14.entries.some((e: { studentId: string }) => e.studentId === "student-demo-1"), json.body);
  assert.ok(pack.form15.entries.length >= 1, json.body);
  assert.equal(pack.gpsEvidence.length, 1, json.body);
  const gps = pack.gpsEvidence[0];
  assert.equal(gps.gpsPoints, 61, json.body);
  assert.ok(gps.gpsDistanceKm !== null && gps.gpsDistanceKm > 0, json.body);
  assert.equal(gps.studentCheckedIn, true);
  assert.ok(Array.isArray(pack.reminders), json.body);
  assert.ok(Array.isArray(pack.auditLog), json.body);
  assert.ok(pack.auditLog.length >= 1, json.body);
  assert.ok(typeof pack.disclaimer === "string" && pack.disclaimer.length > 0, json.body);

  const html = await app.inject({
    method: "GET",
    url: "/api/branches/branch-demo-1/rto-export-pack?format=html",
    headers: owner,
  });
  assert.equal(html.statusCode, 200, html.body);
  assert.match(html.headers["content-type"] as string, /text\/html/);
  assert.match(html.body, /RTO export pack/);
  assert.match(html.body, /Form 14/);
  assert.match(html.body, /GPS evidence/);

  const csv = await app.inject({
    method: "GET",
    url: "/api/branches/branch-demo-1/rto-export-pack?format=csv",
    headers: owner,
  });
  assert.equal(csv.statusCode, 200, csv.body);
  assert.match(csv.headers["content-type"] as string, /text\/csv/);
  assert.match(csv.body, /# SECTION: FORM_14/);
  assert.match(csv.body, /# SECTION: FORM_15/);
  assert.match(csv.body, /# SECTION: GPS_EVIDENCE/);
  assert.match(csv.body, /# SECTION: AUDIT_LOG/);
  assert.match(csv.body, /student-demo-1/);

  // Per-student pack contains only that student.
  const studentPack = await app.inject({
    method: "GET",
    url: "/api/students/student-demo-1/rto-export-pack",
    headers: owner,
  });
  assert.equal(studentPack.statusCode, 200, studentPack.body);
  assert.ok(studentPack.json().data.form14.entries.every((e: { studentId: string }) => e.studentId === "student-demo-1"));
  // Audit trail in a per-student pack: only entries about that student (or
  // one of their Form 5 certificates). The branch-level FORM_14_GENERATED
  // entry generated above must not leak in.
  const studentAudit = studentPack.json().data.auditLog as Array<{ entityId: string | null; metadata: Record<string, unknown> | null }>;
  assert.ok(Array.isArray(studentAudit), studentPack.body);
  assert.ok(!studentAudit.some((l) => l.entityId === "branch-demo-1"), studentPack.body);
  assert.ok(studentAudit.every((l) => {
    if (l.entityId === "student-demo-1") return true;
    const metaStudent = l.metadata?.studentId;
    return metaStudent === "student-demo-1";
  }), studentPack.body);

  // Scoping: branch manager of branch-demo-1 cannot read branch-demo-2's pack; unauthenticated is rejected.
  const cross = await app.inject({
    method: "GET",
    url: "/api/branches/branch-demo-2/rto-export-pack",
    headers: manager,
  });
  assert.equal(cross.statusCode, 403, cross.body);
  const noAuth = await app.inject({ method: "GET", url: "/api/branches/branch-demo-1/rto-export-pack" });
  assert.equal(noAuth.statusCode, 401);
  await app.close();
});
