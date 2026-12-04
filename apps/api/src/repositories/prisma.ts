import {
  ConflictError,
  type BranchRecord,
  type CourseRecord,
  type EnrolmentRecord,
  type InstructorRecord,
  type Page,
  type RefreshTokenRecord,
  type Repositories,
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
}

interface PrismaLike {
  user: Delegate<Record<string, unknown>>;
  refreshToken: Delegate<Record<string, unknown>>;
  branch: Delegate<Record<string, unknown>>;
  instructor: Delegate<Record<string, unknown>>;
  student: Delegate<Record<string, unknown>>;
  vehicle: Delegate<Record<string, unknown>>;
  course: Delegate<Record<string, unknown>>;
  studentCourse: Delegate<Record<string, unknown>>;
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
  };
}

function toStudent(row: Record<string, unknown>): StudentRecord {
  return {
    id: String(row.id),
    userId: strOrNull(row.userId),
    branchId: String(row.branchId),
    name: String(row.name),
    phone: strOrNull(row.phone),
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
    tokenHash: String(row.tokenHash),
    expiresAt: iso(row.expiresAt),
    revokedAt: isoOrNull(row.revokedAt),
    createdAt: iso(row.createdAt),
  };
}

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
    },
    refreshTokens: {
      async create(input) {
        return toRefreshToken(
          await prisma.refreshToken.create({
            data: { userId: input.userId, tokenHash: input.tokenHash, expiresAt: input.expiresAt },
          }),
        );
      },
      async findByHash(tokenHash) {
        const row = await prisma.refreshToken.findUnique({ where: { tokenHash } });
        return row ? toRefreshToken(row) : null;
      },
      async revoke(id) {
        await prisma.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } });
      },
    },
    branches: {
      async list(query) {
        const where = query.search ? { name: { contains: query.search, mode: "insensitive" } } : {};
        return pageOf(prisma.branch, where, query, toBranch);
      },
      async getById(id) {
        const row = await prisma.branch.findUnique({ where: { id } });
        return row ? toBranch(row) : null;
      },
      async create(input) {
        return toBranch(await prisma.branch.create({ data: input }));
      },
      async update(id, input) {
        const existing = await prisma.branch.findUnique({ where: { id } });
        if (!existing) return null;
        return toBranch(await prisma.branch.update({ where: { id }, data: input }));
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
          await prisma.student.create({ data: { name: input.name, branchId: input.branchId, phone: input.phone ?? null } }),
        );
      },
      async update(id, input) {
        const existing = await prisma.student.findUnique({ where: { id } });
        if (!existing) return null;
        return toStudent(await prisma.student.update({ where: { id }, data: input }));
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
              data: { branchId: input.branchId, registrationNo: input.registrationNo, label: input.label, transmission: input.transmission ?? null },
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
        try {
          return toVehicle(await prisma.vehicle.update({ where: { id }, data: input }));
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
        const where = query.studentId ? { studentId: query.studentId } : {};
        return pageOf(prisma.studentCourse, where, query, toEnrolment);
      },
      async create(input) {
        return toEnrolment(await prisma.studentCourse.create({ data: input }));
      },
    },
  };
}
