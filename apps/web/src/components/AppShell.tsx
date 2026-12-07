"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth, useBranch } from "@/lib/auth";

/**
 * Stage 12 — DriveOps Stitch app shell.
 * Tonal sidebar (white on alabaster) with a solid cypress active pill,
 * hairline separators, no boxed top bar.
 */

const NAV_GROUPS = [
  {
    label: "Operations",
    items: [
      { href: "/", label: "Overview", mark: "OV" },
      { href: "/lessons", label: "Lessons", mark: "LS" },
      { href: "/reports", label: "Reports", mark: "RP" },
      { href: "/rto", label: "RTO forms", mark: "RT" },
    ],
  },
  {
    label: "Manage",
    items: [
      { href: "/students", label: "Students", mark: "ST" },
      { href: "/instructors", label: "Instructors", mark: "IN" },
      { href: "/vehicles", label: "Vehicles", mark: "VH" },
      { href: "/courses", label: "Courses", mark: "CR" },
      { href: "/branches", label: "Branches", mark: "BR" },
    ],
  },
];

function roleLabel(role: string): string {
  return role.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const { branches, selectedBranchId, setSelectedBranchId } = useBranch();
  const [pathname, setPathname] = useState("");

  useEffect(() => {
    const sync = () => setPathname(window.location.pathname);
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  if (pathname === "/login") return <main className="min-h-screen bg-canvas px-4 py-8 sm:py-12">{children}</main>;
  if (loading)
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4" role="status">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-pulse rounded-lg bg-accent" />
          <p className="mt-3 text-sm font-medium text-muted">Loading dashboard…</p>
        </div>
      </main>
    );
  if (!user)
    return (
      <main className="flex min-h-screen items-center justify-center bg-canvas px-4 text-sm text-muted" role="status">
        Redirecting to login…
      </main>
    );

  const selectedBranch = branches.find((b) => b.id === selectedBranchId);

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[272px_1fr]">
      <aside className="border-b border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between gap-3 px-5 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-accent text-lg font-extrabold text-white">M</div>
            <div>
              <p className="text-[15px] font-extrabold leading-5 tracking-tight text-ink">MDS</p>
              <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Driving school ops</p>
            </div>
          </div>
          <span className="rounded-full bg-successSoft px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-success">
            Pilot
          </span>
        </div>

        <div className="px-5 pb-4">
          <label className="block text-[11px] font-bold uppercase tracking-[0.12em] text-muted" htmlFor="branch-select">
            Active branch
          </label>
          <select
            id="branch-select"
            className="mt-2 min-h-11 w-full rounded-lg border border-line bg-surface px-3 py-2.5 text-sm font-semibold text-ink outline-none focus:border-accent focus:ring-4 focus:ring-accent/15"
            value={selectedBranchId}
            onChange={(event) => setSelectedBranchId(event.target.value)}
            disabled={branches.length === 0}
          >
            {branches.length === 0 ? <option value="">No branches</option> : null}
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
          {selectedBranch ? <p className="mt-2 truncate text-xs text-muted">{selectedBranch.city ?? "Branch workspace"}</p> : null}
        </div>

        <nav className="px-3 pb-4" aria-label="Dashboard">
          {NAV_GROUPS.map((group) => (
            <div key={group.label} className="mb-4">
              <p className="px-2 pb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-muted">{group.label}</p>
              <div className="grid grid-cols-2 gap-1.5 lg:grid-cols-1">
                {group.items.map((item) => {
                  const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setPathname(item.href)}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm transition ${
                        active ? "bg-accent font-bold text-white" : "font-medium text-ink hover:bg-canvas"
                      }`}
                    >
                      <span className={`flex h-6 w-6 items-center justify-center rounded-md text-[9px] font-extrabold ${active ? "bg-white/20 text-white" : "bg-accentSoft text-accentDark"}`}>
                        {item.mark}
                      </span>
                      {item.label}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="mt-auto border-t border-line px-5 py-4">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accentSoft text-xs font-extrabold text-accentDark">
              {(user.name ?? user.email).slice(0, 1).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-ink">{user.name ?? user.email}</p>
              <p className="truncate text-xs text-muted">{roleLabel(user.role)}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="mt-3 min-h-10 w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm font-bold text-ink transition hover:bg-canvas"
          >
            Log out
          </button>
        </div>
      </aside>

      <div className="min-w-0">
        <div className="border-b border-line px-4 py-3 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
            <p className="truncate text-sm font-semibold text-ink">{selectedBranch ? selectedBranch.name : "MDS workspace"}</p>
            <p className="hidden text-xs font-medium text-muted sm:block">Lesson proof · GPS trust · Branch operations</p>
          </div>
        </div>
        <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
