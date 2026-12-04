import type { FastifyInstance } from "fastify";
import type { Env } from "../config/env";

export function registerHealthRoutes(app: FastifyInstance, env: Env): void {
  app.get("/health", async () => ({
    status: "ok",
    service: "mds-api",
    mode: env.DEMO_AUTH ? "demo" : "configured",
    timestamp: new Date().toISOString(),
  }));
}
