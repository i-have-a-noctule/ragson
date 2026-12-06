from collections.abc import Mapping
from typing import ClassVar

from pydantic import JsonValue
from typing_extensions import override

from rag_sdk.chunking.breadcrumbs import BREADCRUMB_SEPARATOR
from rag_sdk.chunks.schemas import AgentToolName
from rag_sdk.core.schemas import FrozenModel
from rag_sdk.language_models.schemas import ToolSpec
from rag_sdk.source_documents.base import SourceDocumentReader
from rag_sdk.source_documents.errors import (
    SourceDocumentNotFoundError,
    TabularSourceDocumentError,
)
from rag_sdk.source_documents.schemas import SourceDocumentRequest
from rag_sdk.strategies.agent_tools.base import AgentTool, AgentToolContext, AgentToolOutput
from rag_sdk.strategies.agent_tools.results import synthetic_chunk

READ_DOCUMENT_TOOL_NAME: AgentToolName = "read_document"
DOCUMENT_CHUNK_ID_SUFFIX = "::document"
TABULAR_DOCUMENT_ANSWER = (
    "This file is a table. Search for its table profile, then use query_table."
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

    def __init__(self, *, document_reader: SourceDocumentReader, max_characters: int) -> None:
        self._document_reader = document_reader
        self._max_characters = max_characters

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
    def run(self, arguments: Mapping[str, JsonValue], context: AgentToolContext) -> AgentToolOutput:
        file_name = ReadDocumentArguments.model_validate(arguments).file_name
        try:
            document = self._document_reader.read(
                SourceDocumentRequest(
                    knowledge_base_ids=context.knowledge_base_ids, file_name=file_name
                )
            )
        except TabularSourceDocumentError:
            return AgentToolOutput(text=TABULAR_DOCUMENT_ANSWER)
        except SourceDocumentNotFoundError:
            return AgentToolOutput(text=f"document not found: {file_name}")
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
