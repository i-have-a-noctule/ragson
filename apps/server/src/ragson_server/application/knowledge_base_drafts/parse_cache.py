import hashlib
import posixpath
from pathlib import Path

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.errors import UnsupportedDocumentFormatError
from ragson_sdk.conversion.formats import detect_document_format
from ragson_sdk.conversion.schemas import ConversionRequest, ConversionStatus, SourceDocument
from ragson_sdk.knowledge.assets import parse_path_of
from ragson_sdk.knowledge.okf_loader import claimed_asset_paths
from ragson_server.logging_config import get_logger

logger = get_logger(__name__)

TEXT_ENCODING = "utf-8"
UNIX_NEWLINE = "\n"
NO_TEXT_MARKER_SUFFIX = ".none"


def _source_document(bundle_root: Path, asset_path: str) -> SourceDocument | None:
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


def assets_without_parse(bundle_root: Path) -> list[str]:
    """The originals not converted yet: neither a parse nor a record that they gave no text.

    A publish writes a new bundle, so a changed original is tried again.
    """
    return [
        asset_path
        for asset_path in sorted(claimed_asset_paths(bundle_root))
        if not (bundle_root / parse_path_of(asset_path)).is_file()
        and not _no_text_marker(bundle_root, asset_path).is_file()
    ]


def ensure_parses(bundle_root: Path, converter: DocumentConverter) -> int:
    """Convert each original that has no parse yet; return how many parses were written."""
    written = 0
    for asset_path in assets_without_parse(bundle_root):
        parse_file = bundle_root / parse_path_of(asset_path)
        document = _source_document(bundle_root, asset_path)
        if document is None:
            continue
        conversion = converter.convert(ConversionRequest(document=document))
        has_text = conversion.status is ConversionStatus.CONVERTED and conversion.markdown.strip()
        if not has_text:
            logger.info(
                "asset_parse_skipped", asset_path=asset_path, status=conversion.status.value
            )
            no_text_marker = _no_text_marker(bundle_root, asset_path)
            no_text_marker.parent.mkdir(parents=True, exist_ok=True)
            no_text_marker.write_text(conversion.status.value, encoding=TEXT_ENCODING)
            continue
        parse_file.parent.mkdir(parents=True, exist_ok=True)
        parse_file.write_text(conversion.markdown, encoding=TEXT_ENCODING, newline=UNIX_NEWLINE)
        written += 1
    return written
