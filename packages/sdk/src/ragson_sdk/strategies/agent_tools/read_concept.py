from collections.abc import Mapping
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

READ_CONCEPT_TOOL_NAME: AgentToolName = "read_concept"
WHOLE_DOCUMENT_CHUNK_ID_SUFFIX = "::doc"
WHOLE_DOCUMENT_CHUNK_SCORE = 1.0
WHOLE_DOCUMENT_ORDINAL = 0


def _whole_document_chunk(located_concept: LocatedConcept) -> RetrievedChunk:
    concept = located_concept.concept
    return RetrievedChunk(
        chunk_id=f"{concept.path}{WHOLE_DOCUMENT_CHUNK_ID_SUFFIX}",
        knowledge_base_id=located_concept.knowledge_base_id,
        concept_path=concept.path,
        ordinal=WHOLE_DOCUMENT_ORDINAL,
        text=concept.body,
        content_hash=text_content_hash(concept.body),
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
                "Read the full markdown body of one concept document. "
                "Use when a snippet looks promising and you need the complete content."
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
        return AgentToolOutput(
            text=located_concept.concept.body,
            touched_chunks=(_whole_document_chunk(located_concept),),
        )
