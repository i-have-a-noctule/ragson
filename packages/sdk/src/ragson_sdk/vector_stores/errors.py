from ragson_sdk.core.errors import ManagedClientOperationError, RagSdkError


class VectorStoreError(RagSdkError):
    pass


class VectorStoreOperationError(VectorStoreError, ManagedClientOperationError):
    pass


class VectorStoreWriteError(VectorStoreOperationError):
    pass


class IncompleteCollectionError(VectorStoreOperationError):
    """The store does not return each chunk of a collection, for example right after its write."""

    def __init__(self, *, store: str, collection: str, expected: int, found: int) -> None:
        super().__init__(
            client=store,
            operation="copy_collection",
            cause=f"{collection} returned {found:,} of its {expected:,} chunks",
        )


class ChunkLimitExceededError(VectorStoreError):
    """The store works, but it has a size limit that this chunk does not meet."""

    def __init__(
        self,
        *,
        store: str,
        chunk_id: str,
        concept_path: str,
        size_bytes: int,
        limit_bytes: int,
        explanation: str,
    ) -> None:
        self.store = store
        self.chunk_id = chunk_id
        self.concept_path = concept_path
        self.size_bytes = size_bytes
        self.limit_bytes = limit_bytes
        super().__init__(explanation)


class ChunkTooLargeError(ChunkLimitExceededError):
    def __init__(
        self, *, store: str, chunk_id: str, concept_path: str, size_bytes: int, limit_bytes: int
    ) -> None:
        super().__init__(
            store=store,
            chunk_id=chunk_id,
            concept_path=concept_path,
            size_bytes=size_bytes,
            limit_bytes=limit_bytes,
            explanation=(
                f"{store} stores at most {limit_bytes:,} bytes per chunk, text and metadata "
                f"together. A chunk of '{concept_path}' needs {size_bytes:,} bytes. Choose a "
                "chunking strategy with a smaller chunk size, or use another vector store"
            ),
        )


class FilterableMetadataTooLargeError(ChunkLimitExceededError):
    def __init__(
        self, *, store: str, chunk_id: str, concept_path: str, size_bytes: int, limit_bytes: int
    ) -> None:
        super().__init__(
            store=store,
            chunk_id=chunk_id,
            concept_path=concept_path,
            size_bytes=size_bytes,
            limit_bytes=limit_bytes,
            explanation=(
                f"{store} stores at most {limit_bytes:,} bytes of filterable metadata per chunk: "
                f"the tags, type, status, trust tier and root folder. '{concept_path}' needs "
                f"{size_bytes:,} bytes. Remove or shorten its tags, or use another vector store"
            ),
        )


class QuantizationUnsupportedError(VectorStoreError):
    def __init__(self, *, store: str, quantization: str) -> None:
        self.store = store
        self.quantization = quantization
        super().__init__(
            f"{store} can not store {quantization} vectors; use float32 vectors or another "
            "vector store"
        )


class CollectionNotFoundError(VectorStoreError):
    def __init__(self, *, collection: str) -> None:
        self.collection = collection
        super().__init__(f"vector collection not found: {collection}")
