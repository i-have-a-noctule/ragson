"""The promises of VectorStore, on every store.

Catches:
- a store that raises for a missing collection, so the first build of an index fails
- a distance that is read as a score, so the worst passage comes first
- a filter that runs after the cut to top_k, so a search returns too few passages
- a page limit of a vendor that hides the chunks of a large knowledge base
- a copy that loses chunks, vectors or the manifest, so Make default damages an index
- a copy that reads an incomplete source and has already deleted the target
- a quantized search that returns another passage than the full vectors
- a raw vendor error that reaches the user as a server error
"""

import math
from collections.abc import AsyncIterator, Callable, Sequence
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit

import pytest

from ragson_sdk.chunking.schemas import MarkdownHeadingsChunking
from ragson_sdk.chunks.schemas import Chunk, ConceptAttributes, ConceptFilter, ParentPassage
from ragson_sdk.ingestion.index_options import IndexOptions, VectorQuantization
from ragson_sdk.integrations.chroma.vector_store import ChromaVectorStore
from ragson_sdk.integrations.elasticsearch.vector_store import ElasticsearchVectorStore
from ragson_sdk.integrations.lancedb.vector_store import LanceDbVectorStore
from ragson_sdk.integrations.milvus.vector_store import MilvusVectorStore
from ragson_sdk.integrations.opensearch.vector_store import OpenSearchVectorStore
from ragson_sdk.integrations.pgvector.vector_store import PgvectorVectorStore
from ragson_sdk.integrations.qdrant.vector_store import QdrantVectorStore
from ragson_sdk.integrations.weaviate.vector_store import WeaviateVectorStore
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.errors import (
    IncompleteCollectionError,
    QuantizationUnsupportedError,
    VectorStoreOperationError,
)
from ragson_sdk.vector_stores.schemas import (
    CURRENT_RECORD_FORMAT_VERSION,
    ChunkDeletionRequest,
    ChunkFetchRequest,
    ChunkVectorsRequest,
    CollectionCopyRequest,
    CollectionManifest,
    VectorQueryRequest,
    VectorUpsertRequest,
)
from ragson_testkit.store_backends import (
    VECTOR_STORES,
    AddressOf,
    StoreBackend,
    every_server,
    every_store,
    one_connection_at_a_time,
)

# Elasticsearch refuses a binary format for fewer dimensions.
DIMENSIONS = 64
WRITE_BATCH = 1_000
TOMORROW = datetime.now(UTC) + timedelta(days=1)
YESTERDAY = datetime.now(UTC) - timedelta(days=1)


INT8 = VectorQuantization.INT8
BINARY = VectorQuantization.BINARY
FORMATS_HELD = {
    "qdrant": (INT8, BINARY),
    "pgvector": (BINARY,),
    "lancedb": (INT8, BINARY),
    "chroma": (),
    "weaviate": (INT8, BINARY),
    "milvus": (INT8, BINARY),
    "elasticsearch": (INT8, BINARY),
    "opensearch": (INT8, BINARY),
}


def stores_by_format(*, is_held: bool) -> list[object]:
    return [
        pytest.param(
            backend,
            quantization,
            id=f"{backend.name}-{quantization}",
            marks=[pytest.mark.nightly] if backend.is_nightly else [],
        )
        for backend in VECTOR_STORES
        for quantization in (INT8, BINARY)
        if (quantization in FORMATS_HELD[backend.name]) is is_held
    ]


def vector(similarity: float) -> tuple[float, ...]:
    """A unit vector with this cosine similarity to the question."""
    return (similarity, math.sqrt(1 - similarity**2), *(0.0,) * (DIMENSIONS - 2))


QUESTION = vector(1.0)


@dataclass(frozen=True)
class Location:
    address_of: AddressOf
    directory: Path
    postgres_database_url: str

    def url_of(self, service: str, port: int) -> str:
        return f"http://{self.address_of(service, port)}"

    def port_of(self, service: str, port: int) -> int:
        return int(self.address_of(service, port).rpartition(":")[2])

    def postgres_url(self) -> str:
        """The database of this test, behind the address that the test chose."""
        parts = urlsplit(self.postgres_database_url)
        credentials = parts.netloc.rpartition("@")[0]
        address = self.address_of("postgres-app", 5432)
        return parts._replace(netloc=f"{credentials}@{address}").geturl()


