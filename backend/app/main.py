from __future__ import annotations

import io
from contextlib import asynccontextmanager
from typing import Any

import pandas as pd
from fastapi import FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.schemas import (
    BatchRequest,
    BatchResponse,
    BenchmarkSummaryResponse,
    BriefGenerateRequest,
    BriefGenerateResponse,
    CompareRequest,
    CompareResponse,
    CsvPreviewResponse,
    GameDetailResponse,
    GameReviewsResponse,
    GamesOverviewResponse,
    LiveAnalyzeRequest,
    LivePresetsResponse,
    LiveSearchResponse,
    ModelActionResponse,
    PipelineHealthResponse,
    PredictRequest,
    PredictResponse,
    PresetsResponse,
)
from app.services.benchmark_service import get_benchmark_summary, get_preset_cases
from app.services.brief_service import generate_brief
from app.services.dataset_service import dataset_service
from app.services.live_gplay_service import (
    QUICK_PICK_GAMES,
    LiveGPlayError,
    fallback_available,
    search_games,
    stream_live_analysis,
)
from app.services.model_registry import CHAMPION_KEY, registry
from app.services.pipeline_service import get_pipeline_health


@asynccontextmanager
async def lifespan(_: FastAPI):
    # Preload bộ tiền xử lý NLP, mô hình chủ lực Logistic Regression và tập CSV 79k dòng
    registry.ensure_preprocessor()
    registry.load_model(CHAMPION_KEY)
    dataset_service.ensure_loaded()
    yield


