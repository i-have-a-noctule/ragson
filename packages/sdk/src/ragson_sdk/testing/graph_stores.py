from collections.abc import Sequence
from typing import ClassVar, override

from ragson_sdk.entity_graphs.schemas import EntityGraph
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.schemas import (
    EntityGraphWriteRequest,
    GraphConceptHashes,
    GraphConceptHashesRequest,
    GraphConceptUpsertRequest,
    GraphLinkUpsertRequest,
    GraphNeighborhood,
    GraphNode,
    GraphPruneRequest,
    GraphStoreName,
    NeighborhoodRequest,
)
from ragson_sdk.knowledge.schemas import ConceptLink
from ragson_sdk.testing.schemas import StoredNode
from ragson_sdk.tracing.base import TracingRuntime


class FakeGraphStore(GraphStore):
    name: ClassVar[GraphStoreName] = GraphStoreName.NEO4J

    def __init__(self, *, tracing: TracingRuntime | None = None) -> None:
        super().__init__(tracing=tracing)
        self.nodes: dict[str, dict[str, StoredNode]] = {}
        self.links: dict[str, set[ConceptLink]] = {}
        self.entity_graphs: dict[str, EntityGraph] = {}

    @override
    async def _ping(self) -> bool:
        return True

    @override
    async def _server_version(self) -> str | None:
        return None

    @override
    async def _close(self) -> None:
        return None

    @override
    async def _upsert_concepts(self, request: GraphConceptUpsertRequest) -> None:
        nodes = self.nodes.setdefault(request.knowledge_base_id, {})
        for concept in request.concepts:
            nodes[concept.path] = StoredNode(
                title=concept.title,
                concept_type=concept.concept_type,
                content_hash=concept.content_hash,
            )

    @override
    async def _upsert_links(self, request: GraphLinkUpsertRequest) -> int:
        links = self.links.setdefault(request.knowledge_base_id, set())
        created_links = set(request.links) - links
        links.update(created_links)
        return len(created_links)

    @override
    async def _prune_concepts(self, request: GraphPruneRequest) -> int:
        nodes = self.nodes.setdefault(request.knowledge_base_id, {})
        removed_paths = [path for path in nodes if path not in request.keep_paths]
        for path in removed_paths:
            del nodes[path]
        self.links[request.knowledge_base_id] = {
            link  # pyright: ignore[reportUnhashable]
            for link in self.links.get(request.knowledge_base_id, set())
            if link.source in nodes and link.target in nodes
        }
        return len(removed_paths)

    @override
    async def _neighborhood(self, request: NeighborhoodRequest) -> GraphNeighborhood:
        stored_nodes = self.nodes.get(request.knowledge_base_id, {})
        knowledge_base_links = self.links.get(request.knowledge_base_id, set())
        nodes_by_path = {seed: GraphNode(path=seed, hops=0) for seed in request.seed_paths}
        undirected: dict[str, set[str]] = {}
        for link in knowledge_base_links:
            undirected.setdefault(link.source, set()).add(link.target)
            undirected.setdefault(link.target, set()).add(link.source)
        frontier = list(request.seed_paths)
        for hop in range(1, request.max_hops + 1):
            next_frontier: list[str] = []
            for path in frontier:
                for neighbor in undirected.get(path, set()) - set(nodes_by_path):
                    stored = stored_nodes.get(neighbor)
                    nodes_by_path[neighbor] = GraphNode(
                        path=neighbor,
                        title=stored.title if stored else None,
                        concept_type=stored.concept_type if stored else None,
                        hops=hop,
                    )
                    next_frontier.append(neighbor)
            frontier = next_frontier
        return GraphNeighborhood(
            nodes=tuple(nodes_by_path.values()),
            links=tuple(
                link
                for link in knowledge_base_links
                if link.source in nodes_by_path and link.target in nodes_by_path
            ),
        )

    @override
    async def _concept_hashes(self, request: GraphConceptHashesRequest) -> GraphConceptHashes:
        stored_nodes = self.nodes.get(request.knowledge_base_id, {})
        return GraphConceptHashes(
            content_hashes_by_path={path: node.content_hash for path, node in stored_nodes.items()}
        )

    @override
    async def _delete_knowledge_base(self, knowledge_base_id: str) -> None:
        self.nodes.pop(knowledge_base_id, None)
        self.links.pop(knowledge_base_id, None)

    @override
    async def _write_entity_graph(self, request: EntityGraphWriteRequest) -> None:
        self.entity_graphs[request.graph_id] = request.graph

    @override
    async def _entity_graph(self, graph_id: str) -> EntityGraph:
        return self.entity_graphs.get(graph_id, EntityGraph(passages=()))

    @override
    async def _delete_entity_graph(self, graph_id: str) -> None:
        self.entity_graphs.pop(graph_id, None)

    @override
    async def _list_knowledge_base_ids(self) -> Sequence[str]:
        return list(self.nodes)
