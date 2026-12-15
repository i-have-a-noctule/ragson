import asyncio
from datetime import UTC, datetime
from typing import override

import pytest

from ragson_sdk.chunking.schemas import SentenceChunking
from ragson_sdk.chunks.schemas import Chunk
from ragson_sdk.embeddings.schemas import EmbeddingBatch, EmbeddingInputType
from ragson_sdk.entity_graphs.builder import EntityGraphBuilder, EntityGraphBuildRequest
from ragson_sdk.entity_graphs.errors import EntityGraphEmptyError, EntityGraphStoppedError
from ragson_sdk.entity_graphs.extraction import extraction_source_of
from ragson_sdk.entity_graphs.normalization import cleaned_extraction
from ragson_sdk.entity_graphs.schemas import ChunkExtraction
from ragson_sdk.graph_stores.schemas import EntityGraphWriteRequest
from ragson_sdk.testing.embeddings import (
    EMBEDDING_DIMENSIONS,
    FakeEmbeddingModel,
)
from ragson_sdk.testing.graph_stores import FakeGraphStore
from ragson_sdk.testing.vector_stores import FakeVectorStore
from ragson_sdk.vector_stores.naming import COLLECTION_NAME_PREFIX, CollectionNamer
from ragson_sdk.vector_stores.schemas import CollectionManifest

NAMES = CollectionNamer(
    embedding_model_name="fake", vector_store_connection_id="store"
).entity_graph_for("kb")
MANIFEST = CollectionManifest(
    embedding_model="fake",
    embedding_provider_type="openai",
    embedding_dimensions=EMBEDDING_DIMENSIONS,
    chunking=SentenceChunking(),
    last_ingested_at=datetime.now(UTC),
)


class FailingEmbeddingModel(FakeEmbeddingModel):
    @override
    async def _embed_batch(
        self, texts: tuple[str, ...], input_type: EmbeddingInputType
    ) -> EmbeddingBatch:
        raise ConnectionError("the provider does not answer")


def _chunk(ordinal: int, text: str) -> Chunk:
    return Chunk(
        chunk_id=f"a#{ordinal}",
        knowledge_base_id="kb",
        concept_path="a.md",
        ordinal=ordinal,
        text=text,
        content_hash=text,
    )


CHUNKS = (
    _chunk(0, "International Business bought Red Hat."),
    _chunk(1, "international business bought Red Hat."),
    _chunk(2, "International Business Corp. is old."),
    _chunk(3, "Nothing here."),
)


def _extraction(chunk: Chunk, *facts: tuple[str, str, str]) -> ChunkExtraction:
    return cleaned_extraction(
        extraction_source_of(chunk).chunk_key, entities=(), facts=[list(fact) for fact in facts]
    )


EXTRACTIONS = (
    _extraction(CHUNKS[0], ("International Business", "bought", "Red Hat")),
    _extraction(
        CHUNKS[1],
        ("international business", "Bought", "Red Hat"),
        ("International Business", "hired", "Ana"),
    ),
    _extraction(CHUNKS[2], ("International Business Corp.", "is", "old")),
)


def _request(*extractions: ChunkExtraction) -> EntityGraphBuildRequest:
    return EntityGraphBuildRequest(
        knowledge_base_id="kb",
        index_id="default",
        names=NAMES,
        index_manifest=MANIFEST,
        chunks=CHUNKS,
        extractions={extraction.chunk_key: extraction for extraction in extractions},
    )


async def _nothing() -> None:
    return None


def _builder(
    vector_store: FakeVectorStore,
    graph_store: FakeGraphStore,
    embedding_model: FakeEmbeddingModel | None = None,
) -> EntityGraphBuilder:
    return EntityGraphBuilder(
        embedding_model=embedding_model or FakeEmbeddingModel(),
        vector_store=vector_store,
        graph_store=graph_store,
    )


