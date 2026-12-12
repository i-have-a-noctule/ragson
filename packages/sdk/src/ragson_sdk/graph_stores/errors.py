from ragson_sdk.core.errors import ManagedClientOperationError, RagSdkError


class GraphStoreError(RagSdkError):
    pass


class GraphStoreOperationError(GraphStoreError, ManagedClientOperationError):
    pass
