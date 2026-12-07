-- Stage 11: RTO hardening — OWNER MFA (TOTP), password-reset tokens,
-- DPDP consent records, and hash-chain columns on the audit log.
--
-- Generated with `prisma migrate diff --from-migrations <migrations> --to-schema-datamodel prisma/schema.prisma`
-- against a local Postgres 16 + PostGIS shadow database. Applies after the
-- baseline and the Stage 7/9/10 deltas. Verified with `prisma migrate deploy`
-- on a fresh local Postgres 16 + PostGIS database in Stage 11.
--
-- Audit rows written before Stage 11 have NULL prevHash/entryHash; backfill
-- them once with `npx tsx prisma/backfill-audit-chain.ts` (it refuses to run
-- over a broken chain).
--
-- CreateEnum
CREATE TYPE "ConsentSubjectType" AS ENUM ('STUDENT', 'USER');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('LESSON_GPS_TRACKING', 'SARATHI_APPLICATION', 'RTO_FILING', 'MARKETING');

-- AlterTable
ALTER TABLE "audit_logs" ADD COLUMN     "entryHash" TEXT,
ADD COLUMN     "prevHash" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "mfaBackupCodeHashes" JSONB,
ADD COLUMN     "mfaEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "mfaEnrolledAt" TIMESTAMP(3),
ADD COLUMN     "mfaSecretEncrypted" TEXT;

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" TEXT NOT NULL,
    "subjectType" "ConsentSubjectType" NOT NULL,
    "subjectId" TEXT NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "granted" BOOLEAN NOT NULL,
    "givenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "givenByUserId" TEXT NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "source" TEXT,

    CONSTRAINT "consent_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_tokenHash_key" ON "password_reset_tokens"("tokenHash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_userId_idx" ON "password_reset_tokens"("userId");

-- CreateIndex
CREATE INDEX "consent_records_subjectType_subjectId_purpose_givenAt_idx" ON "consent_records"("subjectType", "subjectId", "purpose", "givenAt");

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
