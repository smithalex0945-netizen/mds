import type { FastifyInstance } from "fastify";
import type { Env } from "../config/env";
import type { Repositories } from "../repositories/types";

const READY_TIMEOUT_MS = 2_000;

export function registerHealthRoutes(app: FastifyInstance, repositories: Repositories, env: Env): void {
  // Liveness: the process is up. Never touches the database.
  app.get("/health", async () => ({
    status: "ok",
    service: "mds-api",
    environment: env.NODE_ENV,
    repositories: repositories.kind,
    uptimeSeconds: Math.round(process.uptime()),
    timestamp: new Date().toISOString(),
  }));

  // Readiness: dependencies answer. Load balancers / deploy checks should
  // use this; a 503 here means "do not send traffic yet".
  app.get("/ready", async (_request, reply) => {
    const started = Date.now();
    try {
      const check = await Promise.race([
        repositories.healthCheck(),
        new Promise<never>((_resolve, reject) =>
          setTimeout(() => reject(new Error("readiness check timed out")), READY_TIMEOUT_MS),
        ),
      ]);
      const body = {
        status: check.ok ? "ready" : "not_ready",
        service: "mds-api",
        repositories: repositories.kind,
        database: check.detail,
        latencyMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      };
      return reply.code(check.ok ? 200 : 503).send(body);
    } catch (error) {
      return reply.code(503).send({
        status: "not_ready",
        service: "mds-api",
        repositories: repositories.kind,
        database: error instanceof Error ? error.message : "readiness check failed",
        latencyMs: Date.now() - started,
        timestamp: new Date().toISOString(),
      });
    }
  });
}
