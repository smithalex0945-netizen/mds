import { processGpsPoints, type GpsPointInput } from "@mds/shared";

/**
 * Thin service wrapper around the shared GPS processor. Keeping the wrapper
 * in the API layer lets routes stay transport-only and gives us one place to
 * add persistence or metrics later without touching @mds/shared.
 */
export function processLessonGps(
  points: GpsPointInput[],
  studentCheckedIn: boolean,
  studentConfirmed: boolean,
) {
  return processGpsPoints(points, { studentCheckedIn, studentConfirmed });
}
