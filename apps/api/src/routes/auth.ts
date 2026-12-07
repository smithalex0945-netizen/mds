import { createHash, randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  ChangePasswordSchema,
  LoginSchema,
  MfaDisableSchema,
  MfaEnableSchema,
  MfaVerifySchema,
  PasswordResetConfirmSchema,
  PasswordResetRequestSchema,
  RefreshTokenSchema,
} from "@mds/shared";
import { createMfaChallenge, verifyMfaChallenge } from "../auth/mfa-challenge";
import {
  decryptTotpSecret,
  deriveMfaKey,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  totpCode,
  totpProvisioningUri,
  verifyTotpCode,
} from "../auth/totp";
import { hashPassword, verifyDummyPassword, verifyPassword } from "../auth/passwords";
import { createRefreshToken, hashRefreshToken, signAccessToken } from "../auth/tokens";
import type { Env } from "../config/env";
import { requireAuth } from "../plugins/auth";
import { bodyStringField, createRateLimiter } from "../plugins/rate-limit";
import type { Repositories, UserRecord } from "../repositories/types";
import { audit } from "../services/audit";

const REFRESH_COOKIE = "mds_refresh";

function publicUser(user: UserRecord) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    branchId: user.branchId,
    mfaEnabled: user.mfaEnabled,
  };
}

/** SHA-256 hex of a reset token; only the hash is ever stored. */
function hashResetToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

/** Web dashboard clients identify themselves so refresh tokens move to cookies. */
function isWebClient(request: FastifyRequest): boolean {
  return request.headers["x-mds-client"] === "web";
}

