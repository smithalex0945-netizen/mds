import type {
  AttendanceStatus,
  GpsPointInput,
  LessonKind,
  LessonSessionStatus,
  LessonStatus,
  LicenceStageType,
  PremisesOwnership,
  UserRole,
  VehicleClass,
} from "@mds/shared";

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
  /** Stage 11 — MFA (TOTP): AES-GCM-encrypted secret, enrolment flag/date, scrypt-hashed backup codes. */
  mfaSecretEncrypted: string | null;
  mfaEnabled: boolean;
  mfaEnrolledAt: string | null;
  mfaBackupCodeHashes: string[] | null;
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

/** Stage 9 — frozen readiness evidence stored on a Form 5 certificate. */
export interface Form5EvidenceSnapshot {
  enrolmentId: string | null;
  courseId: string | null;
  courseName: string | null;
  prescribedTheoryHours: number | null;
  prescribedPracticalHours: number | null;
  completedTheoryHours: number;
  completedPracticalHours: number;
  completedSimulatorHours: number;
  completedLessons: number;
  presentCount: number;
  absentCount: number;
  attendancePct: number | null;
  totalGpsKm: number;
  avgTrustScore: number | null;
  minTrustScore: number | null;
  confirmedSessions: number;
  disputedSessions: number;
  unconfirmedSessions: number;
  totalSessions: number;
  distinctSkills: string[];
  missingFields: string[];
  readinessScore: number;
  capturedAt: string;
}

export type Form5Status = "SIGNED_OFF" | "ISSUED" | "REVOKED";

export interface Form5CertificateRecord {
  id: string;
  studentId: string;
  enrolmentId: string;
  courseId: string;
  branchId: string;
  status: Form5Status;
  certificateNo: string | null;
  signedOffByInstructorId: string;
  signedOffAt: string;
  signOffNotes: string | null;
  evidence: Form5EvidenceSnapshot;
  issuedAt: string | null;
  issuedByUserId: string | null;
  revokedAt: string | null;
  revokedByUserId: string | null;
  revokeReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  userId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown> | null;
  /** Stage 11 — hash chain (see services/audit-chain.ts). Null only for rows written before Stage 11. */
  prevHash: string | null;
  entryHash: string | null;
  createdAt: string;
}

export type ConsentSubjectType = "STUDENT" | "USER";
export type ConsentPurpose = "LESSON_GPS_TRACKING" | "SARATHI_APPLICATION" | "RTO_FILING" | "MARKETING";

export interface ConsentRecord {
  id: string;
  subjectType: ConsentSubjectType;
  subjectId: string;
  purpose: ConsentPurpose;
  granted: boolean;
  givenAt: string;
  givenByUserId: string;
  revokedAt: string | null;
  source: string | null;
}

/** Stage 11 — DPDP consent records. */
export interface ConsentRepository {
  record(input: {
    subjectType: ConsentSubjectType;
    subjectId: string;
    purpose: ConsentPurpose;
    granted: boolean;
    givenByUserId: string;
    source?: string | null;
  }): Promise<ConsentRecord>;
  latest(subjectType: ConsentSubjectType, subjectId: string, purpose: ConsentPurpose): Promise<ConsentRecord | null>;
  listBySubject(subjectType: ConsentSubjectType, subjectId: string): Promise<ConsentRecord[]>;
}

export interface PasswordResetTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

