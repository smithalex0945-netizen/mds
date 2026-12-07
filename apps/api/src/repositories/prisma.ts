import { randomInt, randomUUID } from "node:crypto";
import { AUDIT_CHAIN_GENESIS, computeAuditEntryHash } from "../services/audit-chain";
import {
  ConflictError,
  type AuditLogRecord,
  type BranchRecord,
  type ConsentRecord,
  type CourseRecord,
  type EnrolmentRecord,
  type FeeReceiptRecord,
  type Form5CertificateRecord,
  type Form5EvidenceSnapshot,
  type GpsPointRecord,
  type InstructorRecord,
  type LessonRecord,
  type LessonSessionRecord,
  type LicenceStageRecord,
  type Page,
  type PasswordResetTokenRecord,
  type PaymentRecord,
  type RefreshTokenRecord,
  type Repositories,
  type SarathiApplicationRecord,
  type SarathiDocumentRecord,
  type StudentRecord,
  type UserRecord,
  type VehicleRecord,
} from "./types";

/**
 * Structural subset of the generated Prisma client used by these repositories.
 * Declaring it locally keeps typechecking independent of `prisma generate`;
 * the runtime client is loaded dynamically when DATABASE_URL is configured.
 */
interface Delegate<Row> {
  findMany(args?: Record<string, unknown>): Promise<Row[]>;
  findUnique(args: Record<string, unknown>): Promise<Row | null>;
  create(args: Record<string, unknown>): Promise<Row>;
  update(args: Record<string, unknown>): Promise<Row>;
  count(args?: Record<string, unknown>): Promise<number>;
  deleteMany(args?: Record<string, unknown>): Promise<{ count: number }>;
  updateMany(args?: Record<string, unknown>): Promise<{ count: number }>;
}

interface PrismaLike {
  $queryRaw(query: TemplateStringsArray, ...values: unknown[]): Promise<unknown>;
  $transaction<T>(fn: (tx: PrismaLike) => Promise<T>): Promise<T>;
  user: Delegate<Record<string, unknown>>;
  refreshToken: Delegate<Record<string, unknown>>;
  passwordResetToken: Delegate<Record<string, unknown>>;
  consentRecord: Delegate<Record<string, unknown>>;
  branch: Delegate<Record<string, unknown>>;
  instructor: Delegate<Record<string, unknown>>;
  student: Delegate<Record<string, unknown>>;
  vehicle: Delegate<Record<string, unknown>>;
  course: Delegate<Record<string, unknown>>;
  studentCourse: Delegate<Record<string, unknown>>;
  lesson: Delegate<Record<string, unknown>>;
  lessonSession: Delegate<Record<string, unknown>>;
  licenceStage: Delegate<Record<string, unknown>>;
  form5Certificate: Delegate<Record<string, unknown>>;
  sarathiApplication: Delegate<Record<string, unknown>>;
  sarathiDocument: Delegate<Record<string, unknown>>;
  feeReceipt: Delegate<Record<string, unknown>>;
  gpsPoint: Delegate<Record<string, unknown>>;
  payment: Delegate<Record<string, unknown>>;
  lessonSkill: Delegate<Record<string, unknown>>;
  sessionException: Delegate<Record<string, unknown>>;
  auditLog: Delegate<Record<string, unknown>>;
}

const iso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value ?? new Date(0).toISOString());
const isoOrNull = (value: unknown): string | null => (value == null ? null : iso(value));
const strOrNull = (value: unknown): string | null => (value == null ? null : String(value));
const numOrNull = (value: unknown): number | null => (value == null ? null : Number(value));

function toUser(row: Record<string, unknown>): UserRecord {
  return {
    id: String(row.id),
    branchId: strOrNull(row.branchId),
    name: String(row.name),
    email: strOrNull(row.email),
    phone: strOrNull(row.phone),
    passwordHash: strOrNull(row.passwordHash),
    role: row.role as UserRecord["role"],
    isActive: Boolean(row.isActive),
    tokenVersion: Number(row.tokenVersion ?? 1),
    mfaSecretEncrypted: strOrNull(row.mfaSecretEncrypted),
    mfaEnabled: Boolean(row.mfaEnabled),
    mfaEnrolledAt: isoOrNull(row.mfaEnrolledAt),
    mfaBackupCodeHashes: Array.isArray(row.mfaBackupCodeHashes) ? (row.mfaBackupCodeHashes as string[]) : null,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toBranch(row: Record<string, unknown>): BranchRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    city: String(row.city),
    address: strOrNull(row.address),
    latitude: numOrNull(row.latitude),
    longitude: numOrNull(row.longitude),
    schoolLicenceNo: strOrNull(row.schoolLicenceNo),
    schoolLicenceIssuingAuthority: strOrNull(row.schoolLicenceIssuingAuthority),
    schoolLicenceIssuedAt: isoOrNull(row.schoolLicenceIssuedAt),
    schoolLicenceExpiry: isoOrNull(row.schoolLicenceExpiry),
    premisesOwnership: (row.premisesOwnership as BranchRecord["premisesOwnership"]) ?? null,
    premisesAreaSqFt: numOrNull(row.premisesAreaSqFt),
    classroomCapacity: row.classroomCapacity == null ? null : Number(row.classroomCapacity),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toInstructor(row: Record<string, unknown>): InstructorRecord {
  const user = (row.user ?? {}) as Record<string, unknown>;
  return {
    id: String(row.id),
    userId: String(row.userId),
    branchId: String(row.branchId),
    name: String(user.name ?? ""),
    email: strOrNull(user.email),
    licenceNumber: strOrNull(row.licenceNumber),
    licenceExpiry: isoOrNull(row.licenceExpiry),
    licenceIssuingAuthority: strOrNull(row.licenceIssuingAuthority),
    licenceClass: (row.licenceClass as InstructorRecord["licenceClass"]) ?? null,
    experienceYears: row.experienceYears == null ? null : Number(row.experienceYears),
  };
}

function toStudent(row: Record<string, unknown>): StudentRecord {
  return {
    id: String(row.id),
    userId: strOrNull(row.userId),
    branchId: String(row.branchId),
    name: String(row.name),
    phone: strOrNull(row.phone),
    address: strOrNull(row.address),
    learnerLicenceNo: strOrNull(row.learnerLicenceNo),
    learnerLicenceIssuedAt: isoOrNull(row.learnerLicenceIssuedAt),
    learnerLicenceExpiry: isoOrNull(row.learnerLicenceExpiry),
    drivingLicenceNo: strOrNull(row.drivingLicenceNo),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toVehicle(row: Record<string, unknown>): VehicleRecord {
  return {
    id: String(row.id),
    branchId: String(row.branchId),
    registrationNo: String(row.registrationNo),
    label: String(row.label),
    transmission: strOrNull(row.transmission),
    vehicleClass: (row.vehicleClass as VehicleRecord["vehicleClass"]) ?? null,
    dualControl: Boolean(row.dualControl),
    fitnessExpiry: isoOrNull(row.fitnessExpiry),
    isActive: Boolean(row.isActive),
  };
}

function toCourse(row: Record<string, unknown>): CourseRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    totalLessons: Number(row.totalLessons),
    plannedKmPerLesson: numOrNull(row.plannedKmPerLesson),
    includesSimulator: Boolean(row.includesSimulator),
    includesClassroom: Boolean(row.includesClassroom),
    theoryHours: numOrNull(row.theoryHours),
    practicalHours: numOrNull(row.practicalHours),
    syllabusVersion: strOrNull(row.syllabusVersion),
  };
}

function toEnrolment(row: Record<string, unknown>): EnrolmentRecord {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    courseId: String(row.courseId),
    enrolledAt: iso(row.enrolledAt),
    completedAt: isoOrNull(row.completedAt),
  };
}

function toRefreshToken(row: Record<string, unknown>): RefreshTokenRecord {
  return {
    id: String(row.id),
    userId: String(row.userId),
    familyId: String(row.familyId ?? row.id),
    replacedById: strOrNull(row.replacedById),
    tokenHash: String(row.tokenHash),
    expiresAt: iso(row.expiresAt),
    revokedAt: isoOrNull(row.revokedAt),
    createdAt: iso(row.createdAt),
  };
}

function toAuditLog(row: Record<string, unknown>): AuditLogRecord {
  return {
    id: String(row.id),
    userId: strOrNull(row.userId),
    action: String(row.action),
    entityType: String(row.entityType),
    entityId: strOrNull(row.entityId),
    metadata: (row.metadata as Record<string, unknown> | null) ?? null,
    prevHash: strOrNull(row.prevHash),
    entryHash: strOrNull(row.entryHash),
    createdAt: iso(row.createdAt),
  };
}

function toPayment(row: Record<string, unknown>): PaymentRecord {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    amountPaise: Number(row.amountPaise),
    method: String(row.method),
    paidAt: iso(row.paidAt),
    reference: strOrNull(row.reference),
  };
}

