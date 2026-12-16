# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
from collections.abc import Mapping
from typing import override

import anydoc

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.results import (
    converted_from_markdown,
    failed_conversion,
    skipped_conversion,
)
from ragson_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionRequest,
    ConversionResult,
    DocumentConverterName,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking

ANYDOC_FORMATS: frozenset[DocumentFormat] = frozenset(
    {
        DocumentFormat.PDF,
        DocumentFormat.DOC,
        DocumentFormat.DOCX,
        DocumentFormat.ODT,
        DocumentFormat.RTF,
        DocumentFormat.EPUB,
        DocumentFormat.PPT,
        DocumentFormat.PPTX,
        DocumentFormat.ODP,
        DocumentFormat.XLS,
        DocumentFormat.XLSX,
        DocumentFormat.ODS,
        DocumentFormat.CSV,
    }
)
SIGNATURELESS_FORMATS: Mapping[DocumentFormat, anydoc.Format] = {DocumentFormat.CSV: "csv"}
ENCRYPTED_FILE_ERROR = "file is encrypted"
OFFLINE_OCR_POLICY = "reject"


class AnydocDocumentConverter(DocumentConverter):
    name = DocumentConverterName.ANYDOC

    @override
    async def _convert(self, request: ConversionRequest) -> ConversionResult:
        return await run_blocking(BlockingPool.LONG_JOB, self._read, request.document)

    def _read(self, document: SourceDocument) -> ConversionResult:
        try:
            markdown = anydoc.to_markdown_bytes(
                document.path.read_bytes(),
                SIGNATURELESS_FORMATS.get(document.format),
                ocr=OFFLINE_OCR_POLICY,
            )
        except anydoc.NeedsOcrError:
            return skipped_conversion(
                document, self.name, ConversionLimitation.SCANNED_PDF_NEEDS_OCR
            )
        except anydoc.EncryptedError:
            return failed_conversion(document, self.name, ENCRYPTED_FILE_ERROR)
        except anydoc.ConvertError as error:
            return failed_conversion(document, self.name, str(error))
        return converted_from_markdown(document, self.name, markdown)
