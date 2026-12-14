class IndexManagementError(Exception):
    pass


class UnknownIndexError(IndexManagementError):
    def __init__(self, *, knowledge_base_id: str, index_id: str) -> None:
        super().__init__(f"index not found: {index_id} in {knowledge_base_id}")
        self.knowledge_base_id = knowledge_base_id
        self.index_id = index_id


class DefaultIndexDeletionError(IndexManagementError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        super().__init__(
            f"the default index of {knowledge_base_id} cannot be deleted; rebuild it instead"
        )
        self.knowledge_base_id = knowledge_base_id


class IndexAlreadyDefaultError(IndexManagementError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        super().__init__(f"the default index of {knowledge_base_id} is already the default")
        self.knowledge_base_id = knowledge_base_id


class IndexBuildInProgressError(IndexManagementError):
    def __init__(self, *, knowledge_base_id: str, index_id: str) -> None:
        super().__init__(f"index {index_id} of {knowledge_base_id} is still building")
        self.knowledge_base_id = knowledge_base_id
        self.index_id = index_id


class VectorStoreNotDefaultError(IndexManagementError):
    def __init__(self, *, connection_id: str) -> None:
        super().__init__(
            f"only the active vector store holds default indexes; {connection_id} is not active"
        )
        self.connection_id = connection_id


class DefaultIndexesDifferError(IndexManagementError):
    def __init__(self, *, knowledge_base_ids: tuple[str, ...]) -> None:
        super().__init__(
            f"the default indexes of {', '.join(knowledge_base_ids)} use different embedding "
            "models or vector stores; pick one embedding model for the search"
        )
        self.knowledge_base_ids = knowledge_base_ids
