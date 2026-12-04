export type SamplingAccuracy = "high" | "balanced";

export interface SamplingProfile {
  key: string;
  label: string;
  timeIntervalMs: number;
  distanceIntervalMeters: number;
  accuracy: SamplingAccuracy;
}

export interface SamplingInput {
  speedMps?: number | null;
  batteryLevel?: number | null;
  charging?: boolean;
  lowPowerMode?: boolean;
  stationarySeconds?: number;
}

const PROFILES = {
  fast: { key: "fast", label: "Moving fast", timeIntervalMs: 3000, distanceIntervalMeters: 10, accuracy: "high" },
  moving: { key: "moving", label: "Moving", timeIntervalMs: 5000, distanceIntervalMeters: 10, accuracy: "high" },
  slow: { key: "slow", label: "Slow traffic", timeIntervalMs: 8000, distanceIntervalMeters: 12, accuracy: "high" },
  stationary: { key: "stationary", label: "Stationary", timeIntervalMs: 15000, distanceIntervalMeters: 20, accuracy: "balanced" },
  parked: { key: "parked", label: "Parked / waiting", timeIntervalMs: 30000, distanceIntervalMeters: 30, accuracy: "balanced" },
} as const satisfies Record<string, SamplingProfile>;

/**
 * Chooses a GPS sampling profile for an active lesson. Moving lessons keep
 * frequent high-accuracy fixes; stationary and low-battery states sample less
 * often so a full lesson day does not drain the instructor's phone.
 */
export function chooseSamplingProfile(input: SamplingInput): SamplingProfile {
  const speed = input.speedMps ?? 0;
  const stationarySeconds = input.stationarySeconds ?? 0;

  let profile: SamplingProfile;
  if (speed >= 8) profile = PROFILES.fast;
  else if (speed >= 1.5) profile = PROFILES.moving;
  else if (speed > 0.5) profile = PROFILES.slow;
  else if (stationarySeconds >= 180) profile = PROFILES.parked;
  else profile = PROFILES.stationary;

  const battery = input.batteryLevel;
  const lowBattery = battery !== null && battery !== undefined && battery >= 0 && battery < 0.2;
  const batteryConstrained = !input.charging && (lowBattery || input.lowPowerMode === true);
  if (!batteryConstrained) return profile;

  return {
    key: `${profile.key}-battery-saver`,
    label: `${profile.label} · battery saver`,
    timeIntervalMs: Math.min(45000, profile.timeIntervalMs * 2),
    distanceIntervalMeters: Math.min(40, profile.distanceIntervalMeters * 1.5),
    accuracy: speed >= 8 ? "high" : "balanced",
  };
}

export function nextRetryDelayMs(attempts: number): number {
  const safeAttempts = Math.max(0, Math.floor(attempts));
  return Math.min(60_000, 5_000 * 2 ** Math.min(safeAttempts, 4));
}
