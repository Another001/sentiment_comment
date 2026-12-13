from __future__ import annotations

from datetime import datetime
from app.schemas import BriefGenerateRequest, BriefGenerateResponse
from app.services.dataset_service import dataset_service


def generate_brief(req: BriefGenerateRequest) -> BriefGenerateResponse:
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M")

    if req.mode == "game":
        if not req.game_slug:
            raise ValueError("Cần cung cấp game_slug khi xuất báo cáo game.")
        detail = dataset_service.get_game_detail(req.game_slug)
        s = detail["summary"]
        versions = detail["version_stats"][:5]

        lines = [
            f"# Hồ sơ Cảm xúc Review — {s['name']}",
            "",
            f"- **Ngày trích xuất:** {now_str}",
            f"- **Nguồn dữ liệu:** Google Play Clean Dataset (`79.291` review / `414` game)",
            f"- **Lượt cài đặt:** {s['install']:,}",
            "",
            "## 1. Tổng quan chỉ số",
            "",
            f"- **Tổng số bình luận:** {s['total_reviews']:,}",
            f"- **Điểm sao trung bình:** {s['avg_score']:.2f} / 5.0",
            f"- **Tích cực:** {s['positive_count']:,} ({s['positive_rate']:.1f}%)",
            f"- **Tiêu cực:** {s['negative_count']:,} ({s['negative_rate']:.1f}%)",
            f"- **Không liên quan:** {s['irrelevant_count']:,} ({s['irrelevant_rate']:.1f}%)",
            f"- **Cảnh báo lệch sao (4–5 sao nhưng nội dung Tiêu cực):** {s['high_star_negative_count']:,} ca",
            "",
            "## 2. Phân bố theo phiên bản ứng dụng (Top 5)",
            "",
        ]

        if versions:
            lines.append("| Phiên bản | Tổng review | Sao TB | Tiêu cực | Tỷ lệ tiêu cực |")
            lines.append("|---|---:|---:|---:|---:|")
            for v in versions:
                lines.append(
                    f"| `{v['app_version']}` | {v['total_reviews']} | {v['avg_score']:.2f} | {v['negative_count']} | {v['negative_rate']:.1f}% |"
                )
        else:
            lines.append("- Chưa có dữ liệu phiên bản.")

        lines.extend(
            [
                "",
                "> Lưu ý phương pháp: Nhãn cảm xúc được xác định thuần túy theo nội dung văn bản (không lấy điểm sao làm nhãn) và loại bỏ lớp trung tính để không bỏ sót phản hồi cần cải thiện.",
            ]
        )

        return BriefGenerateResponse(
            title=f"Báo cáo nhanh — {s['name']}",
            filename=f"game-brief-{s['game_slug']}.md",
            markdown="\n".join(lines),
        )

    # inference_session mode
    items = req.items
    total = len(items)
    pos_c = sum(1 for x in items if x.label == "tích cực")
    neg_c = sum(1 for x in items if x.label == "tiêu cực")
    irr_c = sum(1 for x in items if x.label == "không liên quan")
    guard_c = sum(1 for x in items if x.source == "guard")

    lines = [
        "# Tóm tắt Phiên Phân tích Review (GameReview Sentiment Desk)",
        "",
        f"- **Thời gian xuất:** {now_str}",
        f"- **Số lượng bình luận trong phiên:** {total}",
        f"- **Phân bố nhãn:** Tích cực `{pos_c}` · Tiêu cực `{neg_c}` · Không liên quan `{irr_c}` (Guard ngắt sớm: `{guard_c}`)",
        "",
        "## Chi tiết các bình luận đã kiểm tra",
        "",
    ]

    if not items:
        lines.append("- Chưa có kết quả phân tích nào trong phiên hiện tại.")
    else:
        for idx, item in enumerate(items, start=1):
            preview = item.text.replace("\n", " ").strip()
            if len(preview) > 140:
                preview = preview[:137] + "..."
            if not preview:
                preview = "(chuỗi rỗng)"
            conf_str = (
                f" · Độ tin cậy/Điểm biên: `{item.confidence:.3f}`"
                if item.confidence is not None
                else ""
            )
            lines.append(
                f"{idx}. **[{item.label}]** (`{item.model_name}`, nguồn `{item.source}`{conf_str}) — \"{preview}\""
            )

    return BriefGenerateResponse(
        title="Báo cáo nhanh — Phiên phân tích",
        filename="sentiment-session-brief.md",
        markdown="\n".join(lines),
    )
