from enum import StrEnum
from typing import Annotated, Final, Literal

from pydantic import Field, StringConstraints

from ragson_sdk.core.schemas import FrozenModel, LatencyComponent, ModelUsage, Score
from ragson_sdk.strategies.schemas import RAGResult, StrategyName

GateName = Literal["unsupported_figures", "hallucination_detector", "retrieval_answer_mismatch"]
GateStatus = Literal["passed", "failed", "not_evaluated"]

ReferenceFreeMetric = Literal[
    "unsupported_figure_count",
    "hallucinated_character_fraction",
    "sentence_support",
    "citations_outside_context_count",
    "question_context_similarity",
    "over_refusal",
    "cross_strategy_agreement",
    "tool_call_count",
    "duplicate_search_count",
    "evidence_path_score",
    "context_faithfulness",
    "question_relevance",
]
ReferenceMetric = Literal[
    "correctness_probability",
    "answer_completeness",
    "token_recall",
    "source_recall",
    "mean_reciprocal_rank",
    "normalized_discounted_cumulative_gain",
    "rouge_l_f1",
    "hit_rate_at_k",
    "precision_at_k",
]
CostMetric = Literal["latency_ms", "total_tokens", "cost_usd"]
CUSTOM_METRIC_PREFIX: Final = "custom:"
EvaluatorId = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
CustomMetricKey = Annotated[str, StringConstraints(pattern=r"^custom:[A-Za-z0-9_-]{1,64}$")]
ScorecardMetric = (
    ReferenceFreeMetric | ReferenceMetric | CostMetric | Literal["gate_pass_rate"] | CustomMetricKey
)


MetricName = ReferenceFreeMetric | ReferenceMetric


class HallucinationDetectorName(StrEnum):
    LETTUCEDETECT = "lettucedetect"


class AnswerJudgeName(StrEnum):
    DECISION = "decision"


JudgeCriterion = Literal[
    "correctness_probability",
    "answer_completeness",
    "context_faithfulness",
    "question_relevance",
]


class JudgePrompt(FrozenModel):
    criterion: JudgeCriterion
    instructions: str = Field(min_length=1)
    pass_criterion: str = Field(min_length=1)
    fail_criterion: str = Field(min_length=1)


class EvaluationCase(FrozenModel):
    case_id: str = Field(min_length=1)
    question: str = Field(min_length=1)
    expected_answer: str = Field(min_length=1)
    expected_source_paths: tuple[str, ...] = ()
    category: str | None = None


class FlaggedSpan(FrozenModel):
    text: str
    start: int
    end: int
    confidence: float


class GateResult(FrozenModel):
    name: GateName
    status: GateStatus
    detail: str = ""


class HallucinationDetectionRequest(FrozenModel):
    question: str
    context_texts: tuple[str, ...]
    answer: str


class HallucinationDetectionResult(FrozenModel):
    detector: HallucinationDetectorName
    flagged_spans: tuple[FlaggedSpan, ...]
    hallucinated_character_fraction: Score


class AnswerJudgmentRequest(FrozenModel):
    question: str
    answer: str
    context_texts: tuple[str, ...]
    expected_answer: str | None = None
    prompts: tuple[JudgePrompt, ...] = ()


class AnswerJudgment(FrozenModel):
    judge: AnswerJudgeName
    prompt_version: str
    probabilities: dict[JudgeCriterion, Score]
    usage: ModelUsage = ModelUsage()


class JudgeIdentity(FrozenModel):
    model_name: str
    prompt_version: str


class JudgeOutcome(FrozenModel):
    judgment: AnswerJudgment | None = None
    error: str | None = None


class ContextSimilarity(FrozenModel):
    value: Score
    usage: ModelUsage = ModelUsage()


class EvaluationEvidence(FrozenModel):
    result: RAGResult
    case: EvaluationCase | None = None
    answer_prose: str
    answer_is_refusal: bool
    unsupported_figures: tuple[str, ...]
    hallucination: HallucinationDetectionResult | None = None
    context_similarity: float | None = None
    judgment: AnswerJudgment | None = None
    judgment_error: str | None = None


class MetricReading(FrozenModel):
    value: float | None = None
    reason: str | None = None


class MetricValue(FrozenModel):
    metric: MetricName
    value: float | None
    reason: str | None = None
    applicable: bool = True
    error: str | None = None


class EvaluationThresholds(FrozenModel):
    maximum_hallucinated_fraction: float
    minimum_context_similarity: float
    over_refusal_context_similarity: float


class ScoringSwitches(FrozenModel):
    """The scoring that costs model calls; a switch that is off skips its calls."""

    judge: bool = True
    context_similarity: bool = True
    hallucination_check: bool = True


class AnswerEvaluationRequest(FrozenModel):
    result: RAGResult
    case: EvaluationCase | None = None
    scoring: ScoringSwitches = ScoringSwitches()
    judge_prompts: tuple[JudgePrompt, ...] = ()


