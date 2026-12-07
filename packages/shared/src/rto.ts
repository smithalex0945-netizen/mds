/**
 * Stage 7 — RTO data foundation: completeness helpers for Forms 14/15/5.
 *
 * Rule: a missing RTO field is reported as missing (null), never defaulted.
 * These helpers take a record and a list of fields that a form needs, and
 * return the fields that have no recorded value, so Stages 8–10 can show
 * "not recorded" instead of inventing a value.
 */

/** Form 11 (school licence) + premises fields a branch needs for the RTO pack. */
export const BRANCH_RTO_FIELDS = [
  "schoolLicenceNo",
  "schoolLicenceIssuingAuthority",
  "schoolLicenceIssuedAt",
  "schoolLicenceExpiry",
  "premisesOwnership",
  "premisesAreaSqFt",
  "classroomCapacity",
] as const;

/** Vehicle fields a training vehicle needs for Forms 14/15. */
export const VEHICLE_RTO_FIELDS = ["vehicleClass", "fitnessExpiry"] as const;

/** Instructor fields needed for Forms 14/15. */
export const INSTRUCTOR_RTO_FIELDS = [
  "licenceNumber",
  "licenceExpiry",
  "licenceIssuingAuthority",
  "licenceClass",
  "experienceYears",
] as const;

/** Student fields needed for the Form 14 register. */
export const STUDENT_RTO_FIELDS = [
  "address",
  "learnerLicenceNo",
  "learnerLicenceIssuedAt",
  "learnerLicenceExpiry",
] as const;

/** Course fields needed for Form 5 syllabus gating (Stage 9). */
export const COURSE_RTO_FIELDS = ["theoryHours", "practicalHours"] as const;

/**
 * Stage 9 — Form 5 gating thresholds. Attendance uses the 85% benchmark
 * from CMVR Rule 31J (ADTC syllabus); it is the readiness bar for Form 5
 * even for ordinary schools, so a Form 5 is never issued on thin attendance.
 * Average trust below 70 is a warning, not a hard block — a low-trust
 * lesson is still evidenced training, but it must be reviewed.
 */
export const FORM5_ATTENDANCE_THRESHOLD_PCT = 85;
export const FORM5_MIN_AVG_TRUST_WARNING = 70;
export const FORM5_MIN_DISTINCT_SKILLS = 5;

/** A value counts as recorded only when it is not null/undefined/empty. */
export function isRecorded(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim().length > 0;
  return true;
}

/**
 * Returns the names of `required` fields that have no recorded value on
 * `record`. Returns [] when everything is recorded.
 */
export function missingFields(
  record: object,
  required: readonly string[],
): string[] {
  const values = record as Record<string, unknown>;
  return required.filter((field) => !isRecorded(values[field]));
}

export interface RtoCompleteness {
  /** Fields the form needs that have no recorded value. Empty means complete. */
  missingFields: string[];
  complete: boolean;
}

export function rtoCompleteness(
  record: object,
  required: readonly string[],
): RtoCompleteness {
  const missing = missingFields(record, required);
  return { missingFields: missing, complete: missing.length === 0 };
}
