from enum import StrEnum

from pydantic import Field

from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.entity_graphs.schemas import EntityGraph
from ragson_sdk.knowledge.schemas import ConceptDoc, ConceptLink


class GraphStoreName(StrEnum):
    NEO4J = "neo4j"
    MEMGRAPH = "memgraph"
    FALKORDB = "falkordb"
    LADYBUG = "ladybug"


class GraphNode(FrozenModel):
    path: str
    title: str | None = None
    concept_type: str | None = None
    hops: int = Field(ge=0)


class GraphNeighborhood(FrozenModel):
    nodes: tuple[GraphNode, ...]
    links: tuple[ConceptLink, ...]


class GraphConceptUpsertRequest(FrozenModel):
    knowledge_base_id: str
    concepts: tuple[ConceptDoc, ...]


class GraphLinkUpsertRequest(FrozenModel):
    knowledge_base_id: str
    links: tuple[ConceptLink, ...]


class GraphPruneRequest(FrozenModel):
    knowledge_base_id: str
    keep_paths: tuple[str, ...]


class GraphConceptHashesRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)


class GraphConceptHashes(FrozenModel):
    content_hashes_by_path: dict[str, str]


class EntityGraphWriteRequest(FrozenModel):
    knowledge_base_id: str
    graph_id: str = Field(min_length=1)
    graph: EntityGraph


class EntityGraphCopyRequest(FrozenModel):
    knowledge_base_id: str
    source_graph_id: str = Field(min_length=1)
    target_graph_id: str = Field(min_length=1)


class NeighborhoodRequest(FrozenModel):
    knowledge_base_id: str
    seed_paths: tuple[str, ...] = Field(min_length=1)
    max_hops: int = Field(ge=1)
