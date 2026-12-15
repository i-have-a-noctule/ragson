from typing import override

from ragson_sdk.core.latency import measure_latency
from ragson_sdk.embeddings.base import EmbeddingModel
from ragson_sdk.embeddings.schemas import EmbeddingRequest
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.schemas import Ranking, RetrievalRequest, RetrieverName
from ragson_sdk.retrieval.vector_search import search_index
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.naming import collection_name_for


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
                    for chunk in await search_index(
                        self._vector_store,
                        collection_name_for(
                            knowledge_base_id, self._embedding_model.model_name, request.index_id
                        ),
                        request,
                        query_vector,
                        rescores_quantized=self._rescores_quantized,
                    )
                ]
            )
        return Ranking(candidates=matches, usage=embedding.usage)
