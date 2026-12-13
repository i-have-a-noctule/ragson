from collections.abc import Mapping
from typing import ClassVar, override

from pydantic import Field, JsonValue

from ragson_sdk.chunks.schemas import AgentToolName, KnowledgeBaseVocabulary, RetrievedChunk
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.schemas import RetrievalRequest
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.search_filters import (
    SearchFilterArguments,
    search_filters_schema,
    search_scope,
)

SEARCH_TOOL_NAME: AgentToolName = "search"
SEARCH_SNIPPET_CHARACTERS = 500
RESULT_LINE_SEPARATOR = "\n"
NO_RESULTS = "no results"
NO_RESULTS_IN_RUN_FILTER = "no results: these filters exclude everything this run may search"
MINIMUM_SEARCH_TOP_K = 1
MAXIMUM_SEARCH_TOP_K = 20


class SearchToolArguments(FrozenModel):
    query: str
    top_k: int | None = Field(default=None, ge=MINIMUM_SEARCH_TOP_K, le=MAXIMUM_SEARCH_TOP_K)
    filters: SearchFilterArguments = SearchFilterArguments()


def _found_by_search(chunk: RetrievedChunk) -> RetrievedChunk:
    return chunk.model_copy(
        update={"signals": chunk.signals.model_copy(update={"found_by": SEARCH_TOOL_NAME})}
    )


def _result_line(chunk: RetrievedChunk) -> str:
    return (
        f"{chunk.chunk_id} | {chunk.concept_path} | {chunk.concept.title or ''} | "
        f"{chunk.text[:SEARCH_SNIPPET_CHARACTERS]}"
    )


class SearchTool(AgentTool):
    name: ClassVar[AgentToolName] = SEARCH_TOOL_NAME

    def __init__(
        self,
        *,
        search_retriever: Retriever,
        search_result_count: int,
        vocabulary: KnowledgeBaseVocabulary | None = None,
    ) -> None:
        self._search_retriever = search_retriever
        self._search_result_count = search_result_count
        self._vocabulary = vocabulary or KnowledgeBaseVocabulary()

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(
            name=self.name,
            description=(
                "Hybrid (semantic + lexical) search over the knowledge base chunks. "
                "Returns chunk ids, concept paths and snippets. A good query holds the names, "
                "codes and key words of one topic, not the full question. Search each topic of "
                "the question on its own."
            ),
            parameters_schema={
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The names, codes and key words of one topic",
                    },
                    "top_k": {
                        "type": "integer",
                        "description": (
                            f"Number of chunks to return, from {MINIMUM_SEARCH_TOP_K} to "
                            f"{MAXIMUM_SEARCH_TOP_K}. Keep the default unless the results "
                            "miss the topic."
                        ),
                        "default": self._search_result_count,
                        "minimum": MINIMUM_SEARCH_TOP_K,
                        "maximum": MAXIMUM_SEARCH_TOP_K,
                    },
                    "filters": search_filters_schema(self._vocabulary),
                },
                "required": ["query"],
            },
        )

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        search_arguments = SearchToolArguments.model_validate(arguments, context=self._vocabulary)
        scope = search_scope(search_arguments.filters.concept_filter(), context.concept_filter)
        if scope.matches_nothing:
            return AgentToolOutput(text=NO_RESULTS_IN_RUN_FILTER)
        retrieval = await self._search_retriever.retrieve(
            RetrievalRequest(
                query=search_arguments.query,
                knowledge_base_ids=context.knowledge_base_ids,
                top_k=search_arguments.top_k or self._search_result_count,
                index_id=context.index_id,
                concept_filter=scope.concept_filter,
            )
        )
        found_chunks = retrieval.chunks
        result_lines = [_result_line(chunk) for chunk in found_chunks]
        return AgentToolOutput(
            text=RESULT_LINE_SEPARATOR.join(result_lines) if result_lines else NO_RESULTS,
            touched_chunks=tuple(_found_by_search(chunk) for chunk in found_chunks),
        )
