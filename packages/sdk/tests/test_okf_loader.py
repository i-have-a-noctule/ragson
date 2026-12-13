from datetime import UTC, datetime
from pathlib import Path

import pytest

from ragson_sdk.knowledge.assets import asset_path_of, metadata_path_of, parse_path_of
from ragson_sdk.knowledge.errors import InvalidSourceReferenceError
from ragson_sdk.knowledge.okf_loader import (
    MAXIMUM_TAG_CHARACTERS,
    MAXIMUM_TAGS,
    OKFKnowledgeBaseLoader,
    bundle_title,
    count_concept_files,
)
from ragson_sdk.knowledge.schemas import KnowledgeBaseSource, KnowledgeBundle

NOW = datetime.now(UTC)
KNOWLEDGE_BASE_ID = "bundle"


def load_bundle(bundle_root: Path) -> KnowledgeBundle:
    return OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id=KNOWLEDGE_BASE_ID, root=bundle_root)
    )


BUNDLE_FILES = {
    "index.md": '---\nokf_version: "0.2"\n---\n# Index\n- [Alpha](concepts/alpha.md)\n',
    "concepts/alpha.md": (
        "---\n"
        "type: concepto\n"
        "title: Alpha\n"
        "tags: [a, b]\n"
        "verified: [{ by: human:bryan, at: 2026-09-01T00:00:00Z }]\n"
        "sources:\n"
        "  - { id: src1, resource: https://example.com }\n"
        "---\n"
        "# Alpha\n\n"
        "Body alpha. Ver [Beta](beta.md) y [Gamma](/concepts/gamma.md).\n"
    ),
    "concepts/beta.md": (
        "---\n"
        "type: concepto\n"
        "verified: { by: machine:eval, at: 2026-09-01T00:00:00Z }\n"
        "---\n"
        "Beta body plain.\n"
    ),
    "concepts/gamma.md": "---\ntype: concepto\nstatus: deprecated\n---\nGamma body.\n",
    "concepts/delta.md": (
        "---\n"
        "type: concepto\n"
        "title: Delta\n"
        "stale_after: 2000-01-01T00:00:00Z\n"
        "---\n"
        "Delta links to [missing](missing.md) and [external](https://example.com/x.md).\n"
    ),
    "guides/index.md": "# Not a concept\n",
    "log.md": "# Log\n",
}


def write_bundle(bundle_root: Path) -> Path:
    for relative_path, content in BUNDLE_FILES.items():
        file_path = bundle_root / relative_path
        file_path.parent.mkdir(parents=True, exist_ok=True)
        file_path.write_text(content, encoding="utf-8")
    return bundle_root


def test_loader_skips_reserved_files_and_parses_version(tmp_path):
    bundle = load_bundle(write_bundle(tmp_path / "bundle"))
    assert bundle.okf_version == "0.2"
    paths = {concept.path for concept in bundle.concepts}
    assert "index.md" not in paths
    assert "log.md" not in paths
    assert "guides/index.md" not in paths
    assert paths == {
        "concepts/alpha.md",
        "concepts/beta.md",
        "concepts/gamma.md",
        "concepts/delta.md",
    }

    # A concept without a type still loads with the fallback type.
    bundle_root = write_bundle(tmp_path / "epsilon_bundle")
    (bundle_root / "concepts/epsilon.md").write_text("---\ntitle: Epsilon\n---\nbody\n")
    bundle = load_bundle(bundle_root)
    epsilon = next(concept for concept in bundle.concepts if concept.path == "concepts/epsilon.md")
    assert epsilon.concept_type == "unknown"

    # A root index without frontmatter version yields None and no concepts.
    root_only = tmp_path / "root_only"
    root_only.mkdir()
    (root_only / "index.md").write_text("# Índice sin versión\n", encoding="utf-8")
    root_bundle = load_bundle(root_only)
    assert root_bundle.okf_version is None
    assert root_bundle.concepts == ()


def test_concept_file_count_matches_loaded_concepts(tmp_path):
    bundle_root = write_bundle(tmp_path / "bundle")
    assert count_concept_files(bundle_root) == len(load_bundle(bundle_root).concepts)
    assert count_concept_files(tmp_path / "missing") == 0


