from collections.abc import Mapping
from enum import StrEnum
from pathlib import Path
from typing import Literal

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel, ModelUsage

MAXIMUM_HEADING_LEVEL = 6


class DocumentFormat(StrEnum):
    PDF = "pdf"
    DOC = "doc"
    DOCX = "docx"
    ODT = "odt"
    RTF = "rtf"
    EPUB = "epub"
    PPT = "ppt"
    PPTX = "pptx"
    ODP = "odp"
    XLS = "xls"
    XLSX = "xlsx"
    ODS = "ods"
    CSV = "csv"
    HTML = "html"
    MARKDOWN = "markdown"
    TEXT = "text"
    IMAGE = "image"


class FormatFamily(StrEnum):
    PROSE = "prose"
    TABULAR = "tabular"


class DocumentConverterName(StrEnum):
    ROUTING = "routing"
    ANYDOC = "anydoc"
    MARKDOWNIFY = "markdownify"
    PASSTHROUGH = "passthrough"
    IMAGE_NOTICE = "image_notice"
    DOCLING = "docling"
    VISION = "vision"
    MISTRAL_OCR = "mistral_ocr"
    LLAMAPARSE = "llamaparse"
    AZURE_DOCUMENT_INTELLIGENCE = "azure_document_intelligence"


class SourceDocument(FrozenModel):
    file_name: str = Field(min_length=1)
    path: Path
    format: DocumentFormat
    sha256: str = Field(min_length=1)
    size_bytes: int = Field(ge=0)


BlockKind = Literal["heading", "paragraph", "list", "table", "code", "quote", "rule"]


class TableData(FrozenModel):
    header: tuple[str, ...]
    rows: tuple[tuple[str, ...], ...]


class DocumentBlock(FrozenModel):
    kind: BlockKind
    text: str
    level: int | None = Field(default=None, ge=1, le=MAXIMUM_HEADING_LEVEL)
    ordered: bool = False
    items: tuple[str, ...] = ()
    table: TableData | None = None


class ConversionStatus(StrEnum):
    CONVERTED = "converted"
    SKIPPED = "skipped"
    FAILED = "failed"


class ConversionLimitation(StrEnum):
    IMAGE_TEXT_EXTRACTION_UNSUPPORTED = "image_text_extraction_unsupported"
    SCANNED_PDF_NEEDS_OCR = "scanned_pdf_needs_ocr"
    NO_TEXT_FOUND = "no_text_found"
    IMAGE_TYPE_UNSUPPORTED = "image_type_unsupported"


LIMITATION_MESSAGES: Mapping[ConversionLimitation, str] = {
    ConversionLimitation.IMAGE_TEXT_EXTRACTION_UNSUPPORTED: (
        "The text layer parser does not read images. Choose a parser with OCR, such as Docling "
        "or a vision model."
    ),
    ConversionLimitation.SCANNED_PDF_NEEDS_OCR: (
        "This PDF has no text layer (scanned). Choose a parser with OCR, such as Docling or a "
        "vision model."
    ),
    ConversionLimitation.NO_TEXT_FOUND: "The parser found no text in this file.",
    ConversionLimitation.IMAGE_TYPE_UNSUPPORTED: (
        "A vision model reads PNG, JPEG and WebP images. Convert this image first."
    ),
}


class ConversionRequest(FrozenModel):
    document: SourceDocument


class ConversionResult(FrozenModel):
    document: SourceDocument
    status: ConversionStatus
    converter: DocumentConverterName
    title: str | None = None
    blocks: tuple[DocumentBlock, ...] = ()
    markdown: str = ""
    limitation: ConversionLimitation | None = None
    error: str | None = None
    pages: int | None = None
    usage: ModelUsage = ModelUsage()
