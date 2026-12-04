import type { FastifyRequest } from "fastify";
import type { Repositories } from "../repositories/types";

/**
 * Writes an audit record. Audit failures must never break the request path,
 * so errors are swallowed after logging through Fastify's logger.
 */
export async function audit(
  repos: Repositories,
  request: FastifyRequest,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata?: Record<string, unknown>,
): Promise<void> {
  try {
    await repos.auditLogs.create({
      userId: request.user?.id ?? null,
      action,
      entityType,
      entityId: entityId ?? null,
      metadata: { requestId: request.id, ...(metadata ?? {}) },
    });
  } catch (error) {
    request.log.warn({ err: error, action }, "audit log write failed");
  }
}
