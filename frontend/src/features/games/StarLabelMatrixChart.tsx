"use client";

import { useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { EChartBase } from "@/components/charts/EChartBase";
import {
  buildTooltipStyle,
  CHART_FONT_MONO,
  CHART_FONT_SANS,
  getChartPalette,
} from "@/components/charts/chartTheme";
import { formatNumber } from "@/lib/formatters";
import { useDeskStore } from "@/stores/useDeskStore";
import type { StarLabelRow } from "@/types/sentiment";

export function StarLabelMatrixChart({
  rows,
  title = "Điểm sao (1–5★) vs Nhãn cảm xúc thực tế",
  subtitle = "Làm rõ hiện tượng lệch sao: nhiều đánh giá 4–5 sao nhưng nội dung văn bản vẫn mang khiếu nại tiêu cực.",
  height = 310,
}: {
  rows: StarLabelRow[];
  title?: string;
  subtitle?: string;
  height?: number;
}) {
  const deskTheme = useDeskStore((s) => s.deskTheme);
  const palette = getChartPalette(deskTheme);
  const [unit, setUnit] = useState<"pct" | "count">("pct");

  const option = useMemo<EChartsOption>(() => {
    const categories = rows.map((r) => `${r.score} sao`);
    const isPct = unit === "pct";

    return {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        ...buildTooltipStyle(palette),
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          if (!list.length) return "";
          const idx = (list[0] as { dataIndex?: number }).dataIndex ?? 0;
          const row = rows[idx];
          if (!row) return "";
          return [
            `<div style="font-weight:600;margin-bottom:6px">${row.score} sao · ${formatNumber(row.total)} review</div>`,
            `<div><span style="color:${palette.negative}">●</span> Tiêu cực: <b>${formatNumber(row.negative)}</b> (${row.negative_rate.toFixed(1)}%)</div>`,
            `<div><span style="color:${palette.positive}">●</span> Tích cực: <b>${formatNumber(row.positive)}</b> (${row.positive_rate.toFixed(1)}%)</div>`,
            `<div><span style="color:${palette.neutral}">●</span> Không liên quan: <b>${formatNumber(row.irrelevant)}</b> (${row.irrelevant_rate.toFixed(1)}%)</div>`,
          ].join("");
        },
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: palette.textSecondary, fontFamily: CHART_FONT_SANS, fontSize: 12 },
        itemWidth: 12,
        itemHeight: 8,
      },
      grid: { left: 54, right: 20, top: 38, bottom: 32 },
      xAxis: {
        type: "category",
        data: categories,
        axisLine: { lineStyle: { color: palette.hairline } },
        axisTick: { show: false },
        axisLabel: { color: palette.textSecondary, fontFamily: CHART_FONT_SANS, fontSize: 12 },
      },
      yAxis: {
        type: "value",
        max: isPct ? 100 : undefined,
        splitLine: { lineStyle: { color: palette.hairline } },
        axisLabel: {
          color: palette.textMuted,
          fontFamily: CHART_FONT_MONO,
          fontSize: 11,
          formatter: isPct ? "{value}%" : (v: number) => formatNumber(v),
        },
      },
      series: [
        {
          name: "Tiêu cực",
          type: "bar",
          stack: "total",
          barWidth: 42,
          itemStyle: { color: palette.negative },
          data: rows.map((r) => (isPct ? r.negative_rate : r.negative)),
        },
        {
          name: "Tích cực",
          type: "bar",
          stack: "total",
          barWidth: 42,
          itemStyle: { color: palette.positive },
          data: rows.map((r) => (isPct ? r.positive_rate : r.positive)),
        },
        {
          name: "Không liên quan",
          type: "bar",
          stack: "total",
          barWidth: 42,
          itemStyle: { color: palette.neutral, borderRadius: [4, 4, 0, 0] },
          data: rows.map((r) => (isPct ? r.irrelevant_rate : r.irrelevant)),
        },
      ],
    };
  }, [rows, unit, palette]);

  return (
    <section className="dash-card">
      <div className="dash-card-header">
        <div>
          <h2 className="dash-card-title">{title}</h2>
          <p className="dash-card-subtitle">{subtitle}</p>
        </div>
        <div className="market-segments">
          <button
            type="button"
            aria-pressed={unit === "pct"}
            onClick={() => setUnit("pct")}
          >
            Tỷ lệ %
          </button>
          <button
            type="button"
            aria-pressed={unit === "count"}
            onClick={() => setUnit("count")}
          >
            Số lượng
          </button>
        </div>
      </div>
      <div className="dash-card-body">
        <EChartBase option={option} height={height} ariaLabel={title} />
      </div>
    </section>
  );
}
