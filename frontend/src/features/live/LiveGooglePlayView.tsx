"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FlaskConical,
  History,
  Loader2,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Square,
  ThumbsUp,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { StarLabelMatrixChart } from "@/features/games/StarLabelMatrixChart";
import { apiFetch, apiPostJson } from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  formatNumber,
  formatShortDate,
  sentimentDisplayLabel,
  sentimentToTone,
} from "@/lib/formatters";
import type {
  LiveGameMeta,
  LiveGameSearchItem,
  LivePresetsResponse,
  LiveReviewItem,
  LiveScanRecord,
  LiveSearchResponse,
  LiveSummary,
  PredictResponse,
  StarLabelRow,
  TokenAttribution,
} from "@/types/sentiment";

const SESSION_SCANS_KEY = "gamereview_live_scans_v1";
const MAX_SESSION_SCANS = 8;

const EMPTY_STAR_MATRIX: StarLabelRow[] = [1, 2, 3, 4, 5].map((score) => ({
  score,
  total: 0,
  positive: 0,
  negative: 0,
  irrelevant: 0,
  positive_rate: 0,
  negative_rate: 0,
  irrelevant_rate: 0,
}));

function looksLikeAppIdOrUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase().includes("play.google.com")) return true;
  return /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/.test(trimmed);
}

function escapeCsvCell(value: unknown): string {
  const s = String(value ?? "");
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function exportScanToCsv(meta: LiveGameMeta, items: LiveReviewItem[]) {
  const header = [
    "app_id",
    "game_title",
    "review_id",
    "score",
    "label",
    "confidence",
    "source",
    "app_version",
    "at",
    "thumbs_up_count",
    "is_high_star_negative",
    "content_original",
    "cleaned_text",
  ];
  const lines = [header.join(",")];
  for (const r of items) {
    lines.push(
      [
        meta.app_id,
        meta.title,
        r.review_id,
        r.score,
        r.label,
        r.confidence.toFixed(4),
        r.source,
        r.app_version,
        r.at,
        r.thumbs_up_count,
        r.is_high_star_negative ? "true" : "false",
        r.content_original,
        r.cleaned_text,
      ]
        .map(escapeCsvCell)
        .join(","),
    );
  }
  const blob = new Blob(["\uFEFF" + lines.join("\r\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `live_${meta.app_id.replace(/[^a-zA-Z0-9_-]/g, "_")}_${items.length}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderHighlightedTokens(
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
        <span key={idx} className="mr-1 inline-block">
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
          "mr-1 mb-1 inline-block rounded border px-1.5 py-0.5 text-[11px] font-medium",
          toneClass,
        )}
      >
        {word}
      </span>
    );
  });
}

function parseSseBlock(block: string): { event: string; data: unknown } | null {
  let eventName = "message";
  const dataLines: string[] = [];
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith("event:")) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }
  if (!dataLines.length) return null;
  try {
    return { event: eventName, data: JSON.parse(dataLines.join("\n")) };
  } catch {
    return null;
  }
}