CLIENTS: dict[str, Callable[[Location], VectorStore]] = {
    "qdrant": lambda at: QdrantVectorStore(url=at.url_of("qdrant", 6333)),
    "pgvector": lambda at: PgvectorVectorStore(database_url=at.postgres_url()),
    "lancedb": lambda at: LanceDbVectorStore(directory=at.directory),
    "chroma": lambda at: ChromaVectorStore(host="127.0.0.1", port=at.port_of("chroma", 8000)),
    "weaviate": lambda at: WeaviateVectorStore(
        url=at.url_of("weaviate", 8080), grpc_port=at.port_of("weaviate", 50051)
    ),
    "milvus": lambda at: MilvusVectorStore(url=at.url_of("milvus", 19530)),
    "elasticsearch": lambda at: ElasticsearchVectorStore(url=at.url_of("elasticsearch", 9200)),
    "opensearch": lambda at: OpenSearchVectorStore(url=at.url_of("opensearch", 9200)),
}


@pytest.fixture(params=every_store(VECTOR_STORES))
async def store(
    request, stack, tmp_path: Path, postgres_database_url: str
) -> AsyncIterator[VectorStore]:
    client = CLIENTS[request.param.name](Location(stack.address, tmp_path, postgres_database_url))
    with one_connection_at_a_time(request.param):
        await client.connect()
    yield client
    await client.close()


@pytest.fixture
async def new_collection(
    store: VectorStore, unique_name: Callable[[str], str]
) -> AsyncIterator[Callable[[], str]]:
    names: list[str] = []

    def collection_name() -> str:
        names.append(unique_name("kb"))
        return names[-1]

    yield collection_name
    for name in names:
        await store.delete_collection(name)


@pytest.fixture
def collection(new_collection: Callable[[], str]) -> str:
    return new_collection()


def passage(
    chunk_id: str,
    *,
    text: str = "Refunds take five days.",
    concept_path: str = "policies/refunds.md",
    concept: ConceptAttributes | None = None,
    parent: ParentPassage | None = None,
) -> Chunk:
    return Chunk(
        chunk_id=chunk_id,
        knowledge_base_id="refund_kb",
        concept_path=concept_path,
        ordinal=0,
        text=text,
        content_hash=f"hash of {text}",
        concept=concept or ConceptAttributes(),
        parent=parent,
    )


def manifest(
    index_id: str = "default", quantization: VectorQuantization = VectorQuantization.NONE
) -> CollectionManifest:
    return CollectionManifest(
        embedding_model="topic-embedding",
        embedding_provider_type="openai_compatible",
        embedding_dimensions=DIMENSIONS,
        index_id=index_id,
        chunking=MarkdownHeadingsChunking(),
        options=IndexOptions(quantization=quantization),
        last_ingested_at=datetime(2026, 12, 29, 10, 30, tzinfo=UTC),
        record_format_version=CURRENT_RECORD_FORMAT_VERSION,
    )


async def write(
    store: VectorStore,
    collection: str,
    passages: Sequence[tuple[Chunk, float]],
    *,
    quantization: VectorQuantization = VectorQuantization.NONE,
) -> None:
    await store.upsert(
        VectorUpsertRequest(
            collection=collection,
            chunks=tuple(chunk for chunk, _ in passages),
            vectors=tuple(vector(similarity) for _, similarity in passages),
            manifest=manifest(quantization=quantization),
            quantization=quantization,
        )
    )


async def found_ids(
    store: VectorStore, collection: str, *, top_k: int = 10, **options: object
) -> list[str]:
    passages = await store.query(
        VectorQueryRequest.model_validate(
            {"collection": collection, "vector": QUESTION, "top_k": top_k, **options}
        )
    )
    return [found.chunk_id for found in passages]


async def test_a_missing_collection_reads_as_empty(store: VectorStore, collection: str) -> None:
    assert await found_ids(store, collection) == []
    assert await store.fetch(ChunkFetchRequest(collection=collection)) == ()
    assert await store.read_manifest(collection) is None
    assert await store.describe_collection(collection) is None
    assert (
        await store.vectors_of(ChunkVectorsRequest(collection=collection, chunk_ids=("a#0",))) == {}
    )
    await store.delete_chunks(ChunkDeletionRequest(collection=collection, chunk_ids=("a#0",)))
    await store.delete_collection(collection)


