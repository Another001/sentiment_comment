from __future__ import annotations

import sys
from pathlib import Path

# Windows console mặc định có thể là cp1252 -> ép UTF-8 để in được tiếng Việt.
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8")
    except Exception:
        pass

INFERENCE_DIR = Path(__file__).resolve().parent
ML_DIR = Path(r"D:\ManhL\ml")
REPORT_DIR = ML_DIR / "report"
RESULT_DIR = ML_DIR / "result"

SEARCH_DIRS = [INFERENCE_DIR, REPORT_DIR, RESULT_DIR, ML_DIR]

LABELS = ["không liên quan", "tiêu cực", "tích cực"]
NEGATIVE_LABEL = "tiêu cực"
IRRELEVANT_LABEL = "không liên quan"

PREPROCESS_BUNDLE_CANDIDATES = [
    INFERENCE_DIR / "preprocess_v2.joblib",
    REPORT_DIR / "preprocess_v2.joblib",
    ML_DIR / "preprocess_v2.joblib",
]

NLTK_DATA_CANDIDATES = [
    r"D:\miniconda3\envs\course\nltk_data",
]

STAT_FEATURES = [
    "word_count",
    "character_count",
    "average_word_length",
    "stopwords_count",
    "special_characters_count",
    "numeric_values_count",
    "uppercase_words_count",
]

# Cấu hình tốt nhất của từng mô hình lấy từ BAO_CAO.md (mục 8.2).
# 'files' là danh sách tên file joblib sẽ dò theo thứ tự ưu tiên trong SEARCH_DIRS.
MODEL_SPECS = {
    "logistic_regression": {
        "name": "Logistic Regression",
        "files": [
            "sentiment_pipeline_v3.joblib",
            "sentiment_logistic_regression_v3.joblib",
        ],
        "config": {
            "vectorizer": {
                "type": "tfidf",
                "params": {
                    "use_idf": False,
                    "norm": "l2",
                    "ngram_range": (1, 2),
                    "min_df": 2,
                    "max_df": 0.95,
                    "lowercase": False,
                },
            },
            "scaler": {"type": "standard"},
            "classifier": {
                "type": "logistic_regression",
                "params": {"C": 5.0, "max_iter": 2000},
                "negative_weight": 2.2,
            },
        },
    },
    "linear_svc": {
        "name": "LinearSVC",
        "files": [
            "sentiment_svm_v3.joblib",
        ],
        "config": {
            "vectorizer": {
                "type": "tfidf",
                "params": {
                    "use_idf": False,
                    "norm": "l2",
                    "ngram_range": (1, 2),
                    "min_df": 4,
                    "max_df": 0.95,
                    "lowercase": False,
                },
            },
            "scaler": {"type": "standard"},
            "classifier": {
                "type": "linear_svc",
                "params": {
                    "C": 0.3,
                    "loss": "squared_hinge",
                    "dual": True,
                    "max_iter": 5000,
                    "random_state": 42,
                },
                "negative_weight": 1.6,
            },
        },
    },
    "decision_tree": {
        "name": "Decision Tree",
        "files": [
            "sentiment_decision_tree_v3.joblib",
        ],
        "config": {
            "vectorizer": {
                "type": "tfidf",
                "params": {
                    "use_idf": False,
                    "norm": "l2",
                    "ngram_range": (1, 2),
                    "min_df": 2,
                    "lowercase": False,
                },
            },
            "scaler": {"type": "standard"},
            "classifier": {
                "type": "decision_tree",
                "params": {
                    "criterion": "gini",
                    "max_depth": None,
                    "min_samples_leaf": 20,
                    "ccp_alpha": 0.0,
                    "max_features": None,
                    "random_state": 42,
                },
                "negative_weight": 2.4,
            },
        },
    },
    "random_forest": {
        "name": "Random Forest",
        "files": [
            "sentiment_random_forest_v3.joblib",
        ],
        "config": {
            "vectorizer": {
                "type": "tfidf",
                "params": {
                    "use_idf": False,
                    "norm": "l2",
                    "ngram_range": (1, 2),
                    "min_df": 2,
                    "max_df": 0.95,
                    "lowercase": False,
                },
            },
            "scaler": {"type": "standard"},
            "classifier": {
                "type": "random_forest",
                "params": {
                    "criterion": "gini",
                    "n_estimators": 200,
                    "max_depth": None,
                    "min_samples_leaf": 1,
                    "max_features": 0.01,
                    "random_state": 42,
                },
                "negative_weight": 1.6,
            },
        },
    },
    "multinomial_nb": {
        "name": "Multinomial Naive Bayes",
        "files": [
            "sentiment_multinomial_nb_v3.joblib",
        ],
        "config": {
            "vectorizer": {
                "type": "tfidf",
                "params": {
                    "use_idf": False,
                    "norm": "l2",
                    "ngram_range": (1, 2),
                    "min_df": 2,
                    "max_df": 0.95,
                    "lowercase": False,
                },
            },
            "scaler": {"type": "minmax", "params": {"clip": True}},
            "classifier": {
                "type": "multinomial_nb",
                "params": {"alpha": 0.1},
                # Prior cân bằng (Balanced Weight) là kết quả chốt trong báo cáo.
                "class_prior": [1 / 3, 1 / 3, 1 / 3],
            },
        },
    },
    "knn": {
        "name": "K-Nearest Neighbors",
        "files": [
            "sentiment_knn_v3.joblib",
        ],
        "config": {
            "vectorizer": {
                "type": "tfidf",
                "params": {
                    "use_idf": False,
                    "norm": "l2",
                    "ngram_range": (1, 2),
                    "min_df": 2,
                    "max_df": 0.95,
                    "lowercase": False,
                },
            },
            "scaler": {"type": "standard"},
            "classifier": {
                "type": "knn",
                "params": {
                    "n_neighbors": 15,
                    "weights": "distance",
                    "metric": "euclidean",
                    "algorithm": "brute",
                },
            },
        },
    },
}

MODEL_KEY_TO_NAME = {key: spec["name"] for key, spec in MODEL_SPECS.items()}
MODEL_NAME_TO_KEY = {spec["name"]: key for key, spec in MODEL_SPECS.items()}
MODEL_CHOICES = [spec["name"] for spec in MODEL_SPECS.values()]
