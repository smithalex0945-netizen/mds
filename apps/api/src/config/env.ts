import { z } from "zod";

const DEV_JWT_SECRET = "mds-dev-only-secret-change-before-production";

const DEFAULT_DEV_CORS_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:8081",
  "http://127.0.0.1:8081",
];

const booleanFromString = z
  .string()
  .default("false")
  .transform((value) => value === "true");

const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  API_HOST: z.string().min(1).default("0.0.0.0"),
  API_PORT: z.coerce.number().int().positive().default(4000),
  // Set true only behind a trusted reverse proxy/load balancer so request.ip
  // (used for rate limiting) reflects the real client.
  TRUST_PROXY: booleanFromString,
  // Required in production (minimum 32 chars). A dev-only fallback is used
  // outside production so local development and tests can boot without
  // secrets management.
  JWT_SECRET: z.string().optional(),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(30),
  JWT_ISSUER: z.string().min(1).default("mds-api"),
  JWT_AUDIENCE: z.string().min(1).default("mds-clients"),
  JWT_KEY_ID: z.string().min(1).default("v1"),
  // Web refresh-cookie SameSite mode. Use "none" only for cross-site
  // dashboard/API deployments (requires HTTPS); "lax" suits same-site.
  REFRESH_COOKIE_SAMESITE: z.enum(["lax", "strict", "none"]).default("lax"),
  // Reject plain-HTTP API requests. Defaults on in production; only disable
  // behind a TLS-terminating proxy that rewrites the scheme correctly.
  REQUIRE_HTTPS: z
    .string()
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  // When set, Prisma repositories are used. When unset, in-memory repositories
  // back the API (local development and tests only). Required in production.
  DATABASE_URL: z.string().min(1).optional(),
  // Comma-separated browser origins allowed by CORS. Native mobile requests
  // usually have no Origin header and are not CORS-gated. Required in
  // production; localhost dashboard/Expo origins are the dev default.
  CORS_ORIGINS: z.string().optional(),
  // Request body ceiling. GPS batches are capped at 1000 points by schema;
  // 1 MiB leaves ample headroom while bounding abuse.
  BODY_LIMIT_BYTES: z.coerce.number().int().min(1024).max(10 * 1024 * 1024).default(1024 * 1024),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(20),
  AUTH_ACCOUNT_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
  GPS_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(120),
  GLOBAL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(600),
  SESSION_START_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(10),
  // Client-recorded lesson start times may differ from server time by at
  // most this many seconds; window/lock/expiry checks always use server time.
  CHECK_IN_CLOCK_SKEW_SECONDS: z.coerce.number().int().min(0).max(3600).default(300),
  // GPS acceptance window tolerance for phone clock skew around a session.
  GPS_CLOCK_SKEW_MINUTES: z.coerce.number().int().min(0).max(120).default(15),
  // Hard cap on stored GPS points per session; bounds summarisation cost.
  GPS_MAX_POINTS_PER_SESSION: z.coerce.number().int().positive().max(100_000).default(5000),
  // Raw GPS retention window used by the in-process deletion job.
  GPS_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
  // In-process GPS retention scheduler. Single-instance only: run one API
  // instance with this enabled, or move the job to a scheduler/queue.
  GPS_RETENTION_JOB_ENABLED: z
    .string()
    .default("true")
    .transform((value) => value === "true"),
  GPS_RETENTION_JOB_INTERVAL_MS: z.coerce.number().int().min(1000).default(24 * 60 * 60 * 1000),
  // Stage 11 — OWNER MFA (TOTP) + password reset.
  // MFA_ENCRYPTION_KEY: base64-encoded 32-byte AES key for TOTP secrets.
  // Required in production; without it the dev fallback derives the key
  // from JWT_SECRET (acceptable for local dev, not for key rotation).
  MFA_ENCRYPTION_KEY: z.string().optional(),
  MFA_CHALLENGE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  PASSWORD_RESET_TOKEN_TTL_MINUTES: z.coerce.number().int().positive().default(60),
  // Seeds clearly-marked demo users/data into in-memory repositories.
  // Refused in production.
  SEED_DEMO_USERS: booleanFromString,
});

export type Env = z.infer<typeof EnvSchema> & {
  jwtSecret: string;
  corsOrigins: string[];
  requireHttps: boolean;
  jwt: { issuer: string; audience: string; keyId: string };
};

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = EnvSchema.parse(source);
  const corsOrigins = (parsed.CORS_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  // A non-production process must never point at a remote database: the dev
  // JWT fallback and demo seeding are only safe against local data.
  if (parsed.NODE_ENV !== "production" && parsed.DATABASE_URL) {
    let hostname = "";
    try {
      hostname = new URL(parsed.DATABASE_URL).hostname.toLowerCase();
    } catch {
      throw new Error("DATABASE_URL is not a valid URL");
    }
    const localHosts = new Set(["localhost", "127.0.0.1", "::1", "host.docker.internal", "postgres", "db"]);
    if (!localHosts.has(hostname)) {
      throw new Error(
        "DATABASE_URL points to a non-local host while NODE_ENV is not production; set NODE_ENV=production with production secrets, or use a local database for development",
      );
    }
  }

  if (parsed.NODE_ENV === "production") {
    if (!parsed.JWT_SECRET || parsed.JWT_SECRET.length < 32) {
      throw new Error("JWT_SECRET must be set to at least 32 characters in production");
    }
    if (!parsed.DATABASE_URL) {
      throw new Error("DATABASE_URL must be set in production (in-memory repositories are dev/test only)");
    }
    if (corsOrigins.length === 0) {
      throw new Error("CORS_ORIGINS must list the dashboard origin(s) in production");
    }
    if (corsOrigins.some((origin) => !origin.startsWith("https://"))) {
      throw new Error("CORS_ORIGINS must use https:// origins in production");
    }
    if (parsed.REQUIRE_HTTPS === false) {
      throw new Error("REQUIRE_HTTPS must not be false in production");
    }
    if (parsed.REFRESH_COOKIE_SAMESITE === "none" && corsOrigins.some((origin) => !origin.startsWith("https://"))) {
      throw new Error("SameSite=None refresh cookies require https:// CORS origins");
    }
    if (parsed.SEED_DEMO_USERS) {
      throw new Error("SEED_DEMO_USERS must not be true in production");
    }
    if (!parsed.MFA_ENCRYPTION_KEY) {
      throw new Error("MFA_ENCRYPTION_KEY must be set in production (32 random bytes, base64-encoded)");
    }
  }

  return {
    ...parsed,
    jwtSecret: parsed.JWT_SECRET ?? DEV_JWT_SECRET,
    corsOrigins: corsOrigins.length > 0 ? corsOrigins : DEFAULT_DEV_CORS_ORIGINS,
    requireHttps: parsed.REQUIRE_HTTPS ?? parsed.NODE_ENV === "production",
    jwt: { issuer: parsed.JWT_ISSUER, audience: parsed.JWT_AUDIENCE, keyId: parsed.JWT_KEY_ID },
  };
}
