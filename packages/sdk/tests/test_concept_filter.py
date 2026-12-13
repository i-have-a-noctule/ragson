from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock
from uuid import uuid4

import chromadb
import pytest
from pydantic import ValidationError
from qdrant_client import AsyncQdrantClient

from ragson_sdk.chunks.building import text_content_hash
from ragson_sdk.chunks.schemas import (
    Chunk,
    ConceptAttributes,
    ConceptFilter,
    ParentPassage,
    root_folder_of,
)
from ragson_sdk.integrations.chroma.vector_store import ChromaVectorStore
from ragson_sdk.integrations.qdrant import vector_store as qdrant_vector_store
from ragson_sdk.integrations.qdrant.vector_store import QdrantVectorStore
from ragson_sdk.knowledge.schemas import TrustTier
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.schemas import (
    ChunkFetchRequest,
    VectorQueryRequest,
    VectorUpsertRequest,
)

NOW = datetime(2026, 10, 21, tzinfo=UTC)
PAST = datetime(2000, 1, 1, tzinfo=UTC)
FUTURE = datetime(2999, 1, 1, tzinfo=UTC)
QUERY_VECTOR = (1.0, 0.0)
ENOUGH_RESULTS = 10

pytestmark = pytest.mark.filterwarnings("ignore:Payload indexes have no effect in the local Qdrant")


def concept_chunk(
    chunk_id: str,
    *,
    concept_type: str | None = None,
    tags: tuple[str, ...] = (),
    status: str = "stable",
    trust_tier: TrustTier = "unverified",
    stale_after: datetime | None = None,
) -> Chunk:
    text = f"text of {chunk_id}"
    return Chunk(
        chunk_id=chunk_id,
        knowledge_base_id="demo_kb",
        concept_path=f"concepts/{chunk_id}.md",
        ordinal=0,
        text=text,
        content_hash=text_content_hash(text),
        concept=ConceptAttributes(
            concept_type=concept_type,
            tags=tags,
            status=status,
            trust_tier=trust_tier,
            stale_after=stale_after,
        ),
    )


STORED_CHUNKS = (
    concept_chunk("guide", concept_type="guide", tags=("retrieval", "bm25")),
    concept_chunk("reviewed", concept_type="concept", trust_tier="human-reviewed"),
    concept_chunk("draft", concept_type="concept", status="draft", tags=("retrieval",)),
    concept_chunk("expired", concept_type="concept", stale_after=PAST),
    concept_chunk("fresh", stale_after=FUTURE),
)


@pytest.mark.parametrize(
    ("concept_path", "root_folder"),
    [("policies/leave.md", "policies"), ("policies/hr/leave.md", "policies"), ("index.md", "")],
)
def test_the_root_folder_is_the_first_folder_of_the_path(concept_path: str, root_folder: str):
    assert root_folder_of(concept_path) == root_folder


def test_empty_concept_filter_is_rejected():
    with pytest.raises(ValidationError, match="at least one constraint"):
        ConceptFilter()


@pytest.mark.parametrize(
    ("concept_filter", "expected_chunk_ids"),
    [
        (ConceptFilter(concept_types=("guide",)), {"guide"}),
        (
            ConceptFilter(concept_types=("guide", "concept")),
            {"guide", "reviewed", "draft", "expired"},
        ),
        (ConceptFilter(tags=("bm25", "missing")), {"guide"}),
        (ConceptFilter(tags=("retrieval",), statuses=("draft",)), {"draft"}),
        (ConceptFilter(trust_tiers=("human-reviewed",)), {"reviewed"}),
        (ConceptFilter(exclude_stale=True), {"guide", "reviewed", "draft", "fresh"}),
        (ConceptFilter(root_folders=("policies",)), set()),
        (ConceptFilter(root_folders=("concepts",), concept_types=("guide",)), {"guide"}),
    ],
)
def test_concept_filter_matches_every_constraint_and_any_value(
    concept_filter: ConceptFilter, expected_chunk_ids: set[str]
):
    matched = {chunk.chunk_id for chunk in STORED_CHUNKS if concept_filter.matches(chunk, now=NOW)}

    assert matched == expected_chunk_ids


class InProcessChroma:
    """The async API of the Chroma client over the in-memory one, which has only a sync API."""

    def __init__(self) -> None:
        self._client = chromadb.EphemeralClient()

    async def get_or_create_collection(self, **options: object) -> "InProcessCollection":
        return InProcessCollection(self._client.get_or_create_collection(**options))

    async def get_collection(self, **options: object) -> "InProcessCollection":
        return InProcessCollection(self._client.get_collection(**options))


class InProcessCollection:
    def __init__(self, collection: chromadb.Collection) -> None:
        self._collection = collection

    @property
    def metadata(self) -> object:
        return self._collection.metadata

    async def modify(self, **options: object) -> None:
        self._collection.modify(**options)

    async def get(self, **options: object) -> object:
        return self._collection.get(**options)

    async def query(self, **options: object) -> object:
        return self._collection.query(**options)

    async def upsert(self, **options: object) -> None:
        self._collection.upsert(**options)


def fake_store(_: pytest.MonkeyPatch) -> VectorStore:
    return FakeVectorStore()


def chroma_store(monkeypatch: pytest.MonkeyPatch) -> VectorStore:
    monkeypatch.setattr(chromadb, "AsyncHttpClient", AsyncMock(return_value=InProcessChroma()))
    return ChromaVectorStore(host="localhost", port=0)


