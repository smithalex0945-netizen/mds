import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseSamplingProfile, nextRetryDelayMs } from "../src/lib/sampling.ts";

test("sampling profile follows speed and stationary time", () => {
  assert.equal(chooseSamplingProfile({ speedMps: 10 }).key, "fast");
  assert.equal(chooseSamplingProfile({ speedMps: 3 }).key, "moving");
  assert.equal(chooseSamplingProfile({ speedMps: 1 }).key, "slow");
  assert.equal(chooseSamplingProfile({ speedMps: 0, stationarySeconds: 30 }).key, "stationary");
  assert.equal(chooseSamplingProfile({ speedMps: 0, stationarySeconds: 240 }).key, "parked");
});

test("low battery slows sampling unless charging", () => {
  const saver = chooseSamplingProfile({ speedMps: 3, batteryLevel: 0.1, charging: false });
  assert.equal(saver.key, "moving-battery-saver");
  assert.equal(saver.timeIntervalMs, 10000);
  assert.equal(saver.accuracy, "balanced");

  const charging = chooseSamplingProfile({ speedMps: 3, batteryLevel: 0.1, charging: true });
  assert.equal(charging.key, "moving");
});

test("retry delay backs off and caps", () => {
  assert.equal(nextRetryDelayMs(0), 5000);
  assert.equal(nextRetryDelayMs(1), 10000);
  assert.equal(nextRetryDelayMs(3), 40000);
  assert.equal(nextRetryDelayMs(20), 60000);
});
