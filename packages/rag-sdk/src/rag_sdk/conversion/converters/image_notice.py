from typing_extensions import override

from rag_sdk.conversion.base import DocumentConverter
from rag_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionRequest,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
)


class ImageNoticeConverter(DocumentConverter):
    name = DocumentConverterName.IMAGE_NOTICE

    @override
    def _convert(self, request: ConversionRequest) -> ConversionResult:
        return ConversionResult(
            document=request.document,
            status=ConversionStatus.SKIPPED,
            converter=self.name,
            limitation=ConversionLimitation.IMAGE_TEXT_EXTRACTION_UNSUPPORTED,
        )
