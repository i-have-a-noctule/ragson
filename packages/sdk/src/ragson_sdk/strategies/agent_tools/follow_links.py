from collections.abc import Mapping
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.graph_stores.base import GraphStore
from ragson_sdk.graph_stores.schemas import NeighborhoodRequest
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.agent_tools.base import (
    AgentTool,
    AgentToolContext,
    AgentToolOutput,
    failed_output,
)
from ragson_sdk.strategies.agent_tools.results import cut_text
from ragson_sdk.strategies.agent_tools.visible_concepts import visible_concepts

FOLLOW_LINKS_TOOL_NAME: AgentToolName = "follow_links"
FOLLOW_LINKS_MAX_HOPS = 1
RESULT_LINE_SEPARATOR = "\n"
NO_LINKED_FILES = "no linked files"


class FollowLinksArguments(FrozenModel):
    path: str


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
                "List the files directly linked to one file in the knowledge graph. "
                "Use it to go to related files."
            ),
            parameters_schema={
                "type": "object",
                "properties": {
                    "path": {"type": "string", "description": "A path from grep or glob"}
                },
                "required": ["path"],
            },
        )

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        path = FollowLinksArguments.model_validate(arguments).path
        visible = await visible_concepts(
            self._concept_lookup, context.knowledge_base_ids, context.concept_filter
        )
        located_concept = next(
            (located for located in visible if located.concept.path == path), None
        )
        if located_concept is None:
            return failed_output(f"no such file: {path}")
        with measure_latency("graph_traversal"):
            neighborhood = await self._graph_store.neighborhood(
                NeighborhoodRequest(
                    knowledge_base_id=located_concept.knowledge_base_id,
                    seed_paths=(path,),
                    max_hops=FOLLOW_LINKS_MAX_HOPS,
                )
            )
        visible_paths = {
            located.concept.path
            for located in visible
            if located.knowledge_base_id == located_concept.knowledge_base_id
        }
        result_lines = [
            f"{node.path} — {node.title} ({node.hops} hop(s))"
            for node in neighborhood.nodes
            if node.path != path and node.path in visible_paths
        ]
        if not result_lines:
            return AgentToolOutput(text=NO_LINKED_FILES)
        return AgentToolOutput(
            text=cut_text(RESULT_LINE_SEPARATOR.join(result_lines), context.max_result_characters)
        )
