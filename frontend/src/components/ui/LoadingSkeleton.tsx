import { cn } from "@/lib/cn";

export function LoadingSkeleton({
  variant = "card",
  className,
}: {
  variant?: "page" | "card" | "chart" | "rows";
  className?: string;
}) {
  if (variant === "page") {
    return (
      <div className={cn("space-y-5 animate-pulse", className)}>
        <div className="h-24 rounded-xl border border-hairline bg-surface" />
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="h-72 rounded-xl border border-hairline bg-surface" />
          <div className="h-72 rounded-xl border border-hairline bg-surface" />
        </div>
      </div>
    );
  }
  if (variant === "chart") {
    return (
      <div
        className={cn(
          "h-[320px] w-full animate-pulse rounded-xl border border-hairline bg-subtle/60",
          className,
        )}
      />
    );
  }
  if (variant === "rows") {
    return (
      <div className={cn("space-y-2.5 animate-pulse", className)}>
        {[0, 1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className="h-10 rounded-lg border border-hairline bg-subtle/50"
          />
        ))}
      </div>
    );
  }
  return (
    <div
      className={cn(
        "h-36 w-full animate-pulse rounded-xl border border-hairline bg-surface",
        className,
      )}
    />
  );
}
