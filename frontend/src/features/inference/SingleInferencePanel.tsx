"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Cpu,
  History,
  Play,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { apiPostJson } from "@/lib/api";
import { cn } from "@/lib/cn";
import { sentimentDisplayLabel, sentimentToTone } from "@/lib/formatters";
import { useDeskStore } from "@/stores/useDeskStore";
import type {
  CompareResponse,
  ModelMetadata,
  PredictResponse,
  PresetCase,
  SentimentLabel,
  TokenAttribution,
} from "@/types/sentiment";

const ORDERED_LABELS: SentimentLabel[] = ["tiêu cực", "tích cực", "không liên quan"];

const STAT_META: Array<{ key: string; label: string; desc: string }> = [
  { key: "word_count", label: "Số từ", desc: "Số từ đếm trên văn bản thô" },
  { key: "character_count", label: "Số ký tự", desc: "Tổng ký tự gồm khoảng trắng & dấu câu" },
  { key: "average_word_length", label: "Độ dài từ TB", desc: "Số ký tự trung bình mỗi từ" },
  { key: "stopwords_count", label: "Số từ dừng", desc: "Từ nối/phủ định (no, not, but...)" },
  { key: "special_characters_count", label: "Ký tự đặc biệt", desc: "Dấu câu (!, ?) và emoji" },
  { key: "numeric_values_count", label: "Số chữ số", desc: "Tổng ký tự số 0-9 (vd điểm 5/10)" },
  { key: "uppercase_words_count", label: "Từ viết hoa", desc: "Số từ >1 chữ cái viết hoa toàn bộ" },
];

function renderHighlightedCleanText(
  cleanedText: string,
  attributions: TokenAttribution[],
) {
  if (!cleanedText) {
    return <span className="italic text-ink-muted">(Chuỗi rỗng sau tiền xử lý)</span>;
  }
  const attrMap = new Map<string, TokenAttribution>();
  for (const attr of attributions) {
    if (!attr.token.includes(" ")) {
      attrMap.set(attr.token.toLowerCase(), attr);
    }
  }

  return cleanedText.split(/\s+/).map((word, idx) => {
    const match = attrMap.get(word.toLowerCase());
    if (!match || Math.abs(match.impact) < 0.05) {
      return (
        <span key={idx} className="mr-1.5 inline-block">
          {word}
        </span>
      );
    }
    const toneClass =
      match.direction === "tích cực"
        ? "bg-positive-bg text-positive-ink border-positive-border"
        : match.direction === "tiêu cực"
          ? "bg-negative-bg text-negative-ink border-negative-border"
          : "bg-neutral-bg text-neutral-ink border-neutral-border";
    return (
      <span
        key={idx}
        title={`${sentimentDisplayLabel(match.direction)} (${match.impact >= 0 ? "+" : ""}${match.impact.toFixed(3)})`}
        className={cn(
          "mr-1.5 mb-1 inline-block rounded border px-1.5 py-0.5 font-medium",
          toneClass,
        )}
      >
        {word}
      </span>
    );
  });
}

function getBarColorClass(label: string): string {
  if (label === "tích cực") return "bg-positive-mark";
  if (label === "tiêu cực") return "bg-negative-mark";
  return "bg-neutral-mark";
}

