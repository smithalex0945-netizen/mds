import type { ReactNode } from "react";
import { RoutePlaceholder } from "@/components/RoutePlaceholder";
import { exceptions, liveLessons, schedule, stats, students } from "@/lib/demo-data";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
      <h2 className="text-lg font-semibold text-slate-950">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export default function DashboardPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-accent">Owner dashboard</p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-950">Today at Demo Branch</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Professional operations foundation for live lessons, verified kilometres, student progress, and exceptions.
          </p>
        </div>
        <span className="w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800">Demo data</span>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-soft">
            <p className="text-sm text-slate-500">{stat.label}</p>
            <p className="mt-2 text-3xl font-bold text-slate-950">{stat.value}</p>
            <p className="mt-1 text-sm text-slate-500">{stat.detail}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Section title="Live lessons">
          <RoutePlaceholder />
          <div className="mt-4 grid gap-3">
            {liveLessons.map((lesson) => (
              <article key={lesson.id} className="rounded-2xl border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-semibold text-slate-950">{lesson.student}</h3>
                  <span className="rounded-full bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-800">Trust {lesson.trustScore}</span>
                </div>
                <p className="mt-1 text-sm text-slate-600">
                  {lesson.instructor} · {lesson.vehicle} · {lesson.elapsed} · {lesson.distanceKm} km
                </p>
                <p className="mt-1 text-xs text-slate-500">{lesson.freshness}</p>
              </article>
            ))}
          </div>
        </Section>

        <Section title="Exceptions">
          <div className="space-y-3">
            {exceptions.map((item) => (
              <article key={`${item.code}-${item.session}`} className="rounded-2xl bg-amber-50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-amber-950">{item.code}</h3>
                  <span className="text-xs font-semibold text-amber-800">{item.severity}</span>
                </div>
                <p className="mt-1 text-sm text-amber-900">{item.detail}</p>
                <p className="mt-1 text-xs text-amber-700">{item.session}</p>
              </article>
            ))}
          </div>
        </Section>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Schedule">
          <div className="divide-y divide-slate-100">
            {schedule.map((item) => (
              <div key={`${item.time}-${item.student}`} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-950">{item.time} · {item.student}</p>
                  <p className="text-sm text-slate-500">{item.instructor} · {item.vehicle}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-700">{item.status}</span>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Students">
          <div className="divide-y divide-slate-100">
            {students.map((student) => (
              <div key={student.name} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium text-slate-950">{student.name}</p>
                  <p className="text-sm text-slate-500">{student.course}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-slate-900">{student.progress}</p>
                  <p className="text-xs text-slate-500">{student.stage}</p>
                </div>
              </div>
            ))}
          </div>
        </Section>
      </div>
    </div>
  );
}
