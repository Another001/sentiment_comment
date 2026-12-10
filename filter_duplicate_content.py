# -*- coding: utf-8 -*-
"""
filter_duplicate_content.py
===========================
Lọc các bản ghi review có `content` trùng nhau (trong toàn bộ file).

Quy tắc xử lý:
- So khớp content sau khi chuẩn hoá mức L1: strip + lowercase + gộp khoảng trắng.
  (Giữ nguyên dấu câu/emoji, nên "Good !" và "Good :))" được coi là KHÁC nhau.)
- Giữ bản ghi xuất hiện ĐẦU TIÊN, xoá các bản trùng xuất hiện phía sau.
  Bản được giữ lại sẽ mang appId của chính bản đầu tiên đó.
- Dòng content rỗng/NaN KHÔNG bị coi là trùng (giữ nguyên tất cả).
- Giữ nguyên dữ liệu gốc (mọi cột, kể cả content gốc), chỉ lọc bớt dòng.
- Nếu file crawl chưa có cột `appId` thì bổ sung bằng cách join theo `name`
  từ file mapping JSON.

Cách chạy (mặc định vẫn là file v2 như cũ):
    python filter_duplicate_content.py
    python filter_duplicate_content.py --input crawl_data_v3.csv \
        --output crawl_data_v3_dedup.csv --removed crawl_data_v3_removed.csv
"""

import argparse
import json
import os
import re

import pandas as pd


BASE_DIR = os.path.dirname(os.path.abspath(__file__))

DEFAULT_INPUT_CSV = os.path.join(BASE_DIR, "crawl_data_v2.csv")
DEFAULT_OUTPUT_CSV = os.path.join(BASE_DIR, "crawl_data_v2_dedup.csv")
DEFAULT_REMOVED_CSV = os.path.join(BASE_DIR, "crawl_data_v2_removed.csv")
DEFAULT_MAPPING_JSON = os.path.join(BASE_DIR, "game_mapping(v2_scrapy).json")

WHITESPACE_RE = re.compile(r"\s+")


def parse_args():
    """Đọc tham số dòng lệnh, mặc định giữ nguyên đường dẫn v2."""
    parser = argparse.ArgumentParser(
        description="Loc review trung content (L1) va bo sung appId."
    )
    parser.add_argument("--input", default=DEFAULT_INPUT_CSV, help="File CSV dau vao")
    parser.add_argument("--output", default=DEFAULT_OUTPUT_CSV, help="File CSV sach")
    parser.add_argument("--removed", default=DEFAULT_REMOVED_CSV, help="File CSV dong bi xoa")
    parser.add_argument("--mapping", default=DEFAULT_MAPPING_JSON, help="File mapping JSON")
    return parser.parse_args()


def normalize_content(value):
    """Chuẩn hoá content mức L1: bỏ NaN, strip, lowercase, gộp khoảng trắng."""
    if pd.isna(value):
        return ""
    return WHITESPACE_RE.sub(" ", str(value).strip().lower())


def load_name_to_appid(mapping_path):
    """Đọc mapping JSON và trả về dict name -> appId."""
    with open(mapping_path, "r", encoding="utf-8") as f:
        mapping = json.load(f)

    name_to_appid = {}
    for app_id, info in mapping.items():
        name = info.get("name")
        if name is not None:
            name_to_appid[name] = app_id
    return name_to_appid


def main():
    args = parse_args()
    input_csv = args.input
    output_csv = args.output
    removed_csv = args.removed
    mapping_json = args.mapping

    print("Doc file:", input_csv)
    df = pd.read_csv(input_csv, encoding="utf-8-sig")
    total = len(df)

    if "appId" not in df.columns:
        if not os.path.exists(mapping_json):
            raise FileNotFoundError(
                "Khong tim thay file mapping de lay appId: %s" % mapping_json
            )
        name_to_appid = load_name_to_appid(mapping_json)
        df.insert(0, "appId", df["name"].map(name_to_appid))
        missing = int(df["appId"].isna().sum())
        print("Da bo sung cot appId tu:", mapping_json)
        if missing:
            print("CANH BAO: %d dong khong tim thay appId theo name" % missing)
    else:
        print("File da co cot appId, giu nguyen gia tri goc.")

    df = df[["appId"] + [col for col in df.columns if col != "appId"]]

    keys = df["content"].map(normalize_content)
    is_empty = keys == ""
    is_duplicate = (~is_empty) & keys.duplicated(keep="first")

    kept = df[~is_duplicate].copy()
    removed = df[is_duplicate].copy()

    out_dir = os.path.dirname(output_csv)
    if out_dir:
        os.makedirs(out_dir, exist_ok=True)

    kept.to_csv(output_csv, index=False, encoding="utf-8-sig")
    removed.to_csv(removed_csv, index=False, encoding="utf-8-sig")

    print("-" * 60)
    print("Tong so dong ban dau          :", total)
    print("So dong bi xoa (content trung):", len(removed))
    print("So dong con lai               :", len(kept))
    print("So dong content rong (giu lai):", int(is_empty.sum()))
    print("-" * 60)
    print("Da ghi file sach          :", output_csv)
    print("Da ghi file dong bi xoa   :", removed_csv)


if __name__ == "__main__":
    main()
