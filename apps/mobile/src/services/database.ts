import * as SQLite from "expo-sqlite";

let databasePromise: Promise<SQLite.SQLiteDatabase> | undefined;

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync("mds-instructor.db");
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS gps_points (
          session_id TEXT NOT NULL,
          seq INTEGER NOT NULL,
          timestamp TEXT NOT NULL,
          timestamp_ms INTEGER NOT NULL,
          latitude REAL NOT NULL,
          longitude REAL NOT NULL,
          accuracy_meters REAL,
          speed_mps REAL,
          heading_degrees REAL,
          battery_level REAL,
          is_mock INTEGER,
          fingerprint TEXT NOT NULL,
          uploaded INTEGER NOT NULL DEFAULT 0,
          attempts INTEGER NOT NULL DEFAULT 0,
          last_error TEXT,
          created_at TEXT NOT NULL,
          PRIMARY KEY (session_id, seq),
          UNIQUE (session_id, fingerprint)
        );
        CREATE INDEX IF NOT EXISTS idx_gps_points_pending
          ON gps_points (session_id, uploaded, seq);
        CREATE TABLE IF NOT EXISTS session_state (
          session_id TEXT PRIMARY KEY,
          lesson_id TEXT NOT NULL,
          next_seq INTEGER NOT NULL DEFAULT 0,
          started_at TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS app_state (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS pending_end_requests (
          session_id TEXT PRIMARY KEY,
          payload_json TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          last_error TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return databasePromise;
}
