from ragson_sdk.core.errors import ProviderAuthenticationError, ProviderRateLimitError, RagSdkError


class DocumentConversionError(RagSdkError):
    pass


class UnsupportedDocumentFormatError(DocumentConversionError):
    def __init__(self, *, file_name: str) -> None:
        self.file_name = file_name
        super().__init__(f"unsupported document format: {file_name}")


class UnreadablePdfError(DocumentConversionError):
    def __init__(self, *, reason: str) -> None:
        self.reason = reason
        super().__init__(f"unreadable PDF: {reason}")


class DocumentParseFailedError(DocumentConversionError):
    """One file failed in the parser; the connection works and other files can succeed."""

    def __init__(self, *, file_name: str, parser: str, reason: str) -> None:
        self.file_name = file_name
        self.parser = parser
        self.reason = reason
        super().__init__(f"{parser} could not read {file_name}: {reason}")


class DocumentParserUnavailableError(DocumentConversionError):
    """The parser has no usable connection or model, so nothing was read."""


class DocumentParserRequestError(DocumentConversionError):
    """The parser did not answer as expected. It says nothing about the file."""

    def __init__(self, *, parser: str, cause: str) -> None:
        self.parser = parser
        self.cause = cause
        super().__init__(f"{parser} request failed: {cause}")


class DocumentParserTimeoutError(DocumentParserRequestError):
    pass


class DocumentParserQuotaError(DocumentParserRequestError):
    pass


class DocumentParserAuthenticationError(DocumentParserRequestError, ProviderAuthenticationError):
    pass


class DocumentParserRateLimitError(DocumentParserRequestError, ProviderRateLimitError):
    pass
