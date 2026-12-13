"""Fit và lưu .joblib cho từng model theo cấu hình tốt nhất trong báo cáo.

Chỉ chạy khi bạn CHƯA có file .joblib sẵn. Nếu đã có file từ Colab, chỉ cần
copy vào `inference/` là dùng được, không cần chạy script này.

Ví dụ:
    python train_and_save.py                    # fit tất cả, lưu vào inference/
    python train_and_save.py --model linear_svc # chỉ 1 model
    python train_and_save.py --split all        # fit trên toàn bộ dữ liệu
    python train_and_save.py --evaluate         # in thêm metric trên test
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import joblib
import pandas as pd
from sklearn.metrics import accuracy_score, classification_report, f1_score, fbeta_score
from sklearn.model_selection import GroupShuffleSplit, train_test_split

sys.path.insert(0, str(Path(__file__).resolve().parent))

from config import (  # noqa: E402
    INFERENCE_DIR,
    LABELS,
    ML_DIR,
    MODEL_SPECS,
    NEGATIVE_LABEL,
    REPORT_DIR,
    STAT_FEATURES,
)
from pipelines import build_estimator_from_config  # noqa: E402

CSV_CANDIDATES = [
    INFERENCE_DIR / "cleaned_data_v2_update.csv",
    REPORT_DIR / "cleaned_data_v2_update.csv",
    ML_DIR / "cleaned_data_v2_update.csv",
]

SPLIT_RANDOM_STATE = 17
TEST_SIZE = 0.2


def resolve_csv(path: str | None) -> Path:
    if path:
        candidate = Path(path)
        if not candidate.exists():
            raise FileNotFoundError(f"Không tìm thấy CSV: {candidate}")
        return candidate
    for candidate in CSV_CANDIDATES:
        if candidate.exists():
            return candidate
    joined = "\n  ".join(str(item) for item in CSV_CANDIDATES)
    raise FileNotFoundError(f"Không tìm thấy cleaned_data_v2_update.csv. Đã dò:\n  {joined}")


def load_dataframe(csv_path: Path) -> pd.DataFrame:
    frame = pd.read_csv(csv_path)
    missing = {"content", "label", *STAT_FEATURES} - set(frame.columns)
    if missing:
        raise ValueError(f"CSV thiếu cột: {sorted(missing)}")
    frame = frame.dropna(subset=["content", "label"]).copy()
    frame["label"] = frame["label"].astype(str).str.strip()
    frame = frame[frame["label"].isin(LABELS)].reset_index(drop=True)
    return frame


def split_data(frame: pd.DataFrame, split: str):
    feature_columns = ["content", *STAT_FEATURES]
    if split == "all":
        return frame[feature_columns], frame["label"]

    if "name" in frame.columns and frame["name"].notna().any():
        splitter = GroupShuffleSplit(
            n_splits=1, test_size=TEST_SIZE, random_state=SPLIT_RANDOM_STATE
        )
        train_idx, test_idx = next(
            splitter.split(frame, frame["label"], groups=frame["name"])
        )
        train_frame = frame.iloc[train_idx]
        test_frame = frame.iloc[test_idx]
    else:
        train_frame, test_frame = train_test_split(
            frame,
            test_size=TEST_SIZE,
            random_state=SPLIT_RANDOM_STATE,
            stratify=frame["label"],
        )
    return (
        train_frame[feature_columns],
        train_frame["label"],
        test_frame[feature_columns],
        test_frame["label"],
    )


def evaluate(estimator, x_test, y_test) -> None:
    predictions = estimator.predict(x_test)
    accuracy = accuracy_score(y_test, predictions)
    macro_f1 = f1_score(y_test, predictions, average="macro")
    neg_f2 = fbeta_score(
        y_test, predictions, beta=2, labels=[NEGATIVE_LABEL], average="macro", zero_division=0
    )
    print(f"    Accuracy={accuracy:.4f} | F1 macro={macro_f1:.4f} | F2 {NEGATIVE_LABEL}={neg_f2:.4f}")
    print(classification_report(y_test, predictions, zero_division=0))


def train_one(model_key: str, frame: pd.DataFrame, split: str, out_dir: Path, do_eval: bool) -> Path:
    spec = MODEL_SPECS[model_key]
    filename = spec["files"][0]
    output_path = out_dir / filename

    estimator = build_estimator_from_config(spec["config"])
    data = split_data(frame, split)

    if split == "all":
        x_train, y_train = data
        print(f"[{spec['name']}] fit trên toàn bộ {len(x_train):,} dòng")
        estimator.fit(x_train, y_train)
    else:
        x_train, y_train, x_test, y_test = data
        print(f"[{spec['name']}] train={len(x_train):,} | test={len(x_test):,}")
        estimator.fit(x_train, y_train)
        if do_eval:
            evaluate(estimator, x_test, y_test)

    out_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(estimator, output_path)
    print(f"    -> đã lưu: {output_path}")
    return output_path


def main() -> None:
    parser = argparse.ArgumentParser(description="Fit và lưu model .joblib cho inference")
    parser.add_argument("--csv", type=str, default=None, help="Đường dẫn cleaned_data_v2_update.csv")
    parser.add_argument(
        "--model",
        choices=["all", *MODEL_SPECS.keys()],
        default="all",
        help="Model cần fit (mặc định tất cả)",
    )
    parser.add_argument(
        "--split",
        choices=["train", "all"],
        default="train",
        help="'train' = fit trên train 80%% (khớp báo cáo); 'all' = fit toàn bộ dữ liệu",
    )
    parser.add_argument("--out-dir", type=str, default=str(INFERENCE_DIR), help="Thư mục lưu .joblib")
    parser.add_argument("--evaluate", action="store_true", help="In metric trên test (chỉ khi --split train)")
    args = parser.parse_args()

    csv_path = resolve_csv(args.csv)
    frame = load_dataframe(csv_path)
    print(f"CSV: {csv_path}")
    print(f"Số dòng: {len(frame):,}")
    print(frame["label"].value_counts().to_string())
    print()

    out_dir = Path(args.out_dir)
    model_keys = list(MODEL_SPECS) if args.model == "all" else [args.model]
    for model_key in model_keys:
        train_one(model_key, frame, args.split, out_dir, args.evaluate)
        print()

    print("Xong. Chạy UI: python app.py")


if __name__ == "__main__":
    main()
