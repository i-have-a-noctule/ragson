import json
from collections.abc import Mapping
from datetime import UTC, datetime
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.chunks.building import concept_attributes_of, text_content_hash
from ragson_sdk.chunks.schemas import AgentToolName, ChunkSignals, RetrievedChunk
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.schemas import LocatedConcept
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.concept_arguments import (
    CONCEPT_PATH_PARAMETERS_SCHEMA,
    ConceptToolArguments,
    concept_not_found,
)
from ragson_sdk.strategies.agent_tools.results import cut_text
from ragson_sdk.strategies.agent_tools.scope import concept_in_scope, outside_scope

READ_CONCEPT_TOOL_NAME: AgentToolName = "read_concept"
WHOLE_DOCUMENT_CHUNK_ID_SUFFIX = "::doc"
WHOLE_DOCUMENT_CHUNK_SCORE = 1.0
WHOLE_DOCUMENT_ORDINAL = 0


def _concept_header(located_concept: LocatedConcept) -> str:
    concept = located_concept.concept
    return json.dumps(
        {
            "path": concept.path,
            "title": concept.title,
            "trust": concept.trust_tier,
            "status": concept.status,
            "stale": concept.is_stale(datetime.now(UTC)),
        },
        ensure_ascii=False,
    )


def _whole_document_chunk(located_concept: LocatedConcept, body_read: str) -> RetrievedChunk:
    concept = located_concept.concept
    return RetrievedChunk(
        chunk_id=f"{concept.path}{WHOLE_DOCUMENT_CHUNK_ID_SUFFIX}",
        knowledge_base_id=located_concept.knowledge_base_id,
        concept_path=concept.path,
        ordinal=WHOLE_DOCUMENT_ORDINAL,
        text=body_read,
        content_hash=text_content_hash(body_read),
        concept=concept_attributes_of(concept),
        score=WHOLE_DOCUMENT_CHUNK_SCORE,
        signals=ChunkSignals(found_by=READ_CONCEPT_TOOL_NAME),
    )


class ReadConceptTool(AgentTool):
    name: ClassVar[AgentToolName] = READ_CONCEPT_TOOL_NAME

    def __init__(self, *, concept_lookup: ConceptLookup) -> None:
        self._concept_lookup = concept_lookup

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(
            name=self.name,
            description=(
                "Read the markdown body of one concept document, after one JSON line with its "
                "path, title, trust tier, status and whether it is stale. Use when a snippet "
                "looks promising and you need the passage around it."
            ),
            parameters_schema=CONCEPT_PATH_PARAMETERS_SCHEMA,
        )

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        concept_arguments = ConceptToolArguments.model_validate(arguments)
        located_concept = await self._concept_lookup.find(
            context.knowledge_base_ids, concept_arguments.concept_path
        )
        if located_concept is None:
            return AgentToolOutput(text=concept_not_found(concept_arguments.concept_path))
        if not concept_in_scope(located_concept.concept, context.concept_filter):
            return AgentToolOutput(text=outside_scope(concept_arguments.concept_path))
        header = _concept_header(located_concept)
        body_characters = max(context.max_result_characters - len(header) - 1, 0)
        body_read = located_concept.concept.body[:body_characters]
        return AgentToolOutput(
            text=f"{header}\n{cut_text(located_concept.concept.body, body_characters)}",
            touched_chunks=(_whole_document_chunk(located_concept, body_read),),
        )
