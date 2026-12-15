from enum import StrEnum
from typing import Self

from pydantic import Field, JsonValue, model_validator

from ragson_sdk.core.schemas import FrozenModel


class DocumentParserName(StrEnum):
    TEXT_LAYER = "text_layer"
    DOCLING = "docling"
    VISION = "vision"
    MISTRAL_OCR = "mistral_ocr"
    LLAMAPARSE = "llamaparse"
    AZURE_DOCUMENT_INTELLIGENCE = "azure_document_intelligence"


class VectorQuantization(StrEnum):
    NONE = "none"
    INT8 = "int8"
    BINARY = "binary"


class IndexOptions(FrozenModel):
    """The choices of an index beside its chunking; each default keeps the original behavior."""

    # None reads the parse that the knowledge base was created with.
    parser: DocumentParserName | None = None
    # The engine, tier or model of the parser, for example "rapidocr" or "agentic".
    parser_model: str | None = None
    # None keeps the full size of the embedding model.
    embedding_dimensions: int | None = Field(default=None, gt=0)
    quantization: VectorQuantization = VectorQuantization.NONE

    @model_validator(mode="after")
    def parser_model_needs_a_parser(self) -> Self:
        if self.parser_model is not None and self.parser is None:
            raise ValueError("a parser model needs a parser")
        return self

    def changed(self) -> dict[str, JsonValue]:
        return self.model_dump(mode="json", exclude_defaults=True)
