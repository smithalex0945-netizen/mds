import cors from "@fastify/cors";
import Fastify, { type FastifyInstance } from "fastify";
import { ZodError } from "zod";
import { loadEnv, type Env } from "./config/env";
import { registerAuth } from "./plugins/auth";
import { registerAuthRoutes } from "./routes/auth";
import { registerCatalogRoutes } from "./routes/catalog";
import { registerHealthRoutes } from "./routes/health";
import { registerLessonSessionRoutes } from "./routes/lesson-sessions";

/**
 * Builds the Fastify app without listening, so tests and smoke checks can
 * boot it in-process. All routes live under the /api prefix, matching the
 * previous foundation's endpoint paths.
 */
export async function buildApp(env: Env = loadEnv()): Promise<FastifyInstance> {
  const app = Fastify({ logger: true });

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
      registerHealthRoutes(api, env);
      registerAuthRoutes(api);
      registerCatalogRoutes(api);
      registerLessonSessionRoutes(api);
    },
    { prefix: "/api" },
  );

  return app;
}
