import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { canAccessBranch, forbidBranch, requireRoles, scopedBranchId } from "../plugins/auth";
import type { BranchRecord, Repositories } from "../repositories/types";
import { audit } from "../services/audit";
import {
  buildForm14,
  buildForm15,
  renderForm14Csv,
  renderForm14Html,
  renderForm15Csv,
  renderForm15Html,
  type Form14Document,
  type Form15Document,
} from "../services/rto-forms.service";

const READ_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK", "INSTRUCTOR"] as const;

const FormatSchema = z.enum(["json", "html", "csv"]).optional().default("json");
const DateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

const Form15QuerySchema = z.object({
  branchId: z.string().min(1).optional(),
  date: DateSchema.optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  studentId: z.string().min(1).optional(),
  instructorId: z.string().min(1).optional(),
  format: FormatSchema,
});

const Form14QuerySchema = z.object({
  branchId: z.string().min(1).optional(),
  format: FormatSchema,
});

const IdParamsSchema = z.object({ id: z.string().min(1) });

async function notFound(reply: FastifyReply, entity: string): Promise<void> {
  await reply.code(404).send({ error: "NOT_FOUND", message: `${entity} not found` });
}

async function badRequest(reply: FastifyReply, message: string): Promise<void> {
  await reply.code(400).send({ error: "VALIDATION_ERROR", message });
}

/**
 * Instructors see only their own work in the registers: their own lessons
 * in Form 15, and only students they have taught in Form 14. Staff roles
 * see the whole branch. Returns the instructor record id for instructors.
 */
async function instructorScope(
  repos: Repositories,
  request: FastifyRequest,
  reply: FastifyReply,
  branchId: string,
): Promise<{ instructorId: string | null; studentIds: Set<string> | null } | null> {
  if (request.user!.role !== "INSTRUCTOR") return { instructorId: null, studentIds: null };
  const instructor = await repos.instructors.findByUserId(request.user!.id);
  if (!instructor || instructor.branchId !== branchId) {
    await forbidBranch(reply);
    return null;
  }
  const taught = await repos.lessons.list({ page: 1, pageSize: 500, branchId, instructorId: instructor.id });
  return { instructorId: instructor.id, studentIds: new Set(taught.data.map((l) => l.studentId)) };
}

async function sendForm14(
  request: FastifyRequest,
  reply: FastifyReply,
  doc: Form14Document,
  format: "json" | "html" | "csv",
  branch: BranchRecord,
): Promise<void> {
  if (format === "html") {
    await reply.type("text/html").send(renderForm14Html(doc));
    return;
  }
  if (format === "csv") {
    await reply
      .type("text/csv")
      .header("content-disposition", `attachment; filename="form-14-${branch.id}.csv"`)
      .send(renderForm14Csv(doc));
    return;
  }
  await reply.send({ data: doc });
}

async function sendForm15(
  request: FastifyRequest,
  reply: FastifyReply,
  doc: Form15Document,
  format: "json" | "html" | "csv",
  branch: BranchRecord,
): Promise<void> {
  if (format === "html") {
    await reply.type("text/html").send(renderForm15Html(doc));
    return;
  }
  if (format === "csv") {
    await reply
      .type("text/csv")
      .header("content-disposition", `attachment; filename="form-15-${branch.id}.csv"`)
      .send(renderForm15Csv(doc));
    return;
  }
  await reply.send({ data: doc });
}

