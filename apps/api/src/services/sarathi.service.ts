import {
  LL_EXPIRY_WARNING_DAYS,
  LL_TEST_WAIT_DAYS,
  LL_VALIDITY_DAYS,
  SARATHI_DOCUMENT_CHECKLIST,
  SARATHI_DOCUMENT_LABELS,
  addDaysIso,
  daysBetweenIso,
  sarathiLinks,
  type FeePurpose,
  type SarathiApplicationKind,
  type SarathiDocumentType,
} from "@mds/shared";
import type {
  AuditLogRecord,
  BranchRecord,
  FeeReceiptRecord,
  Form5CertificateRecord,
  Repositories,
  SarathiApplicationRecord,
  SarathiDocumentRecord,
  StudentRecord,
} from "../repositories/types";
import {
  buildForm14,
  buildForm15,
  renderForm14Csv,
  renderForm15Csv,
  type Form14Document,
  type Form15Document,
} from "./rto-forms.service";

/**
 * Stage 10 — Sarathi workflow + RTO export pack.
 *
 * Rules:
 * - Sarathi links are static deep links to the public portal. The app never
 *   fetches them, never scrapes Sarathi, never books slots, and never stores
 *   Sarathi credentials. Application numbers are stored only with consent
 *   (enforced at the route layer; see routes/sarathi.ts).
 * - Reminders are computed deterministically from recorded data (LL dates,
 *   licence stages, checklist, fee receipts) as of a given date, so the
 *   date rules are testable without a clock or a cron job.
 * - The export pack is read-only assembly of Stages 7–9 evidence plus
 *   Sarathi records and the audit log. Missing values are null /
 *   "Not recorded", never defaulted.
 */

export type ReminderStatus = "UPCOMING" | "DUE" | "OVERDUE";
export type ReminderType =
  | "LL_TEST_ELIGIBLE"
  | "LL_EXPIRING"
  | "LL_EXPIRED"
  | "RETEST_DUE"
  | "DOC_MISSING"
  | "FEE_RECEIPT_MISSING";

export interface SarathiReminder {
  key: string;
  studentId: string;
  studentName: string;
  type: ReminderType;
  title: string;
  detail: string;
  /** YYYY-MM-DD when the rule has a date; null for checklist reminders. */
  dueDate: string | null;
  status: ReminderStatus;
}

export interface SarathiChecklistItem {
  type: SarathiDocumentType;
  label: string;
  required: boolean;
  status: "NOT_RECORDED" | SarathiDocumentRecord["status"];
  documentId: string | null;
}

export interface SarathiWorkflow {
  student: StudentRecord;
  links: Record<string, string>;
  applications: SarathiApplicationRecord[];
  documents: SarathiDocumentRecord[];
  checklist: SarathiChecklistItem[];
  feeReceipts: FeeReceiptRecord[];
  reminders: SarathiReminder[];
}

const PAGE_SIZE = 500;

