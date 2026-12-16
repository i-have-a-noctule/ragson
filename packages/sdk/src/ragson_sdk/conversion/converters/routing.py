from collections.abc import Mapping
from typing import override

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
    DocumentFormat,
)
from ragson_sdk.tracing.base import TracingRuntime


class RoutingDocumentConverter(DocumentConverter):
    name = DocumentConverterName.ROUTING

    def __init__(
        self,
        *,
        converters_by_format: Mapping[DocumentFormat, DocumentConverter],
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._converters_by_format = dict(converters_by_format)

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        converter = self._converters_by_format.get(request.document.format)
        if converter is None:
            raise UnsupportedDocumentFormatError(file_name=request.document.file_name)
        return await converter.convert(request)
