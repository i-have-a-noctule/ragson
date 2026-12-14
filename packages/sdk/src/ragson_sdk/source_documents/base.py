from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.core.component import Component
from ragson_sdk.source_documents.schemas import (
    SourceDocumentReaderName,
    SourceDocumentRequest,
    SourceDocumentResult,
)
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class SourceDocumentReader(Component):
    family: ClassVar[str] = "source_documents"
    name: ClassVar[SourceDocumentReaderName]

    @final
    def read(self, request: SourceDocumentRequest) -> SourceDocumentResult:
        span = SpanRequest(
            name=self.span_name("read"),
            metadata={"component": self.name, "asset_path": request.asset_path},
        )
        with self._tracing.span(span) as observation:
            document = self._read(request)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "knowledge_base_id": document.knowledge_base_id,
                        "characters": len(document.markdown),
                    }
                )
            )
            return document

    @abstractmethod
    def _read(self, request: SourceDocumentRequest) -> SourceDocumentResult: ...
