import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { LessonCreateSchema, LessonStatusSchema, LessonUpdateSchema, PaginationQuerySchema } from "@mds/shared";
import type { LessonStatus } from "@mds/shared";
import { canAccessBranch, forbidBranch, requireRoles, scopedBranchId } from "../plugins/auth";
import type { LessonRecord, Repositories } from "../repositories/types";
import { audit } from "../services/audit";

const READ_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK", "INSTRUCTOR"] as const;
const WRITE_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK"] as const;

const IdParamsSchema = z.object({ id: z.string().min(1) });
const LessonListQuerySchema = PaginationQuerySchema.extend({
  branchId: z.string().min(1).optional(),
  instructorId: z.string().min(1).optional(),
  studentId: z.string().min(1).optional(),
  vehicleId: z.string().min(1).optional(),
  status: LessonStatusSchema.optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

const TRANSITIONS: Record<LessonStatus, LessonStatus[]> = {
  SCHEDULED: ["IN_PROGRESS", "CANCELLED", "NO_SHOW"],
  IN_PROGRESS: ["COMPLETED", "CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

async function notFound(reply: FastifyReply, entity: string): Promise<void> {
  await reply.code(404).send({ error: "NOT_FOUND", message: `${entity} not found` });
}

async function badRequest(reply: FastifyReply, message: string): Promise<void> {
  await reply.code(400).send({ error: "VALIDATION_ERROR", message });
}

async function conflict(reply: FastifyReply, message: string): Promise<void> {
  await reply.code(409).send({ error: "CONFLICT", message });
}

const STAFF_ROLES = new Set(["OWNER", "BRANCH_MANAGER", "FRONT_DESK"]);

/**
 * Serializes a lesson for API clients. The student check-in code is a
 * student-presence proof, so it is visible to staff roles only — never to
 * the instructor who must receive it from the student.
 */
function lessonView(lesson: LessonRecord, role: string) {
  const staff = STAFF_ROLES.has(role);
  return {
    ...lesson,
    checkInCode: staff ? lesson.checkInCode : null,
    checkInAttempts: staff ? lesson.checkInAttempts : undefined,
    checkInLockedUntil: staff ? lesson.checkInLockedUntil : undefined,
  };
}

/** Instructors may read only their own lessons; other read roles use branch scoping. */
async function instructorOwnsLesson(repos: Repositories, request: FastifyRequest, lesson: LessonRecord): Promise<boolean> {
  if (request.user!.role !== "INSTRUCTOR") return true;
  const instructor = await repos.instructors.findByUserId(request.user!.id);
  return instructor?.id === lesson.instructorId;
}

async function validateLessonEntities(
  repos: Repositories,
  reply: FastifyReply,
  input: { branchId: string; instructorId: string; studentId: string; vehicleId: string; studentCourseId?: string | null },
): Promise<boolean> {
  const branch = await repos.branches.getById(input.branchId);
  if (!branch) {
    await notFound(reply, "Branch");
    return false;
  }
  const instructor = await repos.instructors.getById(input.instructorId);
  if (!instructor) {
    await notFound(reply, "Instructor");
    return false;
  }
  const student = await repos.students.getById(input.studentId);
  if (!student) {
    await notFound(reply, "Student");
    return false;
  }
  const vehicle = await repos.vehicles.getById(input.vehicleId);
  if (!vehicle) {
    await notFound(reply, "Vehicle");
    return false;
  }
  if (input.studentCourseId) {
    const enrolments = await repos.enrolments.list({ page: 1, pageSize: 100, studentId: input.studentId });
    if (!enrolments.data.some((e) => e.id === input.studentCourseId)) {
      await notFound(reply, "Enrolment");
      return false;
    }
  }
  if (instructor.branchId !== input.branchId || student.branchId !== input.branchId || vehicle.branchId !== input.branchId) {
    await badRequest(reply, "Instructor, student, and vehicle must belong to the lesson branch");
    return false;
  }
  if (!vehicle.isActive) {
    await badRequest(reply, "Vehicle is inactive");
    return false;
  }
  return true;
}

async function checkConflicts(
  repos: Repositories,
  reply: FastifyReply,
  input: { instructorId: string; vehicleId: string; startsAt: string; endsAt: string; excludeLessonId?: string },
): Promise<boolean> {
  const overlaps = await repos.lessons.findOverlapping(input);
  if (overlaps.length === 0) return true;
  const clash = overlaps[0]!;
  const who = clash.instructorId === input.instructorId ? "Instructor" : "Vehicle";
  await conflict(reply, `${who} already has a lesson overlapping this time`);
  return false;
}

export function registerLessonRoutes(app: FastifyInstance, repos: Repositories): void {
  app.get("/lessons", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const query = LessonListQuerySchema.parse(request.query);
    const user = request.user!;
    if (user.role === "INSTRUCTOR") {
      const instructor = await repos.instructors.findByUserId(user.id);
      if (!instructor) return { data: [], pagination: { page: query.page, pageSize: query.pageSize, total: 0 } };
      query.instructorId = instructor.id;
      query.branchId = instructor.branchId;
    } else {
      const branchId = await scopedBranchId(request, reply, query.branchId);
      if (branchId === null) return;
      query.branchId = branchId;
    }
    const page = await repos.lessons.list(query);
    return {
      data: page.data.map((lesson) => lessonView(lesson, user.role)),
      pagination: { page: page.page, pageSize: page.pageSize, total: page.total },
    };
  });

  app.post("/lessons", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const payload = LessonCreateSchema.parse(request.body);
    if (!canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    if (!(await validateLessonEntities(repos, reply, payload))) return;
    if (!(await checkConflicts(repos, reply, payload))) return;
    const lesson = await repos.lessons.create(payload);
    await audit(repos, request, "LESSON_CREATED", "Lesson", lesson.id);
    return reply.code(201).send({ data: lessonView(lesson, request.user!.role) });
  });

  app.get("/lessons/:id", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const lesson = await repos.lessons.getById(id);
    if (!lesson) return notFound(reply, "Lesson");
    if (!canAccessBranch(request.user!, lesson.branchId)) return forbidBranch(reply);
    if (!(await instructorOwnsLesson(repos, request, lesson))) return forbidBranch(reply);
    return { data: lessonView(lesson, request.user!.role) };
  });

  // Staff recovery path for check-in lockouts (owner/branch manager only).
  app.post(
    "/lessons/:id/check-in/unlock",
    { preHandler: requireRoles("OWNER", "BRANCH_MANAGER") },
    async (request, reply) => {
      const { id } = IdParamsSchema.parse(request.params);
      const lesson = await repos.lessons.getById(id);
      if (!lesson) return notFound(reply, "Lesson");
      if (!canAccessBranch(request.user!, lesson.branchId)) return forbidBranch(reply);
      const updated = await repos.lessons.resetCheckInAttempts(id);
      await audit(repos, request, "LESSON_CHECKIN_UNLOCKED", "Lesson", id, {
        previousAttempts: lesson.checkInAttempts,
        previousLockedUntil: lesson.checkInLockedUntil,
      });
      return { data: updated ? lessonView(updated, request.user!.role) : updated };
    },
  );

  app.patch("/lessons/:id", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const payload = LessonUpdateSchema.parse(request.body);
    const existing = await repos.lessons.getById(id);
    if (!existing) return notFound(reply, "Lesson");
    if (!canAccessBranch(request.user!, existing.branchId)) return forbidBranch(reply);

    const merged = {
      branchId: payload.branchId ?? existing.branchId,
      instructorId: payload.instructorId ?? existing.instructorId,
      studentId: payload.studentId ?? existing.studentId,
      vehicleId: payload.vehicleId ?? existing.vehicleId,
      studentCourseId: payload.studentCourseId === undefined ? existing.studentCourseId : payload.studentCourseId,
      startsAt: payload.startsAt ?? existing.startsAt,
      endsAt: payload.endsAt ?? existing.endsAt,
    };
    if (Date.parse(merged.endsAt) <= Date.parse(merged.startsAt)) {
      return badRequest(reply, "endsAt must be after startsAt");
    }
    if (!canAccessBranch(request.user!, merged.branchId)) return forbidBranch(reply);
    if (!(await validateLessonEntities(repos, reply, merged))) return;

    if (payload.status && payload.status !== existing.status) {
      if (!TRANSITIONS[existing.status].includes(payload.status)) {
        return conflict(reply, `Lesson cannot move from ${existing.status} to ${payload.status}`);
      }
    }
    const scheduleChanged =
      merged.instructorId !== existing.instructorId ||
      merged.vehicleId !== existing.vehicleId ||
      merged.startsAt !== existing.startsAt ||
      merged.endsAt !== existing.endsAt;
    const targetStatus = payload.status ?? existing.status;
    if (scheduleChanged && (targetStatus === "SCHEDULED" || targetStatus === "IN_PROGRESS")) {
      if (!(await checkConflicts(repos, reply, { ...merged, excludeLessonId: id }))) return;
    }

    // Stage 7: attendanceMarkedAt is stamped server-side when attendance is
    // recorded or cleared, never taken from the client.
    const updateInput = {
      ...payload,
      ...(payload.attendanceStatus !== undefined
        ? { attendanceMarkedAt: payload.attendanceStatus ? new Date().toISOString() : null }
        : {}),
    };
    const lesson = await repos.lessons.update(id, updateInput);
    await audit(repos, request, "LESSON_UPDATED", "Lesson", id, { status: payload.status ?? existing.status });
    return { data: lesson ? lessonView(lesson, request.user!.role) : lesson };
  });
}
