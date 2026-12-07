from abc import abstractmethod
from typing import ClassVar, final

from rag_sdk.authoring.schemas import TableAuthoringRequest, TableAuthoringResult, TabularStrategy
from rag_sdk.core.component import Component
from rag_sdk.tracing.schemas import SpanRequest


class TableAuthor(Component):
    """Turns the tables of tabular documents into stored tables and concepts."""

    family: ClassVar[str] = "authoring"
    name: ClassVar[TabularStrategy]
    extracts_tables: ClassVar[bool] = True

    @final
    def author(self, request: TableAuthoringRequest) -> TableAuthoringResult:
        with self._tracing.span(SpanRequest(name=self.span_name(self.name))):
            return self._author(request)

    @abstractmethod
    def _author(self, request: TableAuthoringRequest) -> TableAuthoringResult: ...
