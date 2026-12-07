/**
 * Backfills the Stage 11 audit hash chain for rows written before Stage 11
 * (those have NULL prevHash/entryHash). Walks rows in createdAt order and
 * links each one to the previous entry hash.
 *
 * Run once, after `prisma migrate deploy` on a database that already holds
 * audit rows:
 *   DATABASE_URL=... npx tsx prisma/backfill-audit-chain.ts
 *
 * The script is idempotent: rows that already have an entryHash are left
 * untouched, and re-running it only fills rows still missing a hash. It
 * refuses to run when an existing chained row would be contradicted (i.e.
 * a row with an entryHash whose prevHash does not match the computed
 * predecessor) — that indicates tampering, and the operator should run
 * GET /api/audit/verify and investigate instead of rewriting history.
 */
import { PrismaClient } from "@prisma/client";
import { AUDIT_CHAIN_GENESIS, computeAuditEntryHash } from "../src/services/audit-chain";

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL must be set");
  const prisma = new PrismaClient();
  try {
    const rows = await prisma.auditLog.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
    let prevHash = AUDIT_CHAIN_GENESIS;
    let filled = 0;
    let skipped = 0;
    for (const row of rows) {
      const metadata = (row.metadata as Record<string, unknown> | null) ?? null;
      if (row.entryHash) {
        // Already chained: verify the link instead of rewriting it.
        if (row.prevHash !== prevHash) {
          throw new Error(
            `Chain break at audit_log ${row.id}: stored prevHash does not match the computed predecessor. ` +
              "Do not backfill over a broken chain — investigate first.",
          );
        }
        const expected = computeAuditEntryHash({
          prevHash,
          createdAt: row.createdAt.toISOString(),
          userId: row.userId,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          metadata,
        });
        if (expected !== row.entryHash) {
          throw new Error(
            `Chain break at audit_log ${row.id}: stored entryHash does not match the recomputed hash. ` +
              "Do not backfill over a broken chain — investigate first.",
          );
        }
        prevHash = row.entryHash;
        skipped += 1;
        continue;
      }
      const entryHash = computeAuditEntryHash({
        prevHash,
        createdAt: row.createdAt.toISOString(),
        userId: row.userId,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        metadata,
      });
      await prisma.auditLog.update({ where: { id: row.id }, data: { prevHash, entryHash } });
      prevHash = entryHash;
      filled += 1;
    }
    console.log(`Audit chain backfill complete: ${filled} rows chained, ${skipped} already chained, ${rows.length} total.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
