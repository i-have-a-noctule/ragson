import posixpath
from collections.abc import Mapping, Sequence
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.conversion.formats import format_family_of
from ragson_sdk.conversion.schemas import FormatFamily
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.schemas import LocatedAsset, LocatedConcept
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.source_documents.base import SourceDocumentReader
from ragson_sdk.source_documents.errors import SourceDocumentNotFoundError
from ragson_sdk.source_documents.schemas import SourceDocumentRequest, SourceDocumentResult
from ragson_sdk.strategies.agent_tools.base import (
    AgentTool,
    AgentToolContext,
    AgentToolOutput,
    failed_output,
)
from ragson_sdk.strategies.agent_tools.results import cut_text, synthetic_chunk
from ragson_sdk.strategies.agent_tools.visible_concepts import visible_concepts
from ragson_sdk.tables.extraction import is_table_of_asset

READ_DOCUMENT_TOOL_NAME: AgentToolName = "read_document"
DOCUMENT_CHUNK_ID_SUFFIX = "::document"
TABLE_ID_SEPARATOR = ", "
PATH_SEPARATOR = ", "


def several_documents_named(file_name: str, asset_paths: tuple[str, ...]) -> str:
    return (
        f"several documents are named {file_name}: {PATH_SEPARATOR.join(asset_paths)}. "
        "Call read_document again with one of these paths."
    )


def stored_table_answer(table_ids: tuple[str, ...]) -> str:
    return (
        f"This file is stored as SQL tables: {TABLE_ID_SEPARATOR.join(table_ids)}. "
        "Use query_table with one of these table ids."
    )


def _assets_named(concepts: Sequence[LocatedConcept], name: str) -> tuple[LocatedAsset, ...]:
    """The originals whose path or file name is `name`, in path order in each knowledge base."""
    return tuple(
        LocatedAsset(knowledge_base_id=located.knowledge_base_id, asset_path=asset_path)
        for located in concepts
        if (asset_path := located.concept.asset_path) is not None
        and name in (asset_path, posixpath.basename(asset_path))
    )


class ReadDocumentArguments(FrozenModel):
    file_name: str


class ReadDocumentTool(AgentTool):
    name: ClassVar[AgentToolName] = READ_DOCUMENT_TOOL_NAME
    guidance: ClassVar[str] = (
        "read_document: read the whole text of an original document, such as a PDF or a slide "
        "deck. Pass its file name, for example q3-review.pptx, or its full path when two "
        "documents share a name, for example 2024/q3-review.pptx."
    )

    def __init__(
        self,
        *,
        document_reader: SourceDocumentReader,
        concept_lookup: ConceptLookup,
        queryable_table_ids: Mapping[str, tuple[str, ...]],
    ) -> None:
        self._document_reader = document_reader
        self._concept_lookup = concept_lookup
        self._queryable_table_ids = queryable_table_ids

    @override
    def spec(self) -> ToolSpec:
        return ToolSpec(
            name=self.name,
            description=self.guidance,
            parameters_schema={
                "type": "object",
                "properties": {
                    "file_name": {
                        "type": "string",
                        "description": (
                            "File name, e.g. q3-review.pptx, or the full path of the file, "
                            "e.g. 2024/q3-review.pptx"
                        ),
                    }
                },
                "required": ["file_name"],
            },
        )

    @override
    async def run(
        self, arguments: Mapping[str, JsonValue], context: AgentToolContext
    ) -> AgentToolOutput:
        file_name = ReadDocumentArguments.model_validate(arguments).file_name
        concepts = await visible_concepts(
            self._concept_lookup, context.knowledge_base_ids, context.concept_filter
        )
        matches = _assets_named(concepts, file_name)
        asset_paths = tuple(dict.fromkeys(match.asset_path for match in matches))
        if len(asset_paths) > 1:
            return failed_output(several_documents_named(file_name, asset_paths))
        if not matches:
            return failed_output(f"document not found: {file_name}")
        return await self._read(matches[0], context)

    async def _read(self, asset: LocatedAsset, context: AgentToolContext) -> AgentToolOutput:
        try:
            with measure_latency("tool_read"):
                document = await run_blocking(
                    BlockingPool.FILES_AND_CPU,
                    self._document_reader.read,
                    SourceDocumentRequest(
                        knowledge_base_id=asset.knowledge_base_id, asset_path=asset.asset_path
                    ),
                )
        except SourceDocumentNotFoundError:
            return failed_output(f"document not found: {asset.asset_path}")
        stored_table_ids = self._stored_table_ids(document)
        if stored_table_ids:
            return failed_output(stored_table_answer(stored_table_ids))
        document_text = cut_text(document.markdown, context.max_result_characters)
        return AgentToolOutput(
            text=document_text,
            touched_chunks=(
                synthetic_chunk(
                    chunk_id=f"{document.asset_path}{DOCUMENT_CHUNK_ID_SUFFIX}",
                    knowledge_base_id=document.knowledge_base_id,
                    concept_path=document.asset_path,
                    text=document_text,
                    found_by=self.name,
                ),
            ),
        )

    def _stored_table_ids(self, document: SourceDocumentResult) -> tuple[str, ...]:
        if format_family_of(document.document_format) is not FormatFamily.TABULAR:
            return ()
        return tuple(
            table_id
            for table_id in self._queryable_table_ids.get(document.knowledge_base_id, ())
            if is_table_of_asset(table_id, document.asset_path)
        )
