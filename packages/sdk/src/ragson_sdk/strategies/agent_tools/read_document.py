import re
from collections.abc import Mapping
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.chunking.breadcrumbs import BREADCRUMB_SEPARATOR
from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.conversion.formats import format_family_of
from ragson_sdk.conversion.schemas import FormatFamily
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.knowledge.concept_lookup import ConceptLookup
from ragson_sdk.knowledge.schemas import LocatedAsset
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.source_documents.base import SourceDocumentReader
from ragson_sdk.source_documents.errors import SourceDocumentNotFoundError
from ragson_sdk.source_documents.schemas import SourceDocumentRequest, SourceDocumentResult
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.results import cut_text, synthetic_chunk
from ragson_sdk.strategies.agent_tools.scope import any_concept_in_scope, outside_scope
from ragson_sdk.tables.extraction import SHEET_SEPARATOR, asset_table_identifier
from ragson_sdk.tables.identifiers import IDENTIFIER_SEPARATOR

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


def _is_table_of_file(table_id: str, file_identifier: str) -> bool:
    numbered_table = re.fullmatch(
        rf"{re.escape(file_identifier)}{IDENTIFIER_SEPARATOR}\d+", table_id
    )
    return (
        table_id == file_identifier
        or table_id.startswith(f"{file_identifier}{SHEET_SEPARATOR}")
        or numbered_table is not None
    )


class ReadDocumentArguments(FrozenModel):
    file_name: str


class ReadDocumentTool(AgentTool):
    name: ClassVar[AgentToolName] = READ_DOCUMENT_TOOL_NAME
    guidance: ClassVar[str] = (
        "read_document: read the whole original document of a chunk. Pass the file name that "
        f"starts the chunk breadcrumb, before the first '{BREADCRUMB_SEPARATOR.strip()}', or "
        "the full path of the file when two documents share a name. "
        "Use it when the chunks of one document are not enough."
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
                            "File name from a chunk breadcrumb, e.g. q3-review.pptx, or the "
                            "full path of the file, e.g. 2024/q3-review.pptx"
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
        matches = await self._concept_lookup.assets_named(context.knowledge_base_ids, file_name)
        asset_paths = tuple(dict.fromkeys(match.asset_path for match in matches))
        if len(asset_paths) > 1:
            return AgentToolOutput(text=several_documents_named(file_name, asset_paths))
        if not matches:
            return AgentToolOutput(text=f"document not found: {file_name}")
        if not await self._in_scope(matches[0], context):
            return AgentToolOutput(text=outside_scope(matches[0].asset_path))
        return await self._read(matches[0], context)

    async def _in_scope(self, asset: LocatedAsset, context: AgentToolContext) -> bool:
        """An original is in scope when a concept in scope was written from it."""
        if context.concept_filter is None:
            return True
        concepts = await self._concept_lookup.concepts_of(asset.knowledge_base_id)
        return any_concept_in_scope(
            (concept for concept in concepts if concept.asset_path == asset.asset_path),
            context.concept_filter,
        )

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
            return AgentToolOutput(text=f"document not found: {asset.asset_path}")
        stored_table_ids = self._stored_table_ids(document)
        if stored_table_ids:
            return AgentToolOutput(text=stored_table_answer(stored_table_ids))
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
        file_identifier = asset_table_identifier(document.asset_path)
        return tuple(
            table_id
            for table_id in self._queryable_table_ids.get(document.knowledge_base_id, ())
            if _is_table_of_file(table_id, file_identifier)
        )
