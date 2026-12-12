from ragson_sdk.core.errors import ManagedClientOperationError, RagSdkError


class LexicalStoreError(RagSdkError):
    pass


class LexicalStoreOperationError(LexicalStoreError, ManagedClientOperationError):
    pass


class LexicalCollectionNotFoundError(LexicalStoreError):
    def __init__(self, *, collection: str) -> None:
        self.collection = collection
        super().__init__(f"lexical collection not found: {collection}")
