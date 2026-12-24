from __future__ import annotations

from typing import Literal
from pydantic import BaseModel, Field

SentimentLabel = Literal["tích cực", "tiêu cực", "không liên quan"]
ScoreType = Literal["probability", "svm_margin", "guard"]
ConsensusStatus = Literal["unanimous", "majority", "split"]


class TokenAttribution(BaseModel):
    token: str
    impact: float
    direction: SentimentLabel
    raw_tfidf: float


class StatAttribution(BaseModel):
    feature: str
    label_vi: str
    raw_value: float
    impact: float
    direction: SentimentLabel


class PredictRequest(BaseModel):
    text: str = ""
    model_key: str = "logistic_regression"


class PredictResponse(BaseModel):
    model_key: str
    model_name: str
    label: SentimentLabel
    source: Literal["model", "guard"]
    score_type: ScoreType
    proba: dict[str, float] | None = None
    decision_scores: dict[str, float] | None = None
    cleaned_text: str
    stat_features: dict[str, float]
    attribution_supported: bool
    attribution_note: str | None = None
    token_attributions: list[TokenAttribution] = Field(default_factory=list)
    stat_attributions: list[StatAttribution] = Field(default_factory=list)
    latency_ms: float


class CompareRequest(BaseModel):
    text: str = ""
    model_keys: list[str] = Field(
        default_factory=lambda: [
            "logistic_regression",
            "linear_svc",
            "multinomial_nb",
            "decision_tree",
            "knn",
        ]
    )


class CompareModelResult(BaseModel):
    model_key: str
    model_name: str
    label: SentimentLabel
    source: Literal["model", "guard"]
    score_type: ScoreType
    proba: dict[str, float] | None = None
    decision_scores: dict[str, float] | None = None
    confidence: float
    latency_ms: float


class ConsensusSummary(BaseModel):
    status: ConsensusStatus
    majority_label: SentimentLabel
    agree_count: int
    total_models: int
    label_counts: dict[str, int]


class CompareResponse(BaseModel):
    text: str
    cleaned_text: str
    stat_features: dict[str, float]
    consensus: ConsensusSummary
    results: list[CompareModelResult]
    total_latency_ms: float


class BatchRequest(BaseModel):
    texts: list[str]
    model_key: str = "logistic_regression"


class BatchRowResult(BaseModel):
    index: int
    text: str
    cleaned_text: str
    label: SentimentLabel
    source: Literal["model", "guard"]
    score_type: ScoreType
    confidence: float
    proba: dict[str, float] | None = None
    decision_scores: dict[str, float] | None = None


class BatchSummary(BaseModel):
    total: int
    guard_count: int
    counts: dict[str, int]
    percentages: dict[str, float]


class BatchResponse(BaseModel):
    model_key: str
    model_name: str
    summary: BatchSummary
    results: list[BatchRowResult]
    latency_ms: float


class CsvPreviewResponse(BaseModel):
    filename: str
    total_rows: int
    columns: list[str]
    suggested_text_column: str | None = None
    sample_rows: list[dict[str, str]]


class PresetCase(BaseModel):
    id: str
    title: str
    category: str
    text: str
    expected_label: SentimentLabel
    expected_source: Literal["model", "guard"]
    note: str


class ModelMetadata(BaseModel):
    key: str
    name: str
    file_name: str
    size_mb: float
    loaded: bool
    supports_proba: bool
    supports_attribution: bool
    is_heavy: bool
    is_champion: bool


class PresetsResponse(BaseModel):
    presets: list[PresetCase]
    models: list[ModelMetadata]


class StarLabelRow(BaseModel):
    score: int
    total: int
    positive: int
    negative: int
    irrelevant: int
    positive_rate: float
    negative_rate: float
    irrelevant_rate: float


class GameSummaryItem(BaseModel):
    game_slug: str
    name: str
    install: int
    total_reviews: int
    avg_score: float
    positive_count: int
    negative_count: int
    irrelevant_count: int
    positive_rate: float
    negative_rate: float
    irrelevant_rate: float
    high_star_negative_count: int
    low_star_positive_count: int
    latest_review_at: str


