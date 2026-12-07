"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { ApiError, api, errorMessage, type Lesson, type LessonSession } from "@/lib/api";
import { canWrite, useAuth } from "@/lib/auth";
import {
  Badge,
  Card,
  Empty,
  ErrorBox,
  Field,
  Loading,
  PageHeader,
  formatDateTime,
  formatDuration,
  formatKm,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  StatCard,
  SuccessBox,
  TrustMeter,
  linkClass,
  statusTone,
  trustTone,
} from "@/components/ui";

const NEXT_STATUSES: Record<string, string[]> = {
  SCHEDULED: ["CANCELLED", "NO_SHOW"],
  IN_PROGRESS: ["CANCELLED"],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export default function LessonDetailPage() {
  const params = useParams<{ id: string }>();
  const lessonId = params.id;
  const { user } = useAuth();
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [session, setSession] = useState<LessonSession | null>(null);
  const [names, setNames] = useState({ student: "", instructor: "", vehicle: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [disputeReason, setDisputeReason] = useState("");
  const [acting, setActing] = useState(false);

  const load = useCallback(async () => {
    const lessonResult = await api.lesson(lessonId);
    setLesson(lessonResult.data);
    const [students, instructors, vehicles] = await Promise.all([
      api.students({ branchId: lessonResult.data.branchId }),
      api.instructors({ branchId: lessonResult.data.branchId }),
      api.vehicles({ branchId: lessonResult.data.branchId }),
    ]);
    const vehicle = vehicles.data.find((v) => v.id === lessonResult.data.vehicleId);
    setNames({
      student: students.data.find((s) => s.id === lessonResult.data.studentId)?.name ?? lessonResult.data.studentId,
      instructor: instructors.data.find((i) => i.id === lessonResult.data.instructorId)?.name ?? lessonResult.data.instructorId,
      vehicle: vehicle ? `${vehicle.label} (${vehicle.registrationNo})` : lessonResult.data.vehicleId,
    });
    try {
      const sessionResult = await api.lessonSession(lessonId);
      setSession(sessionResult.data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setSession(null);
      else throw err;
    }
  }, [lessonId]);

  useEffect(() => {
    load()
      .catch((err: unknown) => setError(errorMessage(err)))
      .finally(() => setLoading(false));
  }, [load]);

  async function run(action: () => Promise<unknown>, success: string) {
    setActing(true);
    setError("");
    setNotice("");
    try {
      await action();
      setNotice(success);
      await load();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setActing(false);
    }
  }

  if (loading) return <Loading label="Loading lesson…" />;
  if (!lesson) return <ErrorBox message={error || "Lesson not found"} />;

  const canConfirm = session?.status === "COMPLETED" && (user?.role === "OWNER" || user?.role === "BRANCH_MANAGER" || user?.role === "FRONT_DESK");

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <Link href="/lessons" className={linkClass}>
          ← Back to lessons
        </Link>
      </div>
      <PageHeader
        eyebrow="Lesson detail"
        title={`${names.student} · ${formatDateTime(lesson.startsAt)}`}
        detail={`${names.instructor} · ${names.vehicle} · Ends ${formatDateTime(lesson.endsAt)}${lesson.plannedKm ? ` · Planned ${lesson.plannedKm} km` : ""}`}
      />
      {error ? <ErrorBox message={error} /> : null}
      {notice ? <SuccessBox message={notice} /> : null}

      {session ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Distance" value={formatKm(session.distanceKm)} detail="API-calculated GPS distance" tone="blue" />
          <StatCard label="Duration" value={formatDuration(session.durationSeconds)} detail={session.endedAt ? "Completed session" : "Session in progress"} />
          <StatCard label="Trust score" value={session.trustScore === null ? "—" : `${session.trustScore}/100`} detail={session.exceptions.length > 0 ? `${session.exceptions.length} exception(s)` : "No exceptions"} tone={session.trustScore !== null && session.trustScore >= 85 ? "green" : "amber"} />
          <StatCard label="Confirmation" value={session.studentConfirmed ? "Confirmed" : "Pending"} detail={`Verification ${session.verificationLevel ?? "L2"}`} tone={session.studentConfirmed ? "green" : "amber"} />
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Lesson" subtitle="Schedule, people and check-in">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-slate-500">Status</dt>
              <dd className="mt-1">
                <Badge tone={statusTone(lesson.status)}>{lesson.status.replaceAll("_", " ")}</Badge>
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Student check-in code</dt>
              <dd className="mt-1 font-mono text-base font-semibold text-slate-950">{lesson.checkInCode ?? "Hidden"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Student</dt>
              <dd className="mt-1 font-medium text-slate-950">{names.student}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Instructor</dt>
              <dd className="mt-1 font-medium text-slate-950">{names.instructor}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Lesson kind</dt>
              <dd className="mt-1 font-medium text-slate-950">{lesson.lessonKind ?? "Not recorded"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Attendance</dt>
              <dd className="mt-1 font-medium text-slate-950">
                {lesson.attendanceStatus ?? "Not recorded"}
                {lesson.attendanceMarkedAt ? ` · ${formatDateTime(lesson.attendanceMarkedAt)}` : ""}
              </dd>
            </div>
          </dl>
          {canWrite(user) && NEXT_STATUSES[lesson.status]!.length > 0 ? (
            <div className="mt-5 flex flex-wrap gap-2">
              {NEXT_STATUSES[lesson.status]!.map((status) => (
                <button
                  key={status}
                  type="button"
                  className={secondaryButtonClass}
                  disabled={acting}
                  onClick={() => void run(() => api.updateLesson(lesson.id, { status }), `Lesson marked ${status.replaceAll("_", " ")}.`)}
                >
                  Mark {status.replaceAll("_", " ")}
                </button>
              ))}
            </div>
          ) : null}
          {canWrite(user) ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {(["PRESENT", "ABSENT", "LATE"] as const).map((attendance) => (
                <button
                  key={attendance}
                  type="button"
                  className={secondaryButtonClass}
                  disabled={acting}
                  onClick={() =>
                    void run(
                      () => api.updateLesson(lesson.id, { attendanceStatus: attendance }),
                      `Attendance marked ${attendance}.`,
                    )
                  }
                >
                  Attendance: {attendance}
                </button>
              ))}
            </div>
          ) : null}
          {(user?.role === "OWNER" || user?.role === "BRANCH_MANAGER") &&
          lesson.checkInLockedUntil &&
          Date.parse(lesson.checkInLockedUntil) > Date.now() ? (
            <div className="mt-5 rounded-2xl bg-amber-50 p-4">
              <p className="text-sm font-medium text-amber-900">
                Check-in is locked until {formatDateTime(lesson.checkInLockedUntil)} after repeated failed codes.
              </p>
              <button
                type="button"
                className={`${secondaryButtonClass} mt-3`}
                disabled={acting}
                onClick={() => void run(() => api.unlockCheckIn(lesson.id), "Check-in unlocked.")}
              >
                Unlock check-in
              </button>
            </div>
          ) : null}
          <p className="mt-4 text-xs leading-5 text-slate-500">
            Lessons move to IN_PROGRESS and COMPLETED through the instructor session flow (start with the check-in code, then end the session).
          </p>
        </Card>

        <Card title="Session summary" subtitle="GPS evidence, skills and review actions">
          {!session ? (
            <Empty label="No session yet. The instructor starts the session with the student check-in code." />
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone={statusTone(session.status)}>{session.status.replaceAll("_", " ")}</Badge>
                <TrustMeter score={session.trustScore} />
                <Badge tone="slate">Verification {session.verificationLevel ?? "L2"}</Badge>
                <Badge tone={session.studentConfirmed ? "green" : "amber"}>
                  {session.studentConfirmed ? "Student confirmed" : "Confirmation pending"}
                </Badge>
              </div>
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-slate-500">Distance</dt>
                  <dd className="mt-1 font-medium text-slate-950">{formatKm(session.distanceKm)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Duration</dt>
                  <dd className="mt-1 font-medium text-slate-950">{formatDuration(session.durationSeconds)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Started</dt>
                  <dd className="mt-1 font-medium text-slate-950">{formatDateTime(session.startedAt)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Ended</dt>
                  <dd className="mt-1 font-medium text-slate-950">{session.endedAt ? formatDateTime(session.endedAt) : "In progress"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Odometer</dt>
                  <dd className="mt-1 font-medium text-slate-950">
                    {session.odometerStartKm !== null && session.odometerEndKm !== null
                      ? `${session.odometerStartKm} → ${session.odometerEndKm} km`
                      : "Not recorded"}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Skills covered</dt>
                  <dd className="mt-1 font-medium text-slate-950">{session.skills.length > 0 ? session.skills.join(", ") : "—"}</dd>
                </div>
              </dl>
              {session.instructorNotes ? <p className="text-sm text-slate-600">Notes: {session.instructorNotes}</p> : null}
              {session.exceptions.length > 0 ? (
                <div className="rounded-2xl bg-amber-50 p-4">
                  <p className="text-sm font-semibold text-amber-950">Exceptions</p>
                  <p className="mt-1 text-sm text-amber-900">{session.exceptions.join(", ").replaceAll("_", " ")}</p>
                </div>
              ) : null}
              {session.status === "DISPUTED" ? (
                <p className="rounded-2xl bg-red-50 p-4 text-sm text-red-900">Disputed: {session.disputeReason ?? "no reason recorded"}</p>
              ) : null}
              {canConfirm ? (
                <div className="space-y-3 border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    className={primaryButtonClass}
                    disabled={acting}
                    onClick={() => void run(() => api.confirmSession(session.id), "Session confirmed.")}
                  >
                    Confirm session
                  </button>
                  <Field label="Dispute reason">
                    <input className={inputClass} value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} placeholder="Why is this session disputed?" />
                  </Field>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={acting || !disputeReason.trim()}
                    onClick={() => void run(() => api.disputeSession(session.id, disputeReason.trim()), "Session marked disputed.")}
                  >
                    Mark disputed
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
