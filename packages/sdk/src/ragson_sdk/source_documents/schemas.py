from enum import StrEnum

from pydantic import Field

from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.core.schemas import FrozenModel


class SourceDocumentReaderName(StrEnum):
    CONVERTED_MARKDOWN = "converted_markdown"


class SourceDocumentRequest(FrozenModel):
    knowledge_base_ids: tuple[str, ...] = Field(min_length=1)
    file_name: str = Field(min_length=1)


class SourceDocumentResult(FrozenModel):
    knowledge_base_id: str
    file_name: str
    asset_path: str | None = None
    document_format: DocumentFormat
    markdown: str
