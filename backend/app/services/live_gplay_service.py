from __future__ import annotations

import json
import re
import threading
import time
from collections import OrderedDict
from collections.abc import Generator
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlparse

from google_play_scraper import Sort
from google_play_scraper import app as gp_app
from google_play_scraper import reviews as gp_reviews
from google_play_scraper import search as gp_search

from app.services.dataset_service import IRR_LABEL, NEG_LABEL, POS_LABEL, dataset_service
from app.services.model_registry import CHAMPION_KEY, MODEL_SPECS, registry

FALLBACK_SNAPSHOT_PATH = Path(__file__).resolve().parent / "live_fallback_snapshot.json"
CACHE_TTL_SECONDS = 900.0
CACHE_MAX_ENTRIES = 30
APP_ID_RE = re.compile(r"^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$")

QUICK_PICK_GAMES: list[dict[str, str]] = [
    {
        "app_id": "com.supercell.clashroyale",
        "title": "Clash Royale",
        "tag": "Game mới · Chiến thuật",
    },
    {
        "app_id": "com.riotgames.league.wildrift",
        "title": "League of Legends: Wild Rift",
        "tag": "Game mới · MOBA",
    },
    {
        "app_id": "com.ea.gp.fifamobile",
        "title": "EA SPORTS FC Mobile",
        "tag": "Game mới · Thể thao",
    },
]


class LiveGPlayError(RuntimeError):
    """Lỗi khi tìm kiếm hoặc tải dữ liệu trực tiếp từ Google Play."""


_cache_lock = threading.RLock()
_cache: OrderedDict[tuple[str, int, str], tuple[float, dict[str, Any], list[dict[str, Any]]]] = OrderedDict()


def clear_live_cache() -> None:
    with _cache_lock:
        _cache.clear()


def _cache_get(key: tuple[str, int, str]) -> tuple[dict[str, Any], list[dict[str, Any]]] | None:
    now = time.monotonic()
    with _cache_lock:
        entry = _cache.get(key)
        if entry is None:
            return None
        ts, meta, raw_reviews = entry
        if now - ts > CACHE_TTL_SECONDS:
            _cache.pop(key, None)
            return None
        _cache.move_to_end(key)
        return dict(meta), [dict(r) for r in raw_reviews]


def _cache_set(key: tuple[str, int, str], meta: dict[str, Any], raw_reviews: list[dict[str, Any]]) -> None:
    with _cache_lock:
        _cache[key] = (time.monotonic(), dict(meta), [dict(r) for r in raw_reviews])
        _cache.move_to_end(key)
        while len(_cache) > CACHE_MAX_ENTRIES:
            _cache.popitem(last=False)


def fallback_available() -> bool:
    return FALLBACK_SNAPSHOT_PATH.exists()


def _load_fallback_snapshot(limit: int) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if not FALLBACK_SNAPSHOT_PATH.exists():
        raise LiveGPlayError("Chưa có bản ghi dự phòng Offline trên máy chủ.")
    with FALLBACK_SNAPSHOT_PATH.open("r", encoding="utf-8") as fh:
        payload = json.load(fh)
    meta = dict(payload.get("meta") or {})
    raw_reviews = [dict(r) for r in (payload.get("reviews") or [])[:limit]]
    return meta, raw_reviews


def extract_app_id(raw: str) -> str | None:
    text = (raw or "").strip()
    if not text:
        return None
    if APP_ID_RE.match(text):
        return text
    if "play.google.com" in text.lower():
        parsed = urlparse(text if text.startswith(("http://", "https://")) else f"https://{text}")
        qs = parse_qs(parsed.query)
        app_ids = qs.get("id")
        if app_ids and APP_ID_RE.match(app_ids[0].strip()):
            return app_ids[0].strip()
    return None


def _enrich_match(item: dict[str, Any]) -> dict[str, Any]:
    title = str(item.get("title") or "")
    matched = dataset_service.find_matching_game(title)
    item["in_dataset"] = matched is not None
    item["matched_game_slug"] = matched["game_slug"] if matched else None
    item["matched_game_name"] = matched["name"] if matched else None
    return item


def _format_meta_from_gp_app(data: dict[str, Any], app_id: str) -> dict[str, Any]:
    score_raw = data.get("score")
    score_val = round(float(score_raw), 2) if isinstance(score_raw, (int, float)) else 0.0
    item = {
        "app_id": str(data.get("appId") or app_id),
        "title": str(data.get("title") or app_id),
        "developer": str(data.get("developer") or "Không rõ"),
        "icon": str(data.get("icon") or ""),
        "score": score_val,
        "installs": str(data.get("installs") or "—"),
        "genre": str(data.get("genre") or "Game"),
        "url": str(data.get("url") or f"https://play.google.com/store/apps/details?id={app_id}"),
    }
    return _enrich_match(item)