class GamesOverviewResponse(BaseModel):
    total_reviews: int
    total_games: int
    label_counts: dict[str, int]
    label_rates: dict[str, float]
    high_star_negative_count: int
    high_star_negative_rate: float
    low_star_positive_count: int
    rating_mismatch_count: int
    rating_mismatch_rate: float
    star_matrix: list[StarLabelRow]
    games: list[GameSummaryItem]
    filtered_total: int


class AppVersionStat(BaseModel):
    app_version: str
    total_reviews: int
    avg_score: float
    positive_count: int
    negative_count: int
    irrelevant_count: int
    negative_rate: float


class GameDetailResponse(BaseModel):
    summary: GameSummaryItem
    star_matrix: list[StarLabelRow]
    version_stats: list[AppVersionStat]
    available_versions: list[str]


class ReviewItem(BaseModel):
    review_id: str
    score: int
    thumbs_up_count: int
    app_version: str
    at: str
    content_original: str
    content_cleaned: str
    label: SentimentLabel
    is_mismatch: bool


class GameReviewsResponse(BaseModel):
    game_slug: str
    name: str
    total: int
    page: int
    page_size: int
    total_pages: int
    items: list[ReviewItem]


class ClassMetricRow(BaseModel):
    label: SentimentLabel
    precision: float
    recall: float
    f1: float
    support: int


class ModelBenchmarkItem(BaseModel):
    key: str
    name: str
    family: str
    is_champion: bool
    f2_neg: float
    accuracy: float
    macro_f1: float
    weighted_f1: float
    recall_neg: float
    precision_neg: float
    cv_precision_neg: float | None
    meets_cv_floor: bool | None
    convergence_warning: bool
    note: str
    class_report: list[ClassMetricRow]


class BenchmarkSummaryResponse(BaseModel):
    test_size: int
    train_size: int
    random_state: int
    cv_precision_floor: float
    models: list[ModelBenchmarkItem]


class ResourceStatusItem(BaseModel):
    id: str
    name: str
    status: Literal["ok", "warning", "error"]
    detail: str
    path: str | None = None


class FunnelStep(BaseModel):
    step: int
    stage: str
    count: int
    delta: int
    note: str


class LabelingStep(BaseModel):
    step: int
    condition: str
    output_label: str
    rule: str


class LabelingExample(BaseModel):
    text: str
    label: str
    rule: str


class PipelineHealthResponse(BaseModel):
    overall_status: Literal["ok", "warning", "error"]
    loaded_models_count: int
    total_models: int
    models: list[ModelMetadata]
    resources: list[ResourceStatusItem]
    data_funnel: list[FunnelStep]
    split_summary: dict[str, int]
    labeling_steps: list[LabelingStep]
    labeling_examples: list[LabelingExample]


class ModelActionResponse(BaseModel):
    model_key: str
    loaded: bool
    size_mb: float
    message: str


class BriefInferenceItem(BaseModel):
    text: str
    label: str
    model_name: str
    source: str
    confidence: float | None = None


class BriefGenerateRequest(BaseModel):
    mode: Literal["game", "inference_session"]
    game_slug: str | None = None
    items: list[BriefInferenceItem] = Field(default_factory=list)


class BriefGenerateResponse(BaseModel):
    title: str
    filename: str
    markdown: str


class LiveQuickPick(BaseModel):
    app_id: str
    title: str
    tag: str


class LivePresetsResponse(BaseModel):
    quick_picks: list[LiveQuickPick]
    models: list[ModelMetadata]
    fallback_available: bool


class LiveGameSearchItem(BaseModel):
    app_id: str
    title: str
    developer: str
    icon: str
    score: float
    installs: str
    genre: str
    url: str
    in_dataset: bool
    matched_game_slug: str | None = None
    matched_game_name: str | None = None


class LiveSearchResponse(BaseModel):
    query: str
    items: list[LiveGameSearchItem]


class LiveAnalyzeRequest(BaseModel):
    app_id_or_url: str = ""
    count: int = Field(default=100, ge=10, le=200)
    sort: Literal["newest", "relevant"] = "newest"
    model_key: str = "logistic_regression"
    use_fallback: bool = False
    force_refresh: bool = False
