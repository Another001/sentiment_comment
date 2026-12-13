from __future__ import annotations

import gc
import sys
import threading
import time
import warnings
from collections import Counter
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

REPO_ROOT = Path(__file__).resolve().parents[3]
_REPORT_INFERENCE = REPO_ROOT / "report" / "inference"
_ROOT_INFERENCE = REPO_ROOT / "inference"
INFERENCE_DIR = _REPORT_INFERENCE if _REPORT_INFERENCE.exists() else _ROOT_INFERENCE

if str(INFERENCE_DIR) not in sys.path:
    sys.path.insert(0, str(INFERENCE_DIR))

from config import IRRELEVANT_LABEL, LABELS, MODEL_SPECS, STAT_FEATURES  # noqa: E402
from predictor import is_irrelevant_input, resolve_model_path  # noqa: E402
from preprocessing import PrepareRawText, extract_stat_features  # noqa: E402

STAT_FEATURE_LABELS_VI: dict[str, str] = {
    "word_count": "Số từ",
    "character_count": "Số ký tự",
    "average_word_length": "Độ dài từ TB",
    "stopwords_count": "Số từ dừng (stopwords)",
    "special_characters_count": "Ký tự đặc biệt & emoji",
    "numeric_values_count": "Số lượng chữ số",
    "uppercase_words_count": "Từ viết hoa toàn bộ",
}

CHAMPION_KEY = "logistic_regression"
HEAVY_THRESHOLD_MB = 100.0


def _normalize_proba(values: np.ndarray, classes: list[str]) -> dict[str, float]:
    arr = np.asarray(values, dtype=np.float64)
    arr = np.clip(arr, 0.0, None)
    total = float(arr.sum())
    if total > 0.0:
        arr = arr / total
    else:
        arr = np.full(len(classes), 1.0 / max(len(classes), 1), dtype=np.float64)
    return {str(name): float(val) for name, val in zip(classes, arr)}


