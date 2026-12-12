from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.conversion.schemas import ConversionRequest, ConversionResult, DocumentConverterName
from ragson_sdk.core.component import Component
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class DocumentConverter(Component):
    family: ClassVar[str] = "conversion"
    name: ClassVar[DocumentConverterName]

    @final
    def convert(self, request: ConversionRequest) -> ConversionResult:
        span = SpanRequest(
            name=self.span_name("convert"),
            metadata={
                "component": self.name,
                "file_name": request.document.file_name,
                "format": request.document.format,
            },
        )
        with self._tracing.span(span) as observation:
            conversion = self._convert(request)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "status": conversion.status,
                        "converter": conversion.converter,
                        "blocks": len(conversion.blocks),
                    }
                )
            )
            return conversion

    @abstractmethod
    def _convert(self, request: ConversionRequest) -> ConversionResult: ...
