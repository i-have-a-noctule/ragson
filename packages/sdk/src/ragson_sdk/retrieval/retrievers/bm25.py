from typing import override

from ragson_sdk.core.latency import measure_latency
from ragson_sdk.lexical_stores.base import LexicalStore
from ragson_sdk.lexical_stores.schemas import LexicalColumnWeights, LexicalSearchRequest
from ragson_sdk.retrieval.base import Retriever
from ragson_sdk.retrieval.schemas import Ranking, RetrievalRequest, RetrieverName
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.naming import CollectionNamer


class BM25Retriever(Retriever):
    name = RetrieverName.BM25

    def __init__(
        self,
        *,
        lexical_store: LexicalStore,
        collection_namer: CollectionNamer,
        column_weights: LexicalColumnWeights,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(tracing=tracing)
        self._lexical_store = lexical_store
        self._collection_namer = collection_namer
        self._column_weights = column_weights

    @override
    async def _retrieve(self, request: RetrievalRequest) -> Ranking:
        with measure_latency("lexical_search"):
            candidates = tuple(
                [
                    chunk
                    for knowledge_base_id in request.knowledge_base_ids
                    for chunk in await self._lexical_store.search(
                        LexicalSearchRequest(
                            collection=self._collection_namer.lexical_collection_for(
                                knowledge_base_id, request.index_id
                            ),
                            query=request.query,
                            top_k=request.top_k,
                            column_weights=self._column_weights,
                            concept_filter=request.concept_filter,
                        )
                    )
                ]
            )
        return Ranking(candidates=candidates)
