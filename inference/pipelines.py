"""Dựng pipeline sklearn với cấu hình tốt nhất trong báo cáo.

Lưu ý: hàm ở đây trả về pipeline CHƯA fit. Với giao diện dự đoán, chương trình
dùng model .joblib đã train sẵn (xem predictor.py), không train lại.
"""

from __future__ import annotations

from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import MultinomialNB
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import MinMaxScaler, StandardScaler
from sklearn.svm import LinearSVC
from sklearn.tree import DecisionTreeClassifier

from config import LABELS, NEGATIVE_LABEL, STAT_FEATURES


def make_class_weight(negative_weight: float) -> dict:
    return {
        label: (float(negative_weight) if label == NEGATIVE_LABEL else 1.0)
        for label in LABELS
    }


def _make_vectorizer(spec: dict):
    params = dict(spec.get("params", {}))
    if spec.get("type", "tfidf") == "count":
        return CountVectorizer(**params)
    return TfidfVectorizer(**params)


def _make_scaler(spec: dict):
    scaler_type = spec.get("type", "standard")
    params = dict(spec.get("params", {}))
    if scaler_type == "minmax":
        return MinMaxScaler(**params)
    return StandardScaler(**params)


def _make_classifier(spec: dict):
    classifier_type = spec["type"]
    params = dict(spec.get("params", {}))

    if "negative_weight" in spec:
        params["class_weight"] = make_class_weight(spec["negative_weight"])
    if "class_prior" in spec:
        params["class_prior"] = list(spec["class_prior"])

    factory = {
        "logistic_regression": LogisticRegression,
        "linear_svc": LinearSVC,
        "decision_tree": DecisionTreeClassifier,
        "random_forest": RandomForestClassifier,
        "multinomial_nb": MultinomialNB,
        "knn": KNeighborsClassifier,
    }[classifier_type]
    return factory(**params)


def build_estimator_from_config(config: dict) -> Pipeline:
    """Trả về pipeline (vectorizer + scaler + classifier) chưa fit."""
    features = ColumnTransformer(
        [
            ("tfidf", _make_vectorizer(config["vectorizer"]), "content"),
            ("stats", _make_scaler(config["scaler"]), STAT_FEATURES),
        ],
        remainder="drop",
        sparse_threshold=0.3,
    )
    classifier = _make_classifier(config["classifier"])
    return Pipeline([("features", features), ("clf", classifier)])
