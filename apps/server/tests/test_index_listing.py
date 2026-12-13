from datetime import UTC, datetime

from ragson_sdk.chunking.schemas import RecursiveChunking, WholeDocumentChunking
from ragson_sdk.core.schemas import DEFAULT_INDEX_ID
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_sdk.vector_stores.schemas import CollectionManifest, VectorUpsertRequest
from ragson_server.application.indexes import service as index_service
from ragson_server.application.indexes.registry import IndexBuildRegistry
from tests.conftest import build_harness, fake_vector_store_target

KNOWLEDGE_BASE_ID = "handbook"
SMALL_MODEL = "text-embedding-3-small"
LARGE_MODEL = "text-embedding-3-large"


async def store_index(
    vector_store: FakeVectorStore, knowledge_base_id: str, embedding_model: str, index_id: str
) -> None:
    chunking = (
        WholeDocumentChunking()
        if index_id == DEFAULT_INDEX_ID
        else RecursiveChunking(chunk_size=120, chunk_overlap=20)
    )
    await vector_store.upsert(
        VectorUpsertRequest(
            collection=collection_name_for(knowledge_base_id, embedding_model, index_id),
            chunks=(),
            vectors=(),
            manifest=CollectionManifest(
                embedding_model=embedding_model,
                embedding_provider_type="openai",
                embedding_dimensions=8,
                index_id=index_id,
                chunking=chunking,
                last_ingested_at=datetime.now(UTC),
            ),
        )
    )


async def test_the_listing_of_every_embedding_model_names_each_index_with_its_model(tmp_path):
    vector_store = FakeVectorStore()
    await store_index(vector_store, KNOWLEDGE_BASE_ID, SMALL_MODEL, DEFAULT_INDEX_ID)
    await store_index(vector_store, KNOWLEDGE_BASE_ID, SMALL_MODEL, "recursive-120-20")
    await store_index(vector_store, KNOWLEDGE_BASE_ID, LARGE_MODEL, DEFAULT_INDEX_ID)
    await store_index(vector_store, "handbook_archive", LARGE_MODEL, DEFAULT_INDEX_ID)

    indexes = await index_service.list_indexes_of_every_embedding_model(
        KNOWLEDGE_BASE_ID,
        [fake_vector_store_target(vector_store)],
        IndexBuildRegistry(),
        defaults=build_harness(tmp_path).default_indexes,
        current_embedding_model=SMALL_MODEL,
    )

    assert [(index.embedding_model, index.index_id) for index in indexes] == [
        (LARGE_MODEL, DEFAULT_INDEX_ID),
        (SMALL_MODEL, DEFAULT_INDEX_ID),
        (SMALL_MODEL, "recursive-120-20"),
    ]
    assert {index.embedding_provider_type for index in indexes} == {"openai"}
    assert [index.uses_current_embedding_model for index in indexes] == [False, True, True]
    assert [index.is_default for index in indexes] == [False, True, False]
