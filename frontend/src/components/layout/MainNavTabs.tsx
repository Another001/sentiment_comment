"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { PipelineHealthResponse } from "@/types/sentiment";

interface NavTabItem {
  path: "/" | "/live" | "/games" | "/models" | "/pipeline";
  label: string;
}

const NAV_TABS: readonly NavTabItem[] = [
  { path: "/", label: "Phân tích review" },
  { path: "/live", label: "Live Google Play" },
  { path: "/games", label: "Khám phá Game" },
  { path: "/models", label: "So sánh mô hình" },
  { path: "/pipeline", label: "Dữ liệu & Pipeline" },
];

export function MainNavTabs({ className }: { className?: string }) {
  const pathname = usePathname() || "/";
  const healthQuery = useQuery({
    queryKey: ["pipeline-health"],
    queryFn: () => apiFetch<PipelineHealthResponse>("pipeline/health"),
    staleTime: 60_000,
  });

  const health = healthQuery.data;
  const warningCount = health
    ? health.resources.filter((r) => r.status !== "ok").length
    : 0;

  return (
    <nav
      aria-label="Điều hướng chính"
      className={cn(
        "desk-nav-pill flex flex-wrap justify-center w-full sm:inline-flex sm:flex-nowrap sm:w-auto items-center gap-1 rounded-2xl sm:rounded-full border border-hairline bg-surface p-1",
        className,
      )}
    >
      {NAV_TABS.map((item) => {
        const isActive =
          item.path === "/"
            ? pathname === "/"
            : pathname === item.path || pathname.startsWith(`${item.path}/`);
        const showBadge = item.path === "/pipeline" && warningCount > 0;

        return (
          <Link
            key={item.path}
            href={item.path}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "inline-flex justify-center sm:justify-start shrink-0 items-center gap-1.5 rounded-xl sm:rounded-full px-3 py-1.5 text-xs sm:text-[13px] whitespace-nowrap transition-colors duration-150",
              isActive
                ? "bg-info-mark font-semibold text-white"
                : "font-medium text-ink-secondary hover:bg-subtle hover:text-ink",
            )}
          >
            <span>{item.label}</span>
            {showBadge ? (
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                  isActive
                    ? "border-amber-200/40 bg-amber-300/20 text-white"
                    : "border-warning-border bg-warning-bg text-warning-ink",
                )}
              >
                {warningCount} lưu ý
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
