import { STUDENT_RTO_FIELDS, missingFields } from "@mds/shared";
import type {
  BranchRecord,
  CourseRecord,
  EnrolmentRecord,
  InstructorRecord,
  LessonRecord,
  LessonSessionRecord,
  Repositories,
  StudentRecord,
  VehicleRecord,
} from "../repositories/types";

/**
 * Stage 8 — Form 14 student register (CMVR Rule 27) and Form 15 daily
 * driving log. Read-only generation from lessons, GPS sessions, check-ins,
 * enrolments, and instructor/vehicle records.
 *
 * Rules:
 * - Only COMPLETED lessons with a session count as evidenced training
 *   hours/km. Scheduled or cancelled lessons are never counted as done.
 * - A missing value is reported as null / "Not recorded", never defaulted.
 * - Historical GPS evidence is never edited here; this module only reads.
 * - Durations come from the session when present, otherwise from the
 *   scheduled lesson window, and the source is recorded on each row.
 */

export interface Form14Entry {
  studentId: string;
  studentName: string;
  phone: string | null;
  address: string | null;
  learnerLicenceNo: string | null;
  learnerLicenceIssuedAt: string | null;
  learnerLicenceExpiry: string | null;
  drivingLicenceNo: string | null;
  enrolmentId: string | null;
  courseId: string | null;
  courseName: string | null;
  enrolledAt: string | null;
  completedAt: string | null;
  prescribedTheoryHours: number | null;
  prescribedPracticalHours: number | null;
  completedTheoryHours: number;
  completedPracticalHours: number;
  completedSimulatorHours: number;
  completedLessons: number;
  presentCount: number;
  absentCount: number;
  totalGpsKm: number;
  licenceStages: Array<{ stage: string; occurredAt: string; referenceNo: string | null }>;
  missingFields: string[];
  syllabusComplete: boolean;
}

export interface Form14Document {
  form: "FORM_14";
  generatedAt: string;
  branch: BranchRecord;
  entries: Form14Entry[];
}

export interface Form15Entry {
  date: string;
  lessonId: string;
  studentId: string;
  studentName: string;
  instructorId: string;
  instructorName: string;
  instructorLicenceNo: string | null;
  vehicleId: string;
  vehicleRegistrationNo: string;
  vehicleLabel: string;
  vehicleClass: string | null;
  dualControl: boolean;
  lessonKind: string | null;
  attendanceStatus: string | null;
  scheduledStart: string;
  scheduledEnd: string;
  actualStart: string | null;
  actualEnd: string | null;
  durationMinutes: number | null;
  durationSource: "SESSION" | "SCHEDULED" | null;
  plannedKm: number | null;
  gpsDistanceKm: number | null;
  odometerDistanceKm: number | null;
  skills: string[];
  studentCheckedIn: boolean | null;
  studentConfirmed: boolean | null;
  trustScore: number | null;
  exceptions: string[];
  status: string;
}

export interface Form15Document {
  form: "FORM_15";
  generatedAt: string;
  branch: BranchRecord;
  from: string | null;
  to: string | null;
  entries: Form15Entry[];
}

const PAGE_SIZE = 500;

function minutesBetween(startIso: string, endIso: string): number {
  return Math.max(0, Math.round((Date.parse(endIso) - Date.parse(startIso)) / 60_000));
}

