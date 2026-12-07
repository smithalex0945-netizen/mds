import { randomInt, randomUUID } from "node:crypto";
import { hashPassword } from "../auth/passwords";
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
  type GpsPointRecord,
  type InstructorRecord,
  type LessonRecord,
  type LessonSessionRecord,
  type LicenceStageRecord,
  type ListQuery,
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

function paginate<T>(items: T[], query: ListQuery): Page<T> {
  const total = items.length;
  const start = (query.page - 1) * query.pageSize;
  return { data: items.slice(start, start + query.pageSize), total, page: query.page, pageSize: query.pageSize };
}

function matchesSearch(value: string, search?: string): boolean {
  return !search || value.toLowerCase().includes(search.toLowerCase());
}

const now = () => new Date().toISOString();

/**
 * In-memory repositories for local development and tests.
 * Demo seed data is fictional and only loaded when explicitly requested.
 */
export async function createMemoryRepositories(options: { seedDemo?: boolean } = {}): Promise<Repositories> {
  const users: UserRecord[] = [];
  const refreshTokens: RefreshTokenRecord[] = [];
  const branches: BranchRecord[] = [];
  const instructors: InstructorRecord[] = [];
  const students: StudentRecord[] = [];
  const vehicles: VehicleRecord[] = [];
  const courses: CourseRecord[] = [];
  const enrolments: EnrolmentRecord[] = [];
  const lessons: LessonRecord[] = [];
  const lessonSessions: LessonSessionRecord[] = [];
  const licenceStages: LicenceStageRecord[] = [];
  const form5Certificates: Form5CertificateRecord[] = [];
  const sarathiApplications: SarathiApplicationRecord[] = [];
  const sarathiDocuments: SarathiDocumentRecord[] = [];
  const feeReceipts: FeeReceiptRecord[] = [];
  const gpsPoints: GpsPointRecord[] = [];
  const payments: PaymentRecord[] = [];
  const auditLogs: AuditLogRecord[] = [];
  let auditChainQueue: Promise<unknown> = Promise.resolve();
  const passwordResetTokens: PasswordResetTokenRecord[] = [];
  const consents: ConsentRecord[] = [];

  if (options.seedDemo) {
    branches.push(
      // Stage 7: branch-demo-1 has a partially recorded Form 11 licence
      // (number + authority + issue date, but no expiry or premises) so
      // the RTO profile reports the rest as missing. branch-demo-2 has
      // nothing recorded.
      { id: "branch-demo-1", name: "Demo Branch — Nehru Nagar", city: "Belagavi", address: null, latitude: null, longitude: null, schoolLicenceNo: "KA51/DL/2024/0001", schoolLicenceIssuingAuthority: "RTO Belagavi", schoolLicenceIssuedAt: "2024-04-01T00:00:00.000Z", schoolLicenceExpiry: null, premisesOwnership: null, premisesAreaSqFt: null, classroomCapacity: null, createdAt: now(), updatedAt: now() },
      { id: "branch-demo-2", name: "Demo Branch — Angol", city: "Belagavi", address: null, latitude: null, longitude: null, schoolLicenceNo: null, schoolLicenceIssuingAuthority: null, schoolLicenceIssuedAt: null, schoolLicenceExpiry: null, premisesOwnership: null, premisesAreaSqFt: null, classroomCapacity: null, createdAt: now(), updatedAt: now() },
    );
    courses.push(
      { id: "course-demo-1", name: "30-day LMV", totalLessons: 30, plannedKmPerLesson: 8, includesSimulator: true, includesClassroom: true, theoryHours: 8, practicalHours: 20, syllabusVersion: "CMVR-2024" },
      { id: "course-demo-2", name: "15-day LMV", totalLessons: 15, plannedKmPerLesson: null, includesSimulator: true, includesClassroom: true, theoryHours: null, practicalHours: null, syllabusVersion: null },
    );
    students.push(
      { id: "student-demo-1", userId: null, branchId: "branch-demo-1", name: "Demo Student A", phone: null, address: "Demo Address, Nehru Nagar, Belagavi", learnerLicenceNo: "KA5120240000001", learnerLicenceIssuedAt: "2026-11-01T00:00:00.000Z", learnerLicenceExpiry: "2027-05-01T00:00:00.000Z", drivingLicenceNo: null, createdAt: now(), updatedAt: now() },
      { id: "student-demo-2", userId: null, branchId: "branch-demo-1", name: "Demo Student B", phone: null, address: null, learnerLicenceNo: null, learnerLicenceIssuedAt: null, learnerLicenceExpiry: null, drivingLicenceNo: null, createdAt: now(), updatedAt: now() },
    );
    vehicles.push(
      { id: "vehicle-demo-1", branchId: "branch-demo-1", registrationNo: "DEMO-01", label: "Demo Car 01", transmission: "MANUAL", vehicleClass: "LMV", dualControl: true, fitnessExpiry: null, isActive: true },
      { id: "vehicle-demo-2", branchId: "branch-demo-2", registrationNo: "DEMO-02", label: "Demo Car 02", transmission: "AUTOMATIC", vehicleClass: null, dualControl: false, fitnessExpiry: null, isActive: true },
    );
    licenceStages.push(
      { id: "licence-stage-demo-1", studentId: "student-demo-1", stage: "LL_ISSUED", occurredAt: "2026-11-01T00:00:00.000Z", notes: null, referenceNo: "KA5120240000001" },
    );
    enrolments.push({ id: "enrolment-demo-1", studentId: "student-demo-1", courseId: "course-demo-1", enrolledAt: now(), completedAt: null });

    const demoUsers: Array<{ name: string; email: string; password: string; role: UserRecord["role"]; branchId: string | null }> = [
      { name: "Demo Owner", email: "owner@demo.mds", password: "demo-owner-password", role: "OWNER", branchId: null },
      { name: "Demo Branch Manager", email: "manager@demo.mds", password: "demo-manager-password", role: "BRANCH_MANAGER", branchId: "branch-demo-1" },
      { name: "Demo Front Desk", email: "frontdesk@demo.mds", password: "demo-frontdesk-password", role: "FRONT_DESK", branchId: "branch-demo-1" },
      { name: "Demo Instructor A", email: "instructor@demo.mds", password: "demo-instructor-password", role: "INSTRUCTOR", branchId: "branch-demo-1" },
    ];
    for (const demo of demoUsers) {
      const user: UserRecord = {
        id: randomUUID(),
        branchId: demo.branchId,
        name: demo.name,
        email: demo.email,
        phone: null,
        passwordHash: await hashPassword(demo.password),
        role: demo.role,
        isActive: true,
        tokenVersion: 1,
        mfaSecretEncrypted: null,
        mfaEnabled: false,
        mfaEnrolledAt: null,
        mfaBackupCodeHashes: null,
        createdAt: now(),
        updatedAt: now(),
      };
      users.push(user);
      if (demo.role === "INSTRUCTOR") {
        instructors.push({
          id: "instructor-demo-1",
          userId: user.id,
          branchId: "branch-demo-1",
          name: demo.name,
          email: demo.email,
          licenceNumber: null,
          licenceExpiry: null,
          licenceIssuingAuthority: "RTO Belagavi",
          licenceClass: "LMV",
          experienceYears: 6,
        });
      }
    }
    instructors.push({
      id: "instructor-demo-2",
      userId: randomUUID(),
      branchId: "branch-demo-1",
      name: "Demo Instructor B",
      email: null,
      licenceNumber: null,
      licenceExpiry: null,
      licenceIssuingAuthority: null,
      licenceClass: null,
      experienceYears: null,
    });
  }

  return {
    kind: "memory",
    async healthCheck() {
      return { ok: true, detail: "in-memory repositories (local dev/tests only)" };
    },
    users: {
      async findByEmail(email) {
        return users.find((u) => u.email === email) ?? null;
      },
      async findById(id) {
        return users.find((u) => u.id === id) ?? null;
      },
      async create(input) {
        if (users.some((u) => u.email === input.email)) throw new ConflictError("Email already registered");
        const user: UserRecord = {
          id: randomUUID(),
          branchId: input.branchId,
          name: input.name,
          email: input.email,
          phone: null,
          passwordHash: input.passwordHash,
          role: input.role,
          isActive: true,
          tokenVersion: 1,
          mfaSecretEncrypted: null,
          mfaEnabled: false,
          mfaEnrolledAt: null,
          mfaBackupCodeHashes: null,
          createdAt: now(),
          updatedAt: now(),
        };
        users.push(user);
        return user;
      },
      async updatePassword(id, passwordHash) {
        const user = users.find((u) => u.id === id);
        if (!user) return null;
        user.passwordHash = passwordHash;
        user.tokenVersion += 1;
        user.updatedAt = now();
        return user;
      },
      async updateMfa(id, input) {
        const user = users.find((u) => u.id === id);
        if (!user) return null;
        Object.assign(user, input, { updatedAt: now() });
        return user;
      },
      async anonymise(id) {
        const user = users.find((u) => u.id === id);
        if (!user) return null;
        user.name = "Erased user";
        user.email = null;
        user.phone = null;
        user.passwordHash = null;
        user.isActive = false;
        user.tokenVersion += 1;
        user.mfaSecretEncrypted = null;
        user.mfaEnabled = false;
        user.mfaEnrolledAt = null;
        user.mfaBackupCodeHashes = null;
        user.updatedAt = now();
        return user;
      },
    },
    passwordResetTokens: {
      async create(input) {
        const record: PasswordResetTokenRecord = {
          id: randomUUID(),
          userId: input.userId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt.toISOString(),
          usedAt: null,
          createdAt: now(),
        };
        passwordResetTokens.push(record);
        return record;
      },
      async findByHash(tokenHash) {
        return passwordResetTokens.find((t) => t.tokenHash === tokenHash) ?? null;
      },
      async markUsed(id) {
        const record = passwordResetTokens.find((t) => t.id === id);
        if (!record) return null;
        record.usedAt = now();
        return record;
      },
      async deleteExpired() {
        const cutoff = Date.now();
        const before = passwordResetTokens.length;
        for (let i = passwordResetTokens.length - 1; i >= 0; i -= 1) {
          const t = passwordResetTokens[i]!;
          if (t.usedAt !== null || Date.parse(t.expiresAt) <= cutoff) passwordResetTokens.splice(i, 1);
        }
        return before - passwordResetTokens.length;
      },
    },
    consents: {
      async record(input) {
        const record: ConsentRecord = {
          id: randomUUID(),
          subjectType: input.subjectType,
          subjectId: input.subjectId,
          purpose: input.purpose,
          granted: input.granted,
          givenAt: now(),
          givenByUserId: input.givenByUserId,
          revokedAt: input.granted ? null : now(),
          source: input.source ?? null,
        };
        consents.push(record);
        return record;
      },
      async latest(subjectType, subjectId, purpose) {
        const matches = consents.filter(
          (c) => c.subjectType === subjectType && c.subjectId === subjectId && c.purpose === purpose,
        );
        return matches[matches.length - 1] ?? null;
      },
      async listBySubject(subjectType, subjectId) {
        return consents.filter((c) => c.subjectType === subjectType && c.subjectId === subjectId);
      },
    },
    refreshTokens: {
      async create(input) {
        const record: RefreshTokenRecord = {
          id: randomUUID(),
          userId: input.userId,
          familyId: input.familyId ?? randomUUID(),
          replacedById: null,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt.toISOString(),
          revokedAt: null,
          createdAt: now(),
        };
        refreshTokens.push(record);
        return record;
      },
      async findByHash(tokenHash) {
        return refreshTokens.find((t) => t.tokenHash === tokenHash) ?? null;
      },
      async revoke(id, replacedById) {
        const record = refreshTokens.find((t) => t.id === id);
        if (record && !record.revokedAt) {
          record.revokedAt = now();
          if (replacedById) record.replacedById = replacedById;
        }
      },
      async revokeFamily(familyId) {
        for (const record of refreshTokens) {
          if (record.familyId === familyId && !record.revokedAt) record.revokedAt = now();
        }
      },
      async revokeAllForUser(userId) {
        for (const record of refreshTokens) {
          if (record.userId === userId && !record.revokedAt) record.revokedAt = now();
        }
      },
      async rotate(input) {
        // Synchronous check-and-mutate: no await between revocation and
        // issuance, so concurrent rotations cannot both succeed.
        const presented = refreshTokens.find((t) => t.id === input.presentedId);
        if (!presented || presented.revokedAt || Date.parse(presented.expiresAt) <= Date.now()) return null;
        const record: RefreshTokenRecord = {
          id: randomUUID(),
          userId: input.userId,
          familyId: input.familyId,
          replacedById: null,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt.toISOString(),
          revokedAt: null,
          createdAt: now(),
        };
        presented.revokedAt = now();
        presented.replacedById = record.id;
        refreshTokens.push(record);
        return record;
      },
    },
    payments: {
      async listByStudent(studentId) {
        return payments
          .filter((r) => r.studentId === studentId)
          .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt));
      },
    },
    auditLogs: {
      // Serialised: each create reads the previous entry hash, so a
      // promise-chain queue keeps the chain linear within one process.
      // (Multi-instance deployments need a DB lock; see runbook.)
      async create(input) {
        const created = auditChainQueue.then((): AuditLogRecord => {
          const prevHash = auditLogs.length > 0 ? auditLogs[auditLogs.length - 1]!.entryHash! : AUDIT_CHAIN_GENESIS;
          const createdAt = now();
          const entryHash = computeAuditEntryHash({
            prevHash,
            createdAt,
            userId: input.userId,
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId ?? null,
            metadata: input.metadata ?? null,
          });
          const record: AuditLogRecord = {
            id: randomUUID(),
            userId: input.userId,
            action: input.action,
            entityType: input.entityType,
            entityId: input.entityId ?? null,
            metadata: input.metadata ?? null,
            prevHash,
            entryHash,
            createdAt,
          };
          auditLogs.push(record);
          return record;
        });
        auditChainQueue = created;
        return created;
      },
      async list(limit = 100) {
        return auditLogs.slice(-limit);
      },
      async listAll() {
        return [...auditLogs];
      },
    },
    branches: {
      async list(query) {
        return paginate(
          branches.filter((b) => (!query.branchId || b.id === query.branchId) && matchesSearch(b.name, query.search)),
          query,
        );
      },
      async getById(id) {
        return branches.find((b) => b.id === id) ?? null;
      },
      async create(input) {
        const branch: BranchRecord = { ...input, id: randomUUID(), createdAt: now(), updatedAt: now() };
        branches.push(branch);
        return branch;
      },
      async update(id, input) {
        const branch = branches.find((b) => b.id === id);
        if (!branch) return null;
        Object.assign(branch, input, { updatedAt: now() });
        return branch;
      },
    },
    instructors: {
      async list(query) {
        return paginate(
          instructors.filter((i) => (!query.branchId || i.branchId === query.branchId) && matchesSearch(i.name, query.search)),
          query,
        );
      },
      async getById(id) {
        return instructors.find((i) => i.id === id) ?? null;
      },
      async findByUserId(userId) {
        return instructors.find((i) => i.userId === userId) ?? null;
      },
      async create(input) {
        if (users.some((u) => u.email === input.email)) throw new ConflictError("Email already registered");
        const user: UserRecord = {
          id: randomUUID(),
          branchId: input.branchId,
          name: input.name,
          email: input.email,
          phone: null,
          passwordHash: input.passwordHash,
          role: "INSTRUCTOR",
          isActive: true,
          tokenVersion: 1,
          mfaSecretEncrypted: null,
          mfaEnabled: false,
          mfaEnrolledAt: null,
          mfaBackupCodeHashes: null,
          createdAt: now(),
          updatedAt: now(),
        };
        users.push(user);
        const instructor: InstructorRecord = {
          id: randomUUID(),
          userId: user.id,
          branchId: input.branchId,
          name: input.name,
          email: input.email,
          licenceNumber: input.licenceNumber ?? null,
          licenceExpiry: input.licenceExpiry ?? null,
          licenceIssuingAuthority: input.licenceIssuingAuthority ?? null,
          licenceClass: input.licenceClass ?? null,
          experienceYears: input.experienceYears ?? null,
        };
        instructors.push(instructor);
        return instructor;
      },
      async update(id, input) {
        const instructor = instructors.find((i) => i.id === id);
        if (!instructor) return null;
        Object.assign(instructor, input);
        const user = users.find((u) => u.id === instructor.userId);
        if (user) {
          if (input.name) user.name = input.name;
          if (input.branchId) user.branchId = input.branchId;
          user.updatedAt = now();
        }
        return instructor;
      },
    },
    students: {
      async list(query) {
        return paginate(
          students.filter((s) => (!query.branchId || s.branchId === query.branchId) && matchesSearch(s.name, query.search)),
          query,
        );
      },
      async getById(id) {
        return students.find((s) => s.id === id) ?? null;
      },
      async create(input) {
        const student: StudentRecord = {
          id: randomUUID(),
          userId: null,
          branchId: input.branchId,
          name: input.name,
          phone: input.phone ?? null,
          address: input.address ?? null,
          learnerLicenceNo: input.learnerLicenceNo ?? null,
          learnerLicenceIssuedAt: input.learnerLicenceIssuedAt ?? null,
          learnerLicenceExpiry: input.learnerLicenceExpiry ?? null,
          drivingLicenceNo: input.drivingLicenceNo ?? null,
          createdAt: now(),
          updatedAt: now(),
        };
        students.push(student);
        return student;
      },
      async update(id, input) {
        const student = students.find((s) => s.id === id);
        if (!student) return null;
        Object.assign(student, input, { updatedAt: now() });
        return student;
      },
    },
    vehicles: {
      async list(query) {
        return paginate(
          vehicles.filter((v) => (!query.branchId || v.branchId === query.branchId) && matchesSearch(`${v.label} ${v.registrationNo}`, query.search)),
          query,
        );
      },
      async getById(id) {
        return vehicles.find((v) => v.id === id) ?? null;
      },
      async create(input) {
        if (vehicles.some((v) => v.registrationNo === input.registrationNo)) {
          throw new ConflictError("Registration number already exists");
        }
        const vehicle: VehicleRecord = {
          id: randomUUID(),
          branchId: input.branchId,
          registrationNo: input.registrationNo,
          label: input.label,
          transmission: input.transmission ?? null,
          vehicleClass: input.vehicleClass ?? null,
          dualControl: input.dualControl ?? false,
          fitnessExpiry: input.fitnessExpiry ?? null,
          isActive: true,
        };
        vehicles.push(vehicle);
        return vehicle;
      },
      async update(id, input) {
        const vehicle = vehicles.find((v) => v.id === id);
        if (!vehicle) return null;
        if (input.registrationNo && vehicles.some((v) => v.id !== id && v.registrationNo === input.registrationNo)) {
          throw new ConflictError("Registration number already exists");
        }
        Object.assign(vehicle, input);
        return vehicle;
      },
    },
    courses: {
      async list(query) {
        return paginate(courses.filter((c) => matchesSearch(c.name, query.search)), query);
      },
      async getById(id) {
        return courses.find((c) => c.id === id) ?? null;
      },
      async create(input) {
        const course: CourseRecord = { ...input, id: randomUUID() };
        courses.push(course);
        return course;
      },
      async update(id, input) {
        const course = courses.find((c) => c.id === id);
        if (!course) return null;
        Object.assign(course, input);
        return course;
      },
    },
    enrolments: {
      async list(query) {
        return paginate(
          enrolments.filter((e) => {
            if (query.studentId && e.studentId !== query.studentId) return false;
            if (query.branchId) {
              const student = students.find((s) => s.id === e.studentId);
              if (!student || student.branchId !== query.branchId) return false;
            }
            return true;
          }),
          query,
        );
      },
      async create(input) {
        const enrolment: EnrolmentRecord = {
          id: randomUUID(),
          studentId: input.studentId,
          courseId: input.courseId,
          enrolledAt: now(),
          completedAt: null,
        };
        enrolments.push(enrolment);
        return enrolment;
      },
    },
    lessons: {
      async list(query) {
        const filtered = lessons
          .filter(
            (l) =>
              (!query.branchId || l.branchId === query.branchId) &&
              (!query.instructorId || l.instructorId === query.instructorId) &&
              (!query.studentId || l.studentId === query.studentId) &&
              (!query.vehicleId || l.vehicleId === query.vehicleId) &&
              (!query.status || l.status === query.status) &&
              (!query.from || Date.parse(l.startsAt) >= Date.parse(query.from)) &&
              (!query.to || Date.parse(l.startsAt) <= Date.parse(query.to)),
          )
          .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
        return paginate(filtered, query);
      },
      async getById(id) {
        return lessons.find((l) => l.id === id) ?? null;
      },
      async create(input) {
        const lesson: LessonRecord = {
          id: randomUUID(),
          branchId: input.branchId,
          instructorId: input.instructorId,
          studentId: input.studentId,
          vehicleId: input.vehicleId,
          studentCourseId: input.studentCourseId ?? null,
          startsAt: input.startsAt,
          endsAt: input.endsAt,
          plannedKm: input.plannedKm ?? null,
          status: "SCHEDULED",
          lessonKind: input.lessonKind ?? null,
          attendanceStatus: null,
          attendanceMarkedAt: null,
          checkInCode: String(randomInt(100000, 1000000)),
          checkInExpiresAt: new Date(Date.parse(input.endsAt) + 30 * 60_000).toISOString(),
          checkInAttempts: 0,
          checkInLockedUntil: null,
          createdAt: now(),
          updatedAt: now(),
        };
        lessons.push(lesson);
        return lesson;
      },
      async update(id, input) {
        const lesson = lessons.find((l) => l.id === id);
        if (!lesson) return null;
        Object.assign(lesson, input, { updatedAt: now() });
        if (input.endsAt && input.checkInExpiresAt === undefined) {
          lesson.checkInExpiresAt = new Date(Date.parse(input.endsAt) + 30 * 60_000).toISOString();
        }
        return lesson;
      },
      async recordCheckInFailure(id, input) {
        // Synchronous increment: concurrent failures cannot lose counts.
        const lesson = lessons.find((l) => l.id === id);
        if (!lesson) return null;
        lesson.checkInAttempts += 1;
        if (lesson.checkInAttempts >= input.maxAttempts) {
          lesson.checkInLockedUntil = input.lockUntilIso;
        }
        lesson.updatedAt = now();
        return lesson;
      },
      async resetCheckInAttempts(id) {
        const lesson = lessons.find((l) => l.id === id);
        if (!lesson) return null;
        lesson.checkInAttempts = 0;
        lesson.checkInLockedUntil = null;
        lesson.updatedAt = now();
        return lesson;
      },
      async findOverlapping(input) {
        const start = Date.parse(input.startsAt);
        const end = Date.parse(input.endsAt);
        return lessons.filter(
          (l) =>
            l.id !== input.excludeLessonId &&
            (l.status === "SCHEDULED" || l.status === "IN_PROGRESS") &&
            (l.instructorId === input.instructorId || l.vehicleId === input.vehicleId) &&
            Date.parse(l.startsAt) < end &&
            Date.parse(l.endsAt) > start,
        );
      },
    },
    lessonSessions: {
      async create(input) {
        if (lessonSessions.some((s) => s.lessonId === input.lessonId)) {
          throw new ConflictError("Lesson already has a session");
        }
        const session: LessonSessionRecord = {
          id: randomUUID(),
          lessonId: input.lessonId,
          instructorId: input.instructorId,
          studentId: input.studentId,
          vehicleId: input.vehicleId,
          branchId: input.branchId,
          status: "ACTIVE",
          startedAt: input.startedAt,
          endedAt: null,
          studentCheckedIn: input.studentCheckedIn,
          studentConfirmed: false,
          studentConfirmedAt: null,
          studentDisputedAt: null,
          disputeReason: null,
          odometerStartKm: input.odometerStartKm ?? null,
          odometerEndKm: null,
          gpsDistanceKm: null,
          durationSeconds: null,
          trustScore: null,
          instructorNotes: null,
          skills: [],
          exceptions: [],
          lastPointAt: null,
          createdAt: now(),
          updatedAt: now(),
        };
        lessonSessions.push(session);
        return session;
      },
      async getById(id) {
        return lessonSessions.find((s) => s.id === id) ?? null;
      },
      async getByLessonId(lessonId) {
        return lessonSessions.find((s) => s.lessonId === lessonId) ?? null;
      },
      async listActive(branchId) {
        return lessonSessions.filter(
          (s) => (s.status === "ACTIVE" || s.status === "SIGNAL_LOST") && (!branchId || s.branchId === branchId),
        );
      },
      async update(id, input) {
        const session = lessonSessions.find((s) => s.id === id);
        if (!session) return null;
        Object.assign(session, input, { updatedAt: now() });
        return session;
      },
      async addGpsPoints(sessionId, points) {
        let inserted = 0;
        let duplicates = 0;
        for (const point of points) {
          if (gpsPoints.some((p) => p.sessionId === sessionId && p.seq === point.seq)) {
            duplicates += 1;
            continue;
          }
          gpsPoints.push({ ...point, sessionId, uploadedAt: now() });
          inserted += 1;
        }
        return { inserted, duplicates };
      },
      async listGpsPoints(sessionId) {
        return gpsPoints
          .filter((p) => p.sessionId === sessionId)
          .sort((a, b) => a.seq - b.seq || Date.parse(a.timestamp) - Date.parse(b.timestamp));
      },
      async countGpsPoints(sessionId) {
        return gpsPoints.filter((p) => p.sessionId === sessionId).length;
      },
      async getLastGpsPoint(sessionId, maxTimestampIso) {
        const maxMs = maxTimestampIso ? Date.parse(maxTimestampIso) : undefined;
        const points = gpsPoints
          .filter((p) => p.sessionId === sessionId && (maxMs === undefined || Date.parse(p.timestamp) <= maxMs))
          .sort((a, b) => a.seq - b.seq || Date.parse(a.timestamp) - Date.parse(b.timestamp));
        return points[points.length - 1] ?? null;
      },
      async deleteGpsPointsBefore(cutoffIso) {
        const cutoff = Date.parse(cutoffIso);
        const before = gpsPoints.length;
        for (let i = gpsPoints.length - 1; i >= 0; i -= 1) {
          if (Date.parse(gpsPoints[i]!.timestamp) < cutoff) gpsPoints.splice(i, 1);
        }
        return before - gpsPoints.length;
      },
      async deleteGpsPointsByStudent(studentId) {
        const sessionIds = new Set(lessonSessions.filter((x) => x.studentId === studentId).map((x) => x.id));
        const before = gpsPoints.length;
        for (let i = gpsPoints.length - 1; i >= 0; i -= 1) {
          if (sessionIds.has(gpsPoints[i]!.sessionId)) gpsPoints.splice(i, 1);
        }
        return before - gpsPoints.length;
      },
    },
    licenceStages: {
      async listByStudent(studentId) {
        return licenceStages
          .filter((s) => s.studentId === studentId)
          .sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
      },
      async create(input) {
        const stage: LicenceStageRecord = {
          id: randomUUID(),
          studentId: input.studentId,
          stage: input.stage,
          occurredAt: input.occurredAt,
          notes: input.notes ?? null,
          referenceNo: input.referenceNo ?? null,
        };
        licenceStages.push(stage);
        return stage;
      },
      async clearReferenceNos(studentId) {
        let cleared = 0;
        for (const stage of licenceStages) {
          if (stage.studentId === studentId && stage.referenceNo !== null) {
            stage.referenceNo = null;
            cleared += 1;
          }
        }
        return cleared;
      },
    },
    form5Certificates: {
      async listByStudent(studentId) {
        return form5Certificates
          .filter((c) => c.studentId === studentId)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      },
      async listByBranch(branchId, status) {
        return form5Certificates
          .filter((c) => c.branchId === branchId && (!status || c.status === status))
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      },
      async getById(id) {
        return form5Certificates.find((c) => c.id === id) ?? null;
      },
      async getLatestByEnrolment(enrolmentId, status) {
        const matches = form5Certificates
          .filter((c) => c.enrolmentId === enrolmentId && c.status === status)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
        return matches[0] ?? null;
      },
      async createSignOff(input) {
        const cert: Form5CertificateRecord = {
          id: randomUUID(),
          studentId: input.studentId,
          enrolmentId: input.enrolmentId,
          courseId: input.courseId,
          branchId: input.branchId,
          status: "SIGNED_OFF",
          certificateNo: null,
          signedOffByInstructorId: input.signedOffByInstructorId,
          signedOffAt: now(),
          signOffNotes: input.signOffNotes ?? null,
          evidence: input.evidence,
          issuedAt: null,
          issuedByUserId: null,
          revokedAt: null,
          revokedByUserId: null,
          revokeReason: null,
          createdAt: now(),
          updatedAt: now(),
        };
        form5Certificates.push(cert);
        return cert;
      },
      async issue(id, input) {
        const cert = form5Certificates.find((c) => c.id === id);
        if (!cert) return null;
        cert.status = "ISSUED";
        cert.certificateNo = input.certificateNo;
        cert.issuedAt = now();
        cert.issuedByUserId = input.issuedByUserId;
        cert.evidence = input.evidence;
        cert.updatedAt = now();
        return cert;
      },
      async revoke(id, input) {
        const cert = form5Certificates.find((c) => c.id === id);
        if (!cert) return null;
        cert.status = "REVOKED";
        cert.revokedAt = now();
        cert.revokedByUserId = input.revokedByUserId;
        cert.revokeReason = input.reason;
        cert.updatedAt = now();
        return cert;
      },
    },
    sarathiApplications: {
      async listByStudent(studentId) {
        return sarathiApplications
          .filter((a) => a.studentId === studentId)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      },
      async listByBranch(branchId) {
        return sarathiApplications
          .filter((a) => a.branchId === branchId)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      },
      async getById(id) {
        return sarathiApplications.find((a) => a.id === id) ?? null;
      },
      async getByApplicationNo(applicationNo) {
        return sarathiApplications.find((a) => a.applicationNo === applicationNo) ?? null;
      },
      async create(input) {
        if (sarathiApplications.some((a) => a.applicationNo === input.applicationNo)) {
          throw new ConflictError("Application number already recorded");
        }
        const app: SarathiApplicationRecord = {
          id: randomUUID(),
          studentId: input.studentId,
          branchId: input.branchId,
          kind: input.kind,
          applicationNo: input.applicationNo,
          consentGivenAt: now(),
          consentGivenByUserId: input.consentGivenByUserId,
          status: input.status ?? "DRAFT",
          notes: input.notes ?? null,
          createdAt: now(),
          updatedAt: now(),
        };
        sarathiApplications.push(app);
        return app;
      },
      async updateStatus(id, status) {
        const app = sarathiApplications.find((a) => a.id === id);
        if (!app) return null;
        app.status = status;
        app.updatedAt = now();
        return app;
      },
      async deleteByStudent(studentId) {
        const before = sarathiApplications.length;
        for (let i = sarathiApplications.length - 1; i >= 0; i -= 1) {
          if (sarathiApplications[i]!.studentId === studentId) sarathiApplications.splice(i, 1);
        }
        return before - sarathiApplications.length;
      },
    },
    sarathiDocuments: {
      async listByStudent(studentId) {
        return sarathiDocuments
          .filter((d) => d.studentId === studentId)
          .sort((a, b) => a.type.localeCompare(b.type));
      },
      async listByBranch(branchId) {
        return sarathiDocuments
          .filter((d) => d.branchId === branchId)
          .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      },
      async getById(id) {
        return sarathiDocuments.find((d) => d.id === id) ?? null;
      },
      async upsert(input) {
        const existing = sarathiDocuments.find((d) => d.studentId === input.studentId && d.type === input.type);
        if (existing) {
          existing.status = input.status;
          if (input.fileRef !== undefined) existing.fileRef = input.fileRef;
          if (input.notes !== undefined) existing.notes = input.notes;
          if (input.status === "VERIFIED") {
            existing.verifiedAt = now();
          } else if (existing.status !== "VERIFIED") {
            existing.verifiedAt = null;
            existing.verifiedByUserId = null;
          }
          existing.updatedAt = now();
          return existing;
        }
        const doc: SarathiDocumentRecord = {
          id: randomUUID(),
          studentId: input.studentId,
          branchId: input.branchId,
          type: input.type,
          status: input.status,
          fileRef: input.fileRef ?? null,
          notes: input.notes ?? null,
          verifiedByUserId: null,
          verifiedAt: input.status === "VERIFIED" ? now() : null,
          createdAt: now(),
          updatedAt: now(),
        };
        sarathiDocuments.push(doc);
        return doc;
      },
      async updateStatus(id, input) {
        const doc = sarathiDocuments.find((d) => d.id === id);
        if (!doc) return null;
        doc.status = input.status;
        if (input.status === "VERIFIED") {
          doc.verifiedByUserId = input.verifiedByUserId ?? doc.verifiedByUserId;
          doc.verifiedAt = now();
        } else {
          doc.verifiedByUserId = null;
          doc.verifiedAt = null;
        }
        doc.updatedAt = now();
        return doc;
      },
      async deleteByStudent(studentId) {
        const before = sarathiDocuments.length;
        for (let i = sarathiDocuments.length - 1; i >= 0; i -= 1) {
          if (sarathiDocuments[i]!.studentId === studentId) sarathiDocuments.splice(i, 1);
        }
        return before - sarathiDocuments.length;
      },
    },
    feeReceipts: {
      async listByStudent(studentId) {
        return feeReceipts
          .filter((r) => r.studentId === studentId)
          .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt));
      },
      async listByBranch(branchId) {
        return feeReceipts
          .filter((r) => r.branchId === branchId)
          .sort((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt));
      },
      async getByReceiptNo(receiptNo) {
        return feeReceipts.find((r) => r.receiptNo === receiptNo) ?? null;
      },
      async create(input) {
        if (feeReceipts.some((r) => r.receiptNo === input.receiptNo)) {
          throw new ConflictError("Receipt number already recorded");
        }
        const receipt: FeeReceiptRecord = {
          id: randomUUID(),
          studentId: input.studentId,
          branchId: input.branchId,
          receiptNo: input.receiptNo,
          amountPaise: input.amountPaise,
          paidAt: input.paidAt,
          paymentFor: input.paymentFor,
          paymentMethod: input.paymentMethod ?? null,
          reference: input.reference ?? null,
          recordedByUserId: input.recordedByUserId,
          createdAt: now(),
          updatedAt: now(),
        };
        feeReceipts.push(receipt);
        return receipt;
      },
      async deleteByStudent(studentId) {
        const before = feeReceipts.length;
        for (let i = feeReceipts.length - 1; i >= 0; i -= 1) {
          if (feeReceipts[i]!.studentId === studentId) feeReceipts.splice(i, 1);
        }
        return before - feeReceipts.length;
      },
    },
  };
}
