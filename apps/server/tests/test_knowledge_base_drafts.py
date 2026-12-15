from __future__ import annotations

import asyncio
import io
import time
import zipfile
from pathlib import Path
from typing import override

import pytest
from fastapi.testclient import TestClient

from ragson_sdk.authoring.schemas import (
    COMPOSITION_STEP_CLUSTERING,
    DRAFT_STEP_WRITING,
    BundleComposerName,
)
from ragson_sdk.conversion.formats import EXTENSION_FORMATS
from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.graph_stores.errors import GraphStoreOperationError
from ragson_sdk.integrations.okf_schema.bundle_validator import OKFSchemaBundleValidator
from ragson_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from ragson_sdk.knowledge.schemas import KnowledgeBaseSource
from ragson_sdk.tables.schemas import TabularStrategy
from ragson_sdk.testing.embeddings import FakeEmbeddingModel
from ragson_sdk.testing.graph_stores import FakeGraphStore
from ragson_sdk.testing.language_models import FakeLanguageModel
from ragson_sdk.testing.schemas import StoredCollection
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.naming import collection_name_for, collection_name_prefix_for
from ragson_server.api.knowledge_bases.dependencies import get_organiser_model_resolver
from ragson_server.application.knowledge_base_drafts import service as draft_service
from ragson_server.application.knowledge_base_drafts.errors import (
    DraftInProgressError,
    InvalidKnowledgeBaseIdError,
    KnowledgeBaseIdConflictError,
)
from ragson_server.application.knowledge_base_drafts.organisers import (
    ComposerModels,
    OrganiserModelResolver,
)
from ragson_server.application.knowledge_base_drafts.registry import KnowledgeBaseDraftRegistry
from ragson_server.application.knowledge_base_drafts.schemas import (
    DRAFT_STEP_CONVERTING,
    DRAFT_STEP_VALIDATING,
    DraftOrganiser,
    DraftOrganiserInfo,
    DraftStatus,
    KnowledgeBaseDraft,
    KnowledgeBaseUploadPaths,
    UploadManifest,
)
from ragson_server.application.knowledge_base_drafts.service import (
    KnowledgeBaseDraftService,
    discard_stale_drafts,
)
from ragson_server.application.knowledge_base_drafts.storage import (
    ensure_valid_knowledge_base_id,
    read_upload_manifest,
    sanitize_file_name,
)
from ragson_server.application.providers.role_schemas import ProviderSelection
from ragson_server.application.providers.schemas import ResolvedRoleKey
from ragson_server.composition import (
    get_bundle_validators,
    get_document_converter,
    get_pdf_pages,
    get_vector_store_targets,
)
from ragson_server.infrastructure.local_models.errors import LocalModelNotDownloadedError
from tests.conftest import (
    DEMO_KNOWLEDGE_BASE_ID,
    TestHarness,
    build_harness,
    two_store_targets,
    write_demo_bundle,
)
from tests.test_api_e2e import make_client

DRAFT_POLL_INTERVAL_SECONDS = 0.05
SETTLED_STATUSES = ("ready", "failed", "published")
UPLOADED_ID = "team_handbook"

HANDBOOK_MARKDOWN = """# Team handbook

The handbook explains how the team works day to day.

## Annual leave

Every employee has twenty-three days of annual leave per calendar year. Leave requests go to
the line manager at least two weeks ahead. Unused days carry over until the end of March.

## Expense reports

Expense reports are filed within thirty days with an itemised receipt for each purchase.
Travel, hotels and meals follow the travel policy limits.

## How to request a laptop

1. Open the IT portal
2. Select the hardware catalogue
3. Click request and add a justification
"""

ONBOARDING_TEXT = """Onboarding starts with a security briefing on the first morning.

New starters receive their badge, laptop and accounts before lunch.

The buddy programme pairs every newcomer with a colleague for the first month."""


class UnreachableGraphStore(FakeGraphStore):
    @override
    async def _delete_knowledge_base(self, knowledge_base_id: str) -> None:
        raise GraphStoreOperationError(
            client="graph", operation="delete_knowledge_base", cause="connection refused"
        )


