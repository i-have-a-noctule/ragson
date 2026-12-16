from typing import override

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.results import skipped_conversion
from ragson_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
)


class ImageNoticeConverter(DocumentConverter):
    name = DocumentConverterName.IMAGE_NOTICE

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        return skipped_conversion(
            request.document,
            self.name,
            ConversionLimitation.IMAGE_TEXT_EXTRACTION_UNSUPPORTED,
        )
