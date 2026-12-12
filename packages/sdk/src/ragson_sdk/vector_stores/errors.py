from ragson_sdk.core.errors import ManagedClientOperationError, RagSdkError


class VectorStoreError(RagSdkError):
    pass


class VectorStoreOperationError(VectorStoreError, ManagedClientOperationError):
    pass


class VectorStoreWriteError(VectorStoreOperationError):
    pass


class CollectionNotFoundError(VectorStoreError):
    def __init__(self, *, collection: str) -> None:
        self.collection = collection
        super().__init__(f"vector collection not found: {collection}")
