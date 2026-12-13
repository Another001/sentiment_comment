"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { Check, Copy, Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Drawer } from "@/components/ui/Drawer";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { apiPostJson } from "@/lib/api";
import { useDeskStore } from "@/stores/useDeskStore";
import type { BriefGenerateResponse } from "@/types/sentiment";

function renderInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-ink">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[11.5px] text-ink"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function MarkdownPreview({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: string[] = [];
  let tableRows: string[][] = [];

  const flushList = (key: string) => {
    if (!listItems.length) return;
    blocks.push(
      <ul
        key={key}
        className="list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed text-ink-secondary"
      >
        {listItems.map((item, i) => (
          <li key={i}>{renderInline(item)}</li>
        ))}
      </ul>,
    );
    listItems = [];
  };

  const flushTable = (key: string) => {
    if (tableRows.length < 2) {
      tableRows = [];
      return;
    }
    const header = tableRows[0] ?? [];
    const body = tableRows.slice(2);
    blocks.push(
      <div key={key} className="overflow-x-auto rounded-lg border border-hairline">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="bg-subtle text-ink-muted">
            <tr>
              {header.map((cell, i) => (
                <th key={i} className="border-b border-hairline px-3 py-2 font-semibold">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, rIdx) => (
              <tr key={rIdx} className="border-b border-hairline last:border-b-0">
                {row.map((cell, cIdx) => (
                  <td key={cIdx} className="px-3 py-1.5 text-ink-secondary">
                    {renderInline(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>,
    );
    tableRows = [];
  };

  lines.forEach((raw, idx) => {
    const line = raw.trim();
    if (!line) {
      flushList(`l-${idx}`);
      flushTable(`t-${idx}`);
      return;
    }
    if (line.startsWith("|") && line.endsWith("|")) {
      flushList(`l-${idx}`);
      const cells = line
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      tableRows.push(cells);
      return;
    }
    flushTable(`t-${idx}`);

    if (line.startsWith("- ") || /^\d+\.\s/.test(line)) {
      listItems.push(line.replace(/^(?:- |\d+\.\s)/, ""));
      return;
    }
    flushList(`l-${idx}`);

    if (line.startsWith("# ")) {
      blocks.push(
        <h2 key={idx} className="font-editorial text-lg font-semibold text-ink">
          {renderInline(line.slice(2))}
        </h2>,
      );
      return;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h3
          key={idx}
          className="border-b border-hairline pb-1.5 pt-2 text-[15px] font-semibold text-ink"
        >
          {renderInline(line.slice(3))}
        </h3>,
      );
      return;
    }
    if (line.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={idx}
          className="rounded-lg border border-warning-border bg-warning-bg px-3.5 py-2.5 text-xs leading-relaxed text-warning-ink"
        >
          {renderInline(line.slice(2))}
        </blockquote>,
      );
      return;
    }
    blocks.push(
      <p key={idx} className="text-[13px] leading-relaxed text-ink-secondary">
        {renderInline(line)}
      </p>,
    );
  });

  flushList("end-l");
  flushTable("end-t");

  return <div className="space-y-3">{blocks}</div>;
}

export function BriefDrawer() {
  const open = useDeskStore((s) => s.briefDrawerOpen);
  const setOpen = useDeskStore((s) => s.setBriefDrawerOpen);
  const activeGameSlug = useDeskStore((s) => s.activeGameSlug);
  const activeGameName = useDeskStore((s) => s.activeGameName);
  const sessionHistory = useDeskStore((s) => s.sessionHistory);

  const [sourceMode, setSourceMode] = useState<"inference_session" | "game">(
    "inference_session",
  );
  const [brief, setBrief] = useState<BriefGenerateResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (open) {
      setSourceMode(activeGameSlug ? "game" : "inference_session");
    }
  }, [open, activeGameSlug]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const modeToFetch =
          sourceMode === "game" && activeGameSlug ? "game" : "inference_session";
        const payload =
          modeToFetch === "game"
            ? { mode: "game", game_slug: activeGameSlug }
            : {
                mode: "inference_session",
                items: sessionHistory.slice(0, 15).map((h) => ({
                  text: h.text,
                  label: h.label,
                  model_name: h.model_name,
                  source: h.source,
                  confidence: h.confidence,
                })),
              };
        const data = await apiPostJson<BriefGenerateResponse>("brief/generate", payload);
        if (!cancelled) setBrief(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Không thể tạo báo cáo nhanh.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [open, sourceMode, activeGameSlug, sessionHistory]);

  const handleCopy = async () => {
    if (!brief) return;
    try {
      await navigator.clipboard.writeText(brief.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownload = () => {
    if (!brief) return;
    const blob = new Blob([brief.markdown], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = brief.filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Drawer
      open={open}
      onOpenChange={setOpen}
      title={brief?.title ?? "Báo cáo nhanh (Markdown)"}
      description="Xuất nhanh tóm tắt phiên kiểm tra review hoặc hồ sơ tựa game đang xem."
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
          <div className="market-segments">
            <button
              type="button"
              aria-pressed={sourceMode === "inference_session"}
              onClick={() => setSourceMode("inference_session")}
            >
              Phiên phân tích ({sessionHistory.length})
            </button>
            <button
              type="button"
              disabled={!activeGameSlug}
              aria-pressed={sourceMode === "game"}
              onClick={() => setSourceMode("game")}
              title={
                activeGameSlug
                  ? `Xuất báo cáo cho ${activeGameName}`
                  : "Mở trang chi tiết 1 game ở Tab 2 để xuất hồ sơ game"
              }
            >
              {activeGameName ? `Game: ${activeGameName}` : "Chưa chọn game"}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={!brief || loading}
              onClick={handleCopy}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-positive-ink" />
                  Đã chép
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  Sao chép MD
                </>
              )}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={!brief || loading}
              onClick={handleDownload}
            >
              <Download className="h-3.5 w-3.5" />
              Tải .md
            </Button>
          </div>
        </div>

        {loading ? <LoadingSkeleton variant="rows" /> : null}
        {error ? <ErrorBanner message={error} /> : null}
        {!loading && !error && brief ? (
          <div className="rounded-xl border border-hairline bg-canvas p-4">
            <MarkdownPreview content={brief.markdown} />
          </div>
        ) : null}
      </div>
    </Drawer>
  );
}
