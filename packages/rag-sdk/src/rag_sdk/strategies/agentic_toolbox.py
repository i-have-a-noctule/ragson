from collections.abc import Sequence

from pydantic import ValidationError

from rag_sdk.chunks.building import concept_attributes_of, text_content_hash
from rag_sdk.chunks.schemas import AgentToolName, ChunkSignals, ConceptFilter, RetrievedChunk
from rag_sdk.core.latency import measure_latency
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.graph_stores.base import GraphStore
from rag_sdk.graph_stores.schemas import NeighborhoodRequest
from rag_sdk.knowledge.concept_lookup import ConceptLookup
from rag_sdk.language_models.schemas import ToolCall, ToolSpec
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.schemas import RetrievalRequest

SEARCH_SNIPPET_CHARACTERS = 500
FOLLOW_LINKS_MAX_HOPS = 1
WHOLE_DOCUMENT_CHUNK_ID_SUFFIX = "::doc"
WHOLE_DOCUMENT_CHUNK_SCORE = 1.0
WHOLE_DOCUMENT_ORDINAL = 0
SEARCH_TOOL_NAME: AgentToolName = "search"
READ_CONCEPT_TOOL_NAME: AgentToolName = "read_concept"
FOLLOW_LINKS_TOOL_NAME: AgentToolName = "follow_links"
RESULT_LINE_SEPARATOR = "\n"
CONCEPT_PATH_DESCRIPTION = "Bundle-relative concept path, e.g. concepts/hybrid.md"


class SearchToolArguments(FrozenModel):
    query: str
    top_k: int | None = None


class ConceptToolArguments(FrozenModel):
    concept_path: str


def search_tool_spec(search_result_count: int) -> ToolSpec:
    return ToolSpec(
        name=SEARCH_TOOL_NAME,
        description=(
            "Hybrid (semantic + lexical) search over the knowledge base chunks. "
            "Returns chunk ids, concept paths and snippets."
        ),
        parameters_schema={
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "Search query text"},
                "top_k": {
                    "type": "integer",
                    "description": "Number of chunks to return",
                    "default": search_result_count,
                },
            },
            "required": ["query"],
        },
    )


def read_concept_tool_spec() -> ToolSpec:
    return ToolSpec(
        name=READ_CONCEPT_TOOL_NAME,
        description=(
            "Read the full markdown body of one concept document. "
            "Use when a snippet looks promising and you need the complete content."
        ),
        parameters_schema={
            "type": "object",
            "properties": {
                "concept_path": {"type": "string", "description": CONCEPT_PATH_DESCRIPTION}
            },
            "required": ["concept_path"],
        },
    )


def follow_links_tool_spec() -> ToolSpec:
    return ToolSpec(
        name=FOLLOW_LINKS_TOOL_NAME,
        description=(
            "List the concepts directly linked to one concept in the knowledge graph. "
            "Use to navigate to related concepts."
        ),
        parameters_schema={
            "type": "object",
            "properties": {
                "concept_path": {"type": "string", "description": CONCEPT_PATH_DESCRIPTION}
            },
            "required": ["concept_path"],
        },
    )


