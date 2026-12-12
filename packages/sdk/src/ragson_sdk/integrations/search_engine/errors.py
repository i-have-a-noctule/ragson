from ragson_sdk.core.errors import RagSdkError


class SearchIndexNotFoundError(RagSdkError):
    def __init__(self, *, index: str) -> None:
        self.index = index
        super().__init__(f"search index not found: {index}")
