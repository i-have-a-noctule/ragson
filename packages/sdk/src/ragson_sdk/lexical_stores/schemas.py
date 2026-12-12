from datetime import datetime
from enum import StrEnum
from typing import Self

from pydantic import Field, model_validator

from ragson_sdk.chunks.schemas import Chunk, ConceptFilter
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.lexical.schemas import TextLanguage

DEFAULT_LEXICAL_COLUMN_WEIGHT = 1.0
MAXIMUM_LEXICAL_COLUMN_WEIGHT = 10.0


class LexicalStoreName(StrEnum):
    SQLITE_FTS5 = "sqlite_fts5"
    ELASTICSEARCH = "elasticsearch"
    OPENSEARCH = "opensearch"


class LexicalColumnWeights(FrozenModel):
    text: float = Field(
        default=DEFAULT_LEXICAL_COLUMN_WEIGHT, ge=0, le=MAXIMUM_LEXICAL_COLUMN_WEIGHT
    )
    heading: float = Field(
        default=DEFAULT_LEXICAL_COLUMN_WEIGHT, ge=0, le=MAXIMUM_LEXICAL_COLUMN_WEIGHT
    )
    title: float = Field(
        default=DEFAULT_LEXICAL_COLUMN_WEIGHT, ge=0, le=MAXIMUM_LEXICAL_COLUMN_WEIGHT
    )


class LexicalCollectionManifest(FrozenModel):
    last_ingested_at: datetime
    language: TextLanguage


class LexicalUpsertRequest(FrozenModel):
    collection: str
    language: TextLanguage
    chunks: tuple[Chunk, ...] = ()
    manifest: LexicalCollectionManifest | None = None


class LexicalSearchRequest(FrozenModel):
    collection: str
    query: str = Field(min_length=1)
    top_k: int = Field(gt=0)
    column_weights: LexicalColumnWeights = LexicalColumnWeights()
    concept_filter: ConceptFilter | None = None


class LexicalDeletionRequest(FrozenModel):
    collection: str
    chunk_ids: tuple[str, ...]


class LexicalCollection(FrozenModel):
    name: str
    language: TextLanguage
    chunk_count: int = Field(ge=0)
    manifest: LexicalCollectionManifest | None = None


class LexicalCopyRequest(FrozenModel):
    source: str
    target: str

    @model_validator(mode="after")
    def distinct_collections(self) -> Self:
        if self.source == self.target:
            raise ValueError("a collection cannot be copied onto itself")
        return self


class LexicalMatch(FrozenModel):
    chunk: Chunk
    relevance: float