function readRefreshCookie(request: FastifyRequest): string | null {
  const header = request.headers.cookie;
  if (!header) return null;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === REFRESH_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function setRefreshCookie(env: Env, reply: FastifyReply, token: string): void {
  const maxAge = env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60;
  const secure = env.NODE_ENV === "production" || env.requireHttps;
  const sameSite = env.REFRESH_COOKIE_SAMESITE === "none" ? "None" : env.REFRESH_COOKIE_SAMESITE === "strict" ? "Strict" : "Lax";
  reply.header(
    "set-cookie",
    `${REFRESH_COOKIE}=${encodeURIComponent(token)}; HttpOnly; Path=/api/auth; Max-Age=${maxAge}; SameSite=${sameSite}${secure ? "; Secure" : ""}`,
  );
}

function clearRefreshCookie(env: Env, reply: FastifyReply): void {
  const secure = env.NODE_ENV === "production" || env.requireHttps;
  const sameSite = env.REFRESH_COOKIE_SAMESITE === "none" ? "None" : env.REFRESH_COOKIE_SAMESITE === "strict" ? "Strict" : "Lax";
  reply.header(
    "set-cookie",
    `${REFRESH_COOKIE}=; HttpOnly; Path=/api/auth; Max-Age=0; SameSite=${sameSite}${secure ? "; Secure" : ""}`,
  );
}

/**
 * Cookie-authenticated requests must prove same-site intent: the custom
 * client header (which triggers CORS preflight) plus a present, allow-listed
 * Origin. Bearer-body refresh (mobile) skips this check.
 */
function cookieCsrfOk(env: Env, request: FastifyRequest): boolean {
  if (!isWebClient(request)) return false;
  const origin = request.headers.origin;
  return typeof origin === "string" && origin.length > 0 && env.corsOrigins.includes(origin);
}

async function issueTokens(env: Env, repos: Repositories, user: UserRecord, familyId?: string) {
  const accessToken = signAccessToken(
    { sub: user.id, email: user.email ?? "", role: user.role, branchId: user.branchId, tv: user.tokenVersion },
    env.jwtSecret,
    env.JWT_ACCESS_TTL_SECONDS,
    env.jwt,
  );
  const refreshToken = createRefreshToken();
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
  const record = await repos.refreshTokens.create({
    userId: user.id,
    tokenHash: hashRefreshToken(refreshToken),
    expiresAt,
    familyId,
  });
  return { accessToken, refreshToken, refreshRecordId: record.id, tokenType: "Bearer", expiresIn: env.JWT_ACCESS_TTL_SECONDS };
}

export function registerAuthRoutes(app: FastifyInstance, env: Env, repos: Repositories): void {
  const authRateLimit = createRateLimiter({
    max: env.AUTH_RATE_LIMIT_PER_MINUTE,
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    key: (request) => `auth:${request.ip}:${bodyStringField(request, "email") ?? "unknown"}`,
    message: "Too many authentication attempts; retry later",
  });
  // Per-account cap so distributed guessing across IPs is still bounded.
  const accountRateLimit = createRateLimiter({
    max: env.AUTH_ACCOUNT_RATE_LIMIT_PER_MINUTE,
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    key: (request) => {
      const email = bodyStringField(request, "email");
      return email ? `auth-account:${email.toLowerCase()}` : null;
    },
    message: "Too many authentication attempts; retry later",
  });

  app.post("/auth/login", { preHandler: [authRateLimit, accountRateLimit] }, async (request, reply) => {
    const payload = LoginSchema.parse(request.body);
    const user = await repos.users.findByEmail(payload.email);
    // Always pay the scrypt cost so timing does not reveal account existence.
    const ok = user?.passwordHash
      ? await verifyPassword(payload.password, user.passwordHash)
      : await verifyDummyPassword(payload.password);
    if (!user || !user.isActive || !ok) {
      await audit(repos, request, "AUTH_LOGIN_FAILED", "User", user?.id ?? null);
      return reply.code(401).send({ error: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    }
    // Stage 11 — OWNER MFA. Owners must enrol TOTP before they can hold a
    // session in production; in dev/test the login still succeeds but flags
    // mfaSetupRequired so clients (and existing tests) keep working while
    // the dashboard prompts enrolment.
    if (user.role === "OWNER" && !user.mfaEnabled) {
      await audit(repos, request, "AUTH_LOGIN_MFA_SETUP_REQUIRED", "User", user.id);
      if (env.NODE_ENV === "production") {
        const setupChallenge = createMfaChallenge(env.jwtSecret, user.id, "mfa-setup", env.MFA_CHALLENGE_TTL_SECONDS);
        return reply.code(403).send({
          error: "MFA_SETUP_REQUIRED",
          message: "Owner accounts must enrol MFA before signing in",
          setupChallenge,
        });
      }
    }
    // Any MFA-enrolled user completes a second-factor challenge instead of
    // receiving tokens directly; the password alone is never enough.
    if (user.mfaEnabled) {
      const mfaChallenge = createMfaChallenge(env.jwtSecret, user.id, "mfa-verify", env.MFA_CHALLENGE_TTL_SECONDS);
      await audit(repos, request, "AUTH_LOGIN_MFA_REQUIRED", "User", user.id);
      return { mfaRequired: true, mfaChallenge, user: publicUser(user) };
    }
    const tokens = await issueTokens(env, repos, user);
    await audit(repos, request, "AUTH_LOGIN", "User", user.id);
    const mfaSetupRequired = user.role === "OWNER" && !user.mfaEnabled;
    if (isWebClient(request)) {
      setRefreshCookie(env, reply, tokens.refreshToken);
      const { refreshToken: _omit, refreshRecordId: _id, ...rest } = tokens;
      return { ...rest, user: publicUser(user), ...(mfaSetupRequired ? { mfaSetupRequired: true } : {}) };
    }
    const { refreshRecordId: _id, ...rest } = tokens;
    return { ...rest, user: publicUser(user), ...(mfaSetupRequired ? { mfaSetupRequired: true } : {}) };
  });

  app.post("/auth/refresh", { preHandler: authRateLimit }, async (request, reply) => {
    const payload = RefreshTokenSchema.parse(request.body ?? {});
    const cookieToken = payload.refreshToken ? null : readRefreshCookie(request);
    const presented = payload.refreshToken ?? cookieToken;
    if (!presented) {
      return reply.code(401).send({ error: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid or expired" });
    }
    if (cookieToken && !cookieCsrfOk(env, request)) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "CSRF check failed" });
    }
    const record = await repos.refreshTokens.findByHash(hashRefreshToken(presented));
    if (!record || new Date(record.expiresAt).getTime() <= Date.now()) {
      return reply.code(401).send({ error: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid or expired" });
    }
    if (record.revokedAt) {
      // Reuse of a rotated/revoked token is treated as theft: kill the family.
      await repos.refreshTokens.revokeFamily(record.familyId);
      await audit(repos, request, "AUTH_REFRESH_REUSE", "User", record.userId, { familyId: record.familyId });
      return reply.code(401).send({ error: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid or expired" });
    }
    const user = await repos.users.findById(record.userId);
    if (!user || !user.isActive) {
      return reply.code(401).send({ error: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid or expired" });
    }
    const refreshToken = createRefreshToken();
    const rotated = await repos.refreshTokens.rotate({
      presentedId: record.id,
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000),
      familyId: record.familyId,
    });
    if (!rotated) {
      // Lost a concurrent rotation (or the token was revoked between lookup
      // and rotation). A just-rotated token is a race, not theft; an older
      // revoked token is reuse and kills the family.
      const current = await repos.refreshTokens.findByHash(hashRefreshToken(presented));
      const revokedAgeMs = current?.revokedAt ? Date.now() - Date.parse(current.revokedAt) : Number.POSITIVE_INFINITY;
      if (current?.revokedAt && revokedAgeMs > 5000) {
        await repos.refreshTokens.revokeFamily(record.familyId);
        await audit(repos, request, "AUTH_REFRESH_REUSE", "User", record.userId, { familyId: record.familyId });
      }
      return reply.code(401).send({ error: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid or expired" });
    }
    const tokens = {
      accessToken: signAccessToken(
        { sub: user.id, email: user.email ?? "", role: user.role, branchId: user.branchId, tv: user.tokenVersion },
        env.jwtSecret,
        env.JWT_ACCESS_TTL_SECONDS,
        env.jwt,
      ),
      refreshToken,
      refreshRecordId: rotated.id,
      tokenType: "Bearer",
      expiresIn: env.JWT_ACCESS_TTL_SECONDS,
    };
    await audit(repos, request, "AUTH_REFRESH", "User", user.id);
    if (cookieToken || isWebClient(request)) {
      setRefreshCookie(env, reply, tokens.refreshToken);
      const { refreshToken: _omit, refreshRecordId: _id, ...rest } = tokens;
      return { ...rest, user: publicUser(user) };
    }
    const { refreshRecordId: _id, ...rest } = tokens;
    return { ...rest, user: publicUser(user) };
  });

  app.post("/auth/logout", async (request, reply) => {
    const payload = RefreshTokenSchema.parse(request.body ?? {});
    const cookieToken = payload.refreshToken ? null : readRefreshCookie(request);
    const presented = payload.refreshToken ?? cookieToken;
    if (cookieToken && !cookieCsrfOk(env, request)) {
      return reply.code(403).send({ error: "FORBIDDEN", message: "CSRF check failed" });
    }
    if (presented) {
      const record = await repos.refreshTokens.findByHash(hashRefreshToken(presented));
      if (record && !record.revokedAt) {
        await repos.refreshTokens.revokeFamily(record.familyId);
        await audit(repos, request, "AUTH_LOGOUT", "User", record.userId);
      }
    }
    if (cookieToken || isWebClient(request)) clearRefreshCookie(env, reply);
    return { ok: true };
  });

  app.post(
    "/auth/change-password",
    { preHandler: [requireAuth, authRateLimit] },
    async (request, reply) => {
      const payload = ChangePasswordSchema.parse(request.body);
      const user = await repos.users.findById(request.user!.id);
      if (!user?.passwordHash) {
        return reply.code(401).send({ error: "UNAUTHORIZED", message: "Authentication required" });
      }
      const ok = await verifyPassword(payload.currentPassword, user.passwordHash);
      if (!ok) {
        await audit(repos, request, "AUTH_PASSWORD_CHANGE_FAILED", "User", user.id);
        return reply.code(401).send({ error: "INVALID_CREDENTIALS", message: "Current password is incorrect" });
      }
      await repos.users.updatePassword(user.id, await hashPassword(payload.newPassword));
      await repos.refreshTokens.revokeAllForUser(user.id);
      await audit(repos, request, "AUTH_PASSWORD_CHANGED", "User", user.id);
      return { ok: true };
    },
  );

  /**
   * Resolves the acting user for MFA setup/enable: either an authenticated
   * session, or a short-lived setup challenge issued by a password-valid
   * OWNER login in production (so an owner with no session can still enrol).
   */
  async function resolveMfaUser(request: FastifyRequest): Promise<{ user: UserRecord; setupChallenge?: string } | null> {
    if (request.user) {
      const user = await repos.users.findById(request.user.id);
      return user ? { user } : null;
    }
    const body = (request.body ?? {}) as { setupChallenge?: unknown };
    if (typeof body.setupChallenge !== "string") return null;
    const userId = verifyMfaChallenge(env.jwtSecret, body.setupChallenge, "mfa-setup");
    if (!userId) return null;
    const user = await repos.users.findById(userId);
    return user ? { user, setupChallenge: body.setupChallenge } : null;
  }

  // Stage 11 — MFA enrolment step 1: generate a TOTP secret and store it
  // encrypted. The secret is shown once; enrolment completes at /mfa/enable.
  app.post("/auth/mfa/setup", async (request, reply) => {
    const resolved = await resolveMfaUser(request);
    if (!resolved) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Authentication required" });
    }
    const { user } = resolved;
    if (user.mfaEnabled) {
      return reply.code(409).send({ error: "CONFLICT", message: "MFA is already enabled for this account" });
    }
    const secret = generateTotpSecret();
    const key = deriveMfaKey(env.MFA_ENCRYPTION_KEY, env.jwtSecret);
    await repos.users.updateMfa(user.id, { mfaSecretEncrypted: encryptTotpSecret(secret, key) });
    await audit(repos, request, "AUTH_MFA_SETUP_STARTED", "User", user.id);
    return { secret, provisioningUri: totpProvisioningUri(secret, user.email ?? user.id) };
  });

  // Stage 11 — MFA enrolment step 2: prove possession of the authenticator
  // app, then MFA is on and one-time backup codes are issued (shown once).
  app.post("/auth/mfa/enable", async (request, reply) => {
    const payload = MfaEnableSchema.parse(request.body);
    const resolved = await resolveMfaUser(request);
    if (!resolved) {
      return reply.code(401).send({ error: "UNAUTHORIZED", message: "Authentication required" });
    }
    const { user } = resolved;
    if (user.mfaEnabled || !user.mfaSecretEncrypted) {
      return reply.code(409).send({ error: "CONFLICT", message: "MFA setup has not been started for this account" });
    }
    const key = deriveMfaKey(env.MFA_ENCRYPTION_KEY, env.jwtSecret);
    let secret: string;
    try {
      secret = decryptTotpSecret(user.mfaSecretEncrypted, key);
    } catch {
      return reply.code(500).send({ error: "INTERNAL_ERROR", message: "MFA secret could not be decrypted" });
    }
    if (!verifyTotpCode(secret, payload.code)) {
      await audit(repos, request, "AUTH_MFA_ENABLE_FAILED", "User", user.id);
      return reply.code(401).send({ error: "MFA_INVALID", message: "MFA code is invalid" });
    }
    const backupCodes = generateBackupCodes();
    const hashes = await Promise.all(backupCodes.map((code) => hashPassword(code)));
    await repos.users.updateMfa(user.id, {
      mfaEnabled: true,
      mfaEnrolledAt: new Date().toISOString(),
      mfaBackupCodeHashes: hashes,
    });
    await audit(repos, request, "AUTH_MFA_ENABLED", "User", user.id);
    return { ok: true, backupCodes };
  });

  // Stage 11 — MFA removal: password + current TOTP code, then all sessions
  // are revoked so a removed second factor cannot be abused by a live token.
  app.post("/auth/mfa/disable", { preHandler: [requireAuth, authRateLimit] }, async (request, reply) => {
    const payload = MfaDisableSchema.parse(request.body);
    const user = await repos.users.findById(request.user!.id);
    if (!user?.passwordHash || !user.mfaEnabled || !user.mfaSecretEncrypted) {
      return reply.code(409).send({ error: "CONFLICT", message: "MFA is not enabled for this account" });
    }
    const ok = await verifyPassword(payload.password, user.passwordHash);
    if (!ok) {
      await audit(repos, request, "AUTH_MFA_DISABLE_FAILED", "User", user.id);
      return reply.code(401).send({ error: "INVALID_CREDENTIALS", message: "Current password is incorrect" });
    }
    const key = deriveMfaKey(env.MFA_ENCRYPTION_KEY, env.jwtSecret);
    let secret: string;
    try {
      secret = decryptTotpSecret(user.mfaSecretEncrypted, key);
    } catch {
      return reply.code(500).send({ error: "INTERNAL_ERROR", message: "MFA secret could not be decrypted" });
    }
    if (!verifyTotpCode(secret, payload.code)) {
      await audit(repos, request, "AUTH_MFA_DISABLE_FAILED", "User", user.id);
      return reply.code(401).send({ error: "MFA_INVALID", message: "MFA code is invalid" });
    }
    await repos.users.updateMfa(user.id, {
      mfaSecretEncrypted: null,
      mfaEnabled: false,
      mfaEnrolledAt: null,
      mfaBackupCodeHashes: null,
    });
    await repos.refreshTokens.revokeAllForUser(user.id);
    await audit(repos, request, "AUTH_MFA_DISABLED", "User", user.id);
    return { ok: true };
  });

  // Stage 11 — second-factor step after a password-valid login. Accepts a
  // TOTP code or a one-time backup code (consumed on use).
  app.post("/auth/mfa/verify", { preHandler: authRateLimit }, async (request, reply) => {
    const payload = MfaVerifySchema.parse(request.body);
    const userId = verifyMfaChallenge(env.jwtSecret, payload.challenge, "mfa-verify");
    if (!userId) {
      return reply.code(401).send({ error: "MFA_INVALID", message: "MFA challenge is invalid or expired" });
    }
    const user = await repos.users.findById(userId);
    if (!user || !user.isActive || !user.mfaEnabled || !user.mfaSecretEncrypted) {
      return reply.code(401).send({ error: "MFA_INVALID", message: "MFA challenge is invalid or expired" });
    }
    const key = deriveMfaKey(env.MFA_ENCRYPTION_KEY, env.jwtSecret);
    let secret: string;
    try {
      secret = decryptTotpSecret(user.mfaSecretEncrypted, key);
    } catch {
      return reply.code(500).send({ error: "INTERNAL_ERROR", message: "MFA secret could not be decrypted" });
    }
    let usedBackupCode = false;
    if (payload.code) {
      if (!verifyTotpCode(secret, payload.code)) {
        await audit(repos, request, "AUTH_MFA_VERIFY_FAILED", "User", user.id);
        return reply.code(401).send({ error: "MFA_INVALID", message: "MFA code is invalid" });
      }
    } else if (payload.backupCode) {
      const hashes = user.mfaBackupCodeHashes ?? [];
      let matchedIndex = -1;
      for (let i = 0; i < hashes.length; i += 1) {
        if (await verifyPassword(payload.backupCode, hashes[i]!)) {
          matchedIndex = i;
          break;
        }
      }
      if (matchedIndex < 0) {
        await audit(repos, request, "AUTH_MFA_VERIFY_FAILED", "User", user.id);
        return reply.code(401).send({ error: "MFA_INVALID", message: "Backup code is invalid" });
      }
      const remaining = hashes.filter((_, i) => i !== matchedIndex);
      await repos.users.updateMfa(user.id, { mfaBackupCodeHashes: remaining });
      usedBackupCode = true;
    }
    const tokens = await issueTokens(env, repos, user);
    await audit(repos, request, usedBackupCode ? "AUTH_MFA_BACKUP_CODE_USED" : "AUTH_LOGIN", "User", user.id);
    if (isWebClient(request)) {
      setRefreshCookie(env, reply, tokens.refreshToken);
      const { refreshToken: _omit, refreshRecordId: _id, ...rest } = tokens;
      return { ...rest, user: publicUser(user) };
    }
    const { refreshRecordId: _id, ...rest } = tokens;
    return { ...rest, user: publicUser(user) };
  });

  // Stage 11 — password reset, step 1. Always returns { ok: true } so the
  // response never reveals whether an account exists for the email. The
  // token is single-use and expires (default 60 minutes); only its hash is
  // stored. In non-production the token is returned in the response so the
  // pilot can complete the flow without an email provider — production must
  // deliver it out-of-band (email/SMS) and never return it.
  app.post("/auth/password-reset/request", { preHandler: [authRateLimit, accountRateLimit] }, async (request) => {
    const payload = PasswordResetRequestSchema.parse(request.body);
    const user = await repos.users.findByEmail(payload.email.toLowerCase());
    if (user?.isActive) {
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + env.PASSWORD_RESET_TOKEN_TTL_MINUTES * 60 * 1000);
      await repos.passwordResetTokens.create({ userId: user.id, tokenHash: hashResetToken(token), expiresAt });
      await audit(repos, request, "AUTH_PASSWORD_RESET_REQUESTED", "User", user.id);
      if (env.NODE_ENV !== "production") return { ok: true, resetToken: token };
    }
    return { ok: true };
  });

  // Stage 11 — password reset, step 2. Consumes the token, sets the new
  // password, and revokes every session (tokenVersion bump + refresh
  // families) so a compromised password stops working everywhere at once.
  app.post("/auth/password-reset/confirm", { preHandler: authRateLimit }, async (request, reply) => {
    const payload = PasswordResetConfirmSchema.parse(request.body);
    const record = await repos.passwordResetTokens.findByHash(hashResetToken(payload.token));
    if (!record || record.usedAt !== null || Date.parse(record.expiresAt) <= Date.now()) {
      return reply.code(401).send({ error: "INVALID_RESET_TOKEN", message: "Reset token is invalid or expired" });
    }
    const user = await repos.users.findById(record.userId);
    if (!user || !user.isActive) {
      return reply.code(401).send({ error: "INVALID_RESET_TOKEN", message: "Reset token is invalid or expired" });
    }
    await repos.passwordResetTokens.markUsed(record.id);
    await repos.users.updatePassword(user.id, await hashPassword(payload.newPassword));
    await repos.refreshTokens.revokeAllForUser(user.id);
    await audit(repos, request, "AUTH_PASSWORD_RESET_COMPLETED", "User", user.id);
    return { ok: true };
  });

  app.get("/auth/me", { preHandler: requireAuth }, async (request) => {
    const user = await repos.users.findById(request.user!.id);
    return { user: user ? publicUser(user) : request.user };
  });
}