function dateOf(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function buildForm14(repos: Repositories, branch: BranchRecord, onlyStudentId?: string): Promise<Form14Document> {
  const studentsPage = await repos.students.list({ page: 1, pageSize: PAGE_SIZE, branchId: branch.id });
  const students = studentsPage.data.filter((s) => !onlyStudentId || s.id === onlyStudentId);

  const entries: Form14Entry[] = [];
  for (const student of students) {
    const enrolmentsPage = await repos.enrolments.list({ page: 1, pageSize: PAGE_SIZE, studentId: student.id });
    const enrolment: EnrolmentRecord | undefined = enrolmentsPage.data[0];
    const course: CourseRecord | null = enrolment ? await repos.courses.getById(enrolment.courseId) : null;
    const stages = await repos.licenceStages.listByStudent(student.id);
    const lessonsPage = await repos.lessons.list({
      page: 1,
      pageSize: PAGE_SIZE,
      branchId: branch.id,
      studentId: student.id,
      status: "COMPLETED",
    });
    const lessons = lessonsPage.data;

    let theoryMinutes = 0;
    let practicalMinutes = 0;
    let simulatorMinutes = 0;
    let totalGpsKm = 0;
    for (const lesson of lessons) {
      const session = await repos.lessonSessions.getByLessonId(lesson.id);
      const minutes =
        session?.durationSeconds != null
          ? Math.round(session.durationSeconds / 60)
          : minutesBetween(lesson.startsAt, lesson.endsAt);
      if (lesson.lessonKind === "THEORY") theoryMinutes += minutes;
      else if (lesson.lessonKind === "SIMULATOR") simulatorMinutes += minutes;
      else practicalMinutes += minutes;
      if (session?.gpsDistanceKm != null) totalGpsKm += session.gpsDistanceKm;
    }

    const theoryHours = round2(theoryMinutes / 60);
    const practicalHours = round2(practicalMinutes / 60);
    const simulatorHours = round2(simulatorMinutes / 60);
    const missing = missingFields(student, STUDENT_RTO_FIELDS);
    if (course && (course.theoryHours === null || course.practicalHours === null)) missing.push("courseSyllabusHours");

    const syllabusComplete =
      course !== null &&
      course.theoryHours !== null &&
      course.practicalHours !== null &&
      theoryHours >= course.theoryHours &&
      practicalHours >= course.practicalHours;

    entries.push({
      studentId: student.id,
      studentName: student.name,
      phone: student.phone,
      address: student.address,
      learnerLicenceNo: student.learnerLicenceNo,
      learnerLicenceIssuedAt: student.learnerLicenceIssuedAt,
      learnerLicenceExpiry: student.learnerLicenceExpiry,
      drivingLicenceNo: student.drivingLicenceNo,
      enrolmentId: enrolment?.id ?? null,
      courseId: course?.id ?? null,
      courseName: course?.name ?? null,
      enrolledAt: enrolment?.enrolledAt ?? null,
      completedAt: enrolment?.completedAt ?? null,
      prescribedTheoryHours: course?.theoryHours ?? null,
      prescribedPracticalHours: course?.practicalHours ?? null,
      completedTheoryHours: theoryHours,
      completedPracticalHours: practicalHours,
      completedSimulatorHours: simulatorHours,
      completedLessons: lessons.length,
      presentCount: lessons.filter((l) => l.attendanceStatus === "PRESENT").length,
      absentCount: lessons.filter((l) => l.attendanceStatus === "ABSENT").length,
      totalGpsKm: round2(totalGpsKm),
      licenceStages: stages.map((s) => ({ stage: s.stage, occurredAt: s.occurredAt, referenceNo: s.referenceNo })),
      missingFields: missing,
      syllabusComplete,
    });
  }

  return { form: "FORM_14", generatedAt: new Date().toISOString(), branch, entries };
}

export interface Form15Filters {
  date?: string;
  from?: string;
  to?: string;
  studentId?: string;
  instructorId?: string;
}

export async function buildForm15(
  repos: Repositories,
  branch: BranchRecord,
  filters: Form15Filters,
): Promise<Form15Document> {
  const from = filters.date ? `${filters.date}T00:00:00.000Z` : filters.from;
  const to = filters.date ? `${filters.date}T23:59:59.999Z` : filters.to;
  const lessonsPage = await repos.lessons.list({
    page: 1,
    pageSize: PAGE_SIZE,
    branchId: branch.id,
    studentId: filters.studentId,
    instructorId: filters.instructorId,
    from,
    to,
  });
  const lessons = lessonsPage.data;

  const instructors = new Map<string, InstructorRecord>();
  const vehicles = new Map<string, VehicleRecord>();
  const students = new Map<string, StudentRecord>();
  const entries: Form15Entry[] = [];

  for (const lesson of lessons) {
    let instructor = instructors.get(lesson.instructorId);
    if (!instructor) {
      instructor = (await repos.instructors.getById(lesson.instructorId)) ?? undefined;
      if (instructor) instructors.set(lesson.instructorId, instructor);
    }
    let vehicle = vehicles.get(lesson.vehicleId);
    if (!vehicle) {
      vehicle = (await repos.vehicles.getById(lesson.vehicleId)) ?? undefined;
      if (vehicle) vehicles.set(lesson.vehicleId, vehicle);
    }
    let student = students.get(lesson.studentId);
    if (!student) {
      student = (await repos.students.getById(lesson.studentId)) ?? undefined;
      if (student) students.set(lesson.studentId, student);
    }
    const session: LessonSessionRecord | null = await repos.lessonSessions.getByLessonId(lesson.id);

    const odometerDistanceKm =
      session?.odometerStartKm != null && session?.odometerEndKm != null
        ? round2(session.odometerEndKm - session.odometerStartKm)
        : null;

    entries.push({
      date: dateOf(lesson.startsAt),
      lessonId: lesson.id,
      studentId: lesson.studentId,
      studentName: student?.name ?? "Unknown student",
      instructorId: lesson.instructorId,
      instructorName: instructor?.name ?? "Unknown instructor",
      instructorLicenceNo: instructor?.licenceNumber ?? null,
      vehicleId: lesson.vehicleId,
      vehicleRegistrationNo: vehicle?.registrationNo ?? "Unknown vehicle",
      vehicleLabel: vehicle?.label ?? "",
      vehicleClass: vehicle?.vehicleClass ?? null,
      dualControl: vehicle?.dualControl ?? false,
      lessonKind: lesson.lessonKind,
      attendanceStatus: lesson.attendanceStatus,
      scheduledStart: lesson.startsAt,
      scheduledEnd: lesson.endsAt,
      actualStart: session?.startedAt ?? null,
      actualEnd: session?.endedAt ?? null,
      durationMinutes:
        session?.durationSeconds != null
          ? Math.round(session.durationSeconds / 60)
          : session
            ? minutesBetween(session.startedAt, session.endedAt ?? lesson.endsAt)
            : null,
      durationSource: session?.durationSeconds != null || session ? "SESSION" : null,
      plannedKm: lesson.plannedKm,
      gpsDistanceKm: session?.gpsDistanceKm ?? null,
      odometerDistanceKm,
      skills: session?.skills ?? [],
      studentCheckedIn: session?.studentCheckedIn ?? null,
      studentConfirmed: session?.studentConfirmed ?? null,
      trustScore: session?.trustScore ?? null,
      exceptions: session?.exceptions ?? [],
      status: lesson.status,
    });
  }

  entries.sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
  return {
    form: "FORM_15",
    generatedAt: new Date().toISOString(),
    branch,
    from: from ?? null,
    to: to ?? null,
    entries,
  };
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

function formHeader(title: string, branch: BranchRecord, generatedAt: string): string {
  return `<h1>${title}</h1>
  <div class="meta">${esc(branch.name)} · ${esc(branch.city)} · School licence: ${esc(branch.schoolLicenceNo)} (${esc(branch.schoolLicenceIssuingAuthority)})<br>
  Generated ${esc(generatedAt)} from MDS lesson records. This is a register generated from recorded data, not an RTO submission.</div>
  <button class="noprint" onclick="window.print()">Print / Save as PDF</button>`;
}

export function renderForm14Html(doc: Form14Document): string {
  const rows = doc.entries
    .map(
      (e) => `<tr><td>${esc(e.studentName)}</td><td>${esc(e.learnerLicenceNo)}</td><td>${esc(e.courseName)}</td>
      <td>${esc(e.enrolledAt)}</td><td>${num(e.completedTheoryHours)} / ${num(e.prescribedTheoryHours)} h</td>
      <td>${num(e.completedPracticalHours)} / ${num(e.prescribedPracticalHours)} h</td>
      <td>${e.completedLessons}</td><td>${num(e.totalGpsKm)} km</td>
      <td>${e.syllabusComplete ? "Complete" : "Incomplete"}</td>
      <td>${e.missingFields.length ? `<span class="warn">${esc(e.missingFields.join(", "))}</span>` : "—"}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Form 14 — ${esc(doc.branch.name)}</title><style>${PRINT_CSS}</style></head><body>
  ${formHeader("Form 14 — Register of Students (CMVR Rule 27)", doc.branch, doc.generatedAt)}
  <table><thead><tr><th>Student</th><th>Learner licence</th><th>Course</th><th>Enrolled</th><th>Theory h</th><th>Practical h</th><th>Lessons</th><th>GPS km</th><th>Syllabus</th><th>Missing fields</th></tr></thead><tbody>${rows || `<tr><td colspan="10">No students registered at this branch.</td></tr>`}</tbody></table>
  </body></html>`;
}

export function renderForm15Html(doc: Form15Document): string {
  const rows = doc.entries
    .map(
      (e) => `<tr><td>${esc(e.date)}</td><td>${esc(e.studentName)}</td><td>${esc(e.instructorName)}</td>
      <td>${esc(e.vehicleRegistrationNo)}</td><td>${esc(e.lessonKind)}</td>
      <td>${esc(e.actualStart ?? e.scheduledStart)} – ${esc(e.actualEnd ?? e.scheduledEnd)}</td>
      <td>${num(e.durationMinutes)} min</td><td>${num(e.gpsDistanceKm)} km</td><td>${num(e.odometerDistanceKm)} km</td>
      <td>${e.studentCheckedIn === true ? "Yes" : e.studentCheckedIn === false ? "No" : "—"}</td>
      <td>${num(e.trustScore)}</td><td>${esc(e.status)}${e.exceptions.length ? ` (${esc(e.exceptions.join(", "))})` : ""}</td></tr>`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><title>Form 15 — ${esc(doc.branch.name)}</title><style>${PRINT_CSS}</style></head><body>
  ${formHeader("Form 15 — Daily Driving Log (CMVR Rule 27)", doc.branch, doc.generatedAt)}
  <div class="meta">Period: ${esc(doc.from)} to ${esc(doc.to)}</div>
  <table><thead><tr><th>Date</th><th>Student</th><th>Instructor</th><th>Vehicle</th><th>Kind</th><th>Time</th><th>Duration</th><th>GPS km</th><th>Odometer km</th><th>Checked in</th><th>Trust</th><th>Status</th></tr></thead><tbody>${rows || `<tr><td colspan="12">No lessons in this period.</td></tr>`}</tbody></table>
  </body></html>`;
}

// --- CSV -------------------------------------------------------------------

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function renderForm14Csv(doc: Form14Document): string {
  const header = ["student_id", "student_name", "learner_licence_no", "course", "enrolled_at", "theory_hours_completed", "theory_hours_prescribed", "practical_hours_completed", "practical_hours_prescribed", "completed_lessons", "gps_km", "syllabus_complete", "missing_fields"];
  const lines = doc.entries.map((e) =>
    [e.studentId, e.studentName, e.learnerLicenceNo, e.courseName, e.enrolledAt, e.completedTheoryHours, e.prescribedTheoryHours, e.completedPracticalHours, e.prescribedPracticalHours, e.completedLessons, e.totalGpsKm, e.syllabusComplete, e.missingFields.join("; ")].map(csvCell).join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

export function renderForm15Csv(doc: Form15Document): string {
  const header = ["date", "lesson_id", "student", "instructor", "instructor_licence_no", "vehicle", "vehicle_class", "dual_control", "lesson_kind", "attendance", "scheduled_start", "scheduled_end", "actual_start", "actual_end", "duration_minutes", "planned_km", "gps_km", "odometer_km", "checked_in", "confirmed", "trust_score", "status", "exceptions"];
  const lines = doc.entries.map((e) =>
    [e.date, e.lessonId, e.studentName, e.instructorName, e.instructorLicenceNo, e.vehicleRegistrationNo, e.vehicleClass, e.dualControl, e.lessonKind, e.attendanceStatus, e.scheduledStart, e.scheduledEnd, e.actualStart, e.actualEnd, e.durationMinutes, e.plannedKm, e.gpsDistanceKm, e.odometerDistanceKm, e.studentCheckedIn, e.studentConfirmed, e.trustScore, e.status, e.exceptions.join("; ")].map(csvCell).join(","),
  );
  return [header.join(","), ...lines].join("\n");
}
