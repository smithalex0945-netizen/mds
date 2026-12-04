import type { FastifyInstance } from "fastify";

export function registerHealthRoutes(app: FastifyInstance, repositoryKind: "prisma" | "memory"): void {
  app.get("/health", async () => ({
    status: "ok",
    service: "mds-api",
    repositories: repositoryKind,
    timestamp: new Date().toISOString(),
  }));
}
