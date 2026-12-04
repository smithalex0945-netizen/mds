import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { createMemoryRepositories } from "../src/repositories/memory";

async function setup() {
  const env = loadEnv({ NODE_ENV: "test", JWT_SECRET: "test-secret-at-least-16-chars" });
  const repos = await createMemoryRepositories({ seedDemo: true });
  const app = await buildApp(env, repos);
  return { app, repos };
}

async function login(app: Awaited<ReturnType<typeof setup>>["app"], email: string, password: string) {
  const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
  assert.equal(res.statusCode, 200);
  return res.json() as { accessToken: string; refreshToken: string; user: { role: string } };
}

test("login issues JWT + refresh token and /auth/me returns the user", async () => {
  const { app } = await setup();
  const { accessToken, refreshToken, user } = await login(app, "owner@demo.mds", "demo-owner-password");
  assert.equal(user.role, "OWNER");
  assert.ok(accessToken.split(".").length === 3);
  assert.ok(refreshToken.length > 20);

  const me = await app.inject({
    method: "GET",
    url: "/api/auth/me",
    headers: { authorization: `Bearer ${accessToken}` },
  });
  assert.equal(me.statusCode, 200);
  assert.equal(me.json().user.email, "owner@demo.mds");
  await app.close();
});

test("wrong password and missing token are rejected", async () => {
  const { app } = await setup();
  const bad = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "owner@demo.mds", password: "wrong-password" },
  });
  assert.equal(bad.statusCode, 401);

  const noToken = await app.inject({ method: "GET", url: "/api/branches" });
  assert.equal(noToken.statusCode, 401);
  await app.close();
});

test("refresh rotates the token and logout revokes it", async () => {
  const { app } = await setup();
  const first = await login(app, "owner@demo.mds", "demo-owner-password");

  const refreshed = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    payload: { refreshToken: first.refreshToken },
  });
  assert.equal(refreshed.statusCode, 200);
  const second = refreshed.json() as { refreshToken: string };
  assert.notEqual(second.refreshToken, first.refreshToken);

  const reuseOld = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    payload: { refreshToken: first.refreshToken },
  });
  assert.equal(reuseOld.statusCode, 401);

  const logout = await app.inject({
    method: "POST",
    url: "/api/auth/logout",
    payload: { refreshToken: second.refreshToken },
  });
  assert.equal(logout.statusCode, 200);

  const afterLogout = await app.inject({
    method: "POST",
    url: "/api/auth/refresh",
    payload: { refreshToken: second.refreshToken },
  });
  assert.equal(afterLogout.statusCode, 401);
  await app.close();
});

test("RBAC: instructor cannot create branches, owner can", async () => {
  const { app } = await setup();
  const instructor = await login(app, "instructor@demo.mds", "demo-instructor-password");
  const forbidden = await app.inject({
    method: "POST",
    url: "/api/branches",
    headers: { authorization: `Bearer ${instructor.accessToken}` },
    payload: { name: "New Branch", city: "Belagavi" },
  });
  assert.equal(forbidden.statusCode, 403);

  const owner = await login(app, "owner@demo.mds", "demo-owner-password");
  const created = await app.inject({
    method: "POST",
    url: "/api/branches",
    headers: { authorization: `Bearer ${owner.accessToken}` },
    payload: { name: "New Branch", city: "Belagavi" },
  });
  assert.equal(created.statusCode, 201);
  await app.close();
});

test("branch scoping: branch manager cannot write to another branch", async () => {
  const { app } = await setup();
  const manager = await login(app, "manager@demo.mds", "demo-manager-password");
  const res = await app.inject({
    method: "POST",
    url: "/api/students",
    headers: { authorization: `Bearer ${manager.accessToken}` },
    payload: { name: "Cross Branch Student", branchId: "branch-demo-2" },
  });
  assert.equal(res.statusCode, 403);
  await app.close();
});
