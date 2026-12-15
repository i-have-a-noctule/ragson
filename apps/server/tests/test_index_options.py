from collections.abc import Mapping, Sequence
from typing import ClassVar, override

from fastapi.testclient import TestClient

from ragson_sdk.ingestion.index_options import IndexOptions, VectorQuantization
from ragson_sdk.ingestion.schemas import IngestionRequest
from ragson_sdk.retrieval.retrievers.vector import VectorRetriever
from ragson_sdk.retrieval.schemas import RetrievalRequest
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.footprint import estimated_footprint
from ragson_sdk.vector_stores.quantization import RescoreControl
from ragson_sdk.vector_stores.schemas import (
    CollectionCopyRequest,
    VectorMatch,
    VectorQueryRequest,
    VectorUpsertRequest,
)
from ragson_server.infrastructure.catalogs.embedding_dimensions import (
    EMBEDDING_DIMENSIONS_CATALOG,
    embedding_dimensions_spec,
)
from tests.conftest import DEMO_KNOWLEDGE_BASE_ID, build_harness, write_demo_bundle
from tests.test_api_e2e import (
    contender,
    demo_experiment_request,
    make_client,
    wait_for_experiment,
    write_demo_testset,
)

SHORT_DIMENSIONS = 32


class QuantizingVectorStore(FakeVectorStore):
    quantization_support: ClassVar[Mapping[VectorQuantization, RescoreControl]] = {
        VectorQuantization.INT8: RescoreControl.SELECTABLE
    }

    def __init__(self) -> None:
        super().__init__()
        self.upserts: list[VectorUpsertRequest] = []
        self.queries: list[VectorQueryRequest] = []

    @override
    async def _upsert(self, request: VectorUpsertRequest) -> None:
        self.upserts.append(request)
        await super()._upsert(request)

    @override
    async def _query(self, request: VectorQueryRequest) -> Sequence[VectorMatch]:
        self.queries.append(request)
        return await super()._query(request)


async def test_a_shorter_index_is_searched_with_a_query_vector_of_its_size(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path)
    await harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            options=IndexOptions(embedding_dimensions=SHORT_DIMENSIONS),
        )
    )

    result = await VectorRetriever(
        embedding_model=harness.embedding_model, vector_store=harness.vector_store
    ).retrieve(
        RetrievalRequest(query="hybrid", knowledge_base_ids=(DEMO_KNOWLEDGE_BASE_ID,), top_k=3)
    )

    (collection,) = await harness.vector_store.list_collections()
    manifest = await harness.vector_store.read_manifest(collection)
    assert manifest is not None
    assert manifest.embedding_dimensions == SHORT_DIMENSIONS
    assert len(result.chunks) == 3


async def test_a_sync_without_options_keeps_the_size_of_the_index(tmp_path):
    bundle = tmp_path / DEMO_KNOWLEDGE_BASE_ID
    write_demo_bundle(bundle)
    harness = build_harness(tmp_path)
    options = IndexOptions(embedding_dimensions=SHORT_DIMENSIONS)
    await harness.pipeline().ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID, options=options)
    )
    edited_document = bundle / "concepts/hybrid.md"
    edited_document.write_text(f"{edited_document.read_text()}\nUna frase nueva.\n")

    synced = await harness.pipeline().ingest(
        IngestionRequest(knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID)
    )

    assert synced.chunks_upserted > 0
    assert synced.options == options


def test_every_listed_size_is_shorter_than_the_model_and_has_its_vendor_page():
    for spec in EMBEDDING_DIMENSIONS_CATALOG:
        assert max(spec.sizes) < spec.full_size
        assert spec.documentation_url.startswith("https://")


def test_a_model_is_found_under_its_routing_prefix():
    routed = embedding_dimensions_spec("openai/text-embedding-3-small")

    assert routed is not None
    assert routed.sizes == (256, 512, 1024)
    assert embedding_dimensions_spec("Qwen/Qwen3-Embedding-0.6B") is not None
    assert embedding_dimensions_spec("BAAI/bge-m3") is None


