import type {
  EndLessonSessionPayload,
  GpsPointInput,
  StartLessonSessionPayload,
} from "@mds/shared";
import { startOfLocalDay } from "../lib/format";
import { clearAuth, getAccessToken, getRefreshToken, getStoredAuth, storeAuth, storeUser } from "../services/authStorage";
import type {
  AuthUser,
  Branch,
  EnrichedLesson,
  GpsUploadResult,
  Lesson,
  LessonSession,
  LiveSession,
  PageResult,
  Student,
  TokenPair,
  Vehicle,
} from "./types";

function normalizeApiBaseUrl(raw: string | undefined): string {
  const value = (raw ?? "http://localhost:4000/api").trim().replace(/\/+$/, "");
  return value.endsWith("/api") ? value : `${value}/api`;
}

export const API_BASE_URL = normalizeApiBaseUrl(process.env.EXPO_PUBLIC_API_URL);

if (!__DEV__ && process.env.EXPO_PUBLIC_API_URL && !API_BASE_URL.startsWith("https://")) {
  throw new Error("EXPO_PUBLIC_API_URL must use https:// in production builds");
}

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

export function isNetworkError(error: unknown): boolean {
  return error instanceof TypeError || (error instanceof Error && error.name === "AbortError");
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    const issues = error.issues as Array<{ path?: unknown[]; message?: string }> | undefined;
    if (Array.isArray(issues) && issues.length > 0) {
      return issues
        .map((issue) => `${Array.isArray(issue.path) ? issue.path.join(".") : "field"}: ${issue.message ?? "invalid"}`)
        .join("; ");
    }
    return error.message;
  }
  if (isNetworkError(error)) return "Could not reach the API. Check the connection and API URL, then retry.";
  return error instanceof Error ? error.message : "Something went wrong";
}

let sessionExpiredHandler: (() => void) | undefined;
let refreshInFlight: Promise<boolean> | undefined;

export function setSessionExpiredHandler(handler: (() => void) | undefined): void {
  sessionExpiredHandler = handler;
}

async function parseJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return {};
  }
}

