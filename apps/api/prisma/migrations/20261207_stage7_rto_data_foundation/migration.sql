-- Stage 7: RTO data foundation (Forms 14/15/5 fields)
--
-- Adds school licence (Form 11) + premises fields to branches, vehicle
-- class / dual-control / fitness to vehicles, licence authority / class /
-- experience to instructors, licence + address fields to students, syllabus
-- hours to courses, lesson kind + attendance to lessons, and a reference
-- number to licence stages.
--
-- NOT APPLIED to any live database in Stage 7. Live-DB verification is
-- Stage 11 work.
--
-- NOTE: this repo has no baseline migration yet (no migrations directory
-- existed before Stage 7), so `prisma migrate deploy` on a fresh database
-- will fail until Stage 11 first creates a baseline migration from the
-- pre-Stage-7 schema (e.g. `prisma migrate diff --from-empty
-- --to-schema-datamodel prisma/schema.prisma` at the pre-Stage-7 commit,
-- or `prisma migrate dev --name init` against a scratch Postgres) and
-- then applies this delta. Do not apply this delta to a database that
-- does not already have the base tables.
--
-- All new columns are nullable except vehicles.dualControl, which is
-- NOT NULL DEFAULT false (a vehicle with no recorded dual-control
-- fitment must not be treated as dual-controlled; false is the safe
-- value and is shown as such, not as "unknown"). Every other new field
-- is nullable so missing RTO data reads as missing (null), never as a
-- fabricated default.

-- New enums
CREATE TYPE "PremisesOwnership" AS ENUM ('OWNED', 'LEASED');
CREATE TYPE "VehicleClass" AS ENUM ('LMV', 'MCWG', 'MCWOG', 'HMV', 'OTHER');
CREATE TYPE "LessonKind" AS ENUM ('THEORY', 'PRACTICAL', 'SIMULATOR');
CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'LATE');

-- Branches: Form 11 school licence + premises
ALTER TABLE "branches" ADD COLUMN "schoolLicenceNo" TEXT;
ALTER TABLE "branches" ADD COLUMN "schoolLicenceIssuingAuthority" TEXT;
ALTER TABLE "branches" ADD COLUMN "schoolLicenceIssuedAt" TIMESTAMP(3);
ALTER TABLE "branches" ADD COLUMN "schoolLicenceExpiry" TIMESTAMP(3);
ALTER TABLE "branches" ADD COLUMN "premisesOwnership" "PremisesOwnership";
ALTER TABLE "branches" ADD COLUMN "premisesAreaSqFt" DOUBLE PRECISION;
ALTER TABLE "branches" ADD COLUMN "classroomCapacity" INTEGER;

-- Vehicles: class, dual control, fitness expiry
ALTER TABLE "vehicles" ADD COLUMN "vehicleClass" "VehicleClass";
ALTER TABLE "vehicles" ADD COLUMN "dualControl" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "vehicles" ADD COLUMN "fitnessExpiry" TIMESTAMP(3);
CREATE INDEX "vehicles_fitnessExpiry_idx" ON "vehicles"("fitnessExpiry");

-- Instructors: licence authority, class taught, experience
ALTER TABLE "instructors" ADD COLUMN "licenceIssuingAuthority" TEXT;
ALTER TABLE "instructors" ADD COLUMN "licenceClass" "VehicleClass";
ALTER TABLE "instructors" ADD COLUMN "experienceYears" INTEGER;

-- Students: Form 14 register fields + learner licence details
ALTER TABLE "students" ADD COLUMN "address" TEXT;
ALTER TABLE "students" ADD COLUMN "learnerLicenceNo" TEXT;
ALTER TABLE "students" ADD COLUMN "learnerLicenceIssuedAt" TIMESTAMP(3);
ALTER TABLE "students" ADD COLUMN "learnerLicenceExpiry" TIMESTAMP(3);
ALTER TABLE "students" ADD COLUMN "drivingLicenceNo" TEXT;

-- Courses: syllabus hours (theory / practical)
ALTER TABLE "courses" ADD COLUMN "theoryHours" DOUBLE PRECISION;
ALTER TABLE "courses" ADD COLUMN "practicalHours" DOUBLE PRECISION;
ALTER TABLE "courses" ADD COLUMN "syllabusVersion" TEXT;

-- Lessons: kind + attendance (Form 15 daily log)
ALTER TABLE "lessons" ADD COLUMN "lessonKind" "LessonKind";
ALTER TABLE "lessons" ADD COLUMN "attendanceStatus" "AttendanceStatus";
ALTER TABLE "lessons" ADD COLUMN "attendanceMarkedAt" TIMESTAMP(3);

-- Licence stages: reference number for the stage event
ALTER TABLE "licence_stages" ADD COLUMN "referenceNo" TEXT;
