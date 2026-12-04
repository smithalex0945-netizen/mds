import type { FastifyInstance } from "fastify";
import type { Env } from "../config/env";
import type { Repositories } from "../repositories/types";

const READY_TIMEOUT_MS = 2_000;

export function registerHealthRoutes(app: FastifyInstance, repositories: Repositories, _env: Env): void {
  // Liveness: the process is up. Never touches the database and discloses
  // nothing beyond up/down.
  app.get("/health", async () => ({ status: "ok" }));

  // Readiness: dependencies answer. Load balancers / deploy checks should
  // use this; a 503 here means "do not send traffic yet". Internal detail
  // (repository kind, DB errors) stays in server logs, not the response.
  app.get("/ready", async (request, reply) => {
    const started = Date.now();
    try {
      const check = await Promise.race([
        repositories.healthCheck(),
        new Promise<never>((_resolve, reject) =>
          setTimeout(() => reject(new Error("readiness check timed out")), READY_TIMEOUT_MS),
        ),
      ]);
      if (!check.ok) request.log.warn({ detail: check.detail }, "readiness check failed");
      return reply.code(check.ok ? 200 : 503).send({
        status: check.ok ? "ready" : "not_ready",
        latencyMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      });
    } catch (error) {
      request.log.warn({ err: error }, "readiness check failed");
      return reply.code(503).send({
        status: "not_ready",
        latencyMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      });
    }
  });
}
