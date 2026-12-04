import type { Env } from "../config/env";
import type { Repositories } from "../repositories/types";

interface RetentionLogger {
  info: (obj: Record<string, unknown>, msg: string) => void;
  error: (obj: Record<string, unknown>, msg: string) => void;
}

/**
 * Deletes raw GPS points older than the retention window and records the
 * deletion in the audit log. Session summaries/trust scores are retained
 * for dispute history. Failures are logged at error level and rethrown to
 * the scheduler wrapper, which keeps the API process resilient.
 */
export async function runGpsRetentionOnce(
  repos: Repositories,
  env: Env,
  log: RetentionLogger,
): Promise<number> {
  const cutoff = new Date(Date.now() - env.GPS_RETENTION_DAYS * 24 * 60 * 60 * 1000).toISOString();
  try {
    const deleted = await repos.lessonSessions.deleteGpsPointsBefore(cutoff);
    await repos.auditLogs.create({
      userId: null,
      action: "GPS_RETENTION_DELETED",
      entityType: "GpsPoint",
      entityId: null,
      metadata: { cutoff, deleted, retentionDays: env.GPS_RETENTION_DAYS },
    });
    log.info({ cutoff, deleted }, "gps retention deletion completed");
    return deleted;
  } catch (error) {
    log.error({ err: error, cutoff }, "gps retention deletion failed");
    throw error;
  }
}
