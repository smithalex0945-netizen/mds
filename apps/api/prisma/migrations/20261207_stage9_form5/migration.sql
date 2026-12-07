-- Stage 9: Form 5 completion certificate + instructor sign-off (CMVR Rule 27)
--
-- Adds the form5_certificates table. A certificate starts life as a
-- SIGNED_OFF record (instructor sign-off + frozen readiness evidence) and
-- only becomes ISSUED after the API re-validates syllabus hours,
-- attendance, and disputes and stamps a unique certificate number.
-- Revocation is a status change with reason, never a delete, so the audit
-- trail survives.
--
-- NOT APPLIED to any live database in Stage 9. Live-DB verification is
-- Stage 11 work, and the Stage 7 note still applies: there is no baseline
-- migration yet, so `prisma migrate deploy` on a fresh database will fail
-- until Stage 11 creates a baseline from the pre-Stage-7 schema.
--
-- The evidence column is JSONB: a frozen snapshot of readiness evidence
-- (hours, attendance, trust, skills, missing fields, score) at sign-off,
-- replaced with fresh evidence at issuance.

-- New enum
CREATE TYPE "Form5Status" AS ENUM ('SIGNED_OFF', 'ISSUED', 'REVOKED');

-- Form 5 certificates
CREATE TABLE "form5_certificates" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "enrolmentId" TEXT NOT NULL,
  "courseId" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "status" "Form5Status" NOT NULL DEFAULT 'SIGNED_OFF',
  "certificateNo" TEXT,
  "signedOffByInstructorId" TEXT NOT NULL,
  "signedOffAt" TIMESTAMP(3) NOT NULL,
  "signOffNotes" TEXT,
  "evidence" JSONB NOT NULL,
  "issuedAt" TIMESTAMP(3),
  "issuedByUserId" TEXT,
  "revokedAt" TIMESTAMP(3),
  "revokedByUserId" TEXT,
  "revokeReason" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "form5_certificates_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "form5_certificates_certificateNo_key" UNIQUE ("certificateNo"),
  CONSTRAINT "form5_certificates_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "form5_certificates_studentId_idx" ON "form5_certificates"("studentId");
CREATE INDEX "form5_certificates_branchId_status_idx" ON "form5_certificates"("branchId", "status");
CREATE INDEX "form5_certificates_enrolmentId_status_idx" ON "form5_certificates"("enrolmentId", "status");
