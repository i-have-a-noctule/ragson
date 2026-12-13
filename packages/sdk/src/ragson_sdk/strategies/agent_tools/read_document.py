import re
from collections.abc import Mapping
from typing import ClassVar, override

from pydantic import JsonValue

from ragson_sdk.chunking.breadcrumbs import BREADCRUMB_SEPARATOR
from ragson_sdk.chunks.schemas import AgentToolName
from ragson_sdk.conversion.formats import format_family_of
from ragson_sdk.conversion.schemas import FormatFamily
from ragson_sdk.core.blocking import BlockingPool, run_blocking
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.language_models.schemas import ToolSpec
from ragson_sdk.source_documents.base import SourceDocumentReader
from ragson_sdk.source_documents.errors import SourceDocumentNotFoundError
from ragson_sdk.source_documents.schemas import SourceDocumentRequest, SourceDocumentResult
from ragson_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from ragson_sdk.strategies.agent_tools.results import synthetic_chunk
from ragson_sdk.tables.extraction import (
    SHEET_SEPARATOR,
    asset_table_identifier,
    file_table_identifier,
)
from ragson_sdk.tables.identifiers import IDENTIFIER_SEPARATOR

READ_DOCUMENT_TOOL_NAME: AgentToolName = "read_document"
DOCUMENT_CHUNK_ID_SUFFIX = "::document"
TABLE_ID_SEPARATOR = ", "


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
        f"starts the chunk breadcrumb, before the first '{BREADCRUMB_SEPARATOR.strip()}'. "
        "Use it when the chunks of one document are not enough."
    )

    def __init__(
        self,
        *,
        document_reader: SourceDocumentReader,
        max_characters: int,
        queryable_table_ids: Mapping[str, tuple[str, ...]],
    ) -> None:
        self._document_reader = document_reader
        self._max_characters = max_characters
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
                        "description": "File name from a chunk breadcrumb, e.g. q3-review.pptx",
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
        try:
            document = await run_blocking(
                BlockingPool.FILES_AND_CPU,
                self._document_reader.read,
                SourceDocumentRequest(
                    knowledge_base_ids=context.knowledge_base_ids, file_name=file_name
                ),
            )
        except SourceDocumentNotFoundError:
            return AgentToolOutput(text=f"document not found: {file_name}")
        stored_table_ids = self._stored_table_ids(document)
        if stored_table_ids:
            return AgentToolOutput(text=stored_table_answer(stored_table_ids))
        is_cut = len(document.markdown) > self._max_characters
        cut_notice = f"\n\n(cut at {self._max_characters} characters)" if is_cut else ""
        document_text = f"{document.markdown[: self._max_characters]}{cut_notice}"
        return AgentToolOutput(
            text=document_text,
            touched_chunks=(
                synthetic_chunk(
                    chunk_id=f"{file_name}{DOCUMENT_CHUNK_ID_SUFFIX}",
                    knowledge_base_id=document.knowledge_base_id,
                    concept_path=file_name,
                    text=document_text,
                    found_by=self.name,
                ),
            ),
        )

    def _stored_table_ids(self, document: SourceDocumentResult) -> tuple[str, ...]:
        if format_family_of(document.document_format) is not FormatFamily.TABULAR:
            return ()
        file_identifier = (
            asset_table_identifier(document.asset_path)
            if document.asset_path is not None
            else file_table_identifier(document.file_name)
        )
        return tuple(
            table_id
            for table_id in self._queryable_table_ids.get(document.knowledge_base_id, ())
            if _is_table_of_file(table_id, file_identifier)
        )