function dateOnly(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

function hasStage(stages: Array<{ stage: string; occurredAt: string }>, type: string, afterIso?: string): boolean {
  return stages.some((s) => s.stage === type && (!afterIso || Date.parse(s.occurredAt) > Date.parse(afterIso)));
}

/** Current licence workflow kind: DL once an LL is issued, otherwise LL. */
function currentKind(student: StudentRecord, stages: Array<{ stage: string }>): SarathiApplicationKind {
  if (student.learnerLicenceNo || stages.some((s) => s.stage === "LL_ISSUED" || s.stage === "LL_APPLIED")) return "DL";
  return "LL";
}

function feePurposeForKind(kind: SarathiApplicationKind): FeePurpose {
  return kind === "LL" ? "LL_FEE" : "DL_FEE";
}

/**
 * Computes Sarathi reminders for one student as of `asOfIso` (defaults to
 * now). Pure function of recorded data — no external calls, no clock
 * beyond the supplied date.
 */
export async function computeReminders(
  repos: Repositories,
  student: StudentRecord,
  asOfIso: string = new Date().toISOString(),
): Promise<SarathiReminder[]> {
  const asOf = dateOnly(asOfIso);
  const stages = await repos.licenceStages.listByStudent(student.id);
  const documents = await repos.sarathiDocuments.listByStudent(student.id);
  const receipts = await repos.feeReceipts.listByStudent(student.id);
  const applications = await repos.sarathiApplications.listByStudent(student.id);
  const kind = currentKind(student, stages);
  const reminders: SarathiReminder[] = [];
  const dlIssued = hasStage(stages, "DL_ISSUED");
  const testBooked = hasStage(stages, "TEST_BOOKED");

  // --- LL → DL test eligibility: 30 days after LL issue ------------------
  const llIssuedAt = student.learnerLicenceIssuedAt;
  if (llIssuedAt && !dlIssued && !testBooked) {
    const eligibleDate = addDaysIso(dateOnly(llIssuedAt), LL_TEST_WAIT_DAYS);
    const daysTo = daysBetweenIso(asOf, eligibleDate);
    if (daysTo <= 0) {
      reminders.push({
        key: `ll-test-eligible:${student.id}`,
        studentId: student.id,
        studentName: student.name,
        type: "LL_TEST_ELIGIBLE",
        title: "Eligible for the driving test",
        detail: `Learner licence issued ${dateOnly(llIssuedAt)}; the 30-day wait ended ${eligibleDate}. Book the DL test on Sarathi.`,
        dueDate: eligibleDate,
        status: "DUE",
      });
    } else if (daysTo <= 7) {
      reminders.push({
        key: `ll-test-eligible:${student.id}`,
        studentId: student.id,
        studentName: student.name,
        type: "LL_TEST_ELIGIBLE",
        title: "Driving test eligibility approaching",
        detail: `Learner licence issued ${dateOnly(llIssuedAt)}; eligible for the driving test from ${eligibleDate} (${daysTo} days away).`,
        dueDate: eligibleDate,
        status: "UPCOMING",
      });
    }
  }

  // --- LL expiry: 180-day validity, warn 14 days before ------------------
  if (llIssuedAt && !dlIssued) {
    const expiry = student.learnerLicenceExpiry
      ? dateOnly(student.learnerLicenceExpiry)
      : addDaysIso(dateOnly(llIssuedAt), LL_VALIDITY_DAYS);
    const daysToExpiry = daysBetweenIso(asOf, expiry);
    if (daysToExpiry < 0) {
      reminders.push({
        key: `ll-expired:${student.id}`,
        studentId: student.id,
        studentName: student.name,
        type: "LL_EXPIRED",
        title: "Learner licence expired",
        detail: `Learner licence expired ${expiry}. The student needs a fresh LL (or a renewal, if the RTO allows it) before a DL test can be booked.`,
        dueDate: expiry,
        status: "OVERDUE",
      });
    } else if (daysToExpiry <= LL_EXPIRY_WARNING_DAYS) {
      reminders.push({
        key: `ll-expiring:${student.id}`,
        studentId: student.id,
        studentName: student.name,
        type: "LL_EXPIRING",
        title: "Learner licence expiring soon",
        detail: `Learner licence expires ${expiry} (${daysToExpiry} days left). Complete the DL test before expiry or the LL lapses.`,
        dueDate: expiry,
        status: "DUE",
      });
    }
  }

  // --- Retest: RETEST_REQUIRED with no later TEST_BOOKED ------------------
  const retests = stages.filter((s) => s.stage === "RETEST_REQUIRED").sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt));
  const latestRetest = retests[0];
  if (latestRetest && !hasStage(stages, "TEST_BOOKED", latestRetest.occurredAt) && !dlIssued) {
    reminders.push({
      key: `retest-due:${student.id}`,
      studentId: student.id,
      studentName: student.name,
      type: "RETEST_DUE",
      title: "Retest needs booking",
      detail: `Retest required since ${dateOnly(latestRetest.occurredAt)}. Book a new test slot on Sarathi.`,
      dueDate: dateOnly(latestRetest.occurredAt),
      status: "DUE",
    });
  }

  // --- Missing documents / fee receipt for the current stage -------------
  const checklist = SARATHI_DOCUMENT_CHECKLIST[kind];
  const verified = new Set(documents.filter((d) => d.status === "VERIFIED").map((d) => d.type));
  const missingRequired = checklist.filter((c) => c.required && !verified.has(c.type));
  const stageApplied =
    applications.some((a) => a.kind === kind) ||
    hasStage(stages, kind === "LL" ? "LL_APPLIED" : "TEST_BOOKED");
  if (missingRequired.length > 0) {
    reminders.push({
      key: `doc-missing:${student.id}:${kind}`,
      studentId: student.id,
      studentName: student.name,
      type: "DOC_MISSING",
      title: `Missing ${kind === "LL" ? "learner licence" : "driving licence"} documents`,
      detail: `Still needed: ${missingRequired.map((c) => c.type).join(", ")}.`,
      dueDate: null,
      status: stageApplied ? "DUE" : "UPCOMING",
    });
  }
  const purpose = feePurposeForKind(kind);
  if (!receipts.some((r) => r.paymentFor === purpose)) {
    reminders.push({
      key: `fee-receipt-missing:${student.id}:${kind}`,
      studentId: student.id,
      studentName: student.name,
      type: "FEE_RECEIPT_MISSING",
      title: `Missing ${kind === "LL" ? "learner licence" : "driving licence"} fee receipt`,
      detail: `No ${purpose} receipt recorded for this student yet. Record the Sarathi fee receipt when it is paid.`,
      dueDate: null,
      status: stageApplied ? "DUE" : "UPCOMING",
    });
  }

  return reminders;
}

