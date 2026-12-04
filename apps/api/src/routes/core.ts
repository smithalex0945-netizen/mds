import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  BranchCreateSchema,
  BranchUpdateSchema,
  CourseCreateSchema,
  CourseUpdateSchema,
  EnrolmentCreateSchema,
  InstructorCreateSchema,
  InstructorUpdateSchema,
  PaginationQuerySchema,
  StudentCreateSchema,
  StudentUpdateSchema,
  VehicleCreateSchema,
  VehicleUpdateSchema,
} from "@mds/shared";
import { hashPassword } from "../auth/passwords";
import { canAccessBranch, forbidBranch, requireAuth, requireRoles } from "../plugins/auth";
import { ConflictError, type Repositories } from "../repositories/types";
import { demoLessons } from "../common/demo-data";

const ListQuerySchema = PaginationQuerySchema.extend({
  branchId: z.string().min(1).optional(),
  search: z.string().max(200).optional(),
  studentId: z.string().min(1).optional(),
});

const IdParamsSchema = z.object({ id: z.string().min(1) });

const READ_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK", "INSTRUCTOR"] as const;
const WRITE_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK"] as const;
const ADMIN_ROLES = ["OWNER", "BRANCH_MANAGER"] as const;

async function notFound(reply: FastifyReply, entity: string): Promise<void> {
  await reply.code(404).send({ error: "NOT_FOUND", message: `${entity} not found` });
}

async function conflict(reply: FastifyReply, error: unknown): Promise<boolean> {
  if (error instanceof ConflictError) {
    await reply.code(409).send({ error: "CONFLICT", message: error.message });
    return true;
  }
  return false;
}