def _client(
    tmp_path: Path, graph_store: FakeGraphStore | None = None, **settings_overrides: object
) -> tuple[TestClient, TestHarness]:
    write_demo_bundle(tmp_path / "knowledge_bases" / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(
        tmp_path / "knowledge_bases", graph_store=graph_store, **settings_overrides
    )
    client, harness = make_client(tmp_path / "knowledge_bases", harness=harness)
    client.app.dependency_overrides[get_bundle_validators] = lambda: (  # pyright: ignore[reportAttributeAccessIssue]
        OKFSchemaBundleValidator(),
    )
    return client, harness


def _upload(
    client: TestClient,
    knowledge_base_id: str,
    files: list[tuple[str, bytes]],
    *,
    title: str | None = "Team handbook",
):
    return client.post(
        f"/knowledge-bases/{knowledge_base_id}/draft",
        data={"title": title} if title else {},
        files=[("files", (name, content)) for name, content in files],
    )


def _wait_for_draft(client: TestClient, knowledge_base_id: str, timeout_seconds: float = 30.0):
    deadline = time.monotonic() + timeout_seconds
    while time.monotonic() < deadline:
        draft = client.get(f"/knowledge-bases/{knowledge_base_id}/draft").json()
        if draft["status"] in SETTLED_STATUSES:
            return draft
        time.sleep(DRAFT_POLL_INTERVAL_SECONDS)
    raise TimeoutError(f"draft of {knowledge_base_id} did not settle")


def _upload_paths(harness: TestHarness, knowledge_base_id: str) -> KnowledgeBaseUploadPaths:
    return KnowledgeBaseUploadPaths(
        root=harness.settings.knowledge_base_uploads_directory / knowledge_base_id
    )


def _create_published_knowledge_base(
    client: TestClient, knowledge_base_id: str = UPLOADED_ID
) -> dict:
    assert (
        _upload(
            client, knowledge_base_id, [("handbook.md", HANDBOOK_MARKDOWN.encode())]
        ).status_code
        == 202
    )
    assert _wait_for_draft(client, knowledge_base_id)["status"] == "ready"
    return client.post(f"/knowledge-bases/{knowledge_base_id}/draft/publish").json()


def test_upload_previews_validates_and_publishes_an_okf_bundle(tmp_path):
    client, harness = _client(tmp_path)
    with client:
        response = _upload(
            client,
            UPLOADED_ID,
            [
                ("handbook.md", HANDBOOK_MARKDOWN.encode()),
                ("onboarding notes.txt", ONBOARDING_TEXT.encode()),
                ("whiteboard.png", b"\x89PNG fake image bytes"),
            ],
        )
        assert response.status_code == 202
        assert response.json()["mode"] == "create"

        draft = _wait_for_draft(client, UPLOADED_ID)
        assert draft["status"] == "ready", draft["error"]
        outcomes = {outcome["file_name"]: outcome for outcome in draft["files"]}
        assert outcomes["onboarding_notes.txt"]["status"] == "converted"
        assert outcomes["whiteboard.png"]["status"] == "skipped"
        assert "OCR" in outcomes["whiteboard.png"]["limitation_message"]
        assert draft["validators_run"] == ["okf_schema"]
        assert not [finding for finding in draft["findings"] if finding["severity"] == "error"]
        tree = {entry["path"]: entry for entry in draft["tree"]}
        assert {"index.md", "log.md", "handbook.md", "onboarding_notes.txt"} <= set(tree)
        assert {entry["kind"] for entry in draft["tree"]} == {"asset", "index", "log"}
        assert tree["handbook.md"]["concept_type"] == "guide"
        assert tree["whiteboard.png"]["parsed"] is False

        log = client.get(f"/knowledge-bases/{UPLOADED_ID}/draft/files/log.md").json()
        assert "whiteboard.png" in log["content"]
        traversal = client.get(f"/knowledge-bases/{UPLOADED_ID}/draft/files/..%2Fupload.json")
        assert traversal.status_code == 404

        published = client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish")
        assert published.status_code == 200
        assert published.json()["status"] == "published"

        listing = {item["id"]: item for item in client.get("/knowledge-bases").json()}
        assert listing[UPLOADED_ID]["origin"] == "uploaded"
        assert listing[UPLOADED_ID]["ingested"] is False
        assert listing[DEMO_KNOWLEDGE_BASE_ID]["origin"] == "built_in"

    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(
            knowledge_base_id=UPLOADED_ID,
            root=harness.settings.knowledge_bases_directory / UPLOADED_ID,
        )
    )
    assert sorted(concept.asset_path or "" for concept in bundle.concepts) == [
        "handbook.md",
        "onboarding_notes.txt",
        "whiteboard.png",
    ]
    bundle_root = harness.settings.knowledge_bases_directory / UPLOADED_ID
    assert (bundle_root / "handbook.md").read_bytes() == HANDBOOK_MARKDOWN.encode()
    assert (bundle_root / ".parsed" / "handbook.md.md").is_file()
    paths = _upload_paths(harness, UPLOADED_ID)
    assert sorted(path.name for path in paths.root.iterdir()) == ["upload.json"]
    manifest = read_upload_manifest(paths)
    assert manifest is not None
    assert {document.asset_path for document in manifest.documents} == {
        "handbook.md",
        "onboarding_notes.txt",
        "whiteboard.png",
    }


