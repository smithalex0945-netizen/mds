import { z } from "zod";

const EnvSchema = z.object({
  API_PORT: z.coerce.number().int().positive().default(4000),
  DEMO_AUTH: z
    .string()
    .default("false")
    .transform((value) => value === "true"),
  // Required before production JWT auth is wired. Never commit a real value.
  JWT_SECRET: z.string().optional(),
  // Required once Prisma repositories replace the demo/in-memory slice.
  DATABASE_URL: z.string().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return EnvSchema.parse(source);
}
