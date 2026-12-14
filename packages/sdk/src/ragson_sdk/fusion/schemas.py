from enum import StrEnum
from typing import Annotated, Self

from pydantic import Field, FiniteFloat, model_validator

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import FrozenModel

DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT = 60
DEFAULT_FUSION_WEIGHT = 1.0
MAXIMUM_FUSION_WEIGHT = 10.0


class RankFusionName(StrEnum):
    RECIPROCAL_RANK = "reciprocal_rank_fusion"
    RELATIVE_SCORE = "relative_score_fusion"


class RankFusionConfig(FrozenModel):
    method: RankFusionName = RankFusionName.RECIPROCAL_RANK
    smoothing_constant: int = Field(default=DEFAULT_RANK_FUSION_SMOOTHING_CONSTANT, gt=0)


class FusionRequest(FrozenModel):
    ranked_lists: tuple[tuple[RetrievedChunk, ...], ...]
    weights: tuple[Annotated[FiniteFloat, Field(ge=0)], ...] | None = None

    @model_validator(mode="after")
    def weights_match_lists(self) -> Self:
        if self.weights is None:
            return self
        if len(self.weights) != len(self.ranked_lists):
            raise ValueError("weights must give one weight per ranked list")
        if self.ranked_lists and sum(self.weights) == 0:
            raise ValueError("at least one ranked list must have a weight above 0")
        return self

    def list_weights(self) -> tuple[float, ...]:
        if self.weights is None:
            return (DEFAULT_FUSION_WEIGHT,) * len(self.ranked_lists)
        return self.weights


class FusionResult(FrozenModel):
    chunks: tuple[RetrievedChunk, ...]
