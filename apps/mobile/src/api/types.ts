import type { LessonSessionStatus, LessonStatus, UserRole } from "@mds/shared";

export interface AuthUser {
  id: string;
  name?: string;
  email: string;
  role: UserRole;
  branchId: string | null;
}

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  tokenType?: string;
  expiresIn?: number;
  user: AuthUser;
}

export interface Branch {
  id: string;
  name: string;
  city: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Student {
  id: string;
  userId: string | null;
  branchId: string;
  name: string;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Vehicle {
  id: string;
  branchId: string;
  registrationNo: string;
  label: string;
  transmission: string | null;
  isActive: boolean;
}

export interface Lesson {
  id: string;
  branchId: string;
  instructorId: string;
  studentId: string;
  vehicleId: string;
  studentCourseId: string | null;
  startsAt: string;
  endsAt: string;
  plannedKm: number | null;
  status: LessonStatus;
  /** Staff-only; instructors receive null and must get the code from the student. */
  checkInCode: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EnrichedLesson extends Lesson {
  studentName: string;
  vehicleLabel: string;
  vehicleRegistrationNo: string;
  branchName: string;
}

export interface LessonSession {
  id: string;
  lessonId: string;
  branchId: string;
  instructorId: string;
  studentId: string;
  vehicleId: string;
  status: LessonSessionStatus;
  startedAt: string;
  endedAt: string | null;
  studentCheckedIn: boolean;
  studentConfirmed: boolean;
  studentConfirmedAt: string | null;
  studentDisputedAt: string | null;
  disputeReason: string | null;
  odometerStartKm: number | null;
  odometerEndKm: number | null;
  distanceKm: number | null;
  durationSeconds: number | null;
  trustScore: number | null;
  exceptions: string[];
  skills: string[];
  instructorNotes: string | null;
  lastPointAt: string | null;
  verificationLevel?: string;
  gpsPointCount?: number;
}

export interface LiveSession extends LessonSession {
  elapsedSeconds: number;
  lastLocation: { latitude: number; longitude: number; timestamp: string } | null;
  dataAgeSeconds: number | null;
  stale: boolean;
}

export interface GpsUploadResult {
  sessionId: string;
  insertedCount: number;
  duplicateCount: number;
  acceptedCount: number;
  rejectedCount: number;
  distanceKm: number;
  durationSeconds: number;
  trustScore: number;
  exceptions: string[];
  lastPointAt: string | null;
}

export interface PageResult<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number };
}

export interface LocalLessonEstimate {
  distanceKm: number;
  durationSeconds: number;
  trustScore: number;
  exceptions: string[];
  pointCount: number;
}

export interface CompletedLessonSummary {
  lesson: EnrichedLesson;
  sessionId: string;
  session?: LessonSession;
  queued: boolean;
  localEstimate?: LocalLessonEstimate;
  savedAt: string;
}
