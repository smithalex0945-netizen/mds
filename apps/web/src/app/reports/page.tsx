"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { api, errorMessage, type Course, type Enrolment, type Instructor, type Lesson, type LessonSession, type Student } from "@/lib/api";
import { useBranch } from "@/lib/auth";
import { Avatar, Badge, Card, Empty, ErrorBox, Loading, PageHeader, StatCard, TrustMeter, formatKm, trustTone } from "@/components/ui";

interface SessionByLesson {
  lesson: Lesson;
  session: LessonSession;
}

export default function ReportsPage() {
  const { branches, selectedBranchId } = useBranch();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [sessions, setSessions] = useState<SessionByLesson[]>([]);
  const [instructors, setInstructors] = useState<Instructor[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [enrolments, setEnrolments] = useState<Enrolment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!selectedBranchId) return;
    const [lessonResult, instructorResult, studentResult, courseResult, enrolmentResult] = await Promise.all([
      api.lessons({ branchId: selectedBranchId }),
      api.instructors({ branchId: selectedBranchId }),
      api.students({ branchId: selectedBranchId }),
      api.courses(),
      api.enrolments(),
    ]);
    setLessons(lessonResult.data);
    setInstructors(instructorResult.data);
    setStudents(studentResult.data);
    setCourses(courseResult.data);
    setEnrolments(enrolmentResult.data);

    const completed = lessonResult.data.filter((l) => l.status === "COMPLETED");
    const withSessions = await Promise.all(
      completed.map(async (lesson) => {
        try {
          const result = await api.lessonSession(lesson.id);
          return { lesson, session: result.data };
        } catch {
          return null;
        }
      }),
    );
    setSessions(withSessions.filter((item): item is SessionByLesson => item !== null));
  }, [selectedBranchId]);

  useEffect(() => {
    if (!selectedBranchId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    load()
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [load, selectedBranchId]);

  const instructorRows = useMemo(
    () =>
      instructors.map((instructor) => {
        const own = sessions.filter((s) => s.lesson.instructorId === instructor.id);
        const km = own.reduce((sum, s) => sum + (s.session.distanceKm ?? 0), 0);
        const trustValues = own.map((s) => s.session.trustScore).filter((v): v is number => v !== null);
        const avgTrust = trustValues.length > 0 ? Math.round(trustValues.reduce((a, b) => a + b, 0) / trustValues.length) : null;
        const disputed = own.filter((s) => s.session.status === "DISPUTED").length;
        return { instructor, lessons: own.length, km, avgTrust, disputed };
      }),
    [instructors, sessions],
  );

  const studentRows = useMemo(
    () =>
      students.map((student) => {
        const enrolment = enrolments.find((e) => e.studentId === student.id);
        const course = enrolment ? courses.find((c) => c.id === enrolment.courseId) : undefined;
        const completed = lessons.filter((l) => l.studentId === student.id && l.status === "COMPLETED").length;
        const km = sessions
          .filter((s) => s.lesson.studentId === student.id)
          .reduce((sum, s) => sum + (s.session.distanceKm ?? 0), 0);
        return { student, course, completed, km };
      }),
    [students, enrolments, courses, lessons, sessions],
  );

  const branch = branches.find((b) => b.id === selectedBranchId);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Reports"
        title={`Reports · ${branch?.name ?? "branch"}`}
        detail="Computed in the dashboard from lesson and session lists (the API has no aggregate endpoints yet). Figures cover the lessons returned by the API for this branch."
      />
      {error ? <ErrorBox message={error} /> : null}
      {loading ? (
        <Loading label="Building reports…" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label="Completed lessons" value={sessions.length} detail="With session records" tone="green" />
            <StatCard label="Distance driven" value={formatKm(sessions.reduce((sum, s) => sum + (s.session.distanceKm ?? 0), 0))} detail="API-calculated GPS distance" tone="blue" />
            <StatCard label="Disputes" value={sessions.filter((s) => s.session.status === "DISPUTED").length} detail="Sessions needing resolution" tone={sessions.some((s) => s.session.status === "DISPUTED") ? "amber" : "green"} />
          </div>
        <div className="grid gap-6 xl:grid-cols-2">
          <Card title="Instructor summary">
            {instructorRows.length === 0 ? (
              <Empty label="No instructors at this branch." />
            ) : (
              <div className="divide-y divide-slate-100">
                {instructorRows.map((row) => (
                  <div key={row.instructor.id} className="flex flex-wrap items-center gap-3 py-3">
                    <Avatar name={row.instructor.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold text-ink">{row.instructor.name}</p>
                      <p className="text-xs leading-5 text-muted">
                        {row.lessons} completed · {formatKm(row.km)}
                        {row.disputed > 0 ? ` · ${row.disputed} disputed` : ""}
                      </p>
                    </div>
                    <TrustMeter score={row.avgTrust} />
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card title="Student progress">
            {studentRows.length === 0 ? (
              <Empty label="No students at this branch." />
            ) : (
              <div className="divide-y divide-slate-100">
                {studentRows.map((row) => (
                  <div key={row.student.id} className="py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-2"><Avatar name={row.student.name} /><span className="text-sm font-bold text-ink">{row.student.name}</span></span>
                      <p className="text-sm font-semibold text-slate-900">
                        {row.course ? `${row.completed}/${row.course.totalLessons} lessons` : `${row.completed} lessons`}
                      </p>
                    </div>
                    <p className="text-sm text-slate-500">
                      {row.course ? row.course.name : "No enrolment"} · {formatKm(row.km)} driven
                    </p>
                    {row.course ? (
                      <div className="mt-2 h-2 rounded-full bg-slate-100">
                        <div
                          className="h-2 rounded-full bg-accent transition-all"
                          style={{ width: `${Math.min(100, (row.completed / row.course.totalLessons) * 100)}%` }}
                        />
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
        </>
      )}
    </div>
  );
}
