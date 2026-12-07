import { z } from "zod";

export const UserRoleSchema = z.enum([
  "OWNER",
  "BRANCH_MANAGER",
  "FRONT_DESK",
  "INSTRUCTOR",
  "STUDENT",
]);

export const PaginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const PasswordSchema = z
  .string()
  .min(12)
  .max(200)
  .refine((value) => /[a-z]/.test(value) && /[A-Z]/.test(value) && /[0-9]/.test(value), {
    message: "Password must include lowercase, uppercase, and a number",
  });

export const GpsPointSchema = z.object({
  seq: z.number().int().nonnegative().max(100_000),
  timestamp: z.string().datetime(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().nonnegative().optional(),
  speedMps: z.number().nonnegative().optional(),
  headingDegrees: z.number().min(0).max(360).optional(),
  batteryLevel: z.number().min(0).max(1).optional(),
  isMock: z.boolean().optional(),
});

export const GpsBatchSchema = z.object({
  sessionId: z.string().min(1),
  points: z.array(GpsPointSchema).min(1).max(1000),
});

export const LessonStatusSchema = z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"]);

// Stage 7 — RTO data foundation enums (Forms 14/15/5).
export const PremisesOwnershipSchema = z.enum(["OWNED", "LEASED"]);
export const VehicleClassSchema = z.enum(["LMV", "MCWG", "MCWOG", "HMV", "OTHER"]);
export const LessonKindSchema = z.enum(["THEORY", "PRACTICAL", "SIMULATOR"]);
export const AttendanceStatusSchema = z.enum(["PRESENT", "ABSENT", "LATE"]);
export const LicenceStageTypeSchema = z.enum([
  "ENQUIRY",
  "LL_APPLIED",
  "LL_ISSUED",
  "TEST_ELIGIBLE",
  "TEST_BOOKED",
  "DL_ISSUED",
  "RETEST_REQUIRED",
]);

export const LessonCreateSchema = z
  .object({
    branchId: z.string().min(1),
    instructorId: z.string().min(1),
    studentId: z.string().min(1),
    vehicleId: z.string().min(1),
    studentCourseId: z.string().min(1).optional(),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    plannedKm: z.number().nonnegative().max(500).optional(),
    // Stage 7: lesson kind feeds the Form 15 daily log. Optional — when
    // omitted the kind is recorded as missing (null), not defaulted.
    lessonKind: LessonKindSchema.optional(),
  })
  .refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), {
    message: "endsAt must be after startsAt",
    path: ["endsAt"],
  });

export const LessonUpdateSchema = z
  .object({
    branchId: z.string().min(1).optional(),
    instructorId: z.string().min(1).optional(),
    studentId: z.string().min(1).optional(),
    vehicleId: z.string().min(1).optional(),
    studentCourseId: z.string().min(1).nullable().optional(),
    startsAt: z.string().datetime().optional(),
    endsAt: z.string().datetime().optional(),
    plannedKm: z.number().nonnegative().max(500).nullable().optional(),
    status: LessonStatusSchema.optional(),
    // Stage 7: lesson kind + attendance (Form 15). attendanceMarkedAt is
    // set server-side when attendanceStatus is written, not by clients.
    lessonKind: LessonKindSchema.nullable().optional(),
    attendanceStatus: AttendanceStatusSchema.nullable().optional(),
  })
  .refine(
    (value) =>
      value.startsAt === undefined ||
      value.endsAt === undefined ||
      Date.parse(value.endsAt) > Date.parse(value.startsAt),
    { message: "endsAt must be after startsAt", path: ["endsAt"] },
  );

export const StartLessonSessionSchema = z.object({
  lessonId: z.string().min(1),
  studentCheckInCode: z.string().min(6).max(12),
  odometerStartKm: z.number().nonnegative().optional(),
  startedAt: z.string().datetime().optional(),
});

export const EndLessonSessionSchema = z.object({
  sessionId: z.string().min(1),
  skills: z.array(z.string().min(1)).max(30),
  instructorNotes: z.string().max(2000).optional(),
  odometerEndKm: z.number().nonnegative().optional(),
  endedAt: z.string().datetime().optional(),
});

export const ConfirmLessonSessionSchema = z.object({
  sessionId: z.string().min(1),
});

export const DisputeLessonSessionSchema = z.object({
  sessionId: z.string().min(1),
  reason: z.string().min(1).max(2000),
});

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const RefreshTokenSchema = z.object({
  // Mobile clients send the token in the body; the web dashboard uses an
  // httpOnly cookie instead and sends an empty body.
  refreshToken: z.string().min(1).optional(),
});

export const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: PasswordSchema,
});

