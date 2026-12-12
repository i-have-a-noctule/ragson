import posixpath
from collections.abc import Callable
from pathlib import Path, PurePath
from typing import override

from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.knowledge.assets import read_parse
from ragson_sdk.knowledge.okf_loader import claimed_asset_paths
from ragson_sdk.source_documents.base import SourceDocumentReader
from ragson_sdk.source_documents.errors import SourceDocumentNotFoundError
from ragson_sdk.source_documents.schemas import (
    SourceDocumentReaderName,
    SourceDocumentRequest,
    SourceDocumentResult,
)
from ragson_sdk.tracing.base import TracingRuntime

TEXT_ENCODING = "utf-8"
CURRENT_DIRECTORY_NAMES = frozenset({"", ".", ".."})


def _is_plain_file_name(file_name: str) -> bool:
    return (
        PurePath(file_name).name == file_name
        and "\\" not in file_name
        and file_name not in CURRENT_DIRECTORY_NAMES
    )


def _asset_path_named(bundle_root: Path, file_name: str) -> str | None:
    return next(
        (
            asset_path
            for asset_path in sorted(claimed_asset_paths(bundle_root))
            if posixpath.basename(asset_path) == file_name
        ),
        None,
    )


class ConvertedMarkdownReader(SourceDocumentReader):
    """Reads the parse of an original (`.parsed/` in its knowledge base) by its file name."""

    name = SourceDocumentReaderName.CONVERTED_MARKDOWN

    def __init__(
        self,
        *,
        knowledge_base_root_of: Callable[[str], Path],
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._knowledge_base_root_of = knowledge_base_root_of

    @override
    def _read(self, request: SourceDocumentRequest) -> SourceDocumentResult:
        file_name = request.file_name
        if not _is_plain_file_name(file_name):
            raise SourceDocumentNotFoundError(file_name=file_name)
        try:
            document_format = detect_document_format(file_name)
        except UnsupportedDocumentFormatError as error:
            raise SourceDocumentNotFoundError(file_name=file_name) from error
        for knowledge_base_id in request.knowledge_base_ids:
            bundle_root = self._knowledge_base_root_of(knowledge_base_id)
            asset_path = _asset_path_named(bundle_root, file_name) if bundle_root.is_dir() else None
            parse = read_parse(bundle_root, asset_path) if asset_path else b""
            if asset_path is not None and parse:
                return SourceDocumentResult(
                    knowledge_base_id=knowledge_base_id,
                    file_name=file_name,
                    asset_path=asset_path,
                    document_format=document_format,
                    markdown=parse.decode(TEXT_ENCODING, errors="replace"),
                )
        raise SourceDocumentNotFoundError(file_name=file_name)
