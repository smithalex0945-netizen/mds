import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { buildApp } from "../src/app";
import { totpCode } from "../src/auth/totp";
import { loadEnv } from "../src/config/env";
import { createMemoryRepositories } from "../src/repositories/memory";

async function setup(envOverrides: Record<string, string> = {}) {
  const env = loadEnv({ NODE_ENV: "test", JWT_SECRET: "test-secret-at-least-16-chars", ...envOverrides });
  const repos = await createMemoryRepositories({ seedDemo: true });
  const app = await buildApp(env, repos);
  const post = (url: string, payload: unknown, headers: Record<string, string> = {}) =>
    app.inject({ method: "POST", url, payload, headers });
  return { app, repos, post };
}

type App = Awaited<ReturnType<typeof setup>>["app"];

async function loginRaw(app: App, email: string, password: string) {
  const res = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password } });
  return { status: res.statusCode, body: res.json() as Record<string, unknown> };
}

/** Enrols MFA for the given user (authenticated) and returns the secret + backup codes. */
async function enrolMfa(app: App, headers: Record<string, string>) {
  const setupRes = await app.inject({ method: "POST", url: "/api/auth/mfa/setup", headers });
  assert.equal(setupRes.statusCode, 200, setupRes.body);
  const { secret } = setupRes.json() as { secret: string };
  const enableRes = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/enable",
    headers,
    payload: { code: totpCode(secret) },
  });
  assert.equal(enableRes.statusCode, 200, enableRes.body);
  const { backupCodes } = enableRes.json() as { backupCodes: string[] };
  assert.equal(backupCodes.length, 10);
  return { secret, backupCodes };
}

test("OWNER login in test env flags mfaSetupRequired but still issues tokens", async () => {
  const { app } = await setup();
  const { status, body } = await loginRaw(app, "owner@demo.mds", "demo-owner-password");
  assert.equal(status, 200);
  assert.equal(body.mfaSetupRequired, true);
  assert.ok(typeof body.accessToken === "string");
  await app.close();
});

test("MFA enrolment, login challenge, and TOTP verify issue tokens", async () => {
  const { app } = await setup();
  const first = await loginRaw(app, "manager@demo.mds", "demo-manager-password");
  assert.equal(first.status, 200);
  const headers = { authorization: `Bearer ${first.body.accessToken as string}` };
  const { secret } = await enrolMfa(app, headers);

  // Wrong code cannot enable (already enabled here, so check verify path instead).
  const challenged = await loginRaw(app, "manager@demo.mds", "demo-manager-password");
  assert.equal(challenged.status, 200);
  assert.equal(challenged.body.mfaRequired, true);
  assert.equal(challenged.body.accessToken, undefined);
  const challenge = challenged.body.mfaChallenge as string;

  const bad = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/verify",
    payload: { challenge, code: "000000" },
  });
  assert.equal(bad.statusCode, 401);

  const good = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/verify",
    payload: { challenge, code: totpCode(secret) },
  });
  assert.equal(good.statusCode, 200, good.body);
  const tokens = good.json() as { accessToken: string };
  assert.ok(tokens.accessToken.length > 20);

  const me = await app.inject({
    method: "GET",
    url: "/api/auth/me",
    headers: { authorization: `Bearer ${tokens.accessToken}` },
  });
  assert.equal(me.statusCode, 200);
  assert.equal((me.json() as { user: { mfaEnabled: boolean } }).user.mfaEnabled, true);
  await app.close();
});

test("a backup code works once and is then consumed", async () => {
  const { app } = await setup();
  const first = await loginRaw(app, "frontdesk@demo.mds", "demo-frontdesk-password");
  const headers = { authorization: `Bearer ${first.body.accessToken as string}` };
  const { secret, backupCodes } = await enrolMfa(app, headers);
  void secret;

  const challenged = await loginRaw(app, "frontdesk@demo.mds", "demo-frontdesk-password");
  const challenge = challenged.body.mfaChallenge as string;
  const used = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/verify",
    payload: { challenge, backupCode: backupCodes[0] },
  });
  assert.equal(used.statusCode, 200, used.body);

  const challengedAgain = await loginRaw(app, "frontdesk@demo.mds", "demo-frontdesk-password");
  const reused = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/verify",
    payload: { challenge: challengedAgain.body.mfaChallenge as string, backupCode: backupCodes[0] },
  });
  assert.equal(reused.statusCode, 401);
  await app.close();
});

