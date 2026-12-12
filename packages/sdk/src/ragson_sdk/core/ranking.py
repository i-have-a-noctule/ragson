from collections.abc import Iterable, Sequence

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.errors import ScoreContractViolationError

UNIT_INTERVAL_TOLERANCE = 1e-9


def relevance_order(chunk: RetrievedChunk) -> tuple[float, str]:
    return (-chunk.score, chunk.chunk_id)


def ranked_by_relevance(chunks: Iterable[RetrievedChunk]) -> tuple[RetrievedChunk, ...]:
    return tuple(sorted(chunks, key=relevance_order))


def unit_interval(value: float) -> float:
    return min(1.0, max(0.0, value))


def ensure_unit_interval_scores(chunks: Sequence[RetrievedChunk], *, component: str) -> None:
    for chunk in chunks:
        is_outside_unit_interval = not (
            -UNIT_INTERVAL_TOLERANCE <= chunk.score <= 1.0 + UNIT_INTERVAL_TOLERANCE
        )
        if is_outside_unit_interval:
            raise ScoreContractViolationError(
                component=component, chunk_id=chunk.chunk_id, score=chunk.score
            )
