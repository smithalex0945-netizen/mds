"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  api,
  errorMessage,
  type Enrolment,
  type Instructor,
  type Lesson,
  type Student,
  type Vehicle,
} from "@/lib/api";
import { canWrite, useAuth, useBranch } from "@/lib/auth";
import {
  Avatar,
  Badge,
  Card,
  Empty,
  ErrorBox,
  Field,
  Loading,
  PageHeader,
  SuccessBox,
  formatDateTime,
  formatTime,
  inputClass,
  linkClass,
  primaryButtonClass,
  statusTone,
} from "@/components/ui";

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function LessonsPage() {
  const { user } = useAuth();
  const { selectedBranchId } = useBranch();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [instructors, setInstructors] = useState<Instructor[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [enrolments, setEnrolments] = useState<Enrolment[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const now = useMemo(() => new Date(), []);
  const [form, setForm] = useState({
    studentId: "",
    instructorId: "",
    vehicleId: "",
    studentCourseId: "",
    startsAt: toLocalInput(now),
    endsAt: toLocalInput(new Date(now.getTime() + 60 * 60 * 1000)),
    plannedKm: "",
    // Stage 7: lesson kind feeds the Form 15 daily log. Blank = not recorded.
    lessonKind: "",
  });

  const load = useCallback(async () => {
    if (!selectedBranchId) return;
    const [lessonResult, studentResult, instructorResult, vehicleResult, enrolmentResult] = await Promise.all([
      api.lessons({ branchId: selectedBranchId, status: statusFilter || undefined }),
      api.students({ branchId: selectedBranchId }),
      api.instructors({ branchId: selectedBranchId }),
      api.vehicles({ branchId: selectedBranchId }),
      api.enrolments(),
    ]);
    setLessons(lessonResult.data);
    setStudents(studentResult.data);
    setInstructors(instructorResult.data);
    setVehicles(vehicleResult.data);
    setEnrolments(enrolmentResult.data);
  }, [selectedBranchId, statusFilter]);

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

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await api.createLesson({
        branchId: selectedBranchId,
        studentId: form.studentId,
        instructorId: form.instructorId,
        vehicleId: form.vehicleId,
        studentCourseId: form.studentCourseId || undefined,
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        plannedKm: form.plannedKm ? Number(form.plannedKm) : undefined,
        lessonKind: form.lessonKind || undefined,
      });
      setNotice(`Lesson created. Student check-in code: ${result.data.checkInCode}`);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const studentName = (id: string) => students.find((s) => s.id === id)?.name ?? id;
  const instructorName = (id: string) => instructors.find((i) => i.id === id)?.name ?? id;
  const vehicleLabel = (id: string) => {
    const vehicle = vehicles.find((v) => v.id === id);
    return vehicle ? `${vehicle.label} (${vehicle.registrationNo})` : id;
  };
  const studentEnrolments = enrolments.filter((e) => e.studentId === form.studentId);

  const grouped = useMemo(() => {
    const sorted = [...lessons].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const groups = new Map<string, Lesson[]>();
    for (const lesson of sorted) {
      const day = new Date(lesson.startsAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      groups.set(day, [...(groups.get(day) ?? []), lesson]);
    }
    return [...groups.entries()];
  }, [lessons]);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Schedule"
        title="Lessons"
        detail="Lessons at the selected branch. The API rejects instructor or vehicle overlaps and shows the conflict here."
      />
      {error ? <ErrorBox message={error} /> : null}
      {notice ? <SuccessBox message={notice} /> : null}

      <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
        <Card
          title={`Schedule (${lessons.length})`}
          subtitle="Grouped by day. Overlaps are rejected by the API."
          action={
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Status filter">
              {["", "SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "NO_SHOW"].map((status) => (
                <button
                  key={status || "ALL"}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className={`min-h-9 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition ${statusFilter === status ? "bg-ink text-white ring-ink" : "bg-white text-slate-600 ring-line hover:bg-canvas"}`}
                >
                  {status ? status.replaceAll("_", " ") : "All"}
                </button>
              ))}
            </div>
          }
        >
          {loading ? (
            <Loading />
          ) : grouped.length === 0 ? (
            <Empty label="No lessons match this filter." />
          ) : (
            <div className="space-y-5">
              {grouped.map(([day, dayLessons]) => (
                <div key={day}>
                  <h3 className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{day}</h3>
                  <div className="mt-2 space-y-2">
                    {dayLessons.map((lesson) => (
                      <div key={lesson.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-canvas px-3 py-3">
                        <div className="w-20 shrink-0 text-center">
                          <p className="text-sm font-extrabold text-ink">{formatTime(lesson.startsAt)}</p>
                          <p className="text-[11px] font-semibold text-muted">{formatTime(lesson.endsAt)}</p>
                        </div>
                        <Avatar name={studentName(lesson.studentId)} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-ink">{studentName(lesson.studentId)}</p>
                          <p className="truncate text-xs leading-5 text-muted">
                            {instructorName(lesson.instructorId)} · {vehicleLabel(lesson.vehicleId)}
                            {lesson.lessonKind ? ` · ${lesson.lessonKind}` : ""}
                            {lesson.attendanceStatus ? ` · Attendance ${lesson.attendanceStatus}` : ""}
                            {lesson.plannedKm ? ` · Planned ${lesson.plannedKm} km` : ""} · {formatDateTime(lesson.startsAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge tone={statusTone(lesson.status)}>{lesson.status.replaceAll("_", " ")}</Badge>
                          <Link href={`/lessons/${lesson.id}`} className={linkClass}>
                            Open
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {canWrite(user) ? (
          <Card title="Schedule a lesson" subtitle="Student, instructor, vehicle and time. Conflicts are checked by the API." className="xl:sticky xl:top-20">
            <form onSubmit={onSubmit} className="space-y-4">
              <Field label="Student">
                <select className={inputClass} value={form.studentId} required onChange={(e) => setForm({ ...form, studentId: e.target.value, studentCourseId: "" })}>
                  <option value="">Select student…</option>
                  {students.map((student) => (
                    <option key={student.id} value={student.id}>
                      {student.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Enrolment (optional)">
                <select className={inputClass} value={form.studentCourseId} onChange={(e) => setForm({ ...form, studentCourseId: e.target.value })}>
                  <option value="">No enrolment</option>
                  {studentEnrolments.map((enrolment) => (
                    <option key={enrolment.id} value={enrolment.id}>
                      Enrolled {new Date(enrolment.enrolledAt).toLocaleDateString()}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Instructor">
                <select className={inputClass} value={form.instructorId} required onChange={(e) => setForm({ ...form, instructorId: e.target.value })}>
                  <option value="">Select instructor…</option>
                  {instructors.map((instructor) => (
                    <option key={instructor.id} value={instructor.id}>
                      {instructor.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Vehicle">
                <select className={inputClass} value={form.vehicleId} required onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}>
                  <option value="">Select vehicle…</option>
                  {vehicles
                    .filter((v) => v.isActive)
                    .map((vehicle) => (
                      <option key={vehicle.id} value={vehicle.id}>
                        {vehicle.label} ({vehicle.registrationNo})
                      </option>
                    ))}
                </select>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Starts">
                  <input className={inputClass} type="datetime-local" value={form.startsAt} required onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
                </Field>
                <Field label="Ends">
                  <input className={inputClass} type="datetime-local" value={form.endsAt} required onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
                </Field>
              </div>
              <Field label="Planned km (optional)">
                <input className={inputClass} type="number" step="any" min="0" value={form.plannedKm} onChange={(e) => setForm({ ...form, plannedKm: e.target.value })} />
              </Field>
              <Field label="Lesson kind (optional — Form 15)">
                <select className={inputClass} value={form.lessonKind} onChange={(e) => setForm({ ...form, lessonKind: e.target.value })}>
                  <option value="">Not recorded</option>
                  <option value="THEORY">Theory</option>
                  <option value="PRACTICAL">Practical</option>
                  <option value="SIMULATOR">Simulator</option>
                </select>
              </Field>
              <button type="submit" className={primaryButtonClass} disabled={saving}>
                {saving ? "Scheduling…" : "Schedule lesson"}
              </button>
            </form>
          </Card>
        ) : (
          <Card title="Read-only">
            <Empty label="Your role can view lessons but cannot schedule them." />
          </Card>
        )}
      </div>
    </div>
  );
}
