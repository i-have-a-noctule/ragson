from abc import abstractmethod
from typing import ClassVar, final

from ragson_sdk.conversion.schemas import ConversionRequest, ConversionResult, DocumentConverterName
from ragson_sdk.core.component import Component
from ragson_sdk.tracing.payloads import observation_usage
from ragson_sdk.tracing.schemas import ObservationUpdate, SpanRequest


class DocumentConverter(Component):
    family: ClassVar[str] = "conversion"
    name: ClassVar[DocumentConverterName]

    @final
    async def convert(self, request: ConversionRequest) -> ConversionResult:
        span = SpanRequest(
            name=self.span_name("convert"),
            metadata={
                "component": self.name,
                "file_name": request.document.file_name,
                "format": request.document.format,
            },
        )
        with self._tracing.span(span) as observation:
            conversion = await self._convert(request)
            observation.update(
                ObservationUpdate(
                    metadata={
                        "status": conversion.status,
                        "converter": conversion.converter,
                        "blocks": len(conversion.blocks),
                        "pages": conversion.pages,
                    },
                    usage=observation_usage(conversion.usage),
                )
            )
            return conversion

    @abstractmethod
    async def _convert(self, request: ConversionRequest) -> ConversionResult: ...


class RemoteDocumentConverter(DocumentConverter):
    """A converter that calls a server of its own or of a vendor."""

    @abstractmethod
    async def check(self) -> None:
        """Proves the address and the key with a call that reads no document and costs nothing."""
