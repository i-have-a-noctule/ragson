from ragson_sdk.core.errors import ManagedClientOperationError, RagSdkError


class GraphStoreError(RagSdkError):
    pass


class GraphStoreOperationError(GraphStoreError, ManagedClientOperationError):
    pass


class KnowledgeGraphMissingError(GraphStoreError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(
            f"the graph store holds no graph of the knowledge base {knowledge_base_id}; "
            "build its default index to write it"
        )
