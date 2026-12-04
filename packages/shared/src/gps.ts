import type {
  GpsExceptionCode,
  GpsPointInput,
  GpsProcessingOptions,
  GpsProcessingResult,
} from "./types";

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function haversineMeters(a: GpsPointInput, b: GpsPointInput): number {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

function secondsBetween(a: GpsPointInput, b: GpsPointInput): number {
  return Math.max(0, (Date.parse(b.timestamp) - Date.parse(a.timestamp)) / 1000);
}

function addException(exceptions: GpsExceptionCode[], code: GpsExceptionCode): void {
  if (!exceptions.includes(code)) exceptions.push(code);
}

export function processGpsPoints(
  inputPoints: GpsPointInput[],
  options: GpsProcessingOptions = {},
): GpsProcessingResult {
  const maxAccuracyMeters = options.maxAccuracyMeters ?? 30;
  const maxPlausibleSpeedKmh = options.maxPlausibleSpeedKmh ?? 120;
  const stationarySpeedMps = options.stationarySpeedMps ?? 0.5;
  const stationaryRadiusMeters = options.stationaryRadiusMeters ?? 10;
  const maxGapSeconds = options.maxGapSeconds ?? 180;

  const exceptions: GpsExceptionCode[] = [];
  const acceptedPoints: GpsPointInput[] = [];
  const rejectedPoints: GpsPointInput[] = [];
  const seenSeq = new Set<number>();

  const sorted = [...inputPoints].sort((a, b) => {
    if (a.seq !== b.seq) return a.seq - b.seq;
    return Date.parse(a.timestamp) - Date.parse(b.timestamp);
  });

  const windowStartMs = options.windowStartIso ? Date.parse(options.windowStartIso) : undefined;
  const windowEndMs = options.windowEndIso ? Date.parse(options.windowEndIso) : undefined;

  let distanceMeters = 0;
  let mockCount = 0;
  let poorAccuracyCount = 0;
  let impossibleSpeedCount = 0;
  let gapCount = 0;
  let anchor: GpsPointInput | undefined;

  for (const point of sorted) {
    if (seenSeq.has(point.seq)) {
      rejectedPoints.push(point);
      continue;
    }
    seenSeq.add(point.seq);

    const pointMs = Date.parse(point.timestamp);
    if (
      !Number.isFinite(pointMs) ||
      (windowStartMs !== undefined && pointMs < windowStartMs) ||
      (windowEndMs !== undefined && pointMs > windowEndMs)
    ) {
      rejectedPoints.push(point);
      addException(exceptions, "TIMESTAMP_OUT_OF_WINDOW");
      continue;
    }

    if (point.isMock) {
      mockCount += 1;
      rejectedPoints.push(point);
      addException(exceptions, "MOCK_LOCATION");
      continue;
    }

    if ((point.accuracyMeters ?? 0) > maxAccuracyMeters) {
      poorAccuracyCount += 1;
      rejectedPoints.push(point);
      addException(exceptions, "POOR_ACCURACY");
      continue;
    }

    if (!anchor) {
      acceptedPoints.push(point);
      anchor = point;
      continue;
    }

    const elapsed = secondsBetween(anchor, point);
    const segmentMeters = haversineMeters(anchor, point);

    if (elapsed > maxGapSeconds) {
      gapCount += 1;
      addException(exceptions, "GPS_GAP");
    }

    if (elapsed > 0) {
      const impliedSpeedKmh = (segmentMeters / elapsed) * 3.6;
      if (impliedSpeedKmh > maxPlausibleSpeedKmh) {
        impossibleSpeedCount += 1;
        rejectedPoints.push(point);
        addException(exceptions, "IMPOSSIBLE_SPEED");
        continue;
      }
    } else {
      // Zero/negative elapsed time cannot justify movement beyond GPS noise:
      // reject teleports instead of accumulating their distance.
      const noiseRadius = Math.max(stationaryRadiusMeters, point.accuracyMeters ?? 0, anchor.accuracyMeters ?? 0);
      if (segmentMeters > noiseRadius) {
        impossibleSpeedCount += 1;
        rejectedPoints.push(point);
        addException(exceptions, "IMPOSSIBLE_SPEED");
        continue;
      }
    }

    const reportedSpeed = point.speedMps ?? anchor.speedMps ?? Number.POSITIVE_INFINITY;
    const driftRadius = Math.max(
      stationaryRadiusMeters,
      point.accuracyMeters ?? 0,
      anchor.accuracyMeters ?? 0,
    );
    const isStationaryDrift =
      reportedSpeed <= stationarySpeedMps && segmentMeters <= driftRadius;

    acceptedPoints.push(point);
    if (!isStationaryDrift) {
      distanceMeters += segmentMeters;
      anchor = point;
    }
  }

  const first = acceptedPoints[0];
  const last = acceptedPoints[acceptedPoints.length - 1];
  const durationSeconds = first && last ? secondsBetween(first, last) : 0;
  const averageSpeedKmh = durationSeconds > 0 ? (distanceMeters / durationSeconds) * 3.6 : 0;

  let trustScore = 100;
  if (sorted.length > 0) {
    trustScore -= Math.min(30, (rejectedPoints.length / sorted.length) * 30);
  }
  if (mockCount > 0) trustScore -= 25;
  if (poorAccuracyCount > 0) trustScore -= Math.min(15, poorAccuracyCount * 3);
  if (impossibleSpeedCount > 0) trustScore -= Math.min(20, impossibleSpeedCount * 5);
  if (gapCount > 0) trustScore -= Math.min(20, gapCount * 5);

  if (durationSeconds >= 20 * 60 && distanceMeters < 500) {
    trustScore -= 25;
    addException(exceptions, "LOW_DISTANCE_FOR_DURATION");
  }
  if (averageSpeedKmh > 60) {
    trustScore -= 15;
    addException(exceptions, "HIGH_AVERAGE_SPEED");
  }
  if (options.studentCheckedIn === false) {
    trustScore -= 15;
    addException(exceptions, "MISSING_STUDENT_CHECKIN");
  }
  if (options.studentConfirmed === false) {
    trustScore -= 10;
    addException(exceptions, "MISSING_STUDENT_CONFIRMATION");
  }
  if (
    options.plannedDurationSeconds !== undefined &&
    options.plannedDurationSeconds >= 600 &&
    durationSeconds > 0 &&
    durationSeconds < options.plannedDurationSeconds * 0.5
  ) {
    trustScore -= 20;
    addException(exceptions, "SHORT_LESSON");
  }
  if (
    options.plannedKm !== undefined &&
    options.plannedKm > 0 &&
    durationSeconds >= 600 &&
    distanceMeters < options.plannedKm * 1000 * 0.5
  ) {
    trustScore -= 15;
    addException(exceptions, "LOW_DISTANCE_FOR_DURATION");
  }
  if (options.odometerDistanceKm !== undefined && options.odometerDistanceKm > 0) {
    const odometerMeters = options.odometerDistanceKm * 1000;
    const diffMeters = Math.abs(distanceMeters - odometerMeters);
    if (diffMeters > 300 && diffMeters > odometerMeters * 0.15) {
      trustScore -= 15;
      addException(exceptions, "ODOMETER_MISMATCH");
    }
  }

  return {
    acceptedPoints,
    rejectedPoints,
    distanceMeters,
    distanceKm: distanceMeters / 1000,
    durationSeconds,
    averageSpeedKmh,
    trustScore: Math.max(0, Math.min(100, Math.round(trustScore))),
    exceptions,
  };
}
