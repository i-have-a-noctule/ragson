import asyncio
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from ragson_sdk.conversion.errors import DocumentConversionError, DocumentParseFailedError
from ragson_sdk.core.progress import ProgressUpdate, ignore_progress
from ragson_sdk.ingestion.errors import DocumentParserMissingError, IngestionInterruptedError
from ragson_sdk.ingestion.index_options import DocumentParserName, IndexOptions
from ragson_sdk.ingestion.parse_variants import KnowledgeBaseParseOnly
from ragson_sdk.ingestion.schemas import IngestionReport
from ragson_sdk.testing.conversion import FakeDocumentConverter, blank_pdf
from ragson_sdk.testing.knowledge import write_asset
from ragson_server.application.document_parses.service import knowledge_base_parses_path
from ragson_server.application.knowledge_bases.service import ingest_lock_for, run_ingestion
from tests.conftest import TestHarness, build_harness
from tests.test_api_e2e import make_client

KNOWLEDGE_BASE_ID = "acme"
DRAFT_TIMEOUT_SECONDS = 30.0
OPTIONS = IndexOptions(parser=DocumentParserName.TEXT_LAYER)


def harness_with_files(tmp_path: Path, parser: FakeDocumentConverter) -> TestHarness:
    bundle_root = tmp_path / "knowledge_bases" / KNOWLEDGE_BASE_ID
    write_asset(bundle_root, "hr/policy.pdf", parse="Old policy.", original=b"policy")
    write_asset(bundle_root, "scan.png", parse=None, original=b"scan")
    write_asset(bundle_root, "people.csv", parse="| a |\n| --- |\n| 1 |", original=b"a\n1\n")
    harness = build_harness(tmp_path / "knowledge_bases")
    harness.document_parser = parser
    return harness


async def build(
    harness: TestHarness, index_id: str, options: IndexOptions | None
) -> IngestionReport:
    return await run_ingestion(
        harness.pipeline(),
        KNOWLEDGE_BASE_ID,
        chunking=None,
        rebuild=True,
        tables=harness.knowledge_base_tables,
        index_id=index_id,
        options=options,
    )


async def texts_by_path(harness: TestHarness, index_id: str) -> dict[str, str]:
    for collection in await harness.vector_store.list_collections():
        manifest = await harness.vector_store.read_manifest(collection)
        if manifest is not None and manifest.index_id == index_id:
            return {
                chunk.concept_path: chunk.text
                for chunk in harness.vector_store.chunks_in(collection)
            }
    raise AssertionError(index_id)


async def test_two_indexes_read_different_text_under_the_same_paths(tmp_path):
    parser = FakeDocumentConverter()
    harness = harness_with_files(tmp_path, parser)

    await build(harness, "plain", None)
    await build(harness, "parsed", OPTIONS)
    await build(harness, "parsed-again", OPTIONS)

    plain = await texts_by_path(harness, "plain")
    parsed = await texts_by_path(harness, "parsed")
    assert "Old policy." in plain["hr/policy.pdf.md"]
    assert "Parsed text of policy.pdf." in parsed["hr/policy.pdf.md"]
    assert "Parsed text of scan.png." in parsed["scan.png.md"]
    assert parsed["people.csv.md"] == plain["people.csv.md"]
    assert sorted(parser.converted) == ["policy.pdf", "scan.png"]


async def test_a_failed_build_keeps_the_parses_that_arrived(tmp_path):
    failing = FakeDocumentConverter(
        error_by_file_name={"scan.png": DocumentConversionError("the parser stopped")}
    )
    harness = harness_with_files(tmp_path, failing)
    with pytest.raises(DocumentConversionError):
        await build(harness, "parsed", OPTIONS)
    retried = FakeDocumentConverter()
    harness.document_parser = retried

    await build(harness, "parsed", OPTIONS)

    assert failing.converted == ["policy.pdf"]
    assert retried.converted == ["scan.png"]


async def test_a_parse_runs_while_another_build_holds_the_lock(tmp_path):
    parser = FakeDocumentConverter()
    harness = harness_with_files(tmp_path, parser)
    async with ingest_lock_for(KNOWLEDGE_BASE_ID):
        waiting_build = asyncio.create_task(build(harness, "parsed", OPTIONS))
        async with asyncio.timeout(5):
            while len(parser.converted) < 2:
                await asyncio.sleep(0.01)
        assert not waiting_build.done()
    await waiting_build


async def test_a_parse_reports_its_files_and_stops_between_two(tmp_path):
    harness = harness_with_files(tmp_path, FakeDocumentConverter())
    updates: list[ProgressUpdate] = []
    stop_requested = asyncio.Event()

    await harness.document_parses.ensure(
        KNOWLEDGE_BASE_ID, OPTIONS, progress=updates.append, stop_requested=None
    )
    stop_requested.set()
    with pytest.raises(IngestionInterruptedError):
        await harness.document_parses.ensure(
            KNOWLEDGE_BASE_ID,
            OPTIONS.model_copy(update={"parser_model": "other"}),
            progress=ignore_progress,
            stop_requested=stop_requested,
        )

    assert [(update.step, update.done, update.total) for update in updates] == [
        ("parsing", 0, 2),
        ("parsing", 1, 2),
        ("parsing", 2, 2),
    ]


