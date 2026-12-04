import { timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  ConfirmLessonSessionSchema,
  DisputeLessonSessionSchema,
  EndLessonSessionSchema,
  GpsBatchSchema,
  StartLessonSessionSchema,
} from "@mds/shared";
import type { Env } from "../config/env";
import { canAccessBranch, forbidBranch, requireRoles } from "../plugins/auth";
import { bodyStringField, createRateLimiter } from "../plugins/rate-limit";
import { ConflictError, type LessonRecord, type LessonSessionRecord, type Repositories } from "../repositories/types";
import { audit } from "../services/audit";
import { sessionView, summarizeSession } from "../services/lesson-session.service";

const IdParamsSchema = z.object({ id: z.string().min(1) });
const SESSION_WRITE_ROLES = ["INSTRUCTOR", "OWNER"] as const;
const SESSION_READ_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK", "INSTRUCTOR"] as const;
const CONFIRM_ROLES = ["STUDENT", "OWNER", "BRANCH_MANAGER", "FRONT_DESK"] as const;
const SIGNAL_LOST_AFTER_SECONDS = 180;
const CHECK_IN_MAX_ATTEMPTS = 5;
const CHECK_IN_LOCK_MS = 15 * 60_000;
const CHECK_IN_EARLY_MS = 60 * 60_000;

function codesMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function notFound(reply: FastifyReply, entity: string): Promise<void> {
  await reply.code(404).send({ error: "NOT_FOUND", message: `${entity} not found` });
}

async function badRequest(reply: FastifyReply, message: string): Promise<void> {
  await reply.code(400).send({ error: "VALIDATION_ERROR", message });
}

async function conflict(reply: FastifyReply, message: string): Promise<void> {
  await reply.code(409).send({ error: "CONFLICT", message });
}

/** INSTRUCTOR may act only on own lessons; OWNER may act on any. */
async function instructorMayAct(repos: Repositories, request: FastifyRequest, lesson: LessonRecord): Promise<boolean> {
  if (request.user!.role === "OWNER") return true;
  const instructor = await repos.instructors.findByUserId(request.user!.id);
  return instructor?.id === lesson.instructorId;
}

async function loadSessionContext(
  repos: Repositories,
  reply: FastifyReply,
  sessionId: string,
): Promise<{ session: LessonSessionRecord; lesson: LessonRecord } | null> {
  const session = await repos.lessonSessions.getById(sessionId);
  if (!session) {
    await notFound(reply, "Lesson session");
    return null;
  }
  const lesson = await repos.lessons.getById(session.lessonId);
  if (!lesson) {
    await notFound(reply, "Lesson");
    return null;
  }
  return { session, lesson };
}

