import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { UserRole } from "@mds/shared";
import type { Env } from "../config/env";

export interface AuthUser {
  email?: string;
  role: UserRole;
}

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

const DEMO_ROLES: UserRole[] = [
  "OWNER",
  "BRANCH_MANAGER",
  "FRONT_DESK",
  "INSTRUCTOR",
  "STUDENT",
];

function isUserRole(value: string): value is UserRole {
  return (DEMO_ROLES as string[]).includes(value);
}

/**
 * Demo-mode auth structure.
 *
 * Production must replace this with verified credentials/OTP plus signed
 * JWTs. In demo mode (DEMO_AUTH=true) an `x-demo-role` header is parsed into
 * `request.user` so RBAC hooks can be exercised before real auth exists.
 * Demo endpoints stay open, matching the previous foundation behaviour.
 */
export function registerAuth(app: FastifyInstance, env: Env): void {
  app.decorateRequest("user", undefined);

  app.addHook("onRequest", async (request: FastifyRequest) => {
    if (!env.DEMO_AUTH) return;
    const roleHeader = request.headers["x-demo-role"];
    if (typeof roleHeader === "string" && isUserRole(roleHeader)) {
      request.user = { role: roleHeader };
    }
  });
}

/**
 * RBAC preHandler factory for protected routes. Not applied to the demo
 * vertical-slice endpoints yet; apply it per-route when real JWT auth lands.
 */
export function requireRoles(...roles: UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.user || !roles.includes(request.user.role)) {
      await reply.code(403).send({ error: "FORBIDDEN", message: "Insufficient role" });
    }
  };
}
