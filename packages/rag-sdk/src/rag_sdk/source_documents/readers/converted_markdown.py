from collections.abc import Callable
from pathlib import Path, PurePath

from typing_extensions import override

from rag_sdk.conversion.errors import UnsupportedDocumentFormatError
from rag_sdk.conversion.formats import detect_document_format, format_family_of
from rag_sdk.conversion.schemas import FormatFamily
from rag_sdk.source_documents.base import SourceDocumentReader
from rag_sdk.source_documents.errors import (
    SourceDocumentNotFoundError,
    TabularSourceDocumentError,
)
from rag_sdk.source_documents.schemas import (
    SourceDocumentReaderName,
    SourceDocumentRequest,
    SourceDocumentResult,
)
from rag_sdk.tracing.base import TracingRuntime

CONVERTED_SUFFIX = ".md"
TEXT_ENCODING = "utf-8"
CURRENT_DIRECTORY_NAMES = frozenset({"", ".", ".."})


def _is_plain_file_name(file_name: str) -> bool:
    return (
        PurePath(file_name).name == file_name
        and "\\" not in file_name
        and file_name not in CURRENT_DIRECTORY_NAMES
    )


class ConvertedMarkdownReader(SourceDocumentReader):
    name = SourceDocumentReaderName.CONVERTED_MARKDOWN

    def __init__(
        self,
        *,
        converted_directory_of: Callable[[str], Path],
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._converted_directory_of = converted_directory_of

    @override
    def _read(self, request: SourceDocumentRequest) -> SourceDocumentResult:
        file_name = request.file_name
        if not _is_plain_file_name(file_name):
            raise SourceDocumentNotFoundError(file_name=file_name)
        try:
            document_format = detect_document_format(file_name)
        except UnsupportedDocumentFormatError as error:
            raise SourceDocumentNotFoundError(file_name=file_name) from error
        if format_family_of(document_format) is FormatFamily.TABULAR:
            raise TabularSourceDocumentError(file_name=file_name)
        for knowledge_base_id in request.knowledge_base_ids:
            converted_directory = self._converted_directory_of(knowledge_base_id)
            converted_path = converted_directory / f"{file_name}{CONVERTED_SUFFIX}"
            if converted_path.is_file():
                return SourceDocumentResult(
                    knowledge_base_id=knowledge_base_id,
                    file_name=file_name,
                    document_format=document_format,
                    markdown=converted_path.read_text(encoding=TEXT_ENCODING),
                )
        raise SourceDocumentNotFoundError(file_name=file_name)