def test_adding_documents_regenerates_and_reports_duplicates(tmp_path):
    client, harness = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)
        response = _upload(
            client,
            UPLOADED_ID,
            [
                ("handbook.md", HANDBOOK_MARKDOWN.encode()),
                ("onboarding.txt", ONBOARDING_TEXT.encode()),
            ],
            title="Ignored title",
        )
        assert response.status_code == 202
        assert response.json()["mode"] == "add_documents"
        assert response.json()["title"] == "Team handbook"

        draft = _wait_for_draft(client, UPLOADED_ID)
        assert draft["status"] == "ready", draft["error"]
        outcomes = {outcome["file_name"]: outcome for outcome in draft["files"]}
        assert outcomes["handbook.md"]["is_new"] is False
        assert outcomes["handbook-2.md"]["duplicate_of"] == "handbook.md"
        assert outcomes["onboarding.txt"]["status"] == "converted"
        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish").status_code == 200
        assert client.get(f"/knowledge-bases/{UPLOADED_ID}/draft").status_code == 404

    manifest = read_upload_manifest(_upload_paths(harness, UPLOADED_ID))
    assert manifest is not None
    assert sorted(document.asset_path or "" for document in manifest.documents) == [
        "handbook.md",
        "onboarding.txt",
    ]
    bundle_root = harness.settings.knowledge_bases_directory / UPLOADED_ID
    assert (bundle_root / "onboarding.txt").read_bytes() == ONBOARDING_TEXT.encode()
    assert (bundle_root / "handbook.md").read_bytes() == HANDBOOK_MARKDOWN.encode()


def test_invalid_uploads_are_rejected_with_precise_status_codes(tmp_path):
    client, _ = _client(tmp_path, upload_max_file_bytes=64)
    markdown = [("notes.md", b"# Notes\n\nShort.")]
    with client:
        assert _upload(client, DEMO_KNOWLEDGE_BASE_ID, markdown).status_code == 409
        assert _upload(client, "Bad-Id", markdown).status_code == 422
        assert _upload(client, "demo", markdown).status_code == 409
        assert _upload(client, "fresh_kb", [("archive.zip", b"PK")]).status_code == 415
        oversized = _upload(client, "fresh_kb", [("big.md", b"x" * 65)])
        assert oversized.status_code == 413
        assert client.get("/knowledge-bases/fresh_kb/draft").status_code == 404


def test_an_unpublished_draft_reserves_its_collection_prefix(tmp_path):
    client, _ = _client(tmp_path)
    markdown = [("notes.md", HANDBOOK_MARKDOWN.encode())]
    with client:
        assert _upload(client, "acme_docs", markdown).status_code == 202
        assert _wait_for_draft(client, "acme_docs")["status"] == "ready"
        assert _upload(client, "acme", markdown).status_code == 409


def test_upload_over_the_total_limit_is_rejected_before_parsing(tmp_path):
    client, _ = _client(tmp_path, upload_max_total_bytes=1)
    with client:
        response = _upload(client, "fresh_kb", [("big.md", b"x" * (2 * 1024 * 1024))])
        assert response.status_code == 413


def test_a_draft_of_only_images_keeps_them_and_can_be_discarded(tmp_path):
    client, harness = _client(tmp_path)
    with client:
        assert _upload(client, "pictures", [("scan.png", b"png")]).status_code == 202
        draft = _wait_for_draft(client, "pictures")
        assert draft["status"] == "ready", draft["error"]
        assert draft["files"][0]["limitation"] == "image_text_extraction_unsupported"
        (image,) = [entry for entry in draft["tree"] if entry["kind"] == "asset"]
        assert (image["path"], image["parsed"]) == ("scan.png", False)

        assert client.delete("/knowledge-bases/pictures/draft").status_code == 204
        assert client.get("/knowledge-bases/pictures/draft").status_code == 404
    assert not _upload_paths(harness, "pictures").root.exists()


async def test_deleting_a_knowledge_base_removes_its_collections_from_every_vector_store(tmp_path):
    client, harness = _client(tmp_path)
    second_store = FakeVectorStore()
    second_store.collections[
        collection_name_for(UPLOADED_ID, "another-model", "recursive-120-20")
    ] = StoredCollection()
    client.app.dependency_overrides[get_vector_store_targets] = lambda: two_store_targets(  # pyright: ignore[reportAttributeAccessIssue]
        harness, second_store
    )
    with client:
        _create_published_knowledge_base(client)
        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/ingest").status_code == 200
        assert client.delete(f"/knowledge-bases/{UPLOADED_ID}").status_code == 204

    collection_prefix = f"{collection_name_prefix_for(UPLOADED_ID)}_"
    for store in (harness.vector_store, second_store):
        assert not [
            collection
            for collection in await store.list_collections()
            if collection.startswith(collection_prefix)
        ]


