"use client";

import type { ReactNode } from "react";
import { AppHeader, ProviderIndicator } from "@/components/app-shell";
import { ProjectProvider } from "@/components/project-context";
import { ConfirmProvider, ToastProvider } from "@/components/ui";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <ProjectProvider>
          <div className="min-h-screen app-backdrop">
            <AppHeader />
            <div className="mx-auto max-w-7xl px-4 pt-3 sm:hidden">
              <ProviderIndicator />
            </div>
            <main className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 sm:pt-8">{children}</main>
          </div>
        </ProjectProvider>
      </ConfirmProvider>
    </ToastProvider>
  );
}
