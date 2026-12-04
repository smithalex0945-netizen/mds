import type { FastifyInstance } from "fastify";
import { LoginSchema, RefreshTokenSchema } from "@mds/shared";
import { verifyPassword } from "../auth/passwords";
import { createRefreshToken, hashRefreshToken, signAccessToken } from "../auth/tokens";
import type { Env } from "../config/env";
import { requireAuth } from "../plugins/auth";
import { bodyStringField, createRateLimiter } from "../plugins/rate-limit";
import type { Repositories, UserRecord } from "../repositories/types";

function publicUser(user: UserRecord) {
  return { id: user.id, name: user.name, email: user.email, role: user.role, branchId: user.branchId };
}

async function issueTokens(env: Env, repos: Repositories, user: UserRecord) {
  const accessToken = signAccessToken(
    { sub: user.id, email: user.email ?? "", role: user.role, branchId: user.branchId },
    env.jwtSecret,
    env.JWT_ACCESS_TTL_SECONDS,
  );
  const refreshToken = createRefreshToken();
  const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);
  await repos.refreshTokens.create({ userId: user.id, tokenHash: hashRefreshToken(refreshToken), expiresAt });
  return { accessToken, refreshToken, tokenType: "Bearer", expiresIn: env.JWT_ACCESS_TTL_SECONDS };
}

export function registerAuthRoutes(app: FastifyInstance, env: Env, repos: Repositories): void {
  const authRateLimit = createRateLimiter({
    max: env.AUTH_RATE_LIMIT_PER_MINUTE,
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    key: (request) => `auth:${request.ip}:${bodyStringField(request, "email") ?? "unknown"}`,
    message: "Too many authentication attempts; retry later",
  });

  app.post("/auth/login", { preHandler: authRateLimit }, async (request, reply) => {
    const payload = LoginSchema.parse(request.body);
    const user = await repos.users.findByEmail(payload.email);
    if (!user || !user.isActive || !user.passwordHash) {
      return reply.code(401).send({ error: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    }
    const ok = await verifyPassword(payload.password, user.passwordHash);
    if (!ok) {
      return reply.code(401).send({ error: "INVALID_CREDENTIALS", message: "Invalid email or password" });
    }
    const tokens = await issueTokens(env, repos, user);
    return { ...tokens, user: publicUser(user) };
  });

  app.post("/auth/refresh", { preHandler: authRateLimit }, async (request, reply) => {
    const payload = RefreshTokenSchema.parse(request.body);
    const record = await repos.refreshTokens.findByHash(hashRefreshToken(payload.refreshToken));
    if (!record || record.revokedAt || new Date(record.expiresAt).getTime() <= Date.now()) {
      return reply.code(401).send({ error: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid or expired" });
    }
    const user = await repos.users.findById(record.userId);
    if (!user || !user.isActive) {
      return reply.code(401).send({ error: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid or expired" });
    }
    // Rotate: revoke the presented token and issue a fresh pair.
    await repos.refreshTokens.revoke(record.id);
    const tokens = await issueTokens(env, repos, user);
    return { ...tokens, user: publicUser(user) };
  });

  app.post("/auth/logout", async (request) => {
    const payload = RefreshTokenSchema.parse(request.body);
    const record = await repos.refreshTokens.findByHash(hashRefreshToken(payload.refreshToken));
    if (record && !record.revokedAt) {
      await repos.refreshTokens.revoke(record.id);
    }
    return { ok: true };
  });

  app.get("/auth/me", { preHandler: requireAuth }, async (request) => {
    return { user: request.user };
  });
}
