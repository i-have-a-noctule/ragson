from ragson_sdk.core.errors import RagSdkError


class DocumentConversionError(RagSdkError):
    pass


class UnsupportedDocumentFormatError(DocumentConversionError):
    def __init__(self, *, file_name: str) -> None:
        self.file_name = file_name
        super().__init__(f"unsupported document format: {file_name}")
