"use client";

import { Fragment, useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { Award, ChevronDown, ChevronRight } from "lucide-react";
import { EChartBase } from "@/components/charts/EChartBase";
import {
  buildTooltipStyle,
  CHART_FONT_MONO,
  CHART_FONT_SANS,
  getChartPalette,
} from "@/components/charts/chartTheme";
import { Badge } from "@/components/ui/Badge";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { apiFetch } from "@/lib/api";
import { formatNumber, sentimentDisplayLabel, sentimentToTone } from "@/lib/formatters";
import { useDeskStore } from "@/stores/useDeskStore";
import type { BenchmarkSummaryResponse, ModelBenchmarkItem } from "@/types/sentiment";
import { useQuery } from "@tanstack/react-query";

function renderCvFloorBadge(m: ModelBenchmarkItem) {
  if (m.meets_cv_floor === true) {
    return <Badge tone="positive">Đạt ({m.cv_precision_neg?.toFixed(4)})</Badge>;
  }
  if (m.meets_cv_floor === false) {
    return <Badge tone="negative">Không ({m.cv_precision_neg?.toFixed(4)})</Badge>;
  }
  return <Badge tone="neutral">Chưa chạy CV (Balanced)</Badge>;
}

export function ModelComparisonView() {
  const deskTheme = useDeskStore((s) => s.deskTheme);
  const palette = getChartPalette(deskTheme);
  const [expandedKey, setExpandedKey] = useState<string>("logistic_regression");

  const bmQuery = useQuery({
    queryKey: ["benchmark-summary"],
    queryFn: () => apiFetch<BenchmarkSummaryResponse>("benchmark/summary"),
  });

  const chartOption = useMemo<EChartsOption | null>(() => {
    const models = bmQuery.data?.models;
    if (!models) return null;

    return {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        ...buildTooltipStyle(palette),
      },
      legend: {
        top: 0,
        right: 0,
        textStyle: { color: palette.textSecondary, fontFamily: CHART_FONT_SANS, fontSize: 12 },
        itemWidth: 12,
        itemHeight: 8,
      },
      grid: { left: 50, right: 20, top: 40, bottom: 52 },
      xAxis: {
        type: "category",
        data: models.map((m) =>
          m.name === "Multinomial Naive Bayes"
            ? "Multinomial NB"
            : m.name === "K-Nearest Neighbors"
              ? "KNN (k=15)"
              : m.name,
        ),
        axisLine: { lineStyle: { color: palette.hairline } },
        axisTick: { show: false },
        axisLabel: {
          color: palette.textSecondary,
          fontFamily: CHART_FONT_SANS,
          fontSize: 11.5,
          interval: 0,
        },
      },
      yAxis: {
        type: "value",
        min: 0.4,
        max: 1.0,
        splitLine: { lineStyle: { color: palette.hairline } },
        axisLabel: {
          color: palette.textMuted,
          fontFamily: CHART_FONT_MONO,
          fontSize: 11,
          formatter: (v: number) => v.toFixed(2),
        },
      },
      series: [
        {
          name: "F2 tiêu cực",
          type: "bar",
          barMaxWidth: 24,
          itemStyle: { color: palette.info, borderRadius: [4, 4, 0, 0] },
          data: models.map((m) => m.f2_neg),
        },
        {
          name: "Accuracy",
          type: "bar",
          barMaxWidth: 24,
          itemStyle: { color: palette.positive, borderRadius: [4, 4, 0, 0] },
          data: models.map((m) => m.accuracy),
        },
        {
          name: "Macro-F1",
          type: "bar",
          barMaxWidth: 24,
          itemStyle: { color: palette.warning, borderRadius: [4, 4, 0, 0] },
          data: models.map((m) => m.macro_f1),
        },
      ],
    };
  }, [bmQuery.data, palette]);

  if (bmQuery.isLoading) return <LoadingSkeleton variant="page" />;
  if (bmQuery.isError || !bmQuery.data) {
    return (
      <ErrorBanner
        title="Không tải được dữ liệu so sánh mô hình"
        message={
          bmQuery.error instanceof Error
            ? bmQuery.error.message
            : "Lỗi kết nối API."
        }
      />
    );
  }

  const data = bmQuery.data;
  const champion = data.models.find((m) => m.is_champion) ?? data.models[0];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-ink">
          Đối chiếu hiệu năng 6 mô hình học máy
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Đánh giá độc lập trên tập kiểm tra {formatNumber(data.test_size)} bình luận (split theo tên game,{" "}
          <span className="font-mono">random_state={data.random_state}</span>, {formatNumber(data.train_size)} mẫu huấn luyện).
        </p>
      </div>

      {champion ? (
        <div className="health-summary">
          <div className="health-stat" data-tone="info">
            <span>Mô hình chủ lực</span>
            <strong className="text-[22px]">{champion.name}</strong>
            <small>Duy nhất đạt sàn Precision CV ≥ 0,85</small>
          </div>
          <div className="health-stat" data-tone="ok">
            <span>F2 tiêu cực (Test)</span>
            <strong>{champion.f2_neg.toFixed(4)}</strong>
            <small>Ưu tiên Recall lớp tiêu cực gấp 2 lần</small>
          </div>
          <div className="health-stat" data-tone="ok">
            <span>Macro-F1 (Test)</span>
            <strong>{champion.macro_f1.toFixed(4)}</strong>
            <small>Accuracy: {(champion.accuracy * 100).toFixed(2)}%</small>
          </div>
          <div className="health-stat" data-tone="warning">
            <span>Recall / Precision tiêu cực</span>
            <strong>
              {(champion.recall_neg * 100).toFixed(0)}% / {(champion.precision_neg * 100).toFixed(0)}%
            </strong>
            <small>CV Precision: {champion.cv_precision_neg?.toFixed(4)}</small>
          </div>
        </div>
      ) : null}

      {/* Biểu đồ cột so sánh nhóm ECharts */}
      <section className="dash-card">
        <div className="dash-card-header">
          <div>
            <h2 className="dash-card-title">
              So sánh 6 mô hình trên 3 độ đo (F2 tiêu cực, Accuracy, Macro-F1)
            </h2>
            <p className="dash-card-subtitle">
              Nhóm mô hình tuyến tính (Logistic Regression, LinearSVC) vượt trội rõ rệt trên không gian n-gram thưa.
            </p>
          </div>
        </div>
        <div className="dash-card-body">
          <EChartBase
            option={chartOption}
            height={340}
            ariaLabel="Biểu đồ cột so sánh 6 mô hình trên F2 tiêu cực, Accuracy và Macro-F1"
          />
        </div>
      </section>

      {/* Bảng xếp hạng 6 mô hình */}
      <section className="dash-card">
        <div className="dash-card-header">
          <div>
            <h2 className="dash-card-title">
              Bảng xếp hạng chi tiết trên tập Test (N = {formatNumber(data.test_size)})
            </h2>
            <p className="dash-card-subtitle">
              Bấm vào từng dòng mô hình để mở báo cáo Precision / Recall / F1 của cả 3 lớp cảm xúc.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-subtle text-ink-muted">
              <tr>
                <th className="border-b border-hairline px-4 py-2.5 font-semibold">Mô hình</th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  F2 tiêu cực
                </th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  Accuracy
                </th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  Macro-F1
                </th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  Recall neg.
                </th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  Prec. neg.
                </th>
                <th className="border-b border-hairline px-4 py-2.5 text-right font-semibold">
                  Đạt sàn CV 0,85?
                </th>
              </tr>
            </thead>
            <tbody>
              {data.models.map((m) => {
                const isOpen = expandedKey === m.key;
                return (
                  <Fragment key={m.key}>
                    <tr
                      onClick={() => setExpandedKey(isOpen ? "" : m.key)}
                      className="border-b border-hairline hover:bg-subtle/40 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {isOpen ? (
                            <ChevronDown className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-ink-muted shrink-0" />
                          )}
                          <span className="font-semibold text-ink">{m.name}</span>
                          {m.is_champion ? (
                            <Badge tone="info">
                              <Award className="h-3 w-3" aria-hidden="true" />
                              Chủ lực
                            </Badge>
                          ) : null}
                          {m.convergence_warning ? (
                            <Badge tone="warning">Cảnh báo hội tụ</Badge>
                          ) : null}
                        </div>
                        <div className="pl-5.5 text-[11px] text-ink-muted">{m.family}</div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold text-ink">
                        {m.f2_neg.toFixed(4)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-ink-secondary">
                        {m.accuracy.toFixed(4)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-ink-secondary">
                        {m.macro_f1.toFixed(4)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-ink-secondary">
                        {m.recall_neg.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-ink-secondary">
                        {m.precision_neg.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right">{renderCvFloorBadge(m)}</td>
                    </tr>

                    {isOpen ? (
                      <tr className="border-b border-hairline bg-canvas/70">
                        <td colSpan={7} className="px-6 py-4">
                          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                            <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
                              <table className="w-full border-collapse text-left text-xs">
                                <thead className="bg-subtle text-ink-muted">
                                  <tr>
                                    <th className="border-b border-hairline px-3 py-2 font-semibold">
                                      Nhãn lớp
                                    </th>
                                    <th className="border-b border-hairline px-3 py-2 text-right font-semibold">
                                      Precision
                                    </th>
                                    <th className="border-b border-hairline px-3 py-2 text-right font-semibold">
                                      Recall
                                    </th>
                                    <th className="border-b border-hairline px-3 py-2 text-right font-semibold">
                                      F1-score
                                    </th>
                                    <th className="border-b border-hairline px-3 py-2 text-right font-semibold">
                                      Support
                                    </th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {m.class_report.map((row) => (
                                    <tr
                                      key={row.label}
                                      className="border-b border-hairline last:border-b-0"
                                    >
                                      <td className="px-3 py-2">
                                        <Badge tone={sentimentToTone(row.label)}>
                                          {sentimentDisplayLabel(row.label)}
                                        </Badge>
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono text-ink-secondary">
                                        {row.precision.toFixed(2)}
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono text-ink-secondary">
                                        {row.recall.toFixed(2)}
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono font-semibold text-ink">
                                        {row.f1.toFixed(2)}
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono text-ink-muted">
                                        {formatNumber(row.support)}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            <div className="flex flex-col justify-center rounded-lg border border-hairline bg-surface p-4 text-xs leading-relaxed text-ink-secondary">
                              <p className="font-semibold text-ink">Nhận định thực nghiệm</p>
                              <p className="mt-1.5">{m.note}</p>
                              <p className="mt-2 font-mono text-[11px] text-ink-muted">
                                Weighted F1: {m.weighted_f1.toFixed(2)}
                              </p>
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
