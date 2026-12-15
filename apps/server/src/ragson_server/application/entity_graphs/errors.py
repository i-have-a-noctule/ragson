class EntityGraphManagementError(Exception):
    pass


class EntityGraphStoreMissingError(EntityGraphManagementError):
    def __init__(self) -> None:
        super().__init__("an entity graph needs a graph store; connect one on the Storage screen")


class EntityGraphBuildInProgressError(EntityGraphManagementError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(
            f"an entity graph of {knowledge_base_id} is still building; wait until it ends"
        )


class EntityExtractionIncompleteError(EntityGraphManagementError):
    def __init__(self, *, index_id: str, missing_chunks: int) -> None:
        self.index_id = index_id
        self.missing_chunks = missing_chunks
        super().__init__(
            f"{missing_chunks} chunks of the index {index_id} have no facts yet; "
            "extract them, or build the graph with the API model"
        )
