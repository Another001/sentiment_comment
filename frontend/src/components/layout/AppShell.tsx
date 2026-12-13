"use client";

import { useEffect, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { useDeskStore } from "@/stores/useDeskStore";
import { BriefDrawer } from "./BriefDrawer";
import { WorkspaceHeader } from "./WorkspaceHeader";

export function AppShell({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const hydrateFromStorage = useDeskStore((s) => s.hydrateFromStorage);

  useEffect(() => {
    hydrateFromStorage();
  }, [hydrateFromStorage]);

  return (
    <div className="desk-workspace min-h-screen">
      <WorkspaceHeader />
      <main className={cn("desk-main space-y-6", className)}>{children}</main>
      <BriefDrawer />
    </div>
  );
}
