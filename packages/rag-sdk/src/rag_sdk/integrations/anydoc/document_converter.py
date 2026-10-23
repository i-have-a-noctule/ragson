# pyright: reportMissingTypeStubs=false, reportUnknownMemberType=false
from collections.abc import Mapping

import anydoc
from typing_extensions import override

from rag_sdk.conversion.base import DocumentConverter
from rag_sdk.conversion.markdown_blocks import blocks_from_markdown, first_heading_title
from rag_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionRequest,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
    DocumentFormat,
    SourceDocument,
)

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
    def _convert(self, request: ConversionRequest) -> ConversionResult:
        document = request.document
        try:
            markdown = anydoc.to_markdown_bytes(
                document.path.read_bytes(),
                SIGNATURELESS_FORMATS.get(document.format),
                ocr=OFFLINE_OCR_POLICY,
            )
        except anydoc.NeedsOcrError:
            return ConversionResult(
                document=document,
                status=ConversionStatus.SKIPPED,
                converter=self.name,
                limitation=ConversionLimitation.SCANNED_PDF_NEEDS_OCR,
            )
        except anydoc.EncryptedError:
            return self._failed(document, ENCRYPTED_FILE_ERROR)
        except anydoc.ConvertError as error:
            return self._failed(document, str(error))
        blocks = blocks_from_markdown(markdown)
        return ConversionResult(
            document=document,
            status=ConversionStatus.CONVERTED,
            converter=self.name,
            title=first_heading_title(blocks),
            blocks=blocks,
            markdown=markdown,
        )

    def _failed(self, document: SourceDocument, error: str) -> ConversionResult:
        return ConversionResult(
            document=document, status=ConversionStatus.FAILED, converter=self.name, error=error
        )
