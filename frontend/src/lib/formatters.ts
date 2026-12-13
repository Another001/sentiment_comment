import type { SentimentLabel, SemanticTone } from "@/types/sentiment";

export function sentimentToTone(label: string): SemanticTone {
  if (label === "tích cực") return "positive";
  if (label === "tiêu cực") return "negative";
  return "neutral";
}

export function sentimentDisplayLabel(label: SentimentLabel | string): string {
  if (label === "tích cực") return "Tích cực";
  if (label === "tiêu cực") return "Tiêu cực";
  if (label === "không liên quan") return "Không liên quan";
  return label;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("vi-VN").format(value);
}

export function formatCompactInstall(install: number): string {
  if (install >= 1_000_000_000) return `${(install / 1_000_000_000).toFixed(1)}B+`;
  if (install >= 1_000_000) return `${Math.round(install / 1_000_000)}M+`;
  if (install >= 1_000) return `${Math.round(install / 1_000)}K+`;
  return String(install);
}

export function formatPct(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

export function formatShortDate(iso: string): string {
  if (!iso) return "—";
  return iso.slice(0, 10);
}
