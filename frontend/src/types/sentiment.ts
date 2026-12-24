export type SentimentLabel = "tích cực" | "tiêu cực" | "không liên quan";
export type ScoreType = "probability" | "svm_margin" | "guard";
export type ConsensusStatus = "unanimous" | "majority" | "split";
export type SemanticTone = "positive" | "negative" | "neutral" | "warning" | "info";

export interface TokenAttribution {
  token: string;
  impact: number;
  direction: SentimentLabel;
  raw_tfidf: number;
}

export interface StatAttribution {
  feature: string;
  label_vi: string;
  raw_value: number;
  impact: number;
  direction: SentimentLabel;
}

export interface PredictResponse {
  model_key: string;
  model_name: string;
  label: SentimentLabel;
  source: "model" | "guard";
  score_type: ScoreType;
  proba: Record<string, number> | null;
  decision_scores: Record<string, number> | null;
  cleaned_text: string;
  stat_features: Record<string, number>;
  attribution_supported: boolean;
  attribution_note: string | null;
  token_attributions: TokenAttribution[];
  stat_attributions: StatAttribution[];
  latency_ms: number;
}

export interface CompareModelResult {
  model_key: string;
  model_name: string;
  label: SentimentLabel;
  source: "model" | "guard";
  score_type: ScoreType;
  proba: Record<string, number> | null;
  decision_scores: Record<string, number> | null;
  confidence: number;
  latency_ms: number;
}

export interface ConsensusSummary {
  status: ConsensusStatus;
  majority_label: SentimentLabel;
  agree_count: number;
  total_models: number;
  label_counts: Record<string, number>;
}

export interface CompareResponse {
  text: string;
  cleaned_text: string;
  stat_features: Record<string, number>;
  consensus: ConsensusSummary;
  results: CompareModelResult[];
  total_latency_ms: number;
}

export interface BatchRowResult {
  index: number;
  text: string;
  cleaned_text: string;
  label: SentimentLabel;
  source: "model" | "guard";
  score_type: ScoreType;
  confidence: number;
  proba: Record<string, number> | null;
  decision_scores: Record<string, number> | null;
}

export interface BatchResponse {
  model_key: string;
  model_name: string;
  summary: {
    total: number;
    guard_count: number;
    counts: Record<string, number>;
    percentages: Record<string, number>;
  };
  results: BatchRowResult[];
  latency_ms: number;
}

export interface CsvPreviewResponse {
  filename: string;
  total_rows: number;
  columns: string[];
  suggested_text_column: string | null;
  sample_rows: Array<Record<string, string>>;
}

export interface PresetCase {
  id: string;
  title: string;
  category: string;
  text: string;
  expected_label: SentimentLabel;
  expected_source: "model" | "guard";
  note: string;
}

export interface ModelMetadata {
  key: string;
  name: string;
  file_name: string;
  size_mb: number;
  loaded: boolean;
  supports_proba: boolean;
  supports_attribution: boolean;
  is_heavy: boolean;
  is_champion: boolean;
}

export interface PresetsResponse {
  presets: PresetCase[];
  models: ModelMetadata[];
}

export interface StarLabelRow {
  score: number;
  total: number;
  positive: number;
  negative: number;
  irrelevant: number;
  positive_rate: number;
  negative_rate: number;
  irrelevant_rate: number;
}

export interface GameSummaryItem {
  game_slug: string;
  name: string;
  install: number;
  total_reviews: number;
  avg_score: number;
  positive_count: number;
  negative_count: number;
  irrelevant_count: number;
  positive_rate: number;
  negative_rate: number;
  irrelevant_rate: number;
  high_star_negative_count: number;
  low_star_positive_count: number;
  latest_review_at: string;
}

export interface GamesOverviewResponse {
  total_reviews: number;
  total_games: number;
  label_counts: Record<string, number>;
  label_rates: Record<string, number>;
  high_star_negative_count: number;
  high_star_negative_rate: number;
  low_star_positive_count: number;
  rating_mismatch_count: number;
  rating_mismatch_rate: number;
  star_matrix: StarLabelRow[];
  games: GameSummaryItem[];
  filtered_total: number;
}

export interface AppVersionStat {
  app_version: string;
  total_reviews: number;
  avg_score: number;
  positive_count: number;
  negative_count: number;
  irrelevant_count: number;
  negative_rate: number;
}

export interface GameDetailResponse {
  summary: GameSummaryItem;
  star_matrix: StarLabelRow[];
  version_stats: AppVersionStat[];
  available_versions: string[];
}

