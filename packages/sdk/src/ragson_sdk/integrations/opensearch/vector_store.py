from functools import partial
from typing import override

from pydantic import JsonValue

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.opensearch.gateway import OPENSEARCH_ERRORS, OpenSearchGateway
from ragson_sdk.integrations.search_engine.documents import CHUNK_FIELD, VECTOR_FIELD
from ragson_sdk.integrations.search_engine.vector_store import (
    HNSW_CONSTRUCTION_WIDTH,
    HNSW_LINKS,
    SearchEngineVectorStore,
    search_width,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.schemas import VectorQueryRequest, VectorStoreName


class OpenSearchVectorStore(SearchEngineVectorStore):
    name = VectorStoreName.OPENSEARCH
    vendor_errors = OPENSEARCH_ERRORS

    def __init__(
        self,
        *,
        url: str,
        user: str | None = None,
        password: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(
            build_gateway=partial(OpenSearchGateway, url=url, user=user, password=password),
            tracing=tracing,
        )

    @override
    def _index_settings(self) -> JsonObject:
        return {"index": {"knn": True}}

    @override
    def _vector_mapping(self, dimensions: int) -> JsonObject:
        return {
            "type": "knn_vector",
            "dimension": dimensions,
            "method": {
                "name": "hnsw",
                "engine": "faiss",
                "space_type": "cosinesimil",
                "parameters": {"m": HNSW_LINKS, "ef_construction": HNSW_CONSTRUCTION_WIDTH},
            },
        }

    @override
    def _nearest_body(self, request: VectorQueryRequest, filters: list[JsonValue]) -> JsonObject:
        nearest: JsonObject = {
            "vector": list(request.vector),
            "k": request.top_k,
            "method_parameters": {"ef_search": search_width(request.top_k)},
        }
        if filters:
            nearest["filter"] = {"bool": {"filter": filters}}
        return {"query": {"knn": {VECTOR_FIELD: nearest}}}

    @override
    def _stored_vector_source(self) -> JsonValue:
        return [CHUNK_FIELD, VECTOR_FIELD]
