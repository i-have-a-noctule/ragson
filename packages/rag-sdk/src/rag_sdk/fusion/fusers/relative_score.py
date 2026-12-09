from collections.abc import Iterable, Sequence
from typing import ClassVar, override

from rag_sdk.chunks.building import ChunkIdentity, chunk_identity
from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.ranking import unit_interval
from rag_sdk.fusion.base import RankFusion
from rag_sdk.fusion.schemas import FusionRequest, RankFusionName

SCORE_OF_A_FLAT_LIST = 1.0


def _scaled_scores(ranked_list: Sequence[RetrievedChunk]) -> list[float]:
    scores = [chunk.score for chunk in ranked_list]
    lowest, highest = min(scores), max(scores)
    score_spread = highest - lowest
    if score_spread == 0:
        return [SCORE_OF_A_FLAT_LIST] * len(scores)
    return [(score - lowest) / score_spread for score in scores]


def _weighted_mean(weighted_score_sum: float, total_weight: float) -> float:
    if total_weight == 0:
        return 0.0
    return unit_interval(weighted_score_sum / total_weight)


class RelativeScoreFusion(RankFusion):
    """Scales each list's scores to [0, 1] by its min and max, then takes their weighted mean."""

    name: ClassVar[RankFusionName] = RankFusionName.RELATIVE_SCORE

    @override
    def _fuse(self, request: FusionRequest) -> Iterable[RetrievedChunk]:
        weighted_lists = [
            (ranked_list, list_weight)
            for ranked_list, list_weight in zip(
                request.ranked_lists, request.list_weights(), strict=True
            )
            if ranked_list
        ]
        summed_scores: dict[ChunkIdentity, float] = {}
        chunks_by_identity: dict[ChunkIdentity, RetrievedChunk] = {}
        total_weight = 0.0
        for ranked_list, list_weight in weighted_lists:
            total_weight += list_weight
            for chunk, scaled_score in zip(ranked_list, _scaled_scores(ranked_list), strict=True):
                identity = chunk_identity(chunk)
                summed_scores[identity] = (
                    summed_scores.get(identity, 0.0) + list_weight * scaled_score
                )
                chunks_by_identity.setdefault(identity, chunk)
        return (
            chunk.model_copy(
                update={"score": _weighted_mean(summed_scores[identity], total_weight)}
            )
            for identity, chunk in chunks_by_identity.items()
        )
