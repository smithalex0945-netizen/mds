import { processGpsPoints } from "@mds/shared";
import type { LessonRecord, LessonSessionRecord, Repositories } from "../repositories/types";

export interface SessionSummary {
  distanceKm: number;
  durationSeconds: number;
  trustScore: number;
  exceptions: string[];
  acceptedCount: number;
  rejectedCount: number;
  lastPointAt: string | null;
}

/**
 * Recomputes a session summary from all stored GPS points and persists it.
 * Distance/trust come from the shared GPS processor; planned duration/km and
 * odometer distance feed the SHORT_LESSON / ODOMETER_MISMATCH checks.
 */
export async function summarizeSession(
  repos: Repositories,
  session: LessonSessionRecord,
  lesson: LessonRecord,
  clockSkewMinutes = 15,
): Promise<SessionSummary> {
  const points = await repos.lessonSessions.listGpsPoints(session.id);
  const plannedDurationSeconds = Math.max(0, (Date.parse(lesson.endsAt) - Date.parse(lesson.startsAt)) / 1000);
  const odometerDistanceKm =
    session.odometerStartKm !== null && session.odometerEndKm !== null
      ? Math.max(0, session.odometerEndKm - session.odometerStartKm)
      : undefined;

  const skewMs = Math.max(0, clockSkewMinutes) * 60_000;
  const windowEndMs = session.endedAt
    ? Date.parse(session.endedAt) + Math.max(15 * 60_000, skewMs)
    : Date.parse(lesson.endsAt) + 2 * 60 * 60_000;
  const result = processGpsPoints(points, {
    studentCheckedIn: session.studentCheckedIn,
    studentConfirmed: session.status === "COMPLETED" || session.status === "DISPUTED" ? session.studentConfirmed : undefined,
    plannedDurationSeconds,
    plannedKm: lesson.plannedKm ?? undefined,
    odometerDistanceKm,
    windowStartIso: new Date(Date.parse(session.startedAt) - skewMs).toISOString(),
    windowEndIso: new Date(windowEndMs).toISOString(),
  });

  // Freshness is based on accepted points only; rejected points (mock,
  // out-of-window, teleports) must not make a session look live.
  const lastPointAt = result.acceptedPoints[result.acceptedPoints.length - 1]?.timestamp ?? null;
  const summary: SessionSummary = {
    distanceKm: Number(result.distanceKm.toFixed(3)),
    durationSeconds: result.durationSeconds,
    trustScore: result.trustScore,
    exceptions: [...result.exceptions],
    acceptedCount: result.acceptedPoints.length,
    rejectedCount: result.rejectedPoints.length,
    lastPointAt,
  };

  await repos.lessonSessions.update(session.id, {
    gpsDistanceKm: summary.distanceKm,
    durationSeconds: summary.durationSeconds,
    trustScore: summary.trustScore,
    exceptions: summary.exceptions,
    lastPointAt,
  });

  return summary;
}

export function sessionView(session: LessonSessionRecord, summary?: SessionSummary) {
  return {
    id: session.id,
    lessonId: session.lessonId,
    branchId: session.branchId,
    instructorId: session.instructorId,
    studentId: session.studentId,
    vehicleId: session.vehicleId,
    status: session.status,
    startedAt: session.startedAt,
    endedAt: session.endedAt,
    studentCheckedIn: session.studentCheckedIn,
    studentConfirmed: session.studentConfirmed,
    studentConfirmedAt: session.studentConfirmedAt,
    studentDisputedAt: session.studentDisputedAt,
    disputeReason: session.disputeReason,
    odometerStartKm: session.odometerStartKm,
    odometerEndKm: session.odometerEndKm,
    distanceKm: summary?.distanceKm ?? session.gpsDistanceKm,
    durationSeconds: summary?.durationSeconds ?? session.durationSeconds,
    trustScore: summary?.trustScore ?? session.trustScore,
    exceptions: summary?.exceptions ?? session.exceptions,
    skills: session.skills,
    instructorNotes: session.instructorNotes,
    lastPointAt: summary?.lastPointAt ?? session.lastPointAt,
    verificationLevel: session.odometerStartKm !== null && session.odometerEndKm !== null ? "L3" : "L2",
  };
}
