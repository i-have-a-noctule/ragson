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


class RelativeScoreFusion(RankFusion):
    """Scales each list's scores to [0, 1] by its min and max, then averages them per passage."""

    name: ClassVar[RankFusionName] = RankFusionName.RELATIVE_SCORE

    @override
    def _fuse(self, request: FusionRequest) -> Iterable[RetrievedChunk]:
        summed_scores: dict[ChunkIdentity, float] = {}
        chunks_by_identity: dict[ChunkIdentity, RetrievedChunk] = {}
        for ranked_list in request.ranked_lists:
            if not ranked_list:
                continue
            for chunk, scaled_score in zip(ranked_list, _scaled_scores(ranked_list), strict=True):
                identity = chunk_identity(chunk)
                summed_scores[identity] = summed_scores.get(identity, 0.0) + scaled_score
                chunks_by_identity.setdefault(identity, chunk)
        list_count = sum(1 for ranked_list in request.ranked_lists if ranked_list)
        return (
            chunk.model_copy(update={"score": unit_interval(summed_scores[identity] / list_count)})
            for identity, chunk in chunks_by_identity.items()
        )