def qdrant_store(monkeypatch: pytest.MonkeyPatch) -> VectorStore:
    monkeypatch.setattr(
        qdrant_vector_store, "AsyncQdrantClient", lambda **_: AsyncQdrantClient(":memory:")
    )
    return QdrantVectorStore(url="http://localhost:6333")


STORE_FACTORIES = [
    pytest.param(fake_store, id="fake"),
    pytest.param(chroma_store, id="chroma"),
    pytest.param(qdrant_store, id="qdrant"),
]


async def upsert(store: VectorStore, collection: str, chunks: tuple[Chunk, ...]) -> None:
    await store.upsert(
        VectorUpsertRequest(
            collection=collection, chunks=chunks, vectors=tuple(QUERY_VECTOR for _ in chunks)
        )
    )


async def queried_chunk_ids(
    store: VectorStore, collection: str, concept_filter: ConceptFilter, top_k: int = ENOUGH_RESULTS
) -> set[str]:
    retrieved_chunks = await store.query(
        VectorQueryRequest(
            collection=collection, vector=QUERY_VECTOR, top_k=top_k, concept_filter=concept_filter
        )
    )
    return {chunk.chunk_id for chunk in retrieved_chunks}


@pytest.mark.parametrize("build_store", STORE_FACTORIES)
@pytest.mark.parametrize(
    ("concept_filter", "expected_chunk_ids"),
    [
        (ConceptFilter(concept_types=("guide",)), {"guide"}),
        (ConceptFilter(tags=("bm25", "missing")), {"guide"}),
        (ConceptFilter(tags=("retrieval",), statuses=("draft",)), {"draft"}),
        (ConceptFilter(trust_tiers=("human-reviewed", "machine-confirmed")), {"reviewed"}),
        (ConceptFilter(exclude_stale=True), {"guide", "reviewed", "draft", "fresh"}),
        (ConceptFilter(concept_types=("concept",), exclude_stale=True), {"reviewed", "draft"}),
        (ConceptFilter(root_folders=("policies",)), set()),
        (ConceptFilter(root_folders=("concepts",), concept_types=("guide",)), {"guide"}),
    ],
)
async def test_vector_store_query_returns_only_chunks_inside_the_filter(
    build_store: Callable[[pytest.MonkeyPatch], VectorStore],
    monkeypatch: pytest.MonkeyPatch,
    concept_filter: ConceptFilter,
    expected_chunk_ids: set[str],
):
    store = build_store(monkeypatch)
    await store.connect()
    collection = f"concept_filter_{uuid4().hex}"
    await upsert(store, collection, STORED_CHUNKS)

    assert await queried_chunk_ids(store, collection, concept_filter) == expected_chunk_ids


@pytest.mark.parametrize("build_store", STORE_FACTORIES)
async def test_filter_applies_before_top_k(
    build_store: Callable[[pytest.MonkeyPatch], VectorStore], monkeypatch: pytest.MonkeyPatch
):
    store = build_store(monkeypatch)
    await store.connect()
    collection = f"concept_filter_{uuid4().hex}"
    await upsert(store, collection, STORED_CHUNKS)

    matched = await queried_chunk_ids(
        store, collection, ConceptFilter(trust_tiers=("human-reviewed",)), top_k=1
    )

    assert matched == {"reviewed"}


@pytest.mark.parametrize("build_store", STORE_FACTORIES)
async def test_reupserted_chunk_stops_matching_a_removed_tag(
    build_store: Callable[[pytest.MonkeyPatch], VectorStore], monkeypatch: pytest.MonkeyPatch
):
    store = build_store(monkeypatch)
    await store.connect()
    collection = f"concept_filter_{uuid4().hex}"
    await upsert(store, collection, (concept_chunk("guide", tags=("retrieval", "bm25")),))

    await upsert(store, collection, (concept_chunk("guide", tags=("bm25",)),))

    assert await queried_chunk_ids(store, collection, ConceptFilter(tags=("retrieval",))) == set()
    assert await queried_chunk_ids(store, collection, ConceptFilter(tags=("bm25",))) == {"guide"}


def test_stale_cutoff_uses_query_time_not_ingestion_time():
    soon = datetime.now(UTC) + timedelta(days=1)
    chunk = concept_chunk("soon", stale_after=soon)
    exclude_stale = ConceptFilter(exclude_stale=True)

    assert exclude_stale.matches(chunk, now=soon - timedelta(seconds=1))
    assert not exclude_stale.matches(chunk, now=soon)


async def test_chroma_clears_the_parent_and_the_context_that_a_chunk_lost(
    monkeypatch: pytest.MonkeyPatch,
):
    store = chroma_store(monkeypatch)
    await store.connect()
    collection = f"rewritten_{uuid4().hex}"
    plain = Chunk(
        chunk_id="refunds.md::0",
        knowledge_base_id="demo",
        concept_path="refunds.md",
        ordinal=0,
        text="30 days.",
        content_hash="plain",
    )
    enriched = plain.model_copy(
        update={
            "heading_path": "Refunds",
            "context": "The refund policy.",
            "parent": ParentPassage(text="Refunds. 30 days.", first_ordinal=0, last_ordinal=1),
        }
    )

    for chunk in (enriched, plain):
        await store.upsert(
            VectorUpsertRequest(collection=collection, chunks=(chunk,), vectors=(QUERY_VECTOR,))
        )

    assert await store.fetch(ChunkFetchRequest(collection=collection)) == (plain,)
