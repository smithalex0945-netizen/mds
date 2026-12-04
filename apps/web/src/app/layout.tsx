import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "MDS Owner Dashboard",
  description: "Driving school operations dashboard foundation",
};

const nav = ["Overview", "Live Lessons", "Schedule", "Students", "Exceptions", "Vehicles"];

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="min-h-screen lg:grid lg:grid-cols-[260px_1fr]">
          <aside className="border-b border-slate-200 bg-ink px-5 py-5 text-white lg:min-h-screen lg:border-b-0">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent font-bold">M</div>
              <div>
                <p className="font-semibold">MDS</p>
                <p className="text-xs text-slate-300">Driving school ops</p>
              </div>
            </div>
            <nav className="mt-8 grid grid-cols-2 gap-2 lg:grid-cols-1">
              {nav.map((item, index) => (
                <a
                  key={item}
                  href="#"
                  className={`rounded-xl px-3 py-2 text-sm ${index === 0 ? "bg-white text-ink" : "text-slate-200 hover:bg-white/10"}`}
                >
                  {item}
                </a>
              ))}
            </nav>
            <p className="mt-8 rounded-2xl bg-white/10 p-3 text-xs leading-5 text-slate-200">
              Demo data only. No real Bharat records are loaded in this foundation.
            </p>
          </aside>
          <main className="px-4 py-6 sm:px-6 lg:px-8">{children}</main>
        </div>
      </body>
    </html>
  );
}