async def test_deleting_an_uploaded_knowledge_base_removes_every_trace(tmp_path):
    client, harness = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)
        ingest = client.post(f"/knowledge-bases/{UPLOADED_ID}/ingest")
        assert ingest.status_code == 200
        cached_parses = harness.settings.document_parses_directory / UPLOADED_ID
        (cached_parses / "docling").mkdir(parents=True)
        testset = client.post(
            "/testsets",
            json={
                "name": "Handbook questions",
                "knowledge_base_ids": [UPLOADED_ID, DEMO_KNOWLEDGE_BASE_ID],
                "cases": [],
            },
        ).json()

        assert client.delete(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}").status_code == 409
        assert client.delete("/knowledge-bases/unknown_kb").status_code == 404
        assert client.delete(f"/knowledge-bases/{UPLOADED_ID}").status_code == 204

        assert not cached_parses.exists()
        listing = [item["id"] for item in client.get("/knowledge-bases").json()]
        assert listing == [DEMO_KNOWLEDGE_BASE_ID]
        remaining = client.get(f"/testsets/{testset['testset_id']}").json()
        assert remaining["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]

    collection_prefix = f"{collection_name_prefix_for(UPLOADED_ID)}_"
    assert not [
        collection
        for collection in await harness.vector_store.list_collections()
        if collection.startswith(collection_prefix)
    ]
    assert not [
        collection
        for collection in await harness.lexical_store.list_collections()
        if collection.startswith(collection_prefix)
    ]
    assert not (harness.settings.knowledge_bases_directory / UPLOADED_ID).exists()
    assert not _upload_paths(harness, UPLOADED_ID).root.exists()


def test_batch_delete_removes_every_uploaded_knowledge_base(tmp_path):
    second_id = "second_handbook"
    client, _ = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)
        _create_published_knowledge_base(client, second_id)
        response = client.post(
            "/knowledge-bases/batch-delete", json={"knowledge_base_ids": [UPLOADED_ID, second_id]}
        )
        listing = [item["id"] for item in client.get("/knowledge-bases").json()]

    assert response.status_code == 200, response.text
    assert response.json() == {"deleted": [UPLOADED_ID, second_id], "failures": []}
    assert listing == [DEMO_KNOWLEDGE_BASE_ID]


def test_batch_delete_refuses_built_in_and_unknown_knowledge_bases(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)
        single_built_in = client.delete(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}")
        single_unknown = client.delete("/knowledge-bases/unknown_kb")
        response = client.post(
            "/knowledge-bases/batch-delete",
            json={"knowledge_base_ids": [DEMO_KNOWLEDGE_BASE_ID, "unknown_kb", UPLOADED_ID]},
        )
        listing = [item["id"] for item in client.get("/knowledge-bases").json()]

    assert response.status_code == 200, response.text
    assert response.json() == {
        "deleted": [UPLOADED_ID],
        "failures": [
            {"id": DEMO_KNOWLEDGE_BASE_ID, "detail": single_built_in.json()["detail"]},
            {"id": "unknown_kb", "detail": single_unknown.json()["detail"]},
        ],
    }
    assert listing == [DEMO_KNOWLEDGE_BASE_ID]


