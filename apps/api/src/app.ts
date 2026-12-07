import cors from "@fastify/cors";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { loadEnv, type Env } from "./config/env";
import { registerAuth } from "./plugins/auth";
import { createRateLimiter } from "./plugins/rate-limit";
import { createRepositories } from "./repositories";
import type { Repositories } from "./repositories/types";
import { registerAuthRoutes } from "./routes/auth";
import { registerCoreRoutes } from "./routes/core";
import { registerHealthRoutes } from "./routes/health";
import { registerLessonRoutes } from "./routes/lessons";
import { registerLessonSessionRoutes } from "./routes/lesson-sessions";
import { registerForm5Routes } from "./routes/form5";
import { registerRtoFormRoutes } from "./routes/rto-forms";
import { registerSarathiRoutes } from "./routes/sarathi";
import { registerAuditRoutes } from "./routes/audit";
import { registerPrivacyRoutes } from "./routes/privacy";
import { runGpsRetentionOnce, runPrivacyRetentionOnce } from "./services/retention";

const ERROR_CODES: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  429: "RATE_LIMITED",
};

/**
 * Builds the Fastify app without listening, so tests can boot it in-process.
 * Repositories default to Prisma when DATABASE_URL is set, otherwise the
 * in-memory implementation; tests may inject their own repositories.
 */
export async function buildApp(env: Env = loadEnv(), repos?: Repositories): Promise<FastifyInstance> {
  const app = Fastify({
    logger: true,
    bodyLimit: env.BODY_LIMIT_BYTES,
    trustProxy: env.TRUST_PROXY,
  });
  const repositories = repos ?? (await createRepositories(env));

  // Browser CORS is allow-listed (CORS_ORIGINS). Requests without an Origin
  // header (native mobile app, curl, health checks) are not CORS-gated.
  await app.register(cors, {
    credentials: true,
    allowedHeaders: ["authorization", "content-type", "x-mds-client"],
    origin: (origin, callback) => {
      if (!origin || env.corsOrigins.includes(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
  });

  // Global per-IP limiter runs before auth so throttled traffic never
  // reaches the per-request user-record lookup. Stricter auth/GPS limits
  // layer on top at route level.
  const globalRateLimit = createRateLimiter({
    max: env.GLOBAL_RATE_LIMIT_PER_MINUTE,
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    key: (request) => `global:${request.ip}`,
    message: "Too many requests; retry later",
  });
  app.addHook("onRequest", async (request, reply) => {
    if (env.requireHttps && request.protocol !== "https") {
      return reply.code(400).send({ error: "HTTPS_REQUIRED", message: "HTTPS is required", requestId: request.id });
    }
    if (request.url.startsWith("/api/")) {
      await globalRateLimit(request, reply);
    }
  });

  registerAuth(app, env, repositories);

  // GPS retention scheduler (single-instance; see runbook). The timer is
  // unref'd and cleared on close so tests/shutdown are never blocked.
  if (env.GPS_RETENTION_JOB_ENABLED) {
    const timer = setInterval(() => {
      void runGpsRetentionOnce(repositories, env, app.log).catch(() => undefined);
      void runPrivacyRetentionOnce(repositories, env, app.log).catch(() => undefined);
    }, env.GPS_RETENTION_JOB_INTERVAL_MS);
    timer.unref?.();
    app.addHook("onClose", async () => {
      clearInterval(timer);
    });
  }

  app.addHook("onSend", async (_request, reply) => {
    reply.header("x-content-type-options", "nosniff");
    reply.header("x-frame-options", "DENY");
    reply.header("referrer-policy", "no-referrer");
    reply.header("cache-control", "no-store");
    reply.header("strict-transport-security", "max-age=31536000; includeSubDomains");
    reply.header("content-security-policy", "default-src 'none'; frame-ancestors 'none'");
  });

  // One error shape everywhere: { error, message, requestId, issues? }.
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Request validation failed",
        // Field-level detail helps local debugging; production responses stay
        // generic so schema internals are not disclosed.
        ...(env.NODE_ENV === "production" ? {} : { issues: error.issues }),
        requestId: request.id,
      });
    }
    const fastifyError = error as FastifyError;
    const statusCode =
      typeof fastifyError.statusCode === "number" && fastifyError.statusCode >= 400 && fastifyError.statusCode < 500
        ? fastifyError.statusCode
        : 500;
    if (statusCode === 500) {
      app.log.error(error);
      return reply.code(500).send({ error: "INTERNAL_ERROR", message: "Unexpected error", requestId: request.id });
    }
    return reply.code(statusCode).send({
      error: ERROR_CODES[statusCode] ?? "BAD_REQUEST",
      message: statusCode === 413 ? "Request body too large" : "Request could not be processed",
      requestId: request.id,
    });
  });

  app.setNotFoundHandler((request, reply) => {
    return reply.code(404).send({ error: "NOT_FOUND", message: "Route not found", requestId: request.id });
  });

  app.register(
    async (api) => {
      registerHealthRoutes(api, repositories, env);
      registerAuthRoutes(api, env, repositories);
      registerCoreRoutes(api, repositories);
      registerLessonRoutes(api, repositories);
      registerLessonSessionRoutes(api, repositories, env);
      registerRtoFormRoutes(api, repositories);
      registerForm5Routes(api, repositories);
      registerSarathiRoutes(api, repositories);
      registerPrivacyRoutes(api, env, repositories);
      registerAuditRoutes(api, env, repositories);
    },
    { prefix: "/api" },
  );

  return app;
}
