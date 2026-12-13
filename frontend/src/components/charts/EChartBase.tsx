"use client";

import { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { ECharts, EChartsOption } from "echarts";
import { cn } from "@/lib/cn";

function resolveFontString(
  raw: string,
  styles: CSSStyleDeclaration,
  cache: Map<string, string>,
): string {
  const cached = cache.get(raw);
  if (cached !== undefined) return cached;
  const resolved = raw.replace(/var\((--[\w-]+)\),?\s*/g, (_, token: string) => {
    const font = styles.getPropertyValue(token).trim();
    return font ? `${font}, ` : "";
  });
  cache.set(raw, resolved);
  return resolved;
}

function resolveChartFonts(
  value: unknown,
  styles: CSSStyleDeclaration,
  cache: Map<string, string>,
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => resolveChartFonts(item, styles, cache));
  }
  if (!value || typeof value !== "object" || Object.getPrototypeOf(value) !== Object.prototype) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      key === "fontFamily" && typeof item === "string"
        ? resolveFontString(item, styles, cache)
        : resolveChartFonts(item, styles, cache),
    ]),
  );
}

export interface EChartBaseProps {
  option: EChartsOption | null;
  height?: number;
  className?: string;
  notMerge?: boolean;
  ariaLabel?: string;
  onEvents?: Record<string, ((params: unknown) => void) | undefined>;
}

export function EChartBase({
  option,
  height = 340,
  className,
  notMerge = true,
  ariaLabel,
  onEvents,
}: EChartBaseProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<ECharts | null>(null);
  const fontCacheRef = useRef<Map<string, string>>(new Map());
  const eventsRef = useRef(onEvents);

  useEffect(() => {
    eventsRef.current = onEvents;
  }, [onEvents]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el, undefined, {
      renderer: "canvas",
    });
    chartRef.current = instance;

    let rafId: number | null = null;
    const resizeObserver = new ResizeObserver(() => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (chartRef.current && !chartRef.current.isDisposed()) {
          chartRef.current.resize();
        }
      });
    });
    resizeObserver.observe(el);

    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (!cancelled && !instance.isDisposed()) {
        instance.resize();
      }
    });

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      if (!instance.isDisposed()) instance.dispose();
      if (chartRef.current === instance) chartRef.current = null;
    };
  }, []);

  useEffect(() => {
    const instance = chartRef.current;
    const el = containerRef.current;
    if (!instance || instance.isDisposed() || !el || !option) return;

    const styles = getComputedStyle(document.body);
    const resolved = resolveChartFonts(option, styles, fontCacheRef.current) as EChartsOption;
    instance.setOption(resolved, { notMerge });
  }, [option, notMerge]);

  useEffect(() => {
    const instance = chartRef.current;
    if (!instance || instance.isDisposed()) return;
    const handlers = eventsRef.current;
    if (!handlers) return;

    const entries = Object.entries(handlers).filter(
      (entry): entry is [string, (params: unknown) => void] => typeof entry[1] === "function",
    );
    for (const [evt, fn] of entries) {
      instance.on(evt, fn);
    }
    return () => {
      if (instance.isDisposed()) return;
      for (const [evt, fn] of entries) {
        instance.off(evt, fn);
      }
    };
  }, [onEvents]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel ?? "Biểu đồ thống kê"}
      className={cn("w-full", className)}
      style={{ height: `${height}px` }}
    />
  );
}
