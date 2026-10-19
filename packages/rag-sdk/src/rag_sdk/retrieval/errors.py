from rag_sdk.core.errors import RagSdkError


class RetrievalError(RagSdkError):
    pass


class EmbeddingDimensionMismatchError(RetrievalError):
    def __init__(self, *, collection: str, indexed_dimensions: int, query_dimensions: int) -> None:
        self.collection = collection
        self.indexed_dimensions = indexed_dimensions
        self.query_dimensions = query_dimensions
        super().__init__(
            f"collection '{collection}' was indexed with {indexed_dimensions}-dimensional "
            f"embeddings but the selected embedding model produces {query_dimensions}; "
            "rebuild the index with this model"
        )