export function SingleInferencePanel({
  models,
  presets,
}: {
  models: ModelMetadata[];
  presets: PresetCase[];
}) {
  const searchParams = useSearchParams();
  const addHistoryItem = useDeskStore((s) => s.addHistoryItem);
  const sessionHistory = useDeskStore((s) => s.sessionHistory);
  const clearHistory = useDeskStore((s) => s.clearHistory);

  const [runMode, setRunMode] = useState<"single" | "compare">("single");
  const [selectedModel, setSelectedModel] = useState<string>("logistic_regression");
  const [compareModels, setCompareModels] = useState<string[]>([
    "logistic_regression",
    "linear_svc",
    "multinomial_nb",
    "decision_tree",
    "knn",
  ]);
  const [text, setText] = useState<string>(
    "Fun game but WAY TOO MANY ADS! Literally an ad after every single round, delete it after 1 round because of the ads",
  );
  const [sourceGame, setSourceGame] = useState<string | null>(null);

  const [singleResult, setSingleResult] = useState<PredictResponse | null>(null);
  const [compareResult, setCompareResult] = useState<CompareResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const qText = searchParams.get("text");
    const qGame = searchParams.get("game");
    if (qText !== null) {
      setText(qText);
      setSourceGame(qGame);
      void executePredict(qText, "single", selectedModel, compareModels);
    } else {
      // Chạy sẵn 1 ca mẫu lúc mở trang để giao diện có dữ liệu trực quan ngay
      void executePredict(
        "Fun game but WAY TOO MANY ADS! Literally an ad after every single round, delete it after 1 round because of the ads",
        "single",
        "logistic_regression",
        compareModels,
        false,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  async function executePredict(
    inputText: string,
    modeOverride?: "single" | "compare",
    modelOverride?: string,
    compareListOverride?: string[],
    recordHistory = true,
  ) {
    const activeMode = modeOverride ?? runMode;
    const activeModel = modelOverride ?? selectedModel;
    const activeCompare = compareListOverride ?? compareModels;

    setLoading(true);
    setError(null);
    try {
      if (activeMode === "single") {
        const res = await apiPostJson<PredictResponse>("inference/predict", {
          text: inputText,
          model_key: activeModel,
        });
        setSingleResult(res);
        setCompareResult(null);
        if (recordHistory) {
          const conf =
            res.proba?.[res.label] ??
            res.decision_scores?.[res.label] ??
            null;
          addHistoryItem({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: new Date().toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
            text: inputText,
            label: res.label,
            model_key: res.model_key,
            model_name: res.model_name,
            source: res.source,
            confidence: conf,
          });
        }
      } else {
        const res = await apiPostJson<CompareResponse>("inference/compare", {
          text: inputText,
          model_keys: activeCompare,
        });
        setCompareResult(res);
        setSingleResult(null);
        if (recordHistory) {
          addHistoryItem({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            timestamp: new Date().toLocaleTimeString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
            text: inputText,
            label: res.consensus.majority_label,
            model_key: "compare",
            model_name: `Đồng thuận (${res.consensus.agree_count}/${res.consensus.total_models})`,
            source: res.results[0]?.source ?? "model",
            confidence: null,
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lỗi suy luận.");
    } finally {
      setLoading(false);
    }
  }

  const selectedModelMeta = useMemo(
    () => models.find((m) => m.key === selectedModel),
    [models, selectedModel],
  );

  const toggleCompareModel = (key: string) => {
    setCompareModels((prev) => {
      if (prev.includes(key)) {
        return prev.length > 1 ? prev.filter((k) => k !== key) : prev;
      }
      return [...prev, key];
    });
  };

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      {/* Cột trái: Input + Kết quả */}
      <div className="min-w-0 space-y-6">
        <section className="dash-card">
          <div className="dash-card-header">
            <div>
              <h2 className="dash-card-title">Kiểm thử bình luận trực tiếp</h2>
              <p className="dash-card-subtitle">
                Nhập review tiếng Anh Google Play để phân loại Tích cực / Tiêu cực / Không liên quan kèm giải thích đặc trưng.
              </p>
            </div>
            <div className="market-segments">
              <button
                type="button"
                aria-pressed={runMode === "single"}
                onClick={() => setRunMode("single")}
              >
                1 mô hình
              </button>
              <button
                type="button"
                aria-pressed={runMode === "compare"}
                onClick={() => setRunMode("compare")}
              >
                So sánh nhiều mô hình
              </button>
            </div>
          </div>

          <div className="dash-card-body space-y-4">
            {sourceGame ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-info-border bg-info-bg px-3 py-2 text-xs text-info-ink">
                <span>
                  Đang kiểm thử bình luận trích từ tựa game:{" "}
                  <strong className="font-semibold">{sourceGame}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setSourceGame(null)}
                  className="underline hover:opacity-80 cursor-pointer"
                >
                  Ẩn
                </button>
              </div>
            ) : null}

            {runMode === "single" ? (
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex flex-col gap-1 text-xs font-medium text-ink-muted sm:flex-row sm:items-center sm:gap-2.5">
                  <span>Mô hình suy luận</span>
                  <select
                    aria-label="Chọn mô hình suy luận"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="h-9 rounded-lg border border-hairline bg-canvas px-3 text-[13px] font-medium text-ink"
                  >
                    {models.map((m) => {
                      const available = m.size_mb > 0;
                      return (
                        <option key={m.key} value={m.key} disabled={!available}>
                          {m.name} {m.is_champion ? "(Chủ lực)" : ""}{" "}
                          {available
                            ? `· ${m.size_mb} MB ${m.loaded ? "· Đã nạp" : ""}`
                            : "· Chưa có tệp (xem README)"}
                        </option>
                      );
                    })}
                  </select>
                </label>

                {selectedModelMeta?.is_heavy && !selectedModelMeta.loaded ? (
                  <Badge tone="warning">
                    File nặng {selectedModelMeta.size_mb} MB — lần chạy đầu mất vài giây để nạp RAM
                  </Badge>
                ) : null}
                {selectedModelMeta?.key === "linear_svc" ? (
                  <Badge tone="info">Xuất điểm biên SVM (không phải xác suất %)</Badge>
                ) : null}
              </div>
            ) : (
              <div className="space-y-2.5 rounded-xl border border-hairline bg-canvas p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink-secondary">
                    Chọn các mô hình đối chiếu ({compareModels.length} đang chọn)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setCompareModels([
                          "logistic_regression",
                          "linear_svc",
                          "multinomial_nb",
                          "decision_tree",
                          "knn",
                        ])
                      }
                      className="text-[11.5px] font-medium text-info-ink hover:underline cursor-pointer"
                    >
                      Chọn 5 mô hình nhẹ
                    </button>
                    <span className="text-hairline-strong">·</span>
                    <button
                      type="button"
                      onClick={() =>
                        setCompareModels(
                          models.filter((m) => m.size_mb > 0).map((m) => m.key),
                        )
                      }
                      className="text-[11.5px] font-medium text-ink-muted hover:text-ink hover:underline cursor-pointer"
                    >
                      Tất cả có sẵn
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {models.map((m) => {
                    const available = m.size_mb > 0;
                    const checked = available && compareModels.includes(m.key);
                    return (
                      <label
                        key={m.key}
                        title={
                          available
                            ? `${m.name} (${m.size_mb} MB)`
                            : "Chưa có tệp .joblib — xem README để tạo lại"
                        }
                        className={cn(
                          "inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-colors",
                          !available
                            ? "border-hairline bg-subtle/40 text-ink-muted opacity-55 cursor-not-allowed"
                            : checked
                              ? "border-info-border bg-info-bg text-info-ink font-medium cursor-pointer"
                              : "border-hairline bg-surface text-ink-secondary hover:bg-subtle cursor-pointer",
                        )}
                      >
                        <input
                          type="checkbox"
                          disabled={!available}
                          checked={checked}
                          onChange={() => available && toggleCompareModel(m.key)}
                          className="accent-info-mark"
                        />
                        <span>{m.name}</span>
                        <span className="font-mono text-[10.5px] opacity-75">
                          {available ? `${m.size_mb}MB` : "Chưa có tệp"}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Ô nhập bình luận */}
            <div className="space-y-2">
              <textarea
                rows={4}
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    void executePredict(text);
                  }
                }}
                placeholder="Nhập bình luận review game bằng tiếng Anh (hoặc để trống / nhập emoji để thử chốt chặn Guard)..."
                aria-label="Nội dung bình luận review"
                className="w-full rounded-xl border border-hairline bg-canvas p-3.5 text-sm leading-relaxed text-ink focus:border-info-mark focus:outline-none"
              />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11.5px] text-ink-muted">
                  Mẹo: nhấn <kbd className="rounded border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10.5px]">Ctrl</kbd> +{" "}
                  <kbd className="rounded border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10.5px]">Enter</kbd> để chạy nhanh.
                </span>
                <Button
                  variant="primary"
                  disabled={loading}
                  onClick={() => void executePredict(text)}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {loading ? "Đang phân tích..." : runMode === "single" ? "Phân tích cảm xúc" : "So sánh mô hình"}
                </Button>
              </div>
            </div>

            {/* Bộ chip Ví dụ mẫu từ Chương 7 */}
            <div className="space-y-2 border-t border-hairline pt-3.5">
              <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-muted">
                <Sparkles className="h-3.5 w-3.5 text-info-ink" aria-hidden="true" />
                <span>Ví dụ mẫu kiểm thử biên (Chương 7 — bấm để điền & chạy ngay):</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    title={preset.note}
                    onClick={() => {
                      setText(preset.text);
                      setSourceGame(null);
                      void executePredict(preset.text);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-subtle px-2.5 py-1 text-[11.5px] text-ink-secondary hover:border-hairline-strong hover:text-ink cursor-pointer transition-colors"
                  >
                    <span className="font-mono text-[10px] text-ink-muted">
                      [{preset.category}]
                    </span>
                    <span>{preset.title}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {error ? <ErrorBanner title="Lỗi phân tích" message={error} /> : null}

        {/* Kết quả chế độ Đơn lẻ */}
        {singleResult ? (
          <div className="space-y-5">
            <section className="dash-card">
              <div className="dash-card-header">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-xs font-medium uppercase tracking-wide text-ink-muted">
                    Kết quả dự đoán
                  </span>
                  <Badge tone={sentimentToTone(singleResult.label)} className="px-2.5 py-1 text-xs">
                    {sentimentDisplayLabel(singleResult.label)}
                  </Badge>
                  {singleResult.source === "guard" ? (
                    <Badge tone="warning">
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      Chốt chặn Guard (ngắt sớm)
                    </Badge>
                  ) : (
                    <Badge tone="info">
                      <Cpu className="h-3 w-3" aria-hidden="true" />
                      {singleResult.model_name}
                    </Badge>
                  )}
                </div>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {singleResult.latency_ms.toFixed(1)} ms
                </span>
              </div>

              <div className="dash-card-body grid gap-6 lg:grid-cols-2">
                {/* Cột 1: Phân bố xác suất hoặc SVM Margin */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      {singleResult.score_type === "svm_margin"
                        ? "Điểm biên SVM (decision_function)"
                        : "Phân bố xác suất 3 lớp"}
                    </h3>
                    {singleResult.score_type === "svm_margin" ? (
                      <span className="text-[11px] text-info-ink">
                        Không phải xác suất %
                      </span>
                    ) : null}
                  </div>

                  {singleResult.score_type === "svm_margin" && singleResult.decision_scores ? (
                    <div className="space-y-2.5">
                      {ORDERED_LABELS.map((lbl) => {
                        const score = singleResult.decision_scores?.[lbl] ?? 0;
                        const maxAbs = Math.max(
                          1.0,
                          ...Object.values(singleResult.decision_scores ?? {}).map((v) =>
                            Math.abs(v),
                          ),
                        );
                        const widthPct = Math.min(100, Math.max(4, (Math.abs(score) / maxAbs) * 100));
                        return (
                          <div key={lbl} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-ink-secondary">
                                {sentimentDisplayLabel(lbl)}
                              </span>
                              <span className="font-mono font-semibold text-ink tabular-nums">
                                {score >= 0 ? `+${score.toFixed(3)}` : score.toFixed(3)}
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-subtle">
                              <div
                                className={cn("h-full rounded-full transition-all", getBarColorClass(lbl))}
                                style={{
                                  width: `${widthPct}%`,
                                  opacity: score >= 0 ? 1 : 0.4,
                                }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {ORDERED_LABELS.map((lbl) => {
                        const prob = singleResult.proba?.[lbl] ?? 0;
                        const pct = prob * 100;
                        return (
                          <div key={lbl} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-ink-secondary">
                                {sentimentDisplayLabel(lbl)}
                              </span>
                              <span className="font-mono font-semibold text-ink tabular-nums">
                                {pct.toFixed(1)}%
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-subtle">
                              <div
                                className={cn("h-full rounded-full transition-all", getBarColorClass(lbl))}
                                style={{ width: `${Math.max(pct, 1.5)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Cột 2: Văn bản sau tiền xử lý + Highlight */}
                <div className="space-y-3">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                    Văn bản sau tiền xử lý (10 bước + SymSpell)
                  </h3>
                  <div className="rounded-xl border border-hairline bg-canvas p-3.5 font-mono text-xs leading-relaxed text-ink-secondary">
                    {renderHighlightedCleanText(
                      singleResult.cleaned_text,
                      singleResult.token_attributions,
                    )}
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    Từ được tô màu thể hiện hướng tác động mạnh nhất trên mô hình tuyến tính / Naive Bayes.
                  </p>
                </div>
              </div>
            </section>

            {/* Khối Explainability chi tiết: N-gram + 7 đặc trưng */}
            <div className="grid gap-5 lg:grid-cols-2">
              <section className="dash-card">
                <div className="dash-card-header">
                  <div>
                    <h3 className="dash-card-title">Đóng góp từ khóa (N-gram Attribution)</h3>
                    <p className="dash-card-subtitle">
                      Top cụm từ unigram/bigram kéo dự đoán về từng lớp cảm xúc.
                    </p>
                  </div>
                </div>
                <div className="dash-card-body">
                  {!singleResult.attribution_supported ? (
                    <p className="rounded-lg border border-hairline bg-canvas p-3 text-xs leading-relaxed text-ink-muted">
                      {singleResult.attribution_note}
                    </p>
                  ) : singleResult.token_attributions.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      Không có n-gram nào khớp từ điển TF-IDF (ví dụ bình luận chỉ gồm 1 chữ số); dự đoán dựa vào 7 đặc trưng thống kê bên cạnh.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {singleResult.token_attributions.slice(0, 10).map((item) => {
                        const maxImp = Math.max(
                          0.01,
                          ...singleResult.token_attributions.map((t) => Math.abs(t.impact)),
                        );
                        const w = Math.min(100, (Math.abs(item.impact) / maxImp) * 100);
                        return (
                          <div
                            key={item.token}
                            className="grid grid-cols-[120px_minmax(0,1fr)_76px] items-center gap-2.5 text-xs"
                          >
                            <span
                              className="truncate font-mono text-ink"
                              title={item.token}
                            >
                              {item.token}
                            </span>
                            <div className="h-2 overflow-hidden rounded-full bg-subtle">
                              <div
                                className={cn("h-full rounded-full", getBarColorClass(item.direction))}
                                style={{ width: `${Math.max(w, 4)}%` }}
                              />
                            </div>
                            <span className="text-right font-mono text-[11px] text-ink-secondary tabular-nums">
                              +{item.impact.toFixed(2)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>

              <section className="dash-card">
                <div className="dash-card-header">
                  <div>
                    <h3 className="dash-card-title">7 đặc trưng thống kê bề mặt</h3>
                    <p className="dash-card-subtitle">
                      Trích xuất trên văn bản gốc trước khi chuẩn hóa chữ thường & bỏ dấu câu.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="bg-subtle text-ink-muted">
                      <tr>
                        <th className="border-b border-hairline px-4 py-2 font-semibold">
                          Đặc trưng
                        </th>
                        <th className="border-b border-hairline px-4 py-2 text-right font-semibold">
                          Giá trị
                        </th>
                        <th className="border-b border-hairline px-4 py-2 text-right font-semibold">
                          Hướng tác động
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {STAT_META.map((meta) => {
                        const rawVal = singleResult.stat_features[meta.key] ?? 0;
                        const attr = singleResult.stat_attributions.find(
                          (a) => a.feature === meta.key,
                        );
                        return (
                          <tr
                            key={meta.key}
                            className="border-b border-hairline last:border-b-0"
                          >
                            <td className="px-4 py-2">
                              <div className="font-medium text-ink">{meta.label}</div>
                              <div className="text-[11px] text-ink-muted">{meta.desc}</div>
                            </td>
                            <td className="px-4 py-2 text-right font-mono font-semibold text-ink tabular-nums">
                              {Number.isInteger(rawVal) ? rawVal : rawVal.toFixed(2)}
                            </td>
                            <td className="px-4 py-2 text-right">
                              {attr ? (
                                <Badge tone={sentimentToTone(attr.direction)}>
                                  {sentimentDisplayLabel(attr.direction)} ({attr.impact.toFixed(2)})
                                </Badge>
                              ) : (
                                <span className="text-ink-muted">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          </div>
        ) : null}

        {/* Kết quả chế độ So sánh nhiều mô hình */}
        {compareResult ? (
          <section className="dash-card">
            <div className="dash-card-header">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="dash-card-title">Đối chiếu mức độ đồng thuận</h3>
                <Badge
                  tone={
                    compareResult.consensus.status === "unanimous"
                      ? "positive"
                      : compareResult.consensus.status === "majority"
                        ? "info"
                        : "warning"
                  }
                >
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  {compareResult.consensus.agree_count}/{compareResult.consensus.total_models}{" "}
                  mô hình chọn {sentimentDisplayLabel(compareResult.consensus.majority_label)}
                </Badge>
              </div>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                Tổng {compareResult.total_latency_ms.toFixed(1)} ms
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-subtle text-ink-muted">
                  <tr>
                    <th className="border-b border-hairline px-4 py-2.5 font-semibold">Mô hình</th>
                    <th className="border-b border-hairline px-4 py-2.5 font-semibold">Dự đoán</th>
                    <th className="border-b border-hairline px-4 py-2.5 text-right font-semibold">
                      Tiêu cực
                    </th>
                    <th className="border-b border-hairline px-4 py-2.5 text-right font-semibold">
                      Tích cực
                    </th>
                    <th className="border-b border-hairline px-4 py-2.5 text-right font-semibold">
                      K. liên quan
                    </th>
                    <th className="border-b border-hairline px-4 py-2.5 text-right font-semibold">
                      Độ trễ
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {compareResult.results.map((r) => (
                    <tr key={r.model_key} className="border-b border-hairline last:border-b-0">
                      <td className="px-4 py-2.5 font-medium text-ink">
                        {r.model_name}
                        {r.source === "guard" ? (
                          <span className="ml-2 text-[10.5px] text-warning-ink">(Guard)</span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={sentimentToTone(r.label)}>
                          {sentimentDisplayLabel(r.label)}
                        </Badge>
                      </td>
                      {r.score_type === "svm_margin" && r.decision_scores ? (
                        <>
                          <td className="px-4 py-2.5 text-right font-mono text-ink-secondary">
                            {r.decision_scores["tiêu cực"]?.toFixed(2)} (margin)
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-ink-secondary">
                            {r.decision_scores["tích cực"]?.toFixed(2)} (margin)
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-ink-secondary">
                            {r.decision_scores["không liên quan"]?.toFixed(2)} (margin)
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-2.5 text-right font-mono text-ink-secondary">
                            {((r.proba?.["tiêu cực"] ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-ink-secondary">
                            {((r.proba?.["tích cực"] ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-ink-secondary">
                            {((r.proba?.["không liên quan"] ?? 0) * 100).toFixed(1)}%
                          </td>
                        </>
                      )}
                      <td className="px-4 py-2.5 text-right font-mono text-ink-muted">
                        {r.latency_ms.toFixed(1)} ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
      </div>

      {/* Cột phải: Lịch sử phân tích trong phiên */}
      <aside className="dash-card h-fit xl:sticky xl:top-20">
        <div className="dash-card-header">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <h3 className="dash-card-title text-sm">Lịch sử phiên ({sessionHistory.length})</h3>
          </div>
          {sessionHistory.length > 0 ? (
            <button
              type="button"
              onClick={clearHistory}
              title="Xóa toàn bộ lịch sử phiên"
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] text-ink-muted hover:bg-subtle hover:text-negative-ink cursor-pointer"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              Xóa
            </button>
          ) : null}
        </div>
        <div className="max-h-[620px] divide-y divide-hairline overflow-y-auto">
          {sessionHistory.length === 0 ? (
            <div className="p-5 text-center text-xs text-ink-muted">
              Các bình luận bạn kiểm thử sẽ được lưu tại đây để đối chiếu nhanh.
            </div>
          ) : (
            sessionHistory.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setText(item.text);
                  setSourceGame(null);
                  if (item.model_key !== "compare") {
                    setRunMode("single");
                    setSelectedModel(item.model_key);
                    void executePredict(item.text, "single", item.model_key, compareModels, false);
                  } else {
                    setRunMode("compare");
                    void executePredict(item.text, "compare", selectedModel, compareModels, false);
                  }
                }}
                className="w-full space-y-1.5 px-4 py-3 text-left hover:bg-subtle cursor-pointer transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge tone={sentimentToTone(item.label)}>
                    {sentimentDisplayLabel(item.label)}
                  </Badge>
                  <span className="font-mono text-[10.5px] text-ink-muted">
                    {item.timestamp}
                  </span>
                </div>
                <p className="line-clamp-2 text-xs text-ink">
                  {item.text.trim() ? item.text : "(chuỗi rỗng)"}
                </p>
                <p className="text-[11px] text-ink-muted">
                  {item.model_name}
                  {item.source === "guard" ? " · Guard" : ""}
                </p>
              </button>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