async def test_an_undocumented_size_is_refused_before_the_build(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    with client:
        refused = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes",
            json={"chunking": {"chunker": "sentence"}, "options": {"embedding_dimensions": 512}},
        )
        catalog = client.get("/knowledge-bases/index-options").json()

    assert refused.status_code == 422
    assert "documents no shorter size" in refused.json()["detail"]
    assert await harness.vector_store.list_collections() == ()
    assert catalog["embedding_dimensions"][0]["sizes"] == [256, 512, 1024]


async def test_a_format_the_store_can_not_hold_is_refused_and_the_old_index_stays(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    client, harness = make_client(tmp_path)
    with client:
        client.post(f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/ingest")
        before = await harness.vector_store.list_collections()
        refused = client.post(
            f"/knowledge-bases/{DEMO_KNOWLEDGE_BASE_ID}/indexes",
            json={
                "chunking": {"chunker": "sentence"},
                "options": {"quantization": "binary"},
                "replace_default": True,
            },
        )

    assert refused.status_code == 422
    assert "can not store binary vectors" in refused.json()["detail"]
    assert await harness.vector_store.list_collections() == before
    assert harness.vector_store.chunks_in(before[0])


async def test_a_copied_collection_keeps_its_format(tmp_path):
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    harness = build_harness(tmp_path, vector_store=QuantizingVectorStore())
    await harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            options=IndexOptions(quantization=VectorQuantization.INT8),
        )
    )
    (collection,) = await harness.vector_store.list_collections()

    await harness.vector_store.copy_collection(
        CollectionCopyRequest(source=collection, target="copy", index_id="copy")
    )

    assert {request.quantization for request in harness.vector_store.upserts} == {
        VectorQuantization.INT8
    }
    assert harness.vector_store.upserts[-1].collection == "copy"


class AlwaysRescoringVectorStore(QuantizingVectorStore):
    quantization_support: ClassVar[Mapping[VectorQuantization, RescoreControl]] = {
        VectorQuantization.INT8: RescoreControl.ALWAYS
    }


def rescore_off_experiment() -> dict[str, object]:
    return demo_experiment_request(
        contenders=[
            contender(
                "simple",
                name="Fast search",
                parameters={"simple": {"rescore_quantized": False}},
            )
        ]
    )


async def quantized_client(tmp_path, vector_store: QuantizingVectorStore) -> TestClient:
    write_demo_bundle(tmp_path / DEMO_KNOWLEDGE_BASE_ID)
    write_demo_testset(tmp_path / "testsets")
    harness = build_harness(
        tmp_path, vector_store=vector_store, evaluation_testsets_directory=tmp_path / "testsets"
    )
    await harness.pipeline().ingest(
        IngestionRequest(
            knowledge_base_id=DEMO_KNOWLEDGE_BASE_ID,
            options=IndexOptions(quantization=VectorQuantization.INT8),
        )
    )
    client, _ = make_client(tmp_path, harness=harness)
    return client


async def test_a_store_that_always_rescores_refuses_rescore_off_before_the_run(tmp_path):
    with await quantized_client(tmp_path, AlwaysRescoringVectorStore()) as client:
        refused = client.post("/experiments", json=rescore_off_experiment())

    assert refused.status_code == 409
    assert "Fast search turns the rescore off" in refused.json()["detail"]


async def test_the_search_of_a_contender_carries_its_rescore_and_the_index_format(tmp_path):
    vector_store = QuantizingVectorStore()
    with await quantized_client(tmp_path, vector_store) as client:
        submitted = client.post("/experiments", json=rescore_off_experiment())
        wait_for_experiment(client, submitted.json()["experiment_id"])

    assert vector_store.queries
    assert {(query.quantization, query.rescore) for query in vector_store.queries} == {
        (VectorQuantization.INT8, False)
    }


def test_an_int8_index_needs_less_memory_and_more_disk_than_float32():
    float32 = estimated_footprint(chunks=1000, dimensions=512, quantization=VectorQuantization.NONE)
    int8 = estimated_footprint(chunks=1000, dimensions=512, quantization=VectorQuantization.INT8)

    assert float32.search_memory_bytes == float32.disk_bytes == 2_048_000
    assert int8.search_memory_bytes == 512_000
    assert int8.disk_bytes == 2_560_000
