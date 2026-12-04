import type { GpsPointInput } from "@mds/shared";

export interface QueuedGpsPoint extends GpsPointInput {
  sessionId: string;
  uploaded: boolean;
}

export interface OfflineQueue {
  enqueue(sessionId: string, point: GpsPointInput): Promise<void>;
  pending(sessionId: string): Promise<QueuedGpsPoint[]>;
  markUploaded(sessionId: string, seqs: number[]): Promise<void>;
  countPending(sessionId: string): Promise<number>;
}

/**
 * In-memory queue for the first vertical slice. Replace with SQLite storage
 * before pilot use so points survive app restarts and phone reboots.
 */
export class InMemoryOfflineQueue implements OfflineQueue {
  private points: QueuedGpsPoint[] = [];

  async enqueue(sessionId: string, point: GpsPointInput): Promise<void> {
    if (this.points.some((item) => item.sessionId === sessionId && item.seq === point.seq)) return;
    this.points.push({ ...point, sessionId, uploaded: false });
  }

  async pending(sessionId: string): Promise<QueuedGpsPoint[]> {
    return this.points.filter((item) => item.sessionId === sessionId && !item.uploaded);
  }

  async markUploaded(sessionId: string, seqs: number[]): Promise<void> {
    const seqSet = new Set(seqs);
    this.points = this.points.map((item) =>
      item.sessionId === sessionId && seqSet.has(item.seq) ? { ...item, uploaded: true } : item,
    );
  }

  async countPending(sessionId: string): Promise<number> {
    return (await this.pending(sessionId)).length;
  }
}

export const offlineQueue = new InMemoryOfflineQueue();
