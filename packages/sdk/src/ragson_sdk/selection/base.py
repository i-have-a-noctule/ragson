from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.component import Component
from ragson_sdk.selection.schemas import ContextSelectorName, SelectionRequest, SelectionResult
from ragson_sdk.tracing.schemas import SpanRequest


class ContextSelector(Component):
    """Decides which passages may reach the answer. A selector only filters; it never reorders."""

    family: ClassVar[str] = "selection"
    name: ClassVar[ContextSelectorName]

    @final
    def select(self, request: SelectionRequest) -> SelectionResult:
        with self._tracing.span(SpanRequest(name=self.span_name(self.name))):
            kept = tuple(passage for passage in request.passages if self._keeps(passage))
        kept_chunk_ids = {passage.chunk_id for passage in kept}
        rejected = tuple(
            passage for passage in request.passages if passage.chunk_id not in kept_chunk_ids
        )
        return SelectionResult(
            selector=self.name, kept=kept, dropped=len(rejected), rejected=rejected
        )

    @abstractmethod
    def _keeps(self, passage: RetrievedChunk) -> bool: ...
