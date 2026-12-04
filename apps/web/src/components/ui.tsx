"use client";

import type { ReactNode } from "react";

export function Card({
  title,
  subtitle,
  children,
  action,
  className = "",
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-line bg-white shadow-soft ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <h2 className="text-[15px] font-bold tracking-tight text-ink">{title}</h2>
          {subtitle ? <p className="mt-0.5 text-xs leading-5 text-muted">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

export function PageHeader({ eyebrow, title, detail, action }: { eyebrow: string; title: string; detail?: string; action?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">{eyebrow}</p>
        <h1 className="mt-1 text-[28px] font-extrabold leading-8 tracking-tight text-ink">{title}</h1>
        {detail ? <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted">{detail}</p> : null}
      </div>
      {action}
    </header>
  );
}

export function StatCard({
  label,
  value,
  detail,
  tone = "slate",
}: {
  label: string;
  value: ReactNode;
  detail: string;
  tone?: "slate" | "green" | "amber" | "blue";
}) {
  const bar = { slate: "bg-slate-300", green: "bg-emerald-500", amber: "bg-amber-500", blue: "bg-accent" }[tone];
  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-soft">
      <div className="flex items-center gap-2">
        <span className={`h-2 w-2 rounded-full ${bar}`} aria-hidden="true" />
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p>
      </div>
      <p className="mt-2 text-[30px] font-extrabold leading-8 tracking-tight text-ink">{value}</p>
      <p className="mt-1 text-xs leading-5 text-muted">{detail}</p>
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="space-y-3 py-2" role="status" aria-label={label}>
      <div className="h-4 w-40 animate-pulse rounded bg-slate-200" />
      <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
      <div className="h-16 animate-pulse rounded-xl bg-slate-100" />
      <p className="text-center text-xs text-muted">{label}</p>
    </div>
  );
}

export function Empty({ label }: { label: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-canvas px-4 py-8 text-center">
      <p className="text-sm font-medium text-muted">{label}</p>
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
      {message}
    </p>
  );
}

export function SuccessBox({ message }: { message: string }) {
  return (
    <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
      {message}
    </p>
  );
}

export type Tone = "slate" | "green" | "amber" | "red" | "blue";

export function Badge({ tone = "slate", children }: { tone?: Tone; children: ReactNode }) {
  const tones: Record<Tone, string> = {
    slate: "bg-slate-100 text-slate-700 ring-slate-200",
    green: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    amber: "bg-amber-50 text-amber-800 ring-amber-200",
    red: "bg-red-50 text-red-800 ring-red-200",
    blue: "bg-accentSoft text-accentDark ring-teal-200",
  };
  const dot: Record<Tone, string> = {
    slate: "bg-slate-400",
    green: "bg-emerald-500",
    amber: "bg-amber-500",
    red: "bg-red-500",
    blue: "bg-accent",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ${tones[tone]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot[tone]}`} aria-hidden="true" />
      {children}
    </span>
  );
}

export function TrustMeter({ score }: { score: number | null }) {
  const tone = trustTone(score);
  const bar = { green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-red-500", slate: "bg-slate-300" }[tone];
  return (
    <div className="min-w-[120px]">
      <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-muted">
        <span>Trust</span>
        <span className="text-ink">{score === null ? "—" : `${score}/100`}</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
        <div className={`h-full rounded-full ${bar}`} style={{ width: `${score === null ? 0 : Math.max(4, Math.min(100, score))}%` }} />
      </div>
    </div>
  );
}

export function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "?";
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accentSoft text-xs font-extrabold text-accentDark ring-1 ring-teal-100" aria-hidden="true">
      {initials}
    </span>
  );
}

export function statusTone(status: string): Tone {
  if (status === "COMPLETED" || status === "ACTIVE") return "green";
  if (status === "IN_PROGRESS" || status === "SCHEDULED") return "blue";
  if (status === "DISPUTED" || status === "SIGNAL_LOST") return "red";
  if (status === "NO_SHOW" || status === "CANCELLED") return "amber";
  return "slate";
}

export function trustTone(score: number | null): "green" | "amber" | "red" | "slate" {
  if (score === null) return "slate";
  if (score >= 85) return "green";
  if (score >= 60) return "amber";
  return "red";
}

export const inputClass =
  "min-h-11 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm text-ink shadow-[inset_0_1px_2px_rgba(11,31,58,0.04)] outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-accent focus:ring-4 focus:ring-accent/15 disabled:bg-slate-50 disabled:text-slate-500";
export const labelClass = "block text-[13px] font-bold text-slate-700";
export const primaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-accentDark focus-visible:ring-4 focus-visible:ring-accent/25 disabled:cursor-not-allowed disabled:opacity-55";
export const secondaryButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-canvas focus-visible:ring-4 focus-visible:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-55";
export const dangerButtonClass =
  "inline-flex min-h-11 items-center justify-center rounded-lg border border-red-200 bg-white px-4 py-2.5 text-sm font-bold text-red-700 shadow-sm transition hover:bg-red-50 focus-visible:ring-4 focus-visible:ring-red-200 disabled:cursor-not-allowed disabled:opacity-55";
export const linkClass = "text-sm font-bold text-accentDark underline-offset-4 hover:underline";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <span className="mt-1.5 block">{children}</span>
      {hint ? <span className="mt-1 block text-xs leading-5 text-muted">{hint}</span> : null}
    </label>
  );
}

export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function formatTime(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export function formatKm(km: number | null): string {
  return km === null ? "—" : `${km.toFixed(1)} km`;
}

export function todayRange(): { from: string; to: string } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { from: start.toISOString(), to: end.toISOString() };
}