async def test_the_graph_joins_spellings_and_connects_similar_names() -> None:
    vector_store, graph_store = FakeVectorStore(), FakeGraphStore()

    size = await _builder(vector_store, graph_store).build(
        _request(*EXTRACTIONS), before_replace=_nothing
    )

    graph = graph_store.entity_graphs[NAMES.graph_id]
    assert size.facts == len(graph.facts) == 3
    bought = next(fact for fact in graph.facts if fact.predicate == "bought")
    assert (bought.subject, bought.occurrences) == ("International Business", 2)
    assert [(pair.first, pair.second) for pair in graph.similar] == [
        ("International Business", "International Business Corp.")
    ]
    assert graph.passages[3].entities == ()


async def test_the_collections_hold_every_fact_and_name_and_never_show_as_an_index() -> None:
    vector_store = FakeVectorStore()

    size = await _builder(vector_store, FakeGraphStore()).build(
        _request(*EXTRACTIONS), before_replace=_nothing
    )

    assert len(vector_store.chunks_in(NAMES.facts_collection)) == size.facts
    assert len(vector_store.chunks_in(NAMES.names_collection)) == size.entities
    assert not any(
        collection.startswith(COLLECTION_NAME_PREFIX)
        for collection in await vector_store.list_collections()
    )


async def test_a_failed_build_leaves_the_old_graph_in_place() -> None:
    vector_store, graph_store = FakeVectorStore(), FakeGraphStore()
    await _builder(vector_store, graph_store).build(
        _request(EXTRACTIONS[0]), before_replace=_nothing
    )
    old_graph = graph_store.entity_graphs[NAMES.graph_id]
    old_facts = vector_store.chunks_in(NAMES.facts_collection)

    with pytest.raises(ConnectionError):
        await _builder(vector_store, graph_store, FailingEmbeddingModel()).build(
            _request(*EXTRACTIONS), before_replace=_nothing
        )

    assert graph_store.entity_graphs[NAMES.graph_id] == old_graph
    assert vector_store.chunks_in(NAMES.facts_collection) == old_facts


async def test_the_facts_have_the_vector_size_of_the_index() -> None:
    vector_store = FakeVectorStore()
    short_manifest = MANIFEST.model_copy(update={"embedding_dimensions": 16})
    request = _request(EXTRACTIONS[0]).model_copy(update={"index_manifest": short_manifest})

    await _builder(vector_store, FakeGraphStore()).build(request, before_replace=_nothing)

    vectors = vector_store.collections[NAMES.facts_collection].vectors.values()
    assert {len(vector) for vector in vectors} == {16}


async def test_a_stop_request_ends_the_build_before_it_writes() -> None:
    graph_store = FakeGraphStore()
    stop_requested = asyncio.Event()
    stop_requested.set()

    with pytest.raises(EntityGraphStoppedError):
        await _builder(FakeVectorStore(), graph_store).build(
            _request(*EXTRACTIONS), before_replace=_nothing, stop_requested=stop_requested
        )

    assert graph_store.entity_graphs == {}


async def test_an_index_without_facts_has_no_graph_to_build() -> None:
    with pytest.raises(EntityGraphEmptyError):
        await _builder(FakeVectorStore(), FakeGraphStore()).build(
            _request(), before_replace=_nothing
        )


class RecordingGraphStore(FakeGraphStore):
    """Notes whether the facts collection had its new version when the graph was written."""

    def __init__(self, vector_store: FakeVectorStore) -> None:
        super().__init__()
        self._vector_store = vector_store
        self.facts_versions_at_write: list[datetime | None] = []

    @override
    async def _write_entity_graph(self, request: EntityGraphWriteRequest) -> None:
        manifest = await self._vector_store.read_manifest(NAMES.facts_collection)
        self.facts_versions_at_write.append(manifest.last_ingested_at if manifest else None)
        await super()._write_entity_graph(request)


async def test_the_new_version_of_the_facts_never_names_the_old_graph() -> None:
    vector_store = FakeVectorStore()
    graph_store = RecordingGraphStore(vector_store)
    builder = _builder(vector_store, graph_store)
    await builder.build(_request(EXTRACTIONS[0]), before_replace=_nothing)
    first_version = vector_store.collections[NAMES.facts_collection].manifest

    await builder.build(_request(*EXTRACTIONS), before_replace=_nothing)

    assert first_version is not None
    assert graph_store.facts_versions_at_write == [None, first_version.last_ingested_at]
