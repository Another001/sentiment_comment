from __future__ import annotations

import json
import sys
from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.main import app  # noqa: E402
from app.services import live_gplay_service  # noqa: E402
from app.services.dataset_service import dataset_service  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as tc:
        yield tc


def _parse_sse_events(body: str) -> list[tuple[str, dict]]:
    events: list[tuple[str, dict]] = []
    for block in body.strip().split("\n\n"):
        event = "message"
        data_lines: list[str] = []
        for line in block.splitlines():
            if line.startswith("event:"):
                event = line[6:].strip()
            elif line.startswith("data:"):
                data_lines.append(line[5:].strip())
        if data_lines:
            events.append((event, json.loads("\n".join(data_lines))))
    return events


def test_extract_app_id() -> None:
    assert (
        live_gplay_service.extract_app_id(
            "https://play.google.com/store/apps/details?id=com.supercell.clashroyale&hl=en&gl=US"
        )
        == "com.supercell.clashroyale"
    )
    assert live_gplay_service.extract_app_id("com.supercell.clashroyale") == "com.supercell.clashroyale"
    assert live_gplay_service.extract_app_id("Clash Royale") is None
    assert live_gplay_service.extract_app_id("") is None


def test_dataset_find_matching_game(client: TestClient) -> None:
    assert dataset_service.find_matching_game("Subway Surfers") is not None
    assert dataset_service.find_matching_game("Call of Duty: Mobile") is not None
    assert dataset_service.find_matching_game("Clash Royale") is None


def test_live_presets(client: TestClient) -> None:
    res = client.get("/api/v1/live/presets")
    assert res.status_code == 200
    body = res.json()
    assert len(body["quick_picks"]) == 3
    assert len(body["models"]) == 6
    assert body["fallback_available"] is True


def test_live_stream_offline_fallback(client: TestClient) -> None:
    res = client.post(
        "/api/v1/live/analyze/stream",
        json={
            "app_id_or_url": "com.supercell.clashroyale",
            "count": 50,
            "sort": "newest",
            "model_key": "logistic_regression",
            "use_fallback": True,
        },
    )
    assert res.status_code == 200
    assert "text/event-stream" in res.headers.get("content-type", "")
    events = _parse_sse_events(res.text)
    names = [e[0] for e in events]
    assert "metadata" in names
    assert names.count("batch_chunk") >= 2
    assert names[-1] == "done"

    meta = next(p for n, p in events if n == "metadata")
    assert meta["app_id"] == "com.supercell.clashroyale"
    assert meta["in_dataset"] is False
    assert meta["is_fallback"] is True

    done = next(p for n, p in events if n == "done")
    summary = done["summary"]
    assert summary["processed"] == summary["total"] == 50
    assert len(done["star_matrix"]) == 5
    assert sum(row["total"] for row in done["star_matrix"]) == 50


def test_live_search_mocked_and_cache(client: TestClient) -> None:
    fake_hits = [
        {
            "appId": "com.supercell.clashroyale",
            "title": "Clash Royale",
            "developer": "Supercell",
            "icon": "https://example.com/icon.png",
            "score": 4.4,
            "installs": "500,000,000+",
            "genre": "Strategy",
        },
        {
            "appId": "com.kiloo.subwaysurf",
            "title": "Subway Surfers",
            "developer": "SYBO Games",
            "icon": "https://example.com/icon2.png",
            "score": 4.5,
            "installs": "1,000,000,000+",
            "genre": "Arcade",
        },
    ]
    with patch.object(live_gplay_service, "gp_search", return_value=fake_hits):
        r = client.get("/api/v1/live/search", params={"q": "game"})
        assert r.status_code == 200
        items = r.json()["items"]
        assert len(items) == 2
        assert items[0]["in_dataset"] is False
        assert items[1]["in_dataset"] is True

    # Empty query -> 400
    r_empty = client.get("/api/v1/live/search", params={"q": "   "})
    assert r_empty.status_code == 400

    # Mocked live crawl + RAM cache hit
    live_gplay_service.clear_live_cache()
    fake_app = {
        "appId": "com.example.mockgame",
        "title": "Mock Arena",
        "developer": "Mock Studio",
        "icon": "",
        "score": 4.2,
        "installs": "10,000+",
        "genre": "Action",
        "url": "https://play.google.com/store/apps/details?id=com.example.mockgame",
    }
    fake_revs = [
        {
            "reviewId": f"r-{i}",
            "userName": "SECRET_NAME",
            "userImage": "https://secret/avatar.png",
            "content": "Fun game but way too many ads!" if i % 2 == 0 else "Love this game!",
            "score": 5 if i % 2 == 0 else 4,
            "thumbsUpCount": i,
            "reviewCreatedVersion": "1.0.0",
            "at": "2026-12-20T10:00:00",
        }
        for i in range(25)
    ]
    with (
        patch.object(live_gplay_service, "gp_app", return_value=fake_app) as mock_app,
        patch.object(live_gplay_service, "gp_reviews", return_value=(fake_revs, None)) as mock_rev,
    ):
        r1 = client.post(
            "/api/v1/live/analyze/stream",
            json={"app_id_or_url": "com.example.mockgame", "count": 25, "sort": "newest"},
        )
        r2 = client.post(
            "/api/v1/live/analyze/stream",
            json={"app_id_or_url": "com.example.mockgame", "count": 25, "sort": "newest"},
        )
        assert mock_app.call_count == 1
        assert mock_rev.call_count == 1

    e1 = _parse_sse_events(r1.text)
    e2 = _parse_sse_events(r2.text)
    done1 = next(p for n, p in e1 if n == "done")
    done2 = next(p for n, p in e2 if n == "done")
    assert done1["from_cache"] is False
    assert done2["from_cache"] is True
    # Confirm PII stripped from emitted items
    assert "userName" not in r1.text
    assert "SECRET_NAME" not in r1.text
    live_gplay_service.clear_live_cache()
