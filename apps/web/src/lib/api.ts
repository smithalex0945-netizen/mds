import type { LessonStatus, UserRole } from "@mds/shared";

export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:4000/api";

if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PUBLIC_API_BASE_URL &&
  !API_BASE_URL.startsWith("https://")
) {
  throw new Error("NEXT_PUBLIC_API_BASE_URL must use https:// in production");
}

export interface AuthUser {
  id: string;
  name?: string;
  email: string;
  role: UserRole;
  branchId: string | null;
}

export interface Branch {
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
  premisesOwnership: "OWNED" | "LEASED" | null;
  premisesAreaSqFt: number | null;
  classroomCapacity: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Instructor {
  id: string;
  userId: string;
  branchId: string;
  name: string;
  email: string | null;
  licenceNumber: string | null;
  licenceExpiry: string | null;
  /** Stage 7 — issuing RTO, licence class taught, years of experience. */
  licenceIssuingAuthority: string | null;
  licenceClass: "LMV" | "MCWG" | "MCWOG" | "HMV" | "OTHER" | null;
  experienceYears: number | null;
}

export interface Student {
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

export interface Vehicle {
  id: string;
  branchId: string;
  registrationNo: string;
  label: string;
  transmission: string | null;
  /** Stage 7 — vehicle class, dual-control fitment, fitness expiry. */
  vehicleClass: "LMV" | "MCWG" | "MCWOG" | "HMV" | "OTHER" | null;
  dualControl: boolean;
  fitnessExpiry: string | null;
  isActive: boolean;
}

export interface Course {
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

export interface LicenceStage {
  id: string;
  studentId: string;
  stage: string;
  occurredAt: string;
  notes: string | null;
  referenceNo: string | null;
}

export interface BranchRtoProfile {
  branch: Branch;
  missingFields: string[];
  complete: boolean;
}

/** Stage 8 — Form 14 student register (CMVR Rule 27). Null = not recorded. */
export interface Form14Entry {
  studentId: string;
  studentName: string;
  phone: string | null;
  address: string | null;
  learnerLicenceNo: string | null;
  learnerLicenceIssuedAt: string | null;
  learnerLicenceExpiry: string | null;
  drivingLicenceNo: string | null;
  courseName: string | null;
  enrolledAt: string | null;
  prescribedTheoryHours: number | null;
  prescribedPracticalHours: number | null;
  completedTheoryHours: number;
  completedPracticalHours: number;
  completedSimulatorHours: number;
  completedLessons: number;
  presentCount: number;
  totalGpsKm: number;
  missingFields: string[];
  syllabusComplete: boolean;
}

export interface Form14Document {
  form: "FORM_14";
  generatedAt: string;
  branch: Branch;
  entries: Form14Entry[];
}

/** Stage 8 — Form 15 daily driving log (CMVR Rule 27). */
export interface Form15Entry {
  date: string;
  lessonId: string;
  studentName: string;
  instructorName: string;
  vehicleRegistrationNo: string;
  lessonKind: string | null;
  attendanceStatus: string | null;
  actualStart: string | null;
  actualEnd: string | null;
  durationMinutes: number | null;
  gpsDistanceKm: number | null;
  odometerDistanceKm: number | null;
  studentCheckedIn: boolean | null;
  trustScore: number | null;
  status: string;
}

export interface Form15Document {
  form: "FORM_15";
  generatedAt: string;
  branch: Branch;
  from: string | null;
  to: string | null;
  entries: Form15Entry[];
}

export interface Enrolment {
  id: string;
  studentId: string;
  courseId: string;
  enrolledAt: string;
  completedAt: string | null;
}

/** Stage 9 — Form 5 test readiness + certificate (CMVR Rule 27). */
export interface Form5Readiness {
  studentId: string;
  studentName: string;
  branchId: string;
  enrolmentId: string | null;
  courseName: string | null;
  prescribedTheoryHours: number | null;
  prescribedPracticalHours: number | null;
  completedTheoryHours: number;
  completedPracticalHours: number;
  attendancePct: number | null;
  totalGpsKm: number;
  avgTrustScore: number | null;
  confirmedSessions: number;
  disputedSessions: number;
  unconfirmedSessions: number;
  totalSessions: number;
  distinctSkills: string[];
  missingFields: string[];
  syllabusComplete: boolean;
  readinessScore: number;
  blockers: string[];
  warnings: string[];
  readyToSignOff: boolean;
  readyToIssue: boolean;
  signOff: Form5Certificate | null;
  issuedCertificate: Form5Certificate | null;
}

export interface Form5Certificate {
  id: string;
  studentId: string;
  enrolmentId: string;
  courseId: string;
  branchId: string;
  status: "SIGNED_OFF" | "ISSUED" | "REVOKED";
  certificateNo: string | null;
  signedOffByInstructorId: string;
  signedOffAt: string;
  signOffNotes: string | null;
  issuedAt: string | null;
  issuedByUserId: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
}

/** Stage 10 — Sarathi workflow + RTO export pack. */
export interface SarathiReminder {
  key: string;
  studentId: string;
  studentName: string;
  type: string;
  title: string;
  detail: string;
  dueDate: string | null;
  status: "UPCOMING" | "DUE" | "OVERDUE";
}

export interface SarathiWorkflow {
  student: { id: string; name: string; branchId: string };
  links: Record<string, string>;
  applications: Array<{ id: string; kind: string; applicationNo: string; status: string }>;
  checklist: Array<{ type: string; label: string; required: boolean; status: string }>;
  feeReceipts: Array<{ id: string; receiptNo: string; amountPaise: number; paymentFor: string }>;
  reminders: SarathiReminder[];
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
  /** Stage 7 — lesson kind + attendance feed the Form 15 daily log. */
  lessonKind: "THEORY" | "PRACTICAL" | "SIMULATOR" | null;
  attendanceStatus: "PRESENT" | "ABSENT" | "LATE" | null;
  attendanceMarkedAt: string | null;
  /** Staff-only; null for instructor-role reads. */
  checkInCode: string | null;
  checkInExpiresAt?: string;
  checkInAttempts?: number;
  checkInLockedUntil?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LessonSession {
  id: string;
  lessonId: string;
  branchId: string;
  instructorId: string;
  studentId: string;
  vehicleId: string;
  status: string;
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

export interface PageResult<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number };
}

interface TokenPair {
  accessToken: string;
  user: AuthUser;
}

// Access tokens live in memory only; the refresh token is an httpOnly
// cookie set by the API and never touches web storage. Only the
// non-sensitive user profile is kept in sessionStorage for reloads.
let accessTokenInMemory: string | null = null;
const USER_KEY = "mds.user";

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

function storeTokens(tokens: TokenPair): void {
  accessTokenInMemory = tokens.accessToken;
  window.sessionStorage.setItem(USER_KEY, JSON.stringify(tokens.user));
  // Clean up any pre-cookie-flow tokens left in localStorage.
  window.localStorage.removeItem("mds.accessToken");
  window.localStorage.removeItem("mds.refreshToken");
  window.localStorage.removeItem(USER_KEY);
}

export function clearTokens(): void {
  accessTokenInMemory = null;
  window.sessionStorage.removeItem(USER_KEY);
  window.localStorage.removeItem("mds.accessToken");
  window.localStorage.removeItem("mds.refreshToken");
  window.localStorage.removeItem(USER_KEY);
}

const WEB_HEADERS = { "x-mds-client": "web" };

export class ApiError extends Error {
  status: number;
  code?: string;
  issues?: unknown;
  constructor(status: number, message: string, code?: string, issues?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

async function parseError(response: Response): Promise<ApiError> {
  let body: { error?: string; message?: string; issues?: unknown } = {};
  try {
    body = (await response.json()) as typeof body;
  } catch {
    // non-JSON error body
  }
  return new ApiError(response.status, body.message ?? `Request failed (${response.status})`, body.error, body.issues);
}

async function refreshTokens(): Promise<boolean> {
  const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...WEB_HEADERS },
    body: JSON.stringify({}),
  });
  if (!response.ok) {
    clearTokens();
    return false;
  }
  storeTokens((await response.json()) as TokenPair);
  return true;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}, retry = true): Promise<T> {
  if (!accessTokenInMemory && retry) {
    // Page reload: mint a fresh access token from the refresh cookie.
    await refreshTokens();
  }
  const accessToken = accessTokenInMemory;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...WEB_HEADERS,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(init.headers ?? {}),
    },
  });
  if (response.status === 401 && retry && (await refreshTokens())) {
    return apiFetch<T>(path, init, false);
  }
  if (!response.ok) throw await parseError(response);
  return (await response.json()) as T;
}