/** Stage 11 — single-use, expiring password-reset tokens (hash stored only). */
export interface PasswordResetTokenRepository {
  create(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<PasswordResetTokenRecord>;
  findByHash(tokenHash: string): Promise<PasswordResetTokenRecord | null>;
  markUsed(id: string): Promise<PasswordResetTokenRecord | null>;
  /** Deletes expired or already-used tokens; returns the count removed. */
  deleteExpired(): Promise<number>;
}

/** Stage 10 — Sarathi application number, stored only with explicit consent. */
export type SarathiApplicationKind = "LL" | "DL";
export type SarathiApplicationStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";

export interface SarathiApplicationRecord {
  id: string;
  studentId: string;
  branchId: string;
  kind: SarathiApplicationKind;
  applicationNo: string;
  /** Server-stamped when consent was given; consent is mandatory to store the number. */
  consentGivenAt: string;
  consentGivenByUserId: string;
  status: SarathiApplicationStatus;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Stage 10 — document checklist item (one row per student + document type). */
export type SarathiDocumentType =
  | "PROOF_OF_AGE"
  | "PROOF_OF_ADDRESS"
  | "PHOTOGRAPH"
  | "FORM_2"
  | "FORM_5"
  | "MEDICAL_CERTIFICATE_FORM_1A"
  | "LL_COPY"
  | "FEE_RECEIPT"
  | "OTHER";
export type SarathiDocumentStatus = "PENDING" | "SUBMITTED" | "VERIFIED" | "REJECTED";

export interface SarathiDocumentRecord {
  id: string;
  studentId: string;
  branchId: string;
  type: SarathiDocumentType;
  status: SarathiDocumentStatus;
  /** Optional reference to a file stored elsewhere; file bytes are never in the DB. */
  fileRef: string | null;
  notes: string | null;
  verifiedByUserId: string | null;
  verifiedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Stage 10 — fee-receipt metadata only; no payment credentials. */
export type FeePurpose = "LL_FEE" | "DL_FEE" | "TEST_FEE" | "OTHER";

export interface FeeReceiptRecord {
  id: string;
  studentId: string;
  branchId: string;
  receiptNo: string;
  amountPaise: number;
  paidAt: string;
  paymentFor: FeePurpose;
  paymentMethod: string | null;
  reference: string | null;
  recordedByUserId: string;
  createdAt: string;
  updatedAt: string;
}

export interface BranchRecord {
  id: string;
  name: string;
  city: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  /** Stage 7 — Form 11 school licence + premises. Null = not recorded. */
  schoolLicenceNo: string | null;
  schoolLicenceIssuingAuthority: string | null;
  schoolLicenceIssuedAt: string | null;
  schoolLicenceExpiry: string | null;
  premisesOwnership: PremisesOwnership | null;
  premisesAreaSqFt: number | null;
  classroomCapacity: number | null;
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
  /** Stage 7 — issuing RTO, licence class taught, years of experience. */
  licenceIssuingAuthority: string | null;
  licenceClass: VehicleClass | null;
  experienceYears: number | null;
}

export interface StudentRecord {
  id: string;
  userId: string | null;
  branchId: string;
  name: string;
  phone: string | null;
  /** Stage 7 — Form 14 register fields + learner licence details. */
  address: string | null;
  learnerLicenceNo: string | null;
  learnerLicenceIssuedAt: string | null;
  learnerLicenceExpiry: string | null;
  drivingLicenceNo: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VehicleRecord {
  id: string;
  branchId: string;
  registrationNo: string;
  label: string;
  transmission: string | null;
  /** Stage 7 — vehicle class, dual-control fitment, fitness expiry. */
  vehicleClass: VehicleClass | null;
  dualControl: boolean;
  fitnessExpiry: string | null;
  isActive: boolean;
}

export interface CourseRecord {
  id: string;
  name: string;
  totalLessons: number;
  plannedKmPerLesson: number | null;
  includesSimulator: boolean;
  includesClassroom: boolean;
  /** Stage 7 — prescribed syllabus hours (theory / practical). */
  theoryHours: number | null;
  practicalHours: number | null;
  syllabusVersion: string | null;
}

export interface LicenceStageRecord {
  id: string;
  studentId: string;
  stage: LicenceStageType;
  occurredAt: string;
  notes: string | null;
  /** Stage 7 — reference number for the stage event (e.g. LL number). */
  referenceNo: string | null;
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
  /** Stage 7 — lesson kind + attendance feed the Form 15 daily log. */
  lessonKind: LessonKind | null;
  attendanceStatus: AttendanceStatus | null;
  attendanceMarkedAt: string | null;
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
  /** Stage 11 (DPDP erasure): deactivates the account and replaces name/email/phone with non-identifying values. */
  anonymise(id: string): Promise<UserRecord | null>;
  /** Stage 11 — partial MFA update (secret, enabled flag, enrolment date, backup-code hashes). */
  updateMfa(
    id: string,
    input: Partial<Pick<UserRecord, "mfaSecretEncrypted" | "mfaEnabled" | "mfaEnrolledAt" | "mfaBackupCodeHashes">>,
  ): Promise<UserRecord | null>;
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

/** Stage 9 — Form 5 certificates (sign-off → issue → optional revoke). */
export interface Form5Repository {
  listByStudent(studentId: string): Promise<Form5CertificateRecord[]>;
  listByBranch(branchId: string, status?: Form5Status): Promise<Form5CertificateRecord[]>;
  getById(id: string): Promise<Form5CertificateRecord | null>;
  /** Latest certificate for an enrolment in the given status, if any. */
  getLatestByEnrolment(enrolmentId: string, status: Form5Status): Promise<Form5CertificateRecord | null>;
  createSignOff(input: {
    studentId: string;
    enrolmentId: string;
    courseId: string;
    branchId: string;
    signedOffByInstructorId: string;
    signOffNotes?: string | null;
    evidence: Form5EvidenceSnapshot;
  }): Promise<Form5CertificateRecord>;
  issue(id: string, input: { certificateNo: string; issuedByUserId: string; evidence: Form5EvidenceSnapshot }): Promise<Form5CertificateRecord | null>;
  revoke(id: string, input: { revokedByUserId: string; reason: string }): Promise<Form5CertificateRecord | null>;
}

/** Stage 10 — Sarathi applications (consent-based application numbers). */
export interface SarathiApplicationRepository {
  listByStudent(studentId: string): Promise<SarathiApplicationRecord[]>;
  listByBranch(branchId: string): Promise<SarathiApplicationRecord[]>;
  getById(id: string): Promise<SarathiApplicationRecord | null>;
  getByApplicationNo(applicationNo: string): Promise<SarathiApplicationRecord | null>;
  create(input: {
    studentId: string;
    branchId: string;
    kind: SarathiApplicationKind;
    applicationNo: string;
    consentGivenByUserId: string;
    status?: SarathiApplicationStatus;
    notes?: string | null;
  }): Promise<SarathiApplicationRecord>;
  updateStatus(id: string, status: SarathiApplicationStatus): Promise<SarathiApplicationRecord | null>;
  /** Stage 11 (DPDP erasure): deletes the student's application-number records (consent proof lives in ConsentRecord). */
  deleteByStudent(studentId: string): Promise<number>;
}

/** Stage 10 — Sarathi document checklist (upsert per student + type). */
export interface SarathiDocumentRepository {
  listByStudent(studentId: string): Promise<SarathiDocumentRecord[]>;
  listByBranch(branchId: string): Promise<SarathiDocumentRecord[]>;
  getById(id: string): Promise<SarathiDocumentRecord | null>;
  upsert(input: {
    studentId: string;
    branchId: string;
    type: SarathiDocumentType;
    status: SarathiDocumentStatus;
    fileRef?: string | null;
    notes?: string | null;
  }): Promise<SarathiDocumentRecord>;
  /** Marks a document VERIFIED (or another status) with verifier + timestamp. */
  updateStatus(
    id: string,
    input: { status: SarathiDocumentStatus; verifiedByUserId?: string | null },
  ): Promise<SarathiDocumentRecord | null>;
  /** Stage 11 (DPDP erasure): deletes the student's document-checklist rows. */
  deleteByStudent(studentId: string): Promise<number>;
}

/** Stage 10 — fee receipts (metadata only). */
export interface FeeReceiptRepository {
  listByStudent(studentId: string): Promise<FeeReceiptRecord[]>;
  listByBranch(branchId: string): Promise<FeeReceiptRecord[]>;
  getByReceiptNo(receiptNo: string): Promise<FeeReceiptRecord | null>;
  create(input: {
    studentId: string;
    branchId: string;
    receiptNo: string;
    amountPaise: number;
    paidAt: string;
    paymentFor: FeePurpose;
    paymentMethod?: string | null;
    reference?: string | null;
    recordedByUserId: string;
  }): Promise<FeeReceiptRecord>;
  /** Stage 11 (DPDP erasure): deletes the student's fee-receipt metadata rows. */
  deleteByStudent(studentId: string): Promise<number>;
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
  /** All rows in chain order (oldest first) for export/verification. */
  listAll(): Promise<AuditLogRecord[]>;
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
    licenceIssuingAuthority?: string;
    licenceClass?: VehicleClass;
    experienceYears?: number;
  }): Promise<InstructorRecord>;
  update(
    id: string,
    input: {
      name?: string;
      branchId?: string;
      licenceNumber?: string;
      licenceExpiry?: string;
      licenceIssuingAuthority?: string;
      licenceClass?: VehicleClass | null;
      experienceYears?: number | null;
    },
  ): Promise<InstructorRecord | null>;
}

export interface StudentRepository {
  list(query: ListQuery): Promise<Page<StudentRecord>>;
  getById(id: string): Promise<StudentRecord | null>;
  create(input: {
    name: string;
    branchId: string;
    phone?: string;
    address?: string;
    learnerLicenceNo?: string;
    learnerLicenceIssuedAt?: string;
    learnerLicenceExpiry?: string;
    drivingLicenceNo?: string;
  }): Promise<StudentRecord>;
  update(
    id: string,
    input: {
      name?: string;
      branchId?: string;
      phone?: string | null;
      address?: string | null;
      learnerLicenceNo?: string | null;
      learnerLicenceIssuedAt?: string | null;
      learnerLicenceExpiry?: string | null;
      drivingLicenceNo?: string | null;
    },
  ): Promise<StudentRecord | null>;
}

export interface VehicleRepository {
  list(query: ListQuery): Promise<Page<VehicleRecord>>;
  getById(id: string): Promise<VehicleRecord | null>;
  create(input: {
    branchId: string;
    registrationNo: string;
    label: string;
    transmission?: string;
    vehicleClass?: VehicleClass;
    dualControl?: boolean;
    fitnessExpiry?: string;
  }): Promise<VehicleRecord>;
  update(
    id: string,
    input: {
      branchId?: string;
      registrationNo?: string;
      label?: string;
      transmission?: string;
      vehicleClass?: VehicleClass | null;
      dualControl?: boolean;
      fitnessExpiry?: string | null;
      isActive?: boolean;
    },
  ): Promise<VehicleRecord | null>;
}

/** Stage 7 — licence-stage history per student (Form 14 / Sarathi workflow). */
export interface PaymentRecord {
  id: string;
  studentId: string;
  amountPaise: number;
  method: string;
  paidAt: string;
  reference: string | null;
}

/** Stage 11 — read-only: payments are financial records, listed for DPDP export and retained on erasure. */
export interface PaymentRepository {
  listByStudent(studentId: string): Promise<PaymentRecord[]>;
}

export interface LicenceStageRepository {
  listByStudent(studentId: string): Promise<LicenceStageRecord[]>;
  create(input: {
    studentId: string;
    stage: LicenceStageType;
    occurredAt: string;
    notes?: string;
    referenceNo?: string;
  }): Promise<LicenceStageRecord>;
  /** Stage 11 (DPDP erasure): nulls licence-number references for a student; stage history itself is retained. */
  clearReferenceNos(studentId: string): Promise<number>;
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
    lessonKind?: LessonKind | null;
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
      lessonKind: LessonKind | null;
      attendanceStatus: AttendanceStatus | null;
      attendanceMarkedAt: string | null;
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
  /** Stage 11 (DPDP erasure): deletes every raw GPS point of the student's sessions; summaries stay. */
  deleteGpsPointsByStudent(studentId: string): Promise<number>;
}

export interface Repositories {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  payments: PaymentRepository;
  passwordResetTokens: PasswordResetTokenRepository;
  consents: ConsentRepository;
  branches: BranchRepository;
  instructors: InstructorRepository;
  students: StudentRepository;
  vehicles: VehicleRepository;
  courses: CourseRepository;
  enrolments: EnrolmentRepository;
  lessons: LessonRepository;
  lessonSessions: LessonSessionRepository;
  licenceStages: LicenceStageRepository;
  form5Certificates: Form5Repository;
  sarathiApplications: SarathiApplicationRepository;
  sarathiDocuments: SarathiDocumentRepository;
  feeReceipts: FeeReceiptRepository;
  auditLogs: AuditLogRepository;
  /** "prisma" in production wiring, "memory" for local dev/tests. */
  kind: "prisma" | "memory";
  /** Readiness probe used by GET /api/ready. */
  healthCheck(): Promise<{ ok: boolean; detail: string }>;
}
