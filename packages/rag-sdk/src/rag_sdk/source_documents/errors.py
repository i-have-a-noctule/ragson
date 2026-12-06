from rag_sdk.core.errors import RagSdkError


class SourceDocumentError(RagSdkError):
    pass


class SourceDocumentNotFoundError(SourceDocumentError):
    def __init__(self, *, file_name: str) -> None:
        self.file_name = file_name
        super().__init__(f"document not found: {file_name}")


class TabularSourceDocumentError(SourceDocumentError):
    def __init__(self, *, file_name: str) -> None:
        self.file_name = file_name
        super().__init__(f"{file_name} is a table, not a prose document")
