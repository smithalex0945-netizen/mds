import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ConsentRecordSchema, EraseStudentSchema } from "@mds/shared";
import { canAccessBranch, forbidBranch, requireAuth, requireRoles } from "../plugins/auth";
import type { Repositories } from "../repositories/types";
import { audit } from "../services/audit";
import { eraseStudentData, exportStudentData } from "../services/dpdp";

/**
 * Stage 11 — DPDP Act data-subject endpoints.
 *
 * Consent is recorded per (subject, purpose); the latest row is the current
 * state. Export returns everything held about a student. Erasure is OWNER-
 * only, requires explicit confirmation, anonymises identifiers, and deletes
 * the data that exists only to serve the student (raw GPS points, Sarathi
 * numbers, checklist, fee receipts). Operational/RTO evidence (lessons,
 * sessions, Form 5 certificates, payments) and the audit log are retained
 * as ID-keyed records — see services/dpdp.ts for the full rationale.
 * All three endpoints are audited.
 */
export function registerPrivacyRoutes(app: FastifyInstance, env: unknown, repos: Repositories): void {
  void env;

  app.post("/privacy/consent", { preHandler: requireAuth }, async (request, reply) => {
    const payload = ConsentRecordSchema.parse(request.body);
    if (payload.subjectType === "STUDENT") {
      const student = await repos.students.getById(payload.subjectId);
      if (!student) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Student not found" });
      }
      if (!canAccessBranch(request.user!, student.branchId)) {
        await forbidBranch(reply);
        return;
      }
    } else if (payload.subjectId !== request.user!.id && request.user!.role !== "OWNER") {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Cannot record consent for another user" });
    }
    const record = await repos.consents.record({
      subjectType: payload.subjectType,
      subjectId: payload.subjectId,
      purpose: payload.purpose,
      granted: payload.granted,
      givenByUserId: request.user!.id,
      source: payload.source ?? null,
    });
    await audit(repos, request, payload.granted ? "DPDP_CONSENT_GRANTED" : "DPDP_CONSENT_REVOKED", "ConsentRecord", record.id, {
      subjectType: payload.subjectType,
      subjectId: payload.subjectId,
      purpose: payload.purpose,
    });
    return { consent: record };
  });

  app.get("/privacy/consent/:subjectType/:subjectId", { preHandler: requireAuth }, async (request, reply) => {
    const { subjectType, subjectId } = request.params as { subjectType: string; subjectId: string };
    if (subjectType !== "STUDENT" && subjectType !== "USER") {
      return reply.code(400).send({ error: "VALIDATION_ERROR", message: "subjectType must be STUDENT or USER" });
    }
    if (subjectType === "STUDENT") {
      const student = await repos.students.getById(subjectId);
      if (!student) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Student not found" });
      }
      if (!canAccessBranch(request.user!, student.branchId)) {
        await forbidBranch(reply);
        return;
      }
    } else if (subjectId !== request.user!.id && request.user!.role !== "OWNER") {
      return reply.code(403).send({ error: "FORBIDDEN", message: "Cannot read another user's consent records" });
    }
    const records = await repos.consents.listBySubject(subjectType, subjectId);
    return { consents: records };
  });

  app.get(
    "/privacy/export",
    { preHandler: [requireAuth, requireRoles("OWNER", "BRANCH_MANAGER")] },
    async (request, reply) => {
      const { studentId } = request.query as { studentId?: string };
      if (!studentId) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", message: "studentId query parameter is required" });
      }
      const student = await repos.students.getById(studentId);
      if (!student) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Student not found" });
      }
      if (!canAccessBranch(request.user!, student.branchId)) {
        await forbidBranch(reply);
        return;
      }
      const data = await exportStudentData(repos, studentId);
      await audit(repos, request, "DPDP_DATA_EXPORTED", "Student", studentId);
      return data;
    },
  );

  app.post(
    "/privacy/erase",
    { preHandler: [requireAuth, requireRoles("OWNER")] },
    async (request, reply) => {
      const payload = EraseStudentSchema.parse(request.body);
      const student = await repos.students.getById(payload.studentId);
      if (!student) {
        return reply.code(404).send({ error: "NOT_FOUND", message: "Student not found" });
      }
      if (!canAccessBranch(request.user!, student.branchId)) {
        await forbidBranch(reply);
        return;
      }
      const result = await eraseStudentData(repos, payload.studentId);
      await audit(repos, request, "DPDP_DATA_ERASED", "Student", payload.studentId, {
        gpsPointsDeleted: result!.gpsPointsDeleted,
        sarathiApplicationsDeleted: result!.sarathiApplicationsDeleted,
        feeReceiptsDeleted: result!.feeReceiptsDeleted,
      });
      return { ok: true, ...result };
    },
  );
}