export interface ReviewItem {
  review_id: string;
  score: number;
  thumbs_up_count: number;
  app_version: string;
  at: string;
  content_original: string;
  content_cleaned: string;
  label: SentimentLabel;
  is_mismatch: boolean;
}

export interface GameReviewsResponse {
  game_slug: string;
  name: string;
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  items: ReviewItem[];
}

export interface ClassMetricRow {
  label: SentimentLabel;
  precision: number;
  recall: number;
  f1: number;
  support: number;
}

export interface ModelBenchmarkItem {
  key: string;
  name: string;
  family: string;
  is_champion: boolean;
  f2_neg: number;
  accuracy: number;
  macro_f1: number;
  weighted_f1: number;
  recall_neg: number;
  precision_neg: number;
  cv_precision_neg: number | null;
  meets_cv_floor: boolean | null;
  convergence_warning: boolean;
  note: string;
  class_report: ClassMetricRow[];
}

export interface BenchmarkSummaryResponse {
  test_size: number;
  train_size: number;
  random_state: number;
  cv_precision_floor: number;
  models: ModelBenchmarkItem[];
}

export interface ResourceStatusItem {
  id: string;
  name: string;
  status: "ok" | "warning" | "error";
  detail: string;
  path: string | null;
}

export interface FunnelStep {
  step: number;
  stage: string;
  count: number;
  delta: number;
  note: string;
}

export interface LabelingStep {
  step: number;
  condition: string;
  output_label: string;
  rule: string;
}

export interface LabelingExample {
  text: string;
  label: string;
  rule: string;
}

export interface PipelineHealthResponse {
  overall_status: "ok" | "warning" | "error";
  loaded_models_count: number;
  total_models: number;
  models: ModelMetadata[];
  resources: ResourceStatusItem[];
  data_funnel: FunnelStep[];
  split_summary: Record<string, number>;
  labeling_steps: LabelingStep[];
  labeling_examples: LabelingExample[];
}

export interface ModelActionResponse {
  model_key: string;
  loaded: boolean;
  size_mb: number;
  message: string;
}

export interface BriefGenerateResponse {
  title: string;
  filename: string;
  markdown: string;
}

export interface SessionHistoryItem {
  id: string;
  timestamp: string;
  text: string;
  label: SentimentLabel;
  model_key: string;
  model_name: string;
  source: "model" | "guard";
  confidence: number | null;
}

export interface LiveQuickPick {
  app_id: string;
  title: string;
  tag: string;
}

export interface LivePresetsResponse {
  quick_picks: LiveQuickPick[];
  models: ModelMetadata[];
  fallback_available: boolean;
}

export interface LiveGameSearchItem {
  app_id: string;
  title: string;
  developer: string;
  icon: string;
  score: number;
  installs: string;
  genre: string;
  url: string;
  in_dataset: boolean;
  matched_game_slug: string | null;
  matched_game_name: string | null;
}

export interface LiveSearchResponse {
  query: string;
  items: LiveGameSearchItem[];
}

export interface LiveGameMeta extends LiveGameSearchItem {
  is_fallback?: boolean;
  from_cache?: boolean;
}

export interface LiveReviewItem {
  review_id: string;
  score: number;
  thumbs_up_count: number;
  app_version: string;
  at: string;
  content_original: string;
  cleaned_text: string;
  label: SentimentLabel;
  source: "model" | "guard";
  score_type: ScoreType;
  confidence: number;
  proba: Record<string, number> | null;
  decision_scores: Record<string, number> | null;
  is_high_star_negative: boolean;
  is_low_star_positive: boolean;
  is_mismatch: boolean;
}

export interface LiveSummary {
  total: number;
  processed: number;
  avg_score: number;
  guard_count: number;
  counts: Record<string, number>;
  percentages: Record<string, number>;
  high_star_negative_count: number;
  high_star_negative_rate: number;
  low_star_positive_count: number;
  mismatch_count: number;
  mismatch_rate: number;
}

export interface LiveScanRecord {
  id: string;
  timestamp: string;
  meta: LiveGameMeta;
  model_key: string;
  model_name: string;
  sort: "newest" | "relevant";
  count: number;
  summary: LiveSummary;
  star_matrix: StarLabelRow[];
  items: LiveReviewItem[];
  total_latency_ms: number;
  from_cache: boolean;
  is_fallback: boolean;
}
