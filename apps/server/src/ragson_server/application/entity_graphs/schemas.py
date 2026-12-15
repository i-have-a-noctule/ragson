from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from enum import StrEnum

from pydantic import Field

from ragson_sdk.core.progress import ProgressUpdate
from ragson_sdk.core.schemas import FrozenModel
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.entity_graphs.normalization import (
    MAXIMUM_ENTITIES_PER_CHUNK,
    MAXIMUM_FACTS_PER_CHUNK,
)
from ragson_sdk.entity_graphs.schemas import ExtractionSource, FactParts
from ragson_sdk.language_models.base import LanguageModel
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import (
    CollectionNamer,
    EntityGraphNames,
    collection_name_for,
)
from ragson_sdk.vector_stores.schemas import CollectionManifest
from ragson_server.application.indexes.stores import VectorStoreTarget

DEFAULT_BATCH_CHUNKS = 10
MAXIMUM_BATCH_CHUNKS = 25


class EntityGraphStatus(StrEnum):
    NOT_BUILT = "not_built"
    # The extraction started and the graph is not built yet.
    EXTRACTING = "extracting"
    BUILDING = "building"
    READY = "ready"
    OUT_OF_DATE = "out_of_date"
    FAILED = "failed"


class EntityGraphExtractor(StrEnum):
    AGENT = "agent"
    MODEL = "model"


class EntityGraphSummary(FrozenModel):
    status: EntityGraphStatus
    entities: int = 0
    facts: int = 0
    error: str | None = None


class EntityGraphInfo(EntityGraphSummary):
    # Chunks with the same title, heading and text count once, because one extraction serves them.
    chunks_total: int
    chunks_extracted: int
    # The paid calls of the API model for the chunks with no extraction.
    model_calls: int
    extractors: tuple[str, ...]
    progress: ProgressUpdate | None


class EntityGraphBuildRequestBody(FrozenModel):
    extractor: EntityGraphExtractor


class EntityGraphBatchRequest(FrozenModel):
    size: int = Field(default=DEFAULT_BATCH_CHUNKS, ge=1, le=MAXIMUM_BATCH_CHUNKS)


class EntityGraphBatch(FrozenModel):
    # None when no chunk is free.
    batch_id: str | None
    chunks: tuple[ExtractionSource, ...]
    # The chunks with no extraction, the ones of this batch included.
    remaining: int
    reserved_elsewhere: int


class SubmittedExtraction(FrozenModel):
    chunk_key: str = Field(min_length=1)
    entities: tuple[str, ...] = Field(default=(), max_length=MAXIMUM_ENTITIES_PER_CHUNK)
    facts: tuple[FactParts, ...] = Field(default=(), max_length=MAXIMUM_FACTS_PER_CHUNK)


class ExtractionSubmission(FrozenModel):
    batch_id: str = Field(min_length=1)
    extractions: tuple[SubmittedExtraction, ...] = Field(
        min_length=1, max_length=MAXIMUM_BATCH_CHUNKS
    )


class RejectedExtraction(FrozenModel):
    chunk_key: str
    reason: str


class ExtractionReceipt(FrozenModel):
    saved: int
    rejected: tuple[RejectedExtraction, ...]
    remaining: int


@dataclass(frozen=True, slots=True)
class IndexLocation:
    """One index: the same id can exist for two embedding models and in two vector stores."""

    knowledge_base_id: str
    index_id: str
    embedding_model: str
    vector_store: VectorStore
    vector_store_connection_id: str

    @classmethod
    def in_target(
        cls,
        target: VectorStoreTarget,
        *,
        knowledge_base_id: str,
        index_id: str,
        embedding_model: str,
    ) -> "IndexLocation":
        return cls(
            knowledge_base_id=knowledge_base_id,
            index_id=index_id,
            embedding_model=embedding_model,
            vector_store=target.store,
            vector_store_connection_id=target.connection_id,
        )

    @property
    def collection(self) -> str:
        return collection_name_for(self.knowledge_base_id, self.embedding_model, self.index_id)

    @property
    def names(self) -> EntityGraphNames:
        return CollectionNamer(
            embedding_model_name=self.embedding_model,
            vector_store_connection_id=self.vector_store_connection_id,
        ).entity_graph_for(self.knowledge_base_id, self.index_id)


@dataclass(frozen=True, slots=True)
class EntityGraphModels:
    """Resolved when a build starts, so a new default in Models reaches the next build."""

    embedding_model_of: Callable[[CollectionManifest], Awaitable[EmbeddingModel]]
    extraction_language_model: Callable[[], Awaitable[LanguageModel]]