async def test_the_most_similar_passage_comes_first_with_its_similarity_as_score(
    store: VectorStore, collection: str
) -> None:
    await write(
        store, collection, [(passage("c#0"), 0.2), (passage("a#0"), 0.9), (passage("b#0"), 0.6)]
    )

    found = await store.query(VectorQueryRequest(collection=collection, vector=QUESTION, top_k=2))

    assert [chunk.chunk_id for chunk in found] == ["a#0", "b#0"]
    assert [chunk.score for chunk in found] == pytest.approx([0.9, 0.6], abs=0.001)


async def test_an_opposite_passage_scores_zero_and_not_less(
    store: VectorStore, collection: str
) -> None:
    await write(store, collection, [(passage("a#0"), -1.0)])

    found = await store.query(VectorQueryRequest(collection=collection, vector=QUESTION, top_k=1))

    assert [chunk.score for chunk in found] == [0.0]


@pytest.mark.parametrize(
    "concept_filter",
    [
        ConceptFilter(concept_types=("policy",)),
        ConceptFilter(tags=("refunds", "unknown")),
        ConceptFilter(statuses=("current",)),
        ConceptFilter(trust_tiers=("human-reviewed",)),
        ConceptFilter(root_folders=("policies",)),
        ConceptFilter(exclude_stale=True),
        ConceptFilter(concept_types=("policy",), tags=("refunds",), exclude_stale=True),
    ],
    ids=["type", "tag", "status", "trust_tier", "root_folder", "stale", "combined"],
)
async def test_a_filter_applies_before_the_cut_to_top_k(
    store: VectorStore, collection: str, concept_filter: ConceptFilter
) -> None:
    draft = ConceptAttributes(
        concept_type="draft", tags=("ideas",), status="old", stale_after=YESTERDAY
    )
    policy = ConceptAttributes(
        concept_type="policy",
        tags=("refunds", "money"),
        status="current",
        trust_tier="human-reviewed",
        stale_after=TOMORROW,
    )
    closer_drafts = [
        (passage(f"draft-{n}#0", concept_path="drafts/refunds.md", concept=draft), 0.99)
        for n in range(5)
    ]
    await write(
        store,
        collection,
        [
            *closer_drafts,
            (passage("policy-a#0", concept=policy), 0.6),
            (passage("policy-b#0", concept=policy), 0.5),
        ],
    )

    found = await found_ids(store, collection, top_k=2, concept_filter=concept_filter)

    assert found == ["policy-a#0", "policy-b#0"]


async def test_a_second_write_of_a_chunk_replaces_the_first(
    store: VectorStore, collection: str
) -> None:
    await write(store, collection, [(passage("a#0", text="Refunds take two weeks."), 0.1)])

    await write(store, collection, [(passage("a#0", text="Refunds take five days."), 0.9)])

    found = await store.query(VectorQueryRequest(collection=collection, vector=QUESTION, top_k=5))
    assert [(chunk.text, round(chunk.score, 2)) for chunk in found] == [
        ("Refunds take five days.", 0.9)
    ]


async def test_a_delete_removes_only_the_named_chunks(store: VectorStore, collection: str) -> None:
    await write(
        store, collection, [(passage("a#0"), 0.9), (passage("a#1"), 0.8), (passage("b#0"), 0.7)]
    )

    await store.delete_chunks(
        ChunkDeletionRequest(collection=collection, chunk_ids=("a#1", "gone#0"))
    )

    assert await found_ids(store, collection) == ["a#0", "b#0"]


async def test_a_chunk_reads_back_exactly_as_it_was_written(
    store: VectorStore, collection: str
) -> None:
    text = 'Él dijo: "50 % off" \\ it\'s 5 € 🎩\n\tline two — 退款'
    written = passage(
        "políticas/reembolsos.md#0",
        text=text,
        concept_path="políticas/reembolsos.md",
        concept=ConceptAttributes(
            title='The "refund" rule',
            concept_type="policy",
            tags=("a, b", "ñ"),
            stale_after=TOMORROW,
        ),
        parent=ParentPassage(text="The whole policy.", first_ordinal=0, last_ordinal=3),
    )
    await write(store, collection, [(written, 0.9)])

    assert await store.fetch(ChunkFetchRequest(collection=collection)) == (written,)