export function LiveGooglePlayView() {
  const presetsQuery = useQuery({
    queryKey: ["live-presets"],
    queryFn: () => apiFetch<LivePresetsResponse>("live/presets"),
    staleTime: 60_000,
  });

  const [queryInput, setQueryInput] = useState("");
  const [selectedAppId, setSelectedAppId] = useState("");
  const [selectedGameTitle, setSelectedGameTitle] = useState("");
  const [count, setCount] = useState<50 | 100 | 200>(100);
  const [sort, setSort] = useState<"newest" | "relevant">("newest");
  const [modelKey, setModelKey] = useState("logistic_regression");
  const [sourceMode, setSourceMode] = useState<"online" | "offline">("online");

  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<LiveGameSearchItem[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);

  // Streaming state
  const abortRef = useRef<AbortController | null>(null);
  const [streaming, setStreaming] = useState(false);
  const [stageMessage, setStageMessage] = useState("");
  const [progress, setProgress] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [streamError, setStreamError] = useState<{
    message: string;
    canUseFallback: boolean;
  } | null>(null);

  // Active live result state
  const [activeMeta, setActiveMeta] = useState<LiveGameMeta | null>(null);
  const [activeSummary, setActiveSummary] = useState<LiveSummary | null>(null);
  const [activeMatrix, setActiveMatrix] = useState<StarLabelRow[]>(EMPTY_STAR_MATRIX);
  const [activeItems, setActiveItems] = useState<LiveReviewItem[]>([]);
  const [activeModelName, setActiveModelName] = useState("Logistic Regression");
  const [activeLatencyMs, setActiveLatencyMs] = useState<number | null>(null);
  const [activeFromCache, setActiveFromCache] = useState(false);
  const [activeIsFallback, setActiveIsFallback] = useState(false);

  // Filters on streamed reviews
  const [labelFilter, setLabelFilter] = useState("");
  const [scoreFilter, setScoreFilter] = useState("");
  const [highStarNegOnly, setHighStarNegOnly] = useState(false);
  const [reviewSearch, setReviewSearch] = useState("");

  // Inline keyword attribution cache per reviewId + modelKey
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [attrLoadingId, setAttrLoadingId] = useState<string | null>(null);
  const [attrCache, setAttrCache] = useState<Record<string, PredictResponse>>({});
  const [attrError, setAttrError] = useState<string | null>(null);

  // Session scan history (persisted in sessionStorage only — never touches 79k CSV)
  const [sessionScans, setSessionScans] = useState<LiveScanRecord[]>([]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = window.sessionStorage.getItem(SESSION_SCANS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as LiveScanRecord[];
          if (Array.isArray(parsed)) {
            setSessionScans(parsed.slice(0, MAX_SESSION_SCANS));
          }
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => {
      window.clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!streaming) return;
    const startMs = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startMs);
    }, 100);
    return () => window.clearInterval(timer);
  }, [streaming]);

  function saveSessionScan(record: LiveScanRecord) {
    setSessionScans((prev) => {
      const filtered = prev.filter((item) => item.id !== record.id);
      const next = [record, ...filtered].slice(0, MAX_SESSION_SCANS);
      try {
        window.sessionStorage.setItem(SESSION_SCANS_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  }

  function restoreSessionScan(record: LiveScanRecord) {
    abortRef.current?.abort();
    setStreaming(false);
    setStreamError(null);
    setActiveMeta(record.meta);
    setActiveSummary(record.summary);
    setActiveMatrix(record.star_matrix);
    setActiveItems(record.items);
    setActiveModelName(record.model_name);
    setActiveLatencyMs(record.total_latency_ms);
    setActiveFromCache(record.from_cache);
    setActiveIsFallback(record.is_fallback);
    setSelectedAppId(record.meta.app_id);
    setSelectedGameTitle(record.meta.title);
    setModelKey(record.model_key);
    setSourceMode(record.is_fallback ? "offline" : "online");
    setExpandedId(null);
    setProgress(100);
    setStageMessage("Đã mở lại kết quả từ lịch sử phiên.");
  }

  function clearSessionScans() {
    setSessionScans([]);
    try {
      window.sessionStorage.removeItem(SESSION_SCANS_KEY);
    } catch {
      // ignore
    }
  }

  async function handleSearch() {
    const q = queryInput.trim();
    if (!q) {
      setSearchError("Vui lòng nhập tên game, đường dẫn Google Play hoặc mã appId.");
      return;
    }
    setSearching(true);
    setSearchError(null);
    setShowDropdown(true);
    try {
      const res = await apiFetch<LiveSearchResponse>(
        `live/search?q=${encodeURIComponent(q)}&limit=8`,
      );
      setSearchResults(res.items);
      if (res.items.length === 0) {
        setSearchError("Không tìm thấy tựa game phù hợp trên Google Play.");
      }
    } catch (err) {
      setSearchResults([]);
      setSearchError(
        err instanceof Error ? err.message : "Không thể tìm kiếm trên Google Play.",
      );
    } finally {
      setSearching(false);
    }
  }

  async function runLiveStream(opts: {
    target?: string;
    titleHint?: string;
    useFallback?: boolean;
    forceRefresh?: boolean;
    countOverride?: 50 | 100 | 200;
    sortOverride?: "newest" | "relevant";
    modelOverride?: string;
  }) {
    const useFallback = Boolean(opts.useFallback);
    const target = (opts.target ?? selectedAppId) || queryInput.trim();
    if (!useFallback && !target) {
      setStreamError({
        message: "Hãy chọn một game gợi ý, tìm kiếm trên Google Play hoặc dán link/appId.",
        canUseFallback: Boolean(presetsQuery.data?.fallback_available),
      });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const activeCount = opts.countOverride ?? count;
    const activeSort = opts.sortOverride ?? sort;
    const activeModel = opts.modelOverride ?? modelKey;

    setShowDropdown(false);
    setStreaming(true);
    setStreamError(null);
    setProgress(4);
    setElapsedMs(0);
    setStageMessage(
      useFallback
        ? "Đang chuẩn bị bản ghi dự phòng Offline..."
        : `Đang kết nối tới luồng dữ liệu ${opts.titleHint || target}...`,
    );
    setActiveMeta(null);
    setActiveSummary(null);
    setActiveMatrix(EMPTY_STAR_MATRIX);
    setActiveItems([]);
    setActiveLatencyMs(null);
    setActiveFromCache(false);
    setActiveIsFallback(useFallback);
    setExpandedId(null);
    setAttrError(null);
    setLabelFilter("");
    setScoreFilter("");
    setHighStarNegOnly(false);
    setReviewSearch("");

    let localMeta: LiveGameMeta | null = null;
    const localItems: LiveReviewItem[] = [];

    try {
      const response = await fetch("/api/v1/live/analyze/stream", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          app_id_or_url: target,
          count: activeCount,
          sort: activeSort,
          model_key: activeModel,
          use_fallback: useFallback,
          force_refresh: Boolean(opts.forceRefresh),
        }),
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok || !response.body) {
        let detail = `Lỗi HTTP ${response.status}`;
        try {
          const j = (await response.json()) as { detail?: string };
          if (j.detail) detail = j.detail;
        } catch {
          // ignore
        }
        throw new Error(detail);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() || "";

        for (const rawBlock of parts) {
          const parsed = parseSseBlock(rawBlock.trim());
          if (!parsed) continue;
          const payload = parsed.data as Record<string, unknown>;

          if (parsed.event === "stage") {
            if (typeof payload.message === "string") setStageMessage(payload.message);
            if (typeof payload.progress === "number") setProgress(payload.progress);
          } else if (parsed.event === "metadata") {
            const meta = payload as unknown as LiveGameMeta;
            localMeta = meta;
            setActiveMeta(meta);
            setSelectedAppId(meta.app_id);
            setSelectedGameTitle(meta.title);
            setActiveFromCache(Boolean(meta.from_cache));
            setActiveIsFallback(Boolean(meta.is_fallback));
          } else if (parsed.event === "batch_chunk") {
            const chunkItems = (payload.items as LiveReviewItem[]) || [];
            localItems.push(...chunkItems);
            setActiveItems([...localItems]);
            if (payload.summary) setActiveSummary(payload.summary as LiveSummary);
            if (payload.star_matrix) setActiveMatrix(payload.star_matrix as StarLabelRow[]);
            if (typeof payload.progress === "number") setProgress(payload.progress);
            const proc = Number(payload.processed || localItems.length);
            const tot = Number(payload.total || activeCount);
            setStageMessage(`Đang phân tích bình luận: ${proc}/${tot}...`);
          } else if (parsed.event === "done") {
            const finalSummary = payload.summary as LiveSummary;
            const finalMatrix = payload.star_matrix as StarLabelRow[];
            const totalLatency = Number(payload.total_latency_ms || 0);
            const mName = String(payload.model_name || activeModel);
            const mKey = String(payload.model_key || activeModel);
            const fCache = Boolean(payload.from_cache);
            const fBack = Boolean(payload.is_fallback);

            setActiveSummary(finalSummary);
            setActiveMatrix(finalMatrix);
            setActiveModelName(mName);
            setActiveLatencyMs(totalLatency);
            setActiveFromCache(fCache);
            setActiveIsFallback(fBack);
            setProgress(100);
            setStageMessage(
              `Hoàn tất ${finalSummary.processed} bình luận trong ${(totalLatency / 1000).toFixed(2)}s.`,
            );

            if (localMeta) {
              saveSessionScan({
                id: `${localMeta.app_id}|${mKey}|${activeSort}|${finalSummary.processed}|${fBack ? "fb" : "live"}`,
                timestamp: new Date().toLocaleTimeString("vi-VN", {
                  hour: "2-digit",
                  minute: "2-digit",
                }),
                meta: localMeta,
                model_key: mKey,
                model_name: mName,
                sort: activeSort,
                count: activeCount,
                summary: finalSummary,
                star_matrix: finalMatrix,
                items: [...localItems],
                total_latency_ms: totalLatency,
                from_cache: fCache,
                is_fallback: fBack,
              });
            }
          } else if (parsed.event === "error") {
            setStreamError({
              message: String(payload.message || "Lỗi khi xử lý luồng trực tiếp."),
              canUseFallback: Boolean(payload.can_use_fallback),
            });
          }
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setStageMessage("Đã dừng phiên phân tích trực tiếp.");
      } else {
        setStreamError({
          message:
            err instanceof Error
              ? err.message
              : "Không thể kết nối luồng phân tích trực tiếp.",
          canUseFallback: Boolean(presetsQuery.data?.fallback_available) && !useFallback,
        });
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setStreaming(false);
    }
  }

  function handleStopStream() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }

  function handleSelectGame(item: LiveGameSearchItem) {
    setQueryInput(item.title);
    setSelectedAppId(item.app_id);
    setSelectedGameTitle(item.title);
    setSourceMode("online");
    setShowDropdown(false);
    setSearchError(null);
    void runLiveStream({ target: item.app_id, titleHint: item.title, useFallback: false });
  }

  async function toggleExplain(item: LiveReviewItem) {
    if (expandedId === item.review_id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(item.review_id);
    setAttrError(null);
    const cacheKey = `${modelKey}:${item.review_id}`;
    if (attrCache[cacheKey]) return;

    setAttrLoadingId(item.review_id);
    try {
      const res = await apiPostJson<PredictResponse>("inference/predict", {
        text: item.content_original,
        model_key: modelKey,
      });
      setAttrCache((prev) => ({ ...prev, [cacheKey]: res }));
    } catch (err) {
      setAttrError(
        err instanceof Error ? err.message : "Không thể tải giải thích từ khóa.",
      );
    } finally {
      setAttrLoadingId(null);
    }
  }

  const filteredItems = useMemo(() => {
    const q = reviewSearch.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (labelFilter && item.label !== labelFilter) return false;
      if (scoreFilter && String(item.score) !== scoreFilter) return false;
      if (highStarNegOnly && !item.is_high_star_negative) return false;
      if (q && !item.content_original.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeItems, labelFilter, scoreFilter, highStarNegOnly, reviewSearch]);

  const models = presetsQuery.data?.models ?? [];
  const quickPicks = presetsQuery.data?.quick_picks ?? [];
  const fallbackAvailable = Boolean(presetsQuery.data?.fallback_available);

  const posCount = activeSummary?.counts["tích cực"] ?? 0;
  const negCount = activeSummary?.counts["tiêu cực"] ?? 0;
  const irrCount = activeSummary?.counts["không liên quan"] ?? 0;
  const posPct = activeSummary?.percentages["tích cực"] ?? 0;
  const negPct = activeSummary?.percentages["tiêu cực"] ?? 0;

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-editorial text-2xl font-semibold text-ink">
              Live Google Play · Đào & phân tích trực tiếp
            </h1>
            <Badge tone="info">
              <Radio className="mr-1 h-3 w-3" aria-hidden="true" />
              SSE Streaming
            </Badge>
          </div>
          <p className="mt-1 text-sm text-ink-muted">
            Tìm game bất kỳ trên Google Play (hoặc dán link / appId), kéo bình luận tiếng Anh
            mới nhất và xem mô hình phân loại đổ dần theo thời gian thực.
          </p>
        </div>
      </div>

      {/* Control Panel */}
      <section className="dash-card">
        <div className="dash-card-body space-y-4">
          {/* Search + Direct Run */}
          <div className="relative">
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-ink-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={queryInput}
                  onChange={(e) => {
                    setQueryInput(e.target.value);
                    setSearchError(null);
                    if (!e.target.value.trim()) {
                      setSearchResults([]);
                      setShowDropdown(false);
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      if (looksLikeAppIdOrUrl(queryInput)) {
                        void runLiveStream({ target: queryInput.trim() });
                      } else {
                        void handleSearch();
                      }
                    }
                  }}
                  placeholder="Nhập tên game (vd: Clash Royale) hoặc dán link Google Play / appId..."
                  className="h-9 w-full rounded-lg border border-hairline bg-canvas pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-info-mark focus:outline-none"
                />
              </div>

              <Button
                variant="secondary"
                disabled={searching || !queryInput.trim()}
                onClick={() => void handleSearch()}
              >
                {searching ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                Tìm game
              </Button>

              {streaming ? (
                <Button variant="secondary" onClick={handleStopStream}>
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  Dừng
                </Button>
              ) : sourceMode === "offline" ? (
                <Button
                  disabled={!fallbackAvailable}
                  onClick={() =>
                    void runLiveStream({
                      target: "com.supercell.clashroyale",
                      titleHint: "Clash Royale (Offline)",
                      useFallback: true,
                    })
                  }
                >
                  <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Chạy bản dự phòng (Offline)
                </Button>
              ) : (
                <Button
                  disabled={!selectedAppId && !looksLikeAppIdOrUrl(queryInput)}
                  onClick={() =>
                    void runLiveStream({
                      target: looksLikeAppIdOrUrl(queryInput)
                        ? queryInput.trim()
                        : selectedAppId,
                      titleHint: selectedGameTitle || queryInput.trim(),
                      useFallback: false,
                    })
                  }
                >
                  <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                  Đào Online từ Google Play
                </Button>
              )}
            </div>

            {searchError ? (
              <p className="mt-2 text-xs text-negative-ink">{searchError}</p>
            ) : null}

            {/* Search results list */}
            {showDropdown && searchResults.length > 0 ? (
              <div className="mt-2 rounded-xl border border-hairline bg-surface shadow-lg overflow-hidden">
                <div className="flex items-center justify-between border-b border-hairline px-3 py-1.5 text-[11px] text-ink-muted">
                  <span>Chọn tựa game để đào bình luận ({searchResults.length} kết quả)</span>
                  <button
                    type="button"
                    onClick={() => setShowDropdown(false)}
                    className="inline-flex items-center gap-0.5 hover:text-ink cursor-pointer"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                    Đóng
                  </button>
                </div>
                <div className="max-h-72 divide-y divide-hairline overflow-auto">
                  {searchResults.map((item) => (
                    <button
                      key={item.app_id}
                      type="button"
                      onClick={() => handleSelectGame(item)}
                      className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-subtle/60 cursor-pointer"
                    >
                      {item.icon ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={item.icon}
                          alt={item.title}
                          className="h-10 w-10 shrink-0 rounded-lg border border-hairline object-cover"
                        />
                      ) : (
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-hairline bg-subtle text-xs font-semibold text-ink-muted">
                          GP
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-semibold text-ink">
                            {item.title}
                          </span>
                          {item.in_dataset ? (
                            <Badge tone="warning">Trong tập 414 game</Badge>
                          ) : (
                            <Badge tone="positive">Game mới</Badge>
                          )}
                        </div>
                        <p className="truncate text-xs text-ink-muted">
                          {item.developer} · {item.score ? `${item.score.toFixed(1)}★` : "—"} ·{" "}
                          {item.installs} · <span className="font-mono">{item.app_id}</span>
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>

          {/* Quick-picks + Options */}
          <div className="flex flex-col gap-3 border-t border-hairline pt-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-ink-muted">
                Game mới gợi ý (demo 1 chạm):
              </span>
              {quickPicks.map((qp) => (
                <button
                  key={qp.app_id}
                  type="button"
                  disabled={streaming}
                  onClick={() => {
                    setQueryInput(qp.title);
                    setSelectedAppId(qp.app_id);
                    setSelectedGameTitle(qp.title);
                    setSourceMode("online");
                    void runLiveStream({ target: qp.app_id, titleHint: qp.title, useFallback: false });
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border border-hairline bg-subtle/50 px-3 py-1 text-xs font-medium text-ink transition-colors hover:border-info-mark hover:bg-subtle cursor-pointer disabled:opacity-50",
                    selectedAppId === qp.app_id && "border-info-mark bg-info-bg text-info-ink",
                  )}
                >
                  <Sparkles className="h-3 w-3 text-info-ink" aria-hidden="true" />
                  <span>{qp.title}</span>
                </button>
              ))}
            </div>

            {fallbackAvailable ? (
              <Button
                variant="secondary"
                disabled={streaming}
                onClick={() => {
                  setSourceMode("offline");
                  void runLiveStream({
                    target: "com.supercell.clashroyale",
                    titleHint: "Clash Royale (Offline)",
                    useFallback: true,
                  });
                }}
              >
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                Demo dự phòng (Offline)
              </Button>
            ) : null}
          </div>

          {/* Compact Parameter Bar */}
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-ink-muted">Nguồn dữ liệu:</span>
              <div className="market-segments">
                <button
                  type="button"
                  aria-pressed={sourceMode === "online"}
                  onClick={() => setSourceMode("online")}
                  className="inline-flex items-center gap-1"
                >
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  Online (Google Play)
                </button>
                <button
                  type="button"
                  disabled={!fallbackAvailable}
                  aria-pressed={sourceMode === "offline"}
                  onClick={() => setSourceMode("offline")}
                  className="inline-flex items-center gap-1 disabled:opacity-50"
                >
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  Offline (Dự phòng)
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-ink-muted">Số lượng:</span>
              <div className="market-segments">
                {([50, 100, 200] as const).map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={count === n}
                    onClick={() => setCount(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-ink-muted">Sắp xếp:</span>
              <div className="market-segments">
                <button
                  type="button"
                  aria-pressed={sort === "newest"}
                  onClick={() => setSort("newest")}
                >
                  Mới nhất
                </button>
                <button
                  type="button"
                  aria-pressed={sort === "relevant"}
                  onClick={() => setSort("relevant")}
                >
                  Hữu ích nhất
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-ink-muted">Mô hình:</span>
              <select
                aria-label="Chọn mô hình phân loại"
                value={modelKey}
                onChange={(e) => {
                  setModelKey(e.target.value);
                  setExpandedId(null);
                }}
                className="h-8 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink focus:border-info-mark focus:outline-none"
              >
                {models.length > 0 ? (
                  models.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.name}
                      {m.is_champion ? " (Chủ lực)" : ""}
                      {m.is_heavy ? ` · ${m.size_mb} MB` : ""}
                    </option>
                  ))
                ) : (
                  <option value="logistic_regression">Logistic Regression (Chủ lực)</option>
                )}
              </select>
            </div>

            <span className="text-ink-muted">
              Ngôn ngữ cố định: <strong className="text-ink">Tiếng Anh (US)</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Session History Strip */}
      {sessionScans.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
            <History className="h-3.5 w-3.5" aria-hidden="true" />
            Phiên này:
          </span>
          {sessionScans.map((rec) => (
            <button
              key={rec.id}
              type="button"
              onClick={() => restoreSessionScan(rec)}
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-1 text-xs text-ink hover:border-info-mark cursor-pointer"
            >
              <span className="font-medium">{rec.meta.title}</span>
              <span className="text-ink-muted">
                ({rec.summary.processed} · {(rec.summary.percentages["tiêu cực"] ?? 0).toFixed(0)}% TC)
              </span>
              {rec.is_fallback ? (
                <span className="text-[10px] font-medium text-warning-ink">Offline</span>
              ) : (
                <span className="text-[10px] font-medium text-positive-ink">Online</span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={clearSessionScans}
            className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-negative-ink cursor-pointer"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Xóa lịch sử phiên
          </button>
        </div>
      ) : null}

      {/* Progress Banner */}
      {streaming || (stageMessage && !streamError && activeItems.length > 0) ? (
        <div className="dash-card">
          <div className="dash-card-body space-y-2 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-ink">
                {streaming ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-info-ink" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-positive-ink" aria-hidden="true" />
                )}
                <span className="font-medium">{stageMessage}</span>
              </div>
              <div className="flex items-center gap-3 font-mono text-ink-muted tabular-nums">
                {activeSummary ? (
                  <span>
                    {activeSummary.processed}/{activeSummary.total} review
                  </span>
                ) : null}
                <span>
                  {((streaming ? elapsedMs : activeLatencyMs ?? elapsedMs) / 1000).toFixed(2)}s
                </span>
                <span className="font-semibold text-ink">{progress}%</span>
              </div>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-subtle">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-200",
                  streaming ? "bg-info-mark" : "bg-positive-mark",
                )}
                style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* Stream Error */}
      {streamError ? (
        <div className="space-y-3">
          <ErrorBanner title="Không thể hoàn tất phiên đào trực tiếp" message={streamError.message} />
          {streamError.canUseFallback ? (
            <Button
              variant="secondary"
              onClick={() =>
                void runLiveStream({
                  target: "com.supercell.clashroyale",
                  titleHint: "Clash Royale (Offline)",
                  useFallback: true,
                })
              }
            >
              <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
              Chạy bản dự phòng Offline (Clash Royale)
            </Button>
          ) : null}
        </div>
      ) : null}

      {/* Empty State */}
      {!activeMeta && !streaming && !streamError ? (
        <section className="dash-card">
          <div className="dash-card-body flex flex-col items-center justify-center py-14 text-center">
            <Radio className="mb-3 h-8 w-8 text-ink-muted" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink">
              Sẵn sàng kiểm thử trên dữ liệu Google Play trực tiếp
            </h2>
            <p className="mt-1 max-w-lg text-sm text-ink-muted">
              Bấm một trong 3 chip <strong className="text-ink">Game mới gợi ý</strong> ở trên
              hoặc tìm tên game bất kỳ. Toàn bộ luồng kéo review và phân loại bằng mô hình sẽ
              chạy xong trong khoảng 3–5 giây (không sửa đổi tập dữ liệu gốc 79.291 mẫu).
            </p>
          </div>
        </section>
      ) : null}

      {/* Live Results Dashboard */}
      {activeMeta ? (
        <div className="space-y-5">
          {/* Game Info Strip */}
          <section className="dash-card">
            <div className="dash-card-body flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-3.5">
                {activeMeta.icon ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={activeMeta.icon}
                    alt={activeMeta.title}
                    className="h-14 w-14 shrink-0 rounded-xl border border-hairline object-cover"
                  />
                ) : (
                  <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-hairline bg-subtle text-sm font-semibold text-ink-muted">
                    GP
                  </div>
                )}
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate font-editorial text-xl font-semibold text-ink">
                      {activeMeta.title}
                    </h2>
                    {activeMeta.in_dataset ? (
                      <Badge tone="warning">Đã có trong tập 414 game</Badge>
                    ) : (
                      <Badge tone="positive">Game mới (ngoài tập 414 game)</Badge>
                    )}
                    {activeIsFallback ? (
                      <Badge tone="warning">Nguồn: Dự phòng Offline</Badge>
                    ) : activeFromCache ? (
                      <Badge tone="info">Nguồn: Online (Cache RAM)</Badge>
                    ) : (
                      <Badge tone="positive">Nguồn: Online · Google Play trực tiếp</Badge>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted">
                    {activeMeta.developer} · {activeMeta.genre} ·{" "}
                    {activeMeta.score ? `${activeMeta.score.toFixed(2)}★ trên Play Store` : "—"} ·{" "}
                    {activeMeta.installs} · Mô hình:{" "}
                    <strong className="text-ink">{activeModelName}</strong>
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeMeta.in_dataset && activeMeta.matched_game_slug ? (
                  <Link
                    href={`/games/${activeMeta.matched_game_slug}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-subtle/40 px-3 text-xs font-medium text-ink hover:border-info-mark"
                  >
                    So sánh tập cũ
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </Link>
                ) : null}

                {activeMeta.url ? (
                  <a
                    href={activeMeta.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-subtle/40 px-3 text-xs font-medium text-ink hover:border-info-mark"
                  >
                    Mở Play Store
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : null}

                <Button
                  variant="secondary"
                  disabled={streaming}
                  onClick={() => {
                    setSourceMode("online");
                    void runLiveStream({
                      target: activeMeta.app_id,
                      titleHint: activeMeta.title,
                      useFallback: false,
                      forceRefresh: true,
                    });
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Kéo mới (bỏ cache)
                </Button>

                <Button
                  variant="secondary"
                  disabled={activeItems.length === 0}
                  onClick={() => exportScanToCsv(activeMeta, activeItems)}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Tải CSV kết quả
                </Button>
              </div>
            </div>
          </section>

          {/* 4 KPI Strip */}
          {activeSummary ? (
            <div className="health-summary">
              <div className="health-stat" data-tone="info">
                <span>Bình luận đã phân tích</span>
                <strong>
                  {activeSummary.processed}/{activeSummary.total}
                </strong>
                <small>Điểm sao TB lô này: {activeSummary.avg_score.toFixed(2)}★</small>
              </div>
              <div className="health-stat" data-tone="ok">
                <span>Tích cực</span>
                <strong>{posPct.toFixed(1)}%</strong>
                <small>{formatNumber(posCount)} bình luận</small>
              </div>
              <div className="health-stat" data-tone="error">
                <span>Tiêu cực</span>
                <strong>{negPct.toFixed(1)}%</strong>
                <small>
                  {formatNumber(negCount)} tiêu cực · {irrCount} K. liên quan ·{" "}
                  {activeSummary.guard_count} Guard
                </small>
              </div>
              <div className="health-stat" data-tone="warning">
                <span>4–5★ nhưng Tiêu cực</span>
                <strong>{formatNumber(activeSummary.high_star_negative_count)}</strong>
                <small>
                  Lệch sao: {activeSummary.high_star_negative_rate.toFixed(1)}% (1–2★ Tích cực:{" "}
                  {activeSummary.low_star_positive_count})
                </small>
              </div>
            </div>
          ) : null}

          {/* Star vs Predicted Label Matrix */}
          <StarLabelMatrixChart
            rows={activeMatrix}
            title="Điểm sao Google Play vs Nhãn mô hình dự đoán"
            subtitle="Kiểm chứng trực tiếp hiện tượng lệch sao trên dữ liệu mới kéo về."
            height={280}
          />

          {/* Interactive Review Browser */}
          <section className="dash-card">
            <div className="dash-card-header">
              <div>
                <h2 className="dash-card-title">
                  Danh sách bình luận trực tiếp ({formatNumber(filteredItems.length)}/
                  {formatNumber(activeItems.length)})
                </h2>
                <p className="dash-card-subtitle">
                  Bấm &ldquo;Giải thích từ khóa&rdquo; để xem các từ đẩy dự đoán hoặc mở ở Tab 1 để
                  so sánh cả 6 mô hình.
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
                    value={reviewSearch}
                    onChange={(e) => setReviewSearch(e.target.value)}
                    placeholder="Lọc nội dung..."
                    className="h-8 w-44 rounded-lg border border-hairline bg-canvas pl-8 pr-2.5 text-xs text-ink focus:border-info-mark focus:outline-none"
                  />
                </div>

                <select
                  aria-label="Lọc theo nhãn dự đoán"
                  value={labelFilter}
                  onChange={(e) => setLabelFilter(e.target.value)}
                  className="h-8 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink focus:border-info-mark focus:outline-none"
                >
                  <option value="">Tất cả nhãn</option>
                  <option value="tiêu cực">Tiêu cực</option>
                  <option value="tích cực">Tích cực</option>
                  <option value="không liên quan">Không liên quan</option>
                </select>

                <select
                  aria-label="Lọc theo số sao"
                  value={scoreFilter}
                  onChange={(e) => setScoreFilter(e.target.value)}
                  className="h-8 rounded-lg border border-hairline bg-canvas px-2.5 text-xs text-ink focus:border-info-mark focus:outline-none"
                >
                  <option value="">Mọi số sao</option>
                  {[5, 4, 3, 2, 1].map((s) => (
                    <option key={s} value={String(s)}>
                      {s} sao
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  aria-pressed={highStarNegOnly}
                  onClick={() => setHighStarNegOnly((v) => !v)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer",
                    highStarNegOnly
                      ? "border-warning-border bg-warning-bg text-warning-ink"
                      : "border-hairline bg-canvas text-ink-secondary hover:bg-subtle",
                  )}
                >
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  Chỉ xem 4–5★ nhưng Tiêu cực
                </button>
              </div>
            </div>

            {attrError ? (
              <div className="border-b border-hairline bg-negative-bg/40 px-4 py-2 text-xs text-negative-ink">
                {attrError}
              </div>
            ) : null}

            <div className="divide-y divide-hairline">
              {filteredItems.length === 0 ? (
                <div className="px-6 py-10 text-center text-sm text-ink-muted">
                  Không có bình luận nào khớp bộ lọc hiện tại.
                </div>
              ) : (
                filteredItems.map((item) => {
                  const isExpanded = expandedId === item.review_id;
                  const attrData = attrCache[`${modelKey}:${item.review_id}`];
                  const isLoadingAttr = attrLoadingId === item.review_id;
                  const scoreText =
                    item.score_type === "svm_margin"
                      ? `biên ${item.confidence.toFixed(2)}`
                      : `${(item.confidence * 100).toFixed(1)}%`;

                  return (
                    <article
                      key={item.review_id}
                      className="space-y-2.5 px-5 py-3.5 transition-colors hover:bg-subtle/30"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="rounded-md border border-hairline bg-subtle/60 px-2 py-0.5 font-mono font-semibold text-ink">
                            {item.score}★
                          </span>
                          <Badge tone={sentimentToTone(item.label)}>
                            {sentimentDisplayLabel(item.label)}
                          </Badge>
                          <span className="font-mono text-ink-muted">{scoreText}</span>
                          {item.source === "guard" ? <Badge tone="warning">Guard</Badge> : null}
                          {item.is_high_star_negative ? (
                            <Badge tone="warning">Lệch sao 4–5★</Badge>
                          ) : null}
                          <span className="text-ink-muted">
                            v{item.app_version} · {formatShortDate(item.at)}
                          </span>
                          {item.thumbs_up_count > 0 ? (
                            <span className="inline-flex items-center gap-1 text-ink-muted">
                              <ThumbsUp className="h-3 w-3" aria-hidden="true" />
                              {item.thumbs_up_count}
                            </span>
                          ) : null}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void toggleExplain(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-hairline bg-canvas px-2.5 py-1 text-xs font-medium text-ink hover:border-info-mark cursor-pointer"
                          >
                            <Sparkles className="h-3 w-3 text-info-ink" aria-hidden="true" />
                            {isExpanded ? "Ẩn giải thích" : "Giải thích từ khóa"}
                          </button>

                          <Link
                            href={`/?text=${encodeURIComponent(item.content_original)}&game=${encodeURIComponent(activeMeta.title)}`}
                            className="inline-flex items-center gap-1 rounded-md border border-hairline bg-canvas px-2.5 py-1 text-xs font-medium text-info-ink hover:border-info-mark"
                          >
                            <FlaskConical className="h-3 w-3" aria-hidden="true" />
                            Mở ở Tab 1
                          </Link>
                        </div>
                      </div>

                      <p className="text-sm leading-relaxed text-ink">
                        {item.content_original || (
                          <span className="italic text-ink-muted">(Bình luận rỗng)</span>
                        )}
                      </p>

                      {isExpanded ? (
                        <div className="rounded-lg border border-hairline bg-subtle/40 p-3 text-xs space-y-2.5">
                          {isLoadingAttr ? (
                            <div className="flex items-center gap-2 text-ink-muted">
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              Đang tính trọng số từ khóa...
                            </div>
                          ) : attrData ? (
                            <>
                              <div>
                                <p className="mb-1 font-semibold text-ink-secondary">
                                  Văn bản sau tiền xử lý & tô màu từ khóa:
                                </p>
                                <div className="leading-relaxed">
                                  {renderHighlightedTokens(
                                    attrData.cleaned_text,
                                    attrData.token_attributions,
                                  )}
                                </div>
                              </div>

                              {attrData.attribution_supported &&
                              attrData.token_attributions.length > 0 ? (
                                <div className="flex flex-wrap gap-1.5 border-t border-hairline pt-2">
                                  {attrData.token_attributions.slice(0, 8).map((tok) => (
                                    <span
                                      key={tok.token}
                                      className={cn(
                                        "inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[11px]",
                                        tok.direction === "tích cực"
                                          ? "border-positive-border bg-positive-bg text-positive-ink"
                                          : tok.direction === "tiêu cực"
                                            ? "border-negative-border bg-negative-bg text-negative-ink"
                                            : "border-neutral-border bg-neutral-bg text-neutral-ink",
                                      )}
                                    >
                                      <span>{tok.token}</span>
                                      <span>
                                        {tok.impact >= 0 ? "+" : ""}
                                        {tok.impact.toFixed(2)}
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              ) : attrData.attribution_note ? (
                                <p className="text-ink-muted">{attrData.attribution_note}</p>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      ) : null}
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