def test_batch_delete_rejects_an_empty_knowledge_base_list(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        response = client.post("/knowledge-bases/batch-delete", json={"knowledge_base_ids": []})

    assert response.status_code == 422


def test_an_unreachable_graph_store_does_not_block_deletion(tmp_path):
    client, harness = _client(tmp_path, graph_store=UnreachableGraphStore())
    with client:
        _create_published_knowledge_base(client)
        assert client.delete(f"/knowledge-bases/{UPLOADED_ID}").status_code == 204
    assert not (harness.settings.knowledge_bases_directory / UPLOADED_ID).exists()


def test_stale_drafts_and_publish_leftovers_are_removed_on_boot(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    settings = harness.settings
    abandoned = KnowledgeBaseUploadPaths(
        root=settings.knowledge_base_uploads_directory / "abandoned"
    )
    abandoned.draft_originals.mkdir(parents=True)
    published = KnowledgeBaseUploadPaths(root=settings.knowledge_base_uploads_directory / "kept")
    published.draft_bundle.mkdir(parents=True)
    published.manifest.write_text("{}", encoding="utf-8")
    leftover = settings.knowledge_bases_directory / ".kept.publishing"
    leftover.mkdir(parents=True)

    discard_stale_drafts(settings)

    assert not abandoned.root.exists()
    assert (settings.knowledge_bases_directory / "kept").is_dir()
    assert published.manifest.is_file()
    assert not published.draft.exists()
    assert not leftover.exists()


def test_knowledge_base_ids_must_not_collide_in_collection_names():
    ensure_valid_knowledge_base_id("handbook", ["noctule_corp"])
    for conflicting in ("noctule", "noctule_corp_extra"):
        with pytest.raises(KnowledgeBaseIdConflictError):
            ensure_valid_knowledge_base_id(conflicting, ["noctule_corp"])
    with pytest.raises(InvalidKnowledgeBaseIdError):
        ensure_valid_knowledge_base_id("x" * 38, [])


def test_uploaded_file_names_are_sanitized_and_deduplicated():
    assert sanitize_file_name("../../etc/passwd.md", []) == "passwd.md"
    assert sanitize_file_name("C:\\Users\\me\\Report Q1.pdf", []) == "Report_Q1.pdf"
    assert sanitize_file_name("notes.md", ["NOTES.md"]) == "notes-2.md"
    assert sanitize_file_name(".hidden.txt", []) == "hidden.txt"
    assert len(sanitize_file_name(f"{'x' * 400}.pdf", [])) == 154


IMPORTED_ID = "imported_wiki"


class FakeOrganisers:
    def __init__(self) -> None:
        self.language_model = FakeLanguageModel()

    async def resolved_organiser(
        self, composer: BundleComposerName, language_model: ProviderSelection | None
    ) -> DraftOrganiser:
        if composer is BundleComposerName.SEMANTIC_TOPIC:
            return DraftOrganiser(composer=composer, embedding_model="fake-embeddings")
        if composer is BundleComposerName.AGENTIC:
            return DraftOrganiser(
                composer=composer,
                language_model=language_model
                or ProviderSelection(connection_id="fake", model="fake-chat"),
            )
        return DraftOrganiser(composer=composer)

    async def models_for(self, organiser: DraftOrganiser) -> ComposerModels:
        return ComposerModels(
            embedding_model=FakeEmbeddingModel(), language_model=self.language_model
        )

    async def organisers(self) -> list[DraftOrganiserInfo]:
        return [
            DraftOrganiserInfo(composer=BundleComposerName.SEMANTIC_TOPIC, available=True),
            DraftOrganiserInfo(
                composer=BundleComposerName.AGENTIC,
                available=False,
                unavailable_reason="no language model",
            ),
        ]


def _organised_client(tmp_path: Path) -> tuple[TestClient, TestHarness, FakeOrganisers]:
    client, harness = _client(tmp_path)
    organisers = FakeOrganisers()
    client.app.dependency_overrides[get_organiser_model_resolver] = lambda: organisers  # pyright: ignore[reportAttributeAccessIssue]
    return client, harness, organisers


def _bundle_files(tmp_path: Path) -> dict[str, bytes]:
    bundle_root = tmp_path / "source-bundle"
    write_demo_bundle(bundle_root)
    (bundle_root / "index.md").write_text(
        '---\nokf_version: "0.2"\n---\n\n# Wiki\n\n- [BM25](concepts/bm25.md)\n',
        encoding="utf-8",
    )
    (bundle_root / "log.md").write_text("# Change log\n\n- 2026-10-01: First import.\n")
    return {
        path.relative_to(bundle_root).as_posix(): path.read_bytes()
        for path in sorted(bundle_root.rglob("*"))
        if path.is_file()
    }


def _zipped(files: dict[str, bytes]) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return buffer.getvalue()


async def _import(client: TestClient, knowledge_base_id: str, files, relative_paths=()):
    return client.post(
        f"/knowledge-bases/{knowledge_base_id}/draft/import",
        data={"title": "Imported wiki", "relative_paths": list(relative_paths)},
        files=[("files", (name, content)) for name, content in files],
    )


def test_semantic_and_agentic_organisers_build_reviewable_drafts(tmp_path):
    client, harness, _ = _organised_client(tmp_path)
    with client:
        semantic = client.post(
            f"/knowledge-bases/{UPLOADED_ID}/draft",
            data={"title": "Team handbook", "composer": "semantic_topic"},
            files=[("files", ("handbook.md", HANDBOOK_MARKDOWN.encode()))],
        )
        assert semantic.status_code == 202
        draft = _wait_for_draft(client, UPLOADED_ID)
        assert draft["status"] == "ready"
        assert draft["composer"] == "semantic_topic"
        assert draft["embedding_model"] == "fake-embeddings"
        client.delete(f"/knowledge-bases/{UPLOADED_ID}/draft")

        agentic = client.post(
            f"/knowledge-bases/{UPLOADED_ID}/draft",
            data={
                "title": "Team handbook",
                "composer": "agentic",
                "llm_connection_id": "openrouter",
                "llm_model": "some-model",
            },
            files=[("files", ("handbook.md", HANDBOOK_MARKDOWN.encode()))],
        )
        assert agentic.status_code == 202
        draft = _wait_for_draft(client, UPLOADED_ID)
        assert draft["status"] == "ready", draft["error"]
        assert draft["layout"] == "agent_folders"
        assert draft["language_model"] == {"connection_id": "openrouter", "model": "some-model"}
        assert draft["usage"]["prompt_tokens"] > 0
        assert any(entry["path"] == "topics/handbook.md" for entry in draft["tree"])

        published = client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish").json()
        assert published["status"] == "published"
        manifest = read_upload_manifest(_upload_paths(harness, UPLOADED_ID))
        assert manifest is not None
        assert manifest.composer is BundleComposerName.AGENTIC
        assert manifest.language_model == ProviderSelection(
            connection_id="openrouter", model="some-model"
        )

        incomplete = client.post(
            "/knowledge-bases/another_one/draft",
            data={"composer": "agentic", "llm_model": "some-model"},
            files=[("files", ("handbook.md", HANDBOOK_MARKDOWN.encode()))],
        )
        assert incomplete.status_code == 422
        assert client.get("/knowledge-bases/organisers").json()[1]["available"] is False


async def test_an_okf_zip_is_imported_kept_as_uploaded_and_deletable(tmp_path):
    client, harness, _ = _organised_client(tmp_path)
    files = {f"wiki/{name}": content for name, content in _bundle_files(tmp_path).items()}
    files["wiki/diagram.png"] = b"png"
    files["../escape.md"] = b"# Escape"
    with client:
        response = await _import(client, IMPORTED_ID, [("wiki.zip", _zipped(files))])
        assert response.status_code == 202
        draft = _wait_for_draft(client, IMPORTED_ID)
        assert draft["status"] == "ready", draft["error"]
        assert draft["mode"] == "import_bundle"
        assert draft["composer"] is None
        assert set(draft["ignored_files"]) == {"../escape.md"}
        concept_paths = {entry["path"] for entry in draft["tree"] if entry["kind"] == "concept"}
        assert "concepts/reranking.md" in concept_paths

        assert client.post(f"/knowledge-bases/{IMPORTED_ID}/draft/publish").status_code == 200
        bundle_root = harness.settings.knowledge_bases_directory / IMPORTED_ID
        assert (bundle_root / "concepts" / "reranking.md").is_file()
        assert (bundle_root / "diagram.png").read_bytes() == b"png"
        origins = {kb["id"]: kb["origin"] for kb in client.get("/knowledge-bases").json()}
        assert origins[IMPORTED_ID] == "imported"

        add_documents = _upload(client, IMPORTED_ID, [("handbook.md", HANDBOOK_MARKDOWN.encode())])
        assert add_documents.status_code == 409
        assert (
            await _import(client, IMPORTED_ID, [("wiki.zip", _zipped(files))])
        ).status_code == 409

        assert client.delete(f"/knowledge-bases/{IMPORTED_ID}").status_code == 204
        assert not bundle_root.exists()


NOTES_METADATA = (
    '---\ntype: reference\ntitle: "Notes"\nresource: "notes.txt"\n---\n\nThe team notes.\n'
)


async def test_an_imported_asset_is_kept_and_parsed_for_the_indexes(tmp_path):
    client, harness, _ = _organised_client(tmp_path)
    files = _bundle_files(tmp_path)
    files["notes café.txt"] = ONBOARDING_TEXT.encode()
    files["notes.txt.md"] = NOTES_METADATA.replace("notes.txt", "notes café.txt").encode()
    with client:
        assert (
            await _import(client, IMPORTED_ID, [("wiki.zip", _zipped(files))])
        ).status_code == 202
        draft = _wait_for_draft(client, IMPORTED_ID)
        assert draft["status"] == "ready", draft["error"]
        tree = {entry["path"]: entry for entry in draft["tree"]}
        assert tree["notes café.txt"]["kind"] == "asset"
        assert tree["notes café.txt"]["parsed"] is True
        assert client.post(f"/knowledge-bases/{IMPORTED_ID}/draft/publish").status_code == 200

    bundle_root = harness.settings.knowledge_bases_directory / IMPORTED_ID
    assert (bundle_root / "notes café.txt").read_bytes() == ONBOARDING_TEXT.encode()
    bundle = OKFKnowledgeBaseLoader().load(
        KnowledgeBaseSource(knowledge_base_id=IMPORTED_ID, root=bundle_root)
    )
    notes = next(concept for concept in bundle.concepts if concept.path == "notes.txt.md")
    assert notes.asset_path == "notes café.txt"
    assert "security briefing" in notes.body


async def test_a_dropped_folder_is_imported_from_relative_paths(tmp_path):
    client, _, _ = _organised_client(tmp_path)
    bundle = _bundle_files(tmp_path)
    with client:
        response = await _import(
            client,
            IMPORTED_ID,
            [(name.rsplit("/", 1)[-1], content) for name, content in bundle.items()],
            relative_paths=[f"source-bundle/{name}" for name in bundle],
        )
        assert response.status_code == 202
        draft = _wait_for_draft(client, IMPORTED_ID)
        assert draft["status"] == "ready", draft["error"]
        assert any(entry["path"] == "index.md" for entry in draft["tree"])


async def test_a_bundle_without_a_root_index_fails_with_a_reason(tmp_path):
    client, _, _ = _organised_client(tmp_path)
    with client:
        archive = _zipped({"a/notes.md": b"# Notes", "b/more.md": b"# More"})
        assert (await _import(client, IMPORTED_ID, [("notes.zip", archive)])).status_code == 202
        draft = _wait_for_draft(client, IMPORTED_ID)
        assert draft["status"] == "failed"
        assert "no index.md" in draft["error"]
        not_a_zip = await _import(client, "broken_zip", [("broken.zip", b"not a zip")])
        assert not_a_zip.status_code == 202
        assert "not a valid .zip" in _wait_for_draft(client, "broken_zip")["error"]


async def test_a_draft_reports_converting_then_composing_then_validating_progress(tmp_path, mocker):
    recorded = mocker.patch.object(
        draft_service,
        "_record_draft_progress",
        side_effect=draft_service._record_draft_progress,  # pyright: ignore[reportPrivateUsage]
    )
    client, _, _ = _organised_client(tmp_path)
    with client:
        client.post(
            f"/knowledge-bases/{UPLOADED_ID}/draft",
            data={"title": "Team handbook", "composer": "semantic_topic"},
            files=[("files", ("handbook.md", HANDBOOK_MARKDOWN.encode()))],
        )
        draft = _wait_for_draft(client, UPLOADED_ID)

    updates: list[ProgressUpdate] = [call.args[1] for call in recorded.call_args_list]
    steps = list(dict.fromkeys(update.step for update in updates))
    assert steps == [
        DRAFT_STEP_CONVERTING,
        COMPOSITION_STEP_CLUSTERING,
        DRAFT_STEP_WRITING,
        DRAFT_STEP_VALIDATING,
    ]
    assert updates[0] == ProgressUpdate(step=DRAFT_STEP_CONVERTING, done=0, total=1)
    assert updates[-1].done == updates[-1].total
    assert draft["status"] == "ready"
    assert draft["progress"] is None


class StubResolver:
    async def resolve_embedding(self, selection):
        raise LocalModelNotDownloadedError(model_id=selection.model)

    async def resolve_tool_calling_language_model(self, selection):
        return ResolvedRoleKey(connection_id="openrouter", revision=1, model="default-chat")


async def test_organisers_report_why_one_is_unavailable(tmp_path):
    harness = build_harness(tmp_path / "knowledge_bases")
    organisers = OrganiserModelResolver(
        resolver=StubResolver(),  # pyright: ignore[reportArgumentType]
        factory=None,  # pyright: ignore[reportArgumentType]
        settings=harness.settings,
    )

    semantic, agentic = await organisers.organisers()

    assert semantic.available is False
    assert semantic.needs_model_download is True
    assert semantic.model == harness.settings.authoring_embedding_model
    assert agentic.available is True
    assert (agentic.model, agentic.connection_id) == ("default-chat", "openrouter")


class SlowUpload:
    filename = "handbook.md"

    def __init__(self, *, failure: Exception | None = None) -> None:
        self._failure = failure
        self._chunks = [HANDBOOK_MARKDOWN.encode(), b""]

    async def read(self, _size: int) -> bytes:
        await asyncio.sleep(0.01)
        if self._failure is not None:
            raise self._failure
        return self._chunks.pop(0)


def _draft_service(tmp_path: Path) -> tuple[KnowledgeBaseDraftService, KnowledgeBaseDraftRegistry]:
    harness = build_harness(tmp_path / "knowledge_bases")
    registry = KnowledgeBaseDraftRegistry()
    service = KnowledgeBaseDraftService(
        settings=harness.settings,
        registry=registry,
        converter=get_document_converter(),
        parses=harness.document_parses,
        pdf_pages=get_pdf_pages(),
        validators=(OKFSchemaBundleValidator(),),
        organisers=FakeOrganisers(),  # pyright: ignore[reportArgumentType]
        tracing=harness.tracing,
    )
    return service, registry


async def test_two_drafts_at_the_same_time_start_one(tmp_path):
    service, registry = _draft_service(tmp_path)

    outcomes = await asyncio.gather(
        *(service.start_draft(UPLOADED_ID, title="T", uploads=[SlowUpload()]) for _ in range(2)),
        return_exceptions=True,
    )
    await registry.cancel_running()

    assert [type(outcome) for outcome in outcomes] == [KnowledgeBaseDraft, DraftInProgressError]


async def test_a_ready_draft_is_not_published_while_a_new_upload_replaces_it(tmp_path):
    service, registry = _draft_service(tmp_path)
    draft = await service.start_draft(UPLOADED_ID, title="T", uploads=[SlowUpload()])
    async with asyncio.timeout(30):
        while draft.status is not DraftStatus.READY:
            await asyncio.sleep(0.01)

    with registry.reserved(UPLOADED_ID), pytest.raises(DraftInProgressError):
        await service.publish_draft(UPLOADED_ID, reindex_lock=asyncio.Lock())

    assert draft.status is DraftStatus.READY


async def test_a_failed_upload_leaves_the_knowledge_base_free(tmp_path):
    service, registry = _draft_service(tmp_path)

    with pytest.raises(OSError, match="disk full"):
        await service.start_draft(
            UPLOADED_ID, title="T", uploads=[SlowUpload(failure=OSError("disk full"))]
        )
    retried = await service.start_draft(UPLOADED_ID, title="T", uploads=[SlowUpload()])
    await registry.cancel_running()

    assert retried.knowledge_base_id == UPLOADED_ID


async def test_a_shutdown_settles_a_draft_that_still_runs(tmp_path):
    service, registry = _draft_service(tmp_path)
    draft = await service.start_draft(UPLOADED_ID, title="T", uploads=[SlowUpload()])
    await asyncio.sleep(0)

    await registry.cancel_running()

    assert draft.status is DraftStatus.FAILED
    assert registry.is_active(UPLOADED_ID) is False


TRAVEL_EXPENSES_CSV = b"""Expense ID,Date,Category,Amount USD,Status
EXP-1001,2026-03-14,Hotel,412.10,Approved
EXP-1002,2026-04-02,Taxi,12.40,Pending
EXP-1003,2026-10-31,Hotel,87.90,Approved
"""


async def test_spreadsheets_are_kept_unchanged_with_a_parse_and_no_tables(tmp_path):
    client, harness = _client(tmp_path)
    paths = _upload_paths(harness, UPLOADED_ID)
    with client:
        _upload(
            client,
            UPLOADED_ID,
            [("handbook.md", HANDBOOK_MARKDOWN.encode()), ("travel.csv", TRAVEL_EXPENSES_CSV)],
        )
        draft = _wait_for_draft(client, UPLOADED_ID)
        assert draft["status"] == "ready", draft["error"]
        tree = {entry["path"]: entry for entry in draft["tree"]}
        assert tree["travel.csv"]["concept_type"] == "reference"
        assert tree["travel.csv"]["format"] == "csv"
        assert tree["travel.csv"]["parsed"] is True
        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish").status_code == 200
        knowledge_bases = {
            knowledge_base["id"]: knowledge_base
            for knowledge_base in client.get("/knowledge-bases").json()
        }
        published = knowledge_bases[UPLOADED_ID]
        assert published["composer"] == draft["composer"]
        assert {source["file_name"] for source in published["source_files"]} == {
            "handbook.md",
            "travel.csv",
        }
        assert knowledge_bases[DEMO_KNOWLEDGE_BASE_ID]["source_files"] == []

    bundle_root = harness.settings.knowledge_bases_directory / UPLOADED_ID
    assert (bundle_root / "travel.csv").read_bytes() == TRAVEL_EXPENSES_CSV
    assert not paths.tables_database.exists()
    assert not list(bundle_root.rglob("*.sqlite3"))


def test_file_handling_sends_each_supported_extension_to_one_route(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        handling = client.get("/knowledge-bases/file-handling").json()

    extensions = {route["name"]: set(route["extensions"]) for route in handling["routes"]}
    assert {"pdf", "docx", "html", "md", "txt"} <= extensions["documents"]
    assert {"csv", "xls", "xlsx", "ods"} <= extensions["tables"]
    assert {"png", "jpg"} <= extensions["images"]
    every_extension = [
        extension for route in handling["routes"] for extension in route["extensions"]
    ]
    assert sorted(every_extension) == sorted(EXTENSION_FORMATS)
    assert handling["tabular_strategies"] == ["table_profiles", "rows_as_text"]
    assert handling["default_tabular_strategy"] == "table_profiles"


def test_the_default_table_strategy_comes_from_the_settings(tmp_path):
    client, _ = _client(tmp_path, default_tabular_strategy=TabularStrategy.ROWS_AS_TEXT)
    with client:
        handling = client.get("/knowledge-bases/file-handling").json()
    assert handling["default_tabular_strategy"] == "rows_as_text"


def test_a_draft_and_its_manifest_no_longer_carry_a_table_strategy(tmp_path):
    client, harness = _client(tmp_path)
    with client:
        _upload(client, UPLOADED_ID, [("travel.csv", TRAVEL_EXPENSES_CSV)])
        draft = _wait_for_draft(client, UPLOADED_ID)
        assert "tabular_strategy" not in draft
        assert client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish").status_code == 200
        published = next(
            knowledge_base
            for knowledge_base in client.get("/knowledge-bases").json()
            if knowledge_base["id"] == UPLOADED_ID
        )
        assert "tabular_strategy" not in published
    manifest_text = _upload_paths(harness, UPLOADED_ID).manifest.read_text(encoding="utf-8")
    assert "tabular_strategy" not in manifest_text


def test_manifests_written_with_a_table_strategy_still_load():
    manifest = UploadManifest.model_validate(
        {
            "knowledge_base_id": "legacy",
            "title": "Legacy",
            "composer": "hybrid_topic",
            "tabular_strategy": "rows_as_text",
            "created_at": "2026-01-01T00:00:00Z",
            "updated_at": "2026-01-01T00:00:00Z",
            "documents": [
                {"file_name": "a.md", "format": "markdown", "sha256": "x", "size_bytes": 1}
            ],
            "log": [],
        }
    )
    assert manifest.documents[0].asset_path is None