async function toApiError(response: Response): Promise<ApiError> {
  const body = (await parseJson(response)) as { error?: string; message?: string; issues?: unknown };
  return new ApiError(response.status, body.message ?? `Request failed (${response.status})`, body.error, body.issues);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 15000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function refreshTokens(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refreshToken = await getRefreshToken();
    if (!refreshToken) return false;
    try {
      const response = await fetchWithTimeout(`${API_BASE_URL}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!response.ok) {
        if (response.status === 401) {
          await clearAuth();
          sessionExpiredHandler?.();
          return false;
        }
        throw await toApiError(response);
      }
      await storeAuth((await parseJson(response)) as TokenPair);
      return true;
    } catch (error) {
      // A network/server failure is not proof the refresh token is invalid.
      // Propagate it so callers keep the stored session for offline recovery.
      throw error;
    }
  })();
  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = undefined;
  }
}

interface RequestOptions {
  auth?: boolean;
  retryOnUnauthorized?: boolean;
  timeoutMs?: number;
}

async function request<T>(path: string, init: RequestInit = {}, options: RequestOptions = {}): Promise<T> {
  const auth = options.auth ?? true;
  const accessToken = auth ? await getAccessToken() : null;
  const response = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(init.headers ?? {}),
      },
    },
    options.timeoutMs,
  );

  if (response.status === 401 && auth && (options.retryOnUnauthorized ?? true)) {
    if (await refreshTokens()) {
      return request<T>(path, init, { ...options, retryOnUnauthorized: false });
    }
  }
  if (!response.ok) throw await toApiError(response);
  return (await parseJson(response)) as T;
}

function listPath(base: string, params: Record<string, string | number | undefined>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") query.set(key, String(value));
  }
  const qs = query.toString();
  return qs ? `${base}?${qs}` : base;
}

async function fetchAllPages<T>(base: string, params: Record<string, string | number | undefined> = {}): Promise<T[]> {
  const pageSize = 100;
  const all: T[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (all.length < total) {
    const result = await request<PageResult<T>>(listPath(base, { ...params, page, pageSize }));
    all.push(...result.data);
    total = result.pagination.total;
    if (result.data.length === 0) break;
    page += 1;
  }
  return all;
}

function enrichLesson(
  lesson: Lesson,
  students: Map<string, Student>,
  vehicles: Map<string, Vehicle>,
  branches: Map<string, Branch>,
): EnrichedLesson {
  const student = students.get(lesson.studentId);
  const vehicle = vehicles.get(lesson.vehicleId);
  const branch = branches.get(lesson.branchId);
  return {
    ...lesson,
    studentName: student?.name ?? "Student",
    vehicleLabel: vehicle?.label ?? "Vehicle",
    vehicleRegistrationNo: vehicle?.registrationNo ?? "",
    branchName: branch?.name ?? "Branch",
  };
}

export const api = {
  async login(email: string, password: string): Promise<AuthUser> {
    const tokens = await request<TokenPair>(
      "/auth/login",
      { method: "POST", body: JSON.stringify({ email: email.trim(), password }) },
      { auth: false },
    );
    await storeAuth(tokens);
    return tokens.user;
  },

  async logout(): Promise<void> {
    const refreshToken = await getRefreshToken();
    try {
      if (refreshToken) {
        await request(
          "/auth/logout",
          { method: "POST", body: JSON.stringify({ refreshToken }) },
          { auth: false, timeoutMs: 8000 },
        );
      }
    } finally {
      await clearAuth();
    }
  },

  async me(): Promise<AuthUser> {
    const result = await request<{ user: AuthUser }>("/auth/me");
    const stored = await getStoredAuth();
    const user = { ...result.user, name: stored?.user.name ?? result.user.name };
    await storeUser(user);
    return user;
  },

  async instructorLessons(user: AuthUser): Promise<EnrichedLesson[]> {
    const todayStart = startOfLocalDay(new Date());
    const rangeEnd = new Date(todayStart);
    rangeEnd.setDate(rangeEnd.getDate() + 8);
    const [rangeLessons, inProgressLessons, students, vehicles, branches] = await Promise.all([
      fetchAllPages<Lesson>("/lessons", { from: todayStart.toISOString(), to: rangeEnd.toISOString() }),
      fetchAllPages<Lesson>("/lessons", { status: "IN_PROGRESS" }),
      fetchAllPages<Student>("/students", { branchId: user.branchId ?? undefined }),
      fetchAllPages<Vehicle>("/vehicles", { branchId: user.branchId ?? undefined }),
      fetchAllPages<Branch>("/branches"),
    ]);
    const byId = new Map<string, Lesson>();
    for (const lesson of [...rangeLessons, ...inProgressLessons]) byId.set(lesson.id, lesson);
    const studentMap = new Map(students.map((student) => [student.id, student]));
    const vehicleMap = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
    const branchMap = new Map(branches.map((branch) => [branch.id, branch]));
    return [...byId.values()]
      .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      .map((lesson) => enrichLesson(lesson, studentMap, vehicleMap, branchMap));
  },

  async lesson(id: string): Promise<Lesson> {
    const result = await request<{ data: Lesson }>(`/lessons/${id}`);
    return result.data;
  },

  async enrichedLesson(id: string): Promise<EnrichedLesson> {
    const lesson = await api.lesson(id);
    const [studentResult, vehicleResult, branchResult] = await Promise.all([
      request<{ data: Student }>(`/students/${lesson.studentId}`),
      request<{ data: Vehicle }>(`/vehicles/${lesson.vehicleId}`),
      request<{ data: Branch }>(`/branches/${lesson.branchId}`),
    ]);
    return enrichLesson(
      lesson,
      new Map([[studentResult.data.id, studentResult.data]]),
      new Map([[vehicleResult.data.id, vehicleResult.data]]),
      new Map([[branchResult.data.id, branchResult.data]]),
    );
  },

  async startSession(payload: StartLessonSessionPayload): Promise<LessonSession> {
    const result = await request<{ data: LessonSession }>("/lesson-sessions/start", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return result.data;
  },

  async uploadGpsPoints(sessionId: string, points: GpsPointInput[]): Promise<GpsUploadResult> {
    const result = await request<{ data: GpsUploadResult }>("/lesson-sessions/gps-points", {
      method: "POST",
      body: JSON.stringify({ sessionId, points }),
    });
    return result.data;
  },

  async endSession(payload: EndLessonSessionPayload): Promise<LessonSession> {
    const result = await request<{ data: LessonSession }>("/lesson-sessions/end", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return result.data;
  },

  async session(id: string): Promise<LessonSession> {
    const result = await request<{ data: LessonSession }>(`/lesson-sessions/${id}`);
    return result.data;
  },

  async lessonSession(lessonId: string): Promise<LessonSession> {
    const result = await request<{ data: LessonSession }>(`/lessons/${lessonId}/session`);
    return result.data;
  },

  async liveSessions(): Promise<LiveSession[]> {
    const result = await request<{ data: LiveSession[] }>("/lesson-sessions/live");
    return result.data;
  },
};
