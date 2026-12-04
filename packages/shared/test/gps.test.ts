import assert from "node:assert/strict";
import test from "node:test";
import { haversineMeters, processGpsPoints } from "../src/gps.ts";
import type { GpsPointInput } from "../src/types";

function point(overrides: Partial<GpsPointInput>): GpsPointInput {
  return {
    seq: 0,
    timestamp: "2026-12-04T10:00:00.000Z",
    latitude: 15.8497,
    longitude: 74.4977,
    accuracyMeters: 5,
    speedMps: 8,
    ...overrides,
  };
}

test("haversine distance is approximately correct for one degree of latitude", () => {
  const distance = haversineMeters(point({ latitude: 0, longitude: 0 }), point({ latitude: 1, longitude: 0 }));
  assert.ok(Math.abs(distance - 111_195) < 500);
});

test("stationary GPS drift does not accumulate distance", () => {
  const result = processGpsPoints([
    point({ seq: 0, speedMps: 0 }),
    point({ seq: 1, timestamp: "2026-12-04T10:00:10.000Z", latitude: 15.84973, speedMps: 0 }),
    point({ seq: 2, timestamp: "2026-12-04T10:00:20.000Z", longitude: 74.49773, speedMps: 0 }),
  ]);
  assert.equal(result.distanceMeters, 0);
});

test("impossible speed jumps are rejected", () => {
  const result = processGpsPoints([
    point({ seq: 0 }),
    point({ seq: 1, timestamp: "2026-12-04T10:00:05.000Z", latitude: 16.8497 }),
    point({ seq: 2, timestamp: "2026-12-04T10:00:15.000Z", latitude: 15.8507 }),
  ]);
  assert.equal(result.rejectedPoints.length, 1);
  assert.ok(result.exceptions.includes("IMPOSSIBLE_SPEED"));
});

test("mock locations reduce trust score", () => {
  const result = processGpsPoints([
    point({ seq: 0 }),
    point({ seq: 1, timestamp: "2026-12-04T10:00:10.000Z", latitude: 15.8507, isMock: true }),
  ]);
  assert.ok(result.exceptions.includes("MOCK_LOCATION"));
  assert.ok(result.trustScore < 80);
});

test("poor accuracy fixes are rejected and flagged", () => {
  const result = processGpsPoints([
    point({ seq: 0 }),
    point({ seq: 1, timestamp: "2026-12-04T10:00:10.000Z", latitude: 15.8507, accuracyMeters: 80 }),
    point({ seq: 2, timestamp: "2026-12-04T10:00:20.000Z", latitude: 15.8517 }),
  ]);
  assert.equal(result.rejectedPoints.length, 1);
  assert.ok(result.exceptions.includes("POOR_ACCURACY"));
});

test("long gaps, missing check-in/confirmation, short lesson, odometer mismatch are flagged", () => {
  const start = Date.parse("2026-12-04T10:00:00.000Z");
  const result = processGpsPoints(
    [
      point({ seq: 0, timestamp: new Date(start).toISOString(), speedMps: 2 }),
      point({ seq: 1, timestamp: new Date(start + 60_000).toISOString(), latitude: 15.8507, speedMps: 2 }),
      point({ seq: 2, timestamp: new Date(start + 600_000).toISOString(), latitude: 15.8597, speedMps: 2 }),
      point({ seq: 3, timestamp: new Date(start + 720_000).toISOString(), latitude: 15.8617, speedMps: 2 }),
    ],
    {
      studentCheckedIn: false,
      studentConfirmed: false,
      plannedDurationSeconds: 3600,
      plannedKm: 8,
      odometerDistanceKm: 8,
    },
  );
  for (const code of [
    "GPS_GAP",
    "MISSING_STUDENT_CHECKIN",
    "MISSING_STUDENT_CONFIRMATION",
    "SHORT_LESSON",
    "ODOMETER_MISMATCH",
  ] as const) {
    assert.ok(result.exceptions.includes(code), `expected ${code} in ${result.exceptions.join(",")}`);
  }
  assert.ok(result.trustScore < 60);
});

test("duplicate sequence numbers are rejected, not double-counted", () => {
  const result = processGpsPoints([
    point({ seq: 0 }),
    point({ seq: 1, timestamp: "2026-12-04T10:00:10.000Z", latitude: 15.8507 }),
    point({ seq: 1, timestamp: "2026-12-04T10:00:10.000Z", latitude: 15.8507 }),
    point({ seq: 2, timestamp: "2026-12-04T10:00:20.000Z", latitude: 15.8517 }),
  ]);
  assert.equal(result.rejectedPoints.length, 1);
  assert.ok(result.distanceMeters > 180 && result.distanceMeters < 260);
});

test("normal moving route produces distance and high trust", () => {
  const result = processGpsPoints(
    [
      point({ seq: 0 }),
      point({ seq: 1, timestamp: "2026-12-04T10:00:10.000Z", latitude: 15.8507 }),
      point({ seq: 2, timestamp: "2026-12-04T10:00:20.000Z", latitude: 15.8517 }),
    ],
    { studentCheckedIn: true, studentConfirmed: true },
  );
  assert.ok(result.distanceMeters > 180 && result.distanceMeters < 260);
  assert.ok(result.trustScore >= 90);
});
