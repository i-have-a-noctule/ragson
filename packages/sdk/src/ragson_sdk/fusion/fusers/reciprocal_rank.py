from collections.abc import Iterable, Sequence
from typing import ClassVar, override

from ragson_sdk.chunks.building import ChunkIdentity, chunk_identity
from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.ranking import unit_interval
from ragson_sdk.fusion.base import RankFusion
from ragson_sdk.fusion.schemas import FusionRequest, RankFusionName

FIRST_RANK = 1


def _score_of_a_chunk_first_in_every_list(
    list_weights: Sequence[float], smoothing_constant: int
) -> float:
    # Adds in list order, as the fused scores do: sum() compensates float error and can end
    # one ulp away, so a passage first in every list would miss a score of exactly 1.
    score = 0.0
    for list_weight in list_weights:
        score += list_weight / (smoothing_constant + FIRST_RANK)
    return score


def _relative_to(fused_score: float, maximum_fused_score: float) -> float:
    if maximum_fused_score == 0:
        return 0.0
    return unit_interval(fused_score / maximum_fused_score)


class ReciprocalRankFusion(RankFusion):
    name: ClassVar[RankFusionName] = RankFusionName.RECIPROCAL_RANK

    @property
    @override
    def smoothing_constant(self) -> int:
        return self._config.smoothing_constant

    @override
    def _fuse(self, request: FusionRequest) -> Iterable[RetrievedChunk]:
        smoothing_constant = self._config.smoothing_constant
        list_weights = request.list_weights()
        maximum_fused_score = _score_of_a_chunk_first_in_every_list(
            list_weights, smoothing_constant
        )
        fused_scores: dict[ChunkIdentity, float] = {}
        chunks_by_identity: dict[ChunkIdentity, RetrievedChunk] = {}
        weighted_lists = [
            (ranked_list, list_weight)
            for ranked_list, list_weight in zip(request.ranked_lists, list_weights, strict=True)
            if list_weight > 0
        ]
        for ranked_list, list_weight in weighted_lists:
            for rank, chunk in enumerate(ranked_list, start=FIRST_RANK):
                identity = chunk_identity(chunk)
                reciprocal_rank = list_weight / (smoothing_constant + rank)
                fused_scores[identity] = fused_scores.get(identity, 0.0) + reciprocal_rank
                chunks_by_identity.setdefault(identity, chunk)
        return (
            chunk.model_copy(
                update={"score": _relative_to(fused_scores[identity], maximum_fused_score)}
            )
            for identity, chunk in chunks_by_identity.items()
        )
