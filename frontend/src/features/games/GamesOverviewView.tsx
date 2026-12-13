"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDownUp, ArrowRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { apiFetch } from "@/lib/api";
import { formatCompactInstall, formatNumber } from "@/lib/formatters";
import type { GamesOverviewResponse } from "@/types/sentiment";
import { StarLabelMatrixChart } from "./StarLabelMatrixChart";

type SortKey =
  | "negative_rate"
  | "total_reviews"
  | "avg_score"
  | "high_star_negative_count"
  | "install"
  | "name";

export function GamesOverviewView() {
  const [search, setSearch] = useState("");
  const [minReviews, setMinReviews] = useState(0);
  const [sortBy, setSortBy] = useState<SortKey>("negative_rate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const overviewQuery = useQuery({
    queryKey: ["games-overview"],
    queryFn: () => apiFetch<GamesOverviewResponse>("games/overview"),
  });

  const filteredGames = useMemo(() => {
    const games = overviewQuery.data?.games ?? [];
    const q = search.trim().toLowerCase();
    const list = games.filter(
      (g) =>
        g.total_reviews >= minReviews &&
        (!q || g.name.toLowerCase().includes(q)),
    );
    const mult = sortDir === "asc" ? 1 : -1;
    return [...list].sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name) * mult;
      return (a[sortBy] - b[sortBy]) * mult;
    });
  }, [overviewQuery.data, search, minReviews, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredGames.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedGames = filteredGames.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );

  const toggleSort = (key: SortKey) => {
    setPage(1);
    if (sortBy === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };

  if (overviewQuery.isLoading) return <LoadingSkeleton variant="page" />;
  if (overviewQuery.isError || !overviewQuery.data) {
    return (
      <ErrorBanner
        title="Không tải được dữ liệu 414 tựa game"
        message={
          overviewQuery.error instanceof Error
            ? overviewQuery.error.message
            : "Lỗi kết nối API."
        }
      />
    );
  }

  const data = overviewQuery.data;
  const negRate = data.label_rates["tiêu cực"] ?? 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-ink">
          Khám phá dữ liệu & Radar 414 tựa game
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          Toàn cảnh 79.291 bình luận sạch trên Google Play — đối chiếu điểm sao với nhãn thực tế và truy vết từng tựa game.
        </p>
      </div>

      {/* 4 KPI Strip */}
      <div className="health-summary">
        <div className="health-stat" data-tone="info">
          <span>Tổng bình luận sạch</span>
          <strong>{formatNumber(data.total_reviews)}</strong>
          <small>
            {formatNumber(data.label_counts["tích cực"] ?? 0)} tích cực ·{" "}
            {formatNumber(data.label_counts["không liên quan"] ?? 0)} K. liên quan
          </small>
        </div>
        <div className="health-stat" data-tone="ok">
          <span>Số tựa game Google Play</span>
          <strong>{formatNumber(data.total_games)}</strong>
          <small>Top Free, Top Paid & Top Grossing</small>
        </div>
        <div className="health-stat" data-tone="error">
          <span>Tỷ lệ Tiêu cực toàn tập</span>
          <strong>{negRate.toFixed(1)}%</strong>
          <small>{formatNumber(data.label_counts["tiêu cực"] ?? 0)} bình luận</small>
        </div>
        <div className="health-stat" data-tone="warning">
          <span>Lệch sao (4–5★ nhưng Tiêu cực)</span>
          <strong>{formatNumber(data.high_star_negative_count)}</strong>
          <small>
            {data.high_star_negative_rate.toFixed(1)}% toàn tập (tổng lệch 2 chiều:{" "}
            {formatNumber(data.rating_mismatch_count)})
          </small>
        </div>
      </div>

      {/* Biểu đồ ECharts: Điểm sao vs Nhãn thực tế */}
      <StarLabelMatrixChart rows={data.star_matrix} />

      {/* Bảng Radar 414 Game */}
      <section className="dash-card">
        <div className="dash-card-header">
          <div>
            <h2 className="dash-card-title">
              Bảng Radar theo từng tựa game ({formatNumber(filteredGames.length)} / {data.total_games})
            </h2>
            <p className="dash-card-subtitle">
              Bấm vào tên bất kỳ tựa game nào để xem phân tích phiên bản và duyệt từng bình luận thực tế.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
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
                placeholder="Tìm tên game..."
                aria-label="Tìm tên game"
                className="h-8 w-56 rounded-lg border border-hairline bg-canvas pl-8 pr-3 text-xs text-ink focus:border-info-mark focus:outline-none"
              />
            </div>

            <select
              aria-label="Lọc số bình luận tối thiểu"
              value={minReviews}
              onChange={(e) => {
                setMinReviews(Number(e.target.value));
                setPage(1);
              }}
              className="h-8 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink"
            >
              <option value={0}>Tất cả quy mô</option>
              <option value={50}>≥ 50 bình luận</option>
              <option value={150}>≥ 150 bình luận</option>
              <option value={250}>≥ 250 bình luận</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-subtle text-ink-muted">
              <tr>
                <th className="border-b border-hairline px-4 py-2.5 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("name")}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Tựa game <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("install")}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Lượt tải <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("total_reviews")}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Số review <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("avg_score")}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Sao TB <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="border-b border-hairline px-3 py-2.5 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("negative_rate")}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    Tỷ lệ Tiêu cực / Tích cực <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="border-b border-hairline px-3 py-2.5 text-right font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("high_star_negative_count")}
                    className="inline-flex items-center gap-1 hover:text-ink cursor-pointer"
                  >
                    4–5★ Tiêu cực <ArrowDownUp className="h-3 w-3" />
                  </button>
                </th>
                <th className="border-b border-hairline px-4 py-2.5 text-right font-semibold">
                  Chi tiết
                </th>
              </tr>
            </thead>
            <tbody>
              {pagedGames.map((g) => (
                <tr
                  key={g.game_slug}
                  className="border-b border-hairline last:border-b-0 hover:bg-subtle/40 transition-colors"
                >
                  <td className="px-4 py-2.5 font-medium text-ink">
                    <Link
                      href={`/games/${g.game_slug}`}
                      className="hover:text-info-ink hover:underline"
                    >
                      {g.name}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-ink-muted">
                    {formatCompactInstall(g.install)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-ink-secondary">
                    {formatNumber(g.total_reviews)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-ink-secondary">
                    {g.avg_score.toFixed(2)}★
                  </td>
                  <td className="min-w-[200px] px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-subtle">
                        <div
                          className="bg-negative-mark"
                          style={{ width: `${g.negative_rate}%` }}
                          title={`Tiêu cực: ${g.negative_rate.toFixed(1)}%`}
                        />
                        <div
                          className="bg-positive-mark"
                          style={{ width: `${g.positive_rate}%` }}
                          title={`Tích cực: ${g.positive_rate.toFixed(1)}%`}
                        />
                      </div>
                      <span className="w-12 text-right font-mono font-semibold text-negative-ink">
                        {g.negative_rate.toFixed(1)}%
                      </span>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    {g.high_star_negative_count > 0 ? (
                      <Badge tone="warning">{g.high_star_negative_count}</Badge>
                    ) : (
                      <span className="font-mono text-ink-muted">0</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Link
                      href={`/games/${g.game_slug}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-info-ink hover:underline"
                    >
                      Mở <ArrowRight className="h-3 w-3" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="dash-card-footer">
          <span>
            Trang {safePage} / {totalPages} · Hiển thị {pagedGames.length} trên{" "}
            {formatNumber(filteredGames.length)} tựa game
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs text-ink disabled:opacity-40 cursor-pointer"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border border-hairline bg-surface px-2.5 py-1 text-xs text-ink disabled:opacity-40 cursor-pointer"
            >
              Sau
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
