class KnowledgeBaseNotIngestedError(Exception):
    def __init__(self, *, knowledge_base_id: str, index_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.index_id = index_id
        super().__init__(f"knowledge base not ingested: {knowledge_base_id} (index {index_id})")


class UnknownKnowledgeBaseFileError(Exception):
    def __init__(self, *, knowledge_base_id: str, file_path: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.file_path = file_path
        super().__init__(f"no file {file_path!r} in the knowledge base {knowledge_base_id}")


# Deliberately not a RagSdkError: the bootstrap's per-knowledge-base handlers must let it through.
class KnowledgeBaseBootstrapStoppedError(Exception):
    def __init__(self) -> None:
        super().__init__("knowledge base bootstrap stopped before it finished")
