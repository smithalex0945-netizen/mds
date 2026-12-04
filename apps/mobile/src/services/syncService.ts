import type { EndLessonSessionPayload, GpsPointInput } from "@mds/shared";
import { ApiError, api, errorMessage, isNetworkError } from "../api/client";
import type { GpsUploadResult, LessonSession } from "../api/types";
import { nextRetryDelayMs } from "../lib/sampling";
import { offlineQueue } from "./offlineQueue";

export interface FlushResult {
  uploadedCount: number;
  pendingCount: number;
  error?: string;
  lastUpload?: GpsUploadResult;
}

export interface EndSubmitResult {
  session?: LessonSession;
  queued: boolean;
  pendingCount: number;
  error?: string;
}

const BATCH_SIZE = 200;

function toGpsInput(point: GpsPointInput): GpsPointInput {
  const input: GpsPointInput = {
    seq: point.seq,
    timestamp: point.timestamp,
    latitude: point.latitude,
    longitude: point.longitude,
  };
  if (point.accuracyMeters !== undefined) input.accuracyMeters = point.accuracyMeters;
  if (point.speedMps !== undefined) input.speedMps = point.speedMps;
  if (point.headingDegrees !== undefined) input.headingDegrees = point.headingDegrees;
  if (point.batteryLevel !== undefined) input.batteryLevel = point.batteryLevel;
  if (point.isMock !== undefined) input.isMock = point.isMock;
  return input;
}

/**
 * Uploads queued GPS batches and lesson-end requests. GPS always flushes
 * before an end request is sent, because the API accepts points only for
 * active sessions. Failures stay in SQLite with attempt counts and backoff.
 */
export class LessonSyncService {
  private inFlight = new Map<string, Promise<FlushResult>>();
  private nextAttemptAt = new Map<string, number>();

  async flushSession(sessionId: string, options: { force?: boolean } = {}): Promise<FlushResult> {
    const existing = this.inFlight.get(sessionId);
    if (existing) return existing;

    const run = this.flushSessionInternal(sessionId, options.force ?? false);
    this.inFlight.set(sessionId, run);
    try {
      return await run;
    } finally {
      this.inFlight.delete(sessionId);
    }
  }

  private async flushSessionInternal(sessionId: string, force: boolean): Promise<FlushResult> {
    const nextAttempt = this.nextAttemptAt.get(sessionId) ?? 0;
    if (!force && Date.now() < nextAttempt) {
      return { uploadedCount: 0, pendingCount: await offlineQueue.countPending(sessionId) };
    }

    let uploadedCount = 0;
    let lastUpload: GpsUploadResult | undefined;
    try {
      for (;;) {
        const batch = await offlineQueue.pending(sessionId, BATCH_SIZE);
        if (batch.length === 0) break;
        const seqs = batch.map((point) => point.seq);
        try {
          lastUpload = await api.uploadGpsPoints(sessionId, batch.map(toGpsInput));
        } catch (error) {
          await offlineQueue.recordUploadFailure(sessionId, seqs, errorMessage(error));
          throw error;
        }
        await offlineQueue.markUploaded(sessionId, seqs);
        uploadedCount += batch.length;
      }
      this.nextAttemptAt.delete(sessionId);
      return { uploadedCount, pendingCount: 0, lastUpload };
    } catch (error) {
      const pending = await offlineQueue.pending(sessionId, 1);
      const attempts = pending[0]?.attempts ?? 1;
      this.nextAttemptAt.set(sessionId, Date.now() + nextRetryDelayMs(attempts));
      return {
        uploadedCount,
        pendingCount: await offlineQueue.countPending(sessionId),
        error: errorMessage(error),
        lastUpload,
      };
    }
  }

  async submitEnd(payload: EndLessonSessionPayload): Promise<EndSubmitResult> {
    await offlineQueue.savePendingEnd(payload);

    const flush = await this.flushSession(payload.sessionId, { force: true });
    if (flush.pendingCount > 0) {
      const error = flush.error ?? "GPS points are still waiting to upload";
      await offlineQueue.recordPendingEndFailure(payload.sessionId, error);
      return { queued: true, pendingCount: flush.pendingCount, error };
    }

    try {
      const session = await api.endSession(payload);
      await offlineQueue.clearPendingEnd(payload.sessionId);
      return { session, queued: false, pendingCount: 0 };
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        try {
          const session = await api.session(payload.sessionId);
          if (session.status === "COMPLETED" || session.status === "DISPUTED") {
            await offlineQueue.clearPendingEnd(payload.sessionId);
            return { session, queued: false, pendingCount: 0 };
          }
        } catch {
          // Fall through to queued handling below.
        }
      }
      const message = errorMessage(error);
      if (error instanceof ApiError && error.status === 400) {
        await offlineQueue.clearPendingEnd(payload.sessionId);
        return { queued: false, pendingCount: await offlineQueue.countPending(payload.sessionId), error: message };
      }
      await offlineQueue.recordPendingEndFailure(payload.sessionId, message);
      const retryable = isNetworkError(error) || !(error instanceof ApiError) || error.status >= 500 || error.status === 401;
      return {
        queued: retryable,
        pendingCount: await offlineQueue.countPending(payload.sessionId),
        error: message,
      };
    }
  }

  async retryPendingEnd(sessionId: string): Promise<EndSubmitResult> {
    const pending = await offlineQueue.getPendingEnd(sessionId);
    if (!pending) return { queued: false, pendingCount: await offlineQueue.countPending(sessionId) };
    return this.submitEnd(pending.payload);
  }
}

export const syncService = new LessonSyncService();
