import type { Repositories } from "../repositories/types";

/**
 * Stage 11 — DPDP Act (India) data-subject operations: export and erasure.
 *
 * Export returns everything the app holds about one student, as JSON, so a
 * principal can see (and take away) their personal data.
 *
 * Erasure anonymises the student's identifying fields and deletes the data
 * that exists only to serve them (raw GPS points, Sarathi application
 * numbers, document checklist, fee receipts, licence-number references).
 * What is kept, and why:
 * - Lessons, sessions (summaries/trust scores), Form 5 certificates,
 *   payments, and enrolments stay: they are the school's operational and
 *   RTO-evidence records, keyed by internal IDs, and contain no name,
 *   phone, address, or licence number after anonymisation.
 * - Consent records stay: they are the proof of what consent was given or
 *   withdrawn, keyed by subject id only.
 * - Audit log rows stay: they are the tamper-evident legal record; audit
 *   metadata never contains names, phones, or licence numbers by design.
 * - A linked staff/student user account is deactivated and anonymised.
 */

export async function exportStudentData(repos: Repositories, studentId: string): Promise<Record<string, unknown> | null> {
  const student = await repos.students.getById(studentId);
  if (!student) return null;
  const [user, enrolments, lessons, licenceStages, form5, sarathiApplications, sarathiDocuments, feeReceipts, payments, consents] =
    await Promise.all([
      student.userId ? repos.users.findById(student.userId) : Promise.resolve(null),
      repos.enrolments.list({ page: 1, pageSize: 100, studentId }),
      repos.lessons.list({ page: 1, pageSize: 500, studentId }),
      repos.licenceStages.listByStudent(studentId),
      repos.form5Certificates.listByStudent(studentId),
      repos.sarathiApplications.listByStudent(studentId),
      repos.sarathiDocuments.listByStudent(studentId),
      repos.feeReceipts.listByStudent(studentId),
      repos.payments.listByStudent(studentId),
      repos.consents.listBySubject("STUDENT", studentId),
    ]);
  const sessions = await Promise.all(
    lessons.data.map(async (lesson) => {
      const session = await repos.lessonSessions.getByLessonId(lesson.id);
      if (!session) return null;
      const gpsPoints = await repos.lessonSessions.listGpsPoints(session.id);
      return { ...session, gpsPoints };
    }),
  );
  return {
    exportedAt: new Date().toISOString(),
    student: {
      ...student,
      user: user ? { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role } : null,
    },
    enrolments: enrolments.data,
    lessons: lessons.data,
    sessions: sessions.filter((s) => s !== null),
    licenceStages,
    form5Certificates: form5,
    sarathiApplications,
    sarathiDocuments,
    feeReceipts,
    payments,
    consents,
  };
}

export interface ErasureResult {
  studentId: string;
  gpsPointsDeleted: number;
  licenceReferencesCleared: number;
  sarathiApplicationsDeleted: number;
  sarathiDocumentsDeleted: number;
  feeReceiptsDeleted: number;
  userAnonymised: boolean;
}

export async function eraseStudentData(repos: Repositories, studentId: string): Promise<ErasureResult | null> {
  const student = await repos.students.getById(studentId);
  if (!student) return null;
  const [gpsPointsDeleted, licenceReferencesCleared, sarathiApplicationsDeleted, sarathiDocumentsDeleted, feeReceiptsDeleted] =
    await Promise.all([
      repos.lessonSessions.deleteGpsPointsByStudent(studentId),
      repos.licenceStages.clearReferenceNos(studentId),
      repos.sarathiApplications.deleteByStudent(studentId),
      repos.sarathiDocuments.deleteByStudent(studentId),
      repos.feeReceipts.deleteByStudent(studentId),
    ]);
  await repos.students.update(studentId, {
    name: "Erased student",
    phone: null,
    address: null,
    learnerLicenceNo: null,
    learnerLicenceIssuedAt: null,
    learnerLicenceExpiry: null,
    drivingLicenceNo: null,
  });
  let userAnonymised = false;
  if (student.userId) {
    const updated = await repos.users.anonymise(student.userId);
    userAnonymised = updated !== null;
  }
  return {
    studentId,
    gpsPointsDeleted,
    licenceReferencesCleared,
    sarathiApplicationsDeleted,
    sarathiDocumentsDeleted,
    feeReceiptsDeleted,
    userAnonymised,
  };
}
