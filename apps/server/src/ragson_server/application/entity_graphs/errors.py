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


class IndexChangingError(EntityGraphManagementError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(
            f"an index of {knowledge_base_id} is changing; try again when the change ends"
        )


class EntityGraphNotReadyError(EntityGraphManagementError):
    def __init__(self, *, index_id: str, problem: str, contender_name: str | None) -> None:
        self.index_id = index_id
        self.contender_name = contender_name
        subject = f"{contender_name} can not run: " if contender_name else ""
        super().__init__(f"{subject}the entity graph of the index {index_id} {problem}")


class EntityExtractionIncompleteError(EntityGraphManagementError):
    def __init__(self, *, index_id: str, missing_chunks: int) -> None:
        self.index_id = index_id
        self.missing_chunks = missing_chunks
        super().__init__(
            f"{missing_chunks} chunks of the index {index_id} have no facts yet; "
            "extract them, or build the graph with the API model"
        )