function toConsentRecord(row: Record<string, unknown>): ConsentRecord {
  return {
    id: String(row.id),
    subjectType: row.subjectType as ConsentRecord["subjectType"],
    subjectId: String(row.subjectId),
    purpose: row.purpose as ConsentRecord["purpose"],
    granted: Boolean(row.granted),
    givenAt: iso(row.givenAt),
    givenByUserId: String(row.givenByUserId),
    revokedAt: isoOrNull(row.revokedAt),
    source: strOrNull(row.source),
  };
}

function toPasswordResetToken(row: Record<string, unknown>): PasswordResetTokenRecord {
  return {
    id: String(row.id),
    userId: String(row.userId),
    tokenHash: String(row.tokenHash),
    expiresAt: iso(row.expiresAt),
    usedAt: isoOrNull(row.usedAt),
    createdAt: iso(row.createdAt),
  };
}

function toLesson(row: Record<string, unknown>): LessonRecord {
  return {
    id: String(row.id),
    branchId: String(row.branchId),
    instructorId: String(row.instructorId),
    studentId: String(row.studentId),
    vehicleId: String(row.vehicleId),
    studentCourseId: strOrNull(row.studentCourseId),
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
    plannedKm: numOrNull(row.plannedKm),
    status: row.status === "ACTIVE" ? "IN_PROGRESS" : (row.status as LessonRecord["status"]),
    lessonKind: (row.lessonKind as LessonRecord["lessonKind"]) ?? null,
    attendanceStatus: (row.attendanceStatus as LessonRecord["attendanceStatus"]) ?? null,
    attendanceMarkedAt: isoOrNull(row.attendanceMarkedAt),
    checkInCode: String(row.checkInCode ?? ""),
    checkInExpiresAt: iso(row.checkInExpiresAt ?? row.endsAt),
    checkInAttempts: Number(row.checkInAttempts ?? 0),
    checkInLockedUntil: isoOrNull(row.checkInLockedUntil),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toLessonSession(row: Record<string, unknown>): LessonSessionRecord {
  const lesson = (row.lesson ?? {}) as Record<string, unknown>;
  const skills = Array.isArray(row.skills)
    ? row.skills.map((s) => String((s as Record<string, unknown>).skill ?? ""))
    : [];
  const exceptions = Array.isArray(row.exceptions)
    ? row.exceptions.map((e) => String((e as Record<string, unknown>).code ?? ""))
    : [];
  return {
    id: String(row.id),
    lessonId: String(row.lessonId),
    instructorId: String(row.instructorId),
    studentId: String(row.studentId),
    vehicleId: String(row.vehicleId),
    branchId: String(lesson.branchId ?? row.branchId ?? ""),
    status: row.status as LessonSessionRecord["status"],
    startedAt: iso(row.startedAt),
    endedAt: isoOrNull(row.endedAt),
    studentCheckedIn: Boolean(row.studentCheckedIn),
    studentConfirmed: Boolean(row.studentConfirmed),
    studentConfirmedAt: isoOrNull(row.studentConfirmedAt),
    studentDisputedAt: isoOrNull(row.studentDisputedAt),
    disputeReason: strOrNull(row.disputeReason),
    odometerStartKm: numOrNull(row.odometerStartKm),
    odometerEndKm: numOrNull(row.odometerEndKm),
    gpsDistanceKm: numOrNull(row.gpsDistanceKm),
    durationSeconds: row.durationSeconds == null ? null : Number(row.durationSeconds),
    trustScore: row.trustScore == null ? null : Number(row.trustScore),
    instructorNotes: strOrNull(row.instructorNotes),
    skills,
    exceptions,
    lastPointAt: isoOrNull(row.lastPointAt),
    createdAt: iso(row.createdAt ?? row.startedAt),
    updatedAt: iso(row.updatedAt ?? row.startedAt),
  };
}

function toForm5(row: Record<string, unknown>): Form5CertificateRecord {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    enrolmentId: String(row.enrolmentId),
    courseId: String(row.courseId),
    branchId: String(row.branchId),
    status: row.status as Form5CertificateRecord["status"],
    certificateNo: strOrNull(row.certificateNo),
    signedOffByInstructorId: String(row.signedOffByInstructorId),
    signedOffAt: iso(row.signedOffAt),
    signOffNotes: strOrNull(row.signOffNotes),
    evidence: row.evidence as Form5EvidenceSnapshot,
    issuedAt: isoOrNull(row.issuedAt),
    issuedByUserId: strOrNull(row.issuedByUserId),
    revokedAt: isoOrNull(row.revokedAt),
    revokedByUserId: strOrNull(row.revokedByUserId),
    revokeReason: strOrNull(row.revokeReason),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toLicenceStage(row: Record<string, unknown>): LicenceStageRecord {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    stage: row.stage as LicenceStageRecord["stage"],
    occurredAt: iso(row.occurredAt),
    notes: strOrNull(row.notes),
    referenceNo: strOrNull(row.referenceNo),
  };
}

/** Stage 10 — Sarathi application (consent-based application number). */
function toSarathiApplication(row: Record<string, unknown>): SarathiApplicationRecord {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    branchId: String(row.branchId),
    kind: row.kind as SarathiApplicationRecord["kind"],
    applicationNo: String(row.applicationNo),
    consentGivenAt: iso(row.consentGivenAt),
    consentGivenByUserId: String(row.consentGivenByUserId),
    status: row.status as SarathiApplicationRecord["status"],
    notes: strOrNull(row.notes),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

/** Stage 10 — Sarathi document checklist item. */
function toSarathiDocument(row: Record<string, unknown>): SarathiDocumentRecord {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    branchId: String(row.branchId),
    type: row.type as SarathiDocumentRecord["type"],
    status: row.status as SarathiDocumentRecord["status"],
    fileRef: strOrNull(row.fileRef),
    notes: strOrNull(row.notes),
    verifiedByUserId: strOrNull(row.verifiedByUserId),
    verifiedAt: isoOrNull(row.verifiedAt),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

/** Stage 10 — fee receipt (metadata only). */
function toFeeReceipt(row: Record<string, unknown>): FeeReceiptRecord {
  return {
    id: String(row.id),
    studentId: String(row.studentId),
    branchId: String(row.branchId),
    receiptNo: String(row.receiptNo),
    amountPaise: Number(row.amountPaise),
    paidAt: iso(row.paidAt),
    paymentFor: row.paymentFor as FeeReceiptRecord["paymentFor"],
    paymentMethod: strOrNull(row.paymentMethod),
    reference: strOrNull(row.reference),
    recordedByUserId: String(row.recordedByUserId),
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

function toGpsPoint(row: Record<string, unknown>): GpsPointRecord {
  return {
    sessionId: String(row.sessionId),
    seq: Number(row.seq),
    timestamp: iso(row.timestamp),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    accuracyMeters: numOrNull(row.accuracyMeters) ?? undefined,
    speedMps: numOrNull(row.speedMps) ?? undefined,
    headingDegrees: numOrNull(row.headingDegrees) ?? undefined,
    batteryLevel: numOrNull(row.batteryLevel) ?? undefined,
    isMock: Boolean(row.isMock),
    uploadedAt: iso(row.uploadedAt),
  };
}

const SESSION_INCLUDE = { lesson: true, skills: true, exceptions: true };

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

async function pageOf<Row, T>(
  delegate: Delegate<Row>,
  where: Record<string, unknown>,
  query: { page: number; pageSize: number },
  map: (row: Row) => T,
  extra: Record<string, unknown> = {},
): Promise<Page<T>> {
  const [rows, total] = await Promise.all([
    delegate.findMany({ where, skip: (query.page - 1) * query.pageSize, take: query.pageSize, ...extra }),
    delegate.count({ where }),
  ]);
  return { data: rows.map(map), total, page: query.page, pageSize: query.pageSize };
}

export async function createPrismaRepositories(): Promise<Repositories> {
  // Loaded dynamically so typechecking and in-memory tests do not require a
  // generated Prisma client. Production wiring must run `prisma generate`
  // and migrations before DATABASE_URL is set.
  const moduleName = "@prisma/client";
  const mod = (await import(/* @vite-ignore */ moduleName)) as {
    PrismaClient: new () => PrismaLike;
  };
  const prisma = new mod.PrismaClient();

  return {
    kind: "prisma",
    async healthCheck() {
      try {
        await prisma.$queryRaw`SELECT 1`;
      } catch {
        return { ok: false, detail: "database query failed" };
      }
      try {
        await prisma.$queryRaw`SELECT postgis_version()`;
      } catch {
        return { ok: false, detail: "PostGIS extension not available" };
      }
      return { ok: true, detail: "postgres + postgis reachable" };
    },
    users: {
      async findByEmail(email) {
        const row = await prisma.user.findUnique({ where: { email } });
        return row ? toUser(row) : null;
      },
      async findById(id) {
        const row = await prisma.user.findUnique({ where: { id } });
        return row ? toUser(row) : null;
      },
      async create(input) {
        try {
          return toUser(await prisma.user.create({ data: input }));
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictError("Email already registered");
          throw error;
        }
      },
      async updatePassword(id, passwordHash) {
        const existing = await prisma.user.findUnique({ where: { id } });
        if (!existing) return null;
        return toUser(
          await prisma.user.update({
            where: { id },
            data: { passwordHash, tokenVersion: { increment: 1 } },
          }),
        );
      },
      async updateMfa(id, input) {
        const existing = await prisma.user.findUnique({ where: { id } });
        if (!existing) return null;
        return toUser(await prisma.user.update({ where: { id }, data: { ...input } }));
      },
      async anonymise(id) {
        const existing = await prisma.user.findUnique({ where: { id } });
        if (!existing) return null;
        return toUser(
          await prisma.user.update({
            where: { id },
            data: {
              name: "Erased user",
              email: null,
              phone: null,
              passwordHash: null,
              isActive: false,
              tokenVersion: { increment: 1 },
              mfaSecretEncrypted: null,
              mfaEnabled: false,
              mfaEnrolledAt: null,
              mfaBackupCodeHashes: null,
            },
          }),
        );
      },
    },
    passwordResetTokens: {
      async create(input) {
        return toPasswordResetToken(
          await prisma.passwordResetToken.create({
            data: { userId: input.userId, tokenHash: input.tokenHash, expiresAt: input.expiresAt },
          }),
        );
      },
      async findByHash(tokenHash) {
        const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash } });
        return row ? toPasswordResetToken(row) : null;
      },
      async markUsed(id) {
        const existing = await prisma.passwordResetToken.findUnique({ where: { id } });
        if (!existing) return null;
        return toPasswordResetToken(
          await prisma.passwordResetToken.update({ where: { id }, data: { usedAt: new Date() } }),
        );
      },
      async deleteExpired() {
        const result = await prisma.passwordResetToken.deleteMany({
          where: { OR: [{ usedAt: { not: null } }, { expiresAt: { lte: new Date() } }] },
        });
        return result.count;
      },
    },
    consents: {
      async record(input) {
        return toConsentRecord(
          await prisma.consentRecord.create({
            data: {
              subjectType: input.subjectType,
              subjectId: input.subjectId,
              purpose: input.purpose,
              granted: input.granted,
              givenByUserId: input.givenByUserId,
              revokedAt: input.granted ? null : new Date(),
              source: input.source ?? null,
            },
          }),
        );
      },
      async latest(subjectType, subjectId, purpose) {
        const rows = await prisma.consentRecord.findMany({
          where: { subjectType, subjectId, purpose },
          orderBy: [{ givenAt: "desc" }, { id: "desc" }],
          take: 1,
        });
        return rows[0] ? toConsentRecord(rows[0]) : null;
      },
      async listBySubject(subjectType, subjectId) {
        const rows = await prisma.consentRecord.findMany({
          where: { subjectType, subjectId },
          orderBy: [{ givenAt: "asc" }, { id: "asc" }],
        });
        return rows.map(toConsentRecord);
      },
    },
    refreshTokens: {
      async create(input) {
        return toRefreshToken(
          await prisma.refreshToken.create({
            data: {
              userId: input.userId,
              familyId: input.familyId ?? randomUUID(),
              tokenHash: input.tokenHash,
              expiresAt: input.expiresAt,
            },
          }),
        );
      },
      async findByHash(tokenHash) {
        const row = await prisma.refreshToken.findUnique({ where: { tokenHash } });
        return row ? toRefreshToken(row) : null;
      },
      async revoke(id, replacedById) {
        await prisma.refreshToken.update({
          where: { id },
          data: { revokedAt: new Date(), ...(replacedById ? { replacedById } : {}) },
        });
      },
      async revokeFamily(familyId) {
        await prisma.refreshToken.updateMany({
          where: { familyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      },
      async revokeAllForUser(userId) {
        await prisma.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      },
      async rotate(input) {
        return prisma.$transaction(async (tx) => {
          const revoked = await tx.refreshToken.updateMany({
            where: { id: input.presentedId, revokedAt: null, expiresAt: { gt: new Date() } },
            data: { revokedAt: new Date() },
          });
          if (revoked.count !== 1) return null;
          const created = await tx.refreshToken.create({
            data: {
              userId: input.userId,
              familyId: input.familyId,
              tokenHash: input.tokenHash,
              expiresAt: input.expiresAt,
            },
          });
          await tx.refreshToken.update({
            where: { id: input.presentedId },
            data: { replacedById: created.id },
          });
          return toRefreshToken(created);
        });
      },
    },
    payments: {
      async listByStudent(studentId) {
        const rows = await prisma.payment.findMany({ where: { studentId }, orderBy: { paidAt: "desc" } });
        return rows.map(toPayment);
      },
    },
    auditLogs: {
      async create(input) {
        // Chain inside one transaction: read the previous hash and insert
        // the new link together. Under concurrent writers on multiple
        // instances two inserts can still read the same previous hash
        // (forked chain); single-instance deployment is the pilot
        // constraint, and GET /audit/verify detects a fork.
        return prisma.$transaction(async (tx) => {
          const last = await tx.auditLog.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 1 });
          const prevHash = last[0] ? String(last[0].entryHash ?? AUDIT_CHAIN_GENESIS) : AUDIT_CHAIN_GENESIS;
          const createdAt = new Date();
          const entryHash = computeAuditEntryHash({
            prevHash,
            createdAt: createdAt.toISOString(),
            userId: input.userId,
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId ?? null,
            metadata: input.metadata ?? null,
          });
          return toAuditLog(
            await tx.auditLog.create({
              data: {
                userId: input.userId,
                action: input.action,
                entityType: input.entityType,
                entityId: input.entityId ?? null,
                metadata: input.metadata ?? null,
                prevHash,
                entryHash,
                createdAt,
              },
            }),
          );
        });
      },
      async list(limit = 100) {
        const rows = await prisma.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: limit });
        return rows.map(toAuditLog).reverse();
      },
      async listAll() {
        const rows = await prisma.auditLog.findMany({ orderBy: [{ createdAt: "asc" }, { id: "asc" }] });
        return rows.map(toAuditLog);
      },
    },
    branches: {
      async list(query) {
        const where: Record<string, unknown> = {};
        if (query.branchId) where.id = query.branchId;
        if (query.search) where.name = { contains: query.search, mode: "insensitive" };
        return pageOf(prisma.branch, where, query, toBranch);
      },
      async getById(id) {
        const row = await prisma.branch.findUnique({ where: { id } });
        return row ? toBranch(row) : null;
      },
      async create(input) {
        // Stage 7 date fields arrive as ISO strings; Prisma accepts them,
        // but convert explicitly like the other date fields in this file.
        const { schoolLicenceIssuedAt, schoolLicenceExpiry, ...rest } = input;
        return toBranch(
          await prisma.branch.create({
            data: {
              ...rest,
              ...(schoolLicenceIssuedAt ? { schoolLicenceIssuedAt: new Date(schoolLicenceIssuedAt) } : {}),
              ...(schoolLicenceExpiry ? { schoolLicenceExpiry: new Date(schoolLicenceExpiry) } : {}),
            },
          }),
        );
      },
      async update(id, input) {
        const existing = await prisma.branch.findUnique({ where: { id } });
        if (!existing) return null;
        const { schoolLicenceIssuedAt, schoolLicenceExpiry, ...rest } = input;
        return toBranch(
          await prisma.branch.update({
            where: { id },
            data: {
              ...rest,
              ...(schoolLicenceIssuedAt !== undefined
                ? { schoolLicenceIssuedAt: schoolLicenceIssuedAt ? new Date(schoolLicenceIssuedAt) : null }
                : {}),
              ...(schoolLicenceExpiry !== undefined
                ? { schoolLicenceExpiry: schoolLicenceExpiry ? new Date(schoolLicenceExpiry) : null }
                : {}),
            },
          }),
        );
      },
    },
    instructors: {
      async list(query) {
        const where: Record<string, unknown> = {};
        if (query.branchId) where.branchId = query.branchId;
        if (query.search) where.user = { name: { contains: query.search, mode: "insensitive" } };
        return pageOf(prisma.instructor, where, query, toInstructor, { include: { user: true } });
      },
      async getById(id) {
        const row = await prisma.instructor.findUnique({ where: { id }, include: { user: true } });
        return row ? toInstructor(row) : null;
      },
      async findByUserId(userId) {
        const row = await prisma.instructor.findUnique({ where: { userId }, include: { user: true } });
        return row ? toInstructor(row) : null;
      },
      async create(input) {
        try {
          const user = await prisma.user.create({
            data: {
              branchId: input.branchId,
              name: input.name,
              email: input.email,
              passwordHash: input.passwordHash,
              role: "INSTRUCTOR",
            },
          });
          const row = await prisma.instructor.create({
            data: {
              userId: String(user.id),
              branchId: input.branchId,
              licenceNumber: input.licenceNumber ?? null,
              licenceExpiry: input.licenceExpiry ? new Date(input.licenceExpiry) : null,
              licenceIssuingAuthority: input.licenceIssuingAuthority ?? null,
              licenceClass: input.licenceClass ?? null,
              experienceYears: input.experienceYears ?? null,
            },
            include: { user: true },
          });
          return toInstructor(row);
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictError("Email already registered");
          throw error;
        }
      },
      async update(id, input) {
        const existing = await prisma.instructor.findUnique({ where: { id }, include: { user: true } });
        if (!existing) return null;
        if (input.name || input.branchId) {
          await prisma.user.update({
            where: { id: String(existing.userId) },
            data: { ...(input.name ? { name: input.name } : {}), ...(input.branchId ? { branchId: input.branchId } : {}) },
          });
        }
        const row = await prisma.instructor.update({
          where: { id },
          data: {
            ...(input.branchId ? { branchId: input.branchId } : {}),
            ...(input.licenceNumber !== undefined ? { licenceNumber: input.licenceNumber } : {}),
            ...(input.licenceExpiry !== undefined
              ? { licenceExpiry: input.licenceExpiry ? new Date(input.licenceExpiry) : null }
              : {}),
            ...(input.licenceIssuingAuthority !== undefined
              ? { licenceIssuingAuthority: input.licenceIssuingAuthority }
              : {}),
            ...(input.licenceClass !== undefined ? { licenceClass: input.licenceClass } : {}),
            ...(input.experienceYears !== undefined ? { experienceYears: input.experienceYears } : {}),
          },
          include: { user: true },
        });
        return toInstructor(row);
      },
    },
    students: {
      async list(query) {
        const where: Record<string, unknown> = {};
        if (query.branchId) where.branchId = query.branchId;
        if (query.search) where.name = { contains: query.search, mode: "insensitive" };
        return pageOf(prisma.student, where, query, toStudent);
      },
      async getById(id) {
        const row = await prisma.student.findUnique({ where: { id } });
        return row ? toStudent(row) : null;
      },
      async create(input) {
        return toStudent(
          await prisma.student.create({
            data: {
              name: input.name,
              branchId: input.branchId,
              phone: input.phone ?? null,
              address: input.address ?? null,
              learnerLicenceNo: input.learnerLicenceNo ?? null,
              learnerLicenceIssuedAt: input.learnerLicenceIssuedAt ? new Date(input.learnerLicenceIssuedAt) : null,
              learnerLicenceExpiry: input.learnerLicenceExpiry ? new Date(input.learnerLicenceExpiry) : null,
              drivingLicenceNo: input.drivingLicenceNo ?? null,
            },
          }),
        );
      },
      async update(id, input) {
        const existing = await prisma.student.findUnique({ where: { id } });
        if (!existing) return null;
        const { learnerLicenceIssuedAt, learnerLicenceExpiry, ...rest } = input;
        return toStudent(
          await prisma.student.update({
            where: { id },
            data: {
              ...rest,
              ...(learnerLicenceIssuedAt !== undefined
                ? { learnerLicenceIssuedAt: learnerLicenceIssuedAt ? new Date(learnerLicenceIssuedAt) : null }
                : {}),
              ...(learnerLicenceExpiry !== undefined
                ? { learnerLicenceExpiry: learnerLicenceExpiry ? new Date(learnerLicenceExpiry) : null }
                : {}),
            },
          }),
        );
      },
    },
    vehicles: {
      async list(query) {
        const where: Record<string, unknown> = {};
        if (query.branchId) where.branchId = query.branchId;
        if (query.search) {
          where.OR = [
            { label: { contains: query.search, mode: "insensitive" } },
            { registrationNo: { contains: query.search, mode: "insensitive" } },
          ];
        }
        return pageOf(prisma.vehicle, where, query, toVehicle);
      },
      async getById(id) {
        const row = await prisma.vehicle.findUnique({ where: { id } });
        return row ? toVehicle(row) : null;
      },
      async create(input) {
        try {
          return toVehicle(
            await prisma.vehicle.create({
              data: {
                branchId: input.branchId,
                registrationNo: input.registrationNo,
                label: input.label,
                transmission: input.transmission ?? null,
                vehicleClass: input.vehicleClass ?? null,
                dualControl: input.dualControl ?? false,
                fitnessExpiry: input.fitnessExpiry ? new Date(input.fitnessExpiry) : null,
              },
            }),
          );
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictError("Registration number already exists");
          throw error;
        }
      },
      async update(id, input) {
        const existing = await prisma.vehicle.findUnique({ where: { id } });
        if (!existing) return null;
        const { fitnessExpiry, ...rest } = input;
        try {
          return toVehicle(
            await prisma.vehicle.update({
              where: { id },
              data: {
                ...rest,
                ...(fitnessExpiry !== undefined
                  ? { fitnessExpiry: fitnessExpiry ? new Date(fitnessExpiry) : null }
                  : {}),
              },
            }),
          );
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictError("Registration number already exists");
          throw error;
        }
      },
    },
    courses: {
      async list(query) {
        const where = query.search ? { name: { contains: query.search, mode: "insensitive" } } : {};
        return pageOf(prisma.course, where, query, toCourse);
      },
      async getById(id) {
        const row = await prisma.course.findUnique({ where: { id } });
        return row ? toCourse(row) : null;
      },
      async create(input) {
        return toCourse(await prisma.course.create({ data: input }));
      },
      async update(id, input) {
        const existing = await prisma.course.findUnique({ where: { id } });
        if (!existing) return null;
        return toCourse(await prisma.course.update({ where: { id }, data: input }));
      },
    },
    enrolments: {
      async list(query) {
        const where: Record<string, unknown> = {};
        if (query.studentId) where.studentId = query.studentId;
        if (query.branchId) where.student = { branchId: query.branchId };
        return pageOf(prisma.studentCourse, where, query, toEnrolment);
      },
      async create(input) {
        return toEnrolment(await prisma.studentCourse.create({ data: input }));
      },
    },
    lessons: {
      async list(query) {
        const where: Record<string, unknown> = {};
        if (query.branchId) where.branchId = query.branchId;
        if (query.instructorId) where.instructorId = query.instructorId;
        if (query.studentId) where.studentId = query.studentId;
        if (query.vehicleId) where.vehicleId = query.vehicleId;
        if (query.status) where.status = query.status === "IN_PROGRESS" ? "ACTIVE" : query.status;
        if (query.from || query.to) {
          where.startsAt = {
            ...(query.from ? { gte: new Date(query.from) } : {}),
            ...(query.to ? { lte: new Date(query.to) } : {}),
          };
        }
        return pageOf(prisma.lesson, where, query, toLesson, { orderBy: { startsAt: "asc" } });
      },
      async getById(id) {
        const row = await prisma.lesson.findUnique({ where: { id } });
        return row ? toLesson(row) : null;
      },
      async create(input) {
        return toLesson(
          await prisma.lesson.create({
            data: {
              branchId: input.branchId,
              instructorId: input.instructorId,
              studentId: input.studentId,
              vehicleId: input.vehicleId,
              studentCourseId: input.studentCourseId ?? null,
              startsAt: new Date(input.startsAt),
              endsAt: new Date(input.endsAt),
              plannedKm: input.plannedKm ?? null,
              lessonKind: input.lessonKind ?? null,
              checkInCode: String(randomInt(100000, 1000000)),
              checkInExpiresAt: new Date(Date.parse(input.endsAt) + 30 * 60_000),
              checkInAttempts: 0,
              checkInLockedUntil: null,
            },
          }),
        );
      },
      async update(id, input) {
        const existing = await prisma.lesson.findUnique({ where: { id } });
        if (!existing) return null;
        return toLesson(
          await prisma.lesson.update({
            where: { id },
            data: {
              ...input,
              ...(input.startsAt ? { startsAt: new Date(input.startsAt) } : {}),
              ...(input.endsAt ? { endsAt: new Date(input.endsAt) } : {}),
              ...(input.checkInExpiresAt
                ? { checkInExpiresAt: new Date(input.checkInExpiresAt) }
                : input.endsAt
                  ? { checkInExpiresAt: new Date(Date.parse(input.endsAt) + 30 * 60_000) }
                  : {}),
              ...(input.checkInLockedUntil !== undefined
                ? { checkInLockedUntil: input.checkInLockedUntil ? new Date(input.checkInLockedUntil) : null }
                : {}),
              ...(input.attendanceMarkedAt !== undefined
                ? { attendanceMarkedAt: input.attendanceMarkedAt ? new Date(input.attendanceMarkedAt) : null }
                : {}),
              ...(input.status ? { status: input.status === "IN_PROGRESS" ? "ACTIVE" : input.status } : {}),
            },
          }),
        );
      },
      async recordCheckInFailure(id, input) {
        return prisma.$transaction(async (tx) => {
          const incremented = await tx.lesson.update({
            where: { id },
            data: { checkInAttempts: { increment: 1 } },
          });
          if (Number(incremented.checkInAttempts ?? 0) >= input.maxAttempts) {
            const locked = await tx.lesson.update({
              where: { id },
              data: { checkInLockedUntil: new Date(input.lockUntilIso) },
            });
            return toLesson(locked);
          }
          return toLesson(incremented);
        });
      },
      async resetCheckInAttempts(id) {
        const existing = await prisma.lesson.findUnique({ where: { id } });
        if (!existing) return null;
        return toLesson(
          await prisma.lesson.update({
            where: { id },
            data: { checkInAttempts: 0, checkInLockedUntil: null },
          }),
        );
      },
      async findOverlapping(input) {
        const rows = await prisma.lesson.findMany({
          where: {
            status: { in: ["SCHEDULED", "ACTIVE"] },
            OR: [{ instructorId: input.instructorId }, { vehicleId: input.vehicleId }],
            startsAt: { lt: new Date(input.endsAt) },
            endsAt: { gt: new Date(input.startsAt) },
            ...(input.excludeLessonId ? { id: { not: input.excludeLessonId } } : {}),
          },
        });
        return rows.map(toLesson);
      },
    },
    licenceStages: {
      async listByStudent(studentId) {
        const rows = await prisma.licenceStage.findMany({
          where: { studentId },
          orderBy: { occurredAt: "asc" },
        });
        return rows.map(toLicenceStage);
      },
      async clearReferenceNos(studentId) {
        const result = await prisma.licenceStage.updateMany({
          where: { studentId, referenceNo: { not: null } },
          data: { referenceNo: null },
        });
        return result.count;
      },
      async create(input) {
        return toLicenceStage(
          await prisma.licenceStage.create({
            data: {
              studentId: input.studentId,
              stage: input.stage,
              occurredAt: new Date(input.occurredAt),
              notes: input.notes ?? null,
              referenceNo: input.referenceNo ?? null,
            },
          }),
        );
      },
    },
    form5Certificates: {
      async listByStudent(studentId) {
        const rows = await prisma.form5Certificate.findMany({
          where: { studentId },
          orderBy: { createdAt: "desc" },
        });
        return rows.map(toForm5);
      },
      async listByBranch(branchId, status) {
        const rows = await prisma.form5Certificate.findMany({
          where: { branchId, ...(status ? { status } : {}) },
          orderBy: { createdAt: "desc" },
        });
        return rows.map(toForm5);
      },
      async getById(id) {
        const row = await prisma.form5Certificate.findUnique({ where: { id } });
        return row ? toForm5(row) : null;
      },
      async getLatestByEnrolment(enrolmentId, status) {
        const rows = await prisma.form5Certificate.findMany({
          where: { enrolmentId, status },
          orderBy: { createdAt: "desc" },
          take: 1,
        });
        return rows[0] ? toForm5(rows[0]) : null;
      },
      async createSignOff(input) {
        return toForm5(
          await prisma.form5Certificate.create({
            data: {
              studentId: input.studentId,
              enrolmentId: input.enrolmentId,
              courseId: input.courseId,
              branchId: input.branchId,
              signedOffByInstructorId: input.signedOffByInstructorId,
              signOffNotes: input.signOffNotes ?? null,
              evidence: input.evidence,
            },
          }),
        );
      },
      async issue(id, input) {
        try {
          return toForm5(
            await prisma.form5Certificate.update({
              where: { id },
              data: {
                status: "ISSUED",
                certificateNo: input.certificateNo,
                issuedAt: new Date(),
                issuedByUserId: input.issuedByUserId,
                evidence: input.evidence,
              },
            }),
          );
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictError("Certificate number already issued");
          throw error;
        }
      },
      async revoke(id, input) {
        return toForm5(
          await prisma.form5Certificate.update({
            where: { id },
            data: {
              status: "REVOKED",
              revokedAt: new Date(),
              revokedByUserId: input.revokedByUserId,
              revokeReason: input.reason,
            },
          }),
        );
      },
    },
    sarathiApplications: {
      async listByStudent(studentId) {
        const rows = await prisma.sarathiApplication.findMany({
          where: { studentId },
          orderBy: { createdAt: "desc" },
        });
        return rows.map(toSarathiApplication);
      },
      async listByBranch(branchId) {
        const rows = await prisma.sarathiApplication.findMany({
          where: { branchId },
          orderBy: { createdAt: "desc" },
        });
        return rows.map(toSarathiApplication);
      },
      async getById(id) {
        const row = await prisma.sarathiApplication.findUnique({ where: { id } });
        return row ? toSarathiApplication(row) : null;
      },
      async getByApplicationNo(applicationNo) {
        const row = await prisma.sarathiApplication.findUnique({ where: { applicationNo } });
        return row ? toSarathiApplication(row) : null;
      },
      async create(input) {
        try {
          return toSarathiApplication(
            await prisma.sarathiApplication.create({
              data: {
                studentId: input.studentId,
                branchId: input.branchId,
                kind: input.kind,
                applicationNo: input.applicationNo,
                consentGivenAt: new Date(),
                consentGivenByUserId: input.consentGivenByUserId,
                status: input.status ?? "DRAFT",
                notes: input.notes ?? null,
              },
            }),
          );
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictError("Application number already recorded");
          throw error;
        }
      },
      async updateStatus(id, status) {
        const row = await prisma.sarathiApplication.update({ where: { id }, data: { status } });
        return row ? toSarathiApplication(row) : null;
      },
      async deleteByStudent(studentId) {
        const result = await prisma.sarathiApplication.deleteMany({ where: { studentId } });
        return result.count;
      },
    },
    sarathiDocuments: {
      async listByStudent(studentId) {
        const rows = await prisma.sarathiDocument.findMany({ where: { studentId }, orderBy: { type: "asc" } });
        return rows.map(toSarathiDocument);
      },
      async listByBranch(branchId) {
        const rows = await prisma.sarathiDocument.findMany({ where: { branchId }, orderBy: { createdAt: "desc" } });
        return rows.map(toSarathiDocument);
      },
      async getById(id) {
        const row = await prisma.sarathiDocument.findUnique({ where: { id } });
        return row ? toSarathiDocument(row) : null;
      },
      async upsert(input) {
        const existing = await prisma.sarathiDocument.findUnique({
          where: { studentId_type: { studentId: input.studentId, type: input.type } },
        });
        const verifiedAt = input.status === "VERIFIED" ? new Date() : null;
        if (existing) {
          return toSarathiDocument(
            await prisma.sarathiDocument.update({
              where: { id: String(existing.id) },
              data: {
                status: input.status,
                ...(input.fileRef !== undefined ? { fileRef: input.fileRef } : {}),
                ...(input.notes !== undefined ? { notes: input.notes } : {}),
                verifiedAt,
                ...(input.status === "VERIFIED" ? {} : { verifiedByUserId: null }),
              },
            }),
          );
        }
        return toSarathiDocument(
          await prisma.sarathiDocument.create({
            data: {
              studentId: input.studentId,
              branchId: input.branchId,
              type: input.type,
              status: input.status,
              fileRef: input.fileRef ?? null,
              notes: input.notes ?? null,
              verifiedAt,
            },
          }),
        );
      },
      async updateStatus(id, input) {
        const row = await prisma.sarathiDocument.update({
          where: { id },
          data: {
            status: input.status,
            ...(input.status === "VERIFIED"
              ? { verifiedByUserId: input.verifiedByUserId ?? null, verifiedAt: new Date() }
              : { verifiedByUserId: null, verifiedAt: null }),
          },
        });
        return row ? toSarathiDocument(row) : null;
      },
      async deleteByStudent(studentId) {
        const result = await prisma.sarathiDocument.deleteMany({ where: { studentId } });
        return result.count;
      },
    },
    feeReceipts: {
      async listByStudent(studentId) {
        const rows = await prisma.feeReceipt.findMany({ where: { studentId }, orderBy: { paidAt: "desc" } });
        return rows.map(toFeeReceipt);
      },
      async listByBranch(branchId) {
        const rows = await prisma.feeReceipt.findMany({ where: { branchId }, orderBy: { paidAt: "desc" } });
        return rows.map(toFeeReceipt);
      },
      async getByReceiptNo(receiptNo) {
        const row = await prisma.feeReceipt.findUnique({ where: { receiptNo } });
        return row ? toFeeReceipt(row) : null;
      },
      async create(input) {
        try {
          return toFeeReceipt(
            await prisma.feeReceipt.create({
              data: {
                studentId: input.studentId,
                branchId: input.branchId,
                receiptNo: input.receiptNo,
                amountPaise: input.amountPaise,
                paidAt: new Date(input.paidAt),
                paymentFor: input.paymentFor,
                paymentMethod: input.paymentMethod ?? null,
                reference: input.reference ?? null,
                recordedByUserId: input.recordedByUserId,
              },
            }),
          );
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictError("Receipt number already recorded");
          throw error;
        }
      },
      async deleteByStudent(studentId) {
        const result = await prisma.feeReceipt.deleteMany({ where: { studentId } });
        return result.count;
      },
    },
    lessonSessions: {
      async create(input) {
        try {
          return toLessonSession(
            await prisma.lessonSession.create({
              data: {
                lessonId: input.lessonId,
                instructorId: input.instructorId,
                studentId: input.studentId,
                vehicleId: input.vehicleId,
                startedAt: new Date(input.startedAt),
                studentCheckedIn: input.studentCheckedIn,
                odometerStartKm: input.odometerStartKm ?? null,
              },
              include: SESSION_INCLUDE,
            }),
          );
        } catch (error) {
          if (isUniqueViolation(error)) throw new ConflictError("Lesson already has a session");
          throw error;
        }
      },
      async getById(id) {
        const row = await prisma.lessonSession.findUnique({ where: { id }, include: SESSION_INCLUDE });
        return row ? toLessonSession(row) : null;
      },
      async getByLessonId(lessonId) {
        const row = await prisma.lessonSession.findUnique({ where: { lessonId }, include: SESSION_INCLUDE });
        return row ? toLessonSession(row) : null;
      },
      async listActive(branchId) {
        const rows = await prisma.lessonSession.findMany({
          where: {
            status: { in: ["ACTIVE", "SIGNAL_LOST"] },
            ...(branchId ? { lesson: { branchId } } : {}),
          },
          include: SESSION_INCLUDE,
        });
        return rows.map(toLessonSession);
      },
      async update(id, input) {
        const existing = await prisma.lessonSession.findUnique({ where: { id }, include: SESSION_INCLUDE });
        if (!existing) return null;
        const { skills, exceptions, branchId: _branchId, updatedAt: _updatedAt, ...rest } = input;
        const row = await prisma.lessonSession.update({
          where: { id },
          data: {
            ...rest,
            ...(input.endedAt ? { endedAt: new Date(input.endedAt) } : {}),
            ...(input.studentConfirmedAt ? { studentConfirmedAt: new Date(input.studentConfirmedAt) } : {}),
            ...(input.studentDisputedAt ? { studentDisputedAt: new Date(input.studentDisputedAt) } : {}),
            ...(input.lastPointAt ? { lastPointAt: new Date(input.lastPointAt) } : {}),
          },
          include: SESSION_INCLUDE,
        });
        if (skills) {
          await prisma.lessonSkill.deleteMany({ where: { sessionId: id } });
          for (const skill of skills) {
            await prisma.lessonSkill.create({ data: { sessionId: id, skill } });
          }
        }
        if (exceptions) {
          await prisma.sessionException.deleteMany({ where: { sessionId: id, resolvedAt: null } });
          for (const code of exceptions) {
            await prisma.sessionException.create({ data: { sessionId: id, code } });
          }
        }
        const refreshed = await prisma.lessonSession.findUnique({ where: { id }, include: SESSION_INCLUDE });
        return refreshed ? toLessonSession(refreshed) : toLessonSession(row);
      },
      async addGpsPoints(sessionId, points) {
        const existing = await prisma.gpsPoint.findMany({ where: { sessionId }, select: { seq: true } });
        const seen = new Set(existing.map((p) => Number(p.seq)));
        let inserted = 0;
        let duplicates = 0;
        for (const point of points) {
          if (seen.has(point.seq)) {
            duplicates += 1;
            continue;
          }
          seen.add(point.seq);
          await prisma.gpsPoint.create({
            data: {
              sessionId,
              seq: point.seq,
              timestamp: new Date(point.timestamp),
              latitude: point.latitude,
              longitude: point.longitude,
              accuracyMeters: point.accuracyMeters ?? null,
              speedMps: point.speedMps ?? null,
              headingDegrees: point.headingDegrees ?? null,
              batteryLevel: point.batteryLevel ?? null,
              isMock: point.isMock ?? false,
            },
          });
          inserted += 1;
        }
        return { inserted, duplicates };
      },
      async listGpsPoints(sessionId) {
        const rows = await prisma.gpsPoint.findMany({ where: { sessionId }, orderBy: { seq: "asc" } });
        return rows.map(toGpsPoint);
      },
      async countGpsPoints(sessionId) {
        return prisma.gpsPoint.count({ where: { sessionId } });
      },
      async getLastGpsPoint(sessionId, maxTimestampIso) {
        const rows = await prisma.gpsPoint.findMany({
          where: {
            sessionId,
            ...(maxTimestampIso ? { timestamp: { lte: new Date(maxTimestampIso) } } : {}),
          },
          orderBy: [{ seq: "desc" }, { timestamp: "desc" }],
          take: 1,
        });
        return rows[0] ? toGpsPoint(rows[0]) : null;
      },
      async deleteGpsPointsBefore(cutoffIso) {
        const result = await prisma.gpsPoint.deleteMany({ where: { timestamp: { lt: new Date(cutoffIso) } } });
        return result.count;
      },
      async deleteGpsPointsByStudent(studentId) {
        const result = await prisma.gpsPoint.deleteMany({ where: { session: { studentId } } });
        return result.count;
      },
    },
  };
}
