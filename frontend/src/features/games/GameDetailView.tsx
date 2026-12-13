"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  FileText,
  FlaskConical,
  Search,
  ThumbsUp,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { apiFetch } from "@/lib/api";
import {
  formatCompactInstall,
  formatNumber,
  formatShortDate,
  sentimentDisplayLabel,
  sentimentToTone,
} from "@/lib/formatters";
import { useDeskStore } from "@/stores/useDeskStore";
import type { GameDetailResponse, GameReviewsResponse } from "@/types/sentiment";
import { StarLabelMatrixChart } from "./StarLabelMatrixChart";

export function GameDetailView({ slug }: { slug: string }) {
  const setActiveGame = useDeskStore((s) => s.setActiveGame);
  const setBriefDrawerOpen = useDeskStore((s) => s.setBriefDrawerOpen);

  const [labelFilter, setLabelFilter] = useState<string>("");
  const [scoreFilter, setScoreFilter] = useState<string>("");
  const [versionFilter, setVersionFilter] = useState<string>("");
  const [mismatchOnly, setMismatchOnly] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const detailQuery = useQuery({
    queryKey: ["game-detail", slug],
    queryFn: () => apiFetch<GameDetailResponse>(`games/${slug}`),
  });

  useEffect(() => {
    if (detailQuery.data) {
      setActiveGame(
        detailQuery.data.summary.game_slug,
        detailQuery.data.summary.name,
      );
    }
    return () => {
      setActiveGame(null, null);
    };
  }, [detailQuery.data, setActiveGame]);

  const reviewsQuery = useQuery({
    queryKey: [
      "game-reviews",
      slug,
      page,
      labelFilter,
      scoreFilter,
      versionFilter,
      mismatchOnly,
      search,
    ],
    queryFn: () => {
      const sp = new URLSearchParams();
      sp.set("page", String(page));
      sp.set("page_size", "15");
      if (labelFilter) sp.set("label", labelFilter);
      if (scoreFilter) sp.set("score", scoreFilter);
      if (versionFilter) sp.set("version", versionFilter);
      if (mismatchOnly) sp.set("mismatch_only", "true");
      if (search.trim()) sp.set("q", search.trim());
      return apiFetch<GameReviewsResponse>(`games/${slug}/reviews?${sp.toString()}`);
    },
  });

  if (detailQuery.isLoading) return <LoadingSkeleton variant="page" />;
  if (detailQuery.isError || !detailQuery.data) {
    return (
      <ErrorBanner
        title="Không tìm thấy tựa game"
        message={
          detailQuery.error instanceof Error
            ? detailQuery.error.message
            : "Tựa game không tồn tại."
        }
      />
    );
  }

  const { summary, star_matrix, version_stats, available_versions } =
    detailQuery.data;
  const reviewsData = reviewsQuery.data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/games"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Quay lại Radar 414 Game
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-editorial text-2xl font-semibold text-ink">
              {summary.name}
            </h1>
            <Badge tone="info">{formatCompactInstall(summary.install)} lượt tải</Badge>
          </div>
        </div>

        <Button variant="secondary" onClick={() => setBriefDrawerOpen(true)}>
          <FileText className="h-3.5 w-3.5" aria-hidden="true" />
          Xuất báo cáo nhanh game này
        </Button>
      </div>

      {/* 4 KPI Strip */}
      <div className="health-summary">
        <div className="health-stat" data-tone="info">
          <span>Tổng bình luận sạch</span>
          <strong>{formatNumber(summary.total_reviews)}</strong>
          <small>Cập nhật tới {formatShortDate(summary.latest_review_at)}</small>
        </div>
        <div className="health-stat" data-tone="ok">
          <span>Điểm sao trung bình</span>
          <strong>{summary.avg_score.toFixed(2)}★</strong>
          <small>
            {summary.positive_rate.toFixed(1)}% Tích cực ({summary.positive_count})
          </small>
        </div>
        <div className="health-stat" data-tone="error">
          <span>Tỷ lệ Tiêu cực</span>
          <strong>{summary.negative_rate.toFixed(1)}%</strong>
          <small>
            {summary.negative_count} tiêu cực · {summary.irrelevant_count} K. liên quan
          </small>
        </div>
        <div className="health-stat" data-tone="warning">
          <span>4–5★ nhưng Tiêu cực</span>
          <strong>{formatNumber(summary.high_star_negative_count)}</strong>
          <small>1–2★ nhưng Tích cực: {summary.low_star_positive_count}</small>
        </div>
      </div>

      {/* Star matrix + Version breakdown */}
      <div className="grid gap-5 lg:grid-cols-2">
        <StarLabelMatrixChart
          rows={star_matrix}
          title="Điểm sao vs Nhãn của game này"
          subtitle="Đối chiếu số sao người chơi chấm với cảm xúc thực tế trong văn bản."
          height={290}
        />

        <section className="dash-card flex flex-col">
          <div className="dash-card-header">
            <div>
              <h2 className="dash-card-title">Phân bố theo phiên bản (appVersion)</h2>
              <p className="dash-card-subtitle">
                Giúp phát hiện bản cập nhật gây tăng đột biến phản hồi tiêu cực.
              </p>
            </div>
          </div>
          <div className="max-h-[325px] flex-1 overflow-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-subtle text-ink-muted">
                <tr>
                  <th className="border-b border-hairline px-4 py-2 font-semibold">
                    Phiên bản
                  </th>
                  <th className="border-b border-hairline px-3 py-2 text-right font-semibold">
                    Review
                  </th>
                  <th className="border-b border-hairline px-3 py-2 text-right font-semibold">
                    Sao TB
                  </th>
                  <th className="border-b border-hairline px-4 py-2 text-right font-semibold">
                    % Tiêu cực
                  </th>
                </tr>
              </thead>
              <tbody>
                {version_stats.map((v) => (
                  <tr
                    key={v.app_version}
                    className="border-b border-hairline last:border-b-0 hover:bg-subtle/40"
                  >
                    <td className="px-4 py-2 font-mono text-ink">
                      <button
                        type="button"
                        onClick={() => {
                          setVersionFilter(v.app_version);
                          setPage(1);
                        }}
                        className="hover:text-info-ink hover:underline cursor-pointer"
                      >
                        {v.app_version}
                      </button>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-ink-secondary">
                      {v.total_reviews}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-ink-secondary">
                      {v.avg_score.toFixed(2)}★
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Badge tone={v.negative_rate >= 55 ? "negative" : "neutral"}>
                        {v.negative_rate.toFixed(1)}%
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Review Browser */}
      <section className="dash-card">
        <div className="dash-card-header">
          <div>
            <h2 className="dash-card-title">
              Duyệt bình luận thực tế ({reviewsData ? formatNumber(reviewsData.total) : "..."})
            </h2>
            <p className="dash-card-subtitle">
              Bấm &ldquo;Test thử trên Tab 1&rdquo; để kiểm chứng dự đoán của 6 mô hình ML trên từng câu thực tế.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm nội dung review..."
                className="h-8 w-48 rounded-lg border border-hairline bg-canvas pl-8 pr-2.5 text-xs text-ink focus:border-info-mark focus:outline-none"
              />
            </div>

            <select
              aria-label="Lọc theo nhãn"
              value={labelFilter}
              onChange={(e) => {
                setLabelFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
            >
              <option value="">Tất cả nhãn</option>
              <option value="tiêu cực">Tiêu cực</option>
              <option value="tích cực">Tích cực</option>
              <option value="không liên quan">Không liên quan</option>
            </select>

            <select
              aria-label="Lọc theo số sao"
              value={scoreFilter}
              onChange={(e) => {
                setScoreFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
            >
              <option value="">Tất cả sao</option>
              {[5, 4, 3, 2, 1].map((s) => (
                <option key={s} value={String(s)}>
                  {s} sao
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo phiên bản"
              value={versionFilter}
              onChange={(e) => {
                setVersionFilter(e.target.value);
                setPage(1);
              }}
              className="h-8 max-w-[140px] rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
            >
              <option value="">Tất cả phiên bản</option>
              {available_versions.map((ver) => (
                <option key={ver} value={ver}>
                  v{ver}
                </option>
              ))}
            </select>

            <label className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={mismatchOnly}
                onChange={(e) => {
                  setMismatchOnly(e.target.checked);
                  setPage(1);
                }}
                className="accent-info-mark"
              />
              <span>Chỉ ca lệch sao</span>
            </label>
          </div>
        </div>

        <div className="divide-y divide-hairline">
          {reviewsQuery.isLoading ? (
            <div className="p-5">
              <LoadingSkeleton variant="rows" />
            </div>
          ) : !reviewsData || reviewsData.items.length === 0 ? (
            <div className="p-8 text-center text-xs text-ink-muted">
              Không có bình luận nào khớp điều kiện lọc hiện tại.
            </div>
          ) : (
            reviewsData.items.map((rev) => (
              <div
                key={rev.review_id}
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
              >
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge tone={sentimentToTone(rev.label)}>
                      {sentimentDisplayLabel(rev.label)}
                    </Badge>
                    <span className="font-mono font-semibold text-warning-ink">
                      {rev.score}★
                    </span>
                    {rev.is_mismatch ? (
                      <Badge tone="warning">Lệch sao vs Nhãn</Badge>
                    ) : null}
                    <span className="font-mono text-[11px] text-ink-muted">
                      v{rev.app_version}
                    </span>
                    <span className="font-mono text-[11px] text-ink-muted">
                      {formatShortDate(rev.at)}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-muted">
                      <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                      {rev.thumbs_up_count}
                    </span>
                  </div>

                  <p className="text-[13px] leading-relaxed text-ink">
                    {rev.content_original}
                  </p>
                </div>

                <Link
                  href={`/?text=${encodeURIComponent(rev.content_original)}&game=${encodeURIComponent(summary.name)}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-info-ink hover:border-info-border hover:bg-info-bg transition-colors"
                >
                  <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                  Test thử trên Tab 1
                </Link>
              </div>
            ))
          )}
        </div>

        {reviewsData ? (
          <div className="dash-card-footer">
            <span>
              Trang {reviewsData.page} / {reviewsData.total_pages} · Tổng{" "}
              {formatNumber(reviewsData.total)} bình luận
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={reviewsData.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs text-ink disabled:opacity-40 cursor-pointer"
              >
                Trước
              </button>
              <button
                type="button"
                disabled={reviewsData.page >= reviewsData.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs text-ink disabled:opacity-40 cursor-pointer"
              >
                Sau
              </button>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