class AgenticToolbox:
    def __init__(
        self,
        *,
        search_retriever: Retriever,
        concept_lookup: ConceptLookup,
        graph_store: GraphStore | None,
        knowledge_base_ids: Sequence[str],
        index_id: str,
        concept_filter: ConceptFilter | None,
        search_result_count: int,
        max_tool_result_characters: int,
    ) -> None:
        self._search_retriever = search_retriever
        self._concept_lookup = concept_lookup
        self._graph_store = graph_store
        self._knowledge_base_ids = tuple(knowledge_base_ids)
        self._index_id = index_id
        self._concept_filter = concept_filter
        self._search_result_count = search_result_count
        self._max_tool_result_characters = max_tool_result_characters
        self._touched_chunks: dict[str, RetrievedChunk] = {}

    @property
    def touched_chunks(self) -> tuple[RetrievedChunk, ...]:
        return tuple(self._touched_chunks.values())

    def tool_specs(self) -> tuple[ToolSpec, ...]:
        base_specs = (search_tool_spec(self._search_result_count), read_concept_tool_spec())
        if self._graph_store is None:
            return base_specs
        return (*base_specs, follow_links_tool_spec())

    def execute(self, call: ToolCall) -> str:
        try:
            tool_output = self._dispatch(call)
        except ValidationError as error:
            return f"invalid arguments for {call.name}: {error}"
        return tool_output[: self._max_tool_result_characters]

    def _dispatch(self, call: ToolCall) -> str:
        if call.name == SEARCH_TOOL_NAME:
            return self._execute_search(SearchToolArguments.model_validate(call.arguments))
        if call.name == READ_CONCEPT_TOOL_NAME:
            return self._execute_read_concept(ConceptToolArguments.model_validate(call.arguments))
        if call.name == FOLLOW_LINKS_TOOL_NAME and self._graph_store is not None:
            return self._execute_follow_links(
                self._graph_store, ConceptToolArguments.model_validate(call.arguments)
            )
        return f"unknown tool: {call.name}"

    def _execute_search(self, arguments: SearchToolArguments) -> str:
        retrieval = self._search_retriever.retrieve(
            RetrievalRequest(
                query=arguments.query,
                knowledge_base_ids=self._knowledge_base_ids,
                top_k=arguments.top_k or self._search_result_count,
                index_id=self._index_id,
                concept_filter=self._concept_filter,
            )
        )
        for chunk in retrieval.chunks:
            self._touched_chunks.setdefault(
                chunk.chunk_id,
                chunk.model_copy(
                    update={
                        "signals": chunk.signals.model_copy(update={"found_by": SEARCH_TOOL_NAME})
                    }
                ),
            )
        result_lines = [
            f"{chunk.chunk_id} | {chunk.concept_path} | {chunk.concept.title or ''} | "
            f"{chunk.text[:SEARCH_SNIPPET_CHARACTERS]}"
            for chunk in retrieval.chunks
        ]
        return RESULT_LINE_SEPARATOR.join(result_lines) if result_lines else "no results"

    def _execute_read_concept(self, arguments: ConceptToolArguments) -> str:
        located_concept = self._concept_lookup.find(
            self._knowledge_base_ids, arguments.concept_path
        )
        if located_concept is None:
            return f"concept not found: {arguments.concept_path}"
        concept = located_concept.concept
        whole_document_chunk_id = f"{concept.path}{WHOLE_DOCUMENT_CHUNK_ID_SUFFIX}"
        self._touched_chunks.setdefault(
            whole_document_chunk_id,
            RetrievedChunk(
                chunk_id=whole_document_chunk_id,
                knowledge_base_id=located_concept.knowledge_base_id,
                concept_path=concept.path,
                ordinal=WHOLE_DOCUMENT_ORDINAL,
                text=concept.body,
                content_hash=text_content_hash(concept.body),
                concept=concept_attributes_of(concept),
                score=WHOLE_DOCUMENT_CHUNK_SCORE,
                signals=ChunkSignals(found_by=READ_CONCEPT_TOOL_NAME),
            ),
        )
        return concept.body

    def _execute_follow_links(
        self, graph_store: GraphStore, arguments: ConceptToolArguments
    ) -> str:
        located_concept = self._concept_lookup.find(
            self._knowledge_base_ids, arguments.concept_path
        )
        if located_concept is None:
            return f"concept not found: {arguments.concept_path}"
        with measure_latency("graph_traversal"):
            neighborhood = graph_store.neighborhood(
                NeighborhoodRequest(
                    knowledge_base_id=located_concept.knowledge_base_id,
                    seed_paths=(arguments.concept_path,),
                    max_hops=FOLLOW_LINKS_MAX_HOPS,
                )
            )
        result_lines = [
            f"{node.path} — {node.title} ({node.hops} hop(s))"
            for node in neighborhood.nodes
            if node.path != arguments.concept_path
        ]
        return RESULT_LINE_SEPARATOR.join(result_lines) if result_lines else "no linked concepts"
