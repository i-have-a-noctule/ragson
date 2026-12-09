from typing import override

from rag_sdk.chunks.schemas import RetrievedChunk
from rag_sdk.core.latency import measure_latency
from rag_sdk.embeddings.base import EmbeddingModel
from rag_sdk.embeddings.schemas import EmbeddingRequest, EmbeddingVector
from rag_sdk.retrieval.base import Retriever
from rag_sdk.retrieval.errors import (
    ConceptFilterUnsupportedError,
    EmbeddingDimensionMismatchError,
)
from rag_sdk.retrieval.schemas import Ranking, RetrievalRequest, RetrieverName
from rag_sdk.tracing.base import TracingRuntime
from rag_sdk.vector_stores.base import VectorStore
from rag_sdk.vector_stores.naming import CollectionNamer
from rag_sdk.vector_stores.schemas import VectorQueryRequest


class VectorRetriever(Retriever):
    name = RetrieverName.VECTOR

    def __init__(
        self,
        *,
        embedding_model: EmbeddingModel,
        vector_store: VectorStore,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._embedding_model = embedding_model
        self._vector_store = vector_store
        self._collection_namer = CollectionNamer(embedding_model_name=embedding_model.model_name)

    @override
    def _retrieve(self, request: RetrievalRequest) -> Ranking:
        with measure_latency("query_embedding"):
            embedding = self._embedding_model.embed(
                EmbeddingRequest(texts=(request.query,), input_type="query")
            )
        query_vector = embedding.vectors[0]
        with measure_latency("vector_search"):
            matches = tuple(
                chunk
                for knowledge_base_id in request.knowledge_base_ids
                for chunk in self._query_knowledge_base(knowledge_base_id, request, query_vector)
            )
        return Ranking(candidates=matches, usage=embedding.usage)

    def _query_knowledge_base(
        self, knowledge_base_id: str, request: RetrievalRequest, query_vector: EmbeddingVector
    ) -> tuple[RetrievedChunk, ...]:
        collection = self._collection_namer.collection_for(knowledge_base_id, request.index_id)
        described_collection = self._vector_store.describe_collection(collection)
        if described_collection is None or described_collection.manifest is None:
            return ()
        indexed_dimensions = described_collection.manifest.embedding_dimensions
        if indexed_dimensions != len(query_vector):
            raise EmbeddingDimensionMismatchError(
                collection=collection,
                indexed_dimensions=indexed_dimensions,
                query_dimensions=len(query_vector),
            )
        is_unfilterable = (
            request.concept_filter is not None
            and not described_collection.manifest.can_filter(request.concept_filter)
        )
        if is_unfilterable:
            raise ConceptFilterUnsupportedError(collection=collection)
        return self._vector_store.query(
            VectorQueryRequest(
                collection=collection,
                vector=query_vector,
                top_k=request.top_k,
                concept_filter=request.concept_filter,
            )
        )