export async function login(email: string, password: string): Promise<AuthUser> {
  const response = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", ...WEB_HEADERS },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw await parseError(response);
  const tokens = (await response.json()) as TokenPair;
  storeTokens(tokens);
  return tokens.user;
}

export async function logout(): Promise<void> {
  try {
    await fetch(`${API_BASE_URL}/auth/logout`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", ...WEB_HEADERS },
      body: JSON.stringify({}),
    });
  } finally {
    clearTokens();
  }
}

export async function fetchMe(): Promise<AuthUser> {
  const result = await apiFetch<{ user: AuthUser }>("/auth/me");
  const stored = getStoredUser();
  return { ...result.user, name: stored?.name };
}

function listPath(base: string, params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const qs = query.toString();
  return qs ? `${base}?${qs}` : base;
}

export const api = {
  branches: (params: { pageSize?: number; search?: string } = {}) =>
    apiFetch<PageResult<Branch>>(listPath("/branches", { pageSize: 100, ...params })),
  createBranch: (body: unknown) => apiFetch<{ data: Branch }>("/branches", { method: "POST", body: JSON.stringify(body) }),
  updateBranch: (id: string, body: unknown) =>
    apiFetch<{ data: Branch }>(`/branches/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  branchRtoProfile: (id: string) =>
    apiFetch<{ data: BranchRtoProfile }>(`/branches/${id}/rto-profile`),
  form14: (branchId: string) =>
    apiFetch<{ data: Form14Document }>(`/branches/${branchId}/form-14`),
  form15: (branchId: string, params: { date?: string; from?: string; to?: string } = {}) =>
    apiFetch<{ data: Form15Document }>(listPath(`/branches/${branchId}/form-15`, params)),
  branchReadiness: (branchId: string) =>
    apiFetch<{ data: Form5Readiness[] }>(`/branches/${branchId}/readiness`),
  studentReadiness: (studentId: string) => apiFetch<{ data: Form5Readiness }>(`/students/${studentId}/readiness`),
  signOffForm5: (studentId: string, body: { notes?: string }) =>
    apiFetch<{ data: Form5Certificate }>(`/students/${studentId}/form-5/sign-off`, {
      method: "POST",
      body: JSON.stringify(body),
    }),
  issueForm5: (studentId: string) =>
    apiFetch<{ data: Form5Certificate }>(`/students/${studentId}/form-5/issue`, { method: "POST", body: "{}" }),
  revokeForm5: (studentId: string, reason: string) =>
    apiFetch<{ data: Form5Certificate }>(`/students/${studentId}/form-5/revoke`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
  /** Stage 10 — Sarathi reminders for a branch + workflow for one student. */
  branchReminders: (branchId: string) =>
    apiFetch<{ data: SarathiReminder[] }>(`/branches/${branchId}/reminders`),
  sarathiWorkflow: (studentId: string) =>
    apiFetch<{ data: SarathiWorkflow }>(`/students/${studentId}/sarathi`),
  /** Stage 10 — export-pack download URL (JSON/HTML print-to-PDF/CSV). */
  exportPackUrl: (branchId: string, format: "json" | "html" | "csv") =>
    `${API_BASE_URL}/branches/${branchId}/rto-export-pack?format=${format}`,

  instructors: (params: { branchId?: string; search?: string } = {}) =>
    apiFetch<PageResult<Instructor>>(listPath("/instructors", { pageSize: 100, ...params })),
  createInstructor: (body: unknown) =>
    apiFetch<{ data: Instructor }>("/instructors", { method: "POST", body: JSON.stringify(body) }),
  updateInstructor: (id: string, body: unknown) =>
    apiFetch<{ data: Instructor }>(`/instructors/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  students: (params: { branchId?: string; search?: string } = {}) =>
    apiFetch<PageResult<Student>>(listPath("/students", { pageSize: 100, ...params })),
  createStudent: (body: unknown) => apiFetch<{ data: Student }>("/students", { method: "POST", body: JSON.stringify(body) }),
  updateStudent: (id: string, body: unknown) =>
    apiFetch<{ data: Student }>(`/students/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  licenceStages: (studentId: string) =>
    apiFetch<{ data: LicenceStage[] }>(`/students/${studentId}/licence-stages`),
  createLicenceStage: (studentId: string, body: unknown) =>
    apiFetch<{ data: LicenceStage }>(`/students/${studentId}/licence-stages`, {
      method: "POST",
      body: JSON.stringify(body),
    }),

  vehicles: (params: { branchId?: string; search?: string } = {}) =>
    apiFetch<PageResult<Vehicle>>(listPath("/vehicles", { pageSize: 100, ...params })),
  createVehicle: (body: unknown) => apiFetch<{ data: Vehicle }>("/vehicles", { method: "POST", body: JSON.stringify(body) }),
  updateVehicle: (id: string, body: unknown) =>
    apiFetch<{ data: Vehicle }>(`/vehicles/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  courses: () => apiFetch<PageResult<Course>>(listPath("/courses", { pageSize: 100 })),
  createCourse: (body: unknown) => apiFetch<{ data: Course }>("/courses", { method: "POST", body: JSON.stringify(body) }),
  updateCourse: (id: string, body: unknown) =>
    apiFetch<{ data: Course }>(`/courses/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  enrolments: (params: { studentId?: string } = {}) =>
    apiFetch<PageResult<Enrolment>>(listPath("/enrolments", { pageSize: 100, ...params })),
  createEnrolment: (body: unknown) =>
    apiFetch<{ data: Enrolment }>("/enrolments", { method: "POST", body: JSON.stringify(body) }),

  lessons: (params: { branchId?: string; status?: string; from?: string; to?: string; studentId?: string; instructorId?: string } = {}) =>
    apiFetch<PageResult<Lesson>>(listPath("/lessons", { pageSize: 100, ...params })),
  lesson: (id: string) => apiFetch<{ data: Lesson }>(`/lessons/${id}`),
  createLesson: (body: unknown) => apiFetch<{ data: Lesson }>("/lessons", { method: "POST", body: JSON.stringify(body) }),
  updateLesson: (id: string, body: unknown) =>
    apiFetch<{ data: Lesson }>(`/lessons/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  unlockCheckIn: (id: string) =>
    apiFetch<{ data: Lesson }>(`/lessons/${id}/check-in/unlock`, { method: "POST", body: JSON.stringify({}) }),
  lessonSession: (lessonId: string) => apiFetch<{ data: LessonSession }>(`/lessons/${lessonId}/session`),
  liveSessions: () => apiFetch<{ data: LiveSession[] }>("/lesson-sessions/live"),
  confirmSession: (sessionId: string) =>
    apiFetch<{ data: LessonSession }>("/lesson-sessions/confirm", { method: "POST", body: JSON.stringify({ sessionId }) }),
  disputeSession: (sessionId: string, reason: string) =>
    apiFetch<{ data: LessonSession }>("/lesson-sessions/dispute", { method: "POST", body: JSON.stringify({ sessionId, reason }) }),
};

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const issues = error.issues as Array<{ path?: unknown[]; message?: string }> | undefined;
    if (Array.isArray(issues) && issues.length > 0) {
      return issues.map((i) => `${Array.isArray(i.path) ? i.path.join(".") : "field"}: ${i.message ?? "invalid"}`).join("; ");
    }
    return error.message;
  }
  if (error instanceof TypeError) return "Could not reach the API. Is the Fastify service running?";
  return error instanceof Error ? error.message : "Something went wrong";
}
