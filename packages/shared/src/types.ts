export type UserRole = "OWNER" | "BRANCH_MANAGER" | "FRONT_DESK" | "INSTRUCTOR" | "STUDENT";

export interface GpsPointInput {
  seq: number;
  timestamp: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  speedMps?: number;
  headingDegrees?: number;
  batteryLevel?: number;
  isMock?: boolean;
}

export type LessonStatus = "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

export type LessonSessionStatus = "ACTIVE" | "COMPLETED" | "SIGNAL_LOST" | "DISPUTED" | "VOID";

export interface GpsProcessingOptions {
  maxAccuracyMeters?: number;
  maxPlausibleSpeedKmh?: number;
  stationarySpeedMps?: number;
  stationaryRadiusMeters?: number;
  maxGapSeconds?: number;
  studentCheckedIn?: boolean;
  studentConfirmed?: boolean;
  plannedDurationSeconds?: number;
  plannedKm?: number;
  odometerDistanceKm?: number;
  /** Reject points outside this ISO timestamp window (session/lesson bound). */
  windowStartIso?: string;
  windowEndIso?: string;
}

export type GpsExceptionCode =
  | "MOCK_LOCATION"
  | "POOR_ACCURACY"
  | "IMPOSSIBLE_SPEED"
  | "GPS_GAP"
  | "LOW_DISTANCE_FOR_DURATION"
  | "HIGH_AVERAGE_SPEED"
  | "MISSING_STUDENT_CHECKIN"
  | "MISSING_STUDENT_CONFIRMATION"
  | "SHORT_LESSON"
  | "ODOMETER_MISMATCH"
  | "TIMESTAMP_OUT_OF_WINDOW";

export interface GpsProcessingResult {
  acceptedPoints: GpsPointInput[];
  rejectedPoints: GpsPointInput[];
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  averageSpeedKmh: number;
  trustScore: number;
  exceptions: GpsExceptionCode[];
}
