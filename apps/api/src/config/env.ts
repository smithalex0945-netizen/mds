import { z } from "zod";

const DEV_JWT_SECRET = "dev-only-jwt-secret-do-not-use-in-production";

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  // Required in production. A dev-only fallback is used outside production so
  // local development and tests can boot without secrets management.
  JWT_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  // When set, Prisma repositories are used. When unset, in-memory repositories
  // back the API (local development and tests only).
  DATABASE_URL: z.string().optional(),
  // Seeds clearly-marked demo users/data into in-memory repositories.
  // Ignored in production.
  SEED_DEMO_USERS: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
});

export type Env = z.infer<typeof EnvSchema> & { jwtSecret: string };

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.parse(source);
  if (parsed.NODE_ENV === "production" && !parsed.JWT_SECRET) {
    throw new Error("JWT_SECRET must be set in production");
  }
  return { ...parsed, jwtSecret: parsed.JWT_SECRET ?? DEV_JWT_SECRET };
}
