from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.component import Component
from rag_sdk.selection.schemas import ContextSelectorName, SelectionRequest, SelectionResult
from rag_sdk.tracing.schemas import SpanRequest


class ContextSelector(Component):
    """Decides which passages may reach the answer. A selector only filters; it never reorders."""

    family: ClassVar[str] = "selection"
    name: ClassVar[ContextSelectorName]

    @final
    def select(self, request: SelectionRequest) -> SelectionResult:
        with self._tracing.span(SpanRequest(name=self.span_name(self.name))):
            kept = tuple(passage for passage in request.passages if self._keeps(passage))
        return SelectionResult(
            selector=self.name, kept=kept, dropped=len(request.passages) - len(kept)
        )

    @abstractmethod
    def _keeps(self, passage: RetrievedChunk) -> bool: ...