const BranchCreateBaseSchema = z.object({
  name: z.string().min(1).max(200),
  city: z.string().min(1).max(100),
  address: z.string().max(500).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  // Stage 7: Form 11 school licence + premises. All optional — missing
  // stays missing (null) and is reported by GET /branches/:id/rto-profile.
  schoolLicenceNo: z.string().max(100).optional(),
  schoolLicenceIssuingAuthority: z.string().max(200).optional(),
  schoolLicenceIssuedAt: z.string().datetime().optional(),
  schoolLicenceExpiry: z.string().datetime().optional(),
  premisesOwnership: PremisesOwnershipSchema.optional(),
  premisesAreaSqFt: z.number().positive().max(1_000_000).optional(),
  classroomCapacity: z.number().int().positive().max(10_000).optional(),
});

const schoolLicenceDatesValid = (value: {
  schoolLicenceIssuedAt?: string;
  schoolLicenceExpiry?: string;
}): boolean =>
  value.schoolLicenceIssuedAt === undefined ||
  value.schoolLicenceExpiry === undefined ||
  Date.parse(value.schoolLicenceExpiry) > Date.parse(value.schoolLicenceIssuedAt);

export const BranchCreateSchema = BranchCreateBaseSchema.refine(schoolLicenceDatesValid, {
  message: "schoolLicenceExpiry must be after schoolLicenceIssuedAt",
  path: ["schoolLicenceExpiry"],
});

export const BranchUpdateSchema = BranchCreateBaseSchema.partial().refine(schoolLicenceDatesValid, {
  message: "schoolLicenceExpiry must be after schoolLicenceIssuedAt",
  path: ["schoolLicenceExpiry"],
});

export const InstructorCreateSchema = z.object({
  name: z.string().min(1).max(200),
  email: z.string().email(),
  password: PasswordSchema,
  branchId: z.string().min(1),
  licenceNumber: z.string().max(100).optional(),
  licenceExpiry: z.string().datetime().optional(),
  // Stage 7: issuing RTO, licence class taught, years of experience.
  licenceIssuingAuthority: z.string().max(200).optional(),
  licenceClass: VehicleClassSchema.optional(),
  experienceYears: z.number().int().min(0).max(80).optional(),
});

export const InstructorUpdateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  branchId: z.string().min(1).optional(),
  licenceNumber: z.string().max(100).optional(),
  licenceExpiry: z.string().datetime().optional(),
  licenceIssuingAuthority: z.string().max(200).optional(),
  licenceClass: VehicleClassSchema.nullable().optional(),
  experienceYears: z.number().int().min(0).max(80).nullable().optional(),
});

const StudentCreateBaseSchema = z.object({
  name: z.string().min(1).max(200),
  branchId: z.string().min(1),
  phone: z.string().max(30).optional(),
  // Stage 7: Form 14 register fields + learner licence details.
  address: z.string().max(500).optional(),
  learnerLicenceNo: z.string().max(100).optional(),
  learnerLicenceIssuedAt: z.string().datetime().optional(),
  learnerLicenceExpiry: z.string().datetime().optional(),
  drivingLicenceNo: z.string().max(100).optional(),
});

const learnerLicenceDatesValid = (value: {
  learnerLicenceIssuedAt?: string;
  learnerLicenceExpiry?: string;
}): boolean =>
  value.learnerLicenceIssuedAt === undefined ||
  value.learnerLicenceExpiry === undefined ||
  Date.parse(value.learnerLicenceExpiry) > Date.parse(value.learnerLicenceIssuedAt);

export const StudentCreateSchema = StudentCreateBaseSchema.refine(learnerLicenceDatesValid, {
  message: "learnerLicenceExpiry must be after learnerLicenceIssuedAt",
  path: ["learnerLicenceExpiry"],
});

export const StudentUpdateSchema = StudentCreateBaseSchema.partial().refine(learnerLicenceDatesValid, {
  message: "learnerLicenceExpiry must be after learnerLicenceIssuedAt",
  path: ["learnerLicenceExpiry"],
});

export const VehicleCreateSchema = z.object({
  branchId: z.string().min(1),
  registrationNo: z.string().min(1).max(30),
  label: z.string().min(1).max(200),
  transmission: z.string().max(50).optional(),
  // Stage 7: vehicle class, dual-control fitment, fitness expiry.
  vehicleClass: VehicleClassSchema.optional(),
  dualControl: z.boolean().default(false),
  fitnessExpiry: z.string().datetime().optional(),
});

export const VehicleUpdateSchema = VehicleCreateSchema.partial().extend({
  isActive: z.boolean().optional(),
  vehicleClass: VehicleClassSchema.nullable().optional(),
  fitnessExpiry: z.string().datetime().nullable().optional(),
});

