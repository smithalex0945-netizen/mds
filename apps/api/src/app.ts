import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { loadEnv, type Env } from "./config/env";
import { registerAuth } from "./plugins/auth";
import { createRepositories } from "./repositories";
import type { Repositories } from "./repositories/types";
import { registerAuthRoutes } from "./routes/auth";
import { registerCoreRoutes } from "./routes/core";
import { registerHealthRoutes } from "./routes/health";
import { registerLessonRoutes } from "./routes/lessons";
import { registerLessonSessionRoutes } from "./routes/lesson-sessions";

/**
 * Builds the Fastify app without listening, so tests can boot it in-process.
 * Repositories default to Prisma when DATABASE_URL is set, otherwise the
 * in-memory implementation; tests may inject their own repositories.
 */
export async function buildApp(env: Env = loadEnv(), repos?: Repositories): Promise<FastifyInstance> {
  const app = Fastify({ logger: true });
  const repositories = repos ?? (await createRepositories(env));

  // Demo-friendly CORS. Restrict origins before production deployment.
  await app.register(cors, { origin: true });

  registerAuth(app, env);

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply.code(400).send({
        error: "VALIDATION_ERROR",
        message: "Request validation failed",
        issues: error.issues,
      });
    }
    app.log.error(error);
    return reply.code(500).send({ error: "INTERNAL_ERROR", message: "Unexpected error" });
  });

  app.register(
    async (api) => {
      registerHealthRoutes(api, repositories.kind);
      registerAuthRoutes(api, env, repositories);
      registerCoreRoutes(api, repositories);
      registerLessonRoutes(api, repositories);
      registerLessonSessionRoutes(api, repositories);
    },
    { prefix: "/api" },
  );

  return app;
}
