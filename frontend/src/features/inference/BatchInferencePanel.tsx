"use client";

import { useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { Download, FileSpreadsheet, Play, Upload } from "lucide-react";
import { EChartBase } from "@/components/charts/EChartBase";
import {
  buildTooltipStyle,
  CHART_FONT_MONO,
  CHART_FONT_SANS,
  getChartPalette,
} from "@/components/charts/chartTheme";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { apiPostForm, apiPostJson } from "@/lib/api";
import {
  formatNumber,
  sentimentDisplayLabel,
  sentimentToTone,
} from "@/lib/formatters";
import { useDeskStore } from "@/stores/useDeskStore";
import type {
  BatchResponse,
  CsvPreviewResponse,
  ModelMetadata,
} from "@/types/sentiment";

const SAMPLE_BATCH_TEXT = [
  "Love this game, best graphics and super smooth gameplay!",
  "Fun game but WAY TOO MANY ADS after every single round",
  "Crashes on startup since the last update, completely unplayable",
  "❤️❤️❤️",
  "When is the next seasonal event starting?",
  "It's okay, nothing special honestly",
].join("\n");

export function BatchInferencePanel({ models }: { models: ModelMetadata[] }) {
  const deskTheme = useDeskStore((s) => s.deskTheme);
  const palette = getChartPalette(deskTheme);

  const [inputMode, setInputMode] = useState<"lines" | "csv">("lines");
  const [selectedModel, setSelectedModel] = useState("logistic_regression");
  const [rawLines, setRawLines] = useState(SAMPLE_BATCH_TEXT);

  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvPreview, setCsvPreview] = useState<CsvPreviewResponse | null>(null);
  const [textColumn, setTextColumn] = useState("");

  const [batchResult, setBatchResult] = useState<BatchResponse | null>(null);
  const [labelFilter, setLabelFilter] = useState<string>("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedLines = useMemo(
    () =>
      rawLines
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0),
    [rawLines],
  );

  const handleFileChange = async (file: File | null) => {
    setCsvFile(file);
    setCsvPreview(null);
    setBatchResult(null);
    setError(null);
    if (!file) return;

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const prev = await apiPostForm<CsvPreviewResponse>(
        "inference/csv-preview",
        formData,
      );
      setCsvPreview(prev);
      setTextColumn(prev.suggested_text_column ?? prev.columns[0] ?? "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đọc tệp CSV.");
    } finally {
      setLoading(false);
    }
  };

  const runBatch = async () => {
    setError(null);
    setLoading(true);
    try {
      if (inputMode === "lines") {
        if (parsedLines.length === 0) {
          throw new Error("Hãy nhập ít nhất 1 bình luận (mỗi dòng 1 câu).");
        }
        if (parsedLines.length > 2000) {
          throw new Error("Giới hạn tối đa 2.000 dòng mỗi lượt.");
        }
        const res = await apiPostJson<BatchResponse>("inference/batch", {
          texts: parsedLines,
          model_key: selectedModel,
        });
        setBatchResult(res);
      } else {
        if (!csvFile || !textColumn) {
          throw new Error("Vui lòng tải tệp CSV và chọn cột chứa nội dung bình luận.");
        }
        if (csvPreview && csvPreview.total_rows > 2000) {
          throw new Error(
            `Tệp CSV có ${formatNumber(csvPreview.total_rows)} dòng, vượt giới hạn 2.000 dòng/lượt.`,
          );
        }
        const formData = new FormData();
        formData.append("file", csvFile);
        formData.append("text_column", textColumn);
        formData.append("model_key", selectedModel);
        const res = await apiPostForm<BatchResponse>(
          "inference/batch-csv",
          formData,
        );
        setBatchResult(res);
      }
      setLabelFilter("all");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi phân tích hàng loạt.");
    } finally {
      setLoading(false);
    }
  };

  const chartOption = useMemo<EChartsOption | null>(() => {
    if (!batchResult) return null;
    const { counts } = batchResult.summary;
    const categories = ["Tiêu cực", "Tích cực", "Không liên quan"];
    const values = [
      { value: counts["tiêu cực"] ?? 0, itemStyle: { color: palette.negative } },
      { value: counts["tích cực"] ?? 0, itemStyle: { color: palette.positive } },
      { value: counts["không liên quan"] ?? 0, itemStyle: { color: palette.neutral } },
    ];
    return {
      backgroundColor: "transparent",
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
        ...buildTooltipStyle(palette),
      },
      grid: { left: 110, right: 48, top: 18, bottom: 24 },
      xAxis: {
        type: "value",
        splitLine: { lineStyle: { color: palette.hairline } },
        axisLabel: { color: palette.textMuted, fontFamily: CHART_FONT_MONO, fontSize: 11 },
      },
      yAxis: {
        type: "category",
        data: categories,
        inverse: true,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: palette.textSecondary, fontFamily: CHART_FONT_SANS, fontSize: 12 },
      },
      series: [
        {
          type: "bar",
          data: values,
          barWidth: 22,
          borderRadius: [0, 6, 6, 0],
          label: {
            show: true,
            position: "right",
            color: palette.textPrimary,
            fontFamily: CHART_FONT_MONO,
            fontSize: 11,
          },
        },
      ],
    };
  }, [batchResult, palette]);

  const filteredRows = useMemo(() => {
    if (!batchResult) return [];
    if (labelFilter === "all") return batchResult.results;
    return batchResult.results.filter((r) => r.label === labelFilter);
  }, [batchResult, labelFilter]);

  const exportCsv = () => {
    if (!batchResult) return;
    const escapeCell = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const header = ["index", "text", "cleaned_text", "label", "source", "confidence"];
    const rows = batchResult.results.map((r) =>
      [
        String(r.index + 1),
        escapeCell(r.text),
        escapeCell(r.cleaned_text),
        escapeCell(r.label),
        escapeCell(r.source),
        r.confidence.toFixed(4),
      ].join(","),
    );
    const csvContent = "\uFEFF" + [header.join(","), ...rows].join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sentiment-batch-${batchResult.model_key}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <section className="dash-card">
        <div className="dash-card-header">
          <div>
            <h2 className="dash-card-title">Phân tích hàng loạt (Batch Inference)</h2>
            <p className="dash-card-subtitle">
              Dán nhiều dòng bình luận hoặc tải tệp .csv (tối đa 2.000 dòng/lượt) để phân loại và xuất kết quả.
            </p>
          </div>
          <div className="market-segments">
            <button
              type="button"
              aria-pressed={inputMode === "lines"}
              onClick={() => setInputMode("lines")}
            >
              Dán nhiều dòng
            </button>
            <button
              type="button"
              aria-pressed={inputMode === "csv"}
              onClick={() => setInputMode("csv")}
            >
              Tải tệp .CSV
            </button>
          </div>
        </div>

        <div className="dash-card-body space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2.5 text-xs font-medium text-ink-muted">
              <span>Mô hình áp dụng</span>
              <select
                aria-label="Chọn mô hình phân tích hàng loạt"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                className="h-9 rounded-lg border border-hairline bg-canvas px-3 text-[13px] font-medium text-ink"
              >
                {models.map((m) => {
                  const available = m.size_mb > 0;
                  return (
                    <option key={m.key} value={m.key} disabled={!available}>
                      {m.name}{" "}
                      {available
                        ? `(${m.size_mb} MB)`
                        : "(Chưa có tệp - xem README)"}
                    </option>
                  );
                })}
              </select>
            </label>

            <span className="font-mono text-xs text-ink-muted tabular-nums">
              {inputMode === "lines"
                ? `${formatNumber(parsedLines.length)} / 2.000 dòng`
                : csvPreview
                  ? `${formatNumber(csvPreview.total_rows)} / 2.000 dòng`
                  : "Chưa chọn tệp"}
            </span>
          </div>

          {inputMode === "lines" ? (
            <textarea
              rows={7}
              value={rawLines}
              onChange={(e) => setRawLines(e.target.value)}
              placeholder="Mỗi dòng một bình luận..."
              className="w-full rounded-xl border border-hairline bg-canvas p-3.5 font-mono text-xs leading-relaxed text-ink focus:border-info-mark focus:outline-none"
            />
          ) : (
            <div className="space-y-4 rounded-xl border border-dashed border-hairline-strong bg-canvas p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 rounded-lg border border-hairline bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-subtle cursor-pointer">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{csvFile ? csvFile.name : "Chọn tệp .csv từ máy tính"}</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="sr-only"
                    onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
                  />
                </label>

                {csvPreview ? (
                  <label className="flex items-center gap-2 text-xs text-ink-muted">
                    <span>Cột chứa bình luận:</span>
                    <select
                      value={textColumn}
                      onChange={(e) => setTextColumn(e.target.value)}
                      className="h-8 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-ink"
                    >
                      {csvPreview.columns.map((col) => (
                        <option key={col} value={col}>
                          {col}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>

              {csvPreview && csvPreview.sample_rows.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-hairline bg-surface">
                  <div className="flex items-center gap-2 border-b border-hairline px-3 py-2 text-[11px] font-medium text-ink-muted">
                    <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Xem trước 5 dòng đầu ({formatNumber(csvPreview.total_rows)} dòng)</span>
                  </div>
                  <table className="w-full border-collapse text-left text-[11.5px]">
                    <thead className="bg-subtle text-ink-muted">
                      <tr>
                        {csvPreview.columns.slice(0, 6).map((c) => (
                          <th key={c} className="border-b border-hairline px-3 py-1.5 font-semibold">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {csvPreview.sample_rows.map((row, idx) => (
                        <tr key={idx} className="border-b border-hairline last:border-b-0">
                          {csvPreview.columns.slice(0, 6).map((c) => (
                            <td
                              key={c}
                              className="max-w-[240px] truncate px-3 py-1.5 text-ink-secondary"
                            >
                              {row[c]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          )}

          <div className="flex justify-end">
            <Button variant="primary" disabled={loading} onClick={() => void runBatch()}>
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              {loading ? "Đang chạy hàng loạt..." : "Chạy phân tích hàng loạt"}
            </Button>
          </div>
        </div>
      </section>

      {error ? <ErrorBanner title="Lỗi phân tích hàng loạt" message={error} /> : null}

      {batchResult ? (
        <div className="space-y-5">
          <div className="health-summary">
            <div className="health-stat" data-tone="info">
              <span>Tổng số bình luận</span>
              <strong>{formatNumber(batchResult.summary.total)}</strong>
              <small>Xử lý trong {batchResult.latency_ms.toFixed(1)} ms</small>
            </div>
            <div className="health-stat" data-tone="error">
              <span>Tiêu cực</span>
              <strong>{formatNumber(batchResult.summary.counts["tiêu cực"] ?? 0)}</strong>
              <small>{batchResult.summary.percentages["tiêu cực"]?.toFixed(1)}%</small>
            </div>
            <div className="health-stat" data-tone="ok">
              <span>Tích cực</span>
              <strong>{formatNumber(batchResult.summary.counts["tích cực"] ?? 0)}</strong>
              <small>{batchResult.summary.percentages["tích cực"]?.toFixed(1)}%</small>
            </div>
            <div className="health-stat" data-tone="warning">
              <span>Không liên quan</span>
              <strong>{formatNumber(batchResult.summary.counts["không liên quan"] ?? 0)}</strong>
              <small>Guard ngắt sớm: {batchResult.summary.guard_count} dòng</small>
            </div>
          </div>

          <section className="dash-card">
            <div className="dash-card-header">
              <div>
                <h3 className="dash-card-title">Phân bố kết quả theo 3 nhãn</h3>
                <p className="dash-card-subtitle">
                  Mô hình sử dụng: {batchResult.model_name}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={exportCsv}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Tải CSV kết quả
              </Button>
            </div>
            <div className="dash-card-body">
              <EChartBase
                option={chartOption}
                height={180}
                ariaLabel="Biểu đồ phân bố kết quả phân tích hàng loạt"
              />
            </div>
          </section>

          <section className="dash-card">
            <div className="dash-card-header">
              <h3 className="dash-card-title">
                Chi tiết từng dòng ({formatNumber(filteredRows.length)})
              </h3>
              <div className="market-segments">
                {[
                  { id: "all", label: "Tất cả" },
                  { id: "tiêu cực", label: "Tiêu cực" },
                  { id: "tích cực", label: "Tích cực" },
                  { id: "không liên quan", label: "Không liên quan" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={labelFilter === tab.id}
                    onClick={() => setLabelFilter(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="max-h-[460px] overflow-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="sticky top-0 bg-subtle text-ink-muted">
                  <tr>
                    <th className="border-b border-hairline px-4 py-2.5 font-semibold">#</th>
                    <th className="border-b border-hairline px-4 py-2.5 font-semibold">
                      Bình luận gốc
                    </th>
                    <th className="border-b border-hairline px-4 py-2.5 font-semibold">
                      Nhãn dự đoán
                    </th>
                    <th className="border-b border-hairline px-4 py-2.5 font-semibold">Nguồn</th>
                    <th className="border-b border-hairline px-4 py-2.5 text-right font-semibold">
                      Độ tin cậy / Biên
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRows.map((row) => (
                    <tr
                      key={row.index}
                      className="border-b border-hairline last:border-b-0 hover:bg-subtle/40"
                    >
                      <td className="px-4 py-2.5 font-mono text-ink-muted">
                        {row.index + 1}
                      </td>
                      <td className="max-w-[520px] px-4 py-2.5 text-ink">
                        <div className="line-clamp-2">{row.text || "(chuỗi rỗng)"}</div>
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={sentimentToTone(row.label)}>
                          {sentimentDisplayLabel(row.label)}
                        </Badge>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-[11px] text-ink-muted">
                        {row.source}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-ink-secondary">
                        {row.score_type === "svm_margin"
                          ? row.confidence.toFixed(3)
                          : `${(row.confidence * 100).toFixed(1)}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
