"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { LoadingSkeleton } from "@/components/ui/LoadingSkeleton";
import { apiFetch } from "@/lib/api";
import type { PresetsResponse } from "@/types/sentiment";
import { BatchInferencePanel } from "./BatchInferencePanel";
import { SingleInferencePanel } from "./SingleInferencePanel";

export function InferenceWorkbench() {
  const [tab, setTab] = useState<"single" | "batch">("single");

  const presetsQuery = useQuery({
    queryKey: ["inference-presets"],
    queryFn: () => apiFetch<PresetsResponse>("inference/presets"),
  });

  if (presetsQuery.isLoading) {
    return <LoadingSkeleton variant="page" />;
  }

  if (presetsQuery.isError || !presetsQuery.data) {
    return (
      <ErrorBanner
        title="Không kết nối được máy chủ suy luận"
        message={
          presetsQuery.error instanceof Error
            ? presetsQuery.error.message
            : "Hãy kiểm tra FastAPI Backend đang chạy tại cổng 8000."
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-editorial text-2xl font-semibold text-ink">
            Phân tích cảm xúc bình luận Google Play
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Chạy suy luận trực tiếp trên 6 mô hình ML đã đóng gói kèm chốt chặn tiền kiểm Guard và giải thích n-gram.
          </p>
        </div>

        <div className="market-segments">
          <button
            type="button"
            aria-pressed={tab === "single"}
            onClick={() => setTab("single")}
          >
            Phân tích đơn lẻ
          </button>
          <button
            type="button"
            aria-pressed={tab === "batch"}
            onClick={() => setTab("batch")}
          >
            Phân tích hàng loạt (Batch)
          </button>
        </div>
      </div>

      {tab === "single" ? (
        <SingleInferencePanel
          models={presetsQuery.data.models}
          presets={presetsQuery.data.presets}
        />
      ) : (
        <BatchInferencePanel models={presetsQuery.data.models} />
      )}
    </div>
  );
}
