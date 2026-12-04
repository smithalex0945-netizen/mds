import type { FastifyInstance } from "fastify";
import { DemoLoginSchema } from "@mds/shared";

/**
 * Demo login stub. This is not production authentication and must be replaced
 * with password/OTP verification plus signed JWTs before any real deployment.
 */
export function registerAuthRoutes(app: FastifyInstance): void {
  app.post("/auth/demo-login", async (request) => {
    const payload = DemoLoginSchema.parse(request.body);
    return {
      demo: true,
      token: "demo-token-not-for-production",
      user: { email: payload.email, role: payload.role },
      warning: "Demo auth only. Replace with verified JWT authentication before production.",
    };
  });
}