def test_loader_maps_frontmatter_to_schema_fields(tmp_path):
    bundle = load_bundle(write_bundle(tmp_path / "bundle"))
    by_path = {concept.path: concept for concept in bundle.concepts}

    tiers = {concept.path: concept.trust_tier for concept in bundle.concepts}
    assert tiers["concepts/alpha.md"] == "human-reviewed"
    assert tiers["concepts/beta.md"] == "machine-confirmed"
    assert tiers["concepts/gamma.md"] == "unverified"

    assert by_path["concepts/gamma.md"].status == "deprecated"
    assert by_path["concepts/beta.md"].status == "stable"
    assert by_path["concepts/beta.md"].title == "beta"
    alpha = by_path["concepts/alpha.md"]
    assert alpha.title == "Alpha"
    assert alpha.tags == ("a", "b")
    assert alpha.sources[0].id == "src1"

    assert by_path["concepts/delta.md"].is_stale(now=NOW) is True
    assert alpha.is_stale(now=NOW) is False


def test_loader_resolves_internal_links_and_excludes_broken_external(tmp_path):
    bundle = load_bundle(write_bundle(tmp_path / "bundle"))
    by_path = {concept.path: concept for concept in bundle.concepts}
    assert by_path["concepts/alpha.md"].links == ("concepts/beta.md", "concepts/gamma.md")
    assert "concepts/missing.md" in by_path["concepts/delta.md"].links
    assert "https://example.com/x.md" not in by_path["concepts/delta.md"].links

    bundle_root = write_bundle(tmp_path / "anchor_bundle")
    (bundle_root / "page.md").write_text(
        "---\ntype: concepto\n---\n"
        "Enlace [web](https://example.com/doc.md), [ancla](#section) "
        "y [correo](mailto:a@b.md).\n",
        encoding="utf-8",
    )
    bundle = load_bundle(bundle_root)
    page = next(concept for concept in bundle.concepts if concept.path == "page.md")
    assert page.links == ()


def test_invalid_source_reference_is_rejected_at_load(tmp_path):
    bundle_root = tmp_path / "bundle"
    bundle_root.mkdir()
    (bundle_root / "bad.md").write_text(
        "---\ntype: concepto\nsources: [42]\n---\nbody\n", encoding="utf-8"
    )

    with pytest.raises(InvalidSourceReferenceError, match=r"bad\.md"):
        load_bundle(bundle_root)


def test_date_only_stale_after_compares_aware_datetime(tmp_path):
    bundle_root = tmp_path / "bundle"
    bundle_root.mkdir()
    (bundle_root / "old.md").write_text(
        "---\ntype: concepto\nstale_after: 2000-01-01\n---\nbody\n", encoding="utf-8"
    )
    (bundle_root / "fresh.md").write_text(
        "---\ntype: concepto\nstale_after: 2999-01-01\n---\nbody\n", encoding="utf-8"
    )

    bundle = load_bundle(bundle_root)
    by_path = {concept.path: concept for concept in bundle.concepts}

    assert by_path["old.md"].is_stale(now=NOW) is True
    assert by_path["fresh.md"].is_stale(now=NOW) is False


ASSET_METADATA = (
    "---\n"
    "type: reference\n"
    "title: Handbook\n"
    'resource: "handbook.pdf"\n'
    "sources: [{id: src-1, resource: handbook.pdf}]\n"
    "---\n\n"
    "The handbook of the company.\n\n"
    "## Related\n\n"
    "- [Policy](../policies/policy.pdf.md)\n"
)


def write_asset_bundle_files(bundle_root: Path, *, parse: str | None) -> None:
    (bundle_root / "hr").mkdir(parents=True)
    (bundle_root / "hr/handbook.pdf").write_bytes(b"%PDF-1.7 original bytes")
    (bundle_root / "hr/handbook.pdf.md").write_text(ASSET_METADATA, encoding="utf-8")
    if parse is not None:
        (bundle_root / ".parsed/hr").mkdir(parents=True)
        (bundle_root / ".parsed/hr/handbook.pdf.md").write_text(parse, encoding="utf-8")


def test_asset_paths_name_the_metadata_file_and_the_parse() -> None:
    assert metadata_path_of("finance/budget.xlsx") == "finance/budget.xlsx.md"
    assert parse_path_of("finance/budget.xlsx") == ".parsed/finance/budget.xlsx.md"