export function registerRtoFormRoutes(app: FastifyInstance, repos: Repositories): void {
  // --- Form 14: student register -------------------------------------------
  app.get("/rto/form-14", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const query = Form14QuerySchema.parse(request.query);
    const branchId = await scopedBranchId(request, reply, query.branchId);
    if (branchId === null) return;
    if (!branchId) return badRequest(reply, "branchId is required");
    const branch = await repos.branches.getById(branchId);
    if (!branch) return notFound(reply, "Branch");
    const scope = await instructorScope(repos, request, reply, branch.id);
    if (!scope) return;
    const doc = await buildForm14(repos, branch);
    if (scope.studentIds) doc.entries = doc.entries.filter((e) => scope.studentIds!.has(e.studentId));
    await audit(repos, request, "FORM_14_GENERATED", "Branch", branch.id, { entries: doc.entries.length, format: query.format });
    return sendForm14(request, reply, doc, query.format, branch);
  });

  app.get("/branches/:id/form-14", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const query = z.object({ format: FormatSchema }).parse(request.query);
    const branch = await repos.branches.getById(id);
    if (!branch) return notFound(reply, "Branch");
    if (!canAccessBranch(request.user!, branch.id)) return forbidBranch(reply);
    const scope = await instructorScope(repos, request, reply, branch.id);
    if (!scope) return;
    const doc = await buildForm14(repos, branch);
    if (scope.studentIds) doc.entries = doc.entries.filter((e) => scope.studentIds!.has(e.studentId));
    await audit(repos, request, "FORM_14_GENERATED", "Branch", branch.id, { entries: doc.entries.length, format: query.format });
    return sendForm14(request, reply, doc, query.format, branch);
  });

  app.get("/students/:id/form-14", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const query = z.object({ format: FormatSchema }).parse(request.query);
    const student = await repos.students.getById(id);
    if (!student) return notFound(reply, "Student");
    if (!canAccessBranch(request.user!, student.branchId)) return forbidBranch(reply);
    if (request.user!.role === "INSTRUCTOR") {
      const scope = await instructorScope(repos, request, reply, student.branchId);
      if (!scope) return;
      if (scope.studentIds && !scope.studentIds.has(student.id)) return forbidBranch(reply);
    }
    const branch = await repos.branches.getById(student.branchId);
    if (!branch) return notFound(reply, "Branch");
    const doc = await buildForm14(repos, branch, student.id);
    await audit(repos, request, "FORM_14_GENERATED", "Student", student.id, { entries: doc.entries.length, format: query.format });
    return sendForm14(request, reply, doc, query.format, branch);
  });

  // --- Form 15: daily driving log ------------------------------------------
  app.get("/rto/form-15", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const query = Form15QuerySchema.parse(request.query);
    if (query.from && query.to && Date.parse(query.from) > Date.parse(query.to)) {
      return badRequest(reply, "from must be before to");
    }
    const branchId = await scopedBranchId(request, reply, query.branchId);
    if (branchId === null) return;
    if (!branchId) return badRequest(reply, "branchId is required");
    const branch = await repos.branches.getById(branchId);
    if (!branch) return notFound(reply, "Branch");
    const scope = await instructorScope(repos, request, reply, branch.id);
    if (!scope) return;
    const doc = await buildForm15(repos, branch, {
      date: query.date,
      from: query.from,
      to: query.to,
      studentId: query.studentId,
      instructorId: scope.instructorId ?? query.instructorId,
    });
    await audit(repos, request, "FORM_15_GENERATED", "Branch", branch.id, { entries: doc.entries.length, format: query.format });
    return sendForm15(request, reply, doc, query.format, branch);
  });

  app.get("/branches/:id/form-15", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const query = Form15QuerySchema.omit({ branchId: true }).parse(request.query);
    if (query.from && query.to && Date.parse(query.from) > Date.parse(query.to)) {
      return badRequest(reply, "from must be before to");
    }
    const branch = await repos.branches.getById(id);
    if (!branch) return notFound(reply, "Branch");
    if (!canAccessBranch(request.user!, branch.id)) return forbidBranch(reply);
    const scope = await instructorScope(repos, request, reply, branch.id);
    if (!scope) return;
    const doc = await buildForm15(repos, branch, {
      date: query.date,
      from: query.from,
      to: query.to,
      studentId: query.studentId,
      instructorId: scope.instructorId ?? query.instructorId,
    });
    await audit(repos, request, "FORM_15_GENERATED", "Branch", branch.id, { entries: doc.entries.length, format: query.format });
    return sendForm15(request, reply, doc, query.format, branch);
  });

  app.get("/students/:id/form-15", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const query = Form15QuerySchema.omit({ branchId: true, studentId: true }).parse(request.query);
    if (query.from && query.to && Date.parse(query.from) > Date.parse(query.to)) {
      return badRequest(reply, "from must be before to");
    }
    const student = await repos.students.getById(id);
    if (!student) return notFound(reply, "Student");
    if (!canAccessBranch(request.user!, student.branchId)) return forbidBranch(reply);
    if (request.user!.role === "INSTRUCTOR") {
      const scope = await instructorScope(repos, request, reply, student.branchId);
      if (!scope) return;
      if (scope.studentIds && !scope.studentIds.has(student.id)) return forbidBranch(reply);
    }
    const branch = await repos.branches.getById(student.branchId);
    if (!branch) return notFound(reply, "Branch");
    const doc = await buildForm15(repos, branch, {
      date: query.date,
      from: query.from,
      to: query.to,
      studentId: student.id,
      instructorId: query.instructorId,
    });
    await audit(repos, request, "FORM_15_GENERATED", "Student", student.id, { entries: doc.entries.length, format: query.format });
    return sendForm15(request, reply, doc, query.format, branch);
  });
}
