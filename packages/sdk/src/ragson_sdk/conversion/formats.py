from collections.abc import Mapping
from pathlib import PurePath

from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.schemas import DocumentFormat, FormatFamily

EXTENSION_FORMATS: Mapping[str, DocumentFormat] = {
    "pdf": DocumentFormat.PDF,
    "doc": DocumentFormat.DOC,
    "docm": DocumentFormat.DOC,
    "docx": DocumentFormat.DOCX,
    "odt": DocumentFormat.ODT,
    "rtf": DocumentFormat.RTF,
    "epub": DocumentFormat.EPUB,
    "ppt": DocumentFormat.PPT,
    "pps": DocumentFormat.PPT,
    "pot": DocumentFormat.PPT,
    "pptx": DocumentFormat.PPTX,
    "pptm": DocumentFormat.PPTX,
    "ppsx": DocumentFormat.PPTX,
    "ppsm": DocumentFormat.PPTX,
    "odp": DocumentFormat.ODP,
    "xls": DocumentFormat.XLS,
    "xlsb": DocumentFormat.XLS,
    "xlsx": DocumentFormat.XLSX,
    "xlsm": DocumentFormat.XLSX,
    "ods": DocumentFormat.ODS,
    "csv": DocumentFormat.CSV,
    "html": DocumentFormat.HTML,
    "htm": DocumentFormat.HTML,
    "md": DocumentFormat.MARKDOWN,
    "markdown": DocumentFormat.MARKDOWN,
    "txt": DocumentFormat.TEXT,
    "png": DocumentFormat.IMAGE,
    "jpg": DocumentFormat.IMAGE,
    "jpeg": DocumentFormat.IMAGE,
    "gif": DocumentFormat.IMAGE,
    "webp": DocumentFormat.IMAGE,
    "tif": DocumentFormat.IMAGE,
    "tiff": DocumentFormat.IMAGE,
    "bmp": DocumentFormat.IMAGE,
}

TABULAR_FORMATS = frozenset(
    {DocumentFormat.CSV, DocumentFormat.XLS, DocumentFormat.XLSX, DocumentFormat.ODS}
)


def format_family_of(document_format: DocumentFormat) -> FormatFamily:
    if document_format in TABULAR_FORMATS:
        return FormatFamily.TABULAR
    return FormatFamily.PROSE


def detect_document_format(file_name: str) -> DocumentFormat:
    extension = PurePath(file_name).suffix.removeprefix(".").lower()
    document_format = EXTENSION_FORMATS.get(extension)
    if document_format is None:
        raise UnsupportedDocumentFormatError(file_name=file_name)
    return document_format
