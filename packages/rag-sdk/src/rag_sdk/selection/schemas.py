from enum import StrEnum

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.schemas import FrozenModel


class ContextSelectorName(StrEnum):
    JUDGED_RELEVANCE = "judged_relevance"


class SelectionRequest(FrozenModel):
    passages: tuple[RetrievedChunk, ...]


class SelectionResult(FrozenModel):
    selector: ContextSelectorName
    kept: tuple[RetrievedChunk, ...]
    dropped: int
