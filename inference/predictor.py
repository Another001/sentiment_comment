from __future__ import annotations

from pathlib import Path
from typing import Iterable

import joblib
import pandas as pd
from sklearn.pipeline import Pipeline

from config import (
    IRRELEVANT_LABEL,
    MODEL_SPECS,
    SEARCH_DIRS,
)
from preprocessing import PrepareRawText


def is_irrelevant_input(text: object) -> bool:
    """True khi input rỗng / chỉ emoji / chỉ ký tự đặc biệt.

    Có chữ số (vd "5") vẫn được xử lý bình thường.
    """
    raw = "" if text is None else str(text)
    return not any(char.isalnum() for char in raw)


def resolve_model_path(file_candidates: Iterable[str]) -> Path:
    searched: list[Path] = []
    for directory in SEARCH_DIRS:
        for filename in file_candidates:
            candidate = Path(directory) / filename
            searched.append(candidate)
            if candidate.exists():
                return candidate
    joined = "\n  ".join(str(path) for path in searched)
    raise FileNotFoundError(
        "Không tìm thấy file model. Đã dò các đường dẫn sau:\n  "
        + joined
        + "\nHãy đặt file .joblib vào D:\\ManhL\\ml\\report\\inference\\ "
        "hoặc D:\\ManhL\\ml\\report\\ / D:\\ManhL\\ml\\result\\."
    )


def build_inference_pipeline(model: object) -> Pipeline:
    """Bọc model đã train với bước tiền xử lý raw text."""
    prepare = PrepareRawText()
    prepare.fit()
    return Pipeline([("prepare", prepare), ("model", model)])


class SentimentPredictor:
    def __init__(self, model_key: str, model: object, model_path: Path) -> None:
        self.model_key = model_key
        self.model_name = MODEL_SPECS[model_key]["name"]
        self.model_path = Path(model_path)
        self.pipeline = build_inference_pipeline(model)

    def predict(self, text: object) -> dict:
        raw = "" if text is None else str(text)

        # Guard 1: rỗng / chỉ emoji / chỉ ký tự đặc biệt -> không liên quan.
        # "5" hoặc chuỗi có số vẫn đi tiếp vào model.
        if is_irrelevant_input(raw):
            return {
                "label": IRRELEVANT_LABEL,
                "proba": {IRRELEVANT_LABEL: 1.0},
                "source": "guard",
                "model": self.model_name,
            }

        frame = pd.DataFrame({"content_original": [raw]})
        label = str(self.pipeline.predict(frame)[0])

        proba = None
        if hasattr(self.pipeline, "predict_proba"):
            try:
                values = self.pipeline.predict_proba(frame)[0]
                classes = [str(item) for item in self.pipeline.classes_]
                proba = {name: float(value) for name, value in zip(classes, values)}
            except Exception:
                proba = None

        return {
            "label": label,
            "proba": proba,
            "source": "model",
            "model": self.model_name,
        }

    def predict_text(self, text: object) -> str:
        return self.predict(text)["label"]


def load_model_predictor(model_key: str) -> SentimentPredictor:
    if model_key not in MODEL_SPECS:
        raise KeyError(
            f"model_key không hợp lệ: {model_key!r}. "
            f"Các lựa chọn: {sorted(MODEL_SPECS)}"
        )
    spec = MODEL_SPECS[model_key]
    path = resolve_model_path(spec["files"])
    model = joblib.load(path)
    print(f"[predictor] loaded {spec['name']}: {path}")
    return SentimentPredictor(model_key=model_key, model=model, model_path=path)
