from datetime import UTC, date, datetime
from hashlib import sha256
from pathlib import Path

import pytest

from ragson_sdk.authoring.asset_writer import write_asset_bundle
from ragson_sdk.authoring.errors import BundleOutputExistsError
from ragson_sdk.authoring.schemas import (
    AssetBundle,
    AssetEntry,
    AssetFolder,
    BundleComposerName,
    BundleValidationRequest,
    ComposedLogEntry,
    ConceptType,
)
from ragson_sdk.integrations.okf_schema.bundle_validator import OKFSchemaBundleValidator
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import KnowledgeBaseSource

GENERATED_AT = datetime(2026, 12, 8, 10, 0, tzinfo=UTC)
ORIGINAL_BYTES = {
    "budget-2026.xlsx": b"PK\x03\x04 sheet bytes\r\n",
    "handbook.pdf": b"%PDF-1.7\r\n binary \x00\xff",
    "photo.png": b"\x89PNG\r\n\x1a\n",
}

BUNDLE = AssetBundle(
    knowledge_base_id="acme",
    title="Acme",
    description="Company files.",
    assets=(
        AssetEntry(
            path="finance/budget-2026.xlsx",
            source_file_name="budget-2026.xlsx",
            concept_type=ConceptType.REFERENCE,
            title="Budget 2026",
            description="Monthly budget per department.",
            tags=("finance",),
            summary="The sheet lists the budget of each department.",
            related=("hr/handbook.pdf",),
            parsed=True,
        ),
        AssetEntry(
            path="hr/handbook.pdf",
            source_file_name="handbook.pdf",
            concept_type=ConceptType.GUIDE,
            title="Handbook",
            description="Rules for the staff.",
            parsed=True,
        ),
        AssetEntry(
            path="photo.png",
            source_file_name="photo.png",
            concept_type=ConceptType.REFERENCE,
            title="photo",
            description="photo.png",
            parsed=False,
        ),
    ),
    folders=(AssetFolder(directory="finance", title="Finance", intro="Money matters."),),
    log=(ComposedLogEntry(day=date(2026, 12, 8), lines=("Created from 3 files.",)),),
)


def write_originals(directory: Path) -> dict[str, Path]:
    directory.mkdir()
    originals: dict[str, Path] = {}
    for entry in BUNDLE.assets:
        original = directory / entry.source_file_name
        original.write_bytes(ORIGINAL_BYTES[entry.source_file_name])
        originals[entry.path] = original
    return originals


def write_bundle(tmp_path: Path) -> tuple[Path, tuple[str, ...]]:
    bundle_root = tmp_path / "bundle"
    written = write_asset_bundle(
        BUNDLE,
        bundle_root,
        originals=write_originals(tmp_path / "uploads"),
        parses={
            "finance/budget-2026.xlsx": "| Department | Jan |\n| --- | --- |\n| HR | 10 |\n",
            "hr/handbook.pdf": "# Handbook\n\nLeave is 20 days.\n",
        },
        generated_at=GENERATED_AT,
        composer=BundleComposerName.AGENTIC,
    )
    return bundle_root, written


def test_the_originals_keep_their_bytes(tmp_path: Path) -> None:
    bundle_root, _ = write_bundle(tmp_path)

    for entry in BUNDLE.assets:
        copied = (bundle_root / entry.path).read_bytes()
        expected = ORIGINAL_BYTES[entry.source_file_name]
        assert sha256(copied).hexdigest() == sha256(expected).hexdigest()


def test_the_written_paths_hold_every_file_but_the_parses(tmp_path: Path) -> None:
    _, written = write_bundle(tmp_path)

    assert written == (
        "finance/budget-2026.xlsx",
        "finance/budget-2026.xlsx.md",
        "finance/index.md",
        "hr/handbook.pdf",
        "hr/handbook.pdf.md",
        "hr/index.md",
        "index.md",
        "log.md",
        "photo.png",
        "photo.png.md",
    )


def test_the_root_index_declares_okf_0_3_and_links_every_folder(tmp_path: Path) -> None:
    bundle_root, _ = write_bundle(tmp_path)

    root_index = (bundle_root / "index.md").read_text(encoding="utf-8")

    assert 'okf_version: "0.3"' in root_index
    assert "- [photo](photo.png.md) - photo.png" in root_index
    assert "- [Finance](finance/index.md) - Money matters." in root_index
    assert "- [hr](hr/index.md)\n" in root_index
    assert root_index.startswith('---\nokf_version: "0.3"\n---\n\n# Acme\n\nCompany files.')


def test_the_loader_reads_the_bundle_with_its_parses(tmp_path: Path) -> None:
    bundle_root, _ = write_bundle(tmp_path)

    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id="acme", root=bundle_root)
    )

    concepts = {concept.path: concept for concept in bundle.concepts}
    assert bundle.okf_version == "0.3"
    assert set(concepts) == {"finance/budget-2026.xlsx.md", "hr/handbook.pdf.md", "photo.png.md"}
    budget = concepts["finance/budget-2026.xlsx.md"]
    assert budget.asset_path == "finance/budget-2026.xlsx"
    assert budget.body.startswith("| Department | Jan |")
    assert budget.summary is not None
    assert budget.summary.startswith("The sheet lists the budget")
    assert budget.links == ("hr/handbook.pdf.md",)
    assert concepts["photo.png.md"].body == ""


def test_an_existing_output_folder_is_refused(tmp_path: Path) -> None:
    (tmp_path / "bundle").mkdir()

    with pytest.raises(BundleOutputExistsError):
        write_asset_bundle(
            BUNDLE,
            tmp_path / "bundle",
            originals={},
            parses={},
            generated_at=GENERATED_AT,
            composer=BundleComposerName.AGENTIC,
        )


def test_the_okf_schema_validator_accepts_the_bundle_and_skips_the_parse_cache(
    tmp_path: Path,
) -> None:
    bundle_root, _ = write_bundle(tmp_path)

    validation = OKFSchemaBundleValidator().validate(
        BundleValidationRequest(bundle_root=bundle_root)
    )

    assert validation.findings == ()


def test_a_title_with_brackets_keeps_its_related_link(tmp_path: Path) -> None:
    bracketed = BUNDLE.model_copy(
        update={
            "assets": tuple(
                entry.model_copy(update={"title": "Handbook [draft]"})
                if entry.path == "hr/handbook.pdf"
                else entry
                for entry in BUNDLE.assets
            )
        }
    )
    bundle_root = tmp_path / "bundle"
    write_asset_bundle(
        bracketed,
        bundle_root,
        originals=write_originals(tmp_path / "uploads"),
        parses={},
        generated_at=GENERATED_AT,
        composer=BundleComposerName.AGENTIC,
    )

    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id="acme", root=bundle_root)
    )

    budget = next(c for c in bundle.concepts if c.path == "finance/budget-2026.xlsx.md")
    assert budget.links == ("hr/handbook.pdf.md",)
    assert "[Handbook \\[draft\\]]" in (bundle_root / "hr/index.md").read_text(encoding="utf-8")
