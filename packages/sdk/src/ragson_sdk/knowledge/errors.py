from ragson_sdk.core.errors import RagSdkError


class KnowledgeBaseError(RagSdkError):
    pass


class UnknownKnowledgeBaseError(KnowledgeBaseError):
    def __init__(self, *, knowledge_base_id: str) -> None:
        self.knowledge_base_id = knowledge_base_id
        super().__init__(f"knowledge base not found: {knowledge_base_id}")


class InvalidSourceReferenceError(KnowledgeBaseError):
    def __init__(self, *, concept_path: str) -> None:
        self.concept_path = concept_path
        super().__init__(f"invalid source reference in {concept_path}")


class MissingAssetError(KnowledgeBaseError):
    def __init__(self, *, asset_path: str) -> None:
        self.asset_path = asset_path
        super().__init__(f"asset not found in the bundle: {asset_path}")
