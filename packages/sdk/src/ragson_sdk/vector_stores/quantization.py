from collections.abc import Mapping
from enum import StrEnum

from ragson_sdk.ingestion.index_options import VectorQuantization
from ragson_sdk.vector_stores.schemas import VectorStoreName


class RescoreControl(StrEnum):
    SELECTABLE = "selectable"
    ALWAYS = "always"


# One table, so a listing of the formats of every store imports no vendor SDK. Every store also
# holds float32 vectors, which need no entry.
QUANTIZATION_SUPPORT: Mapping[VectorStoreName, Mapping[VectorQuantization, RescoreControl]] = {
    VectorStoreName.CHROMA: {},
    VectorStoreName.PINECONE: {},
    VectorStoreName.S3_VECTORS: {},
    VectorStoreName.QDRANT: {},
    VectorStoreName.ELASTICSEARCH: {},
    VectorStoreName.OPENSEARCH: {},
    VectorStoreName.LANCEDB: {},
    VectorStoreName.WEAVIATE: {},
    VectorStoreName.MILVUS: {},
    VectorStoreName.PGVECTOR: {},
}
