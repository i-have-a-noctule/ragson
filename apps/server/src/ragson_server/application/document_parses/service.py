import asyncio
import re
from collections.abc import Iterator
from pathlib import Path
from typing import override

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import UnreadablePdfError
from ragson_sdk.conversion.page_counting import PdfPages, page_count_of
from ragson_sdk.conversion.results import parsed_document, skipped_conversion
from ragson_sdk.conversion.schemas import (
    ConversionLimitation,
    ConversionRequest,
    ConversionResult,
    ConversionStatus,
    DocumentConverterName,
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
from ragson_server.application.document_parses.schemas import DocumentParserOf, ParseSize
from ragson_server.application.knowledge_base_drafts.parse_cache import (
    TEXT_ENCODING,
    source_document_of,
    write_parse,
)
from ragson_server.config import Settings
from ragson_server.infrastructure.catalogs.document_parser_catalog import DOCUMENT_PARSER_CATALOG
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

INDEX_BUILD_STEP_PARSING = "parsing"
PAGES_OF_UNREADABLE_PDF = 1
UNSAFE_FOLDER_CHARACTERS = re.compile(r"[^a-z0-9._-]+")

# Two builds with one parser would pay for the same files twice, so the second one waits.
_locks_by_parse_root: dict[Path, asyncio.Lock] = {}


def knowledge_base_parses_path(settings: Settings, knowledge_base_id: str) -> Path:
    return settings.document_parses_directory / knowledge_base_id


def _parser_folder(options: IndexOptions) -> str:
    parts = [part for part in (options.parser, options.parser_model) if part]
    return UNSAFE_FOLDER_CHARACTERS.sub("-", "-".join(parts).lower())


def _documents_by_asset_path(
    bundle_root: Path, formats: frozenset[DocumentFormat]
) -> Iterator[tuple[str, SourceDocument]]:
    for asset_path in sorted(claimed_asset_paths(bundle_root)):
        document = source_document_of(bundle_root, asset_path)
        if document is not None and document.format in formats:
            yield asset_path, document


def _distinct_documents(
    bundle_root: Path, formats: frozenset[DocumentFormat]
) -> list[SourceDocument]:
    documents_by_digest = {
        document.sha256: document for _, document in _documents_by_asset_path(bundle_root, formats)
    }
    return list(documents_by_digest.values())


def _documents_without_variant(
    bundle_root: Path, parse_root: Path, formats: frozenset[DocumentFormat]
) -> list[SourceDocument]:
    return [
        document
        for document in _distinct_documents(bundle_root, formats)
        if not parse_variant_path(parse_root, document.sha256).is_file()
    ]


def _asset_paths_without_variant(
    bundle_root: Path, parse_root: Path, formats: frozenset[DocumentFormat]
) -> frozenset[str]:
    return frozenset(
        asset_path
        for asset_path, document in _documents_by_asset_path(bundle_root, formats)
        if not parse_variant_path(parse_root, document.sha256).is_file()
    )


async def pages_to_parse(
    content: bytes, document_format: DocumentFormat, pdf_pages: PdfPages
) -> int | None:
    """The size of the work of a parser; None for a format that has no fixed pages."""
    try:
        return await page_count_of(content, document_format, pdf_pages)
    except UnreadablePdfError:
        # The parser is asked for the file all the same, so it is never shown as free.
        return PAGES_OF_UNREADABLE_PDF


class DocumentParses(ParseVariants):
    """One parse of each original per parser, outside the bundle and named by its SHA-256.

    A publish replaces the bundle, and a paid parse must survive it.
    """

    def __init__(
        self, *, settings: Settings, parser_of: DocumentParserOf, pdf_pages: PdfPages
    ) -> None:
        self._settings = settings
        self._parser_of = parser_of
        self._pdf_pages = pdf_pages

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
                await _convert_and_save(converter, document, parse_root)
                progress(ProgressUpdate(step=INDEX_BUILD_STEP_PARSING, done=done, total=total))
        logger.info(
            "document_parses_written",
            knowledge_base_id=knowledge_base_id,
            parser=options.parser,
            parser_model=options.parser_model,
            files=total,
        )

    async def parsed(
        self, knowledge_base_id: str, options: IndexOptions, document: SourceDocument
    ) -> ConversionResult:
        """The conversion of one upload; a parse that exists is read from the cache."""
        parse_root = self.parse_root(knowledge_base_id, options)
        if parse_root is None:
            raise ValueError("a cached parse needs a named parser")
        cached = await run_blocking(
            BlockingPool.FILES_AND_CPU, _cached_conversion, document, parse_root
        )
        if cached is not None:
            return cached
        converter = await self._parser_of(options)
        return await _convert_and_save(converter, document, parse_root)

    async def size(self, knowledge_base_id: str, options: IndexOptions) -> ParseSize:
        parse_root = self.parse_root(knowledge_base_id, options)
        if options.parser is None or parse_root is None:
            return ParseSize(files=0, pages=0, cached_pages=0, is_paid=False)
        spec = DOCUMENT_PARSER_CATALOG[options.parser]
        documents = await run_blocking(
            BlockingPool.FILES_AND_CPU,
            _distinct_documents,
            self._settings.knowledge_bases_directory / knowledge_base_id,
            spec.formats,
        )
        pages = cached_pages = 0
        for document in documents:
            document_pages = await self._pages_of(document)
            if parse_variant_path(parse_root, document.sha256).is_file():
                cached_pages += document_pages
            else:
                pages += document_pages
        return ParseSize(
            files=len(documents), pages=pages, cached_pages=cached_pages, is_paid=spec.is_paid
        )

    async def asset_paths_without_variant(
        self, knowledge_base_id: str, options: IndexOptions
    ) -> frozenset[str]:
        """The originals that the parser reads and has not read yet."""
        parse_root = self.parse_root(knowledge_base_id, options)
        if options.parser is None or parse_root is None:
            return frozenset()
        return await run_blocking(
            BlockingPool.FILES_AND_CPU,
            _asset_paths_without_variant,
            self._settings.knowledge_bases_directory / knowledge_base_id,
            parse_root,
            DOCUMENT_PARSER_CATALOG[options.parser].formats,
        )

    async def _pages_of(self, document: SourceDocument) -> int:
        content = await run_blocking(BlockingPool.FILES_AND_CPU, document.path.read_bytes)
        return await pages_to_parse(content, document.format, self._pdf_pages) or 0


def _cached_conversion(document: SourceDocument, parse_root: Path) -> ConversionResult | None:
    variant = parse_variant_path(parse_root, document.sha256)
    if not variant.is_file():
        return None
    markdown = variant.read_text(encoding=TEXT_ENCODING)
    if not markdown.strip():
        return skipped_conversion(
            document, DocumentConverterName.ROUTING, ConversionLimitation.NO_TEXT_FOUND
        )
    return parsed_document(document, DocumentConverterName.ROUTING, markdown)


async def _convert_and_save(
    converter: DocumentConverter, document: SourceDocument, parse_root: Path
) -> ConversionResult:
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
    has_no_text = (
        conversion.status is ConversionStatus.CONVERTED and not conversion.markdown.strip()
    )
    if has_no_text:
        return skipped_conversion(
            document, conversion.converter, ConversionLimitation.NO_TEXT_FOUND
        )
    return conversion
