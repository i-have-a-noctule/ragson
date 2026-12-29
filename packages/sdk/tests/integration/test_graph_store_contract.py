"""The promises of GraphStore, on every store.

Catches:
- a store that is down and looks like an empty one, so an answer silently misses its documents
- a link to a missing document that stores the text "None" as its hash
- a neighborhood that ignores its depth, so an answer reads unrelated documents
- a prune or a delete that touches another knowledge base
- an entity graph that mixes the passages of two indexes
- a raw vendor error that reaches the user as a server error
"""

from collections.abc import AsyncIterator, Callable
from pathlib import Path

import pytest

from ragson_sdk.entity_graphs.schemas import (
    EntityGraph,
    GraphFact,
    GraphPassage,
    SimilarEntities,
)
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.errors import GraphStoreOperationError
from ragson_sdk.graph_stores.schemas import (
    EntityGraphCopyRequest,
    EntityGraphWriteRequest,
    GraphConceptHashesRequest,
    GraphConceptUpsertRequest,
    GraphLinkUpsertRequest,
    GraphPruneRequest,
    NeighborhoodRequest,
)
from ragson_sdk.integrations.falkordb.graph_store import FalkorDbGraphStore
from ragson_sdk.integrations.ladybug.graph_store import LadybugGraphStore
from ragson_sdk.integrations.memgraph.graph_store import MemgraphGraphStore
from ragson_sdk.integrations.neo4j.graph_store import Neo4jGraphStore
from ragson_sdk.knowledge.schemas import ConceptDoc, ConceptLink
from ragson_testkit.store_backends import (
    GRAPH_STORES,
    AddressOf,
    StoreBackend,
    every_server,
    every_store,
    one_connection_at_a_time,
)

CLIENTS: dict[str, Callable[[AddressOf, Path], GraphStore]] = {
    "memgraph": lambda address_of, _: MemgraphGraphStore(
        uri=f"bolt://{address_of('memgraph', 7687)}", user="", password=""
    ),
    "ladybug": lambda _, directory: LadybugGraphStore(directory=directory / "graph"),
    "neo4j": lambda address_of, _: Neo4jGraphStore(
        uri=f"bolt://{address_of('neo4j', 7687)}", user="neo4j", password="ragson-test"
    ),
    "falkordb": lambda address_of, _: FalkorDbGraphStore(
        uri=f"redis://{address_of('falkordb', 6379)}"
    ),
}


@pytest.fixture(params=every_store(GRAPH_STORES))
async def store(request, stack, tmp_path: Path) -> AsyncIterator[GraphStore]:
    client = CLIENTS[request.param.name](stack.address, tmp_path)
    with one_connection_at_a_time(request.param):
        await client.connect()
    yield client
    await client.close()


@pytest.fixture
async def new_knowledge_base(
    store: GraphStore, unique_name: Callable[[str], str]
) -> AsyncIterator[Callable[[], str]]:
    names: list[str] = []

    def knowledge_base_id() -> str:
        names.append(unique_name("kb"))
        return names[-1]

    yield knowledge_base_id
    for name in names:
        await store.delete_knowledge_base(name)


@pytest.fixture
def knowledge_base_id(new_knowledge_base: Callable[[], str]) -> str:
    return new_knowledge_base()


@pytest.fixture
async def new_graph(
    store: GraphStore, unique_name: Callable[[str], str]
) -> AsyncIterator[Callable[[], str]]:
    names: list[str] = []

    def graph_id() -> str:
        names.append(unique_name("graph"))
        return names[-1]

    yield graph_id
    for name in names:
        await store.delete_entity_graph(name)


async def write_documents(
    store: GraphStore, knowledge_base_id: str, *paths: str, version: str = "v1"
) -> None:
    await store.upsert_concepts(
        GraphConceptUpsertRequest(
            knowledge_base_id=knowledge_base_id,
            concepts=tuple(
                ConceptDoc(
                    path=path,
                    concept_type="policy",
                    title=f"Title of {path}",
                    body="",
                    content_hash=f"{version} of {path}",
                )
                for path in paths
            ),
        )
    )


async def write_links(store: GraphStore, knowledge_base_id: str, *links: tuple[str, str]) -> int:
    return await store.upsert_links(
        GraphLinkUpsertRequest(
            knowledge_base_id=knowledge_base_id,
            links=tuple(ConceptLink(source=source, target=target) for source, target in links),
        )
    )


async def hashes(store: GraphStore, knowledge_base_id: str) -> dict[str, str]:
    stored = await store.concept_hashes(
        GraphConceptHashesRequest(knowledge_base_id=knowledge_base_id)
    )
    return stored.content_hashes_by_path


