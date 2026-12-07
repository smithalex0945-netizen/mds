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
  const manager = await login("manager@demo.mds", "demo-manager-password");
  const instructor = await login("instructor@demo.mds", "demo-instructor-password");
  return { app, owner, manager, instructor };
}

test("consent is recorded, read back, and revocable", async () => {
  const { app, owner } = await setup();
  const granted = await app.inject({
    method: "POST",
    url: "/api/privacy/consent",
    headers: owner,
    payload: { subjectType: "STUDENT", subjectId: "student-demo-1", purpose: "LESSON_GPS_TRACKING", granted: true, source: "mobile-app" },
  });
  assert.equal(granted.statusCode, 200, granted.body);
  assert.equal((granted.json() as { consent: { granted: boolean } }).consent.granted, true);

  const revoked = await app.inject({
    method: "POST",
    url: "/api/privacy/consent",
    headers: owner,
    payload: { subjectType: "STUDENT", subjectId: "student-demo-1", purpose: "LESSON_GPS_TRACKING", granted: false },
  });
  assert.equal(revoked.statusCode, 200, revoked.body);

  const listed = await app.inject({
    method: "GET",
    url: "/api/privacy/consent/STUDENT/student-demo-1",
    headers: owner,
  });
  assert.equal(listed.statusCode, 200);
  const consents = (listed.json() as { consents: Array<{ granted: boolean }> }).consents;
  assert.equal(consents.length, 2);
  assert.equal(consents[consents.length - 1]!.granted, false);
  await app.close();
});

test("data export returns the student's full record; instructors are refused", async () => {
  const { app, owner, instructor } = await setup();
  const denied = await app.inject({
    method: "GET",
    url: "/api/privacy/export?studentId=student-demo-1",
    headers: instructor,
  });
  assert.equal(denied.statusCode, 403);

  const exported = await app.inject({
    method: "GET",
    url: "/api/privacy/export?studentId=student-demo-1",
    headers: owner,
  });
  assert.equal(exported.statusCode, 200, exported.body);
  const data = exported.json() as { student: { name: string; learnerLicenceNo: string }; licenceStages: unknown[]; consents: unknown[] };
  assert.equal(data.student.name, "Demo Student A");
  assert.equal(data.student.learnerLicenceNo, "KA5120240000001");
  assert.ok(Array.isArray(data.licenceStages));
  assert.ok(Array.isArray(data.consents));
  await app.close();
});

test("erasure anonymises the student and deletes identifiers; managers cannot erase", async () => {
  const { app, owner, manager } = await setup();
  const denied = await app.inject({
    method: "POST",
    url: "/api/privacy/erase",
    headers: manager,
    payload: { studentId: "student-demo-1", confirm: true },
  });
  assert.equal(denied.statusCode, 403);

  const erased = await app.inject({
    method: "POST",
    url: "/api/privacy/erase",
    headers: owner,
    payload: { studentId: "student-demo-1", confirm: true },
  });
  assert.equal(erased.statusCode, 200, erased.body);
  const result = erased.json() as { licenceReferencesCleared: number };
  // The demo student has one licence stage with a reference number.
  assert.equal(result.licenceReferencesCleared, 1);

  const exported = await app.inject({
    method: "GET",
    url: "/api/privacy/export?studentId=student-demo-1",
    headers: owner,
  });
  assert.equal(exported.statusCode, 200);
  const data = exported.json() as { student: { name: string; phone: string | null; learnerLicenceNo: string | null } };
  assert.equal(data.student.name, "Erased student");
  assert.equal(data.student.phone, null);
  assert.equal(data.student.learnerLicenceNo, null);
  await app.close();
});

test("erasure without confirmation is rejected", async () => {
  const { app, owner } = await setup();
  const res = await app.inject({
    method: "POST",
    url: "/api/privacy/erase",
    headers: owner,
    payload: { studentId: "student-demo-1", confirm: false },
  });
  assert.equal(res.statusCode, 400);
  await app.close();
});