/** Full Sarathi workflow state for one student, including checklist + reminders. */
export async function buildSarathiWorkflow(
  repos: Repositories,
  student: StudentRecord,
  asOfIso?: string,
): Promise<SarathiWorkflow> {
  const stages = await repos.licenceStages.listByStudent(student.id);
  const kind = currentKind(student, stages);
  const [applications, documents, feeReceipts, reminders] = await Promise.all([
    repos.sarathiApplications.listByStudent(student.id),
    repos.sarathiDocuments.listByStudent(student.id),
    repos.feeReceipts.listByStudent(student.id),
    computeReminders(repos, student, asOfIso),
  ]);
  const byType = new Map(documents.map((d) => [d.type, d]));
  const checklist: SarathiChecklistItem[] = SARATHI_DOCUMENT_CHECKLIST[kind].map((c) => {
    const doc = byType.get(c.type);
    return {
      type: c.type,
      label: SARATHI_DOCUMENT_LABELS[c.type],
      required: c.required,
      status: doc ? doc.status : "NOT_RECORDED",
      documentId: doc ? doc.id : null,
    };
  });
  const latestApplication = applications.filter((a) => a.kind === kind).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
  return {
    student,
    links: sarathiLinks(latestApplication?.applicationNo ?? null),
    applications,
    documents,
    checklist,
    feeReceipts,
    reminders,
  };
}

// --- RTO export pack ---------------------------------------------------------

export interface GpsEvidenceEntry {
  sessionId: string;
  lessonId: string;
  studentId: string;
  studentName: string;
  instructorName: string;
  vehicleRegistrationNo: string;
  startedAt: string;
  endedAt: string | null;
  gpsDistanceKm: number | null;
  odometerDistanceKm: number | null;
  trustScore: number | null;
  gpsPoints: number;
  studentCheckedIn: boolean;
  studentConfirmed: boolean;
  disputed: boolean;
  exceptions: string[];
}

export interface RtoExportPack {
  pack: "RTO_EXPORT_PACK";
  generatedAt: string;
  branch: BranchRecord;
  from: string | null;
  to: string | null;
  form14: Form14Document;
  form15: Form15Document;
  form5Certificates: Form5CertificateRecord[];
  gpsEvidence: GpsEvidenceEntry[];
  sarathi: {
    applications: SarathiApplicationRecord[];
    documents: SarathiDocumentRecord[];
    feeReceipts: FeeReceiptRecord[];
  };
  reminders: SarathiReminder[];
  auditLog: AuditLogRecord[];
  disclaimer: string;
}

const PACK_DISCLAIMER =
  "Generated from MDS records. This pack is an RTO-audit-ready evidence bundle, not an RTO submission: Forms 14/15/5 are generated from recorded lesson, GPS and check-in data, and Sarathi application numbers are references for the public portal, not live Sarathi data.";