export const CourseCreateSchema = z.object({
  name: z.string().min(1).max(200),
  totalLessons: z.number().int().positive().max(500),
  plannedKmPerLesson: z.number().nonnegative().optional(),
  includesSimulator: z.boolean().default(false),
  includesClassroom: z.boolean().default(false),
  // Stage 7: prescribed syllabus hours (theory / practical) for Form 5
  // gating in Stage 9. Null means not yet recorded.
  theoryHours: z.number().nonnegative().max(10_000).optional(),
  practicalHours: z.number().nonnegative().max(10_000).optional(),
  syllabusVersion: z.string().max(100).optional(),
});

export const CourseUpdateSchema = CourseCreateSchema.partial();

export const EnrolmentCreateSchema = z.object({
  studentId: z.string().min(1),
  courseId: z.string().min(1),
});

export const LicenceStageCreateSchema = z.object({
  stage: LicenceStageTypeSchema,
  occurredAt: z.string().datetime(),
  notes: z.string().max(2000).optional(),
  referenceNo: z.string().max(100).optional(),
});

export type LessonCreatePayload = z.infer<typeof LessonCreateSchema>;
export type LessonUpdatePayload = z.infer<typeof LessonUpdateSchema>;
export type ConfirmLessonSessionPayload = z.infer<typeof ConfirmLessonSessionSchema>;
export type DisputeLessonSessionPayload = z.infer<typeof DisputeLessonSessionSchema>;
export type GpsBatchPayload = z.infer<typeof GpsBatchSchema>;
export type StartLessonSessionPayload = z.infer<typeof StartLessonSessionSchema>;
export type EndLessonSessionPayload = z.infer<typeof EndLessonSessionSchema>;
export type LoginPayload = z.infer<typeof LoginSchema>;
export type BranchCreatePayload = z.infer<typeof BranchCreateSchema>;
export type InstructorCreatePayload = z.infer<typeof InstructorCreateSchema>;
export type StudentCreatePayload = z.infer<typeof StudentCreateSchema>;
export type VehicleCreatePayload = z.infer<typeof VehicleCreateSchema>;
export type CourseCreatePayload = z.infer<typeof CourseCreateSchema>;
export type EnrolmentCreatePayload = z.infer<typeof EnrolmentCreateSchema>;
export type LicenceStageCreatePayload = z.infer<typeof LicenceStageCreateSchema>;

// ── Stage 11 — OWNER MFA (TOTP) + password reset ──────────────────────────

/** Six-digit TOTP code, as typed by the user (leading zeros allowed). */
export const MfaCodeSchema = z.string().regex(/^\d{6}$/, "MFA code must be six digits");

export const MfaEnableSchema = z.object({
  code: MfaCodeSchema,
});

export const MfaDisableSchema = z.object({
  password: z.string().min(1),
  code: MfaCodeSchema,
});

/** Second-factor step after a password-valid login. */
export const MfaVerifySchema = z
  .object({
    challenge: z.string().min(1),
    code: MfaCodeSchema.optional(),
    backupCode: z.string().min(1).max(20).optional(),
  })
  .refine((value) => value.code !== undefined || value.backupCode !== undefined, {
    message: "Provide a TOTP code or a backup code",
  });

export const PasswordResetRequestSchema = z.object({
  email: z.string().email(),
});

export const PasswordResetConfirmSchema = z.object({
  token: z.string().min(1),
  newPassword: PasswordSchema,
});

// ── Stage 11 — DPDP consent / erasure ─────────────────────────────────────

export const ConsentSubjectTypeSchema = z.enum(["STUDENT", "USER"]);
export const ConsentPurposeSchema = z.enum(["LESSON_GPS_TRACKING", "SARATHI_APPLICATION", "RTO_FILING", "MARKETING"]);

export const ConsentRecordSchema = z.object({
  subjectType: ConsentSubjectTypeSchema,
  subjectId: z.string().min(1),
  purpose: ConsentPurposeSchema,
  granted: z.boolean(),
  source: z.string().max(100).optional(),
});

export const EraseStudentSchema = z.object({
  studentId: z.string().min(1),
  /** Must be true: erasure is destructive and cannot be undone. */
  confirm: z.literal(true),
});

export type MfaVerifyPayload = z.infer<typeof MfaVerifySchema>;
export type PasswordResetRequestPayload = z.infer<typeof PasswordResetRequestSchema>;
export type PasswordResetConfirmPayload = z.infer<typeof PasswordResetConfirmSchema>;
export type ConsentRecordPayload = z.infer<typeof ConsentRecordSchema>;
export type EraseStudentPayload = z.infer<typeof EraseStudentSchema>;
