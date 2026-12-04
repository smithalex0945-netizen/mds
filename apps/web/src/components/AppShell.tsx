"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth, useBranch } from "@/lib/auth";
import { inputClass } from "./ui";

const NAV = [
  { href: "/", label: "Overview" },
  { href: "/lessons", label: "Lessons" },
  { href: "/students", label: "Students" },
  { href: "/instructors", label: "Instructors" },
  { href: "/vehicles", label: "Vehicles" },
  { href: "/courses", label: "Courses" },
  { href: "/branches", label: "Branches" },
  { href: "/reports", label: "Reports" },
];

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

  if (pathname === "/login") return <main className="px-4 py-10">{children}</main>;
  if (loading) return <main className="px-4 py-16 text-center text-sm text-slate-500">Loading dashboard…</main>;
  if (!user) return <main className="px-4 py-16 text-center text-sm text-slate-500">Redirecting to login…</main>;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="border-b border-slate-200 bg-ink px-5 py-5 text-white lg:min-h-screen lg:border-b-0">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent font-bold">M</div>
          <div>
            <p className="font-semibold">MDS</p>
            <p className="text-xs text-slate-300">Driving school ops</p>
          </div>
        </div>

        <label className="mt-6 block text-xs font-semibold uppercase tracking-wide text-slate-300" htmlFor="branch-select">
          Branch
        </label>
        <select
          id="branch-select"
          className={`${inputClass} mt-2 border-white/20 bg-white/10 text-white [&>option]:text-slate-900`}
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

        <nav className="mt-6 grid grid-cols-2 gap-2 lg:grid-cols-1">
          {NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setPathname(item.href)}
                className={`rounded-xl px-3 py-2 text-sm ${active ? "bg-white font-semibold text-ink" : "text-slate-200 hover:bg-white/10"}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-8 rounded-2xl bg-white/10 p-3 text-xs leading-5 text-slate-200">
          <p className="font-semibold text-white">{user.name ?? user.email}</p>
          <p>{user.email}</p>
          <p className="mt-1">Role: {user.role.replaceAll("_", " ")}</p>
          <button type="button" onClick={() => void logout()} className="mt-3 rounded-lg bg-white px-3 py-1.5 font-semibold text-ink">
            Log out
          </button>
        </div>
      </aside>
      <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
