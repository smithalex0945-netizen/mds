import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { canAccessBranch, forbidBranch, requireRoles } from "../plugins/auth";
import type { Repositories, StudentRecord } from "../repositories/types";
import { audit } from "../services/audit";
import {
  Form5GateError,
  buildReadiness,
  issueForm5,
  renderForm5Html,
  revokeForm5,
  signOffForm5,
  type Form5Readiness,
} from "../services/form5.service";

const READ_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK", "INSTRUCTOR"] as const;
const ADMIN_ROLES = ["OWNER", "BRANCH_MANAGER"] as const;

const FormatSchema = z.enum(["json", "html"]).optional().default("json");
const IdParamsSchema = z.object({ id: z.string().min(1) });
const SignOffBodySchema = z.object({ notes: z.string().max(2000).optional() });
const RevokeBodySchema = z.object({ reason: z.string().min(1).max(2000) });

async function notFound(reply: FastifyReply, entity: string): Promise<void> {
  await reply.code(404).send({ error: "NOT_FOUND", message: `${entity} not found` });
}

async function conflict(reply: FastifyReply, error: Form5GateError): Promise<void> {
  await reply.code(error.statusCode).send({
    error: error.statusCode === 404 ? "NOT_FOUND" : "CONFLICT",
    message: error.message,
    ...(error.blockers.length ? { blockers: error.blockers } : {}),
  });
}

/**
 * Instructors act only on students they have taught. Returns the
 * instructor record id, or null (with a 403 already sent) when the
 * instructor has no lessons with this student.
 */
async function requireTaughtStudent(
  repos: Repositories,
  request: FastifyRequest,
  reply: FastifyReply,
  student: StudentRecord,
): Promise<string | null> {
  if (request.user!.role !== "INSTRUCTOR") return null;
  const instructor = await repos.instructors.findByUserId(request.user!.id);
  if (!instructor || instructor.branchId !== student.branchId) {
    await forbidBranch(reply);
    return null;
  }
  const taught = await repos.lessons.list({
    page: 1,
    pageSize: 1,
    branchId: student.branchId,
    instructorId: instructor.id,
    studentId: student.id,
  });
  if (taught.total === 0) {
    await forbidBranch(reply);
    return null;
  }
  return instructor.id;
}

