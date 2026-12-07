from enum import StrEnum

from pydantic import Field

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.schemas import FrozenModel

DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT = 60


class RankFusionName(StrEnum):
    RECIPROCAL_RANK = "reciprocal_rank_fusion"
    RELATIVE_SCORE = "relative_score_fusion"


class RankFusionConfig(FrozenModel):
    method: RankFusionName = RankFusionName.RECIPROCAL_RANK
    smoothing_constant: int = Field(default=DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT, gt=0)


class FusionRequest(FrozenModel):
    ranked_lists: tuple[tuple[RetrievedChunk, ...], ...]


class FusionResult(FrozenModel):
    chunks: tuple[RetrievedChunk, ...]
