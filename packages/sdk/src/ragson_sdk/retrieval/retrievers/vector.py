from typing import override

from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.core.latency import measure_latency
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.schemas import EmbeddingRequest, EmbeddingVector
from ragson_sdk.embeddings.shortening import shortened
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.errors import (
    ConceptFilterUnsupportedError,
    EmbeddingDimensionMismatchError,
)
from ragson_sdk.retrieval.schemas import Ranking, RetrievalRequest, RetrieverName
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import collection_name_for
from ragson_sdk.vector_stores.schemas import VectorQueryRequest


class VectorRetriever(Retriever):
    name = RetrieverName.VECTOR

    def __init__(
        self,
        *,
        embedding_model: EmbeddingModel,
        vector_store: VectorStore,
        rescores_quantized: bool = True,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._embedding_model = embedding_model
        self._vector_store = vector_store
        self._rescores_quantized = rescores_quantized

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        with measure_latency("query_embedding"):
            embedding = await self._embedding_model.embed(
                EmbeddingRequest(texts=(request.query,), input_type="query")
            )
        query_vector = embedding.vectors[0]
        with measure_latency("vector_search"):
            matches = tuple(
                [
                    chunk
                    for knowledge_base_id in request.knowledge_base_ids
                    for chunk in await self._query_knowledge_base(
                        knowledge_base_id, request, query_vector
                    )
                ]
            )
        return Ranking(candidates=matches, usage=embedding.usage)

    async def _query_knowledge_base(
        self, knowledge_base_id: str, request: RetrievalRequest, query_vector: EmbeddingVector
    ) -> tuple[RetrievedChunk, ...]:
        collection = collection_name_for(
            knowledge_base_id, self._embedding_model.model_name, request.index_id
        )
        manifest = await self._vector_store.read_manifest(collection)
        if manifest is None:
            return ()
        if manifest.options.embedding_dimensions is not None:
            query_vector = shortened(query_vector, manifest.options.embedding_dimensions)
        indexed_dimensions = manifest.embedding_dimensions
        if indexed_dimensions != len(query_vector):
            raise EmbeddingDimensionMismatchError(
                collection=collection,
                indexed_dimensions=indexed_dimensions,
                query_dimensions=len(query_vector),
            )
        is_unfilterable = request.concept_filter is not None and not manifest.can_filter(
            request.concept_filter
        )
        if is_unfilterable:
            raise ConceptFilterUnsupportedError(collection=collection)
        return await self._vector_store.query(
            VectorQueryRequest(
                collection=collection,
                vector=query_vector,
                top_k=request.top_k,
                concept_filter=request.concept_filter,
                quantization=manifest.options.quantization,
                rescore=self._rescores_quantized,
            )
        )
