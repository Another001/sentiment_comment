import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost" | "danger";
  size?: "sm" | "md";
  children: ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  children,
  ...rest
}: ButtonProps) {
  const variantClass = {
    primary:
      "border-info-mark bg-info-mark text-white hover:opacity-90",
    secondary:
      "border-hairline bg-surface text-ink hover:bg-subtle hover:border-hairline-strong",
    ghost:
      "border-transparent bg-transparent text-ink-secondary hover:bg-subtle hover:text-ink",
    danger:
      "border-negative-border bg-negative-bg text-negative-ink hover:opacity-90",
  }[variant];

  const sizeClass = size === "sm" ? "h-8 px-2.5 text-xs" : "h-9 px-3.5 text-[13px]";

  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] border font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap",
        variantClass,
        sizeClass,
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
