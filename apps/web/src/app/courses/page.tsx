"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, errorMessage, type Course, type Enrolment, type Student } from "@/lib/api";
import { canAdmin, canWrite, useAuth, useBranch } from "@/lib/auth";
import { ResourcePage, optionalNumber } from "@/components/ResourcePage";
import { Card, Empty, ErrorBox, Field, formatDateTime, inputClass, primaryButtonClass } from "@/components/ui";

function EnrolmentsSection({ courses }: { courses: Course[] }) {
  const { user } = useAuth();
  const { selectedBranchId } = useBranch();
  const [students, setStudents] = useState<Student[]>([]);
  const [enrolments, setEnrolments] = useState<Enrolment[]>([]);
  const [studentId, setStudentId] = useState("");
  const [courseId, setCourseId] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [studentResult, enrolmentResult] = await Promise.all([
      api.students({ branchId: selectedBranchId || undefined }),
      api.enrolments(),
    ]);
    setStudents(studentResult.data);
    const branchStudentIds = new Set(studentResult.data.map((s) => s.id));
    setEnrolments(enrolmentResult.data.filter((e) => branchStudentIds.has(e.studentId)));
  }, [selectedBranchId]);

  useEffect(() => {
    load().catch((err: unknown) => setError(errorMessage(err)));
  }, [load]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await api.createEnrolment({ studentId, courseId });
      setStudentId("");
      setCourseId("");
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const studentName = (id: string) => students.find((s) => s.id === id)?.name ?? id;
  const courseName = (id: string) => courses.find((c) => c.id === id)?.name ?? id;

  return (
    <Card title={`Enrolments at this branch (${enrolments.length})`}>
      {error ? <ErrorBox message={error} /> : null}
      {enrolments.length === 0 ? (
        <Empty label="No enrolments yet for this branch." />
      ) : (
        <div className="divide-y divide-slate-100">
          {enrolments.map((enrolment) => (
            <div key={enrolment.id} className="py-3">
              <p className="font-medium text-slate-950">
                {studentName(enrolment.studentId)} · {courseName(enrolment.courseId)}
              </p>
              <p className="text-sm text-slate-500">
                Enrolled {formatDateTime(enrolment.enrolledAt)}
                {enrolment.completedAt ? ` · Completed ${formatDateTime(enrolment.completedAt)}` : ""}
              </p>
            </div>
          ))}
        </div>
      )}
      {canWrite(user) ? (
        <form onSubmit={onSubmit} className="mt-5 grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field label="Student">
            <select className={inputClass} value={studentId} required onChange={(e) => setStudentId(e.target.value)}>
              <option value="">Select student…</option>
              {students.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Course">
            <select className={inputClass} value={courseId} required onChange={(e) => setCourseId(e.target.value)}>
              <option value="">Select course…</option>
              {courses.map((course) => (
                <option key={course.id} value={course.id}>
                  {course.name}
                </option>
              ))}
            </select>
          </Field>
          <button type="submit" className={primaryButtonClass} disabled={saving}>
            {saving ? "Enrolling…" : "Enrol"}
          </button>
        </form>
      ) : null}
    </Card>
  );
}

export default function CoursesPage() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<Course[]>([]);
  return (
    <div className="space-y-6">
      <ResourcePage<Course>
        eyebrow="Management"
        title="Courses"
        detail="Course packages offered by the school. Enrolments are managed below."
        canCreate={canAdmin(user)}
        canEdit={canAdmin(user)}
        fields={[
          { key: "name", label: "Course name", required: true },
          { key: "totalLessons", label: "Total lessons", type: "number", required: true },
          { key: "plannedKmPerLesson", label: "Planned km per lesson", type: "number", step: "any" },
          { key: "includesSimulator", label: "Includes simulator", type: "checkbox" },
          { key: "includesClassroom", label: "Includes classroom", type: "checkbox" },
          // Stage 7 — prescribed syllabus hours (theory / practical) for Form 5 gating.
          { key: "theoryHours", label: "Theory hours", type: "number", step: "any" },
          { key: "practicalHours", label: "Practical hours", type: "number", step: "any" },
          { key: "syllabusVersion", label: "Syllabus version" },
        ]}
        load={async () => {
          const result = await api.courses();
          setCourses(result.data);
          return result.data;
        }}
        create={(body) => api.createCourse(body)}
        update={(id, body) => api.updateCourse(id, body)}
        renderRow={(course) => ({
          primary: course.name,
          secondary: `${course.totalLessons} lessons${course.plannedKmPerLesson ? ` · ${course.plannedKmPerLesson} km/lesson` : ""}${
            course.includesSimulator ? " · Simulator" : ""
          }${course.includesClassroom ? " · Classroom" : ""}${
            course.theoryHours != null || course.practicalHours != null
              ? ` · Syllabus ${course.theoryHours ?? "–"}h theory / ${course.practicalHours ?? "–"}h practical`
              : " · Syllabus hours not recorded"
          }`,
        })}
        initialValues={(course) => ({
          name: course?.name ?? "",
          totalLessons: course?.totalLessons.toString() ?? "",
          plannedKmPerLesson: course?.plannedKmPerLesson?.toString() ?? "",
          includesSimulator: course ? String(course.includesSimulator) : "false",
          includesClassroom: course ? String(course.includesClassroom) : "false",
          theoryHours: course?.theoryHours?.toString() ?? "",
          practicalHours: course?.practicalHours?.toString() ?? "",
          syllabusVersion: course?.syllabusVersion ?? "",
        })}
        toPayload={(values) => ({
          name: (values.name ?? "").trim(),
          totalLessons: Number(values.totalLessons),
          plannedKmPerLesson: optionalNumber(values.plannedKmPerLesson),
          includesSimulator: values.includesSimulator === "true",
          includesClassroom: values.includesClassroom === "true",
          theoryHours: optionalNumber(values.theoryHours),
          practicalHours: optionalNumber(values.practicalHours),
          syllabusVersion: (values.syllabusVersion ?? "").trim() || undefined,
        })}
      />
      <div className="mx-auto max-w-7xl">
        <EnrolmentsSection courses={courses} />
      </div>
    </div>
  );
}
