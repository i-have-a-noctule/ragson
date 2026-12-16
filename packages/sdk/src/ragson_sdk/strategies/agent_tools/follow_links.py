from collections.abc import Mapping
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.schemas import NeighborhoodRequest
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.concept_arguments import (
    CONCEPT_PATH_PARAMETERS_SCHEMA,
    ConceptToolArguments,
    concept_not_found,
)
from ragson_sdk.strategies.agent_tools.results import cut_text
from ragson_sdk.strategies.agent_tools.scope import concept_in_scope, outside_scope

FOLLOW_LINKS_TOOL_NAME: AgentToolName = "follow_links"
FOLLOW_LINKS_MAX_HOPS = 1
RESULT_LINE_SEPARATOR = "\n"
NO_LINKED_CONCEPTS = "no linked concepts"


def outside_scope_count(dropped_count: int) -> str:
    return f"({dropped_count} more linked concept(s) are outside the scope of this run)"


class FollowLinksTool(AgentTool):
    name: ClassVar[AgentToolName] = FOLLOW_LINKS_TOOL_NAME

    def __init__(self, *, concept_lookup: ConceptLookup, graph_store: GraphStore) -> None:
        self._concept_lookup = concept_lookup
        self._graph_store = graph_store

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(
            name=self.name,
            description=(
                "List the concepts directly linked to one concept in the knowledge graph. "
                "Use to navigate to related concepts."
            ),
            parameters_schema=CONCEPT_PATH_PARAMETERS_SCHEMA,
        )

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        concept_arguments = ConceptToolArguments.model_validate(arguments)
        concept_path = concept_arguments.concept_path
        located_concept = await self._concept_lookup.find(context.knowledge_base_ids, concept_path)
        if located_concept is None:
            return AgentToolOutput(text=concept_not_found(concept_path))
        if not concept_in_scope(located_concept.concept, context.concept_filter):
            return AgentToolOutput(text=outside_scope(concept_path))
        with measure_latency("graph_traversal"):
            neighborhood = await self._graph_store.neighborhood(
                NeighborhoodRequest(
                    knowledge_base_id=located_concept.knowledge_base_id,
                    seed_paths=(concept_path,),
                    max_hops=FOLLOW_LINKS_MAX_HOPS,
                )
            )
        linked_nodes = [node for node in neighborhood.nodes if node.path != concept_path]
        nodes_in_scope = [node for node in linked_nodes if await self._in_scope(node.path, context)]
        result_lines = [
            f"{node.path} — {node.title} ({node.hops} hop(s))" for node in nodes_in_scope
        ]
        dropped_count = len(linked_nodes) - len(nodes_in_scope)
        if dropped_count:
            result_lines.append(outside_scope_count(dropped_count))
        if not result_lines:
            return AgentToolOutput(text=NO_LINKED_CONCEPTS)
        return AgentToolOutput(
            text=cut_text(RESULT_LINE_SEPARATOR.join(result_lines), context.max_result_characters)
        )

    async def _in_scope(self, linked_path: str, context: AgentToolContext) -> bool:
        if context.concept_filter is None:
            return True
        located_concept = await self._concept_lookup.find(context.knowledge_base_ids, linked_path)
        return located_concept is not None and concept_in_scope(
            located_concept.concept, context.concept_filter
        )
