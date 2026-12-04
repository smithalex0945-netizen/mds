import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ChangePasswordSchema, LoginSchema, RefreshTokenSchema } from "@mds/shared";
import { hashPassword, verifyDummyPassword, verifyPassword } from "../auth/passwords";
import { createRefreshToken, hashRefreshToken, signAccessToken } from "../auth/tokens";
import type { Env } from "../config/env";
import { requireAuth } from "../plugins/auth";
import { bodyStringField, createRateLimiter } from "../plugins/rate-limit";
import type { Repositories, UserRecord } from "../repositories/types";
import { audit } from "../services/audit";

const REFRESH_COOKIE = "mds_refresh";

function publicUser(user: UserRecord) {
  return { id: user.id, name: user.name, email: user.email, role: user.role, branchId: user.branchId };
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
    const tokens = await issueTokens(env, repos, user);
    await audit(repos, request, "AUTH_LOGIN", "User", user.id);
    if (isWebClient(request)) {
      setRefreshCookie(env, reply, tokens.refreshToken);
      const { refreshToken: _omit, refreshRecordId: _id, ...rest } = tokens;
      return { ...rest, user: publicUser(user) };
    }
    const { refreshRecordId: _id, ...rest } = tokens;
    return { ...rest, user: publicUser(user) };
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

  app.get("/auth/me", { preHandler: requireAuth }, async (request) => {
    const user = await repos.users.findById(request.user!.id);
    return { user: user ? publicUser(user) : request.user };
  });
}
