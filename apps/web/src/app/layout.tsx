import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/AppShell";
import { AuthProvider, BranchProvider } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "MDS Owner Dashboard",
  description: "Driving school operations dashboard",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <BranchProvider>
            <AppShell>{children}</AppShell>
          </BranchProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
