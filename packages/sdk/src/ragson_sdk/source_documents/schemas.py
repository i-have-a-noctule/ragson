from enum import StrEnum

from pydantic import Field

from ragson_sdk.conversion.schemas import DocumentFormat
from ragson_sdk.core.schemas import FrozenModel


class SourceDocumentReaderName(StrEnum):
    CONVERTED_MARKDOWN = "converted_markdown"


class SourceDocumentRequest(FrozenModel):
    knowledge_base_id: str = Field(min_length=1)
    asset_path: str = Field(min_length=1)


class SourceDocumentResult(FrozenModel):
    knowledge_base_id: str
    file_name: str
    asset_path: str
    document_format: DocumentFormat
    markdown: str