async def test_the_parses_live_outside_the_bundle(tmp_path):
    harness = harness_with_files(tmp_path, FakeDocumentConverter())

    await build(harness, "parsed", OPTIONS)

    parses = knowledge_base_parses_path(harness.settings, KNOWLEDGE_BASE_ID)
    assert len(list(parses.glob("text_layer/*.md"))) == 2


def test_a_pipeline_without_variants_refuses_a_chosen_parser():
    with pytest.raises(DocumentParserMissingError, match="text_layer"):
        KnowledgeBaseParseOnly().parse_root(KNOWLEDGE_BASE_ID, OPTIONS)


async def test_a_cached_parse_counts_as_free(tmp_path):
    harness = harness_with_files(tmp_path, FakeDocumentConverter())
    bundle_root = tmp_path / "knowledge_bases" / KNOWLEDGE_BASE_ID
    write_asset(bundle_root, "hr/policy.pdf", parse="Old policy.", original=blank_pdf(pages=4))
    client, _ = make_client(tmp_path / "knowledge_bases", harness=harness)
    size_url = f"/knowledge-bases/{KNOWLEDGE_BASE_ID}/parse-size"

    with client:
        before = client.get(size_url, params={"parser": "text_layer"}).json()
        await build(harness, "parsed", OPTIONS)
        after = client.get(size_url, params={"parser": "text_layer"}).json()
        model_alone = client.get(size_url, params={"parser_model": "agentic"})
        unknown = client.get("/knowledge-bases/unknown/parse-size")

    assert before == {"files": 2, "pages": 5, "cached_pages": 0, "is_paid": False}
    assert after == {"files": 2, "pages": 0, "cached_pages": 5, "is_paid": False}
    assert model_alone.status_code == 422
    assert unknown.status_code == 404


def test_the_pages_of_an_upload_are_counted_and_nothing_is_stored(tmp_path):
    harness = harness_with_files(tmp_path, FakeDocumentConverter())
    client, _ = make_client(tmp_path / "knowledge_bases", harness=harness)

    with client:
        counted = client.post(
            "/knowledge-bases/file-pages",
            files=[
                ("files", ("contract.pdf", blank_pdf(pages=2))),
                ("files", ("broken.pdf", b"not a pdf")),
                ("files", ("photo.png", b"pixels")),
                ("files", ("notes.md", b"# Notes")),
            ],
        )

    assert [(file["file_name"], file["pages"]) for file in counted.json()] == [
        ("contract.pdf", 2),
        ("broken.pdf", 1),
        ("photo.png", 1),
        ("notes.md", None),
    ]
    assert not harness.settings.knowledge_base_uploads_directory.exists()


async def test_the_preview_says_which_files_the_parser_has_not_read(tmp_path):
    harness = harness_with_files(tmp_path, FakeDocumentConverter())
    client, _ = make_client(tmp_path / "knowledge_bases", harness=harness)
    preview_url = f"/knowledge-bases/{KNOWLEDGE_BASE_ID}/chunking-preview"
    body = {"chunking": {"chunker": "sentence"}, "options": {"parser": "text_layer"}}

    with client:
        before = client.post(preview_url, json=body).json()
        await build(harness, "parsed", OPTIONS)
        after = client.post(preview_url, json=body).json()

    assert {
        entry["concept_path"]: entry["reads_knowledge_base_parse"] for entry in before["outline"]
    } == {"hr/policy.pdf.md": True, "people.csv.md": False, "scan.png.md": True}
    assert not any(entry["reads_knowledge_base_parse"] for entry in after["outline"])


def upload_draft(client: TestClient, files: dict[str, bytes], **fields: str) -> dict[str, object]:
    response = client.post(
        "/knowledge-bases/handbook/draft",
        data=fields,
        files=[("files", (name, content)) for name, content in files.items()],
    )
    assert response.status_code == 202, response.text
    deadline = time.monotonic() + DRAFT_TIMEOUT_SECONDS
    while time.monotonic() < deadline:
        draft = client.get("/knowledge-bases/handbook/draft").json()
        if draft["status"] in {"ready", "failed"}:
            return draft
        time.sleep(0.05)
    raise TimeoutError("the draft did not settle")


def test_a_draft_reads_scans_with_its_parser_and_add_documents_uses_it_again(tmp_path):
    parser = FakeDocumentConverter(
        markdown_by_file_name={"scan.png": "# Safety rules\n\nWear a helmet."},
        error_by_file_name={
            "broken.png": DocumentParseFailedError(
                file_name="broken.png", parser="Docling", reason="the job failed"
            )
        },
    )
    harness = build_harness(tmp_path / "knowledge_bases")
    harness.document_parser = parser
    client, _ = make_client(tmp_path / "knowledge_bases", harness=harness)

    with client:
        draft = upload_draft(
            client,
            {"scan.png": b"scan", "broken.png": b"broken", "people.csv": b"a\n1\n"},
            parser="text_layer",
        )
        client.post("/knowledge-bases/handbook/draft/publish")
        added = upload_draft(client, {"second.png": b"second"})

    files = {file["file_name"]: file for file in draft["files"]}
    assert files["scan.png"]["status"] == "converted"
    assert (files["broken.png"]["status"], files["broken.png"]["error"]) == (
        "failed",
        "the job failed",
    )
    assert any(entry["title"] == "Safety rules" for entry in draft["tree"])
    assert added["parser"] == "text_layer"
    # The first scan comes from the cache, so only the new file is read.
    assert parser.converted == ["scan.png", "second.png"]