async def hops_from(
    store: GraphStore, knowledge_base_id: str, seed: str, *, max_hops: int
) -> dict[str, int]:
    neighborhood = await store.neighborhood(
        NeighborhoodRequest(
            knowledge_base_id=knowledge_base_id, seed_paths=(seed,), max_hops=max_hops
        )
    )
    return {node.path: node.hops for node in neighborhood.nodes}


async def test_a_missing_knowledge_base_reads_as_empty(
    store: GraphStore, knowledge_base_id: str
) -> None:
    neighborhood = await store.neighborhood(
        NeighborhoodRequest(knowledge_base_id=knowledge_base_id, seed_paths=("a.md",), max_hops=2)
    )

    assert await hashes(store, knowledge_base_id) == {}
    assert [node.path for node in neighborhood.nodes] == ["a.md"]
    assert neighborhood.links == ()
    assert await store.entity_graph(knowledge_base_id) is None
    await store.delete_knowledge_base(knowledge_base_id)


async def test_a_second_write_updates_the_document(
    store: GraphStore, knowledge_base_id: str
) -> None:
    await write_documents(store, knowledge_base_id, "a.md", "b.md")

    await write_documents(store, knowledge_base_id, "a.md", version="v2")

    assert await hashes(store, knowledge_base_id) == {"a.md": "v2 of a.md", "b.md": "v1 of b.md"}


async def test_a_link_to_a_missing_document_makes_a_document_with_an_empty_hash(
    store: GraphStore, knowledge_base_id: str
) -> None:
    await write_documents(store, knowledge_base_id, "a.md")

    links_created = await write_links(store, knowledge_base_id, ("a.md", "missing.md"))

    assert links_created == 1
    assert await hashes(store, knowledge_base_id) == {"a.md": "v1 of a.md", "missing.md": ""}


async def test_a_repeated_link_is_stored_once(store: GraphStore, knowledge_base_id: str) -> None:
    await write_documents(store, knowledge_base_id, "a.md", "b.md")
    await write_links(store, knowledge_base_id, ("a.md", "b.md"))

    links_created = await write_links(store, knowledge_base_id, ("a.md", "b.md"))

    neighborhood = await store.neighborhood(
        NeighborhoodRequest(knowledge_base_id=knowledge_base_id, seed_paths=("a.md",), max_hops=1)
    )
    assert links_created == 0
    assert neighborhood.links == (ConceptLink(source="a.md", target="b.md"),)


async def test_a_neighborhood_follows_links_both_ways_up_to_its_depth(
    store: GraphStore, knowledge_base_id: str
) -> None:
    await write_documents(store, knowledge_base_id, "a.md", "b.md", "c.md", "d.md", "e.md")
    await write_links(
        store, knowledge_base_id, ("a.md", "b.md"), ("c.md", "b.md"), ("c.md", "d.md")
    )

    one_hop = await hops_from(store, knowledge_base_id, "a.md", max_hops=1)
    two_hops = await hops_from(store, knowledge_base_id, "a.md", max_hops=2)

    assert one_hop == {"a.md": 0, "b.md": 1}
    assert two_hops == {"a.md": 0, "b.md": 1, "c.md": 2}


async def test_a_prune_removes_only_the_old_documents_of_its_knowledge_base(
    store: GraphStore, new_knowledge_base: Callable[[], str]
) -> None:
    pruned, other = new_knowledge_base(), new_knowledge_base()
    await write_documents(store, pruned, "kept.md", "old.md")
    await write_links(store, pruned, ("kept.md", "old.md"))
    await write_documents(store, other, "old.md")

    deleted = await store.prune_concepts(
        GraphPruneRequest(knowledge_base_id=pruned, keep_paths=("kept.md",))
    )

    assert deleted == 1
    assert await hashes(store, pruned) == {"kept.md": "v1 of kept.md"}
    assert await hashes(store, other) == {"old.md": "v1 of old.md"}


async def test_a_delete_removes_one_knowledge_base_and_keeps_the_others(
    store: GraphStore, new_knowledge_base: Callable[[], str]
) -> None:
    deleted, kept = new_knowledge_base(), new_knowledge_base()
    await write_documents(store, deleted, "a.md")
    await write_documents(store, kept, "a.md")

    await store.delete_knowledge_base(deleted)

    knowledge_base_ids = await store.list_knowledge_base_ids()
    assert deleted not in knowledge_base_ids
    assert kept in knowledge_base_ids


