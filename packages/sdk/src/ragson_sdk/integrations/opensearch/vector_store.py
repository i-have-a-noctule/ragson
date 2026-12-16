from functools import partial
from typing import override

from pydantic import JsonValue

from ragson_sdk.core.schemas import JsonObject
from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.integrations.opensearch.gateway import OPENSEARCH_ERRORS, OpenSearchGateway
from ragson_sdk.integrations.search_engine.documents import CHUNK_FIELD, VECTOR_FIELD
from ragson_sdk.integrations.search_engine.vector_store import (
    HNSW_CONSTRUCTION_WIDTH,
    HNSW_LINKS,
    SearchEngineVectorStore,
    search_width,
)
from ragson_sdk.tracing.base import TracingRuntime
from ragson_sdk.vector_stores.quantization import QUANTIZATION_SUPPORT, RESCORE_OVERSAMPLING
from ragson_sdk.vector_stores.schemas import VectorQueryRequest, VectorStoreName

FAISS_ENGINE = "faiss"
# Faiss has no 4x compression for float vectors, so int8 vectors live in the Lucene engine.
ENGINES = {
    VectorQuantization.NONE: FAISS_ENGINE,
    VectorQuantization.INT8: "lucene",
    VectorQuantization.BINARY: FAISS_ENGINE,
}
COMPRESSION_LEVELS = {VectorQuantization.INT8: "4x", VectorQuantization.BINARY: "32x"}


class OpenSearchVectorStore(SearchEngineVectorStore):
    name = VectorStoreName.OPENSEARCH
    quantization_support = QUANTIZATION_SUPPORT[name]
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
    def _vector_mapping(self, dimensions: int, quantization: VectorQuantization) -> JsonObject:
        mapping: JsonObject = {
            "type": "knn_vector",
            "dimension": dimensions,
            "method": {
                "name": "hnsw",
                "engine": ENGINES[quantization],
                "space_type": "cosinesimil",
                "parameters": {"m": HNSW_LINKS, "ef_construction": HNSW_CONSTRUCTION_WIDTH},
            },
        }
        if quantization in COMPRESSION_LEVELS:
            mapping["compression_level"] = COMPRESSION_LEVELS[quantization]
        return mapping

    @override
    def _nearest_body(self, request: VectorQueryRequest, filters: list[JsonValue]) -> JsonObject:
        nearest: JsonObject = {
            "vector": list(request.vector),
            "k": request.top_k,
            "method_parameters": {"ef_search": search_width(request.top_k)},
        }
        if request.quantization is not VectorQuantization.NONE:
            nearest["rescore"] = (
                {"oversample_factor": RESCORE_OVERSAMPLING} if request.rescore else False
            )
        if filters:
            nearest["filter"] = {"bool": {"filter": filters}}
        return {"query": {"knn": {VECTOR_FIELD: nearest}}}

    @override
    def _stored_vector_source(self) -> JsonValue:
        return [CHUNK_FIELD, VECTOR_FIELD]
