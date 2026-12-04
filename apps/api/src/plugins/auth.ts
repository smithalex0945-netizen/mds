import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { UserRole } from "@mds/shared";
import { verifyAccessToken } from "../auth/tokens";
import type { Env } from "../config/env";
import type { Repositories } from "../repositories/types";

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
 * Verifies `Authorization: Bearer <JWT>` when present and populates
 * `request.user` from the *current* user record, so deactivation, role
 * changes, branch moves, and password changes (tokenVersion bump) take
 * effect immediately instead of at access-token expiry.
 */
export function registerAuth(app: FastifyInstance, env: Env, repos: Repositories): void {
  app.decorateRequest("user", undefined);

  app.addHook("onRequest", async (request: FastifyRequest) => {
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) return;
    const claims = verifyAccessToken(header.slice("Bearer ".length), env.jwtSecret, env.jwt);
    if (!claims) return;
    const user = await repos.users.findById(claims.sub);
    if (!user || !user.isActive || user.tokenVersion !== claims.tv) return;
    request.user = {
      id: user.id,
      email: user.email ?? claims.email,
      role: user.role,
      branchId: user.branchId,
    };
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
 * only within their own branch. Non-owners without a branchId get no access.
 */
export function canAccessBranch(user: AuthUser, branchId: string): boolean {
  if (user.role === "OWNER") return true;
  return user.branchId !== null && user.branchId === branchId;
}

export async function forbidBranch(reply: FastifyReply): Promise<void> {
  await reply.code(403).send({ error: "FORBIDDEN", message: "Branch access denied" });
}

/**
 * Resolves the branch filter for a list read: owners may filter freely,
 * non-owners are forced to their token branch (403 on mismatch or when the
 * token carries no branch). Returns undefined for an unfiltered owner read.
 */
export async function scopedBranchId(
  request: FastifyRequest,
  reply: FastifyReply,
  requested?: string,
): Promise<string | undefined | null> {
  const user = request.user!;
  if (user.role === "OWNER") return requested;
  if (!user.branchId) {
    await forbidBranch(reply);
    return null;
  }
  if (requested && requested !== user.branchId) {
    await forbidBranch(reply);
    return null;
  }
  return user.branchId;
}
