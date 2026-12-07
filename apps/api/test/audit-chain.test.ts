import assert from "node:assert/strict";
import { test } from "node:test";
import { buildApp } from "../src/app";
import { loadEnv } from "../src/config/env";
import { createMemoryRepositories } from "../src/repositories/memory";
import {
  AUDIT_CHAIN_GENESIS,
  computeAuditEntryHash,
  verifyAuditChain,
  type AuditChainRow,
} from "../src/services/audit-chain";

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
  return { app, owner };
}

test("hash chain: recomputation detects a tampered metadata field", () => {
  const row1: AuditChainRow = {
    id: "1",
    prevHash: AUDIT_CHAIN_GENESIS,
    prevHashStored: AUDIT_CHAIN_GENESIS,
    entryHash: null,
    createdAt: "2026-12-07T00:00:00.000Z",
    userId: "u1",
    action: "AUTH_LOGIN",
    entityType: "User",
    entityId: "u1",
    metadata: { requestId: "r1" },
  };
  row1.entryHash = computeAuditEntryHash(row1);
  const row2: AuditChainRow = {
    id: "2",
    prevHash: row1.entryHash,
    prevHashStored: row1.entryHash,
    entryHash: null,
    createdAt: "2026-12-07T00:01:00.000Z",
    userId: "u1",
    action: "AUTH_LOGOUT",
    entityType: "User",
    entityId: "u1",
    metadata: { requestId: "r2" },
  };
  row2.entryHash = computeAuditEntryHash(row2);
  assert.deepEqual(verifyAuditChain([row1, row2]), { ok: true, checked: 2, brokenIndex: -1 });

  const tampered = { ...row2, metadata: { requestId: "forged" } };
  const result = verifyAuditChain([row1, tampered]);
  assert.equal(result.ok, false);
  assert.equal(result.brokenIndex, 1);
});

test("audit export carries the chain and verify reports it intact", async () => {
  const { app, owner } = await setup();
  // A few more audited actions: a failed login and a consent record.
  await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "owner@demo.mds", password: "wrong" } });
  await app.inject({
    method: "POST",
    url: "/api/privacy/consent",
    headers: owner,
    payload: { subjectType: "STUDENT", subjectId: "student-demo-1", purpose: "RTO_FILING", granted: true },
  });

  const verify = await app.inject({ method: "GET", url: "/api/audit/verify", headers: owner });
  assert.equal(verify.statusCode, 200, verify.body);
  const report = verify.json() as { ok: boolean; checked: number; unverifiable: number };
  assert.equal(report.ok, true);
  assert.ok(report.checked >= 3);
  assert.equal(report.unverifiable, 0);

  const exported = await app.inject({ method: "GET", url: "/api/audit/export?format=json", headers: owner });
  assert.equal(exported.statusCode, 200);
  const rows = (exported.json() as { auditLogs: Array<{ prevHash: string; entryHash: string }> }).auditLogs;
  assert.ok(rows.length >= 3);
  for (const row of rows) {
    assert.ok(typeof row.prevHash === "string" && row.prevHash.length > 0);
    assert.ok(typeof row.entryHash === "string" && row.entryHash.length === 64);
  }
  assert.equal(rows[0]!.prevHash, AUDIT_CHAIN_GENESIS);

  const csv = await app.inject({ method: "GET", url: "/api/audit/export?format=csv", headers: owner });
  assert.equal(csv.statusCode, 200);
  assert.ok(csv.body.startsWith("id,createdAt,userId,action,entityType,entityId,prevHash,entryHash,metadata"));
  await app.close();
});

test("audit export and verify are OWNER-only", async () => {
  const { app } = await setup();
  const managerLogin = await app.inject({
    method: "POST",
    url: "/api/auth/login",
    payload: { email: "manager@demo.mds", password: "demo-manager-password" },
  });
  const manager = { authorization: `Bearer ${(managerLogin.json() as { accessToken: string }).accessToken}` };
  const exported = await app.inject({ method: "GET", url: "/api/audit/export", headers: manager });
  assert.equal(exported.statusCode, 403);
  const verified = await app.inject({ method: "GET", url: "/api/audit/verify", headers: manager });
  assert.equal(verified.statusCode, 403);
  await app.close();
});