export function registerLessonSessionRoutes(app: FastifyInstance, repos: Repositories, env: Env): void {
  const gpsRateLimit = createRateLimiter({
    max: env.GPS_RATE_LIMIT_PER_MINUTE,
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    key: (request) => `gps:${request.user?.id ?? request.ip}:${bodyStringField(request, "sessionId") ?? "unknown"}`,
    message: "GPS upload rate exceeded; retry later",
  });
  const startRateLimit = createRateLimiter({
    max: env.SESSION_START_RATE_LIMIT_PER_MINUTE,
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    key: (request) => `session-start:${request.user?.id ?? request.ip}:${bodyStringField(request, "lessonId") ?? "unknown"}`,
    message: "Too many lesson start attempts; retry later",
  });
  app.post("/lesson-sessions/start", { preHandler: [requireRoles(...SESSION_WRITE_ROLES), startRateLimit] }, async (request, reply) => {
    const payload = StartLessonSessionSchema.parse(request.body);
    const lesson = await repos.lessons.getById(payload.lessonId);
    if (!lesson) return notFound(reply, "Lesson");
    if (!canAccessBranch(request.user!, lesson.branchId)) return forbidBranch(reply);
    if (!(await instructorMayAct(repos, request, lesson))) return forbidBranch(reply);
    if (lesson.status !== "SCHEDULED") {
      return conflict(reply, `Lesson is ${lesson.status}; only SCHEDULED lessons can start`);
    }
    // Window, expiry, and lockout are evaluated against server time only.
    // A client-supplied startedAt is recorded solely when it is within the
    // small clock-skew tolerance of server time.
    const serverNowMs = Date.now();
    const requestedMs = payload.startedAt ? Date.parse(payload.startedAt) : serverNowMs;
    if (!Number.isFinite(requestedMs) || Math.abs(requestedMs - serverNowMs) > env.CHECK_IN_CLOCK_SKEW_SECONDS * 1000) {
      return badRequest(reply, "startedAt is outside the allowed clock-skew tolerance");
    }
    const startedAt = new Date(requestedMs).toISOString();
    const windowStartMs = Date.parse(lesson.startsAt) - CHECK_IN_EARLY_MS;
    const windowEndMs = Date.parse(lesson.checkInExpiresAt);
    if (serverNowMs < windowStartMs || serverNowMs > windowEndMs) {
      return badRequest(reply, "Student check-in code has expired for this lesson window");
    }
    if (lesson.checkInLockedUntil && Date.parse(lesson.checkInLockedUntil) > serverNowMs) {
      return reply.code(429).send({ error: "RATE_LIMITED", message: "Check-in is temporarily locked after repeated failures" });
    }
    if (!codesMatch(payload.studentCheckInCode, lesson.checkInCode)) {
      const updated = await repos.lessons.recordCheckInFailure(lesson.id, {
        maxAttempts: CHECK_IN_MAX_ATTEMPTS,
        lockUntilIso: new Date(serverNowMs + CHECK_IN_LOCK_MS).toISOString(),
      });
      await audit(repos, request, "LESSON_CHECKIN_FAILED", "Lesson", lesson.id, {
        attempts: updated?.checkInAttempts ?? lesson.checkInAttempts + 1,
      });
      return badRequest(reply, "Student check-in code does not match this lesson");
    }
    try {
      const session = await repos.lessonSessions.create({
        lessonId: lesson.id,
        instructorId: lesson.instructorId,
        studentId: lesson.studentId,
        vehicleId: lesson.vehicleId,
        branchId: lesson.branchId,
        startedAt,
        studentCheckedIn: true,
        odometerStartKm: payload.odometerStartKm ?? null,
      });
      await repos.lessons.resetCheckInAttempts(lesson.id);
      await repos.lessons.update(lesson.id, { status: "IN_PROGRESS" });
      await audit(repos, request, "LESSON_SESSION_STARTED", "LessonSession", session.id);
      return reply.code(201).send({ data: sessionView(session) });
    } catch (error) {
      if (error instanceof ConflictError) return conflict(reply, error.message);
      throw error;
    }
  });

  app.post("/lesson-sessions/gps-points", { preHandler: [requireRoles(...SESSION_WRITE_ROLES), gpsRateLimit] }, async (request, reply) => {
    const payload = GpsBatchSchema.parse(request.body);
    const ctx = await loadSessionContext(repos, reply, payload.sessionId);
    if (!ctx) return;
    if (!canAccessBranch(request.user!, ctx.lesson.branchId)) return forbidBranch(reply);
    if (!(await instructorMayAct(repos, request, ctx.lesson))) return forbidBranch(reply);
    if (ctx.session.status !== "ACTIVE" && ctx.session.status !== "SIGNAL_LOST") {
      return conflict(reply, `Session is ${ctx.session.status}; GPS points are accepted only for active sessions`);
    }
    const existingCount = await repos.lessonSessions.countGpsPoints(ctx.session.id);
    if (existingCount + payload.points.length > env.GPS_MAX_POINTS_PER_SESSION) {
      return reply.code(413).send({
        error: "PAYLOAD_TOO_LARGE",
        message: "GPS point cap for this session reached",
        requestId: request.id,
      });
    }
    const { inserted, duplicates } = await repos.lessonSessions.addGpsPoints(ctx.session.id, payload.points);
    const summary = await summarizeSession(repos, ctx.session, ctx.lesson, env.GPS_CLOCK_SKEW_MINUTES);
    if (summary.exceptions.length > 0) {
      await audit(repos, request, "GPS_EXCEPTIONS", "LessonSession", ctx.session.id, { exceptions: summary.exceptions });
    }
    return {
      data: {
        sessionId: ctx.session.id,
        insertedCount: inserted,
        duplicateCount: duplicates,
        acceptedCount: summary.acceptedCount,
        rejectedCount: summary.rejectedCount,
        distanceKm: summary.distanceKm,
        durationSeconds: summary.durationSeconds,
        trustScore: summary.trustScore,
        exceptions: summary.exceptions,
        lastPointAt: summary.lastPointAt,
      },
    };
  });

  app.post("/lesson-sessions/end", { preHandler: requireRoles(...SESSION_WRITE_ROLES) }, async (request, reply) => {
    const payload = EndLessonSessionSchema.parse(request.body);
    const ctx = await loadSessionContext(repos, reply, payload.sessionId);
    if (!ctx) return;
    if (!canAccessBranch(request.user!, ctx.lesson.branchId)) return forbidBranch(reply);
    if (!(await instructorMayAct(repos, request, ctx.lesson))) return forbidBranch(reply);
    if (ctx.session.status !== "ACTIVE" && ctx.session.status !== "SIGNAL_LOST") {
      return conflict(reply, `Session is ${ctx.session.status}; only active sessions can end`);
    }
    if (
      payload.odometerEndKm !== undefined &&
      ctx.session.odometerStartKm !== null &&
      payload.odometerEndKm < ctx.session.odometerStartKm
    ) {
      return badRequest(reply, "odometerEndKm cannot be less than odometerStartKm");
    }
    const endedAt = payload.endedAt ?? new Date().toISOString();
    if (Date.parse(endedAt) < Date.parse(ctx.session.startedAt)) {
      return badRequest(reply, "endedAt cannot be before startedAt");
    }
    if (Date.parse(endedAt) > Date.parse(ctx.lesson.endsAt) + 2 * 60 * 60_000) {
      return badRequest(reply, "endedAt is outside the lesson window");
    }
    const updated = await repos.lessonSessions.update(ctx.session.id, {
      status: "COMPLETED",
      endedAt,
      skills: payload.skills,
      instructorNotes: payload.instructorNotes ?? null,
      odometerEndKm: payload.odometerEndKm ?? ctx.session.odometerEndKm,
    });
    await repos.lessons.update(ctx.lesson.id, { status: "COMPLETED" });
    await audit(repos, request, "LESSON_SESSION_ENDED", "LessonSession", ctx.session.id);
    const summary = await summarizeSession(repos, updated!, ctx.lesson, env.GPS_CLOCK_SKEW_MINUTES);
    const fresh = await repos.lessonSessions.getById(ctx.session.id);
    return { data: sessionView(fresh!, summary) };
  });

  app.post("/lesson-sessions/confirm", { preHandler: requireRoles(...CONFIRM_ROLES) }, async (request, reply) => {
    const payload = ConfirmLessonSessionSchema.parse(request.body);
    const ctx = await loadSessionContext(repos, reply, payload.sessionId);
    if (!ctx) return;
    if (!canAccessBranch(request.user!, ctx.lesson.branchId)) return forbidBranch(reply);
    if (request.user!.role === "STUDENT") {
      const student = await repos.students.getById(ctx.session.studentId);
      if (!student?.userId || student.userId !== request.user!.id) return forbidBranch(reply);
    }
    if (ctx.session.status !== "COMPLETED") {
      return conflict(reply, `Session is ${ctx.session.status}; only completed sessions can be confirmed`);
    }
    const updated = await repos.lessonSessions.update(ctx.session.id, {
      studentConfirmed: true,
      studentConfirmedAt: new Date().toISOString(),
    });
    await audit(repos, request, "LESSON_SESSION_CONFIRMED", "LessonSession", ctx.session.id);
    const summary = await summarizeSession(repos, updated!, ctx.lesson, env.GPS_CLOCK_SKEW_MINUTES);
    const fresh = await repos.lessonSessions.getById(ctx.session.id);
    return { data: sessionView(fresh!, summary) };
  });

  app.post("/lesson-sessions/dispute", { preHandler: requireRoles(...CONFIRM_ROLES) }, async (request, reply) => {
    const payload = DisputeLessonSessionSchema.parse(request.body);
    const ctx = await loadSessionContext(repos, reply, payload.sessionId);
    if (!ctx) return;
    if (!canAccessBranch(request.user!, ctx.lesson.branchId)) return forbidBranch(reply);
    if (request.user!.role === "STUDENT") {
      const student = await repos.students.getById(ctx.session.studentId);
      if (!student?.userId || student.userId !== request.user!.id) return forbidBranch(reply);
    }
    if (ctx.session.status !== "COMPLETED") {
      return conflict(reply, `Session is ${ctx.session.status}; only completed sessions can be disputed`);
    }
    const updated = await repos.lessonSessions.update(ctx.session.id, {
      status: "DISPUTED",
      studentConfirmed: false,
      studentDisputedAt: new Date().toISOString(),
      disputeReason: payload.reason,
    });
    await audit(repos, request, "LESSON_SESSION_DISPUTED", "LessonSession", ctx.session.id);
    const summary = await summarizeSession(repos, updated!, ctx.lesson, env.GPS_CLOCK_SKEW_MINUTES);
    const fresh = await repos.lessonSessions.getById(ctx.session.id);
    return { data: sessionView(fresh!, summary) };
  });

  app.get("/lesson-sessions/live", { preHandler: requireRoles(...SESSION_READ_ROLES) }, async (request, reply) => {
    const user = request.user!;
    let branchId: string | undefined;
    if (user.role === "OWNER") {
      branchId = undefined;
    } else if (user.branchId) {
      branchId = user.branchId;
    } else {
      return forbidBranch(reply);
    }
    let sessions = await repos.lessonSessions.listActive(branchId);
    if (user.role === "INSTRUCTOR") {
      const instructor = await repos.instructors.findByUserId(user.id);
      sessions = sessions.filter((s) => s.instructorId === instructor?.id);
    }
    const nowMs = Date.now();
    const data = [];
    for (const session of sessions) {
      // Freshness counts accepted points only: session.lastPointAt is the
      // last accepted point, so rejected/future points cannot look fresh.
      const last = session.lastPointAt
        ? await repos.lessonSessions.getLastGpsPoint(session.id, session.lastPointAt)
        : null;
      const lastPointAt = session.lastPointAt;
      const ageSeconds = lastPointAt ? Math.max(0, Math.round((nowMs - Date.parse(lastPointAt)) / 1000)) : null;
      const stale = ageSeconds === null || ageSeconds > SIGNAL_LOST_AFTER_SECONDS;
      data.push({
        ...sessionView(session),
        status: stale ? "SIGNAL_LOST" : session.status,
        elapsedSeconds: Math.max(0, Math.round((nowMs - Date.parse(session.startedAt)) / 1000)),
        distanceKm: session.gpsDistanceKm,
        lastLocation: last ? { latitude: last.latitude, longitude: last.longitude, timestamp: last.timestamp } : null,
        lastPointAt,
        dataAgeSeconds: ageSeconds,
        stale,
      });
    }
    return { data };
  });

  app.get("/lesson-sessions/:id", { preHandler: requireRoles(...SESSION_READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const ctx = await loadSessionContext(repos, reply, id);
    if (!ctx) return;
    if (!canAccessBranch(request.user!, ctx.lesson.branchId)) return forbidBranch(reply);
    if (request.user!.role === "INSTRUCTOR" && !(await instructorMayAct(repos, request, ctx.lesson))) {
      return forbidBranch(reply);
    }
    const gpsPointCount = await repos.lessonSessions.countGpsPoints(ctx.session.id);
    return { data: { ...sessionView(ctx.session), gpsPointCount } };
  });

  app.get("/lessons/:id/session", { preHandler: requireRoles(...SESSION_READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const lesson = await repos.lessons.getById(id);
    if (!lesson) return notFound(reply, "Lesson");
    if (!canAccessBranch(request.user!, lesson.branchId)) return forbidBranch(reply);
    if (request.user!.role === "INSTRUCTOR" && !(await instructorMayAct(repos, request, lesson))) {
      return forbidBranch(reply);
    }
    const session = await repos.lessonSessions.getByLessonId(id);
    if (!session) return notFound(reply, "Lesson session");
    return { data: sessionView(session) };
  });
}
