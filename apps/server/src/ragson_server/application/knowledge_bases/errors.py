class KnowledgeBaseNotIngestedError(Exception):
    def __init__(
        self, *, knowledge_base_id: str, index_id: str, vector_store_name: str | None = None
    ) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.index_id = index_id
        self.vector_store_name = vector_store_name
        location = f"index {index_id}" + (
            f" in the vector store {vector_store_name}" if vector_store_name else ""
        )
        super().__init__(f"knowledge base not ingested: {knowledge_base_id} ({location})")


class KnowledgeBaseNotParsedError(Exception):
    def __init__(self, *, knowledge_base_id: str, missing_count: int) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.missing_count = missing_count
        files = "1 file has" if missing_count == 1 else f"{missing_count} files have"
        super().__init__(
            f"{files} no parsed text in the knowledge base {knowledge_base_id}. "
            "Build an index: the build parses the files"
        )


class UnknownKnowledgeBaseFileError(Exception):
    def __init__(self, *, knowledge_base_id: str, file_path: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.file_path = file_path
        super().__init__(f"no file {file_path!r} in the knowledge base {knowledge_base_id}")


class KnowledgeBaseBootstrapStoppedError(Exception):
    def __init__(self) -> None:
        super().__init__("knowledge base bootstrap stopped before it finished")
