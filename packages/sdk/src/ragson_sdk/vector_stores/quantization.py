from collections.abc import Mapping
from enum import StrEnum

from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.vector_stores.schemas import VectorStoreName

# How many times top_k a rescored search reads with the quantized vectors.
RESCORE_OVERSAMPLING = 3


class RescoreControl(StrEnum):
    SELECTABLE = "selectable"
    ALWAYS = "always"


_SELECTABLE_FORMATS = {
    VectorQuantization.INT8: RescoreControl.SELECTABLE,
    VectorQuantization.BINARY: RescoreControl.SELECTABLE,
}
_ALWAYS_RESCORED_FORMATS = {
    VectorQuantization.INT8: RescoreControl.ALWAYS,
    VectorQuantization.BINARY: RescoreControl.ALWAYS,
}
# One table, so a listing of the formats of every store imports no vendor SDK. Every store also
# holds float32 vectors, which need no entry.
QUANTIZATION_SUPPORT: Mapping[VectorStoreName, Mapping[VectorQuantization, RescoreControl]] = {
    VectorStoreName.CHROMA: {},
    VectorStoreName.PINECONE: {},
    VectorStoreName.S3_VECTORS: {},
    VectorStoreName.QDRANT: _SELECTABLE_FORMATS,
    VectorStoreName.ELASTICSEARCH: _SELECTABLE_FORMATS,
    VectorStoreName.OPENSEARCH: _SELECTABLE_FORMATS,
    VectorStoreName.LANCEDB: _SELECTABLE_FORMATS,
    VectorStoreName.WEAVIATE: _ALWAYS_RESCORED_FORMATS,
    VectorStoreName.MILVUS: _ALWAYS_RESCORED_FORMATS,
    VectorStoreName.PGVECTOR: {VectorQuantization.BINARY: RescoreControl.ALWAYS},
}
