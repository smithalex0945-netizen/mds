export function RoutePlaceholder() {
  return (
    <div className="relative h-72 overflow-hidden rounded-3xl border border-slate-200 bg-gradient-to-br from-blue-50 via-white to-emerald-50">
      <div className="absolute inset-0 opacity-40 [background-image:linear-gradient(to_right,#cbd5e1_1px,transparent_1px),linear-gradient(to_bottom,#cbd5e1_1px,transparent_1px)] [background-size:36px_36px]" />
      <svg className="absolute inset-0 h-full w-full" viewBox="0 0 640 300" role="img" aria-label="Demo route placeholder">
        <path d="M70 235 C160 170, 210 210, 285 145 S430 95, 560 70" fill="none" stroke="#2563eb" strokeWidth="7" strokeLinecap="round" />
        <circle cx="70" cy="235" r="10" fill="#0f172a" />
        <circle cx="560" cy="70" r="11" fill="#16a34a" />
        <circle cx="360" cy="125" r="13" fill="#2563eb" stroke="white" strokeWidth="4" />
      </svg>
      <div className="absolute bottom-4 left-4 rounded-2xl bg-white/90 px-4 py-3 shadow-soft backdrop-blur">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Route placeholder</p>
        <p className="text-sm font-medium text-slate-900">MapLibre integration point — demo route only</p>
      </div>
    </div>
  );
}
