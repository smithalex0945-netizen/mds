"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  errorMessage,
  type Instructor,
  type Lesson,
  type LessonSession,
  type LiveSession,
  type Student,
  type Vehicle,
} from "@/lib/api";
import { useBranch } from "@/lib/auth";
import {
  Avatar,
  Badge,
  Card,
  Empty,
  ErrorBox,
  Loading,
  PageHeader,
  StatCard,
  TrustMeter,
  formatDuration,
  formatKm,
  formatTime,
  linkClass,
  statusTone,
  todayRange,
  trustTone,
} from "@/components/ui";

interface ReviewItem {
  lesson: Lesson;
  session: LessonSession;
}

export default function OverviewPage() {
  const { branches, selectedBranchId } = useBranch();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [live, setLive] = useState<LiveSession[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [instructors, setInstructors] = useState<Instructor[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [review, setReview] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const branch = branches.find((b) => b.id === selectedBranchId);
  const studentName = useCallback((id: string) => students.find((s) => s.id === id)?.name ?? id, [students]);
  const instructorName = useCallback((id: string) => instructors.find((i) => i.id === id)?.name ?? id, [instructors]);
  const vehicleLabel = useCallback(
    (id: string) => {
      const vehicle = vehicles.find((v) => v.id === id);
      return vehicle ? `${vehicle.label} (${vehicle.registrationNo})` : id;
    },
    [vehicles],
  );

  const load = useCallback(async () => {
    if (!selectedBranchId) return;
    const { from, to } = todayRange();
    const [lessonResult, liveResult, studentResult, instructorResult, vehicleResult] = await Promise.all([
      api.lessons({ branchId: selectedBranchId, from, to }),
      api.liveSessions(),
      api.students({ branchId: selectedBranchId }),
      api.instructors({ branchId: selectedBranchId }),
      api.vehicles({ branchId: selectedBranchId }),
    ]);
    setLessons(lessonResult.data);
    setLive(liveResult.data.filter((s) => s.branchId === selectedBranchId));
    setStudents(studentResult.data);
    setInstructors(instructorResult.data);
    setVehicles(vehicleResult.data);

    const completed = lessonResult.data.filter((l) => l.status === "COMPLETED");
    const sessions = await Promise.all(
      completed.map(async (lesson) => {
        try {
          const result = await api.lessonSession(lesson.id);
          return { lesson, session: result.data };
        } catch {
          return null;
        }
      }),
    );
    setReview(
      sessions.filter(
        (item): item is ReviewItem =>
          item !== null &&
          (item.session.status === "DISPUTED" || item.session.exceptions.length > 0 || !item.session.studentConfirmed),
      ),
    );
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
    const timer = window.setInterval(() => {
      load().catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [load, selectedBranchId]);

  const completedToday = useMemo(() => lessons.filter((l) => l.status === "COMPLETED").length, [lessons]);

  if (!selectedBranchId && !loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader eyebrow="Owner dashboard" title="No branch yet" detail="Create a branch to start scheduling lessons." />
        <Link href="/branches" className="text-sm font-semibold text-accent">
          Go to Branches →
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Owner dashboard"
        title={`Today at ${branch?.name ?? "your branch"}`}
        detail="Live lessons, today's schedule, and sessions that need review. Data comes from the MDS API and refreshes every 15 seconds."
      />
      {error ? <ErrorBox message={error} /> : null}
      {loading ? (
        <Loading label="Loading branch data…" />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Live lessons" value={live.length} detail="In progress now" tone="blue" />
            <StatCard label="Lessons today" value={lessons.length} detail={`${completedToday} completed`} tone="green" />
            <StatCard label="Students" value={students.length} detail="At this branch" />
            <StatCard label="Needs review" value={review.length} detail="Exceptions, disputes, unconfirmed" tone={review.length > 0 ? "amber" : "green"} />
          </div>

          <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
            <Card title="Live lessons" subtitle="GPS freshness, distance and trust update every 15 seconds">
              {live.length === 0 ? (
                <Empty label="No lessons are live right now." />
              ) : (
                <div className="grid gap-3">
                  {live.map((session) => (
                    <article key={session.id} className="rounded-lg bg-canvas p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={studentName(session.studentId)} />
                          <div>
                            <h3 className="text-sm font-bold text-ink">{studentName(session.studentId)}</h3>
                            <p className="text-xs text-muted">{instructorName(session.instructorId)}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <Badge tone={statusTone(session.status)}>{session.status.replaceAll("_", " ")}</Badge>
                          <TrustMeter score={session.trustScore} />
                        </div>
                      </div>
                      <p className="mt-3 text-sm font-medium text-muted">
                        {vehicleLabel(session.vehicleId)} · {formatDuration(session.elapsedSeconds)} elapsed · {formatKm(session.distanceKm)}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        {session.stale
                          ? `Signal stale${session.dataAgeSeconds !== null ? ` (${session.dataAgeSeconds}s old)` : ""}`
                          : `Updated ${session.dataAgeSeconds ?? 0}s ago`}
                        {session.lastLocation ? (
                          <>
                            {" · "}
                            <span className="font-mono">
                              {session.lastLocation.latitude.toFixed(5)}, {session.lastLocation.longitude.toFixed(5)}
                            </span>
                          </>
                        ) : (
                          " · No GPS point yet"
                        )}
                      </p>
                      <Link href={`/lessons/${session.lessonId}`} className={`${linkClass} mt-3 inline-block`}>
                        Open lesson →
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </Card>

            <Card title="Needs review" subtitle="Completed sessions that need staff attention">
              {review.length === 0 ? (
                <Empty label="No completed sessions need review today." />
              ) : (
                <div className="space-y-3">
                  {review.map(({ lesson, session }) => (
                    <article key={session.id} className="rounded-lg bg-warningSoft p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-warning">{studentName(lesson.studentId)}</h3>
                        <Badge tone={trustTone(session.trustScore)}>Trust {session.trustScore ?? "—"}</Badge>
                      </div>
                      <p className="mt-1 text-sm text-warning">
                        {session.status === "DISPUTED"
                          ? `Disputed: ${session.disputeReason ?? "no reason recorded"}`
                          : session.exceptions.length > 0
                            ? session.exceptions.join(", ").replaceAll("_", " ")
                            : "Student confirmation pending"}
                      </p>
                      <Link href={`/lessons/${lesson.id}`} className={`${linkClass} mt-3 inline-block`}>
                        Review session →
                      </Link>
                    </article>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card
            title="Today's schedule"
            action={
              <Link href="/lessons" className={linkClass}>
                All lessons →
              </Link>
            }
          >
            {lessons.length === 0 ? (
              <Empty label="No lessons scheduled today." />
            ) : (
              <div className="divide-y divide-line">
                {[...lessons]
                  .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
                  .map((lesson) => (
                    <div key={lesson.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="w-24 shrink-0 rounded-lg bg-accentSoft px-2 py-2 text-center">
                        <p className="text-sm font-extrabold text-accentDark">{formatTime(lesson.startsAt)}</p>
                        <p className="text-[11px] font-semibold text-muted">to {formatTime(lesson.endsAt)}</p>
                      </div>
                      <Avatar name={studentName(lesson.studentId)} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-ink">{studentName(lesson.studentId)}</p>
                        <p className="truncate text-xs leading-5 text-muted">
                          {instructorName(lesson.instructorId)} · {vehicleLabel(lesson.vehicleId)}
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
            )}
          </Card>
        </>
      )}
    </div>
  );
}
