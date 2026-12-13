from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from config import MODEL_SPECS
from pipelines import build_estimator_from_config
from predictor import load_model_predictor

MODEL_KEY = "random_forest"
BEST_CONFIG = MODEL_SPECS[MODEL_KEY]["config"]


def build_estimator():
    """Pipeline chưa fit (n_estimators=200, max_features=0.01, weight tiêu cực=1.6)."""
    return build_estimator_from_config(BEST_CONFIG)


def load_predictor():
    return load_model_predictor(MODEL_KEY)


if __name__ == "__main__":
    predictor = load_predictor()
    for sample in ["game hay nhưng quảng cáo quá nhiều", "😍😍😍", "5"]:
        print(sample, "->", predictor.predict(sample))
