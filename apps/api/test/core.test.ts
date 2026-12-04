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
  return { app, headers: { authorization: `Bearer ${token}` } };
}

test("core CRUD flow: student create, enrol, list, update", async () => {
  const { app, headers } = await setup();

  const created = await app.inject({
    method: "POST",
    url: "/api/students",
    headers,
    payload: { name: "Test Student", branchId: "branch-demo-1", phone: "+91-9000000000" },
  });
  assert.equal(created.statusCode, 201);
  const studentId = created.json().data.id as string;

  const enrol = await app.inject({
    method: "POST",
    url: "/api/enrolments",
    headers,
    payload: { studentId, courseId: "course-demo-1" },
  });
  assert.equal(enrol.statusCode, 201);

  const enrolments = await app.inject({
    method: "GET",
    url: `/api/enrolments?studentId=${studentId}`,
    headers,
  });
  assert.equal(enrolments.statusCode, 200);
  assert.equal(enrolments.json().pagination.total, 1);

  const updated = await app.inject({
    method: "PATCH",
    url: `/api/students/${studentId}`,
    headers,
    payload: { phone: "+91-9111111111" },
  });
  assert.equal(updated.statusCode, 200);
  assert.equal(updated.json().data.phone, "+91-9111111111");
  await app.close();
});

test("pagination and validation errors behave", async () => {
  const { app, headers } = await setup();

  const list = await app.inject({ method: "GET", url: "/api/students?page=1&pageSize=1", headers });
  assert.equal(list.statusCode, 200);
  assert.equal(list.json().data.length, 1);
  assert.ok(list.json().pagination.total >= 2);

  const invalid = await app.inject({
    method: "POST",
    url: "/api/students",
    headers,
    payload: { name: "", branchId: "branch-demo-1" },
  });
  assert.equal(invalid.statusCode, 400);

  const missingBranch = await app.inject({
    method: "POST",
    url: "/api/students",
    headers,
    payload: { name: "Orphan Student", branchId: "branch-does-not-exist" },
  });
  assert.equal(missingBranch.statusCode, 404);
  await app.close();
});

test("vehicle registration conflict returns 409", async () => {
  const { app, headers } = await setup();
  const res = await app.inject({
    method: "POST",
    url: "/api/vehicles",
    headers,
    payload: { branchId: "branch-demo-1", registrationNo: "DEMO-01", label: "Duplicate Car" },
  });
  assert.equal(res.statusCode, 409);
  await app.close();
});

test("instructor create provisions a login-capable user", async () => {
  const { app, headers } = await setup();
  const created = await app.inject({
    method: "POST",
    url: "/api/instructors",
    headers,
    payload: {
      name: "New Instructor",
      email: "new-instructor@demo.mds",
      password: "new-instructor-password",
      branchId: "branch-demo-1",
    },
  });
  assert.equal(created.statusCode, 201);

  const login = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "new-instructor@demo.mds", password: "new-instructor-password" },
  });
  assert.equal(login.statusCode, 200);
  assert.equal(login.json().user.role, "INSTRUCTOR");
  await app.close();
});