def search_games(query: str, limit: int = 8) -> list[dict[str, Any]]:
    cleaned = (query or "").strip()
    if not cleaned:
        raise ValueError("Vui lòng nhập tên game, đường dẫn Google Play hoặc mã appId.")

    safe_limit = max(1, min(limit, 15))
    app_id = extract_app_id(cleaned)

    try:
        if app_id:
            data = gp_app(app_id, lang="en", country="us")
            return [_format_meta_from_gp_app(data, app_id)]

        hits = gp_search(cleaned, lang="en", country="us", n_hits=safe_limit)
    except Exception as exc:  # noqa: BLE001
        raise LiveGPlayError(
            f"Không thể kết nối hoặc lấy dữ liệu từ Google Play ({exc}). "
            "Hãy thử lại sau hoặc dùng chế độ Demo dự phòng (Offline)."
        ) from exc

    results: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for hit in hits or []:
        hid = str(hit.get("appId") or "").strip()
        if not hid or hid in seen_ids:
            continue
        seen_ids.add(hid)
        score_raw = hit.get("score")
        score_val = round(float(score_raw), 2) if isinstance(score_raw, (int, float)) else 0.0
        item = {
            "app_id": hid,
            "title": str(hit.get("title") or hid),
            "developer": str(hit.get("developer") or "Không rõ"),
            "icon": str(hit.get("icon") or ""),
            "score": score_val,
            "installs": str(hit.get("installs") or "—"),
            "genre": str(hit.get("genre") or "Game"),
            "url": f"https://play.google.com/store/apps/details?id={hid}",
        }
        results.append(_enrich_match(item))
    return results


def _format_sse(event: str, payload: dict[str, Any]) -> str:
    encoded = json.dumps(payload, ensure_ascii=False)
    return f"event: {event}\ndata: {encoded}\n\n"


