# -*- coding: utf-8 -*-
"""
crawl_gplay_simple.py
=====================
Crawl top chart + review Google Play bằng thư viện gplay_scraper (không dùng Scrapy).

Luồng chạy:
  1. Lấy 3 bảng top chart: TOP_FREE, TOP_PAID, TOP_GROSSING (category GAME).
  2. Gộp, bỏ trùng appId, chuẩn hoá install -> ghi game_mapping(v3).json.
  3. Với từng app: install > 1.000.000 -> 400 review, ngược lại -> 150 review.
  4. Ghi crawl_data_v3.csv (utf-8-sig), appId là cột đầu tiên.
"""

import json
import os

import pandas as pd
from gplay_scraper import GPlayScraper


BASE_DIR = os.path.dirname(os.path.abspath(__file__))

COLLECTIONS = ["TOP_FREE", "TOP_PAID", "TOP_GROSSING"]
CATEGORY = "GAME"
LANG = "en"
COUNTRY = "us"

LIST_COUNT = 150
INSTALL_THRESHOLD = 1000000
REVIEWS_BIG = 400
REVIEWS_SMALL = 150
SORT = "NEWEST"

OUTPUT_CSV = os.path.join(BASE_DIR, "crawl_data_v3.csv")
OUTPUT_MAPPING = os.path.join(BASE_DIR, "game_mapping(v3).json")

LIMIT_APPS = None

CSV_FIELDS = [
    "appId", "reviewId", "userName", "userImage", "score", "content",
    "thumbsUpCount", "appVersion", "at", "name", "install",
]


def clean_installs(value):
    """Chuyển '10,000,000+' -> 10000000 (int). Lỗi/None -> 0."""
    if value is None:
        return 0
    text = str(value).replace("+", "").replace(",", "").strip()
    try:
        return int(float(text))
    except (ValueError, TypeError):
        return 0


def crawl_top_charts():
    """Lấy 3 bảng top chart, gộp theo thứ tự FREE -> PAID -> GROSSING."""
    scraper = GPlayScraper()
    all_apps = []

    for collection in COLLECTIONS:
        try:
            apps = scraper.list_analyze(
                collection,
                CATEGORY,
                count=LIST_COUNT,
                lang=LANG,
                country=COUNTRY,
            )
        except Exception as exc:
            print("[Loi] Khong lay duoc %s: %s" % (collection, exc), flush=True)
            apps = []

        apps = apps or []
        print("[Top chart] %s: %d game" % (collection, len(apps)), flush=True)
        all_apps.extend(apps)

    print("[Top chart] Tong sau khi gop: %d dong" % len(all_apps), flush=True)
    return all_apps


def build_mapping(apps):
    """Bỏ trùng appId (giữ lần đầu), chuẩn hoá install, ghi JSON mapping."""
    mapping = {}

    for app in apps:
        app_id = app.get("appId")
        if not app_id or app_id in mapping:
            continue
        mapping[app_id] = {
            "name": app.get("title"),
            "install": clean_installs(app.get("installs")),
        }

    with open(OUTPUT_MAPPING, "w", encoding="utf-8") as f:
        json.dump(mapping, f, ensure_ascii=False, indent=4)

    print("[Mapping] Da luu %d app -> %s" % (len(mapping), OUTPUT_MAPPING), flush=True)
    return mapping


def crawl_reviews(mapping):
    """Crawl review từng app tuần tự, trả về list dòng để ghi CSV."""
    scraper = GPlayScraper()
    rows = []
    total = len(mapping)

    print("[Tien do] Bat dau crawl review cho %d app..." % total, flush=True)

    for index, (app_id, info) in enumerate(mapping.items(), start=1):
        if LIMIT_APPS is not None and index > LIMIT_APPS:
            print("[Tien do] Dung som do LIMIT_APPS=%d" % LIMIT_APPS, flush=True)
            break

        review_count = (
            REVIEWS_BIG if info["install"] > INSTALL_THRESHOLD else REVIEWS_SMALL
        )

        try:
            reviews = scraper.reviews_analyze(
                app_id,
                count=review_count,
                lang=LANG,
                country=COUNTRY,
                sort=SORT,
            )
        except Exception as exc:
            print("[Loi] App %s (%s): %s" % (app_id, info["name"], exc), flush=True)
            reviews = []

        reviews = reviews or []
        for review in reviews:
            row = dict(review)
            row["appId"] = app_id
            row["name"] = info["name"]
            row["install"] = info["install"]
            rows.append(row)

        if index % 20 == 0 or index == total:
            print(
                "[Tien do] Da crawl xong %d/%d app, %d review"
                % (index, total, len(rows)),
                flush=True,
            )

    return rows


def write_csv(rows):
    """Ghi list dòng ra CSV đúng thứ tự cột, utf-8-sig để mở bằng Excel."""
    df = pd.DataFrame(rows, columns=CSV_FIELDS)
    df.to_csv(OUTPUT_CSV, index=False, encoding="utf-8-sig")
    print("[Ket qua] Da ghi %d review -> %s" % (len(df), OUTPUT_CSV), flush=True)


def main():
    print("[Bat dau] Crawl Google Play top chart + review", flush=True)
    apps = crawl_top_charts()
    mapping = build_mapping(apps)
    rows = crawl_reviews(mapping)
    write_csv(rows)
    print("[Hoan tat] %d app, %d review" % (len(mapping), len(rows)), flush=True)


if __name__ == "__main__":
    main()
