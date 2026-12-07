import { randomBytes } from "node:crypto";
import {
  FORM5_ATTENDANCE_THRESHOLD_PCT,
  FORM5_MIN_AVG_TRUST_WARNING,
  FORM5_MIN_DISTINCT_SKILLS,
} from "@mds/shared";
import type {
  BranchRecord,
  Form5CertificateRecord,
  Form5EvidenceSnapshot,
  Repositories,
  StudentRecord,
} from "../repositories/types";
import { buildForm14, type Form14Entry } from "./rto-forms.service";

/**
 * Stage 9 — Form 5 completion certificate (CMVR Rule 27) + test-readiness
 * gating.
 *
 * A Form 5 is generated only after the prescribed syllabus hours and
 * attendance are met. The flow is sign-off → issue:
 *  1. An instructor who taught the student signs off readiness.
 *  2. An OWNER / BRANCH_MANAGER issues the certificate; the API
 *     re-validates eligibility at issuance and stamps a unique number.
 * A certificate is never edited in place: revocation is a status change
 * with a reason, and the frozen evidence snapshot on the record is what
 * was true at sign-off / issuance, so later lessons cannot rewrite it.
 *
 * Hard gates (block sign-off and issuance): no enrolment, no recorded
 * syllabus hours, incomplete theory/practical hours, attendance below
 * 85% (Rule 31J benchmark) or not recorded, any disputed session, or a
 * Form 5 already issued for the enrolment. Low average trust and
 * unconfirmed sessions are warnings, not blocks — a low-trust lesson is
 * still evidenced training, but it must be reviewed before issue.
 */

export interface Form5Readiness {
  studentId: string;
  studentName: string;
  branchId: string;
  enrolmentId: string | null;
  courseId: string | null;
  courseName: string | null;
  prescribedTheoryHours: number | null;
  prescribedPracticalHours: number | null;
  completedTheoryHours: number;
  completedPracticalHours: number;
  completedSimulatorHours: number;
  completedLessons: number;
  presentCount: number;
  absentCount: number;
  attendancePct: number | null;
  totalGpsKm: number;
  avgTrustScore: number | null;
  minTrustScore: number | null;
  confirmedSessions: number;
  disputedSessions: number;
  unconfirmedSessions: number;
  totalSessions: number;
  distinctSkills: string[];
  missingFields: string[];
  syllabusComplete: boolean;
  readinessScore: number;
  blockers: string[];
  warnings: string[];
  readyToSignOff: boolean;
  readyToIssue: boolean;
  signOff: Form5CertificateRecord | null;
  issuedCertificate: Form5CertificateRecord | null;
}

export class Form5GateError extends Error {
  statusCode: number;
  blockers: string[];

