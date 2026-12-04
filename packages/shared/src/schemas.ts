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

export const BranchCreateSchema = z.object({
  name: z.string().min(1).max(200),
  city: z.string().min(1).max(100),
  address: z.string().max(500).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export const BranchUpdateSchema = BranchCreateSchema.partial();

export const InstructorCreateSchema = z.object({
  name: z.string().min(1).max(200),
  email: z.string().email(),
  password: PasswordSchema,
  branchId: z.string().min(1),
  licenceNumber: z.string().max(100).optional(),
  licenceExpiry: z.string().datetime().optional(),
});

export const InstructorUpdateSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  branchId: z.string().min(1).optional(),
  licenceNumber: z.string().max(100).optional(),
  licenceExpiry: z.string().datetime().optional(),
});

export const StudentCreateSchema = z.object({
  name: z.string().min(1).max(200),
  branchId: z.string().min(1),
  phone: z.string().max(30).optional(),
});

export const StudentUpdateSchema = StudentCreateSchema.partial();

export const VehicleCreateSchema = z.object({
  branchId: z.string().min(1),
  registrationNo: z.string().min(1).max(30),
  label: z.string().min(1).max(200),
  transmission: z.string().max(50).optional(),
});

export const VehicleUpdateSchema = VehicleCreateSchema.partial().extend({
  isActive: z.boolean().optional(),
});

export const CourseCreateSchema = z.object({
  name: z.string().min(1).max(200),
  totalLessons: z.number().int().positive().max(500),
  plannedKmPerLesson: z.number().nonnegative().optional(),
  includesSimulator: z.boolean().default(false),
  includesClassroom: z.boolean().default(false),
});

export const CourseUpdateSchema = CourseCreateSchema.partial();

export const EnrolmentCreateSchema = z.object({
  studentId: z.string().min(1),
  courseId: z.string().min(1),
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
