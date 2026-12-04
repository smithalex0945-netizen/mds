import type { UserRole } from "@mds/shared";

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
  createdAt: string;
  updatedAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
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
}

export interface RefreshTokenRepository {
  create(input: { userId: string; tokenHash: string; expiresAt: Date }): Promise<RefreshTokenRecord>;
  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revoke(id: string): Promise<void>;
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

export interface Repositories {
  users: UserRepository;
  refreshTokens: RefreshTokenRepository;
  branches: BranchRepository;
  instructors: InstructorRepository;
  students: StudentRepository;
  vehicles: VehicleRepository;
  courses: CourseRepository;
  enrolments: EnrolmentRepository;
  /** "prisma" in production wiring, "memory" for local dev/tests. */
  kind: "prisma" | "memory";
}
