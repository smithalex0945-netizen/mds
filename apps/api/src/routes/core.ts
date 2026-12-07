import type { FastifyInstance, FastifyReply } from "fastify";
import { z } from "zod";
import {
  BRANCH_RTO_FIELDS,
  BranchCreateSchema,
  BranchUpdateSchema,
  CourseCreateSchema,
  CourseUpdateSchema,
  EnrolmentCreateSchema,
  InstructorCreateSchema,
  InstructorUpdateSchema,
  LicenceStageCreateSchema,
  PaginationQuerySchema,
  StudentCreateSchema,
  StudentUpdateSchema,
  VehicleCreateSchema,
  VehicleUpdateSchema,
  rtoCompleteness,
} from "@mds/shared";
import { hashPassword } from "../auth/passwords";
import { canAccessBranch, forbidBranch, requireRoles, scopedBranchId } from "../plugins/auth";
import { ConflictError, type Repositories } from "../repositories/types";
import { audit } from "../services/audit";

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
  app.get("/branches", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const query = ListQuerySchema.parse(request.query);
    const branchId = await scopedBranchId(request, reply, query.branchId);
    if (branchId === null) return;
    const page = await repos.branches.list({ ...query, branchId });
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
      schoolLicenceNo: payload.schoolLicenceNo ?? null,
      schoolLicenceIssuingAuthority: payload.schoolLicenceIssuingAuthority ?? null,
      schoolLicenceIssuedAt: payload.schoolLicenceIssuedAt ?? null,
      schoolLicenceExpiry: payload.schoolLicenceExpiry ?? null,
      premisesOwnership: payload.premisesOwnership ?? null,
      premisesAreaSqFt: payload.premisesAreaSqFt ?? null,
      classroomCapacity: payload.classroomCapacity ?? null,
    });
    await audit(repos, request, "BRANCH_CREATED", "Branch", branch.id);
    return reply.code(201).send({ data: branch });
  });

  app.get("/branches/:id", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const branch = await repos.branches.getById(id);
    if (!branch) return notFound(reply, "Branch");
    if (!canAccessBranch(request.user!, branch.id)) return forbidBranch(reply);
    return { data: branch };
  });

  app.patch("/branches/:id", { preHandler: requireRoles("OWNER") }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const payload = BranchUpdateSchema.parse(request.body);
    const branch = await repos.branches.update(id, payload);
    if (!branch) return notFound(reply, "Branch");
    await audit(repos, request, "BRANCH_UPDATED", "Branch", branch.id);
    return { data: branch };
  });

  // Stage 7 — RTO profile: the branch's Form 11 licence + premises fields
  // plus the fields still missing. Missing is reported as missing (null in
  // the branch record, listed here) — never filled with a default.
  app.get("/branches/:id/rto-profile", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const branch = await repos.branches.getById(id);
    if (!branch) return notFound(reply, "Branch");
    if (!canAccessBranch(request.user!, branch.id)) return forbidBranch(reply);
    const { missingFields, complete } = rtoCompleteness(branch, BRANCH_RTO_FIELDS);
    return { data: { branch, missingFields, complete } };
  });

  // --- Instructors --------------------------------------------------------
  app.get("/instructors", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const query = ListQuerySchema.parse(request.query);
    const branchId = await scopedBranchId(request, reply, query.branchId);
    if (branchId === null) return;
    const page = await repos.instructors.list({ ...query, branchId });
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
        licenceIssuingAuthority: payload.licenceIssuingAuthority,
        licenceClass: payload.licenceClass,
        experienceYears: payload.experienceYears,
      });
      await audit(repos, request, "INSTRUCTOR_CREATED", "Instructor", instructor.id);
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
    if (!canAccessBranch(request.user!, instructor.branchId)) return forbidBranch(reply);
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
    await audit(repos, request, "INSTRUCTOR_UPDATED", "Instructor", id);
    return { data: instructor };
  });

  // --- Students -----------------------------------------------------------
  app.get("/students", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const query = ListQuerySchema.parse(request.query);
    const branchId = await scopedBranchId(request, reply, query.branchId);
    if (branchId === null) return;
    const page = await repos.students.list({ ...query, branchId });
    return { data: page.data, pagination: { page: page.page, pageSize: page.pageSize, total: page.total } };
  });

  app.post("/students", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const payload = StudentCreateSchema.parse(request.body);
    if (!canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    const branch = await repos.branches.getById(payload.branchId);
    if (!branch) return notFound(reply, "Branch");
    const student = await repos.students.create(payload);
    await audit(repos, request, "STUDENT_CREATED", "Student", student.id);
    return reply.code(201).send({ data: student });
  });

  app.get("/students/:id", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const student = await repos.students.getById(id);
    if (!student) return notFound(reply, "Student");
    if (!canAccessBranch(request.user!, student.branchId)) return forbidBranch(reply);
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
    await audit(repos, request, "STUDENT_UPDATED", "Student", id);
    return { data: student };
  });

  // Stage 7 — licence-stage history per student (Form 14 / Sarathi workflow).
  // Records stage transitions only; it never invents a stage or a date.
  app.get("/students/:id/licence-stages", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const student = await repos.students.getById(id);
    if (!student) return notFound(reply, "Student");
    if (!canAccessBranch(request.user!, student.branchId)) return forbidBranch(reply);
    const stages = await repos.licenceStages.listByStudent(id);
    return { data: stages };
  });

  app.post("/students/:id/licence-stages", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const payload = LicenceStageCreateSchema.parse(request.body);
    const student = await repos.students.getById(id);
    if (!student) return notFound(reply, "Student");
    if (!canAccessBranch(request.user!, student.branchId)) return forbidBranch(reply);
    const stage = await repos.licenceStages.create({ studentId: id, ...payload });
    await audit(repos, request, "LICENCE_STAGE_RECORDED", "LicenceStage", stage.id, {
      studentId: id,
      stage: payload.stage,
    });
    return reply.code(201).send({ data: stage });
  });

  // --- Vehicles -----------------------------------------------------------
  app.get("/vehicles", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const query = ListQuerySchema.parse(request.query);
    const branchId = await scopedBranchId(request, reply, query.branchId);
    if (branchId === null) return;
    const page = await repos.vehicles.list({ ...query, branchId });
    return { data: page.data, pagination: { page: page.page, pageSize: page.pageSize, total: page.total } };
  });

  app.post("/vehicles", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const payload = VehicleCreateSchema.parse(request.body);
    if (!canAccessBranch(request.user!, payload.branchId)) return forbidBranch(reply);
    const branch = await repos.branches.getById(payload.branchId);
    if (!branch) return notFound(reply, "Branch");
    try {
      const vehicle = await repos.vehicles.create(payload);
      await audit(repos, request, "VEHICLE_CREATED", "Vehicle", vehicle.id);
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
    if (!canAccessBranch(request.user!, vehicle.branchId)) return forbidBranch(reply);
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
      await audit(repos, request, "VEHICLE_UPDATED", "Vehicle", id);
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
      theoryHours: payload.theoryHours ?? null,
      practicalHours: payload.practicalHours ?? null,
      syllabusVersion: payload.syllabusVersion ?? null,
    });
    await audit(repos, request, "COURSE_CREATED", "Course", course.id);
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
    await audit(repos, request, "COURSE_UPDATED", "Course", course.id);
    return { data: course };
  });

  // --- Enrolments ---------------------------------------------------------
  app.get("/enrolments", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const query = ListQuerySchema.parse(request.query);
    const branchId = await scopedBranchId(request, reply, query.branchId);
    if (branchId === null) return;
    if (query.studentId) {
      const student = await repos.students.getById(query.studentId);
      if (!student) return notFound(reply, "Student");
      if (!canAccessBranch(request.user!, student.branchId)) return forbidBranch(reply);
    }
    const page = await repos.enrolments.list({ ...query, branchId });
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
    await audit(repos, request, "ENROLMENT_CREATED", "Enrolment", enrolment.id);
    return reply.code(201).send({ data: enrolment });
  });
}