export function registerCoreRoutes(app: FastifyInstance, repos: Repositories): void {
  // --- Branches -----------------------------------------------------------
  app.get("/branches", { preHandler: requireRoles(...READ_ROLES) }, async (request) => {
    const query = ListQuerySchema.parse(request.query);
    const page = await repos.branches.list(query);
    return { data: page.data, pagination: { page: page.page, pageSize: page.pageSize, total: page.total } };
  });

  app.post("/branches", { preHandler: requireRoles("OWNER") }, async (request, reply) => {
    const payload = BranchCreateSchema.parse(request.body);
    const branch = await repos.branches.create({
      name: payload.name,
      city: payload.city,
      address: payload.address ?? null,
      latitude: payload.latitude ?? null,
      longitude: payload.longitude ?? null,
    });
    return reply.code(201).send({ data: branch });
  });

  app.get("/branches/:id", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const branch = await repos.branches.getById(id);
    if (!branch) return notFound(reply, "Branch");
    return { data: branch };
  });

  app.patch("/branches/:id", { preHandler: requireRoles("OWNER") }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const payload = BranchUpdateSchema.parse(request.body);
    const branch = await repos.branches.update(id, payload);
    if (!branch) return notFound(reply, "Branch");
    return { data: branch };
  });

  // --- Instructors --------------------------------------------------------
  app.get("/instructors", { preHandler: requireRoles(...READ_ROLES) }, async (request) => {
    const query = ListQuerySchema.parse(request.query);
    const page = await repos.instructors.list(query);
    return { data: page.data, pagination: { page: page.page, pageSize: page.pageSize, total: page.total } };
  });

  app.post("/instructors", { preHandler: requireRoles(...ADMIN_ROLES) }, async (request, reply) => {
    const payload = InstructorCreateSchema.parse(request.body);
    if (!canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    const branch = await repos.branches.getById(payload.branchId);
    if (!branch) return notFound(reply, "Branch");
    try {
      const instructor = await repos.instructors.create({
        name: payload.name,
        email: payload.email,
        passwordHash: await hashPassword(payload.password),
        branchId: payload.branchId,
        licenceNumber: payload.licenceNumber,
        licenceExpiry: payload.licenceExpiry,
      });
      return reply.code(201).send({ data: instructor });
    } catch (error) {
      if (await conflict(reply, error)) return;
      throw error;
    }
  });

  app.get("/instructors/:id", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const instructor = await repos.instructors.getById(id);
    if (!instructor) return notFound(reply, "Instructor");
    return { data: instructor };
  });

  app.patch("/instructors/:id", { preHandler: requireRoles(...ADMIN_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const payload = InstructorUpdateSchema.parse(request.body);
    const existing = await repos.instructors.getById(id);
    if (!existing) return notFound(reply, "Instructor");
    if (!canAccessBranch(request.user!, existing.branchId)) return forbidBranch(reply);
    if (payload.branchId && !canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    const instructor = await repos.instructors.update(id, payload);
    return { data: instructor };
  });

  // --- Students -----------------------------------------------------------
  app.get("/students", { preHandler: requireRoles(...READ_ROLES) }, async (request) => {
    const query = ListQuerySchema.parse(request.query);
    const page = await repos.students.list(query);
    return { data: page.data, pagination: { page: page.page, pageSize: page.pageSize, total: page.total } };
  });

  app.post("/students", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const payload = StudentCreateSchema.parse(request.body);
    if (!canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    const branch = await repos.branches.getById(payload.branchId);
    if (!branch) return notFound(reply, "Branch");
    const student = await repos.students.create(payload);
    return reply.code(201).send({ data: student });
  });

  app.get("/students/:id", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const student = await repos.students.getById(id);
    if (!student) return notFound(reply, "Student");
    return { data: student };
  });

  app.patch("/students/:id", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const payload = StudentUpdateSchema.parse(request.body);
    const existing = await repos.students.getById(id);
    if (!existing) return notFound(reply, "Student");
    if (!canAccessBranch(request.user!, existing.branchId)) return forbidBranch(reply);
    if (payload.branchId && !canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    const student = await repos.students.update(id, payload);
    return { data: student };
  });

  // --- Vehicles -----------------------------------------------------------
  app.get("/vehicles", { preHandler: requireRoles(...READ_ROLES) }, async (request) => {
    const query = ListQuerySchema.parse(request.query);
    const page = await repos.vehicles.list(query);
    return { data: page.data, pagination: { page: page.page, pageSize: page.pageSize, total: page.total } };
  });

  app.post("/vehicles", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const payload = VehicleCreateSchema.parse(request.body);
    if (!canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    const branch = await repos.branches.getById(payload.branchId);
    if (!branch) return notFound(reply, "Branch");
    try {
      const vehicle = await repos.vehicles.create(payload);
      return reply.code(201).send({ data: vehicle });
    } catch (error) {
      if (await conflict(reply, error)) return;
      throw error;
    }
  });

  app.get("/vehicles/:id", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const vehicle = await repos.vehicles.getById(id);
    if (!vehicle) return notFound(reply, "Vehicle");
    return { data: vehicle };
  });

  app.patch("/vehicles/:id", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const payload = VehicleUpdateSchema.parse(request.body);
    const existing = await repos.vehicles.getById(id);
    if (!existing) return notFound(reply, "Vehicle");
    if (!canAccessBranch(request.user!, existing.branchId)) return forbidBranch(reply);
    if (payload.branchId && !canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    try {
      const vehicle = await repos.vehicles.update(id, payload);
      return { data: vehicle };
    } catch (error) {
      if (await conflict(reply, error)) return;
      throw error;
    }
  });

  // --- Courses ------------------------------------------------------------
  app.get("/courses", { preHandler: requireRoles(...READ_ROLES) }, async (request) => {
    const query = ListQuerySchema.parse(request.query);
    const page = await repos.courses.list(query);
    return { data: page.data, pagination: { page: page.page, pageSize: page.pageSize, total: page.total } };
  });

  app.post("/courses", { preHandler: requireRoles(...ADMIN_ROLES) }, async (request, reply) => {
    const payload = CourseCreateSchema.parse(request.body);
    const course = await repos.courses.create({
      name: payload.name,
      totalLessons: payload.totalLessons,
      plannedKmPerLesson: payload.plannedKmPerLesson ?? null,
      includesSimulator: payload.includesSimulator,
      includesClassroom: payload.includesClassroom,
    });
    return reply.code(201).send({ data: course });
  });

  app.get("/courses/:id", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const course = await repos.courses.getById(id);
    if (!course) return notFound(reply, "Course");
    return { data: course };
  });

  app.patch("/courses/:id", { preHandler: requireRoles(...ADMIN_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const payload = CourseUpdateSchema.parse(request.body);
    const course = await repos.courses.update(id, payload);
    if (!course) return notFound(reply, "Course");
    return { data: course };
  });

  // --- Enrolments ---------------------------------------------------------
  app.get("/enrolments", { preHandler: requireRoles(...READ_ROLES) }, async (request) => {
    const query = ListQuerySchema.parse(request.query);
    const page = await repos.enrolments.list(query);
    return { data: page.data, pagination: { page: page.page, pageSize: page.pageSize, total: page.total } };
  });

  app.post("/enrolments", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const payload = EnrolmentCreateSchema.parse(request.body);
    const student = await repos.students.getById(payload.studentId);
    if (!student) return notFound(reply, "Student");
    if (!canAccessBranch(request.user!, student.branchId)) return forbidBranch(reply);
    const course = await repos.courses.getById(payload.courseId);
    if (!course) return notFound(reply, "Course");
    const enrolment = await repos.enrolments.create(payload);
    return reply.code(201).send({ data: enrolment });
  });

  // Lessons list stays a demo read until Stage 3 wires lesson persistence.
  app.get("/lessons", { preHandler: requireAuth }, async () => ({ demo: true, data: demoLessons }));
}
