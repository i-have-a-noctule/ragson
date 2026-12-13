from collections.abc import Sequence
from typing import Protocol

from ragson_sdk.graph_stores.schemas import GraphNeighborhood, GraphNode, NeighborhoodRequest
from ragson_sdk.knowledge.schemas import ConceptLink


class NeighborsOf(Protocol):
    async def __call__(
        self, knowledge_base_id: str, frontier: list[str], visited: list[str], hop: int
    ) -> Sequence[GraphNode]:
        """The nodes one link away from the frontier that no earlier hop found."""
        ...


class LinksAmong(Protocol):
    async def __call__(
        self, knowledge_base_id: str, node_paths: list[str]
    ) -> Sequence[ConceptLink]:
        """The links whose two ends are both in the given nodes."""
        ...


async def neighborhood_by_hops(
    request: NeighborhoodRequest, *, neighbors_of: NeighborsOf, links_among: LinksAmong
) -> GraphNeighborhood:
    nodes_by_path = {seed: GraphNode(path=seed, hops=0) for seed in request.seed_paths}
    frontier = list(request.seed_paths)
    for hop in range(1, request.max_hops + 1):
        if not frontier:
            break
        discovered = await neighbors_of(
            request.knowledge_base_id, frontier, list(nodes_by_path), hop
        )
        nodes_by_path.update((node.path, node) for node in discovered)
        frontier = [node.path for node in discovered]
    return GraphNeighborhood(
        nodes=tuple(nodes_by_path.values()),
        links=tuple(await links_among(request.knowledge_base_id, list(nodes_by_path))),
    )