async function loadStudent(
  repos: Repositories,
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<StudentRecord | null> {
  const { id } = IdParamsSchema.parse(request.params);
  const student = await repos.students.getById(id);
  if (!student) {
    await notFound(reply, "Student");
    return null;
  }
  if (!canAccessBranch(request.user!, student.branchId)) {
    await forbidBranch(reply);
    return null;
  }
  return student;
}

export function registerForm5Routes(app: FastifyInstance, repos: Repositories): void {
  // --- Test readiness ------------------------------------------------------
  app.get("/students/:id/readiness", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    if (request.user!.role === "INSTRUCTOR") {
      const taughtBy = await requireTaughtStudent(repos, request, reply, student);
      if (!taughtBy) return;
    }
    try {
      const readiness = await buildReadiness(repos, student);
      return { data: readiness };
    } catch (error) {
      if (error instanceof Form5GateError) return conflict(reply, error);
      throw error;
    }
  });

  // --- Branch readiness list ----------------------------------------------
  app.get("/branches/:id/readiness", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const branch = await repos.branches.getById(id);
    if (!branch) return notFound(reply, "Branch");
    if (!canAccessBranch(request.user!, branch.id)) return forbidBranch(reply);
    let studentIds: Set<string> | null = null;
    if (request.user!.role === "INSTRUCTOR") {
      const instructor = await repos.instructors.findByUserId(request.user!.id);
      if (!instructor || instructor.branchId !== branch.id) return forbidBranch(reply);
      const taught = await repos.lessons.list({ page: 1, pageSize: 500, branchId: branch.id, instructorId: instructor.id });
      studentIds = new Set(taught.data.map((l) => l.studentId));
    }
    const studentsPage = await repos.students.list({ page: 1, pageSize: 500, branchId: branch.id });
    const readiness: Form5Readiness[] = [];
    for (const student of studentsPage.data) {
      if (studentIds && !studentIds.has(student.id)) continue;
      readiness.push(await buildReadiness(repos, student));
    }
    return { data: readiness };
  });

  // --- Form 5 document (latest certificate + readiness) --------------------
  app.get("/students/:id/form-5", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    if (request.user!.role === "INSTRUCTOR") {
      const taughtBy = await requireTaughtStudent(repos, request, reply, student);
      if (!taughtBy) return;
    }
    const query = z.object({ format: FormatSchema }).parse(request.query);
    try {
      const readiness = await buildReadiness(repos, student);
      const cert = readiness.issuedCertificate ?? readiness.signOff;
      if (query.format === "html") {
        if (!cert) {
          await reply.code(409).send({
            error: "CONFLICT",
            message: "Form 5 has not been signed off for this student",
            blockers: readiness.blockers,
          });
          return;
        }
        const branch = await repos.branches.getById(student.branchId);
        if (!branch) return notFound(reply, "Branch");
        await audit(repos, request, "FORM_5_GENERATED", "Student", student.id, {
          certificateId: cert.id,
          status: cert.status,
        });
        await reply.type("text/html").send(renderForm5Html(cert, student, branch, readiness));
        return;
      }
      await reply.send({ data: { readiness, certificate: cert } });
    } catch (error) {
      if (error instanceof Form5GateError) return conflict(reply, error);
      throw error;
    }
  });

  // --- Issued certificates for a branch ------------------------------------
  app.get("/branches/:id/form-5", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const branch = await repos.branches.getById(id);
    if (!branch) return notFound(reply, "Branch");
    if (!canAccessBranch(request.user!, branch.id)) return forbidBranch(reply);
    let certs = await repos.form5Certificates.listByBranch(branch.id);
    if (request.user!.role === "INSTRUCTOR") {
      const instructor = await repos.instructors.findByUserId(request.user!.id);
      if (!instructor || instructor.branchId !== branch.id) return forbidBranch(reply);
      const taught = await repos.lessons.list({ page: 1, pageSize: 500, branchId: branch.id, instructorId: instructor.id });
      const taughtIds = new Set(taught.data.map((l) => l.studentId));
      certs = certs.filter((c) => taughtIds.has(c.studentId));
    }
    return { data: certs };
  });

  // --- Instructor sign-off --------------------------------------------------
  app.post("/students/:id/form-5/sign-off", { preHandler: requireRoles("INSTRUCTOR") }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    const instructorId = await requireTaughtStudent(repos, request, reply, student);
    if (!instructorId) return;
    const body = SignOffBodySchema.parse(request.body ?? {});
    try {
      const cert = await signOffForm5(repos, student, instructorId, body.notes ?? null);
      await audit(repos, request, "FORM_5_SIGNED_OFF", "Form5Certificate", cert.id, {
        studentId: student.id,
        enrolmentId: cert.enrolmentId,
        readinessScore: cert.evidence.readinessScore,
      });
      return reply.code(201).send({ data: cert });
    } catch (error) {
      if (error instanceof Form5GateError) return conflict(reply, error);
      throw error;
    }
  });

  // --- Issue (OWNER / BRANCH_MANAGER) ---------------------------------------
  app.post("/students/:id/form-5/issue", { preHandler: requireRoles(...ADMIN_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    try {
      const cert = await issueForm5(repos, student, request.user!.id);
      await audit(repos, request, "FORM_5_ISSUED", "Form5Certificate", cert.id, {
        studentId: student.id,
        enrolmentId: cert.enrolmentId,
        certificateNo: cert.certificateNo,
        readinessScore: cert.evidence.readinessScore,
      });
      return reply.code(201).send({ data: cert });
    } catch (error) {
      if (error instanceof Form5GateError) return conflict(reply, error);
      throw error;
    }
  });

  // --- Revoke (OWNER / BRANCH_MANAGER) --------------------------------------
  app.post("/students/:id/form-5/revoke", { preHandler: requireRoles(...ADMIN_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    const body = RevokeBodySchema.parse(request.body ?? {});
    const certs = await repos.form5Certificates.listByStudent(student.id);
    const issued = certs.find((c) => c.status === "ISSUED");
    if (!issued) {
      await reply.code(409).send({ error: "CONFLICT", message: "No issued Form 5 to revoke for this student" });
      return;
    }
    try {
      const cert = await revokeForm5(repos, issued, request.user!.id, body.reason);
      await audit(repos, request, "FORM_5_REVOKED", "Form5Certificate", cert.id, {
        studentId: student.id,
        certificateNo: cert.certificateNo,
        reason: body.reason,
      });
      return { data: cert };
    } catch (error) {
      if (error instanceof Form5GateError) return conflict(reply, error);
      throw error;
    }
  });
}
