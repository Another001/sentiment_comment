"use client";

import { useMemo, useState } from "react";
import type { EChartsOption } from "echarts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Database,
  ShieldCheck,
  XCircle,
} from "lucide-react";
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
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { apiFetch, apiPostJson } from "@/lib/api";
import { formatNumber, sentimentDisplayLabel, sentimentToTone } from "@/lib/formatters";
import { useDeskStore } from "@/stores/useDeskStore";
import type { ModelActionResponse, PipelineHealthResponse } from "@/types/sentiment";

export function PipelineHealthView() {
  const deskTheme = useDeskStore((s) => s.deskTheme);
  const palette = getChartPalette(deskTheme);
  const queryClient = useQueryClient();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: ["pipeline-health"],
    queryFn: () => apiFetch<PipelineHealthResponse>("pipeline/health"),
  });

  const modelAction = useMutation({
    mutationFn: async ({ key, action }: { key: string; action: "load" | "unload" }) => {
      setBusyKey(key);
      return apiPostJson<ModelActionResponse>(`models/${key}/${action}`, {});
    },
    onSuccess: (res) => {
      setActionMsg(res.message);
      void queryClient.invalidateQueries({ queryKey: ["pipeline-health"] });
      void queryClient.invalidateQueries({ queryKey: ["inference-presets"] });
    },
    onSettled: () => {
      setBusyKey(null);
    },
  });

  const funnelOption = useMemo<EChartsOption | null>(() => {
    const steps = healthQuery.data?.data_funnel;
    if (!steps) return null;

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
          const s = steps[idx];
          if (!s) return "";
          const deltaStr =
            s.delta === 0
              ? "Mốc đầu vào"
              : s.delta > 0
                ? `+${formatNumber(s.delta)}`
                : formatNumber(s.delta);
          return `<div style="font-weight:600;margin-bottom:4px">${s.stage}</div>
            <div>Số bản ghi: <b>${formatNumber(s.count)}</b> (${deltaStr})</div>
            <div style="margin-top:4px;max-width:280px;white-space:normal;color:${palette.textMuted}">${s.note}</div>`;
        },
      },
      grid: { left: 190, right: 80, top: 16, bottom: 26 },
      xAxis: {
        type: "value",
        min: 70000,
        max: 90000,
        splitLine: { lineStyle: { color: palette.hairline } },
        axisLabel: {
          color: palette.textMuted,
          fontFamily: CHART_FONT_MONO,
          fontSize: 11,
          formatter: (v: number) => `${Math.round(v / 1000)}k`,
        },
      },
      yAxis: {
        type: "category",
        inverse: true,
        data: steps.map((s) => `${s.step}. ${s.stage}`),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: palette.textSecondary, fontFamily: CHART_FONT_SANS, fontSize: 12 },
      },
      series: [
        {
          type: "bar",
          barWidth: 22,
          data: steps.map((s, idx) => ({
            value: s.count,
            itemStyle: {
              color: idx === steps.length - 1 ? palette.positive : palette.info,
              borderRadius: [0, 6, 6, 0],
            },
          })),
          label: {
            show: true,
            position: "right",
            color: palette.textPrimary,
            fontFamily: CHART_FONT_MONO,
            fontSize: 11.5,
            formatter: (p: unknown) =>
              formatNumber(Number((p as { value?: number }).value ?? 0)),
          },
        },
      ],
    };
  }, [healthQuery.data, palette]);

  if (healthQuery.isLoading) return <LoadingSkeleton variant="page" />;
  if (healthQuery.isError || !healthQuery.data) {
    return (
      <ErrorBanner
        title="Không tải được trạng thái hệ thống"
        message={
          healthQuery.error instanceof Error
            ? healthQuery.error.message
            : "Lỗi kết nối API."
        }
      />
    );
  }

  const data = healthQuery.data;
  const totalMb = data.models.reduce((acc, m) => acc + (m.loaded ? m.size_mb : 0), 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-ink">
          Dữ liệu, Sức khỏe Pipeline & Quy chuẩn gán nhãn
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Theo dõi trạng thái nạp RAM của 6 tệp .joblib, phễu làm sạch 79.291 bản ghi và bộ quy tắc gán nhãn 3 lớp.
        </p>
      </div>

      {/* KPI Strip */}
      <div className="health-summary">
        <div
          className="health-stat"
          data-tone={data.overall_status === "ok" ? "ok" : data.overall_status === "warning" ? "warning" : "error"}
        >
          <span>Trạng thái hệ thống</span>
          <strong>
            {data.overall_status === "ok"
              ? "Sẵn sàng"
              : data.overall_status === "warning"
                ? "Có lưu ý"
                : "Lỗi"}
          </strong>
          <small>
            {data.resources.filter((r) => r.status === "ok").length}/{data.resources.length} tài nguyên đạt
          </small>
        </div>
        <div className="health-stat" data-tone="info">
          <span>Mô hình trên RAM</span>
          <strong>
            {data.loaded_models_count} / {data.total_models}
          </strong>
          <small>Tổng dung lượng tệp đang nạp: ~{totalMb.toFixed(1)} MB</small>
        </div>
        <div className="health-stat" data-tone="ok">
          <span>Tập dữ liệu sạch cuối</span>
          <strong>{formatNumber(data.split_summary.total ?? 79291)}</strong>
          <small>
            Train: {formatNumber(data.split_summary.train ?? 62574)} · Test:{" "}
            {formatNumber(data.split_summary.test ?? 16717)}
          </small>
        </div>
        <div className="health-stat" data-tone="ok">
          <span>Trùng lặp game Train/Test</span>
          <strong>{data.split_summary.overlapping_games ?? 0}</strong>
          <small>Chia theo GroupShuffleSplit(name)</small>
        </div>
      </div>

      {/* Khối 1: Tài nguyên + Model Registry */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
        <section className="dash-card">
          <div className="dash-card-header">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <h2 className="dash-card-title">Kiểm tra tài nguyên hệ thống</h2>
            </div>
          </div>
          <div className="divide-y divide-hairline">
            {data.resources.map((res) => (
              <div key={res.id} className="flex items-start gap-3 p-4">
                {res.status === "ok" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-positive-ink" />
                ) : res.status === "warning" ? (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning-ink" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-negative-ink" />
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-ink">{res.name}</span>
                    <Badge
                      tone={
                        res.status === "ok"
                          ? "positive"
                          : res.status === "warning"
                            ? "warning"
                            : "negative"
                      }
                    >
                      {res.status.toUpperCase()}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-secondary">{res.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="dash-card">
          <div className="dash-card-header">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-ink-muted" aria-hidden="true" />
              <h2 className="dash-card-title">Kho 6 tệp mô hình (.joblib) & Quản lý RAM</h2>
            </div>
            {actionMsg ? <Badge tone="info">{actionMsg}</Badge> : null}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-subtle text-ink-muted">
                <tr>
                  <th className="border-b border-hairline px-4 py-2.5 font-semibold">Mô hình</th>
                  <th className="border-b border-hairline px-3 py-2.5 font-semibold">Tệp .joblib</th>
                  <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                    Dung lượng
                  </th>
                  <th className="border-b border-hairline px-3 py-2.5 font-semibold">Trạng thái</th>
                  <th className="border-b border-hairline px-4 py-2.5 text-right font-semibold">
                    Hành động
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.models.map((m) => (
                  <tr key={m.key} className="border-b border-hairline last:border-b-0">
                    <td className="px-4 py-2.5 font-medium text-ink">
                      {m.name}
                      {m.is_champion ? (
                        <span className="ml-1.5 text-[10.5px] text-info-ink">(Chủ lực)</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-ink-muted">
                      {m.file_name}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-ink-secondary">
                      {m.size_mb > 0 ? (
                        <>
                          {m.size_mb.toFixed(1)} MB
                          {m.is_heavy ? (
                            <span className="ml-1 text-[10px] text-warning-ink">(nặng)</span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-[11px] text-ink-muted">Chưa có tệp</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {m.size_mb <= 0 ? (
                        <Badge tone="warning">Thiếu tệp (xem README)</Badge>
                      ) : m.loaded ? (
                        <Badge tone="positive">Đã nạp RAM</Badge>
                      ) : (
                        <Badge tone="neutral">Chưa nạp</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {m.size_mb <= 0 ? (
                        <Button size="sm" variant="secondary" disabled>
                          Chưa có tệp
                        </Button>
                      ) : m.loaded ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busyKey === m.key}
                          onClick={() =>
                            modelAction.mutate({ key: m.key, action: "unload" })
                          }
                        >
                          {busyKey === m.key ? "Đang xử lý..." : "Giải phóng RAM"}
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={busyKey === m.key}
                          onClick={() =>
                            modelAction.mutate({ key: m.key, action: "load" })
                          }
                        >
                          {busyKey === m.key ? "Đang nạp..." : "Nạp vào RAM"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Khối 2: Phễu dữ liệu + Luồng suy luận kèm Guard */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <section className="dash-card">
          <div className="dash-card-header">
            <div>
              <h2 className="dash-card-title">
                Phễu làm sạch & lọc trùng dữ liệu (Data Funnel)
              </h2>
              <p className="dash-card-subtitle">
                Biến động số bản ghi từ 86.945 mẫu sơ bộ về 79.291 mẫu chuẩn sạch (Chương 4).
              </p>
            </div>
          </div>
          <div className="dash-card-body">
            <EChartBase
              option={funnelOption}
              height={260}
              ariaLabel="Biểu đồ phễu dữ liệu từ 86.945 xuống 79.291 bản ghi sạch"
            />
          </div>
        </section>

        <section className="dash-card">
          <div className="dash-card-header">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-warning-ink" aria-hidden="true" />
              <h2 className="dash-card-title">Luồng suy luận thời gian thực & Guard</h2>
            </div>
          </div>
          <div className="dash-card-body space-y-3 text-xs">
            <div className="rounded-lg border border-hairline bg-canvas p-3">
              <div className="font-semibold text-ink">1. Đầu vào thô (Raw Input)</div>
              <p className="mt-0.5 text-ink-muted">
                Nhận bình luận gốc từ giao diện hoặc tệp CSV người dùng.
              </p>
            </div>
            <div className="flex items-center justify-center text-ink-muted">
              <ArrowRight className="h-3.5 w-3.5 rotate-90" />
            </div>
            <div className="rounded-lg border border-warning-border bg-warning-bg p-3">
              <div className="font-semibold text-warning-ink">
                2. Chốt chặn tiền kiểm Guard — is_irrelevant_input()
              </div>
              <p className="mt-0.5 text-ink-secondary">
                Kiểm tra <span className="font-mono">any(char.isalnum())</span>: nếu rỗng, chỉ có
                emoji hoặc dấu câu → ngắt sớm về <strong className="text-ink">Không liên quan (100%)</strong>.
              </p>
            </div>
            <div className="flex items-center justify-center text-ink-muted">
              <ArrowRight className="h-3.5 w-3.5 rotate-90" />
            </div>
            <div className="rounded-lg border border-info-border bg-info-bg p-3">
              <div className="font-semibold text-info-ink">
                3. PrepareRawText (10 bước NLP + 7 đặc trưng) → Classifier
              </div>
              <p className="mt-0.5 text-ink-secondary">
                Chuẩn hóa, mở rộng phủ định, SymSpell an toàn, giữ lại stopwords, POS lemmatization
                → TF-IDF (1–2 gram, không IDF) + Scaler → Dự đoán 3 lớp.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Khối 3: Quy chuẩn gán nhãn 3 lớp */}
      <section className="dash-card">
        <div className="dash-card-header">
          <div>
            <h2 className="dash-card-title">Quy chuẩn gán nhãn 3 lớp (Chương 3)</h2>
            <p className="dash-card-subtitle">
              Gán nhãn thuần túy theo nội dung văn bản (không dùng điểm sao) và loại bỏ lớp Trung tính để không bỏ sót phản hồi cần cải thiện.
            </p>
          </div>
        </div>

        <div className="dash-card-body space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-positive-border bg-positive-bg p-4 text-xs">
              <Badge tone="positive">Tích cực</Badge>
              <p className="mt-2 leading-relaxed text-ink-secondary">
                Lời khen rõ ràng về gameplay, đồ họa, trải nghiệm (kể cả <span className="font-mono">addictive</span>,{" "}
                <span className="font-mono">can&apos;t stop playing</span>) và không kèm khiếu nại nghiêm trọng.
              </p>
            </div>
            <div className="rounded-xl border border-negative-border bg-negative-bg p-4 text-xs">
              <Badge tone="negative">Tiêu cực</Badge>
              <p className="mt-2 leading-relaxed text-ink-secondary">
                Có khiếu nại nghiêm trọng (crash, lag, P2W, quá nhiều quảng cáo, hỏng game sau update) HOẶC đánh giá lưng chừng (<span className="font-mono">ok, average</span>).
              </p>
            </div>
            <div className="rounded-xl border border-neutral-border bg-neutral-bg p-4 text-xs">
              <Badge tone="neutral">Không liên quan</Badge>
              <p className="mt-2 leading-relaxed text-ink-secondary">
                Không thể hiện đánh giá cảm xúc về game: lời chào, chỉ có emoji/dấu câu, câu hỏi thông tin cập nhật thuần túy.
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <div className="overflow-x-auto rounded-xl border border-hairline">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-subtle text-ink-muted">
                  <tr>
                    <th className="border-b border-hairline px-3 py-2 font-semibold">Bước</th>
                    <th className="border-b border-hairline px-3 py-2 font-semibold">Điều kiện</th>
                    <th className="border-b border-hairline px-3 py-2 font-semibold">Nhãn đầu ra</th>
                  </tr>
                </thead>
                <tbody>
                  {data.labeling_steps.map((st) => (
                    <tr key={st.step} className="border-b border-hairline last:border-b-0">
                      <td className="px-3 py-2 font-mono text-ink-muted">#{st.step}</td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-ink">{st.condition}</div>
                        <div className="mt-0.5 text-[11px] text-ink-muted">{st.rule}</div>
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={sentimentToTone(st.output_label)}>
                          {sentimentDisplayLabel(st.output_label)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-xl border border-hairline">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-subtle text-ink-muted">
                  <tr>
                    <th className="border-b border-hairline px-3 py-2 font-semibold">
                      Ví dụ bình luận
                    </th>
                    <th className="border-b border-hairline px-3 py-2 font-semibold">Nhãn</th>
                    <th className="border-b border-hairline px-3 py-2 font-semibold">Quy tắc</th>
                  </tr>
                </thead>
                <tbody>
                  {data.labeling_examples.map((ex, idx) => (
                    <tr key={idx} className="border-b border-hairline last:border-b-0">
                      <td className="px-3 py-2 font-mono text-[11.5px] text-ink">
                        {ex.text}
                      </td>
                      <td className="px-3 py-2">
                        <Badge tone={sentimentToTone(ex.label)}>
                          {sentimentDisplayLabel(ex.label)}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-[11px] text-ink-secondary">{ex.rule}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
