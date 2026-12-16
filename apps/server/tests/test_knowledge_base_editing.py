import shutil
from pathlib import Path

import pytest

from ragson_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType
from ragson_sdk.testing.embeddings import FAKE_EMBEDDINGS_MODEL_NAME, FakeEmbeddingModel
from ragson_sdk.vector_stores.naming import collection_name_for
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, write_demo_bundle
from tests.test_api_e2e import make_client, wait_for_index_builds
from tests.test_knowledge_base_drafts import (
    ONBOARDING_TEXT,
    UPLOADED_ID,
    _client,
    _create_published_knowledge_base,
    _upload,
    _wait_for_draft,
)

SHIPPED_UPLOADS_DIRECTORY = (
    Path(__file__).resolve().parents[3] / "examples" / "knowledge_base_uploads"
)
RECURSIVE_INDEX_ID = "recursive-120-20"
RECURSIVE_CHUNKING = {"chunker": "recursive", "chunk_size": 120, "chunk_overlap": 20}


def _listed(client, knowledge_base_id: str) -> dict:
    return next(
        item for item in client.get("/knowledge-bases").json() if item["id"] == knowledge_base_id
    )


def test_uploaded_knowledge_bases_take_a_name_and_description_without_changing_their_id(
    tmp_path,
):
    client, _ = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)
        renamed = client.patch(
            f"/knowledge-bases/{UPLOADED_ID}",
            json={"name": "  Handbook v2 ", "description": "Policies for new starters"},
        )

        assert renamed.status_code == 200, renamed.text
        assert renamed.json()["id"] == UPLOADED_ID
        assert renamed.json()["name"] == "Handbook v2"
        assert _listed(client, UPLOADED_ID)["description"] == "Policies for new starters"

        cleared = client.patch(
            f"/knowledge-bases/{UPLOADED_ID}", json={"name": "Handbook v2", "description": " "}
        )
        assert cleared.json()["description"] is None
        assert client.patch(f"/knowledge-bases/{UPLOADED_ID}", json={"name": " "}).status_code == (
            422
        )

        assert (
            _upload(client, UPLOADED_ID, [("onboarding.txt", ONBOARDING_TEXT.encode())]).status_code
            == 202
        )
        assert _wait_for_draft(client, UPLOADED_ID)["status"] == "ready"
        client.post(f"/knowledge-bases/{UPLOADED_ID}/draft/publish")
        assert _listed(client, UPLOADED_ID)["name"] == "Handbook v2"


def test_the_text_language_is_saved_and_kept_when_a_rename_leaves_it_out(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        _create_published_knowledge_base(client)
        assert _listed(client, UPLOADED_ID)["text_language"] == "english"

        spanish = client.patch(
            f"/knowledge-bases/{UPLOADED_ID}",
            json={"name": "Manual", "text_language": "spanish"},
        )
        renamed = client.patch(f"/knowledge-bases/{UPLOADED_ID}", json={"name": "Manual v2"})

        assert spanish.status_code == 200, spanish.text
        assert spanish.json()["text_language"] == "spanish"
        assert renamed.json()["text_language"] == "spanish"
        assert _listed(client, UPLOADED_ID)["text_language"] == "spanish"
        assert _listed(client, DEMO_KNOWLEDGE_BASE_ID)["text_language"] == "english"


def test_built_in_and_unknown_knowledge_bases_cannot_be_renamed(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        built_in = client.patch(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}", json={"name": "Demo"})
        unknown = client.patch("/knowledge-bases/unknown_kb", json={"name": "Unknown"})

        assert built_in.status_code == 409
        assert unknown.status_code == 404
        assert _listed(client, DEMO_KNOWLEDGE_BASE_ID)["name"] is None


def test_a_preloaded_knowledge_base_can_be_renamed_like_an_imported_bundle(tmp_path):
    client, harness = _client(tmp_path)
    shutil.copytree(
        SHIPPED_UPLOADS_DIRECTORY / "demo_acme_corp",
        harness.settings.knowledge_base_uploads_directory / DEMO_KNOWLEDGE_BASE_ID,
    )
    with client:
        listed = _listed(client, DEMO_KNOWLEDGE_BASE_ID)
        renamed = client.patch(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}", json={"name": "Acme handbook"}
        )

        assert listed["origin"] == "imported"
        assert listed["preloaded"] is True
        assert listed["name"] == "Demo KB - Acme Corp"
        assert renamed.status_code == 200, renamed.text
        assert _listed(client, DEMO_KNOWLEDGE_BASE_ID)["preloaded"] is True


def _refuse_embedding(
    self: FakeEmbeddingModel, texts, input_type: EmbeddingInputType
) -> EmbeddingBatch:
    raise AssertionError("making an index the default must not embed")


def test_a_ready_index_becomes_the_default_without_embedding_and_keeps_the_old_default(
    tmp_path, monkeypatch: pytest.MonkeyPatch
):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes",
            json={"chunking": RECURSIVE_CHUNKING},
        )
        before = wait_for_index_builds(client, DEMO_KNOWLEDGE_BASE_ID)
        previous_default = before[0]
        promoted_vectors = harness.vector_store.collections[
            collection_name_for(
                DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME, RECURSIVE_INDEX_ID
            )
        ].vectors.copy()
        monkeypatch.setattr(FakeEmbeddingModel, "_embed_batch", _refuse_embedding)

        promoted = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes/{RECURSIVE_INDEX_ID}/default"
        )

        assert promoted.status_code == 204, promoted.text
        after = client.get(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes").json()
        new_default, demoted = after
        assert new_default["index_id"] == "default"
        assert new_default["chunking"] == {
            **RECURSIVE_CHUNKING,
            "include_breadcrumb": False,
            "tabular_strategy": "table_profiles",
            "chunk_context": "none",
        }
        assert demoted["index_id"] not in ("default", RECURSIVE_INDEX_ID)
        assert demoted["chunking"] == previous_default["chunking"]
        assert demoted["chunks"] == previous_default["chunks"]
        default_collection = collection_name_for(DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME)
        assert harness.vector_store.collections[default_collection].vectors == promoted_vectors
        assert set(
            harness.lexical_store.collections[
                harness.lexical_collection_for(default_collection)
            ].chunks
        ) == set(harness.vector_store.collections[default_collection].chunks)
        demoted_collection = collection_name_for(
            DEMO_KNOWLEDGE_BASE_ID, FAKE_EMBEDDINGS_MODEL_NAME, demoted["index_id"]
        )
        assert harness.lexical_store.chunks_in(harness.lexical_collection_for(demoted_collection))

        monkeypatch.undo()
        reingest_report = client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest").json()
        assert reingest_report["chunker"] == "recursive"
        assert reingest_report["chunks_upserted"] == 0


def test_making_an_index_default_refuses_the_default_and_missing_indexes(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, _ = make_client(tmp_path)
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        base_path = f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes"

        assert client.post(f"{base_path}/default/default").status_code == 409
        assert client.post(f"{base_path}/missing/default").status_code == 404
        assert client.post("/knowledge-bases/unknown_kb/indexes/missing/default").status_code == 404


def test_the_chunker_catalog_lists_every_chunker_with_its_parameters(tmp_path):
    client, _ = _client(tmp_path)
    with client:
        response = client.get("/knowledge-bases/chunkers")

    assert response.status_code == 200, response.text
    catalogs = {catalog["chunker"]: catalog["parameters"] for catalog in response.json()}
    assert [spec["name"] for spec in catalogs["semantic"]] == [
        "breakpoint_percentile",
        "sentence_buffer_size",
        "max_chunk_characters",
    ]
    assert catalogs["whole_doc"] == []
