import type { FastifyInstance } from "fastify";
import {
  EndLessonSessionSchema,
  GpsBatchSchema,
  StartLessonSessionSchema,
} from "@mds/shared";
import { processLessonGps } from "../services/gps-processing.service";
import { requireRoles } from "../plugins/auth";

/**
 * In-memory vertical slice. The Prisma schema is the persistence foundation;
 * these endpoints prove request validation and GPS processing before DB wiring.
 * Stage 3 will persist sessions; Stage 2 protects them with real auth/RBAC.
 */
export function registerLessonSessionRoutes(app: FastifyInstance): void {
  app.post("/lesson-sessions/start", { preHandler: requireRoles("INSTRUCTOR", "OWNER") }, async (request) => {
    const payload = StartLessonSessionSchema.parse(request.body);
    return {
      demo: true,
      sessionId: `session-${payload.lessonId}`,
      status: "ACTIVE",
      verificationLevel: "L2",
      startedAt: new Date().toISOString(),
    };
  });

  app.post("/lesson-sessions/gps-points", { preHandler: requireRoles("INSTRUCTOR", "OWNER") }, async (request) => {
    const payload = GpsBatchSchema.parse(request.body);
    const result = processLessonGps(payload.points, true, false);
    return {
      demo: true,
      sessionId: payload.sessionId,
      acceptedCount: result.acceptedPoints.length,
      rejectedCount: result.rejectedPoints.length,
      distanceKm: Number(result.distanceKm.toFixed(3)),
      durationSeconds: result.durationSeconds,
      trustScore: result.trustScore,
      exceptions: result.exceptions,
    };
  });

  app.post("/lesson-sessions/end", { preHandler: requireRoles("INSTRUCTOR", "OWNER") }, async (request) => {
    const payload = EndLessonSessionSchema.parse(request.body);
    return {
      demo: true,
      sessionId: payload.sessionId,
      status: "COMPLETED",
      skillsRecorded: payload.skills.length,
      endedAt: new Date().toISOString(),
    };
  });
}