REFUND_GRAPH = EntityGraph(
    passages=(
        GraphPassage(chunk_id="a#0", concept_path="a.md", entities=("Refund", "Customer")),
        GraphPassage(chunk_id="b#0", concept_path="b.md", entities=("Money back",)),
    ),
    facts=(
        GraphFact(
            fact_id="f1", subject="Customer", predicate="asks for", object="Refund", occurrences=3
        ),
    ),
    similar=(SimilarEntities(first="Refund", second="Money back", score=0.9),),
)
SHIPPING_GRAPH = EntityGraph(
    passages=(GraphPassage(chunk_id="a#0", concept_path="a.md", entities=("Shipping",)),)
)


async def write_graph(store: GraphStore, graph_id: str, graph: EntityGraph) -> None:
    await store.replace_entity_graph(
        EntityGraphWriteRequest(knowledge_base_id="refund_kb", graph_id=graph_id, graph=graph)
    )


def comparable(graph: EntityGraph | None) -> dict[str, set[object]] | None:
    """The contents of a graph with no order, because no store promises one."""
    if graph is None:
        return None
    return {
        "passages": {
            (passage.chunk_id, passage.concept_path, frozenset(passage.entities))
            for passage in graph.passages
        },
        "facts": set(graph.facts),
        "similar": {
            (frozenset((pair.first, pair.second)), round(pair.score, 3)) for pair in graph.similar
        },
    }


async def test_two_entity_graphs_of_one_knowledge_base_stay_apart(
    store: GraphStore, new_graph: Callable[[], str]
) -> None:
    refunds, shipping = new_graph(), new_graph()

    await write_graph(store, refunds, REFUND_GRAPH)
    await write_graph(store, shipping, SHIPPING_GRAPH)

    assert comparable(await store.entity_graph(refunds)) == comparable(REFUND_GRAPH)
    assert comparable(await store.entity_graph(shipping)) == comparable(SHIPPING_GRAPH)


async def test_a_new_entity_graph_replaces_the_old_one(
    store: GraphStore, new_graph: Callable[[], str]
) -> None:
    graph_id = new_graph()
    await write_graph(store, graph_id, REFUND_GRAPH)

    await write_graph(store, graph_id, SHIPPING_GRAPH)

    assert comparable(await store.entity_graph(graph_id)) == comparable(SHIPPING_GRAPH)


async def test_a_copied_entity_graph_outlives_its_source(
    store: GraphStore, new_graph: Callable[[], str]
) -> None:
    source, target = new_graph(), new_graph()
    await write_graph(store, source, REFUND_GRAPH)
    await write_graph(store, target, SHIPPING_GRAPH)

    await store.copy_entity_graph(
        EntityGraphCopyRequest(
            knowledge_base_id="refund_kb", source_graph_id=source, target_graph_id=target
        )
    )
    await store.delete_entity_graph(source)

    assert await store.entity_graph(source) is None
    assert comparable(await store.entity_graph(target)) == comparable(REFUND_GRAPH)


async def test_a_copy_of_no_entity_graph_removes_the_target(
    store: GraphStore, new_graph: Callable[[], str]
) -> None:
    source, target = new_graph(), new_graph()
    await write_graph(store, target, REFUND_GRAPH)

    await store.copy_entity_graph(
        EntityGraphCopyRequest(
            knowledge_base_id="refund_kb", source_graph_id=source, target_graph_id=target
        )
    )

    assert await store.entity_graph(target) is None


@pytest.mark.parametrize("backend", every_server(GRAPH_STORES))
async def test_a_store_that_is_down_never_reads_as_empty(
    backend: StoreBackend, stack, relay_to, tmp_path: Path
) -> None:
    def closed_address(service: str, port: int) -> str:
        relay = relay_to(stack.address(service, port))
        relay.stop()
        return relay.address

    client = CLIENTS[backend.name](closed_address, tmp_path)

    with pytest.raises(GraphStoreOperationError):
        await hashes_after_connection(client)


async def hashes_after_connection(client: GraphStore) -> dict[str, str]:
    """FalkorDB fails when it connects, and the others fail at the first read."""
    await client.connect()
    try:
        return await hashes(client, "refund_kb")
    finally:
        await client.close()


@pytest.mark.parametrize("backend", every_server(GRAPH_STORES))
async def test_a_store_that_goes_down_gives_the_error_of_the_port(
    backend: StoreBackend, stack, relay_to, tmp_path: Path
) -> None:
    relays = []

    def relayed_address(service: str, port: int) -> str:
        relays.append(relay_to(stack.address(service, port)))
        return relays[-1].address

    client = CLIENTS[backend.name](relayed_address, tmp_path)
    await client.connect()
    assert await client.is_reachable()

    relays[0].stop()

    assert not await client.is_reachable()
    with pytest.raises(GraphStoreOperationError):
        await hashes(client, "refund_kb")
    await client.close()