async def test_a_fetch_returns_only_the_chunks_of_the_named_documents(
    store: VectorStore, collection: str
) -> None:
    await write(
        store,
        collection,
        [
            (passage("refunds#0", concept_path="refunds.md"), 0.9),
            (passage("shipping#0", concept_path="shipping.md"), 0.8),
        ],
    )

    fetched = await store.fetch(
        ChunkFetchRequest(collection=collection, concept_paths=("shipping.md", "gone.md"))
    )

    assert [chunk.chunk_id for chunk in fetched] == ["shipping#0"]


async def test_a_large_collection_reads_back_complete(store: VectorStore, collection: str) -> None:
    await write_in_batches(store, collection, chunk_count=10_500)

    chunks = await store.fetch(ChunkFetchRequest(collection=collection))
    description = await store.describe_collection(collection)

    assert len({chunk.chunk_id for chunk in chunks}) == 10_500
    assert description is not None
    assert description.chunk_count == 10_500


async def write_in_batches(store: VectorStore, collection: str, *, chunk_count: int) -> None:
    """The count is above the default result window of each search engine (10,000)."""
    numbers = range(chunk_count)
    for start in numbers[::WRITE_BATCH]:
        batch = numbers[start : start + WRITE_BATCH]
        await write(store, collection, [(passage(f"large#{number}"), 0.5) for number in batch])


async def test_a_copy_replaces_the_target_and_states_its_new_index(
    store: VectorStore, new_collection: Callable[[], str]
) -> None:
    source, target = new_collection(), new_collection()
    await write(store, source, [(passage("a#0"), 0.9), (passage("b#0"), 0.4)])
    await write(store, target, [(passage("old#0"), 1.0)])

    await store.copy_collection(
        CollectionCopyRequest(source=source, target=target, index_id="recursive-400")
    )

    copied = await store.query(VectorQueryRequest(collection=target, vector=QUESTION, top_k=5))
    assert [(chunk.chunk_id, round(chunk.score, 2)) for chunk in copied] == [
        ("a#0", 0.9),
        ("b#0", 0.4),
    ]
    assert await store.read_manifest(target) == manifest(index_id="recursive-400")
    assert await found_ids(store, source) == ["a#0", "b#0"]


async def test_a_copy_of_more_than_one_page_is_complete(
    store: VectorStore, new_collection: Callable[[], str]
) -> None:
    source, target = new_collection(), new_collection()
    await write_in_batches(store, source, chunk_count=600)

    await store.copy_collection(
        CollectionCopyRequest(
            source=source, target=target, index_id="recursive-400", expected_chunks=600
        )
    )

    copied = await store.fetch(ChunkFetchRequest(collection=target))
    assert len({chunk.chunk_id for chunk in copied}) == 600


async def test_a_copy_of_an_incomplete_source_keeps_the_target(
    store: VectorStore, new_collection: Callable[[], str]
) -> None:
    source, target = new_collection(), new_collection()
    await write(store, source, [(passage("a#0"), 0.9)])
    await write(store, target, [(passage("old#0"), 1.0)])

    with pytest.raises(IncompleteCollectionError, match="returned 1 of its 2 chunks"):
        await store.copy_collection(
            CollectionCopyRequest(
                source=source, target=target, index_id="recursive-400", expected_chunks=2
            )
        )

    assert await found_ids(store, target) == ["old#0"]


async def test_the_listing_names_a_collection_until_its_delete(
    store: VectorStore, collection: str
) -> None:
    await write(store, collection, [(passage("a#0"), 0.9)])
    assert collection in await store.list_collections()

    await store.delete_collection(collection)

    assert collection not in await store.list_collections()


async def test_the_vectors_of_chunks_leave_out_a_chunk_that_is_gone(
    store: VectorStore, collection: str
) -> None:
    await write(store, collection, [(passage("a#0"), 0.6), (passage("b#0"), 0.8)])

    vectors = await store.vectors_of(
        ChunkVectorsRequest(collection=collection, chunk_ids=("a#0", "gone#0"))
    )

    assert list(vectors) == ["a#0"]
    assert vectors["a#0"] == pytest.approx(vector(0.6), abs=0.001)


