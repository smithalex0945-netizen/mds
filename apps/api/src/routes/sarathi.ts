import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { canAccessBranch, forbidBranch, requireRoles } from "../plugins/auth";
import { ConflictError, type Repositories, type StudentRecord } from "../repositories/types";
import { audit } from "../services/audit";
import {
  buildExportPack,
  buildSarathiWorkflow,
  computeReminders,
  renderExportPackCsv,
  renderExportPackHtml,
  type SarathiReminder,
} from "../services/sarathi.service";

const READ_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK", "INSTRUCTOR"] as const;
const WRITE_ROLES = ["OWNER", "BRANCH_MANAGER", "FRONT_DESK"] as const;

const FormatSchema = z.enum(["json", "html", "csv"]).optional().default("json");
const IdParamsSchema = z.object({ id: z.string().min(1) });
const AsOfQuerySchema = z.object({ asOf: z.string().datetime().optional() });

/**
 * Strict: any field not listed here — in particular any credential-like
 * field such as a Sarathi password — is rejected with a 400 instead of
 * being silently stored. Consent is mandatory: without `consent: true`
 * the application number is never recorded.
 */
const ApplicationCreateSchema = z
  .object({
    kind: z.enum(["LL", "DL"]),
    applicationNo: z.string().min(1).max(100),
    consent: z.literal(true),
    status: z.enum(["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"]).optional(),
    notes: z.string().max(2000).optional(),
  })
  .strict();

const ApplicationStatusSchema = z.object({
  status: z.enum(["DRAFT", "SUBMITTED", "APPROVED", "REJECTED"]),
});

const DocumentUpsertSchema = z.object({
  type: z.enum([
    "PROOF_OF_AGE",
    "PROOF_OF_ADDRESS",
    "PHOTOGRAPH",
    "FORM_2",
    "FORM_5",
    "MEDICAL_CERTIFICATE_FORM_1A",
    "LL_COPY",
    "FEE_RECEIPT",
    "OTHER",
  ]),
  status: z.enum(["PENDING", "SUBMITTED", "VERIFIED", "REJECTED"]).default("PENDING"),
  fileRef: z.string().max(500).optional(),
  notes: z.string().max(2000).optional(),
});

const DocumentStatusSchema = z.object({
  status: z.enum(["PENDING", "SUBMITTED", "VERIFIED", "REJECTED"]),
});

const FeeReceiptCreateSchema = z.object({
  receiptNo: z.string().min(1).max(100),
  amountPaise: z.number().int().min(0),
  paidAt: z.string().datetime(),
  paymentFor: z.enum(["LL_FEE", "DL_FEE", "TEST_FEE", "OTHER"]),
  paymentMethod: z.string().max(100).optional(),
  reference: z.string().max(200).optional(),
});

const ExportPackQuerySchema = z.object({
  format: FormatSchema,
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
});

async function notFound(reply: FastifyReply, entity: string): Promise<void> {
  await reply.code(404).send({ error: "NOT_FOUND", message: `${entity} not found` });
}

async function badRequest(reply: FastifyReply, message: string): Promise<void> {
  await reply.code(400).send({ error: "VALIDATION_ERROR", message });
}

async function conflict(reply: FastifyReply, error: unknown): Promise<boolean> {
  if (error instanceof ConflictError) {
    await reply.code(409).send({ error: "CONFLICT", message: error.message });
    return true;
  }
  return false;
}