class ModelRegistry:
    """Quản lý 6 mô hình suy luận từ report/inference/ với 1 bộ tiền xử lý dùng chung."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self._models: dict[str, Any] = {}
        self._model_paths: dict[str, Path] = {}
        self._prepare: PrepareRawText | None = None
        self._resolve_paths()

    def _resolve_paths(self) -> None:
        for key, spec in MODEL_SPECS.items():
            try:
                self._model_paths[key] = resolve_model_path(spec["files"])
            except FileNotFoundError:
                # Dự phòng tìm theo tên file trực tiếp trong INFERENCE_DIR
                for fname in spec["files"]:
                    candidate = INFERENCE_DIR / fname
                    if candidate.exists():
                        self._model_paths[key] = candidate
                        break

    def ensure_preprocessor(self) -> PrepareRawText:
        with self._lock:
            if self._prepare is None:
                prep = PrepareRawText()
                prep.fit()
                self._prepare = prep
            return self._prepare

    def get_preprocessor_diagnostics(self) -> dict[str, Any]:
        prep = self.ensure_preprocessor()
        tp = prep.preprocessor
        bundle_path = tp._resolve_bundle() if tp is not None else None
        return {
            "ready": bool(tp is not None and tp._ready),
            "bundle_found": bundle_path is not None,
            "bundle_path": str(bundle_path) if bundle_path else None,
            "corpus_freq_size": len(getattr(tp, "corpus_freq", {})),
            "manual_whitelist_size": len(getattr(tp, "manual_whitelist", set())),
            "symspell_words": len(getattr(getattr(tp, "_spellchecker", None), "words", {})),
        }

    def list_models_metadata(self) -> list[dict[str, Any]]:
        items: list[dict[str, Any]] = []
        for key, spec in MODEL_SPECS.items():
            path = self._model_paths.get(key)
            size_mb = round(path.stat().st_size / (1024 * 1024), 1) if path and path.exists() else 0.0
            items.append(
                {
                    "key": key,
                    "name": spec["name"],
                    "file_name": path.name if path else spec["files"][0],
                    "size_mb": size_mb,
                    "loaded": key in self._models,
                    "supports_proba": key != "linear_svc",
                    "supports_attribution": key in ("logistic_regression", "linear_svc", "multinomial_nb"),
                    "is_heavy": size_mb >= HEAVY_THRESHOLD_MB,
                    "is_champion": key == CHAMPION_KEY,
                }
            )
        return items

    def is_loaded(self, model_key: str) -> bool:
        return model_key in self._models

    def get_model_size_mb(self, model_key: str) -> float:
        path = self._model_paths.get(model_key)
        if path and path.exists():
            return round(path.stat().st_size / (1024 * 1024), 1)
        return 0.0

    def load_model(self, model_key: str) -> Any:
        if model_key not in MODEL_SPECS:
            raise KeyError(f"model_key không hợp lệ: {model_key!r}")
        with self._lock:
            if model_key in self._models:
                return self._models[model_key]
            path = self._model_paths.get(model_key)
            if path is None or not path.exists():
                try:
                    path = resolve_model_path(MODEL_SPECS[model_key]["files"])
                except FileNotFoundError as exc:
                    raise FileNotFoundError(
                        f"Chưa có tệp mô hình '{MODEL_SPECS[model_key]['files'][0]}' trong {INFERENCE_DIR}. "
                        f"Xem README.md hoặc chạy: python inference/train_and_save.py --csv cleaned_data_v2_update.csv --model {model_key} --split all"
                    ) from exc
            self._model_paths[model_key] = path
            with warnings.catch_warnings():
                warnings.simplefilter("ignore")
                model = joblib.load(path)
            self._models[model_key] = model
            return model

    def unload_model(self, model_key: str) -> bool:
        if model_key not in MODEL_SPECS:
            raise KeyError(f"model_key không hợp lệ: {model_key!r}")
        with self._lock:
            existed = model_key in self._models
            if existed:
                del self._models[model_key]
                gc.collect()
            return existed

    def _compute_attributions(
        self,
        model_key: str,
        pipeline: Any,
        frame: pd.DataFrame,
    ) -> tuple[bool, str | None, list[dict[str, Any]], list[dict[str, Any]]]:
        if model_key not in ("logistic_regression", "linear_svc", "multinomial_nb"):
            return (
                False,
                "Mô hình phi tuyến (Cây quyết định / KNN) không có trọng số tuyến tính cho từng từ; hãy đối chiếu với Logistic Regression.",
                [],
                [],
            )

        try:
            features_step = pipeline.named_steps.get("features")
            clf = pipeline.named_steps.get("clf")
            if features_step is None or clf is None:
                return False, "Không đọc được cấu trúc pipeline.", [], []

            tfidf = features_step.named_transformers_["tfidf"]
            stats_scaler = features_step.named_transformers_["stats"]

            x_text = tfidf.transform(frame["content"])
            x_stat = stats_scaler.transform(frame[STAT_FEATURES])
            feature_names = tfidf.get_feature_names_out()
            vocab_size = len(feature_names)
            classes = [str(c) for c in clf.classes_]

            if model_key in ("logistic_regression", "linear_svc"):
                weights = clf.coef_
            else:
                weights = clf.feature_log_prob_

            token_items: list[dict[str, Any]] = []
            row_coo = x_text.tocoo()
            for col_idx, val in zip(row_coo.col, row_coo.data):
                scores = {
                    cls: float(weights[c_idx, col_idx] * val)
                    for c_idx, cls in enumerate(classes)
                }
                best_cls = max(scores, key=lambda k: scores[k])
                other_vals = [v for k, v in scores.items() if k != best_cls]
                other_avg = sum(other_vals) / max(len(other_vals), 1)
                impact = float(scores[best_cls] - other_avg)
                token_items.append(
                    {
                        "token": str(feature_names[col_idx]),
                        "impact": round(impact, 4),
                        "direction": best_cls,
                        "raw_tfidf": round(float(val), 4),
                    }
                )
            token_items.sort(key=lambda item: abs(item["impact"]), reverse=True)
            token_items = token_items[:14]

            stat_items: list[dict[str, Any]] = []
            for k, feat_name in enumerate(STAT_FEATURES):
                val = float(x_stat[0, k])
                raw_val = float(frame[feat_name].iloc[0])
                scores = {
                    cls: float(weights[c_idx, vocab_size + k] * val)
                    for c_idx, cls in enumerate(classes)
                }
                best_cls = max(scores, key=lambda k_cls: scores[k_cls])
                other_vals = [v for k_cls, v in scores.items() if k_cls != best_cls]
                other_avg = sum(other_vals) / max(len(other_vals), 1)
                impact = float(scores[best_cls] - other_avg)
                stat_items.append(
                    {
                        "feature": feat_name,
                        "label_vi": STAT_FEATURE_LABELS_VI.get(feat_name, feat_name),
                        "raw_value": round(raw_val, 3),
                        "impact": round(impact, 4),
                        "direction": best_cls,
                    }
                )
            stat_items.sort(key=lambda item: abs(item["impact"]), reverse=True)

            return True, None, token_items, stat_items
        except Exception as exc:  # noqa: BLE001
            return False, f"Không thể trích xuất trọng số đặc trưng: {exc}", [], []

    def _run_model_on_frame(self, model_key: str, frame: pd.DataFrame) -> dict[str, Any]:
        t0 = time.perf_counter()
        pipeline = self.load_model(model_key)
        model_name = MODEL_SPECS[model_key]["name"]
        label = str(pipeline.predict(frame)[0])
        classes = [str(c) for c in pipeline.classes_]

        proba: dict[str, float] | None = None
        decision_scores: dict[str, float] | None = None
        score_type = "probability"
        confidence = 1.0

        if model_key == "linear_svc" or not hasattr(pipeline, "predict_proba"):
            score_type = "svm_margin"
            if hasattr(pipeline, "decision_function"):
                raw_scores = np.asarray(pipeline.decision_function(frame)[0], dtype=np.float64)
                decision_scores = {cls: round(float(val), 4) for cls, val in zip(classes, raw_scores)}
                confidence = float(decision_scores.get(label, 0.0))
        else:
            raw_proba = np.asarray(pipeline.predict_proba(frame)[0], dtype=np.float64)
            proba = _normalize_proba(raw_proba, classes)
            confidence = float(proba.get(label, 0.0))

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return {
            "model_key": model_key,
            "model_name": model_name,
            "label": label,
            "source": "model",
            "score_type": score_type,
            "proba": proba,
            "decision_scores": decision_scores,
            "confidence": confidence,
            "latency_ms": latency_ms,
            "pipeline": pipeline,
        }

    def predict_single(self, text: str, model_key: str = CHAMPION_KEY) -> dict[str, Any]:
        if model_key not in MODEL_SPECS:
            raise KeyError(f"model_key không hợp lệ: {model_key!r}")

        t0 = time.perf_counter()
        raw = "" if text is None else str(text)
        stat_features = extract_stat_features(raw)

        if is_irrelevant_input(raw):
            latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            return {
                "model_key": model_key,
                "model_name": MODEL_SPECS[model_key]["name"],
                "label": IRRELEVANT_LABEL,
                "source": "guard",
                "score_type": "guard",
                "proba": {lbl: (1.0 if lbl == IRRELEVANT_LABEL else 0.0) for lbl in LABELS},
                "decision_scores": None,
                "cleaned_text": "",
                "stat_features": stat_features,
                "attribution_supported": False,
                "attribution_note": "Chốt chặn Guard đã ngắt sớm vì đầu vào rỗng hoặc không chứa ký tự chữ/số.",
                "token_attributions": [],
                "stat_attributions": [],
                "latency_ms": latency_ms,
            }

        prepare = self.ensure_preprocessor()
        frame = prepare.transform([raw])
        cleaned_text = str(frame["content"].iloc[0])

        res = self._run_model_on_frame(model_key, frame)
        attr_ok, attr_note, token_attrs, stat_attrs = self._compute_attributions(
            model_key, res["pipeline"], frame
        )
        total_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        return {
            "model_key": model_key,
            "model_name": res["model_name"],
            "label": res["label"],
            "source": "model",
            "score_type": res["score_type"],
            "proba": res["proba"],
            "decision_scores": res["decision_scores"],
            "cleaned_text": cleaned_text,
            "stat_features": stat_features,
            "attribution_supported": attr_ok,
            "attribution_note": attr_note,
            "token_attributions": token_attrs,
            "stat_attributions": stat_attrs,
            "latency_ms": total_ms,
        }

    def predict_compare(self, text: str, model_keys: list[str]) -> dict[str, Any]:
        if not model_keys:
            raise ValueError("Cần chọn ít nhất 1 mô hình để so sánh.")
        for key in model_keys:
            if key not in MODEL_SPECS:
                raise KeyError(f"model_key không hợp lệ: {key!r}")

        t0 = time.perf_counter()
        raw = "" if text is None else str(text)
        stat_features = extract_stat_features(raw)

        if is_irrelevant_input(raw):
            cleaned_text = ""
            results = [
                {
                    "model_key": key,
                    "model_name": MODEL_SPECS[key]["name"],
                    "label": IRRELEVANT_LABEL,
                    "source": "guard",
                    "score_type": "guard",
                    "proba": {lbl: (1.0 if lbl == IRRELEVANT_LABEL else 0.0) for lbl in LABELS},
                    "decision_scores": None,
                    "confidence": 1.0,
                    "latency_ms": 0.1,
                }
                for key in model_keys
            ]
        else:
            prepare = self.ensure_preprocessor()
            frame = prepare.transform([raw])
            cleaned_text = str(frame["content"].iloc[0])
            results = []
            for key in model_keys:
                res = self._run_model_on_frame(key, frame)
                results.append(
                    {
                        "model_key": res["model_key"],
                        "model_name": res["model_name"],
                        "label": res["label"],
                        "source": "model",
                        "score_type": res["score_type"],
                        "proba": res["proba"],
                        "decision_scores": res["decision_scores"],
                        "confidence": res["confidence"],
                        "latency_ms": res["latency_ms"],
                    }
                )

        counts = Counter(item["label"] for item in results)
        majority_label, agree_count = counts.most_common(1)[0]
        total_models = len(results)
        if agree_count == total_models:
            status = "unanimous"
        elif agree_count > total_models / 2:
            status = "majority"
        else:
            status = "split"

        label_counts = {lbl: int(counts.get(lbl, 0)) for lbl in LABELS}
        total_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        return {
            "text": raw,
            "cleaned_text": cleaned_text,
            "stat_features": stat_features,
            "consensus": {
                "status": status,
                "majority_label": majority_label,
                "agree_count": agree_count,
                "total_models": total_models,
                "label_counts": label_counts,
            },
            "results": results,
            "total_latency_ms": total_ms,
        }

    def predict_batch(self, texts: list[str], model_key: str = CHAMPION_KEY) -> dict[str, Any]:
        if model_key not in MODEL_SPECS:
            raise KeyError(f"model_key không hợp lệ: {model_key!r}")
        if not texts:
            raise ValueError("Danh sách bình luận không được rỗng.")
        if len(texts) > 2000:
            raise ValueError("Giới hạn tối đa 2.000 bình luận mỗi lượt phân tích hàng loạt.")

        t0 = time.perf_counter()
        pipeline = self.load_model(model_key)
        model_name = MODEL_SPECS[model_key]["name"]

        guard_indices: set[int] = set()
        valid_indices: list[int] = []
        valid_texts: list[str] = []

        for idx, item in enumerate(texts):
            raw = "" if item is None else str(item)
            if is_irrelevant_input(raw):
                guard_indices.add(idx)
            else:
                valid_indices.append(idx)
                valid_texts.append(raw)

        row_map: dict[int, dict[str, Any]] = {}
        for idx in guard_indices:
            raw = "" if texts[idx] is None else str(texts[idx])
            row_map[idx] = {
                "index": idx,
                "text": raw,
                "cleaned_text": "",
                "label": IRRELEVANT_LABEL,
                "source": "guard",
                "score_type": "guard",
                "confidence": 1.0,
                "proba": {lbl: (1.0 if lbl == IRRELEVANT_LABEL else 0.0) for lbl in LABELS},
                "decision_scores": None,
            }

        if valid_texts:
            prepare = self.ensure_preprocessor()
            frame = prepare.transform(valid_texts)
            preds = [str(p) for p in pipeline.predict(frame)]
            classes = [str(c) for c in pipeline.classes_]

            if model_key == "linear_svc" or not hasattr(pipeline, "predict_proba"):
                score_type = "svm_margin"
                margins = (
                    np.asarray(pipeline.decision_function(frame), dtype=np.float64)
                    if hasattr(pipeline, "decision_function")
                    else None
                )
                for pos, orig_idx in enumerate(valid_indices):
                    lbl = preds[pos]
                    dec = (
                        {c: round(float(v), 4) for c, v in zip(classes, margins[pos])}
                        if margins is not None
                        else None
                    )
                    conf = float(dec.get(lbl, 0.0)) if dec else 1.0
                    row_map[orig_idx] = {
                        "index": orig_idx,
                        "text": valid_texts[pos],
                        "cleaned_text": str(frame["content"].iloc[pos]),
                        "label": lbl,
                        "source": "model",
                        "score_type": score_type,
                        "confidence": conf,
                        "proba": None,
                        "decision_scores": dec,
                    }
            else:
                raw_probas = np.asarray(pipeline.predict_proba(frame), dtype=np.float64)
                for pos, orig_idx in enumerate(valid_indices):
                    lbl = preds[pos]
                    proba_dict = _normalize_proba(raw_probas[pos], classes)
                    row_map[orig_idx] = {
                        "index": orig_idx,
                        "text": valid_texts[pos],
                        "cleaned_text": str(frame["content"].iloc[pos]),
                        "label": lbl,
                        "source": "model",
                        "score_type": "probability",
                        "confidence": float(proba_dict.get(lbl, 0.0)),
                        "proba": proba_dict,
                        "decision_scores": None,
                    }

        results = [row_map[i] for i in range(len(texts))]
        counts = Counter(r["label"] for r in results)
        total = len(results)
        label_counts = {lbl: int(counts.get(lbl, 0)) for lbl in LABELS}
        percentages = {
            lbl: round((label_counts[lbl] / total) * 100.0, 2) if total else 0.0
            for lbl in LABELS
        }
        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)

        return {
            "model_key": model_key,
            "model_name": model_name,
            "summary": {
                "total": total,
                "guard_count": len(guard_indices),
                "counts": label_counts,
                "percentages": percentages,
            },
            "results": results,
            "latency_ms": latency_ms,
        }


registry = ModelRegistry()
