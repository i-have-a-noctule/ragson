from collections.abc import Sequence

from rag_sdk.chunks.building import ChunkIdentity, chunk_identity
from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.ranking import ranked_by_relevance, unit_interval

FIRST_RANK = 1


def fuse_by_reciprocal_rank(
    ranked_lists: Sequence[Sequence[RetrievedChunk]], smoothing_constant: int
) -> tuple[RetrievedChunk, ...]:
    if not ranked_lists:
        return ()
    maximum_fused_score = len(ranked_lists) / (smoothing_constant + FIRST_RANK)
    fused_scores: dict[ChunkIdentity, float] = {}
    chunks_by_identity: dict[ChunkIdentity, RetrievedChunk] = {}
    for ranked_list in ranked_lists:
        for rank, chunk in enumerate(ranked_list, start=FIRST_RANK):
            identity = chunk_identity(chunk)
            reciprocal_rank = 1.0 / (smoothing_constant + rank)
            fused_scores[identity] = fused_scores.get(identity, 0.0) + reciprocal_rank
            chunks_by_identity.setdefault(identity, chunk)
    return ranked_by_relevance(
        chunk.model_copy(
            update={"score": unit_interval(fused_scores[identity] / maximum_fused_score)}
        )
        for identity, chunk in chunks_by_identity.items()
    )
