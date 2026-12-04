import { randomUUID } from "node:crypto";
import { hashPassword } from "../auth/passwords";
import {
  ConflictError,
  type BranchRecord,
  type CourseRecord,
  type EnrolmentRecord,
  type InstructorRecord,
  type ListQuery,
  type Page,
  type RefreshTokenRecord,
  type Repositories,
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

  if (options.seedDemo) {
    branches.push(
      { id: "branch-demo-1", name: "Demo Branch — Nehru Nagar", city: "Belagavi", address: null, latitude: null, longitude: null, createdAt: now(), updatedAt: now() },
      { id: "branch-demo-2", name: "Demo Branch — Angol", city: "Belagavi", address: null, latitude: null, longitude: null, createdAt: now(), updatedAt: now() },
    );
    courses.push(
      { id: "course-demo-1", name: "30-day LMV", totalLessons: 30, plannedKmPerLesson: 8, includesSimulator: true, includesClassroom: true },
      { id: "course-demo-2", name: "15-day LMV", totalLessons: 15, plannedKmPerLesson: null, includesSimulator: true, includesClassroom: true },
    );
    students.push(
      { id: "student-demo-1", userId: null, branchId: "branch-demo-1", name: "Demo Student A", phone: null, createdAt: now(), updatedAt: now() },
      { id: "student-demo-2", userId: null, branchId: "branch-demo-1", name: "Demo Student B", phone: null, createdAt: now(), updatedAt: now() },
    );
    vehicles.push(
      { id: "vehicle-demo-1", branchId: "branch-demo-1", registrationNo: "DEMO-01", label: "Demo Car 01", transmission: "MANUAL", isActive: true },
      { id: "vehicle-demo-2", branchId: "branch-demo-2", registrationNo: "DEMO-02", label: "Demo Car 02", transmission: "AUTOMATIC", isActive: true },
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
    });
  }

  return {
    kind: "memory",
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
          createdAt: now(),
          updatedAt: now(),
        };
        users.push(user);
        return user;
      },
    },
    refreshTokens: {
      async create(input) {
        const record: RefreshTokenRecord = {
          id: randomUUID(),
          userId: input.userId,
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
      async revoke(id) {
        const record = refreshTokens.find((t) => t.id === id);
        if (record) record.revokedAt = now();
      },
    },
    branches: {
      async list(query) {
        return paginate(branches.filter((b) => matchesSearch(b.name, query.search)), query);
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
        return paginate(enrolments.filter((e) => !query.studentId || e.studentId === query.studentId), query);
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
  };
}
