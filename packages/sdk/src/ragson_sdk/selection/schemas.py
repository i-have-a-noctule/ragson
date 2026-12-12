from enum import StrEnum

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.schemas import FrozenModel, Score


class ContextSelectorName(StrEnum):
    JUDGED_RELEVANCE = "judged_relevance"
    MINIMUM_SCORE = "minimum_score"


class SelectionRequest(FrozenModel):
    passages: tuple[RetrievedChunk, ...]


class SelectionResult(FrozenModel):
    selector: ContextSelectorName
    kept: tuple[RetrievedChunk, ...]
    dropped: int
    rejected: tuple[RetrievedChunk, ...] = ()


class ParentExpansion(FrozenModel):
    passages: tuple[RetrievedChunk, ...]
    # Matched chunks that the parent of a kept passage already covers.
    same_parent: tuple[RetrievedChunk, ...]


class MinimumScoreConfig(FrozenModel):
    minimum_score: Score
