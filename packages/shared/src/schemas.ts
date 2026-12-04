import { z } from "zod";

export const UserRoleSchema = z.enum([
  "OWNER",
  "BRANCH_MANAGER",
  "FRONT_DESK",
  "INSTRUCTOR",
  "STUDENT",
]);

export const GpsPointSchema = z.object({
  seq: z.number().int().nonnegative(),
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

export const StartLessonSessionSchema = z.object({
  lessonId: z.string().min(1),
  studentCheckInCode: z.string().min(4).max(12),
  odometerStartKm: z.number().nonnegative().optional(),
});

export const EndLessonSessionSchema = z.object({
  sessionId: z.string().min(1),
  skills: z.array(z.string().min(1)).max(30),
  instructorNotes: z.string().max(2000).optional(),
  odometerEndKm: z.number().nonnegative().optional(),
});

export const DemoLoginSchema = z.object({
  email: z.string().email(),
  role: UserRoleSchema.default("OWNER"),
});

export type GpsBatchPayload = z.infer<typeof GpsBatchSchema>;
export type StartLessonSessionPayload = z.infer<typeof StartLessonSessionSchema>;
export type EndLessonSessionPayload = z.infer<typeof EndLessonSessionSchema>;
