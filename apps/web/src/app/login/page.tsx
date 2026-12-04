"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { ErrorBox, Field, inputClass, primaryButtonClass } from "@/components/ui";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(email.trim(), password);
      router.replace("/");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto grid max-w-4xl overflow-hidden rounded-2xl border border-line bg-white shadow-lift lg:grid-cols-[1fr_1.1fr]">
      <section className="bg-ink p-7 text-white">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-accent text-xl font-extrabold">M</div>
        <h1 className="mt-6 text-3xl font-extrabold tracking-tight">Driving-school operations, verified.</h1>
        <p className="mt-3 text-sm leading-6 text-slate-300">Live lessons, GPS trust scores, branch schedules and review queues in one owner dashboard.</p>
        <div className="mt-6 space-y-2 text-sm text-slate-200">
          <p>Lesson proof with student check-in</p>
          <p>Branch-scoped access and audit logs</p>
          <p>Reports for instructors and students</p>
        </div>
      </section>
      <section className="p-6 sm:p-8">
        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-accent">Owner dashboard</p>
        <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">Sign in</h2>
        <p className="mt-1 text-sm text-muted">Use your MDS account to continue.</p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4">
        {error ? <ErrorBox message={error} /> : null}
        <Field label="Email">
          <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
        </Field>
        <Field label="Password">
          <input
            className={inputClass}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </Field>
        <button type="submit" className={`${primaryButtonClass} w-full`} disabled={submitting}>
          {submitting ? "Signing in…" : "Sign in"}
        </button>
        <p className="text-xs leading-5 text-slate-500">
          Local demo: run the API with <code>SEED_DEMO_USERS=true</code> and use a demo account from the API seed.
        </p>
      </form>
      </section>
    </div>
  );
}
