from collections.abc import Iterable, Sequence

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.errors import ScoreContractViolationError

UNIT_INTERVAL_TOLERANCE = 1e-9


def ranked_by_relevance(chunks: Iterable[RetrievedChunk]) -> tuple[RetrievedChunk, ...]:
    """A tie keeps the order it came in, so it never falls back to the order of file paths."""
    return tuple(sorted(chunks, key=lambda chunk: -chunk.score))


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
