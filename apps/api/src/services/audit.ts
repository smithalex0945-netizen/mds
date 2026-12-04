import type { FastifyRequest } from "fastify";
import type { Repositories } from "../repositories/types";

let auditFailureCount = 0;

/** Number of audit writes that failed after retry (observability/tests). */
export function getAuditFailureCount(): number {
  return auditFailureCount;
}

/**
 * Writes an audit record with one retry. Audit failures must never break
 * the request path, but they are never silent: failures escalate to an
 * error log with the action/request id and increment a failure counter
 * that monitoring can alert on.
 */
export async function audit(
  repos: Repositories,
  request: FastifyRequest,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata?: Record<string, unknown>,
): Promise<void> {
  const input = {
    userId: request.user?.id ?? null,
    action,
    entityType,
    entityId: entityId ?? null,
    metadata: { requestId: request.id, ...(metadata ?? {}) },
  };
  try {
    await repos.auditLogs.create(input);
  } catch (firstError) {
    try {
      await repos.auditLogs.create(input);
    } catch (error) {
      auditFailureCount += 1;
      request.log.error(
        { err: error, firstErr: firstError, action, auditFailureCount },
        "audit log write failed after retry",
      );
    }
  }
}
