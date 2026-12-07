from collections.abc import Iterable
from typing import ClassVar, override

from rag_sdk.chunks.building import ChunkIdentity, chunk_identity
from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.ranking import unit_interval
from rag_sdk.fusion.base import RankFusion
from rag_sdk.fusion.schemas import FusionRequest, RankFusionName

FIRST_RANK = 1


class ReciprocalRankFusion(RankFusion):
    name: ClassVar[RankFusionName] = RankFusionName.RECIPROCAL_RANK

    @property
    @override
    def smoothing_constant(self) -> int:
        return self._config.smoothing_constant

    @override
    def _fuse(self, request: FusionRequest) -> Iterable[RetrievedChunk]:
        smoothing_constant = self._config.smoothing_constant
        maximum_fused_score = len(request.ranked_lists) / (smoothing_constant + FIRST_RANK)
        fused_scores: dict[ChunkIdentity, float] = {}
        chunks_by_identity: dict[ChunkIdentity, RetrievedChunk] = {}
        for ranked_list in request.ranked_lists:
            for rank, chunk in enumerate(ranked_list, start=FIRST_RANK):
                identity = chunk_identity(chunk)
                reciprocal_rank = 1.0 / (smoothing_constant + rank)
                fused_scores[identity] = fused_scores.get(identity, 0.0) + reciprocal_rank
                chunks_by_identity.setdefault(identity, chunk)
        return (
            chunk.model_copy(
                update={"score": unit_interval(fused_scores[identity] / maximum_fused_score)}
            )
            for identity, chunk in chunks_by_identity.items()
        )
