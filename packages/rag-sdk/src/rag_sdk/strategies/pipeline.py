from typing import Literal

from rag_sdk.core.schemas import FrozenModel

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

VECTOR = PipelineStageSpec(id="vector", label="Vector search", kind="retrieval")
BM25 = PipelineStageSpec(
    id="bm25",
    label="BM25",
    kind="retrieval",
    parameter_names=(
        "lexical_scorer",
        "bm25_term_frequency_saturation",
        "bm25_length_normalization",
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
    parameter_names=("minimum_passage_score",),
)
ANSWER = PipelineStageSpec(
    id="answer",
    label="Answer",
    kind="model",
    model_call=ModelCallSpec(
        role="once", does="Writes the answer from the top passages and cites them."
    ),
    parameter_names=("top_k", "answer_generator"),
)


def with_parameters(stage: PipelineStageSpec, *parameter_names: str) -> PipelineStageSpec:
    return stage.model_copy(update={"parameter_names": parameter_names})
