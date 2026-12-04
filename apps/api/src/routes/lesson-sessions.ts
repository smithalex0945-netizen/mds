import type { FastifyInstance } from "fastify";
import {
  EndLessonSessionSchema,
  GpsBatchSchema,
  StartLessonSessionSchema,
} from "@mds/shared";
import { processLessonGps } from "../services/gps-processing.service";

/**
 * In-memory vertical slice. The Prisma schema is the persistence foundation;
 * these endpoints prove request validation and GPS processing before DB wiring.
 */
export function registerLessonSessionRoutes(app: FastifyInstance): void {
  app.post("/lesson-sessions/start", async (request) => {
    const payload = StartLessonSessionSchema.parse(request.body);
    return {
      demo: true,
      sessionId: `session-${payload.lessonId}`,
      status: "ACTIVE",
      verificationLevel: "L2",
      startedAt: new Date().toISOString(),
    };
  });

  app.post("/lesson-sessions/gps-points", async (request) => {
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

  app.post("/lesson-sessions/end", async (request) => {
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
