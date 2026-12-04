import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-soft">
      <h1 className="text-2xl font-bold text-slate-950">Page not found</h1>
      <p className="mt-2 text-sm text-slate-600">This dashboard page does not exist.</p>
      <Link href="/" className="mt-4 inline-block text-sm font-semibold text-accent">
        Back to overview →
      </Link>
    </div>
  );
}
