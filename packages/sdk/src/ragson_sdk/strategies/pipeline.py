from typing import Literal

from ragson_sdk.core.schemas import FrozenModel

StageKind = Literal["retrieval", "fusion", "scoring", "model"]
ModelCallRole = Literal["once", "per_turn", "at_turn_cap"]


class ModelCallSpec(FrozenModel):
    role: ModelCallRole
    does: str
    repeats_parameter: str | None = None


class PipelineStageSpec(FrozenModel):
    id: str
    label: str
    kind: StageKind
    model_call: ModelCallSpec | None = None
    parameter_names: tuple[str, ...] = ()


PipelineColumns = tuple[tuple[PipelineStageSpec, ...], ...]

VECTOR = PipelineStageSpec(
    id="vector",
    label="Vector search",
    kind="retrieval",
    parameter_names=("rescore_quantized",),
)
# The lexical stores split words on spaces and punctuation, so a Chinese, Japanese or Thai
# question becomes one term that matches nothing.
BM25_WORD_SPLIT_LIMIT = (
    "BM25 splits words on spaces, so a language written without them gets the vector list only."
)
BM25 = PipelineStageSpec(
    id="bm25",
    label="BM25",
    kind="retrieval",
    parameter_names=(
        "lexical_text_weight",
        "lexical_heading_weight",
        "lexical_title_weight",
    ),
)
FUSION = PipelineStageSpec(
    id="fusion",
    label="Rank fusion",
    kind="fusion",
    parameter_names=("rank_fusion", "rank_fusion_smoothing_constant"),
)
SELECT = PipelineStageSpec(
    id="select",
    label="Select passages",
    kind="scoring",
    parameter_names=("minimum_passage_score", "passage_diversity"),
)
ANSWER = PipelineStageSpec(
    id="answer",
    label="Answer",
    kind="model",
    model_call=ModelCallSpec(
        role="once", does="Writes the answer from the top passages and cites them."
    ),
    parameter_names=(
        "context_delivery",
        "max_searches",
        "max_table_queries",
        "top_k",
        "answer_generator",
        "answer_temperature",
    ),
)


def with_parameters(stage: PipelineStageSpec, *parameter_names: str) -> PipelineStageSpec:
    return stage.model_copy(update={"parameter_names": parameter_names})


HYBRID_VECTOR = with_parameters(VECTOR, *VECTOR.parameter_names, "vector_candidate_count")
HYBRID_BM25 = with_parameters(BM25, *BM25.parameter_names, "lexical_candidate_count")
HYBRID_FUSION = with_parameters(
    FUSION, *FUSION.parameter_names, "semantic_fusion_weight", "lexical_fusion_weight"
)