class AnswerEvaluation(FrozenModel):
    passed: bool
    gates: tuple[GateResult, ...]
    unsupported_figures: tuple[str, ...] = ()
    flagged_spans: tuple[FlaggedSpan, ...] = ()
    reference_free_metrics: dict[ReferenceFreeMetric, float | None] = Field(
        default_factory=dict[ReferenceFreeMetric, float | None]
    )
    reference_metrics: dict[ReferenceMetric, float | None] = Field(
        default_factory=dict[ReferenceMetric, float | None]
    )
    evaluation_errors: tuple[str, ...] = ()
    metric_errors: dict[MetricName, str] = Field(default_factory=dict[MetricName, str])
    metric_reasons: dict[MetricName, str] = Field(default_factory=dict[MetricName, str])
    judge_usage: ModelUsage | None = None
    judge_model: str | None = None
    judge_prompt_version: str | None = None
    context_similarity_usage: ModelUsage | None = None
    custom_metrics: dict[CustomMetricKey, float | None] = Field(
        default_factory=dict[CustomMetricKey, float | None]
    )
    custom_metric_reasons: dict[CustomMetricKey, str] = Field(
        default_factory=dict[CustomMetricKey, str]
    )
    custom_metric_errors: dict[CustomMetricKey, str] = Field(
        default_factory=dict[CustomMetricKey, str]
    )
    custom_usage: ModelUsage | None = None


class MetricSummary(FrozenModel):
    mean: float
    confidence_interval_low: float
    confidence_interval_high: float
    sample_count: int
    percentile_50: float | None = None
    percentile_90: float | None = None
    percentile_99: float | None = None
    total_count: int | None = None


LatencyStage = LatencyComponent | Literal["unattributed"]


class StrategyScorecard(FrozenModel):
    contender_id: str
    strategy: StrategyName
    index_id: str
    metrics: dict[ScorecardMetric, MetricSummary]
    difference_from_baseline: dict[ScorecardMetric, MetricSummary] = Field(
        default_factory=dict[ScorecardMetric, MetricSummary]
    )
    stage_latency: dict[LatencyStage, MetricSummary] = Field(
        default_factory=dict[LatencyStage, MetricSummary]
    )
    by_category: dict[str, dict[ScorecardMetric, MetricSummary]] = Field(
        default_factory=dict[str, dict[ScorecardMetric, MetricSummary]]
    )
    fallback_runs: int = 0
    # True when a plan covers tokens of this contender, so its cost is their API price.
    cost_is_estimated: bool = False


class GateCalibration(FrozenModel):
    gate: GateName
    failed_and_incorrect: int
    failed_but_correct: int
    passed_but_incorrect: int
    passed_and_correct: int


class SignalCalibration(FrozenModel):
    metric: ReferenceFreeMetric
    area_under_roc_curve: float
    best_threshold: float
    sample_count: int


class CalibrationReport(FrozenModel):
    correctness_threshold: float
    labeled_answer_count: int
    gates: tuple[GateCalibration, ...]
    signals: tuple[SignalCalibration, ...]


class ScoredAnswer(FrozenModel):
    case_id: str
    contender_id: str
    strategy: StrategyName
    index_id: str
    # None for an answer that could not be evaluated: it still counts in latency and cost.
    evaluation: AnswerEvaluation | None
    latency_ms: float
    total_tokens: int
    cost_usd: float | None = None
    cost_is_estimated: bool = False
    latency_breakdown: dict[LatencyComponent, float] = Field(
        default_factory=dict[LatencyComponent, float]
    )
    category: str | None = None
    used_fallback: bool = False


class EvaluatorVariables(FrozenModel):
    question: str
    answer: str
    cited_answer: str
    passages: str
    expected_answer: str | None = None
    category: str | None = None
    expected_sources: str | None = None


class CustomEvaluatorName(StrEnum):
    DECISION = "decision"


class CustomEvaluatorDefinition(FrozenModel):
    evaluator_id: EvaluatorId
    name: str = Field(min_length=1)
    instruction: str = Field(min_length=1)
    pass_criterion: str = Field(min_length=1)
    fail_criterion: str = Field(min_length=1)

    @property
    def metric_key(self) -> str:
        return f"{CUSTOM_METRIC_PREFIX}{self.evaluator_id}"


class CustomEvaluationRequest(FrozenModel):
    evaluator: CustomEvaluatorDefinition
    variables: EvaluatorVariables


class CustomEvaluationResult(FrozenModel):
    evaluator_id: str
    score: Score | None
    reason: str
    usage: ModelUsage | None = None


class BuiltInEvaluator(FrozenModel):
    evaluator_id: str
    name: str
    description: str
    instruction: str
    pass_criterion: str
    fail_criterion: str

    def as_definition(self) -> CustomEvaluatorDefinition:
        return CustomEvaluatorDefinition(
            evaluator_id=self.evaluator_id,
            name=self.name,
            instruction=self.instruction,
            pass_criterion=self.pass_criterion,
            fail_criterion=self.fail_criterion,
        )


class EvaluatorSample(FrozenModel):
    sample_id: str
    label: str
    variables: EvaluatorVariables