@pytest.mark.parametrize(
    ("store", "quantization"), stores_by_format(is_held=True), indirect=["store"]
)
async def test_a_rescored_search_of_smaller_vectors_keeps_the_best_passage_first(
    store: VectorStore, collection: str, quantization: VectorQuantization
) -> None:
    # The five close passages have the same binary vector, so only the full vectors order them.
    close_passages = [
        (passage("fifth#0"), 0.5),
        (passage("third#0"), 0.7),
        (passage("best#0"), 0.95),
        (passage("fourth#0"), 0.6),
        (passage("second#0"), 0.8),
    ]
    opposite_passages = [(passage(f"other#{number}"), -0.3) for number in range(20)]
    await write(
        store,
        collection,
        [*close_passages, *opposite_passages],
        quantization=quantization,
    )

    found = await found_ids(store, collection, top_k=2, quantization=quantization, rescore=True)

    assert found == ["best#0", "second#0"]


@pytest.mark.parametrize(
    ("store", "quantization"), stores_by_format(is_held=False), indirect=["store"]
)
async def test_a_vector_format_that_the_store_lacks_is_refused_before_the_write(
    store: VectorStore, collection: str, quantization: VectorQuantization
) -> None:
    with pytest.raises(QuantizationUnsupportedError):
        await write(store, collection, [(passage("a#0"), 0.9)], quantization=quantization)

    assert await store.describe_collection(collection) is None


TEXT_OF_A_BROKEN_PDF = "Refunds\x00take five days."


@pytest.mark.parametrize(
    "store",
    every_store([backend for backend in VECTOR_STORES if backend.name != "pgvector"]),
    indirect=True,
)
async def test_a_text_keeps_its_null_character(store: VectorStore, collection: str) -> None:
    await write(store, collection, [(passage("a#0", text=TEXT_OF_A_BROKEN_PDF), 0.9)])

    [stored] = await store.fetch(ChunkFetchRequest(collection=collection))
    assert stored.text == TEXT_OF_A_BROKEN_PDF


@pytest.mark.parametrize(
    "store",
    every_store([backend for backend in VECTOR_STORES if backend.name == "pgvector"]),
    indirect=True,
)
async def test_postgres_refuses_a_null_character_with_the_error_of_the_port(
    store: VectorStore, collection: str
) -> None:
    with pytest.raises(VectorStoreOperationError):
        await write(store, collection, [(passage("a#0", text=TEXT_OF_A_BROKEN_PDF), 0.9)])


@pytest.fixture(params=every_server(VECTOR_STORES))
async def store_and_its_failure(
    request, stack, relay_to, tmp_path: Path, postgres_database_url: str
) -> AsyncIterator[tuple[VectorStore, Callable[[], None]]]:
    relays = []

    def relayed_address(service: str, port: int) -> str:
        relays.append(relay_to(stack.address(service, port)))
        return relays[-1].address

    def go_down() -> None:
        for relay in relays:
            relay.stop()

    client = CLIENTS[request.param.name](Location(relayed_address, tmp_path, postgres_database_url))
    with one_connection_at_a_time(request.param):
        await client.connect()
    yield client, go_down
    await client.close()


async def test_a_store_that_goes_down_gives_the_error_of_the_port(
    store_and_its_failure: tuple[VectorStore, Callable[[], None]],
    unique_name: Callable[[str], str],
) -> None:
    store, go_down = store_and_its_failure
    assert await store.is_reachable()

    go_down()

    assert not await store.is_reachable()
    with pytest.raises(VectorStoreOperationError):
        await found_ids(store, unique_name("kb"))


@pytest.mark.parametrize("backend", every_server(VECTOR_STORES))
async def test_a_connection_to_a_store_that_is_down_fails(
    backend: StoreBackend, closed_address: AddressOf, tmp_path: Path, postgres_database_url: str
) -> None:
    client = CLIENTS[backend.name](Location(closed_address, tmp_path, postgres_database_url))

    with pytest.raises(VectorStoreOperationError):
        await client.connect()