  constructor(statusCode: number, message: string, blockers: string[] = []) {
    super(message);
    this.name = "Form5GateError";
    this.statusCode = statusCode;
    this.blockers = blockers;
  }
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function evidenceSnapshot(readiness: Form5Readiness): Form5EvidenceSnapshot {
  return {
    enrolmentId: readiness.enrolmentId,
    courseId: readiness.courseId,
    courseName: readiness.courseName,
    prescribedTheoryHours: readiness.prescribedTheoryHours,
    prescribedPracticalHours: readiness.prescribedPracticalHours,
    completedTheoryHours: readiness.completedTheoryHours,
    completedPracticalHours: readiness.completedPracticalHours,
    completedSimulatorHours: readiness.completedSimulatorHours,
    completedLessons: readiness.completedLessons,
    presentCount: readiness.presentCount,
    absentCount: readiness.absentCount,
    attendancePct: readiness.attendancePct,
    totalGpsKm: readiness.totalGpsKm,
    avgTrustScore: readiness.avgTrustScore,
    minTrustScore: readiness.minTrustScore,
    confirmedSessions: readiness.confirmedSessions,
    disputedSessions: readiness.disputedSessions,
    unconfirmedSessions: readiness.unconfirmedSessions,
    totalSessions: readiness.totalSessions,
    distinctSkills: readiness.distinctSkills,
    missingFields: readiness.missingFields,
    readinessScore: readiness.readinessScore,
    capturedAt: new Date().toISOString(),
  };
}

export async function buildReadiness(repos: Repositories, student: StudentRecord): Promise<Form5Readiness> {
  const branch = await repos.branches.getById(student.branchId);
  if (!branch) throw new Form5GateError(404, "Branch not found");
  const form14 = await buildForm14(repos, branch, student.id);
  const entry: Form14Entry | undefined = form14.entries[0];

  const enrolmentId = entry?.enrolmentId ?? null;
  const courseId = entry?.courseId ?? null;
  const completedTheoryHours = entry?.completedTheoryHours ?? 0;
  const completedPracticalHours = entry?.completedPracticalHours ?? 0;
  const completedSimulatorHours = entry?.completedSimulatorHours ?? 0;
  const completedLessons = entry?.completedLessons ?? 0;
  const presentCount = entry?.presentCount ?? 0;
  const absentCount = entry?.absentCount ?? 0;
  const totalGpsKm = entry?.totalGpsKm ?? 0;
  const missingFields = entry?.missingFields ?? [];
  const syllabusComplete = entry?.syllabusComplete ?? false;

  const attendancePct =
    presentCount + absentCount > 0 ? round1((presentCount / (presentCount + absentCount)) * 100) : null;

  // Session evidence: trust, confirmation, disputes, skills. Only
  // COMPLETED lessons with a session count; scheduled lessons are not
  // evidence, matching the Form 14/15 rule.
  const lessonsPage = await repos.lessons.list({
    page: 1,
    pageSize: 500,
    branchId: student.branchId,
    studentId: student.id,
    status: "COMPLETED",
  });
  let trustSum = 0;
  let trustCount = 0;
  let minTrust: number | null = null;
  let confirmedSessions = 0;
  let disputedSessions = 0;
  let unconfirmedSessions = 0;
  let totalSessions = 0;
  const skillSet = new Set<string>();
  for (const lesson of lessonsPage.data) {
    const session = await repos.lessonSessions.getByLessonId(lesson.id);
    if (!session) continue;
    totalSessions += 1;
    if (session.trustScore != null) {
      trustSum += session.trustScore;
      trustCount += 1;
      minTrust = minTrust === null ? session.trustScore : Math.min(minTrust, session.trustScore);
    }
    if (session.studentConfirmed) confirmedSessions += 1;
    else unconfirmedSessions += 1;
    if (session.studentDisputedAt !== null || session.status === "DISPUTED") disputedSessions += 1;
    for (const skill of session.skills ?? []) skillSet.add(skill);
  }
  const avgTrustScore = trustCount > 0 ? round1(trustSum / trustCount) : null;
  const distinctSkills = [...skillSet].sort();

  // Readiness score (0–100): hours 40, attendance 20, trust 20,
  // confirmation 10, skills breadth 10.
  const theoryProgress =
    entry?.prescribedTheoryHours != null && entry.prescribedTheoryHours > 0
      ? Math.min(1, completedTheoryHours / entry.prescribedTheoryHours)
      : 0;
  const practicalProgress =
    entry?.prescribedPracticalHours != null && entry.prescribedPracticalHours > 0
      ? Math.min(1, completedPracticalHours / entry.prescribedPracticalHours)
      : 0;
  const hoursScore = round1(theoryProgress * 15 + practicalProgress * 25);
  const attendanceScore = attendancePct === null ? 0 : round1((attendancePct / 100) * 20);
  const trustScorePart = avgTrustScore === null ? 0 : round1((avgTrustScore / 100) * 20);
  const confirmationScore = totalSessions === 0 ? 0 : round1((confirmedSessions / totalSessions) * 10);
  const skillsScore = round1((Math.min(distinctSkills.length, FORM5_MIN_DISTINCT_SKILLS) / FORM5_MIN_DISTINCT_SKILLS) * 10);
  const readinessScore = Math.min(
    100,
    Math.round(hoursScore + attendanceScore + trustScorePart + confirmationScore + skillsScore),
  );

  const blockers: string[] = [];
  if (!enrolmentId) blockers.push("noEnrolment");
  const prescribedTheory = entry?.prescribedTheoryHours ?? null;
  const prescribedPractical = entry?.prescribedPracticalHours ?? null;
  if (prescribedTheory === null || prescribedPractical === null) {
    blockers.push("noSyllabusHours");
  } else {
    if (completedTheoryHours < prescribedTheory) blockers.push("theoryHoursIncomplete");
    if (completedPracticalHours < prescribedPractical) blockers.push("practicalHoursIncomplete");
  }
  if (attendancePct === null) blockers.push("attendanceNotRecorded");
  else if (attendancePct < FORM5_ATTENDANCE_THRESHOLD_PCT) blockers.push("attendanceBelow85");
  if (disputedSessions > 0) blockers.push("disputedSessions");

  const warnings: string[] = [];
  if (avgTrustScore !== null && avgTrustScore < FORM5_MIN_AVG_TRUST_WARNING) warnings.push("avgTrustBelow70");
  if (unconfirmedSessions > 0) warnings.push("unconfirmedSessions");
  if (missingFields.length > 0) warnings.push("missingFields");

  const certificates = await repos.form5Certificates.listByStudent(student.id);
  const issuedCertificate =
    certificates.find((c) => c.status === "ISSUED" && (enrolmentId === null || c.enrolmentId === enrolmentId)) ?? null;
  const signOff =
    certificates.find((c) => c.status === "SIGNED_OFF" && (enrolmentId === null || c.enrolmentId === enrolmentId)) ?? null;
  if (issuedCertificate) blockers.push("alreadyIssued");

  const readiness: Form5Readiness = {
    studentId: student.id,
    studentName: student.name,
    branchId: student.branchId,
    enrolmentId,
    courseId,
    courseName: entry?.courseName ?? null,
    prescribedTheoryHours: entry?.prescribedTheoryHours ?? null,
    prescribedPracticalHours: entry?.prescribedPracticalHours ?? null,
    completedTheoryHours,
    completedPracticalHours,
    completedSimulatorHours,
    completedLessons,
    presentCount,
    absentCount,
    attendancePct,
    totalGpsKm,
    avgTrustScore,
    minTrustScore: minTrust,
    confirmedSessions,
    disputedSessions,
    unconfirmedSessions,
    totalSessions,
    distinctSkills,
    missingFields,
    syllabusComplete,
    readinessScore,
    blockers,
    warnings,
    readyToSignOff: blockers.length === 0,
    readyToIssue: blockers.length === 0 && signOff !== null,
    signOff,
    issuedCertificate,
  };
  return readiness;
}

/** Certificate number: F5-<year>-<6 random hex>. Uniqueness is enforced by the DB. */
export function newCertificateNo(): string {
  return `F5-${new Date().getUTCFullYear()}-${randomBytes(3).toString("hex").toUpperCase()}`;
}

export async function signOffForm5(
  repos: Repositories,
  student: StudentRecord,
  instructorId: string,
  notes?: string | null,
): Promise<Form5CertificateRecord> {
  const readiness = await buildReadiness(repos, student);
  if (!readiness.enrolmentId || !readiness.courseId) {
    throw new Form5GateError(409, "Student has no enrolment to sign off", readiness.blockers);
  }
  if (readiness.issuedCertificate) {
    throw new Form5GateError(409, "Form 5 already issued for this enrolment", readiness.blockers);
  }
  if (readiness.signOff) {
    throw new Form5GateError(409, "Form 5 already signed off for this enrolment; issue or revoke it first", readiness.blockers);
  }
  if (!readiness.readyToSignOff) {
    throw new Form5GateError(
      409,
      `Student is not ready for Form 5 sign-off: ${readiness.blockers.join(", ")}`,
      readiness.blockers,
    );
  }
  return repos.form5Certificates.createSignOff({
    studentId: student.id,
    enrolmentId: readiness.enrolmentId,
    courseId: readiness.courseId,
    branchId: student.branchId,
    signedOffByInstructorId: instructorId,
    signOffNotes: notes ?? null,
    evidence: evidenceSnapshot(readiness),
  });
}

export async function issueForm5(
  repos: Repositories,
  student: StudentRecord,
  issuedByUserId: string,
): Promise<Form5CertificateRecord> {
  const readiness = await buildReadiness(repos, student);
  if (readiness.issuedCertificate) {
    throw new Form5GateError(409, "Form 5 already issued for this enrolment", readiness.blockers);
  }
  const signOff = readiness.signOff;
  if (!signOff) {
    throw new Form5GateError(409, "Form 5 requires an instructor sign-off before issuance", readiness.blockers);
  }
  // Re-validate at issuance: lessons completed after sign-off cannot
  // lower eligibility, and a new dispute blocks issuance.
  const gateBlockers = readiness.blockers.filter((b) => b !== "alreadyIssued");
  if (gateBlockers.length > 0) {
    throw new Form5GateError(
      409,
      `Student is no longer eligible for Form 5 issuance: ${gateBlockers.join(", ")}`,
      gateBlockers,
    );
  }
  const issued = await repos.form5Certificates.issue(signOff.id, {
    certificateNo: newCertificateNo(),
    issuedByUserId,
    evidence: evidenceSnapshot(readiness),
  });
  if (!issued) throw new Form5GateError(404, "Form 5 certificate not found");
  return issued;
}

export async function revokeForm5(
  repos: Repositories,
  cert: Form5CertificateRecord,
  revokedByUserId: string,
  reason: string,
): Promise<Form5CertificateRecord> {
  if (cert.status !== "ISSUED") {
    throw new Form5GateError(409, `Only an issued Form 5 can be revoked; current status is ${cert.status}`);
  }
  const revoked = await repos.form5Certificates.revoke(cert.id, { revokedByUserId, reason });
  if (!revoked) throw new Form5GateError(404, "Form 5 certificate not found");
  return revoked;
}

// --- Printable HTML (print to PDF from the browser) -----------------------

function esc(value: string | null | undefined): string {
  return (value ?? "Not recorded")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function num(value: number | null | undefined): string {
  return value === null || value === undefined ? "Not recorded" : String(value);
}

const PRINT_CSS = `
  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#111827;margin:24px;font-size:12px}
  h1{font-size:18px;margin:0 0 4px} h2{font-size:14px;margin:20px 0 8px}
  .meta{color:#64748b;margin-bottom:12px} .warn{color:#92400e}
  table{width:100%;border-collapse:collapse} th,td{border:1px solid #cbd5e1;padding:6px 8px;text-align:left;vertical-align:top}
  th{background:#f1f5f9;font-size:11px;text-transform:uppercase}
  @media print{body{margin:8px} .noprint{display:none}}
`;

export function renderForm5Html(
  cert: Form5CertificateRecord,
  student: StudentRecord,
  branch: BranchRecord,
  readiness: Form5Readiness,
): string {
  const e = cert.evidence;
  const rows = [
    ["Certificate no.", cert.certificateNo ?? "Not issued"],
    ["Status", cert.status],
    ["Student", student.name],
    ["Learner licence", student.learnerLicenceNo ?? "Not recorded"],
    ["Course", e.courseName ?? "Not recorded"],
    ["Enrolled", readiness.enrolmentId ?? "Not recorded"],
    ["Theory hours", `${e.completedTheoryHours} / ${num(e.prescribedTheoryHours)}`],
    ["Practical hours", `${e.completedPracticalHours} / ${num(e.prescribedPracticalHours)}`],
    ["Simulator hours", String(e.completedSimulatorHours)],
    ["Attendance", e.attendancePct === null ? "Not recorded" : `${e.attendancePct}% (${e.presentCount} present, ${e.absentCount} absent)`],
    ["GPS distance", `${e.totalGpsKm} km over ${e.completedLessons} lessons`],
    ["Average trust score", num(e.avgTrustScore)],
    ["Sessions confirmed", `${e.confirmedSessions} of ${e.totalSessions}`],
    ["Skills covered", e.distinctSkills.length ? e.distinctSkills.join(", ") : "None recorded"],
    ["Signed off", `${esc(cert.signedOffAt)} by instructor ${esc(cert.signedOffByInstructorId)}${cert.signOffNotes ? ` — ${esc(cert.signOffNotes)}` : ""}`],
    ["Issued", cert.issuedAt ? `${esc(cert.issuedAt)} by ${esc(cert.issuedByUserId)}` : "Not issued"],
  ];
  const body = rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join("");
  const revoked =
    cert.status === "REVOKED"
      ? `<p class="warn">REVOKED ${esc(cert.revokedAt)} — ${esc(cert.revokeReason)}</p>`
      : "";
  return `<!doctype html><html><head><meta charset="utf-8"><title>Form 5 — ${esc(student.name)}</title><style>${PRINT_CSS}</style></head><body>
  <h1>Form 5 — Certificate of Completion of Training (CMVR Rule 27)</h1>
  <div class="meta">${esc(branch.name)} · ${esc(branch.city)} · School licence: ${esc(branch.schoolLicenceNo)} (${esc(branch.schoolLicenceIssuingAuthority)})<br>
  Evidence snapshot captured ${esc(e.capturedAt)}. This certificate records training evidenced by MDS lesson and GPS records; it does not exempt the holder from the RTO driving test and is not a licence.</div>
  ${revoked}
  <button class="noprint" onclick="window.print()">Print / Save as PDF</button>
  <table><tbody>${body}</tbody></table>
  <p class="meta">Readiness score at issuance: ${readiness.readinessScore}/100. Missing fields at issuance: ${e.missingFields.length ? esc(e.missingFields.join(", ")) : "none"}.</p>
  </body></html>`;
}
