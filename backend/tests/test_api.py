from __future__ import annotations

import sys
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as tc:
        yield tc


def test_healthz_and_pipeline_health(client: TestClient) -> None:
    res = client.get("/api/v1/healthz")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["champion_loaded"] is True

    hres = client.get("/api/v1/pipeline/health")
    assert hres.status_code == 200
    h = hres.json()
    assert h["total_models"] == 6
    assert h["loaded_models_count"] >= 1
    assert len(h["models"]) == 6
    assert h["split_summary"]["total"] == 79291
    assert len(h["data_funnel"]) == 5


@pytest.mark.parametrize("raw_text", ["", "   ", "😀🔥❤️", "!!!???"])
def test_guard_cases(client: TestClient, raw_text: str) -> None:
    res = client.post(
        "/api/v1/inference/predict",
        json={"text": raw_text, "model_key": "logistic_regression"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["source"] == "guard"
    assert data["label"] == "không liên quan"
    assert data["proba"]["không liên quan"] == pytest.approx(1.0)


@pytest.mark.parametrize(
    ("text", "expected_label"),
    [
        ("5", "không liên quan"),
        ("Dear Robtop. Is 2.21 the next update?", "không liên quan"),
        (
            "Fun game but WAY TOO MANY ADS! Literally an ad after every single round, delete it after 1 round because of the ads",
            "tiêu cực",
        ),
        (
            "Really fun game but the last boss keeps crashing on phase change.",
            "tiêu cực",
        ),
        ("love this game first time playing", "tích cực"),
        ("average", "tiêu cực"),
    ],
)
def test_chapter7_qualitative_cases(
    client: TestClient, text: str, expected_label: str
) -> None:
    res = client.post(
        "/api/v1/inference/predict",
        json={"text": text, "model_key": "logistic_regression"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["source"] == "model"
    assert data["label"] == expected_label
    assert data["score_type"] == "probability"
    assert sum(data["proba"].values()) == pytest.approx(1.0, abs=1e-4)
    assert data["attribution_supported"] is True
    assert len(data["stat_attributions"]) == 7
    if len(text) > 2:
        assert len(data["token_attributions"]) >= 1
    assert len(data["stat_features"]) == 7


def test_linear_svc_honest_margin(client: TestClient) -> None:
    res = client.post(
        "/api/v1/inference/predict",
        json={"text": "Fun game but WAY TOO MANY ADS!", "model_key": "linear_svc"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["score_type"] == "svm_margin"
    assert data["proba"] is None
    assert data["decision_scores"] is not None
    assert set(data["decision_scores"].keys()) == {"không liên quan", "tiêu cực", "tích cực"}
    assert data["attribution_supported"] is True
    assert len(data["token_attributions"]) >= 1


def test_compare_models_consensus(client: TestClient) -> None:
    res = client.post(
        "/api/v1/inference/compare",
        json={
            "text": "love this game first time playing",
            "model_keys": ["logistic_regression", "linear_svc", "multinomial_nb"],
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert len(data["results"]) == 3
    assert data["consensus"]["total_models"] == 3
    assert data["consensus"]["majority_label"] == "tích cực"
    assert data["consensus"]["agree_count"] == 3
    assert data["consensus"]["status"] == "unanimous"


def test_batch_json_and_csv_and_limit(client: TestClient) -> None:
    res = client.post(
        "/api/v1/inference/batch",
        json={
            "texts": ["love this game", "crash every match", "😀🔥"],
            "model_key": "logistic_regression",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["summary"]["total"] == 3
    assert data["summary"]["guard_count"] == 1
    assert len(data["results"]) == 3

    # Over 2000 limit -> 400
    over = client.post(
        "/api/v1/inference/batch",
        json={"texts": ["good game"] * 2001, "model_key": "logistic_regression"},
    )
    assert over.status_code == 400

    # CSV preview & batch CSV
    csv_bytes = "id,review_text\n1,love this game\n2,too many ads and crash\n3,!!!\n".encode("utf-8")
    prev = client.post(
        "/api/v1/inference/csv-preview",
        files={"file": ("sample.csv", csv_bytes, "text/csv")},
    )
    assert prev.status_code == 200
    assert prev.json()["suggested_text_column"] == "review_text"

    batch_csv = client.post(
        "/api/v1/inference/batch-csv",
        files={"file": ("sample.csv", csv_bytes, "text/csv")},
        data={"text_column": "review_text", "model_key": "logistic_regression"},
    )
    assert batch_csv.status_code == 200
    assert batch_csv.json()["summary"]["total"] == 3
    assert batch_csv.json()["summary"]["guard_count"] == 1


def test_model_load_and_unload(client: TestClient) -> None:
    r_load = client.post("/api/v1/models/decision_tree/load")
    assert r_load.status_code == 200
    assert r_load.json()["loaded"] is True

    # Ensure normalized probability for decision tree
    pred = client.post(
        "/api/v1/inference/predict",
        json={"text": "Fun game but WAY TOO MANY ADS!", "model_key": "decision_tree"},
    )
    assert pred.status_code == 200
    assert sum(pred.json()["proba"].values()) == pytest.approx(1.0, abs=1e-4)

    r_unload = client.post("/api/v1/models/decision_tree/unload")
    assert r_unload.status_code == 200
    assert r_unload.json()["loaded"] is False


def test_games_overview_detail_and_reviews(client: TestClient) -> None:
    ov = client.get("/api/v1/games/overview")
    assert ov.status_code == 200
    ov_data = ov.json()
    assert ov_data["total_reviews"] == 79291
    assert ov_data["total_games"] == 414
    assert len(ov_data["star_matrix"]) == 5
    assert len(ov_data["games"]) == 414

    first_slug = ov_data["games"][0]["game_slug"]
    detail = client.get(f"/api/v1/games/{first_slug}")
    assert detail.status_code == 200
    assert detail.json()["summary"]["game_slug"] == first_slug

    revs = client.get(
        f"/api/v1/games/{first_slug}/reviews",
        params={"mismatch_only": "true", "page": 1, "page_size": 10},
    )
    assert revs.status_code == 200
    for item in revs.json()["items"]:
        assert item["is_mismatch"] is True


def test_benchmark_and_brief(client: TestClient) -> None:
    bm = client.get("/api/v1/benchmark/summary")
    assert bm.status_code == 200
    bm_data = bm.json()
    assert bm_data["test_size"] == 16717
    assert len(bm_data["models"]) == 6
    lr = next(m for m in bm_data["models"] if m["key"] == "logistic_regression")
    assert lr["f2_neg"] == pytest.approx(0.9211)

    ov = client.get("/api/v1/games/overview").json()
    slug = ov["games"][0]["game_slug"]

    b1 = client.post(
        "/api/v1/brief/generate",
        json={"mode": "game", "game_slug": slug},
    )
    assert b1.status_code == 200
    assert "#" in b1.json()["markdown"]

    b2 = client.post(
        "/api/v1/brief/generate",
        json={
            "mode": "inference_session",
            "items": [
                {
                    "text": "love this game",
                    "label": "tích cực",
                    "model_name": "Logistic Regression",
                    "source": "model",
                    "confidence": 0.98,
                }
            ],
        },
    )
    assert b2.status_code == 200
    assert "love this game" in b2.json()["markdown"]
