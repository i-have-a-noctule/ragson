import asyncio
import re
from collections.abc import Iterator
from pathlib import Path
from typing import override

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.schemas import (
    ConversionRequest,
    ConversionStatus,
    DocumentFormat,
    SourceDocument,
)
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.progress import ProgressListener, ProgressUpdate
from ragson_sdk.ingestion.errors import raise_if_stop_requested
from ragson_sdk.ingestion.index_options import IndexOptions
from ragson_sdk.ingestion.parse_variants import ParseVariants
from ragson_sdk.knowledge.assets import parse_variant_path
from ragson_sdk.knowledge.okf_loader import claimed_asset_paths
from ragson_server.application.document_parses.schemas import DocumentParserOf
from ragson_server.application.knowledge_base_drafts.parse_cache import (
    source_document_of,
    write_parse,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.document_parser_catalog import DOCUMENT_PARSER_CATALOG
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

INDEX_BUILD_STEP_PARSING = "parsing"
UNSAFE_FOLDER_CHARACTERS = re.compile(r"[^a-z0-9._-]+")

# Two builds with one parser would pay for the same files twice, so the second one waits.
_locks_by_parse_root: dict[Path, asyncio.Lock] = {}


def knowledge_base_parses_path(settings: Settings, knowledge_base_id: str) -> Path:
    return settings.document_parses_directory / knowledge_base_id


def _parser_folder(options: IndexOptions) -> str:
    parts = [part for part in (options.parser, options.parser_model) if part]
    return UNSAFE_FOLDER_CHARACTERS.sub("-", "-".join(parts).lower())


def _documents_of(
    bundle_root: Path, formats: frozenset[DocumentFormat]
) -> Iterator[SourceDocument]:
    for asset_path in sorted(claimed_asset_paths(bundle_root)):
        document = source_document_of(bundle_root, asset_path)
        if document is not None and document.format in formats:
            yield document


def _documents_without_variant(
    bundle_root: Path, parse_root: Path, formats: frozenset[DocumentFormat]
) -> list[SourceDocument]:
    missing_by_digest = {
        document.sha256: document
        for document in _documents_of(bundle_root, formats)
        if not parse_variant_path(parse_root, document.sha256).is_file()
    }
    return list(missing_by_digest.values())


class DocumentParses(ParseVariants):
    """One parse of each original per parser, outside the bundle and named by its SHA-256.

    A publish replaces the bundle, and a paid parse must survive it.
    """

    def __init__(self, *, settings: Settings, parser_of: DocumentParserOf) -> None:
        self._settings = settings
        self._parser_of = parser_of

    @override
    def parse_root(self, knowledge_base_id: str, options: IndexOptions) -> Path | None:
        if options.parser is None:
            return None
        return knowledge_base_parses_path(self._settings, knowledge_base_id) / _parser_folder(
            options
        )

    @override
    async def ensure(
        self,
        knowledge_base_id: str,
        options: IndexOptions,
        *,
        progress: ProgressListener,
        stop_requested: asyncio.Event | None,
    ) -> None:
        parse_root = self.parse_root(knowledge_base_id, options)
        if options.parser is None or parse_root is None:
            return
        async with _locks_by_parse_root.setdefault(parse_root, asyncio.Lock()):
            documents = await run_blocking(
                BlockingPool.FILES_AND_CPU,
                _documents_without_variant,
                self._settings.knowledge_bases_directory / knowledge_base_id,
                parse_root,
                DOCUMENT_PARSER_CATALOG[options.parser].formats,
            )
            if not documents:
                return
            converter = await self._parser_of(options)
            total = len(documents)
            progress(ProgressUpdate(step=INDEX_BUILD_STEP_PARSING, done=0, total=total))
            # One file at a time: each paid parse is saved before the next one is asked for.
            for done, document in enumerate(documents, start=1):
                raise_if_stop_requested(stop_requested, collection=knowledge_base_id)
                await _write_variant(converter, document, parse_root)
                progress(ProgressUpdate(step=INDEX_BUILD_STEP_PARSING, done=done, total=total))
        logger.info(
            "document_parses_written",
            knowledge_base_id=knowledge_base_id,
            parser=options.parser,
            parser_model=options.parser_model,
            files=total,
        )


async def _write_variant(
    converter: DocumentConverter, document: SourceDocument, parse_root: Path
) -> None:
    conversion = await converter.convert(ConversionRequest(document=document))
    if conversion.status is not ConversionStatus.CONVERTED:
        logger.warning(
            "document_parse_without_text",
            file_name=document.file_name,
            status=conversion.status.value,
            error=conversion.error,
        )
    await run_blocking(
        BlockingPool.FILES_AND_CPU,
        write_parse,
        parse_variant_path(parse_root, document.sha256),
        conversion.markdown,
    )
