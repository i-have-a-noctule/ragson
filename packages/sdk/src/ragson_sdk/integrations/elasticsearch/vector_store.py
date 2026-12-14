from functools import partial
from typing import override

from pydantic import JsonValue

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.integrations.elasticsearch.gateway import (
    ELASTICSEARCH_ERRORS,
    ElasticsearchGateway,
)
from ragson_sdk.integrations.search_engine.documents import CHUNK_FIELD, VECTOR_FIELD
from ragson_sdk.integrations.search_engine.vector_store import (
    HNSW_CONSTRUCTION_WIDTH,
    HNSW_LINKS,
    SearchEngineVectorStore,
    search_width,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.schemas import VectorQueryRequest, VectorStoreName


class ElasticsearchVectorStore(SearchEngineVectorStore):
    name = VectorStoreName.ELASTICSEARCH
    vendor_errors = ELASTICSEARCH_ERRORS

    def __init__(
        self,
        *,
        url: str,
        api_key: str | None = None,
        user: str | None = None,
        password: str | None = None,
        tracing: TracingRuntime | None = None,
    ) -> None:
        super().__init__(
            build_gateway=partial(
                ElasticsearchGateway, url=url, api_key=api_key, user=user, password=password
            ),
            tracing=tracing,
        )

    @override
    def _index_settings(self) -> JsonObject:
        return {}

    @override
    def _vector_mapping(self, dimensions: int) -> JsonObject:
        return {
            "type": "dense_vector",
            "dims": dimensions,
            "index": True,
            "similarity": "cosine",
            "index_options": {
                "type": "hnsw",
                "m": HNSW_LINKS,
                "ef_construction": HNSW_CONSTRUCTION_WIDTH,
            },
        }

    @override
    def _nearest_body(self, request: VectorQueryRequest, filters: list[JsonValue]) -> JsonObject:
        return {
            "knn": {
                "field": VECTOR_FIELD,
                "query_vector": list(request.vector),
                "k": request.top_k,
                "num_candidates": search_width(request.top_k),
                "filter": filters,
            }
        }

    @override
    def _stored_vector_source(self) -> JsonValue:
        # Elasticsearch 9.2 and later leave the vectors out of `_source` by default, and the copy
        # of a collection deletes its source afterwards.
        return {"exclude_vectors": False, "includes": [CHUNK_FIELD, VECTOR_FIELD]}