def test_asset_path_of_ignores_urls_concepts_and_paths_outside_the_bundle(tmp_path: Path) -> None:
    assert asset_path_of("hr/a.pdf.md", "a.pdf", None) == "hr/a.pdf"
    assert asset_path_of("hr/a.pdf.md", "https://example.com/a.pdf", None) is None
    assert asset_path_of("hr/a.pdf.md", "../../a.pdf", None) is None
    assert asset_path_of("hr/a.pdf.md", None, None) is None
    assert asset_path_of("hr/a.pdf.md", "a.pdf", tmp_path) is None


def test_metadata_file_joins_its_original_and_its_parse(tmp_path: Path) -> None:
    write_asset_bundle_files(tmp_path, parse="# Handbook\n\nLeave is 20 days.\n")

    (concept,) = load_bundle(tmp_path).concepts

    assert concept.path == "hr/handbook.pdf.md"
    assert concept.asset_path == "hr/handbook.pdf"
    assert concept.body == "# Handbook\n\nLeave is 20 days."
    assert concept.summary is not None
    assert concept.summary.startswith("The handbook of the company.")
    assert concept.links == ("policies/policy.pdf.md",)


def test_a_new_parse_changes_the_content_hash(tmp_path: Path) -> None:
    first_root = tmp_path / "first"
    second_root = tmp_path / "second"
    write_asset_bundle_files(first_root, parse="Leave is 20 days.")
    write_asset_bundle_files(second_root, parse="Leave is 25 days.")

    (first,) = load_bundle(first_root).concepts
    (second,) = load_bundle(second_root).concepts

    assert first.content_hash != second.content_hash


def test_an_asset_without_a_parse_has_an_empty_body(tmp_path: Path) -> None:
    write_asset_bundle_files(tmp_path, parse=None)

    (concept,) = load_bundle(tmp_path).concepts

    assert concept.asset_path == "hr/handbook.pdf"
    assert concept.body == ""


def test_an_uploaded_markdown_original_is_an_asset_not_a_concept(tmp_path: Path) -> None:
    (tmp_path / "notes.md").write_text("# Notes\n\nOriginal text.\n", encoding="utf-8")
    (tmp_path / "notes.md.md").write_text(
        '---\ntype: guide\ntitle: Notes\nresource: "notes.md"\n---\n', encoding="utf-8"
    )
    (tmp_path / ".parsed").mkdir()
    (tmp_path / ".parsed/notes.md.md").write_text("# Notes\n\nOriginal text.\n", encoding="utf-8")

    (concept,) = load_bundle(tmp_path).concepts

    assert concept.path == "notes.md.md"
    assert concept.asset_path == "notes.md"


def test_a_markdown_original_is_counted_once(tmp_path: Path) -> None:
    (tmp_path / "notes.md").write_text("# Notes\n", encoding="utf-8")
    (tmp_path / "notes.md.md").write_text(
        '---\ntype: guide\ntitle: Notes\nresource: "notes.md"\n---\n', encoding="utf-8"
    )
    assert count_concept_files(tmp_path) == 1


def test_a_bundle_takes_its_title_from_the_front_matter_of_its_root_index(tmp_path):
    titled = tmp_path / "titled"
    titled.mkdir()
    (titled / "index.md").write_text(
        '---\nokf_version: "0.2"\ntitle: "Demo · Noctule Corp"\n---\n\n# Noctule\n',
        encoding="utf-8",
    )
    untitled = tmp_path / "untitled"
    untitled.mkdir()
    (untitled / "index.md").write_text('---\nokf_version: "0.2"\n---\n', encoding="utf-8")

    assert bundle_title(titled) == "Demo · Noctule Corp"
    assert bundle_title(untitled) is None
    assert bundle_title(tmp_path / "missing") is None


def test_a_bundle_whose_root_index_has_malformed_front_matter_has_no_title(tmp_path):
    (tmp_path / "index.md").write_text('---\ntitle: "unclosed\n  - [\n---\n', encoding="utf-8")

    assert bundle_title(tmp_path) is None


def test_loader_keeps_at_most_the_maximum_tags_and_drops_overlong_ones(tmp_path: Path) -> None:
    tags = ["x" * (MAXIMUM_TAG_CHARACTERS + 1), *(f"tag{number}" for number in range(60))]
    (tmp_path / "many.md").write_text(f"---\ntags: [{', '.join(tags)}]\n---\nBody.\n")

    concept = load_bundle(tmp_path).concepts[0]

    assert concept.tags == tuple(f"tag{number}" for number in range(MAXIMUM_TAGS))
