import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { UserRole } from "@mds/shared";
import { verifyAccessToken } from "../auth/tokens";
import type { Env } from "../config/env";

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  branchId: string | null;
}

declare module "fastify" {
  interface FastifyRequest {
    user?: AuthUser;
  }
}

/**
 * Verifies `Authorization: Bearer <JWT>` on every request when present and
 * populates `request.user`. Route-level guards decide whether auth is
 * required; public routes (health, login, refresh) stay reachable.
 */
export function registerAuth(app: FastifyInstance, env: Env): void {
  app.decorateRequest("user", undefined);

  app.addHook("onRequest", async (request: FastifyRequest) => {
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) return;
    const claims = verifyAccessToken(header.slice("Bearer ".length), env.jwtSecret);
    if (claims) {
      request.user = {
        id: claims.sub,
        email: claims.email,
        role: claims.role,
        branchId: claims.branchId,
      };
    }
  });
}

export async function requireAuth(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) {
    await reply.code(401).send({ error: "UNAUTHORIZED", message: "Authentication required" });
  }
}

/** RBAC guard: 401 when unauthenticated, 403 when the role is not allowed. */
export function requireRoles(...roles: UserRole[]) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    if (!request.user) {
      await reply.code(401).send({ error: "UNAUTHORIZED", message: "Authentication required" });
      return;
    }
    if (!roles.includes(request.user.role)) {
      await reply.code(403).send({ error: "FORBIDDEN", message: "Insufficient role" });
    }
  };
}

/**
 * Branch scoping: OWNER may act across branches; branch-bound roles may act
 * only within their own branch. Users without a branchId (other than OWNER)
 * are treated as unscoped only for reads handled by routes.
 */
export function canAccessBranch(user: AuthUser, branchId: string): boolean {
  if (user.role === "OWNER") return true;
  return user.branchId === branchId;
}

export async function forbidBranch(reply: FastifyReply): Promise<void> {
  await reply.code(403).send({ error: "FORBIDDEN", message: "Branch access denied" });
}
