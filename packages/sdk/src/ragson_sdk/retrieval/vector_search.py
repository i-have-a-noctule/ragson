from ragson_sdk.chunks.schemas import RetrievedChunk
from ragson_sdk.embeddings.schemas import EmbeddingVector
from ragson_sdk.embeddings.shortening import shortened
from ragson_sdk.retrieval.errors import (
    ConceptFilterUnsupportedError,
    EmbeddingDimensionMismatchError,
)
from ragson_sdk.retrieval.schemas import RetrievalRequest
from ragson_sdk.vector_stores.base import VectorStore
from ragson_sdk.vector_stores.schemas import CollectionManifest, VectorQueryRequest


def query_vector_for(
    collection: str, manifest: CollectionManifest, query_vector: EmbeddingVector
) -> EmbeddingVector:
    """The question vector at the size of the index."""
    if manifest.options.embedding_dimensions is not None:
        query_vector = shortened(query_vector, manifest.options.embedding_dimensions)
    if manifest.embedding_dimensions != len(query_vector):
        raise EmbeddingDimensionMismatchError(
            collection=collection,
            indexed_dimensions=manifest.embedding_dimensions,
            query_dimensions=len(query_vector),
        )
    return query_vector


async def search_index(
    vector_store: VectorStore,
    collection: str,
    request: RetrievalRequest,
    query_vector: EmbeddingVector,
    *,
    rescores_quantized: bool,
) -> tuple[RetrievedChunk, ...]:
    """The passages of one index nearest to the question; none when the index does not exist."""
    manifest = await vector_store.read_manifest(collection)
    if manifest is None:
        return ()
    index_vector = query_vector_for(collection, manifest, query_vector)
    is_unfilterable = request.concept_filter is not None and not manifest.can_filter(
        request.concept_filter
    )
    if is_unfilterable:
        raise ConceptFilterUnsupportedError(collection=collection)
    return await vector_store.query(
        VectorQueryRequest(
            collection=collection,
            vector=index_vector,
            top_k=request.top_k,
            concept_filter=request.concept_filter,
            quantization=manifest.options.quantization,
            rescore=rescores_quantized,
        )
    )
