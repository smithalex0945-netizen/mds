-- Stage 10: Sarathi workflow + RTO export pack
--
-- Adds sarathi_applications (consent-based application numbers),
-- sarathi_documents (document checklist) and fee_receipts (fee-receipt
-- metadata). No Sarathi password or credential is stored anywhere: the
-- application number is only a reference for deep links to the public
-- Sarathi portal, and fee receipts store receipt metadata only.
--
-- NOT APPLIED to any live database in Stage 10. Live-DB verification is
-- Stage 11 work, and the Stage 7 note still applies: there is no baseline
-- migration yet, so `prisma migrate deploy` on a fresh database will fail
-- until Stage 11 creates a baseline from the pre-Stage-7 schema.

-- New enums
CREATE TYPE "SarathiApplicationKind" AS ENUM ('LL', 'DL');
CREATE TYPE "SarathiApplicationStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED');
CREATE TYPE "SarathiDocumentType" AS ENUM ('PROOF_OF_AGE', 'PROOF_OF_ADDRESS', 'PHOTOGRAPH', 'FORM_2', 'FORM_5', 'MEDICAL_CERTIFICATE_FORM_1A', 'LL_COPY', 'FEE_RECEIPT', 'OTHER');
CREATE TYPE "SarathiDocumentStatus" AS ENUM ('PENDING', 'SUBMITTED', 'VERIFIED', 'REJECTED');
CREATE TYPE "FeePurpose" AS ENUM ('LL_FEE', 'DL_FEE', 'TEST_FEE', 'OTHER');

-- Sarathi applications (consent-based application numbers)
CREATE TABLE "sarathi_applications" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "kind" "SarathiApplicationKind" NOT NULL,
  "applicationNo" TEXT NOT NULL,
  "consentGivenAt" TIMESTAMP(3) NOT NULL,
  "consentGivenByUserId" TEXT NOT NULL,
  "status" "SarathiApplicationStatus" NOT NULL DEFAULT 'DRAFT',
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "sarathi_applications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sarathi_applications_applicationNo_key" UNIQUE ("applicationNo"),
  CONSTRAINT "sarathi_applications_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "sarathi_applications_studentId_idx" ON "sarathi_applications"("studentId");
CREATE INDEX "sarathi_applications_branchId_kind_idx" ON "sarathi_applications"("branchId", "kind");

-- Sarathi document checklist (one row per student + document type)
CREATE TABLE "sarathi_documents" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "type" "SarathiDocumentType" NOT NULL,
  "status" "SarathiDocumentStatus" NOT NULL DEFAULT 'PENDING',
  "fileRef" TEXT,
  "notes" TEXT,
  "verifiedByUserId" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "sarathi_documents_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sarathi_documents_studentId_type_key" UNIQUE ("studentId", "type"),
  CONSTRAINT "sarathi_documents_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "sarathi_documents_studentId_idx" ON "sarathi_documents"("studentId");
CREATE INDEX "sarathi_documents_branchId_type_idx" ON "sarathi_documents"("branchId", "type");

-- Fee receipts (metadata only)
CREATE TABLE "fee_receipts" (
  "id" TEXT NOT NULL,
  "studentId" TEXT NOT NULL,
  "branchId" TEXT NOT NULL,
  "receiptNo" TEXT NOT NULL,
  "amountPaise" INTEGER NOT NULL,
  "paidAt" TIMESTAMP(3) NOT NULL,
  "paymentFor" "FeePurpose" NOT NULL,
  "paymentMethod" TEXT,
  "reference" TEXT,
  "recordedByUserId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "fee_receipts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "fee_receipts_receiptNo_key" UNIQUE ("receiptNo"),
  CONSTRAINT "fee_receipts_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "fee_receipts_studentId_idx" ON "fee_receipts"("studentId");
CREATE INDEX "fee_receipts_branchId_paymentFor_idx" ON "fee_receipts"("branchId", "paymentFor");
