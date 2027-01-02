import hashlib
import posixpath
from pathlib import Path

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.conversion.schemas import ConversionRequest, ConversionStatus, SourceDocument
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.knowledge.assets import parse_path_of
from ragson_sdk.knowledge.file_walk import is_file
from ragson_sdk.knowledge.okf_loader import claimed_asset_paths
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

TEXT_ENCODING = "utf-8"
UNIX_NEWLINE = "\n"
NO_TEXT_MARKER_SUFFIX = ".none"
STAGED_SUFFIX = ".tmp"


def source_document_of(bundle_root: Path, asset_path: str) -> SourceDocument | None:
    try:
        document_format = detect_document_format(asset_path)
    except UnsupportedDocumentFormatError:
        return None
    original = bundle_root / asset_path
    return SourceDocument(
        file_name=posixpath.basename(asset_path),
        path=original,
        format=document_format,
        sha256=hashlib.sha256(original.read_bytes()).hexdigest(),
        size_bytes=original.stat().st_size,
    )


def _no_text_marker(bundle_root: Path, asset_path: str) -> Path:
    parse_file = bundle_root / parse_path_of(asset_path)
    return parse_file.with_name(f"{parse_file.name}{NO_TEXT_MARKER_SUFFIX}")


def _can_convert(asset_path: str) -> bool:
    try:
        detect_document_format(asset_path)
    except UnsupportedDocumentFormatError:
        return False
    return True


def assets_without_parse(bundle_root: Path) -> list[str]:
    """The originals not converted yet: neither a parse nor a record that they gave no text.

    An imported bundle can hold a format that no converter reads, and that file never waits.

    A publish writes a new bundle, so a changed original is tried again.
    """
    return [
        asset_path
        for asset_path in sorted(claimed_asset_paths(bundle_root))
        if _can_convert(asset_path)
        and not is_file(f"{bundle_root}/{parse_path_of(asset_path)}")
        and not is_file(f"{bundle_root}/{parse_path_of(asset_path)}{NO_TEXT_MARKER_SUFFIX}")
    ]


def write_parse(path: Path, text: str) -> None:
    """Replaces the file in one step, so a stopped server never leaves half a parse."""
    path.parent.mkdir(parents=True, exist_ok=True)
    staged = path.with_name(f"{path.name}{STAGED_SUFFIX}")
    staged.write_text(text, encoding=TEXT_ENCODING, newline=UNIX_NEWLINE)
    staged.replace(path)


async def ensure_parses(bundle_root: Path, converter: DocumentConverter) -> int:
    """Convert each original that has no parse yet; return how many parses were written."""
    written = 0
    for asset_path in await run_blocking(
        BlockingPool.FILES_AND_CPU, assets_without_parse, bundle_root
    ):
        document = await run_blocking(
            BlockingPool.FILES_AND_CPU, source_document_of, bundle_root, asset_path
        )
        if document is None:
            continue
        conversion = await converter.convert(ConversionRequest(document=document))
        has_text = conversion.status is ConversionStatus.CONVERTED and conversion.markdown.strip()
        if not has_text:
            logger.info(
                "asset_parse_skipped", asset_path=asset_path, status=conversion.status.value
            )
            await run_blocking(
                BlockingPool.FILES_AND_CPU,
                write_parse,
                _no_text_marker(bundle_root, asset_path),
                conversion.status.value,
            )
            continue
        await run_blocking(
            BlockingPool.FILES_AND_CPU,
            write_parse,
            bundle_root / parse_path_of(asset_path),
            conversion.markdown,
        )
        written += 1
    return written
