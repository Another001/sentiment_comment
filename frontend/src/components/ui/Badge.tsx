import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { SemanticTone } from "@/types/sentiment";

const TONE_MAP: Record<SemanticTone, string> = {
  positive: "border-positive-border bg-positive-bg text-positive-ink",
  negative: "border-negative-border bg-negative-bg text-negative-ink",
  warning: "border-warning-border bg-warning-bg text-warning-ink",
  info: "border-info-border bg-info-bg text-info-ink",
  neutral: "border-neutral-border bg-neutral-bg text-neutral-ink",
};

export interface BadgeProps {
  tone?: SemanticTone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = "neutral", children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-[var(--radius-badge)] border px-2 py-0.5 text-[11px] font-semibold tracking-tight whitespace-nowrap",
        TONE_MAP[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
