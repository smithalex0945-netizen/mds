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

/**
 * Stage 11 — privacy retention: purges expired/used password-reset tokens
 * so reset links cannot accumulate in the database. Runs on the same
 * single-instance interval as the GPS retention job.
 */
export async function runPrivacyRetentionOnce(
  repos: Repositories,
  env: Env,
  log: RetentionLogger,
): Promise<number> {
  try {
    const deleted = await repos.passwordResetTokens.deleteExpired();
    if (deleted > 0) {
      await repos.auditLogs.create({
        userId: null,
        action: "PASSWORD_RESET_TOKENS_PURGED",
        entityType: "PasswordResetToken",
        entityId: null,
        metadata: { deleted },
      });
      log.info({ deleted }, "password-reset token purge completed");
    }
    return deleted;
  } catch (error) {
    log.error({ err: error }, "password-reset token purge failed");
    throw error;
  }
}
