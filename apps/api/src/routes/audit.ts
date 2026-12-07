import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireAuth, requireRoles } from "../plugins/auth";
import type { Repositories } from "../repositories/types";
import { audit } from "../services/audit";
import { verifyAuditChain, type AuditChainRow } from "../services/audit-chain";

/**
 * Stage 11 — tamper-evident audit export and verification.
 *
 * GET /audit/export returns the hash-chained log (JSON or CSV) so an RTO
 * officer or auditor can verify it offline: recompute each entry hash from
 * its fields and the previous hash. GET /audit/verify recomputes the whole
 * chain server-side and reports the first broken link, if any. Rows written
 * before Stage 11 have no chain fields and are reported as unverifiable
 * (not silently skipped).
 * OWNER-only: the log contains cross-branch activity.
 */
export function registerAuditRoutes(app: FastifyInstance, env: unknown, repos: Repositories): void {
  void env;

  const ExportQuerySchema = z.object({
    format: z.enum(["json", "csv"]).optional().default("json"),
    limit: z.coerce.number().int().min(1).max(10000).optional().default(1000),
  });

  app.get("/audit/export", { preHandler: [requireAuth, requireRoles("OWNER")] }, async (request, reply) => {
    const query = ExportQuerySchema.parse(request.query);
    const rows = await repos.auditLogs.listAll();
    const selected = rows.slice(-query.limit);
    await audit(repos, request, "AUDIT_EXPORT_GENERATED", "AuditLog", null, { count: selected.length, format: query.format });
    if (query.format === "csv") {
      const header = "id,createdAt,userId,action,entityType,entityId,prevHash,entryHash,metadata";
      const escape = (value: string | null): string => {
        if (value === null) return "";
        return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
      };
      const lines = selected.map((row) =>
        [
          row.id,
          row.createdAt,
          row.userId,
          row.action,
          row.entityType,
          row.entityId,
          row.prevHash,
          row.entryHash,
          row.metadata ? JSON.stringify(row.metadata) : "",
        ]
          .map((value) => escape(value === null ? null : String(value)))
          .join(","),
      );
      await reply.type("text/csv").send([header, ...lines].join("\n"));
      return;
    }
    return { auditLogs: selected };
  });

  app.get("/audit/verify", { preHandler: [requireAuth, requireRoles("OWNER")] }, async (request, reply) => {
    const rows = await repos.auditLogs.listAll();
    const chainRows: AuditChainRow[] = rows.map((row) => ({
      id: row.id,
      prevHash: row.prevHash ?? "GENESIS",
      prevHashStored: row.prevHash,
      entryHash: row.entryHash,
      createdAt: row.createdAt,
      userId: row.userId,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      metadata: row.metadata,
    }));
    const result = verifyAuditChain(chainRows);
    const unverifiable = rows.filter((row) => row.entryHash === null).length;
    await audit(repos, request, "AUDIT_CHAIN_VERIFIED", "AuditLog", null, {
      ok: result.ok,
      checked: result.checked,
      brokenIndex: result.brokenIndex,
      unverifiable,
    });
    return { ...result, total: rows.length, unverifiable, brokenId: result.brokenIndex >= 0 ? rows[result.brokenIndex]!.id : null };
  });
}