/** Assembles the full RTO export pack for a branch (optionally a period). */
export async function buildExportPack(
  repos: Repositories,
  branch: BranchRecord,
  from?: string,
  to?: string,
): Promise<RtoExportPack> {
  const [form14, form15, certs, applications, documents, receipts] = await Promise.all([
    buildForm14(repos, branch),
    buildForm15(repos, branch, { from, to }),
    repos.form5Certificates.listByBranch(branch.id),
    repos.sarathiApplications.listByBranch(branch.id),
    repos.sarathiDocuments.listByBranch(branch.id),
    repos.feeReceipts.listByBranch(branch.id),
  ]);

  // GPS evidence: one entry per lesson session in the period, with the
  // raw point count (not the points themselves) so the pack stays small.
  const lessonsPage = await repos.lessons.list({ page: 1, pageSize: PAGE_SIZE, branchId: branch.id, from, to });
  const gpsEvidence: GpsEvidenceEntry[] = [];
  const studentNames = new Map(form14.entries.map((e) => [e.studentId, e.studentName]));
  for (const lesson of lessonsPage.data) {
    const session = await repos.lessonSessions.getByLessonId(lesson.id);
    if (!session) continue;
    const instructor = await repos.instructors.getById(lesson.instructorId);
    const vehicle = await repos.vehicles.getById(lesson.vehicleId);
    const points = await repos.lessonSessions.countGpsPoints(session.id);
    const odometerDistanceKm =
      session.odometerStartKm != null && session.odometerEndKm != null
        ? Math.round((session.odometerEndKm - session.odometerStartKm) * 100) / 100
        : null;
    gpsEvidence.push({
      sessionId: session.id,
      lessonId: lesson.id,
      studentId: lesson.studentId,
      studentName: studentNames.get(lesson.studentId) ?? "Unknown student",
      instructorName: instructor?.name ?? "Unknown instructor",
      vehicleRegistrationNo: vehicle?.registrationNo ?? "Unknown vehicle",
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      gpsDistanceKm: session.gpsDistanceKm,
      odometerDistanceKm,
      trustScore: session.trustScore,
      gpsPoints: points,
      studentCheckedIn: session.studentCheckedIn,
      studentConfirmed: session.studentConfirmed,
      disputed: session.studentDisputedAt !== null,
      exceptions: session.exceptions,
    });
  }
  gpsEvidence.sort((a, b) => a.startedAt.localeCompare(b.startedAt));

  // Reminders for every student at the branch, as of now.
  const studentsPage = await repos.students.list({ page: 1, pageSize: PAGE_SIZE, branchId: branch.id });
  const reminders: SarathiReminder[] = [];
  for (const student of studentsPage.data) {
    reminders.push(...(await computeReminders(repos, student)));
  }

  // Audit trail relevant to this branch: branch-level entries, entries
  // about its students/certificates, and Form 14/15/5 generation events.
  const allLogs = await repos.auditLogs.list(500);
  const studentIds = new Set(studentsPage.data.map((s) => s.id));
  const certIds = new Set(certs.map((c) => c.id));
  const auditLog = allLogs.filter((log) => {
    if (log.entityType === "Branch" && log.entityId === branch.id) return true;
    if (log.entityId && (studentIds.has(log.entityId) || certIds.has(log.entityId))) return true;
    const metaStudent = (log.metadata as Record<string, unknown> | null)?.studentId;
    return typeof metaStudent === "string" && studentIds.has(metaStudent);
  });

  return {
    pack: "RTO_EXPORT_PACK",
    generatedAt: new Date().toISOString(),
    branch,
    from: from ?? null,
    to: to ?? null,
    form14,
    form15,
    form5Certificates: certs,
    gpsEvidence,
    sarathi: { applications, documents, feeReceipts: receipts },
    reminders,
    auditLog,
    disclaimer: PACK_DISCLAIMER,
  };
}

// --- Pack rendering ----------------------------------------------------------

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