def _compute_star_matrix_from_items(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for star in range(1, 6):
        sub = [r for r in items if r["score"] == star]
        total = len(sub)
        pos = sum(1 for r in sub if r["label"] == POS_LABEL)
        neg = sum(1 for r in sub if r["label"] == NEG_LABEL)
        irr = sum(1 for r in sub if r["label"] == IRR_LABEL)
        rows.append(
            {
                "score": star,
                "total": total,
                "positive": pos,
                "negative": neg,
                "irrelevant": irr,
                "positive_rate": round((pos / total) * 100.0, 2) if total else 0.0,
                "negative_rate": round((neg / total) * 100.0, 2) if total else 0.0,
                "irrelevant_rate": round((irr / total) * 100.0, 2) if total else 0.0,
            }
        )
    return rows


def _compute_summary(items: list[dict[str, Any]], total_expected: int) -> dict[str, Any]:
    processed = len(items)
    pos = sum(1 for r in items if r["label"] == POS_LABEL)
    neg = sum(1 for r in items if r["label"] == NEG_LABEL)
    irr = sum(1 for r in items if r["label"] == IRR_LABEL)
    guard_count = sum(1 for r in items if r["source"] == "guard")
    high_star_neg = sum(1 for r in items if r["is_high_star_negative"])
    low_star_pos = sum(1 for r in items if r["is_low_star_positive"])
    mismatch = sum(1 for r in items if r["is_mismatch"])
    avg_score = round(sum(r["score"] for r in items) / processed, 2) if processed else 0.0

    counts = {POS_LABEL: pos, NEG_LABEL: neg, IRR_LABEL: irr}
    percentages = {
        POS_LABEL: round((pos / processed) * 100.0, 2) if processed else 0.0,
        NEG_LABEL: round((neg / processed) * 100.0, 2) if processed else 0.0,
        IRR_LABEL: round((irr / processed) * 100.0, 2) if processed else 0.0,
    }
    return {
        "total": total_expected,
        "processed": processed,
        "avg_score": avg_score,
        "guard_count": guard_count,
        "counts": counts,
        "percentages": percentages,
        "high_star_negative_count": high_star_neg,
        "high_star_negative_rate": round((high_star_neg / processed) * 100.0, 2) if processed else 0.0,
        "low_star_positive_count": low_star_pos,
        "mismatch_count": mismatch,
        "mismatch_rate": round((mismatch / processed) * 100.0, 2) if processed else 0.0,
    }


def _strip_pii_and_dedup(raw_reviews: list[dict[str, Any]]) -> list[dict[str, Any]]:
    cleaned: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    for idx, r in enumerate(raw_reviews):
        rid = str(r.get("reviewId") or r.get("review_id") or f"rev-{idx}").strip()
        if not rid:
            rid = f"rev-{idx}"
        if rid in seen_ids:
            continue
        seen_ids.add(rid)
        at_val = r.get("at")
        at_str = at_val.isoformat() if hasattr(at_val, "isoformat") else str(at_val or "")
        version_val = r.get("reviewCreatedVersion") or r.get("appVersion") or r.get("app_version") or "Không rõ"
        score_raw = r.get("score")
        try:
            score_int = int(score_raw)
        except (TypeError, ValueError):
            score_int = 0
        thumbs_raw = r.get("thumbsUpCount") if "thumbsUpCount" in r else r.get("thumbs_up_count", 0)
        try:
            thumbs_int = int(thumbs_raw or 0)
        except (TypeError, ValueError):
            thumbs_int = 0
        content = str(r.get("content_original") if "content_original" in r else (r.get("content") or ""))
        cleaned.append(
            {
                "review_id": rid,
                "score": max(0, min(5, score_int)),
                "thumbs_up_count": max(0, thumbs_int),
                "app_version": str(version_val) if version_val else "Không rõ",
                "at": at_str,
                "content_original": content,
            }
        )
    return cleaned


def stream_live_analysis(
    app_id_or_url: str,
    count: int = 100,
    sort: str = "newest",
    model_key: str = CHAMPION_KEY,
    use_fallback: bool = False,
    force_refresh: bool = False,
) -> Generator[str, None, None]:
    t_start = time.perf_counter()
    from_cache = False
    is_fallback = False

    try:
        if model_key not in MODEL_SPECS:
            raise ValueError(f"model_key không hợp lệ: {model_key!r}")
        if sort not in ("newest", "relevant"):
            raise ValueError("Tham số sort chỉ hỗ trợ 'newest' hoặc 'relevant'.")
        safe_count = max(10, min(int(count), 200))

        # Kiểm tra / đảm bảo mô hình đã sẵn sàng
        registry.load_model(model_key)

        if use_fallback:
            is_fallback = True
            yield _format_sse(
                "stage",
                {
                    "stage": "metadata",
                    "message": "Đang nạp bản ghi dự phòng Offline (Clash Royale)...",
                    "progress": 12,
                },
            )
            fb_meta, fb_reviews = _load_fallback_snapshot(safe_count)
            meta = _enrich_match(fb_meta)
            meta["is_fallback"] = True
            meta["from_cache"] = False
            yield _format_sse("metadata", meta)

            yield _format_sse(
                "stage",
                {
                    "stage": "crawling",
                    "message": f"Đã nạp {len(fb_reviews)} bình luận tiếng Anh ẩn danh từ bản dự phòng.",
                    "progress": 32,
                },
            )
            raw_reviews = _strip_pii_and_dedup(fb_reviews)
        else:
            app_id = extract_app_id(app_id_or_url)
            if not app_id:
                raise ValueError(
                    "Mã appId hoặc đường dẫn Google Play không hợp lệ. Hãy chọn game từ ô tìm kiếm hoặc dán link đầy đủ."
                )

            cache_key = (app_id, safe_count, sort)
            cached = None if force_refresh else _cache_get(cache_key)

            if cached is not None:
                from_cache = True
                meta, raw_reviews = cached
                meta = _enrich_match(meta)
                meta["is_fallback"] = False
                meta["from_cache"] = True
                yield _format_sse(
                    "stage",
                    {
                        "stage": "metadata",
                        "message": f"Đang dùng dữ liệu cache RAM cho {meta['title']} (tiết kiệm lượt gọi Google Play)...",
                        "progress": 15,
                    },
                )
                yield _format_sse("metadata", meta)
                yield _format_sse(
                    "stage",
                    {
                        "stage": "crawling",
                        "message": f"Đã lấy sẵn {len(raw_reviews)} bình luận tiếng Anh từ cache.",
                        "progress": 35,
                    },
                )
            else:
                yield _format_sse(
                    "stage",
                    {
                        "stage": "metadata",
                        "message": f"Đang tải thông tin game {app_id} từ Google Play...",
                        "progress": 10,
                    },
                )
                try:
                    app_data = gp_app(app_id, lang="en", country="us")
                except Exception as exc:  # noqa: BLE001
                    raise LiveGPlayError(
                        f"Không tải được thông tin game '{app_id}' từ Google Play ({exc})."
                    ) from exc
                meta = _format_meta_from_gp_app(app_data, app_id)
                meta["is_fallback"] = False
                meta["from_cache"] = False
                yield _format_sse("metadata", meta)

                sort_label = "mới nhất" if sort == "newest" else "hữu ích nhất"
                yield _format_sse(
                    "stage",
                    {
                        "stage": "crawling",
                        "message": f"Đang kéo {safe_count} bình luận tiếng Anh ({sort_label}) cho {meta['title']}...",
                        "progress": 28,
                    },
                )
                gp_sort = Sort.NEWEST if sort == "newest" else Sort.MOST_RELEVANT
                try:
                    fetched_reviews, _ = gp_reviews(
                        app_id,
                        lang="en",
                        country="us",
                        sort=gp_sort,
                        count=safe_count,
                    )
                except Exception as exc:  # noqa: BLE001
                    raise LiveGPlayError(
                        f"Không kéo được bình luận từ Google Play ({exc})."
                    ) from exc

                raw_reviews = _strip_pii_and_dedup(fetched_reviews or [])
                if raw_reviews:
                    _cache_set(cache_key, meta, raw_reviews)

        total_reviews = len(raw_reviews)
        if total_reviews == 0:
            yield _format_sse(
                "error",
                {
                    "message": "Không lấy được bình luận tiếng Anh nào cho tựa game này.",
                    "can_use_fallback": fallback_available(),
                },
            )
            return

        model_name = MODEL_SPECS[model_key]["name"]
        yield _format_sse(
            "stage",
            {
                "stage": "inferring",
                "message": f"Đang chạy mô hình {model_name} trên {total_reviews} bình luận...",
                "progress": 45,
                "processed": 0,
                "total": total_reviews,
            },
        )

        chunk_size = 20 if total_reviews <= 60 else 25
        all_items: list[dict[str, Any]] = []

        for start in range(0, total_reviews, chunk_size):
            chunk = raw_reviews[start : start + chunk_size]
            texts = [r["content_original"] for r in chunk]
            batch_res = registry.predict_batch(texts, model_key)

            chunk_items: list[dict[str, Any]] = []
            for raw_r, pred in zip(chunk, batch_res["results"]):
                score = int(raw_r["score"])
                label = str(pred["label"])
                is_high_star_neg = score >= 4 and label == NEG_LABEL
                is_low_star_pos = score <= 2 and label == POS_LABEL
                item = {
                    "review_id": raw_r["review_id"],
                    "score": score,
                    "thumbs_up_count": int(raw_r["thumbs_up_count"]),
                    "app_version": raw_r["app_version"],
                    "at": raw_r["at"],
                    "content_original": raw_r["content_original"],
                    "cleaned_text": pred["cleaned_text"],
                    "label": label,
                    "source": pred["source"],
                    "score_type": pred["score_type"],
                    "confidence": float(pred["confidence"]),
                    "proba": pred["proba"],
                    "decision_scores": pred["decision_scores"],
                    "is_high_star_negative": is_high_star_neg,
                    "is_low_star_positive": is_low_star_pos,
                    "is_mismatch": is_high_star_neg or is_low_star_pos,
                }
                chunk_items.append(item)
                all_items.append(item)

            processed = len(all_items)
            progress = min(98, 45 + int(round((processed / total_reviews) * 53)))
            summary = _compute_summary(all_items, total_reviews)
            star_matrix = _compute_star_matrix_from_items(all_items)

            yield _format_sse(
                "batch_chunk",
                {
                    "items": chunk_items,
                    "processed": processed,
                    "total": total_reviews,
                    "progress": progress,
                    "summary": summary,
                    "star_matrix": star_matrix,
                },
            )

            # Giữ nhịp streaming mượt khi dùng cache / fallback cho demo
            if (is_fallback or from_cache) and processed < total_reviews:
                time.sleep(0.08)

        total_ms = round((time.perf_counter() - t_start) * 1000.0, 2)
        final_summary = _compute_summary(all_items, total_reviews)
        final_matrix = _compute_star_matrix_from_items(all_items)
        yield _format_sse(
            "done",
            {
                "summary": final_summary,
                "star_matrix": final_matrix,
                "total_latency_ms": total_ms,
                "model_key": model_key,
                "model_name": model_name,
                "from_cache": from_cache,
                "is_fallback": is_fallback,
            },
        )
    except Exception as exc:  # noqa: BLE001
        yield _format_sse(
            "error",
            {
                "message": str(exc) or "Đã xảy ra lỗi khi phân tích trực tiếp.",
                "can_use_fallback": fallback_available() and not use_fallback,
            },
        )
