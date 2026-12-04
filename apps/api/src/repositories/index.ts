import type { Env } from "../config/env";
import { createMemoryRepositories } from "./memory";
import { createPrismaRepositories } from "./prisma";
import type { Repositories } from "./types";

export * from "./types";

/**
 * Production path: Prisma repositories when DATABASE_URL is configured.
 * Local development/tests: in-memory repositories, with demo seed data only
 * when SEED_DEMO_USERS=true outside production.
 */
export async function createRepositories(env: Env): Promise<Repositories> {
  if (env.DATABASE_URL) {
    return createPrismaRepositories();
  }
  return createMemoryRepositories({
    seedDemo: env.SEED_DEMO_USERS && env.NODE_ENV !== "production",
  });
}
