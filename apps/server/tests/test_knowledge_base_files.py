from pathlib import Path

from ragson_sdk.conversion.base import DocumentConverter
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.knowledge.assets import parse_path_of
from ragson_sdk.testing.knowledge import write_asset
from ragson_server.application.knowledge_base_drafts.bundle_files import (
    original_file,
    read_bundle_file,
)
from ragson_server.application.knowledge_base_drafts.parse_cache import (
    assets_without_parse,
    ensure_parses,
)
from ragson_server.application.knowledge_base_drafts.pipeline import stored_original
from ragson_server.application.knowledge_base_drafts.schemas import (
    KnowledgeBaseUploadPaths,
    UploadedDocument,
)
from ragson_server.composition import get_document_converter


def _converter() -> DocumentConverter:
    return get_document_converter()


async def test_an_original_opens_through_a_metadata_file_of_any_name(tmp_path: Path) -> None:
    (tmp_path / "data.csv").write_text("a,b\n1,2\n", encoding="utf-8")
    (tmp_path / "guide.md").write_text(
        '---\ntype: reference\ntitle: "Data"\nresource: "data.csv"\n---\n\nThe data.\n',
        encoding="utf-8",
    )

    file_content = read_bundle_file(tmp_path, "data.csv")

    assert file_content is not None
    assert 'resource: "data.csv"' in file_content.content
    assert original_file(tmp_path, "data.csv") == (tmp_path / "data.csv").resolve()


async def test_an_original_without_text_is_converted_once(tmp_path: Path) -> None:
    write_asset(tmp_path, "scan.png", parse=None, original=b"\x89PNG not text")

    await ensure_parses(tmp_path, _converter())

    assert not (tmp_path / parse_path_of("scan.png")).exists()
    assert assets_without_parse(tmp_path) == []


def test_an_original_missing_from_the_bundle_is_read_from_the_legacy_uploads(
    tmp_path: Path,
) -> None:
    paths = KnowledgeBaseUploadPaths(root=tmp_path / "uploads")
    document = UploadedDocument(
        file_name="handbook.md",
        format=DocumentFormat.MARKDOWN,
        sha256="x",
        size_bytes=1,
        asset_path="hr/handbook.md",
    )

    assert stored_original(document, paths, tmp_path / "bundle") == (
        paths.legacy_originals / "handbook.md"
    )