test("MFA disable requires password + code, then login is password-only again", async () => {
  const { app } = await setup();
  const first = await loginRaw(app, "manager@demo.mds", "demo-manager-password");
  const headers = { authorization: `Bearer ${first.body.accessToken as string}` };
  const { secret } = await enrolMfa(app, headers);

  const disabled = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/disable",
    headers,
    payload: { password: "demo-manager-password", code: totpCode(secret) },
  });
  assert.equal(disabled.statusCode, 200, disabled.body);

  const again = await loginRaw(app, "manager@demo.mds", "demo-manager-password");
  assert.equal(again.status, 200);
  assert.equal(again.body.mfaRequired, undefined);
  assert.ok(typeof again.body.accessToken === "string");
  await app.close();
});

test("password reset: token is single-use, expires the old password everywhere", async () => {
  const { app } = await setup();
  const requested = await app.inject({
    method: "POST",
    url: "/api/auth/password-reset/request",
    payload: { email: "manager@demo.mds" },
  });
  assert.equal(requested.statusCode, 200);
  // Non-production returns the token so the pilot can complete the flow
  // without an email provider; production never returns it.
  const { resetToken } = requested.json() as { resetToken: string };
  assert.ok(resetToken.length > 20);

  const unknown = await app.inject({
    method: "POST",
    url: "/api/auth/password-reset/request",
    payload: { email: "nobody@example.com" },
  });
  assert.equal(unknown.statusCode, 200);
  assert.equal((unknown.json() as { resetToken?: string }).resetToken, undefined);

  const confirmed = await app.inject({
    method: "POST",
    url: "/api/auth/password-reset/confirm",
    payload: { token: resetToken, newPassword: "NewManagerPass1" },
  });
  assert.equal(confirmed.statusCode, 200, confirmed.body);

  const reuse = await app.inject({
    method: "POST",
    url: "/api/auth/password-reset/confirm",
    payload: { token: resetToken, newPassword: "AnotherPass123" },
  });
  assert.equal(reuse.statusCode, 401);

  const oldLogin = await loginRaw(app, "manager@demo.mds", "demo-manager-password");
  assert.equal(oldLogin.status, 401);
  const newLogin = await loginRaw(app, "manager@demo.mds", "NewManagerPass1");
  assert.equal(newLogin.status, 200);
  await app.close();
});

test("production: OWNER without MFA cannot hold a session until enrolled", async () => {
  const mfaKey = randomBytes(32).toString("base64");
  const { app } = await setup({
    NODE_ENV: "production",
    JWT_SECRET: "production-secret-at-least-32-chars!!",
    DATABASE_URL: "postgresql://localhost:5432/mds",
    CORS_ORIGINS: "https://dashboard.example.com",
    MFA_ENCRYPTION_KEY: mfaKey,
    TRUST_PROXY: "true",
  });
  const https = { "x-forwarded-proto": "https" };
  const blocked = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: https,
    payload: { email: "owner@demo.mds", password: "demo-owner-password" },
  });
  assert.equal(blocked.statusCode, 403, blocked.body);
  const { setupChallenge } = blocked.json() as { setupChallenge: string };
  assert.ok(setupChallenge.length > 20);

  const setupRes = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/setup",
    headers: https,
    payload: { setupChallenge },
  });
  assert.equal(setupRes.statusCode, 200, setupRes.body);
  const { secret } = setupRes.json() as { secret: string };
  const enabled = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/enable",
    headers: https,
    payload: { setupChallenge, code: totpCode(secret) },
  });
  assert.equal(enabled.statusCode, 200, enabled.body);

  const challenged = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    headers: https,
    payload: { email: "owner@demo.mds", password: "demo-owner-password" },
  });
  assert.equal(challenged.statusCode, 200);
  assert.equal((challenged.json() as { mfaRequired?: boolean }).mfaRequired, true);
  const verified = await app.inject({
    method: "POST",
    url: "/api/auth/mfa/verify",
    headers: https,
    payload: { challenge: (challenged.json() as { mfaChallenge: string }).mfaChallenge, code: totpCode(secret) },
  });
  assert.equal(verified.statusCode, 200, verified.body);
  assert.ok(typeof (verified.json() as { accessToken: string }).accessToken === "string");
  await app.close();
});
