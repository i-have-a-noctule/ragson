import hashlib
from datetime import UTC, datetime

from ragson_sdk.authoring.schemas import BundleComposerName
from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import KnowledgeBaseSource
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_server.application.knowledge_base_drafts.legacy_layout import (
    migrate_legacy_knowledge_bases,
)
from ragson_server.application.knowledge_base_drafts.organisers import OrganiserModelResolver
from ragson_server.application.knowledge_base_drafts.schemas import (
    KnowledgeBaseUploadPaths,
    UploadedDocument,
    UploadManifest,
)
from ragson_server.application.knowledge_base_drafts.storage import (
    read_upload_manifest,
    upload_paths,
    write_upload_manifest,
)
from ragson_server.application.knowledge_bases.bootstrap import bootstrap_knowledge_bases
from ragson_server.application.providers.errors import ProviderError
from ragson_server.composition import get_document_converter
from ragson_server.config import Settings
from tests.conftest import TestHarness, build_harness
from tests.test_knowledge_base_drafts import HANDBOOK_MARKDOWN, ONBOARDING_TEXT

CREATED_AT = datetime(2026, 9, 1, tzinfo=UTC)
LEGACY_CONCEPT = (
    "---\ntype: concept\ntitle: Annual leave\n---\n\n# Annual leave\n\nSplit section.\n"
)


class UnreachableResolver:
    def resolve_tool_calling_language_model(self, selection):
        raise ProviderError("the language model provider is unreachable")

    async def resolve_embedding(self, selection):
        raise ProviderError("the embedding provider is unreachable")


def _organisers(settings: Settings) -> OrganiserModelResolver:
    return OrganiserModelResolver(
        resolver=UnreachableResolver(),  # pyright: ignore[reportArgumentType]
        factory=None,  # pyright: ignore[reportArgumentType]
        settings=settings,
    )


def _write_legacy_knowledge_base(
    settings: Settings,
    knowledge_base_id: str,
    originals: dict[str, str],
    *,
    composer: BundleComposerName = BundleComposerName.HYBRID_TOPIC,
    missing_originals: tuple[str, ...] = (),
) -> KnowledgeBaseUploadPaths:
    paths = upload_paths(knowledge_base_id, settings)
    paths.legacy_originals.mkdir(parents=True)
    paths.converted.mkdir()
    paths.tables_database.write_bytes(b"old tables")
    for file_name, text in originals.items():
        if file_name not in missing_originals:
            (paths.legacy_originals / file_name).write_text(text, encoding="utf-8")
    bundle_root = settings.knowledge_bases_directory / knowledge_base_id
    (bundle_root / "leave").mkdir(parents=True)
    (bundle_root / "index.md").write_text('---\nokf_version: "0.2"\n---\n\n# Legacy\n')
    (bundle_root / "leave" / "annual-leave.md").write_text(LEGACY_CONCEPT, encoding="utf-8")
    write_upload_manifest(
        paths,
        UploadManifest(
            knowledge_base_id=knowledge_base_id,
            title="Legacy handbook",
            composer=composer,
            created_at=CREATED_AT,
            updated_at=CREATED_AT,
            documents=tuple(
                UploadedDocument(
                    file_name=file_name,
                    format=DocumentFormat.MARKDOWN
                    if file_name.endswith(".md")
                    else DocumentFormat.TEXT,
                    sha256=hashlib.sha256(text.encode()).hexdigest(),
                    size_bytes=len(text.encode()),
                )
                for file_name, text in originals.items()
            ),
            log=(),
        ),
    )
    return paths


async def _migrate(harness: TestHarness) -> frozenset[str]:
    return await migrate_legacy_knowledge_bases(
        settings=harness.settings,
        converter_of=get_document_converter,
        organisers=_organisers(harness.settings),
        tracing=harness.tracing,
    )


async def test_a_legacy_knowledge_base_is_rebuilt_once_from_its_originals(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    originals = {"handbook.md": HANDBOOK_MARKDOWN, "onboarding.txt": ONBOARDING_TEXT}
    paths = _write_legacy_knowledge_base(
        harness.settings, "legacy", originals, composer=BundleComposerName.AGENTIC
    )

    assert await _migrate(harness) == frozenset({"legacy"})

    bundle_root = harness.settings.knowledge_bases_directory / "legacy"
    assert (bundle_root / "handbook.md").read_text(encoding="utf-8") == HANDBOOK_MARKDOWN
    assert not (bundle_root / "leave" / "annual-leave.md").exists()
    manifest = read_upload_manifest(paths)
    assert manifest is not None
    assert manifest.composer is BundleComposerName.AGENTIC
    assert manifest.created_at == CREATED_AT
    assert {document.asset_path for document in manifest.documents} == set(originals)
    assert sorted(path.name for path in paths.root.iterdir()) == ["upload.json"]
    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id="legacy", root=bundle_root)
    )
    assert sorted(concept.asset_path or "" for concept in bundle.concepts) == sorted(originals)

    assert await _migrate(harness) == frozenset()
    assert (bundle_root / "handbook.md").read_text(encoding="utf-8") == HANDBOOK_MARKDOWN


async def test_built_in_imported_and_new_knowledge_bases_are_not_legacy(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    (harness.settings.knowledge_bases_directory / "built_in").mkdir(parents=True)
    imported = upload_paths("imported", harness.settings)
    (harness.settings.knowledge_bases_directory / "imported").mkdir()
    write_upload_manifest(
        imported,
        UploadManifest(
            knowledge_base_id="imported",
            title="Imported",
            source="okf_bundle",
            composer=None,
            created_at=CREATED_AT,
            updated_at=CREATED_AT,
            documents=(),
            log=(),
        ),
    )

    assert await _migrate(harness) == frozenset()


async def test_a_broken_legacy_knowledge_base_does_not_block_the_others(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    broken = _write_legacy_knowledge_base(
        harness.settings,
        "broken",
        {"handbook.md": HANDBOOK_MARKDOWN},
        missing_originals=("handbook.md",),
    )
    _write_legacy_knowledge_base(harness.settings, "healthy", {"handbook.md": HANDBOOK_MARKDOWN})

    assert await _migrate(harness) == frozenset({"healthy"})

    assert broken.legacy_originals.is_dir()
    assert not broken.draft.exists()
    broken_root = harness.settings.knowledge_bases_directory / "broken"
    assert (broken_root / "leave" / "annual-leave.md").is_file()


async def test_the_boot_rebuilds_the_default_index_of_a_migrated_knowledge_base(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    _write_legacy_knowledge_base(harness.settings, "legacy", {"handbook.md": HANDBOOK_MARKDOWN})
    migrated = await _migrate(harness)

    summary = await bootstrap_knowledge_bases(
        harness.settings,
        harness.pipeline(),
        harness.vector_store,
        harness.graph_store,
        harness.lexical_store,
        tables=harness.knowledge_base_tables,
        default_indexes=harness.default_indexes,
        vector_store_targets=[harness.vector_store_target],
        rebuild_knowledge_base_ids=migrated,
    )

    assert summary.rebuilt == ("legacy",)
    collection = collection_name_for("legacy", FAKE_EMBEDDINGS_MODEL_NAME)
    chunk_paths = {chunk.concept_path for chunk in harness.vector_store.chunks_in(collection)}
    assert chunk_paths == {"handbook.md.md"}
