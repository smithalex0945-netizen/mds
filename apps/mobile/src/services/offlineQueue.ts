import type { EndLessonSessionPayload, GpsPointInput } from "@mds/shared";
import type { CompletedLessonSummary, EnrichedLesson, LessonSession } from "../api/types";
import { getDatabase } from "./database";

export type RawGpsPoint = Omit<GpsPointInput, "seq">;

export interface QueuedGpsPoint extends GpsPointInput {
  sessionId: string;
  uploaded: boolean;
  attempts: number;
  lastError: string | null;
}

export type ActiveLessonPhase = "tracking" | "paused" | "ending" | "pending_end";

export interface ActiveLessonSnapshot {
  ownerUserId?: string;
  lesson: EnrichedLesson;
  session: LessonSession;
  phase: ActiveLessonPhase;
  updatedAt: string;
}

export interface PendingEndRequest {
  payload: EndLessonSessionPayload;
  attempts: number;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

interface GpsPointRow {
  session_id: string;
  seq: number;
  timestamp: string;
  latitude: number;
  longitude: number;
  accuracy_meters: number | null;
  speed_mps: number | null;
  heading_degrees: number | null;
  battery_level: number | null;
  is_mock: number | null;
  uploaded: number;
  attempts: number;
  last_error: string | null;
}

interface PendingEndRow {
  payload_json: string;
  attempts: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

const ACTIVE_LESSON_KEY = "active_lesson";
const LAST_SUMMARY_KEY = "last_lesson_summary";

function nowIso(): string {
  return new Date().toISOString();
}

function fingerprint(point: RawGpsPoint): string {
  return [
    Date.parse(point.timestamp),
    point.latitude.toFixed(7),
    point.longitude.toFixed(7),
    point.accuracyMeters ?? "",
    point.speedMps ?? "",
    point.headingDegrees ?? "",
  ].join("|");
}

function rowToPoint(row: GpsPointRow): QueuedGpsPoint {
  const point: QueuedGpsPoint = {
    sessionId: row.session_id,
    seq: row.seq,
    timestamp: row.timestamp,
    latitude: row.latitude,
    longitude: row.longitude,
    uploaded: row.uploaded === 1,
    attempts: row.attempts,
    lastError: row.last_error,
  };
  if (row.accuracy_meters !== null) point.accuracyMeters = row.accuracy_meters;
  if (row.speed_mps !== null) point.speedMps = row.speed_mps;
  if (row.heading_degrees !== null) point.headingDegrees = row.heading_degrees;
  if (row.battery_level !== null) point.batteryLevel = row.battery_level;
  if (row.is_mock !== null) point.isMock = row.is_mock === 1;
  return point;
}

export interface OfflineQueue {
  beginSession(snapshot: ActiveLessonSnapshot, initialNextSeq?: number): Promise<void>;
  getActiveSession(): Promise<ActiveLessonSnapshot | null>;
  updateActiveSession(snapshot: ActiveLessonSnapshot): Promise<void>;
  clearActiveSession(sessionId: string): Promise<void>;
  enqueue(sessionId: string, point: RawGpsPoint): Promise<{ point: QueuedGpsPoint; inserted: boolean }>;
  pending(sessionId: string, limit?: number): Promise<QueuedGpsPoint[]>;
  pointsForSession(sessionId: string): Promise<QueuedGpsPoint[]>;
  markUploaded(sessionId: string, seqs: number[]): Promise<void>;
  recordUploadFailure(sessionId: string, seqs: number[], error: string): Promise<void>;
  countPending(sessionId: string): Promise<number>;
  savePendingEnd(payload: EndLessonSessionPayload): Promise<void>;
  getPendingEnd(sessionId: string): Promise<PendingEndRequest | null>;
  listPendingEnds(): Promise<PendingEndRequest[]>;
  recordPendingEndFailure(sessionId: string, error: string): Promise<void>;
  clearPendingEnd(sessionId: string): Promise<void>;
  saveLastSummary(summary: CompletedLessonSummary): Promise<void>;
  getLastSummary(): Promise<CompletedLessonSummary | null>;
  clearLastSummary(): Promise<void>;
  clearSessionData(sessionId: string): Promise<void>;
}

/**
 * SQLite-backed lesson queue. GPS points, sequence counters, the active
 * lesson snapshot, and pending end requests survive app restarts and phone
 * reboots; the background location task reads the active session from here
 * instead of relying on in-memory state.
 */
export class SqliteOfflineQueue implements OfflineQueue {
  async beginSession(snapshot: ActiveLessonSnapshot, initialNextSeq = 0): Promise<void> {
    const db = await getDatabase();
    await db.withExclusiveTransactionAsync(async (txn) => {
      const existing = await txn.getFirstAsync<{ next_seq: number }>(
        "SELECT next_seq FROM session_state WHERE session_id = ?",
        snapshot.session.id,
      );
      const nextSeq = Math.max(existing?.next_seq ?? 0, initialNextSeq);
      await txn.runAsync(
        `INSERT INTO session_state (session_id, lesson_id, next_seq, started_at, is_active, updated_at)
         VALUES (?, ?, ?, ?, 1, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           lesson_id = excluded.lesson_id,
           next_seq = excluded.next_seq,
           started_at = excluded.started_at,
           is_active = 1,
           updated_at = excluded.updated_at`,
        snapshot.session.id,
        snapshot.lesson.id,
        nextSeq,
        snapshot.session.startedAt,
        nowIso(),
      );
      await txn.runAsync(
        `INSERT INTO app_state (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        ACTIVE_LESSON_KEY,
        JSON.stringify(snapshot),
        nowIso(),
      );
    });
  }

  async getActiveSession(): Promise<ActiveLessonSnapshot | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_state WHERE key = ?", ACTIVE_LESSON_KEY);
    if (!row) return null;
    try {
      const parsed = JSON.parse(row.value) as ActiveLessonSnapshot;
      return parsed.session?.id && parsed.lesson?.id ? parsed : null;
    } catch {
      return null;
    }
  }

  async updateActiveSession(snapshot: ActiveLessonSnapshot): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO app_state (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      ACTIVE_LESSON_KEY,
      JSON.stringify({ ...snapshot, updatedAt: nowIso() }),
      nowIso(),
    );
  }

  async clearActiveSession(sessionId: string): Promise<void> {
    const db = await getDatabase();
    const active = await this.getActiveSession();
    await db.withExclusiveTransactionAsync(async (txn) => {
      if (active?.session.id === sessionId) {
        await txn.runAsync("DELETE FROM app_state WHERE key = ?", ACTIVE_LESSON_KEY);
      }
      await txn.runAsync("UPDATE session_state SET is_active = 0, updated_at = ? WHERE session_id = ?", nowIso(), sessionId);
    });
  }

  async enqueue(sessionId: string, point: RawGpsPoint): Promise<{ point: QueuedGpsPoint; inserted: boolean }> {
    const db = await getDatabase();
    let result: { point: QueuedGpsPoint; inserted: boolean } | undefined;
    await db.withExclusiveTransactionAsync(async (txn) => {
      const state = await txn.getFirstAsync<{ next_seq: number; is_active: number }>(
        "SELECT next_seq, is_active FROM session_state WHERE session_id = ?",
        sessionId,
      );
      if (!state || state.is_active !== 1) {
        throw new Error("GPS point received without an active lesson session");
      }
      const fp = fingerprint(point);
      const existing = await txn.getFirstAsync<GpsPointRow>(
        "SELECT * FROM gps_points WHERE session_id = ? AND fingerprint = ?",
        sessionId,
        fp,
      );
      if (existing) {
        result = { point: rowToPoint(existing), inserted: false };
        return;
      }
      const seq = state.next_seq;
      await txn.runAsync(
        `INSERT INTO gps_points (
          session_id, seq, timestamp, timestamp_ms, latitude, longitude,
          accuracy_meters, speed_mps, heading_degrees, battery_level, is_mock,
          fingerprint, uploaded, attempts, last_error, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, NULL, ?)`,
        sessionId,
        seq,
        point.timestamp,
        Date.parse(point.timestamp),
        point.latitude,
        point.longitude,
        point.accuracyMeters ?? null,
        point.speedMps ?? null,
        point.headingDegrees ?? null,
        point.batteryLevel ?? null,
        point.isMock === undefined ? null : point.isMock ? 1 : 0,
        fp,
        nowIso(),
      );
      await txn.runAsync("UPDATE session_state SET next_seq = ?, updated_at = ? WHERE session_id = ?", seq + 1, nowIso(), sessionId);
      const inserted = await txn.getFirstAsync<GpsPointRow>(
        "SELECT * FROM gps_points WHERE session_id = ? AND seq = ?",
        sessionId,
        seq,
      );
      result = { point: rowToPoint(inserted!), inserted: true };
    });
    return result!;
  }

  async pending(sessionId: string, limit = 200): Promise<QueuedGpsPoint[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<GpsPointRow>(
      "SELECT * FROM gps_points WHERE session_id = ? AND uploaded = 0 ORDER BY seq ASC LIMIT ?",
      sessionId,
      limit,
    );
    return rows.map(rowToPoint);
  }

  async pointsForSession(sessionId: string): Promise<QueuedGpsPoint[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<GpsPointRow>(
      "SELECT * FROM gps_points WHERE session_id = ? ORDER BY seq ASC",
      sessionId,
    );
    return rows.map(rowToPoint);
  }

  async markUploaded(sessionId: string, seqs: number[]): Promise<void> {
    if (seqs.length === 0) return;
    const db = await getDatabase();
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const seq of seqs) {
        await txn.runAsync(
          "UPDATE gps_points SET uploaded = 1, last_error = NULL WHERE session_id = ? AND seq = ?",
          sessionId,
          seq,
        );
      }
    });
  }

  async recordUploadFailure(sessionId: string, seqs: number[], error: string): Promise<void> {
    if (seqs.length === 0) return;
    const db = await getDatabase();
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const seq of seqs) {
        await txn.runAsync(
          "UPDATE gps_points SET attempts = attempts + 1, last_error = ? WHERE session_id = ? AND seq = ?",
          error.slice(0, 500),
          sessionId,
          seq,
        );
      }
    });
  }

  async countPending(sessionId: string): Promise<number> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ count: number }>(
      "SELECT COUNT(*) AS count FROM gps_points WHERE session_id = ? AND uploaded = 0",
      sessionId,
    );
    return row?.count ?? 0;
  }

  async savePendingEnd(payload: EndLessonSessionPayload): Promise<void> {
    const db = await getDatabase();
    const existing = await this.getPendingEnd(payload.sessionId);
    await db.runAsync(
      `INSERT INTO pending_end_requests (session_id, payload_json, attempts, last_error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(session_id) DO UPDATE SET
         payload_json = excluded.payload_json,
         updated_at = excluded.updated_at`,
      payload.sessionId,
      JSON.stringify(payload),
      existing?.attempts ?? 0,
      existing?.lastError ?? null,
      existing?.createdAt ?? nowIso(),
      nowIso(),
    );
  }

  async getPendingEnd(sessionId: string): Promise<PendingEndRequest | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<PendingEndRow>(
      "SELECT payload_json, attempts, last_error, created_at, updated_at FROM pending_end_requests WHERE session_id = ?",
      sessionId,
    );
    if (!row) return null;
    return {
      payload: JSON.parse(row.payload_json) as EndLessonSessionPayload,
      attempts: row.attempts,
      lastError: row.last_error,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async listPendingEnds(): Promise<PendingEndRequest[]> {
    const db = await getDatabase();
    const rows = await db.getAllAsync<PendingEndRow>(
      "SELECT payload_json, attempts, last_error, created_at, updated_at FROM pending_end_requests ORDER BY created_at ASC",
    );
    return rows.map((row) => ({
      payload: JSON.parse(row.payload_json) as EndLessonSessionPayload,
      attempts: row.attempts,
      lastError: row.last_error,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    }));
  }

  async recordPendingEndFailure(sessionId: string, error: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      "UPDATE pending_end_requests SET attempts = attempts + 1, last_error = ?, updated_at = ? WHERE session_id = ?",
      error.slice(0, 500),
      nowIso(),
      sessionId,
    );
  }

  async clearPendingEnd(sessionId: string): Promise<void> {
    const db = await getDatabase();
    await db.runAsync("DELETE FROM pending_end_requests WHERE session_id = ?", sessionId);
  }

  async saveLastSummary(summary: CompletedLessonSummary): Promise<void> {
    const db = await getDatabase();
    await db.runAsync(
      `INSERT INTO app_state (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      LAST_SUMMARY_KEY,
      JSON.stringify(summary),
      nowIso(),
    );
  }

  async getLastSummary(): Promise<CompletedLessonSummary | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<{ value: string }>("SELECT value FROM app_state WHERE key = ?", LAST_SUMMARY_KEY);
    if (!row) return null;
    try {
      return JSON.parse(row.value) as CompletedLessonSummary;
    } catch {
      return null;
    }
  }

  async clearLastSummary(): Promise<void> {
    const db = await getDatabase();
    await db.runAsync("DELETE FROM app_state WHERE key = ?", LAST_SUMMARY_KEY);
  }

  async clearSessionData(sessionId: string): Promise<void> {
    const db = await getDatabase();
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.runAsync("DELETE FROM gps_points WHERE session_id = ?", sessionId);
      await txn.runAsync("DELETE FROM pending_end_requests WHERE session_id = ?", sessionId);
      await txn.runAsync("DELETE FROM session_state WHERE session_id = ?", sessionId);
    });
    await this.clearActiveSession(sessionId);
  }
}

export const offlineQueue = new SqliteOfflineQueue();
