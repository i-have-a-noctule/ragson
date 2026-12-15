import os
from collections.abc import AsyncIterator
from pathlib import Path

import pytest

from ragson_sdk.entity_graphs.schemas import (
    EntityGraph,
    GraphFact,
    GraphPassage,
    SimilarEntities,
)
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.schemas import (
    EntityGraphCopyRequest,
    EntityGraphWriteRequest,
    GraphConceptUpsertRequest,
)
from ragson_sdk.integrations.falkordb.graph_store import FalkorDbGraphStore
from ragson_sdk.integrations.ladybug.graph_store import LadybugGraphStore
from ragson_sdk.integrations.memgraph.graph_store import MemgraphGraphStore
from ragson_sdk.integrations.neo4j.graph_store import Neo4jGraphStore
from ragson_sdk.knowledge.schemas import ConceptDoc
from ragson_sdk.testing.graph_stores import FakeGraphStore
from ragson_sdk.vector_stores.naming import COLLECTION_NAME_PREFIX, CollectionNamer

KNOWLEDGE_BASE_ID = "entity-graph-contract"
GRAPH = EntityGraph(
    passages=(
        GraphPassage(chunk_id="a#0", concept_path="a.md", entities=("IBM", "Red Hat")),
        GraphPassage(chunk_id="b#0", concept_path="b.md", entities=("IBM Corp.",)),
        GraphPassage(chunk_id="c#0", concept_path="c.md"),
    ),
    facts=(
        GraphFact(fact_id="f1", subject="IBM", predicate="bought", object="Red Hat", occurrences=2),
        GraphFact(fact_id="f2", subject="IBM", predicate="owns", object="Red Hat"),
    ),
    similar=(SimilarEntities(first="IBM", second="IBM Corp.", score=0.91),),
)
OTHER_GRAPH = EntityGraph(
    passages=(GraphPassage(chunk_id="a#0", concept_path="a.md", entities=("IBM",)),)
)


def _server_store(name: str) -> GraphStore:
    """The servers run only where a developer starts them: set <NAME>_TEST_URI."""
    uri = os.environ.get(f"{name.upper()}_TEST_URI")
    if not uri:
        pytest.skip(f"{name} is not running")
    if name == "falkordb":
        return FalkorDbGraphStore(uri=uri)
    if name == "memgraph":
        return MemgraphGraphStore(uri=uri, user="", password="")
    return Neo4jGraphStore(
        uri=uri, user="neo4j", password=os.environ.get("NEO4J_TEST_PASSWORD", "")
    )


@pytest.fixture(params=["fake", "ladybug", "neo4j", "memgraph", "falkordb"])
async def store(request: pytest.FixtureRequest, tmp_path: Path) -> AsyncIterator[GraphStore]:
    if request.param == "fake":
        graph_store: GraphStore = FakeGraphStore()
    elif request.param == "ladybug":
        graph_store = LadybugGraphStore(directory=tmp_path)
    else:
        graph_store = _server_store(request.param)
    await graph_store.connect()
    yield graph_store
    for graph_id in ("first", "second"):
        await graph_store.delete_entity_graph(graph_id)
    await graph_store.delete_knowledge_base(KNOWLEDGE_BASE_ID)
    await graph_store.close()


def _write(graph_id: str, graph: EntityGraph) -> EntityGraphWriteRequest:
    return EntityGraphWriteRequest(
        knowledge_base_id=KNOWLEDGE_BASE_ID, graph_id=graph_id, graph=graph
    )


async def test_a_written_graph_loads_with_the_same_nodes_and_weights(store: GraphStore) -> None:
    await store.replace_entity_graph(_write("first", GRAPH))

    assert await store.entity_graph("first") == GRAPH


async def test_two_graphs_with_the_same_names_never_mix(store: GraphStore) -> None:
    await store.replace_entity_graph(_write("first", GRAPH))
    await store.replace_entity_graph(_write("second", OTHER_GRAPH))

    assert await store.entity_graph("first") == GRAPH
    assert await store.entity_graph("second") == OTHER_GRAPH

    await store.delete_entity_graph("first")

    assert await store.entity_graph("first") is None
    assert await store.entity_graph("second") == OTHER_GRAPH


async def test_a_second_write_replaces_the_graph(store: GraphStore) -> None:
    await store.replace_entity_graph(_write("first", GRAPH))
    await store.replace_entity_graph(_write("first", OTHER_GRAPH))

    assert await store.entity_graph("first") == OTHER_GRAPH


async def test_a_copy_holds_the_source_and_a_missing_source_removes_the_target(
    store: GraphStore,
) -> None:
    copy = EntityGraphCopyRequest(
        knowledge_base_id=KNOWLEDGE_BASE_ID, source_graph_id="first", target_graph_id="second"
    )
    await store.replace_entity_graph(_write("first", GRAPH))

    await store.copy_entity_graph(copy)
    assert await store.entity_graph("second") == GRAPH

    await store.delete_entity_graph("first")
    await store.copy_entity_graph(copy)
    assert await store.entity_graph("second") is None


async def test_the_entity_graph_leaves_the_document_graph_alone(store: GraphStore) -> None:
    concept = ConceptDoc(
        path="a.md",
        title="A",
        concept_type="Reference",
        body="text",
        content_hash="hash",
    )
    await store.upsert_concepts(
        GraphConceptUpsertRequest(knowledge_base_id=KNOWLEDGE_BASE_ID, concepts=(concept,))
    )
    await store.replace_entity_graph(_write("first", GRAPH))
    await store.delete_entity_graph("first")

    assert KNOWLEDGE_BASE_ID in await store.list_knowledge_base_ids()


def test_the_collections_of_a_graph_never_look_like_an_index() -> None:
    namer = CollectionNamer(embedding_model_name="model", vector_store_connection_id="qdrant")
    names = namer.entity_graph_for("kb", "recursive")

    assert names != namer.entity_graph_for("kb")
    assert not names.facts_collection.startswith(COLLECTION_NAME_PREFIX)
    assert not names.names_collection.startswith(COLLECTION_NAME_PREFIX)
