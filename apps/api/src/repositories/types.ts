import type { GpsPointInput, LessonSessionStatus, LessonStatus, UserRole } from "@mds/shared";

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ListQuery {
  page: number;
  pageSize: number;
  branchId?: string;
  search?: string;
}

export interface UserRecord {
  id: string;
  branchId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  passwordHash: string | null;
  role: UserRole;
  isActive: boolean;
  tokenVersion: number;
  createdAt: string;
  updatedAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  replacedById: string | null;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface BranchRecord {
  id: string;
  name: string;
  city: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface InstructorRecord {
  id: string;
  userId: string;
  branchId: string;
  name: string;
  email: string | null;
  licenceNumber: string | null;
  licenceExpiry: string | null;
}

export interface StudentRecord {
  id: string;
  userId: string | null;
  branchId: string;
  name: string;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleRecord {
  id: string;
  branchId: string;
  registrationNo: string;
  label: string;
  transmission: string | null;
  isActive: boolean;
}

export interface CourseRecord {
  id: string;
  name: string;
  totalLessons: number;
  plannedKmPerLesson: number | null;
  includesSimulator: boolean;
  includesClassroom: boolean;
}

export interface EnrolmentRecord {
  id: string;
  studentId: string;
  courseId: string;
  enrolledAt: string;
  completedAt: string | null;
}

export interface LessonRecord {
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
  checkInCode: string;
  checkInExpiresAt: string;
  checkInAttempts: number;
  checkInLockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LessonSessionRecord {
  id: string;
  lessonId: string;
  instructorId: string;
  studentId: string;
  vehicleId: string;
  branchId: string;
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
  gpsDistanceKm: number | null;
  durationSeconds: number | null;
  trustScore: number | null;
  instructorNotes: string | null;
  skills: string[];
  exceptions: string[];
  lastPointAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GpsPointRecord extends GpsPointInput {
  sessionId: string;
  uploadedAt: string;
}

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export interface UserRepository {
  findByEmail(email: string): Promise<UserRecord | null>;
  findById(id: string): Promise<UserRecord | null>;
  create(input: {
    branchId: string | null;
    name: string;
    email: string;
    passwordHash: string;
    role: UserRole;
  }): Promise<UserRecord>;
  /** Sets a new password hash and bumps tokenVersion (invalidates access tokens). */
  updatePassword(id: string, passwordHash: string): Promise<UserRecord | null>;
}

export interface RefreshTokenRepository {
  create(input: { userId: string; tokenHash: string; expiresAt: Date; familyId?: string }): Promise<RefreshTokenRecord>;
  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revoke(id: string, replacedById?: string): Promise<void>;
  revokeFamily(familyId: string): Promise<void>;
  revokeAllForUser(userId: string): Promise<void>;
  /**
   * Atomically revokes the presented token and issues its replacement in the
   * same family. Returns the new record, or null when the presented token
   * was already revoked/expired (concurrent rotation loser or reuse).
   */
  rotate(input: {
    presentedId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
    familyId: string;
  }): Promise<RefreshTokenRecord | null>;
}

export interface AuditLogRepository {
  create(input: {
    userId: string | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    metadata?: Record<string, unknown> | null;
  }): Promise<AuditLogRecord>;
  list(limit?: number): Promise<AuditLogRecord[]>;
}

export interface BranchRepository {
  list(query: ListQuery): Promise<Page<BranchRecord>>;
  getById(id: string): Promise<BranchRecord | null>;
  create(input: Omit<BranchRecord, "id" | "createdAt" | "updatedAt">): Promise<BranchRecord>;
  update(id: string, input: Partial<Omit<BranchRecord, "id" | "createdAt" | "updatedAt">>): Promise<BranchRecord | null>;
}

export interface InstructorRepository {
  list(query: ListQuery): Promise<Page<InstructorRecord>>;
  getById(id: string): Promise<InstructorRecord | null>;
  findByUserId(userId: string): Promise<InstructorRecord | null>;
  create(input: {
    name: string;
    email: string;
    passwordHash: string;
    branchId: string;
    licenceNumber?: string;
    licenceExpiry?: string;
  }): Promise<InstructorRecord>;
  update(
    id: string,
    input: { name?: string; branchId?: string; licenceNumber?: string; licenceExpiry?: string },
  ): Promise<InstructorRecord | null>;
}

export interface StudentRepository {
  list(query: ListQuery): Promise<Page<StudentRecord>>;
  getById(id: string): Promise<StudentRecord | null>;
  create(input: { name: string; branchId: string; phone?: string }): Promise<StudentRecord>;
  update(id: string, input: { name?: string; branchId?: string; phone?: string }): Promise<StudentRecord | null>;
}

export interface VehicleRepository {
  list(query: ListQuery): Promise<Page<VehicleRecord>>;
  getById(id: string): Promise<VehicleRecord | null>;
  create(input: { branchId: string; registrationNo: string; label: string; transmission?: string }): Promise<VehicleRecord>;
  update(
    id: string,
    input: { branchId?: string; registrationNo?: string; label?: string; transmission?: string; isActive?: boolean },
  ): Promise<VehicleRecord | null>;
}

export interface CourseRepository {
  list(query: ListQuery): Promise<Page<CourseRecord>>;
  getById(id: string): Promise<CourseRecord | null>;
  create(input: Omit<CourseRecord, "id">): Promise<CourseRecord>;
  update(id: string, input: Partial<Omit<CourseRecord, "id">>): Promise<CourseRecord | null>;
}

export interface EnrolmentRepository {
  list(query: ListQuery & { studentId?: string }): Promise<Page<EnrolmentRecord>>;
  create(input: { studentId: string; courseId: string }): Promise<EnrolmentRecord>;
}

export interface LessonListQuery extends ListQuery {
  instructorId?: string;
  studentId?: string;
  vehicleId?: string;
  status?: LessonStatus;
  from?: string;
  to?: string;
}

export interface LessonRepository {
  list(query: LessonListQuery): Promise<Page<LessonRecord>>;
  getById(id: string): Promise<LessonRecord | null>;
  create(input: {
    branchId: string;
    instructorId: string;
    studentId: string;
    vehicleId: string;
    studentCourseId?: string | null;
    startsAt: string;
    endsAt: string;
    plannedKm?: number | null;
  }): Promise<LessonRecord>;
  update(
    id: string,
    input: Partial<{
      branchId: string;
      instructorId: string;
      studentId: string;
      vehicleId: string;
      studentCourseId: string | null;
      startsAt: string;
      endsAt: string;
      plannedKm: number | null;
      status: LessonStatus;
      checkInExpiresAt: string;
      checkInAttempts: number;
      checkInLockedUntil: string | null;
    }>,
  ): Promise<LessonRecord | null>;
  findOverlapping(input: {
    instructorId: string;
    vehicleId: string;
    startsAt: string;
    endsAt: string;
    excludeLessonId?: string;
  }): Promise<LessonRecord[]>;
  /**
   * Atomically increments the failed check-in counter and applies the lock
   * when the attempt ceiling is reached. Returns the updated lesson.
   */
  recordCheckInFailure(
    id: string,
    input: { maxAttempts: number; lockUntilIso: string },
  ): Promise<LessonRecord | null>;
  /** Atomically clears failed check-in attempts and any active lock. */
  resetCheckInAttempts(id: string): Promise<LessonRecord | null>;
}

export interface LessonSessionRepository {
  create(input: {
    lessonId: string;
    instructorId: string;
    studentId: string;
    vehicleId: string;
    branchId: string;
    startedAt: string;
    studentCheckedIn: boolean;
    odometerStartKm?: number | null;
  }): Promise<LessonSessionRecord>;
  getById(id: string): Promise<LessonSessionRecord | null>;
  getByLessonId(lessonId: string): Promise<LessonSessionRecord | null>;
  listActive(branchId?: string): Promise<LessonSessionRecord[]>;
  update(id: string, input: Partial<Omit<LessonSessionRecord, "id" | "createdAt">>): Promise<LessonSessionRecord | null>;
  addGpsPoints(sessionId: string, points: GpsPointInput[]): Promise<{ inserted: number; duplicates: number }>;
  listGpsPoints(sessionId: string): Promise<GpsPointRecord[]>;
  countGpsPoints(sessionId: string): Promise<number>;
  /** Latest stored point at or before maxTimestampIso (accepted-point freshness). */
  getLastGpsPoint(sessionId: string, maxTimestampIso?: string): Promise<GpsPointRecord | null>;
  /** Deletes raw GPS points older than the cutoff (retention job). */
  deleteGpsPointsBefore(cutoffIso: string): Promise<number>;
}

export interface Repositories {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  branches: BranchRepository;
  instructors: InstructorRepository;
  students: StudentRepository;
  vehicles: VehicleRepository;
  courses: CourseRepository;
  enrolments: EnrolmentRepository;
  lessons: LessonRepository;
  lessonSessions: LessonSessionRepository;
  auditLogs: AuditLogRepository;
  /** "prisma" in production wiring, "memory" for local dev/tests. */
  kind: "prisma" | "memory";
  /** Readiness probe used by GET /api/ready. */
  healthCheck(): Promise<{ ok: boolean; detail: string }>;
}
