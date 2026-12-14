from pathlib import Path

from ragson_sdk.knowledge.errors import MissingAssetError
from ragson_sdk.knowledge.okf_loader import metadata_paths_by_asset, parse_concept
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_server.application.knowledge_base_drafts.schemas import DraftFileContent

MARKDOWN_SUFFIX = ".md"
TEXT_ENCODING = "utf-8"
NULL_CHARACTER = "\x00"
HIDDEN_PATH_PREFIX = "."


def _bundle_file(bundle_root: Path, file_path: str) -> Path | None:
    """The file at `file_path` (from a URL), or None outside the bundle or in a hidden folder."""
    if NULL_CHARACTER in file_path:
        return None
    resolved_root = bundle_root.resolve()
    candidate = (resolved_root / file_path).resolve()
    if not candidate.is_relative_to(resolved_root) or not candidate.is_file():
        return None
    relative_parts = candidate.relative_to(resolved_root).parts
    if any(part.startswith(HIDDEN_PATH_PREFIX) for part in relative_parts):
        return None
    return candidate


def _asset_metadata(resolved_root: Path, asset_path: str) -> tuple[ConceptDoc, Path] | None:
    metadata_path = metadata_paths_by_asset(resolved_root).get(asset_path)
    if metadata_path is None:
        return None
    metadata_file = resolved_root / metadata_path
    concept = parse_concept(metadata_file.read_bytes(), metadata_path, bundle_root=resolved_root)
    return concept, metadata_file


def read_bundle_file(bundle_root: Path, file_path: str) -> DraftFileContent | None:
    """An original returns its metadata file and its parse; a Markdown file returns itself."""
    requested_file = _bundle_file(bundle_root, file_path)
    if requested_file is None:
        return None
    resolved_root = bundle_root.resolve()
    relative_path = requested_file.relative_to(resolved_root).as_posix()
    asset = _asset_metadata(resolved_root, relative_path)
    if asset is not None:
        concept, metadata_file = asset
        return DraftFileContent(
            path=relative_path,
            content=metadata_file.read_text(encoding=TEXT_ENCODING),
            preview=concept.body or None,
        )
    if requested_file.suffix != MARKDOWN_SUFFIX:
        return None
    return DraftFileContent(
        path=relative_path, content=requested_file.read_text(encoding=TEXT_ENCODING)
    )


def original_file(bundle_root: Path, file_path: str) -> Path:
    requested_file = _bundle_file(bundle_root, file_path)
    if requested_file is None:
        raise MissingAssetError(asset_path=file_path)
    resolved_root = bundle_root.resolve()
    relative_path = requested_file.relative_to(resolved_root).as_posix()
    if _asset_metadata(resolved_root, relative_path) is None:
        raise MissingAssetError(asset_path=file_path)
    return requested_file
