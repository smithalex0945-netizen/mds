import { buildApp } from "./app";
import { loadEnv } from "./config/env";

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await buildApp(env);
  await app.listen({ port: env.API_PORT, host: env.API_HOST });
}

void bootstrap();
