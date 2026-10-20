from __future__ import annotations

import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from rag_sdk.graph_stores.errors import GraphStoreOperationError
from rag_sdk.integrations.okf_schema.bundle_validator import OKFSchemaBundleValidator
from rag_sdk.knowledge.okf_loader import OKFKnowledgeBaseLoader
from rag_sdk.knowledge.schemas import KnowledgeBaseSource
from rag_sdk.testing.graph_stores import FakeGraphStore
from rag_sdk.vector_stores.naming import collection_name_prefix_for
from rag_server.application.knowledge_base_drafts.errors import (
    InvalidKnowledgeBaseIdError,
    KnowledgeBaseIdConflictError,
)
from rag_server.application.knowledge_base_drafts.schemas import KnowledgeBaseUploadPaths
from rag_server.application.knowledge_base_drafts.service import discard_stale_drafts
from rag_server.application.knowledge_base_drafts.storage import (
    ensure_valid_knowledge_base_id,
    sanitize_file_name,
)
from rag_server.composition import get_bundle_validators
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, TestHarness, build_harness, write_demo_bundle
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
    def _delete_knowledge_base(self, knowledge_base_id: str) -> None:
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


def _create_published_knowledge_base(client: TestClient) -> dict:
    assert (
        _upload(client, UPLOADED_ID, [("handbook.md", HANDBOOK_MARKDOWN.encode())]).status_code
        == 202
    )
    assert _wait_for_draft(client, UPLOADED_ID)["status"] == "ready"
    return client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish").json()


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
        tree_paths = {entry["path"] for entry in draft["tree"]}
        assert {"index.md", "log.md"} <= tree_paths
        guide_entries = [entry for entry in draft["tree"] if entry["concept_type"] == "guide"]
        assert guide_entries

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
    assert len(bundle.concepts) >= 1
    assert all(
        source.resource.startswith("upload://") for c in bundle.concepts for source in c.sources
    )
    paths = _upload_paths(harness, UPLOADED_ID)
    assert paths.manifest.is_file()
    assert not paths.draft.exists()
    assert sorted(path.name for path in paths.originals.iterdir()) == [
        "handbook.md",
        "onboarding_notes.txt",
        "whiteboard.png",
    ]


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

    originals = sorted(
        path.name for path in _upload_paths(harness, UPLOADED_ID).originals.iterdir()
    )
    assert originals == ["handbook.md", "onboarding.txt"]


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


def test_draft_with_only_images_fails_and_can_be_discarded(tmp_path):
    client, harness = _client(tmp_path)
    with client:
        assert _upload(client, "pictures", [("scan.png", b"png")]).status_code == 202
        draft = _wait_for_draft(client, "pictures")
        assert draft["status"] == "failed"
        assert "could be converted" in draft["error"]
        assert draft["files"][0]["limitation"] == "image_text_extraction_unsupported"
        assert client.post("/knowledge-bases/pictures/draft/publish").status_code == 409

        assert client.delete("/knowledge-bases/pictures/draft").status_code == 204
        assert client.get("/knowledge-bases/pictures/draft").status_code == 404
    assert not _upload_paths(harness, "pictures").root.exists()


def test_deleting_an_uploaded_knowledge_base_removes_every_trace(tmp_path):
    client, harness = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)
        ingest = client.post(f"/knowledge-bases/{UPLOADED_ID}/ingest")
        assert ingest.status_code == 200
        dataset = client.post(
            "/datasets",
            json={
                "name": "Handbook questions",
                "knowledge_base_ids": [UPLOADED_ID, DEMO_KNOWLEDGE_BASE_ID],
                "cases": [],
            },
        ).json()

        assert client.delete(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}").status_code == 409
        assert client.delete("/knowledge-bases/unknown_kb").status_code == 404
        assert client.delete(f"/knowledge-bases/{UPLOADED_ID}").status_code == 204

        listing = [item["id"] for item in client.get("/knowledge-bases").json()]
        assert listing == [DEMO_KNOWLEDGE_BASE_ID]
        remaining = client.get(f"/datasets/{dataset['dataset_id']}").json()
        assert remaining["knowledge_base_ids"] == [DEMO_KNOWLEDGE_BASE_ID]

    collection_prefix = f"{collection_name_prefix_for(UPLOADED_ID)}_"
    assert not [
        collection
        for collection in harness.vector_store.list_collections()
        if collection.startswith(collection_prefix)
    ]
    assert not (harness.settings.knowledge_bases_directory / UPLOADED_ID).exists()
    assert not _upload_paths(harness, UPLOADED_ID).root.exists()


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
