import { createHash } from "node:crypto";

/**
 * Stage 11 — hash-chained audit log for tamper-evident export.
 *
 * entryHash = SHA-256 over:
 *   prevHash | createdAt | userId | action | entityType | entityId | canonicalJson(metadata)
 * prevHash is the previous row's entryHash ("GENESIS" for the first row).
 * The chain is verified by recomputing every link in createdAt order; any
 * edit, deletion, or reordering after the fact breaks the next link.
 * Hashing covers the stored fields only — it proves the log was not altered
 * after writing; it does not prove a missing event was recorded.
 */

export const AUDIT_CHAIN_GENESIS = "GENESIS";

/** Deterministic JSON: object keys sorted recursively, so equal metadata hashes equally. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, val]) => `${JSON.stringify(key)}:${canonicalJson(val)}`).join(",")}}`;
}

export interface AuditChainFields {
  prevHash: string;
  createdAt: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
}

export function computeAuditEntryHash(fields: AuditChainFields): string {
  const parts = [
    fields.prevHash,
    fields.createdAt,
    fields.userId ?? "",
    fields.action,
    fields.entityType,
    fields.entityId ?? "",
    canonicalJson(fields.metadata),
  ];
  return createHash("sha256").update(parts.join("\n"), "utf8").digest("hex");
}

export interface AuditChainRow extends AuditChainFields {
  id: string;
  entryHash: string | null;
  prevHashStored: string | null;
}

/** Recomputes the chain over rows in stored order. Returns the first broken index, or -1 when intact. */
export function verifyAuditChain(rows: AuditChainRow[]): { ok: boolean; checked: number; brokenIndex: number } {
  let prevHash = AUDIT_CHAIN_GENESIS;
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]!;
    if (row.prevHashStored !== prevHash) return { ok: false, checked: i + 1, brokenIndex: i };
    if (row.entryHash === null) return { ok: false, checked: i + 1, brokenIndex: i };
    const expected = computeAuditEntryHash({
      prevHash,
      createdAt: row.createdAt,
      userId: row.userId,
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      metadata: row.metadata,
    });
    if (expected !== row.entryHash) return { ok: false, checked: i + 1, brokenIndex: i };
    prevHash = row.entryHash;
  }
  return { ok: true, checked: rows.length, brokenIndex: -1 };
}
