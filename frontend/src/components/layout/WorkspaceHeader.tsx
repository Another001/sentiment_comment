"use client";

import Link from "next/link";
import * as Popover from "@radix-ui/react-popover";
import { ArrowUpRight, FileText, HelpCircle, Moon, Sun } from "lucide-react";
import { useDeskStore } from "@/stores/useDeskStore";
import { MainNavTabs } from "./MainNavTabs";

export function WorkspaceHeader() {
  const deskTheme = useDeskStore((s) => s.deskTheme);
  const setDeskTheme = useDeskStore((s) => s.setDeskTheme);
  const setBriefDrawerOpen = useDeskStore((s) => s.setBriefDrawerOpen);

  return (
    <header className="desk-header" data-theme={deskTheme}>
      <div className="desk-header-main">
        <Link
          href="/"
          className="desk-brand"
          aria-label="GameReview Sentiment Desk — Trang chủ"
        >
          <span className="desk-brand-mark">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect
                x="3.5"
                y="5"
                width="17"
                height="13"
                rx="3"
                stroke="currentColor"
                strokeWidth="2.1"
              />
              <path
                d="M7.5 11.5H11.5M9.5 9.5V13.5"
                stroke="currentColor"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <circle cx="15" cy="10.2" r="1.1" fill="currentColor" />
              <circle cx="17.2" cy="12.6" r="1.1" fill="currentColor" />
            </svg>
          </span>
          <span>
            GameReview Sentiment Desk
            <span className="desk-brand-sub">· Google Play ML</span>
          </span>
        </Link>

        <MainNavTabs className="desk-nav-slot" />

        <div className="desk-header-actions">
          <Popover.Root>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="desk-header-action-btn"
                aria-label="Hướng dẫn nhanh về chỉ số và quy chuẩn nhãn"
              >
                <HelpCircle className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                <span className="hidden md:inline">Hướng dẫn nhanh</span>
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                align="end"
                sideOffset={10}
                className="desk-popover space-y-3.5 text-xs leading-relaxed"
              >
                <div className="border-b border-hairline pb-2.5">
                  <p className="text-[13px] font-semibold text-ink">
                    Cách đọc chỉ số & quy chuẩn
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-muted">
                    Tóm tắt quy tắc đánh giá mô hình và gán nhãn 3 lớp.
                  </p>
                </div>

                <div>
                  <p className="font-semibold text-info-ink">
                    1. Chỉ số mục tiêu F2 (lớp Tiêu cực)
                  </p>
                  <p className="mt-0.5 text-ink-secondary">
                    Ưu tiên <span className="font-medium text-ink">Recall gấp 2 lần Precision</span>{" "}
                    để không bỏ sót phản hồi tiêu cực, kèm ngưỡng sàn CV{" "}
                    <span className="font-mono text-ink">Precision ≥ 0,85</span>.
                  </p>
                </div>

                <div>
                  <p className="font-semibold text-warning-ink">
                    2. Chốt chặn tiền kiểm (Guard)
                  </p>
                  <p className="mt-0.5 text-ink-secondary">
                    Bình luận rỗng, chỉ có emoji hoặc dấu câu (không chứa ký tự chữ/số) được ngắt
                    sớm về <span className="font-medium text-ink">Không liên quan (100%)</span>.
                  </p>
                </div>

                <div>
                  <p className="font-semibold text-negative-ink">
                    3. Chính sách 3 nhãn (bỏ Trung tính)
                  </p>
                  <p className="mt-0.5 text-ink-secondary">
                    Nhãn chỉ dựa trên nội dung văn bản (không dựa vào số sao). Khiếu nại nghiêm
                    trọng hoặc nhận xét lưng chừng (<span className="font-mono">average</span>) đều
                    quy về <span className="font-medium text-ink">Tiêu cực</span>.
                  </p>
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          <button
            type="button"
            className="desk-header-action-btn"
            aria-label={
              deskTheme === "dark"
                ? "Chuyển sang giao diện Sáng"
                : "Chuyển sang giao diện Tối"
            }
            aria-pressed={deskTheme === "light"}
            title="Chuyển giao diện Tối / Sáng"
            onClick={() => setDeskTheme(deskTheme === "dark" ? "light" : "dark")}
          >
            {deskTheme === "dark" ? (
              <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="desk-theme-label">
              {deskTheme === "dark" ? "Sáng" : "Tối"}
            </span>
          </button>

          <button
            type="button"
            className="desk-brief-button"
            onClick={() => setBriefDrawerOpen(true)}
          >
            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Báo cáo nhanh</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