export function renderExportPackHtml(pack: RtoExportPack): string {
  const f14Rows = pack.form14.entries
    .map(
      (e) => `<tr><td>${esc(e.studentName)}</td><td>${esc(e.learnerLicenceNo)}</td><td>${esc(e.courseName)}</td>
      <td>${num(e.completedTheoryHours)} / ${num(e.prescribedTheoryHours)} h</td>
      <td>${num(e.completedPracticalHours)} / ${num(e.prescribedPracticalHours)} h</td>
      <td>${e.completedLessons}</td><td>${num(e.totalGpsKm)} km</td>
      <td>${e.syllabusComplete ? "Complete" : "Incomplete"}</td></tr>`,
    )
    .join("");
  const f15Rows = pack.form15.entries
    .map(
      (e) => `<tr><td>${esc(e.date)}</td><td>${esc(e.studentName)}</td><td>${esc(e.instructorName)}</td>
      <td>${esc(e.vehicleRegistrationNo)}</td><td>${esc(e.lessonKind)}</td>
      <td>${num(e.durationMinutes)} min</td><td>${num(e.gpsDistanceKm)} km</td>
      <td>${num(e.odometerDistanceKm)} km</td><td>${num(e.trustScore)}</td><td>${esc(e.status)}</td></tr>`,
    )
    .join("");
  const f5Rows = pack.form5Certificates
    .map(
      (c) => `<tr><td>${esc(c.certificateNo)}</td><td>${esc(c.studentId)}</td><td>${esc(c.status)}</td>
      <td>${esc(c.signedOffAt)}</td><td>${esc(c.issuedAt)}</td></tr>`,
    )
    .join("");
  const gpsRows = pack.gpsEvidence
    .map(
      (g) => `<tr><td>${esc(g.startedAt)}</td><td>${esc(g.studentName)}</td><td>${esc(g.instructorName)}</td>
      <td>${esc(g.vehicleRegistrationNo)}</td><td>${num(g.gpsDistanceKm)} km</td><td>${num(g.odometerDistanceKm)} km</td>
      <td>${g.gpsPoints}</td><td>${num(g.trustScore)}</td>
      <td>${g.studentCheckedIn ? "Yes" : "No"} / ${g.studentConfirmed ? "Yes" : "No"}${g.disputed ? " / DISPUTED" : ""}</td></tr>`,
    )
    .join("");
  const reminderRows = pack.reminders
    .map(
      (r) => `<tr><td>${esc(r.studentName)}</td><td>${esc(r.type)}</td><td>${esc(r.title)}</td>
      <td>${esc(r.dueDate)}</td><td>${esc(r.status)}</td></tr>`,
    )
    .join("");
  const auditRows = pack.auditLog
    .map(
      (a) => `<tr><td>${esc(a.createdAt)}</td><td>${esc(a.action)}</td><td>${esc(a.entityType)}</td><td>${esc(a.entityId)}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>RTO export pack — ${esc(pack.branch.name)}</title><style>${PRINT_CSS}</style></head><body>
  <h1>RTO export pack — ${esc(pack.branch.name)}</h1>
  <div class="meta">${esc(pack.branch.city)} · School licence: ${esc(pack.branch.schoolLicenceNo)} (${esc(pack.branch.schoolLicenceIssuingAuthority)})<br>
  Generated ${esc(pack.generatedAt)}${pack.from ? ` · Period: ${esc(pack.from)} to ${esc(pack.to)}` : ""}<br>${esc(pack.disclaimer)}</div>
  <button class="noprint" onclick="window.print()">Print / Save as PDF</button>
  <h2>Form 14 — Register of students (${pack.form14.entries.length})</h2>
  <table><thead><tr><th>Student</th><th>Learner licence</th><th>Course</th><th>Theory h</th><th>Practical h</th><th>Lessons</th><th>GPS km</th><th>Syllabus</th></tr></thead><tbody>${f14Rows || `<tr><td colspan="8">No students registered at this branch.</td></tr>`}</tbody></table>
  <h2>Form 15 — Daily driving log (${pack.form15.entries.length})</h2>
  <table><thead><tr><th>Date</th><th>Student</th><th>Instructor</th><th>Vehicle</th><th>Kind</th><th>Duration</th><th>GPS km</th><th>Odometer km</th><th>Trust</th><th>Status</th></tr></thead><tbody>${f15Rows || `<tr><td colspan="10">No lessons in this period.</td></tr>`}</tbody></table>
  <h2>Form 5 certificates (${pack.form5Certificates.length})</h2>
  <table><thead><tr><th>Certificate no.</th><th>Student id</th><th>Status</th><th>Signed off</th><th>Issued</th></tr></thead><tbody>${f5Rows || `<tr><td colspan="5">No Form 5 certificates at this branch.</td></tr>`}</tbody></table>
  <h2>GPS evidence (${pack.gpsEvidence.length} sessions)</h2>
  <table><thead><tr><th>Started</th><th>Student</th><th>Instructor</th><th>Vehicle</th><th>GPS km</th><th>Odometer km</th><th>GPS points</th><th>Trust</th><th>Check-in / Confirmed</th></tr></thead><tbody>${gpsRows || `<tr><td colspan="9">No GPS sessions in this period.</td></tr>`}</tbody></table>
  <h2>Sarathi reminders (${pack.reminders.length})</h2>
  <table><thead><tr><th>Student</th><th>Type</th><th>Title</th><th>Due</th><th>Status</th></tr></thead><tbody>${reminderRows || `<tr><td colspan="5">No reminders.</td></tr>`}</tbody></table>
  <h2>Audit log (${pack.auditLog.length} entries)</h2>
  <table><thead><tr><th>When</th><th>Action</th><th>Entity</th><th>Entity id</th></tr></thead><tbody>${auditRows || `<tr><td colspan="4">No audit entries for this branch.</td></tr>`}</tbody></table>
  </body></html>`;
}

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function csvSection(title: string, header: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  return [`# SECTION: ${title}`, header.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");
}

/**
 * Multi-section CSV: each section starts with a `# SECTION: <name>` line
 * followed by its own header row. Consumers split on the section markers.
 */
export function renderExportPackCsv(pack: RtoExportPack): string {
  const sections = [
    csvSection("PACK", ["generated_at", "branch", "branch_id", "from", "to"], [
      [pack.generatedAt, pack.branch.name, pack.branch.id, pack.from, pack.to],
    ]),
    `# SECTION: FORM_14\n${renderForm14Csv(pack.form14)}`,
    `# SECTION: FORM_15\n${renderForm15Csv(pack.form15)}`,
    csvSection(
      "FORM_5",
      ["certificate_no", "student_id", "enrolment_id", "status", "signed_off_at", "issued_at", "revoked_at"],
      pack.form5Certificates.map((c) => [c.certificateNo, c.studentId, c.enrolmentId, c.status, c.signedOffAt, c.issuedAt, c.revokedAt]),
    ),
    csvSection(
      "GPS_EVIDENCE",
      ["session_id", "lesson_id", "student", "instructor", "vehicle", "started_at", "ended_at", "gps_km", "odometer_km", "gps_points", "trust_score", "checked_in", "confirmed", "disputed", "exceptions"],
      pack.gpsEvidence.map((g) => [g.sessionId, g.lessonId, g.studentName, g.instructorName, g.vehicleRegistrationNo, g.startedAt, g.endedAt, g.gpsDistanceKm, g.odometerDistanceKm, g.gpsPoints, g.trustScore, g.studentCheckedIn, g.studentConfirmed, g.disputed, g.exceptions.join("; ")]),
    ),
    csvSection(
      "SARATHI_APPLICATIONS",
      ["student_id", "kind", "application_no", "status", "consent_given_at"],
      pack.sarathi.applications.map((a) => [a.studentId, a.kind, a.applicationNo, a.status, a.consentGivenAt]),
    ),
    csvSection(
      "FEE_RECEIPTS",
      ["student_id", "receipt_no", "amount_paise", "paid_at", "payment_for", "payment_method"],
      pack.sarathi.feeReceipts.map((r) => [r.studentId, r.receiptNo, r.amountPaise, r.paidAt, r.paymentFor, r.paymentMethod]),
    ),
    csvSection(
      "REMINDERS",
      ["student_id", "student", "type", "title", "due_date", "status"],
      pack.reminders.map((r) => [r.studentId, r.studentName, r.type, r.title, r.dueDate, r.status]),
    ),
    csvSection(
      "AUDIT_LOG",
      ["created_at", "action", "entity_type", "entity_id"],
      pack.auditLog.map((a) => [a.createdAt, a.action, a.entityType, a.entityId]),
    ),
  ].filter((s) => s.length > 0);
  return `${sections.join("\n")}\n`;
}