app = FastAPI(
    title="GameReview Sentiment Desk API",
    version="1.0.0",
    description="API phân tích cảm xúc bình luận trò chơi Google Play (6 mô hình ML + 79.291 review).",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/v1/healthz")
def healthz() -> dict[str, Any]:
    return {
        "status": "ok",
        "champion_loaded": registry.is_loaded(CHAMPION_KEY),
    }


@app.get("/api/v1/pipeline/health", response_model=PipelineHealthResponse)
def pipeline_health() -> PipelineHealthResponse:
    return get_pipeline_health()


@app.post("/api/v1/models/{model_key}/load", response_model=ModelActionResponse)
def load_model_endpoint(model_key: str) -> ModelActionResponse:
    try:
        registry.load_model(model_key)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except FileNotFoundError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Không thể nạp mô hình {model_key}: {exc}") from exc

    return ModelActionResponse(
        model_key=model_key,
        loaded=True,
        size_mb=registry.get_model_size_mb(model_key),
        message=f"Đã nạp mô hình {model_key} vào RAM.",
    )


@app.post("/api/v1/models/{model_key}/unload", response_model=ModelActionResponse)
def unload_model_endpoint(model_key: str) -> ModelActionResponse:
    try:
        existed = registry.unload_model(model_key)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    return ModelActionResponse(
        model_key=model_key,
        loaded=False,
        size_mb=registry.get_model_size_mb(model_key),
        message=(
            f"Đã giải phóng mô hình {model_key} khỏi RAM."
            if existed
            else f"Mô hình {model_key} hiện chưa nằm trong RAM."
        ),
    )


@app.get("/api/v1/inference/presets", response_model=PresetsResponse)
def inference_presets() -> PresetsResponse:
    return PresetsResponse(
        presets=get_preset_cases(),
        models=registry.list_models_metadata(),
    )


@app.post("/api/v1/inference/predict", response_model=PredictResponse)
def predict_endpoint(payload: PredictRequest) -> PredictResponse:
    try:
        result = registry.predict_single(payload.text, payload.model_key)
        return PredictResponse(**result)
    except (KeyError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Lỗi suy luận: {exc}") from exc


@app.post("/api/v1/inference/compare", response_model=CompareResponse)
def compare_endpoint(payload: CompareRequest) -> CompareResponse:
    try:
        result = registry.predict_compare(payload.text, payload.model_keys)
        return CompareResponse(**result)
    except (KeyError, ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Lỗi so sánh mô hình: {exc}") from exc


@app.post("/api/v1/inference/batch", response_model=BatchResponse)
def batch_endpoint(payload: BatchRequest) -> BatchResponse:
    try:
        result = registry.predict_batch(payload.texts, payload.model_key)
        return BatchResponse(**result)
    except (KeyError, ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Lỗi phân tích hàng loạt: {exc}") from exc


def _read_uploaded_csv(raw_bytes: bytes) -> pd.DataFrame:
    for encoding in ("utf-8-sig", "utf-8", "latin-1"):
        try:
            return pd.read_csv(io.BytesIO(raw_bytes), encoding=encoding, dtype=str).fillna("")
        except UnicodeDecodeError:
            continue
    raise ValueError("Không thể giải mã tệp CSV (hãy lưu tệp với mã hóa UTF-8).")


@app.post("/api/v1/inference/csv-preview", response_model=CsvPreviewResponse)
async def csv_preview_endpoint(file: UploadFile = File(...)) -> CsvPreviewResponse:
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Tệp CSV rỗng.")
    try:
        df = _read_uploaded_csv(raw_bytes)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"Tệp CSV không hợp lệ: {exc}") from exc

    columns = [str(c) for c in df.columns.tolist()]
    if not columns:
        raise HTTPException(status_code=400, detail="Tệp CSV không có cột nào.")

    preferred = ["content_original", "content", "review", "comment", "text", "body"]
    suggested = next((c for c in preferred if c in columns), None)
    if suggested is None:
        suggested = next((c for c in columns if any(p in c.lower() for p in preferred)), columns[0])

    sample_rows = [
        {col: str(row[col])[:160] for col in columns}
        for _, row in df.head(5).iterrows()
    ]
    return CsvPreviewResponse(
        filename=file.filename or "upload.csv",
        total_rows=int(len(df)),
        columns=columns,
        suggested_text_column=suggested,
        sample_rows=sample_rows,
    )


@app.post("/api/v1/inference/batch-csv", response_model=BatchResponse)
async def batch_csv_endpoint(
    file: UploadFile = File(...),
    text_column: str = Form(...),
    model_key: str = Form(CHAMPION_KEY),
) -> BatchResponse:
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Tệp CSV rỗng.")
    try:
        df = _read_uploaded_csv(raw_bytes)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=400, detail=f"Tệp CSV không hợp lệ: {exc}") from exc

    if text_column not in df.columns:
        raise HTTPException(
            status_code=400,
            detail=f"Không tìm thấy cột '{text_column}' trong tệp CSV.",
        )

    texts = df[text_column].fillna("").astype(str).tolist()
    try:
        result = registry.predict_batch(texts, model_key)
        return BatchResponse(**result)
    except (KeyError, ValueError, FileNotFoundError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Lỗi phân tích CSV: {exc}") from exc


@app.get("/api/v1/games/overview", response_model=GamesOverviewResponse)
def games_overview_endpoint(
    q: str = Query(default=""),
    sort_by: str = Query(default="negative_rate"),
    sort_dir: str = Query(default="desc"),
    min_reviews: int = Query(default=0, ge=0),
) -> GamesOverviewResponse:
    data = dataset_service.get_overview(
        q=q,
        sort_by=sort_by,
        sort_dir=sort_dir,
        min_reviews=min_reviews,
    )
    return GamesOverviewResponse(**data)


@app.get("/api/v1/games/{game_slug}", response_model=GameDetailResponse)
def game_detail_endpoint(game_slug: str) -> GameDetailResponse:
    try:
        data = dataset_service.get_game_detail(game_slug)
        return GameDetailResponse(**data)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/v1/games/{game_slug}/reviews", response_model=GameReviewsResponse)
def game_reviews_endpoint(
    game_slug: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    label: str | None = Query(default=None),
    score: int | None = Query(default=None, ge=1, le=5),
    version: str | None = Query(default=None),
    mismatch_only: bool = Query(default=False),
    q: str = Query(default=""),
) -> GameReviewsResponse:
    try:
        data = dataset_service.get_game_reviews(
            slug_or_name=game_slug,
            page=page,
            page_size=page_size,
            label=label,
            score=score,
            version=version,
            mismatch_only=mismatch_only,
            q=q,
        )
        return GameReviewsResponse(**data)
    except KeyError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/v1/benchmark/summary", response_model=BenchmarkSummaryResponse)
def benchmark_summary_endpoint() -> BenchmarkSummaryResponse:
    return get_benchmark_summary()


@app.post("/api/v1/brief/generate", response_model=BriefGenerateResponse)
def brief_generate_endpoint(payload: BriefGenerateRequest) -> BriefGenerateResponse:
    try:
        return generate_brief(payload)
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/v1/live/presets", response_model=LivePresetsResponse)
def live_presets_endpoint() -> LivePresetsResponse:
    return LivePresetsResponse(
        quick_picks=QUICK_PICK_GAMES,
        models=registry.list_models_metadata(),
        fallback_available=fallback_available(),
    )


@app.get("/api/v1/live/search", response_model=LiveSearchResponse)
def live_search_endpoint(
    q: str = Query(default=""),
    limit: int = Query(default=8, ge=1, le=15),
) -> LiveSearchResponse:
    try:
        items = search_games(q, limit=limit)
        return LiveSearchResponse(query=q.strip(), items=items)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except LiveGPlayError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc


@app.post("/api/v1/live/analyze/stream")
def live_analyze_stream_endpoint(payload: LiveAnalyzeRequest) -> StreamingResponse:
    gen = stream_live_analysis(
        app_id_or_url=payload.app_id_or_url,
        count=payload.count,
        sort=payload.sort,
        model_key=payload.model_key,
        use_fallback=payload.use_fallback,
        force_refresh=payload.force_refresh,
    )
    return StreamingResponse(
        gen,
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )
