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

export interface GpsProcessingOptions {
  maxAccuracyMeters?: number;
  maxPlausibleSpeedKmh?: number;
  stationarySpeedMps?: number;
  stationaryRadiusMeters?: number;
  maxGapSeconds?: number;
  studentCheckedIn?: boolean;
  studentConfirmed?: boolean;
}

export type GpsExceptionCode =
  | "MOCK_LOCATION"
  | "POOR_ACCURACY"
  | "IMPOSSIBLE_SPEED"
  | "GPS_GAP"
  | "LOW_DISTANCE_FOR_DURATION"
  | "HIGH_AVERAGE_SPEED"
  | "MISSING_STUDENT_CHECKIN"
  | "MISSING_STUDENT_CONFIRMATION";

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
