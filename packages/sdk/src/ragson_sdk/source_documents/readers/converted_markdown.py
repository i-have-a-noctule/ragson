from collections.abc import Callable
from pathlib import Path, PurePosixPath
from typing import override

import frontmatter

from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.knowledge.assets import asset_path_of, metadata_path_of, read_parse
from ragson_sdk.source_documents.base import SourceDocumentReader
from ragson_sdk.source_documents.errors import SourceDocumentNotFoundError
from ragson_sdk.source_documents.schemas import (
    SourceDocumentReaderName,
    SourceDocumentRequest,
    SourceDocumentResult,
)
from ragson_sdk.tracing.base import TracingRuntime

TEXT_ENCODING = "utf-8"
PARENT_DIRECTORY = ".."
HIDDEN_PREFIX = "."


def _is_bundle_path(asset_path: str) -> bool:
    """A relative path inside the bundle, outside every hidden folder such as `.parsed/`."""
    path = PurePosixPath(asset_path)
    return (
        "\\" not in asset_path
        and not path.is_absolute()
        and path.as_posix() == asset_path
        and all(
            part != PARENT_DIRECTORY and not part.startswith(HIDDEN_PREFIX) for part in path.parts
        )
    )


def _is_claimed(bundle_root: Path, asset_path: str) -> bool:
    """The metadata file next to the original names it in `resource`."""
    metadata_path = metadata_path_of(asset_path)
    metadata_file = bundle_root / metadata_path
    if not metadata_file.is_file():
        return False
    metadata = frontmatter.loads(metadata_file.read_text(encoding=TEXT_ENCODING, errors="replace"))
    resource = metadata.metadata.get("resource")
    claimed_path = asset_path_of(
        metadata_path, resource if isinstance(resource, str) else None, bundle_root
    )
    return claimed_path == asset_path


class ConvertedMarkdownReader(SourceDocumentReader):
    """Reads the parse of an original (`.parsed/` in its knowledge base) by its asset path."""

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
        asset_path = request.asset_path
        if not _is_bundle_path(asset_path):
            raise SourceDocumentNotFoundError(file_name=asset_path)
        try:
            document_format = detect_document_format(asset_path)
        except UnsupportedDocumentFormatError as error:
            raise SourceDocumentNotFoundError(file_name=asset_path) from error
        bundle_root = self._knowledge_base_root_of(request.knowledge_base_id)
        is_readable = bundle_root.is_dir() and _is_claimed(bundle_root, asset_path)
        parse = read_parse(bundle_root, asset_path) if is_readable else b""
        if not parse:
            raise SourceDocumentNotFoundError(file_name=asset_path)
        return SourceDocumentResult(
            knowledge_base_id=request.knowledge_base_id,
            file_name=PurePosixPath(asset_path).name,
            asset_path=asset_path,
            document_format=document_format,
            markdown=parse.decode(TEXT_ENCODING, errors="replace"),
        )