/** Instructors act only on students they have taught. */
async function requireTaughtStudent(
  repos: Repositories,
  request: FastifyRequest,
  reply: FastifyReply,
  student: StudentRecord,
): Promise<boolean> {
  if (request.user!.role !== "INSTRUCTOR") return true;
  const instructor = await repos.instructors.findByUserId(request.user!.id);
  if (!instructor || instructor.branchId !== student.branchId) {
    await forbidBranch(reply);
    return false;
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
    return false;
  }
  return true;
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

async function sendExportPack(
  request: FastifyRequest,
  reply: FastifyReply,
  pack: Awaited<ReturnType<typeof buildExportPack>>,
  format: "json" | "html" | "csv",
): Promise<void> {
  if (format === "html") {
    await reply.type("text/html").send(renderExportPackHtml(pack));
    return;
  }
  if (format === "csv") {
    await reply
      .type("text/csv")
      .header("content-disposition", `attachment; filename="rto-export-pack-${pack.branch.id}.csv"`)
      .send(renderExportPackCsv(pack));
    return;
  }
  await reply.send({ data: pack });
}

export function registerSarathiRoutes(app: FastifyInstance, repos: Repositories): void {
  // --- Sarathi workflow for one student ------------------------------------
  app.get("/students/:id/sarathi", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    if (!(await requireTaughtStudent(repos, request, reply, student))) return;
    const query = AsOfQuerySchema.parse(request.query);
    const workflow = await buildSarathiWorkflow(repos, student, query.asOf);
    return { data: workflow };
  });

  // --- Sarathi applications (consent-based numbers) ------------------------
  app.get("/students/:id/sarathi-applications", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    if (!(await requireTaughtStudent(repos, request, reply, student))) return;
    return { data: await repos.sarathiApplications.listByStudent(student.id) };
  });

  app.post("/students/:id/sarathi-applications", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    const body = ApplicationCreateSchema.parse(request.body ?? {});
    try {
      const application = await repos.sarathiApplications.create({
        studentId: student.id,
        branchId: student.branchId,
        kind: body.kind,
        applicationNo: body.applicationNo,
        consentGivenByUserId: request.user!.id,
        status: body.status,
        notes: body.notes ?? null,
      });
      await audit(repos, request, "SARATHI_APPLICATION_RECORDED", "SarathiApplication", application.id, {
        studentId: student.id,
        kind: body.kind,
        status: application.status,
      });
      return reply.code(201).send({ data: application });
    } catch (error) {
      if (await conflict(reply, error)) return;
      throw error;
    }
  });

  app.patch("/sarathi-applications/:id", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const body = ApplicationStatusSchema.parse(request.body ?? {});
    const application = await repos.sarathiApplications.getById(id);
    if (!application) return notFound(reply, "Sarathi application");
    if (!canAccessBranch(request.user!, application.branchId)) return forbidBranch(reply);
    const updated = await repos.sarathiApplications.updateStatus(id, body.status);
    await audit(repos, request, "SARATHI_APPLICATION_STATUS", "SarathiApplication", id, { status: body.status });
    return { data: updated };
  });

  // --- Document checklist ---------------------------------------------------
  app.post("/students/:id/sarathi-documents", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    const body = DocumentUpsertSchema.parse(request.body ?? {});
    const document = await repos.sarathiDocuments.upsert({
      studentId: student.id,
      branchId: student.branchId,
      type: body.type,
      status: body.status,
      fileRef: body.fileRef ?? null,
      notes: body.notes ?? null,
    });
    await audit(repos, request, "SARATHI_DOCUMENT_RECORDED", "SarathiDocument", document.id, {
      studentId: student.id,
      type: body.type,
      status: body.status,
    });
    return reply.code(201).send({ data: document });
  });

  app.patch("/sarathi-documents/:id", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const body = DocumentStatusSchema.parse(request.body ?? {});
    const document = await repos.sarathiDocuments.getById(id);
    if (!document) return notFound(reply, "Sarathi document");
    if (!canAccessBranch(request.user!, document.branchId)) return forbidBranch(reply);
    const updated = await repos.sarathiDocuments.updateStatus(id, {
      status: body.status,
      verifiedByUserId: request.user!.id,
    });
    await audit(repos, request, "SARATHI_DOCUMENT_STATUS", "SarathiDocument", id, { status: body.status });
    return { data: updated };
  });

  // --- Fee receipts ----------------------------------------------------------
  app.get("/students/:id/fee-receipts", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    if (!(await requireTaughtStudent(repos, request, reply, student))) return;
    return { data: await repos.feeReceipts.listByStudent(student.id) };
  });

  app.post("/students/:id/fee-receipts", { preHandler: requireRoles(...WRITE_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    const body = FeeReceiptCreateSchema.parse(request.body ?? {});
    try {
      const receipt = await repos.feeReceipts.create({
        studentId: student.id,
        branchId: student.branchId,
        receiptNo: body.receiptNo,
        amountPaise: body.amountPaise,
        paidAt: body.paidAt,
        paymentFor: body.paymentFor,
        paymentMethod: body.paymentMethod ?? null,
        reference: body.reference ?? null,
        recordedByUserId: request.user!.id,
      });
      await audit(repos, request, "FEE_RECEIPT_RECORDED", "FeeReceipt", receipt.id, {
        studentId: student.id,
        paymentFor: body.paymentFor,
        amountPaise: body.amountPaise,
      });
      return reply.code(201).send({ data: receipt });
    } catch (error) {
      if (await conflict(reply, error)) return;
      throw error;
    }
  });

  // --- Reminders for a branch -----------------------------------------------
  app.get("/branches/:id/reminders", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    const query = AsOfQuerySchema.parse(request.query);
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
    const reminders: SarathiReminder[] = [];
    for (const student of studentsPage.data) {
      if (studentIds && !studentIds.has(student.id)) continue;
      reminders.push(...(await computeReminders(repos, student, query.asOf)));
    }
    return { data: reminders };
  });

  // --- RTO export pack -------------------------------------------------------
  async function exportPackForBranch(
    request: FastifyRequest,
    reply: FastifyReply,
    branchId: string,
    onlyStudentId?: string,
  ): Promise<void> {
    const query = ExportPackQuerySchema.parse(request.query);
    if (query.from && query.to && Date.parse(query.from) > Date.parse(query.to)) {
      return badRequest(reply, "from must be before to");
    }
    const branch = await repos.branches.getById(branchId);
    if (!branch) return notFound(reply, "Branch");
    if (!canAccessBranch(request.user!, branch.id)) return forbidBranch(reply);
    let taughtIds: Set<string> | null = null;
    if (request.user!.role === "INSTRUCTOR") {
      const instructor = await repos.instructors.findByUserId(request.user!.id);
      if (!instructor || instructor.branchId !== branch.id) return forbidBranch(reply);
      const taught = await repos.lessons.list({
        page: 1,
        pageSize: 500,
        branchId: branch.id,
        instructorId: instructor.id,
        ...(onlyStudentId ? { studentId: onlyStudentId } : {}),
      });
      taughtIds = new Set(taught.data.map((l) => l.studentId));
      if (onlyStudentId && !taughtIds.has(onlyStudentId)) return forbidBranch(reply);
    }
    const pack = await buildExportPack(repos, branch, query.from, query.to);
    const keepIds = onlyStudentId ? new Set([onlyStudentId]) : taughtIds;
    if (keepIds) {
      pack.form14.entries = pack.form14.entries.filter((e) => keepIds.has(e.studentId));
      pack.form15.entries = pack.form15.entries.filter((e) => keepIds.has(e.studentId));
      pack.form5Certificates = pack.form5Certificates.filter((c) => keepIds.has(c.studentId));
      pack.gpsEvidence = pack.gpsEvidence.filter((g) => keepIds.has(g.studentId));
      pack.sarathi.applications = pack.sarathi.applications.filter((a) => keepIds.has(a.studentId));
      pack.sarathi.documents = pack.sarathi.documents.filter((d) => keepIds.has(d.studentId));
      pack.sarathi.feeReceipts = pack.sarathi.feeReceipts.filter((r) => keepIds.has(r.studentId));
      pack.reminders = pack.reminders.filter((r) => keepIds.has(r.studentId));
      // Audit trail: keep only entries about a kept student or one of their
      // Form 5 certificates. Branch-level entries (and other students'
      // entries) must not leak into a per-student or instructor-scoped pack.
      const keptCertIds = new Set(pack.form5Certificates.map((c) => c.id));
      pack.auditLog = pack.auditLog.filter((l) => {
        if (l.entityId && (keepIds.has(l.entityId) || keptCertIds.has(l.entityId))) return true;
        const metaStudent = (l.metadata as Record<string, unknown> | null)?.studentId;
        return typeof metaStudent === "string" && keepIds.has(metaStudent);
      });
    }
    await audit(repos, request, "RTO_EXPORT_PACK_GENERATED", "Branch", branch.id, {
      format: query.format,
      form14Entries: pack.form14.entries.length,
      form15Entries: pack.form15.entries.length,
      gpsSessions: pack.gpsEvidence.length,
      ...(onlyStudentId ? { studentId: onlyStudentId } : {}),
    });
    return sendExportPack(request, reply, pack, query.format);
  }

  app.get("/branches/:id/rto-export-pack", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const { id } = IdParamsSchema.parse(request.params);
    return exportPackForBranch(request, reply, id);
  });

  app.get("/students/:id/rto-export-pack", { preHandler: requireRoles(...READ_ROLES) }, async (request, reply) => {
    const student = await loadStudent(repos, request, reply);
    if (!student) return;
    if (!(await requireTaughtStudent(repos, request, reply, student))) return;
    return exportPackForBranch(request, reply, student.branchId, student.id);
  });
}
