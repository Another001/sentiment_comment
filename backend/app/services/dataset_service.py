from __future__ import annotations

import math
import re
import threading
import unicodedata
from pathlib import Path
from typing import Any

import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[3]
_REPORT_CSV = REPO_ROOT / "report" / "cleaned_data_v2_update.csv"
_ROOT_CSV = REPO_ROOT / "cleaned_data_v2_update.csv"
DATASET_PATH = _REPORT_CSV if _REPORT_CSV.exists() else _ROOT_CSV

POS_LABEL = "tích cực"
NEG_LABEL = "tiêu cực"
IRR_LABEL = "không liên quan"


def _slugify(value: str) -> str:
    norm = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii")
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", norm.lower()).strip("-")
    return slug or "game"


def _normalize_name(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", str(value).lower()).strip()


def _compute_star_matrix(frame: pd.DataFrame) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for star in range(1, 6):
        sub = frame[frame["score"] == star]
        total = int(len(sub))
        pos = int((sub["label"] == POS_LABEL).sum())
        neg = int((sub["label"] == NEG_LABEL).sum())
        irr = int((sub["label"] == IRR_LABEL).sum())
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


class DatasetService:
    """Đọc và tổng hợp tập dữ liệu sạch 79.291 review / 414 game (read-only)."""

    def __init__(self, csv_path: Path = DATASET_PATH) -> None:
        self.csv_path = csv_path
        self._lock = threading.RLock()
        self._initialized = False
        self._df: pd.DataFrame | None = None
        self._global_overview: dict[str, Any] = {}
        self._games_list: list[dict[str, Any]] = []
        self._slug_to_name: dict[str, str] = {}
        self._name_to_summary: dict[str, dict[str, Any]] = {}
        self._norm_name_to_match: dict[str, dict[str, str]] = {}

    def ensure_loaded(self) -> None:
        with self._lock:
            if self._initialized:
                return
            if not self.csv_path.exists():
                raise FileNotFoundError(f"Không tìm thấy tệp dữ liệu: {self.csv_path}")

            df = pd.read_csv(
                self.csv_path,
                usecols=[
                    "reviewId",
                    "score",
                    "thumbsUpCount",
                    "appVersion",
                    "at",
                    "name",
                    "install",
                    "content_original",
                    "content",
                    "label",
                ],
                dtype={
                    "reviewId": "string",
                    "appVersion": "string",
                    "at": "string",
                    "name": "string",
                    "content_original": "string",
                    "content": "string",
                    "label": "string",
                },
            )
            df["score"] = pd.to_numeric(df["score"], errors="coerce").fillna(0).astype(int)
            df["thumbsUpCount"] = (
                pd.to_numeric(df["thumbsUpCount"], errors="coerce").fillna(0).astype(int)
            )
            df["install"] = pd.to_numeric(df["install"], errors="coerce").fillna(0).astype(int)
            df["appVersion"] = df["appVersion"].fillna("Không rõ").replace("", "Không rõ")
            df["content_original"] = df["content_original"].fillna("")
            df["content"] = df["content"].fillna("")
            df["at"] = df["at"].fillna("")
            df["name"] = df["name"].fillna("Unknown Game")
            df["label"] = df["label"].fillna(IRR_LABEL)

            df["is_high_star_neg"] = (df["score"] >= 4) & (df["label"] == NEG_LABEL)
            df["is_low_star_pos"] = (df["score"] <= 2) & (df["label"] == POS_LABEL)
            df["is_mismatch"] = df["is_high_star_neg"] | df["is_low_star_pos"]

            total_reviews = int(len(df))
            pos_count = int((df["label"] == POS_LABEL).sum())
            neg_count = int((df["label"] == NEG_LABEL).sum())
            irr_count = int((df["label"] == IRR_LABEL).sum())
            high_neg_count = int(df["is_high_star_neg"].sum())
            low_pos_count = int(df["is_low_star_pos"].sum())
            mismatch_count = int(df["is_mismatch"].sum())

            star_matrix = _compute_star_matrix(df)

            # Tổng hợp 414 game
            used_slugs: set[str] = set()
            games_list: list[dict[str, Any]] = []
            slug_to_name: dict[str, str] = {}
            name_to_summary: dict[str, dict[str, Any]] = {}
            norm_name_to_match: dict[str, dict[str, str]] = {}

            grouped = df.groupby("name", sort=False)
            for game_name, gdf in grouped:
                gname = str(game_name)
                base_slug = _slugify(gname)
                slug = base_slug
                suffix = 2
                while slug in used_slugs:
                    slug = f"{base_slug}-{suffix}"
                    suffix += 1
                used_slugs.add(slug)

                g_total = int(len(gdf))
                g_pos = int((gdf["label"] == POS_LABEL).sum())
                g_neg = int((gdf["label"] == NEG_LABEL).sum())
                g_irr = int((gdf["label"] == IRR_LABEL).sum())
                g_high_neg = int(gdf["is_high_star_neg"].sum())
                g_low_pos = int(gdf["is_low_star_pos"].sum())
                g_install = int(gdf["install"].max())
                avg_score = round(float(gdf["score"].mean()), 2) if g_total else 0.0
                latest_at = str(gdf["at"].max()) if g_total else ""

                item = {
                    "game_slug": slug,
                    "name": gname,
                    "install": g_install,
                    "total_reviews": g_total,
                    "avg_score": avg_score,
                    "positive_count": g_pos,
                    "negative_count": g_neg,
                    "irrelevant_count": g_irr,
                    "positive_rate": round((g_pos / g_total) * 100.0, 2) if g_total else 0.0,
                    "negative_rate": round((g_neg / g_total) * 100.0, 2) if g_total else 0.0,
                    "irrelevant_rate": round((g_irr / g_total) * 100.0, 2) if g_total else 0.0,
                    "high_star_negative_count": g_high_neg,
                    "low_star_positive_count": g_low_pos,
                    "latest_review_at": latest_at,
                }
                games_list.append(item)
                slug_to_name[slug] = gname
                name_to_summary[gname] = item
                norm_key = _normalize_name(gname)
                if norm_key and norm_key not in norm_name_to_match:
                    norm_name_to_match[norm_key] = {"game_slug": slug, "name": gname}

            games_list.sort(key=lambda x: (-x["negative_rate"], -x["total_reviews"], x["name"]))

            self._df = df
            self._games_list = games_list
            self._slug_to_name = slug_to_name
            self._name_to_summary = name_to_summary
            self._norm_name_to_match = norm_name_to_match
            self._global_overview = {
                "total_reviews": total_reviews,
                "total_games": len(games_list),
                "label_counts": {
                    POS_LABEL: pos_count,
                    NEG_LABEL: neg_count,
                    IRR_LABEL: irr_count,
                },
                "label_rates": {
                    POS_LABEL: round((pos_count / total_reviews) * 100.0, 2) if total_reviews else 0.0,
                    NEG_LABEL: round((neg_count / total_reviews) * 100.0, 2) if total_reviews else 0.0,
                    IRR_LABEL: round((irr_count / total_reviews) * 100.0, 2) if total_reviews else 0.0,
                },
                "high_star_negative_count": high_neg_count,
                "high_star_negative_rate": round((high_neg_count / total_reviews) * 100.0, 2)
                if total_reviews
                else 0.0,
                "low_star_positive_count": low_pos_count,
                "rating_mismatch_count": mismatch_count,
                "rating_mismatch_rate": round((mismatch_count / total_reviews) * 100.0, 2)
                if total_reviews
                else 0.0,
                "star_matrix": star_matrix,
            }
            self._initialized = True

    def find_matching_game(self, title: str) -> dict[str, str] | None:
        self.ensure_loaded()
        if not title:
            return None
        norm_key = _normalize_name(title)
        if norm_key in self._norm_name_to_match:
            return dict(self._norm_name_to_match[norm_key])
        slug_key = _slugify(title)
        if slug_key in self._slug_to_name:
            name = self._slug_to_name[slug_key]
            return {"game_slug": slug_key, "name": name}
        return None

    def get_diagnostics(self) -> dict[str, Any]:
        exists = self.csv_path.exists()
        size_mb = round(self.csv_path.stat().st_size / (1024 * 1024), 1) if exists else 0.0
        if exists and not self._initialized:
            self.ensure_loaded()
        return {
            "exists": exists,
            "path": str(self.csv_path),
            "size_mb": size_mb,
            "total_reviews": self._global_overview.get("total_reviews", 0),
            "total_games": self._global_overview.get("total_games", 0),
        }

    def get_overview(
        self,
        q: str = "",
        sort_by: str = "negative_rate",
        sort_dir: str = "desc",
        min_reviews: int = 0,
    ) -> dict[str, Any]:
        self.ensure_loaded()
        query = q.strip().lower()
        filtered = [
            g
            for g in self._games_list
            if g["total_reviews"] >= min_reviews and (not query or query in g["name"].lower())
        ]

        valid_sort_keys = {
            "name",
            "install",
            "total_reviews",
            "avg_score",
            "negative_rate",
            "positive_rate",
            "high_star_negative_count",
        }
        key_name = sort_by if sort_by in valid_sort_keys else "negative_rate"
        reverse = sort_dir.lower() != "asc"
        if key_name == "name":
            filtered.sort(key=lambda x: x["name"].lower(), reverse=reverse)
        else:
            filtered.sort(key=lambda x: (x[key_name], x["total_reviews"]), reverse=reverse)

        return {
            **self._global_overview,
            "games": filtered,
            "filtered_total": len(filtered),
        }

    def _resolve_game_name(self, slug_or_name: str) -> str:
        self.ensure_loaded()
        if slug_or_name in self._slug_to_name:
            return self._slug_to_name[slug_or_name]
        if slug_or_name in self._name_to_summary:
            return slug_or_name
        lowered = slug_or_name.strip().lower()
        for name in self._name_to_summary:
            if name.lower() == lowered:
                return name
        raise KeyError(f"Không tìm thấy tựa game: {slug_or_name!r}")

    def get_game_detail(self, slug_or_name: str) -> dict[str, Any]:
        game_name = self._resolve_game_name(slug_or_name)
        assert self._df is not None
        gdf = self._df[self._df["name"] == game_name]
        summary = self._name_to_summary[game_name]
        star_matrix = _compute_star_matrix(gdf)

        version_stats: list[dict[str, Any]] = []
        for ver, vdf in gdf.groupby("appVersion", sort=False):
            v_total = int(len(vdf))
            v_pos = int((vdf["label"] == POS_LABEL).sum())
            v_neg = int((vdf["label"] == NEG_LABEL).sum())
            v_irr = int((vdf["label"] == IRR_LABEL).sum())
            version_stats.append(
                {
                    "app_version": str(ver),
                    "total_reviews": v_total,
                    "avg_score": round(float(vdf["score"].mean()), 2) if v_total else 0.0,
                    "positive_count": v_pos,
                    "negative_count": v_neg,
                    "irrelevant_count": v_irr,
                    "negative_rate": round((v_neg / v_total) * 100.0, 2) if v_total else 0.0,
                }
            )
        version_stats.sort(key=lambda x: (-x["total_reviews"], -x["negative_rate"]))
        available_versions = [v["app_version"] for v in version_stats]

        return {
            "summary": summary,
            "star_matrix": star_matrix,
            "version_stats": version_stats[:15],
            "available_versions": available_versions,
        }

    def get_game_reviews(
        self,
        slug_or_name: str,
        page: int = 1,
        page_size: int = 20,
        label: str | None = None,
        score: int | None = None,
        version: str | None = None,
        mismatch_only: bool = False,
        q: str = "",
    ) -> dict[str, Any]:
        game_name = self._resolve_game_name(slug_or_name)
        assert self._df is not None
        summary = self._name_to_summary[game_name]
        gdf = self._df[self._df["name"] == game_name]

        if label:
            gdf = gdf[gdf["label"] == label]
        if score is not None and 1 <= score <= 5:
            gdf = gdf[gdf["score"] == score]
        if version:
            gdf = gdf[gdf["appVersion"] == version]
        if mismatch_only:
            gdf = gdf[gdf["is_mismatch"]]
        query = q.strip()
        if query:
            mask = gdf["content_original"].str.contains(query, case=False, regex=False, na=False)
            gdf = gdf[mask]

        gdf = gdf.sort_values(by=["thumbsUpCount", "at"], ascending=[False, False])
        total = int(len(gdf))
        safe_page_size = max(1, min(page_size, 100))
        total_pages = max(1, math.ceil(total / safe_page_size))
        safe_page = max(1, min(page, total_pages))
        start = (safe_page - 1) * safe_page_size
        end = start + safe_page_size
        page_df = gdf.iloc[start:end]

        items = [
            {
                "review_id": str(row.reviewId),
                "score": int(row.score),
                "thumbs_up_count": int(row.thumbsUpCount),
                "app_version": str(row.appVersion),
                "at": str(row.at),
                "content_original": str(row.content_original),
                "content_cleaned": str(row.content),
                "label": str(row.label),
                "is_mismatch": bool(row.is_mismatch),
            }
            for row in page_df.itertuples(index=False)
        ]

        return {
            "game_slug": summary["game_slug"],
            "name": game_name,
            "total": total,
            "page": safe_page,
            "page_size": safe_page_size,
            "total_pages": total_pages,
            "items": items,
        }


dataset_service = DatasetService()
