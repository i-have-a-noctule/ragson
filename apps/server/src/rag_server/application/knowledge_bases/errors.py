class KnowledgeBaseNotIngestedError(Exception):
    def __init__(self, *, knowledge_base_id: str, index_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        self.index_id = index_id
        super().__init__(f"knowledge base not ingested: {knowledge_base_id} (index {index_id})")
