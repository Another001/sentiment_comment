export const CHART_COLORS_LIGHT = {
  canvas: "#F6F8FB",
  surface: "#FFFFFF",
  subtle: "#F1F5F9",
  hairline: "#E2E8F0",
  borderStrong: "#CBD5E1",

  textPrimary: "#0F172A",
  textSecondary: "#334155",
  textMuted: "#64748B",

  positive: "#0D9488",
  positiveInk: "#0F766E",
  negative: "#DC2626",
  negativeInk: "#B91C1C",
  warning: "#D97706",
  warningInk: "#92400E",
  info: "#2563EB",
  infoInk: "#1D4ED8",
  neutral: "#64748B",
} as const;

export const CHART_COLORS_DARK = {
  canvas: "#0D1117",
  surface: "#151B23",
  subtle: "#1C232E",
  hairline: "rgba(240, 246, 252, 0.09)",
  borderStrong: "rgba(240, 246, 252, 0.17)",

  textPrimary: "#F0F6FC",
  textSecondary: "#B1BAC4",
  textMuted: "#8B949E",

  positive: "#0D9488",
  positiveInk: "#2DD4BF",
  negative: "#EF4444",
  negativeInk: "#F87171",
  warning: "#F59E0B",
  warningInk: "#FBBF24",
  info: "#3B82F6",
  infoInk: "#60A5FA",
  neutral: "#8B949E",
} as const;

export type ChartPalette = { [K in keyof typeof CHART_COLORS_LIGHT]: string };

export function getChartPalette(mode: "dark" | "light"): ChartPalette {
  return mode === "dark" ? CHART_COLORS_DARK : CHART_COLORS_LIGHT;
}

export const CHART_FONT_SANS =
  '"Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

export const CHART_FONT_MONO =
  '"JetBrains Mono", "SFMono-Regular", Consolas, monospace';

export function buildTooltipStyle(palette: ChartPalette) {
  return {
    backgroundColor: palette.surface,
    borderColor: palette.borderStrong,
    borderWidth: 1,
    textStyle: {
      color: palette.textPrimary,
      fontFamily: CHART_FONT_SANS,
      fontSize: 12,
    },
    extraCssText: "box-shadow: none; border-radius: 8px; padding: 10px 12px;",
  };
}
