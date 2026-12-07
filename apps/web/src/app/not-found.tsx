import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl rounded-lg bg-surface p-6 text-center">
      <h1 className="text-2xl font-bold text-ink">Page not found</h1>
      <p className="mt-2 text-sm text-muted">This dashboard page does not exist.</p>
      <Link href="/" className="mt-4 inline-block text-sm font-semibold text-accent">
        Back to overview →
      </Link>
    </div>
  );
}
